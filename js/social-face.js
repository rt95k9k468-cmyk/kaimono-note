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
    kid: ["sprout", "hinamatsuri tango shinnendo hoikusho hatsutanjo vaccine-1y daredemo kenshin-18m kenshin-3y shichigosan kodomo-nisa randoseru shugakuji enrollment"],
    meet: ["map-pin", "higan-haru higan-aki kisei-bon kisei-nenmatsu keep-in-touch stay"],
    cele: ["heart", "birthday seijin choju wedding memorial birth marriage death hospital moving"],
    misc: ["calendar", "setsubun tanaoroshi parent-65 parent-75"] };
  const BY = {};
  for (const [k, [, ids]] of Object.entries(KIND)) for (const id of ids.split(" ")) BY[id] = k;
  /** 種類：gift・letter・kid・meet・cele・misc。s は予定（cardId・giftId）か cardId。 */
  const kind = (s) => (s && s.giftId ? "gift" : BY[String((s && s.cardId) || s || "").split(".").pop()] || "misc");
  /** 色の台（34・40・60）。ico を渡せば種類の絵の代わりに。 */
  const ped = (k, size, ico) => node(html`<span class="sc-ped" data-k="${k}" data-size="${String(size || 40)}" aria-hidden="true">${KN.util.icon(ico || (KIND[k] || KIND.misc)[0])}</span>`);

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
    const el = node(html`<span class="sc-face" data-size="${s}" data-c="${c}" aria-hidden="true"><b>${initialOf(x)}</b></span>`);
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

  /** 日付の塊：（月が今と違えば月）・日・曜・「今日／明日／あと◯日」（14日以内）。 */
  function dblock(date, today) {
    const t = new Date(date + "T00:00:00Z"), n = Math.round((t - new Date(today + "T00:00:00Z")) / 864e5);
    const left = n === 0 ? "今日" : n === 1 ? "明日" : n > 1 && n <= 14 ? `あと${n}日` : "";
    return node(html`<span class="sc-dblock" data-date="${date}">${date.slice(0, 7) !== today.slice(0, 7) ? html`<small>${`${t.getUTCMonth() + 1}月`}</small>` : ""}<b>${String(t.getUTCDate())}</b><span>${"日月火水木金土"[t.getUTCDay()]}</span>${left ? html`<i class="${n < 2 ? "is-near" : ""}">${left}</i>` : ""}</span>`);
  }

  /** 日ごとの塊（REDESIGN-2 5節）：同じ日の行は一つの日付の塊に重ねる。list は [日, li] の並び。card の ul を返す。 */
  function days(list, today) {
    const ul = node(html`<ul class="card sc-rows sc-days"></ul>`), by = new Map();
    for (const [d, li] of list) {
      if (!by.has(d)) ul.append(by.set(d, node(html`<li class="sc-dayg" data-date="${d}"><ul class="sc-dayg-rows"></ul></li>`)).get(d));
      by.get(d).lastChild.append(li);
    }
    for (const [d, g] of by) g.prepend(dblock(d, today));
    return ul;
  }

  /** 期限の色（朱は要ることだけ）：14日以内か過ぎたら due、先なら none。 */
  const near = (date, today) => (date && (new Date(date + "T00:00:00Z") - new Date(today + "T00:00:00Z")) / 864e5 <= 14 ? "due" : "none");

  /** 状態の丸薬。tone：due（要ること＝朱）・done（済）・none（灰）。 */
  const pill = (text, tone) => node(html`<span class="sc-pill" data-t="${tone || "none"}">${text}</span>`);

  /** 行：左（顔か日付の塊）・題と副・右（丸薬・金額か「›」。end: false で何も出さない）。go を渡すと押せる。li を返す。 */
  function row({ lead, title, sub, end, go, cls, attrs }) {
    const li = node(html`<li class="sc-row ${cls || ""}"><button type="button" class="sc-row-hit"><span class="sc-row-main"><span class="sc-row-text">${title}</span>${sub ? html`<span class="sc-tag">${sub}</span>` : ""}</span></button></li>`);
    const hit = li.firstChild;
    if (lead) hit.prepend(lead);
    if (end) hit.append(typeof end === "string" ? node(html`<span class="sc-end">${end}</span>`) : end);
    else if (go && end !== false) hit.append(node(html`<span class="sc-chev">${KN.util.icon("chevron")}</span>`));
    for (const [k, v] of Object.entries(attrs || {})) li.dataset[k] = v;
    if (go) hit.addEventListener("click", go);
    return li;
  }

  /** 済ませる丸（やることの丸と同じ .check）を行の右に。印を付け、丸が満ちてから done()（ホームのすること）。 */
  function dot(li, name, done) {
    const b = node(html`<button type="button" class="check" role="checkbox" aria-checked="false" aria-label="${name}を済にする">${KN.util.icon("check")}</button>`);
    b.addEventListener("click", () => { if (b.getAttribute("aria-checked") === "true") return;
      b.setAttribute("aria-checked", "true"); KN.motion.fire("check"); setTimeout(done, KN.motion.ms("--m-check")); });
    li.append(b);
    return li;
  }

  KN.socialFace = { COLORS, MINE, SIZES, KIND, colorOf, initialOf, kind, ped, near, face, setPhoto, clearPhoto, dblock, days, pill, row, dot };
})();
