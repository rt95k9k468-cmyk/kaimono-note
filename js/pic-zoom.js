/* =========================================================
   くらしノート — 写真の画面（docs/motion.md「写真の画面」）

   押した絵がそのまま画面いっぱいへ飛ぶ。二本指で広げ、二度押しで寄り、広げたら一本で動かす。元の大きさなら
   下へ払う（つまんで縮める）と指に付いてきて、元の額へ帰る。地は紙の色で、一度押すと × が引いて黒くなる。
   長押しは端末の一覧（写真に保存）。使うのは daily の今日の一枚（day-photo.js）と、ノートの画像（screen-notes.js）。

   ・紙（KN.ui.sheet）の一枚として開く：重なり・Escape・フォーカスは紙の仕組みのまま。紙は透けて動かず
     （css の .sheet.is-pic）、中の絵（.pz-img）と地（.pz-bg）だけが動く。
   ・指を離したあとは一つの積分器（run）：範囲の中は慣性で減速、外れたら行き過ぎないばねで縁へ。x・y・倍率が
     同じばねなので、寄るあいだ指の下の一点は動かない。指が触れたら、その場の姿で止まる。
   ・飛んで来る・帰るのは Web Animations。額は切り取って見せているので（object-fit: cover）、切り口も一緒に開く。
     移動と切り口は別々の動きに分ける（一つにまとめると、iPhone は移動まで合成の外で描く）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node } = KN.util;
  const M = KN.motion;
  const G = KN.gesture;

  const DECAY = 0.998;     // 慣性：1ms ごとに残る速さ（iPhone の送りと同じ減り方）
  const STIFF = 0.0135;    // ばねの固さ（1/ms。臨界減衰）
  const CLOSER = 2.5;      // 二度押しで寄る倍率（画面を埋めるほうが大きければ、そちら）
  const FAR = 4;           // 広げられる倍率。もとの画素がもっと細かければ、そこまで
  const FARTHEST = 12;
  const SHUT = 0.8;        // 元の大きさから、これより縮めて離したら帰る
  const TWICE_MS = 280;    // 二度押しと読む間
  const TAP_SLOP = 10;
  const SOFT = 160;        // 縁を越えた指の重さ（px）
  const AXES = ["s", "x", "y"];

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  /** 縁を越えたぶんは、だんだん重く。hard はその逆（跳ね返りの途中を掴んだとき、絵が跳ばない）。 */
  const soft = (v, lim) => (Math.abs(v) <= lim ? v : Math.sign(v) * (lim + M.rubber(Math.abs(v) - lim, SOFT)));
  const hard = (v, lim) => {
    const over = Math.min(Math.abs(v) - lim, SOFT * 0.9);
    return over <= 0 ? v : Math.sign(v) * (lim + (SOFT * over) / (SOFT - over));
  };
  const softScale = (s, max) => {
    const lim = clamp(s, 1, max);
    return s === lim ? s : lim * Math.exp(M.rubber(Math.log(s / lim), 0.35));
  };

  /** 開く。o … { url, label, from（押した額）, back（額が組み直されていたら、いまの額を返す） }
      返り … { close, swap(url)（もっと細かい絵へ。姿はそのまま） } */
  function open(o) {
    const stage = node(html`<div class="pz"><div class="pz-bg"></div><img class="pz-img" alt="" draggable="false"></div>`);
    const bg = stage.querySelector(".pz-bg"), im = stage.querySelector(".pz-img");
    const p = { x: 0, y: 0, s: 1 };           // 絵の中心のずれと倍率（1＝画面に収まる大きさ）
    let W = 0, H = 0, w = 1, h = 1, max = FAR, raf = 0, left = 0, aim = null, gone = false, tapT = 0;   // left … 目に見えて残っている動き（px）

    const put = () => { im.style.transform = `translate(-50%, -50%) translate3d(${p.x}px, ${p.y}px, 0) scale(${p.s})`; };
    const room = (s) => ({ s: 0, x: Math.max(0, (w * s - W) / 2), y: Math.max(0, (h * s - H) / 2) });
    const finest = (nw) => { max = clamp(nw / w, FAR, FARTHEST); };
    const fit = () => {
      const nw = im.naturalWidth || 1, nh = im.naturalHeight || 1;
      W = stage.clientWidth; H = stage.clientHeight;
      const k = Math.min(W / nw, H / nh);
      w = nw * k; h = nh * k;
      im.style.width = `${w}px`;
      im.style.height = `${h}px`;
      finest(nw);
    };
    /** 画面の点を、画面の真ん中を原点にした点へ。 */
    const at = (e) => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left - W / 2, y: e.clientY - r.top - H / 2 }; };
    const state = (name, on) => { stage.classList.toggle(name, on); sheet.el.classList.toggle(name, on); };

    /** 止める。飛んでいる途中なら、その姿を今の値にする。目に見えて動いていたか、を返す（ばねの尻尾の数px は、止まって見える）。 */
    const stop = () => {
      const was = !!raf && left > 3, fly = im.getAnimations();
      cancelAnimationFrame(raf);
      raf = 0;
      if (fly.length) {
        const m = new DOMMatrix(getComputedStyle(im).transform);
        Object.assign(p, { s: m.a, x: m.e + w / 2, y: m.f + h / 2 });
        bg.style.opacity = getComputedStyle(bg).opacity;
        fly.concat(bg.getAnimations()).forEach((a) => a.cancel());
        put();
      }
      return was || fly.length > 0;
    };

    /** 動かす。v … いまの速さ（px/ms）、goal … 行き先の決まっている軸。決まっていない軸は、範囲の中なら慣性、外なら縁へ。 */
    const run = (v, goal) => {
      const to = { s: clamp(p.s, 1, max), ...goal }, lim = room(to.s), vel = { x: 0, y: 0, s: 0, ...v };
      cancelAnimationFrame(raf);
      raf = 0;
      aim = goal || null;
      const edge = (a) => (to[a] != null ? to[a] : Math.abs(p[a]) > lim[a] ? Math.sign(p[a]) * lim[a] : null);
      if (M.still()) {
        AXES.forEach((a) => { const b = edge(a); if (b != null) p[a] = b; });
        aim = null;
        put();
        return;
      }
      let last = performance.now();
      const step = (now) => {
        const dt = clamp(now - last, 1, 32);
        let busy = false;
        last = now;
        left = 0;
        AXES.forEach((a) => {
          const b = edge(a);
          if (b == null) {
            const k = DECAY ** dt;
            p[a] += (vel[a] * (k - 1)) / Math.log(DECAY);
            vel[a] = Math.abs(vel[a] * k) < 0.01 ? 0 : vel[a] * k;
            busy = busy || vel[a] !== 0;
            left = Math.max(left, Math.abs(vel[a]) * 60);
            return;
          }
          const d = p[a] - b, c = vel[a] + STIFF * d, e = Math.exp(-STIFF * dt), eps = a === "s" ? 0.0005 : 0.2;
          p[a] = b + (d + c * dt) * e;
          vel[a] = (vel[a] - STIFF * c * dt) * e;
          left = Math.max(left, Math.abs(p[a] - b) * (a === "s" ? w : 1));
          if (Math.abs(p[a] - b) < eps && Math.abs(vel[a]) < eps) { p[a] = b; vel[a] = 0; } else busy = true;
        });
        put();
        raf = busy ? requestAnimationFrame(step) : 0;
        if (!busy) aim = null;
      };
      raf = requestAnimationFrame(step);
    };
    /** 点 c を動かさずに倍率 S へ。 */
    const zoomTo = (S, c) => {
      const lim = room(S), k = S / p.s;
      run(null, { s: S, x: clamp(c.x - (c.x - p.x) * k, -lim.x, lim.x), y: clamp(c.y - (c.y - p.y) * k, -lim.y, lim.y) });
    };
    /** 離したあとの落ち着き先：倍率が範囲の外なら戻し、中なら慣性。 */
    const settle = (c, v) => {
      const S = clamp(p.s, 1, max);
      if (Math.abs(S - p.s) < 0.0005) run(v); else zoomTo(S, c);
    };
    const veil = (k) => { bg.style.opacity = String(clamp(1 - k, 0, 1)); };
    const unveil = () => {
      const a = bg.style.opacity === "" ? 1 : +bg.style.opacity;
      bg.style.opacity = "";
      if (a < 1 && !M.still()) bg.animate([{ opacity: a }, { opacity: 1 }], { duration: M.ms("--m-state"), easing: "linear" });
    };

    /* ---- 指 ---- */
    const fingers = new Map();
    let mode = "", g = null, trail = [], tap = null, before = null;   // mode … pan（動かす）・down（払って閉じる）・pinch
    const two = () => {
      const [a, b] = [...fingers.values()];
      return { c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
    };
    /** いまの指の数で、いまの姿から掴みなおす。c0 … 掴んだことにする点（無ければ、いまの指）。 */
    const hold = (m, c0) => {
      const t = fingers.size > 1 ? two() : null, c = t ? t.c : c0 || [...fingers.values()][0], lim = room(p.s);
      mode = t ? "pinch" : m;
      trail = [];
      g = { c, x: hard(p.x, lim.x), y: hard(p.y, lim.y), q: { x: (c.x - p.x) / p.s, y: (c.y - p.y) / p.s },
        d: t && t.d, s: p.s, raw: p.s, home: p.s < 1.01 };
    };
    const speed = (now) => {
      const a = trail.find((q) => now - q.t < 100), b = trail[trail.length - 1];
      const dt = a && b ? b.t - a.t : 0;
      return dt < 8 || now - b.t > 50 ? { x: 0, y: 0 } : { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
    };

    stage.addEventListener("pointerdown", (e) => {
      if (gone || !stage.classList.contains("is-on") || (e.pointerType === "mouse" && e.button)) return;
      const moving = stop();
      try { stage.setPointerCapture(e.pointerId); } catch (_) { /* もう離れた指 */ }
      const c = at(e);
      fingers.set(e.pointerId, c);
      tap = fingers.size === 1 && !moving ? { t: e.timeStamp } : null;
      hold("");
      if (mode === "pinch") { aim = null; state("is-held", false); }
    });

    stage.addEventListener("pointermove", (e) => {
      if (!fingers.has(e.pointerId)) return;
      const c = at(e);
      fingers.set(e.pointerId, c);
      if (mode === "pinch") {
        const t = two();
        g.raw = g.s * (t.d / g.d);
        /* 元の大きさから縮める指は、額へ帰る途中（指に付いて縮み、地が透ける）。広げた所からなら、縁のゴム。 */
        p.s = g.home && g.raw < 1 ? g.raw : softScale(g.raw, max);
        if (g.home) veil((1 - p.s) * 2);
        p.x = t.c.x - g.q.x * p.s;
        p.y = t.c.y - g.q.y * p.s;
        put();
        return;
      }
      let dx = c.x - g.c.x, dy = c.y - g.c.y;
      const far = Math.hypot(dx, dy);
      if (tap && far > TAP_SLOP) tap = null;
      if (!mode) {
        if (far < G.AXIS) return;
        aim = null;
        /* 元の大きさで下へ向かう指は、払って閉じる指。ほかは絵を動かす（端はゴム）。捨てるのは向きを決めた最初の数px だけ
           （速く弾くと、決まったときには指がずっと先に居る）。 */
        const k = G.AXIS / far;
        hold(p.s < 1.01 && dy > Math.abs(dx) ? "down" : "pan", { x: g.c.x + dx * k, y: g.c.y + dy * k });
        if (mode === "down") state("is-held", true);
        dx = c.x - g.c.x; dy = c.y - g.c.y;
      }
      trail.push({ t: e.timeStamp, x: c.x, y: c.y });
      if (trail.length > 12) trail.shift();
      if (mode === "down") {
        const k = clamp(dy / H, 0, 1);
        p.s = g.s * (1 - k * 0.5);
        p.x = c.x - g.q.x * p.s;
        p.y = dy < 0 ? g.y + M.rubber(dy, SOFT) : c.y - g.q.y * p.s;
        veil(k * 2);
      } else {
        const lim = room(p.s);
        p.x = soft(g.x + dx, lim.x);
        p.y = soft(g.y + dy, lim.y);
      }
      put();
    });

    const up = (e) => {
      if (!fingers.has(e.pointerId)) return;
      const c = fingers.get(e.pointerId), v = speed(e.timeStamp), was = mode, off = e.type === "pointercancel", from = g;
      fingers.delete(e.pointerId);
      if (was === "pinch" && from.home && from.raw < SHUT && !off) { fingers.clear(); sheet.close(); return; }
      if (fingers.size) { hold("pan"); return; }
      mode = "";
      if (was === "down") {
        const dy = c.y - from.c.y;
        if (!off && dy > 0 && (dy > Math.min(120, H * 0.16) || (v.y > G.BACK_FLING_V && dy > G.BACK_FLING_MIN))) { sheet.close(); return; }
        state("is-held", false);
        unveil();
        run(null, { s: 1, x: 0, y: 0 });
        return;
      }
      if (bg.style.opacity !== "") unveil();
      if (!was && aim) run(null, aim); else settle(c, v);      // 寄っていく途中に触れただけなら、続きへ
      if (tap && !was && !off && e.timeStamp - tap.t < 300) tapped(c, e.timeStamp);
    };
    stage.addEventListener("pointerup", up);
    stage.addEventListener("pointercancel", up);

    /** 一度押す：× が引いて黒く・戻る。二度押す：そこへ寄る・戻る。 */
    const tapped = (c, t) => {
      const twice = before && t - before.t < TWICE_MS && Math.hypot(c.x - before.c.x, c.y - before.c.y) < 40;
      clearTimeout(tapT);
      before = twice ? null : { c, t };
      if (twice) zoomTo(p.s > 1.05 ? 1 : clamp(Math.max(W / w, H / h), CLOSER, max), c);
      else tapT = setTimeout(() => { before = null; if (!gone) state("is-bare", !stage.classList.contains("is-bare")); }, TWICE_MS);
    };
    /* パソコン：つまむ（trackpad は ctrlKey の wheel で来る）と、二本指の送り。 */
    stage.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (gone || fingers.size) return;
      stop();
      const pinch = e.ctrlKey || e.metaKey, c = at(e), S = pinch ? clamp(p.s * Math.exp(-e.deltaY * 0.01), 1, max) : p.s, k = S / p.s, lim = room(S);
      p.x = clamp(c.x - (c.x - p.x) * k - (pinch ? 0 : e.deltaX), -lim.x, lim.x);
      p.y = clamp(c.y - (c.y - p.y) * k - (pinch ? 0 : e.deltaY), -lim.y, lim.y);
      p.s = S;
      put();
    }, { passive: false });

    /* ---- 額から飛んで来る・額へ帰る ---- */
    /** 額の箱に重ねた姿。額が画面に無ければ null。 */
    const onto = (el) => {
      if (!el || !el.isConnected) return null;
      const r = el.getBoundingClientRect(), b = stage.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom <= b.top || r.top >= b.bottom || r.right <= b.left || r.left >= b.right) return null;
      const s = Math.max(r.width / w, r.height / h), cut = (whole, seen) => Math.max(0, (whole - seen / s) / 2);
      return { x: r.left + r.width / 2 - b.left - W / 2, y: r.top + r.height / 2 - b.top - H / 2, s,
        clip: `inset(${cut(h, r.height)}px ${cut(w, r.width)}px round ${(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0) / s}px)` };
    };
    const pose = (q) => ({ transform: `translate(-50%, -50%) translate3d(${q.x}px, ${q.y}px, 0) scale(${q.s})` });
    const cutOf = (q) => ({ clipPath: q.clip || "inset(0px 0px round 0px)" });
    /** 見ているあいだ、元の額は空けておく（絵は一枚しか無いので）。 */
    const hollow = (el, on) => {
      const pic = el && (el.querySelector("img") || el);
      if (!pic) return;
      pic.style.transition = "none";
      pic.style.opacity = on ? "0" : "";
      if (!on) requestAnimationFrame(() => { pic.style.transition = ""; });
    };
    const start = () => {
      if (gone) return;
      fit();
      put();
      stage.classList.add("is-on");
      if (M.still()) return;
      const q = onto(o.from), t = { duration: M.ms("--m-sheet-home"), easing: M.ease("--push-e") };
      bg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: t.duration * 0.6, easing: "linear" });
      if (!q) { im.animate([{ opacity: 0 }, { opacity: 1 }], { duration: M.ms("--m-state"), easing: "linear" }); return; }
      hollow(o.from, true);
      im.animate([pose(q), pose(p)], t);
      im.animate([cutOf(q), cutOf(p)], t);
    };
    const away = () => {
      if (gone) return;
      const seen = stage.classList.contains("is-on"), was = o.from;
      stop();
      gone = true;
      clearTimeout(tapT);
      ro.disconnect();
      const to = was && was.isConnected ? was : o.back ? o.back() : null;
      const q = seen && !M.still() ? onto(to) : null;
      const end = () => { hollow(was, false); stage.remove(); };
      if (!seen || M.still()) { end(); return; }
      /* 紙の片づけ（ui.js の tidy）より長く飛ぶので、紙の外へ出してから。 */
      stage.style.zIndex = sheet.el.style.zIndex;
      stage.classList.add("is-away");
      document.body.append(stage);
      const t = { duration: M.ms(q ? "--m-sheet-home" : "--m-sheet-close"), easing: M.ease("--push-e"), fill: "forwards" };
      bg.animate([{ opacity: bg.style.opacity === "" ? 1 : bg.style.opacity }, { opacity: 0 }], { ...t, easing: "linear", duration: t.duration * 0.6 });
      const fly = im.animate([pose(p), pose(q || { ...p, s: p.s * 0.9 })], t);
      if (q) im.animate([cutOf(p), cutOf(q)], t); else im.animate([{ opacity: 1 }, { opacity: 0 }], t);
      fly.finished.then(end, end);
    };

    const sheet = KN.ui.sheet({ title: "", as: "dialog", content: stage, cls: "is-pic", pull: () => false, onClose: away });
    sheet.el.setAttribute("aria-label", o.label || "画像");
    /* × の上から下へ引く指で、紙ごと動かさない（ui.js の「下へ払って閉じる」は、ここでは絵の役目）。 */
    sheet.el.addEventListener("touchstart", (e) => { if (e.target.closest(".sheet-head")) e.stopPropagation(); }, { capture: true, passive: true });
    const ro = new ResizeObserver(() => {      // 回した・窓を変えた
      if (gone || !stage.classList.contains("is-on") || (stage.clientWidth === W && stage.clientHeight === H)) return;
      stop();
      fit();
      const lim = room(p.s);
      Object.assign(p, { x: clamp(p.x, -lim.x, lim.x), y: clamp(p.y, -lim.y, lim.y) });
      put();
    });
    ro.observe(stage);

    im.src = o.url;
    im.decode().then(start, start);
    return { close: sheet.close, swap: (url) => {
      const big = new Image();
      big.src = url;
      big.decode().then(() => { if (!gone) { im.src = url; finest(big.naturalWidth); } }, () => {});
    } };
  }

  KN.pic = { open };
})();
