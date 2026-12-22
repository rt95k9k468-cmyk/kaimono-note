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

   ■ 端でなければ取らない

   `EDGE`（24px）より内側から始まった指は、ただのタップか縦送りです。実測で
   iOS の端ジェスチャは 20pt ほど。それより少し広く取って、指の腹の分を
   見ています。ホーム画面のWebアプリには Safari 自身の戻る手つきが無いので、
   ここが取り合いになることはありません。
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

  /* `data-edge-base` … もとから着ている transform（真ん中に置く紙の
     translate(-50%, 0) など）。その上に重ねて動かします。 */
  const put = (el, px) => {
    if (!el) return;
    const base = el.dataset.edgeBase ? el.dataset.edgeBase + " " : "";
    el.style.transform = px ? `${base}translate3d(${px}px,0,0)` : "";
  };

  /* 止まっているときの後ろの一枚は、**百分率**で置きます——器の幅が変わって
     も（回転・キーボード）、自分の幅から出た数なのでついてきます。指で
     引いているあいだだけ px にするのは、そのほうが指と揃うからです。 */
  const rest = (el) => {
    if (!el) return;
    el.style.transform = `translate3d(${-PARALLAX * 100}%,0,0)`;
  };

  /** 指の下から器までに、横に送れる中身があるか（表・長い一行など）。 */
  const sidesOf = (t, host) => {
    for (let n = t; n && n !== host && n.nodeType === 1; n = n.parentElement) {
      if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
    }
    return false;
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
   * @param {Function} o.begin   () => {top, under, commit, cancel, here?, clip?} または null。
   *                             横だと決まった瞬間に一度だけ呼ばれます。
   *                             **後ろの一枚を出すのも、ここの仕事**です。
   * @param {Function} [o.busy]  () => true なら、この指は取りません
   * @param {number}   [o.edge]  指を取る端の幅（既定 EDGE）。Infinity ならどこからでも
   *                             （ノートの紙）。
   *                             そのときは、横に送れる中身の上で始まった指は取りません。
   */
  function wire(o) {
    const host = o.el;
    if (!host) return;

    let id = null, x0 = 0, y0 = 0, dx = 0, axis = null, frame = 0, w = 0;
    let lastT = 0, lastX = 0, vx = 0, live = null, uw = 0;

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
    const settle = (to) => new Promise((done) => {
      if (!live) { done(); return; }
      const g = KN.motion.glide(to - dx, vx, { span: w });
      [live.top, live.under].forEach((el) => {
        if (el) el.style.transition = g.ms ? `transform ${g.ms}ms ${g.ease}, clip-path ${g.ms}ms ${g.ease}` : "";
      });
      put(live.top, to);
      put(live.under, underAt(to, w));
      if (live.clip) cut(live.under, to, w, uw);
      setTimeout(done, g.ms + 20);
    });

    const finish = async (go) => {
      const cur = live;
      if (!cur) return;
      /* here … 戻ると決めたら、滑りきらずにその場で commit（呼んだ側が
         そこから動かす。ノートの紙はカードへ縮む）。 */
      if (!(go && cur.here)) await settle(go ? w : 0);
      live = null;
      host.classList.remove("is-edge");
      /* 消すのは**滑らせるための仕掛けだけ**。置き場所（transform）の
         後始末は、呼んだ側に渡します——戻りきった一枚はそのまま外される
         ことがあり、ここで 0 に戻すと、外れる直前の一拍だけ元の位置に
         跳ねて見えるからです。 */
      [cur.top, cur.under].forEach((el) => { if (el) el.style.transition = ""; });
      if (go) cur.commit(); else cur.cancel();
    };

    host.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (live) return;
      if (o.busy && o.busy()) return;
      const box = host.getBoundingClientRect();
      const edge = o.edge == null ? EDGE : o.edge;
      if (e.clientX - box.left > edge) return;
      if (edge > EDGE && sidesOf(e.target, host)) return;
      if (KN.util.selecting(e)) return;      // 字を選んでいる指は戻る指ではない
      w = box.width;
      id = e.pointerId; x0 = e.clientX; y0 = e.clientY; dx = 0; axis = null;
      lastT = performance.now(); lastX = e.clientX; vx = 0;
    }, { passive: true });

    host.addEventListener("pointermove", (e) => {
      if (e.pointerId !== id) return;
      if (KN.util.selecting(e)) { abort(); return; }   // 選びはじめたら元へ
      const mx = e.clientX - x0, my = e.clientY - y0;
      if (!axis) {
        if (Math.abs(mx) < AXIS && Math.abs(my) < AXIS) return;
        /* 右向きの横だけ。左へ引くのは戻ることではないので、縦と同じく
           そのまま渡します。 */
        axis = (mx >= Math.abs(my) * SLANT && mx > 0) ? "x" : "y";
        if (axis !== "x") { id = null; return; }
        /* 持ち上げた行を運んでいる指（並べ替え・ノートの木）は戻る指ではない。 */
        if ((o.busy && o.busy()) || (KN.reorder && KN.reorder.isActive())) { id = null; axis = null; return; }
        live = o.begin();
        if (!live) { id = null; axis = null; return; }
        uw = live.under ? live.under.offsetWidth : 0;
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
    const from = dir > 0 ? w : 0;
    const to   = dir > 0 ? 0 : w;
    top.classList.add("is-edge-lift");
    put(top, from);
    put(under, underAt(from, w));
    return new Promise((done) => {
      if (!ms) {
        if (dir > 0) { clear(top); rest(under); } else { clear(under); }
        top.classList.remove("is-edge-lift");
        done();
        return;
      }
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const ease = KN.motion.ease("--push-e", "cubic-bezier(.32,.72,0,1)");
        [top, under].forEach((el) => { if (el) el.style.transition = `transform ${ms}ms ${ease}`; });
        put(top, to);
        put(under, underAt(to, w));
        setTimeout(() => {
          [top, under].forEach((el) => { if (el) el.style.transition = ""; });
          /* 止まったところで、px を素の姿へ置き直します。奥へ進んだなら
             上の一枚は素、下の一枚は控えの位置（百分率）。戻ったなら下の
             一枚が素で、**上の一枚はそのまま**——外される一枚なので、
             0 に戻すと外れる直前の一拍だけ跳ねて見えます。 */
          if (dir > 0) { clear(top); rest(under); } else { clear(under); }
          top.classList.remove("is-edge-lift");
          done();
        }, ms + 20);
      }));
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
    const a = inEl ? inEl.animate(show, { duration: ms, easing }) : null;
    const b = outEl ? outEl.animate(hide, { duration: ms, easing, fill: "forwards" }) : null;
    return Promise.all([a, b].map((x) => (x ? x.finished.catch(() => {}) : null))).then(() => {
      if (dir > 0) { clear(top); rest(under); if (b) b.cancel(); }
    });
  }

  KN.edgeBack = { wire, push, rest, clear, PARALLAX, EDGE };
})();
