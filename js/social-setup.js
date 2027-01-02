/* はじめの準備（docs/social/REDESIGN.md 4節）：ホームのカードと一歩ずつの紙。段が済んだかは記録から読む。
   端末だけの印 social.settings.setup = { skip:[段], ok:[段], doneAt, later:カードを畳んだ } に、「ない」で飛ばした段・確かめた段・そろった時だけ。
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
    { id: "photo", label: "顔写真", ask: "顔の写真", none: "登録しない" },
    { id: "home-self", label: "自分の実家", ask: "あなたの実家", none: "該当なし" },
    { id: "home-spouse", label: "妻の実家", ask: "妻の実家", none: "該当なし" },
  ];
  const SEXES = [{ id: "female", label: "女性" }, { id: "male", label: "男性" }];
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
      photo: all.length > 0 && all.every((p) => p.photo && p.photo.id), "home-self": homeOf("self"), "home-spouse": homeOf("spouse") };
  }
  /** { done:[段ごとの真偽], n, pct, now（いまの段の番。そろえば -1）, m（印） } */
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
    if (!end && st.m.later === true) {
      const li = node(html`<section class="sc-part sc-ready is-later" data-pct="${String(st.pct)}"><button type="button" class="sc-ready-line"><span>初期設定</span><b class="sc-pct">${String(st.pct)}<small>%</small></b></button></section>`);
      li.firstChild.addEventListener("click", () => open(s.id));
      return KN.keep.row(li, st.now);
    }
    const el = node(html`
      <section class="sc-part sc-ready" data-pct="${String(st.pct)}">
        <div class="sc-ready-h"><h2>${end ? "設定が完了しました" : "初期設定"}</h2><b class="sc-pct">${String(st.pct)}<small>%</small></b></div>
        <div class="sc-gauge">${STEPS.map((x, i) => html`<button type="button" class="sc-step-chip" data-step="${x.id}" data-s="${stOf(i)}" aria-current="${i === st.now ? "step" : "false"}"${st.done[i] ? KN.util.raw(` aria-label="${x.label}・完了"`) : ""}><span>${x.label.split("の").flatMap((w, k) => (k ? ["の", html`<wbr>`, w] : [w]))}</span></button>`)}</div>
        ${end ? "" : html`<div class="sc-ready-b"><button type="button" class="btn btn-soft sc-ready-later">あとで</button><button type="button" class="btn btn-primary sc-ready-go">${s.label}を登録</button></div>`}
      </section>
    `);
    el.addEventListener("click", (e) => {
      if (e.target.closest(".sc-ready-later")) { KN.motion.fire("select"); mark({ later: true }); return; }
      const b = e.target.closest("[data-step], .sc-ready-go");
      if (b) open(b.dataset.step || s.id);
    });
    return KN.keep.row(el, st.now);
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
      const foot = node(html`<div class="btn-row"><button type="button" class="btn btn-soft grow js-cancel">キャンセル</button><button type="button" class="btn btn-primary grow js-ok">決定</button></div>`);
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
      img.onerror = () => { h.close(); KN.ui.toast("写真を開けませんでした"); };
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

  /** 写真の升（打つ欄の横）。get/set で選んだ Blob を持つ。 */
  function photoDot(rec, get, set) {
    const b = node(html`<button type="button" class="sc-photo-dot" aria-label="写真"></button>`);
    const paint = () => {
      const blob = get();
      if (blob) { const im = new Image(); im.alt = ""; im.src = URL.createObjectURL(blob); b.replaceChildren(node(html`<span class="sc-face has-photo" data-size="76"></span>`)); b.firstChild.append(im); }
      else if (rec && rec.photo) b.replaceChildren(F().face(rec, 76));
      else b.replaceChildren(node(html`<span class="sc-face" data-size="76">${icon("camera-plus")}</span>`));
    };
    const pick = () => pickPhoto().then((x) => { if (x) { set(x); paint(); } });
    b.addEventListener("click", pick);
    paint();
    return b;
  }
  async function putPhoto(kind, id, blob) {
    if (!blob) return;
    try { await F().setPhoto(kind, id, blob); } catch (_) { KN.ui.toast("写真を保存できませんでした"); }
  }

  /* ---------------- リストの一件の写真：何枚でも保管し、一覧に出すのは一枚 ----------------
     欄 pics [{ id 大きい一枚, s 小さい写し }]（今日の一枚と同じ二件）と、左の升の photo { id 正方形, of もとの写真（pics の id） }。
     画像は選んだときに書き、記録へ入れるのは紙の「保存」（入れずに閉じた画像は、掃除が30日後に）。 */

  const I = () => KN.noteImg;
  const ofTop = (ph) => (ph && ph.id ? ph.of || ph.id : "");
  /** 保管した写真。前からの一枚（もとの写真の無い正方形だけ）も、一枚として頭に並べる（ほかをサムネイルにしても失くさない）。 */
  function picsOf(x) {
    const xs = (Array.isArray(x.pics) ? x.pics : []).filter((p) => p && typeof p.id === "string"), top = ofTop(x.photo);
    return top && !xs.some((p) => p.id === top) ? [{ id: x.photo.id, s: x.photo.id }, ...xs] : xs;
  }
  const pickFiles = () => new Promise((res) => {
    const inp = node(html`<input type="file" accept="image/*" multiple hidden>`);
    inp.addEventListener("change", () => { const fs = [...(inp.files || [])]; inp.remove(); res(fs); });
    document.body.append(inp);
    inp.click();
  });
  const blobOf = (id) => I().ready().then(() => I().get(id)).then((r) => (r && r.bytes ? new Blob([r.bytes], { type: r.type || "image/jpeg" }) : null)).catch(() => null);
  const NONE = "この端末に写真がありません";

  /** 写真の画面で（横へ払うと次）。box … 升の並び（そこから飛び、そこへ帰る。無ければ薄れて開く）。 */
  async function viewPics(pics, at, box) {
    await Promise.all(pics.map((p) => I().look(p.id)));
    const one = (k) => {
      const v = pics[k] && I().known(pics[k].id), el = () => (box && box.isConnected ? box.querySelector(`[data-pic="${pics[k].id}"] > .sc-face`) : null);
      return v ? { url: v.url, label: "写真", from: el(), back: el, next: (d) => { for (let j = k + d; pics[j]; j += d) { const o = one(j); if (o) return o; } return null; } } : null;
    };
    const o = one(at) || pics.map((_, k) => one(k)).find(Boolean);
    if (o) KN.pic.open(o); else KN.ui.toast(NONE);
  }

  /** 写真の欄：保管した写真の升（押すと 表示・サムネイル・削除）と、足す升（一度に何枚でも）。
      返す { el, add() 足した枚数, turn() 変えた回数, rec() 記録へ入れる欄, settle(id) 保存した（書いている途中の写真は、書けしだいその記録へ）, cancel() }。 */
  function picsField(d) {
    const el = node(html`<div class="sc-pics"></div>`);
    let pics = picsOf(d), photo = d.photo && d.photo.id ? d.photo : null, turn = 0, wait = 0, to = null, off = false;
    /* 入れるのは「足した・外した・選んだ」の差だけ（開いているあいだに入った別の写真を、古い並びで上書きしない）。 */
    const had = new Set(pics.map((p) => p.id)), cut = new Set(), first = photo;
    const rec = () => {
      const x = (to || d.id) && L().get("lists", to || d.id) || d, xs = picsOf(x).filter((p) => !cut.has(p.id));
      const all = [...xs, ...pics.filter((p) => !had.has(p.id) && !xs.some((q) => q.id === p.id))], top = photo === first && x.photo ? x.photo : photo;
      return { pics: all, photo: top && all.some((p) => p.id === ofTop(top)) ? top : null };
    };
    const flush = () => { if (to && !off && L().get("lists", to)) { L().update("lists", to, rec()); crown(); } };
    /** 保存した記録に、写真はあるのにサムネイルが無ければ、頭の一枚を（外したのと書き終わりが前後したとき）。 */
    async function crown() {
      const now = () => { const x = !off && !wait && L().get("lists", to); return x && !x.photo && picsOf(x)[0]; }, p = now(), b = p && await blobOf(p.id);
      const id = b && await I().addSquare(b).catch(() => null), q = id && now();
      if (q && q.id === p.id) L().update("lists", to, { photo: { id, of: p.id } });
    }
    const moved = () => { turn++; paint(); flush(); };
    async function add() {
      const fs = await pickFiles();
      let top = null, n = 0, bad = 0;
      if (!fs.length) return 0;
      if (!photo && fs.length === 1) { top = await placeSheet(fs[0]); if (!top) return 0; }   // はじめの一枚だけなら、そのまま位置を決める
      turn++; wait = fs.length; paint();
      for (const f of fs) {
        try {
          const one = await I().addPair(f);
          cut.delete(one.id);
          if (!pics.some((p) => p.id === one.id)) { pics = [...pics, one]; n++; }
          if (!photo) photo = { id: await I().addSquare(top || f), of: one.id };
        } catch (_) { bad++; }
        wait--;
        moved();
      }
      if (bad) KN.ui.toast(fs.length > 1 ? `${bad}枚の写真を保存できませんでした` : "写真を保存できませんでした");
      return n;
    }
    /** サムネイルにする：位置を決めて正方形に。 */
    async function lift(p) {
      const was = await blobOf(p.id), b = was && await placeSheet(was);
      if (!was) KN.ui.toast(NONE);
      if (!b) return;
      try { photo = { id: await I().addSquare(b), of: p.id }; } catch (_) { KN.ui.toast("写真を保存できませんでした"); return; }
      moved();
    }
    /** 一枚を外す。サムネイルなら、残りの頭の一枚が代わる。 */
    async function drop(p) {
      const top = ofTop(photo) === p.id;
      pics = pics.filter((q) => q.id !== p.id);
      cut.add(p.id);
      if (top) photo = null;
      moved();
      const b = top && pics.length && await blobOf(pics[0].id);
      if (!b || photo) return;
      const of = pics[0].id, id = await I().addSquare(b).catch(() => null);
      if (id && !photo && pics.some((q) => q.id === of)) { photo = { id, of }; moved(); }
    }
    function tile(p, i) {
      const top = ofTop(photo) === p.id, b = node(html`<button type="button" class="sc-photo-dot ${top && pics.length > 1 ? "is-top" : ""}" data-pic="${p.id}" aria-label="写真${String(i + 1)}${top ? "（サムネイル）" : ""}"></button>`);
      b.append(F().face({ name: d.text, photo: { id: p.s } }, 76));
      if (top && pics.length > 1) b.append(node(html`<i class="sc-top">${icon("check")}</i>`));
      b.addEventListener("click", () => KN.ui.popMenu(b, [{ label: "大きく表示", onPick: () => viewPics(pics, i, el) }, { label: top ? "サムネイルの位置を変更" : "サムネイルにする", onPick: () => lift(p) }, { label: "写真を削除", onPick: () => drop(p) }]));
      return b;
    }
    function paint() {
      const more = node(html`<button type="button" class="sc-photo-dot js-more" aria-label="写真を追加"><span class="sc-face" data-size="76">${icon("camera-plus")}</span></button>`);
      more.addEventListener("click", add);
      el.replaceChildren(...pics.map(tile), ...Array.from({ length: wait }, () => node(html`<span class="sc-pic-wait"><span class="sc-face" data-size="76"></span></span>`)), more);
    }
    paint();
    return { el, add, turn: () => turn, rec, settle: (id) => { to = id; if (turn) crown(); }, cancel: () => { off = true; } };
  }
  /** 紙を開かずに足す（行の長押し）。 */
  function addPics(x) {
    const f = picsField(x), was = { pics: x.pics || null, photo: x.photo || null };
    f.settle(x.id);
    f.add().then((n) => { if (n) KN.ui.toast("写真を追加しました", { action: { label: "元に戻す", onClick: () => { f.cancel(); L().update("lists", x.id, was); } } }); });
  }
  /** 行の長押しから見る（サムネイルの一枚から）。 */
  const showPics = (x) => { const ps = picsOf(x); return viewPics(ps, Math.max(0, ps.findIndex((p) => p.id === ofTop(x.photo)))); };

  /* ---------------- 一歩ずつの紙 ---------------- */

  const field = (label, cls, ph, extra) => html`<label class="field"><span class="field-label">${label}</span>
    <input class="input ${cls}" ${ph ? html`placeholder="${ph}"` : ""} autocomplete="off" enterkeyhint="next" ${extra || ""}></label>`;

  /** 足す前に同じ名の人・家を訊く（js/social-same.js）。居なければ { more: {} }、閉じたら null。 */
  const sameOr = async (kind, rec) => { const q = KN.socialSame.check(kind, rec); return q ? q : { more: {} }; };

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
        ${field("名前", "js-n", "", "")}
        ${field("誕生日", "js-b", "", "")}
        <div class="field is-wrap"><span class="field-label">性別</span><div class="js-s"></div></div>
        <div class="field is-wrap"><span class="field-label">写真</span><span class="js-dot"></span></div>
        ${role === "child" ? html`<button type="button" class="chip js-more">${icon("plus")}<span>もう1人追加</span></button>` : ""}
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
      if (!b) { $(".js-b").focus(); KN.ui.toast("誕生日を読み取れませんでした"); return false; }
      if (!name) { if (role === "self" && !rec) { $(".js-n").focus(); return false; } return true; }
      let id;
      const one = { displayName: name, sex, roles: [role], ...b }, r = rec ? null : await sameOr("people", one);
      if (!rec && !r) return false;
      if (rec) { L().update("people", rec.id, { displayName: name, sex, ...(b.birthDate || b.birthMonthDay || !birth ? b : {}) }); id = rec.id; }
      else id = r.use ? KN.socialSame.into("people", r.use, { ...one, householdId: homeId() }).now.id : L().add("people", { ...one, householdId: homeId(), ...r.more }).id;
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
    if (!all.length) el.append(node(html`<p class="sc-none">家族を登録すると、ここに顔写真が表示されます</p>`));
    for (const p of all) {
      const b = node(html`<button type="button" class="sc-step-face" data-id="${p.id}"><span class="js-f"></span><span>${p.displayName}</span></button>`);
      b.querySelector(".js-f").replaceWith(p.photo ? F().face(p, 76) : node(html`<span class="sc-face" data-size="76">${icon("camera-plus")}</span>`));
      b.addEventListener("click", () => pickPhoto().then(async (x) => { if (x) { await putPhoto("people", p.id, x); paintAgain(); } }));
      el.append(b);
    }
    return { el, save: () => true };
  }

  /* 実家の人の続柄（自分・妻から見て）。記録は人の紙と同じ relations（「相手は この人の kind」）と性別。 */
  const KIN = [["father", "父", "child", "male"], ["mother", "母", "child", "female"], ["brother", "兄弟", "sibling", "male"], ["sister", "姉妹", "sibling", "female"]]
    .map(([id, label, kind, sex]) => ({ id, label, kind, sex }));

  /** 実家の段：家の名前と、この家の人（名前と続柄）。 */
  function houseForm(owner) {
    const P = L().list("people"), H = L().list("households"), h = H.find((x) => x.owner === owner) || null;
    const el = node(html`<div class="sc-step-form">${field("家の名前", "js-h", "", "")}${field(html`家族の<wbr>名前`, "js-p", "", "")}<div class="sc-kin-pick"></div></div>`);
    const $ = (s) => el.querySelector(s);
    if (h) $(".js-h").value = h.name || "";
    const inside = h ? P.filter((p) => p.householdId === h.id) : [];
    if (inside.length) $(".js-p").placeholder = inside.map((p) => p.displayName).join("・");
    /* 続柄の札：打った名ごとに一列。前に入れた人は、まだつながりの無い人だけ。自分（妻）がまだ居なければ結ぶ相手が無いので出さない。 */
    const root = family(P)[owner], G = KN.social.graph(P), bare = root ? inside.filter((p) => !(G.g.get(p.id) || []).length) : [];
    const kin = new Map(), names = () => KN.socialIo.splitNames($(".js-p").value.replace(/[・･]/g, "、"));
    const tie = (key) => { const k = KIN.find((x) => x.id === kin.get(key)); return k ? { sex: k.sex, relations: [{ toPersonId: root.id, kind: k.kind }] } : {}; };
    function paintKin() {
      if (!root) return;
      const rows = [...bare.map((p) => [p.id, p.displayName]), ...names().map((n) => [`+${n}`, n])];
      $(".sc-kin-pick").replaceChildren(...rows.map(([key, name]) => {
        const r = node(html`<div data-kin="${name}"><span class="sc-kin-name">${name}</span><div class="js-k"></div></div>`), host = r.querySelector(".js-k");
        const chips = () => KN.ui.chipRow(host, KIN, { activeId: kin.get(key) || null, onPick: (id) => { if (kin.get(key) === id) kin.delete(key); else kin.set(key, id); KN.motion.fire("select"); chips(); } });
        chips();
        return r;
      }));
    }
    $(".js-p").addEventListener("input", paintKin);
    paintKin();
    async function save() {
      const name = $(".js-h").value.trim(), who = names();
      if (!name && !who.length) return true;
      if (!name) { $(".js-h").focus(); return false; }
      const r = h ? { use: h } : await sameOr("households", { name });
      if (!r) return false;
      const id = h ? (name !== h.name && L().update("households", h.id, { name }), h.id) : r.use ? L().update("households", r.use.id, { owner }).id : L().add("households", { name, region: L().settings().region, owner, ...r.more }).id;
      for (const p of bare) if (kin.has(p.id)) { const k = tie(p.id); L().update("people", p.id, { relations: [...(Array.isArray(p.relations) ? p.relations : []), ...k.relations], ...(p.sex ? {} : { sex: k.sex }) }); }
      for (const n of who) {
        const one = { displayName: n, householdId: id, ...tie(`+${n}`) }, q = await sameOr("people", one);
        if (q && q.use) KN.socialSame.into("people", q.use, one); else if (q) L().add("people", { ...one, ...q.more });
      }
      KN.motion.fire("save");
      return true;
    }
    return { el, save, first: $(".js-h") };
  }

  const FORMS = { self: () => personForm("self"), spouse: () => personForm("spouse"), kids: () => personForm("child"), photo: photoForm,
    "home-self": () => houseForm("self"), "home-spouse": () => houseForm("spouse") };

  let paintAgain = () => {};

  /** 一歩ずつの紙。at は段の名（無ければいまの段）。 */
  function open(at) {
    const st0 = status();
    let i = Math.max(0, STEPS.findIndex((s) => s.id === at));
    if (!at) i = Math.max(0, st0.now);
    const body = node(html`<div class="sc-step"></div>`);
    const foot = node(html`<div class="btn-row"><button type="button" class="btn btn-soft grow js-later">あとで</button><button type="button" class="btn btn-primary grow js-next">次へ</button></div>`);
    const h = KN.ui.sheet({ title: "初期設定", content: body, footer: foot, cls: "sc-step-sheet", onClose: () => { paintAgain = () => {}; } });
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
    body.addEventListener("click", (e) => { if (e.target.closest(".js-none")) { KN.motion.fire("select"); go(() => { markOf("skip", STEPS[i].id); return true; }); } });
    body.addEventListener("keydown", (e) => {
      if (e.target.tagName !== "INPUT" || !KN.util.isEnter(e)) return;
      e.preventDefault();
      const fs = [...body.querySelectorAll("input")], nx = fs[fs.indexOf(e.target) + 1];
      if (nx) nx.focus(); else go(() => cur.save());
    });
    paint();
    return h;
  }

  KN.socialSetup = { STEPS, status, isDone, card, open, placeSheet, pickPhoto, putPhoto, photoDot, picsOf, picsField, addPics, showPics };
})();
