/* =========================================================
   くらしノート — 送りの端：引くと、空が近づく（docs/sheet-scroll.md の「端の跳ね返りは iPhone 本来のもの」）

   端の跳ね返りは iPhone に任せる（送る器の `overscroll-behavior-y: contain`。css/base.css の「送る器の端」）。ここで指を
   取って transform で真似ると、指より数コマ遅れ・勢いを引き継がず・送り始めが主の糸の返事を待つ——純正の手触りの半分はこのゴム。

   ここに残るのは、いちばん上で引いたぶんだけ帯の空をふくらませることだけ。引いているあいだ iPhone は scrollTop を
   負で知らせるので、それを読む（跳ね返らない端末では負にならず、何も起きない）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const NEAR = 76;   // これだけ引くと、空は6割がた近づく（その先はだんだん重く）

  let head = null, on = false;

  /* 書く先は空を描く帯そのもの（:root ではない）。 */
  function sky(px) {
    const p = px > 0 ? 1 - Math.exp(-px / NEAR) : 0;
    if (!p && !on) return;
    head = head || document.getElementById("head");
    if (!head) return;
    on = p > 0;
    head.classList.toggle("is-sky-pull", on);
    KN.util.setVar(head, "--sky-pull", on ? p.toFixed(3) : "");
  }

  function init() {
    const host = document.getElementById("screens");
    if (!host) return;
    /* scroll は泡立たないので、捕まえる側で一か所。見るのは、いま送っている器だけ（中の横の帯や小さな箱は見ない）。 */
    host.addEventListener("scroll", (e) => {
      const top = e.target.scrollTop;
      if (top >= 0 && !on) return;
      if (e.target === KN.app.scrollerOf(host.querySelector(".screen.is-active"))) sky(-top);
    }, { capture: true, passive: true });
    /* 引いたまま離れると、戻りきった知らせが来ない。 */
    document.addEventListener("visibilitychange", () => sky(0));
    window.addEventListener("pageshow", () => sky(0));
  }

  KN.pullRefresh = { init };
})();
