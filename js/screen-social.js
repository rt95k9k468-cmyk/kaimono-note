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
    { id: "more",   label: "その他" },
    ...[["anniv", "記念日", "heart"], ["info", "家の情報", "lock"],
      ["review", "見直し", "checklist"], ["agenda", "相談箱", "thought"], ["board", "持ち主", "users-three"], ["log", "決定", "flag"],
      ["greet", "あいさつ状", "envelope-simple"], ["chart", "家族年表", "steps"], ["trip", "帰省", "route"], ["staple", "定番", "repeat"],
      ["know", "知識", "book", "知識カードはありません"], ["ai", "AI", "sparkles", "やりとりはありません"], ["events", "出来事", "star"]].map(([id, label, ico, empty]) => ({ id, label, ico, empty, up: "more" })),
    /* 子ども・家系図は家族・人の、贈る前・相場・交際費は贈り物の頭の札から（その他と重ねない。REDESIGN 4節）。 */
    ...[["kids", "子ども", "sprout", "子どもの記録はありません", "people"], ["tree", "関係図", "tree-structure", "家系図はありません", "people"],
      ["check", "贈る前", "list", "", "gifts"], ["rates", "相場", "numbers", "", "gifts"], ["expense", "交際費", "trend", "", "gifts"]].map(([id, label, ico, empty, up]) => ({ id, label, ico, empty: empty || undefined, up })),
    { id: "person", label: "人", up: "people", empty: "見つかりませんでした" },
  ];
  const MORE = [["家族の記録", "events anniv chart info"], ["夫婦で", "review agenda board log"], ["季節の行事", "greet trip staple"], ["知識と道具", "know ai tour out"]];
  const TABS = [["home", "house"], ["people", "users-three"], ["cal", "calendar"], ["gifts", "gift"]];
  const faceOf = (id) => FACES.find((f) => f.id === (id === "ops" ? "review" : id)) || FACES[0];

  let root = null;
  let els = {};
  /* いまの面。読み直しのあとはホームから（記録ではないので残さない）。 */
  let face = "home";

  /** 上の帯（全タブで一つ。js/head.js）の持ち主が、いまこの画面か。 */
  const mine = () => KN.head.mine("social");

  function mount(el) {
    root = el;
    root.innerHTML = "";
    /* 上の帯（題・さがす・設定）はこの画面の外（js/head.js）。ここは帯より下：面の札と紙。 */
    root.append(node(html`
      <div class="stack">
        <nav class="sc-nav js-nav" aria-label="social の面">
          ${TABS.map(([id, ico]) => html`<button type="button" class="sc-tab" data-id="${id}">${icon(ico)}<span>${faceOf(id).label}</span></button>`)}
          <button type="button" class="sc-tab is-more" data-id="more" aria-label="その他">${icon("more")}</button>
        </nav>
        <div class="js-body"></div>
      </div>
    `));
    els = { nav: root.querySelector(".js-nav"), body: root.querySelector(".js-body") };
    els.nav.addEventListener("click", (e) => { const b = e.target.closest("[data-id]"); if (b) toFace(b.dataset.id); });
  }

  /* 題は今日（曜日つき）。social は日を選ばない席なので、押しても何も起きない。 */
  function paintTitle() {
    if (!mine()) return;
    KN.util.paintDayTitleInto(KN.head.els.dayRow, KN.util.todayKey());
  }

  function paintNav() {
    const f = faceOf(face), on = f.id === "person" ? from : f.up || f.id;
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

  /** その他：まれに使う頁の目次（見出しごとの2列の札。件数は相談箱と定番だけ）。 */
  function morePart() {
    const n = { agenda: L().list("agenda").length, staple: KN.socialTies.stapleCount() }, w = node(html`<div class="sc-others"></div>`);
    const extra = { tour: ["tour", "使い方", "route"], out: ["out", "書き出し", "download"] };
    const go = (id) => (id === "tour" ? tour() : id === "out" ? outSheet() : toFace(id));
    for (const [h, ids] of MORE) {
      const sec = node(html`<section class="sc-part"><h2 class="sc-h"><span>${h}</span></h2></section>`);
      sec.append(tiles(ids.split(" ").map((id) => extra[id] || tilesOf(id, n)[0]), go));
      w.append(sec);
    }
    return w;
  }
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
    KN.tour.start("social", [["#screen-social .sc-nav [data-id=people]", "家族・人はここ"], [".sc-start", "まず家族を一枚で", ppl],
      ["#dock .js-new", "親戚・友だち・家は＋から", ppl], ['.sc-people [data-id="others"]', "実家・親戚・友だちはここ", ppl],
      ["#screen-social .sc-nav [data-id=gifts]", "もらった・あげたは贈り物"], ["#dock .js-new", "思いついたらここに一言", () => toFace("home")],
      ["#screen-social .sc-nav [data-id=more]", "記念日・出来事はここ"]].map(([s, say, go]) => ({ at: at(s), say, go })));
  }

  /** 頁の頭：戻る（‹）と題。 */
  function pageHead(f) {
    const h = node(html`<div class="sc-page-h"><button type="button" class="icon-btn js-up" aria-label="${faceOf(f.up).label}へ戻る">${icon("chevron-left")}</button><h2>${f.label}</h2></div>`);
    h.firstChild.addEventListener("click", () => toFace(f.up));
    return h;
  }

  /** 面を替える。同じ席の中なので流さない（今日→週 と同じ。docs/social/screen.md）。 */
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

  /* ---------------- ホーム：受信箱（件数つきの一段。docs/social/screen.md） ---------------- */

  /** 受信箱の一段。新しい順。無ければ出さない。 */
  function inboxPart() {
    const items = L().list("inbox").sort((a, b) => (b.createdAt < a.createdAt ? -1 : b.createdAt > a.createdAt ? 1 : 0));
    if (!items.length) return null;
    const box = node(html`
      <section class="sc-inbox" aria-label="受信箱">
        <h2 class="sc-h">${icon("tray")}<span>受信箱</span><span class="sc-n">${String(items.length)}</span></h2>
        <ul class="card sc-rows"></ul>
      </section>
    `);
    const ul = box.querySelector(".sc-rows");
    items.forEach((x) => {
      const li = node(html`
        <li class="sc-row" data-id="${x.id}">
          <span class="sc-row-text">${x.text}</span>
          <span class="sc-row-when">${KN.util.formatDay(KN.util.dayKey(new Date(x.createdAt)))}</span>
          <button type="button" class="icon-btn is-sm sc-drop" aria-label="受信箱から外す">${icon("close")}</button>
        </li>
      `);
      li.querySelector(".sc-drop").addEventListener("click", () => drop(x.id));
      /* もらった・あげたの行は、読めたところを入れた贈答の紙へ（保存すると受信箱から外れる）。 */
      const gt = giftTag(x.text);
      if (gt) {
        const b = node(html`<button type="button" class="btn btn-soft btn-sm sc-to-gift">贈り物へ</button>`);
        b.addEventListener("click", () => {
          const g = KN.social.parseGift(x.text.slice(gt[0].length), { ...giftCtx(), tag: gt[1] });
          giftSheet(null, g.rec, { save: () => L().remove("inbox", x.id), undo: () => L().restore("inbox", x.id) });
        });
        li.querySelector(".sc-drop").before(b);
      }
      ul.append(li);
    });
    return box;
  }

  /* ---------------- いま（提案。js/social-rules.js・PLAN.md §5） ----------------
     提案は毎回計算する。反応（済・あとで・今年はしない・来年から・やめる）だけを suggestions の棚へ。 */
  const R = () => KN.socialRules;
  const STATUS_LABEL = { done: "済", snoozed: "あとで", skipThisYear: "今年はしない", fromNextYear: "来年から", never: "やめた" };
  const ruleCtx = () => ({ people: L().list("people"), households: L().list("households"), gifts: L().list("gifts"),
    events: L().list("events"), interactions: L().list("interactions"), suggestions: L().list("suggestions"),
    customs: L().list("customs"), areas: L().list("areas"), settings: L().settings() });
  /** 一行の字：題（添え字）と、相手・持ち主・理由。 */
  const sayOf = (s) => ({ text: s.title + (s.label && !s.title.includes(s.label) ? `（${s.label}）` : ""),
    tag: [s.name, ownerLabel(s.owner), ...(s.why || [])].filter(Boolean).join("・") });

  /** 行を右へ払う＝済、左＝あとで（設定 swipeAct でオフ）。縦の送り・左端（戻る）・字の選択は邪魔しない。 */
  function swipe(li, s) {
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
      if (on) { hit = true; li.style.translate = ""; if (e.type === "pointerup" && Math.abs(dx) >= 72) react(s, dx > 0 ? "done" : "later"); }
      x0 = null; on = false;
    };
    li.addEventListener("pointerup", end); li.addEventListener("pointercancel", end);
    li.addEventListener("click", (e) => { if (hit) { e.stopPropagation(); e.preventDefault(); } hit = false; }, true);
  }

  /* ---------------- ホーム：近い予定と準備・確認（docs/social/screen.md「ホーム」） ---------------- */
  const SOON = 27, SOON_SHOW = 5;
  /** 日を「12/24」と曜日に。 */
  const mdw = (d) => { const t = new Date(d + "T00:00:00Z"); return [`${t.getUTCMonth() + 1}/${t.getUTCDate()}`, "日月火水木金土"[t.getUTCDay()]]; };
  /** 近い予定（今日から4週間の行事の日。済も）と、準備・確認（開いていて近い予定に居ないもの）。 */
  function homeOf() {
    const today = KN.util.todayKey(), all = R().suggestionsOf(ruleCtx(), today, { all: true });
    const soon = KN.socialView.marks(all, today, KN.util.shiftDay(today, SOON)).filter((m) => m.kind === "due"), shown = new Set(soon.map((m) => m.s.key));
    return { today, all, soon, acts: all.filter((s) => !s.hidden && s.startDate <= today && s.cardId !== KN.socialView.KEEP && !shown.has(s.key)) };
  }

  /** 済ませる丸（やることと同じ .check）。丸が満ちてから済に。 */
  function checkOf(s, what) {
    const b = node(html`<button type="button" class="check" role="checkbox" aria-checked="false" aria-label="${what}を済にする">${icon("check")}</button>`);
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      if (b.getAttribute("aria-checked") === "true") return;
      b.setAttribute("aria-checked", "true");
      KN.motion.fire("check");
      setTimeout(() => react(s, "done", true), KN.motion.ms("--m-check"));
    });
    return b;
  }
  /** 行に丸と払い（右＝済・左＝あとで）を付ける。 */
  function actOn(li, s, what, first) {
    li[first ? "prepend" : "append"](checkOf(s, what));
    if (L().settings().swipeAct !== false) swipe(li, s);
  }

  /** 準備・確認の一行：左に丸、題と「日・相手・理由・担当」。 */
  function actRow(s) {
    const { text } = sayOf(s), when = s.giftId ? untilText(s.dueDate) : dayText(s.date);
    const li = node(html`<li class="sc-row sc-act" data-key="${s.key}"><button type="button" class="sc-row-hit"><span class="sc-row-main"><span class="sc-row-text">${text}</span>
      <span class="sc-tag">${[when, s.name, ...(s.why || []), "担当：" + ownerLabel(s.owner)].filter(Boolean).join("・")}</span></span></button></li>`);
    li.firstChild.addEventListener("click", () => suggSheet(s));
    actOn(li, s, text, true);
    return li;
  }

  /** 段の行。lim を超えたぶんは「ほか◯件」に畳む。 */
  function foldRows(sec, list, lim, rowOf) {
    const ul = () => node(html`<ul class="card sc-rows"></ul>`), top = ul();
    list.slice(0, lim).forEach((x) => top.append(rowOf(x)));
    sec.append(top);
    if (list.length > lim) {
      const more = node(html`<details class="set-more sc-more"><summary>ほか${String(list.length - lim)}件</summary></details>`), rest = ul();
      list.slice(lim).forEach((x) => rest.append(rowOf(x)));
      more.append(rest);
      sec.append(more);
    }
    return sec;
  }
  const partOf = (cls, title, link) => node(html`<section class="sc-part ${cls}" aria-label="${title}"><h2 class="sc-h"><span>${title}</span>${link || ""}</h2></section>`);

  /** 準備・確認：上から「今日に出す件数」。無ければ段ごと出さない。 */
  const prepPart = (H) => H.acts.length ? foldRows(partOf("sc-prep", "準備・確認"), H.acts, L().settings().todayLimit, actRow) : null;

  /** 近い予定の一行：日付の塊・題・相手、右に状態の丸薬（準備の時期・済）。準備が開いていれば右に丸。 */
  function soonRow(m, today) {
    const s = m.s, F = KN.socialFace, lead = s.startDate < s.date, { text } = sayOf(s), act = !m.done && !s.hidden && s.startDate <= today;
    const st = m.done ? [lead ? "準備完了" : "済", "done"] : lead && !act ? [`準備 ${mdw(s.hidden && s.snoozeUntil || s.startDate)[0]}〜`, "prep"] : null;
    const li = F.row({ lead: F.dblock(m.date, today), title: text, sub: s.name, end: st ? F.pill(...st) : act ? false : null,
      go: () => suggSheet(s), cls: "sc-soon-row", attrs: { date: m.date, key: s.key } });
    if (act) actOn(li, s, lead ? `${text}の準備` : text);
    return li;
  }

  /** 近い予定：日の順に一つ一行。5行から先は畳む。「すべて見る」で予定の面（今月）。 */
  function soonPart(H = homeOf()) {
    if (!H.soon.length) return null;
    const sec = partOf("sc-soon", "近い予定", html`<button type="button" class="sc-h-link js-all">すべて見る${icon("chevron")}</button>`);
    sec.querySelector(".js-all").addEventListener("click", () => { calMode = "month"; calYm = calDay = ""; toFace("cal"); });
    return foldRows(sec, H.soon, SOON_SHOW, (m) => soonRow(m, H.today));
  }
  /** 今日の人：誕生日・命日・記念日・そういえば。押すと人の頁。近い予定の今日の行に居るものは出さない。 */
  function todayPeoplePart(H) {
    const card = { birthday: /^age\.(birthday|hatsutanjo)$/, death: /^anniv\.memorial$/ };
    const shown = (x) => H.soon.some((m) => m.date === H.today && (x.s ? m.s.key === x.s.key
      : !!card[x.kind] && !!x.person && m.s.personId === x.person.id && card[x.kind].test(m.s.cardId || "")));
    const list = KN.socialView.peopleToday(L().list("people"), H.all, H.today).filter((x) => x.kind === "keep" || !shown(x));
    if (!list.length) return null;
    const sec = node(html`<section class="sc-part sc-people-now" aria-label="今日の人"><h2 class="sc-h"><span>今日の人</span></h2><ul class="card sc-rows"></ul></section>`);
    for (const x of list) {
      const li = node(html`<li class="sc-row" data-kind="${x.kind}"><button type="button" class="sc-row-hit"><span class="sc-row-text">${x.text}</span></button></li>`);
      li.querySelector(".sc-row-hit").addEventListener("click", () => (x.person ? openPerson(x.person.id) : x.s && suggSheet(x.s)));
      sec.querySelector(".sc-rows").append(li);
    }
    return sec;
  }

  /** 次に会う人：これからのやりとりに出てくる人の「次に会ったら」。 */
  function nextMeetPart() {
    const today = KN.util.todayKey();
    const list = KN.socialView.nextMeet(L().list("people"), L().list("interactions"), today);
    if (!list.length) return null;
    const sec = node(html`<section class="sc-part sc-meet" aria-label="次に会う人"><h2 class="sc-h"><span>次に会う人</span></h2><ul class="card sc-rows"></ul></section>`);
    for (const x of list) {
      const li = node(html`<li class="sc-row"><button type="button" class="sc-row-hit"><span class="sc-row-when sc-day">${KN.util.formatDay(x.date)}</span><span class="sc-row-text">${x.person.displayName}<span class="sc-tag">${x.asks.join("・")}</span></span></button></li>`);
      li.querySelector(".sc-row-hit").addEventListener("click", () => openPerson(x.person.id));
      sec.querySelector(".sc-rows").append(li);
    }
    return sec;
  }

  /** 反応を書く（贈答のあとの済は贈答の欄を進める）。5秒の「元に戻す」。quiet は丸がもう震わせたとき。 */
  function react(s, kind, quiet) {
    const today = KN.util.todayKey(), r = R().reaction(s, kind, today);
    if (!r) return;
    let undo;
    if (r.gift) {
      const was = L().get("gifts", r.gift.id), back = undoPatch(was || {}, r.gift.patch);
      L().update("gifts", r.gift.id, r.gift.patch);
      undo = () => L().update("gifts", r.gift.id, back);
    } else if (r.id) {
      const back = undoPatch(L().get("suggestions", r.id) || {}, r.rec);
      L().update("suggestions", r.id, r.rec);
      undo = () => L().update("suggestions", r.id, back);
    } else {
      const x = L().add("suggestions", r.rec);
      undo = () => L().remove("suggestions", x.id);
    }
    if (!quiet) KN.motion.fire("save");
    const msg = kind === "later" ? `${KN.util.formatDay(r.rec.snoozeUntil)}にまた出します` : kind === "skip" ? "今年は出しません"
      : kind === "nextYear" ? "来年また出します" : kind === "never" ? "この先は出しません" : "済にしました";
    KN.ui.toast(msg, { action: { label: "元に戻す", onClick: undo } });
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

  /** 提案の紙：すること・時期・のし、反応、贈答へ。 */
  function suggSheet(s) {
    const { text, tag } = sayOf(s);
    const body = node(html`<div class="sc-form sc-sugg"></div>`);
    let h = null;
    /* 一つの出来事を軸に：その人の頁へ（誕生日・贈り物・近況はそこに集まる）。 */
    const who = s.personId && L().get("people", s.personId);
    if (who) {
      const b = node(html`<button type="button" class="sc-row-hit sc-who js-who"><span class="sc-row-text">${who.displayName}</span>${icon("chevron")}</button>`);
      b.addEventListener("click", () => { h.close(); KN.app.showScreen("social"); openPerson(who.id); });
      body.append(b);
    }
    if (s.text) body.append(node(html`<p class="sc-say">${s.text}</p>`));
    [tag, `${dayText(s.startDate)}から${s.dueDate && s.dueDate !== s.startDate ? "・" + untilText(s.dueDate) : ""}`, s.noshi && `のし：${s.noshi}`]
      .filter(Boolean).forEach((x) => body.append(node(html`<p class="sc-hint">${x}</p>`)));
    const care = KN.socialKids.careBlock(s);
    if (care) body.append(care);
    const row = node(html`<div class="sc-reacts"></div>`);
    const kinds = s.giftId ? R().REACTIONS.slice(0, 2) : s.askNever ? [...R().REACTIONS, { id: "never", label: "やめる" }] : R().REACTIONS;
    for (const k of kinds) {
      const b = node(html`<button type="button" class="btn btn-soft" data-react="${k.id}">${k.label}</button>`);
      b.addEventListener("click", () => { h.close(); react(s, k.id); });
      row.append(b);
    }
    const occasion = R().OCCASION[s.cardId];
    if (s.giftId || occasion) {
      const b = node(html`<button type="button" class="btn btn-soft js-gift">${s.giftId ? "贈り物を開く" : "贈り物を追加"}</button>`);
      b.addEventListener("click", () => {
        h.close();
        if (s.giftId) giftSheet(s.giftId);
        else giftSheet(null, { direction: "given", occasion, personIds: s.personId ? [s.personId] : [], householdId: s.householdId || null });
      });
      row.append(b);
    }
    body.append(row);
    h = KN.ui.sheet({ title: text, content: body });
    return h;
  }

  /* ---------------- 予定の面（docs/social/screen.md「予定」。見方・月・選んだ日は記録ではない：読み直すと今月の月間） ----------------
     月ごとに「その月の頭を今日」にして提案を引く（窓の外の月も出る）。印は行事の日と準備開始日。 */
  let calMode = "month", calYm = "", calDay = "";
  const shiftYm = (ym, n) => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };
  const ymText = (ym) => `${+ym.slice(0, 4)}年${+ym.slice(5)}月`;
  const marksOfMonth = (ctx, ym) => KN.socialView.monthMarks(R().suggestionsOf(ctx, `${ym}-01`, { all: true }), ym);

  /** 月・年の送り：‹ 題 ›（年間は年ごと）。題を押すと今へ戻る。 */
  function calNav(label, onStep, onNow) {
    const nav = node(html`<div class="sc-cal-nav"><button type="button" class="icon-btn js-prev" aria-label="前">${icon("chevron-left")}</button><button type="button" class="sc-cal-title js-now">${label}</button><button type="button" class="icon-btn js-next" aria-label="次">${icon("chevron")}</button></div>`);
    nav.querySelector(".js-prev").addEventListener("click", () => onStep(-1));
    nav.querySelector(".js-next").addEventListener("click", () => onStep(1));
    nav.querySelector(".js-now").addEventListener("click", onNow);
    return nav;
  }
  /** 行事の一行：（年間は日）・題・「準備開始・相手」。押すと提案の紙。済は薄く線。 */
  function markRow(m, date) {
    const tag = [m.kind === "prep" ? "準備開始" : "", m.name].filter(Boolean).join("・");
    const li = node(html`<li class="sc-row ${m.done ? "is-done" : ""}" data-kind="${m.kind}"><button type="button" class="sc-row-hit">${date ? html`<span class="sc-row-when sc-day">${+date.slice(8)}日</span>` : ""}
      <span class="sc-row-main"><span class="sc-row-text">${sayOf(m.s).text}</span>${tag ? html`<span class="sc-tag">${tag}</span>` : ""}</span></button></li>`);
    li.firstChild.addEventListener("click", () => suggSheet(m.s));
    return li;
  }
  /** 月の盤（ほかの暦と同じ KN.calGrid：祝日の色・今日の朱丸）。マスに行事の名札（準備開始は藍・済は灰）。押すとその日を選ぶ。 */
  function monthGrid(ym, marks, sel) {
    const sec = node(html`<section class="cal sc-month"><div class="cal-wds"></div><div class="cal-grid"></div></section>`), esc = KN.util.escapeHtml;
    KN.calGrid.fill(sec, { year: +ym.slice(0, 4), month: +ym.slice(5) - 1, here: sel, pick: (k) => { calYm = k.slice(0, 7); calDay = k; render(); },
      mark: (k, out) => {
        const xs = out ? [] : marks.get(k) || [], n2 = xs.length > 2, n3 = xs.length > 3;
        return { html: xs.map((x, i) => `<i class="cal-name${x.done ? " is-past" : ""}${n2 && i ? " is-o2" : ""}${n3 && i > 1 ? " is-o3" : ""}" style="--cat:var(${x.kind === "prep" ? "--c-ai" : "--c-primary"})"><b>${esc(x.title)}</b></i>`).join("")
          + (n2 ? `<i class="cal-more" aria-hidden="true" data-a="+${xs.length - 1}" data-b="${n3 ? `+${xs.length - 2}` : ""}"></i>` : ""), label: xs.map((x) => " " + x.title).join("") };
      } });
    return sec;
  }

  /** あいさつ状：家×年の表（出した・もらった・喪中・寒中・暑中の札。押すと入れる・外す）。年賀状の宛名は CSV で。
      喪中の家は年賀状の対象から自動で外れる（出したの札は押せない）。 */
  function greetPart(ctx, y) {
    const V = KN.social, houses = L().list("households").sort((a, b) => String(a.name).localeCompare(String(b.name), "ja"));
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
    const list = V.timeline(L().list("people"), KN.util.todayKey(), 10, basis);
    if (!list.some((x) => x.rows.length || x.memorial.length)) return emptyOf({ empty: "家族の記録はありません" });
    const sec = node(html`<section class="sc-part sc-chart" aria-label="家族年表"></section>`);
    for (const x of list) {
      if (!x.rows.length && !x.memorial.length) continue;
      const box = node(html`<div class="sc-week" data-year="${x.year}"><h3 class="sc-wk-h">${`${x.year}年`}</h3><ul class="card sc-rows"></ul></div>`);
      const ul = box.querySelector(".sc-rows");
      for (const r of x.rows) {
        const li = node(html`<li class="sc-row"><button type="button" class="sc-row-hit"><span class="sc-row-text">${r.person.displayName}<span class="sc-tag">${[`${r.age}歳`, r.school].filter(Boolean).join("・")}</span>${r.marks.map((m) => html`<span class="sc-mark">${m}</span>`)}</span></button></li>`);
        li.querySelector(".sc-row-hit").addEventListener("click", () => personSheet(r.person.id));
        ul.append(li);
      }
      for (const m of x.memorial) {
        const li = node(html`<li class="sc-row"><button type="button" class="sc-row-hit"><span class="sc-row-when sc-day">${KN.util.formatDay(m.date)}</span><span class="sc-row-text">${m.person.displayName}<span class="sc-mark">${m.label}</span></span></button></li>`);
        li.querySelector(".sc-row-hit").addEventListener("click", () => personSheet(m.person.id));
        ul.append(li);
      }
      sec.append(box);
    }
    return sec;
  }

  /** 予定の面（月間｜年間）。月間は盤と選んだ日の行事、年間は行事のある月だけ（無い月は畳んだ札）。greet はその他の「あいさつ状」（年で送る）。 */
  function calFace(greet) {
    const now = KN.util.todayKey(), nowYm = now.slice(0, 7), ctx = ruleCtx(), y = (calYm = calYm || nowYm).slice(0, 4);
    const wrap = node(html`<div class="sc-cal" data-mode="${greet ? "greet" : calMode}"></div>`);
    const go = (ym, mode = calMode) => { calYm = ym; calDay = ""; calMode = mode; render(); };
    const yearNav = () => calNav(`${y}年`, (n) => go(shiftYm(calYm, 12 * n)), () => go(nowYm));
    if (greet) { wrap.append(yearNav(), greetPart(ctx, +y)); return wrap; }
    wrap.append(segOf([["month", "月間"], ["year", "年間"]], calMode, (id) => { calMode = id; render(); }));
    if (calMode === "year") {
      wrap.append(yearNav());
      const none = node(html`<details class="set-more sc-more sc-none-months"><summary>予定のない月</summary><div class="chip-row"></div></details>`);
      for (let m = 1; m <= 12; m++) {
        const ym = `${y}-${String(m).padStart(2, "0")}`, marks = marksOfMonth(ctx, ym), n = [...marks.values()].flat().length;
        const b = node(n ? html`<section class="sc-part sc-mon ${ym === nowYm ? "is-now" : ""}" data-ym="${ym}"><h2 class="sc-h"><button type="button" class="sc-h-hit sc-mon-h">${m}月</button>
          <span class="sc-n">${n}件</span></h2><ul class="card sc-rows"></ul></section>` : html`<button type="button" class="chip">${m}月</button>`);
        (b.querySelector(".sc-mon-h") || b).addEventListener("click", () => go(ym, "month"));
        if (!n) { none.lastChild.append(b); continue; }
        for (const [d, list] of marks) list.forEach((x) => b.lastChild.append(markRow(x, d)));
        wrap.append(b);
      }
      const k = none.lastChild.childElementCount;
      if (k) wrap.append(k === 12 ? emptyOf(faceOf("cal")) : none);
      return wrap;
    }
    wrap.append(calNav(ymText(calYm), (n) => go(shiftYm(calYm, n)), () => go(nowYm)));
    const marks = marksOfMonth(ctx, calYm), from = calYm === nowYm ? now : "", dates = [...marks.keys()].filter((d) => d >= from);
    /* 選ぶ日：押した日、なければ（今月は今日から）次の行事の日、準備開始だけの日、今日の順。 */
    const sel = calDay.slice(0, 7) === calYm ? calDay : dates.find((d) => marks.get(d).some((x) => x.kind === "due")) || dates[0] || from;
    wrap.append(monthGrid(calYm, marks, sel));
    if (!marks.size) { wrap.append(emptyOf(faceOf("cal"))); return wrap; }
    const t = new Date(sel + "T00:00:00Z"), xs = marks.get(sel) || [];
    const sec = partOf("sc-day-list", `${t.getUTCMonth() + 1}月${t.getUTCDate()}日（${"日月火水木金土"[t.getUTCDay()]}）`), ul = node(html`<ul class="card sc-rows"></ul>`);
    xs.forEach((m) => ul.append(markRow(m)));
    sec.append(xs.length ? ul : node(html`<p class="sc-none">予定はありません</p>`));
    wrap.append(sec);
    return wrap;
  }

  /* ---------------- 知識の面（PLAN.md §2.9） ---------------- */

  /** 知識カードの一覧：分類ごとに、題・時期・何日前から。全体で使わないものは印つき。 */
  function knowFace() {
    const ctx = ruleCtx(), region = ctx.settings.region, off = R().offIds(ctx), cards = KN.socialSeed.cards;
    const wrap = node(html`<div class="sc-know"></div>`);
    for (const cat of [...new Set(cards.map((c) => c.category))]) {
      wrap.append(infoPart(cat, cards.filter((c) => c.category === cat).map((c) => ({ text: c.title,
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
    if (card.source) body.append(node(html`<a class="sc-src" href="${card.source}" target="_blank" rel="noopener noreferrer">根拠</a>`));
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
    const V = R(), hits = L().list("customs").filter((c) => c.scope !== "household" && V.keyHits(card, c.key) && V.NO.test(String(c.value || "").trim()));
    if (off && !hits.length) {
      const x = L().add("customs", { scope: "global", key: V.bareTitle(card.title), value: "使わない" });
      KN.ui.toast("使わないにしました", { action: { label: "元に戻す", onClick: () => L().remove("customs", x.id) } });
    } else if (!off && hits.length) {
      hits.forEach((c) => L().remove("customs", c.id));
      KN.ui.toast("使うにしました", { action: { label: "元に戻す", onClick: () => hits.forEach((c) => L().restore("customs", c.id)) } });
    }
  }

  /* 外すは印だけ（store の remove）。5秒の「元に戻す」で印を外す（PLAN.md §2.12）。組み直しは subscribe が。 */
  function drop(id) {
    if (!L().remove("inbox", id)) return;
    KN.motion.fire("select");
    KN.ui.toast("受信箱から外しました", { action: { label: "元に戻す", onClick: () => L().restore("inbox", id) } });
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
  function quick() {
    let tag = null;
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
    function submit() {
      const text = input.value.trim();
      if (!text) { input.focus(); return; }
      /* もらった・あげた（札か、ことばの向き）で、向き・品・行事・相手が決まれば贈答に。足りなければ受信箱へ。 */
      if (!tag || tag === "もらった" || tag === "あげた") {
        const g = KN.social.parseGift(text, { ...giftCtx(), tag });
        if (g.ok) {
          const rec = L().add("gifts", withFollow(g.rec));
          h.close();
          KN.motion.fire("save");
          KN.ui.toast("贈答に入れました", { action: { label: "元に戻す", onClick: () => L().remove("gifts", rec.id) } });
          return;
        }
      }
      const tie = tag === "保留" ? KN.socialTies.quickHold(text, giftCtx()) : KN.socialTies.quickTie(tag, text, giftCtx());
      if (tie) {
        h.close();
        KN.motion.fire("save");
        KN.ui.toast(tie.say, { action: { label: "元に戻す", onClick: tie.undo } });
        return;
      }
      /* ほしい物：「山田さん 靴」のように相手が一人に決まれば、その人のほしい物へ。 */
      if (tag === "ほしい物") {
        const g = KN.social.parseGift(text, giftCtx());
        const who = g.personIds.length === 1 && !g.unknown.length && !g.ambiguous.length && g.item ? L().get("people", g.personIds[0]) : null;
        if (who) {
          const before = who.wishes || [];
          L().update("people", who.id, { wishes: [...before, { text: g.item, addedAt: KN.util.todayKey(), done: false }] });
          h.close();
          KN.motion.fire("save");
          KN.ui.toast("ほしい物に入れました", { action: { label: "元に戻す", onClick: () => L().update("people", who.id, { wishes: before }) } });
          return;
        }
      }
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

  /** 下の帯の＋（画面に一つ）。家族・人は追加の札、贈り物は贈り物の紙、ほかはひとこと。帯は席を移るときだけ組むので、押した時の面で決める。 */
  const fabLabel = () => ({ people: "追加", person: "追加", gifts: "贈り物を追加" })[face] || "ひとこと入れる";
  function dockButton() {
    const fab = node(html`<div class="quick-add"><button class="add-fab js-new" aria-label="${fabLabel()}">${icon("plus")}</button></div>`);
    fab.querySelector(".js-new").addEventListener("click", () => {
      if (face === "gifts") return giftSheet(null, gf.dir && { direction: gf.dir });
      if (face !== "people" && face !== "person") return quick();
      const self = L().list("people").some((p) => hasRole(p, "self"));
      KN.ui.actionSheet([{ label: "人を追加", icon: "plus", onPick: () => personSheet(null) }, { label: "家を追加", icon: "house", onPick: () => houseSheet(null) },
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
  /* 見方：家族（family）・親族・友人（others）。読み直すと家族から。pid・from は人の頁（来た面へ戻る）。 */
  let lens = "family", pid = null, from = "people";
  function openPerson(id) { pid = id; if (face !== "person") from = faceOf(face).up || face; face = ""; toFace("person"); }

  /** わが家の順：自分・妻・子、あとは生まれた順（分からない人は後ろ）、名前の順。 */
  function byFamily(a, b) {
    const r = (p) => (hasRole(p, "self") ? 0 : hasRole(p, "spouse") ? 1 : hasRole(p, "child") ? 2 : 3);
    return r(a) - r(b) || String(a.birthDate || "9999").localeCompare(String(b.birthDate || "9999"))
      || String(a.kana || a.displayName).localeCompare(String(b.kana || b.displayName), "ja");
  }

  /** 年齢と学年・年少〜年長（「0歳児」の字は年齢と重なるので出さない）。 */
  const ageLine = (p, t) => [KN.social.ageText(p, t), KN.social.schoolText(p, t).replace(/^\d歳児$/, "")].filter(Boolean).join("・");
  /** 人の一行：名前・自分から見た呼び方（か、合った別名）・年齢と学年。押すと人の紙。 */
  function personRow(p, ctx, note) {
    const V = KN.social, self = ctx.G.self;
    const tag = note || (self && self.id !== p.id ? V.kin(ctx.P, self.id, p.id, ctx.G) : "");
    const when = ageLine(p, ctx.today);
    const li = node(html`
      <li class="sc-row" data-id="${p.id}">
        <button type="button" class="sc-row-hit">
          <span class="sc-row-text">${p.displayName}${tag ? html`<span class="sc-tag">${tag}</span>` : ""}</span>
          ${when ? html`<span class="sc-row-when">${when}</span>` : ""}
        </button>
      </li>
    `);
    li.querySelector(".sc-row-hit").addEventListener("click", () => openPerson(p.id));
    return li;
  }
  function rowsOf(people, ctx, noteOf) {
    const ul = node(html`<ul class="card sc-rows"></ul>`);
    ul.append(...people.map((p) => personRow(p, ctx, noteOf && noteOf(p))));
    return ul;
  }

  /** 家の一段：見出し（名前・地域・持ち主。押すと家の紙）・この家に人を足す・構成員。 */
  function housePart(h, ctx, members = ctx.P.filter((p) => p.householdId === h.id)) {
    const sec = node(html`
      <section class="sc-part" data-id="${h.id}" aria-label="${h.name}">
        <h2 class="sc-h">
          <button type="button" class="sc-h-hit js-house">${icon("house")}<span>${h.name}</span>
            <span class="sc-h-sub">${h.region || ""}</span></button>
          <button type="button" class="icon-btn is-sm js-add" aria-label="${h.name}に人を足す">${icon("plus")}</button>
        </h2>
      </section>
    `);
    sec.querySelector(".js-house").addEventListener("click", () => houseSheet(h.id));
    sec.querySelector(".js-add").addEventListener("click", () => personSheet(null, { householdId: h.id }));
    if (members.length) sec.append(rowsOf(members.sort(byFamily), ctx));
    return sec;
  }

  function plainPart(title, list) {
    const sec = node(html`<section class="sc-part" aria-label="${title}"><h2 class="sc-h"><span>${title}</span></h2></section>`);
    sec.append(list);
    return sec;
  }

  /** 家族：自分・配偶者・子と、自分と同じ家の人。 */
  const familyOf = (ctx) => ctx.P.filter((p) => ["self", "spouse", "child"].some((r) => hasRole(p, r))
    || (ctx.G.self && ctx.G.self.householdId && p.householdId === ctx.G.self.householdId)).sort(byFamily);

  /** 家族の札：一人一枚（名前・続柄・年齢）。押すと人の頁。家族がまだなら「家族を入れる」。 */
  function familyPart(ctx) {
    const me = ctx.G.self, list = familyOf(ctx);
    if (!list.length) { const b = node(html`<button type="button" class="btn btn-primary sc-start">家族を入れる</button>`); b.addEventListener("click", () => setup()); return b; }
    const ul = node(html`<ul class="sc-family"></ul>`);
    for (const p of list) {
      const rel = me ? (me.id === p.id ? "自分" : KN.social.kin(ctx.P, me.id, p.id, ctx.G)) : (ROLES.find((r) => hasRole(p, r.id)) || {}).label;
      const li = node(html`<li><button type="button" class="card sc-fam" data-id="${p.id}"><span class="sc-fam-top"><span class="sc-fam-name">${p.displayName}</span>
        ${rel ? html`<span class="sc-fam-rel">${rel}</span>` : ""}</span><span class="sc-fam-age">${ageLine(p, ctx.today)}</span></button></li>`);
      li.firstChild.addEventListener("click", () => openPerson(p.id));
      ul.append(li);
    }
    return ul;
  }

  /** 親族・友人：家ごと（わが家は家族の札へ）→ 親戚 → グループ（人数の多い順）→ 友人・知人。一人は一度だけ。 */
  function othersParts(ctx) {
    const seen = new Set(familyOf(ctx).map((p) => p.id)), out = [], me = ctx.G.self;
    const take = (list) => { list = list.filter((p) => !seen.has(p.id)); list.forEach((p) => seen.add(p.id)); return list; };
    const mine = (h) => ctx.P.some((p) => p.householdId === h.id && (hasRole(p, "self") || hasRole(p, "spouse")));
    ctx.H.filter((h) => !mine(h)).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)).forEach((h) => out.push(housePart(h, ctx, take(ctx.P.filter((p) => p.householdId === h.id)))));
    const part = (title, list) => { list = take(list).sort(byFamily); if (list.length) out.push(plainPart(title, rowsOf(list, ctx))); };
    part("親戚", me ? ctx.P.filter((p) => KN.social.kin(ctx.P, me.id, p.id, ctx.G)) : []);
    groupsOf(ctx.P).forEach(([g]) => part(g, ctx.P.filter((p) => (p.groups || []).includes(g))));
    part("友人・知人", ctx.P);
    return out.length ? out : [node(html`<p class="sc-none">親族・友人はいません</p>`)];
  }

  /** さがした結果：名前・ふりがな・別名で人を、名前で家を。人の行の札は合った別名か、その人の家。 */
  function foundParts(ctx) {
    const hits = KN.social.findPeople(ctx.P, query);
    const k = KN.util.foldKana(query);
    const hs = ctx.H.filter((h) => KN.util.foldKana(h.name).includes(k));
    const hn = new Map(ctx.H.map((h) => [h.id, h.name]));
    const out = hs.map((h) => housePart(h, ctx));
    if (hits.length) {
      const note = new Map(hits.map((x) => [x.person.id, x.hit || hn.get(x.person.householdId) || ""]));
      out.unshift(plainPart("人", rowsOf(hits.map((x) => x.person), ctx, (p) => note.get(p.id))));
    }
    if (!out.length) out.push(node(html`<p class="sc-none">見つかりませんでした</p>`));
    return out;
  }

  /** グループの一覧（名と人数。多い順）。 */
  function groupsOf(P) {
    const n = new Map();
    for (const p of P) for (const g of Array.isArray(p.groups) ? p.groups : []) n.set(g, (n.get(g) || 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja"));
  }

  /* 家系図（簡易。PLAN.md §2.3）：自分と妻を中心に、それぞれの親・きょうだい・その子、下に子ども。線は引かず段で見せる。 */
  function treePart(ctx) {
    const { P, G } = ctx, me = G.self, sp = G.spouse, V = KN.social;
    const keys = (v) => new Map(v ? P.map((p) => [p.id, V.relKey(P, v.id, p.id, G)]) : []);
    const km = keys(me), ks = keys(sp);
    const pick = (m, k) => P.filter((p) => m.get(p.id) === k).sort(byFamily);
    const box = (p) => {
      const sub = me && p.id !== me.id ? V.kin(P, me.id, p.id, G) : ageLine(p, ctx.today);
      const b = node(html`
        <button type="button" class="sc-node ${p.id === (me || {}).id || p.id === (sp || {}).id ? "is-me" : ""}" data-id="${p.id}">
          <span>${p.displayName}</span>${sub ? html`<span class="sc-node-sub">${sub}</span>` : ""}</button>
      `);
      b.addEventListener("click", () => openPerson(p.id));
      return b;
    };
    const row = (label, list) => {
      if (!list.length) return null;
      const r = node(html`<div class="sc-tree-row">${label ? html`<span class="sc-tree-k">${label}</span>` : ""}<div class="sc-tree-boxes"></div></div>`);
      r.querySelector(".sc-tree-boxes").append(...list.map(box));
      return r;
    };
    const col = (v, m) => {
      const c = node(html`<div class="sc-tree-col"></div>`);
      c.append(...[row("親", pick(m, "parent")), row("", [v]), row("きょうだい", pick(m, "sibling")),
        row("その子", pick(m, "sibling.child"))].filter(Boolean));
      return c;
    };
    const tree = node(html`<div class="sc-tree ${sp ? "" : "is-one"}"></div>`);
    tree.append(col(me, km));
    if (sp) tree.append(col(sp, ks));
    const kids = [...new Map([...pick(km, "child"), ...pick(ks, "child")].map((p) => [p.id, p])).values()].sort(byFamily);
    const k = row("子ども", kids);
    if (k) { k.classList.add("is-kids"); tree.append(k); }
    return tree;
  }

  /** 家族・人の面：名前で検索と、見方（家族｜親族・友人）。追加は下の＋（dockButton）。 */
  function peopleFace() {
    const P = L().list("people"), H = L().list("households");
    if (!P.length && !H.length) {
      const e = emptyOf(faceOf("people"));
      e.append(familyPart({ P, H, G: {} }));
      return e;
    }
    const ctx = { P, H, G: KN.social.graph(P), today: KN.util.todayKey() };
    const wrap = node(html`
      <div class="sc-people">
        <div class="sc-tools"><label class="field sc-find"><input class="input js-find" type="search" placeholder="名前で検索" aria-label="名前で検索"
          enterkeyhint="search" autocomplete="off" value="${query}"></label></div>
        <div class="js-lens"></div>
        <div class="js-list"></div>
      </div>
    `);
    const list = wrap.querySelector(".js-list"), lensHost = wrap.querySelector(".js-lens"), tl = tiles(tilesOf("tree kids"), toFace);
    tl.classList.add("sc-pad");
    wrap.append(tl);
    lensHost.append(segOf([["family", "家族"], ["others", "親族・友人"]], lens, (id) => { lens = id; render(); }));
    const paint = () => {
      lensHost.hidden = tl.hidden = !!query.trim();
      list.replaceChildren(...(query.trim() ? foundParts(ctx) : lens === "others" ? othersParts(ctx) : [familyPart(ctx)]));
    };
    wrap.querySelector(".js-find").addEventListener("input", (e) => { query = e.target.value; paint(); });
    paint();
    return wrap;
  }

  /** 人の頁：子は子どもの頁、ほかは 呼び方・年齢・誕生日・家と、これから・つきあい・贈答・出来事・近況・好み（あるものだけ）。直すは紙。 */
  function personPage() {
    const p = L().get("people", pid);
    if (!p) return null;
    const w = node(html`<div class="sc-person"></div>`);
    if (hasRole(p, "child")) { w.append(...KN.socialKids.kidParts(p)); return w; }
    const t = KN.util.todayKey(), P = L().list("people"), V = KN.social, G = V.graph(P), h = L().get("households", p.householdId);
    const m = KN.socialTies.meetOf(p, L().list("interactions"), t), day = (d) => (d ? KN.util.formatDay(d) : ""), has = (x) => (x.personIds || []).includes(p.id);
    const top = node(html`<div class="card sc-facts"><span>${[G.self && G.self.id !== p.id ? V.kin(P, G.self.id, p.id, G) : "", V.ageText(p, t),
      birthText(p) && birthText(p) + "生まれ", h && h.name].filter(Boolean).join("・")}</span><button type="button" class="btn btn-soft btn-sm js-edit">直す</button></div>`);
    top.lastChild.addEventListener("click", () => personSheet(p.id));
    w.append(top);
    [["これから", R().suggestionsOf(ruleCtx(), t).filter((s) => s.personId === p.id).slice(0, 5).map((s) => ({ text: sayOf(s).text, when: day(s.date), tap: () => suggSheet(s) }))],
      ["つきあい", [m.next && { text: "次に会う", when: day(m.next) }, m.last && { text: "前に会った", when: day(m.last) }, ...(p.askNext || []).map((x) => ({ text: x, tag: "次に会ったら" }))]],
      ["贈答", L().list("gifts").filter(has).sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).map((g) => ({ text: g.item || g.occasion,
        tag: [dirLabel(g.direction), g.occasion, yen(g.amount)].filter(Boolean).join("・"), when: day(g.date), tap: () => giftSheet(g.id) }))],
      ["出来事", L().list("events").filter(has).map((e) => ({ text: (KN.socialTies.EVENT_KINDS.find((k) => k.id === e.kind) || { label: "出来事" }).label, when: day(e.date), tap: () => KN.socialTies.eventSheet(e.id) }))],
      ["近況", (p.updates || []).slice().reverse().map((u) => ({ text: u.text, when: day(u.date) }))],
      ["好み", [["好き", p.likes], ["苦手", p.dislikes], ["配慮", p.considerations]].filter((x) => (x[1] || []).length).map(([k, v]) => ({ text: k, tag: v.join("、") }))
        .concat(openWishes(p).map((x) => ({ text: x.text, tag: "ほしい物" })))],
    ].forEach(([title, rows]) => { rows = rows.filter(Boolean); if (rows.length) w.append(infoPart(title, rows)); });
    return w;
  }

  /* ---------------- 紙（人・家を作る・直す） ---------------- */

  /** 一つだけ選ぶ札。もう一度押すと外れる（none:false なら外れない）。 */
  function pickChips(host, items, get, set, none = true) {
    const paint = () => KN.ui.chipRow(host, items, {
      activeId: get(),
      onPick: (id) => { set(none && get() === id ? null : id); KN.motion.fire("select"); paint(); },
    });
    paint();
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
  function formSheet({ kind, id, title, body, read, first, watch, also, nodel }) {
    const was = id ? L().get(kind, id) : null;
    const foot = okFoot();
    let h = null;
    const menu = was && !nodel ? KN.ui.delMenu(() => { L().remove(kind, id); return () => L().restore(kind, id); }, { sheet: () => h }) : null;
    h = KN.ui.sheet({ title, content: body, footer: foot, guard: true, menu, watch });
    function submit() {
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
    foot.querySelector(".js-ok").addEventListener("click", submit);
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
        <div class="field"><span class="field-label">家</span><div class="js-house"></div></div>
        <div class="field"><span class="field-label">続柄</span><div class="js-role"></div></div>
        <label class="field"><span class="field-label">別名</span>
          <input class="input js-alias" value="${(d.aliases || []).join("、")}" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">グループ</span>
          <input class="input js-groups" value="${(d.groups || []).join("、")}" autocomplete="off" enterkeyhint="next"></label>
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
        <div class="field"><span class="field-label">つながり</span><ul class="sc-links js-links"></ul>
          <div class="js-kind"></div><div class="js-to" hidden></div></div>
      </div>
    `);
    const $ = (s) => body.querySelector(s);
    const ties = KN.socialTies.tiesFields(d);
    $(".js-taste").after(ties.el);
    $(".js-taste").open = !!(d.likes || []).length || !!(d.dislikes || []).length || !!(d.considerations || []).length || !!openWishes(d).length;
    pickChips($(".js-sex"), SEXES, () => sex, (v) => { sex = v; paintLinks(); });
    pickChips($(".js-house"), H.map((x) => ({ id: x.id, label: x.name })), () => hh, (v) => { hh = v; });
    if (!H.length) $(".js-house").closest(".field").hidden = true;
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
      host.hidden = !kind || !cand.length;
      if (host.hidden) return;
      KN.ui.chipRow(host, cand.map((p) => ({ id: p.id, label: p.displayName })), {
        activeId: null,
        onPick: (pid) => { rels.push({ toPersonId: pid, kind }); kind = null; KN.motion.fire("select"); paintKind(); paintLinks(); },
      });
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
  const HOUSE_MORE = [["address", "住所"], ["travelTime", "所要時間"], ["religion", "宗派"], ["temple", "菩提寺"],
    ["hostingNote", "もてなし"], ["memo", "メモ"]];
  function houseSheet(id) {
    const d = (id && L().get("households", id)) || { name: "", region: L().settings().region, owner: "both" };
    let region = d.region || L().settings().region, owner = d.owner || "both";
    const body = node(html`
      <div class="sc-form">
        <label class="field"><span class="field-label">名前</span>
          <input class="input js-name" value="${d.name}" autocomplete="off" enterkeyhint="next"></label>
        <div class="field"><span class="field-label">地域</span><div class="js-region"></div></div>
        <div class="field"><span class="field-label">持ち主</span><div class="js-owner"></div></div>
        <details class="set-more sc-more"><summary>くわしく</summary></details>
      </div>
    `);
    const $ = (s) => body.querySelector(s);
    const more = $(".sc-more");
    for (const [k, label] of HOUSE_MORE) {
      more.append(node(html`<label class="field"><span class="field-label">${label}</span>
        <input class="input" data-k="${k}" value="${d[k] || ""}" autocomplete="off" enterkeyhint="next"></label>`));
    }
    /* ならわし：「お歳暮：やらない、年賀状：送る」のように、「、」区切りで一つずつ。 */
    const rules = (Array.isArray(d.customs) ? d.customs : []).filter((c) => c && c.key);
    more.append(node(html`<label class="field"><span class="field-label">ならわし</span>
      <input class="input" data-k="customsText" value="${rules.map((c) => (c.value ? `${c.key}：${c.value}` : c.key)).join("、")}" autocomplete="off" enterkeyhint="done"></label>`));
    more.open = HOUSE_MORE.some(([k]) => d[k]) || !!rules.length;
    pickChips($(".js-region"), KN.social.REGIONS.map((r) => ({ id: r, label: r })), () => region, (v) => { region = v; }, false);
    pickChips($(".js-owner"), OWNERS, () => owner, (v) => { owner = v; }, false);
    const read = () => {
      const name = $(".js-name").value.trim();
      if (!name) { $(".js-name").focus(); return null; }
      const rec = { name, region, owner };
      more.querySelectorAll("[data-k]").forEach((f) => { rec[f.dataset.k] = f.value.trim(); });
      rec.customs = words(rec.customsText).map((x) => {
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
  let gf = {};
  const yen = (n) => (typeof n === "number" ? "¥" + n.toLocaleString("ja-JP") : "");
  const dirLabel = (d) => (KN.social.DIRECTIONS.find((x) => x.id === d) || { label: "" }).label;

  /** 何人でも選べる札（押すたび入れる・外す）。 */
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

  /** 金額の欄を読む：空は null、「3,000円」「¥3000」→ 3000、読めなければ undefined。 */
  function parseYen(s) {
    const t = String(s || "").normalize("NFKC").replace(/[¥￥,\s円]/g, "");
    if (!t) return null;
    return /^\d+$/.test(t) ? +t : undefined;
  }

  /** 贈答の一行：品・日／相手・行事・金額・段の印。もらったは右に次の段（お礼した ほか。元に戻す可）。押すと紙。 */
  function giftRow(g, ctx) {
    const V = KN.social, who = (g.personIds || []).map((i) => ctx.nameOf.get(i)).filter(Boolean), st = V.stageOf(g), nx = st && V.nextStep(g);
    if (!who.length && ctx.houseOf.get(g.householdId)) who.push(ctx.houseOf.get(g.householdId));
    if (ctx.all) who.unshift(dirLabel(g.direction));
    const li = node(html`
      <li class="sc-row sc-gift" data-id="${g.id}">
        <button type="button" class="sc-row-hit">
          <span class="sc-row-text">${g.item || g.occasion}</span>
          <span class="sc-row-when">${g.date ? KN.util.formatDay(g.date) : ""}</span>
          <span class="sc-tag">${[...who, g.occasion, yen(g.amount)].filter(Boolean).join("・")}</span>
          ${st ? html`<span class="sc-pill" data-t="${{ thanks: "due", consider: "due", done: "done" }[st] || "prep"}">${stageLabel(st)}</span>` : ""}
        </button>
        ${nx ? html`<button type="button" class="btn btn-soft btn-sm sc-step">${nx.label}</button>` : ""}
      </li>
    `);
    li.querySelector(".sc-row-hit").addEventListener("click", () => giftSheet(g.id));
    if (nx) li.querySelector(".sc-step").addEventListener("click", () => {
      const back = undoPatch(g, nx.patch);
      L().update("gifts", g.id, nx.patch);
      KN.motion.fire("save");
      KN.ui.toast(`${stageLabel(V.stageOf({ ...g, ...nx.patch }))}にしました`, { action: { label: "元に戻す", onClick: () => L().update("gifts", g.id, back) } });
    });
    return li;
  }

  /* もらったの段（お礼・お返し）の札。記録ではない。 */
  let gstage = null;
  const stageLabel = (id) => (KN.social.STAGES.find((x) => x.id === id) || { label: "" }).label;

  /** 贈り物の頭の道具：贈る前・相場・交際費。 */
  const giftTools = () => { const t = tiles(tilesOf("check rates expense"), toFace); t.classList.add("is-3", "sc-pad"); return t; };

  /** 贈答の面：向き（すべて｜もらった｜あげた｜予定｜アイデア）、もらったは段の札（件数つき・もう一度で外れる。段の順・期限の近い順）、畳んだ絞り込みと＋、一覧。 */
  function giftFace() {
    const G = L().list("gifts"), P = L().list("people"), H = L().list("households"), V = KN.social;
    if (!G.length) {
      const e = emptyOf(faceOf("gifts"));
      const b = node(html`<button type="button" class="btn btn-primary sc-start">贈り物を追加</button>`);
      b.addEventListener("click", () => giftSheet());
      e.append(b, giftTools());
      return e;
    }
    const nameOf = new Map(P.map((p) => [p.id, p.displayName])), houseOf = new Map(H.map((h) => [h.id, h.name])), order = V.STAGES.map((x) => x.id);
    const wrap = node(html`
      <div class="sc-gifts">
        <div class="js-stage"></div>
        <div class="sc-tools">
          <details class="set-more sc-more sc-filter"><summary>絞り込み</summary></details>
        </div>
        <section class="sc-part js-list"></section>
      </div>
    `);
    const $ = (q) => wrap.querySelector(q);
    wrap.prepend(giftTools(), segOf([["all", "すべて"], ...V.DIRECTIONS.map((d) => [d.id, d.label])], gf.dir || "all", (v) => { gf.dir = v === "all" ? null : v; gstage = null; render(); }));
    const paint = () => {
      const all = V.filterGifts(G, gf, P), n = (id) => all.filter((g) => V.stageOf(g) === id).length;
      if (gstage && !n(gstage)) gstage = null;
      if (gf.dir === "received") pickChips($(".js-stage"), V.STAGES.map((x) => ({ ...x, count: n(x.id) })).filter((x) => x.count), () => gstage, (v) => { gstage = v; paint(); });
      const list = all.filter((g) => !gstage || V.stageOf(g) === gstage);
      if (gf.dir === "received") list.sort((a, b) => order.indexOf(V.stageOf(a)) - order.indexOf(V.stageOf(b)) || String(V.dueOf(a) || "9").localeCompare(String(V.dueOf(b) || "9")));
      const ul = node(html`<ul class="card sc-rows"></ul>`);
      ul.append(...list.map((g) => giftRow(g, { nameOf, houseOf, all: !gf.dir })));
      $(".js-list").replaceChildren(list.length ? ul : node(html`<p class="sc-none">見つかりませんでした</p>`));
    };
    const used = (f) => [...new Set(G.map(f).flat().filter(Boolean))];
    const homeOf = new Map(P.map((p) => [p.id, p.householdId]));
    const folds = [
      ["person", "人", used((g) => g.personIds || []).filter((i) => nameOf.has(i)).map((i) => ({ id: i, label: nameOf.get(i) }))],
      ["house", "家", used((g) => [g.householdId, ...(g.personIds || []).map((i) => homeOf.get(i))]).filter((i) => houseOf.has(i))
        .map((i) => ({ id: i, label: houseOf.get(i) }))],
      ["occasion", "行事", used((g) => g.occasion).map((o) => ({ id: o, label: o }))],
      ["year", "年", used(V.giftYear).sort((a, b) => b - a).map((y) => ({ id: y, label: y + "年" }))],
      ["nameOn", "名義", V.NAME_ON],
      ["wallet", "財布", V.WALLETS],
    ];
    const more = $(".sc-filter");
    for (const [key, label, items] of folds) {
      if (!items.length) continue;
      const f = node(html`<div class="field is-wrap"><span class="field-label">${label}</span><div></div></div>`);
      pickChips(f.lastElementChild, items, () => gf[key] || null, (v) => { gf[key] = v; paint(); });
      more.append(f);
    }
    more.open = folds.some(([k]) => gf[k]);
    paint();
    return wrap;
  }

  /** 日の字。期限は「◯/◯(曜)まで」。 */
  const untilText = (d) => (d ? KN.util.formatDay(d) + "まで" : "");

  /* ---------------- 贈る前チェック・相場表（贈答の面の札。どちらも記録ではない） ---------------- */
  let ck = { person: null, occasion: null, item: "", arrive: "", days: 3 };

  /** 一段（見出し＋行）。rows は [{ text, tag, when, tap }]。tap があれば押せる行。 */
  function infoPart(title, rows) {
    const sec = node(html`<section class="sc-part"><h2 class="sc-h"><span>${title}</span></h2><ul class="card sc-rows"></ul></section>`);
    const ul = sec.querySelector(".sc-rows");
    for (const r of rows) {
      const li = node(html`<li class="sc-row"></li>`);
      const hit = document.createElement(r.tap ? "button" : "div");
      hit.className = "sc-row-hit";
      if (r.tap) { hit.type = "button"; hit.addEventListener("click", r.tap); }
      hit.append(node(html`<span class="sc-row-text">${r.text}${r.tag ? html`<span class="sc-tag">${r.tag}</span>` : ""}</span>`));
      if (r.when) hit.append(node(html`<span class="sc-row-when">${r.when}</span>`));
      li.append(hit);
      ul.append(li);
    }
    return sec;
  }
  const dayText = (d) => (d ? KN.util.formatDay(d) : "");
  const rangeYen = (lo, hi) => (lo == null ? "" : yen(lo) + (hi !== lo ? "〜" + yen(hi).slice(1) : ""));

  function checkPart(G, P, H) {
    if (!P.length) return node(html`<p class="sc-none">相手になる人はいません</p>`);
    const V = KN.social;
    const wrap = node(html`
      <div class="sc-check">
        <div class="sc-form sc-check-form">
          <div class="field is-wrap"><span class="field-label">相手</span><div class="js-who"></div></div>
          <div class="field is-wrap"><span class="field-label">行事</span><div class="js-occ"></div></div>
          <label class="field"><span class="field-label">品</span>
            <input class="input js-item" value="${ck.item}" autocomplete="off" enterkeyhint="done"></label>
          <label class="field"><span class="field-label">届く日</span>
            <input class="input js-arrive" value="${ck.arrive}" placeholder="12/24" autocomplete="off" enterkeyhint="done"></label>
          <div class="field is-wrap"><span class="field-label">届くまで</span><div class="js-days"></div></div>
        </div>
        <div class="js-out"></div>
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
      add("かぶり", r.dupes.map((g) => ({ text: g.item, tag: dirLabel(g.direction), when: dayText(g.date), tap: () => giftSheet(g.id) })));
      add("金額", [
        r.last ? { text: "前回", tag: r.last.occasion, when: `${yen(r.last.amount)} ${dayText(r.last.date)}`.trim() } : null,
        r.rate ? { text: "我が家の相場", tag: r.rel, when: yen(r.rate.amount) } : null,
      ].filter(Boolean));
      add("好み", [
        r.likes.length ? { text: "好き", tag: r.likes.join("、") } : null,
        r.dislikes.length ? { text: "苦手", tag: r.dislikes.join("、") } : null,
        r.considerations.length ? { text: "配慮", tag: r.considerations.join("、") } : null,
      ].filter(Boolean));
      add("ほしい物", r.wishes.map((w) => ({ text: w.text, tag: w.url ? "URLあり" : "", tap: () =>
        giftSheet(null, { direction: "given", item: w.text, url: w.url || "", personIds: [ck.person], occasion: ck.occasion || "その他" }) })));
      add("家族", r.members.map((m) => ({ text: m.name, when: m.age })));
      add("ならわし", r.customs.map((c) => ({ text: c.key, tag: c.value || "" })));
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
    pickChips($(".js-who"), P.sort(byFamily).map((p) => ({ id: p.id, label: p.displayName })), () => ck.person, (v) => { ck.person = v; paintOut(); });
    pickChips($(".js-occ"), V.OCCASIONS.map((o) => ({ id: o, label: o })), () => ck.occasion, (v) => { ck.occasion = v; paintOut(); });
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
    const wrap = node(html`<div class="sc-rates"><div class="sc-tools"><button type="button" class="btn btn-soft js-add">${icon("plus")}<span>相場</span></button></div><div class="js-list"></div></div>`);
    wrap.querySelector(".js-add").addEventListener("click", () => rateSheet(null));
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

  /** 贈答の紙。相手は何人でも。くわしく（メモ・URL）は畳む。 */
  function giftSheet(id, preset, also) {
    const d = (id && L().get("gifts", id)) || { direction: "given", personIds: [], occasion: "その他", nameOn: "couple",
      wallet: "shared", ...(preset || {}) };
    const P = L().list("people").sort(byFamily), H = L().list("households");
    let dir = d.direction, occ = d.occasion, nameOn = d.nameOn, wallet = d.wallet, hh = d.householdId || null;
    const ids = new Set(d.personIds || []);
    const body = node(html`
      <div class="sc-form">
        <div class="field is-wrap"><span class="field-label">向き</span><div class="js-dir"></div></div>
        <label class="field"><span class="field-label">日</span>
          <input class="input js-date" value="${d.date || ""}" placeholder="12/24・2026/12/24" autocomplete="off" enterkeyhint="next"></label>
        <div class="field is-wrap js-who-f"><span class="field-label">相手</span><div class="js-who"></div></div>
        <div class="field is-wrap js-house-f"><span class="field-label">家</span><div class="js-house"></div></div>
        <label class="field"><span class="field-label">品</span>
          <input class="input js-item" value="${d.item || ""}" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">金額</span>
          <input class="input js-amount" value="${typeof d.amount === "number" ? d.amount : ""}" inputmode="numeric" autocomplete="off" enterkeyhint="next"></label>
        <div class="field is-wrap"><span class="field-label">行事</span><div class="js-occ"></div></div>
        <div class="field is-wrap"><span class="field-label">名義</span><div class="js-nameon"></div></div>
        <div class="field is-wrap"><span class="field-label">財布</span><div class="js-wallet"></div></div>
        <div class="sc-recv js-recv">
          <div class="field is-wrap"><span class="field-label">お礼</span><div class="js-thanks"></div></div>
          <div class="field is-wrap"><span class="field-label">お返し</span><div class="js-rpol"></div></div>
          <label class="field js-rdue-f"><span class="field-label">お返しの期限</span>
            <input class="input js-rdue" value="${d.returnDue || ""}" placeholder="12/24・2026/12/24" autocomplete="off" enterkeyhint="next"></label>
          <p class="sc-hint js-hint"></p>
        </div>
        <details class="set-more sc-more"><summary>くわしく</summary>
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
    pickChips($(".js-dir"), KN.social.DIRECTIONS, () => dir, (v) => { dir = v; paintRecv(); }, false);
    pickChips($(".js-occ"), KN.social.OCCASIONS.map((o) => ({ id: o, label: o })), () => occ, (v) => { occ = v; paintRecv(); }, false);
    pickChips($(".js-nameon"), KN.social.NAME_ON, () => nameOn, (v) => { nameOn = v; }, false);
    pickChips($(".js-wallet"), KN.social.WALLETS, () => wallet, (v) => { wallet = v; }, false);
    if (P.length) multiChips($(".js-who"), P.map((p) => ({ id: p.id, label: p.displayName })), ids); else $(".js-who-f").hidden = true;
    if (H.length) pickChips($(".js-house"), H.map((h) => ({ id: h.id, label: h.name })), () => hh, (v) => { hh = v; }); else $(".js-house-f").hidden = true;
    $(".sc-more").open = !!(d.memo || d.url || d.use || d.childId);

    /* もらったときだけ：お礼とお返し。要否・期限・目安は行事と日と金額から自動で付き、直せば直した値が残る。 */
    let thanks = d.thanks === "done" ? "done" : "none", rpol = d.returnPolicy || null;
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
      if (!dueTouched) $(".js-rdue").value = f.returnDue || "";
      const hint = [f.lo != null ? `目安 ${yen(f.lo)}${f.hi !== f.lo ? "〜" + yen(f.hi).slice(1) : ""}` : "", f.noshi].filter(Boolean).join("・");
      $(".js-hint").textContent = rpol === "required" ? hint : "";
      $(".js-hint").hidden = !$(".js-hint").textContent;
    }
    pickChips($(".js-thanks"), [{ id: "none", label: "まだ" }, { id: "done", label: "済み" }], () => thanks, (v) => { thanks = v; }, false);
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
      const house = hh || (homes.length === 1 ? homes[0] : null);
      const rec = { direction: dir, date: day.date, personIds: [...ids], householdId: house, item, amount, occasion: occ, nameOn,
        wallet, memo: $(".js-memo").value.trim(), url: $(".js-url").value.trim(),
        ...($(".js-use").value.trim() || d.use ? { use: $(".js-use").value.trim() } : {}),
        /* どの子の物か（子どもの面から足したとき）。名義が子でなければ外す。 */
        ...(d.childId ? { childId: nameOn === "child" ? d.childId : null } : {}) };
      if (dir === "received") {
        const due = KN.social.parseDay($(".js-rdue").value, KN.util.todayKey());
        if (!due) { $(".js-rdue").focus(); KN.ui.toast("日を読めませんでした"); return null; }
        const f = KN.social.followOf(rec, { people: P });
        Object.assign(rec, { thanks, thanksDue: f.thanksDue, returnPolicy: rpol || f.returnPolicy,
          returnDue: rpol === "required" ? due.date : null });
      }
      return rec;
    };
    return formSheet({ kind: "gifts", id, title: id ? d.item : "贈り物を追加", body, read, first: $(".js-item"), also });
  }

  /* ---------------- 初回の案内（自分・妻・子ども・主な家を一枚で。PLAN.md §7 Phase 3） ----------------
     入れたものは一度の「元に戻す」でまとめて消す（印だけ）。地域は設定の地域。 */
  function setup() {
    const P = L().list("people");
    const has = (r) => P.some((p) => hasRole(p, r));
    const body = node(html`
      <div class="sc-form sc-setup">
        <div class="sc-whos js-who"></div>
        <button type="button" class="btn btn-soft js-more-kid">${icon("plus")}<span>子ども</span></button>
        <label class="field"><span class="field-label">わが家</span>
          <input class="input js-home" value="わが家" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">自分の実家</span>
          <input class="input js-h-self" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">妻の実家</span>
          <input class="input js-h-spouse" autocomplete="off" enterkeyhint="done"></label>
      </div>
    `);
    const $ = (s) => body.querySelector(s);
    const rows = [];
    function who(role, label, birth) {
      let sex = null;
      const el = node(html`
        <div class="field sc-who" data-role="${role}">
          <span class="field-label">${label}</span>
          <input class="input js-n" placeholder="名前" aria-label="${label}の名前" autocomplete="off" enterkeyhint="next">
          ${birth ? html`<input class="input js-b" placeholder="誕生日" aria-label="${label}の誕生日" autocomplete="off" enterkeyhint="next">` : ""}
          <div class="js-s"></div>
        </div>
      `);
      pickChips(el.querySelector(".js-s"), SEXES, () => sex, (v) => { sex = v; });
      const row = { role, el, read: () => ({ name: el.querySelector(".js-n").value.trim(), sex,
        birthEl: el.querySelector(".js-b"), birth: birth ? KN.social.parseBirth(el.querySelector(".js-b").value) : {} }) };
      rows.push(row);
      $(".js-who").append(el);
      return row;
    }
    if (!has("self")) who("self", "自分");
    if (!has("spouse")) who("spouse", "妻");
    who("child", "子ども", true);
    $(".js-more-kid").addEventListener("click", () => { who("child", "子ども", true).el.querySelector(".js-n").focus(); });
    const foot = node(html`
      <div class="btn-row">
        <button class="btn btn-soft js-cancel grow">キャンセル</button>
        <button class="btn btn-primary js-ok grow">入れる</button>
      </div>
    `);
    const h = KN.ui.sheet({ title: "家族", content: body, footer: foot, guard: true });
    function submit() {
      const got = rows.map((r) => ({ role: r.role, ...r.read() })).filter((r) => r.name);
      const bad = got.find((r) => !r.birth);
      if (bad) { bad.birthEl.focus(); KN.ui.toast("誕生日を読めませんでした"); return; }
      const houses = [[$(".js-h-self").value.trim(), "self"], [$(".js-h-spouse").value.trim(), "spouse"]].filter(([n]) => n);
      if (!got.length && !houses.length) { (rows[0] || {}).el && rows[0].el.querySelector(".js-n").focus(); return; }
      const made = [], region = L().settings().region;
      const add = (kind, rec) => { const r = L().add(kind, rec); made.push([kind, r.id]); return r; };
      const home = got.length ? add("households", { name: $(".js-home").value.trim() || "わが家", region, owner: "both" }) : null;
      for (const r of got) {
        add("people", { displayName: r.name, sex: r.sex, roles: [r.role], householdId: home.id, ...r.birth });
      }
      for (const [name, owner] of houses) add("households", { name, region, owner });
      h.close();
      KN.motion.fire("save");
      KN.ui.toast("入れました", { action: { label: "元に戻す", onClick: () => made.forEach(([k, id]) => L().remove(k, id)) } });
    }
    foot.querySelector(".js-ok").addEventListener("click", submit);
    foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
    body.addEventListener("keydown", (e) => {
      if (e.target.tagName !== "INPUT" || !KN.util.isEnter(e)) return;
      e.preventDefault();
      const fs = [...body.querySelectorAll("input")];
      const next = fs[fs.indexOf(e.target) + 1];
      if (next) next.focus(); else submit();
    });
    setTimeout(() => { const f = body.querySelector(".js-n"); if (f) f.focus(); }, 0);
    return h;
  }

  /** 設定の「家族の基本」から：自分がまだいなければ案内、いれば人と家の面へ。 */
  function family() {
    if (!L().list("people").some((p) => hasRole(p, "self"))) return setup();
    KN.app.showScreen("social");
    toFace("people");
    return null;
  }

  /** ホーム：近い予定・準備・確認・保留・今日の人・次に会う人・受信箱（docs/social/screen.md「ホーム」）。どれも無ければ空。 */
  function homeFace() {
    const H = homeOf();
    const parts = [KN.socialOps.nudge(), soonPart(H), prepPart(H), KN.socialTies.holdPart(), todayPeoplePart(H), nextMeetPart(), inboxPart()].filter(Boolean);
    if (!parts.length) return null;
    const w = node(html`<div class="sc-home"></div>`);
    w.append(...parts);
    return w;
  }

  function render() {
    if (!root) return;
    /* 暦は持たない（ノート・archive と同じ。帯の盆を透かす）。 */
    KN.head.putCal("social", null);
    paintTitle();
    paintNav();
    const f = faceOf(face), T = KN.socialTies, G = () => [L().list("gifts"), L().list("people"), L().list("households")];
    const sheet = node(html`<div class="tl-sheet sc-sheet" data-face="${f.id}"></div>`);
    const part = ({ home: homeFace, people: peopleFace, gifts: giftFace, cal: () => calFace(), more: morePart, know: knowFace,
      kids: KN.socialKids.face, ai: KN.socialAiUi.face, check: () => checkPart(...G()), rates: () => ratePart(...G()), expense: () => expensePart(...G()),
      greet: () => calFace(1), chart: chartPart, tree: () => { const P = L().list("people"), G = KN.social.graph(P);
      return G.self ? treePart({ P, G, today: KN.util.todayKey() }) : null; }, trip: T.tripPart, staple: T.staplePart, events: () => { const w = node(html`<div></div>`); w.append(...T.eventParts()); return w; }, person: personPage }[f.id] || (() => KN.socialOps.face(f.id)))();
    if (f.up) sheet.append(pageHead(f.id === "person" ? { ...f, up: from, label: (L().get("people", pid) || {}).displayName || "" } : f));
    sheet.append(part || emptyOf(f));
    els.body.replaceChildren(sheet);
    const fab = KN.app.activeScreen() === "social" && document.querySelector("#dock .js-new");
    if (fab) fab.setAttribute("aria-label", fabLabel());
    if (!KN.tour.seen("social") && KN.app.activeScreen() === "social") setTimeout(() => KN.tour.seen("social") || KN.app.activeScreen() !== "social" || tour(), KN.motion.ms("--m-face"));
  }

  KN.screens = KN.screens || {};
  KN.screens.social = { emptyOf: (id) => emptyOf(faceOf(id)), formSheet, mount, render, dockButton, quick, face: () => face, toFace, FACES, personSheet, houseSheet, giftSheet, multiChips, rateSheet, setup, family, tour, suggSheet, cardSheet, ruleCtx, react, sayOf, writeRec, inboxPart, soonPart };
})();
