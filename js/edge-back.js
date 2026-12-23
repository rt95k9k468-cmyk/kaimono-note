/* =========================================================
   くらしノート — 左端から引いて、一段戻る

   iOS の「設定」がそうであるように、**前の面は右へ押しのけられて消え、
   後ろの面が左から戻ってくる**。指で引けば、その途中の姿がそのまま見えます
   ——どこまで引けば戻るのかが、絵に出ている、ということです。

   ■ 二枚が動く。同じ速さでは動かない

   前の面は指と 1:1 で右へ。後ろの面は **-28% から 0 へ**（`PARALLAX`）。
   同じだけ動かすと二枚が並んで滑っているように見えて、「下に居た」ことが
   伝わりません。上の一枚だけに影を付けるのも同じ理由です。

   ■ 何が「前」で何が「後ろ」かは、呼ぶ側が答える

   設定の中では、一段は**紙の重なり**（`.set-layer`）ですが、いちばん外では
   **画面そのもの**（`.screen`）です。どちらも「上の一枚と、その下の一枚」と
   いう同じ形なので、ここはその二枚を受け取るだけにしてあります
   （day-swipe.js が「隣の日の紙」を画面側に組ませているのと同じ考えかた）。

   ■ pointer で取り、`touch-action: pan-y` で縦を渡す

   day-swipe.js と同じ作りです。縦は**器の `touch-action`** がブラウザに
   残すので、こちらは `preventDefault` を投げません——投げると、戻らないと
   決めたあとの縦送りまで止まります。

   ■ どこからでも戻れる（`edge: Infinity`）。端は斜めの親指も取る

   iOS 26 から、純正の面は左端でなくても、中身のどこから右へ払っても戻る。横に送れる中身・横の手つきを
   自分で持つ物の上で始まった指は取らない（sidesOf）。
   端（`EDGE` 24px。iOS の端の手つきは 20pt ほど。指の腹のぶん広い）は斜めでも横に取り、端の外は `slant` で決める。

   ■ 動いている最中でも、つかめる・押せる

   面はいつも一つの動きが持つ（`own`）。滑っている途中にもう一度つかむ・押すと、**いま見えている所から**
   あとの動きが引き取り、前の動きの後始末は走らない。行き切る途中に触れたら着いたことにして、下の面にその指を渡す。
   ========================================================= */
