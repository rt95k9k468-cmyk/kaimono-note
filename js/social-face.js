/* social の顔（docs/social/REDESIGN.md 5・6節）：写真か頭文字（家の色で塗る）。写真は画像の入れ物（note-img.js）の id だけを
   人・家・リストの一件の記録 `photo: {id}` に持つ。画像を先に書き、書けてから id を記録へ。写真は見えたときに読む。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node } = KN.util, { box } = KN.keep;
  const I = () => KN.noteImg;
  const L = () => KN.store.social;

  const SIZES = [24, 40, 56, 76, 120];
  /* 家の色（のれんのように、家ごとに一つ）：曜日の刷り色を借りる。わが家は縹、ほかは足した順に 小豆・松葉・金茶・葡萄・御納戸・栗皮。値は data-ink の番号（base.css）。 */
  const MINE = "6", INKS = ["0", "4", "5", "1", "3", "2"];

  const nth = (i) => INKS[i % INKS.length];
  /** 家の色の番号。家が無ければ ""。people・houses を渡さなければ棚から引く。 */
  function colorOf(houseId, people, houses) {
    if (!houseId) return "";
    const self = (people || L().list("people")).find((p) => Array.isArray(p.roles) && p.roles.includes("self")), mine = self && self.householdId;
    if (houseId === mine) return MINE;
    const i = (houses || L().list("households")).filter((h) => h.id !== mine).sort((x, y) => String(x.createdAt || "").localeCompare(String(y.createdAt || ""))).findIndex((h) => h.id === houseId);
    return i < 0 ? "" : nth(i);
  }

  /** 頭文字：名の一字。空白があれば後ろの語の頭（「佐藤 誠」→誠）。空なら「・」。 */
  const initialOf = (x) => [...(String((x && (x.displayName || x.name)) || "").trim().split(/\s+/).pop())][0] || "・";

  /* 種類（REDESIGN-2 2節の1）：知識カードの id の後ろの語から引く。記録に書かない。知らない id は misc。 */
  const KIND = { gift: ["gift", "otoshidama nyugaku-iwai nendomatsu hahanohi chichinohi ochugen keiro oseibo christmas gift-received"],
    letter: ["envelope-simple", "kanchu shochu zansho mochu nengajo"],
    kid: ["sprout", "hinamatsuri tango shinnendo hoikusho hatsutanjo vaccine-1y daredemo kenshin-18m kenshin-3y kenshin-5y shichigosan kodomo-nisa randoseru shugakuji enrollment hatsuzekku-hina hatsuzekku-tango jusanmairi juken hakama pregnancy-bunben pregnancy-obi pregnancy-rsv pregnancy-leave"],
    meet: ["map-pin", "higan-haru higan-aki kisei-bon kisei-nenmatsu keep-in-touch stay"],
    cele: ["heart", "birthday seijin hatachi choju wedding parents-25 parents-50 memorial hatsubon birth marriage death hospital moving"],
    misc: ["calendar", "setsubun tanaoroshi parent-65 parent-70 parent-75 hatachi-nenkin yakudoshi furusato"] };
  const BY = {};
  for (const [k, [, ids]] of Object.entries(KIND)) for (const id of ids.split(" ")) BY[id] = k;
  /** 種類：gift・letter・kid・meet・cele・misc。s は予定（cardId・giftId）か cardId。 */
  const kind = (s) => (s && s.giftId ? "gift" : /^kid\./.test((s && s.cardId) || s || "") ? "kid" : BY[String((s && s.cardId) || s || "").split(".").pop()] || "misc");
  /* social の物・行い・行事の絵は影絵（js/icons-todo.js と品物の絵）。線の絵（icon）は押す口だけに使う。
     FILL … 線の絵の名 → 影絵の名。PICS … 行事のカード（id の終わり）→ 影絵の名か、todo の絵を引く言葉。 */
  const FILL = { gift: "giftBox", "hand-gift": "handHeart", "users-three": "people", "map-pin": "mapPin", "envelope-simple": "envelopeLetter", sprout: "backpack", calendar: "calendarCheck", chat: "chatReply", check: "checklist", list: "memoNote",
    notes: "memoNote", phone: "phoneRing", quote: "chatReply", tray: "inboxTray", clock: "alarmClock", lock: "key", thought: "meeting", trend: "wallet", numbers: "tag", steps: "photoStack", sparkles: "robot", route: "question", download: "doc", "user-plus": "person",
    drink: "mug", meal: "mealOut", snack: "shopBag", sun: "park" }, PICS = {};
  for (const [w, ids] of Object.entries({ coins: "otoshidama", 豆まき: "setsubun", 団子: "hinamatsuri hatsuzekku-hina", 魚: "tango hatsuzekku-tango", backpack: "nyugaku-iwai shinnendo randoseru shugakuji enrollment", pray: "higan-haru higan-aki yakudoshi jusanmairi pregnancy-obi",
    handHeart: "nendomatsu gift-received stay", 花束: "hahanohi keiro", ネクタイ: "chichinohi", すいか: "ochugen", みかん: "oseibo", suitcase: "kisei-bon kisei-nenmatsu", school: "hoikusho daredemo", クリスマス: "christmas", tidyBox: "tanaoroshi", 誕生日: "birthday hatsutanjo",
    syringe: "vaccine-1y pregnancy-rsv", hospital: "kenshin-18m kenshin-3y kenshin-5y hospital pregnancy-bunben", 千歳飴: "shichigosan", chart: "kodomo-nisa", 花火: "seijin hatachi", doc: "hatachi-nenkin parent-65 parent-70 parent-75", medal: "choju", 赤ちゃん: "birth pregnancy-leave pregnancy",
    ring: "marriage wedding parents-25 parents-50", lotus: "death memorial hatsubon", home: "moving", phoneRing: "keep-in-touch", study: "juken", gradCap: "hakama", bill: "furusato" })) for (const id of ids.split(" ")) PICS[id] = w;
  /** 影絵一つ（svg）。x は影絵の名・線の絵の名・言葉・svg そのもの。当たらなければ線の絵。 */
  const pic = (x) => { const n = FILL[x] || x, s = x[0] === "<" ? x : KN.iconsTodo.byKey(`do-${n}`) || KN.screens.todo.artOf(n); return s ? KN.util.raw(String(s)) : KN.util.icon(x); };
  /** 行事の絵の名（予定か cardId）。 */
  const picOf = (s) => (s && s.giftId ? "handHeart" : PICS[String((s && s.cardId) || s || "").split(".").pop()] || KIND[kind(s)][0]);
  /** 種類の絵（34・40・60）。x を渡せば種類の絵の代わりに（pic）。pedOf は行事そのものの絵で。 */
  const ped = (k, size, x) => node(html`<span class="sc-ped" data-k="${k}" data-size="${String(size || 40)}" aria-hidden="true">${pic(x || (KIND[k] || KIND.misc)[0])}</span>`);
  const pedOf = (s, size) => ped(kind(s), size, picOf(s));

  let io = null;
  const seen = () => io || (io = new IntersectionObserver((list) => list.forEach((e) => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    fill(e.target);
  }), { rootMargin: "200px 0px" }));

  function put(el, v) {
    if (!v) return;
    const im = new Image();
    im.alt = "";
    im.decoding = "async";
    im.src = v.url;
    el.replaceChildren(im);
    el.classList.add("has-photo");
  }
  function fill(el) {
    if (I()) I().look(el.dataset.photo).then((v) => put(el, v));
  }

  /** 人か家の記録の、家の色の番号。家に入っていない人は、つながる組の色（social-who.js の inkAt）。無ければ ""（灰）。 */
  const inkOf = (x, o) => { const h = x && (String(x.id || "").startsWith("lh") ? x.id : x.householdId); return h ? colorOf(h, o.people, o.houses) : x && x.id ? KN.socialWho.inkAt(x.id) : ""; };
  /** 顔。x は人か家の記録、size は 24・40・56・76・120（近いものへ）。opts.houses・opts.people は並べるときに一度引いて渡す。 */
  function face(x, size, opts) {
    const o = opts || {};
    const s = SIZES.reduce((a, b) => (Math.abs(b - size) < Math.abs(a - size) ? b : a), 40);
    const c = inkOf(x, o);
    const el = node(html`<span class="sc-face" data-size="${s}" aria-hidden="true"><b>${initialOf(x && maskLabel(x.id) ? { name: maskLabel(x.id) } : x)}</b></span>`);
    if (c) el.dataset.ink = c;
    const id = photoId(x);
    return id ? load(el, id) : el;
  }
  /** 見せてよい写真の id（無ければ ""）。設定 hidePhotos：写真を読まず頭文字か絵のまま（記録・画像は触らない。reconcile に足さず読むところで既定＝出す）。 */
  function photoId(x) {
    const id = x && x.photo && x.photo.id;
    return typeof id === "string" && I() && !(L() && L().settings().hidePhotos === true) ? id : "";
  }
  function load(el, id) {
    el.dataset.photo = id;
    const v = I().known(id);
    if (v) put(el, v); else if ("IntersectionObserver" in window) seen().observe(el); else fill(el);
    return el;
  }

  /** リストの一件の絵（svg。無ければ ""）：内容 → メモの品物の言葉 → リストの名前。メモの「こと」の絵（do-）は引かない——「月曜休み」で暦、「現金」で財布になる。 */
  const artKept = new Map();
  function itemArt(x) {
    const key = [x.text, x.memo, x.list].join("\u0001");
    if (!artKept.has(key)) {
      const goods = String(x.memo || "").split(/[。、\n]/).filter((s) => { const k = KN.iconsTodo.findKey(s); return k && !k.startsWith("do-"); });
      artKept.set(key, [x.text, ...goods, x.list].reduce((art, s) => art || (s && KN.screens.todo.artOf(s)) || "", ""));
    }
    return artKept.get(key);
  }
  /** リストの一件の左：選んだ写真、無ければ絵、どちらも無ければ丸。 */
  function itemLead(x) {
    const id = photoId(x);
    return id ? load(node(html`<span class="sc-face" data-size="40" aria-hidden="true"></span>`), id) : ped("misc", 40, itemArt(x) || '<i class="todo-dot"></i>');
  }
  const hasLead = (x) => !!(photoId(x) || itemArt(x));

  /** 何人もの顔を一つの升に：二人は左右、三人からは田の字（五人からは四つめに「+n」）。一人なら顔、居なければ null。 */
  function faces(ps, size, opts) {
    if (ps.length < 2) return ps.length ? face(ps[0], size, opts) : null;
    const el = node(html`<span class="sc-mix" data-n="${String(Math.min(4, ps.length))}" aria-hidden="true"></span>`);
    el.append(...ps.slice(0, ps.length > 4 ? 3 : 4).map((p) => face(p, 24, opts)), ...(ps.length > 4 ? [node(html`<span class="sc-face"><b>+${String(ps.length - 3)}</b></span>`)] : []));
    return el;
  }

  /** 写真を付ける：縮めて画像を書き（失敗なら記録はそのまま・断る）、書けてから記録に id。kind は people・households・lists。 */
  async function setPhoto(kind, id, file) {
    const pid = await I().addSquare(file);
    return L().update(kind, id, { photo: { id: pid } });
  }
  /** 写真を外す（画像は掃除が30日後に）。 */
  const clearPhoto = (kind, id) => L().update(kind, id, { photo: null });

  /* ---- 部品（REDESIGN 5節）：日付の塊・状態の丸薬・行。CSS は .sc-dblock・.sc-pill・.sc-row ---- */

  /** 日付の塊：「1/25」と、その下に曜。月と日は同じ大きさ（日だけ大きいと、来月の日を今月と読む）。左の列に立つ。 */
  function dblock(date) {
    const w = new Date(date + "T00:00:00Z").getUTCDay();
    return node(html`<span class="sc-dblock" data-date="${date}" data-ink="${String(KN.util.inkOf(date))}"><b>${`${+date.slice(5, 7)}/${+date.slice(8)}`}</b><span><i data-w="${String(w)}">${"日月火水木金土"[w]}</i></span></span>`);
  }
  /** 「今日／明日／◯日後」（14日以内）。日付の塊の、曜の下に立つ（「あと10日」は列からはみ出して隣の字に触れる）。 */
  function leftOf(date, today) {
    const n = Math.round((new Date(date + "T00:00:00Z") - new Date(today + "T00:00:00Z")) / 864e5);
    return n < 0 || n > 14 ? null : node(html`<span class="sc-left${n < 2 ? " is-near" : ""}">${n === 0 ? "今日" : n === 1 ? "明日" : `${n}日後`}</span>`);
  }

  /** 月の塊（日の分からない予定・将来）：月の数字・（年が今と違えば年）。 */
  const mblock = (date, today) => node(html`<span class="sc-dblock" data-date="${date}"><b>${String(+date.slice(5, 7))}<small>月</small></b>${date.slice(0, 4) !== today.slice(0, 4) ? html`<span>${`${+date.slice(0, 4)}年`}</span>` : ""}</span>`);

  /** 日ごとの塊（REDESIGN-2 5節）：同じ日の行は一つの日付の塊に重ねる。list は [日, li] の並び。card の ul を返す。
      左の列は日だけ（日付・曜・◯日後）。顔と種類の絵は右の端へ（右は一つだけ：額・顔・済ませる丸があれば出さない）。低い行（is-low）だけの日は、日付も一行に。 */
  function days(list, today) {
    const ul = box(node(html`<ul class="card sc-rows sc-days"></ul>`)), by = new Map();
    for (const [d, li] of list) {
      if (!by.has(d)) { ul.append(by.set(d, box(node(html`<li class="sc-dayg" data-date="${d}"><ul class="sc-dayg-rows"></ul></li>`))).get(d)); box(by.get(d).lastChild); }
      const hit = li.querySelector(".sc-row-hit"), lead = hit && hit.firstElementChild, end = hit && hit.lastElementChild;
      if (lead && lead.matches(".sc-ped, .sc-face, .sc-mix")) {
        lead.remove();
        if (end.matches(".sc-chev")) end.replaceWith(lead); else if (!end.matches(".sc-face, .sc-mix, .sc-end") && !li.querySelector(":scope > .check")) hit.append(lead);
      }
      by.get(d).lastChild.append(li);
    }
    for (const [d, g] of by) { const b = dblock(d), low = [...g.lastChild.children].every((li) => li.matches(".is-low")), left = !low && leftOf(d, today); if (left) b.append(left); b.classList.toggle("is-low", low); g.prepend(b); }
    return ul;
  }

  /** 月か年の見出し：「12月 今月」「2027年1月 来月」「2025年 去年」（key は 2027-01 か 2025。月は、今年でないときと、前の見出し prev から年が替わったときだけ年も言う）。 */
  function head(key, today, prev) {
    const [y, m] = key.split("-"), n = m ? (+y - +today.slice(0, 4)) * 12 + +m - +today.slice(5, 7) : +y - +today.slice(0, 4);
    const rel = (m ? { "-1": "先月", 0: "今月", 1: "来月", 2: "再来月" } : { "-1": "去年", 0: "今年", 1: "来年" })[n];
    return node(html`<h3 class="sc-wk-h is-year" data-ym="${key}"><span>${KN.util.figured(`${m && y === today.slice(0, 4) && (!prev || prev.slice(0, 4) === y) ? "" : `${+y}年`}${m ? `${+m}月` : ""}`)}</span>${rel ? html`<em class="sc-rel">${rel}</em>` : ""}</h3>`);
  }
  const groups = (list, n) => { const by = new Map(); for (const x of list) { const k = x[0].slice(0, n); by.set(k, [...(by.get(k) || []), x]); } return [...by]; };
  /** 見出しとその行で一つの箱（見出しは、この中だけで上に留まる）。 */
  const sect = (k, h, ul) => { const s = box(node(html`<section class="sc-mon" data-key="${k}"></section>`)); s.append(h, ul); return s; };
  const plain = (list) => { const ul = box(node(html`<ul class="card sc-rows"></ul>`)); ul.append(...list.map((x) => x[1])); return ul; };
  /** 月の見出しで分けた日ごとの塊（これから）。list は days() と同じ。 */
  function months(list, today) {
    const w = box(node(html`<div class="sc-months"></div>`));
    for (const [k, xs] of groups(list, 7)) w.append(sect(k, head(k, today), days(xs, today)));
    return w;
  }

  /** 期限の色（朱は要ることだけ）：14日以内か過ぎたら due、先なら none。 */
  const near = (date, today) => (date && (new Date(date + "T00:00:00Z") - new Date(today + "T00:00:00Z")) / 864e5 <= 14 ? "due" : "none");

  /** 状態の丸薬。tone：due（要ること＝朱）・done（済）・none（灰）。 */
  const pill = (text, tone) => node(html`<span class="sc-pill" data-t="${tone || "none"}">${text}</span>`);

  /** 年をまたぐ日ごとの塊：今年でない日があれば年の見出しで分けて days()。日の無い行は終わりに一枚で。list は [日, li]（並べた順のまま）。
      flat は塊にしない（記録の行は日を右の端に自分で言う）。ahead は先の予定：期限の過ぎたもの（並びの頭）は「去年」の下でなく、見出しなしでいちばん上に。 */
  function years(list, today, flat, ahead) {
    const w = box(node(html`<div class="sc-years"></div>`)), ok = ([d]) => /^\d{4}-\d\d-\d\d$/.test(d || ""), on = list.filter(ok), late = ahead ? on.filter(([d]) => d < today) : [],
      ys = groups(on.slice(late.length), 4), solo = ys.length < 2 && (!ys.length || ys[0][0] === today.slice(0, 4)), put = (xs) => (flat ? plain(xs) : days(xs, today));
    if (solo) { if (on.length) w.append(put(on)); } else { if (late.length) w.append(put(late)); for (const [y, xs] of ys) w.append(sect(y, head(y, today), put(xs))); }
    const rest = list.filter((x) => !ok(x));
    if (rest.length) w.append(plain(rest));
    return w;
  }

  /** 記録の行の右の端：額と、その下に日（「12/25 金」）。どちらも無ければ null。 */
  function side(amt, date) {
    if (!amt && !date) return null;
    return node(html`<span class="sc-side">${amt ? html`<span class="sc-end">${amt}</span>` : ""}${date ? html`<span class="sc-when">${`${+date.slice(5, 7)}/${+date.slice(8)}`}<i>${"日月火水木金土"[new Date(date + "T00:00:00Z").getUTCDay()]}</i></span>` : ""}</span>`);
  }

  /** 行（AUDIT A2「行の文法」）：左（顔・絵か日付の塊）・題と副・右に一つだけ（金額か「›」か渡した物。end: false で何も出さない）。
      丸薬（pill：節か [字, 色]、その並び）は右に置かず副の行へ（右に積むと 390px・特大の字で題が割れる）。go を渡すと押せる（無ければ div）。li を返す。 */
  const bits = (s) => (typeof s === "string" && s.includes("・") ? s.split("・").map((x, i) => html`<span class="sc-bit">${i ? html`<i>・</i>` : ""}${x}</span>`) : s);   // 折り返すなら「・」の前で（名や場所の途中で割らない。行の頭に来た「・」は css が切り落とす）
  function row({ lead, title, sub, pill: pl, end, go, cls, attrs }) {
    const li = node(html`<li class="sc-row ${cls || ""}"><button type="button" class="sc-row-hit"><span class="sc-row-main"><span class="sc-row-text">${title}</span>${sub ? html`<span class="sc-tag">${bits(sub)}</span>` : ""}</span></button></li>`);
    let hit = li.firstChild;
    if (!go) { const d = document.createElement("div"); d.className = hit.className; d.append(...hit.childNodes); hit.replaceWith(d); hit = d; }
    if (pl) { li.classList.add("has-pill"); hit.firstChild.append(...(Array.isArray(pl) && typeof pl[0] !== "string" ? pl : [pl]).filter(Boolean).map((x) => (x.nodeType ? x : pill(...x)))); }
    if (lead) hit.prepend(lead); else li.classList.add("is-bare");   // 左の列が空でも、言葉は x=72 から
    if (end) hit.append(typeof end === "string" ? node(html`<span class="sc-end ${/\d/.test(end) ? "" : "is-word"}">${end}</span>`) : end);
    else if (go && end !== false) hit.append(node(html`<span class="sc-chev">${KN.util.icon("chevron")}</span>`));
    for (const [k, v] of Object.entries(attrs || {})) li.dataset[k] = v;
    if (go) hit.addEventListener("click", go);
    return li;
  }

  /** 済ませる丸（やることの丸と同じ .check）を行の右に。印を付け、丸が満ちてから done()（ホームのすること）。 */
  /** 丸の長押し＝「今回は不要」（−）。手つきは やることの丸と同じ（screen-todo の onHold）。決めた同じ指の click は捨てる。 */
  function holdDrop(b, key, drop) {
    const T = KN.screens.todo;
    T.onHold(b, key, () => {
      if (b.getAttribute("aria-checked") === "true") return false;
      b.setAttribute("aria-checked", "true"); b.querySelector("svg").outerHTML = KN.icons.svg("minus");
      KN.motion.fire("warn", b); setTimeout(drop, KN.motion.ms("--m-check"));
    });
    b.addEventListener("click", (e) => { if (T.held(key)) e.stopImmediatePropagation(); }, true);
  }

  function dot(li, name, done, drop) {
    const b = node(html`<button type="button" class="check" role="checkbox" aria-checked="false" aria-label="${name}を完了にする">${KN.util.icon("check")}</button>`);
    if (drop) holdDrop(b, `social:${name}`, drop);
    b.addEventListener("click", () => { if (b.getAttribute("aria-checked") === "true") return;
      b.setAttribute("aria-checked", "true"); KN.motion.fire("check"); setTimeout(done, KN.motion.ms("--m-check")); });
    li.append(b);
    return li;
  }

  /* ---- 続柄で出す（設定 maskNames。スクショ用）：画面に出た名前の字だけを続柄（娘・長女・夫・実家・娘の友だち）に
     差し替える（daily の social 札・週月の印も）。記録・入力欄・contenteditable は触らない。reconcile に足さず読むところで既定＝名前のまま。 ---- */
  const maskOn = () => !!(L() && L().settings().maskNames === true);
  const ORD = ["長", "次", "三", "四", "五", "六"];
  const SCOPE = "#screen-social, .sd-card, .tl-row.is-social, .wk-ev.is-social, .sheet, .toast", SKIP = "input, textarea, select, [contenteditable], script, style";
  let mt = null, mo = null;
  function maskTable() {
    if (mt) return mt;
    const live = (a) => (a || []).filter((x) => x && !x.deletedAt), has = (p, r) => Array.isArray(p.roles) && p.roles.includes(r);
    const P = live(L().list("people")), H = live(L().list("households")), G = KN.social.graph(P), self = G.self;
    const lab = new Map(), hlab = new Map(), first = [], circ = [], guard = [];
    const born = (a, b) => String(a.birthDate || "9").localeCompare(String(b.birthDate || "9")) || String(a.id).localeCompare(String(b.id));
    /* 同じ呼び方が二人なら：娘・息子は長女・次男…、ほかは A・B（生まれた順）。 */
    const settle = (list, out) => {
      const by = new Map();
      for (const [x, base] of list) { if (!by.has(base)) by.set(base, []); by.get(base).push(x); }
      for (const [base, xs] of by) xs.sort(born).forEach((x, i) => out.set(x.id, xs.length === 1 ? base
        : base === "娘" && i < ORD.length ? `${ORD[i]}女` : base === "息子" && i < ORD.length ? `${ORD[i]}男` : `${base}${String.fromCharCode(65 + (i % 26))}`));
    };
    for (const p of P) {
      const t = has(p, "self") ? "自分" : self ? KN.social.kin(P, self.id, p.id, G) : "";
      const c = !t && (Array.isArray(p.circles) ? p.circles : []).find((x) => x && x.childId);
      if (t || !c) first.push([p, t || "友人"]); else (c.kind === "guardian" ? guard : circ).push([p, c]);
    }
    settle(first, lab);
    settle(circ.map(([p, c]) => [p, `${lab.get(c.childId) || "子"}の${c.kind === "teacher" ? "先生" : "友だち"}`]), lab);
    settle(guard.map(([p, c]) => [p, c.of && lab.get(c.of) ? `${lab.get(c.of)}の親` : `${lab.get(c.childId) || "子"}の友だちの親`]), lab);
    settle(H.map((h) => {
      const mem = P.filter((p) => p.householdId === h.id).sort(born), l = mem.length ? lab.get(mem[0].id) : "";
      return [h, mem.some((p) => has(p, "self") || has(p, "spouse")) ? "わが家" : /^(父|母|親)$/.test(l) ? "実家"
        : /^(義父|義母|義理の親)$/.test(l) ? "義実家" : l ? `${l}の家` : "家"];
    }), hlab);
    const hide = KN.social.hider([...P.map((p) => [[p.displayName, p.kana, ...(p.aliases || [])], lab.get(p.id)]),
      ...H.map((h) => [[h.name, String(h.name || "").replace(/家$/, "")], hlab.get(h.id)])]);
    return (mt = { lab, hlab, hide });
  }
  const masked = (t) => maskTable().hide(t);
  /** 組む元で伏せる（一字ずつ分けて描く縦の帯は、下の見張りが名を見つけられない）。 */
  const maskText = (t) => (maskOn() ? masked(t) : t);
  /** 続柄の呼び方（人か家の id。仮名でなければ ""）。 */
  const maskLabel = (id) => (maskOn() ? maskTable().lab.get(id) || maskTable().hlab.get(id) || "" : "");
  function scrub(n) {
    const el = n.nodeType === 3 ? n.parentElement : n;
    if (!el || el.nodeType !== 1 || el.closest(SKIP)) return;
    const fix = (t) => { const v = masked(t.nodeValue); if (v !== t.nodeValue) t.nodeValue = v; };
    if (n.nodeType === 3) { fix(n); return; }
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) if (!t.parentElement.closest(SKIP)) fix(t);
    for (const a of [el, ...el.querySelectorAll("[aria-label]")]) {
      const v = a.getAttribute("aria-label"); if (v) { const m = masked(v); if (m !== v) a.setAttribute("aria-label", m); } }
  }
  /* 字が書き換わるたびに見張る（紙・知らせも）。外したら social を組み直して名前に戻す。 */
  function maskSync() {
    mt = null;
    const on = maskOn();
    if (on && !mo && document.body) {
      mo = new MutationObserver((ms) => { for (const m of ms) {
        if (m.type === "characterData") { if (m.target.parentElement && m.target.parentElement.closest(SCOPE)) scrub(m.target); continue; }
        for (const a of m.addedNodes) { const e = a.nodeType === 3 ? a.parentElement : a;
          if (e && e.closest && e.closest(SCOPE)) scrub(a); else if (a.nodeType === 1) a.querySelectorAll(SCOPE).forEach(scrub); } } });
      mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    } else if (!on && mo) {
      mo.disconnect(); mo = null;
      const S = KN.screens && KN.screens.social;
      if (S && S.render && document.querySelector("#screen-social .js-body")) S.render();
    }
    if (on) document.querySelectorAll(SCOPE).forEach(scrub);
  }
  if (KN.store && KN.store.subscribe) KN.store.subscribe(maskSync);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", maskSync); else maskSync();

  KN.socialFace = { SIZES, KIND, MINE, nth, colorOf, inkOf, initialOf, kind, pic, picOf, ped, pedOf, near, face, faces, itemLead, hasLead, setPhoto, clearPhoto, dblock, mblock, days, years, months, head, side, bits, pill, row, dot, holdDrop, maskLabel, maskText, maskSync };
})();
