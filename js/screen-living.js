/* =========================================================
   くらしノート — living の席（家・人・贈答・暦・子ども・運営・AI・知識）
   計画は docs/living/PLAN.md、決めごとは docs/living/screen.md・data.md。
   記録は KN.store.living（state の入れ物 living）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, raw } = KN.util;

  /* 面（サブナビ）。並びは PLAN.md §2.1。中身は Phase 3 以降。空の題は「〜はありません」の短い形
     （tests/empty-no-text.js）。 */
  const FACES = [
    { id: "home",   label: "ホーム",   empty: "いま考えることはありません" },
    { id: "people", label: "人と家",   empty: "人と家はありません" },
    { id: "gifts",  label: "贈答",     empty: "贈答の記録はありません" },
    { id: "cal",    label: "暦",       empty: "行事はありません" },
    { id: "kids",   label: "子ども",   empty: "子どもの記録はありません" },
    { id: "ops",    label: "運営",     empty: "決めたことはありません" },
    { id: "ai",     label: "AI",       empty: "やりとりはありません" },
    { id: "know",   label: "知識",     empty: "知識カードはありません" },
  ];
  const faceOf = (id) => FACES.find((f) => f.id === id) || FACES[0];

  let root = null;
  let els = {};
  /* いまの面。読み直しのあとはホームから（記録ではないので残さない）。 */
  let face = "home";

  /** 上の帯（全タブで一つ。js/head.js）の持ち主が、いまこの画面か。 */
  const mine = () => KN.head.mine("living");

  function mount(el) {
    root = el;
    root.innerHTML = "";
    /* 上の帯（題・さがす・設定）はこの画面の外（js/head.js）。ここは帯より下：面の札と紙。 */
    root.append(node(html`
      <div class="stack">
        <nav class="lv-nav js-nav" aria-label="living の面"></nav>
        <div class="js-body"></div>
      </div>
    `));
    els = { nav: root.querySelector(".js-nav"), body: root.querySelector(".js-body") };
  }

  /* 題は今日（曜日つき）。living は日を選ばない席なので、押しても何も起きない。 */
  function paintTitle() {
    if (!mine()) return;
    KN.util.paintDayTitleInto(KN.head.els.dayRow, KN.util.todayKey());
  }

  function paintNav() {
    KN.ui.chipRow(els.nav, FACES.map((f) => ({ id: f.id, label: f.label })), {
      activeId: face,
      onPick: (id) => toFace(id),
    });
  }

  /** 面を替える。同じ席の中なので流さない（今日→週 と同じ。docs/living/screen.md）。 */
  function toFace(id) {
    const f = faceOf(id);
    if (f.id === face) return;
    face = f.id;
    KN.motion.fire("select");
    render();
    const sc = KN.app.scrollerOf(root);
    if (sc) sc.scrollTop = 0;
  }

  function emptyOf(f) {
    return node(html`
      <div class="empty">
        <div class="empty-art">${raw(KN.emptyArt.house)}</div>
        <h2 class="empty-title">${f.empty}</h2>
      </div>
    `);
  }

  function render() {
    if (!root) return;
    /* 暦は持たない（ノート・archive と同じ。帯の盆を透かす）。 */
    KN.head.putCal("living", null);
    paintTitle();
    paintNav();
    const f = faceOf(face);
    const sheet = node(html`<div class="tl-sheet lv-sheet" data-face="${f.id}"></div>`);
    sheet.append(emptyOf(f));
    els.body.replaceChildren(sheet);
  }

  KN.screens = KN.screens || {};
  KN.screens.living = { mount, render, face: () => face, toFace, FACES };
})();
