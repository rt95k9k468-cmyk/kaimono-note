/* =========================================================
   くらしノート — social の席（家・人・贈答・暦・子ども・運営・AI・知識）
   計画は docs/social/PLAN.md、決めごとは docs/social/screen.md・data.md。
   記録は KN.store.social（state の入れ物 social）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, raw, icon } = KN.util;
  const L = () => KN.store.social;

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
  const mine = () => KN.head.mine("social");

  function mount(el) {
    root = el;
    root.innerHTML = "";
    /* 上の帯（題・さがす・設定）はこの画面の外（js/head.js）。ここは帯より下：面の札と紙。 */
    root.append(node(html`
      <div class="stack">
        <nav class="sc-nav js-nav" aria-label="social の面"></nav>
        <div class="js-body"></div>
      </div>
    `));
    els = { nav: root.querySelector(".js-nav"), body: root.querySelector(".js-body") };
  }

  /* 題は今日（曜日つき）。social は日を選ばない席なので、押しても何も起きない。 */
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
        const b = node(html`<button type="button" class="btn btn-soft btn-sm sc-to-gift">贈答へ</button>`);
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
  /* 見方：家ごと（houses）・家系図（tree）・グループ（"g:" ＋名）。読み直すと家ごとから。 */
  let lens = "houses";

  /** わが家の順：自分・妻・子、あとは生まれた順（分からない人は後ろ）、名前の順。 */
  function byFamily(a, b) {
    const r = (p) => (hasRole(p, "self") ? 0 : hasRole(p, "spouse") ? 1 : hasRole(p, "child") ? 2 : 3);
    return r(a) - r(b) || String(a.birthDate || "9999").localeCompare(String(b.birthDate || "9999"))
      || String(a.kana || a.displayName).localeCompare(String(b.kana || b.displayName), "ja");
  }

  /** 人の一行：名前・自分から見た呼び方（か、合った別名）・年齢と学年。押すと人の紙。 */
  function personRow(p, ctx, note) {
    const V = KN.social, self = ctx.G.self;
    const tag = note || (self && self.id !== p.id ? V.kin(ctx.P, self.id, p.id, ctx.G) : "");
    const when = [V.ageText(p, ctx.today), V.schoolText(p, ctx.today)].filter(Boolean).join("・");
    const li = node(html`
      <li class="sc-row" data-id="${p.id}">
        <button type="button" class="sc-row-hit">
          <span class="sc-row-text">${p.displayName}${tag ? html`<span class="sc-tag">${tag}</span>` : ""}</span>
          ${when ? html`<span class="sc-row-when">${when}</span>` : ""}
        </button>
      </li>
    `);
    li.querySelector(".sc-row-hit").addEventListener("click", () => personSheet(p.id));
    return li;
  }
  function rowsOf(people, ctx, noteOf) {
    const ul = node(html`<ul class="card sc-rows"></ul>`);
    ul.append(...people.map((p) => personRow(p, ctx, noteOf && noteOf(p))));
    return ul;
  }

  /** 家の一段：見出し（名前・地域・持ち主。押すと家の紙）・この家に人を足す・構成員。 */
  function housePart(h, ctx) {
    const sec = node(html`
      <section class="sc-part" data-id="${h.id}">
        <h2 class="sc-h">
          <button type="button" class="sc-h-hit js-house">${icon("house")}<span>${h.name}</span>
            <span class="sc-h-sub">${[h.region, ownerLabel(h.owner)].filter(Boolean).join("・")}</span></button>
          <button type="button" class="icon-btn is-sm js-add" aria-label="${h.name}に人を足す">${icon("plus")}</button>
        </h2>
      </section>
    `);
    sec.querySelector(".js-house").addEventListener("click", () => houseSheet(h.id));
    sec.querySelector(".js-add").addEventListener("click", () => personSheet(null, { householdId: h.id }));
    const members = ctx.P.filter((p) => p.householdId === h.id).sort(byFamily);
    if (members.length) sec.append(rowsOf(members, ctx));
    return sec;
  }

  function plainPart(title, list) {
    const sec = node(html`<section class="sc-part"><h2 class="sc-h"><span>${title}</span></h2></section>`);
    sec.append(list);
    return sec;
  }

  /** 家ごとの一覧。わが家（自分か妻のいる家）を上に、ほかは作った順。家の無い人は「ほかの人」。 */
  function houseParts(ctx) {
    const mine = (h) => (ctx.P.some((p) => p.householdId === h.id && (hasRole(p, "self") || hasRole(p, "spouse"))) ? 0 : 1);
    const hs = ctx.H.slice().sort((a, b) => mine(a) - mine(b) || (a.createdAt < b.createdAt ? -1 : 1));
    const out = hs.map((h) => housePart(h, ctx));
    const known = new Set(ctx.H.map((h) => h.id));
    const rest = ctx.P.filter((p) => !known.has(p.householdId)).sort(byFamily);
    if (rest.length) out.push(plainPart("ほかの人", rowsOf(rest, ctx)));
    return out;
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
      const sub = me && p.id !== me.id ? V.kin(P, me.id, p.id, G) : V.ageText(p, ctx.today);
      const b = node(html`
        <button type="button" class="sc-node ${p.id === (me || {}).id || p.id === (sp || {}).id ? "is-me" : ""}" data-id="${p.id}">
          <span>${p.displayName}</span>${sub ? html`<span class="sc-node-sub">${sub}</span>` : ""}</button>
      `);
      b.addEventListener("click", () => personSheet(p.id));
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

  function peopleFace() {
    const P = L().list("people"), H = L().list("households");
    if (!P.length && !H.length) {
      const e = emptyOf(faceOf("people"));
      const b = node(html`<button type="button" class="btn btn-primary sc-start">家族を入れる</button>`);
      b.addEventListener("click", () => setup());
      e.append(b);
      return e;
    }
    const ctx = { P, H, G: KN.social.graph(P), today: KN.util.todayKey() };
    const wrap = node(html`
      <div class="sc-people">
        <div class="sc-tools">
          <label class="field sc-find"><input class="input js-find" type="search" placeholder="さがす" aria-label="人と家をさがす"
                 enterkeyhint="search" autocomplete="off" value="${query}"></label>
          <button type="button" class="btn btn-soft js-add-person">${icon("plus")}<span>人</span></button>
          <button type="button" class="btn btn-soft js-add-house">${icon("plus")}<span>家</span></button>
        </div>
        ${ctx.G.self ? "" : html`<button type="button" class="btn btn-soft sc-start js-setup">家族を入れる</button>`}
        <div class="sc-lens js-lens"></div>
        <div class="js-list"></div>
      </div>
    `);
    const list = wrap.querySelector(".js-list");
    const groups = groupsOf(P);
    const lenses = [{ id: "houses", label: "家ごと" }, ...(ctx.G.self ? [{ id: "tree", label: "家系図" }] : []),
      ...groups.map(([g, n]) => ({ id: "g:" + g, label: g, count: n }))];
    if (!lenses.some((x) => x.id === lens)) lens = "houses";
    const lensHost = wrap.querySelector(".js-lens");
    lensHost.hidden = lenses.length < 2;
    const byLens = () => {
      if (lens === "tree") return [treePart(ctx)];
      if (lens.startsWith("g:")) {
        const g = lens.slice(2);
        return [plainPart(g, rowsOf(P.filter((p) => (p.groups || []).includes(g)).sort(byFamily), ctx))];
      }
      return houseParts(ctx);
    };
    const paint = () => {
      lensHost.classList.toggle("is-off", !!query.trim());
      list.replaceChildren(...(query.trim() ? foundParts(ctx) : byLens()));
    };
    const paintLens = () => KN.ui.chipRow(lensHost, lenses, { activeId: lens, onPick: (id) => {
      if (id === lens) return;
      lens = id;
      KN.motion.fire("select");
      paintLens();
      paint();
    } });
    if (!lensHost.hidden) paintLens();
    wrap.querySelector(".js-find").addEventListener("input", (e) => { query = e.target.value; paint(); });
    wrap.querySelector(".js-add-person").addEventListener("click", () => personSheet(null));
    wrap.querySelector(".js-add-house").addEventListener("click", () => houseSheet(null));
    const st = wrap.querySelector(".js-setup");
    if (st) st.addEventListener("click", () => setup());
    paint();
    return wrap;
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
  function formSheet({ kind, id, title, body, read, first, watch, also }) {
    const was = id ? L().get(kind, id) : null;
    const foot = okFoot();
    let h = null;
    const menu = was ? KN.ui.delMenu(() => { L().remove(kind, id); return () => L().restore(kind, id); }, { sheet: () => h }) : null;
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
          <input class="input js-groups" value="${(d.groups || []).join("、")}" autocomplete="off" enterkeyhint="done"></label>
        <div class="field js-kin-f"><span class="field-label">呼び方</span><ul class="sc-kin js-kin"></ul></div>
        <div class="field"><span class="field-label">つながり</span><ul class="sc-links js-links"></ul>
          <div class="js-kind"></div><div class="js-to" hidden></div></div>
      </div>
    `);
    const $ = (s) => body.querySelector(s);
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
        aliases: words($(".js-alias").value), groups: words($(".js-groups").value), relations: rels };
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
    more.open = HOUSE_MORE.some(([k]) => d[k]);
    pickChips($(".js-region"), KN.social.REGIONS.map((r) => ({ id: r, label: r })), () => region, (v) => { region = v; }, false);
    pickChips($(".js-owner"), OWNERS, () => owner, (v) => { owner = v; }, false);
    const read = () => {
      const name = $(".js-name").value.trim();
      if (!name) { $(".js-name").focus(); return null; }
      const rec = { name, region, owner };
      more.querySelectorAll("[data-k]").forEach((f) => { rec[f.dataset.k] = f.value.trim(); });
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

  /** 贈答の一行：品・相手・行事・金額・日。押すと紙。 */
  function giftRow(g, ctx) {
    const who = (g.personIds || []).map((i) => ctx.nameOf.get(i)).filter(Boolean);
    if (!who.length && g.householdId && ctx.houseOf.get(g.householdId)) who.push(ctx.houseOf.get(g.householdId));
    const tag = [ctx.dir ? "" : dirLabel(g.direction), who.join("・"), g.occasion, yen(g.amount)].filter(Boolean).join("・");
    const when = g.date ? KN.util.formatDay(g.date) : "";
    const li = node(html`
      <li class="sc-row" data-id="${g.id}">
        <button type="button" class="sc-row-hit">
          <span class="sc-row-text">${g.item}${tag ? html`<span class="sc-tag">${tag}</span>` : ""}</span>
          ${when ? html`<span class="sc-row-when">${when}</span>` : ""}
        </button>
      </li>
    `);
    li.querySelector(".sc-row-hit").addEventListener("click", () => giftSheet(g.id));
    return li;
  }

  /* 贈答の面：一覧｜ボード。見方は記録ではない（読み直すと一覧）。 */
  let gmode = "list", gstage = null;
  const stageLabel = (id) => (KN.social.STAGES.find((x) => x.id === id) || { label: "" }).label;

  function giftFace() {
    const G = L().list("gifts"), P = L().list("people"), H = L().list("households");
    if (!G.length) {
      const e = emptyOf(faceOf("gifts"));
      const b = node(html`<button type="button" class="btn btn-primary sc-start">贈答を追加</button>`);
      b.addEventListener("click", () => giftSheet());
      e.append(b);
      return e;
    }
    const wrap = node(html`<div class="sc-gifts"><div class="sc-lens js-mode"></div><div class="js-main"></div></div>`);
    const main = wrap.querySelector(".js-main");
    const paint = () => main.replaceChildren(gmode === "board" ? boardPart(G, P, H) : giftList(G, P, H));
    pickChips(wrap.querySelector(".js-mode"), [{ id: "list", label: "一覧" }, { id: "board", label: "お礼・お返し" }],
      () => gmode, (v) => { gmode = v; paint(); }, false);
    paint();
    return wrap;
  }

  /** 日の字。期限は「◯/◯(曜)まで」。 */
  const untilText = (d) => (d ? KN.util.formatDay(d) + "まで" : "");

  /** お礼・お返しボード：もらったものを段ごとに。スマホは段の札、広い画面は五列。 */
  function boardPart(G, P, H) {
    const V = KN.social;
    const nameOf = new Map(P.map((p) => [p.id, p.displayName]));
    const houseOf = new Map(H.map((h) => [h.id, h.name]));
    const recv = G.filter((g) => g.direction === "received");
    if (!recv.length) return node(html`<p class="sc-none">もらった記録はありません</p>`);
    const by = Object.fromEntries(V.STAGES.map((x) => [x.id, []]));
    recv.forEach((g) => by[V.stageOf(g)].push(g));
    const byDue = (a, b) => String(V.dueOf(a) || "9999").localeCompare(String(V.dueOf(b) || "9999"))
      || String(b.date || "").localeCompare(String(a.date || ""));
    Object.values(by).forEach((a) => a.sort(byDue));
    const cur = () => (gstage && by[gstage] ? gstage : (V.STAGES.find((x) => by[x.id].length) || V.STAGES[0]).id);
    const wrap = node(html`<div class="sc-board-wrap"><div class="sc-board-chips"></div><div class="sc-board"></div></div>`);
    const board = wrap.querySelector(".sc-board");
    for (const st of V.STAGES) {
      const col = node(html`<section class="sc-col" data-stage="${st.id}"><h3 class="sc-col-h">${st.label}<span class="sc-n">${String(by[st.id].length)}</span></h3><ul class="card sc-rows"></ul></section>`);
      const ul = col.querySelector(".sc-rows");
      if (!by[st.id].length) ul.hidden = true;
      for (const g of by[st.id]) {
        const who = (g.personIds || []).map((i) => nameOf.get(i)).filter(Boolean);
        if (!who.length && g.householdId && houseOf.get(g.householdId)) who.push(houseOf.get(g.householdId));
        const f = V.followOf(g, { people: P });
        const hint = st.id === "consider" || st.id === "thanked" ? (f.lo != null ? `目安${yen(f.lo)}${f.hi !== f.lo ? "〜" + yen(f.hi).slice(1) : ""}` : "") : "";
        const due = V.dueOf(g), left = due ? KN.util.daysUntil(due) : null;
        const when = [untilText(due), left != null && left >= 1 && left <= Math.max(...V.NOTICE_DAYS) ? `あと${left}日` : ""].filter(Boolean).join(" ");
        const nx = V.nextStep(g);
        const li = node(html`
          <li class="sc-row" data-id="${g.id}">
            <button type="button" class="sc-row-hit">
              <span class="sc-row-text">${g.item}<span class="sc-tag">${[who.join("・"), g.occasion, hint].filter(Boolean).join("・")}</span></span>
              ${when ? html`<span class="sc-row-when">${when}</span>` : ""}
            </button>
            ${nx ? html`<button type="button" class="btn btn-soft btn-sm sc-step">${nx.label}</button>` : ""}
          </li>
        `);
        li.querySelector(".sc-row-hit").addEventListener("click", () => giftSheet(g.id));
        if (nx) li.querySelector(".sc-step").addEventListener("click", () => {
          const back = undoPatch(g, nx.patch);
          gstage = V.stageOf({ ...g, ...nx.patch });   // 札はその一件についていく
          L().update("gifts", g.id, nx.patch);
          KN.motion.fire("save");
          KN.ui.toast(`${stageLabel(V.stageOf({ ...g, ...nx.patch }))}にしました`, { action: { label: "元に戻す", onClick: () => L().update("gifts", g.id, back) } });
        });
        ul.append(li);
      }
      board.append(col);
    }
    const show = () => board.querySelectorAll(".sc-col").forEach((c) => c.classList.toggle("is-on", c.dataset.stage === cur()));
    const chips = wrap.querySelector(".sc-board-chips");
    const paintChips = () => KN.ui.chipRow(chips, V.STAGES.map((x) => ({ id: x.id, label: x.label, count: by[x.id].length })), {
      activeId: cur(), onPick: (id) => { gstage = id; KN.motion.fire("select"); paintChips(); show(); },
    });
    paintChips();
    show();
    return wrap;
  }

  function giftList(G, P, H) {
    const nameOf = new Map(P.map((p) => [p.id, p.displayName]));
    const houseOf = new Map(H.map((h) => [h.id, h.name]));
    const wrap = node(html`
      <div class="sc-glist">
        <div class="sc-lens js-dir"></div>
        <div class="sc-tools">
          <details class="set-more sc-more sc-filter"><summary>絞り込み</summary></details>
          <button type="button" class="btn btn-soft js-add">${icon("plus")}<span>贈答</span></button>
        </div>
        <section class="sc-part js-list"></section>
      </div>
    `);
    const $ = (q) => wrap.querySelector(q);
    const paintList = () => {
      const list = KN.social.filterGifts(G, gf, P);
      const ul = node(html`<ul class="card sc-rows"></ul>`);
      ul.append(...list.map((g) => giftRow(g, { nameOf, houseOf, dir: gf.dir })));
      $(".js-list").replaceChildren(list.length ? ul : node(html`<p class="sc-none">見つかりませんでした</p>`));
    };
    const used = (f) => [...new Set(G.map(f).flat().filter(Boolean))];
    const homeOf = new Map(P.map((p) => [p.id, p.householdId]));
    const folds = [
      ["person", "人", used((g) => g.personIds || []).filter((i) => nameOf.has(i)).map((i) => ({ id: i, label: nameOf.get(i) }))],
      ["house", "家", used((g) => [g.householdId, ...(g.personIds || []).map((i) => homeOf.get(i))]).filter((i) => houseOf.has(i))
        .map((i) => ({ id: i, label: houseOf.get(i) }))],
      ["occasion", "行事", used((g) => g.occasion).map((o) => ({ id: o, label: o }))],
      ["year", "年", used(KN.social.giftYear).sort((a, b) => b - a).map((y) => ({ id: y, label: y + "年" }))],
      ["nameOn", "名義", KN.social.NAME_ON],
      ["wallet", "財布", KN.social.WALLETS],
    ];
    const more = $(".sc-filter");
    for (const [key, label, items] of folds) {
      if (!items.length) continue;
      const f = node(html`<div class="field is-wrap"><span class="field-label">${label}</span><div></div></div>`);
      pickChips(f.lastElementChild, items, () => gf[key] || null, (v) => { gf[key] = v; paintList(); });
      more.append(f);
    }
    more.open = folds.some(([k]) => gf[k]);
    pickChips($(".js-dir"), KN.social.DIRECTIONS, () => gf.dir || null, (v) => { gf.dir = v; paintList(); });
    $(".js-add").addEventListener("click", () => giftSheet());
    paintList();
    return wrap;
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
            <input class="input js-url" value="${d.url || ""}" inputmode="url" autocomplete="off" enterkeyhint="done"></label>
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
    $(".sc-more").open = !!(d.memo || d.url);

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
        wallet, memo: $(".js-memo").value.trim(), url: $(".js-url").value.trim() };
      if (dir === "received") {
        const due = KN.social.parseDay($(".js-rdue").value, KN.util.todayKey());
        if (!due) { $(".js-rdue").focus(); KN.ui.toast("日を読めませんでした"); return null; }
        const f = KN.social.followOf(rec, { people: P });
        Object.assign(rec, { thanks, thanksDue: f.thanksDue, returnPolicy: rpol || f.returnPolicy,
          returnDue: rpol === "required" ? due.date : null });
      }
      return rec;
    };
    return formSheet({ kind: "gifts", id, title: id ? d.item : "贈答を追加", body, read, first: $(".js-item"), also });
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

  function render() {
    if (!root) return;
    /* 暦は持たない（ノート・archive と同じ。帯の盆を透かす）。 */
    KN.head.putCal("social", null);
    paintTitle();
    paintNav();
    const f = faceOf(face);
    const sheet = node(html`<div class="tl-sheet sc-sheet" data-face="${f.id}"></div>`);
    const part = f.id === "home" ? inboxPart() : f.id === "people" ? peopleFace() : f.id === "gifts" ? giftFace() : null;
    sheet.append(part || emptyOf(f));
    els.body.replaceChildren(sheet);
  }

  KN.screens = KN.screens || {};
  KN.screens.social = { mount, render, dockButton, quick, face: () => face, toFace, FACES, personSheet, houseSheet, giftSheet, setup, family };
})();
