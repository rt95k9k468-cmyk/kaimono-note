/* はじめの準備（docs/social/REDESIGN.md 4節）：ホームのカードと一歩ずつの紙。段が済んだかは記録から読む。
   端末だけの印 social.settings.setup = { skip:[段], ok:[段], doneAt } に、「ない」で飛ばした段・確かめた段・そろった時だけ。
   「ない」で飛ばした段も済に数える（必ず100%に届く）。そろったら一度だけ「そろいました」、以後は出さない。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon } = KN.util;
  const L = () => KN.store.social;
  const F = () => KN.socialFace;

  const STEPS = [
    { id: "self", label: "自分", ask: "あなたのこと" },
    { id: "spouse", label: "妻", ask: "妻のこと", none: "いない" },
    { id: "kids", label: "子ども", ask: "子どものこと", none: "いない" },
    { id: "photo", label: "顔写真", ask: "顔の写真", none: "入れない" },
    { id: "home-self", label: "自分の実家", ask: "あなたの実家", none: "この家はない" },
    { id: "home-spouse", label: "妻の実家", ask: "妻の実家", none: "この家はない" },
    { id: "region", label: "地域", ask: "地域と見直しの日" },
  ];
  const SEXES = [{ id: "female", label: "女" }, { id: "male", label: "男" }];
  const WEEK = "日月火水木金土";
  const has = (p, r) => Array.isArray(p.roles) && p.roles.includes(r);
  const arr = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);

  function marks() {
    const s = L().settings().setup, o = s && typeof s === "object" && !Array.isArray(s) ? s : {};
    return { ...o, skip: arr(o.skip), ok: arr(o.ok), doneAt: typeof o.doneAt === "string" ? o.doneAt : null };
  }
  const mark = (patch) => L().setSettings({ setup: { ...marks(), ...patch } });
  const markOf = (key, id) => { const m = marks(); if (!m[key].includes(id)) mark({ [key]: [...m[key], id] }); };

  /** わが家の人（自分・妻・子）。 */
  function family(P) {
    return { self: P.find((p) => has(p, "self")) || null, spouse: P.find((p) => has(p, "spouse")) || null, kids: P.filter((p) => has(p, "child")) };
  }
  /** 段ごとの済（記録から）。 */
  function judge(P, H) {
    const f = family(P), all = [f.self, f.spouse, ...f.kids].filter(Boolean);
    const homeOf = (o) => H.some((h) => h.owner === o && P.some((p) => p.householdId === h.id));
    return { self: !!(f.self && (f.self.birthDate || f.self.birthMonthDay)), spouse: !!f.spouse, kids: f.kids.length > 0,
      photo: all.length > 0 && all.every((p) => p.photo && p.photo.id), "home-self": homeOf("self"), "home-spouse": homeOf("spouse"), region: false };
  }
  /** { done:[真偽×7], n, pct, now（いまの段の番。そろえば -1）, m（印） } */
  function status() {
    const m = marks(), j = judge(L().list("people"), L().list("households"));
    const done = STEPS.map((s) => !!j[s.id] || m.skip.includes(s.id) || m.ok.includes(s.id));
    const n = done.filter(Boolean).length;
    return { done, n, pct: Math.round((n * 100) / STEPS.length), now: done.indexOf(false), m };
  }
  /** 準備が済んだか（案内 tour.js はそれから）。 */
  const isDone = () => !!marks().doneAt;

  /* そろった瞬間：この開いているあいだだけ「そろいました」を出す。 */
  let cheer = false;

  /** ホームのカード。そろったあとは null。 */
  function card() {
    const st = status();
    if (st.m.doneAt && !cheer) return null;
    if (st.now < 0 && !st.m.doneAt) { cheer = true; setTimeout(() => mark({ doneAt: new Date().toISOString() }), 0); }
    const end = st.now < 0, s = STEPS[st.now];
    const stOf = (i) => (st.done[i] ? "done" : i === st.now ? "now" : "todo");
    const el = node(html`
      <section class="sc-part sc-ready" data-pct="${String(st.pct)}">
        <div class="sc-ready-h"><h2>${end ? "そろいました" : "はじめの準備"}</h2><b class="sc-pct">${String(st.pct)}<small>%</small></b></div>
        <div class="sc-bar" aria-hidden="true">${STEPS.map((_, i) => html`<i data-s="${stOf(i)}"></i>`)}</div>
        <div class="sc-steps">${STEPS.map((x, i) => html`<button type="button" class="sc-step-chip" data-step="${x.id}" data-s="${stOf(i)}" aria-current="${i === st.now ? "step" : "false"}">${st.done[i] ? icon("check") : ""}<span>${x.label}</span></button>`)}</div>
        ${end ? "" : html`<button type="button" class="btn btn-primary sc-ready-go">${s.label}を入れる</button>`}
      </section>
    `);
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-step], .sc-ready-go");
      if (b) open(b.dataset.step || s.id);
    });
    return el;
  }

  /* ---------------- 写真：選ぶ → 位置の紙（指で寄せて広げる）→ 正方形の Blob ---------------- */

  function pickPhoto() {
    return new Promise((res) => {
      const inp = node(html`<input type="file" accept="image/*" hidden>`);
      inp.addEventListener("change", () => { const f = inp.files && inp.files[0]; inp.remove(); res(f ? placeSheet(f) : null); });
      document.body.append(inp);
      inp.click();
    });
  }

  /** 位置の紙：真ん中の正方形から始め、指（一本で寄せる・二本で広げる）とホイールで動かす。決めたら 960px 四方の JPEG。 */
  function placeSheet(file) {
    return new Promise((res) => {
      const url = URL.createObjectURL(file);
      let out = null;
      const body = node(html`<div class="sc-place"><div class="sc-place-box"><img alt="" draggable="false"></div></div>`);
      const foot = node(html`<div class="btn-row"><button type="button" class="btn btn-soft grow js-cancel">やめる</button><button type="button" class="btn btn-primary grow js-ok">決める</button></div>`);
      const h = KN.ui.sheet({ title: "写真の位置", content: body, footer: foot, as: "dialog", onClose: () => { URL.revokeObjectURL(url); res(out); } });
      const box = body.firstChild, img = box.firstChild;
      const v = { w: 0, h: 0, S: 0, k0: 1, z: 1, x: 0, y: 0 };
      const k = () => v.k0 * v.z;
      function clamp() {
        v.z = Math.min(4, Math.max(1, v.z));
        v.x = Math.min(0, Math.max(v.S - v.w * k(), v.x));
        v.y = Math.min(0, Math.max(v.S - v.h * k(), v.y));
        img.style.width = `${v.w * k()}px`;
        img.style.translate = `${v.x}px ${v.y}px`;
      }
      function zoomAt(z, cx, cy) {
        const k1 = k();
        v.z = Math.min(4, Math.max(1, z));
        const r = k() / k1;
        v.x = cx - (cx - v.x) * r; v.y = cy - (cy - v.y) * r;
        clamp();
      }
      img.onload = () => {
        v.w = img.naturalWidth; v.h = img.naturalHeight; v.S = box.clientWidth;
        v.k0 = v.S / Math.min(v.w, v.h);
        v.x = (v.S - v.w * v.k0) / 2; v.y = (v.S - v.h * v.k0) / 2;
        clamp();
      };
      img.src = url;
      const pts = new Map();
      let last = null;
      const mid = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
      box.addEventListener("pointerdown", (e) => { box.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = pts.size === 2 ? mid() : null; });
      box.addEventListener("pointermove", (e) => {
        const p = pts.get(e.pointerId);
        if (!p) return;
        if (pts.size === 1) { v.x += e.clientX - p.x; v.y += e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; clamp(); return; }
        p.x = e.clientX; p.y = e.clientY;
        const m = mid(), r = box.getBoundingClientRect();
        if (last && last.d) zoomAt(v.z * (m.d / last.d), m.x - r.left, m.y - r.top);
        last = m;
      });
      const up = (e) => { pts.delete(e.pointerId); last = pts.size === 2 ? mid() : null; };
      box.addEventListener("pointerup", up);
      box.addEventListener("pointercancel", up);
      box.addEventListener("wheel", (e) => { e.preventDefault(); const r = box.getBoundingClientRect(); zoomAt(v.z * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
      foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
      foot.querySelector(".js-ok").addEventListener("click", () => {
        if (!v.w) return;
        const N = 960, c = document.createElement("canvas");
        c.width = c.height = N;
        c.getContext("2d").drawImage(img, -v.x / k(), -v.y / k(), v.S / k(), v.S / k(), 0, 0, N, N);
        c.toBlob((b) => { out = b; h.close(); }, "image/jpeg", 0.92);
      });
    });
  }

  /** 写真の丸（打つ欄の横）。get/set で選んだ Blob を持つ。 */
  function photoDot(rec, get, set) {
    const b = node(html`<button type="button" class="sc-photo-dot" aria-label="写真"></button>`);
    const paint = () => {
      const blob = get();
      if (blob) { const im = new Image(); im.alt = ""; im.src = URL.createObjectURL(blob); b.replaceChildren(node(html`<span class="sc-face has-photo" data-size="76"></span>`)); b.firstChild.append(im); }
      else if (rec && rec.photo) b.replaceChildren(F().face(rec, 76));
      else b.replaceChildren(node(html`<span class="sc-face" data-size="76">${icon("camera-plus")}</span>`));
    };
    b.addEventListener("click", () => pickPhoto().then((x) => { if (x) { set(x); paint(); } }));
    paint();
    return b;
  }
  async function putPhoto(kind, id, blob) {
    if (!blob) return;
    try { await F().setPhoto(kind, id, blob); } catch (_) { KN.ui.toast("写真を入れられませんでした"); }
  }

  /* ---------------- 一歩ずつの紙 ---------------- */

  const field = (label, cls, ph, extra) => html`<label class="field"><span class="field-label">${label}</span>
    <input class="input ${cls}" ${ph ? html`placeholder="${ph}"` : ""} autocomplete="off" enterkeyhint="next" ${extra || ""}></label>`;

  /** わが家の家の id（無ければ作る）。 */
  function homeId() {
    const f = family(L().list("people"));
    const h = [f.self, f.spouse, ...f.kids].find((p) => p && p.householdId);
    return h ? h.householdId : L().add("households", { name: "わが家", region: L().settings().region, owner: "both" }).id;
  }

  /** 人の段（自分・妻・子）。子は今いる子の顔を並べ、一人ずつ足す。 */
  function personForm(role) {
    const P = L().list("people"), f = family(P), rec = role === "self" ? f.self : role === "spouse" ? f.spouse : null;
    let blob = null, sex = rec ? rec.sex || null : null;
    const birth = rec ? rec.birthDate || (rec.birthMonthDay ? rec.birthMonthDay.replace("-", "/") : "") : "";
    const el = node(html`
      <div class="sc-step-form">
        ${role === "child" && f.kids.length ? html`<div class="sc-step-kids">${f.kids.map((p) => html`<span class="sc-step-kid" data-id="${p.id}"><span class="js-f"></span><span>${p.displayName}</span></span>`)}</div>` : ""}
        <div class="sc-step-who"><span class="js-dot"></span><div class="sc-step-fields">
          ${field("名前", "js-n", "", "")}
          ${field("誕生日", "js-b", "", "")}
          <div class="js-s"></div>
        </div></div>
        ${role === "child" ? html`<button type="button" class="btn btn-soft js-more">${icon("plus")}<span>もう一人</span></button>` : ""}
      </div>
    `);
    const $ = (s) => el.querySelector(s);
    el.querySelectorAll(".sc-step-kid").forEach((k) => k.querySelector(".js-f").replaceWith(F().face(f.kids.find((p) => p.id === k.dataset.id), 40)));
    $(".js-dot").replaceWith(photoDot(rec, () => blob, (b) => { blob = b; }));
    if (rec) { $(".js-n").value = rec.displayName || ""; $(".js-b").value = birth; }
    const chips = () => KN.ui.chipRow($(".js-s"), SEXES, { activeId: sex, onPick: (id) => { sex = sex === id ? null : id; KN.motion.fire("select"); chips(); } });
    chips();
    async function save() {
      const name = $(".js-n").value.trim(), b = KN.social.parseBirth($(".js-b").value);
      if (!b) { $(".js-b").focus(); KN.ui.toast("誕生日を読めませんでした"); return false; }
      if (!name) { if (role === "self" && !rec) { $(".js-n").focus(); return false; } return true; }
      let id;
      if (rec) { L().update("people", rec.id, { displayName: name, sex, ...(b.birthDate || b.birthMonthDay || !birth ? b : {}) }); id = rec.id; }
      else id = L().add("people", { displayName: name, sex, roles: [role], householdId: homeId(), ...b }).id;
      await putPhoto("people", id, blob);
      KN.motion.fire("save");
      return true;
    }
    if (role === "child") $(".js-more").addEventListener("click", async () => { if ($(".js-n").value.trim() && (await save())) paintAgain(); else $(".js-n").focus(); });
    return { el, save, first: $(".js-n") };
  }

  /** 顔写真の段：わが家の人の顔を並べ、押して入れる（すぐ書く）。 */
  function photoForm() {
    const f = family(L().list("people")), all = [f.self, f.spouse, ...f.kids].filter(Boolean);
    const el = node(html`<div class="sc-step-form sc-step-faces"></div>`);
    if (!all.length) el.append(node(html`<p class="sc-none">家族を入れると、ここに顔が並びます</p>`));
    for (const p of all) {
      const b = node(html`<button type="button" class="sc-step-face" data-id="${p.id}"><span class="js-f"></span><span>${p.displayName}</span></button>`);
      b.querySelector(".js-f").replaceWith(p.photo ? F().face(p, 76) : node(html`<span class="sc-face" data-size="76">${icon("camera-plus")}</span>`));
      b.addEventListener("click", () => pickPhoto().then(async (x) => { if (x) { await putPhoto("people", p.id, x); paintAgain(); } }));
      el.append(b);
    }
    return { el, save: () => true };
  }

  /** 実家の段：家の名前と、この家の人一人。 */
  function houseForm(owner) {
    const P = L().list("people"), H = L().list("households"), h = H.find((x) => x.owner === owner) || null;
    const el = node(html`<div class="sc-step-form">${field("家の名前", "js-h", "", "")}${field("この家の人", "js-p", "", "")}</div>`);
    const $ = (s) => el.querySelector(s);
    if (h) $(".js-h").value = h.name || "";
    const inside = h ? P.filter((p) => p.householdId === h.id) : [];
    if (inside.length) $(".js-p").placeholder = inside.map((p) => p.displayName).join("・");
    function save() {
      const name = $(".js-h").value.trim(), who = $(".js-p").value.trim();
      if (!name && !who) return true;
      if (!name) { $(".js-h").focus(); return false; }
      const id = h ? (name !== h.name && L().update("households", h.id, { name }), h.id) : L().add("households", { name, region: L().settings().region, owner }).id;
      if (who) L().add("people", { displayName: who, householdId: id });
      KN.motion.fire("save");
      return true;
    }
    return { el, save, first: $(".js-h") };
  }

  /** 地域と見直しの日。次へで確かめた印（ok）。 */
  function regionForm() {
    const s = L().settings();
    let wd = s.weeklyReview.weekday;
    const el = node(html`
      <div class="sc-step-form">
        <label class="field"><span class="field-label">地域</span><select class="select js-r">${KN.social.REGIONS.map((r) => html`<option value="${r}">${r}</option>`)}</select></label>
        <div class="field"><span class="field-label">見直しの日</span><div class="seg js-w" role="group">${[...WEEK].map((w, i) => html`<button type="button" class="seg-btn" data-id="${String(i)}">${w}</button>`)}</div></div>
      </div>
    `);
    const r = el.querySelector(".js-r"), seg = el.querySelector(".js-w");
    r.value = s.region;
    const paint = () => seg.querySelectorAll(".seg-btn").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.id === wd)));
    seg.addEventListener("click", (e) => { const b = e.target.closest(".seg-btn"); if (b) { wd = +b.dataset.id; KN.motion.fire("select"); paint(); } });
    paint();
    function save() {
      L().setSettings({ region: r.value || s.region, weeklyReview: { weekday: wd } });
      markOf("ok", "region");
      return true;
    }
    return { el, save };
  }

  const FORMS = { self: () => personForm("self"), spouse: () => personForm("spouse"), kids: () => personForm("child"), photo: photoForm,
    "home-self": () => houseForm("self"), "home-spouse": () => houseForm("spouse"), region: regionForm };

  let paintAgain = () => {};

  /** 一歩ずつの紙。at は段の名（無ければいまの段）。 */
  function open(at) {
    const st0 = status();
    let i = Math.max(0, STEPS.findIndex((s) => s.id === at));
    if (!at) i = Math.max(0, st0.now);
    const body = node(html`<div class="sc-step"></div>`);
    const foot = node(html`<div class="btn-row"><button type="button" class="btn btn-soft grow js-later">あとで</button><button type="button" class="btn btn-primary grow js-next">次へ</button></div>`);
    const h = KN.ui.sheet({ title: "はじめの準備", content: body, footer: foot, cls: "sc-step-sheet", onClose: () => { paintAgain = () => {}; } });
    let cur = null, busy = false;
    function paint() {
      const s = STEPS[i], st = status();
      cur = FORMS[s.id]();
      body.replaceChildren(node(html`
        <div class="sc-step-h"><b class="sc-step-n">${`${i + 1} / ${STEPS.length}`}</b>
          <div class="sc-bar" aria-hidden="true">${STEPS.map((_, k) => html`<i data-s="${st.done[k] ? "done" : k === i ? "now" : "todo"}"></i>`)}</div></div>`),
        node(html`<h3 class="sc-ask">${s.ask}</h3>`), cur.el);
      if (s.none) body.append(node(html`<button type="button" class="btn btn-ghost sc-step-none js-none">${s.none}</button>`));
      body.dataset.step = s.id;
      if (cur.first && !cur.first.value) setTimeout(() => cur.first.focus({ preventScroll: true }), 0);
    }
    paintAgain = paint;
    function next() {
      const st = status(), j = st.done.findIndex((d, k) => k > i && !d);
      if (j < 0) { h.close(); return; }
      i = j;
      paint();
    }
    async function go(fn) {
      if (busy) return;
      busy = true;
      try { if ((await fn()) !== false) next(); } finally { busy = false; }
    }
    foot.querySelector(".js-next").addEventListener("click", () => go(() => cur.save()));
    foot.querySelector(".js-later").addEventListener("click", () => go(() => true));
    body.addEventListener("click", (e) => { if (e.target.closest(".js-none")) go(() => { markOf("skip", STEPS[i].id); return true; }); });
    body.addEventListener("keydown", (e) => {
      if (e.target.tagName !== "INPUT" || !KN.util.isEnter(e)) return;
      e.preventDefault();
      const fs = [...body.querySelectorAll("input")], nx = fs[fs.indexOf(e.target) + 1];
      if (nx) nx.focus(); else go(() => cur.save());
    });
    paint();
    return h;
  }

  KN.socialSetup = { STEPS, status, isDone, card, open, placeSheet, pickPhoto, putPhoto };
})();
