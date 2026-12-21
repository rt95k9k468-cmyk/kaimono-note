/* social の席。決めごとは docs/social/screen.md・data.md、記録は KN.store.social。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, raw, icon } = KN.util;
  const L = () => KN.store.social;

  /* ＋（ひとこと入力）の札。PLAN.md §2.1。Phase 2 は札の名を頭に付けた一行を受信箱へ入れるだけ（振り分けは Phase 4 から）。 */
  const TAGS = ["もらった", "あげた", "会った", "近況", "ほしい物", "決めた", "保留", "メモ"];

  /* 面：頭の4つは帯の札、ほかは「その他」から入る頁（up＝戻る先。docs/social/screen.md）。空の題は短く（tests/empty-no-text.js）。 */
  const FACES = [
    { id: "home",   label: "ホーム",   empty: "いま考えることはありません" },
    { id: "people", label: "家族・人", empty: "家族・人はありません" },
    { id: "cal",    label: "予定",     empty: "予定はありません" },
    { id: "gifts",  label: "贈り物",   empty: "贈り物の記録はありません" },
    { id: "lists",  label: "リスト",   empty: "リストはありません" },
    { id: "more",   label: "その他" },
    ...[["anniv", "記念日", "heart"], ["info", "連絡先と置き場所", "lock"],
      ["spots", "行きたい所", "map-pin", "行きたい所はありません"], ["review", "週のふり返り", "checklist"], ["agenda", "相談したいこと", "thought"],
      ["greet", "年賀状など", "envelope-simple"], ["chart", "家族年表", "steps"], ["trip", "帰省", "map-pin"], ["staple", "毎年のこと", "repeat"],
      ["know", "ならわし", "book", "ならわしはありません"], ["ai", "AI", "sparkles", "やりとりはありません"], ["events", "出来事", "star"]].map(([id, label, ico, empty]) => ({ id, label, ico, empty, up: { events: "people", anniv: "people", chart: "people", spots: "lists", greet: "cal", trip: "cal", staple: "cal" }[id] || "more" })),
    /* 子ども・家系図は家族・人の、贈る前・相場・交際費は贈り物の頭の札から（その他と重ねない。REDESIGN 4節）。 */
    ...[["kids", "子ども", "sprout", "子どもの記録はありません", "people"], ["tree", "関係図", "tree-structure", "関係図はありません", "people"],
      ["check", "贈る前の確認", "list", "", "gifts"], ["rates", "わが家の相場", "numbers", "", "gifts"], ["expense", "交際費", "trend", "", "gifts"]].map(([id, label, ico, empty, up]) => ({ id, label, ico, empty: empty || undefined, up })),
    { id: "person", label: "人", up: "people", empty: "見つかりませんでした" }, { id: "house", label: "家", up: "people", empty: "見つかりませんでした" },
    { id: "list", label: "リスト", up: "lists", empty: "リストはありません" },
  ];
  /* その他は 夫婦で と 調べる・道具（色の台は 若竹・山吹）。家族の記録は家族・人、毎年の行事は予定の道具の列へ（REDESIGN-2 10節の1）。 */
  const MORE = [["夫婦で", "review agenda info", "kid"], ["調べる・道具", "know ai tour out", "gift"]];
  const TABS = [["home", "house"], ["people", "users-three"], ["cal", "calendar"], ["gifts", "gift"], ["lists", "list"]];
  const faceOf = (id) => FACES.find((f) => f.id === (id === "ops" ? "review" : id)) || FACES[0];

  let root = null;
  let els = {};
  /* いまの面。読み直しのあとはホームから（記録ではないので残さない）。 */
  let face = "home";
  /* 開いているリストの名前（面 list。記録ではない）。 */
  let ln = null;
  /* 広い幅（640px〜）は二段：家族・人は左に一覧・右に人か家の頁、予定は左に一覧・右に予定の紙（REDESIGN 4節）。 */
  const mq = matchMedia("(min-width: 640px)");

  /** 上の帯（全タブで一つ。js/head.js）の持ち主が、いまこの画面か。 */
  const mine = () => KN.head.mine("social");

  function mount(el) {
    root = el;
    root.innerHTML = "";
    /* 上の帯（題・さがす・設定）はこの画面の外（js/head.js）。ここは帯より下：面の札と紙。 */
    root.append(node(html`
      <div class="stack">
        <nav class="sc-nav js-nav" aria-label="social の頁">
          <div class="sc-tabs">${TABS.map(([id, ico]) => html`<button type="button" class="sc-tab" data-id="${id}">${icon(ico)}<span>${faceOf(id).label}</span></button>`)}</div>
          <button type="button" class="sc-tab is-more" data-id="more" aria-label="その他">${icon("more")}</button>
        </nav>
        <div class="js-body"></div>
      </div>
    `));
    els = { nav: root.querySelector(".js-nav"), body: root.querySelector(".js-body") };
    els.nav.addEventListener("click", (e) => { const b = e.target.closest("[data-id]"); if (b) toFace(b.dataset.id); });
    mq.addEventListener("change", render);
    /* 頁は左端から引いて戻る（設定・ノートと同じ。AUDIT A5）。引くあいだ一つ前の紙を組んで後ろに置き、戻ると決めたら組み直す。 */
    KN.edgeBack.wire({
      el: root,
      busy: () => !edgeUp() || !!document.querySelector(".sheet.is-open, .tour"),
      begin: () => {
        const prev = edgeUp(), cur = sheetNow();
        if (!prev || !cur) return null;
        const g = ghost(buildStep(prev, trail.slice(0, -1)), true);
        g.scrollTop = prev.y || 0;
        KN.edgeBack.rest(g);
        const off = () => { g.remove(); if (!els.body.querySelector(".sc-ghost")) els.body.classList.remove("is-two"); };
        return { top: cur, under: g, commit: () => { off(); back(trail.length - 1, { still: true }); }, cancel: () => { off(); KN.edgeBack.clear(cur); } };
      },
    });
  }

  /* AI の【取り込み】は、どの席・どの面・どの欄（紙・上の帯の欄も）に貼っても「返事を貼る」で読む（plan.md 取4）。一行の欄は改行を落とすので貼る前の字で。
     返事を貼る欄（自分で読む）と、受信箱から移すひとこと（data-ai="off"）は除く。紙は外を押したのと同じに閉じ、閉じきれなければ止まる。
     ほかの席からは social をホームから開き直して AI の頁へ（‹ でホーム）。席は開くまで組まないので、見張りは読み込んだときに一つ。 */
  window.addEventListener("paste", (e) => {
    const t = e.clipboardData && e.clipboardData.getData("text/plain");
    if (!t || !t.includes("【取り込み】")) return;
    if (e.target && e.target.closest && e.target.closest('[data-ai="off"], .sc-ai-in')) return;
    e.preventDefault();
    e.stopPropagation();
    if (KN.ui.closeSheets()) return;
    if (KN.app.activeScreen() !== "social") { trail = []; put({ f: "home" }); KN.app.showScreen("social"); }
    KN.socialAiUi.openPaste(t);
  }, true);

  /* 題は今日（曜日つき）。social は日を選ばない席なので、押しても何も起きない。 */
  function paintTitle() {
    if (!mine()) return;
    KN.util.paintDayTitleInto(KN.head.els.dayRow, KN.util.todayKey());
  }

  function paintNav() {
    const on = rootNow();
    els.nav.querySelectorAll("[data-id]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === on)));
  }

  /** 切り替えの帯。items は [id, 字]。 */
  function segOf(items, on, pick) {
    const el = node(html`<div class="seg sc-seg" role="group">${items.map(([id, l]) => html`<button type="button" class="seg-btn" data-id="${id}" aria-pressed="${String(id === on)}">${l}</button>`)}</div>`);
    el.addEventListener("click", (e) => { const b = e.target.closest(".seg-btn"); if (b && b.dataset.id !== on) { KN.motion.fire("select"); pick(b.dataset.id); } });
    return el;
  }

  /** 札の升（2列・絵＋字）。items は [id, 字, 絵, 件数]、pick(id)。その他と、家族・人／贈り物の頭の札で使う。 */
  function tiles(items, pick) {
    const el = node(html`<div class="sc-tiles">${items.map(([id, l, ico, n]) => html`<button type="button" class="sc-tile" data-to="${id}">${icon(ico)}<span>${l}</span>${n ? html`<span class="sc-n">${String(n)}</span>` : ""}</button>`)}</div>`);
    el.addEventListener("click", (e) => { const b = e.target.closest("[data-to]"); if (b) pick(b.dataset.to); });
    return el;
  }
  const tilesOf = (ids, n = {}) => ids.split(" ").map(faceOf).map((f) => [f.id, f.label, f.ico, n[f.id]]);

  /** その他：見出しごとの一枚の目次（色の台・名前・件数・›）。 */
  function morePart() {
    const n = { agenda: L().list("agenda").length }, w = node(html`<div class="sc-others"></div>`);
    const extra = { tour: ["使い方", "route"], out: ["書き出し", "download"] };
    const go = (id) => (id === "tour" ? tour() : id === "out" ? outSheet() : toFace(id));
    for (const [h, ids, k] of MORE) {
      const sec = partOf("", h);
      sec.append(rowsOf(ids.split(" ").map((id) => { const [l, ico] = extra[id] || [faceOf(id).label, faceOf(id).ico];
        return F().row({ lead: F().ped(k, 40, ico), title: l, go: () => go(id), attrs: { to: id },
          end: n[id] ? node(html`<span class="sc-chev"><span class="sc-n">${String(n[id])}</span>${icon("chevron")}</span>`) : undefined }); })));
      w.append(sec);
    }
    return w;
  }
  /** 道具の列（沈んだ面・絵の下に字・等幅）。家族・人・予定・贈り物の頭。 */
  const toolsOf = (items, go = toFace) => { const t = tiles(items, go); t.classList.add("is-tools", "sc-pad"); return t; };
  /** 書き出し（設定の social と同じ三つ。js/settings-social.js）。 */
  function outSheet() {
    const body = node(html`<div class="sc-form"></div>`);
    let h = null;
    for (const o of KN.socialOut || []) {
      const b = node(html`<button type="button" class="btn btn-soft">${o.title}（${o.sub}）</button>`);
      b.addEventListener("click", () => { h.close(); o.run(); });
      body.append(b);
    }
    h = KN.ui.sheet({ title: "書き出し", content: body });
  }

  /* 案内（js/tour.js。docs/social/screen.md「案内」）：どこに何を入れるか。初めて開いたとき一度と、その他の「使い方」。 */
  const at = (s) => () => document.querySelector(s), ppl = () => toFace("people");
  function tour() {
    KN.tour.start("social", [["#screen-social .sc-nav", "ここで切り替え", () => toFace("home")], ["#screen-social .sc-family", "押すとその人の頁", ppl],
      ["#screen-social .sc-home-fam ~ .sc-part", "実家・親戚・友人はここ", ppl], ["#screen-social .sc-nav [data-id=gifts]", "もらった・あげたは贈り物"],
      ["#screen-social .sc-nav [data-id=lists]", "行きたい所などはリスト"], ["#screen-social .sc-tab.is-more", "使い方は「…」"], ["#screen-social .sc-prep", "済んだら右の丸", () => toFace("home")],
      ["#dock .js-new", "思いついたら＋に一言", () => toFace("home")]].map(([s, say, go]) => ({ at: at(s), say, go })));
  }

  /* ---------------- 来た道（docs/social/screen.md「道」） ----------------
     頭は帯の札の面（ROOTS）、いまの頁は含まない。奥へ入ると積み、‹・左端・道の名・いまの札をもう一度で戻り、札を替えると空にする。
     道に居る頁へ入るときは積まずにそこまで戻る（同じ頁を二度置かない＝道の長さが深さ。人↔家で回らない）。記録ではない（読み直すとホームから）。 */
  const ROOTS = ["home", "people", "cal", "gifts", "lists", "more"];
  let trail = [];
  /** いまの一歩：面と、人・家・関係図の中心・子の段。y は離れたときの送り（戻ると読んでいた所から）。関係図は中心が違っても一つの頁。 */
  const stepNow = () => ({ f: face, pid, hid, tc, ln, ks: face === "kids" ? KN.socialKids.at() : null });
  const sameStep = (a, b) => a.f === b.f && (a.f !== "person" || a.pid === b.pid) && (a.f !== "house" || a.hid === b.hid)
    && (a.f !== "kids" || JSON.stringify(a.ks) === JSON.stringify(b.ks)) && (a.f !== "list" || a.ln === b.ln);
  function put(s) {
    face = s.f;
    if (s.f === "person") pid = s.pid; else if (s.f === "house") hid = s.hid; else if (s.f === "tree") tc = s.tc; else if (s.f === "list") ln = s.ln;
    if (s.f === "kids") KN.socialKids.at(s.ks); else KN.socialKids.leave();
  }
  /** 上の札のどれに居るか（道の頭。いまが札の面ならそれ）。 */
  const rootNow = () => (trail.length ? trail[0].f : face);
  /** 一歩の名（道の字・‹ の読み上げ）。 */
  function stepName(s) {
    const x = s.f === "person" ? L().get("people", s.pid) : s.f === "house" ? L().get("households", s.hid) : null, sec = s.f === "kids" && s.ks && s.ks.sec;
    return (x && (x.displayName || x.name)) || (sec && (KN.socialKids.SECS.find((k) => k[0] === sec) || [])[1]) || (s.f === "list" && s.ln) || faceOf(s.f).label;
  }

  /** 頁の頭：‹（一つ前へ）・来た道（押すとそこまで戻る。遠いほど淡い）・いまの題。人・家は題を頁の名前に任せ、右に「直す」。
      split は広い幅の二段の右：家族・人の頭は左の一覧なので道に出さず、‹ は一覧より奥のときだけ。 */
  function pageHead(f, path = trail, split = false) {
    const K = KN.socialKids, ks = f.id === "kids" && K.sec(), prev = path[path.length - 1];
    const label = ks ? (K.SECS.find((x) => x[0] === ks) || [])[1] : f.id === "person" || f.id === "house" ? "" : f.id === "list" ? ln : f.label;
    const shown = path.map((s, i) => !(split && !i && s.f === "people")), sep = (i) => (shown.slice(0, i).some(Boolean) ? icon("chevron", "sc-sep") : "");
    const h = node(html`<div class="sc-page-h"><button type="button" class="icon-btn js-up" aria-label="${prev ? stepName(prev) : ""}へ戻る">${icon("chevron-left")}</button><nav class="sc-trail" aria-label="来た道">${path.map((s, i) => html`<button type="button" class="sc-crumb" data-i="${String(i)}">${sep(i)}<span>${stepName(s)}</span></button>`)}${label ? html`<h2>${sep(path.length)}<span>${label}</span></h2>` : ""}</nav></div>`);
    h.querySelector(".js-up").addEventListener("click", () => back());
    h.querySelector(".sc-trail").addEventListener("click", (e) => { const b = e.target.closest(".sc-crumb"); if (b) back(+b.dataset.i); });
    h.querySelectorAll(".sc-crumb").forEach((b, i) => { b.hidden = !shown[i]; });
    if (split) h.querySelector(".js-up").hidden = path.length < 2;
    const edit = f.id === "person" ? () => personSheet(pid) : f.id === "house" ? () => houseSheet(hid) : f.id === "list" ? () => KN.socialOps.listNameSheet(ln, relist) : null;
    if (edit) { const b = node(html`<button type="button" class="btn btn-soft btn-sm js-edit">直す</button>`); b.addEventListener("click", edit); h.append(b); }
    return h;
  }

  /** いま出ている紙（動きの間だけ居る前の紙 .sc-ghost は除く）。 */
  const sheetNow = () => els.body && els.body.querySelector(":scope > .sc-sheet:not(.sc-ghost)");

  /** 面を替える（ほかの js からも）。札の面へは横へ（道を空に。流さない）、いまの札ならその頭へ戻る。ほかの頁は奥へ一歩。 */
  function toFace(id, o = {}) {
    const f = faceOf(id);
    if (!ROOTS.includes(f.id)) return enter({ ...stepNow(), f: f.id, ks: f.id === "kids" ? KN.socialKids.at() : null }, o);
    if (trail.length && trail[0].f === f.id) return back(0, o);
    if (f.id !== face) go({ f: f.id }, [], 0, o);
    return undefined;
  }
  /** 奥へ一歩。道に居る頁なら、積まずにそこまで戻る（関係図は新しい中心で）。いまの頁なら中心だけ替える。 */
  function enter(s, o = {}) {
    const cur = stepNow(), i = trail.findIndex((x) => sameStep(x, s)), old = sheetNow();
    if (sameStep(cur, s)) { if (s.f === "tree" && s.tc !== tc) { tc = s.tc; render(); } }
    else if (i >= 0) go({ ...trail[i], ...s, y: trail[i].y }, trail.slice(0, i), -1, o);
    else go(s, [...trail, { ...cur, y: old ? old.scrollTop : 0 }], 1, o);
  }
  /** 道の i 番目へ戻る（既定は一つ前。後ろは捨てる）。 */
  function back(i = trail.length - 1, o = {}) {
    if (i >= 0 && i < trail.length) go(trail[i], trail.slice(0, i), -1, o);
  }
  /** 一歩を今にして組み直す。dir：1 奥（新しい紙が右から）・-1 戻る（前の紙が右へ出る）・0 横（流さない。AUDIT A5・設定の一段と同じ
      `KN.edgeBack.push`）。o.still は指で滑らせ終えたとき（動きを足さない）。 */
  function go(s, path, dir, o = {}) {
    const old = sheetNow(), y = old ? old.scrollTop : 0;
    trail = path;
    put(s);
    KN.motion.fire("select");
    render();
    const now = sheetNow(), sc = KN.app.scrollerOf(root);
    if (sc && sc !== now) sc.scrollTop = 0;
    else if (now && dir < 0 && !now.matches(".sc-split")) now.scrollTop = s.y || 0;
    if (dir && !o.still && old && now && ![old, now].some((x) => x.matches(".sc-split"))) slide(old, now, dir, y);
  }
  /** 一歩 s の紙を組む（いまは替えない。左端で引くあいだ後ろに見せる一枚）。 */
  function buildStep(s, path) {
    const was = [trail, face, pid, hid, tc, KN.socialKids.at()];
    trail = path;
    put(s);
    try { return build(faceOf(s.f)); } finally { [trail, face, pid, hid, tc] = was; KN.socialKids.at(was[5]); }
  }
  /** 下の帯の social をもう一度：奥に居れば、いまの札の頭へ（受けたら true）。 */
  function again() { if (!trail.length) return false; back(0); return true; }
  /** リストの頁へ（リストの一覧から）。 */
  const openList = (name) => enter({ ...stepNow(), f: "list", ln: name });
  /** リストの名前を直した・消した（null）：いまの頁と道の名を合わせる。消したらリストの一覧へ。 */
  function relist(to) {
    const was = ln;
    if (to == null) { if (face === "list") toFace("lists"); return; }
    for (const x of trail) if (x.f === "list" && x.ln === was) x.ln = to;
    ln = to;
  }
  /** 紙から social の頁へ：ほかの席から来たら、道を家族・人から始める（前に居た social の道に積まない）。 */
  function toSocial() {
    if (KN.app.activeScreen() !== "social") { trail = []; put({ f: "people" }); }
    KN.app.showScreen("social");
  }
  /** 前の紙を写しとして残し、二枚を滑らせる。奥へは新しい紙が右から、戻るは前の紙が右へ出る。y は外す前の送り。 */
  function slide(old, now, dir, y) {
    ghost(old, dir > 0);
    old.scrollTop = y;
    const [top, under] = dir > 0 ? [now, old] : [old, now];
    KN.edgeBack.push(top, under, dir).then(() => { old.remove(); if (!els.body.querySelector(".sc-ghost")) els.body.classList.remove("is-two"); KN.edgeBack.clear(now); });
  }
  /** 紙を押せない写しにして、器に重ねる（under＝下に居る一枚）。 */
  function ghost(el, under) {
    el.classList.add("sc-ghost");
    el.classList.toggle("is-under", !!under);
    el.setAttribute("aria-hidden", "true");
    el.inert = true;
    els.body.classList.add("is-two");
    els.body.append(el);
    return el;
  }
  /** 左端から引けるか：一段の紙（二段でない）に ‹ が出ているとき、一つ前の一歩。 */
  function edgeUp() {
    const cur = sheetNow();
    if (!cur || cur.matches(".sc-split") || !cur.querySelector(":scope > .sc-page-h .js-up:not([hidden])")) return null;
    return trail[trail.length - 1] || null;
  }

  function emptyOf(f) {
    return node(html`
      <div class="empty">
        <div class="empty-art">${raw(KN.emptyArt.house)}</div>
        <h2 class="empty-title">${f.empty}</h2>
      </div>
    `);
  }

  /* ---------------- ホーム：受信箱（件数つきの一段。docs/social/screen.md） ---------------- */

  /** 受信箱の一段。新しい順。無ければ出さない。 */
  function inboxPart() {
    const items = L().list("inbox").sort((a, b) => (b.createdAt < a.createdAt ? -1 : b.createdAt > a.createdAt ? 1 : 0));
    if (!items.length) return null;
    const box = node(html`
      <section class="sc-inbox" aria-label="書きとめたメモ">
        <h2 class="sc-h">${icon("tray")}<span>書きとめたメモ</span><span class="sc-n">${String(items.length)}</span></h2>
        <ul class="card sc-rows"></ul>
      </section>
    `);
    const ul = box.querySelector(".sc-rows");
    items.forEach((x) => {
      /* 右は × だけ。日は副、「贈り物へ」は副の行（AUDIT A2）。 */
      const li = F().row({ title: x.text, sub: KN.util.formatDay(KN.util.dayKey(new Date(x.createdAt))), attrs: { id: x.id },
        end: node(html`<button type="button" class="icon-btn is-sm sc-drop" aria-label="メモを外す">${icon("close")}</button>`) });
      li.querySelector(".sc-drop").addEventListener("click", () => drop(x.id));
      /* もらった・あげたの行は、読めたところを入れた贈答の紙へ（保存すると受信箱から外れる）。 */
      const gt = giftTag(x.text), also = { save: () => L().remove("inbox", x.id), undo: () => L().restore("inbox", x.id) };
      const bar = li.querySelector(".sc-row-main");
      if (gt) {
        const b = node(html`<button type="button" class="btn btn-soft btn-sm sc-to-gift">贈り物へ</button>`);
        b.addEventListener("click", () => {
          const g = KN.social.parseGift(x.text.slice(gt[0].length), { ...giftCtx(), tag: gt[1] });
          giftSheet(null, g.rec, also);
        });
        bar.append(b);
      }
      /* 保留・会った・やることへ移す（AUDIT A4）。移した先で保存すると受信箱から外れる。 */
      const mv = node(html`<button type="button" class="btn btn-soft btn-sm sc-to-move">移す</button>`);
      mv.addEventListener("click", () => moveSheet(x, also));
      bar.append(mv);
      li.classList.add("has-pill");
      ul.append(li);
    });
    return box;
  }

  /** 受信箱の一行を移す先。字は頭の札（「会った：」など）を落として渡す。 */
  function moveSheet(x, also) {
    const m = /^(\S+?)：/.exec(x.text), text = m && TAGS.includes(m[1]) ? x.text.slice(m[0].length) : x.text;
    KN.ui.actionSheet([
      { label: "保留", icon: "hourglass", onPick: () => KN.socialTies.holdSheet(null, { text }, also) },
      { label: "会った", icon: "users-three", onPick: () => quick({ tag: "会った", text, also }) },
      { label: "やること", icon: "check", onPick: () => todoSheet(text, also) },
    ], "移す");
  }
  /** 手で入れる やること（提案の棚に source manual。すること・もうすぐに出る）。 */
  function todoSheet(text, also) {
    const body = node(html`
      <div class="sc-form">
        <label class="field"><span class="field-label">やること</span>
          <input class="input js-text" value="${text || ""}" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">期限</span>
          <input class="input js-date" autocomplete="off" enterkeyhint="done"></label>
      </div>
    `);
    const $ = (q) => body.querySelector(q);
    const read = () => {
      const title = $(".js-text").value.trim();
      if (!title) { $(".js-text").focus(); return null; }
      const today = KN.util.todayKey(), raw = $(".js-date").value.trim();
      const day = raw ? KN.social.parseDay(raw, today) : null;
      if (raw && !(day && day.date)) { $(".js-date").focus(); KN.ui.toast("日を読めませんでした"); return null; }
      const due = day ? day.date : null;
      return { title, why: "", owner: "self", startDate: due && due < today ? due : today, dueDate: due, status: "open", source: "manual" };
    };
    return formSheet({ kind: "suggestions", id: null, title: "やること", body, read, first: $(".js-text"), also });
  }

  /* 帰省のカード：日の前後30日の帰省の記録と、その一行の要約（AUDIT A4。紙の段と行で同じ字）。 */
  function tripsNear(s) {
    const date = s.date || s.dueDate;
    return /kisei/.test(s.cardId || "") && date ? L().list("trips").filter((t) => !t.deletedAt && t.start && Math.abs(Date.parse(t.start) - Date.parse(date)) < 30 * 864e5) : [];
  }
  function tripSay(t) {
    const x = KN.socialTies.tripLine(t);
    return [x.book && `予約 ${md(x.book)}`, x.souvenirs && `お土産${x.souvenirs}`, x.total && yen(x.total)].filter(Boolean).join("・");
  }
  /** 行の副：相手。相手の無い帰省のカードは帰省の記録の要約。 */
  const subOf = (s) => s.name || tripsNear(s).map((t) => tripSay(t) || t.name || "帰省").join("、");

  /* ---------------- いま（提案。js/social-rules.js・PLAN.md §5） ----------------
     提案は毎回計算する。反応（済・あとで・今年はしない・来年から・やめる）だけを suggestions の棚へ。 */
  const R = () => KN.socialRules;
  const STATUS_LABEL = { done: "済", snoozed: "あとで", skipThisYear: "今年はしない", fromNextYear: "来年から", never: "この先しない" };
  const ruleCtx = () => ({ people: L().list("people"), households: L().list("households"), gifts: L().list("gifts"),
    events: L().list("events"), interactions: L().list("interactions"), suggestions: L().list("suggestions"),
    customs: L().list("customs"), areas: L().list("areas"), settings: L().settings() });
  /** 一行の字：題（添え字）と、相手・持ち主・理由。 */
  const sayOf = (s) => ({ text: s.title + (s.label && !s.title.includes(s.label) ? (s.label.includes("（") ? ` ${s.label}` : `（${s.label}）`) : ""),
    tag: [s.name, ownerLabel(s.owner), ...(s.why || [])].filter(Boolean).join("・") });

  /** 行を右へ払う＝済、左＝あとで（設定 swipeAct でオフ）。縦の送り・左端（戻る）・字の選択は邪魔しない。 */
  function swipe(li, act) {
    let x0 = null, y0 = 0, dx = 0, on = false, hit = false;
    li.addEventListener("pointerdown", (e) => { x0 = e.clientX < 24 || KN.util.selecting(e) ? null : e.clientX; y0 = e.clientY; dx = 0; on = false; });
    li.addEventListener("pointermove", (e) => {
      if (x0 == null) return;
      const mx = e.clientX - x0;
      if (!on) {
        if (Math.abs(e.clientY - y0) > 10) { x0 = null; return; }
        if (Math.abs(mx) < 10) return;
        on = true; li.setPointerCapture(e.pointerId);
      }
      li.style.translate = `${(dx = mx)}px`;
    });
    const end = (e) => {
      if (on) { hit = true; li.style.translate = ""; if (e.type === "pointerup" && Math.abs(dx) >= 72) act(dx > 0 ? "done" : "later"); }
      x0 = null; on = false;
    };
    li.addEventListener("pointerup", end); li.addEventListener("pointercancel", end);
    li.addEventListener("click", (e) => { if (hit) { e.stopPropagation(); e.preventDefault(); } hit = false; }, true);
  }

  /* ---------------- ホーム：家族・もうすぐ・すること・気にかける人（docs/social/REDESIGN-2.md 4節「ホーム」） ---------------- */
  const SOON = 27;
  /** もうすぐ（今日から4週間の行事の日。済も）と、準備・確認（開いていてもうすぐに居ないもの）。 */
  function homeOf() {
    const today = KN.util.todayKey(), all = R().suggestionsOf(ruleCtx(), today, { all: true });
    const soon = KN.socialView.marks(all, today, KN.util.shiftDay(today, SOON)).filter((m) => m.kind === "due"), shown = new Set(soon.map((m) => m.s.key));
    return { today, all, soon, acts: all.filter((s) => !s.hidden && s.startDate <= today && s.cardId !== KN.socialView.KEEP && !shown.has(s.key)) };
  }
  /** 払える（右＝済・左＝あとで。設定 swipeAct でオフ）。 */
  const swipeOn = (li, act) => { li.classList.add("is-act"); if (L().settings().swipeAct !== false) swipe(li, act); };
  const actOn = (li, s) => swipeOn(li, (k) => react(s, k));
  const partOf = (cls, title, link) => node(html`<section class="sc-part ${cls}" aria-label="${title}"><h2 class="sc-h"><span>${title}</span>${link || ""}</h2></section>`);
  /** 相手の顔（人か家）か絵。 */
  const leadOf = (s, fo) => { const x = (s.personId && L().get("people", s.personId)) || (s.householdId && L().get("households", s.householdId));
    return x ? F().face(x, 40, fo) : F().ped(F().kind(s)); };

  /** すること：開いた手当て（もうすぐに居ないお礼・お返し・準備）と戻ってきた保留。顔か絵・題・相手と期限の丸薬・右に済ませる丸。
      払える。上から「今日に出す件数」、残りと待っている保留は畳む。無ければ出さない。 */
  function prepPart(H) {
    const T = KN.socialTies, { due, wait } = T.holdsOf(L().list("holds"), H.today);
    if (!H.acts.length && !due.length) return null;
    const sec = partOf("sc-prep", "すること"), lim = L().settings().todayLimit, ul = () => node(html`<ul class="card sc-rows"></ul>`), top = ul();
    const rowOf = (s) => { const d = s.dueDate || s.date, st = (s.giftId || R().isCare(s.cardId)) && stOf(s, false, H.today);
      const li = F().row({ lead: leadOf(s), title: sayOf(s).text, sub: subOf(s), pill: st || [d ? `${md(d)}まで` : "準備中", F().near(d, H.today)], end: false, go: () => suggSheet(s), cls: "sc-act", attrs: { key: s.key } });
      actOn(li, s);
      return F().dot(li, sayOf(s).text, () => react(s, "done", true)); };
    const rows = [...H.acts.map(rowOf), ...due.map((x) => T.holdRow(x, true))];
    top.append(...rows.slice(0, lim));
    sec.append(top);
    if (rows.length > lim) {
      const more = node(html`<details class="set-more sc-more"><summary>ほか${String(rows.length - lim)}件</summary></details>`), rest = ul();
      rest.append(...rows.slice(lim));
      more.append(rest);
      sec.append(more);
    }
    if (wait.length) sec.append(T.holdWait(wait));
    return sec;
  }

  /** もうすぐ：4週間の行事を日ごとの塊で3日ぶん（見直しでは全部）。同じ人・同じ日は束ねて一行（束は払わない）。頭に「すべて ›」で予定の一覧。準備が開いていれば払える。 */
  function soonPart(H = homeOf(), all) {
    if (!H.soon.length) return null;
    const sec = partOf("sc-soon", "もうすぐ", html`<button type="button" class="sc-h-link js-all">すべて${icon("chevron")}</button>`), ds = [...new Set(H.soon.map((m) => m.date))].slice(0, 3);
    sec.querySelector(".js-all").addEventListener("click", () => { calMode = "list"; calYm = calDay = ""; toFace("cal"); });
    sec.append(F().days(KN.socialView.bundle(H.soon.filter((m) => all || ds.includes(m.date))).map((m) => { const li = planRow(m, H.today);
      if (m.items.length < 2 && !m.done && !m.s.hidden && m.s.startDate <= H.today) actOn(li, m.s);
      return [m.date, li]; }), H.today));
    return sec;
  }
  /** 家族：わが家と pinned の人の顔の帯。押すと人の頁。 */
  function famPart() {
    const P = L().list("people"), ctx = { P, G: KN.social.graph(P) }, fam = familyOf(ctx), list = [...fam, ...P.filter((p) => p.pinned === true && !fam.includes(p))];
    if (!list.length) return null;
    const sec = partOf("sc-fam-band", "家族");
    sec.append(facesRow(list.map((p) => [p, ""]), { people: P }));
    return sec;
  }
  /** 気にかける人：今日の人（誕生日・命日・記念日・そういえば。もうすぐの今日の行に居るものは出さない）と次に会う人（これからのやりとりの
      「次に会ったら」）。顔・名前・何の日／いつ会う・話すこと。押すと人の頁。 */
  function carePart(H) {
    const card = { birthday: /^age\.(birthday|hatsutanjo)$/, death: /^anniv\.memorial$/ };
    const shown = (x) => H.soon.some((m) => m.date === H.today && (x.s ? m.s.key === x.s.key
      : !!card[x.kind] && !!x.person && m.s.personId === x.person.id && card[x.kind].test(m.s.cardId || "")));
    const now = KN.socialView.peopleToday(L().list("people"), H.all, H.today).filter((x) => x.kind === "keep" || !shown(x)).map((x) => {
      const n = x.person ? x.person.displayName || "" : "";
      return { ...x, name: n || x.text, sub: n && ["今日", x.text.slice(n.length).replace(/^[のに]/, "")].join("・") };
    });
    const meet = KN.socialView.nextMeet(L().list("people"), L().list("interactions"), H.today)
      .map((x) => ({ ...x, kind: "meet", name: x.person.displayName, sub: [`${KN.util.formatDay(x.date)}に会う`, ...x.asks].join("・") }));
    if (!now.length && !meet.length) return null;
    const sec = partOf("sc-people-now", "気にかける人"), ul = node(html`<ul class="card sc-rows"></ul>`);
    ul.append(...[...now, ...meet].map((x) => F().row({ lead: x.person ? F().face(x.person, 40) : F().ped(F().kind(x.s)), title: x.name, sub: x.sub,
      go: () => (x.person ? openPerson(x.person.id) : x.s && suggSheet(x.s)), attrs: { kind: x.kind } })));
    sec.append(ul);
    return sec;
  }

  /** 反応を書く（贈答のあとの済は贈答の欄を進める）。5秒の「元に戻す」。quiet は丸がもう震わせたとき。 */
  function react(s, kind, quiet) {
    const today = KN.util.todayKey(), r = R().reaction(s, kind, today);
    if (!r) return;
    let undo, recId = r.id || null;
    if (r.gift) {
      const gs = (r.gifts || [r.gift]).map((x) => ({ ...x, back: undoPatch(L().get("gifts", x.id) || {}, x.patch) }));
      for (const x of gs) L().update("gifts", x.id, x.patch);
      undo = () => { for (const x of gs) L().update("gifts", x.id, x.back); };
    } else if (r.id) {
      const back = undoPatch(L().get("suggestions", r.id) || {}, r.rec);
      L().update("suggestions", r.id, r.rec);
      undo = () => L().update("suggestions", r.id, back);
    } else {
      const x = L().add("suggestions", r.rec);
      recId = x.id;
      undo = () => L().remove("suggestions", x.id);
    }
    if (!quiet) KN.motion.fire("save");
    const msg = kind === "later" ? `${KN.util.formatDay(r.rec.snoozeUntil)}にまた出します` : kind === "skip" ? "今年は出しません"
      : kind === "nextYear" ? "来年また出します" : kind === "never" ? "この先は出しません" : "済にしました";
    const write = kind === "done" && (writeOf(s) || (recId && (() => memoOf(recId))));
    KN.ui.toast(msg, { actions: [{ label: "元に戻す", onClick: undo }, ...(write ? [{ label: "書く", onClick: write }] : [])] });
  }

  /** 一押しで済にしたあと、何をしたかを残す紙（一言の「書く」）。お礼・お返し＝その贈答、贈る行事＝あげた物、帰省＝帰省。無ければ null。 */
  function writeOf(s) {
    if (s.giftId) return (s.giftIds || []).length > 1 ? null : () => giftSheet(s.giftId);
    const occasion = R().OCCASION[s.cardId];
    if (occasion) return () => giftSheet(null, { direction: "given", occasion, personIds: s.personId ? [s.personId] : [], householdId: s.householdId || null });
    if (/kisei/.test(s.cardId || "")) return () => KN.socialTies.tripSheet(null, { start: s.date || s.dueDate || null });
    return null;
  }

  /** 書く紙の無い済：棚の一件に一言（memo。したこと）。空で保存すれば消える。 */
  function memoOf(recId) {
    const was = (L().get("suggestions", recId) || {}).memo || "";
    return KN.ui.prompt({ title: "したこと", value: was, okLabel: "保存" }).then((v) => {
      if (v == null || v === was) return;
      L().update("suggestions", recId, { memo: v });
      KN.motion.fire("save");
    });
  }

  /** 提案の棚の一件に書く（元に戻す可）。棚の id を返す。 */
  function writeRec(r, msg) {
    let id = r.id, undo;
    if (r.id) {
      const back = undoPatch(L().get("suggestions", r.id) || {}, r.rec);
      L().update("suggestions", r.id, r.rec);
      undo = () => L().update("suggestions", r.id, back);
    } else {
      const x = L().add("suggestions", r.rec);
      id = x.id;
      undo = () => L().remove("suggestions", x.id);
    }
    KN.motion.fire("save");
    KN.ui.toast(msg, { action: { label: "元に戻す", onClick: undo } });
    return id;
  }

  /** 状態の丸薬 [字, 色]（責めない言い方）。無ければ null。 */
  /* 朱は要ることだけ（REDESIGN-2 2節の2）：期限14日以内・過ぎた・予約まだ。「準備中」は紙だけ（all）。 */
  function stOf(s, done, today, all) {
    const lead = s.startDate < s.date, open = !s.hidden && s.startDate <= today;
    if (done) return [lead ? "準備完了" : "済", "done"];
    if (s.giftId) return [`${s.title} ${md(s.dueDate || s.date)}まで`, F().near(s.dueDate || s.date, today)];
    if (R().isCare(s.cardId)) return s.booked ? [s.bookedOn ? `予約 ${md(s.bookedOn)}` : "予約済", "none"] : open ? ["予約まだ", "due"] : null;
    if (lead && !open) return [`準備 ${md(s.hidden && s.snoozeUntil || s.startDate)}〜`, "none"];
    return open && lead && all ? ["準備中", "none"] : null;
  }

  /** 予定の紙の頭：種類の色の地・60px の台・「12月24日（木）・あと13日・状態」・題。 */
  function planHead(s, date, title, st) {
    const today = KN.util.todayKey(), n = date ? Math.round((Date.parse(date) - Date.parse(today)) / 864e5) : null, w = date && new Date(date + "T00:00:00Z");
    const line = [w && `${w.getUTCMonth() + 1}月${w.getUTCDate()}日（${"日月火水木金土"[w.getUTCDay()]}）`, n === 0 ? "今日" : n === 1 ? "明日" : n > 1 ? `あと${n}日` : "", st && !R().isCare(s.cardId) && st[0]].filter(Boolean).join("・");
    const body = node(html`<div class="sc-form sc-plan"><div class="sc-plan-h" data-k="${F().kind(s)}"><span class="sc-plan-w">${line ? html`<small class="sc-plan-d">${line}</small>` : ""}<span class="sc-plan-t">${title}</span></span></div></div>`);
    body.firstChild.prepend(F().ped(F().kind(s), 60));
    return body;
  }
  /* ---- 準備の一覧（docs/social/data.md「準備の一覧」）：行事と相手ごとに一つ（棚 playbooks、key＝カード|対象）。
     見本（socialSeed.prep）は写さず引き、手を入れたときに写す。済の印は発生ごと（steps[].done[発生の鍵]）＝来年は同じ一覧が空から。 ---- */
  const prepKey = (s) => { const k = String(s.key || ""), p = k.split("|"); return p.length > 2 ? p.slice(0, 2).join("|") : k; };
  const prepRec = (s) => L().list("playbooks").find((r) => !r.deletedAt && r.key === prepKey(s));
  const prepSeed = (s) => ((KN.socialSeed.prep || {})[s.cardId] || []).map(([offsetDays, text, owner]) => ({ offsetDays, text, owner }));
  /** 出す行：期限からの日の順（日の無い行は後ろ）。消した印の行は除く。 */
  function prepSteps(s) {
    const r = prepRec(s), xs = r ? (Array.isArray(r.steps) ? r.steps : []).filter((x) => x && !x.deletedAt) : prepSeed(s).map((x, i) => ({ ...x, id: `seed${i}` }));
    const n = (x) => (Number.isFinite(x.offsetDays) ? x.offsetDays : Infinity);
    return xs.map((x, i) => [x, i]).sort((a, b) => n(a[0]) - n(b[0]) || a[1] - b[1]).map((a) => a[0]);
  }
  /** 一覧を書く：無ければ見本を写して一件に。fn(steps) は写しを直す（見本の行の id は写すときに振る）。元に戻す手を返す。 */
  function prepWrite(s, fn) {
    const r = prepRec(s), was = r && JSON.parse(JSON.stringify(r.steps || []));
    const ids = new Map();
    const steps = r ? JSON.parse(JSON.stringify(r.steps || [])) : prepSeed(s).map((x, i) => { const id = KN.util.uid("st"); ids.set(`seed${i}`, id); return { ...x, id }; });
    fn(steps, (id) => ids.get(id) || id);
    if (r) { L().update("playbooks", r.id, { steps }); return () => L().update("playbooks", r.id, { steps: was }); }
    const x = L().add("playbooks", { key: prepKey(s), cardId: s.cardId || null, name: sayOf(s).text, steps });
    return () => L().remove("playbooks", x.id);
  }
  /** 準備の段の中身：行（日・すること・担当・右に済ませる丸。字を押すと直す）と「＋追加」。 */
  function prepList(s, date) {
    const wrap = node(html`<div class="sc-prep"><ul class="sc-steps"></ul></div>`), ul = wrap.firstChild;
    const paint = () => ul.replaceChildren(...prepSteps(s).map((x) => {
      const on = !!(x.done && x.done[s.key]), d = date && Number.isFinite(x.offsetDays) ? KN.social.addDays(date, x.offsetDays) : "";
      const li = node(html`<li class="sc-step-row sc-prep-row ${on ? "is-done" : ""}" data-step="${x.id}"><span class="sc-row-when sc-day">${d ? `${md(d)}まで` : ""}</span><button type="button" class="sc-prep-hit"><span class="sc-row-text">${x.text}${x.owner ? html`<span class="sc-tag">${ownerLabel(x.owner)}</span>` : ""}</span></button><button type="button" class="check" role="checkbox" aria-checked="${on ? "true" : "false"}" aria-label="${x.text}">${icon("check")}</button></li>`);
      li.querySelector(".sc-prep-hit").addEventListener("click", () => prepSheet(s, x, paint));
      li.querySelector(".check").addEventListener("click", () => {
        prepWrite(s, (steps, idOf) => { const y = steps.find((z) => z.id === idOf(x.id)); if (!y) return;
          const done = { ...(y.done || {}) }; if (on) delete done[s.key]; else done[s.key] = new Date().toISOString(); y.done = done; });
        if (!on) KN.motion.fire("check");
        paint();
      });
      return li;
    }));
    paint();
    const add = node(html`<button type="button" class="chip js-add">${icon("plus")}追加</button>`);
    add.addEventListener("click", () => prepSheet(s, null, paint));
    wrap.append(add);
    return wrap;
  }
  /** 一行を直す・追加する紙：すること・何日前（空＝日なし）・担当。直すときは頭の ⋯ から消す（印だけ。元に戻す）。 */
  function prepSheet(s, x, done) {
    let owner = x ? x.owner || null : null;
    const body = node(html`<div class="sc-form">
      <label class="field"><input class="input js-text" placeholder="すること" aria-label="すること" enterkeyhint="done" autocomplete="off" value="${x ? x.text : ""}"></label>
      <label class="field sc-prep-days"><input class="input js-days" type="text" inputmode="numeric" aria-label="何日前" value="${x && Number.isFinite(x.offsetDays) ? String(-x.offsetDays) : ""}"><span>日前</span></label>
      <div class="js-owner"></div></div>`);
    const foot = node(html`<div class="btn-row"><button type="button" class="btn btn-primary js-ok grow">${x ? "保存" : "追加"}</button></div>`);
    const paintOwner = () => KN.ui.chipRow(body.querySelector(".js-owner"), OWNERS, { activeId: owner, onPick: (id) => { owner = owner === id ? null : id; KN.motion.fire("select"); paintOwner(); } });
    paintOwner();
    const menu = x ? KN.ui.delMenu(() => prepWrite(s, (steps, idOf) => { const y = steps.find((z) => z.id === idOf(x.id)); if (y) y.deletedAt = new Date().toISOString(); }), { sheet: () => h, after: done }) : null;
    const h = KN.ui.sheet({ title: x ? "準備を直す" : "準備を追加", content: body, footer: foot, guard: false, as: "dialog", menu });
    const text = body.querySelector(".js-text");
    const fin = (undo, say) => { h.close(); done(); KN.motion.fire("save"); KN.ui.toast(say, { action: { label: "元に戻す", onClick: () => { undo(); done(); } } }); };
    const ok = () => {
      const t = text.value.trim();
      if (!t) { text.focus(); return; }
      const v = body.querySelector(".js-days").value.trim(), n = v === "" ? null : -Math.abs(Math.round(+v)), offsetDays = Number.isFinite(n) ? n : null;
      fin(prepWrite(s, (steps, idOf) => {
        const y = x && steps.find((z) => z.id === idOf(x.id));
        if (y) Object.assign(y, { text: t, offsetDays, owner });
        else steps.push({ id: KN.util.uid("st"), text: t, offsetDays, owner });
      }), x ? "保存しました" : "追加しました");
    };
    foot.querySelector(".js-ok").addEventListener("click", ok);
    text.addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); ok(); } });
    if (!x) setTimeout(() => text.focus(), 0);
    return h;
  }

  /** 予定の紙：頭（種類の色の地・台・日と状態の一行・題）→ 関係する人（担当・付き添いの印）→ 内容 → 種類ごとの段 → 準備 → 済・あとで・「…」。 */
  function suggSheet(s, host) {
    const today = KN.util.todayKey(), date = s.date || s.dueDate, body = planHead(s, date, sayOf(s).text, stOf(s, s.status === "done", today, true));
    let h = null;
    const away = (el) => { el.addEventListener("click", () => { h.close(); toSocial(); }, true); return el; };
    const P = L().list("people").filter((p) => !p.deletedAt), of = (o) => P.filter((p) => (o === "both" ? ["self", "spouse"] : [o]).some((r) => hasRole(p, r)));
    const who = [], put = (p, mark) => { const x = who.find((w) => w[0] === p); if (!x) who.push([p, mark]); else if (mark) x[1] = [x[1], mark].filter(Boolean).join("・"); };
    const tp = s.personId && P.find((p) => p.id === s.personId), hh = !tp && s.householdId && L().get("households", s.householdId);
    if (tp) put(tp, "");
    of(s.owner || "self").forEach((p) => put(p, "担当"));
    if (s.escort) of(s.escort).forEach((p) => put(p, "付き添い"));
    if (hh) body.append(away(rowsOf([F().row({ lead: F().face(hh, 40), title: hh.name, go: () => openHouse(hh.id) })])));
    if (who.length) body.append(away(facesRow(who, { people: P })));
    const card = KN.socialSeed.cards.find((c) => c.id === s.cardId);
    if (s.text) body.append(node(html`<p class="sc-say">${s.text}${card && card.source ? html` <a class="sc-src" href="${card.source}" target="_blank" rel="noopener noreferrer">${card.confidence === "公式" || card.confidence === "公的" ? "公式" : "出典"}</a>` : ""}</p>`));
    [(s.why || []).join("・"), s.noshi && `のし：${s.noshi}`].filter(Boolean).forEach((x) => body.append(node(html`<p class="sc-hint">${x}</p>`)));
    /* 種類ごとの段：健診・予防接種＝予約と付き添い、贈る行事＝贈り物の行と「＋贈り物」、お礼・お返し＝その贈答、帰省＝帰省の要約。 */
    const part = (title, ...xs) => { const sec = node(html`<section class="sc-plan-part" aria-label="${title}"><h3 class="sc-wk-h">${title}</h3></section>`); sec.append(...xs); body.append(away(sec)); };
    const add = (label, go) => { const b = node(html`<button type="button" class="chip js-add">${icon("plus")}${label}</button>`); b.addEventListener("click", go); return b; };
    const care = KN.socialKids.careBlock(s);
    if (care) body.append(care);
    const occasion = R().OCCASION[s.cardId], yr = String(date || "").slice(0, 4);
    if (s.giftId || occasion) {
      const gs = s.giftId ? (s.giftIds || [s.giftId]).map((id) => L().get("gifts", id)).filter(Boolean) : L().list("gifts").filter((g) => !g.deletedAt && g.occasion === occasion && String(g.date || "").slice(0, 4) === yr
        && (s.personId ? (g.personIds || []).includes(s.personId) : !s.householdId || g.householdId === s.householdId));
      part("贈り物", ...(gs.length ? [rowsOf(gs.map((g) => giftRow(g, true)))] : []),
        ...(s.giftId ? [] : [add("贈り物", () => giftSheet(null, { direction: "given", occasion, personIds: s.personId ? [s.personId] : [], householdId: s.householdId || null }))]));
    }
    if (/kisei/.test(s.cardId || "") && date) {
      const T = KN.socialTies, near = tripsNear(s);
      part("帰省", ...(near.length ? [rowsOf(near.map((t) => F().row({ title: t.name || "帰省", sub: tripSay(t), go: () => T.tripSheet(t.id) })))]
        : [add("帰省", () => T.tripSheet(null, { start: date }))]));
    }
    if (s.status === "done" && s.recId && !writeOf(s)) {
      const sec = node(html`<section class="sc-plan-part" aria-label="したこと"><h3 class="sc-wk-h">したこと</h3></section>`);
      const b = node(html`<button type="button" class="chip js-memo">${s.memo ? s.memo : html`${icon("plus")}メモ`}</button>`);
      b.addEventListener("click", () => { h.close(); memoOf(s.recId); });
      sec.append(b);
      body.append(sec);
    }
    if (s.key) { const sec = node(html`<section class="sc-plan-part" aria-label="準備"><h3 class="sc-wk-h">準備</h3></section>`); sec.append(prepList(s, date)); body.append(sec); }
    const foot = node(html`<div class="sc-reacts"></div>`);
    const btn = (id, label, cls) => { const b = node(html`<button type="button" class="btn ${cls}" data-react="${id}">${label}</button>`); b.addEventListener("click", () => { h.close(); react(s, id); }); foot.append(b); };
    btn("done", "済", "btn-primary");
    btn("later", "あとで", "btn-soft");
    if (!s.giftId) {
      const more = [...R().REACTIONS.slice(2), ...(s.askNever ? [{ id: "never", label: "この先しない" }] : [])];
      const b = node(html`<button type="button" class="icon-btn js-more" aria-label="ほかに">${icon("more")}</button>`);
      b.addEventListener("click", () => KN.ui.popMenu(b, more.map((k) => ({ label: k.label, onPick: () => { h.close(); react(s, k.id); } }))));
      foot.append(b);
    }
    body.append(foot);
    if (host) { host.append(body); return (h = { close() {} }); }
    h = KN.ui.sheet({ title: "予定", content: body });
    return h;
  }

  /* ---------------- 予定の面（docs/social/screen.md「予定」。見方・月・選んだ日は記録ではない：読み直すと一覧） ----------------
     月ごとに「その月の頭を今日」にして提案を引く（窓の外の月も出る）。印は行事の日と準備開始日。 */
  let calMode = "list", calYm = "", calDay = "", calKey = "", picks = [];
  const shiftYm = (ym, n) => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };
  const ymText = (ym) => `${+ym.slice(0, 4)}年${+ym.slice(5)}月`;
  const marksOfMonth = (ctx, ym) => KN.socialView.monthMarks(R().suggestionsOf(ctx, `${ym}-01`, { all: true }), ym);

  /** 月・年の送り：‹ 題 ›（あいさつ状は年ごと）。題を押すと今へ戻る。 */
  function calNav(label, onStep, onNow) {
    const nav = node(html`<div class="sc-cal-nav"><button type="button" class="icon-btn js-prev" aria-label="前">${icon("chevron-left")}</button><button type="button" class="sc-cal-title js-now">${label}</button><button type="button" class="icon-btn js-next" aria-label="次">${icon("chevron")}</button></div>`);
    nav.querySelector(".js-prev").addEventListener("click", () => onStep(-1));
    nav.querySelector(".js-next").addEventListener("click", () => onStep(1));
    nav.querySelector(".js-now").addEventListener("click", onNow);
    return nav;
  }
  /** 予定の一行：種類の色の台・題・副は相手まで（カードの説明は紙の中だけ）と要る丸薬、右は相手の顔だけ（AUDIT A2）。日付は塊（F().days）か見出しが言う。押すと予定の紙。済は薄く線。 */
  function planRow(m, today, fo) {
    const s = m.s, many = (m.items || []).length > 1, b = many && bundleSay(m), st = many ? m.done && ["済", "done"] : stOf(s, m.done, today);
    const x = m.by !== "card" && ((s.personId && L().get("people", s.personId)) || (s.householdId && L().get("households", s.householdId)));
    return F().row({ lead: F().ped(F().kind(s), 34), title: many ? b.title : sayOf(s).text, sub: [m.kind === "prep" ? "準備を始める日" : "", many ? b.sub : subOf(s) || (x && (x.displayName || x.name))].filter(Boolean).join("・"),
      pill: st, end: x ? F().face(x, 24, fo) : null, go: () => (mq.matches && face === "cal" ? ((calKey = s.key), render()) : openPlan(m)), cls: m.done ? "is-done" : "", attrs: { kind: m.kind, date: m.date, key: s.key, n: String((m.items || [m]).length) } });
  }
  /** 束の字（AUDIT A3）：同じ人＝「高橋 誠 70歳」と 誕生日・古希・知らせ、家族向け＝カードの題と 娘・息子。 */
  const partName = (s) => (/（情報）$/.test(s.title || "") ? "知らせ" : s.cardId === "age.choju" && s.label ? s.label.replace(/（.*$/, "") : s.title);
  const whoOf = (s) => s.name || ((s.householdId && L().get("households", s.householdId)) || {}).name || "";
  function bundleSay(b) {
    if (b.by !== "person") return { title: sayOf(b.s).text, sub: [...new Set(b.items.map((x) => whoOf(x.s)).filter(Boolean))].join("・"), parts: sayOf(b.s).text };
    const age = (b.items.map((x) => /^(\d+)歳$/.exec(x.s.label || "")).find(Boolean) || [])[1], parts = [...new Set(b.items.map((x) => partName(x.s)))].join("・");
    return { title: [whoOf(b.s), age && `${age}歳`].filter(Boolean).join(" "), sub: parts, parts };
  }
  /** 束なら束の紙、一件なら予定の紙。 */
  const openPlan = (m, host) => ((m.items || []).length > 1 ? bundleSheet(m, host) : suggSheet(m.s, host));
  /** 束の紙：頭（予定の紙と同じ）→ 人（同じ人の束）→ 一件ずつの行（押すと予定の紙・右に済ませる丸）。 */
  function bundleSheet(b, host) {
    const today = KN.util.todayKey(), y = bundleSay(b), body = planHead(b.s, b.date, y.title, null), P = L().list("people");
    let h = null;
    const tp = b.by === "person" && P.find((p) => p.id === b.s.personId && !p.deletedAt);
    if (tp) body.append(rowsOf([F().row({ lead: F().face(tp, 40), title: tp.displayName, go: () => { h.close(); toSocial(); openPerson(tp.id); } })]));
    body.append(rowsOf(b.items.map((x) => {
      const s = x.s, who = b.by === "card" && ((s.personId && L().get("people", s.personId)) || (s.householdId && L().get("households", s.householdId)));
      const li = F().row({ lead: who ? F().face(who, 40, { people: P }) : F().ped(F().kind(s), 34), title: who ? whoOf(s) : sayOf(s).text, pill: stOf(s, x.done, today), end: false,
        go: () => { h.close(); suggSheet(s); }, cls: x.done ? "is-done" : "", attrs: { key: s.key } });
      return x.done ? li : F().dot(li, sayOf(s).text, () => react(s, "done", true));
    })));
    if (host) { host.append(body); return (h = { close() {} }); }
    return (h = KN.ui.sheet({ title: "予定", content: body }));
  }
  /** 月の盤（ほかの暦と同じ KN.calGrid：祝日の色・今日の朱丸）。マスは字を切らず、種類の色の点（束ごと。済は灰）と、二つ以上なら件数（AUDIT A3）。
      準備開始は盤に出さない（選んだ日の一覧だけ）。押すとその日を選ぶ。 */
  function monthGrid(ym, marks, sel) {
    const sec = node(html`<section class="cal sc-month"><div class="cal-wds"></div><div class="cal-grid"></div></section>`);
    KN.calGrid.fill(sec, { year: +ym.slice(0, 4), month: +ym.slice(5) - 1, here: sel, pick: (k) => { calYm = k.slice(0, 7); calDay = k; render(); },
      mark: (k, out) => {
        const bs = out ? [] : KN.socialView.bundle((marks.get(k) || []).filter((x) => x.kind === "due").map((x) => ({ ...x, date: k }))), seen = new Set();
        const dots = bs.filter((b) => { const id = (b.done ? "-" : "") + F().kind(b.s); return !seen.has(id) && seen.add(id); }).slice(0, 3);
        return { html: dots.map((b) => `<i class="sc-pin${b.done ? " is-past" : ""}" data-k="${F().kind(b.s)}"></i>`).join("") + (bs.length > 1 ? `<i class="sc-pin-n">${bs.length}</i>` : ""),
          label: bs.map((b) => " " + (b.items.length > 1 ? bundleSay(b).title : b.s.title)).join("") };
      } });
    return sec;
  }

  /** あいさつ状：家×年の表（出した・もらった・喪中・寒中・暑中の札。押すと入れる・外す）。年賀状の宛名は CSV で。
      喪中の家は年賀状の対象から自動で外れる（出したの札は押せない）。 */
  function greetPart(ctx, y) {
    const V = KN.social, me = L().list("people").find((p) => hasRole(p, "self")), houses = L().list("households").filter((h) => !me || h.id !== me.householdId).sort((a, b) => String(a.name).localeCompare(String(b.name), "ja"));
    if (!houses.length) return emptyOf({ empty: "家はありません" });
    const to = new Set(R().sendsTo(ctx, "annual.nengajo", "sendsNengajo", y).map((h) => h.id));
    const sec = node(html`<section class="sc-part sc-greet" aria-label="あいさつ状"><ul class="card sc-rows"></ul></section>`);
    const ul = sec.querySelector(".sc-rows");
    for (const h of houses) {
      const g = V.greetingOf(h, y);
      const li = node(html`
        <li class="sc-row sc-greet-row" data-id="${h.id}">
          <button type="button" class="sc-row-hit sc-greet-name"><span class="sc-row-text">${h.name}${to.has(h.id) ? html`<span class="sc-tag">宛名に入る</span>` : ""}</span></button>
          <div class="chip-row sc-greet-chips"></div>
        </li>`);
      li.querySelector(".sc-greet-name").addEventListener("click", () => houseSheet(h.id));
      const row = li.querySelector(".sc-greet-chips");
      for (const c of V.GREETINGS) {
        const off = c.id === "nengajoSent" && !!g.mourning;
        const b = node(html`<button type="button" class="chip" data-id="${c.id}" aria-pressed="${String(!!g[c.id])}" ${off ? "disabled" : ""}>${c.label}</button>`);
        b.addEventListener("click", () => {
          const back = Array.isArray(h.greetings) ? h.greetings : [];
          L().update("households", h.id, { greetings: V.withGreeting(h, y, { [c.id]: !g[c.id] }) });
          KN.motion.fire("select");
          KN.ui.toast(`${h.name}：${c.label}${g[c.id] ? "を外しました" : ""}`, { action: { label: "元に戻す", onClick: () => L().update("households", h.id, { greetings: back }) } });
        });
        row.append(b);
      }
      ul.append(li);
    }
    const out = node(html`<button type="button" class="btn btn-soft sc-start js-address">宛名を書き出す</button>`);
    out.addEventListener("click", () => {
      const list = houses.filter((h) => to.has(h.id));
      if (!list.length) { KN.ui.toast("宛名の対象の家はありません"); return; }
      saveCsv(V.addressCsv(list), `kurashi-social-nengajo-${y}.csv`);
    });
    sec.append(out);
    return sec;
  }

  /** 家族年表：今年から10年。年ごとに、わが家の一人ずつの年齢（年末）・学年・節目と、年忌。 */
  function chartPart() {
    const V = KN.social, X = ruleCtx(), cardOf = (id) => KN.socialSeed.cards.find((c) => c.id === id);
    /* 満か数えか：人の欄（七五三）→ ならわし（その人の家 → 全体）。エンジンの basisOf と同じ。 */
    const basis = (p, k) => {
      const own = k === "shichigosan" && p.childInfo && p.childInfo.shichigosanBasis;
      return own === "kazoe" || own === "man" ? own : /数え/.test(R().ruleFor(X, cardOf(k === "longevity" ? "age.choju" : "age.shichigosan"), p.householdId)) ? "kazoe" : "man";
    };
    const today = KN.util.todayKey(), fo = { people: L().list("people"), houses: L().list("households") }, list = V.timeline(fo.people, today, 10, basis);
    if (!list.some((x) => x.rows.length || x.memorial.length)) return emptyOf({ empty: "家族の記録はありません" });
    const sec = node(html`<section class="sc-part sc-chart" aria-label="家族年表"></section>`);
    for (const x of list) {
      if (!x.rows.length && !x.memorial.length) continue;
      const box = node(html`<div class="sc-week" data-year="${x.year}"><h3 class="sc-wk-h">${`${x.year}年`}</h3><ul class="card sc-rows"></ul></div>`);
      const ul = box.querySelector(".sc-rows");
      /* 行の文法（AUDIT A2）：顔か日付の塊・名前・年齢と学年、節目は灰の丸薬（朱は要ることだけ）。 */
      for (const r of x.rows) ul.append(F().row({ lead: F().face(r.person, 40, fo), title: r.person.displayName, go: () => openPerson(r.person.id),
        sub: [`${r.age}歳`, String(r.school || "").replace(/^\d歳児$/, "")].filter(Boolean).join("・"), pill: r.marks.map((m) => [m, "none"]) }));
      for (const m of x.memorial) ul.append(F().row({ lead: F().dblock(m.date, today), title: m.person.displayName, pill: [m.label, "none"], go: () => openPerson(m.person.id) }));
      sec.append(box);
    }
    return sec;
  }

  /** 予定の面（一覧｜カレンダー）。一覧は今日から12か月、行事のある月だけ見出し（押すとその月の盤）と日付の塊の行。
      カレンダーは盤と選んだ日の行。greet はその他の「あいさつ状」（年で送る）。 */
  function calFace(greet) {
    const now = KN.util.todayKey(), nowYm = now.slice(0, 7), ctx = ruleCtx(), y = (calYm = calYm || nowYm).slice(0, 4), fo = { people: ctx.people, houses: ctx.households };
    const wrap = node(html`<div class="sc-cal" data-mode="${greet ? "greet" : calMode}"></div>`);
    const go = (ym, mode = calMode) => { calYm = ym; calDay = ""; calMode = mode; render(); };
    if (greet) { wrap.append(calNav(`${y}年`, (n) => go(shiftYm(calYm, 12 * n)), () => go(nowYm)), greetPart(ctx, +y)); return wrap; }
    wrap.append(segOf([["list", "一覧"], ["month", "カレンダー"]], calMode, (id) => { calMode = id; render(); }), toolsOf(tilesOf("greet trip staple", { staple: KN.socialTies.stapleCount() })));
    picks = [];
    const rowsAt = (marks, ok) => [...marks].flatMap(([d, xs]) => KN.socialView.bundle(xs.filter((x) => ok(x, d)).map((x) => ({ ...x, date: d })))
      .map((b) => (picks.push({ ...b, key: b.s.key }), [d, planRow(b, now, fo)])));
    if (calMode === "list") {
      /* 一覧は一度だけ引いて月に分ける（月ごとに引き直すと12回で重い。窓は1年あれば足りる：準備開始は期限より前）。 */
      const all = R().suggestionsOf(ctx, now, { all: true, horizon: 400 });
      for (let i = 0; i < 12; i++) {
        const ym = shiftYm(nowYm, i), rows = rowsAt(KN.socialView.monthMarks(all, ym), (x, d) => x.kind === "due" && d >= now), t = ym.slice(0, 4) === y ? `${+ym.slice(5)}月` : ymText(ym);
        if (!rows.length) continue;
        const sec = node(html`<section class="sc-part sc-plan-mon" data-ym="${ym}" aria-label="${t}"><h2 class="sc-h"><button type="button" class="sc-h-hit">${t}</button></h2></section>`);
        sec.querySelector(".sc-h-hit").addEventListener("click", () => go(ym, "month"));
        sec.append(F().days(rows, now));
        wrap.append(sec);
      }
      if (wrap.childElementCount < 3) wrap.append(emptyOf(faceOf("cal")));
      return wrap;
    }
    wrap.append(calNav(ymText(calYm), (n) => go(shiftYm(calYm, n)), () => go(nowYm)));
    const marks = marksOfMonth(ctx, calYm), from = calYm === nowYm ? now : "", dates = [...marks.keys()].filter((d) => d >= from);
    /* 選ぶ日：押した日、なければ（今月は今日から）次の行事の日、準備開始だけの日、今日の順。 */
    const sel = calDay.slice(0, 7) === calYm ? calDay : dates.find((d) => marks.get(d).some((x) => x.kind === "due")) || dates[0] || from;
    wrap.append(monthGrid(calYm, marks, sel));
    if (!marks.size) { wrap.append(emptyOf(faceOf("cal"))); return wrap; }
    const t = new Date(sel + "T00:00:00Z"), rows = rowsAt(marks, (x, d) => d === sel);
    const sec = partOf("sc-day-list", `${t.getUTCMonth() + 1}月${t.getUTCDate()}日（${"日月火水木金土"[t.getUTCDay()]}）`);
    sec.append(rows.length ? rowsOf(rows.map((r) => r[1])) : node(html`<p class="sc-none">予定はありません</p>`));
    wrap.append(sec);
    return wrap;
  }

  /* ---------------- 知識の面（PLAN.md §2.9） ---------------- */

  /** 知識カードの一覧：分類ごとに、題・時期・何日前から。全体で使わないものは印つき。 */
  function knowFace() {
    const ctx = ruleCtx(), region = ctx.settings.region, off = R().offIds(ctx), cards = KN.socialSeed.cards;
    const wrap = node(html`<div class="sc-know"></div>`);
    for (const cat of [...new Set(cards.map((c) => c.category))]) {
      wrap.append(infoPart(cat, cards.filter((c) => c.category === cat).map((c) => ({ lead: F().ped(F().kind(c.id), 34), text: c.title,
        tag: [R().whenOf(c, region), c.leadDays ? `${c.leadDays}日前から` : "", off.has(c.id) ? "使わない" : ""].filter(Boolean).join("・"),
        tap: () => cardSheet(c.id) }))));
    }
    return wrap;
  }

  /** カードの紙：すること・時期・のし・注・確かさと確認日・根拠、家のならわし、次の発生（押すと提案の紙）、使う・使わない。 */
  function cardSheet(id) {
    const card = KN.socialSeed.cards.find((c) => c.id === id);
    if (!card) return null;
    const ctx = ruleCtx(), today = KN.util.todayKey(), V = R();
    const body = node(html`<div class="sc-form sc-card"><p class="sc-say">${card.suggestion}</p></div>`);
    [V.whenOf(card, ctx.settings.region) + (card.leadDays ? `・${card.leadDays}日前から` : ""), card.noshi && `のし：${card.noshi}`, card.note,
      `${card.confidence}・${card.lastVerified.replace(/-0?/g, "/")}に確認`].filter(Boolean)
      .forEach((x) => body.append(node(html`<p class="sc-hint">${x}</p>`)));
    if (card.source) body.append(node(html`<a class="sc-src" href="${card.source}" target="_blank" rel="noopener noreferrer">出典</a>`));
    const rules = ctx.households.flatMap((h) => (Array.isArray(h.customs) ? h.customs : [])
      .filter((c) => c && V.keyHits(card, c.key)).map((c) => `${h.name}：${c.value || c.key}`));
    if (rules.length) body.append(node(html`<p class="sc-hint">${rules.join("、")}</p>`));
    const next = V.suggestionsOf(ctx, today, { all: true }).filter((x) => x.cardId === id).slice(0, 5);
    let h = null;
    if (next.length) {
      const ul = node(html`<div class="sc-next"></div>`);
      for (const x of next) {
        const b = node(html`<button type="button" class="btn btn-soft sc-next-row"><span>${[x.name, x.label].filter(Boolean).join(" ") || "わが家"}</span><span class="sc-hint">${[KN.util.formatDay(x.dueDate), STATUS_LABEL[x.status] || ""].filter(Boolean).join("・")}</span></button>`);
        b.addEventListener("click", () => { h.close(); suggSheet(x); });
        ul.append(b);
      }
      body.append(ul);
    }
    const chips = node(html`<div class="js-use"></div>`);
    body.append(chips);
    const isOff = () => V.offIds(ruleCtx()).has(id);
    pickChips(chips, [{ id: "on", label: "使う" }, { id: "off", label: "使わない" }], () => (isOff() ? "off" : "on"), (v) => setCardOff(card, v === "off"), false);
    h = KN.ui.sheet({ title: card.title, content: body });
    return h;
  }

  /** 全体で使う・使わない：ならわしの棚に「題：使わない」（scope global）を入れる・外す。 */
  function setCardOff(card, off) {
    /* 選んで使うカード（optIn）は既定で使わない：「使う」を入れて出す。 */
    const V = R(), ctx = ruleCtx(), val = (c) => String(c.value || "").trim();
    if (off === V.isOff(ctx, card)) return;
    const hits = L().list("customs").filter((c) => c.scope !== "household" && V.keyHits(card, c.key) && (V.NO.test(val(c)) || V.YES.test(val(c))));
    hits.forEach((c) => L().remove("customs", c.id));
    const x = off === V.offByDefault(ctx, card) ? null : L().add("customs", { scope: "global", key: V.bareTitle(card.title), value: off ? "使わない" : "使う" });
    KN.ui.toast(off ? "使わないにしました" : "使うにしました", { action: { label: "元に戻す", onClick: () => {
      if (x) L().remove("customs", x.id);
      hits.forEach((c) => L().restore("customs", c.id));
    } } });
  }

  /* 外すは印だけ（store の remove）。5秒の「元に戻す」で印を外す（PLAN.md §2.12）。組み直しは subscribe が。 */
  function drop(id) {
    if (!L().remove("inbox", id)) return;
    KN.motion.fire("select");
    KN.ui.toast("メモを外しました", { action: { label: "元に戻す", onClick: () => L().restore("inbox", id) } });
  }

  /* ---------------- ＋（ひとこと入力） ---------------- */

  /** もらった贈答に、お礼の期限・お返しの要否と期限を付ける（§5.4。ほかの向きはそのまま）。 */
  function withFollow(rec) {
    if (rec.direction !== "received") return rec;
    const f = KN.social.followOf(rec, { people: L().list("people") });
    return { ...rec, thanks: "none", thanksDue: f.thanksDue, returnPolicy: f.returnPolicy, returnDue: f.returnDue };
  }
  const giftCtx = () => ({ people: L().list("people"), households: L().list("households"), today: KN.util.todayKey() });
  const giftTag = (text) => /^(もらった|あげた)：/.exec(text);

  /** ひとことの紙。札は一つだけ選べて（もう一度押すと外れる）、入れるのは「札：ひとこと」の一行。 */
  function quick(pre) {
    let tag = (pre && pre.tag) || null;
    const also = pre && pre.also;
    const body = node(html`
      <div class="sc-quick">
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
    /* 入れた先の字と元に戻す。受信箱から移すときは、元の一行も外す（戻すと戻る）。 */
    const fin = (say, undo) => {
      h.close();
      if (also) also.save();
      KN.motion.fire("save");
      KN.ui.toast(say, { action: { label: "元に戻す", onClick: () => { undo(); if (also) also.undo(); } } });
    };
    /* AI の【取り込み】なら、紙を閉じて AI の「返事を貼る」で読む（docs/social/screen.md「AI」）。 */
    const toAi = (text) => { h.close(); KN.socialAiUi.openPaste(text); };
    function submit() {
      const text = input.value.trim();
      if (!text) { input.focus(); return; }
      if (!also && text.includes("【取り込み】")) return toAi(text);
      /* 一文に何件も（「◯◯から…、◯◯から…と…、◯◯へ…」）なら、取り込みの形にして「返事を貼る」の確かめへ（1件ずつ外せる・名前を選べる・元に戻せる）。 */
      if (!also && (!tag || tag === "もらった" || tag === "あげた")) {
        const many = KN.social.parseGifts(text, { today: KN.util.todayKey(), tag });
        if (many.gifts.length > 1) return toAi(KN.socialAi.giftsText(many));
      }
      /* もらった・あげた（札か、ことばの向き）で、向き・品・行事・相手が決まれば贈答に。足りなければ受信箱へ。 */
      if (!tag || tag === "もらった" || tag === "あげた") {
        const g = KN.social.parseGift(text, { ...giftCtx(), tag });
        if (g.ok) {
          const rec = L().add("gifts", withFollow(g.rec));
          return fin("贈り物に入れました", () => L().remove("gifts", rec.id));
        }
      }
      const tie = tag === "保留" ? KN.socialTies.quickHold(text, giftCtx()) : KN.socialTies.quickTie(tag, text, giftCtx());
      if (tie) return fin(tie.say, tie.undo);
      /* ほしい物：「山田さん 靴」のように相手が一人に決まれば、その人のほしい物へ。 */
      if (tag === "ほしい物") {
        const g = KN.social.parseGift(text, giftCtx());
        const who = g.personIds.length === 1 && !g.unknown.length && !g.ambiguous.length && g.item ? L().get("people", g.personIds[0]) : null;
        if (who) {
          const before = who.wishes || [];
          L().update("people", who.id, { wishes: [...before, { text: g.item, addedAt: KN.util.todayKey(), done: false }] });
          return fin("ほしい物に入れました", () => L().update("people", who.id, { wishes: before }));
        }
      }
      /* 受信箱から移すときに読めなければ、紙を開いたまま（受信箱に二つ目を作らない）。 */
      if (also) { input.focus(); KN.ui.toast("相手を読めませんでした"); return; }
      const rec = L().add("inbox", { text: tag ? `${tag}：${text}` : text });
      fin("メモに入れました", () => L().remove("inbox", rec.id));
    }
    input.addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); submit(); } });
    /* 貼ったときは mount の口が読む（受信箱から移すときは読まない）。 */
    if (also) input.dataset.ai = "off";
    foot.querySelector(".js-ok").addEventListener("click", submit);
    foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
    if (pre && pre.text) input.value = pre.text;
    setTimeout(() => input.focus(), 0);
  }

  /** 下の帯の＋（画面に一つ）。家族・人は追加の札、贈り物は贈り物の紙、ほかはひとこと。帯は席を移るときだけ組むので、押した時の面で決める。 */
  /* 頁ごとに足すもの（AUDIT A5・7節4「＋は下の帯へ」）。[字, 絵, 開く]。二つ以上なら選ぶ小窓。 */
  function addsOf() {
    const O = KN.socialOps, T = KN.socialTies, sp = L().list("people").find((p) => hasRole(p, "spouse") && !p.deletedAt);
    return ({ agenda: [["相談", "thought", () => O.agendaSheet(null)]], info: [["情報", "lock", () => O.infoSheet(null)]], rates: [["相場", "numbers", () => rateSheet(null)]],
      events: [["出来事", "star", () => T.eventSheet(null)]], trip: [["帰省", "map-pin", () => T.tripSheet(null)]],
      anniv: [["記念日", "heart", () => O.annivSheet(null)], sp && ["夫婦の贈り物", "gift", () => giftSheet(null, { direction: "given", personIds: [sp.id] })]].filter(Boolean),
      kids: KN.socialKids.adds() }[face]) || [];
  }
  const fabLabel = () => { const a = addsOf(); return a.length === 1 ? `${a[0][0]}を追加` : a.length ? "追加" : ({ people: "追加", person: "追加", house: "追加", gifts: "贈り物を追加", spots: "行きたい所を追加", lists: "リストに追加", list: `${ln}に追加` })[face] || "ひとこと入れる"; };
  function dockButton() {
    const fab = node(html`<div class="quick-add"><button class="add-fab js-new" aria-label="${fabLabel()}">${icon("plus")}</button></div>`);
    fab.querySelector(".js-new").addEventListener("click", () => {
      if (face === "gifts") return giftSheet(null, gf.dir && { direction: gf.dir });
      if (face === "spots") return KN.socialOps.spotSheet(null);
      if (face === "lists" || face === "list") return KN.socialOps.listSheet(null, face === "list" ? ln : null);
      const a = addsOf();
      if (a.length === 1) return a[0][2]();
      if (a.length) return KN.ui.actionSheet(a.map(([label, ico, run]) => ({ label, icon: ico, onPick: run })), "追加");
      if (!["people", "person", "house"].includes(face)) return quick();
      const self = L().list("people").some((p) => hasRole(p, "self"));
      KN.ui.actionSheet([{ label: "人を追加", icon: "plus", onPick: () => personSheet(null) }, { label: "家を追加", icon: "house", onPick: () => houseSheet(null) },
        { label: "人をまとめて", icon: "users-three", onPick: () => KN.socialIo.bulkSheet() },
        { label: "出来事を記録", icon: "star", onPick: () => KN.socialTies.eventSheet(null) }, ...(self ? [] : [{ label: "家族をまとめて入れる", icon: "users-three", onPick: setup }]),
        { label: "ひとこと", icon: "edit", onPick: () => quick() }], "追加");
    });
    return fab;
  }

  /* ---------------- 人と家（PLAN.md §2.3・docs/social/screen.md） ---------------- */

  const OWNERS = [{ id: "self", label: "自分" }, { id: "spouse", label: "妻" }, { id: "both", label: "二人" }];
  const SEXES = [{ id: "female", label: "女" }, { id: "male", label: "男" }];
  const ROLES = [{ id: "self", label: "自分" }, { id: "spouse", label: "妻" }, { id: "child", label: "子" }];
  /* つながりの種類。relations の kind は「相手は この人の kind」。 */
  const KINDS = [{ id: "parent", label: "親" }, { id: "child", label: "子" }, { id: "spouse", label: "配偶者" },
    { id: "sibling", label: "きょうだい" }];
  const kindLabel = (k) => (KINDS.find((x) => x.id === k) || { label: k }).label;
  const ownerLabel = (id) => (OWNERS.find((o) => o.id === id) || OWNERS[2]).label;
  const hasRole = (p, r) => Array.isArray(p.roles) && p.roles.includes(r);
  /* 「さがす」の字。面を替えても残し、読み直すと空から（記録ではない）。 */
  let query = "";
  /* 人の頁・家の頁：pid・hid（戻る先は来た道）。 */
  let pid = null, hid = null;
  function openPerson(id, o) { open({ f: "person", pid: id }, o); }
  function openHouse(id, o) { open({ f: "house", hid: id }, o); }
  /** 人・家・関係図へ一歩。o.list は家族・人の一覧の行から：道を家族・人だけにして入る（広い幅は右の段だけ替わる）。 */
  function open(s, o = {}) {
    if (!o.list || !trail.length) enter(s, o);
    else if (!sameStep(stepNow(), s)) go(s, [trail[0].f === "people" ? trail[0] : { f: "people", y: 0 }], 0);
  }
  const F = () => KN.socialFace;

  /** わが家の順：自分・妻・子、あとは生まれた順（分からない人は後ろ）、名前の順。 */
  function byFamily(a, b) {
    const r = (p) => (hasRole(p, "self") ? 0 : hasRole(p, "spouse") ? 1 : hasRole(p, "child") ? 2 : 3);
    return r(a) - r(b) || String(a.birthDate || "9999").localeCompare(String(b.birthDate || "9999"))
      || String(a.kana || a.displayName).localeCompare(String(b.kana || b.displayName), "ja");
  }

  /** 年齢と学年・年少〜年長（「0歳児」の字は年齢と重なるので出さない）。 */
  const ageLine = (p, t) => [KN.social.ageText(p, t), KN.social.schoolText(p, t).replace(/^\d歳児$/, "")].filter(Boolean).join("・");
  /** 自分から見た呼び方（自分なら「自分」、自分が居なければ役の名）。 */
  const relOf = (p, ctx) => { const me = ctx.G.self; return me ? (me.id === p.id ? "自分" : KN.social.kin(ctx.P, me.id, p.id, ctx.G)) : (ROLES.find((r) => hasRole(p, r.id)) || {}).label || ""; };
  /** 人の行：顔・名前・呼び方（か合った別名）と年齢。押すと人の頁。 */
  const personRow = (p, ctx, note) => F().row({ lead: F().face(p, 40, ctx.fo), title: p.displayName, attrs: { id: p.id },
    sub: [note || (ctx.G.self && ctx.G.self.id !== p.id ? relOf(p, ctx) : ""), ageLine(p, ctx.today)].filter(Boolean).join("・"), go: () => openPerson(p.id, { list: true }) });
  const rowsOf = (rows, pad) => { const ul = node(html`<ul class="card sc-rows"></ul>`), d = node(html`<div class="sc-pad"></div>`); ul.append(...rows); if (!pad) return ul; d.append(ul); return d; };
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
  /** 期限の順（期間ものは終わりの日）。 */
  const byDue = (a, b) => String(a.dueDate || a.date).localeCompare(String(b.dueDate || b.date));
  /** 家の行・家の頁の予定の字：「恵さん 66歳 12/30」「正さん お礼 12/12」（期限の日。期間ものは終わりの日）。 */
  const nextSay = (s) => [s.personId && s.name && `${String(s.name).trim().split(/\s+/).pop()}さん`, s.part === "thanks" ? s.title : s.label || s.title, md(s.dueDate || s.date)].filter(Boolean).join(" ");
  /** 家の行：重ねた顔・名前・地域と人数・次の予定の丸薬。押すと家の頁。亡くなった人は顔にも人数にも入れない。 */
  function houseRow(h, ctx, members = ctx.P.filter((p) => p.householdId === h.id)) {
    members = members.filter((p) => !p.deathDate);
    const ids = new Set(members.map((p) => p.id)), s = ctx.S.find((x) => x.householdId === h.id || ids.has(x.personId));
    const lead = node(html`<span class="sc-stack"></span>`);
    lead.append(...(members.length ? members.sort(byFamily).slice(0, 3) : [h]).map((p) => F().face(p, 40, ctx.fo)));
    return F().row({ lead, title: h.name, sub: members.length ? `${members.length}人` : "", cls: "is-house", attrs: { id: h.id },
      pill: s && F().pill(nextSay(s), "none"), go: () => openHouse(h.id, { list: true }) });
  }
  function plainPart(title, list) {
    const sec = node(html`<section class="sc-part" aria-label="${title}"><h2 class="sc-h"><span>${title}</span></h2></section>`);
    sec.append(list);
    return sec;
  }
  const startBtn = () => { const b = node(html`<button type="button" class="btn btn-primary sc-start">家族を入れる</button>`); b.addEventListener("click", () => setup()); return b; };

  /** 家族：自分・配偶者・子と、自分と同じ家の人。亡くなった人は一覧に出さない（家の頁に「故」で。AUDIT 7節6）。 */
  const familyOf = (ctx) => ctx.P.filter((p) => !p.deathDate).filter((p) => ["self", "spouse", "child"].some((r) => hasRole(p, r))
    || (ctx.G.self && ctx.G.self.householdId && p.householdId === ctx.G.self.householdId)).sort(byFamily);

  /** わが家：写真の大きなカード（3列。名前・続柄と年齢）。頭に「家のページ」。 */
  function familyPart(ctx) {
    const list = familyOf(ctx), me = ctx.G.self, home = me && ctx.H.find((h) => h.id === me.householdId);
    const sec = plainPart("わが家", list.length ? node(html`<ul class="sc-family"></ul>`) : startBtn());
    sec.classList.add("sc-home-fam");
    if (home) { const b = node(html`<button type="button" class="sc-h-link js-home">家のページ${icon("chevron")}</button>`); b.addEventListener("click", () => openHouse(home.id, { list: true })); sec.firstChild.append(b); }
    for (const p of list) {
      const li = node(html`<li><button type="button" class="card sc-fam" data-id="${p.id}"><span class="sc-fam-name">${p.displayName}</span>
        <span class="sc-fam-sub">${[relOf(p, ctx), ageLine(p, ctx.today)].filter(Boolean).join("・")}</span></button></li>`);
      li.firstChild.prepend(F().face(p, 120, ctx.fo));
      li.firstChild.addEventListener("click", () => openPerson(p.id, { list: true }));
      sec.lastChild.append(li);
    }
    return sec;
  }

  /** 実家・親戚（家の行、家の無い親戚）→ グループ（人数の多い順）→ 友人・知人。一人は一度だけ、わが家は出ない。 */
  function othersParts(ctx) {
    const seen = new Set(familyOf(ctx).map((p) => p.id)), out = [], me = ctx.G.self;
    const take = (list) => { list = list.filter((p) => !p.deathDate && !seen.has(p.id)); list.forEach((p) => seen.add(p.id)); return list; };
    const mine = (h) => ctx.P.some((p) => p.householdId === h.id && (hasRole(p, "self") || hasRole(p, "spouse")));
    const kin = ctx.H.filter((h) => !mine(h)).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)).map((h) => houseRow(h, ctx, take(ctx.P.filter((p) => p.householdId === h.id))));
    kin.push(...take(me ? ctx.P.filter((p) => KN.social.kin(ctx.P, me.id, p.id, ctx.G)) : []).sort(byFamily).map((p) => personRow(p, ctx)));
    if (kin.length) out.push(plainPart("実家・親戚", rowsOf(kin)));
    const part = (title, list) => { list = take(list).sort(byFamily); if (list.length) out.push(plainPart(title, rowsOf(list.map((p) => personRow(p, ctx))))); };
    groupsOf(ctx.P).forEach(([g]) => part(g, ctx.P.filter((p) => (p.groups || []).includes(g))));
    part("友人・知人", ctx.P);
    return out;
  }

  /** さがした結果だけ：名前・ふりがな・別名で人を、名前で家を。人の副は合った別名か、その人の家。 */
  function foundParts(ctx) {
    const hits = KN.social.findPeople(ctx.P.filter((p) => !p.deathDate), query), k = KN.util.foldKana(query);
    const hs = ctx.H.filter((h) => KN.util.foldKana(h.name).includes(k)), hn = new Map(ctx.H.map((h) => [h.id, h.name]));
    const out = [];
    if (hits.length) out.push(plainPart("人", rowsOf(hits.map((x) => personRow(x.person, ctx, x.hit || hn.get(x.person.householdId) || "")))));
    if (hs.length) out.push(plainPart("家", rowsOf(hs.map((h) => houseRow(h, ctx)))));
    return out.length ? out : [node(html`<p class="sc-none">見つかりませんでした</p>`)];
  }

  /** グループの一覧（名と人数。多い順）。 */
  function groupsOf(P) {
    const n = new Map();
    for (const p of P) for (const g of Array.isArray(p.groups) ? p.groups : []) n.set(g, (n.get(g) || 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja"));
  }

  /* 関係図（REDESIGN 4節）：中心の人から上へ二代（「上の代」で三代）・下へ一代。夫婦は横線、親子は縦線（線は CSS で、測らない）。
     本人の代は「空き｜きょうだい＋本人｜配偶者」の三つ（両脇を同じ幅にして、親の線が本人たちの真ん中に落ちる）。
     押すとその人が中心へ、中心をもう一度押すと人の頁。tc は中心（無ければ自分。中心を替えても道は積まない）。 */
  let tc = null, tUp = false, tKin = false, tSib = false;
  function openTree(id) { tSib = false; open({ f: "tree", tc: id || null }); }
  function treePart() {
    const P = L().list("people"), G = KN.social.graph(P), V = KN.social, t = KN.util.todayKey(), fo = { people: P, houses: L().list("households") };
    const c = G.byId.get(tc) || G.self;
    if (!c) return null;
    const of = (id, k) => (G.g.get(id) || []).filter((e) => e.kind === k).map((e) => G.byId.get(e.to)).filter(Boolean);
    const par = (id) => of(id, "parent").sort((a, b) => (a.sex === "male" ? 0 : 1) - (b.sex === "male" ? 0 : 1)).slice(0, 2);
    const uniq = (l) => [...new Map(l.map((x) => [x.id, x])).values()].sort(byFamily);
    const sp = of(c.id, "spouse")[0], open = tSib || tKin, shown = new Set();
    const sibs = uniq([...of(c.id, "sibling"), ...par(c.id).flatMap((x) => of(x.id, "child"))].filter((x) => x.id !== c.id && x.id !== (sp || {}).id));
    const kids = uniq([c, sp].filter(Boolean).flatMap((x) => of(x.id, "child")));
    const nodeOf = (p) => {
      shown.add(p.id);
      const me = p.id === c.id, b = node(html`<button type="button" class="sc-rm-n ${me ? "is-c" : ""}" data-id="${p.id}"><span>${p.displayName}</span><small>${(me ? ageLine(p, t) : V.kin(P, c.id, p.id, G)) || ""}</small></button>`);
      b.prepend(F().face(p, me ? 76 : 56, fo));
      return b;
    };
    const branch = (x, d) => { const b = node(html`<div class="sc-rm-b"></div>`), n = nodeOf(x), u = up(x, d); b.append(...[u, n].filter(Boolean)); return b; };
    function up(p, d) {
      const ps = d > 0 ? par(p.id).filter((x) => !shown.has(x.id)) : [];
      if (!ps.length) return null;
      const r = node(html`<div class="sc-rm-up" data-n="${ps.length}"></div>`);
      r.append(...ps.map((x) => branch(x, d - 1)));
      return r;
    }
    const set = node(html`<div class="sc-rm-set"></div>`), cn = nodeOf(c), top = up(c, tUp ? 3 : 2);
    if (open) set.append(...sibs.map(nodeOf));
    set.append(cn);
    if (!top) set.classList.add("is-top");
    const g0 = node(html`<div class="sc-rm-g0"><div class="sc-rm-x"></div></div>`);
    if (sibs.length && !open) g0.firstChild.append(node(html`<button type="button" class="sc-rm-n js-sibs" aria-label="きょうだい ${String(sibs.length)}人"><span class="sc-face" data-size="56"><b>+${String(sibs.length)}</b></span><span>きょうだい</span></button>`));
    g0.append(set, node(html`<div class="sc-rm-x ${sp ? "is-sp" : ""} ${sp && kids.length ? "has-kids" : ""}"></div>`));
    if (sp) g0.lastChild.append(nodeOf(sp));
    const w = node(html`<div class="sc-rm-wrap"><div class="sc-rm-head"><div class="js-who"></div><div class="sc-rm-opts"></div></div><div class="sc-rm"><div class="sc-rm-in"></div></div></div>`);
    const inn = w.querySelector(".sc-rm-in");
    inn.append(...[top, g0].filter(Boolean));
    if (kids.length) {
      const ks = node(html`<div class="sc-rm-set is-kids"></div>`);
      ks.style.setProperty("--k", set.childElementCount - (sp ? 0 : 1));
      ks.append(...kids.filter((k) => !shown.has(k.id)).map(nodeOf));
      inn.append(ks);
    }
    const rest = P.filter((p) => !shown.has(p.id) && G.byId.has(p.id) && V.relKey(P, c.id, p.id, G)).sort(byFamily);
    if (tKin && rest.length) { const r = node(html`<div class="sc-rm-rest"></div>`); r.append(...rest.map(nodeOf)); w.append(plainPart("ほかの親族", r)); }
    const gp3 = par(c.id).flatMap((x) => par(x.id)).some((x) => par(x.id).length);
    const opts = [["up", "上の代", gp3, tUp], ["kin", "親族も", rest.length || sibs.length, tKin]].filter((o) => o[2] || o[3]);
    w.querySelector(".sc-rm-opts").append(...opts.map(([k, l, , on]) => node(html`<button type="button" class="chip" data-o="${k}" aria-pressed="${String(!!on)}">${l}</button>`)));
    const who = uniq(P.filter((p) => (G.g.get(p.id) || []).length));
    KN.ui.chipRow(w.querySelector(".js-who"), who.map((p) => ({ id: p.id, label: p.displayName })), { activeId: c.id, onPick: (id) => go(id) });
    function go(id) { if (id === c.id) { openPerson(id); return; } tc = id; tSib = false; render(); }
    w.addEventListener("click", (e) => {
      const o = e.target.closest("[data-o]"), n = e.target.closest(".sc-rm-n");
      if (o) { if (o.dataset.o === "up") tUp = !tUp; else tKin = !tKin; render(); } else if (n && n.classList.contains("js-sibs")) { tSib = true; render(); } else if (n) go(n.dataset.id);
    });
    /* 中心を横の真ん中へ（入れた次の一拍に一度だけ測る）。 */
    requestAnimationFrame(() => { const s = w.querySelector(".sc-rm"); if (!s.isConnected) return;
      const a = cn.getBoundingClientRect(), r = s.getBoundingClientRect(); s.scrollLeft += a.left + a.width / 2 - r.left - r.width / 2; });
    return w;
  }

  /** 家族・人の面（札なしの一本）：検索 → わが家 → 実家・親戚 → グループ・友人・知人 → 関係図。検索中は結果だけ。追加は下の＋。 */
  function peopleFace() {
    const P = L().list("people"), H = L().list("households");
    if (!P.length && !H.length) { const e = emptyOf(faceOf("people")); e.append(startBtn()); return e; }
    const t = KN.util.todayKey(), ctx = { P, H, G: KN.social.graph(P), today: t, fo: { people: P, houses: H },
      S: R().suggestionsOf(ruleCtx(), t).filter((s) => s.date).sort(byDue) };
    const wrap = node(html`
      <div class="sc-people">
        <div class="sc-tools"><label class="field sc-find"><input class="input js-find" type="search" placeholder="名前で検索" aria-label="名前で検索"
          enterkeyhint="search" autocomplete="off" value="${query}"></label></div>
        <div class="js-list"></div>
      </div>
    `);
    const list = wrap.querySelector(".js-list");
    const tools = () => toolsOf([...(ctx.G.self ? [["tree", "関係図", "tree-structure"]] : []), ...tilesOf("chart events anniv")], (id) => (id === "tree" ? openTree() : toFace(id)));
    const paint = () => list.replaceChildren(...(query.trim() ? foundParts(ctx) : [tools(), familyPart(ctx), ...othersParts(ctx)]));
    wrap.querySelector(".js-find").addEventListener("input", (e) => { query = e.target.value; paint(); });
    paint();
    return wrap;
  }

  /** 次の誕生日（月日と、あと何日）。 */
  function birthNext(p, t) {
    const m = /(\d{2})-(\d{2})$/.exec(p.birthDate || p.birthMonthDay || "");
    if (!m) return null;
    const at = (y) => Date.UTC(y, +m[1] - 1, +m[2]), now = Date.parse(t), y = +t.slice(0, 4);
    return { md: `${+m[1]}/${+m[2]}`, n: Math.round(((at(y) >= now ? at(y) : at(y + 1)) - now) / 864e5) };
  }
  /** 写真の口：選ぶ → 位置の紙 → 入れる（js/social-setup.js）。 */
  const photoOf = (kind, id) => () => KN.socialSetup.pickPhoto().then((b) => KN.socialSetup.putPhoto(kind, id, b));
  /** 頁の頭の段（大きな顔か家の写真・名前・丸薬）。 */
  function hero(x, kind, pills, fo) {
    const bare = kind === "households" && !(x.photo && x.photo.id);
    const w = node(html`<div class="sc-hero" data-kind="${kind}"><div class="sc-hero-photo ${bare ? "is-bare" : ""}"><button type="button" class="js-photo ${bare ? "sc-hero-cam" : ""}" aria-label="写真">${bare ? icon("camera-plus") : ""}</button></div><h2 class="sc-hero-name">${x.deathDate ? "故 " : ""}${x.displayName || x.name}</h2><div class="sc-hero-pills"></div></div>`);
    const ph = w.firstChild, b = ph.firstChild;
    if (bare) ph.prepend(F().face(x, 120, fo)); else b.append(F().face(x, 120, fo));
    b.addEventListener("click", photoOf(kind, x.id));
    w.lastChild.append(...pills.filter((q) => q && q[0]).map(([s, tone]) => F().pill(s, tone)));
    return w;
  }
  /** 顔の列（56）：名前と添え字。押すとその人の頁。 */
  function facesRow(list, fo) {
    const ul = node(html`<ul class="sc-faces"></ul>`);
    for (const [p, sub] of list) {
      const li = node(html`<li><button type="button" data-id="${p.id}"><span>${p.displayName}</span>${sub ? html`<small>${sub}</small>` : ""}</button></li>`);
      li.firstChild.prepend(F().face(p, 56, fo));
      li.firstChild.addEventListener("click", () => openPerson(p.id));
      ul.append(li);
    }
    return ul;
  }
  /** 一行だけの近況の紙（＋メモ）。 */
  function noteSheet(p) {
    const body = node(html`<div class="sc-form"><label class="field"><span class="field-label">メモ</span><input class="input js-t" autocomplete="off" enterkeyhint="done"></label></div>`);
    const read = () => { const v = body.querySelector(".js-t").value.trim(); return v ? { updates: [...(p.updates || []), { date: KN.util.todayKey(), text: v }] } : null; };
    return formSheet({ kind: "people", id: p.id, title: p.displayName, body, read, nodel: true, first: body.querySelector(".js-t") });
  }

  /** 人の頁：顔・名前・続柄 → 誕生日／年齢／家の三つ → 家族・関係 → これから → 贈り物 → 出来事・近況・好み（あるものだけ）→ 子なら子どもの記録の四つ → ＋の小札。 */
  function personPage() {
    const p = L().get("people", pid);
    if (!p) return null;
    const t = KN.util.todayKey(), P = L().list("people"), H = L().list("households"), V = KN.social, G = V.graph(P), h = H.find((x) => x.id === p.householdId);
    const ctx = { P, H, G, today: t, fo: { people: P, houses: H } }, day = (d) => (d ? KN.util.formatDay(d) : ""), has = (x) => (x.personIds || []).includes(p.id);
    const w = node(html`<div class="sc-person"></div>`), b = birthNext(p, t), age = ageLine(p, t);
    w.append(hero(p, "people", [[relOf(p, ctx), "none"]], ctx.fo));
    const facts = node(html`<div class="sc-facts"></div>`);
    /* 亡くなった人は誕生日・年齢の代わりに 命日（年）・次の年忌（日）。 */
    const dd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.deathDate || ""), mem = dd && V.memorials(p.deathDate).find((x) => x.date >= t);
    const life = dd ? [["命日", `${+dd[2]}/${+dd[3]}`, `${dd[1]}年`], ["年忌", mem && (mem.nth === 1 ? "一周忌" : `${mem.nth}回忌`), mem && KN.util.formatDay(mem.date)]]
      : [["誕生日", b && b.md, b && (b.n ? `あと${b.n}日` : "今日")], ["年齢", age]];
    for (const [k, v, sub, go] of [...life, ["家", h && h.name, "", h && (() => openHouse(h.id))]]) {
      if (!v) continue;
      const f = document.createElement(go ? "button" : "div");
      f.className = "card sc-fact";
      f.dataset.k = k;
      f.append(node(html`<span>${k}</span>`), node(html`<b>${v}</b>`), ...(sub ? [node(html`<small>${sub}</small>`)] : []));
      if (go) f.addEventListener("click", go);
      facts.append(f);
    }
    if (facts.childElementCount) w.append(facts);
    const kin = (G.g.get(p.id) || []).map((e) => [P.find((x) => x.id === e.to), V.kin(P, p.id, e.to, G) || kindLabel(e.kind)]).filter((x) => x[0]);
    if (kin.length) {
      const sec = plainPart("家族・関係", facesRow(kin, ctx.fo));
      if (G.self) { const a = node(html`<button type="button" class="sc-h-link js-tree">関係図${icon("chevron")}</button>`); a.addEventListener("click", () => openTree(p.id)); sec.firstChild.append(a); }
      w.append(sec);
    }
    const soon = R().suggestionsOf(ruleCtx(), t).filter((s) => s.personId === p.id && s.date).sort((a, c) => a.date.localeCompare(c.date)).slice(0, 5);
    if (soon.length) w.append(plainPart("これから", F().days(KN.socialView.bundle(soon.map((s) => ({ s, date: s.date, kind: "due", done: s.status === "done" })))
      .map((b) => [b.date, F().row({ lead: F().ped(F().kind(b.s), 34), title: b.items.length > 1 ? bundleSay(b).parts : sayOf(b.s).text, go: () => openPlan(b) })]), t)));
    const gifts = L().list("gifts").filter(has).sort((a, c) => String(c.date || "").localeCompare(String(a.date || "")));
    if (gifts.length) w.append(plainPart("贈り物", rowsOf(gifts.map((g) => giftRow(g, true)))));
    const m = KN.socialTies.meetOf(p, L().list("interactions"), t);
    [["会う・連絡", [m.next && { text: "次に会う", when: day(m.next) }, m.last && { text: "前に会った", when: day(m.last) }, ...(p.askNext || []).map((x) => ({ text: x, tag: "次に会ったら話すこと" }))]],
      ["出来事", L().list("events").filter(has).map((e) => ({ text: (KN.socialTies.EVENT_KINDS.find((k) => k.id === e.kind) || { label: "出来事" }).label, when: day(e.date), tap: () => KN.socialTies.eventSheet(e.id) }))],
      ["近況", (p.updates || []).slice().reverse().map((u) => ({ text: u.text, when: day(u.date) }))],
      ["好み", [["好き", p.likes], ["苦手", p.dislikes], ["気をつけること", p.considerations]].filter((x) => (x[1] || []).length).map(([k, v]) => ({ text: k, tag: v.join("、") }))
        .concat(openWishes(p).map((x) => ({ text: x.text, tag: "ほしい物" })))],
    ].forEach(([title, rows]) => { rows = rows.filter(Boolean); if (rows.length) w.append(infoPart(title, rows)); });
    if (hasRole(p, "child")) {
      const born = /^\d{4}-/.test(p.birthDate || ""), K = KN.socialKids;
      const tl = tiles(K.SECS.filter(([id]) => born || id === "words" || id === "circle"), (sec) => K.open(p.id, sec));
      w.append(plainPart("子どもの記録", tl));
    }
    const adds = node(html`<div class="sc-adds sc-pad"><button type="button" class="chip" data-a="gift">${icon("plus")}贈り物</button><button type="button" class="chip" data-a="event">${icon("plus")}出来事</button><button type="button" class="chip" data-a="note">${icon("plus")}メモ</button></div>`);
    adds.addEventListener("click", (e) => {
      const a = (e.target.closest("[data-a]") || {}).dataset;
      if (!a) return;
      if (a.a === "gift") giftSheet(null, { personIds: [p.id] });
      else if (a.a === "event") KN.socialTies.eventSheet(null, { personIds: [p.id] });
      else noteSheet(p);
    });
    w.append(adds);
    return w;
  }

  /** 家の頁：写真・名前と丸薬 → この家の人 → 関係図・予定・贈答の台帳・あいさつ状・ならわし（あれば）→ 住所・宗派（あるものだけ畳む）。直すは紙。 */
  function housePage() {
    const h = L().get("households", hid);
    if (!h) return null;
    const t = KN.util.todayKey(), P = L().list("people"), H = L().list("households"), fo = { people: P, houses: H };
    const ms = P.filter((p) => p.householdId === h.id).sort(byFamily), ids = new Set(ms.map((p) => p.id));
    const w = node(html`<div class="sc-house"></div>`);
    w.append(hero(h, "households", [[h.owner && ownerLabel(h.owner), "none"], [h.travelTime, "none"]], fo));
    const who = plainPart("この家の人", facesRow(ms.map((p) => [p, p.deathDate ? "故" : ageLine(p, t)]), fo));
    const add = node(html`<li><button type="button" class="js-add" aria-label="${h.name}に人を足す"><span class="sc-face" data-size="56">${icon("plus")}</span><span>人</span></button></li>`);
    add.firstChild.addEventListener("click", () => personSheet(null, { householdId: h.id }));
    who.lastChild.append(add);
    w.append(who);
    const S = R().suggestionsOf(ruleCtx(), t).filter((s) => s.date && (s.householdId === h.id || ids.has(s.personId))).sort(byDue);
    const G = L().list("gifts").filter((g) => g.householdId === h.id || (g.personIds || []).some((i) => ids.has(i)));
    const cs = (Array.isArray(h.customs) ? h.customs : []).filter((c) => c && c.key), say = (c) => (c.value ? `${c.key}：${c.value}` : c.key);
    const greet = cs.find((c) => /年賀|喪中|寒中|あいさつ/.test(c.key));
    const ledger = () => { const ul = rowsOf(G.map((g) => giftRow(g, true)));
      KN.ui.sheet({ title: `${h.name}との贈り物`, content: ul }); };
    /* 予定はこの家の分を紙で（予定の札へ飛ぶと家へ戻れない。screen.md「道」）。行を押すとこの紙を閉じて予定の紙。 */
    const plans = () => { let p = null; const ul = F().days(KN.socialView.bundle(S.map((s) => ({ s, date: s.date, kind: "due", done: s.status === "done" }))).map((b) => [b.date, planRow(b, t, fo)]), t);
      ul.addEventListener("click", (e) => { if (p && e.target.closest("button")) p.close(); }, true); p = KN.ui.sheet({ title: `${h.name}の予定`, content: ul }); };
    const rows = [ms.length && ["関係図", "tree-structure", "", () => openTree(ms[0].id)], S.length && ["予定", "calendar", nextSay(S[0]), plans],
      G.length && ["贈り物の記録", "gift", `${G.length}件`, ledger], ["年賀状など", "envelope-simple", greet ? greet.value || greet.key : "", () => toFace("greet")],
      cs.length && ["ホームルール", "flag", say(cs[0]) + (cs.length > 1 ? ` ほか${cs.length - 1}` : ""), () => houseSheet(h.id)],
      (h.memo || h.hostingNote) && ["メモ", "notes", h.memo || h.hostingNote, () => houseSheet(h.id)]].filter(Boolean);
    w.append(rowsOf(rows.map(([title, ico, end, go]) => F().row({ lead: F().ped("misc", 40, ico), title, end: end || undefined, go })), 1));
    const more = HOUSE_MORE.filter(([k]) => ["address", "religion", "temple"].includes(k) && h[k]);
    if (more.length) w.append(node(html`<details class="set-more sc-more sc-pad"><summary>${[...new Set(more.map(([k, l]) => (k === "temple" ? "宗派" : l)))].join("・")}</summary><dl class="sc-dl">${more.map(([k, l]) => html`<dt>${l}</dt><dd>${h[k]}</dd>`)}</dl></details>`));
    return w;
  }

  /* ---------------- 紙（人・家を作る・直す） ---------------- */

  /** 一つだけ選ぶ札。もう一度押すと外れる（none:false なら外れない）。add があれば終わりに「＋追加」。 */
  function pickChips(host, items, get, set, none = true, add) {
    const paint = () => {
      KN.ui.chipRow(host, items, {
        activeId: get(),
        onPick: (id) => { set(none && get() === id ? null : id); KN.motion.fire("select"); paint(); },
      });
      if (add) addChip(host, add, (it) => { items.push(it); set(it.id); paint(); });
    };
    paint();
  }
  /* 候補に無い人・家を、紙を閉じずにその場で作る（作り直しに戻らせない）。名前だけで作り、くわしくは後でその人・家の紙で。
     作るのは「追加」を押した時（外の紙をキャンセルしても残る）。 */
  const newHouse = (name) => { const r = L().add("households", { name, region: L().settings().region, owner: "both" }); return { id: r.id, label: r.name, rec: r }; };
  const newPerson = (name, more) => { const r = L().add("people", { displayName: name, aliases: [], roles: [], relations: [], ...(more || {}) }); return { id: r.id, label: r.displayName, rec: r }; };
  const ADD_HOUSE = { what: "家", make: newHouse }, ADD_PERSON = { what: "人", make: newPerson };
  /** 札の列に「＋追加」を一つ（first なら頭に）。名前を訊いて make で作り、then（呼び手の手元の一覧へ）→ done（選んで塗り直す）。 */
  function addChip(host, { what, make, then, first }, done) {
    const row = host.querySelector(".chip-row") || host.appendChild(node(html`<div class="chip-row"></div>`));
    if (row.querySelector(".js-new")) return;
    const b = node(html`<button type="button" class="chip js-new">${icon("plus")}追加</button>`);
    b.addEventListener("click", async () => {
      const name = await KN.ui.prompt({ title: `${what}を追加`, label: "名前", okLabel: "追加" });
      if (!name) return;
      const it = make(name);
      KN.motion.fire("save");
      if (then) then(it);
      done(it);
    });
    if (first) row.prepend(b); else row.append(b);
  }
  const words = (s) => String(s || "").split(/[、,，]/).map((x) => x.trim()).filter(Boolean);
  const okFoot = () => node(html`
    <div class="btn-row">
      <button class="btn btn-soft js-cancel grow">キャンセル</button>
      <button class="btn btn-primary js-ok grow">保存</button>
    </div>
  `);
  /** 直した一件を元へ戻す形（直す前に無かった欄は null に）。 */
  function undoPatch(before, patch) {
    const back = {};
    for (const k of Object.keys(patch)) back[k] = Object.prototype.hasOwnProperty.call(before, k) ? before[k] : null;
    return back;
  }
  /** 紙を開き、保存で kind に書く。保存のあと「元に戻す」。 */
  function formSheet({ kind, id, title, body, read, first, watch, also, nodel, again }) {
    const was = id ? L().get(kind, id) : null;
    const foot = okFoot();
    /* 続けて：保存して、同じ向き・行事・日の次の一件の紙へ（新しく入れるときだけ）。 */
    if (!was && again) foot.querySelector(".js-ok").before(node(html`<button class="btn btn-soft js-again grow">続けて</button>`));
    let h = null;
    const menu = was && !nodel ? KN.ui.delMenu(() => { L().remove(kind, id); return () => L().restore(kind, id); }, { sheet: () => h }) : null;
    h = KN.ui.sheet({ title, content: body, footer: foot, guard: true, menu, watch });
    function submit(next) {
      const rec = read();
      if (!rec) return;
      h.close();
      KN.motion.fire("save");
      if (was) {
        const back = undoPatch(was, rec);
        L().update(kind, id, rec);
        KN.ui.toast("直しました", { action: { label: "元に戻す", onClick: () => L().update(kind, id, back) } });
      } else {
        const r = L().add(kind, rec);
        if (also) also.save();
        KN.ui.toast("足しました", { action: { label: "元に戻す", onClick: () => { L().remove(kind, r.id); if (also) also.undo(); } } });
        if (next === true) again(rec);
      }
    }
    /* 改行は次の欄へ、見えている最後の欄で保存。 */
    body.addEventListener("keydown", (e) => {
      if (e.target.tagName !== "INPUT" || !KN.util.isEnter(e)) return;
      e.preventDefault();
      const fs = [...body.querySelectorAll("input")].filter((f) => f.getClientRects().length);
      const next = fs[fs.indexOf(e.target) + 1];
      if (next) next.focus(); else submit();
    });
    foot.querySelector(".js-ok").addEventListener("click", () => submit());
    if (foot.querySelector(".js-again")) foot.querySelector(".js-again").addEventListener("click", () => submit(true));
    foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
    if (!was && first) setTimeout(() => first.focus(), 0);
    return h;
  }

  /** ほしい物（済んでいないもの）。 */
  const openWishes = (p) => (Array.isArray(p.wishes) ? p.wishes : []).filter((w) => w && w.text && !w.done);
  /** 欄の字（「、」区切り。「品 https://…」は URL つき）から ほしい物 を組み直す。前からある物の追加日・URL は残し、済んだ物はそのまま。 */
  function wishesOf(p, text) {
    const was = Array.isArray(p.wishes) ? p.wishes : [];
    const keep = was.filter((w) => w && w.done);
    const today = KN.util.todayKey();
    const now = words(text).map((tok) => {
      const m = /^(.*?)\s*(https?:\/\/\S+)$/.exec(tok);
      const t = (m ? m[1] : tok).trim(), url = m ? m[2] : "";
      const old = was.find((w) => w && !w.done && w.text === t);
      return old ? (url ? { ...old, url } : old) : { text: t, ...(url ? { url } : {}), addedAt: today, done: false };
    }).filter((w) => w.text);
    return [...keep, ...now];
  }

  function birthText(p) {
    const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.birthDate || "");
    if (b) return `${b[1]}/${+b[2]}/${+b[3]}`;
    const m = /^(\d{2})-(\d{2})$/.exec(p.birthMonthDay || "");
    return m ? `${+m[1]}/${+m[2]}` : "";
  }

  /** 人の紙。preset は新しく作るときの既定（{ householdId, roles }）。 */
  function personSheet(id, preset) {
    const d = (id && L().get("people", id)) || { displayName: "", aliases: [], roles: [], relations: [], ...(preset || {}) };
    const P = L().list("people"), H = L().list("households");
    let sex = d.sex || null, hh = d.householdId || null;
    const own = ROLES.map((r) => r.id);
    let role = (d.roles || []).find((r) => own.includes(r)) || null;
    /* 自分と妻は一人ずつ。ほかの人が持っていれば出さない。 */
    const roles = ROLES.filter((r) => r.id === "child" || r.id === role || !P.some((p) => p.id !== id && hasRole(p, r.id)));
    const body = node(html`
      <div class="sc-form">
        <label class="field"><span class="field-label">名前</span>
          <input class="input js-name" value="${d.displayName}" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">ふりがな</span>
          <input class="input js-kana" value="${d.kana || ""}" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">誕生日</span>
          <input class="input js-birth" value="${birthText(d)}" placeholder="2020/4/1・4/1" autocomplete="off" enterkeyhint="next"></label>
        <div class="field"><span class="field-label">性別</span><div class="js-sex"></div></div>
        <div class="field is-wrap"><span class="field-label">家</span><div class="js-house"></div></div>
        <div class="field"><span class="field-label">わが家での役</span><div class="js-role"></div></div>
        <label class="field"><span class="field-label">別名</span>
          <input class="input js-alias" value="${(d.aliases || []).join("、")}" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">グループ</span>
          <input class="input js-groups" value="${(d.groups || []).join("、")}" autocomplete="off" enterkeyhint="next"></label>
        <div class="js-gpick" hidden></div>
        <details class="set-more sc-more js-taste">
          <summary>好みとほしい物</summary>
          <label class="field"><span class="field-label">好き</span>
            <input class="input js-likes" value="${(d.likes || []).join("、")}" autocomplete="off" enterkeyhint="next"></label>
          <label class="field"><span class="field-label">苦手</span>
            <input class="input js-dislikes" value="${(d.dislikes || []).join("、")}" autocomplete="off" enterkeyhint="next"></label>
          <label class="field"><span class="field-label">配慮</span>
            <input class="input js-consider" value="${(d.considerations || []).join("、")}" autocomplete="off" enterkeyhint="next"></label>
          <label class="field"><span class="field-label">ほしい物</span>
            <input class="input js-wishes" value="${openWishes(d).map((w) => (w.url ? `${w.text} ${w.url}` : w.text)).join("、")}" autocomplete="off" enterkeyhint="done"></label>
        </details>
        <div class="field js-kin-f"><span class="field-label">呼び方</span><ul class="sc-kin js-kin"></ul></div>
        <div class="field"><span class="field-label">ほかの人との関係</span><ul class="sc-links js-links"></ul>
          <div class="js-kind"></div><div class="js-to" hidden></div></div>
      </div>
    `);
    const $ = (s) => body.querySelector(s);
    /* 今あるグループを札で（押すと欄に足す・外す）。打ち直しの字の揺れで見出しが分かれないように。 */
    const gIn = $(".js-groups"), gPick = $(".js-gpick"), gAll = groupsOf(P).map(([g]) => g);
    const paintG = () => { const on = new Set(words(gIn.value)); gPick.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(on.has(c.dataset.id)))); };
    if (gAll.length) {
      const row = node(html`<div class="chip-row"></div>`);
      for (const g of gAll) row.append(node(html`<button type="button" class="chip" data-id="${g}" aria-pressed="false">${g}</button>`));
      row.addEventListener("click", (e) => {
        const c = e.target.closest(".chip"); if (!c) return;
        const l = words(gIn.value), i = l.indexOf(c.dataset.id);
        if (i < 0) l.push(c.dataset.id); else l.splice(i, 1);
        gIn.value = l.join("、"); gIn.dispatchEvent(new Event("input", { bubbles: true })); KN.motion.fire("select");
      });
      gPick.append(row); gPick.hidden = false;
      gIn.addEventListener("input", paintG); paintG();
    }
    const ties = KN.socialTies.tiesFields(d);
    $(".js-taste").after(ties.el);
    $(".js-taste").open = !!(d.likes || []).length || !!(d.dislikes || []).length || !!(d.considerations || []).length || !!openWishes(d).length;
    pickChips($(".js-sex"), SEXES, () => sex, (v) => { sex = v; paintLinks(); });
    pickChips($(".js-house"), H.map((x) => ({ id: x.id, label: x.name })), () => hh, (v) => { hh = v; }, true, ADD_HOUSE);
    pickChips($(".js-role"), roles, () => role, (v) => { role = v; paintLinks(); });
    const keepRoles = (d.roles || []).filter((r) => !own.includes(r));
    const roleList = () => (role ? [...keepRoles, role] : keepRoles);

    /* つながり：この人の relations に書く。相手の側に書かれた線・続柄から出る線は × なしで見せる（直すのは相手の紙で）。
       呼び方は、いま選んでいる形で組み直して見せる。 */
    const me = id || "lp-new";
    let rels = (Array.isArray(d.relations) ? d.relations : []).filter((r) => r && r.toPersonId).map((r) => ({ ...r }));
    let kind = null;
    const nameOf = new Map(P.map((p) => [p.id, p.displayName]));
    const draft = () => [...P.filter((p) => p.id !== me),
      { ...d, id: me, sex, roles: roleList(), relations: rels, deletedAt: null }];
    function paintLinks() {
      const all = draft(), G = KN.social.graph(all), edges = G.g.get(me) || [];
      const mine = new Set(rels.map((r) => r.toPersonId));
      $(".js-links").replaceChildren(...edges.map((e) => {
        const li = node(html`
          <li><span class="sc-k">${kindLabel(e.kind)}</span><span class="grow">${nameOf.get(e.to) || ""}</span>
            ${mine.has(e.to) ? html`<button type="button" class="icon-btn is-sm js-x" aria-label="つながりを外す">${icon("close")}</button>` : ""}</li>
        `);
        const x = li.querySelector(".js-x");
        if (x) x.addEventListener("click", () => { rels = rels.filter((r) => r.toPersonId !== e.to); KN.motion.fire("select"); paintLinks(); });
        return li;
      }));
      const vs = KN.social.views(all, me);
      $(".js-kin").replaceChildren(...vs.map((v) => node(html`
        <li><span class="sc-k">${v.viewerIds.map((i) => nameOf.get(i) || "").join("・")}</span><span>${v.term}</span></li>
      `)));
      $(".js-kin-f").hidden = !vs.length;
      paintTo(new Set(edges.map((e) => e.to)));
    }
    /* 種類を選ぶと、まだつながっていない人の札。選べば線を足して種類は外れる。 */
    function paintTo(linked) {
      const host = $(".js-to"), cand = P.filter((p) => p.id !== me && !linked.has(p.id)).sort(byFamily);
      host.hidden = !kind;
      if (host.hidden) return;
      const link = (pid) => { rels.push({ toPersonId: pid, kind }); kind = null; KN.motion.fire("select"); paintKind(); paintLinks(); };
      KN.ui.chipRow(host, cand.map((p) => ({ id: p.id, label: p.displayName })), { activeId: null, onPick: link });
      /* 人の多い横送りの列なので、作る口は頭に。 */
      addChip(host, { ...ADD_PERSON, first: true, then: (it) => { P.push(it.rec); nameOf.set(it.id, it.label); } }, (it) => link(it.id));
    }
    const paintKind = () => pickChips($(".js-kind"), KINDS, () => kind, (v) => { kind = v; paintLinks(); });
    paintKind();
    paintLinks();

    const read = () => {
      const name = $(".js-name").value.trim();
      if (!name) { $(".js-name").focus(); return null; }
      const birth = KN.social.parseBirth($(".js-birth").value);
      if (!birth) { $(".js-birth").focus(); KN.ui.toast("誕生日を読めませんでした"); return null; }
      return { displayName: name, kana: $(".js-kana").value.trim(), ...birth, sex, householdId: hh, roles: roleList(),
        aliases: words($(".js-alias").value), groups: words($(".js-groups").value), relations: rels,
        likes: words($(".js-likes").value), dislikes: words($(".js-dislikes").value), considerations: words($(".js-consider").value),
        wishes: wishesOf(d, $(".js-wishes").value), ...ties.read() };
    };
    return formSheet({ kind: "people", id, title: id ? d.displayName : "人を追加", body, read, first: $(".js-name"),
      watch: () => JSON.stringify(rels) });
  }

  /** 家の紙。くわしく（住所・所要時間・宗派・菩提寺・もてなし・メモ）は畳む。 */
  const HOUSE_MORE = [["address", "住所"], ["travelTime", "わが家からの時間"], ["religion", "宗派"], ["temple", "菩提寺"],
    ["hostingNote", "来たときのもてなし"], ["memo", "メモ"]];
  /* 家の紙は 名前・担当・住所・ホームルール・メモ。ほかの4つ（時間・宗派・菩提寺・もてなし）は値のある家だけ出す。
     出さない欄は rec に入れない（update は足し合わせなので記録は残る。REDESIGN-2 11節）。 */
  function houseSheet(id) {
    const d = (id && L().get("households", id)) || { name: "", region: L().settings().region, owner: "both" };
    let region = d.region || L().settings().region, owner = d.owner || "both";
    const body = node(html`
      <div class="sc-form">
        <label class="field"><span class="field-label">名前</span>
          <input class="input js-name" value="${d.name}" autocomplete="off" enterkeyhint="next"></label>
        <div class="field"><span class="field-label">担当</span><div class="js-owner"></div></div>
      </div>
    `);
    const $ = (s) => body.querySelector(s);
    /* ならわし：「お歳暮：やらない、年賀状：送る」のように、「、」区切りで一つずつ。欄はいつも出し、空のまま（前も無い）なら書かない。 */
    const rules = (Array.isArray(d.customs) ? d.customs : []).filter((c) => c && c.key);
    const fs = [...HOUSE_MORE.filter(([k]) => k !== "memo" && (k === "address" || d[k])).map(([k, l]) => [k, l, d[k] || ""]),
      ["customsText", "ホームルール", rules.map((c) => (c.value ? `${c.key}：${c.value}` : c.key)).join("、")], ["memo", "メモ", d.memo || ""]];
    for (const [k, label, v] of fs) body.append(node(html`<label class="field"><span class="field-label">${label}</span><input class="input" data-k="${k}" value="${v}" autocomplete="off" enterkeyhint="next"></label>`));
    /* 結婚した日：親の家（と値のある家）だけ。親の銀婚式・金婚式のカードが読む。空でよい。 */
    const wed = d.weddingDate || (id && R().parentsHouse(ruleCtx(), id)) ? node(html`<label class="field"><span class="field-label">結婚した日</span>
      <input class="input js-wed" value="${/^\d{4}-\d{2}-\d{2}$/.test(d.weddingDate || "") ? d.weddingDate.replace(/-0?/g, "/") : ""}" placeholder="1980/4/29" autocomplete="off" enterkeyhint="next"></label>`) : null;
    if (wed) body.insertBefore(wed, body.lastElementChild);
    pickChips($(".js-owner"), OWNERS, () => owner, (v) => { owner = v; }, false);
    const read = () => {
      const name = $(".js-name").value.trim();
      if (!name) { $(".js-name").focus(); return null; }
      const rec = { name, region, owner };
      if (wed) {
        const w = KN.social.parseDay($(".js-wed").value, KN.util.todayKey());
        if (!w) { $(".js-wed").focus(); KN.ui.toast("日を読めませんでした"); return null; }
        rec.weddingDate = w.date;
      }
      body.querySelectorAll("[data-k]").forEach((f) => { rec[f.dataset.k] = f.value.trim(); });
      if (rec.customsText || rules.length) rec.customs = words(rec.customsText).map((x) => {
        const [key, ...v] = x.split(/[：:]/);
        return { scope: "household", householdId: id || null, key: key.trim(), value: v.join("：").trim() };
      }).filter((c) => c.key);
      delete rec.customsText;
      return rec;
    };
    return formSheet({ kind: "households", id, title: id ? d.name : "家を追加", body, read, first: $(".js-name") });
  }

  /* ---------------- 贈答（PLAN.md §2.4・docs/social/screen.md） ---------------- */

  /* 絞り込み。記録ではない（読み直すと空）。 */
  let gf = {}, gfOpen = false;
  const yen = (n) => (typeof n === "number" ? "¥" + n.toLocaleString("ja-JP") : "");
  const dirLabel = (d) => (KN.social.DIRECTIONS.find((x) => x.id === d) || { label: "" }).label;

  /** 何人でも選べる札（押すたび入れる・外す）。add があれば終わりに「＋追加」（作った人は選んだ形で）。 */
  function multiChips(host, items, picked, onChange, add) {
    const row = node(html`<div class="chip-row"></div>`);
    for (const c of items) {
      const b = node(html`<button type="button" class="chip" data-id="${c.id}" aria-pressed="${String(picked.has(c.id))}">${c.label}</button>`);
      b.addEventListener("click", () => {
        if (picked.has(c.id)) picked.delete(c.id); else picked.add(c.id);
        b.setAttribute("aria-pressed", String(picked.has(c.id)));
        KN.motion.fire("select");
        if (onChange) onChange();
      });
      row.append(b);
    }
    host.replaceChildren(row);
    if (add) addChip(host, add, (it) => { items.push(it); picked.add(it.id); multiChips(host, items, picked, onChange, add); if (onChange) onChange(); });
  }

  /** 最近の贈り物に出た相手・行事（新しい順・重ならない・n 件）。無ければ空。 */
  function recentOf(pick, n) {
    const out = [];
    for (const g of L().list("gifts").slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))) {
      for (const v of pick(g)) if (v && !out.includes(v)) out.push(v);
      if (out.length >= n) break;
    }
    return out.slice(0, n);
  }
  /* お礼（しない＝お礼はしないと決めた。済と同じく段を進める）・お返しの段（空＝まだ。データの returnStage は data.md）。 */
  const THANKS = [{ id: "none", label: "まだ" }, { id: "done", label: "済み" }, { id: "skip", label: "しない" }];
  const RSTAGES = [{ id: "", label: "まだ" }, { id: "considering", label: "考え中" }, { id: "arranged", label: "手配済" }, { id: "done", label: "済んだ" }];
  const OCC_TOP = ["誕生日", "クリスマス", "お年玉", "お中元", "お歳暮", "母の日", "父の日", "その他"];
  const occTop = () => [...new Set([...recentOf((g) => [g.occasion], 4), ...OCC_TOP])].slice(0, 8);
  /** 相手の「よく使う」：最近の贈り物の人、足りなければ家族の並びから（6人まで）。 */
  const whoTop = (P) => [...new Set([...recentOf((g) => g.personIds || [], 6).filter((x) => P.some((p) => p.id === x)), ...P.map((p) => p.id)])].slice(0, 6);
  const whoItems = (P) => P.map((p) => ({ id: p.id, label: p.displayName, hay: [p.kana, ...(p.aliases || [])].join(" ") }));

  /** 札の壁を縮める：よく使う分と選んだ分だけ出し、「ほか」で全部（人は さがす つき）。
      many＝何人でも。get/set は一つだけ選ぶとき、picked は何人でも。記録ではない（開き・字は組み直しで消える）。 */
  function fewChips(host, items, top, { picked, get, set, onChange, find, must, add }) {
    let open = false, q = "";
    const on = (id) => (picked ? picked.has(id) : get() === id);
    const fk = (t) => String(t || "").normalize("NFKC").toLowerCase();
    const hit = (c) => !q || fk(c.label).includes(fk(q)) || (c.hay && fk(c.hay).includes(fk(q)));
    const paint = () => {
      const keep = new Set(top);
      const shown = items.filter((c) => (open ? hit(c) : keep.has(c.id) || on(c.id)));
      const row = node(html`<div class="chip-row"></div>`);
      for (const c of shown) {
        const b = node(html`<button type="button" class="chip" data-id="${c.id}" aria-pressed="${String(on(c.id))}">${c.label}</button>`);
        b.addEventListener("click", () => {
          if (picked) { if (picked.has(c.id)) picked.delete(c.id); else picked.add(c.id); } else set(!must && get() === c.id ? null : c.id);
          KN.motion.fire("select");
          if (onChange) onChange();
          paint();
        });
        row.append(b);
      }
      const rest = items.length - items.filter((c) => keep.has(c.id) || on(c.id)).length;
      if (rest > 0 || open) {
        const m = node(html`<button type="button" class="chip" aria-expanded="${String(open)}">${open ? "閉じる" : "ほか"}</button>`);
        m.addEventListener("click", () => { open = !open; q = ""; paint(); });
        row.append(m);
      }
      const kids = [row];
      if (open && find) {
        const inp = node(html`<input class="input" type="search" value="${q}" placeholder="さがす" autocomplete="off" enterkeyhint="search" aria-label="さがす">`);
        inp.addEventListener("input", () => { q = inp.value; const pos = inp.selectionStart; paint(); const n = host.querySelector("input"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } });
        kids.unshift(inp);
      }
      host.replaceChildren(...kids);
      if (add) addChip(host, add, (it) => {
        items.push(it);
        if (picked) picked.add(it.id); else set(it.id);
        if (onChange) onChange();
        paint();
      });
    };
    paint();
  }

  /** 金額の欄を読む：空は null、「3,000円」「¥3000」→ 3000、読めなければ undefined。 */
  function parseYen(s) {
    const t = String(s || "").normalize("NFKC").replace(/[¥￥,\s円]/g, "");
    if (!t) return null;
    return /^\d+$/.test(t) ? +t : undefined;
  }

  /** 贈答の状態の丸薬：もらったのお礼・お返し（期限つき）。済んだもの・ほかの向きは null。 */
  function giftPill(g) {
    const st = KN.social.stageOf(g), d = KN.social.dueOf(g), at = d ? ` ${md(d)}まで` : "";
    if (st === "thanks") return [at ? "お礼" + at : "お礼まだ", d ? F().near(d, KN.util.todayKey()) : "due"];
    if (st === "arranged") return ["手配済", "none"];
    return st === "consider" || (st === "thanked" && g.returnPolicy === "required") ? [at ? "お返し" + at : "お返し検討", "none"] : null;
  }
  /** 贈答の一行：顔（同じ家の二人以上なら家の名と顔）・品・相手と行事と日（all なら向きの字）・右に金額。押すと紙。
      step（お礼・お返し）なら丸薬は副の行・右は済ませる丸＝次の段（払っても同じ・元に戻す可）。on は日の無い品の行事の日（見るだけ）。 */
  function giftRow(g, all, step, fo = { people: L().list("people"), houses: L().list("households") }, on) {
    const V = KN.social, ps = fo.people.filter((p) => (g.personIds || []).includes(p.id)), h = fo.houses.find((x) => x.id === g.householdId);
    const one = ps.length > 1 && h && ps.every((p) => p.householdId === h.id), x = one ? h : ps[0] || h, occ = on ? `${g.occasion}（${md(on)}）` : g.occasion;
    /* 右は一つ（金額か済ませる丸）。お礼・お返しの丸薬と向きの字は副の行（AUDIT A2）。 */
    const pl = step ? giftPill(g) : all && node(html`<i class="sc-dir" data-dir="${g.direction}">${dirLabel(g.direction)}</i>`);
    const li = F().row({ lead: x ? F().face(x, 40, fo) : F().ped("gift"), title: g.item || occ,
      sub: [one ? h.name : ps.map((p) => p.displayName).join("・") || (h && h.name), g.item && occ, g.date && md(g.date)].filter(Boolean).join("・"),
      pill: pl, end: (!step && yen(g.amount)) || (step ? false : null), go: () => giftSheet(g.id), cls: "sc-gift", attrs: { id: g.id } });
    if (!step) return li;
    const act = (k) => { const nx = k === "done" && V.nextStep(g); if (!nx) return;
      const back = undoPatch(g, nx.patch);
      L().update("gifts", g.id, nx.patch);
      KN.motion.fire("save");
      /* お礼した・手配した・済んだ のあとは「書く」で紙へ（お礼にしたこと・お返しにしたもの）。 */
      const write = nx.patch.thanks === "done" || ["arranged", "done"].includes(nx.patch.returnStage);
      KN.ui.toast(`${V.STAGES.find((s) => s.id === V.stageOf({ ...g, ...nx.patch })).label}にしました`,
        { actions: [{ label: "元に戻す", onClick: () => L().update("gifts", g.id, back) }, ...(write ? [{ label: "書く", onClick: () => giftSheet(g.id) }] : [])] });
    };
    if (L().settings().swipeAct !== false) swipe(li, act);
    return F().dot(li, g.item || occ, () => act("done"));
  }

  /** お礼・お返しの束（同じ日・同じ相手・同じ段の二件以上）：題は品を並べ、済ませる丸・払いで全部を次の段へ（元に戻すも全部）。押すと一件ずつの紙。 */
  function giftsRow(gs, fo) {
    const V = KN.social, g = gs[0], ps = fo.people.filter((p) => (g.personIds || []).includes(p.id)), h = fo.houses.find((x) => x.id === g.householdId);
    const one = ps.length > 1 && h && ps.every((p) => p.householdId === h.id), x = one ? h : ps[0] || h;
    const who = one ? h.name : ps.map((p) => p.displayName).join("・") || (h && h.name) || "", title = gs.map((y) => y.item || y.occasion).join("・");
    const list = () => { let sh = null;
      const body = rowsOf(gs.map((y) => { const r = giftRow(y, false, false, fo); r.addEventListener("click", () => sh && sh.close(), true); return r; }));
      sh = KN.ui.sheet({ title: who || "お礼・お返し", content: body }); };
    const li = F().row({ lead: x ? F().face(x, 40, fo) : F().ped("gift"), title, sub: [who, g.occasion, g.date && md(g.date)].filter(Boolean).join("・"),
      pill: giftPill(g), end: false, go: list, cls: "sc-gift", attrs: { id: g.id } });
    const act = (k) => {
      if (k !== "done") return;
      const xs = gs.map((y) => ({ y, nx: V.nextStep(y) })).filter((z) => z.nx).map(({ y, nx }) => ({ id: y.id, patch: nx.patch, back: undoPatch(y, nx.patch) }));
      if (!xs.length) return;
      for (const z of xs) L().update("gifts", z.id, z.patch);
      KN.motion.fire("save");
      KN.ui.toast(`${V.STAGES.find((s) => s.id === V.stageOf({ ...g, ...xs[0].patch })).label}にしました`,
        { action: { label: "元に戻す", onClick: () => { for (const z of xs) L().update("gifts", z.id, z.back); } } });
    };
    if (L().settings().swipeAct !== false) swipe(li, act);
    return F().dot(li, title, () => act("done"));
  }

  /** 贈り物の頭の道具の列：贈る前・相場・交際費。 */
  const giftTools = () => toolsOf(tilesOf("check rates expense"));

  /** 贈り物：道具の列 → すべて｜もらった｜あげた｜これから（予定とアイデア）→ お礼・お返し（期限の順・済ませる丸と払いで次の段）
      → 月ごとの行（最初の月の見出しの右に「絞り込み」）→ 日付未定。日の無い予定・アイデアは、同じ相手の同じ行事の提案の日の月へ。 */
  function giftFace() {
    const G = L().list("gifts"), P = L().list("people"), H = L().list("households"), V = KN.social, fo = { people: P, houses: H }, soon = gf.dir === "soon";
    if (!G.length) {
      const e = emptyOf(faceOf("gifts"));
      const b = node(html`<button type="button" class="btn btn-primary sc-start">贈り物を追加</button>`);
      b.addEventListener("click", () => giftSheet());
      e.append(b, giftTools());
      return e;
    }
    const nameOf = new Map(P.map((p) => [p.id, p.displayName])), houseOf = new Map(H.map((h) => [h.id, h.name]));
    const wrap = node(html`<div class="sc-gifts"><div class="js-thanks"></div><div class="js-list"></div></div>`);
    const $ = (q) => wrap.querySelector(q), t = KN.util.todayKey();
    /* 開いた絞り込みは組み直しても開いたまま（B9。gfOpen は記録ではない）。 */
    const more = node(html`<div class="sc-filter" hidden></div>`), fb = node(html`<button type="button" class="sc-h-link sc-filter-btn" aria-expanded="${String(gfOpen)}">絞り込み${icon("chevron-down")}</button>`);
    more.hidden = !gfOpen;
    fb.addEventListener("click", () => { gfOpen = more.hidden; more.hidden = !gfOpen; fb.setAttribute("aria-expanded", String(gfOpen)); });
    wrap.prepend(giftTools(), segOf([["all", "すべて"], ["received", "もらった"], ["given", "あげた"], ["soon", "これから"]], gf.dir || "all", (v) => { gf.dir = v === "all" ? null : v; render(); }));
    const paint = () => {
      const list = V.filterGifts(G, { ...gf, dir: soon ? null : gf.dir }, P).filter((g) => !soon || g.direction === "planned" || g.direction === "idea"), mon = new Map();
      const open = list.filter((g) => giftPill(g)).sort((a, b) => String(V.dueOf(a) || "9").localeCompare(String(V.dueOf(b) || "9")));
      const th = partOf("sc-thanks", "お礼・お返し");
      /* 同じ日に同じ相手からの物で、段も同じなら一行（social-rules の知らせと同じ鍵）。 */
      const groups = [], at = new Map();
      for (const g of open) {
        const k = V.giftBundleKey(g) && `${V.giftBundleKey(g)}|${V.stageOf(g)}`;
        if (k && at.has(k)) at.get(k).push(g); else { const a = [g]; groups.push(a); if (k) at.set(k, a); }
      }
      th.append(rowsOf(groups.map((gs) => (gs.length > 1 ? giftsRow(gs.sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || ""))), fo) : giftRow(gs[0], false, true, fo)))));
      $(".js-thanks").replaceChildren(...(open.length ? [th] : []));
      const bare = (g) => !g.date && (g.direction === "planned" || g.direction === "idea") && g.occasion && g.occasion !== "その他";
      const S = list.some(bare) ? R().suggestionsOf(ruleCtx(), t, { all: true }).filter((s) => s.date && s.title) : [];
      const onOf = (g) => bare(g) && (S.find((s) => s.title.includes(g.occasion) && ((g.personIds || []).length ? g.personIds.includes(s.personId) : g.householdId && s.householdId === g.householdId)) || {}).date;
      const day = (r) => r[0].date || r[1] || "", rows = list.map((g) => [g, onOf(g)])
        .sort((a, b) => !day(a) - !day(b) || (soon ? day(a).localeCompare(day(b)) : day(b).localeCompare(day(a))));
      for (const r of rows) { const k = day(r).slice(0, 7); mon.set(k, [...(mon.get(k) || []), r]); }
      const secs = [...mon].map(([ym, rs]) => { const sec = partOf("sc-gift-mon", !ym ? "日付未定" : ym.slice(0, 4) === t.slice(0, 4) ? `${+ym.slice(5)}月` : ymText(ym));
        sec.append(rowsOf(rs.map(([g, on]) => giftRow(g, !gf.dir || soon, false, fo, on))));
        return sec; });
      const box = secs[0] || node(html`<section class="sc-part"><h2 class="sc-h"></h2><p class="sc-none">見つかりませんでした</p></section>`), h = box.querySelector(".sc-h");
      h.append(fb); h.after(more);
      $(".js-list").replaceChildren(...(secs.length ? secs : [box]));
    };
    const used = (f) => [...new Set(G.map(f).flat().filter(Boolean))];
    const homeOf = new Map(P.map((p) => [p.id, p.householdId]));
    const folds = [
      ["person", "人", used((g) => g.personIds || []).filter((i) => nameOf.has(i)).map((i) => ({ id: i, label: nameOf.get(i) }))],
      ["house", "家", used((g) => [g.householdId, ...(g.personIds || []).map((i) => homeOf.get(i))]).filter((i) => houseOf.has(i))
        .map((i) => ({ id: i, label: houseOf.get(i) }))],
      ["occasion", "行事", used((g) => g.occasion).map((o) => ({ id: o, label: o }))],
      ["year", "年", used(V.giftYear).sort((a, b) => b - a).map((y) => ({ id: y, label: y + "年" }))],
      ["nameOn", "名義・宛て", V.NAME_ON],
      ["wallet", "財布", V.WALLETS],
    ];
    for (const [key, label, items] of folds) {
      if (!items.length) continue;
      const f = node(html`<div class="field is-wrap"><span class="field-label">${label}</span><div></div></div>`);
      pickChips(f.lastElementChild, items, () => gf[key] || null, (v) => { gf[key] = v; paint(); });
      more.append(f);
    }
    if (folds.some(([k]) => gf[k])) fb.click();
    paint();
    return wrap;
  }

  /* ---------------- 贈る前チェック・相場表（贈答の面の札。どちらも記録ではない） ---------------- */
  let ck = { person: null, occasion: null, item: "", arrive: "", days: 3 };

  /** 一段（見出し＋行）。rows は [{ text, tag, when, tap, lead, pill }]。行は F().row（右は when か「›」の一つだけ。AUDIT A2）。 */
  function infoPart(title, rows) {
    const sec = node(html`<section class="sc-part"><h2 class="sc-h"><span>${title}</span></h2><ul class="card sc-rows"></ul></section>`);
    sec.lastChild.append(...rows.map((r) => F().row({ lead: r.lead, title: r.text, sub: r.tag, pill: r.pill, end: r.when || null, go: r.tap })));
    return sec;
  }
  const dayText = (d) => (d ? KN.util.formatDay(d) : "");

  function checkPart(G, P, H) {
    if (!P.length) return node(html`<p class="sc-none">相手になる人はいません</p>`);
    const V = KN.social;
    const wrap = node(html`
      <div class="sc-check">
        <div class="js-out"></div>
        <div class="sc-form sc-check-form">
          <div class="field is-wrap"><span class="field-label">相手</span><div class="js-who"></div></div>
          <div class="field is-wrap"><span class="field-label">行事</span><div class="js-occ"></div></div>
          <label class="field"><span class="field-label">品</span>
            <input class="input js-item" value="${ck.item}" autocomplete="off" enterkeyhint="done"></label>
          <label class="field"><span class="field-label">届く日</span>
            <input class="input js-arrive" value="${ck.arrive}" placeholder="12/24" autocomplete="off" enterkeyhint="done"></label>
          <div class="field is-wrap"><span class="field-label">届くまで</span><div class="js-days"></div></div>
        </div>
      </div>
    `);
    const $ = (q) => wrap.querySelector(q);
    const out = $(".js-out");
    const today = KN.util.todayKey();
    function paintOut() {
      if (!ck.person) { out.replaceChildren(); return; }
      const day = V.parseDay(ck.arrive, today);
      const r = V.checkOf({ personId: ck.person, occasion: ck.occasion, item: ck.item, arrive: day && day.date, days: ck.days },
        { people: P, households: H, gifts: G, customs: L().list("customs"), today });
      const nodes = [];
      const add = (title, rows) => { if (rows.length) nodes.push(infoPart(title, rows)); };
      add("前にも贈った物", r.dupes.map((g) => ({ text: g.item, tag: dirLabel(g.direction), when: dayText(g.date), tap: () => giftSheet(g.id) })));
      add("金額", [
        r.last ? { text: "前回", tag: r.last.occasion, when: `${yen(r.last.amount)} ${dayText(r.last.date)}`.trim() } : null,
        r.rate ? { text: "わが家の相場", tag: r.rel, when: yen(r.rate.amount) } : null,
      ].filter(Boolean));
      add("好み", [
        r.likes.length ? { text: "好き", tag: r.likes.join("、") } : null,
        r.dislikes.length ? { text: "苦手", tag: r.dislikes.join("、") } : null,
        r.considerations.length ? { text: "気をつけること", tag: r.considerations.join("、") } : null,
      ].filter(Boolean));
      add("ほしい物", r.wishes.map((w) => ({ text: w.text, tag: w.url ? "URLあり" : "", tap: () =>
        giftSheet(null, { direction: "given", item: w.text, url: w.url || "", personIds: [ck.person], occasion: ck.occasion || "その他" }) })));
      add("家族", r.members.map((m) => ({ text: m.name, when: m.age })));
      add("ホームルール", r.customs.map((c) => ({ text: c.key, tag: c.value || "" })));
      add("のし", r.noshi ? [{ text: r.noshi }] : []);
      add("注文", r.order ? [{ text: `${dayText(r.order.date)}までに注文`, tag: `${dayText(r.order.arrive)}着・${r.order.days}日`, }] : []);
      add("これまで", r.past.slice(0, 6).map((g) => ({ text: g.item, tag: [dirLabel(g.direction), g.occasion, yen(g.amount)].filter(Boolean).join("・"),
        when: dayText(g.date), tap: () => giftSheet(g.id) })));
      const go = node(html`<button type="button" class="btn btn-primary sc-go">贈り物を追加</button>`);
      go.addEventListener("click", () => giftSheet(null, { direction: ck.arrive ? "planned" : "given", personIds: [ck.person], item: ck.item || undefined,
        occasion: ck.occasion || "その他", amount: (r.rate && r.rate.amount) || (r.last && r.last.amount) || undefined, date: day && day.date ? day.date : undefined }));
      nodes.push(go);
      out.replaceChildren(...nodes);
    }
    const alive = P.filter((p) => !p.deathDate || p.id === ck.person).sort(byFamily);
    fewChips($(".js-who"), whoItems(alive), whoTop(alive),
      { get: () => ck.person, set: (v) => { ck.person = v; paintOut(); }, find: true });
    fewChips($(".js-occ"), V.OCCASIONS.map((o) => ({ id: o, label: o })), occTop(), { get: () => ck.occasion, set: (v) => { ck.occasion = v; paintOut(); } });
    pickChips($(".js-days"), [2, 3, 5, 7].map((n) => ({ id: n, label: n + "日" })), () => ck.days, (v) => { ck.days = v; paintOut(); }, false);
    $(".js-item").addEventListener("input", (e) => { ck.item = e.target.value; paintOut(); });
    $(".js-arrive").addEventListener("input", (e) => { ck.arrive = e.target.value; paintOut(); });
    paintOut();
    return wrap;
  }

  /* ---------------- 相場表（行事×関係。額は ならわし の棚に「相場／行事／関係」で） ---------------- */

  function ratePart(G, P) {
    const V = KN.social, today = KN.util.todayKey();
    const ctx = { people: P, G: V.graph(P), today };
    const rates = V.ratesOf(L().list("customs")), act = V.actualsOf(G, ctx);
    const rows = new Map();
    const row = (occ, rel) => { const k = `${occ}／${rel}`; if (!rows.has(k)) rows.set(k, { occ, rel, rate: null, amounts: [] }); return rows.get(k); };
    rates.forEach((r) => { row(r.occasion, r.rel).rate = r; });
    Object.entries(act).forEach(([k, a]) => { const [o, ...rel] = k.split("／"); row(o, rel.join("／")).amounts = a; });
    const wrap = node(html`<div class="sc-rates"><div class="js-list"></div></div>`);
    const list = wrap.querySelector(".js-list");
    if (!rows.size) { list.append(node(html`<p class="sc-none">相場はありません</p>`)); return wrap; }
    const order = (o) => { const i = V.OCCASIONS.indexOf(o); return i < 0 ? 99 : i; };
    const groups = [...new Set([...rows.values()].map((r) => r.occ))].sort((a, b) => order(a) - order(b));
    for (const occ of groups) {
      const rs = [...rows.values()].filter((r) => r.occ === occ).sort((a, b) => a.rel.localeCompare(b.rel, "ja"));
      list.append(infoPart(occ, rs.map((r) => ({
        text: r.rel,
        tag: r.amounts.length ? "実績 " + r.amounts.slice(0, 3).map(yen).join("・") : "",
        when: r.rate ? yen(r.rate.amount) : "未設定",
        tap: () => rateSheet(r.rate && r.rate.id, { occasion: r.occ, rel: r.rel, amount: r.rate ? r.rate.amount : (r.amounts[0] || null) }),
      }))));
    }
    return wrap;
  }

  /** 相場の紙：行事・関係・額。関係の候補は、いまの人たちの関係の字。 */
  function rateSheet(id, preset) {
    const V = KN.social, P = L().list("people");
    const was = id ? V.ratesOf(L().list("customs")).find((r) => r.id === id) : null;
    const d = was ? { occasion: was.occasion, rel: was.rel, amount: was.amount } : { occasion: null, rel: "", amount: null, ...(preset || {}) };
    let occ = d.occasion;
    const body = node(html`
      <div class="sc-form">
        <div class="field is-wrap"><span class="field-label">行事</span><div class="js-occ"></div></div>
        <label class="field"><span class="field-label">関係</span>
          <input class="input js-rel" value="${d.rel || ""}" placeholder="小学生の甥" autocomplete="off" enterkeyhint="next"></label>
        <div class="field is-wrap js-rel-f"><div class="js-rels"></div></div>
        <label class="field"><span class="field-label">額</span>
          <input class="input js-amount" value="${d.amount == null ? "" : d.amount}" inputmode="numeric" autocomplete="off" enterkeyhint="done"></label>
      </div>
    `);
    const $ = (q) => body.querySelector(q);
    pickChips($(".js-occ"), V.OCCASIONS.map((o) => ({ id: o, label: o })), () => occ, (v) => { occ = v; }, false);
    const ctx = { people: P, G: V.graph(P), today: KN.util.todayKey() };
    const rels = [...new Set(P.map((p) => V.relationOf(p, ctx)).filter((r) => r && r !== "その他"))].slice(0, 12);
    if (rels.length) KN.ui.chipRow($(".js-rels"), rels.map((r) => ({ id: r, label: r })), { activeId: null, onPick: (r) => { KN.util.putText($(".js-rel"), r, () => [0, $(".js-rel").value.length, r]); } });
    else $(".js-rel-f").hidden = true;
    const read = () => {
      const rel = $(".js-rel").value.trim().replace(/／/g, "・");
      const amount = parseYen($(".js-amount").value);
      if (!occ) { KN.ui.toast("行事を選んでください"); return null; }
      if (!rel) { $(".js-rel").focus(); return null; }
      if (!amount) { $(".js-amount").focus(); return null; }
      return { scope: "global", key: V.rateKey(occ, rel), value: String(amount) };
    };
    return formSheet({ kind: "customs", id: was ? was.id : null, title: was ? `${was.occasion}・${was.rel}` : "相場を追加", body, read, first: $(".js-rel") });
  }

  /* ---------------- 交際費（贈答の面の札。年は記録ではない） ---------------- */
  let gyear = null;

  /** CSV を端末へ。Excel でも読めるよう BOM つき。 */
  function saveCsv(text, name) {
    const blob = new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function expensePart(G, P, H) {
    const V = KN.social;
    const all = V.expenseOf(G);
    const wrap = node(html`<div class="sc-expense"></div>`);
    if (!all.length) { wrap.append(node(html`<p class="sc-none">交際費はありません</p>`)); return wrap; }
    const years = [...new Set(all.map((g) => +g.date.slice(0, 4)))].sort((a, b) => b - a);
    const year = years.includes(gyear) ? gyear : years[0];
    const list = V.expenseOf(G, year), sum = V.expenseSummary(list, { people: P, households: H });
    const st = L().settings();
    wrap.append(node(html`
      <div class="sc-tools">
        <div class="sc-find js-years"></div>
        <button type="button" class="btn btn-soft js-csv">${icon("download")}<span>CSV</span></button>
      </div>
    `));
    pickChips(wrap.querySelector(".js-years"), years.map((y) => ({ id: y, label: y + "年" })), () => year, (v) => { gyear = v; render(); }, false);
    wrap.querySelector(".js-csv").addEventListener("click", () => {
      saveCsv(V.giftsCsv(list, { people: P, households: H }, st.csvHeaders, st.csvCategory), `kurashi-social-gifts-${year}.csv`);
      KN.ui.toast("書き出しました");
    });
    wrap.append(infoPart(`${year}年`, [{ text: "合計", when: yen(sum.total) }]));
    wrap.append(infoPart("月別", sum.months.map((v, i) => (v ? { text: `${i + 1}月`, when: yen(v) } : null)).filter(Boolean)));
    wrap.append(infoPart("家別", sum.houses.map((h) => ({ text: h.name, when: yen(h.total) }))));
    const cols = node(html`<button type="button" class="btn btn-soft sc-go js-cols">CSV の列名</button>`);
    cols.addEventListener("click", csvSheet);
    wrap.append(cols);
    return wrap;
  }

  /** CSV の列名の紙。空にした列は出さない。区分の列に入れる字も。 */
  function csvSheet() {
    const V = KN.social, st = L().settings(), hd = st.csvHeaders || {};
    const body = node(html`<div class="sc-form"></div>`);
    for (const c of V.CSV_COLUMNS) {
      body.append(node(html`<label class="field"><span class="field-label">${c.label}</span>
        <input class="input" data-col="${c.id}" value="${typeof hd[c.id] === "string" ? hd[c.id] : c.label}" autocomplete="off" enterkeyhint="next"></label>`));
    }
    body.append(node(html`<label class="field"><span class="field-label">区分の字</span>
      <input class="input js-cat" value="${st.csvCategory}" autocomplete="off" enterkeyhint="done"></label>`));
    const foot = okFoot();
    const h = KN.ui.sheet({ title: "CSV の列名", content: body, footer: foot, guard: true });
    foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
    foot.querySelector(".js-ok").addEventListener("click", () => {
      const next = {};
      body.querySelectorAll("[data-col]").forEach((f) => { next[f.dataset.col] = f.value.trim(); });
      const cat = body.querySelector(".js-cat").value.trim() || "交際費";
      h.close();
      KN.motion.fire("save");
      L().setSettings({ csvHeaders: next, csvCategory: cat });
      KN.ui.toast("直しました", { action: { label: "元に戻す", onClick: () => L().setSettings({ csvHeaders: st.csvHeaders, csvCategory: st.csvCategory }) } });
    });
  }

  /** 贈答の紙。並びは 向き→相手→品→金額→行事→日→（もらった）→くわしく（だれの名で・支払い・メモ。畳む）。相手は最近の人＋ほか（さがす）、行事はよく使う8＋ほか。頭から開く（欄に寄せない）。
      新しい あげた・もらった の日は今日（予定・アイデアは空）。亡くなった人は相手の札に出さない（選んである人は残す）。 */
  function giftSheet(id, preset, also) {
    const d = (id && L().get("gifts", id)) || { direction: "given", personIds: [], occasion: "その他", nameOn: "couple",
      wallet: "shared", ...(preset || {}) };
    const ids = new Set(d.personIds || []);
    const P = L().list("people").filter((p) => !p.deathDate || ids.has(p.id)).sort(byFamily), H = L().list("households");
    let dir = d.direction, occ = d.occasion, nameOn = d.nameOn, wallet = d.wallet, hh = d.householdId || null;
    const dated = (v) => v === "received" || v === "given", today = KN.util.todayKey();
    let dayTouched = !!(id || d.date);
    const day0 = d.date || (!id && dated(dir) ? today : "");
    const body = node(html`
      <div class="sc-form">
        <div class="field is-wrap"><span class="field-label">向き</span><div class="js-dir"></div></div>
        <div class="field is-wrap js-who-f"><span class="field-label">相手</span><div class="js-who"></div></div>
        <div class="field is-wrap js-house-f"><span class="field-label">家</span><div class="js-house"></div></div>
        <label class="field"><span class="field-label">品</span>
          <input class="input js-item" value="${d.item || ""}" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">金額</span>
          <input class="input js-amount" value="${typeof d.amount === "number" ? d.amount : ""}" inputmode="numeric" autocomplete="off" enterkeyhint="next"></label>
        <div class="field is-wrap"><span class="field-label">行事</span><div class="js-occ"></div></div>
        <label class="field"><span class="field-label">日</span>
          <input class="input js-date" value="${day0}" placeholder="12/24・2026/12/24" autocomplete="off" enterkeyhint="next"></label>
        <div class="sc-recv js-recv">
          <div class="field is-wrap"><span class="field-label">お礼</span><div class="js-thanks"></div></div>
          <label class="field js-tnote-f"><span class="field-label">お礼にしたこと</span>
            <input class="input js-tnote" value="${d.thanksNote || ""}" placeholder="電話・お礼状" autocomplete="off" enterkeyhint="next"></label>
          <div class="field is-wrap"><span class="field-label">お返し</span><div class="js-rpol"></div></div>
          <label class="field js-rdue-f"><span class="field-label">お返しの期限</span>
            <input class="input js-rdue" value="${d.returnDue || ""}" placeholder="12/24・2026/12/24" autocomplete="off" enterkeyhint="next"></label>
          <p class="sc-hint js-hint"></p>
          <div class="field is-wrap js-rstage-f"><span class="field-label">お返しは</span><div class="js-rstage"></div></div>
          <label class="field js-ritem-f"><span class="field-label">お返しにしたもの</span>
            <input class="input js-ritem" value="${d.returnItem || ""}" autocomplete="off" enterkeyhint="next"></label>
          <label class="field js-ramount-f"><span class="field-label">お返しの金額</span>
            <input class="input js-ramount" value="${typeof d.returnAmount === "number" ? d.returnAmount : ""}" inputmode="numeric" autocomplete="off" enterkeyhint="next"></label>
        </div>
        <details class="set-more sc-more"><summary>くわしく</summary>
          <div class="field is-wrap"><span class="field-label js-nameon-l">だれの名義で</span><div class="js-nameon"></div></div>
          <div class="field is-wrap js-wallet-f"><span class="field-label">どの財布から</span><div class="js-wallet"></div></div>
          <label class="field"><span class="field-label">メモ</span>
            <input class="input js-memo" value="${d.memo || ""}" autocomplete="off" enterkeyhint="next"></label>
          <label class="field"><span class="field-label">URL</span>
            <input class="input js-url" value="${d.url || ""}" inputmode="url" autocomplete="off" enterkeyhint="next"></label>
          <label class="field"><span class="field-label">使い道</span>
            <input class="input js-use" value="${d.use || ""}" autocomplete="off" enterkeyhint="done"></label>
        </details>
      </div>
    `);
    const $ = (q) => body.querySelector(q);
    /* 日を触っていなければ、向きに合わせて今日と空を行き来する。 */
    $(".js-date").addEventListener("input", () => { dayTouched = true; });
    pickChips($(".js-dir"), KN.social.DIRECTIONS, () => dir, (v) => { dir = v; if (!dayTouched) $(".js-date").value = dated(v) ? today : ""; paintRecv(); paintWay(); }, false);
    fewChips($(".js-occ"), KN.social.OCCASIONS.map((o) => ({ id: o, label: o })), occTop(), { get: () => occ, set: (v) => { occ = v; paintRecv(); }, must: true });
    /* 名義は向きで「だれ宛て」「だれの名義」を言い分け、もらった物に財布は無い（記録の既定が夫婦・共通なので外せない）。 */
    pickChips($(".js-nameon"), KN.social.NAME_ON, () => nameOn, (v) => { nameOn = v; }, false);
    pickChips($(".js-wallet"), KN.social.WALLETS, () => wallet, (v) => { wallet = v; }, false);
    const paintWay = () => {
      $(".js-nameon-l").textContent = dir === "received" ? "だれ宛てにもらった" : dir === "given" ? "だれの名義で贈った" : "だれの名義で贈る";
      $(".js-wallet-f").hidden = dir === "received";
    };
    paintWay();
    /* 家：相手を選ぶと家は相手から決まるので、相手が空のとき（家ぐるみの贈り物）だけ出す。 */
    const paintHouseF = () => { $(".js-house-f").hidden = ids.size > 0; };
    fewChips($(".js-who"), whoItems(P), whoTop(P), { picked: ids, onChange: paintHouseF, find: true, add: { ...ADD_PERSON, then: (it) => P.push(it.rec) } });
    pickChips($(".js-house"), H.map((h) => ({ id: h.id, label: h.name })), () => hh, (v) => { hh = v; }, true, ADD_HOUSE);
    paintHouseF();
    $(".sc-more").open = !!(d.memo || d.url || d.use || d.childId || (id && (nameOn !== "couple" || wallet !== "shared")));

    /* もらったときだけ：お礼とお返し。要否・期限・目安は行事と日と金額から自動で付き、直せば直した値が残る。 */
    let thanks = d.thanks === "done" || d.thanks === "skip" ? d.thanks : "none", rpol = d.returnPolicy || null, rstage = d.returnStage || null;
    let polTouched = !!d.returnPolicy, dueTouched = !!d.returnDue;
    const draft = () => {
      const day = KN.social.parseDay($(".js-date").value, KN.util.todayKey());
      const amount = parseYen($(".js-amount").value);
      return { occasion: occ, date: day ? day.date : null, amount: typeof amount === "number" ? amount : null, personIds: [...ids] };
    };
    const paintRpol = () => pickChips($(".js-rpol"), KN.social.RETURN_POLICIES, () => rpol,
      (v) => { rpol = v; polTouched = true; paintRecv(); }, false);
    function paintRecv() {
      const on = dir === "received";
      $(".js-recv").hidden = !on;
      if (!on) return;
      const f = KN.social.followOf(draft(), { people: P });
      if (!polTouched) rpol = f.returnPolicy;
      paintRpol();
      $(".js-rdue-f").hidden = rpol !== "required";
      $(".js-tnote-f").hidden = thanks !== "done";
      $(".js-rstage-f").hidden = rpol !== "required";
      if (rpol === "required") pickChips($(".js-rstage"), RSTAGES, () => rstage || "", (v) => { rstage = v || null; paintRecv(); }, false);
      $(".js-ritem-f").hidden = $(".js-ramount-f").hidden = rpol !== "required" || !["arranged", "done"].includes(rstage);
      if (!dueTouched) $(".js-rdue").value = f.returnDue || "";
      const hint = [f.lo != null ? `目安 ${yen(f.lo)}${f.hi !== f.lo ? "〜" + yen(f.hi).slice(1) : ""}` : "", f.noshi].filter(Boolean).join("・");
      $(".js-hint").textContent = rpol === "required" ? hint : "";
      $(".js-hint").hidden = !$(".js-hint").textContent;
    }
    pickChips($(".js-thanks"), THANKS, () => thanks, (v) => { thanks = v; paintRecv(); }, false);
    $(".js-rdue").addEventListener("input", () => { dueTouched = true; });
    for (const q of [".js-date", ".js-amount"]) $(q).addEventListener("change", paintRecv);
    paintRecv();

    const read = () => {
      const item = $(".js-item").value.trim();
      if (!item) { $(".js-item").focus(); return null; }
      const day = KN.social.parseDay($(".js-date").value, KN.util.todayKey());
      if (!day) { $(".js-date").focus(); KN.ui.toast("日を読めませんでした"); return null; }
      const amount = parseYen($(".js-amount").value);
      if (amount === undefined) { $(".js-amount").focus(); KN.ui.toast("金額を読めませんでした"); return null; }
      /* 家：選んでいなければ、相手がみな同じ家にいるときだけその家。 */
      const homes = [...new Set(P.filter((p) => ids.has(p.id)).map((p) => p.householdId || null))];
      const house = ids.size ? (homes.length === 1 ? homes[0] : hh) : hh;
      const rec = { direction: dir, date: day.date, personIds: [...ids], householdId: house, item, amount, occasion: occ, nameOn,
        wallet, memo: $(".js-memo").value.trim(), url: $(".js-url").value.trim(),
        ...($(".js-use").value.trim() || d.use ? { use: $(".js-use").value.trim() } : {}),
        /* どの子の物か（子どもの面から足したとき）。名義が子でなければ外す。 */
        ...(d.childId ? { childId: nameOn === "child" ? d.childId : null } : {}) };
      if (dir === "received") {
        const due = KN.social.parseDay($(".js-rdue").value, KN.util.todayKey());
        if (!due) { $(".js-rdue").focus(); KN.ui.toast("日を読めませんでした"); return null; }
        const f = KN.social.followOf(rec, { people: P });
        const ramount = $(".js-ramount-f").hidden ? null : parseYen($(".js-ramount").value);
        if (ramount === undefined) { $(".js-ramount").focus(); KN.ui.toast("金額を読めませんでした"); return null; }
        Object.assign(rec, { thanks, thanksDue: f.thanksDue, returnPolicy: rpol || f.returnPolicy,
          returnDue: rpol === "required" ? due.date : null });
        /* 出ている欄だけ読み、値があるか前に値があったときだけ書く（隠れた欄は触らない・古い記録の形を変えない）。 */
        const had = (x) => x != null && x !== "", opt = {};
        if (thanks === "done") opt.thanksNote = $(".js-tnote").value.trim();
        if (rpol === "required") {
          opt.returnStage = rstage;
          if (["arranged", "done"].includes(rstage)) Object.assign(opt, { returnItem: $(".js-ritem").value.trim(), returnAmount: ramount });
        }
        for (const [k, v] of Object.entries(opt)) if (had(v) || had(d[k])) rec[k] = v;
      }
      return rec;
    };
    /* 続けて：向き・行事・日・名義・財布はそのまま、相手・品・金額は空（同じ会でいただいた物を一件ずつ）。 */
    const again = !id && !also && ((r) => giftSheet(null, { direction: r.direction, occasion: r.occasion, date: r.date, nameOn: r.nameOn, wallet: r.wallet,
      ...(r.personIds.length ? {} : { householdId: r.householdId }) }));
    return formSheet({ kind: "gifts", id, title: id ? d.item : "贈り物を追加", body, read, also, again });
  }

  /* はじめの準備（一歩ずつの紙・ホームのカード）は js/social-setup.js。at は段の名。 */
  const setup = (at) => KN.socialSetup.open(typeof at === "string" ? at : undefined);

  /** 設定の「家族の基本」から：自分がまだいなければ案内、いれば人と家の面へ。 */
  function family() {
    if (!L().list("people").some((p) => hasRole(p, "self"))) return setup();
    KN.app.showScreen("social");
    toFace("people");
    return null;
  }

  /** ホーム：（準備の間）はじめの準備・（見直しの日）週次レビュー・家族・もうすぐ・すること・気にかける人・受信箱。どれも無ければ空。 */
  function homeFace() {
    const H = homeOf(), g = [[KN.socialSetup.card(), KN.socialOps.nudge()], [famPart(), soonPart(H)],
      [prepPart(H), carePart(H), inboxPart()]].map((x) => x.filter(Boolean));
    if (!g.flat().length) return null;
    const w = node(html`<div class="sc-home"></div>`), col = (x) => { const c = node(html`<div class="sc-home-col"></div>`); c.append(...x); return c; };
    w.append(...(mq.matches && g[1].length && g[2].length ? [...g[0], col(g[1]), col(g[2])] : g.flat()));
    return w;
  }

  /** 面の紙を組む（器には入れない）。左端で引くあいだ後ろに見せる一枚も、これで組む。 */
  function build(f) {
    const T = KN.socialTies, G = () => [L().list("gifts"), L().list("people"), L().list("households")];
    const sheet = node(html`<div class="tl-sheet sc-sheet" data-face="${f.id}"></div>`);
    const bodyOf = (f) => ({ home: homeFace, people: peopleFace, gifts: giftFace, cal: () => calFace(), more: morePart, know: knowFace,
      kids: KN.socialKids.face, ai: KN.socialAiUi.face, check: () => checkPart(...G()), rates: () => ratePart(...G()), expense: () => expensePart(...G()),
      greet: () => calFace(1), lists: KN.socialOps.listsPart, list: () => KN.socialOps.listPart(ln), chart: chartPart, tree: treePart, trip: T.tripPart, staple: T.staplePart, events: () => { const w = node(html`<div></div>`); w.append(...T.eventParts()); return w; }, person: personPage, house: housePage }[f.id] || (() => KN.socialOps.face(f.id)))() || emptyOf(f);
    const P = L().list("people").filter((p) => !p.deletedAt);
    if (f.id === "people" && !P.some((p) => p.id === pid)) pid = (P.find((p) => hasRole(p, "self")) || P[0] || {}).id;
    const r = f.id === "people" && pid ? faceOf("person") : /^(person|house)$/.test(f.id) && rootNow() === "people" && f;
    if (!mq.matches || !(r || f.id === "cal")) { if (trail.length) sheet.append(pageHead(f)); sheet.append(bodyOf(f)); }
    else {
      const left = bodyOf(f.id === "cal" ? f : faceOf("people")), right = node(html`<div class="sc-split-r"></div>`), s = !r && (picks.find((x) => x.key === calKey) || picks[0]);
      if (r) right.append(pageHead(r, trail, true), bodyOf(r));
      else if (s) openPlan(s, right);
      const [k, v] = r ? ["id", r.id === "house" ? hid : pid] : ["key", s && s.key], on = v && left.querySelector(`[data-${k}="${CSS.escape(v)}"]`);
      if (on) on.setAttribute("aria-current", "true");
      sheet.classList.add("sc-split");
      sheet.append(left, right);
    }
    sheet.dataset.root = rootNow();
    return sheet;
  }

  /* B9：書くと面ごと組み直すが、同じ面なら開いた畳み（details）と打っている欄（字・カーソル）は持ち越す。
     畳みは囲む段の名（aria-label）とその中の順で、欄は js- の名とその順で引き当てる。 */
  function held(old) {
    const keyOf = (el, top) => { const sec = el.parentElement.closest("[aria-label]"), scope = sec && top.contains(sec) ? sec : top;
      return `${scope === top ? "" : sec.getAttribute("aria-label")}#${[...scope.querySelectorAll("details")].indexOf(el)}`; };
    const open = new Map([...old.querySelectorAll("details")].map((d) => [keyOf(d, old), d.open]));
    const a = document.activeElement, js = a && old.contains(a) && a.matches("input, textarea") && [...a.classList].find((c) => c.startsWith("js-"));
    const field = js ? { sel: `.${js}`, i: [...old.querySelectorAll(`.${js}`)].indexOf(a), value: a.value, s: a.selectionStart, e: a.selectionEnd } : null;
    return (sheet) => {
      for (const d of sheet.querySelectorAll("details")) { const k = keyOf(d, sheet); if (open.has(k)) d.open = open.get(k); }
      const n = field && sheet.querySelectorAll(field.sel)[field.i];
      if (!n) return;
      if (n.value !== field.value) n.value = field.value;
      n.focus({ preventScroll: true });
      try { n.setSelectionRange(field.s, field.e); } catch (_) { /* 選べない種類の欄 */ }
    };
  }

  function render() {
    if (!root) return;
    /* 暦は持たない（ノート・archive と同じ。帯の盆を透かす）。 */
    KN.head.putCal("social", null);
    paintTitle();
    paintNav();
    const f = faceOf(face), sheet = build(f);
    /* 紙が送る器のとき（広い幅）、同じ面の組み直しと二段の中の移りは送りを持ち越す。 */
    const old = sheetNow(), top = old ? old.scrollTop : 0, same = old && old.dataset.face === f.id;
    const keep = same && held(old);
    /* 新しい紙を先に入れて欄へ移してから前の紙を外す（打っている欄を外してから移すと、iPhone はキーボードを下げる）。 */
    els.body.append(sheet);
    if (keep) keep(sheet);
    for (const c of [...els.body.children]) if (c !== sheet) c.remove();
    els.body.classList.remove("is-two");
    if (old && (same || [old, sheet].every((x) => x.matches(".sc-split")) && old.dataset.root === sheet.dataset.root)) sheet.scrollTop = top;
    const fab = KN.app.activeScreen() === "social" && document.querySelector("#dock .js-new");
    if (fab) fab.setAttribute("aria-label", fabLabel());
    if (!KN.tour.seen("social") && KN.socialSetup.isDone() && KN.app.activeScreen() === "social") setTimeout(() => KN.tour.seen("social") || KN.app.activeScreen() !== "social" || tour(), KN.motion.ms("--m-face"));
  }

  KN.screens = KN.screens || {};
  KN.screens.social = { emptyOf: (id, text) => emptyOf(text ? { empty: text } : faceOf(id)), formSheet, mount, render, dockButton, quick, face: () => face, toFace, again, openList, FACES, personSheet, houseSheet, openPerson, openHouse, giftSheet, multiChips,
    addChip, ADD_HOUSE, ADD_PERSON, newPerson, rateSheet, setup, family, tour, suggSheet, openPlan, bundleSay, cardSheet, ruleCtx, react, sayOf, writeRec, inboxPart, soonPart, swipeOn };
})();
