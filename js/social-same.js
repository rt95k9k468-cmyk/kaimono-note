/* social の「同じ人・同じ家」（docs/social/screen.md「同じ人」・data.md「統合」）：＋で足す紙・足す前の問い・統合の紙・分け直し。
   見分けと合わせ方の計算は js/social.js（sameAs・samePairs・fuse）、印だけの統合は js/store.js（merge・split・merged）。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon } = KN.util;
  const V = () => KN.social;
  const L = () => KN.store.social;
  const S = () => KN.screens.social;
  const F = () => KN.socialFace;
  const nameOf = (x) => x.displayName || x.name || "名前なし";
  const isP = (kind) => kind === "people";
  const SAY = { people: { same: "同じ人", other: "別の人", two: "2人" }, households: { same: "同じ家", other: "別の家", two: "2つ" } };
  const TIES = [{ id: "kin", label: "親戚" }, { id: "friend", label: "友人" }];

  /** 人・家と図の一そろい（紙を開くとき一度）。 */
  function kit() {
    const P = L().list("people"), H = L().list("households");
    return { P, H, G: V().graph(P), fo: { people: P, houses: H }, of: (kind) => (isP(kind) ? P : H) };
  }
  /** だれか・どこの家かの字：「甥・姉の家・6/1生まれ」「母・父」。 */
  function sayOf(kind, x, X) {
    if (!isP(kind)) return X.P.filter((p) => p.householdId === x.id && !p.deathDate).sort(S().byFamily).slice(0, 3).map(nameOf).join("・");
    const me = X.G.self, h = X.H.find((y) => y.id === x.householdId), md = V().monthDay(x), tie = TIES.find((t) => t.id === x.tie);
    return [me && me.id !== x.id ? V().kin(X.P, me.id, x.id, X.G) : me && "自分", h ? h.name : tie && tie.label, md && `${+md.slice(0, 2)}/${+md.slice(3)}生まれ`].filter(Boolean).join("・") || "未分類";
  }
  /** 一人（一軒）の行。go があれば押せる。 */
  function lineOf(kind, x, X, { go, end } = {}) {
    const b = node(html`<button type="button" class="sc-cand" data-id="${x.id}"><span class="sc-row-main"><span class="sc-row-text">${nameOf(x)}</span><span class="sc-tag">${sayOf(kind, x, X)}</span></span>${end ? html`<span class="sc-end is-word">${end}</span>` : go ? icon("chevron") : ""}</button>`);
    if (go) { b.addEventListener("click", go); return b; }
    const d = document.createElement("div");
    d.className = b.className; d.dataset.id = x.id; d.append(...b.childNodes);
    return d;
  }

  /* ---------------- どこの人（家・親戚・友人・＋家） ---------------- */

  /** 札の値（家の id・kin・friend・null）→ 記録の欄。何も選ばずに足した人は「未分類」（tie: none）。もう居る人の空は空のまま。 */
  const placeRec = (v, isNew) => (TIES.some((t) => t.id === v) ? { householdId: null, tie: v } : { householdId: v || null, tie: v || !isNew ? null : "none" });
  const placeAt = (p) => p.householdId || (TIES.some((t) => t.id === p.tie) ? p.tie : null);
  function placeChips(host, get, set) {
    const me = L().list("people").find((p) => (p.roles || []).includes("self")), own = (h) => (me && me.householdId === h.id ? 1 : 0);
    const H = L().list("households").sort((a, b) => own(a) - own(b));
    S().pickChips(host, [...H.map((h) => ({ id: h.id, label: h.name })), ...TIES], get, set, true, { ...S().ADD_HOUSE, label: "家" });
  }

  /* ---------------- ＋で足す紙 ---------------- */

  /** 名前 → 候補（押せばその人を使う）→ どこの人 → 追加。返すのは { id, label, rec }（やめたら null）。skip＝候補に出さない id、extra＝作るときに足す欄。 */
  function addSheet(kind, { what, extra, place = isP(kind), skip } = {}) {
    return new Promise((done) => {
      const X = kit(), no = new Set(skip ? skip() : []), all = X.of(kind).filter((x) => !x.deathDate && !no.has(x.id)), box = S().madeBox();
      let where = null, out = null;
      const body = node(html`<div class="sc-form sc-new">
        <label class="field"><span class="field-label">名前</span><input class="input js-input" autocomplete="off" enterkeyhint="done"></label>
        <div class="field is-wrap js-cand-f" hidden><span class="field-label">候補</span><div class="sc-cands js-cand"></div></div>
        ${place ? html`<div class="field is-wrap"><span class="field-label">どこの人</span><div class="js-place"></div></div>` : ""}
      </div>`);
      const foot = node(html`<div class="btn-row"><button type="button" class="btn btn-soft js-cancel grow">キャンセル</button><button type="button" class="btn btn-primary js-ok grow">追加</button></div>`);
      const $ = (q) => body.querySelector(q), inp = $(".js-input"), ok = foot.querySelector(".js-ok");
      const h = KN.ui.sheet({ title: `${what}を追加`, content: body, footer: foot, guard: false, as: "dialog", onClose: () => { box.end(out && !out.old ? "up" : false); done(out); } });
      const give = (r, old) => { out = { id: r.id, label: nameOf(r), rec: r, old }; h.close(); };
      const near = (q) => (!q ? [] : isP(kind) ? V().findPeople(all, q).map((x) => x.person) : all.filter((x) => V().nameKey(x.name).includes(V().nameKey(q))));
      const paint = () => {
        const q = inp.value.trim(), hits = V().sameAs(all, { displayName: q }).map((x) => x.x), xs = [...new Set([...hits, ...near(q)])].slice(0, 4);
        $(".js-cand-f").hidden = !xs.length;
        $(".js-cand").replaceChildren(...xs.map((x) => lineOf(kind, x, X, { go: () => { KN.motion.fire("select"); give(x, true); } })));
        ok.textContent = xs.length ? "新しく追加" : "追加";
      };
      const make = (more) => {
        const name = inp.value.trim();
        give((isP(kind) ? S().newPerson(name, { ...(place ? placeRec(where, true) : {}), ...(extra || {}), ...more }) : S().newHouse(name, more)).rec, false);
      };
      const submit = async () => {
        const name = inp.value.trim();
        if (!name) { inp.focus(); return; }
        const hits = V().sameAs(all, { displayName: name }).filter((x) => x.full), r = hits.length ? await ask(kind, hits.map((x) => x.x)) : { more: {} };
        if (r) { if (r.use) give(r.use, true); else make(r.more); }
      };
      inp.addEventListener("input", paint);
      inp.addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); submit(); } });
      ok.addEventListener("click", submit);
      foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
      if (place) placeChips($(".js-place"), () => where, (v) => { where = v; });
    });
  }

  /** 足す前の問い：同じ人か、別の人か。返すのは { use: その人 }・{ more: 足す欄 }（別の人。次から訊かないよう控える）・null（閉じた）。 */
  function ask(kind, xs) {
    return new Promise((done) => {
      const X = kit(), say = SAY[kind], list = node(html`<div class="act-list sc-same"></div>`);
      let out = null;
      const h = KN.ui.sheet({ title: `${say.same}ですか？`, content: list, as: "dialog", onClose: () => done(out) });
      const put = (lead, label, sub, v) => {
        const b = node(html`<button type="button" class="act-row"><span class="act-main"><span class="act-label">${label}</span>${sub ? html`<span class="act-sub">${sub}</span>` : ""}</span></button>`);
        b.prepend(lead);
        b.addEventListener("click", () => { out = v; KN.motion.fire("select"); h.close(); });
        list.append(b);
      };
      xs.slice(0, 4).forEach((x) => put(F().face(x, 40, X.fo), nameOf(x), sayOf(kind, x, X), { use: x }));
      put(node(html`<span class="act-ico">${icon("plus")}</span>`), `${say.other}として追加`, "", { more: { notSame: xs.map((x) => x.id) } });
    });
  }
  /** 新しい一件に同じ名の人・家が居れば訊く。居なければすぐ { more: {} }。 */
  function check(kind, rec) {
    const hits = V().sameAs(L().list(kind), rec);
    return hits.length ? ask(kind, hits.map((h) => h.x)) : null;
  }
  /** 居る人・家 x へ、書いた一件を合わせる（空いていた欄と並びだけ）。戻す関数と、直した一件を返す。 */
  function into(kind, x, rec) {
    const p = V().fuse(x, rec, isP(kind) ? {} : { owner: x.owner }), back = S().undoPatch(x, p);
    return { now: Object.keys(p).length ? L().update(kind, x.id, p) : x, undo: () => L().update(kind, x.id, back) };
  }

  /* ---------------- 統合の紙・分け直し ---------------- */

  const own = (p) => ["self", "spouse", "child"].find((r) => (p.roles || []).includes(r));
  /** その人・家（ids のどれか）の出てくる記録の数。 */
  function countOf(kind, ids) {
    const on = new Set(ids), n = (shelf, f) => L().list(shelf).filter(f).length, who = (x) => (x.personIds || []).some((i) => on.has(i)), at = (x) => on.has(x.householdId);
    const me = isP(kind) ? who : at, t = KN.util.todayKey(), g = n("gifts", me);
    const xs = [...L().list("interactions").filter(me), ...L().list("events").filter(me),
      ...L().list("trips").filter(isP(kind) ? (x) => [...(x.souvenirs || []), ...(x.toshidama || [])].some((r) => r && on.has(r.personId)) : at)], soon = xs.filter((x) => (x.end || x.start || x.date || "9") >= t).length;
    const m = xs.length - soon + (isP(kind) ? n("words", (x) => on.has(x.childId)) : 0);
    return { n: g + soon + m, say: [!isP(kind) && [n("people", at), "人"], [g, "件", "贈り物"], [soon, "件", "予定"], [m, "件", "記録"]].filter((x) => x && x[0]).map(([k, u, l]) => `${l || ""}${k}${u}`).join("・") };
  }
  /** 残すほうを先に：わが家の人 → つながり・家・誕生日・写真のあるほう → 記録の多いほう → 先に入れたほう。 */
  function order(kind, a, b, X) {
    const w = (x) => (isP(kind) ? (own(x) ? 100 : 0) + (X.G.g.get(x.id) || []).length * 10 + (x.householdId ? 20 : 0) + (V().monthDay(x) ? 5 : 0) + (x.kana ? 2 : 0)
      : X.P.filter((p) => p.householdId === x.id).length * 10 + (x.address ? 5 : 0)) + (x.photo ? 5 : 0) + countOf(kind, [x.id]).n;
    return [a, b].sort((x, y) => w(y) - w(x) || String(x.createdAt).localeCompare(String(y.createdAt)));
  }
  /** 統合の紙：二人の行・名前と食い違う欄の札・呼び名・記録の数。hint＝「同じ人？」から開いた（左のボタンが「別の人」）。 */
  function mergeSheet(kind, aId, bId, { hint } = {}) {
    const X = kit(), get = (id) => X.of(kind).find((x) => x.id === id), a = get(aId), b = get(bId);
    if (!a || !b) return null;
    const [keep, from] = order(kind, a, b, X), say = SAY[kind], names = [...new Set([keep, from].map(nameOf))], pick = {};
    /* 名は、姓まであるほうを選んでおく。 */
    pick.name = names.length > 1 && /\s/.test(names[1].trim()) && !/\s/.test(names[0].trim()) ? names[1] : names[0];
    const house = (id) => (X.H.find((h) => h.id === id) || {}).name || "", day = (x) => (x.birthDate || "").replace(/-0?/g, "/") || V().monthDay(x).replace("-", "/").replace(/^0/, "").replace("/0", "/");
    const body = node(html`<div class="sc-form sc-merge"><div class="field is-wrap"><span class="field-label">${say.two}</span><div class="sc-cands js-two"></div></div></div>`);
    const row = (label, v) => { const f = node(html`<div class="field ${typeof v === "string" ? "" : "is-wrap"}"><span class="field-label">${label}</span></div>`); f.append(typeof v === "string" ? node(html`<span class="field-out">${v}</span>`) : v); body.append(f); return f; };
    const chips = (label, items, get0, set) => { const host = node(html`<div></div>`); row(label, host); S().pickChips(host, items, get0, set, false); };
    body.querySelector(".js-two").append(...[keep, from].map((x) => lineOf(kind, x, X, { end: countOf(kind, [x.id]).say })));
    if (names.length > 1) chips("名前", names.map((n) => ({ id: n, label: n })), () => pick.name, (v) => { pick.name = v; paint(); }); else row("名前", names[0]);
    let alias = null;
    if (isP(kind)) {
      alias = row("呼び名", "");
      /* どちらにもあって食い違う欄だけ、札で選ぶ。 */
      if (keep.householdId && from.householdId && keep.householdId !== from.householdId) {
        pick.householdId = keep.householdId;
        chips("家", [keep, from].map((x) => ({ id: x.householdId, label: house(x.householdId) })), () => pick.householdId, (v) => { pick.householdId = v; });
      } else if (keep.householdId || from.householdId) row("家", house(keep.householdId || from.householdId));
      if (day(keep) && day(from) && day(keep) !== day(from)) {
        let at = keep.id;
        const put = (x) => { pick.birthDate = x.birthDate || null; pick.birthMonthDay = x.birthDate ? null : x.birthMonthDay || null; };
        put(keep);
        chips("誕生日", [keep, from].map((x) => ({ id: x.id, label: day(x) })), () => at, (v) => { at = v; put(v === keep.id ? keep : from); });
      } else if (day(keep) || day(from)) row("誕生日", day(keep) || day(from));
    }
    const sum = countOf(kind, [keep.id, from.id]).say;
    if (sum) row("記録", sum);
    const paint = () => {
      if (!alias) return;
      const al = V().fuse(keep, from, pick).aliases || keep.aliases || [];
      alias.lastElementChild.textContent = al.join("、");
      alias.hidden = !al.length;
    };
    paint();
    const foot = node(html`<div class="btn-row"><button type="button" class="btn btn-soft js-no grow">${hint ? say.other : "キャンセル"}</button><button type="button" class="btn btn-primary js-ok grow">統合</button></div>`);
    const h = KN.ui.sheet({ title: isP(kind) ? "人物を統合" : "家を統合", content: body, footer: foot, guard: false });
    foot.querySelector(".js-no").addEventListener("click", () => {
      h.close();
      if (!hint) return;
      const was = from.notSame || [];
      L().update(kind, from.id, { notSame: [...was, keep.id] });
      KN.ui.toast(`${say.other}として残しました`, { action: { label: "元に戻す", onClick: () => L().update(kind, from.id, { notSame: was }) } });
    });
    foot.querySelector(".js-ok").addEventListener("click", () => {
      h.close();
      if (!L().merge(kind, from.id, keep.id, V().fuse(keep, from, pick))) return;
      KN.motion.fire("save");
      KN.ui.toast("統合しました", { action: { label: "元に戻す", onClick: () => L().split(kind, from.id) } });
    });
    return h;
  }
  /** 統合する相手を選ぶ紙（同じ名の人が先。さがせる）。 */
  function pickSheet(kind, id) {
    const X = kit(), me = X.of(kind).find((x) => x.id === id);
    if (!me) return null;
    const all = X.of(kind).filter((x) => x.id !== id && !(isP(kind) && own(x) && own(me) && own(x) !== own(me)));
    const first = V().sameAs(all, me).map((x) => x.x), rest = all.filter((x) => !first.includes(x)).sort(isP(kind) ? S().byFamily : (a, b) => String(a.name).localeCompare(String(b.name), "ja"));
    const body = node(html`<div class="sc-form"><label class="field"><span class="field-label">検索</span><input class="input js-q" type="search" autocomplete="off" enterkeyhint="search"></label>
      <div class="field is-wrap"><span class="field-label">候補</span><div class="sc-cands js-list"></div></div></div>`);
    const inp = body.querySelector(".js-q"), list = body.querySelector(".js-list");
    let h = null;
    const paint = () => {
      const q = inp.value.trim(), xs = !q ? [...first, ...rest] : isP(kind) ? V().findPeople(all, q).map((x) => x.person) : all.filter((x) => V().nameKey(x.name).includes(V().nameKey(q)));
      list.replaceChildren(...(xs.length ? xs.map((x) => lineOf(kind, x, X, { go: () => { h.close(); mergeSheet(kind, id, x.id); } })) : [node(html`<p class="sc-none">見つかりません</p>`)]));
    };
    inp.addEventListener("input", paint);
    paint();
    h = KN.ui.sheet({ title: `${SAY[kind].same}を選択`, content: body, guard: false });
    return h;
  }
  /** 分け直す（「元に戻す」で、また同じ形に統合）。 */
  function split(kind, m) {
    const patch = Object.fromEntries(Object.entries(m.mergeBack || {}).map(([k, b]) => [k, b.now]));
    if (!L().split(kind, m.id)) return;
    KN.motion.fire("save");
    KN.ui.toast("統合を解除しました", { action: { label: "元に戻す", onClick: () => L().merge(kind, m.id, m.mergedInto, patch) } });
  }
  /** 紙の⋯に足す候補：統合・（統合した相手ごとに）解除。away は紙を閉じる手（閉じられなければ false）。 */
  function menuOf(kind, id, away = () => true) {
    const go = (f) => () => { if (away() !== false) f(); };
    return [...(L().list(kind).length > 1 ? [{ id: "merge", icon: "link", label: `${SAY[kind].same}を統合`, onPick: go(() => pickSheet(kind, id)) }] : []),
      ...L().merged(kind, id).map((m) => ({ id: "split", icon: "minus", label: "統合を解除", sub: nameOf(m), onPick: go(() => split(kind, m)) }))];
  }

  /* ---------------- 人物の頭「同じ人？」 ---------------- */

  let memo = null;
  /** 同じ名の組（人・家）。記録が動いたときだけ数え直す。 */
  function pairs() {
    const v = KN.store.version();
    if (!memo || memo.v !== v) memo = { v, people: V().samePairs(L().list("people").filter((p) => !p.deathDate)), households: V().samePairs(L().list("households")) };
    return memo;
  }
  /** その人・家と同じ名の相手の id（無ければ null）。 */
  function twinOf(kind, id) { const p = pairs()[kind].find((x) => x.some((y) => y.id === id)); return p ? p.find((y) => y.id !== id).id : null; }
  /** 人物の頭の段。組が無ければ null。 */
  function pairsPart(fo) {
    const one = (kind) => ([a, b]) => {
      const lead = node(html`<span class="sc-stack"></span>`);
      lead.append(...[a, b].map((x) => F().face(x, 40, fo)));
      return F().row({ lead, title: `${nameOf(a)}・${nameOf(b)}`, attrs: { pair: `${a.id},${b.id}` }, go: () => mergeSheet(kind, a.id, b.id, { hint: true }) });
    };
    const p = pairs(), out = [];
    for (const kind of ["people", "households"]) if (p[kind].length && !KN.store.replica()) out.push(S().plainPart(`${SAY[kind].same}？`, S().rowsOf(p[kind].slice(0, 3).map(one(kind)))));
    out.forEach((x) => x.classList.add("sc-pairs"));
    return out;
  }

  KN.socialSame = { addSheet, ask, check, into, mergeSheet, pickSheet, menuOf, twinOf, pairsPart, placeChips, placeRec, placeAt, sayOf, kit };
})();
