/* social の席。決めごとは docs/social/screen.md・data.md、記録は KN.store.social。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, raw, icon } = KN.util;
  const L = () => KN.store.social;

  /* 面（docs/social/screen.md「骨組み」）：日付が先なら これから（札の字は「予定」）・過ぎたら 記録・だれとのことかは 人・日付の無い物は リスト。
     頭の4つは帯の札、ほかは中から入る頁（up＝いまの札）。空の題は短く（tests/empty-no-text.js）。 */
  const FACES = [
    { id: "home",   label: "予定",     empty: "予定はありません" },
    { id: "log",    label: "記録",     empty: "記録はありません" },
    { id: "people", label: "人物",       empty: "登録はありません" },
    { id: "lists",  label: "リスト",   empty: "リストはありません" },
    { id: "more",   label: "その他" },
    ...[["person", "人物", "", "見つかりませんでした"], ["house", "家", "", "見つかりませんでした"], ["kids", "子ども", "sprout", "子どもの記録はありません"], ["tree", "関係図", "tree-structure", "関係図はありません"], ["past", "記録", "", "記録はありません"]].map((x) => [...x, "people"]),
    ...[["list", "リスト", "list", "リストはありません"], ["spots", "行きたい所", "map-pin", "行きたい所はありません"], ["takeout", "テイクアウト", "snack", "テイクアウトはありません"], ["ideas", "贈り物", "gift", "贈り物はありません"],
      ["agenda", "相談したいこと", "thought", "相談したいことはありません"], ["decided", "決めたこと", "check", "決めたことはありません"], ["info", "連絡先と置き場所", "lock", "登録はありません"]].map((x) => [...x, "lists"]),
    ...[["greet", "年賀状・挨拶状", "envelope-simple", "送り先はありません"], ["know", "季節の行事", "book", "季節の行事はありません"], ["expense", "交際費", "trend", "交際費はありません"],
      ["rates", "金額の目安", "numbers", "目安はありません"], ["chart", "家族年表", "steps", "家族の記録はありません"], ["ai", "AI", "sparkles", "やりとりはありません"]].map((x) => [...x, "more"]),
  ].map((x) => (Array.isArray(x) ? { id: x[0], label: x[1], ico: x[2], empty: x[3], up: x[4] } : x));
  /* その他：[見出し, 面の並び, 台の色]。 */
  const MORE = [["行事とお金", "greet know expense rates chart", "cele"], ["ツール", "ai tour out", "gift"]];
  const TABS = ["home", "log", "people", "lists"];
  /* 前の版の面の名（札の途中で開いたままの端末・ほかの js から）。 */
  const WAS = { cal: "home", anniv: "home", review: "home", ops: "home", trip: "home", staple: "home", gifts: "log", events: "log", check: "ideas" };
  const faceOf = (id) => FACES.find((f) => f.id === (WAS[id] || id)) || FACES[0];

  let root = null;
  let els = {};
  /* いまの面。読み直しのあとは これから から（記録ではないので残さない）。 */
  let face = "home";
  /* 開いているリストの名前（面 list）と、記録を見ている人か家の id（面 past）。記録ではない。 */
  let ln = null, po = null;
  /* 広い幅（640px〜）は二段：人は左に一覧・右に人か家の頁、これからは左にやること・右に予定。 */
  const mq = matchMedia("(min-width: 640px)");

  /** 上の帯（全タブで一つ。js/head.js）の持ち主が、いまこの画面か。 */
  const mine = () => KN.head.mine("social");

  function mount(el) {
    root = el;
    root.innerHTML = "";
    /* 上の帯（題・さがす・設定）はこの画面の外（js/head.js）。ここは帯より下：面の札と紙。 */
    root.append(node(html`
      <div class="stack">
        <div class="search-wrap js-search-wrap">
          <div class="search-bar">
            ${icon("search")}
            <input class="search-input js-search" placeholder="名前・品物・キーワード" aria-label="social を検索" autocomplete="off" spellcheck="false" enterkeyhint="search">
            <button class="icon-btn js-search-clear is-sm" aria-label="検索をクリア" hidden>${icon("close")}</button>
          </div>
        </div>
        <div class="js-body"></div>
      </div>
    `));
    els = { nav: navOf(), body: root.querySelector(".js-body"), screen: root, searchBtn: KN.head.els.searchBtn, searchWrap: root.querySelector(".js-search-wrap"),
      search: root.querySelector(".js-search"), searchClear: root.querySelector(".js-search-clear"), mine };
    els.body.before(els.nav);
    /* 顔（わが家のカード・家族の並び・関係図）はどこにあっても同じ小窓。 */
    KN.ui.rowMenus(els.body, ".sc-fam, .sc-faces [data-id], .sc-rm-n", (b) => KN.socialMenus.person(b.dataset.id));
    KN.ui.holdMenu(els.body);
    els.body.addEventListener("click", (e) => { const li = e.target.closest(SINKS); hit = li ? { li, t: Date.now() } : null; }, true);
    KN.head.els.dayTitle.addEventListener("click", () => { if (mine()) KN.socialHome.calendar(); });
    /* さがす：字があるあいだは、どの面でも結果の一枚（js/search-all.js の board）が面の代わりに出る。 */
    let typed = 0;
    KN.ui.wireSearch(els, () => { q = els.search.value.trim(); clearTimeout(typed); if (q) typed = setTimeout(render, KN.searchAll.WAIT); else render(); });
    mq.addEventListener("change", render);
    /* 頁は、どこからでも右へ払って戻る（設定・ノートと同じ。AUDIT A5）。引くあいだ一つ前の紙を組んで後ろに置き、戻ると決めたら組み直す。 */
    KN.edgeBack.wire({
      el: root,
      edge: Infinity, slant: 1,
      busy: () => !edgeUp() || !!document.querySelector(".sheet.is-open, .tour"),
      begin: () => {
        const prev = edgeUp(), cur = sheetNow();
        if (!prev || !cur) return null;
        const g = ghost(buildStep(prev, trail.slice(0, -1)), true), li = wentRow(g, prev);
        if (li) li.classList.add("is-went");
        g.scrollTop = prev.y || 0;
        KN.edgeBack.rest(g);
        const off = () => { g.remove(); if (!els.body.querySelector(".sc-ghost")) els.body.classList.remove("is-two"); };
        return { top: cur, under: g, hand: true, commit: () => { off(); back(); }, cancel: () => { off(); KN.edgeBack.clear(cur); } };
      },
    });
  }

  /* AI の【取り込み】は、どの席・どの面・どの欄（紙・上の帯の欄も）に貼っても「返事を貼る」で読む（plan.md 取4）。一行の欄は改行を落とすので貼る前の字で。
     返事を貼る欄（自分で読む）と、受信箱から移すひとこと（data-ai="off"）は除く。紙は外を押したのと同じに閉じ、閉じきれなければ止まる。
     ほかの席からは social を頭から開き直して AI の頁へ（‹ で これから）。席は開くまで組まないので、見張りは読み込んだときに一つ。 */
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

  /* 題は今日（曜日つき）。押すと、ほかの席と同じく暦＝これからの「カレンダー」（KN.socialHome.calendar）。 */
  function paintTitle() {
    if (!mine()) return;
    KN.util.paintDayTitleInto(KN.head.els.dayRow, KN.util.todayKey(), "タップで予定のカレンダーを表示");
  }

  /* ---------------- 上の札（予定｜記録｜人物｜リスト｜買うもの｜価格 …） ----------------
     social・買うもの・価格の三つの画面が、同じ一行を同じ所に持つ（画面が替わっても、札は動いて見えない）。
     入りきらない幅（320px・特大の字）では札の列だけが横に送れて、「…」はいつも右に居る。 */
  let navX = 0;
  function navOf() {
    const el = node(html`
      <nav class="sc-nav" aria-label="social のページ">
        <div class="sc-tabs">${TABS.map((id) => [id, faceOf(id).label]).map(([id, l]) => html`<button type="button" class="sc-tab" data-id="${id}"><span>${l}</span></button>`)}</div>
        <button type="button" class="sc-tab is-more" data-id="more" aria-label="その他">${icon("more")}</button>
      </nav>`);
    const row = el.firstElementChild;
    el.addEventListener("click", (e) => { const b = e.target.closest("[data-id]"); if (b) toTab(b.dataset.id); });
    KN.ui.pressMenus(el, ".sc-tab", (b) => KN.socialMenus.tab(b.dataset.id));
    row.addEventListener("scroll", () => { navX = row.scrollLeft; }, { passive: true });
    /* 画面に出た・幅が変わった：前の画面の札と同じ送りから始め、いまの札を見える所へ。 */
    new ResizeObserver(() => { if (row.scrollWidth <= row.clientWidth) return; row.scrollLeft = navX; seeTab(row); }).observe(row);
    return el;
  }
  /** いまの札が列の外なら、見える所まで送る。 */
  function seeTab(row) {
    const b = row.querySelector('[aria-pressed="true"]');
    if (b) row.scrollTo({ left: b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: KN.motion.smooth() });
  }
  /** いまの札。 */
  function paintNav(el, on) {
    let moved = false;
    el.querySelectorAll("[data-id]").forEach((b) => { const v = String(b.dataset.id === on); if (b.getAttribute("aria-pressed") !== v) { b.setAttribute("aria-pressed", v); moved = true; } });
    if (moved && el.firstElementChild.scrollLeft !== undefined && navX) seeTab(el.firstElementChild);
  }
  /** 札を押した・よそから面を指して来た。 */
  function toTab(id) {
    if (KN.app.activeScreen() === "social") { toFace(id); return; }
    trail = [];
    put({ f: id });
    KN.app.showScreen("social");
    const now = sheetNow();
    if (now) now.scrollTop = seen.get(id) || 0;
  }

  /** 切り替えの帯。items は [id, 字]。 */
  function segOf(items, on, pick) {
    const el = node(html`<div class="seg sc-seg" role="group">${items.map(([id, l]) => html`<button type="button" class="seg-btn" data-id="${id}" aria-pressed="${String(id === on)}">${l}</button>`)}</div>`);
    el.addEventListener("click", (e) => { const b = e.target.closest(".seg-btn"); if (b && b.dataset.id !== on) { KN.motion.fire("select"); pick(b.dataset.id); } });
    return el;
  }

  /** 札の升（2列・絵＋字）。items は [id, 字, 絵]、pick(id)。子の頁の「子どもの記録」で使う。 */
  function tiles(items, pick) {
    const el = node(html`<div class="sc-tiles">${items.map(([id, l, ico]) => html`<button type="button" class="sc-tile" data-to="${id}">${F().pic(ico)}<span>${l}</span></button>`)}</div>`);
    el.addEventListener("click", (e) => { const b = e.target.closest("[data-to]"); if (b) pick(b.dataset.to); });
    return el;
  }

  /** その他：見出しごとの一枚の目次（絵・名前・件数・›）。 */
  function morePart() {
    const w = node(html`<div class="sc-others"></div>`);
    const extra = { tour: ["使い方", "route"], out: ["書き出し", "download"], know: ["季節の行事", ["鏡餅", "花束", "すいか", "団子"][Math.floor(((+KN.util.todayKey().slice(5, 7)) % 12) / 3)]] };   // 季節の行事は、いまの季節の絵
    const go = (id) => (id === "tour" ? tour() : id === "out" ? outSheet() : toFace(id));
    for (const [h, ids, k] of MORE) {
      const sec = partOf("", h);
      sec.append(rowsOf(ids.split(" ").map((id) => { const [l, ico] = extra[id] || [faceOf(id).label, faceOf(id).ico];
        return F().row({ lead: F().ped(k, 40, ico), title: l, go: () => go(id), attrs: { to: id } }); })));
      w.append(sec);
    }
    return w;
  }
  /** 書き出し（設定の social と同じ三つ。js/settings-social.js）。 */
  function outSheet() {
    const body = node(html`<div class="rows"></div>`);
    let h = null;
    for (const o of KN.socialOut || []) {
      const b = node(html`<button type="button" class="row"><span class="row-main"><span class="row-title">${o.title}</span></span><span class="row-sub">${o.sub}</span></button>`);
      b.addEventListener("click", () => { h.close(); o.run(); });
      body.append(b);
    }
    h = KN.ui.sheet({ title: "書き出し", content: body });
  }

  /* 案内（js/tour.js。docs/social/screen.md「案内」）：どこに何を入れるか。初めて開いたとき一度と、その他の「使い方」。 */
  const at = (s) => () => document.querySelector(s), on = (f) => () => toFace(f);
  function tour() {
    KN.tour.start("social", [["#screen-social .sc-nav", "ここで画面を切り替えます", on("home")], ["#screen-social .sc-todo .check", "終わったら、右の丸をタップします", on("home")], ["#screen-social .js-mode", "カレンダーでも表示できます", on("home")],
      ["#screen-social .sc-nav [data-id=log]", "過去の予定は「記録」に表示されます"], ["#screen-social .sc-family", "タップすると、その人のページが開きます", on("people")], ["#screen-social .sc-nav [data-id=lists]", "日付のないものは「リスト」にまとめます"],
      ["#screen-social .sc-tab.is-more", "使い方は「…」からもう一度見られます"], ["#dock .js-new", "追加はすべて「＋」から行います", on("home")]].map(([s, say, go]) => ({ at: at(s), say, go })));
  }

  /* ---------------- 来た道（docs/social/screen.md「道」） ----------------
     頭は帯の札の面（ROOTS）、いまの頁は含まない。奥へ入ると積み、‹・左端・道の名・いまの札をもう一度で戻り、札を替えると空にする。
     道に居る頁へ入るときは積まずにそこまで戻る（同じ頁を二度置かない＝道の長さが深さ。人↔家で回らない）。記録ではない（読み直すと これから から）。 */
  const ROOTS = ["home", "log", "people", "lists", "more"];
  let trail = [];
  /* さがしている字（記録ではない）。結果から頁へ入ると道の一歩に残り、戻ると結果から。 */
  let q = "";
  /** いまの一歩：面と、人・家・関係図の中心・子の段。y は離れたときの送り（戻ると読んでいた所から）。関係図は中心が違っても一つの頁。 */
  const stepNow = () => ({ f: face, pid, hid, tc, ln, po, ks: face === "kids" ? KN.socialKids.at() : null });
  const sameStep = (a, b) => a.f === b.f && (a.f !== "person" || a.pid === b.pid) && (a.f !== "house" || a.hid === b.hid)
    && (a.f !== "kids" || JSON.stringify(a.ks) === JSON.stringify(b.ks)) && (a.f !== "list" || a.ln === b.ln) && (a.f !== "past" || a.po === b.po);
  function put(s) {
    face = s.f;
    q = s.q || "";
    if (s.f === "person") pid = s.pid; else if (s.f === "house") hid = s.hid; else if (s.f === "tree") tc = s.tc; else if (s.f === "list") ln = s.ln; else if (s.f === "past") po = s.po;
    if (s.f === "kids") KN.socialKids.at(s.ks); else KN.socialKids.leave();
  }
  /** 上の札のどれに居るか（道の頭。いまが札の面ならそれ）。 */
  const rootNow = () => (trail.length ? trail[0].f : face);
  /** 一歩の名（道の字・‹ の読み上げ）。 */
  function stepName(s) {
    if (s.q) return `「${s.q}」`;
    const x = s.f === "person" ? L().get("people", s.pid) : s.f === "house" ? L().get("households", s.hid) : null, sec = s.f === "kids" && s.ks && s.ks.sec;
    return (x && (x.displayName || x.name)) || (sec && (KN.socialKids.SECS.find((k) => k[0] === sec) || [])[1]) || (s.f === "list" && s.ln) || faceOf(s.f).label;
  }

  /** 頁の頭：‹（一つ前へ）・来た道（押すとそこまで戻る。遠いほど淡い）、その下にいまの題。人・家は題を頁の名前に任せ、右に「直す」。
      split は広い幅の二段の右：人の頭は左の一覧なので道に出さず、‹ は一覧より奥のときだけ。 */
  function pageHead(f, path = trail, split = false) {
    const K = KN.socialKids, ks = f.id === "kids" && K.sec(), prev = path[path.length - 1];
    const label = ks ? (K.SECS.find((x) => x[0] === ks) || [])[1] : f.id === "person" || f.id === "house" ? "" : f.id === "list" ? ln : f.label;
    const shown = path.map((s, i) => !(split && !i && s.f === "people")), sep = (i) => (shown.slice(0, i).some(Boolean) ? icon("chevron", "sc-sep") : "");
    const h = node(html`<div class="sc-page-h"><button type="button" class="icon-btn js-up" aria-label="${prev ? stepName(prev) : ""}に戻る">${icon("chevron-left")}</button><nav class="sc-trail" aria-label="階層">${path.map((s, i) => html`<button type="button" class="sc-crumb" data-i="${String(i)}">${sep(i)}<span>${stepName(s)}</span></button>`)}</nav>${label ? html`<h2 class="page-t">${label}</h2>` : ""}</div>`);
    h.querySelector(".js-up").addEventListener("click", () => back());
    KN.ui.wayBack(h.querySelector(".js-up"), () => path.map((s, i) => shown[i] && { label: stepName(s), onPick: () => back(i) }).filter(Boolean).reverse());
    h.querySelector(".sc-trail").addEventListener("click", (e) => { const b = e.target.closest(".sc-crumb"); if (b) back(+b.dataset.i); });
    h.querySelectorAll(".sc-crumb").forEach((b, i) => { b.hidden = !shown[i]; });
    KN.keep.copy(h, path, pid, hid, ln);
    if (split) h.querySelector(".js-up").hidden = path.length < 2;
    const edit = f.id === "person" ? () => personSheet(pid) : f.id === "house" ? () => houseSheet(hid) : f.id === "list" ? () => KN.socialOps.listNameSheet(ln, relist) : null;
    if (edit) { const b = node(html`<button type="button" class="btn btn-soft btn-sm js-edit">編集</button>`); b.addEventListener("click", edit); h.append(b); }
    return h;
  }

  /** いま出ている紙（動きの間だけ居る前の紙 .sc-ghost は除く）。 */
  const sheetNow = () => els.body && els.body.querySelector(":scope > .sc-sheet:not(.sc-ghost)");

  /* 札の面ごとの、見ていた所（送り）。札を行き来しても、一覧の途中から続けられる。 */
  const seen = new Map();
  /** 面を替える（ほかの js からも）。札の面へは横へ（道を空に。流さない）、いまの札ならその頭へ戻る。ほかの頁は奥へ一歩。 */
  function toFace(id, o = {}) {
    const f = faceOf(id);
    if (!ROOTS.includes(f.id)) return enter({ ...stepNow(), f: f.id, ks: f.id === "kids" ? KN.socialKids.at() : null }, o);
    if (trail.length && trail[0].f === f.id) return go(plainStep(trail[0]), [], -1, o);
    if (f.id !== face || q) {
      const root0 = trail[0], old = sheetNow();
      if (root0) seen.set(root0.f, root0.y || 0); else if (!q && old) seen.set(face, old.scrollTop);
      go({ f: f.id, y: q ? 0 : seen.get(f.id) }, [], 0, o);
    }
    return undefined;
  }
  /** 奥へ一歩。道に居る頁なら、積まずにそこまで戻る（関係図は新しい中心で）。いまの頁なら中心だけ替える。 */
  function enter(s, o = {}) {
    const cur = stepNow(), i = trail.findIndex((x) => !x.q && sameStep(x, s)), old = sheetNow();
    if (!q && sameStep(cur, s)) { if (s.f === "tree" && s.tc !== tc) { tc = s.tc; render(); } }
    else if (i >= 0) go({ ...trail[i], ...s, y: trail[i].y }, trail.slice(0, i), -1, o);
    else go(s, [...trail, { ...cur, q, y: old ? old.scrollTop : 0 }], 1, o);
  }
  /** 道の i 番目へ戻る（既定は一つ前。後ろは捨てる）。 */
  function back(i = trail.length - 1, o = {}) {
    if (i >= 0 && i < trail.length) go(trail[i], trail.slice(0, i), -1, o);
  }
  /* 奥へ入った行は沈んだまま待ち、戻る動きに連れてすっと戻る（設定の sinkRow と同じ形）。紙は組み直すので、行は中身で探す。 */
  let hit = null;
  const SINKS = ".sc-row, .sc-fam, .sc-hh-h, .sc-faces [data-id]";   // 行と、顔のタイル・家の段の頭
  const rowKey = (li) => li.dataset.id || li.dataset.key || (li.querySelector(".sc-row-text") || li).textContent;
  const likeRow = (sheet, key) => [...sheet.querySelectorAll(SINKS)].filter((x) => rowKey(x) === key);
  function sinkRow(old, step) {
    const li = hit && Date.now() - hit.t < 600 && old && old.contains(hit.li) && !old.matches(".sc-split") ? hit.li : null;
    hit = null;
    if (!li || !step) return;
    step.went = { key: rowKey(li), n: likeRow(old, rowKey(li)).indexOf(li) };
    li.classList.add("is-went");
  }
  const wentRow = (sheet, step) => (step && step.went && !sheet.matches(".sc-split") ? likeRow(sheet, step.went.key)[step.went.n] : null);
  function riseRow(now, step) {
    const li = now && !KN.motion.still() && wentRow(now, step);
    if (!li) return;
    li.classList.add("is-came");
    li.addEventListener("animationend", () => li.classList.remove("is-came"), { once: true });
  }

  /** 足した一件の居場所：いまの面に出ていれば、見えない所ならそこまで送って一度光らせる（長いリストの終わりに入ると、どこへ行ったか分からない）。
      畳みの中・まだ出していない分・ほかの面のものは追わない。紙が退いてから。 */
  function showNew(id) {
    setTimeout(() => {
      const now = KN.app.activeScreen() === "social" && sheetNow(), at = now && [...now.querySelectorAll("[data-id]")].find((x) => x.dataset.id === id && x.getClientRects().length), row = at && (at.closest("li") || at);
      if (!row || document.querySelector(".sheet.is-open")) return;
      const sc = scrollOf(row), r = row.getBoundingClientRect(), box = (sc || now).getBoundingClientRect(), dock = document.getElementById("dock").getBoundingClientRect().top, low = dock > box.top ? Math.min(box.bottom, dock) : box.bottom;
      const away = sc && (r.top < box.top + 64 || r.bottom > low) ? r.top + r.height / 2 - (box.top + low) / 2 : 0;   // 64 … 貼りついている見出しのぶん
      if (away) KN.app.glideTo(sc, sc.scrollTop + away);
      if (KN.motion.still()) return;
      setTimeout(() => { row.classList.add("is-flash"); setTimeout(() => row.classList.remove("is-flash"), KN.motion.ms("--m-flash") + 100); }, away ? KN.motion.ms("--m-push") : 0);
    }, KN.motion.ms("--m-sheet-close"));
  }

  /** 一歩を今にして組み直す。dir：1 奥（新しい紙が右から）・-1 戻る（前の紙が右へ出る）・0 横（流さない。AUDIT A5・設定の一段と同じ
      `KN.edgeBack.push`）。o.still は指で滑らせ終えたとき（動きを足さない）。 */
  function go(s, path, dir, o = {}) {
    const old = sheetNow(), y = old ? old.scrollTop : 0, top = els.body.getBoundingClientRect().top;
    if (dir > 0) sinkRow(old, path[path.length - 1]);
    trail = path;
    put(s);
    if (document.activeElement === els.search) els.search.blur();
    if (!q) els.searchWrap.hidden = true;
    KN.motion.fire(dir ? "nav" : "select");      // 頁を行き来するのは「移る」、面を替えるのは「選ぶ」
    render(true);
    const now = sheetNow(), sc = KN.app.scrollerOf(root);
    if (sc && sc !== now) sc.scrollTop = 0;
    else if (now && (dir < 0 || s.y) && !now.matches(".sc-split")) now.scrollTop = s.y || 0;
    if (dir < 0) riseRow(now, s);
    if (dir && !o.still && old && now && ![old, now].some((x) => x.matches(".sc-split"))) slide(old, now, dir, y, top - els.body.getBoundingClientRect().top);
  }
  /** 一歩 s の紙を組む（いまは替えない。左端で引くあいだ後ろに見せる一枚）。 */
  function buildStep(s, path) {
    const was = [trail, face, pid, hid, tc, ln, po, KN.socialKids.at(), q];
    trail = path;
    put(s);
    try { return build(faceOf(s.f)); } finally { [trail, face, pid, hid, tc, ln, po] = was; KN.socialKids.at(was[7]); q = was[8]; }
  }
  /** さがした字を外した一歩（結果の送りも持ち越さない）。 */
  const plainStep = (s) => (s.q ? { ...s, q: "", y: 0 } : s);
  /** 下の帯の social をもう一度：奥に居るか、さがしていれば、いまの札の頭へ（受けたら true）。 */
  function again() { if (!trail.length && !q) return false; go(plainStep(trail[0] || { ...stepNow(), q }), [], trail.length ? -1 : 0); return true; }
  /** さがす窓を、いまの字に合わせる（道を戻って結果に帰ったとき・頁へ入って字が外れたとき）。 */
  function paintFind() {
    if (els.search.value.trim() === q) return;
    els.search.value = q;
    els.searchWrap.hidden = els.searchClear.hidden = !q;
    if (mine()) { els.searchBtn.classList.toggle("is-on", !!q); els.searchBtn.setAttribute("aria-expanded", String(!!q)); }
    KN.searchAll.hint(els);
  }
  /** その人・その家の記録だけの頁へ。dir … はじめの見方（会った・もらった・あげた）。 */
  function openPast(id, dir) { KN.socialLog.fresh(id).dir = dir || "all"; enter({ ...stepNow(), f: "past", po: id }); }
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
  /** 前の紙を写しとして残し、二枚を滑らせる。奥へは新しい紙が右から、戻るは前の紙が右へ出る。y は外す前の送り、dy はさがす窓の出入りで器が動いた分（前の紙は元の高さのまま流す）。 */
  function slide(old, now, dir, y, dy) {
    ghost(old, dir > 0);
    if (dy) old.style.top = `${dy}px`;
    old.scrollTop = y;
    const [top, under] = dir > 0 ? [now, old] : [old, now];
    KN.edgeBack.push(top, under, dir).then(() => { old.remove(); if (!els.body.querySelector(".sc-ghost")) els.body.classList.remove("is-two"); });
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
        <div class="empty-art">${f.ico ? icon(f.ico, "empty-svg") : raw(KN.emptyArt.house)}</div>
        <h2 class="empty-title">${f.empty}</h2>
      </div>
    `);
  }

  /* 帰省のカード：日の前後30日の帰省の記録と、その一行の要約（AUDIT A4。紙の段と行で同じ字）。その札の帰省なら札のほうが消える（social-ties.js の homeOf）。 */
  function tripsNear(s) {
    const date = s.date || s.dueDate;
    return /kisei/.test(s.cardId || "") && date ? L().list("trips").filter((t) => !t.deletedAt && t.start && Math.abs(Date.parse(t.start) - Date.parse(date)) < 30 * 864e5) : [];
  }
  function tripSay(t) {
    const x = KN.socialTies.tripLine(t);
    return [x.book && x.book > KN.util.todayKey() && `予約 ${md(x.book)}から`, x.souvenirs && `お土産${x.souvenirs}件`, x.total && yen(x.total)].filter(Boolean).join("・");
  }
  /** 行の副：相手。相手の無い帰省のカードは帰省の記録の要約。 */
  const subOf = (s) => s.name || tripsNear(s).map((t) => tripSay(t) || t.name || "帰省").join("、");

  /* ---------------- 提案（js/social-rules.js・PLAN.md §5） ----------------
     提案は毎回計算する。反応（済・あとで・今年はしない・来年から・やめる）だけを suggestions の棚へ。 */
  const R = () => KN.socialRules;
  const STATUS_LABEL = { done: "完了", snoozed: "あとで", skipThisYear: "今年はしない", fromNextYear: "来年から", never: "今後はしない" };
  const ruleCtx = () => ({ people: L().list("people"), households: L().list("households"), gifts: L().list("gifts"),
    events: L().list("events"), interactions: L().list("interactions"), suggestions: L().list("suggestions"),
    customs: L().list("customs"), areas: L().list("areas"), playbooks: L().list("playbooks"), trips: L().list("trips"), todos: KN.socialTodo.seen(), ties: KN.socialTodo.ties(), dear: KN.socialWho.dear, settings: L().settings() });
  /** 一行の字：題（添え字）と、相手・品などの理由（担当は紙で見る。名前と並べると相手に読める）。 */
  const sayOf = (s) => ({ text: s.cardId === KN.socialView.KEEP ? "連絡" : s.title + (s.label && !s.title.includes(s.label) ? (s.label.includes("（") ? ` ${s.label}` : `（${s.label}）`) : ""),
    tag: [s.name, ...(s.why || [])].filter(Boolean).join("・") });

  /** 行を右へ払う＝済、左＝あとで（設定 swipeAct でオフ）。縦の送り・左端（戻る）・字の選択は邪魔しない。 */
  function swipe(li, act) {
    let x0 = null, y0 = 0, dx = 0, on = false, hit = false;
    li.dataset.sideways = "";   // 頁を戻す払い（edge-back.js）に取らせない
    li.addEventListener("pointerdown", (e) => { x0 = e.clientX < 24 || KN.util.selecting(e) ? null : e.clientX; y0 = e.clientY; dx = 0; on = false; });
    li.addEventListener("pointermove", (e) => {
      if (x0 == null) return;
      const mx = e.clientX - x0;
      if (!on) {
        if (Math.abs(e.clientY - y0) > 10) { x0 = null; return; }
        if (Math.abs(mx) < 10) return;
        on = true; KN.motion.take(li, e.pointerId);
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

  /** 払える（右＝済・左＝あとで。設定 swipeAct でオフ）。 */
  const swipeOn = (li, act) => { li.classList.add("is-swipe"); if (L().settings().swipeAct !== false) swipe(li, act); };
  const padOf = (el) => { el.classList.add("sc-pad"); return el; };
  const partOf = (cls, title, link) => KN.keep.box(node(html`<section class="sc-part ${cls}" aria-label="${title}"><h2 class="sc-h"><span>${KN.util.figured(title)}</span>${link || ""}</h2></section>`));
  /* 目次：数が増えるほど長くなる面で、段の見出しを上に留め、右の「目次」から段へ跳ぶ（見えるのは、はじめの一つと 留まっている見出しのものだけ。css の toc-in）。跳ぶ先は見出しのある段と、data-toc を持つまとまり（人物のグループ）。短い面には付けない。 */
  const TOC = new Set("people kids spots takeout ideas agenda decided info know rates".split(" "));
  function withToc(body) {
    const secs = [...body.querySelectorAll(".sc-part")].filter((x) => x.querySelector(":scope > .sc-h"));
    if (body.querySelectorAll(".sc-row, .sc-faces > li").length < 30 || secs.length + body.querySelectorAll("[data-toc]").length < 4) return body;
    for (const x of secs) {
      const h = x.querySelector(":scope > .sc-h");
      x.dataset.toc = x.getAttribute("aria-label") || (h.querySelector("h2, h3") || h).textContent.trim();
      x.classList.add("is-toc");
      if (h.querySelector("button")) continue;
      const b = node(html`<button type="button" class="sc-h-link js-toc${body.querySelector(".js-toc") ? "" : " is-first"}">${icon("list")}目次</button>`);
      KN.keep.row(b).addEventListener("click", () => KN.ui.popMenu(b, [...b.closest(".sc-sheet").querySelectorAll("[data-toc]")].map((y) => ({ label: y.dataset.toc, onPick: () => jump(y) }))));
      h.append(b);
    }
    return body;
  }
  /** 段 x を、留まる見出しのすぐ下へ。 */
  const scrollOf = (x) => { let sc = x.parentElement; while (sc && !(sc.scrollHeight > sc.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement; return sc; };
  function jump(x) {
    const sc = scrollOf(x);
    const h = x.matches(".sc-part") ? null : x.closest(".sc-part").querySelector(":scope > .sc-h");
    if (sc) KN.app.glideTo(sc, sc.scrollTop + x.getBoundingClientRect().top - sc.getBoundingClientRect().top - (h ? h.offsetHeight : 0));
  }
  /** 相手の顔（贈り物は相手ぜんぶ・人か家）か絵。 */
  const leadOf = (s, fo) => { const by = (xs, i) => i && xs.find((x) => x.id === i), g = s.giftId && L().get("gifts", s.giftId), ps = ((g && g.personIds) || []).map((i) => by(fo.people, i)).filter(Boolean);
    return KN.socialLog.faceOf(ps.length ? ps : [by(fo.people, s.personId) || by(fo.houses, s.householdId)].filter(Boolean), { fo, P: new Map(fo.people.map((p) => [p.id, p])) }) || F().pedOf(s); };

  /** 反応を書く（贈答のあとの済は贈答の欄を進める）。5秒の「元に戻す」。quiet は丸がもう震わせたとき。
      日時を決めて daily に入れてある用事の済は、その一件を済ませる（二つとも済み、元に戻すで二つとも戻る）。 */
  function answer(s, kind) {
    const tie = kind === "done" && KN.socialTodo.tieOf(s.key).todoId;
    if (tie) return { r: {}, undo: KN.store.toggleTodo(tie).undo };
    const r = R().reaction(s, kind, KN.util.todayKey());
    if (!r) return null;
    if (r.gift) {
      const gs = (r.gifts || [r.gift]).map((x) => ({ ...x, back: undoPatch(L().get("gifts", x.id) || {}, x.patch) }));
      for (const x of gs) L().update("gifts", x.id, x.patch);
      return { r, undo: () => { for (const x of gs) L().update("gifts", x.id, x.back); } };
    }
    /* 年賀状などは「年賀状など」の表に書く（表で出したにしても済になる）。 */
    if (r.greet) {
      const h = L().get("households", r.greet.id), back = Array.isArray(h.greetings) ? h.greetings : [];
      L().update("households", h.id, { greetings: KN.social.withGreeting(h, r.greet.y, { [r.greet.key]: true }) });
      return { r, undo: () => L().update("households", h.id, { greetings: back }) };
    }
    if (r.id) {
      const back = undoPatch(L().get("suggestions", r.id) || {}, r.rec);
      L().update("suggestions", r.id, r.rec);
      return { r, id: r.id, undo: () => L().update("suggestions", r.id, back) };
    }
    const x = L().add("suggestions", r.rec);
    return { r, id: x.id, undo: () => L().remove("suggestions", x.id) };
  }
  function react(s, kind, quiet) {
    const p = answer(s, kind);
    if (!p) return;
    if (!quiet) KN.motion.fire("save");
    const msg = kind === "later" ? `${KN.util.formatDay(p.r.rec.snoozeUntil)}にもう一度表示します` : kind === "skip" ? "今年は表示しません"
      : kind === "drop" ? "今回は不要にしました" : kind === "nextYear" ? "来年もう一度表示します" : kind === "never" ? "今後は表示しません" : "完了にしました";
    const write = kind === "done" && (writeOf(s) || (p.id && (() => memoOf(p.id))));
    KN.ui.toast(msg, { actions: [{ label: "元に戻す", onClick: p.undo }, ...(write ? [{ label: "記録する", onClick: write }] : [])] });
  }
  /** 一行にまとめた用事を、まとめて済に（一言は一つ・元に戻すで全部）。提案でないもの（daily の一件・渡す物）は、済ませて戻す手を返す関数で。 */
  function reactAll(list) {
    const ps = list.map((s) => (typeof s === "function" ? { undo: s() } : answer(s, "done"))).filter(Boolean);
    KN.ui.toast(`${ps.length}件を完了にしました`, { action: { label: "元に戻す", onClick: () => ps.reverse().forEach((p) => p.undo()) } });
  }

  /** 一押しで済にしたあと、何をしたかを残す紙（一言の「書く」）。お礼・お返し＝その贈答、贈る行事＝あげた物、帰省＝帰省、連絡の目安＝会った。無ければ null。 */
  function writeOf(s) {
    if (s.giftId) return (s.giftIds || []).length > 1 ? null : () => giftSheet(s.giftId);
    const occasion = R().OCCASION[s.cardId];
    if (occasion) return () => giftSheet(null, { ...KN.socialPlan.presetOf(s), direction: "given", date: KN.socialPlan.gaveOn(s) });
    if (/kisei/.test(s.cardId || "")) return () => KN.socialTies.tripSheet(null, { start: s.date || s.dueDate || null });
    if (s.cardId === KN.socialView.KEEP && s.personId) return () => KN.socialLog.meetSheet(null, { personIds: [s.personId] });
    return null;
  }

  /** 書く紙の無い済：棚の一件に一言（memo。したこと）。空で保存すれば消える。 */
  function memoOf(recId) {
    const rec = L().get("suggestions", recId) || {}, was = rec.memo || "";
    return KN.ui.prompt({ title: "やったこと", value: was, okLabel: "保存" }).then((v) => {
      if (v == null || v === was) return;
      L().update("suggestions", recId, { memo: v, doneAt: rec.doneAt || rec.updatedAt });   // 済にした時刻。書き直しても記録の日付を動かさない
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

  /** お礼・お返しの品の名（書いていなければ ""。きっかけの名は題にもうある）。 */
  const goodsOf = (s) => (s.giftIds || [s.giftId]).map((i) => (L().get("gifts", i) || {}).item).filter(Boolean).join("・");
  /** 状態の丸薬 [字, 色]（責めない言い方）。無ければ null。 */
  /* 朱は要ることだけ（REDESIGN-2 2節の2）：期限14日以内・過ぎた・予約まだ。準備の日は紙だけ（all）。 */
  function stOf(s, done, today, all) {
    const lead = s.startDate < s.date, open = !s.hidden && s.startDate <= today;
    if (done) return ["完了", "done"];
    if (s.giftId) { const what = goodsOf(s); return what ? [what, "none"] : null; }   // 期限は、左の日付の塊か紙の頭が言う
    if (R().isCare(s.cardId)) return s.booked ? [s.bookedOn ? `予約 ${md(s.bookedOn)}` : "予約済み", "none"] : open ? ["未予約", "due"] : null;
    return !all || !lead ? null : open ? ["準備中", "none"] : [`準備 ${md(s.hidden && s.snoozeUntil || s.startDate)}〜`, "none"];
  }

  /** 予定の紙の頭（用事・記録の紙と同じ形）：種類の絵・「12月24日（木）・あと13日・状態」・題。 */
  function planHead(s, date, title, st) {
    const today = KN.util.todayKey(), n = date ? Math.round((Date.parse(date) - Date.parse(today)) / 864e5) : null, w = date && new Date(date + "T00:00:00Z"), k = F().kind(s);
    const far = n > 330;   // 一年近く先は年から（月日と「あと◯日」だけでは、いつのことか読めない）
    const line = [w && `${far ? `${w.getUTCFullYear()}年` : ""}${w.getUTCMonth() + 1}月${s.approx ? "" : `${w.getUTCDate()}日（${"日月火水木金土"[w.getUTCDay()]}）`}${s.giftId ? "まで" : ""}`, n === 0 ? "今日" : n === 1 ? "明日" : n > 1 && !far ? `あと${n}日` : "", st && !R().isCare(s.cardId) && st[0]].filter(Boolean).join("・");
    const hero = KN.ui.recHero({ ico: F().KIND[k][0], ink: "var(--c-text)", title, cap: line });
    hero.dataset.k = k;
    hero.querySelector(".hero-node").innerHTML = String(F().pic(F().picOf(s)));
    hero.querySelector(".hero-cap").hidden = !line;
    return { hero, body: node(html`<div class="sc-form sc-plan"></div>`) };
  }
  /* ---- 準備の一覧（docs/social/data.md「準備の一覧」）：行事と相手ごとに一つ（棚 playbooks、key＝カード|対象）。
     見本（socialSeed.prep）は写さず引き、手を入れたときに写す。済の印は発生ごと（steps[].done[発生の鍵]）＝来年は同じ一覧が空から。 ---- */
  const prepKey = (s) => { const k = String(s.key || ""), p = k.split("|"); return p.length > 2 ? p.slice(0, 2).join("|") : k; };
  const prepRec = (s) => L().list("playbooks").find((r) => !r.deletedAt && r.key === prepKey(s));
  /** わが家の子の誕生日は、誕生日会の見本。 */
  const prepCard = (s) => (s.cardId === "age.birthday" && s.personId && hasRole(L().get("people", s.personId) || {}, "child") ? "kid.birthday" : s.cardId);
  /** 見本の行。贈り合わない相手の誕生日には付けない（見本の行へ日時を決めた用事が残っていれば、その回は出す）。 */
  const prepSeed = (s) => (s.cardId === "age.birthday" && s.personId && !KN.socialWho.dear(s.personId) && ![0, 1, 2].some((i) => KN.socialTodo.ties().has(`${s.key}#seed${i}`)) ? []
    : ((KN.socialSeed.prep || {})[prepCard(s)] || []).map(([offsetDays, text, owner]) => ({ offsetDays, text, owner })));
  /** 書いた準備（無ければ null）。空の一件（見本の無かったころに担当だけ選んだ）は、まだ書いていないのと同じ＝見本を引く（消した行は印で残るので、空にはならない）。 */
  const prepOwn = (r) => (r && Array.isArray(r.steps) && r.steps.length ? r.steps : null);
  /** 出す行：期限からの日の順（日の無い行は後ろ）。消した印の行は除く。r はその一件（何十件も引くときは、呼ぶ側が棚を一度だけ引いて渡す）。 */
  function prepSteps(s, rec = prepRec(s)) {
    const r = prepOwn(rec), xs = r ? r.filter((x) => x && !x.deletedAt) : prepSeed(s).map((x, i) => ({ ...x, id: `seed${i}` }));
    const n = (x) => (Number.isFinite(x.offsetDays) ? x.offsetDays : Infinity);
    return xs.map((x, i) => [x, i]).sort((a, b) => n(a[0]) - n(b[0]) || a[1] - b[1]).map((a) => a[0]);
  }
  /** その準備の「日時を決める」で入れた用事（socialTodo.ties の鍵）。 */
  const prepTie = (s, x) => KN.socialTodo.tieOf(`${s.key}#${x.id}`);
  /** 済んでいるか：この回の丸か、日時を決めた用事の済（写さず引く）。 */
  const prepSkipped = (s, x) => !!(x.skip && x.skip[s.key]);
  const prepOn = (s, x) => !!(x.done && x.done[s.key]) || prepSkipped(s, x) || !!prepTie(s, x).status;
  /** 今回は不要（この回だけ。次の年はまた出る）。元に戻す手を返す。 */
  const prepSkip = (s, x) => prepWrite(s, (steps) => { const y = steps.find((z) => z.id === x.id); if (y) y.skip = { ...(y.skip || {}), [s.key]: new Date().toISOString() }; });
  /** 済にする・戻す（行事の紙の丸も daily の丸も同じ一つ）。日時を決めてあれば、その用事のほうを。元に戻す手を返す。 */
  function prepTick(s, x, on) {
    const tie = KN.socialTodo.ties().get(`${s.key}#${x.id}`) || {}, id = on ? tie.open : tie.done, back = [];
    if (id) { const r = KN.store.getTodo(id); back.push((r.trace && KN.store.undoTrace(id)) || KN.store.toggleTodo(id).undo); }
    if (on ? !id : (x.done && x.done[s.key]) || prepSkipped(s, x)) back.push(prepWrite(s, (steps) => { const y = steps.find((z) => z.id === x.id); if (!y) return;
      const done = { ...(y.done || {}) }; if (on) done[s.key] = new Date().toISOString(); else delete done[s.key]; y.done = done;
      if (!on && y.skip) delete y.skip[s.key]; }));
    return () => back.reverse().forEach((f) => f());
  }
  /** 一件を消す（印だけ）。元に戻す手を返す。 */
  const prepDrop = (s, x) => prepWrite(s, (steps) => { const y = steps.find((z) => z.id === x.id); if (y) y.deletedAt = new Date().toISOString(); });
  /** 一覧の行に出す次の準備（まだの一件目）を行に足す。期限が14日より先なら出さない。行事の日を過ぎたら、これからの行だけ。 */
  function nextPrep(li, s, today) {
    const date = s.date || s.dueDate;
    if (!s.key || !date || s.giftId || s.status === "done" || s.cardId === KN.socialView.KEEP) return;
    const dayOf = (x) => (Number.isFinite(x.offsetDays) ? KN.social.addDays(date, x.offsetDays) : date);
    const x = prepSteps(s).find((v) => !prepOn(s, v) && !prepTie(s, v).todoId && (date >= today || dayOf(v) >= today));
    if (!x || dayOf(x) > KN.social.addDays(today, 14)) return;
    const line = node(html`<span class="sc-next"><span>準備：${x.text}</span></span>`);
    if (Number.isFinite(x.offsetDays) && dayOf(x) >= today) line.append(node(html`<span class="sc-next-by">${md(dayOf(x))}まで</span>`));   // 過ぎた日は言わない（入れた時にはもう過ぎていることもある）
    li.querySelector(".sc-row-main").append(line);
  }
  /** 一覧を書く：無ければ見本を写して一件に。fn(steps) は写しを直す（見本の行の id は seed◯ のまま写す——日時を決めた用事が、写したあとも同じ行を指すように）。more は一緒に入れる欄。元に戻す手を返す。 */
  function prepWrite(s, fn, more) {
    const r = prepRec(s), was = r && JSON.parse(JSON.stringify(r.steps || []));
    const steps = prepOwn(r) ? JSON.parse(JSON.stringify(r.steps)) : prepSeed(s).map((x, i) => ({ ...x, id: `seed${i}` }));
    fn(steps);
    if (r) { L().update("playbooks", r.id, { steps }); return () => L().update("playbooks", r.id, { steps: was }); }
    const x = L().add("playbooks", { key: prepKey(s), cardId: s.cardId || null, name: sayOf(s).text, steps, ...(more || {}) });
    return () => L().remove("playbooks", x.id);
  }
  /** 同じ一件に欄（担当 owner・メモ memo・渡す日 days）を書く。まだ無ければ見本の準備ごと写して作る（準備の無い一件を作らない）。 */
  function bookSet(s, patch) {
    const r = prepRec(s);
    if (r) L().update("playbooks", r.id, patch); else prepWrite(s, () => {}, patch);
  }
  /** 準備の段の中身：行（日・すること・担当・右に済ませる丸。字を押すと直す）と「＋追加」。 */
  function prepList(s, date) {
    const now = KN.util.todayKey(), dayOf = (d) => (Math.abs(Date.parse(d) - Date.parse(now)) > 330 * 864e5 ? `${+d.slice(0, 4)}/${md(d)}` : md(d));   // 一年近く先は年から
    const wrap = node(html`<div class="sc-prep"><ul class="sc-steps"></ul></div>`), ul = wrap.firstChild;
    const rows = () => prepSteps(s).map((x) => {
      const on = prepOn(s, x), todo = !on && KN.store.getTodo(prepTie(s, x).todoId), set = todo && (todo.due || todo.deadline), open = () => (todo ? KN.screens.todo.open(todo.id) : prepSheet(s, x, paint)), d = date && Number.isFinite(x.offsetDays) ? KN.social.addDays(date, x.offsetDays) : "";
      const li = node(html`<li class="sc-step-row sc-prep-row ${on ? "is-done" : ""}" data-step="${x.id}"><button type="button" class="sc-prep-hit"><span class="sc-row-text">${x.text}</span><span class="sc-row-when">${[set ? `${dayOf(set)}${todo.time ? ` ${todo.time}` : ""}に` : d >= now && `${dayOf(d)}まで`, x.owner && ownerLabel(x.owner)].filter(Boolean).join("・")}</span></button><button type="button" class="check" role="checkbox" aria-checked="${on ? "true" : "false"}" aria-label="${x.text}">${icon(prepSkipped(s, x) ? "minus" : "check")}</button></li>`);
      if (!on) F().holdDrop(li.querySelector(".check"), `social:${s.key}#${x.id}`, () => {
        const undo = prepSkip(s, x);
        KN.ui.toast(`「${x.text}」を今回は不要にしました`, { action: { label: "元に戻す", onClick: () => { undo(); paint(); } } });
        paint();
      });
      li.querySelector(".sc-prep-hit").addEventListener("click", open);
      li.querySelector(".check").addEventListener("click", () => {
        prepTick(s, x, !on);
        if (!on) KN.motion.fire("check");
        paint();
      });
      KN.ui.rowMenu(li, () => KN.socialMenus.prep([{ s, x }]));
      return li;
    });
    function paint() { const w = node(html`<ul></ul>`); w.append(...rows()); if (w.innerHTML !== KN.feel.bare(ul)) ul.replaceChildren(...w.childNodes); }
    paint();
    /* 上に開いた紙（日時・編集）や小窓で動いたら、塗り直す。紙が閉じたら外れる。 */
    const off = KN.store.subscribe(() => { if (wrap.isConnected) paint(); else off(); });
    const add = node(html`<button type="button" class="chip js-add">${icon("plus")}追加</button>`);
    add.addEventListener("click", () => prepSheet(s, null, paint));
    wrap.append(add);
    return wrap;
  }
  /** 一行を直す・追加する紙：やること・何日前（空＝日なし。済んだあとの行は「日後」のまま）・担当。直すときは 買うものに追加 と、頭の ⋯ から消す（印だけ。元に戻す）。 */
  function prepSheet(s, x, done) {
    let owner = x ? x.owner || null : null;
    const after = !!x && x.offsetDays > 0;
    const body = node(html`<div class="sc-form">
      <label class="field"><input class="input js-text" placeholder="やること" aria-label="やること" enterkeyhint="done" autocomplete="off" value="${x ? x.text : ""}"></label>
      <label class="field sc-prep-days"><input class="input js-days" type="text" inputmode="numeric" aria-label="${after ? "何日後" : "何日前"}" value="${x && Number.isFinite(x.offsetDays) ? String(Math.abs(x.offsetDays)) : ""}"><span>${after ? "日後" : "日前"}</span></label>
      <div class="js-owner"></div>${x && s.key && !KN.store.replica() && !prepOn(s, x) ? html`<div><button type="button" class="chip js-when">${icon("calendar")}日時を決める</button></div>` : ""}</div>`);
    const foot = node(html`<div class="btn-row">${x && !KN.store.replica() ? html`<button type="button" class="btn btn-soft js-buy">買うものに追加</button>` : ""}<button type="button" class="btn btn-primary js-ok grow">${x ? "保存" : "追加"}</button></div>`);
    const paintOwner = () => KN.ui.chipRow(body.querySelector(".js-owner"), OWNERS, { activeId: owner, onPick: (id) => { owner = owner === id ? null : id; KN.motion.fire("select"); paintOwner(); } });
    paintOwner();
    const menu = x ? KN.ui.delMenu(() => prepDrop(s, x), { sheet: () => h, after: done }) : null;
    const h = KN.ui.sheet({ title: x ? "準備を編集" : "準備を追加", content: body, footer: foot, guard: true, edit: !!x, as: "dialog", menu });
    const text = body.querySelector(".js-text");
    const fin = (undo, say) => { h.close(); done(); KN.motion.fire("save"); KN.ui.toast(say, { action: { label: "元に戻す", onClick: () => { undo(); done(); } } }); };
    /** 欄を読む（題が空なら null）。 */
    const read = () => {
      const t = text.value.trim();
      if (!t) { text.focus(); return null; }
      const v = body.querySelector(".js-days").value.trim(), n = v === "" ? null : (after ? 1 : -1) * Math.abs(Math.round(+v)), offsetDays = Number.isFinite(n) ? n : null;
      return { text: t, offsetDays, owner };
    };
    const write = (p) => prepWrite(s, (steps) => {
      const y = x && steps.find((z) => z.id === x.id);
      if (y) Object.assign(y, p); else steps.push({ id: KN.util.uid("st"), ...p });
    });
    const ok = () => { const p = read(); if (p) fin(write(p), x ? "保存しました" : "追加しました"); };
    /* 日時を決める：直した字があれば書いてから、daily の紙へ。 */
    const when = body.querySelector(".js-when");
    if (when) when.addEventListener("click", () => {
      const p = read();
      if (!p) return;
      if (p.text !== x.text || p.offsetDays !== (Number.isFinite(x.offsetDays) ? x.offsetDays : null) || p.owner !== (x.owner || null)) write(p);
      h.close(); done();
      setTimeout(() => KN.socialTodo.schedule([{ s, x: { ...x, ...p } }]), 40);
    });
    foot.querySelector(".js-ok").addEventListener("click", ok);
    if (foot.querySelector(".js-buy")) foot.querySelector(".js-buy").addEventListener("click", () => KN.socialMenus.buyFrom(text.value));
    text.addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); ok(); } });
    if (!x) setTimeout(() => text.focus(), 0);
    return h;
  }

  /** 札の字が名指す場所（seed の places）：[{ label, ico, go, over }]。over＝紙なので上に重ねる、ほかは頁なので紙を閉じて移る。相手の要る所（ほしい物・住所…）は、相手が居るときだけ。 */
  function placesOf(s) {
    const P = L().list("people"), kids = KN.socialKids.kidsOf(P), p = s.personId && P.find((x) => x.id === s.personId), h = s.householdId && L().get("households", s.householdId), me = P.find((x) => hasRole(x, "self"));
    const paper = (label, ico, go) => [{ label, ico, go, over: true }], of = {
      circle: () => (p ? kids.filter((k) => k.id === p.id) : kids).map((k, i, all) => ({ label: `${all.length > 1 ? `${k.displayName}の` : ""}先生・友だち`, ico: "users-three", go: () => KN.socialKids.open(k.id, "circle") })),
      rules: () => (me && me.householdId ? [{ label: "わが家の決まり", ico: "flag", go: () => openHouse(me.householdId) }] : []),
      wish: () => (p ? paper("ほしい物", "gift", () => tasteSheet(p.id)) : []), death: () => (p ? paper("命日", "calendar", () => personSheet(p.id)) : []),
      address: () => (h ? paper("住所", "map-pin", () => houseSheet(h.id)) : []), memo: () => (h ? paper("家のメモ", "notes", () => houseSheet(h.id)) : []),
    };
    return ((KN.socialSeed.places || {})[s.cardId] || "").split(" ").filter(Boolean).flatMap((id) => (of[id] ? of[id]() : [{ label: faceOf(id).label, ico: faceOf(id).ico, go: () => toFace(id) }]));
  }
  /** 紙の「関連」：その場所を開く札。無ければ null。close はいまの紙を閉じる手。 */
  function placePart(s, close) {
    const xs = placesOf(s);
    if (!xs.length) return null;
    const f = node(html`<div class="field sc-who sc-places" role="group" aria-label="関連"><span class="field-label">関連</span><div></div></div>`);
    f.lastElementChild.append(...xs.map((x) => { const b = node(html`<button type="button">${icon(x.ico)}<span>${x.label}</span></button>`);
      b.addEventListener("click", () => { if (!x.over) { close(); toSocial(); } x.go(); }); return b; }));
    return f;
  }

  /** 予定の紙：頭（種類の絵・日の一行・題）→ 相手 → 担当 → 種類ごとの段（予約／数え方／だれに・渡す日／贈答／帰省）→ 準備 → メモ → 関連（札の字が名指す場所）→ 詳細（畳む）→ 済・あとで・「…」。
      bare（子どもの頁の、札の無い節目）は一覧に出ないので、済・あとで・「…」を持たない。
      書く段（js/social-plan.js）は押した・打ったその場で書く。上に開いた紙で足した物は、戻ると出る（store の知らせで塗り直す）。 */
  function suggSheet(s) {
    const today = KN.util.todayKey(), date = s.date || s.dueDate, Pl = KN.socialPlan, { hero, body } = planHead(s, date, sayOf(s).text, stOf(s, s.status === "done", today));
    let h = null;
    const lively = [], ends = [];
    const away = (el) => { el.addEventListener("click", (e) => { if (e.target.closest("button")) { h.close(); toSocial(); } }, true); return el; };
    const P = L().list("people").filter((p) => !p.deletedAt), of = (o) => P.filter((p) => (o === "both" ? ["self", "spouse"] : [o]).some((r) => hasRole(p, r)));
    /* 左に項目・右に中身（紙はどこも罫の用紙）。 */
    const part = (label, xs, cls = "sc-plan-part", to = body) => { const f = node(html`<div class="field ${cls}" role="group" aria-label="${label}"><span class="field-label">${raw(KN.util.escapeHtml(label).replace(/・/g, "・<wbr>"))}</span><div></div></div>`); f.lastElementChild.append(...xs); to.append(f); return f; };
    const who = (label, xs, to) => xs.length && away(part(label, xs.map((x) => { const b = node(html`<button type="button" data-id="${x.id}"><span>${x.displayName || x.name}</span></button>`);
      b.prepend(F().face(x, 24, { people: P })); b.addEventListener("click", () => (x.displayName ? openPerson : openHouse)(x.id)); return b; }), "sc-who", to));
    /** 記録から引く段：make() の中身を、記録が動いて変わったときだけ組み直す。 */
    const live = (make) => { const box = node(html`<div></div>`), paint = () => { const now = node(html`<div></div>`); now.append(...make()); if (now.innerHTML !== KN.feel.bare(box)) box.replaceChildren(...now.childNodes); }; paint(); lively.push(paint); return box; };
    const drawn = (label, make) => part(label, [live(make)]);
    who("相手", [(s.personId && P.find((p) => p.id === s.personId)) || (s.householdId && L().get("households", s.householdId))].filter(Boolean));
    /* だれに×額と渡す日。お年玉は額が主役なので紙の頭に、わが子がもらった分と並べて（一枚で両方書ける）。 */
    const gives = !s.giftId && date && Pl.occasionOf(s), money = () => {
      const on = Pl.dayList(s), toshi = Pl.isToshi(s), kids = toshi ? Pl.kidsOf() : [], lists = [Pl.giveList(s), ...kids.map((k) => Pl.giveList(s, k))];
      lists.forEach((x, i) => part(i ? "もらった" : toshi ? (date > today ? "あげる" : "あげた") : Pl.isMany(s) ? "だれに" : "贈り物", [i && kids.length > 1 && node(html`<h3 class="sc-give-h">${kids[i - 1].displayName || "子ども"}</h3>`), x.el].filter(Boolean)));
      part("渡す日", [on.el]);
      lively.push(...lists.map((x) => x.paint), on.paint);
      /* お年玉は全員に渡したら済：頭の字もその場で。 */
      const cap = hero.querySelector(".hero-cap"), hand = s.status === "done" && !s.paidBy, all = () => hand || Pl.everyGiven(s);
      let on0 = all();
      lively.push(() => { const now = all(); if (now !== on0) { on0 = now; cap.replaceChildren(...planHead(s, date, "", stOf(s, now, today)).hero.querySelector(".hero-cap").childNodes); } });
      ends.push(...lists.map((x) => x.flush));
    };
    if (gives && Pl.isToshi(s)) money();
    if (s.key) part("担当", [Pl.ownerChips(s, OWNERS)], "is-wrap");
    /* 日時：daily に入れた一件。まだなら入れる口（お礼・行事をいつするか）。 */
    if (s.key && !KN.store.replica()) drawn("日時", () => { const li = KN.socialTodo.rowOfTie(s);
      if (li) return [rowsOf([li])];
      const b = node(html`<button type="button" class="chip js-when">${icon("calendar")}日時を決める</button>`);
      b.addEventListener("click", () => KN.socialTodo.schedule([{ s }]));
      return [b]; });
    /* 種類ごとの段：健診・予防接種＝予約と付き添い、贈る行事＝だれに×額と渡す日、お礼・お返し＝その贈答、帰省＝帰省の要約。 */
    const add = (label, go) => { const b = node(html`<button type="button" class="chip js-add">${icon("plus")}${label}</button>`); b.addEventListener("click", go); return b; };
    for (const x of [KN.socialKids.careBlock(s), KN.socialKids.basisBlock(s, () => h.close())]) if (x) body.append(x);
    if (s.giftId) drawn("贈り物", () => { const gs = (s.giftIds || [s.giftId]).map((id) => L().get("gifts", id)).filter((g) => g && !g.deletedAt); return gs.length ? [rowsOf(gs.map((g) => KN.socialLog.giftRow(g)))] : []; });
    else if (gives && !Pl.isToshi(s)) money();
    if (/kisei/.test(s.cardId || "") && date) drawn("帰省・旅行", () => { const T = KN.socialTies, near = tripsNear(s);
      return near.length ? [rowsOf(near.map((t) => F().row({ title: t.name || "帰省", sub: tripSay(t), go: () => T.tripSheet(t.id) })))] : [add("追加", () => T.tripSheet(null, { start: date }))]; });
    if (s.status === "done" && s.recId && !writeOf(s)) {
      const b = node(html`<button type="button" class="chip js-memo">${s.memo ? s.memo : html`${icon("plus")}メモ`}</button>`);
      b.addEventListener("click", () => { h.close(); memoOf(s.recId); });
      part("やったこと", [b]);
    }
    if (s.key) {
      /* 準備の下に、この行事へ切り替えた用事（daily の一件）。 */
      const prep = prepList(s, date);
      prep.lastChild.before(live(() => { const rows = KN.socialTodo.rowsFor(s); return rows.length ? [rowsOf(rows)] : []; }));
      part("準備", [prep]);
      /* この行事の相談と決めたこと（鍵は準備と同じ＝来年も読み返せる）。 */
      const O = KN.socialOps, pre = { about: prepKey(s), ...(s.personId ? { personIds: [s.personId] } : {}) };
      drawn("相談・決定", () => { const rows = O.linked((x) => x.about === pre.about, ["agenda", "decisions"]);
        return [...(rows.length ? [rowsOf(rows)] : []), add("相談", () => O.agendaSheet(null, pre)), add("決めたこと", () => O.decideSheet(null, pre))]; });
      const memo = Pl.memoField(s);
      body.append(memo.el);
      ends.push(memo.flush);
    }
    const places = placePart(s, () => h.close());
    if (places) body.append(places);
    /* 読むだけの字（すること・理由・のし・出典）は畳む。 */
    const card = KN.socialSeed.cards.find((c) => c.id === s.cardId), more = node(html`<details class="set-more sc-more js-about"><summary>詳細</summary></details>`);
    more.append(...facts([["やること", s.text && html`${s.text}${card && card.source ? html` <a class="sc-src" href="${card.source}" target="_blank" rel="noopener noreferrer">${card.confidence === "公式" || card.confidence === "公的" ? "公式" : "出典"}</a>` : ""}`],
      ["理由", !s.giftId && (s.why || []).join("・")], ["のし", s.noshi]]));   // お礼の品は上の行が言う
    if (!R().isCare(s.cardId)) who("付き添い", s.escort ? of(s.escort) : [], more);   // 健診は上の段が言う
    if (more.childElementCount > 1) body.append(more);
    const foot = node(html`<div class="btn-row sc-reacts"></div>`), to = (id) => { h.close(); react(s, id); };
    for (const [id, label, cls] of [["later", "あとで", "btn-soft"], ["done", "完了", "btn-primary"]]) {
      const b = node(html`<button type="button" class="btn ${cls} grow" data-react="${id}">${label}</button>`);
      b.addEventListener("click", () => to(id));
      foot.append(b);
    }
    const menu = s.giftId || s.bare ? null : moreOf(s).map((k) => ({ label: k.label, onPick: () => to(k.id) }));
    const off = KN.store.subscribe(() => lively.forEach((f) => f()));
    h = KN.ui.sheet({ title: sayOf(s).text, hero, content: body, footer: s.bare ? null : foot, menu, onClose: () => { off(); ends.forEach((f) => f()); } });
    /* 打っている間、頭に出る主の釦（ui.js topOk）は置かない：ここの「完了」は行事を済にする釦で、欄を閉じるつもりで押すと済になる。 */
    const up = h.el.querySelector(".sheet-ok");
    if (up) up.remove();
    return h;
  }

  /* ---------------- 行事の行と束（これから・カレンダー・人の頁で使う） ---------------- */

  /** 月・年の送り：題、右の端に ‹ ›（あいさつ状は年ごと）。題を押すと今へ戻る。 */
  function calNav(label, onStep, onNow) {
    const nav = node(html`<div class="sc-cal-nav"><button type="button" class="sc-cal-title js-now">${KN.util.figured(label)}</button><button type="button" class="icon-btn js-prev" aria-label="前">${icon("chevron-left")}</button><button type="button" class="icon-btn js-next" aria-label="次">${icon("chevron")}</button></div>`);
    nav.querySelector(".js-prev").addEventListener("click", () => onStep(-1));
    nav.querySelector(".js-next").addEventListener("click", () => onStep(1));
    nav.querySelector(".js-now").addEventListener("click", onNow);
    return nav;
  }
  /** 行事の一行：種類の絵・題・副は相手まで（カードの説明は紙の中だけ）と要る印、右は相手の顔だけ（AUDIT A2）。日付は塊（F().days）が言う。
      誕生日は「だれ・何歳」を題に（束と同じ字）、贈り合わない相手のもの（s.light）は、明日までに迫らないうちは低い一行。
      押すと予定の紙。済は薄く線。bare なら右に何も出さない（済ませる丸を付ける行）、me はその人の頁（自分の名と顔は出さない）。 */
  function planRow(m, today, fo, { bare, me } = {}) {
    const s = m.s, own = !!me && s.personId === me, born = !own && isBorn(m), many = (m.items || []).length > 1, b = (many || born) && bundleSay(m), st = many ? m.done && ["完了", "done"] : stOf(s, m.done, today);
    const low = born && s.light && !bare && m.date > KN.util.shiftDay(today, 1), x = !own && m.by !== "card" && ((s.personId && L().get("people", s.personId)) || (s.householdId && L().get("households", s.householdId)));
    const li = F().row({ lead: F().pedOf(s, 34), title: b ? (own ? b.parts : b.title) : sayOf(s).text, sub: own ? "" : b ? b.sub : subOf(s) || (x && (x.displayName || x.name)) || "",
      pill: st, end: bare ? false : x ? F().face(x, 24, fo) : null, go: () => openPlan(m), cls: `${m.done ? "is-done" : ""}${low ? " is-low" : ""}`, attrs: { kind: m.kind, date: m.date, key: s.key, n: String((m.items || [m]).length) } });
    if (!m.done) KN.ui.rowMenu(li, () => KN.socialMenus.plan(m, li));
    if (!m.done && !many) nextPrep(li, s, today);
    return KN.keep.copy(li, m);
  }
  /** 束の字（AUDIT A3）：同じ人＝「高橋 誠 70歳」と 誕生日・古希（知らせは言わない）、家族向け＝カードの題と 娘・息子。 */
  const partName = (s) => (/（情報）$/.test(s.title || "") ? "" : s.cardId === "age.choju" && s.label ? s.label.replace(/（.*$/, "") : s.title);
  const whoOf = (s) => s.name || ((s.householdId && L().get("households", s.householdId)) || {}).name || "";
  /** 一件だけの誕生日か（束と同じ「◯◯ 41歳」で言う）。 */
  const isBorn = (m) => (m.items || [m]).length < 2 && m.s.cardId === "age.birthday" && !!whoOf(m.s);
  /** 名の並び：三つまで、四つからは二つと「ほか◯件」（家が増えても、行の高さが変わらない）。 */
  const fewOf = (ns) => (ns.length > 3 ? `${ns.slice(0, 2).join("・")} ほか${ns.length - 2}件` : ns.join("・"));
  function bundleSay(b) {
    const xs = b.items || [b];
    if (b.by !== "person" && !isBorn(b)) return { title: sayOf(b.s).text, sub: fewOf([...new Set(xs.map((x) => whoOf(x.s)).filter(Boolean))]), parts: sayOf(b.s).text };
    const age = (xs.map((x) => /^(\d+)歳$/.exec(x.s.label || "")).find(Boolean) || [])[1], parts = [...new Set(xs.map((x) => partName(x.s)).filter(Boolean))].join("・") || sayOf(b.s).text;
    return { title: [whoOf(b.s), age && `${age}歳`].filter(Boolean).join(" "), sub: parts, parts };
  }
  /** 紙の ⋯ にある返事（完了・あとで のほか）。お礼・お返しには無い。 */
  const moreOf = (s) => (s.giftId ? [] : [...R().REACTIONS.slice(2), ...(s.askNever ? [{ id: "never", label: "今後はしない" }] : [])]);
  /** 束なら束の紙、一件なら予定の紙。 */
  const openPlan = (m) => ((m.items || []).length > 1 ? bundleSheet(m) : suggSheet(m.s));
  /** 束の紙：頭（予定の紙と同じ）→ 人（同じ人の束）→ 一件ずつの行（押すと予定の紙・右に済ませる丸）。 */
  function bundleSheet(b) {
    const today = KN.util.todayKey(), y = bundleSay(b), { hero, body } = planHead(b.s, b.date, y.title, null), P = L().list("people");
    let h = null;
    const tp = b.by === "person" && P.find((p) => p.id === b.s.personId && !p.deletedAt);
    if (tp) body.append(rowsOf([F().row({ lead: F().face(tp, 40), title: tp.displayName, go: () => { h.close(); toSocial(); openPerson(tp.id); } })]));
    body.append(rowsOf(b.items.map((x) => {
      const s = x.s, who = b.by === "card" && ((s.personId && L().get("people", s.personId)) || (s.householdId && L().get("households", s.householdId)));
      const li = F().row({ lead: who ? F().face(who, 40, { people: P }) : F().pedOf(s, 34), title: who ? whoOf(s) : sayOf(s).text, pill: stOf(s, x.done, today), end: false,
        go: () => { h.close(); suggSheet(s); }, cls: x.done ? "is-done" : "", attrs: { key: s.key } });
      return x.done ? li : F().dot(li, sayOf(s).text, () => react(s, "done", true));
    })));
    if (R().greetOf(b.s)) body.append(rowsOf([F().row({ lead: F().ped("letter", 40, "envelope-simple"), title: "年賀状・挨拶状", go: () => { h.close(); toSocial(); toFace("greet"); } })]));
    return (h = KN.ui.sheet({ title: y.title, hero, content: body }));
  }
  /** あいさつ状：家×年の表（出した・もらった・喪中・寒中・暑中の札。押すと入れる・外す）。年賀状の宛名は CSV で。
      喪中の家は年賀状の対象から自動で外れる（出したの札は押せない）。 */
  function greetPart(ctx, y) {
    const V = KN.social, me = L().list("people").find((p) => hasRole(p, "self")), houses = L().list("households").filter((h) => !me || h.id !== me.householdId).sort((a, b) => String(a.name).localeCompare(String(b.name), "ja"));
    if (!houses.length) return null;
    const to = new Set(R().sendsTo(ctx, "annual.nengajo", "sendsNengajo", y).map((h) => h.id));
    const w = node(html`<div class="sc-greet"></div>`), sends = [], rest = [];
    for (const h of houses) {
      const g = V.greetingOf(h, y);
      const li = node(html`
        <li class="sc-row sc-greet-row" data-id="${h.id}">
          <button type="button" class="sc-row-hit sc-greet-name"><span class="sc-row-text">${W().words(h.name)}</span></button>
          <div class="chip-row sc-greet-chips"></div>
        </li>`);
      li.querySelector(".sc-greet-name").prepend(F().face(h, 40));
      li.querySelector(".sc-greet-name").addEventListener("click", () => houseSheet(h.id));
      const row = li.querySelector(".sc-greet-chips");
      /* 寒中は 喪中の家と もらったのに出していない家、暑中は 出す家か夏だけ（入れてあれば出す）。 */
      const m = +KN.util.todayKey().slice(5, 7), want = { kanchuSent: g.kanchuSent || g.mourning || (g.nengajoReceived && !g.nengajoSent), shochuSent: g.shochuSent || (h.flags || {}).sendsShochu === true || (m > 5 && m < 9) };
      for (const c of V.GREETINGS) {
        if (c.id in want && !want[c.id]) continue;
        const off = c.id === "nengajoSent" && !!g.mourning;
        const b = node(html`<button type="button" class="chip" data-id="${c.id}" aria-pressed="${String(!!g[c.id])}" ${off ? "disabled" : ""}>${c.label}</button>`);
        b.addEventListener("click", () => {
          const back = Array.isArray(h.greetings) ? h.greetings : [];
          L().update("households", h.id, { greetings: V.withGreeting(h, y, { [c.id]: !g[c.id] }) });
          KN.motion.fire("select");
          KN.ui.toast(`${h.name}：「${c.label}」を${g[c.id] ? "取り消しました" : "記録しました"}`, { action: { label: "元に戻す", onClick: () => L().update("households", h.id, { greetings: back }) } });
        });
        row.append(b);
      }
      /* 送る家（宛名に入る家・もう出した家・今年は喪中の家）と、そのほか。札を押しても行は動かない。 */
      (to.has(h.id) || g.nengajoSent || g.mourning ? sends : rest).push(li);
    }
    const sent = sends.filter((li) => li.querySelector('[data-id="nengajoSent"][aria-pressed="true"]')).length;
    for (const [title, rows, say] of [["送る家", sends, `出した ${sent}/${sends.length}軒`], [sends.length ? "その他" : "家", rest, ""]]) if (rows.length) {
      const sec = plainPart(title, rowsOf(rows));
      if (say) sec.firstChild.append(node(html`<small class="sc-h-say">${say}</small>`));
      w.append(sec);
    }
    const out = node(html`<button type="button" class="btn btn-soft btn-sm sc-start js-address">${icon("download")}<span>宛名を書き出す</span></button>`);
    out.addEventListener("click", () => {
      const list = houses.filter((h) => to.has(h.id));
      if (!list.length) { KN.ui.toast("宛名の対象になる家はありません"); return; }
      KN.motion.fire("save");
      saveCsv(V.addressCsv(list), `kurashi-social-nengajo-${y}.csv`);
    });
    w.append(out);
    return w;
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
    if (!list.some((x) => x.rows.length || x.memorial.length)) return null;
    const sec = node(html`<section class="sc-part sc-chart" aria-label="家族年表"></section>`);
    for (const x of list) {
      if (!x.rows.length && !x.memorial.length) continue;
      /* 時刻表と同じ組み：年は左の列に一度（送るあいだ留まる）、一人一行で名前・学年と節目・右に年。 */
      const box = node(html`<div class="sc-week" data-year="${x.year}"><h3 class="sc-wk-h">${String(x.year)}</h3><ul class="sc-rows"></ul></div>`);
      const ul = box.querySelector(".sc-rows"), said = (r) => [String(r.school || "").replace(/^\d歳児$/, ""), ...r.marks].filter(Boolean).join("・");
      for (const r of x.rows) ul.append(ofPerson(r.person, { title: r.person.displayName, sub: said(r), end: node(html`<span class="sc-end">${KN.util.figure(r.age, "歳")}</span>`), go: () => openPerson(r.person.id) }));
      for (const m of x.memorial) ul.append(ofPerson(m.person, { title: m.person.displayName, sub: m.label, end: `${+m.date.slice(5, 7)}/${+m.date.slice(8)}`, go: () => openPerson(m.person.id) }));
      sec.append(box);
    }
    return sec;
  }

  /** 年賀状など：年で送る（年は記録ではない）。 */
  let greetY = 0;
  function greetFace() {
    const y0 = KN.social.greetYear(KN.util.todayKey()), y = greetY || y0, part = greetPart(ruleCtx(), y), go = (n) => { greetY = n; render(); };
    if (!part) return null;
    const w = node(html`<div class="sc-cal"></div>`);
    w.append(calNav(`${y + 1}年の年賀状`, (n) => go(y + n), () => go(y0)), part);
    return w;
  }

  /* ---------------- 知識の面（PLAN.md §2.9） ---------------- */

  /* 連絡の目安のカードだけ、見せる名を変える（題はならわしの鍵に使うので、そのまま）。 */
  const cardName = (c) => (c.id === KN.socialView.KEEP ? "しばらく連絡していない人" : c.title.replace("（情報）", "（制度の案内）"));

  /** 季節の行事（知識カード）の一覧：分類ごとに、題・時期・何日前から。全体で使わないものは印つき。 */
  function knowFace() {
    const ctx = ruleCtx(), region = ctx.settings.region, off = R().offIds(ctx), cards = KN.socialSeed.cards;
    const wrap = node(html`<div class="sc-know"></div>`), say = { 暦: "毎年の行事", 出来事: "慶弔・いただき物", 間隔: "連絡" };
    for (const cat of [...new Set(cards.map((c) => c.category))]) {
      wrap.append(infoPart(say[cat] || cat, cards.filter((c) => c.category === cat).map((c) => ({ lead: F().pedOf(c.id, 34), text: cardName(c),
        tag: [R().whenOf(c, region), c.leadDays ? `${c.leadDays}日前から` : "", off.has(c.id) ? "表示しない" : ""].filter(Boolean).join("・"),
        tap: () => cardSheet(c.id), menu: () => KN.socialMenus.card(cardName(c), off.has(c.id), (v) => setCardOff(c, v)) }))));
    }
    return wrap;
  }

  /** 読むだけの行（左に項目、右に中身）。中身の無い項目は出さない。 */
  const facts = (rows) => rows.filter((r) => r[1]).map(([k, v]) => node(html`<div class="field"><span class="field-label">${k}</span><span class="field-out">${v}</span></div>`));

  /** カードの紙：すること・時期・のし・注意・家のならわし・確かさと確認日と出典、次の発生（押すと提案の紙）、使う・使わない。 */
  function cardSheet(id) {
    const card = KN.socialSeed.cards.find((c) => c.id === id);
    if (!card) return null;
    const ctx = ruleCtx(), today = KN.util.todayKey(), V = R();
    const body = node(html`<div class="sc-form sc-plan"></div>`);
    const rules = ctx.households.flatMap((h) => (Array.isArray(h.customs) ? h.customs : [])
      .filter((c) => c && V.keyHits(card, c.key)).map((c) => `${h.name}：${c.value || c.key}`));
    body.append(...facts([["やること", card.suggestion], ["時期", V.whenOf(card, ctx.settings.region) + (card.leadDays ? `・${card.leadDays}日前から` : "")], ["のし", card.noshi], ["注意", card.note],
      ["家ごとの決まり", rules.join("、")], ["情報源", html`${card.confidence}・${card.lastVerified.replace(/-0?/g, "/")} 確認${card.source ? html` <a class="sc-src" href="${card.source}" target="_blank" rel="noopener noreferrer">出典</a>` : ""}`]]));
    const next = V.suggestionsOf(ctx, today, { all: true }).filter((x) => x.cardId === id).slice(0, 5);
    let h = null;
    if (next.length) body.append(rowsOf(next.map((x) => F().row({ lead: F().dblock(x.dueDate, today), title: [x.name, x.label].filter(Boolean).join(" ") || "わが家", sub: STATUS_LABEL[x.status] || "",
      go: () => { h.close(); suggSheet(x); } }))));
    const places = placePart({ cardId: id }, () => h.close());
    if (places) body.append(places);
    const use = node(html`<div class="field"><span class="field-label">案内</span><div class="js-use"></div></div>`), chips = use.lastElementChild;
    body.append(use);
    const isOff = () => V.offIds(ruleCtx()).has(id);
    pickChips(chips, [{ id: "on", label: "表示する" }, { id: "off", label: "表示しない" }], () => (isOff() ? "off" : "on"), (v) => setCardOff(card, v === "off"), false);
    h = KN.ui.sheet({ title: cardName(card), content: body });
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
    KN.ui.toast(off ? "「表示しない」に変更しました" : "「表示する」に変更しました", { action: { label: "元に戻す", onClick: () => {
      if (x) L().remove("customs", x.id);
      hits.forEach((c) => L().restore("customs", c.id));
    } } });
  }


  /* ---------------- ＋（ひとこと入力） ---------------- */

  /** もらった贈答に、お礼の期限・お返しの要否と期限を付ける（§5.4。ほかの向きはそのまま）。 */
  function withFollow(rec) {
    if (rec.direction !== "received") return rec;
    const f = KN.social.followOf(rec, { people: L().list("people") });
    return { ...rec, thanks: "none", thanksDue: f.thanksDue, returnPolicy: f.returnPolicy, returnDue: f.returnDue };
  }

  /** 下の帯の＋（画面に一つ）。物が一つに決まる面はその紙、ほかはどの面でも同じ「追加」（js/social-home.js）。人・家の頁ではその人・家を、
      カレンダーでは選んだ日を引き継ぐ。帯は席を移るときだけ組むので、押した時の面で決める。[字, 絵, 開く] が二つ以上なら選ぶ小窓。 */
  function addsOf() {
    const O = KN.socialOps;
    return ({ lists: [["リスト", "list", () => O.listSheet(null, null)]], list: [[ln, "list", () => O.listSheet(null, ln)]], spots: [["行きたい所", "map-pin", () => O.spotSheet(null)]], takeout: [["テイクアウト", "snack", () => O.spotSheet(null, { kind: "takeout" })]], ideas: [["贈り物", "gift", () => giftSheet(null, { direction: "idea" })]],
      agenda: [["相談したいこと", "thought", () => O.agendaSheet(null)]], decided: [["決めたこと", "check", () => O.decideSheet(null)]], info: [["連絡先と置き場所", "lock", () => O.infoSheet(null)]], rates: [["金額の目安", "numbers", () => rateSheet(null)]], kids: KN.socialKids.adds() }[face]) || [];
  }
  const fabLabel = () => { const a = addsOf(); return a.length === 1 ? `${a[0][0]}を追加` : "追加"; };
  const presetNow = () => (face === "person" ? { personIds: [pid] } : face === "house" ? { householdId: hid } : face === "home" ? KN.socialHome.picked() : {});
  /** ＋で開く紙の頭に、AI の返事を貼る口。コピー済みの【取り込み】は確かめまで、ほかは貼る欄へ。 */
  const PASTE = "AI の返事を貼る";
  async function pasteAi() {
    let t = "";
    try { t = await navigator.clipboard.readText(); } catch (e) { /* 読めない端末は、貼る欄で */ }
    if (KN.ui.closeSheets()) return;
    KN.socialAiUi.openPaste(t.includes("【取り込み】") ? t : "");
  }
  function withPaste(h) {
    const box = h && h.el && h.el.querySelector(".sheet-body");
    if (!box) return;
    const b = node(html`<button type="button" class="btn btn-soft btn-sm js-ai-paste" style="margin-top:var(--sp-3);flex:none">${icon("sparkles")} ${PASTE}</button>`);
    b.addEventListener("click", pasteAi);
    box.prepend(b);
  }
  function dockButton() {
    const fab = node(html`<div class="quick-add"><button class="add-fab js-new" aria-label="${fabLabel()}">${icon("plus")}</button></div>`);
    fab.querySelector(".js-new").addEventListener("click", () => {
      const a = addsOf();
      if (a.length > 1) return KN.ui.actionSheet([...a.map(([label, ico, run]) => ({ label, icon: ico, onPick: run })), { label: PASTE, icon: "sparkles", onPick: pasteAi }], "追加");
      return withPaste(a.length ? a[0][2]() : KN.socialHome.addSheet(presetNow()));
    });
    return fab;
  }

  /* ---------------- 人と家（PLAN.md §2.3・docs/social/screen.md） ---------------- */

  const OWNERS = [{ id: "self", label: "自分" }, { id: "spouse", label: "妻" }, { id: "both", label: "二人" }];
  const SEXES = [{ id: "female", label: "女性" }, { id: "male", label: "男性" }];
  const ROLES = [{ id: "self", label: "自分" }, { id: "spouse", label: "妻" }, { id: "child", label: "子" }];
  /* つながりの種類。relations の kind は「相手は この人の kind」。 */
  const KINDS = [{ id: "parent", label: "親" }, { id: "child", label: "子" }, { id: "spouse", label: "配偶者" },
    { id: "sibling", label: "きょうだい" }];
  const kindLabel = (k) => (KINDS.find((x) => x.id === k) || { label: k }).label;
  const ownerLabel = (id) => (OWNERS.find((o) => o.id === id) || OWNERS[2]).label;
  const hasRole = (p, r) => Array.isArray(p.roles) && p.roles.includes(r);
  /* 人の頁・家の頁：pid・hid（戻る先は来た道）。 */
  let pid = null, hid = null;
  function openPerson(id, o) { open({ f: "person", pid: id }, o); }
  function openHouse(id, o) { open({ f: "house", hid: id }, o); }
  /** 人・家・関係図へ一歩。o.list は人の一覧の行から：道を人だけにして入る（広い幅は右の段だけ替わる）。 */
  function open(s, o = {}) {
    if (!o.list || !trail.length) enter(s, o);
    else if (!sameStep(stepNow(), s)) go(s, [trail[0].f === "people" ? trail[0] : { f: "people", y: 0 }], 0);
  }
  const F = () => KN.socialFace;

  /** 人の並び（家族の順）は js/social-who.js。 */
  const W = () => KN.socialWho, byFamily = (a, b) => W().byFamily(a, b);

  /** 年齢と学年・年少〜年長（「0歳児」の字は年齢と重なるので出さない）。 */
  const ageLine = (p, t) => [KN.social.ageText(p, t), KN.social.schoolText(p, t).replace(/^\d歳児$/, "")].filter(Boolean).join("・");
  /** 自分から見た呼び方（自分なら「自分」、自分が居なければ役の名）。 */
  const relOf = (p, ctx) => { const me = ctx.G.self; return me ? (me.id === p.id ? "自分" : KN.social.kin(ctx.P, me.id, p.id, ctx.G)) : (ROLES.find((r) => hasRole(p, r.id)) || {}).label || ""; };
  /** 行に、押さえたとき（右クリック）の小窓を付ける。 */
  const withMenu = (li, items) => { KN.ui.rowMenu(li, () => items(li)); return li; };
  const ofPerson = (p, o) => withMenu(F().row(o), () => KN.socialMenus.person(p.id));
  const rowsOf = (rows, pad) => { const ul = KN.keep.box(node(html`<ul class="card sc-rows"></ul>`)), d = KN.keep.box(node(html`<div class="sc-pad"></div>`)); ul.append(...rows); if (!pad) return ul; d.append(ul); return d; };
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
  /** まとまり一つ：左の列に家（押すと家の頁）かグループの名、右にその人たち（顔の右に名と呼び方。押すとその人の頁）。顔のタイルを下に並べると、二人の家でも右が空いたまま 160px 取る。
      次の予定は書かない（予定の面と、その人・その家の頁が言う）。 */
  function homePart({ id, title, kind, house: h, people }, ctx) {
    const w = node(html`<div class="sc-hh" data-home="${id}"></div>`), top = node(h ? html`<button type="button" class="sc-hh-h" data-id="${h.id}"></button>` : html`<div class="sc-hh-h"></div>`);
    top.append(node(html`<b>${W().words(title)}</b>`), ...(h ? [] : [node(html`<small>${String(people.length)}人</small>`)]));
    if (h) { top.addEventListener("click", () => openHouse(h.id, { list: true })); KN.ui.rowMenu(top, () => KN.socialMenus.house(h.id)); }
    if (!/^(house|pals)$/.test(kind)) w.dataset.toc = title;
    w.append(top);
    if (people.length) w.append(tilesOf(people, ctx, h && W().shorten(people), "is-list"));
    return w;
  }
  const tilesOf = (ps, ctx, label, cls) => W().grid(ps.map((p) => [p, relOf(p, ctx) || ageLine(p, ctx.today)]), { fo: ctx.fo, label: label || undefined, cls, go: (p) => openPerson(p.id, { list: true }) });
  function plainPart(title, list) {
    const sec = node(html`<section class="sc-part" aria-label="${title}"><h2 class="sc-h"><span>${title}</span></h2></section>`);
    sec.append(list);
    return sec;
  }
  const startBtn = () => { const b = node(html`<button type="button" class="btn btn-primary sc-start">家族を追加</button>`); b.addEventListener("click", () => setup()); return b; };

  const linkOf = (cls, label, go) => { const b = node(html`<button type="button" class="sc-h-link ${cls}">${label === "追加" ? icon("plus") : ""}${label}${label === "追加" ? "" : icon("chevron")}</button>`); b.addEventListener("click", go); return b; };
  /** わが家：写真の大きなカード（3列。4人・8人なら4列＝一人だけ下の段にしない）。頭に「関係図」「家のページ」。 */
  function familyPart(ctx, list) {
    const me = ctx.G.self, home = me && ctx.H.find((h) => h.id === me.householdId);
    const sec = plainPart("わが家", list.length ? node(html`<ul class="sc-family" data-n="${list.length % 3 === 1 && list.length > 1 ? "4" : "3"}"></ul>`) : startBtn());
    sec.classList.add("sc-home-fam");
    if (me && ctx.P.length > 1) sec.firstChild.append(linkOf("js-tree", "関係図", () => openTree()));
    if (home) sec.firstChild.append(linkOf("js-home", "家のページ", () => openHouse(home.id, { list: true })));
    for (const p of list) {
      const li = node(html`<li><button type="button" class="card sc-fam" data-id="${p.id}"><span class="sc-fam-name">${p.displayName}</span>
        <span class="sc-fam-sub">${[relOf(p, ctx), ageLine(p, ctx.today)].filter(Boolean).join("・")}</span></button></li>`);
      li.firstChild.prepend(F().face(p, 120, ctx.fo));
      li.firstChild.addEventListener("click", () => openPerson(p.id, { list: true }));
      sec.lastChild.append(li);
    }
    return sec;
  }

  /** 最近：よくやり取りする人（js/social-who.js の often。わが家のほか）。人が増えて、名簿を送らないと着けなくなってから。 */
  function oftenPart(ctx, mine) {
    const out = new Set(mine.map((p) => p.id)), by = new Map(ctx.P.filter((p) => !p.deathDate && !out.has(p.id)).map((p) => [p.id, p]));
    if (by.size < 13) return null;
    const ps = W().often((i) => by.has(i)).map((i) => by.get(i));
    return ps.length < 4 ? null : plainPart("最近", tilesOf(ps, ctx));
  }
  /** 実家・親戚（家ごとの段と、家の無い親戚）→ 友人・知人（友人の家・グループ・子の園や学校の人・ほかの人）→ 未分類（家も間柄も選ばずに足した人）。順は js/social-who.js。 */
  function othersParts(ctx, list) {
    return [["実家・親戚", ["house", "kin"]], ["友人・知人", ["pals", "group", "circle", "tie"]], ["未分類", ["none"]]].map(([title, kinds]) => {
      const xs = list.filter((x) => kinds.includes(x.kind)), box = node(html`<div class="sc-hhs"></div>`);
      if (!xs.length) return null;
      box.append(...xs.map((x) => (xs.length === 1 && x.title === title ? tilesOf(x.people, ctx, null, "is-list") : homePart(x, ctx))));
      return plainPart(title, box);
    }).filter(Boolean);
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
    if (tKin && rest.length) { const r = node(html`<div class="sc-rm-rest"></div>`); r.append(...rest.map(nodeOf)); w.append(plainPart("その他の親族", r)); }
    const gp3 = par(c.id).flatMap((x) => par(x.id)).some((x) => par(x.id).length);
    const opts = [["up", "上の世代", gp3, tUp], ["kin", "その他の親族", rest.length || sibs.length, tKin]].filter((o) => o[2] || o[3]);
    w.querySelector(".sc-rm-opts").append(...opts.map(([k, l, , on]) => node(html`<button type="button" class="chip" data-o="${k}" aria-pressed="${String(!!on)}">${l}</button>`)));
    const who = uniq(P.filter((p) => (G.g.get(p.id) || []).length)).sort(byFamily);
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

  /** 人の面（札なしの一本）：わが家 → 最近 → 訊くこと（同じ人？・同じ家？・親は？。件数だけの畳み）→ 実家・親戚 → グループ・友人・知人 → 家を足す・まとめて入れる。 */
  function peopleFace() {
    const P = L().list("people"), H = L().list("households");
    if (!P.length && !H.length) { const e = emptyOf(faceOf("people")); e.append(startBtn()); return e; }
    const t = KN.util.todayKey(), ctx = { P, H, G: KN.social.graph(P), today: t, fo: { people: P, houses: H } };
    const wrap = node(html`
      <div class="sc-people">
        <div class="js-list"></div>
      </div>
    `);
    const list = wrap.querySelector(".js-list");
    const adds = () => { const w = node(html`<div class="sc-adds sc-pad"><button type="button" class="chip js-add-house">${icon("plus")}家を追加</button><button type="button" class="chip js-add-many">${icon("plus")}複数人を追加</button></div>`);
      w.firstChild.addEventListener("click", () => houseSheet(null));
      w.lastChild.addEventListener("click", () => KN.socialIo.bulkSheet());
      return w; };
    const all = W().sections(), mine = (all.find((x) => x.kind === "mine") || { people: [] }).people;
    const asks = [...KN.socialSame.pairsPart(ctx.fo), W().straysPart(ctx.fo)].filter(Boolean).map((sec) => { const rows = sec.lastElementChild; return padOf(KN.socialHome.fold("sc-pairs", `${sec.getAttribute("aria-label")} ${rows.childElementCount}件`, () => rows)); });
    list.append(...[familyPart(ctx, mine), oftenPart(ctx, mine), ...asks, ...othersParts(ctx, all), adds()].filter(Boolean));
    return wrap;
  }

  /** 次の誕生日（月日と、あと何日）。 */
  function birthNext(p, t) {
    const m = /(\d{2})-(\d{2})$/.exec(p.birthDate || p.birthMonthDay || "");
    if (!m) return null;
    const at = (y) => Date.parse(KN.social.onYear(`${m[1]}-${m[2]}`, y)), now = Date.parse(t), y = +t.slice(0, 4);
    return { md: `${+m[1]}/${+m[2]}`, n: Math.round(((at(y) >= now ? at(y) : at(y + 1)) - now) / 864e5) };
  }
  /** 写真の口：選ぶ → 位置の紙 → 入れる（js/social-setup.js）。もう入っていれば、替えるか外すか。 */
  const photoOf = (kind, x) => (e) => {
    const was = x.photo && x.photo.id ? x.photo : null, set = KN.socialSetup;
    const pick = () => set.pickPhoto().then((b) => set.putPhoto(kind, x.id, b));
    if (!was) { pick(); return; }
    KN.ui.popMenu(e.currentTarget, [{ label: "写真を変更", onPick: pick }, { label: "写真を削除", onPick: () => {
      F().clearPhoto(kind, x.id);
      KN.ui.toast("写真を削除しました", { action: { label: "元に戻す", onClick: () => L().update(kind, x.id, { photo: was }) } });
    } }]);
  };
  /** 頁の頭の段（大きな顔か家の写真・名前・丸薬）。 */
  function hero(x, kind, pills, fo) {
    const bare = kind === "households" && !(x.photo && x.photo.id);
    const w = node(html`<div class="sc-hero" data-kind="${kind}"><div class="sc-hero-photo ${bare ? "is-bare" : ""}"><button type="button" class="js-photo ${bare ? "sc-hero-cam" : ""}" aria-label="写真">${bare ? icon("camera-plus") : ""}</button></div><h2 class="sc-hero-name">${x.deathDate ? "故 " : ""}${x.displayName || x.name}</h2><div class="sc-hero-pills"></div></div>`);
    const ph = w.firstChild, b = ph.firstChild;
    if (bare) ph.prepend(F().face(x, 120, fo)); else b.append(F().face(x, 120, fo));
    b.addEventListener("click", photoOf(kind, x));
    w.lastChild.append(...pills.filter((q) => q && q[0]).map(([s, tone]) => F().pill(s, tone)));
    return w;
  }
  /** 顔の列（56）：名前と添え字。押すとその人の頁。 */
  const facesRow = (list, fo, label) => W().grid(list, { fo, label, go: (p) => openPerson(p.id) });
  /** 近況の一行を直す・消す紙（i は updates の番。新しく入れるのは「近況」の紙＝js/social-ties.js）。 */
  function noteSheet(p, i) {
    const all = p.updates || [], u = all[i] || { date: KN.util.todayKey(), text: "" }, put = (list) => { L().update("people", p.id, { updates: list }); return () => L().update("people", p.id, { updates: all }); };
    const body = node(html`<div class="sc-form"><label class="field"><span class="field-label">内容</span><textarea class="textarea is-ruled js-t" rows="3" autocomplete="off">${u.text}</textarea></label>
      <label class="field"><span class="field-label">日付</span><input type="hidden" class="input js-date" data-when="day" data-chips="past" aria-label="日付" value="${u.date || ""}"></label></div>`);
    let h = null;
    const read = () => { const v = body.querySelector(".js-t").value.trim(); return v ? { text: v, date: body.querySelector(".js-date").value || null } : null; };
    h = formSheet({ title: p.displayName, body, read, write: (r) => put(all.map((x, j) => (j === i ? { ...x, ...r } : x))), menu: KN.ui.delMenu(() => put(all.filter((_, j) => j !== i)), { sheet: () => h }) });
    return h;
  }
  /** 好みとほしい物の紙（人の頁から）。 */
  function tasteSheet(id) {
    const p = L().get("people", id), body = node(html`<div class="sc-form">${tasteFields(p)}</div>`);
    return formSheet({ kind: "people", id, title: "好み・ほしい物", body, nodel: true, read: () => tasteRead(p, (q) => body.querySelector(q)) });
  }
  /** 次に会ったら：話すこと・聞くこと。丸で済む（元に戻す）。 */
  function askPart(p) {
    const xs = (p.askNext || []).filter(Boolean);
    if (!xs.length) return null;
    return plainPart("次に会ったら", rowsOf(xs.map((x, i) => F().dot(F().row({ title: x, end: false, attrs: { ask: String(i) } }), x, () => {
      L().update("people", p.id, { askNext: xs.filter((_, j) => j !== i) });
      KN.ui.toast("完了にしました", { actions: [{ label: "元に戻す", onClick: () => L().update("people", p.id, { askNext: xs }) }, { label: "記録する", onClick: () => KN.socialLog.meetSheet(null, { personIds: [p.id], summary: x }) }] });
    }))));
  }
  /** 連絡の口：電話・メッセージ・メール・LINE・地図（番号の字は出さない）。[絵, 名, 行き先, 写す [名, 字]] */
  function waysOf(p, h) {
    const of = (k) => (Array.isArray(p.contacts) ? p.contacts : []).filter((c) => c && c.kind === k && c.value).map((c) => String(c.value).trim())[0], tel = (of("tel") || "").replace(/[^\d+]/g, ""), num = ["番号", of("tel")];
    const line = of("line"), xs = [tel && ["phone", "電話", `tel:${tel}`, num], tel && ["chat", "メッセージ", `sms:${tel}`, num], of("mail") && ["envelope-simple", "メール", `mailto:${of("mail")}`, ["アドレス", of("mail")]],
      /^https:\/\//.test(line || "") && ["chat", "LINE", line, ["リンク", line]], h && h.address && ["map-pin", "地図", `https://maps.apple.com/?q=${encodeURIComponent(h.address)}`, ["住所", h.address]]].filter(Boolean);
    return xs;
  }
  const wayItems = (p) => waysOf(p, p.householdId && L().get("households", p.householdId)).map(([ico, label, href]) => ({ icon: ico, label,
    onPick: () => { if (/^https/.test(href)) window.open(href, "_blank", "noopener"); else location.href = href; } }));
  function reachPart(p, h) {
    const xs = waysOf(p, h);
    if (!xs.length) return null;
    const box = node(html`<div class="sc-reach">${xs.map(([ico, l, href]) => html`<a class="sc-reach-b" href="${href}" ${/^https/.test(href) ? KN.util.raw(`target="_blank" rel="noopener noreferrer"`) : ""}><span class="sc-reach-i">${icon(ico)}</span><span>${l}</span></a>`)}</div>`);
    /* 押さえると、字を出さずに写せる（ほかのアプリの欄へ）。 */
    [...box.children].forEach((a, i) => { const [what, v] = xs[i][3]; KN.ui.rowMenu(a, () => [{ icon: "copy", label: `${what}をコピー`, onPick: () => KN.util.copy(v).then((ok) => KN.ui.toast(ok ? "コピーしました" : "コピーできませんでした")) }]); });
    return box;
  }
  /** これから：その人・その家の、自分で入れた予定と行事（近い順。始めの max 件と、残りは畳む）。 */
  function aheadPart(X, own, sug, max = 5) {
    const xs = [...KN.socialLog.future(X.t, { todo: true }).filter(own).map((x) => [x.date, () => KN.socialLog.rowOf(x, X, { soon: true })]),
      ...KN.socialView.bundle(R().suggestionsOf(ruleCtx(), X.t).filter((s) => s.date && !KN.socialView.quiet(s) && !KN.socialView.held(s) && sug(s)).map((s) => ({ s, date: s.dueDate || s.date, kind: "due", done: s.status === "done" })))
        .map((b) => [b.date, () => planRow(b, X.t, X.fo, { me: X.me })])]
      .sort((a, b) => String(a[0] || "9").localeCompare(String(b[0] || "9")));
    if (!xs.length) return null;
    const make = (l) => F().years(l.map(([d, f]) => [d, f()]), X.t, false, true), sec = plainPart("今後の予定", make(xs.slice(0, max)));
    sec.classList.add("sc-ahead");
    if (xs.length > max) sec.append(KN.socialHome.fold("", `ほか${xs.length - max}件`, () => make(xs.slice(max))));
    return sec;
  }

  /** 人の頁：顔・名前・続柄 → 連絡のボタン → 誕生日／年齢／家 → 次に会ったら → これから → 記録 → 好み・ほしい物 → 家族・関係 → 子なら子どもの記録。
      足すのは下の＋（その人が選ばれて開く）。 */
  function personPage() {
    const p = L().get("people", pid);
    if (!p) return null;
    pid = p.id;   // 統合した人の頁なら、残した人の頁に
    const X = KN.socialLog.kit(pid), t = X.t, P = X.fo.people, H = X.fo.houses, V = KN.social, G = V.graph(P), h = H.find((x) => x.id === p.householdId);
    const ctx = { P, H, G, today: t, fo: X.fo };
    const w = node(html`<div class="sc-person"></div>`), b = birthNext(p, t), age = ageLine(p, t), reach = reachPart(p, h);
    w.append(hero(p, "people", [[relOf(p, ctx), "none"]], ctx.fo));
    if (reach) w.append(reach);
    const facts = node(html`<div class="sc-facts"></div>`);
    /* 亡くなった人は誕生日・年齢の代わりに 命日（年）・次の年忌（日）。 */
    const dd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.deathDate || ""), mem = dd && V.memorials(p.deathDate).find((x) => x.date >= t);
    const life = dd ? [["命日", `${+dd[2]}/${+dd[3]}`, `${dd[1]}年`], ["年忌", mem && (mem.nth === 1 ? "一周忌" : `${mem.nth}回忌`), mem && KN.util.formatDay(mem.date)]]
      : [["誕生日", b && b.md, b && (b.n > 1 ? `あと${b.n}日` : b.n ? "明日" : "今日")], ["年齢", age]];
    for (const [k, v, sub, go] of [...life, ["家", h && h.name, "", h && (() => openHouse(h.id))]]) {
      if (!v) continue;
      const f = document.createElement(go ? "button" : "div");
      f.className = "card sc-fact";
      f.dataset.k = k;
      f.append(node(html`<span>${k}</span>`), node(html`<b>${/^\d+歳$/.test(v) ? KN.util.figure(parseInt(v, 10), "歳") : v}</b>`), ...(sub ? [node(html`<small>${sub}</small>`)] : []));
      if (go) f.addEventListener("click", go);
      facts.append(f);
    }
    if (facts.childElementCount) w.append(facts);
    const put = (sec) => { if (sec) w.append(sec); };
    if (!hasRole(p, "self")) put(lastPart(p.id, X));
    put(askPart(p));
    /* 好み・ほしい物：ほしい物は押すと、その品であげる紙へ。会う前・贈る前に見るものなので、記録より上に。 */
    const taste = [["好き", p.likes], ["苦手", p.dislikes], ["気をつけること", p.considerations]].filter((x) => (x[1] || []).length).map(([k, v]) => F().row({ title: v.join("、"), sub: k }))
      .concat(openWishes(p).map((x) => withMenu(F().row({ title: x.text, sub: "ほしい物", go: () => giftSheet(null, { direction: "planned", personIds: [p.id], item: x.text, url: x.url || "" }) }), () => KN.socialMenus.wish(p.id, x))));
    const tasty = () => {
      const sec = plainPart("好み・ほしい物", taste.length ? rowsOf(taste) : node(html`<p class="sc-none">まだありません</p>`));
      sec.firstChild.append(linkOf("js-taste", taste.length ? "編集" : "追加", () => tasteSheet(p.id)));
      return sec;
    };
    if (taste.length) w.append(tasty());
    for (const [title, kinds] of [["相談・決めたこと", ["agenda", "decisions"]], ["行きたい所", ["spots"]], ["テイクアウト", ["takeout"]]]) {
      const rows = KN.socialOps.linked((x) => (x.personIds || []).includes(p.id), kinds);
      put(rows.length ? plainPart(title, rowsOf(rows)) : null);
    }
    put(aheadPart(X, (x) => KN.socialLog.whoOf(x).includes(p.id), (s) => s.personId === p.id));
    put(pastPart(p.id, X));
    if (!taste.length && !hasRole(p, "self")) w.append(tasty());
    const kin = (G.g.get(p.id) || []).map((e) => [P.find((x) => x.id === e.to), V.kin(P, p.id, e.to, G) || kindLabel(e.kind)]).filter((x) => x[0]);
    /* 子のまわりの人：だれの先生・友だちか、その友だちの保護者（と、だれの保護者か）。クラスなどは「編集」から。 */
    const ring = (p.circles || []).filter((c) => c && c.childId && P.some((x) => x.id === c.childId)), met = new Set(kin.map((x) => x[0].id));
    const near = [...ring.map((c) => { const pal = c.kind === "guardian" && P.find((x) => x.id === c.of); return pal ? [pal, "子"] : [P.find((x) => x.id === c.childId), [c.kind === "friend" ? "友だち" : "", c.cls].filter(Boolean).join("・") || "子ども"]; }),
      ...P.filter((x) => (x.circles || []).some((c) => c && c.kind === "guardian" && c.of === p.id)).map((x) => [x, /[（(].+[）)]$/.test(x.displayName || "") ? "" : "保護者"])].filter((x) => !met.has(x[0].id) && met.add(x[0].id));
    if (kin.length || near.length) {
      const sec = plainPart("家族・関係", facesRow([...kin, ...near], ctx.fo));
      if (ring.length) sec.firstChild.append(linkOf("js-ring", "編集", () => KN.socialKids.circleSheet(P.find((x) => x.id === ring[0].childId), p)));
      if (kin.length && G.self) sec.firstChild.append(linkOf("js-tree", "関係図", () => openTree(p.id)));
      w.append(sec);
    }
    if (hasRole(p, "child")) {
      const born = /^\d{4}-/.test(p.birthDate || ""), K = KN.socialKids;
      w.append(plainPart("子どもの記録", tiles(K.SECS.filter(([id]) => born || id === "words" || id === "circle"), (sec) => K.open(p.id, sec))));
    }
    return w;
  }

  /** 前に 会った・あげた・もらった日の札（人・家の頁の頭）。押すと、その向きの記録だけの頁。 */
  function lastPart(id, X) {
    const K = KN.socialLog, xs = K.past(X.t).filter((x) => x.date).filter(K.withOf(id, X)), w = node(html`<div class="sc-facts is-last"></div>`), gift = (way) => (x) => x.kind === "gift" && x.rec.direction === way;
    for (const [dir, label, is] of [["meet", "会った", (x) => x.kind === "meet" || x.kind === "trip"], ["given", "あげた", gift("given")], ["received", "もらった", gift("received")]]) {
      const x = xs.find(is);
      if (!x) continue;
      const far = x.date.slice(0, 4) !== X.t.slice(0, 4) && `${x.date.slice(0, 4)}年`, n = -KN.util.daysUntil(x.date), b = node(html`<button type="button" class="card sc-fact" data-k="${label}"><span>${label}</span><b>${md(x.date)}</b><small>${dir === "meet" ? (n < 1 ? "今日" : n < 61 ? `${n}日前` : far || `${Math.round(n / 30)}か月前`) : [far, x.rec.item || x.rec.occasion].filter(Boolean).join(" ")}</small></button>`);
      b.addEventListener("click", () => openPast(id, dir));
      w.append(b);
    }
    return w.childElementCount ? w : null;
  }
  /** 人・家の頁の「記録」：新しい何件かと「すべて見る」。 */
  function pastPart(id, X) {
    const log = KN.socialLog.logOf(id, X);
    if (!log) return null;
    const sec = plainPart("記録", log.el);
    if (log.more) { const d = node(html`<div class="sc-dos"><button type="button" class="sc-do js-past">すべて見る ${String(log.n)}件${icon("chevron")}</button></div>`); d.firstChild.addEventListener("click", () => openPast(id)); sec.append(d); }
    return sec;
  }

  /** 家の頁：写真・名前と丸薬 → この家の人 → これから → 記録 → （わが家なら）記念日 → この家の決まり・メモ・年賀状など → 住所・宗派（あるものだけ畳む）。直すは紙。 */
  function housePage() {
    const h = L().get("households", hid);
    if (!h) return null;
    hid = h.id;
    const X = KN.socialLog.kit(), t = X.t, P = X.fo.people, me = P.find((p) => hasRole(p, "self")), ours = !!me && me.householdId === h.id;
    const ms = P.filter((p) => p.householdId === h.id).sort(byFamily), ids = new Set(ms.map((p) => p.id));
    const w = node(html`<div class="sc-house"></div>`), put = (sec) => { if (sec) w.append(sec); };
    w.append(hero(h, "households", [[!ours && h.owner && `担当：${ownerLabel(h.owner)}`, "none"], [h.travelTime && (/から/.test(h.travelTime) ? h.travelTime : `わが家から${h.travelTime}`), "none"]], X.fo));
    const who = plainPart("家族構成", facesRow(ms.map((p) => [p, p.deathDate ? "故" : ageLine(p, t)]), X.fo, W().shorten(ms)));
    const add = node(html`<div class="sc-dos"><button type="button" class="sc-do js-add" aria-label="${h.name}に人物を追加">${icon("plus")}人を追加</button></div>`);
    add.firstChild.addEventListener("click", () => personSheet(null, { householdId: h.id }));
    who.append(add);
    if (ms.length > 1) who.firstChild.append(linkOf("js-tree", "関係図", () => openTree(ms[0].id)));
    if (!ours) put(lastPart(h.id, X));
    w.append(who);
    /* わが家は、これからと記録がそのまま上の札の中身なので、ここには出さない。 */
    if (!ours) {
      put(aheadPart(X, KN.socialLog.withOf(h.id, X), (s) => s.householdId === h.id || ids.has(s.personId)));
      put(pastPart(h.id, X));
    } else put(KN.socialOps.annivPart());
    const cs = (Array.isArray(h.customs) ? h.customs : []).filter((c) => c && c.key), g = !ours && KN.social.greetingOf(h, KN.social.greetYear(t)), said = g && KN.social.GREETINGS.filter((c) => g[c.id]).map((c) => c.label).join("・");
    const rows = [...cs.map((c) => F().row({ lead: F().ped("misc", 40, "flag"), title: c.value ? `${c.key}：${c.value}` : c.key, sub: "この家の決まり", go: () => houseSheet(h.id) })),
      ...[["memo", "メモ"], ["hostingNote", "来客時のもてなし"]].filter(([k]) => h[k]).map(([k, l]) => F().row({ lead: F().ped("misc", 40, "notes"), title: h[k], sub: l, go: () => houseSheet(h.id) })),
      ours ? F().row({ lead: F().ped("misc", 40, "steps"), title: "家族年表", go: () => toFace("chart") }) : F().row({ lead: F().ped("letter", 40, "envelope-simple"), title: "年賀状・挨拶状", sub: said || "", go: () => toFace("greet") })];
    w.append(rowsOf(rows, 1));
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
      if (add) addChip(host, add, (it) => { join(items, it); set(it.id); paint(); });
    };
    paint();
  }
  /* 候補に無い人・家を、紙を閉じずにその場で作る（作り直しに戻らせない）。名前とどこの人だけで作り、くわしくは後でその人・家の紙で。
     作った物は、開いている紙の控え（box）に入る：紙を保存せずに閉じれば外し、保存のあとの「元に戻す」でも一緒に外す。 */
  const boxes = [];
  let before = null;   // 書きかけから戻した紙の控え（madeBefore → 次の madeBox）
  const madeBefore = (xs) => { before = Array.isArray(xs) ? xs : null; };
  function madeBox() {
    const b = { xs: before || [], drop: () => b.xs.splice(0).forEach(([k, id]) => L().remove(k, id)),
      /* 紙が閉じた：keep が無ければ外す。"up" は下の紙の控えへ渡す。 */
      end(keep) { const i = boxes.indexOf(b); if (i >= 0) boxes.splice(i, 1); if (!keep) b.drop(); else if (keep === "up" && boxes.length) boxes[boxes.length - 1].xs.push(...b.xs); } };
    before = null;
    boxes.push(b);
    return b;
  }
  const made = (kind, r) => { if (boxes.length) boxes[boxes.length - 1].xs.push([kind, r.id]); return r; };
  const newHouse = (name, more) => { const r = made("households", L().add("households", { name, region: L().settings().region, owner: "both", ...(more || {}) })); return { id: r.id, label: r.name, rec: r }; };
  const newPerson = (name, more) => { const r = made("people", L().add("people", { displayName: name, aliases: [], roles: [], relations: [], ...(more || {}) })); return { id: r.id, label: r.displayName, rec: r }; };
  /** 手元の一覧へ、まだ居なければ（＋の候補から居る人を選ぶことがある）。 */
  const join = (list, it) => { if (!list.some((x) => x.id === it.id)) list.push(it); };
  /** 札の列に「＋追加」を一つ（first なら頭に）。人・家（kind）は js/social-same.js の紙で（候補・どこの人）、ほかは名前を訊いて make で作り、
      then（呼び手の手元の一覧へ）→ done（選んで塗り直す）。 */
  function addChip(host, { what, kind, label = "追加", make, then, first, extra, place, skip }, done) {
    const row = host.querySelector(".chip-row") || host.appendChild(node(html`<div class="chip-row"></div>`));
    if (row.querySelector(".js-new")) return;
    const b = node(html`<button type="button" class="chip js-new">${icon("plus")}${label}</button>`);
    b.addEventListener("click", async () => {
      const name = kind ? null : await KN.ui.prompt({ title: `${what}を追加`, label: "名前", okLabel: "追加" });
      const it = kind ? await KN.socialSame.addSheet(kind, { what, extra, place, skip }) : name && make(name);
      if (!it) return;
      KN.motion.fire("save");
      if (then) then(it);
      done(it);
    });
    if (first) row.prepend(b); else row.append(b);
  }
  /* 三桁の数字の前の「,」では区切らない（「本 1,500円」）。social-ties.js の words も同じ。 */
  const words = (s) => String(s || "").split(/、|[,，](?!\d{3}(?!\d))/).map((x) => x.trim()).filter(Boolean);
  /** 紙の足もとは、主のボタン一つ（直す紙は変えるまで「閉じる」＝ui.js の restFoot）。やめるは × か下へ払う。
      「キャンセル」を並べるのは、確かめの小さな札（as: "dialog"）だけ。 */
  const okFoot = (word) => node(html`<div class="btn-row"><button class="btn btn-primary js-ok grow">${word || "保存"}</button></div>`);
  /** 直した一件を元へ戻す形（直す前に無かった欄は null に）。 */
  function undoPatch(before, patch) {
    const back = {};
    for (const k of Object.keys(patch)) back[k] = Object.prototype.hasOwnProperty.call(before, k) ? before[k] : null;
    return back;
  }
  /* メモから移すときの後始末（{ save, undo }）。紙を開くあいだだけ預け、開いた formSheet が拾う。 */
  let carry = null;
  function carrying(also, fn) { carry = also || null; try { return fn(); } finally { carry = null; } }
  /** 紙を開き、保存で kind に書く（write があればそれで。戻す関数を返す）。after は一緒に書くもの（同じく戻す関数を返す）。保存のあと「元に戻す」。 */
  /* stay … 「続けて追加」と、欄 [data-stay] の改行で、紙を閉じずに一件入れて次へ（stay(足した物) が欄を空ける）。read は何件も（配列）返してよい。 */
  function formSheet({ kind, id, title, body, read, first, watch, also, after, write, nodel, again, stay, menu, draft, edit }) {
    const twin = !id && !write && (kind === "people" || kind === "households"), box = madeBox();
    let saved = false, last = null;   // last … 「続けて」で最後に足した一件（紙を閉じたら、その行を見せる）
    const was = kind && id ? L().get(kind, id) : null, isNew = !was && !(write && menu), tail = [also, carry].filter(Boolean);
    const foot = okFoot(isNew ? "追加" : "");
    /* 続けて：保存して、同じ向き・きっかけ・日の次の一件の紙へ（新しく入れるときだけ）。 */
    if (isNew && (again || stay)) foot.querySelector(".js-ok").before(node(html`<button class="btn btn-soft js-again grow">続けて追加</button>`));
    let h = null;
    KN.ui.whenFields(body);
    h = KN.ui.sheet({ title, content: body, footer: foot, guard: true, edit: edit == null ? !isNew : edit, watch, rec: write ? null : [[`social.${kind}`, id]], onClose: () => { box.end(saved); if (last) showNew(last); }, draft: draft && { kind: "social", id: () => [kind, id || null, { ...draft(), ...(box.xs.length ? { made: box.xs } : {}) }] },
      menu: menu || (was && !nodel ? [...(kind === "people" || kind === "households" ? KN.socialSame.menuOf(kind, id, () => { h.tryClose(); return !h.el.classList.contains("is-open"); }) : []),
        ...KN.ui.delMenu(() => { L().remove(kind, id); return () => L().restore(kind, id); }, { sheet: () => h })] : null) });
    /* 新しい人・家は、同じ名が居れば保存の前に訊く（js/social-same.js）。閉じれば紙に戻る。 */
    async function submit(next) {
      if (h.el.dataset.asking) return;
      const rec = read();
      if (!rec) return;
      const q = twin && KN.socialSame.check(kind, rec);
      if (!q) { commit(rec, next); return; }
      h.el.dataset.asking = "1";
      const r = await q;
      delete h.el.dataset.asking;
      if (r) commit(r.use ? rec : { ...rec, ...r.more }, next, r.use);
    }
    const put = (rec) => [].concat(rec).map((r) => L().add(kind, r)), added = (n) => (n > 1 ? `${n}件を追加しました` : "追加しました");
    function commit(rec, next, use) {
      saved = true;
      if (next === true && stay) {
        const xs = put(rec), more = after ? after(xs[0]) : null, held = tail.splice(0);
        held.forEach((x) => x.save());
        last = xs[xs.length - 1].id;
        KN.motion.fire("save");
        KN.ui.toast(added(xs.length), { action: { label: "元に戻す", onClick: () => { xs.forEach((x) => L().remove(kind, x.id)); if (more) more(); held.forEach((x) => x.undo()); } } });
        stay(xs);
        return;
      }
      h.close();
      KN.motion.fire("save");
      let undo, now = rec;
      if (write) undo = write(rec);
      else if (use) ({ now, undo } = KN.socialSame.into(kind, use, rec));
      else if (was) { const back = undoPatch(was, rec); now = L().update(kind, id, rec); undo = () => L().update(kind, id, back); }
      else { const xs = put(rec); now = xs[0]; undo = () => xs.forEach((x) => L().remove(kind, x.id)); if (next !== true) showNew(xs[xs.length - 1].id); }
      const more = after ? after(now) : null;
      if (!was) tail.forEach((x) => x.save());
      KN.ui.toast(isNew && !use ? added([].concat(rec).length) : "保存しました", { action: { label: "元に戻す", onClick: () => { undo(); box.drop(); if (more) more(); if (!was) tail.forEach((x) => x.undo()); } } });
      if (isNew && next === true) again(rec);
    }
    /* 金額は、打ち終えたら三桁ごとに区切る。 */
    body.addEventListener("change", (e) => { const n = e.target.matches(".js-amount, .js-ramount, .js-la") && parseYen(e.target.value); if (typeof n === "number") e.target.value = n.toLocaleString("ja-JP"); });
    /* 改行は次の欄へ、見えている最後の欄で保存。 */
    body.addEventListener("keydown", (e) => {
      if (!e.target.matches("input, .is-line") || !KN.util.isEnter(e)) return;
      e.preventDefault();
      if (stay && isNew && e.target.matches("[data-stay]") && e.target.value.trim()) { submit(true); return; }
      const fs = [...body.querySelectorAll("input, .is-line")].filter((f) => f.getClientRects().length);
      const next = fs[fs.indexOf(e.target) + 1];
      if (next) next.focus(); else submit();
    });
    foot.querySelector(".js-ok").addEventListener("click", () => submit());
    if (foot.querySelector(".js-again")) foot.querySelector(".js-again").addEventListener("click", () => submit(true));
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
  const lineField = (cls, label, v, more = "") => html`<label class="field"><span class="field-label">${label}</span><input class="input ${cls}" value="${v}" ${KN.util.raw(more)} autocomplete="off" enterkeyhint="next"></label>`;
  /** 好み・ほしい物の欄（人の紙と、人の頁の「好み・ほしい物」で同じ）。 */
  const tasteFields = (d) => html`${lineField("js-likes", "好き", (d.likes || []).join("、"))}${lineField("js-dislikes", "苦手", (d.dislikes || []).join("、"))}
    ${lineField("js-consider", "気をつけること", (d.considerations || []).join("、"))}${lineField("js-wishes", "ほしい物", openWishes(d).map((w) => (w.url ? `${w.text} ${w.url}` : w.text)).join("、"))}`;
  const tasteRead = (d, $) => ({ likes: words($(".js-likes").value), dislikes: words($(".js-dislikes").value), considerations: words($(".js-consider").value), wishes: wishesOf(d, $(".js-wishes").value) });
  /* 連絡先：contacts（{ kind, value } の並び）。画面は電話・メール・LINE を一つずつ。知らない種類・二つ目からは残す。書き出し（VCF）と AI の文には出さない。 */
  const REACH = [["tel", "電話", `inputmode="tel"`], ["mail", "メール", `inputmode="email" autocapitalize="off" spellcheck="false"`], ["line", "LINE", `inputmode="url" autocapitalize="off" spellcheck="false"`]];
  const reachOf = (d, k) => ((Array.isArray(d.contacts) ? d.contacts : []).find((c) => c && c.kind === k) || {}).value || "";
  const reachFields = (d) => html`${REACH.map(([k, l, more]) => lineField(`js-c-${k}`, l, reachOf(d, k), more))}`;
  function reachRead(d, $) {
    const was = Array.isArray(d.contacts) ? d.contacts : [], first = new Map(REACH.map(([k]) => [k, was.find((c) => c && c.kind === k)]));
    const now = REACH.map(([k]) => [k, $(`.js-c-${k}`).value.trim()]).filter(([, v]) => v).map(([kind, value]) => ({ ...(first.get(kind) || {}), kind, value }));
    return [...now, ...was.filter((c) => c && ![...first.values()].includes(c))];
  }

  /** 人の紙。preset は新しく作るときの既定（{ householdId, roles }）。 */
  function personSheet(id, preset) {
    const d = (id && L().get("people", id)) || { displayName: "", aliases: [], roles: [], relations: [], ...(preset || {}) };
    const P = L().list("people");
    let sex = d.sex || null, hh = KN.socialSame.placeAt(d);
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
        <div class="field is-wrap"><span class="field-label">どこの人</span><div class="js-house"></div></div>
        <label class="field"><span class="field-label">グループ</span>
          <input class="input js-groups" value="${(d.groups || []).join("、")}" autocomplete="off" enterkeyhint="next"></label>
        <div class="js-gpick" hidden></div>
        <details class="set-more sc-more js-reach"><summary>連絡先</summary>${reachFields(d)}</details>
        <details class="set-more sc-more js-taste"><summary>好み・ほしい物</summary>${tasteFields(d)}</details>
        <details class="set-more sc-more js-rel-more"><summary>性別・呼び名・関係</summary>
          <div class="field"><span class="field-label">性別</span><div class="js-sex"></div></div>
          <div class="field"><span class="field-label">わが家<wbr>での<wbr>続柄</span><div class="js-role"></div></div>
          <label class="field"><span class="field-label">呼び名</span>
            <input class="input js-alias" value="${(d.aliases || []).join("、")}" autocomplete="off" enterkeyhint="next"></label>
          <div class="field js-kin-f"><span class="field-label">家族から<wbr>見た<wbr>続柄</span><ul class="sc-kin js-kin"></ul></div>
          <div class="field"><span class="field-label">ほかの<wbr>人との<wbr>関係</span><ul class="sc-links js-links"></ul>
            <div class="js-kind"></div><div class="js-to" hidden></div></div>
        </details>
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
    /* 中に何かある段だけ開いておく。新しい人は関係の段も（つながりが呼び方と関係図を決める）。 */
    $(".js-taste").open = !!(d.likes || []).length || !!(d.dislikes || []).length || !!(d.considerations || []).length || !!openWishes(d).length;
    $(".js-reach").open = !!(d.contacts || []).length;
    $(".js-rel-more").open = !id || !!(d.sex || (d.roles || []).length || (d.aliases || []).length || (d.relations || []).length);
    pickChips($(".js-sex"), SEXES, () => sex, (v) => { sex = v; paintLinks(); });
    KN.socialSame.placeChips($(".js-house"), () => hh, (v) => { hh = v; });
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
            ${mine.has(e.to) ? html`<button type="button" class="icon-btn is-sm js-x" aria-label="関係を削除">${icon("close")}</button>` : ""}</li>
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
    /* 種類を選ぶと、まだつながっていない人。選べば線を足して種類は外れる。 */
    function paintTo(linked) {
      const host = $(".js-to");
      host.hidden = !kind;
      if (host.hidden) return;
      const link = (pid) => { rels.push({ toPersonId: pid, kind }); kind = null; paintKind(); paintLinks(); };
      W().pick(host, { get: () => null, set: link, self: true, only: new Set(P.filter((p) => p.id !== me && !linked.has(p.id)).map((p) => p.id)), title: kindLabel(kind),
        skip: () => [me, ...linked], add: (it) => { join(P, it.rec); nameOf.set(it.id, it.label); } });
    }
    const paintKind = () => pickChips($(".js-kind"), KINDS, () => kind, (v) => { kind = v; paintLinks(); });
    paintKind();
    paintLinks();

    const read = () => {
      const name = $(".js-name").value.trim();
      if (!name) { $(".js-name").focus(); return null; }
      const birth = KN.social.parseBirth($(".js-birth").value);
      if (!birth) { $(".js-birth").focus(); KN.ui.toast("誕生日を読み取れませんでした"); return null; }
      return { displayName: name, kana: $(".js-kana").value.trim(), ...birth, sex, ...KN.socialSame.placeRec(hh, !id || d.tie === "none"), roles: roleList(),
        aliases: words($(".js-alias").value), groups: words($(".js-groups").value), relations: rels,
        ...tasteRead(d, $), ...ties.read(), ...((d.contacts || []).length || REACH.some(([k]) => $(`.js-c-${k}`).value.trim()) ? { contacts: reachRead(d, $) } : {}) };
    };
    return formSheet({ kind: "people", id, title: id ? d.displayName : "人物を追加", body, read, first: $(".js-name"),
      watch: () => JSON.stringify(rels), draft: () => ({ ...preset, sex, ...KN.socialSame.placeRec(hh, false), roles: roleList(), relations: rels }) });
  }

  const HOUSE_MORE = [["address", "住所"], ["travelTime", "わが家からの所要時間"], ["religion", "宗派"], ["temple", "菩提寺"],
    ["hostingNote", "来客時のもてなし"], ["memo", "メモ"]];
  /* 家の紙は 名前・担当・住所・この家の決まり・メモ。ほかの4つ（時間・宗派・菩提寺・もてなし）は値のある家だけ出す。
     出さない欄は rec に入れない（update は足し合わせなので記録は残る。REDESIGN-2 11節）。 */
  /** 家の紙。家の人は、選べばこの家に入り、外せば出る（人の記録へ。after）。「親」は、家の人どうしに関係が無く、続柄の分からない人が居るときだけ訊き、選べば残りの人を子とする。
      preset.memberIds・elderIds＝はじめに選んでおく人、ask＝[鍵, 左の釦の字]（「同じ家？」「親は？」から。押せば次から出さない＝settings.homesOff）。 */
  function houseSheet(id, preset) {
    const { memberIds = [], elderIds = [], ask, ...more } = preset || {}, d = (id && L().get("households", id)) || { name: "", region: L().settings().region, owner: "both", ...more };
    let region = d.region || L().settings().region, owner = d.owner || "both", tie = d.tie === "friend" ? "friend" : "kin";
    const P = L().list("people"), were = P.filter((p) => id && p.householdId === id).map((p) => p.id), ids = new Set([...were, ...memberIds]), elders = new Set(elderIds);
    const inside = () => P.filter((p) => ids.has(p.id) && !p.deathDate).sort(byFamily), ours = P.some((p) => were.includes(p.id) && (hasRole(p, "self") || hasRole(p, "spouse")));
    const sure = () => { const ps = inside(); return ours || ps.length < 2 || W().kinIn(KN.social.graph(P), ps) || ps.every(W().relOf); };
    const body = node(html`
      <div class="sc-form">
        <label class="field"><span class="field-label">名前</span>
          <input class="input js-name" value="${d.name}" autocomplete="off" enterkeyhint="next"></label>
        <div class="field is-wrap js-in-f"><span class="field-label">家の人</span><div class="js-in"></div></div>
        <div class="field is-wrap js-elder-f"><span class="field-label">親</span><div class="js-elder"></div></div>
        ${ours ? "" : html`<div class="field"><span class="field-label">間柄</span><div class="js-tie"></div></div>`}
        <div class="field"><span class="field-label">担当</span><div class="js-owner"></div></div>
      </div>
    `);
    const $ = (s) => body.querySelector(s);
    const paintElder = () => { const off = sure(); for (const i of [...elders]) if (off || !ids.has(i)) elders.delete(i); $(".js-elder-f").hidden = off; redraw(); }, redraw = W().choose($(".js-elder"), inside, elders, 2);
    W().pick($(".js-in"), { ids, near: [(p) => ids.has(p.id), (p) => !ids.has(p.id) && !p.householdId && !p.deathDate && !["self", "spouse", "child"].some((r) => hasRole(p, r))].flatMap((f) => P.filter(f).sort(byFamily).map((p) => p.id)), self: true, title: "家の人", onChange: paintElder, add: (it) => join(P, it.rec) });
    paintElder();
    /** 家の出入りと親子のつながりを、人の記録へ（変わる人だけ）。戻す手を返す。 */
    const after = (r) => {
      const all = L().list("people"), backs = [], two = [...elders];
      for (const p of all) {
        const now = ids.has(p.id), patch = {};
        if (now ? p.householdId !== r.id : were.includes(p.id) && p.householdId === r.id) Object.assign(patch, KN.socialSame.placeRec(now ? r.id : null, !now));
        if (two.length && now) { const to = two[0] === p.id ? two.slice(1).map((i) => ({ toPersonId: i, kind: "spouse" })) : two.includes(p.id) ? [] : two.map((i) => ({ toPersonId: i, kind: "parent" })); if (to.length) patch.relations = [...(p.relations || []), ...to]; }
        if (Object.keys(patch).length) { backs.push([p.id, undoPatch(p, patch)]); L().update("people", p.id, patch); }
      }
      return () => backs.forEach(([i, b]) => L().update("people", i, b));
    };
    /* この家の決まり：「お歳暮：やらない、年賀状：送る」のように、「、」区切りで一つずつ。欄はいつも出し、空のまま（前も無い）なら書かない。 */
    const rules = (Array.isArray(d.customs) ? d.customs : []).filter((c) => c && c.key);
    const fs = [...HOUSE_MORE.filter(([k]) => k !== "memo" && (k === "address" || d[k])).map(([k, l]) => [k, l, d[k] || ""]),
      ["customsText", "この家の決まり", rules.map((c) => (c.value ? `${c.key}：${c.value}` : c.key)).join("、")], ["memo", "メモ", d.memo || ""]];
    for (const [k, label, v] of fs) body.append(node(html`<label class="field"><span class="field-label">${label}</span><input class="input" data-k="${k}" value="${v}" autocomplete="off" enterkeyhint="next"></label>`));
    /* 結婚した日：親の家（と値のある家）だけ。親の銀婚式・金婚式のカードが読む。空でよい。 */
    const wed = d.weddingDate || (id && R().parentsHouse(ruleCtx(), id)) ? node(html`<label class="field"><span class="field-label">結婚<wbr>した日</span>
      <input class="input js-wed" value="${/^\d{4}-\d{2}-\d{2}$/.test(d.weddingDate || "") ? d.weddingDate.replace(/-0?/g, "/") : ""}" placeholder="1980/4/29" autocomplete="off" enterkeyhint="next"></label>`) : null;
    if (wed) body.insertBefore(wed, body.lastElementChild);
    pickChips($(".js-owner"), OWNERS, () => owner, (v) => { owner = v; }, false);
    if (!ours) pickChips($(".js-tie"), KN.socialSame.TIES, () => tie, (v) => { tie = v; }, false);
    const read = () => {
      const name = $(".js-name").value.trim();
      if (!name) { $(".js-name").focus(); return null; }
      const rec = { name, region, owner, ...(tie === "friend" || d.tie ? { tie: tie === "friend" ? tie : null } : {}) };
      if (wed) {
        const v = $(".js-wed").value.trim(), w = KN.social.parseDay(v, KN.util.todayKey());
        if (!w || (v && !/\d{4}/.test(v.normalize("NFKC")))) { $(".js-wed").focus(); KN.ui.toast(w ? "年も入力してください" : "日付を読み取れませんでした"); return null; }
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
    const h = formSheet({ kind: "households", id, title: id ? d.name : "家を追加", body, read, after, first: d.name ? null : $(".js-name"), edit: memberIds.length || ask ? false : undefined, watch: () => JSON.stringify([[...ids], [...elders]]), draft: () => ({ ...more, owner, tie, memberIds: [...ids], elderIds: [...elders], ...(ask ? { ask } : {}) }) });
    if (ask) {
      const b = node(html`<button class="btn btn-soft js-no grow">${ask[1]}</button>`), was = L().settings().homesOff, off = Array.isArray(was) ? was : [];
      h.el.querySelector(".js-ok").before(b);
      b.addEventListener("click", () => { h.close(); KN.motion.fire("select"); L().setSettings({ homesOff: [...off, ask[0]] }); KN.ui.toast(`${ask[1]}にしました`, { action: { label: "元に戻す", onClick: () => L().setSettings({ homesOff: off }) } }); });
    }
    return h;
  }

  /* ---------------- 贈答（PLAN.md §2.4・docs/social/screen.md） ---------------- */

  const yen = (n) => (typeof n === "number" ? "¥" + n.toLocaleString("ja-JP") : "");
  /* 画面の向きの字。「予定」は会う予定とまぎれるので 渡す物、アイデアは 候補。 */
  const DIR = { received: "もらった", given: "あげた", planned: "渡す予定", idea: "候補" }, DIR_ICO = { received: "gift", given: "hand-gift", planned: "calendar", idea: "heart" };

  /** いくつでも選べる札（押すたび入れる・外す）。 */
  function multiChips(host, items, picked, onChange) {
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
  const THANKS = [{ id: "none", label: "未完了" }, { id: "done", label: "完了" }, { id: "skip", label: "不要" }];
  const RSTAGES = [{ id: "", label: "未着手" }, { id: "considering", label: "検討中" }, { id: "arranged", label: "手配済み" }, { id: "done", label: "完了" }];
  const OCCS = KN.social.OCCASIONS.map((o) => ({ id: o, label: o }));
  const OCC_TOP = ["誕生日", "クリスマス", "お年玉", "お中元", "お歳暮", "母の日", "父の日", "その他"];
  const occTop = () => [...new Set([...recentOf((g) => [g.occasion], 4).filter((o) => KN.social.OCCASIONS.includes(o)), ...OCC_TOP])].slice(0, 8);

  /** 札の壁を縮める（字だけの札。行事・年）：よく使う分と選んだ分だけ出し、「すべて見る」で全部（多ければ検索つき）。人・家・きっかけは js/social-who.js。 */
  function fewChips(host, items, top, { get, set, find, add }) {
    let open = false, q = "";
    const fk = (t) => String(t || "").normalize("NFKC").toLowerCase(), hit = (c) => !q || fk(c.label).includes(fk(q));
    const paint = () => {
      const near = new Set(top), shown = items.filter((c) => (open ? hit(c) : near.has(c.id) || get() === c.id)), row = node(html`<div class="chip-row"></div>`);
      for (const c of shown) {
        const b = node(html`<button type="button" class="chip" data-id="${c.id}" aria-pressed="${String(get() === c.id)}">${c.label}</button>`);
        b.addEventListener("click", () => { set(get() === c.id ? null : c.id); KN.motion.fire("select"); paint(); });
        row.append(b);
      }
      const kids = [row];
      if (open || shown.length < items.length || add) {
        const m = node(html`<div class="sc-dos">${open || shown.length < items.length ? html`<button type="button" class="sc-do" aria-expanded="${String(open)}">${open ? "閉じる" : "すべて見る"}${icon("chevron-down")}</button>` : ""}${add ? html`<button type="button" class="sc-do js-fresh">${icon("plus")}${add[0]}</button>` : ""}</div>`), all = m.querySelector("[aria-expanded]");
        if (all) all.addEventListener("click", () => { open = !open; q = ""; paint(); });
        if (add) m.lastElementChild.addEventListener("click", () => { KN.motion.fire("select"); add[1](); });
        kids.push(m);
      }
      if (open && find) {
        const inp = node(html`<input class="input" type="search" value="${q}" placeholder="検索" autocomplete="off" enterkeyhint="search" aria-label="検索">`);
        inp.addEventListener("input", () => { q = inp.value; const pos = inp.selectionStart; paint(); const n = host.querySelector("input"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } });
        kids.unshift(inp);
      }
      host.replaceChildren(...kids);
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
    if (st === "thanks") return [at ? "お礼" + at : "お礼 未完了", d ? F().near(d, KN.util.todayKey()) : "due"];
    if (st === "arranged") return ["手配済み", "none"];
    return st === "consider" || (st === "thanked" && g.returnPolicy === "required") ? [at ? "お返し" + at : "お返しを検討中", "none"] : null;
  }
  /** 贈り物（リストの中）：人ごとに、アイデアの贈り物と、その人のほしい物。押すと紙（ほしい物は、その品で新しく）。 */
  function ideasFace() {
    const gift = (g, me) => withMenu(KN.socialLog.giftRow(g, KN.socialLog.kit(me)), (li) => KN.socialMenus.fact({ kind: "gift", id: g.id, rec: g, date: g.date }, li));
    const P = L().list("people").sort(byFamily), G = L().list("gifts").filter((g) => g.direction === "idea"), w = node(html`<div class="sc-ideas"></div>`), seen = new Set();
    for (const p of P.filter((x) => !x.deathDate)) {
      const gs = G.filter((g) => !seen.has(g.id) && (g.personIds || []).includes(p.id)), ws = openWishes(p);
      gs.forEach((g) => seen.add(g.id));
      if (gs.length + ws.length) w.append(plainPart(p.displayName, rowsOf([...gs.map((g) => gift(g, p.id)),
        ...ws.map((x) => withMenu(F().row({ lead: F().ped("cele", 40), title: x.text, sub: "ほしい物", go: () => giftSheet(null, { direction: "planned", personIds: [p.id], item: x.text, url: x.url || "" }) }), () => KN.socialMenus.wish(p.id, x)))])));
    }
    const rest = G.filter((g) => !seen.has(g.id));
    if (rest.length) w.append(plainPart("その他", rowsOf(rest.map((g) => gift(g)))));
    return w.childElementCount ? w : null;
  }

  /** 一段（見出し＋行）。rows は [{ text, tag, when, tap, lead, pill }]。行は F().row（右は when か「›」の一つだけ。AUDIT A2）。 */
  function infoPart(title, rows) {
    const sec = node(html`<section class="sc-part">${title ? html`<h2 class="sc-h"><span>${KN.util.figured(title)}</span></h2>` : ""}<ul class="card sc-rows"></ul></section>`);
    sec.lastChild.append(...rows.map((r) => { const li = F().row({ lead: r.lead, title: r.text, sub: r.tag, pill: r.pill, end: r.when || null, go: r.tap }); return r.menu ? withMenu(li, r.menu) : li; }));
    return sec;
  }

  /* ---------------- 相場表（行事×関係。額は ならわし の棚に「相場／行事／関係」で） ---------------- */

  /* 続柄も学齢も無い大人（友人・近所・仕事）の鍵は「その他」。画面では 友人・知人 と言い、並びは終わりに。 */
  const relSay = (r) => (r === "その他" ? "友人・知人" : r), relKey = (s) => (s === "友人・知人" ? "その他" : s);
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
    if (!rows.size) return null;
    const order = (o) => { const i = V.OCCASIONS.indexOf(o); return i < 0 ? 99 : i; };
    const groups = [...new Set([...rows.values()].map((r) => r.occ))].sort((a, b) => order(a) - order(b));
    for (const occ of groups) {
      const rs = [...rows.values()].filter((r) => r.occ === occ).sort((a, b) => (a.rel === "その他") - (b.rel === "その他") || a.rel.localeCompare(b.rel, "ja"));
      list.append(infoPart(occ, rs.map((r) => ({
        text: relSay(r.rel),
        tag: r.amounts.length ? "実績 " + r.amounts.slice(0, 3).map(yen).join("・") : "",
        when: r.rate ? yen(r.rate.amount) : "未設定",
        tap: () => rateSheet(r.rate && r.rate.id, { occasion: r.occ, rel: r.rel, amount: r.rate ? r.rate.amount : (r.amounts[0] || null) }),
        menu: () => KN.socialMenus.rate(r),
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
        <div class="field is-wrap"><span class="field-label">きっかけ</span><div class="js-occ"></div></div>
        <label class="field"><span class="field-label">関係</span>
          <input class="input js-rel" value="${relSay(d.rel || "")}" placeholder="小学生の甥" autocomplete="off" enterkeyhint="next"></label>
        <div class="field is-wrap js-rel-f"><div class="js-rels"></div></div>
        <label class="field"><span class="field-label">金額</span>
          <input class="input js-amount" value="${d.amount == null ? "" : Number(d.amount).toLocaleString("ja-JP")}" inputmode="numeric" autocomplete="off" enterkeyhint="done"></label>
      </div>
    `);
    const $ = (q) => body.querySelector(q);
    W().plates($(".js-occ"), OCCS, { get: () => occ, set: (v) => { occ = v; }, top: occTop(), must: true, title: "きっかけ" });
    const ctx = { people: P, G: V.graph(P), today: KN.util.todayKey() };
    const all = [...new Set([...P].sort(byFamily).map((p) => V.relationOf(p, ctx)).filter(Boolean))], rels = [...all.filter((r) => r !== "その他").slice(0, 12), ...all.filter((r) => r === "その他").map(relSay)];
    if (rels.length) KN.ui.chipRow($(".js-rels"), rels.map((r) => ({ id: r, label: r })), { activeId: null, onPick: (r) => { KN.util.putText($(".js-rel"), r, () => [0, $(".js-rel").value.length, r]); } });
    else $(".js-rel-f").hidden = true;
    const read = () => {
      const rel = relKey($(".js-rel").value.trim().replace(/／/g, "・"));
      const amount = parseYen($(".js-amount").value);
      if (!occ) { KN.ui.toast("きっかけを選択してください"); return null; }
      if (!rel) { $(".js-rel").focus(); return null; }
      if (!amount) { $(".js-amount").focus(); return null; }
      return { scope: "global", key: V.rateKey(occ, rel), value: String(amount) };
    };
    return formSheet({ kind: "customs", id: was ? was.id : null, title: was ? `${was.occasion}・${relSay(was.rel)}` : "目安を追加", body, read, first: $(".js-rel") });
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
    if (!all.length) return null;
    const years = [...new Set(all.map((g) => +g.date.slice(0, 4)))].sort((a, b) => b - a);
    const year = years.includes(gyear) ? gyear : years[0];
    const list = V.expenseOf(G, year), sum = V.expenseSummary(list, { people: P, households: H });
    const st = L().settings();
    wrap.append(node(html`
      <div class="sc-tools">
        <div class="sc-find js-years"></div>
        <button type="button" class="btn btn-soft btn-sm js-csv">${icon("download")}<span>CSV</span></button>
      </div>
    `));
    pickChips(wrap.querySelector(".js-years"), years.map((y) => ({ id: y, label: y + "年" })), () => year, (v) => { gyear = v; render(); }, false);
    wrap.querySelector(".js-csv").addEventListener("click", () => {
      saveCsv(V.giftsCsv(list, { people: P, households: H }, st.csvHeaders, st.csvCategory), `kurashi-social-gifts-${year}.csv`);
      KN.ui.toast("書き出しました");
    });
    /* 行の下の罫が、額のぶんだけ太る（棒の図を別に描かない）。 */
    const bars = (title, rows) => {
      const max = Math.max(1, ...rows.map((r) => r.n)), sec = infoPart(title, rows.map((r) => ({ ...r, when: yen(r.n) })));
      sec.querySelectorAll(".sc-row").forEach((li, i) => { li.classList.add("has-bar"); li.style.setProperty("--n", rows[i].n / max); });
      return sec;
    };
    wrap.append(infoPart("", [{ text: "合計", when: yen(sum.total) }]));   // 年は上の札が言う
    wrap.append(bars("月ごと", sum.months.map((n, i) => (n ? { lead: node(html`<b class="sc-lead-n">${KN.util.figure(i + 1, "月")}</b>`), text: "", n } : null)).filter(Boolean)));
    wrap.append(bars("家ごと", sum.houses.map((h) => ({ text: h.name, n: h.total }))));
    const cols = node(html`<div class="sc-pad"><button type="button" class="btn btn-soft js-cols">CSV の列名</button></div>`);
    cols.firstChild.addEventListener("click", csvSheet);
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
    body.append(node(html`<label class="field"><span class="field-label">区分の名前</span>
      <input class="input js-cat" value="${st.csvCategory}" autocomplete="off" enterkeyhint="done"></label>`));
    const foot = okFoot();
    const h = KN.ui.sheet({ title: "CSV の列名", content: body, footer: foot, guard: true, edit: true });
    foot.querySelector(".js-ok").addEventListener("click", () => {
      const next = {};
      body.querySelectorAll("[data-col]").forEach((f) => { next[f.dataset.col] = f.value.trim(); });
      const cat = body.querySelector(".js-cat").value.trim() || "交際費";
      h.close();
      KN.motion.fire("save");
      L().setSettings({ csvHeaders: next, csvCategory: cat });
      KN.ui.toast("保存しました", { action: { label: "元に戻す", onClick: () => L().setSettings({ csvHeaders: st.csvHeaders, csvCategory: st.csvCategory }) } });
    });
  }

  /** 贈り物の紙。並びは 向き → だれから／だれへ → （あげるなら その人のこと：ほしい物・前回・好み）→ 品物 → 金額と日 → きっかけ → （もらったなら お礼・お返し）→ くわしく。
      相手は最近の人＋ほか（さがす）、きっかけはよく使う8＋ほか。頭から開く（欄に寄せない）。新しい あげた・もらった の日は今日（渡す物・候補は空）。
      亡くなった人は相手の札に出さない（選んである人は残す）。 */
  function giftSheet(id, preset, also) {
    const d = (id && L().get("gifts", id)) || { direction: "given", personIds: [], occasion: "その他", nameOn: "couple",
      wallet: "shared", ...(preset || {}) };
    const ids = new Set(d.personIds || []);
    const P = L().list("people").filter((p) => !p.deathDate || ids.has(p.id)).sort(byFamily), H = L().list("households");
    let dir = d.direction, occ = d.occasion, nameOn = d.nameOn, wallet = d.wallet, hh = d.householdId || null;
    const dated = (v) => v === "received" || v === "given", today = KN.util.todayKey();
    let dayTouched = !!(id || d.date), occTouched = !!(id || (preset && preset.occasion)), paintOcc = null;
    const day0 = d.date || (!id && dated(dir) ? today : "");
    const body = node(html`
      <div class="sc-form sc-gift">
        <div class="js-dir"></div>
        <div class="field is-wrap js-who-f"><span class="field-label js-who-l"></span><div class="js-who"></div></div>
        <div class="sc-recall js-know" hidden></div>
        <label class="field"><span class="field-label">品物</span>
          ${KN.ui.line("js-item", d.item, "next")}</label>
        <div class="sc-two">
          <label class="field"><span class="field-label">金額</span>
            <input class="input js-amount" value="${typeof d.amount === "number" ? d.amount.toLocaleString("ja-JP") : ""}" placeholder="¥" inputmode="numeric" autocomplete="off" enterkeyhint="next"></label>
          <label class="field"><span class="field-label">日付</span>
            <input type="hidden" class="input js-date" data-when="day" data-clear aria-label="日付" value="${day0}"></label>
        </div>
        <div class="field is-wrap"><span class="field-label">きっかけ</span><div class="js-occ"></div></div>
        <div class="sc-recv js-recv">
          <div class="field is-wrap"><span class="field-label">お礼</span><div class="js-thanks"></div></div>
          <label class="field js-tnote-f"><span class="field-label">お礼の<wbr>内容</span>
            ${KN.ui.line("js-tnote", d.thanksNote, "next", 'placeholder="電話・お礼状"')}</label>
          <div class="field is-wrap"><span class="field-label">お返し</span><div class="js-rpol"></div></div>
          <label class="field js-rdue-f"><span class="field-label">お返しの<wbr>期限</span>
            <input type="hidden" class="input js-rdue" data-when="day" data-clear aria-label="お返しの期限" value="${d.returnDue || ""}"></label>
          <p class="sc-hint js-hint"></p>
          <div class="field is-wrap js-rstage-f"><span class="field-label">お返しの<wbr>状況</span><div class="js-rstage"></div></div>
          <label class="field js-ritem-f"><span class="field-label">お返しの<wbr>品物</span>
            ${KN.ui.line("js-ritem", d.returnItem, "next")}</label>
          <label class="field js-ramount-f"><span class="field-label">お返しの<wbr>金額</span>
            <input class="input js-ramount" value="${typeof d.returnAmount === "number" ? d.returnAmount.toLocaleString("ja-JP") : ""}" inputmode="numeric" autocomplete="off" enterkeyhint="next"></label>
        </div>
        <details class="set-more sc-more"><summary>詳細</summary>
          <div class="field is-wrap"><span class="field-label js-nameon-l"></span><div class="js-nameon"></div></div>
          <div class="field is-wrap js-wallet-f"><span class="field-label">支払い元</span><div class="js-wallet"></div></div>
          <label class="field"><span class="field-label">メモ</span>
            ${KN.ui.line("js-memo", d.memo, "next")}</label>
          <label class="field"><span class="field-label">URL</span>
            <input class="input js-url" value="${d.url || ""}" inputmode="url" autocomplete="off" enterkeyhint="next"></label>
          <label class="field"><span class="field-label">使い道</span>
            ${KN.ui.line("js-use", d.use)}</label>
        </details>
      </div>
    `);
    const $ = (q) => body.querySelector(q);
    /* 日を触っていなければ、向きに合わせて今日と空を行き来する。 */
    $(".js-date").addEventListener("input", () => { dayTouched = true; });
    pickChips($(".js-dir"), Object.entries(DIR).map(([k, label]) => ({ id: k, label: html`${F().pic(DIR_ICO[k])}<span>${label}</span>` })), () => dir, (v) => { dir = v; if (!dayTouched) $(".js-date").value = dated(v) ? today : ""; paintRecv(); paintWay(); }, false);
    paintOcc = W().plates($(".js-occ"), OCCS, { get: () => occ, set: (v) => { occ = v; occTouched = true; paintRecv(); paintKnow(); }, top: occTop(), must: true, title: "きっかけ" });
    /* きっかけは、触るまで 相手・日・品の字から見当をつけて選んでおく（KN.social.occasionGuess）。 */
    const guess = () => {
      const v = occTouched ? occ : KN.social.occasionGuess({ direction: dir, personIds: [...ids], householdId: hh, date: $(".js-date").value, item: $(".js-item").value.trim() }, { gifts: L().list("gifts"), people: P, today }) || "その他";
      if (v !== occ) { occ = v; paintOcc(); paintRecv(); }
      paintKnow();
    };
    W().recall($(".js-item"), () => W().wrote("gifts", "item", (g) => g.occasion === occ || (g.personIds || []).some((i) => ids.has(i)), (g) => g.direction === (dir === "received" ? "received" : "given") && g.item !== g.occasion), guess);
    W().recall($(".js-use"), () => W().wrote("gifts", "use"));
    /* 名義は向きで「だれ宛て」「だれの名義」を言い分け、もらった物に財布は無い（記録の既定が夫婦・共通なので外せない）。 */
    pickChips($(".js-nameon"), KN.social.NAME_ON, () => nameOn, (v) => { nameOn = v; }, false);
    pickChips($(".js-wallet"), KN.social.WALLETS, () => wallet, (v) => { wallet = v; }, false);
    const paintWay = () => {
      $(".js-who-l").textContent = dir === "received" ? "だれから" : "だれへ";
      $(".js-nameon-l").textContent = dir === "received" ? "だれ宛て" : "だれの\u200b名義";
      $(".js-wallet-f").hidden = dir === "received";
      $(".js-date").dataset.chips = dated(dir) ? "past" : "next";
      guess();
    };
    /** その人のこと（あげるとき）：ほしい物・候補の札（押すと品物に）、同じ物、前回とめやす、好み。前は「贈る前の確認」の頁だった。 */
    function paintKnow() {
      const el = $(".js-know"), one = ids.size ? [...ids][0] : null;
      el.hidden = true;
      if (dir === "received" || (!one && !hh)) return;
      const G = L().list("gifts"), c = KN.social.checkOf({ personId: one, householdId: hh, occasion: occ, item: $(".js-item").value.trim() }, { people: P, households: H, gifts: G.filter((g) => g.id !== id), customs: L().list("customs"), today });
      const want = [...c.wishes, ...G.filter((g) => g.direction === "idea" && g.id !== id && one && (g.personIds || []).includes(one)).map((g) => ({ text: g.item, url: g.url }))], day = (x) => (x ? KN.util.formatDay(x) : "");
      const say = [c.dupes.length && ["同じ物", c.dupes.slice(0, 2).map((g) => `${g.item} ${day(g.date)}`).join("、")], c.last && ["前回", [c.last.item, yen(c.last.amount), day(c.last.date)].filter(Boolean).join(" ")],
        c.rate && ["目安", yen(c.rate.amount)], c.likes.length && ["好き", c.likes.join("、")], c.dislikes.length && ["苦手", c.dislikes.join("、")], c.considerations.length && ["注意", c.considerations.join("、")]].filter(Boolean);
      if (!want.length && !say.length) return;
      el.hidden = false;
      el.replaceChildren(...say.map(([k, v]) => node(html`<p class="sc-hint"><b>${k}</b><span>${v}</span></p>`)));
      if (!want.length) return;
      const row = node(html`<div class="chip-row"></div>`);
      for (const w of want) {
        const b = node(html`<button type="button" class="chip" data-wish="${w.text}">${icon("heart")}${w.text}</button>`);
        b.addEventListener("click", () => { KN.motion.fire("select"); KN.util.putText($(".js-item"), w.text, null, () => { if (w.url && !$(".js-url").value) $(".js-url").value = w.url; paintKnow(); }); });
        row.append(b);
      }
      el.prepend(row);
    }
    $(".js-item").addEventListener("change", guess);
    /* 相手は人か、家ぐるみ（その家の「みんな」）。人を選べば、家は相手から決まる（read）。 */
    W().pick($(".js-who"), { ids, home: { get: () => hh, set: (v) => { hh = v; } }, of: "gifts", title: () => $(".js-who-l").textContent, onChange: guess, add: (it) => join(P, it.rec) });
    $(".sc-more").open = !!(d.memo || d.url || d.use || d.childId || (id && (nameOn !== "couple" || wallet !== "shared")));

    /* もらったときだけ：お礼とお返し。要否・期限・目安は行事と日と金額から自動で付き、直せば直した値が残る。 */
    let thanks = d.thanks === "done" || d.thanks === "skip" ? d.thanks : "none", rpol = d.returnPolicy || null, rstage = d.returnStage || null;
    let polTouched = !!d.returnPolicy, dueTouched = !!d.returnDue;
    const draft = () => {
      const amount = parseYen($(".js-amount").value);
      return { occasion: occ, date: $(".js-date").value || null, amount: typeof amount === "number" ? amount : null, personIds: [...ids] };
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
      $(".js-thanks").closest(".field").hidden = thanks === "none" && KN.social.noThanks({ occasion: occ });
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
    $(".js-date").addEventListener("change", guess);
    paintRecv();
    paintWay();

    const read = () => {
      const item = $(".js-item").value.trim();
      const amount = parseYen($(".js-amount").value);
      if (amount === undefined) { $(".js-amount").focus(); KN.ui.toast("金額を読み取れませんでした"); return null; }
      if (!item && amount == null) { $(".js-item").focus(); return null; }   // お年玉・お祝い金は額だけでよい
      /* 家：選んでいなければ、相手がみな同じ家にいるときだけその家。 */
      const homes = [...new Set(P.filter((p) => ids.has(p.id)).map((p) => p.householdId || null))];
      const house = ids.size ? (homes.length === 1 ? homes[0] : hh) : hh;
      const rec = { direction: dir, date: $(".js-date").value || null, personIds: [...ids], householdId: house, item, amount, occasion: occ, nameOn,
        wallet, memo: $(".js-memo").value.trim(), url: $(".js-url").value.trim(),
        ...($(".js-use").value.trim() || d.use ? { use: $(".js-use").value.trim() } : {}),
        /* どの子の物か（子どもの面から足したとき）。名義が子でなければ外す。 */
        ...(d.childId ? { childId: nameOn === "child" ? d.childId : null } : {}), ...(!id && d.meetId ? { meetId: d.meetId } : {}) };
      if (dir === "received") {
        const f = KN.social.followOf(rec, { people: P });
        const ramount = $(".js-ramount-f").hidden ? null : parseYen($(".js-ramount").value);
        if (ramount === undefined) { $(".js-ramount").focus(); KN.ui.toast("金額を読み取れませんでした"); return null; }
        Object.assign(rec, { thanks, thanksDue: f.thanksDue, returnPolicy: rpol || f.returnPolicy,
          returnDue: rpol === "required" ? $(".js-rdue").value || null : null });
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
    /* 続けて：向き・きっかけ・日・名義・財布はそのまま、相手・品・金額は空（同じ会でいただいた物を一件ずつ）。 */
    const again = !id && !also && ((r) => giftSheet(null, { direction: r.direction, occasion: r.occasion, date: r.date, nameOn: r.nameOn, wallet: r.wallet, ...(r.meetId ? { meetId: r.meetId } : {}),
      ...(r.personIds.length ? {} : { householdId: r.householdId }) }));
    return formSheet({ kind: "gifts", id, title: id ? d.item || d.occasion : "贈り物を追加", body, read, also, again,
      draft: () => ({ ...preset, direction: dir, personIds: [...ids], householdId: hh, occasion: occ, nameOn, wallet, thanks, returnPolicy: polTouched ? rpol : null, returnStage: rstage }) });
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

  /** 面の紙を組む（器には入れない）。左端で引くあいだ後ろに見せる一枚も、これで組む。 */
  function build(f) {
    const G = () => [L().list("gifts"), L().list("people"), L().list("households")], O = KN.socialOps;
    const sheet = KN.keep.box(node(html`<div class="tl-sheet sc-sheet" data-face="${q ? "find" : f.id}"></div>`));
    if (q) { sheet.append(KN.searchAll.board(q, "social")); sheet.dataset.root = rootNow(); return sheet; }
    const bodyOf = (f) => ({ home: () => KN.socialHome.homeFace(mq.matches), log: () => KN.socialLog.logFace(), past: () => KN.socialLog.logFace(po), people: peopleFace, lists: O.listsPart, more: morePart, person: personPage, house: housePage, kids: KN.socialKids.face, tree: treePart,
      list: () => O.listPart(ln), ideas: ideasFace, greet: greetFace, know: knowFace, expense: () => expensePart(...G()), rates: () => ratePart(...G()), chart: chartPart, ai: KN.socialAiUi.face }[f.id] || (() => O.face(f.id)))() || emptyOf(f);
    const faceBody = (f) => (TOC.has(f.id) ? withToc(bodyOf(f)) : bodyOf(f));
    const P = L().list("people");
    if (f.id === "people" && !P.some((p) => p.id === pid)) pid = (P.find((p) => hasRole(p, "self")) || P[0] || {}).id;
    const r = f.id === "people" && pid ? faceOf("person") : /^(person|house)$/.test(f.id) && rootNow() === "people" && f;
    if (!mq.matches || !r) { if (trail.length) sheet.append(pageHead(f)); sheet.append(faceBody(f)); }
    else {
      const left = faceBody(faceOf("people")), right = node(html`<div class="sc-split-r"></div>`), v = r.id === "house" ? hid : pid, on = v && left.querySelector(`[data-id="${CSS.escape(v)}"]`);
      right.append(pageHead(r, trail, true), bodyOf(r));
      if (on) on.setAttribute("aria-current", "true");
      sheet.classList.add("sc-split");
      sheet.append(left, right);
    }
    sheet.dataset.root = rootNow();
    return sheet;
  }

  /* B9：書いて面を組み直しても、開いた畳み（details）は開いたまま。囲む段の名（aria-label）とその中の順で引き当てる。
     畳みの中は開いたときに組む（js/social-home.js の fold）ので、知らせも送る。打っている欄は KN.keep が持ち越す。 */
  function held(old, sheet) {
    const keyOf = (el, top) => { const sec = el.parentElement.closest("[aria-label]"), scope = sec && top.contains(sec) ? sec : top;
      return `${scope === top ? "" : sec.getAttribute("aria-label")}#${[...scope.querySelectorAll("details")].indexOf(el)}`; };
    const open = new Map([...old.querySelectorAll("details")].map((d) => [keyOf(d, old), d.open]));
    for (const d of sheet.querySelectorAll("details")) { const k = keyOf(d, sheet); if (open.has(k) && d.open !== open.get(k)) { d.open = open.get(k); d.dispatchEvent(new Event("toggle")); } }
  }

  /** 面を組む。同じ面の組み直しは、変わった行だけを差し替える（js/keep.js）。turn … 頁が替わる（前の紙は別の物のまま、滑らせる）。 */
  function render(turn) {
    if (!root || (q && turn !== true && KN.searchAll.still())) return;
    /* 暦は持たない（ノート・archive と同じ。帯の盆を透かす）。 */
    KN.head.putCal("social", null);
    paintTitle();
    paintNav(els.nav, rootNow());
    els.nav.hidden = !!q;
    paintFind();
    const f = faceOf(face), sheet = build(f);
    const old = sheetNow(), top = old ? old.scrollTop : 0, same = old && turn !== true && old.dataset.face === sheet.dataset.face;
    if (same) held(old, sheet);
    const stays = KN.keep.swap(same ? old : null, sheet, face + pid + hid + tc + ln);
    if (!stays) els.body.append(sheet);
    for (const c of [...els.body.children]) if (c !== (stays ? old : sheet)) c.remove();
    els.body.classList.remove("is-two");
    /* 二段（広い幅）の中の移りは、紙が替わっても送りを持ち越す。 */
    if (!stays && old && [old, sheet].every((x) => x.matches(".sc-split")) && old.dataset.root === sheet.dataset.root) sheet.scrollTop = top;
    const fab = KN.app.activeScreen() === "social" && document.querySelector("#dock .js-new");
    if (fab) fab.setAttribute("aria-label", fabLabel());
    if (!KN.tour.seen("social") && KN.socialSetup.isDone() && KN.app.activeScreen() === "social") setTimeout(() => KN.tour.seen("social") || KN.app.activeScreen() !== "social" || tour(), KN.motion.ms("--m-face"));
  }

  KN.screens = KN.screens || {};
  KN.screens.social = { okFoot, emptyOf: (id, text) => emptyOf(text ? { empty: text } : faceOf(id)), mount, render, dockButton, face: () => face, toFace, toTab, navOf, paintNav, toSocial, again, openList, openPerson, openHouse, openPast, FACES, setup, family, tour, ruleCtx,
    /* 部品（js/social-*.js が使う） */
    withMenu, moreOf, writeOf, nextPrep, undoPatch, wayItems, formSheet, carrying, partOf, padOf, rowsOf, segOf, linkOf, calNav, multiChips, fewChips, pickChips, addChip, join, plainPart, madeBox, madeBefore, newPerson, newHouse, byFamily, OCCS, occTop, parseYen, withFollow, swipeOn,
    /* 行と紙 */
    sayOf, subOf, stOf, leadOf, planRow, bundleSay, isBorn, giftPill, yen, personSheet, houseSheet, giftSheet, noteSheet, tasteSheet, memoOf, rateSheet, suggSheet, openPlan, cardSheet, react, reactAll, writeRec, bookOf: prepRec, prepKey, prepSteps, prepOn, prepTie, prepTick, prepSkip, prepDrop, prepSheet, bookSet, prepList, OWNERS };
})();
