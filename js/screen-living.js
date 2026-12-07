/* =========================================================
   くらしノート — living の席（家・人・贈答・暦・子ども・運営・AI・知識）
   計画は docs/living/PLAN.md、決めごとは docs/living/screen.md・data.md。
   記録は KN.store.living（state の入れ物 living）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, raw, icon } = KN.util;
  const L = () => KN.store.living;

  /* ＋（ひとこと入力）の札。PLAN.md §2.1。Phase 2 は札の名を頭に付けた一行を受信箱へ入れるだけ（振り分けは Phase 4 から）。 */
  const TAGS = ["もらった", "あげた", "会った", "近況", "ほしい物", "決めた", "保留", "メモ"];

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

  /* ---------------- ホーム：受信箱（件数つきの一段。docs/living/screen.md） ---------------- */

  /** 受信箱の一段。新しい順。無ければ出さない。 */
  function inboxPart() {
    const items = L().list("inbox").sort((a, b) => (b.createdAt < a.createdAt ? -1 : b.createdAt > a.createdAt ? 1 : 0));
    if (!items.length) return null;
    const box = node(html`
      <section class="lv-inbox" aria-label="受信箱">
        <h2 class="lv-h">${icon("tray")}<span>受信箱</span><span class="lv-n">${String(items.length)}</span></h2>
        <ul class="card lv-rows"></ul>
      </section>
    `);
    const ul = box.querySelector(".lv-rows");
    items.forEach((x) => {
      const li = node(html`
        <li class="lv-row" data-id="${x.id}">
          <span class="lv-row-text">${x.text}</span>
          <span class="lv-row-when">${KN.util.formatDay(KN.util.dayKey(new Date(x.createdAt)))}</span>
          <button type="button" class="icon-btn is-sm lv-drop" aria-label="受信箱から外す">${icon("close")}</button>
        </li>
      `);
      li.querySelector(".lv-drop").addEventListener("click", () => drop(x.id));
      ul.append(li);
    });
    return box;
  }

  /* 外すは印だけ（store の remove）。5秒の「元に戻す」で印を外す（PLAN.md §2.12）。組み直しは subscribe が。 */
  function drop(id) {
    if (!L().remove("inbox", id)) return;
    KN.motion.fire("select");
    KN.ui.toast("受信箱から外しました", { action: { label: "元に戻す", onClick: () => L().restore("inbox", id) } });
  }

  /* ---------------- ＋（ひとこと入力） ---------------- */

  /** ひとことの紙。札は一つだけ選べて（もう一度押すと外れる）、入れるのは「札：ひとこと」の一行。 */
  function quick() {
    let tag = null;
    const body = node(html`
      <div class="lv-quick">
        <div class="js-tags"></div>
        <label class="field">
          <input class="input js-text" placeholder="ひとこと" aria-label="ひとこと" enterkeyhint="done"
                 autocomplete="off">
        </label>
      </div>
    `);
    const foot = node(html`
      <div class="btn-row">
        <button class="btn btn-soft js-cancel grow">キャンセル</button>
        <button class="btn btn-primary js-ok grow">入れる</button>
      </div>
    `);
    const tags = body.querySelector(".js-tags");
    const input = body.querySelector(".js-text");
    const paintTags = () => KN.ui.chipRow(tags, TAGS.map((t) => ({ id: t, label: t })), {
      activeId: tag,
      onPick: (id) => { tag = tag === id ? null : id; KN.motion.fire("select"); paintTags(); },
    });
    paintTags();
    const h = KN.ui.sheet({ title: "ひとこと", content: body, footer: foot, guard: false, as: "dialog" });
    function submit() {
      const text = input.value.trim();
      if (!text) { input.focus(); return; }
      const rec = L().add("inbox", { text: tag ? `${tag}：${text}` : text });
      h.close();
      KN.motion.fire("save");
      KN.ui.toast("受信箱に入れました", { action: { label: "元に戻す", onClick: () => L().remove("inbox", rec.id) } });
    }
    input.addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); submit(); } });
    foot.querySelector(".js-ok").addEventListener("click", submit);
    foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
    setTimeout(() => input.focus(), 0);
  }

  /** 下の帯の＋。どの面からでも同じひとこと入力。 */
  function dockButton() {
    const fab = node(html`
      <div class="quick-add">
        <button class="add-fab js-new" aria-label="ひとこと入れる">${icon("plus")}</button>
      </div>
    `);
    fab.querySelector(".js-new").addEventListener("click", quick);
    return fab;
  }

  function render() {
    if (!root) return;
    /* 暦は持たない（ノート・archive と同じ。帯の盆を透かす）。 */
    KN.head.putCal("living", null);
    paintTitle();
    paintNav();
    const f = faceOf(face);
    const sheet = node(html`<div class="tl-sheet lv-sheet" data-face="${f.id}"></div>`);
    const part = f.id === "home" ? inboxPart() : null;
    sheet.append(part || emptyOf(f));
    els.body.replaceChildren(sheet);
  }

  KN.screens = KN.screens || {};
  KN.screens.living = { mount, render, dockButton, quick, face: () => face, toFace, FACES };
})();
