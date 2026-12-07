/* =========================================================
   くらしノート — living の席（家・人・贈答・暦・子ども・運営・AI・知識）
   計画は docs/living/PLAN.md、決めごとは docs/living/screen.md・data.md。
   記録は KN.store.living（state の入れ物 living）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node } = KN.util;

  let root = null;
  let els = {};

  /** 上の帯（全タブで一つ。js/head.js）の持ち主が、いまこの画面か。 */
  const mine = () => KN.head.mine("living");

  function mount(el) {
    root = el;
    root.innerHTML = "";
    /* 上の帯（題・さがす・設定）はこの画面の外（js/head.js）。ここは帯より下の紙だけ。 */
    root.append(node(html`
      <div class="stack">
        <div class="js-body"></div>
      </div>
    `));
    els = { body: root.querySelector(".js-body") };
  }

  /* 題は今日（曜日つき）。living は日を選ばない席なので、押しても何も起きない。 */
  function paintTitle() {
    if (!mine()) return;
    KN.util.paintDayTitleInto(KN.head.els.dayRow, KN.util.todayKey());
  }

  function render() {
    if (!root) return;
    /* 暦は持たない（ノート・archive と同じ。帯の盆を透かす）。 */
    KN.head.putCal("living", null);
    paintTitle();
    const sheet = node(html`<div class="tl-sheet lv-sheet"></div>`);
    els.body.replaceChildren(sheet);
  }

  KN.screens = KN.screens || {};
  KN.screens.living = { mount, render };
})();
