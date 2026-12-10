/* social の顔（docs/social/REDESIGN.md 5・6節）：写真か頭文字（家の色の淡い地）。写真は画像の入れ物（note-img.js）の id だけを
   人・家の記録 `photo: {id}` に持つ。画像を先に書き、書けてから id を記録へ。写真は見えたときに読む。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node } = KN.util;
  const I = () => KN.noteImg;
  const L = () => KN.store.social;

  /* 家の色：わが家（自分の家）は朱、ほかは家の並びの順に。 */
  const COLORS = ["primary", "ai", "take", "yamabuki", "fuji", "kaki"];
  const SIZES = [24, 40, 56, 76, 120];

  /** 家の色の名（COLORS のどれか）。家の無い人は ""（灰）。houses を渡さなければ棚から引く。 */
  function colorOf(houseId, people, houses) {
    if (!houseId) return "";
    houses = houses || L().list("households");
    people = people || L().list("people");
    const self = people.find((p) => Array.isArray(p.roles) && p.roles.includes("self"));
    const mine = self && self.householdId;
    if (houseId === mine) return COLORS[0];
    const rest = houses.filter((h) => h.id !== mine);
    const i = rest.findIndex((h) => h.id === houseId);
    return i < 0 ? "" : COLORS[1 + (i % (COLORS.length - 1))];
  }

  /** 頭文字：名の最初の一字（空なら「・」）。 */
  const initialOf = (x) => [...String((x && (x.displayName || x.name)) || "").trim()][0] || "・";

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
    const c = colorOf(hid, o.people, o.houses);
    const el = node(html`<span class="sc-face" data-size="${s}" data-c="${c}" aria-hidden="true"><b>${initialOf(x)}</b></span>`);
    const id = x && x.photo && x.photo.id;
    if (typeof id === "string" && I()) {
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

  KN.socialFace = { COLORS, SIZES, colorOf, initialOf, face, setPhoto, clearPhoto };
})();
