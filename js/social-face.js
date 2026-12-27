/* social の顔（docs/social/REDESIGN.md 5・6節）：写真か頭文字（家の色の淡い地）。写真は画像の入れ物（note-img.js）の id だけを
   人・家の記録 `photo: {id}` に持つ。画像を先に書き、書けてから id を記録へ。写真は見えたときに読む。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node } = KN.util;
  const I = () => KN.noteImg;
  const L = () => KN.store.social;

  /* 家の色：わが家（自分の家）は朱、ほかは家の並びの順に。わが家の人は一人ずつ（REDESIGN-2 2節の3）：
     自分＝朱・配偶者＝藤・ほか（子）は生まれた順に 若竹→山吹→柿→藍。 */
  const COLORS = ["primary", "ai", "take", "yamabuki", "fuji", "kaki"];
  const MINE = ["primary", "fuji", "take", "yamabuki", "kaki", "ai"];
  const SIZES = [24, 40, 56, 76, 120];
  const rank = (p) => (p.roles || []).includes("self") ? 0 : (p.roles || []).includes("spouse") ? 1 : 2;

  /** 色の名（COLORS のどれか）。家の無い人は ""（灰）。houses を渡さなければ棚から引く。x（人）を渡せば、わが家は一人ずつ。 */
  function colorOf(houseId, people, houses, x) {
    if (!houseId) return "";
    houses = houses || L().list("households");
    people = people || L().list("people");
    const self = people.find((p) => Array.isArray(p.roles) && p.roles.includes("self"));
    const mine = self && self.householdId;
    if (houseId === mine) {
      if (!x || x.householdId !== mine) return COLORS[0];
      const fam = people.filter((p) => p.householdId === mine && !p.deletedAt)
        .sort((a, b) => rank(a) - rank(b) || String(a.birthDate || "9").localeCompare(String(b.birthDate || "9")));
      return MINE[Math.max(0, fam.findIndex((p) => p.id === x.id)) % MINE.length];
    }
    const rest = houses.filter((h) => h.id !== mine);
    const i = rest.findIndex((h) => h.id === houseId);
    return i < 0 ? "" : COLORS[1 + (i % (COLORS.length - 1))];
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
  /** 種類の絵（34・40・60）。ico を渡せば種類の絵の代わりに（"<" で始まれば絵そのもの）。 */
  const ped = (k, size, ico) => node(html`<span class="sc-ped" data-k="${k}" data-size="${String(size || 40)}" aria-hidden="true">${ico && ico[0] === "<" ? KN.util.raw(ico) : KN.util.icon(ico || (KIND[k] || KIND.misc)[0])}</span>`);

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

  /** 顔。x は人か家の記録、size は 24・40・56・76・120（近いものへ）。opts.houses・opts.people は並べるときに一度引いて渡す。 */
  function face(x, size, opts) {
    const o = opts || {};
    const s = SIZES.reduce((a, b) => (Math.abs(b - size) < Math.abs(a - size) ? b : a), 40);
    const hid = x && (x.householdId !== undefined ? x.householdId : String(x.id || "").startsWith("lh") ? x.id : null);
    const c = colorOf(hid, o.people, o.houses, x);
    const el = node(html`<span class="sc-face" data-size="${s}" data-c="${c}" aria-hidden="true"><b>${initialOf(x && maskLabel(x.id) ? { name: maskLabel(x.id) } : x)}</b></span>`);
    const id = x && x.photo && x.photo.id;
    /* 設定 hidePhotos：写真を読まず頭文字のまま（記録・画像は触らない。reconcile に足さず読むところで既定＝出す）。 */
    const hide = L() && L().settings().hidePhotos === true;
    if (typeof id === "string" && I() && !hide) {
      el.dataset.photo = id;
      const v = I().known(id);
      if (v) put(el, v); else if ("IntersectionObserver" in window) seen().observe(el); else fill(el);
    }
    return el;
  }

  /** 写真を付ける：縮めて画像を書き（失敗なら記録はそのまま・断る）、書けてから記録に id。kind は people か households。 */
  async function setPhoto(kind, id, file) {
    const pid = await I().addSquare(file);
    return L().update(kind, id, { photo: { id: pid } });
  }
  /** 写真を外す（画像は掃除が30日後に）。 */
  const clearPhoto = (kind, id) => L().update(kind, id, { photo: null });

  /* ---- 部品（REDESIGN 5節）：日付の塊・状態の丸薬・行。CSS は .sc-dblock・.sc-pill・.sc-row ---- */

  /** 日付の塊：日の数字と、その下に月と曜。左の列に立つ。inMonth は月の見出しの下（月は言わない）。 */
  function dblock(date, today, inMonth) {
    const t = new Date(date + "T00:00:00Z"), w = t.getUTCDay();
    return node(html`<span class="sc-dblock" data-date="${date}" data-ink="${String(KN.util.inkOf(date))}"><b>${String(t.getUTCDate())}</b><span>${inMonth ? "" : `${t.getUTCMonth() + 1}月 `}<i data-w="${String(w)}">${"日月火水木金土"[w]}</i></span></span>`);
  }
  /** 「今日／明日／あと◯日」（14日以内）。一行目の題の下に立つ。 */
  function leftOf(date, today) {
    const n = Math.round((new Date(date + "T00:00:00Z") - new Date(today + "T00:00:00Z")) / 864e5);
    return n < 0 || n > 14 ? null : node(html`<span class="sc-left${n < 2 ? " is-near" : ""}">${n === 0 ? "今日" : n === 1 ? "明日" : `あと${n}日`}</span>`);
  }

  /** 月の塊（日の分からない予定・将来）：月の数字・（年が今と違えば年）。 */
  const mblock = (date, today) => node(html`<span class="sc-dblock" data-date="${date}"><b>${String(+date.slice(5, 7))}<small>月</small></b>${date.slice(0, 4) !== today.slice(0, 4) ? html`<span>${`${+date.slice(0, 4)}年`}</span>` : ""}</span>`);

  /** 日ごとの塊（REDESIGN-2 5節）：同じ日の行は一つの日付の塊に重ねる。list は [日, li] の並び。card の ul を返す。
      左の列は日だけ。顔と種類の絵は右の端へ（右は一つだけ：額・顔・済ませる丸があれば出さない）。 */
  function days(list, today, inMonth) {
    const ul = node(html`<ul class="card sc-rows sc-days"></ul>`), by = new Map();
    for (const [d, li] of list) {
      if (!by.has(d)) ul.append(by.set(d, node(html`<li class="sc-dayg" data-date="${d}"><ul class="sc-dayg-rows"></ul></li>`)).get(d));
      const hit = li.querySelector(".sc-row-hit"), lead = hit && hit.firstElementChild, end = hit && hit.lastElementChild;
      if (lead && lead.matches(".sc-ped, .sc-face")) {
        lead.remove();
        if (end.matches(".sc-chev")) end.replaceWith(lead); else if (!end.matches(".sc-face, .sc-end") && !li.querySelector(":scope > .check")) hit.append(lead);
      }
      by.get(d).lastChild.append(li);
    }
    for (const [d, g] of by) {
      const left = leftOf(d, today), main = left && g.querySelector(".sc-row-main");
      if (main) { main.append(left); main.closest(".sc-row").classList.add("has-pill"); }
      g.prepend(dblock(d, today, inMonth));
    }
    return ul;
  }

  /** 期限の色（朱は要ることだけ）：14日以内か過ぎたら due、先なら none。 */
  const near = (date, today) => (date && (new Date(date + "T00:00:00Z") - new Date(today + "T00:00:00Z")) / 864e5 <= 14 ? "due" : "none");

  /** 状態の丸薬。tone：due（要ること＝朱）・done（済）・none（灰）。 */
  const pill = (text, tone) => node(html`<span class="sc-pill" data-t="${tone || "none"}">${text}</span>`);

  /** 年をまたぐ日ごとの塊：今年でない日があれば年の見出し（「2025年」）で分けて days()。日の無い行は終わりに一枚で。list は [日, li]（並べた順のまま）。 */
  function years(list, today) {
    const w = node(html`<div class="sc-years"></div>`), ok = (d) => /^\d{4}-\d\d-\d\d$/.test(d || ""), dated = list.filter(([d]) => ok(d));
    const ys = [...new Set(dated.map(([d]) => d.slice(0, 4)))], solo = ys.length < 2 && (!ys.length || ys[0] === today.slice(0, 4));
    for (const y of ys) w.append(...(solo ? [] : [node(html`<h3 class="sc-wk-h is-year">${KN.util.figure(y, "年")}</h3>`)]), days(dated.filter(([d]) => d.slice(0, 4) === y), today));
    const rest = list.filter(([d]) => !ok(d));
    if (rest.length) { const ul = node(html`<ul class="card sc-rows"></ul>`); ul.append(...rest.map((x) => x[1])); w.append(ul); }
    return w;
  }

  /** 行（AUDIT A2「行の文法」）：左（顔・絵か日付の塊）・題と副・右に一つだけ（金額か「›」か渡した物。end: false で何も出さない）。
      丸薬（pill：節か [字, 色]、その並び）は右に置かず副の行へ（右に積むと 390px・特大の字で題が割れる）。go を渡すと押せる（無ければ div）。li を返す。 */
  function row({ lead, title, sub, pill: pl, end, go, cls, attrs }) {
    const li = node(html`<li class="sc-row ${cls || ""}"><button type="button" class="sc-row-hit"><span class="sc-row-main"><span class="sc-row-text">${title}</span>${sub ? html`<span class="sc-tag">${sub}</span>` : ""}</span></button></li>`);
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

  KN.socialFace = { COLORS, MINE, SIZES, KIND, colorOf, initialOf, kind, ped, near, face, setPhoto, clearPhoto, dblock, mblock, days, years, pill, row, dot, holdDrop, maskLabel, maskText, maskSync };
})();
