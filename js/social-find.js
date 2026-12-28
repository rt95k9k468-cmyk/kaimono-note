/* social をさがす（docs/social/screen.md「さがす」）。上の帯の虫めがねも、ぜんぶをさがす（js/search-all.js）も、ここを引く。
   照らすのは入れた字だけ：その一件の字・相手と家の名（ふりがな・別名も）。連絡先の番号は照らさない。空白で区切ると、ぜんぶ入っているもの。
   計算で出る予定（誕生日など）は探さない——その人の頁にある。記録は増やさない。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node } = KN.util;
  const L = () => KN.store.social;
  const S = () => KN.screens.social;
  const V = () => KN.social;
  const F = () => KN.socialFace;
  const G = () => KN.socialLog;

  const MAX = 30;
  /* 字でない欄：番号・日・決まった符丁・つながり。近況（updates）は記録の一件として別に出す。 */
  const SKIP = /(^id|Ids?|At|On|Off|Key|Date|Day)$|^(date|start|end|time|due|status|source|kind|direction|wallet|nameOn|owner|visibility|region|scope|type|roles|relations|flags|greetings|thanks|returnPolicy|returnStage|photo|contacts|updates)$/;
  function texts(x, out = []) {
    if (typeof x === "string") out.push(x);
    else if (Array.isArray(x)) for (const y of x) texts(y, out);
    else if (x && typeof x === "object") for (const k of Object.keys(x)) if (!SKIP.test(k)) texts(x[k], out);
    return out;
  }

  /* 棚ごとの出し方：[棚, 名, 絵, 題, 押した先]。連絡先と置き場所は中身も照らすが、出すのは名前だけ（その面と同じ）。 */
  const O = () => KN.socialOps;
  const REST = [
    ["lists", (x) => x.list || "リスト", "checklist", (x) => x.text, (x) => page(() => S().openList(x.list || "リスト"))],
    ["spots", (x) => (x.kind === "takeout" ? "テイクアウト" : "行きたい所"), "map-pin", (x) => x.name, (x) => () => O().spotSheet(x.id)],
    ["agenda", () => "相談したいこと", "chat", (x) => x.text, (x) => () => O().agendaSheet(x.id)],
    ["decisions", () => "決めたこと", "seal", (x) => x.text, (x) => () => O().decideSheet(x.id)],
    ["info", () => "連絡先と置き場所", "phone", (x) => x.label, (x) => () => O().infoSheet(x.id)],
    ["words", () => "ことば", "quote", (x) => x.text, (x, X) => () => KN.socialKids.wordSheet(X.P.get(x.childId) || {}, x)],
    ["inbox", () => "メモ", "tray", (x) => x.text, (x) => () => KN.socialHome.addSheet({ memo: x })],
  ];
  /** 人・家・リストの頁へ（ほかの席からなら social へ移ってから）。 */
  const page = (go) => () => { S().toSocial(); go(); };

  /** [{ label, n, list: [{ title, sub, day, go, row() }], dated }]。並びは 人・家・やること・これから・記録・リスト・メモ。
      o.todo … social に切り替えた用事も（social の面だけ。ぜんぶをさがす は、やることの段が持っている）。 */
  function hits(raw, o) {
    const fk = KN.util.foldKana, said = String(raw || "").trim().split(/\s+/).map((w) => V().bareName(w) || w), ws = said.map(fk).filter(Boolean);
    if (!ws.length) return [];
    const X = G().kit(), H = new Map(X.fo.houses.map((h) => [h.id, h])), out = [];
    const all = (xs) => { const s = fk(xs.filter(Boolean).join("\n")); return ws.every((w) => KN.yomi.alts(w).some((a) => s.includes(a))); };
    const homeName = (id) => (H.get(id) || {}).name;
    const names = (ids) => (ids || []).flatMap((i) => { const p = X.P.get(i); return p ? [p.displayName, p.kana, ...(p.aliases || []), homeName(p.householdId)] : []; });
    const put = (label, list, dated) => { if (list.length) out.push({ label, list, dated }); };
    const plain = (lead, title, sub, go, id) => ({ title, sub, go, row: () => F().row({ lead: lead(), title, sub, go, attrs: { id } }) });
    /** 名前でなく書いた字で当たったときは、その字を副に。 */
    const why = (x) => texts(x).find((s) => fk(s).includes(ws[0])) || "";

    /* 人：名前 → 続柄（「お母さん」で 母・義母）→ 書いた字。 */
    const live = X.fo.people.filter((p) => !p.deathDate), me = live.find((p) => (p.roles || []).includes("self")), gr = me && V().graph(X.fo.people), kws = said.map((w) => fk(w.replace(/^お/, "") || w));
    const kin = (p) => (me && me.id !== p.id && V().kin(X.fo.people, me.id, p.id, gr)) || "", kins = (p, k) => (k ? [k, ...V().kinWords(X.fo.people, me.id, p.id, gr)].map(fk) : []);
    const seen = new Set(), once = (xs) => xs.filter(([p]) => !seen.has(p.id) && seen.add(p.id));
    put("人物", [...once(V().findPeople(live, raw).map((x) => [x.person, x.hit || homeName(x.person.householdId)])),
      ...once(live.map((p) => [p, kin(p)]).filter(([p, k]) => kins(p, k).some((x) => kws.every((w) => x.includes(w))))),
      ...once(live.filter((p) => all([...texts(p), homeName(p.householdId)])).map((p) => [p, why(p) || homeName(p.householdId)]))]
      .map(([p, sub]) => plain(() => F().face(p, 40, X.fo), p.displayName, sub || "", page(() => S().openPerson(p.id)), p.id)));
    put("家", X.fo.houses.filter((h) => all(texts(h))).map((h) => plain(() => F().face(h, 40, X.fo), h.name, fk(h.name).includes(ws[0]) ? "" : why(h), page(() => S().openHouse(h.id)), h.id)));

    /* 一件の行は これから・記録 と同じ。渡した物の行は自前の字なので、題と副はここで引く。 */
    const one = (soon) => (x) => { const y = G().say(x, X, soon); return { title: y.title, sub: [!soon && !y.title.includes(y.act || "") && y.act, y.sub].filter(Boolean).join("・"), day: x.date, go: () => G().openOf(x), row: () => G().rowOf(x, X, { soon }) }; };
    const fits = (soon) => (x) => { const y = G().say(x, X, soon); return all([y.title, y.sub, ...(x.kind === "note" ? [] : x.kind === "todo" ? [x.rec.memo, ...(x.rec.subs || []).map((s) => s.title)] : texts(x.rec)), ...names(G().whoOf(x)), homeName(G().houseOf(x))]); };
    const todo = L().list("suggestions").filter((s) => (s.source === "manual" || s.source === "ai") && s.status !== "done" && all([...texts(s), ...names([s.targetPersonId]), homeName(s.targetHouseholdId)]));
    const later = L().list("holds").filter((x) => all(texts(x)));
    const mine = o && o.todo ? KN.socialTodo.future(X.t).filter((x) => !KN.socialTodo.isEv(x.rec)) : [];
    put("やること", [...mine.filter((x) => fits(true)(x)).map((x) => ({ ...one(true)(x), row: () => G().rowOf(x, X, { soon: true, day: true }) })), ...todo.map((s) => plain(() => F().ped("misc", 40, "check"), s.title, s.dueDate ? KN.util.formatDay(s.dueDate) : "", () => KN.socialHome.todoSheet(s.id), s.id)),
      ...later.map((x) => plain(() => F().ped("misc", 40, "clock"), x.text, "あとで", () => KN.socialTies.holdSheet(x.id), x.id))]);

    put("今後の予定", G().future(X.t, o).filter((x) => x.kind !== "death" && !mine.some((m) => m.id === x.id) &&fits(true)(x)).map(one(true)), true);
    put("記録", G().past(X.t, o).filter(fits(false)).map(one(false)), true);

    const idea = L().list("gifts").filter((g) => g.direction === "idea" && all([...texts(g), ...names(g.personIds), homeName(g.householdId)]))
      .map((g) => plain(() => F().ped("gift", 40, "hand-gift"), g.item, ["ほしい物", G().whoSay(g.personIds, X)].filter(Boolean).join("・"), () => S().giftSheet(g.id), g.id));
    put("リスト・メモ", [...idea, ...REST.flatMap(([shelf, label, ico, title, go]) => L().list(shelf).filter((x) => all([label(x), ...texts(x), ...(shelf === "words" ? names([x.childId]) : [])]))
      .map((x) => plain(() => F().ped("misc", 40, ico), title(x), label(x), go(x, X), x.id)))]);
    return out;
  }

  /** さがした結果の面。多い段は 30件まで出し、残りは畳む。 */
  function face(raw) {
    const t = KN.util.todayKey(), w = node(html`<div class="sc-finds"></div>`);
    const rows = (g, xs) => (g.dated ? F().years(xs.map((x) => [x.day, x.row()]), t) : S().rowsOf(xs.map((x) => x.row())));
    for (const g of hits(raw, { todo: true })) {
      const sec = S().partOf("", g.label, html`<span class="sc-n">${String(g.list.length)}</span>`);
      sec.append(rows(g, g.list.slice(0, MAX)));
      if (g.list.length > MAX) sec.append(KN.socialHome.fold("", `ほか${g.list.length - MAX}件`, () => rows(g, g.list.slice(MAX))));
      w.append(sec);
    }
    if (!w.childElementCount) w.append(node(html`<p class="sc-none">見つかりませんでした</p>`));
    return w;
  }

  KN.socialFind = { hits, face };
})();