(function () {
  "use strict";

  const KN = (window.KN = window.KN || {});

  const EDGE     = 24;    // ここより内側から始まった指は、戻る手つきではない
  const COMMIT   = 0.22;  // 画面の幅の、これだけ引けば戻る（1/3 は固い）
  /* 向きを決める動き・短くても戻る払いは KN.gesture から。払いは送る払いと同じ軽さ（紙を閉じる重さは
     固かった）。斜めの親指も横に取る（SLANT。横が縦のこれだけ倍あれば横）。 */
  const { AXIS, FLING_V, FLING_MIN } = KN.gesture;
  const SLANT    = 0.6;
  /* 離したあとの滑りは、**残りの道のりと指の勢いから**（`KN.motion.glide`）。 */
  const PARALLAX = 0.28;  // 後ろの一枚が控えている深さ

  /** 後ろの一枚が、上の一枚の位置（dx）に対して居るところ。 */
  const underAt = (dx, w) => -(w - dx) * PARALLAX;

  const put = (el, px) => { if (el) el.style.transform = px ? `translate3d(${px}px,0,0)` : ""; };

  /* 止まっているときの後ろの一枚は、**百分率**で置きます——器の幅が変わって
     も（回転・キーボード）、自分の幅から出た数なのでついてきます。指で
     引いているあいだだけ px にするのは、そのほうが指と揃うからです。 */
  const rest = (el) => {
    if (!el) return;
    el.style.transform = `translate3d(${-PARALLAX * 100}%,0,0)`;
  };

  /** 指の下から器までに、横の手つきを持つ物があるか：横に送れる中身（表・長い一行）・つまみ・暦・
      `data-sideways` と名乗る物（払って済ませる行）・指を渡さない物（`touch-action: none`）。 */
  const sidesOf = (t, host) => {
    for (let n = t; n && n !== host && n.nodeType === 1; n = n.parentElement) {
      if (n.matches(`input[type="range"], .cal, .day-car, [data-sideways], ${KN.motion.SCRUB}`)) return true;
      const cs = getComputedStyle(n);
      if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(cs.overflowX)) return true;
      if (cs.touchAction === "none") return true;
    }
    return false;
  };

  /* 面 → いま動かしている動き { top, quit(), v? }（push と、離した指が書く）。 */
  const own = new WeakMap();
  const xNow = (el) => {
    const t = getComputedStyle(el).transform;
    return t && t !== "none" ? new DOMMatrixReadOnly(t).m41 : 0;
  };
  /** 動いている面を引き取る：いま見えている所で止めて据え、その場所を返す。止まっていれば 0。 */
  const seize = (el) => {
    const f = el && own.get(el);
    if (!f) return 0;
    const x = xNow(el);
    own.delete(el);
    el.style.transition = "none";
    put(el, x);
    if (f.top === el) f.quit();
    return x;
  };

  const clear = (el) => { if (el) { el.style.transition = ""; el.style.transform = ""; el.style.clipPath = ""; } };

  /* `clip` … 後ろの一枚を、上の一枚の左の縁より左だけに切ります。上の一枚に地が無い
     （ノートの面は季節の絵の上にカードだけ）と、カードの隙間から後ろの面が透けるので。
     uw は後ろの一枚の幅。dx に比例するので、離したあとの滑りも transform と同じ曲線で揃う。 */
  const cut = (el, dx, w, uw) => {
    if (el) el.style.clipPath = `inset(0 ${Math.max(0, uw - dx - (w - dx) * PARALLAX)}px 0 0)`;
  };

  /**
   * @param {object} o
   * @param {Element}  o.el      指を見る器（その画面そのもの）
   * @param {Function} o.begin   () => {top, under, commit, cancel, here?, hand?, clip?} または null。
   *                             横だと決まった瞬間に一度だけ呼ばれます。
   *                             **後ろの一枚を出すのも、ここの仕事**です。
   * @param {Function} [o.busy]  () => true なら、この指は取りません
   * @param {number}   [o.edge]  指を取る端の幅（既定 EDGE）。Infinity ならどこからでも。
   *                             そのときは、横の手つきを持つ物の上で始まった指は取りません。
   * @param {number}   [o.slant] 端の外で始まった指を横と読む傾き（横が縦のこれだけ倍。既定 SLANT）
   */
  function wire(o) {
    const host = o.el;
    if (!host) return;

    let id = null, x0 = 0, y0 = 0, dx = 0, axis = null, frame = 0, w = 0;
    let lastT = 0, lastX = 0, vx = 0, live = null, uw = 0, slant = SLANT;
    let slip = null;     // 離したあとの滑り { go, end() ＝着いたことにする, stop() ＝後始末を止める }

    const paint = () => {
      frame = 0;
      if (!live) return;
      put(live.top, dx);
      put(live.under, underAt(dx, w));
      if (live.clip) cut(live.under, dx, w, uw);
    };

    /** 行き先まで滑らせる。0 は戻らない、w は戻る。

        長さも曲線も `KN.motion.glide` から——**出だしの傾きが、離した
        ときの指の速さに合う**ので、そこで動きが途切れません。指がもう
        止まっていれば、ふつうの減速になります。 */
    const settle = (to, then) => {
      const g = KN.motion.glide(to - dx, vx, { span: w });
      [live.top, live.under].forEach((el) => {
        if (el) el.style.transition = g.ms ? `transform ${g.ms}ms ${g.ease}, clip-path ${g.ms}ms ${g.ease}` : "";
      });
      put(live.top, to);
      put(live.under, underAt(to, w));
      if (live.clip) cut(live.under, to, w, uw);
      const stop = () => { clearTimeout(t); slip = null; };
      const end = () => { stop(); then(); };
      const t = setTimeout(end, g.ms + 20);
      slip = { go: !!to, end, stop };
    };

    const finish = (go) => {
      const cur = live;
      if (!cur) return;
      const land = () => {
        live = null;
        host.classList.remove("is-edge");
        /* 消すのは**滑らせるための仕掛けだけ**。置き場所（transform）の
           後始末は、呼んだ側に渡します——戻りきった一枚はそのまま外される
           ことがあり、ここで 0 に戻すと、外れる直前の一拍だけ元の位置に
           跳ねて見えるからです。 */
        [cur.top, cur.under].forEach((el) => { if (el) el.style.transition = ""; });
        if (go) cur.commit(); else cur.cancel();
      };
      /* here … 戻ると決めたら、滑りきらずにその場で commit（呼んだ側が
         そこから動かす。ノートの紙はカードへ縮む）。
         hand … 同じくその場で commit し、残りの滑りは呼んだ側の「戻る」（push）が、いまの場所と指の速さのまま引き取る。
         離した拍にもう戻っているので、下の面をすぐ押せる。 */
      if (go && cur.hand) {
        const f = { top: cur.top, quit() {}, v: vx };
        [cur.top, cur.under].forEach((el) => { if (el) own.set(el, f); });
        land();
        [cur.top, cur.under].forEach((el) => { if (el && own.get(el) === f) own.delete(el); });
      } else if (go && cur.here) land(); else settle(go ? w : 0, land);
    };

    host.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      /* 行き切る途中に触れたら、着いたことにする。指は下の面のもの（続けて次の行を押せる）。戻る途中なら、そこからつかみ直せる。 */
      if (slip && slip.go) slip.end();
      if (live && !slip) return;
      if (!live && o.busy && o.busy()) return;
      const box = host.getBoundingClientRect();
      const edge = o.edge == null ? EDGE : o.edge;
      if (e.clientX - box.left > edge) return;
      if (edge > EDGE && sidesOf(e.target, host)) return;
      if (KN.util.selecting(e)) return;      // 字を選んでいる指は戻る指ではない
      slant = e.clientX - box.left > EDGE && o.slant ? o.slant : SLANT;
      w = box.width;
      id = e.pointerId; x0 = e.clientX; y0 = e.clientY; dx = 0; axis = null;
      lastT = performance.now(); lastX = e.clientX; vx = 0;
    }, { passive: true });

    host.addEventListener("pointermove", (e) => {
      if (e.pointerId !== id) return;
      if (KN.util.selecting(e)) { abort(); return; }   // 選びはじめたら元へ
      let mx = e.clientX - x0;
      const my = e.clientY - y0;
      if (!axis) {
        if (Math.abs(mx) < AXIS && Math.abs(my) < AXIS) return;
        /* 右向きの横だけ。左へ引くのは戻ることではないので、縦と同じく
           そのまま渡します。 */
        axis = (mx >= Math.abs(my) * slant && (mx > 0 || slip)) ? "x" : "y";
        if (slip && Math.abs(mx) >= Math.abs(my)) axis = "x";   // つかみ直しは左へも（戻るのをやめる手）
        if (axis !== "x") { id = null; axis = null; return; }
        if (slip) {                            // 戻る途中をつかみ直した
          slip.stop();
          x0 -= xNow(live.top);
        } else {
          /* 持ち上げた行を運んでいる指（並べ替え・ノートの木）は戻る指ではない。 */
          if ((o.busy && o.busy()) || (KN.reorder && KN.reorder.isActive())) { id = null; axis = null; return; }
          live = o.begin();
          if (!live) { id = null; axis = null; return; }
          uw = live.under ? live.under.offsetWidth : 0;
          x0 -= seize(live.top);               // 押して動いている途中の面は、その場所から
          seize(live.under);
        }
        mx = e.clientX - x0;                   // 以後の mx が、そのまま続きの dx
        try { host.setPointerCapture(id); } catch (err) { /* Safari が投げることがあります */ }
        host.classList.add("is-edge");
        [live.top, live.under].forEach((el) => { if (el) el.style.transition = ""; });
      }
      if (axis !== "x") return;
      const now = performance.now();
      if (now > lastT) { vx = (e.clientX - lastX) / (now - lastT); lastT = now; lastX = e.clientX; }
      /* 左へ引く（戻らない向き）ぶんと、画面幅を越えたぶんは、重くします
         ——止めてしまうと、そこで指と絵が切れます。 */
      dx = mx < 0 ? KN.motion.rubber(mx, 60)
         : mx > w ? w + KN.motion.rubber(mx - w, 40)
         : mx;
      if (!frame) frame = requestAnimationFrame(paint);
    }, { passive: true });

    const end = (e) => {
      if (e.pointerId !== id) return;
      if (KN.util.selecting(e)) { abort(); return; }
      const wasX = axis === "x";
      const moved = dx;
      const fling = vx > FLING_V && moved >= FLING_MIN;
      id = null; axis = null;
      if (!wasX || !live) return;
      /* マウスで引くと下の字が選ばれる。残すと、次の引きが「選んだ字を運ぶ」になって途中で切れる。 */
      if (e.pointerType === "mouse") window.getSelection().removeAllRanges();
      if (KN.motion && (moved >= w * COMMIT || fling)) KN.motion.fire("nav");
      finish(moved >= w * COMMIT || fling);
    };

    host.addEventListener("pointerup", end);
    host.addEventListener("pointercancel", (e) => {
      if (e.pointerId !== id) return;
      abort();
    });

    /** この指をやめて、元の位置へ戻します（取られた・字を選びはじめた）。 */
    function abort() {
      const wasX = axis === "x";
      id = null; axis = null;
      if (!wasX || !live) return;
      finish(false);
    }
  }

  /** 指を使わずに、押して一段動かすとき（「›」と戻るボタン）。
      着けば true、途中でほかの動きに上の一枚を引き取られたら、その拍に false で解ける。
      @param {Element} top   上に来る一枚
      @param {Element} under その下の一枚
      @param {number} dir    +1 ＝ 奥へ進む、-1 ＝ 手前へ戻る */
  function push(top, under, dir) {
    /* 押して一段動かすのは、CSS の `scr-push-*` とまったく同じ出来事です
       ——長さも同じところ（`--m-push`）から出します。 */
    const ms = (KN.motion && KN.motion.still && KN.motion.still())
      ? 0 : KN.motion.ms("--m-push");
    /* 広い幅は一面ぶん滑らせず、少しずらして入れ替える（docs/desk.md。画面の入れ替えと同じ形の横）。
       指で引いたあと（上の一枚がもう動いている）は、指の続きなので滑らせる。 */
    if (ms && DESK && DESK.matches && !top.style.transform && top.animate) return swap(top, under, dir);
    const w = (top.getBoundingClientRect().width) || 1;
    /* 動いている途中の面は、いま見えている所から（入りかけで戻る・戻りかけで別の行を押す・続けて二度戻る）。 */
    const going = own.has(top), v = going ? own.get(top).v : 0;   // v … 指が離した速さ
    const from = going ? seize(top) : dir > 0 ? w : 0;
    const low  = own.has(under) ? seize(under) : underAt(from, w);
    const to   = dir > 0 ? 0 : w;
    top.classList.add("is-edge-lift");
    if (under) under.classList.remove("is-edge-lift");
    put(top, from);
    put(under, low);
    return new Promise((done) => {
      const me = { top, quit: () => done(false) };
      const both = (f) => [top, under].forEach((el) => { if (el && own.get(el) === me) f(el); });
      [top, under].forEach((el) => { if (el) own.set(el, me); });
      const land = () => {
        const whole = own.get(top) === me;
        both((el) => {
          own.delete(el);
          el.style.transition = "";
          el.classList.remove("is-edge-lift");
          /* 止まったところで、px を素の姿へ置き直します。奥へ進んだなら
             上の一枚は素、下の一枚は控えの位置（百分率）。戻ったなら下の
             一枚が素で、**上の一枚はそのまま**——外される一枚なので、
             0 に戻すと外れる直前の一拍だけ跳ねて見えます。 */
          if (dir > 0) { if (el === top) clear(el); else rest(el); } else if (el === under) clear(el);
        });
        if (whole) done(true);
      };
      if (!ms) { land(); return; }
      const run = () => {
        const g = going ? KN.motion.glide(to - from, v, { span: w, base: v == null ? ms : 0 }) : { ms, ease: KN.motion.ease("--push-e", "cubic-bezier(.32,.72,0,1)") };
        both((el) => {
          el.style.transition = `transform ${g.ms}ms ${g.ease}`;
          put(el, el === top ? to : underAt(to, w));
        });
        setTimeout(land, g.ms + 20);
      };
      if (going) { void top.offsetWidth; run(); }   // もう見えている面は、一コマも待たせない
      else requestAnimationFrame(() => requestAnimationFrame(run));
    });
  }

  const DESK = window.matchMedia ? window.matchMedia("(min-width: 840px)") : null;

  /** 広い幅の一段（Material の shared axis の横）：入る一枚は 32px 先から現れ、出る一枚は逆へ薄れる。 */
  function swap(top, under, dir) {
    const ms = KN.motion.ms("--m-nav");
    const easing = KN.motion.ease("--ease-out", "cubic-bezier(.2,.8,.2,1)");
    const d = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--desk-shift")) || 32) * dir;
    const show = [{ opacity: 0, transform: `translate3d(${d}px,0,0)`, offset: 0 },
      { opacity: 0, transform: `translate3d(${d}px,0,0)`, offset: .25 }, { opacity: 1, transform: "none" }];
    const hide = [{ opacity: 1, transform: "none" },
      { opacity: 0, transform: `translate3d(${-d}px,0,0)`, offset: .4 }, { opacity: 0, transform: `translate3d(${-d}px,0,0)` }];
    /* 奥へ：上が右から入り、下が左へ出る。戻る：上が右へ出て（そのあと外される）、下が左から入る。 */
    const [inEl, outEl] = dir > 0 ? [top, under] : [under, top];
    if (dir < 0) clear(under);
    const me = { top, quit() {} };
    [top, under].forEach((el) => { if (el) own.set(el, me); });
    const a = inEl ? inEl.animate(show, { duration: ms, easing }) : null;
    const b = outEl ? outEl.animate(hide, { duration: ms, easing, fill: "forwards" }) : null;
    return Promise.all([a, b].map((x) => (x ? x.finished.catch(() => {}) : null))).then(() => {
      const whole = own.get(top) === me, low = own.get(under) === me;
      if (whole) own.delete(top);
      if (low) own.delete(under);
      if (dir > 0) { if (whole) clear(top); if (low) rest(under); if (b) b.cancel(); }
      return whole;
    });
  }

  /** いま押した動きで動いている面か。 */
  const moving = (el) => own.has(el);

  KN.edgeBack = { wire, push, rest, clear, moving, PARALLAX, EDGE };
})();
