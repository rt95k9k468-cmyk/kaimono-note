/* social の「記録」と、自分で入れた予定（docs/social/screen.md「骨組み」）。
   日付が先なら これから、過ぎたら 記録——同じ一件が、日が過ぎれば書き直さずに移る。棚は増やさず・写さず、毎回引く。
   会う・会ったの紙（もらった物・あげた物も一度に）もここ。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon } = KN.util;
  const L = () => KN.store.social;
  const S = () => KN.screens.social;
  const V = () => KN.social;
  const F = () => KN.socialFace;
  const T = () => KN.socialTies;
  const Z = () => KN.socialTodo;
  const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;

  /* ---------------- 計算（記録に書かない） ---------------- */

  /** 丸で済ませた会か（doneAt）。済ませたあと先の日へ動かしたら、また これから。 */
  const met = (x) => !!x.doneAt && isDay(x.date) && KN.util.dayKey(new Date(x.doneAt)) >= x.date;
  /** やりとりは これから か。先の日のものと、今日の分は「予定」で入れたか前の日までに入れたもの（今日会って今日書いたものは記録）。 */
  const ahead = (x, t) => x.date > t || (x.date === t && !met(x) && (x.planned === true || KN.util.dayKey(new Date(x.createdAt)) < t));
  const tripEnd = (x) => (isDay(x.end) ? x.end : x.start);

  /** 自分で入れた これから。[{ kind: meet・trip・gift・event・anniv・death（命日）, id, date（決まっていなければ null）, rec }]、日の近い順（日なしは後ろ）。
      渡す物は、日が過ぎても「あげた」にするまで残る。o.todo … social に切り替えた やること（kind: todo）も。頼むのは social の面だけ。 */
  function future(t, o) {
    const out = [], put = (kind, date, rec) => out.push({ kind, id: rec.id, date, rec });
    for (const x of L().list("interactions")) if (isDay(x.date) && ahead(x, t)) put("meet", x.date, x);
    for (const x of L().list("trips")) if (!isDay(x.start)) put("trip", null, x); else if (tripEnd(x) >= t) put("trip", x.start > t ? x.start : t, x);
    for (const g of L().list("gifts")) if (g.direction === "planned") put("gift", isDay(g.date) ? g.date : null, g);
    for (const e of L().list("events")) if (isDay(e.date) && e.date > t) put("event", e.date, e);
    /* 名前をつけた記念日（設定の annivs。家のページで足す）は、次の一度だけ。 */
    for (const a of L().settings().annivs || []) put("anniv", a.date > t ? a.date : KN.socialOps.nextMd(a.date.slice(5), t), a);
    /* 毎年の命日。年忌（一周忌・三回忌…）の年は行事のほうに出るので重ねない。 */
    for (const p of L().list("people")) if (isDay(p.deathDate) && p.deathDate < t) {
      const d = KN.socialOps.nextMd(p.deathDate.slice(5), t);
      if (!V().memorials(p.deathDate).some((m) => m.date === d)) put("death", d, p);
    }
    if (o && o.todo) out.push(...Z().future(t));
    return out.sort((a, b) => String(a.date || "9").localeCompare(String(b.date || "9")) || String(a.rec.time || "9").localeCompare(String(b.rec.time || "9")));
  }

  /** 済んだこと。kind は meet・gift（もらった／あげた）・event・trip・note（近況）・did（済にした用事の「したこと」）。新しい順、日の無いものは最後。o は future と同じ。 */
  function past(t, o) {
    const out = [], put = (kind, date, rec, more) => out.push({ kind, id: rec.id, date: isDay(date) ? date : null, rec, ...(more || {}) });
    for (const x of L().list("interactions")) if (!(isDay(x.date) && ahead(x, t))) put("meet", x.date, x);
    for (const g of L().list("gifts")) if (g.direction === "received" || g.direction === "given") put("gift", g.date, g);
    for (const e of L().list("events")) if (!(isDay(e.date) && e.date > t)) put("event", e.date, e);
    for (const x of L().list("trips")) if (isDay(x.start) && tripEnd(x) < t) put("trip", x.start, x);
    for (const p of L().list("people")) (p.updates || []).forEach((u, i) => { if (u && u.text) put("note", u.date, p, { i, text: u.text }); });
    for (const s of L().list("suggestions")) if (s.status === "done" && s.memo) put("did", KN.util.dayKey(new Date(s.doneAt || s.updatedAt)), s);
    if (o && o.todo) out.push(...Z().past(t));
    return out.sort((a, b) => String(b.date || "0").localeCompare(String(a.date || "0")) || String(b.rec.createdAt || "").localeCompare(String(a.rec.createdAt || "")));
  }
  /** その一件に出る人と家。帰省は、行き先の家の人（写さず引く）とお土産の相手。 */
  const tripWho = (r) => [...new Set([...L().list("people").filter((p) => T().atTrip(r, p)).map((p) => p.id), ...(r.souvenirs || []).map((s) => s.personId)])];
  const whoOf = (x) => (x.kind === "note" || x.kind === "death" ? [x.rec.id] : x.kind === "did" ? [x.rec.targetPersonId].filter(Boolean) : x.kind === "trip" ? tripWho(x.rec) : x.kind === "todo" ? x.ln.personIds : x.rec.personIds || []);
  const houseOf = (x) => x.kind === "todo" ? x.ln.householdId : x.rec.householdId || x.rec.targetHouseholdId || null;

  /* ---------------- 一件の字と行 ---------------- */

  /** 行を組む材料（一度だけ引く）。me はその人の頁（自分の名は書かない）。 */
  const kit = (me) => { const people = L().list("people"), houses = L().list("households"); return { t: KN.util.todayKey(), P: new Map(people.map((p) => [p.id, p])), fo: { people, houses }, me }; };
  /** 二人以上で、その家の人みんななら、その家。 */
  function homeOf(ids, X) {
    const ps = (ids || []).map((i) => X.P.get(i)).filter(Boolean), h = ps.length > 1 && ps[0].householdId;
    return (h && ps.every((p) => p.householdId === h) && X.fo.people.every((p) => p.householdId !== h || p.deathDate || ids.includes(p.id)) && X.fo.houses.find((x) => x.id === h)) || null;
  }
  /** 相手の字：その家の人みんななら家の名、三人まで名前（同じ名字は二度書かない「森山 茂・恵子」）、四人からは「二人 ほか◯人」、二人からは名の終わりの括弧を省く。人の頁（X.me）では、ほかの人を「◯◯も」。 */
  function whoSay(ids, X) {
    const home = homeOf(ids, X), full = L().settings().maskNames === true, all = (ids || []).filter((i) => i !== X.me).map((i) => X.P.get(i)).filter(Boolean).map((p, i, ps) => (ps.length > 1 && !full ? (p.displayName || "").replace(/^(.+?)[（(][^（(）)]+[）)]$/, "$1") : p.displayName || ""));
    const ns = all.map((n, i) => { const at = n.indexOf(" ") + 1; return !full && i && at && all[i - 1].startsWith(n.slice(0, at)) ? n.slice(at) : n; });   // 続柄で出すときは、名の全部が要る
    return home ? home.name : `${ns.length > 3 ? `${ns.slice(0, 2).join("・")} ほか${ns.length - 2}人` : ns.join("・")}${X.me && ns.length ? "も" : ""}`;
  }
  /** 相手の顔：その家の人みんななら家（写真のある人が居れば一人ずつ）、ほかは一人ずつ。居なければ null。 */
  function faceOf(ps, X) {
    const all = homeOf(ps.map((p) => p.id), X);
    return F().faces(all && (all.photo || !ps.some((p) => p.photo)) ? [all] : ps, 40, X.fo);
  }
  /* 記録の一語と絵（行の副の頭）。 */
  const ACTS = { received: ["gift", "もらった"], given: ["hand-gift", "あげた"], planned: ["hand-gift", "渡す予定"], idea: ["hand-gift", "候補"], meet: ["users-three", "会った"], trip: ["suitcase", ""], note: ["chat", "近況"], did: ["check", "完了"] };
  /** 一件の字と絵：{ k 種類の色, ico, title, sub, pill, ps 相手, act 一語, amt 額 }。soon は これから の言い方。daily も同じ字を使う。 */
  function say(x, X, soon) {
    if (x.kind === "todo") return Z().say(x, X);
    const r = x.rec, act = (ACTS[x.kind === "gift" ? r.direction : x.kind] || [])[1] || "", whole = X.me && r.householdId && !(r.personIds || []).length, ps = whole ? [] : whoOf(x).filter((i) => i !== X.me).map((i) => X.P.get(i)).filter(Boolean);
    const out = (k, ico, title, sub, pill, more) => ({ k, ico, title, sub: sub.filter(Boolean).join("・"), pill, ps, act, home: whole ? X.fo.houses.find((h) => h.id === r.householdId) : null, ...more });   // 人の頁でも、家ぐるみの一件は家の顔（残りの家族の顔にしない）
    if (x.kind === "meet") {
      /* 題の無い会は「◯◯と会う」。名の終わりの括弧（「仮名さん（◯◯ちゃんの母）」）は副へ（題が二段になり、終わりの一字だけ落ちる）。 */
      const who = whoSay(r.personIds, X), cut = ps.length === 1 && !r.summary && !X.me && L().settings().maskNames !== true && /^(.+?)[（(]([^（(）)]+)[）)]$/.exec(who), asks = soon ? [...new Set(ps.flatMap((p) => p.askNext || []))].filter(Boolean).slice(0, 3) : [];
      return out("meet", "users-three", r.summary || `${who && !X.me ? `${cut ? cut[1] : who}と` : ""}${soon ? "会う" : "会った"}`, [cut && cut[2], soon && r.time, (r.summary || X.me) && who, r.place !== who && r.place], asks.length ? asks.map((a) => [a, "none"]) : null);
    }
    if (x.kind === "trip") {
      const m = T().tripLine(r);
      return out("meet", "suitcase", r.name || "帰省", [isDay(r.end) && `${md(r.start)}〜${md(r.end)}`, soon && m.book && (m.book > X.t ? `予約 ${md(m.book)}から` : ""), m.souvenirs && `お土産${m.souvenirs}件`]);
    }
    if (x.kind === "event") { const known = T().EVENT_KINDS.some((k) => k.id === r.kind), l = T().kindLabel(r.kind);
      return out(F().kind(`event.${r.kind}`), null, known ? l : r.memo || l, [whoSay(r.personIds, X), known ? r.memo : r.memo && l]); }
    if (x.kind === "note") return out("misc", "chat", x.text, [!X.me && r.displayName]);
    if (x.kind === "anniv") { const n = +x.date.slice(0, 4) - +r.date.slice(0, 4); return out("cele", null, r.label, [n > 0 && `${n}年目`]); }
    if (x.kind === "death") return out("misc", null, "命日", [X.me ? "" : r.displayName, `${+x.date.slice(0, 4) - +r.deathDate.slice(0, 4)}年`]);
    if (x.kind === "did") return out(F().kind(r), "check", r.memo, [r.title, whoSay([r.targetPersonId], X)]);
    const home = !X.me && !ps.length && X.fo.houses.find((h) => h.id === r.householdId), who = whoSay(r.personIds, X) || (home && home.name), why = r.item && r.item !== r.occasion && r.occasion !== "その他" && r.occasion;
    return soon ? out("gift", "hand-gift", r.item || r.occasion, [X.me ? "渡す予定" : who ? `${who}へ` : "渡す予定", why, X.me && who])
      : out("gift", ACTS[r.direction][0], r.item || r.occasion, X.me ? [why, who] : [who, why], S().giftPill(r), { home, amt: S().yen(r.amount) });
  }
  /** 会の日だけを動かす（行の小窓から）。紙と同じく、同じ日だった物の日も合わせ、今日へ動かした予定には印（ahead）。戻す関数を返す。 */
  function moveMeet(id, date) {
    const d = L().get("interactions", id), t = KN.util.todayKey(), gs = L().list("gifts").filter((g) => g.meetId === id && g.date === d.date);
    L().update("interactions", id, { date, ...(ahead(d, t) && date === t ? { planned: true } : {}) });
    gs.forEach((g) => L().update("gifts", g.id, { date }));
    return () => { L().update("interactions", id, { date: d.date, planned: d.planned === true }); gs.forEach((g) => L().update("gifts", g.id, { date: d.date })); };
  }
  /** 会う予定を済ませる（daily の升と札の丸）。記録の「会った」になる。 */
  function meetDone(id, name) {
    const undo = () => L().update("interactions", id, { doneAt: null });
    L().update("interactions", id, { doneAt: new Date().toISOString() });
    KN.ui.toast(`「${name}」を完了しました`, { actions: [{ label: "元に戻す", onClick: undo }, { label: "編集", onClick: () => meetSheet(id) }] });
  }
  /** 帰省・記念日・命日の丸：その日のぶんだけ済ませる（daily の今日の面から退くだけ。予定や記録の読みは変えない）。欄は doneAt、命日は人の deathDoneAt。 */
  const stampOf = (x) => (x.kind === "death" ? x.rec.deathDoneAt : x.rec.doneAt) || null;
  const dayDone = (x, day) => ["trip", "anniv", "death"].includes(x.kind) && !!stampOf(x) && KN.util.dayKey(new Date(stampOf(x))) === day;
  function stamp(x, at) {
    if (x.kind === "anniv") L().setSettings({ annivs: (L().settings().annivs || []).map((a) => (a.id === x.id ? { ...a, doneAt: at } : a)) });
    else if (x.kind === "death") L().update("people", x.id, { deathDoneAt: at });
    else L().update({ trip: "trips", meet: "interactions" }[x.kind], x.id, { doneAt: at });
  }
  function dayTick(x, name) {
    const was = stampOf(x);
    stamp(x, new Date().toISOString());
    KN.ui.toast(`「${name}」を完了しました`, { action: { label: "元に戻す", onClick: () => stamp(x, was) } });
  }
  /** その一件の紙を開く。 */
  const openOf = (x) => ({ meet: () => meetSheet(x.id), trip: () => T().tripSheet(x.id), event: () => T().eventSheet(x.id), gift: () => S().giftSheet(x.id),
    anniv: () => KN.socialOps.annivSheet(x.id), death: () => S().openPerson(x.id), note: () => S().noteSheet(L().get("people", x.id), x.i), did: () => S().memoOf(x.id), todo: () => KN.screens.todo.open(x.id) })[x.kind]();
  /** 一行。soon は これから の形（左に種類の台・右に相手の顔）、無ければ記録の形（recRow）。o.day が false なら日を出さない。 */
  function rowOf(x, X, o) {
    const soon = o && o.soon, todo = x.kind === "todo";
    if (todo && soon) return Z().row(x, X, o);
    const y = soon && say(x, X, true), li = soon ? F().row({ lead: F().ped(y.k, 34, y.art || y.ico), title: y.title, sub: y.sub, pill: y.pill, end: faceOf(y.ps.length ? y.ps : [y.home].filter(Boolean), X), go: () => openOf(x), attrs: { kind: x.kind, id: x.id } }) : recRow(x, X, o);
    KN.ui.rowMenu(li, () => (todo ? KN.screens.todo.rowMenu(x.id, li) : KN.socialMenus.fact(x, li)));
    return o && o.go ? li : KN.keep.copy(li, x);
  }
  /** 記録の一行：左に相手の顔（人の頁と相手の無いものは種類の絵）、題、副は 絵と一語（もらった・会った…。題が言えば絵だけ。続く字も無ければ副は出さない）から、右に額と日。go は押した先。 */
  function recRow(x, X, { go, day } = {}) {
    const y = say(x, X), face = !X.me && faceOf(y.ps.length ? y.ps : [y.home].filter(Boolean), X), pic = F().pic(y.ico || F().picOf({ anniv: "anniv.wedding", death: "event.death" }[x.kind] || `event.${x.rec.kind}`));
    const act = y.act && !y.title.includes(y.act) ? html`<b>${y.act}</b>` : "";
    return F().row({ lead: face || F().ped(y.k, 40, y.art || String(pic)), title: y.title, sub: act || y.sub ? html`${face || act ? html`<span class="sc-act-w">${face ? pic : ""}${act}</span> ` : ""}${F().bits(y.sub)}` : "",
      pill: y.pill, end: F().side(y.amt, day !== false && x.date), go: go || (() => openOf(x)), cls: "is-rec", attrs: { kind: x.kind, id: x.id, date: x.date || "", ...(x.kind === "gift" ? { dir: x.rec.direction } : {}) } });
  }

  const giftRow = (g, X, o) => recRow({ kind: "gift", id: g.id, rec: g, date: isDay(g.date) ? g.date : null }, X || kit(), o);

  /* ---------------- 記録の面（人・家の「すべて見る」も同じ形） ---------------- */

  const DIRS = [["all", "すべて"], ["meet", "会った"], ["received", "もらった"], ["given", "あげた"]], STEP = 80, FEW = 6;
  /* 見方・絞り込み・見はじめの月（from）・出した件数は記録ではない（読み直すと戻る）。鍵は、記録の面が ""、人・家の記録はその id。 */
  const views = new Map();
  const fresh = (of) => views.set(of, { dir: "all", f: {}, from: null, shown: STEP }).get(of), viewOf = (of) => views.get(of) || fresh(of);

  function pass(x, home, { dir, f }) {
    if (dir === "meet" ? x.kind !== "meet" && x.kind !== "trip" : dir !== "all" && !(x.kind === "gift" && x.rec.direction === dir)) return false;
    return (!f.person || whoOf(x).includes(f.person)) && (!f.house || houseOf(x) === f.house || whoOf(x).some((i) => home.get(i) === f.house))
      && (!f.occasion || x.rec.occasion === f.occasion) && (!f.year || String(x.date || "").slice(0, 4) === f.year);
  }

  /* 同じ日・同じきっかけで、品の名の無い贈り物が三件から：一行に束ねる（お年玉を14人に渡した日が14行にならない）。お礼の残る物は束ねない（見落とす）。 */
  const bare = (g) => (!g.item || g.item === g.occasion) && !S().giftPill(g);
  function packs(list) {
    const key = (x) => (x.kind === "gift" && x.date && bare(x.rec) ? [x.date, x.rec.direction, x.rec.occasion].join("|") : ""), by = new Map(), out = [];
    for (const x of list) { const k = key(x); if (k) by.set(k, [...(by.get(k) || []), x]); }
    for (const x of list) { const k = key(x), xs = by.get(k); if (!xs || xs.length < 3) out.push(x); else if (xs[0] === x) out.push({ kind: "pack", id: k, date: x.date, rec: x.rec, xs }); }
    return out;
  }
  const sumOf = (xs) => xs.reduce((n, x) => n + (+x.rec.amount || 0), 0);
  function packRow(x, X) {
    const ids = [...new Set(x.xs.flatMap(whoOf))], ps = ids.map((i) => X.P.get(i)).filter(Boolean), n = sumOf(x.xs), act = ACTS[x.rec.direction];
    const li = F().row({ lead: faceOf(ps, X) || F().ped("gift", 40, act[0]), title: x.rec.occasion, sub: html`<span class="sc-act-w">${F().pic(act[0])}<b>${act[1]}</b></span> ${F().bits(whoSay(ids, X) || `${x.xs.length}件`)}`,
      end: F().side(n ? S().yen(n) : "", x.date), go: () => packSheet(x.id), cls: "is-rec", attrs: { kind: "pack", id: x.id, date: x.date, dir: x.rec.direction } });
    return KN.keep.copy(li, [x.id, x.xs.map((y) => [y.id, y.rec.updatedAt])]);
  }
  /** 束の中：一件ずつ。直せばその場で替わる。id は「日|向き|きっかけ」、keep は出す物（子どもの頁：その子の分だけ）。 */
  function packSheet(id, keep) {
    const [date, way, occ] = id.split("|"), body = node(html`<div class="sc-form sc-plan"><ul class="card sc-rows"></ul></div>`);
    const paint = () => { const X = kit(), xs = past(X.t).filter((x) => x.kind === "gift" && x.date === date && x.rec.direction === way && x.rec.occasion === occ && (!keep || keep(x.rec))); body.firstChild.replaceChildren(...xs.map((x) => rowOf(x, X, { day: false }))); return xs.length; };
    paint();
    const h = KN.ui.sheet({ title: `${occ} ${KN.util.formatDay(date)}`, content: body, guard: false }), off = KN.store.subscribe(() => { if (!body.isConnected) off(); else if (!paint()) { off(); h.close(); } });
  }
  const listed = (xs, X) => S().rowsOf(xs.map((x) => (x.kind === "pack" ? packRow(x, X) : rowOf(x, X))));

  /** 年と月の一枚：記録のある月だけ押せる。 */
  function ymSheet(list, go) {
    const has = new Set(list.map((x) => (x.date || "").slice(0, 7)).filter(Boolean)), years = [...new Set([...has].map((k) => k.slice(0, 4)))].sort().reverse();
    const body = node(html`<div class="sc-yms">${years.map((y) => html`<section aria-label="${+y}年"><h3>${KN.util.figured(`${+y}年`)}</h3><div>${Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, "0")}`).map((k) => html`<button type="button" class="chip" data-ym="${k}" ${has.has(k) ? "" : "disabled"}>${+k.slice(5)}月</button>`)}</div></section>`)}</div>`);
    const h = KN.ui.sheet({ title: "年と月", content: body, guard: false });
    body.addEventListener("click", (e) => { const b = e.target.closest("[data-ym]"); if (b && !b.disabled) { KN.motion.fire("select"); h.close(); go(b.dataset.ym); } });
  }

  /** 絞り込みの紙：だれ・きっかけ・年。選ぶたびに後ろの一覧と、下の「◯件を表示」が替わる（開いているあいだに面が組み直されていたら、面ごと）。 */
  function filterSheet({ w, v, all, home, paint, of }) {
    const box = node(html`<div class="sc-form sc-filter"></div>`), foot = node(html`<div class="btn-row"><button type="button" class="btn btn-soft js-clear">解除</button><button type="button" class="btn btn-primary js-ok grow"></button></div>`);
    const used = (pick) => [...new Set(all.flatMap(pick).filter(Boolean))], rank = (o) => V().OCCASIONS.indexOf(o) + 1 || 99;
    const tell = () => { v.shown = STEP; v.from = null; foot.lastElementChild.textContent = `${paint()}件を表示`; if (!w.isConnected) S().render(); foot.firstElementChild.disabled = !Object.values(v.f).some(Boolean); }, set = (key) => (x) => { v.f = { ...v.f, [key]: x }; };
    const field = (key, label) => { const el = node(html`<div class="field is-wrap" data-f="${key}"><span class="field-label">${label}</span><div></div></div>`); box.append(el); return el.lastElementChild; };
    const build = () => {
      box.replaceChildren();
      const only = new Set(used((x) => [...whoOf(x), houseOf(x), ...whoOf(x).map((i) => home.get(i))]));
      if (!of && only.size > 1) KN.socialWho.pick(field("who", "だれ"), { get: () => v.f.person || null, set: set("person"), home: { get: () => v.f.house || null, set: set("house") }, self: true, only, title: "だれ", onChange: tell });
      const times = new Map(); for (const x of all) if (x.kind === "gift") times.set(x.rec.occasion, (times.get(x.rec.occasion) || 0) + 1);
      const occs = used((x) => (x.kind === "gift" ? [x.rec.occasion] : [])).sort((a, b) => rank(a) - rank(b)).map((o) => ({ id: o, label: o })), years = used((x) => [String(x.date || "").slice(0, 4)]).sort().reverse().map((y) => ({ id: y, label: `${y}年` }));
      const way = (key) => ({ get: () => v.f[key] || null, set: (x) => { set(key)(x); tell(); } });
      if (years.length > 1 || v.f.year) S().fewChips(field("year", "年"), years, years.slice(0, 6).map((i) => i.id), way("year"));
      if (occs.length > 1 || v.f.occasion) KN.socialWho.plates(field("occasion", "きっかけ"), occs, { ...way("occasion"), top: [...times].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([o]) => o), title: "きっかけ" });
    };
    build(); tell();
    const h = KN.ui.sheet({ title: "絞り込み", content: box, footer: foot, guard: false });
    foot.lastElementChild.addEventListener("click", () => h.close());
    foot.firstElementChild.addEventListener("click", () => { v.f = {}; KN.motion.fire("select"); build(); tell(); });
  }

  /** 記録：すべて｜会った｜もらった｜あげた → 効いている条件（×で外す）と件数 → 月ごとに一枚。月の見出しを押すと年と月へ跳ぶ。最初の見出しの右に、並び（新しい順｜古い順。端末に残る）と「絞り込み」、贈り物なら「合計」。
      of … 人か家の id（その人・その家の記録だけ）。 */
  function logFace(of = "") {
    const v = viewOf(of), X = kit(L().get("people", of) ? of : undefined), home = new Map(X.fo.people.map((p) => [p.id, p.householdId])), mine = of && withOf(of, X);
    const all = past(X.t, { todo: true }).filter((x) => !of || mine(x));
    if (!all.length) return null;
    const w = node(html`<div class="sc-log" data-dir="${v.dir}"></div>`), on = node(html`<div class="sc-on" hidden></div>`), host = node(html`<div class="js-list"></div>`);
    w.append(S().segOf(DIRS, v.dir, (d) => { v.dir = d; v.shown = STEP; v.from = null; S().render(); }), on, host);
    const old = () => L().settings().logOld === true, ymOf = (x) => (x.date || "").slice(0, 7);
    const link = (cls, label, ico, go) => { const b = node(html`<button type="button" class="sc-h-link ${cls}">${label}${icon(ico)}</button>`); b.addEventListener("click", go); return b; };
    const tags = (hit) => {
      const name = { person: (i) => (X.P.get(i) || {}).displayName, house: (i) => (X.fo.houses.find((h) => h.id === i) || {}).name, year: (y) => `${y}年`, occasion: (o) => o }, set = Object.entries(v.f).filter(([, x]) => x), ways = new Set(hit.map((x) => (x.kind === "gift" ? x.rec.direction : "")));
      on.hidden = !set.length;
      on.replaceChildren(...set.map(([k, x]) => { const s = name[k](x) || "", b = node(html`<button type="button" class="chip is-on" data-f="${k}" aria-label="${s}の絞り込みを解除">${s}${icon("close")}</button>`); b.addEventListener("click", () => { v.f = { ...v.f, [k]: null }; v.shown = STEP; v.from = null; KN.motion.fire("select"); paint(); }); return b; }),
        node(html`<span>${hit.length}件${ways.size === 1 && sumOf(hit) ? `・${S().yen(sumOf(hit))}` : ""}</span>`));
    };
    function paint() {
      const hit = all.filter((x) => pass(x, home, v)), list = packs(old() ? [...hit.filter((x) => x.date).reverse(), ...hit.filter((x) => !x.date)] : hit), at = v.from ? list.findIndex((x) => x.date && (old() ? ymOf(x) >= v.from : ymOf(x) <= v.from)) : 0;
      const start = Math.max(0, at), cut = list.slice(start, start + v.shown), mon = new Map();
      for (const x of cut) mon.set(ymOf(x), [...(mon.get(ymOf(x)) || []), x]);
      const secs = [...mon].map(([ym, xs], i, ms) => {
        const sec = node(html`<section class="sc-part sc-log-mon"></section>`), h = ym ? F().head(ym, X.t, i && ms[i - 1][0]) : node(html`<h3 class="sc-wk-h is-year"><span>日付なし</span></h3>`);
        if (ym && hit.length > 20) { const b = node(html`<button type="button" class="sc-ym"></button>`); b.append(...h.childNodes, node(icon("chevron-down"))); b.addEventListener("click", () => ymSheet(hit, (k) => { v.from = k; v.shown = STEP; paint(); const sc = KN.app.scrollerOf(document.getElementById("screen-social")); if (sc) sc.scrollTop = 0; })); h.append(b); }
        sec.append(h, listed(xs, X));
        return sec;
      });
      if (!secs.length) secs.push(node(html`<section class="sc-part"><h3 class="sc-wk-h is-year"></h3><p class="sc-none">見つかりませんでした</p></section>`));
      const ends = node(html`<span class="sc-h-ends"></span>`), n = Object.values(v.f).filter(Boolean).length;   // 特大の字で入りきらなければ、三つとも次の段へ
      if (!of && (v.dir === "received" || v.dir === "given")) ends.append(link("js-total", "合計", "chevron", () => S().toFace("expense")));
      ends.append(link("js-order", old() ? "古い順" : "新しい順", "updown", () => { L().setSettings({ logOld: !old() }); KN.motion.fire("select"); v.shown = STEP; paint(); }), link("sc-filter-btn", `絞り込み${n ? ` ${n}` : ""}`, "chevron-down", () => filterSheet({ w, v, all, home, paint, of })));
      secs[0].querySelector(".sc-wk-h").append(ends);
      const more = (cls, label, go) => { const d = node(html`<div class="sc-pad"><button type="button" class="btn btn-soft ${cls}">${label}</button></div>`); d.firstChild.addEventListener("click", go); return d; };
      if (start) secs.unshift(more("js-newest", old() ? "最初の記録へ" : "最新の記録へ", () => { v.from = null; v.shown = STEP; paint(); }));
      if (list.length > start + v.shown) secs.push(more("js-older", `${old() ? "次" : "以前"}の記録を表示`, () => { v.shown += STEP * 2; paint(); }));
      tags(hit);
      host.replaceChildren(...secs);
      return hit.length;
    }
    paint();
    return w;
  }

  /** その人・その家の一件か（人は出る人、家は家ぐるみの物とその家の人の物）。 */
  function withOf(id, X) {
    if (X.P.has(id)) return (x) => whoOf(x).includes(id);
    const ids = new Set(X.fo.people.filter((p) => p.householdId === id).map((p) => p.id));
    return (x) => houseOf(x) === id || whoOf(x).some((i) => ids.has(i));
  }
  /** 人・家の頁の「記録」：新しい FEW 件と「すべて見る」（その人・家だけの記録の頁）。 */
  function logOf(id, X) {
    const list = packs(past(X.t, { todo: true }).filter(withOf(id, X)));
    if (!list.length) return null;
    const w = node(html`<div class="sc-mylog"></div>`);
    w.append(F().years(list.slice(0, FEW).map((x) => [x.date, x.kind === "pack" ? packRow(x, X) : rowOf(x, X)]), X.t, true));
    return { el: w, n: list.reduce((n, x) => n + (x.xs ? x.xs.length : 1), 0), more: list.length > FEW };
  }

  /* ---------------- 会う・会った の紙 ---------------- */

  const ALL = "*";
  /** 会う予定・会った記録を一枚で：内容・日と時刻・だれと・場所・もらった物とあげた物（何件でも一度に）・メモ。
      物は贈り物の棚に一件ずつ入れ、meetId で結ぶ（欠けてよい欄。移行なし）。preset.planned は「予定」から開いたとき。 */
  function meetSheet(id, preset, also) {
    const t = KN.util.todayKey(), d = (id && L().get("interactions", id)) || { personIds: [], ...(preset || {}) }, plan = id ? ahead(d, t) : !!d.planned;
    const ids = new Set(d.personIds || []), P = L().list("people").filter((p) => !p.deathDate || ids.has(p.id)).sort(S().byFamily), X = kit();
    const had = id ? L().list("gifts").filter((g) => g.meetId === id) : [], lines = [];
    let occ = (had[0] || {}).occasion || null, occMine = !!occ, h = null;
    const body = node(html`
      <div class="sc-form sc-plan sc-meet">
        <div class="field is-wrap js-who-f"><span class="field-label">だれと</span><div class="js-who"></div></div>
        <label class="field"><span class="field-label">内容</span>
          ${KN.ui.line("js-sum", d.summary, "next")}</label>
        <div class="sc-two">
          <label class="field"><span class="field-label">日付</span>
            <input type="hidden" class="input js-date" data-when="day" data-chips="${plan ? "next" : "past"}" aria-label="日付" value="${d.date || (plan ? "" : t)}"></label>
          <label class="field"><span class="field-label">時刻</span>
            <input type="hidden" class="input js-time" data-when="time" data-clear data-len=".js-mins" aria-label="時刻" value="${d.time || ""}">
            <input type="hidden" class="js-mins" value="${d.minutes || ""}"></label>
        </div>
        <label class="field"><span class="field-label">場所</span>
          ${KN.ui.line("js-place", d.place)}</label>
        <div class="field is-wrap"><span class="field-label">${plan ? "渡す物" : "贈り物"}</span><ul class="card sc-rows js-had" hidden></ul><div class="js-lines"></div>
          <div class="chip-row js-adds">${(plan ? [["planned", "渡す物"]] : [["received", "もらった物"], ["given", "あげた物"]]).map(([k, l]) => html`<button type="button" class="chip" data-dir="${k}">${icon("plus")}${l}</button>`)}</div></div>
        <div class="field is-wrap js-occ-f" hidden><span class="field-label">きっかけ</span><div class="js-occ"></div></div>
        <label class="field"><span class="field-label">メモ</span>
          <textarea class="input js-memo" rows="2" autocomplete="off">${d.memo || ""}</textarea></label>
      </div>
    `);
    const $ = (q) => body.querySelector(q), nameOf = (i) => (P.find((p) => p.id === i) || {}).displayName || "";
    if (had.length) {
      const ul = $(".js-had");
      ul.hidden = false;
      /* 押すと、この紙を外を押したのと同じに閉じて（書きかけは確かめる）贈り物の紙へ。 */
      ul.append(...had.map((g) => giftRow(g, X, { day: false, go: () => { const n = KN.ui.sheetsOpen(); (h.tryClose || h.close)(); if (KN.ui.sheetsOpen() < n) S().giftSheet(g.id); } })));
    }
    const sayWho = (x) => `${x.who === ALL ? (ids.size > 1 ? "みんな" : nameOf([...ids][0]) || "だれか") : nameOf(x.who)}${x.dir === "received" ? "から" : "へ"}`;
    const paintWho = () => { for (const x of lines) { if (x.who !== ALL && !ids.has(x.who)) x.who = ALL; x.el.querySelector(".js-lw").textContent = sayWho(x); } };
    const paintOcc = () => {
      $(".js-occ-f").hidden = !lines.length;
      if (!occMine) occ = V().parseGift($(".js-sum").value, { people: [], households: [], today: t }).occasion || occ;
      KN.socialWho.plates($(".js-occ"), S().OCCS, { get: () => occ, set: (v) => { occ = v; occMine = true; }, top: S().occTop(), title: "きっかけ" });
    };
    /** 物を一行：だれから／へ（押すと選び直す）・品物・金額。もらった物は、まだ行の無い人から順に。 */
    function addLine(way, who) {
      const same = lines.filter((x) => x.dir === way), free = [...ids].find((i) => !same.some((x) => x.who === i));
      const x = { dir: way, who: who || way === "received" ? who || free || (same.length ? same[same.length - 1].who : ALL) : ALL };
      x.el = node(html`<div class="sc-line" data-dir="${way}"><button type="button" class="chip js-lw" aria-haspopup="menu"></button><input class="input js-li" placeholder="品物" aria-label="品物" autocomplete="off" enterkeyhint="next">
        <input class="input js-la" placeholder="金額" aria-label="金額" inputmode="numeric" autocomplete="off" enterkeyhint="next"><button type="button" class="icon-btn is-sm js-lx" aria-label="この行を削除">${icon("close")}</button></div>`);
      x.el.querySelector(".js-lw").addEventListener("click", (e) => {
        if (!ids.size) { KN.ui.toast("先に「だれと」を選択してください"); return; }
        KN.ui.popMenu(e.currentTarget, [...[...ids].map((i) => ({ label: nameOf(i), onPick: () => { x.who = i; paintWho(); } })), ...(ids.size > 1 ? [{ label: "みんな", onPick: () => { x.who = ALL; paintWho(); } }] : [])]);
      });
      x.el.querySelector(".js-lx").addEventListener("click", () => { lines.splice(lines.indexOf(x), 1); x.el.remove(); KN.motion.fire("select"); paintOcc(); });
      lines.push(x);
      $(".js-lines").append(x.el);
      paintWho(); paintOcc();
      x.el.querySelector(".js-li").focus();
    }
    $(".js-adds").addEventListener("click", (e) => { const b = e.target.closest("[data-dir]"); if (b) { KN.motion.fire("select"); addLine(b.dataset.dir); } });
    $(".js-sum").addEventListener("change", paintOcc);
    KN.socialWho.pick($(".js-who"), { ids, of: "interactions", title: "だれと", onChange: paintWho, add: (it) => S().join(P, it.rec) });
    const same = (x) => (x.personIds || []).some((i) => ids.has(i));
    for (const [q, f] of [[".js-sum", "summary"], [".js-place", "place"]]) KN.socialWho.recall($(q), () => KN.socialWho.wrote("interactions", f, same));
    for (const x of (preset || {}).lines || []) addLine(...x);   // 書きかけを戻すとき（下の draft）
    paintOcc();

    let made = [];
    const read = () => {
      const date = $(".js-date").value, summary = $(".js-sum").value.trim();
      if (!summary && !ids.size) { $(".js-sum").focus(); return null; }
      if (!date) { KN.ui.toast("日付を選択してください"); return null; }
      made = [];
      for (const x of lines) {
        const item = x.el.querySelector(".js-li").value.trim(), a = x.el.querySelector(".js-la"), amount = S().parseYen(a.value);
        if (amount === undefined) { a.focus(); KN.ui.toast("金額を読み取れませんでした"); return null; }
        if (item || amount != null) made.push({ dir: x.dir, who: x.who === ALL ? [...ids] : [x.who], item: item || "現金", amount });
      }
      const rec = { date, personIds: [...ids], summary };
      for (const [k, v] of [["time", $(".js-time").value], ["place", $(".js-place").value.trim()], ["memo", $(".js-memo").value.trim()]]) if (v || d[k]) rec[k] = v;
      const mins = rec.time ? Number($(".js-mins").value) || 0 : 0;   // 長さは任意。決めていない記録には欄を足さない
      if (mins || d.minutes) rec.minutes = mins || null;
      if (d.spotId) rec.spotId = d.spotId;   // 行きたい所から作った予定。過ぎれば「行った」（social-ops の wentDays）
      if (plan && date === t) rec.planned = true;   // 予定を今日へ直したときも。印が無いと、今日作った一件は「会った」に数える（ahead）
      return rec;
    };
    /* 物は会の一件を書いたあとに（結ぶ id が要る）。会の日を直したら、同じ日だった物の日も合わせる。戻す関数を返す。 */
    const after = (r) => {
      const add = made.map((m) => {
        const homes = [...new Set(P.filter((p) => m.who.includes(p.id)).map((p) => p.householdId || null))];
        return L().add("gifts", S().withFollow({ direction: m.dir, date: r.date, personIds: m.who, householdId: homes.length === 1 ? homes[0] : null, item: m.item, amount: m.amount,
          occasion: occ || "その他", nameOn: "couple", wallet: "shared", meetId: r.id })).id;
      });
      const move = d.date && d.date !== r.date ? had.filter((g) => g.date === d.date) : [];
      for (const g of move) L().update("gifts", g.id, { date: r.date });
      return () => { add.forEach((g) => L().remove("gifts", g)); for (const g of move) L().update("gifts", g.id, { date: g.date }); };
    };
    h = S().formSheet({ kind: "interactions", id, title: plan ? "予定" : "会った", body, read, also, after,
      watch: () => JSON.stringify([[...ids], occ, lines.map((x) => [x.who, x.el.querySelector(".js-li").value, x.el.querySelector(".js-la").value])]),
      draft: () => ({ ...preset, personIds: [...ids], lines: lines.map((x) => [x.dir, x.who]) }) });
    return h;
  }

  KN.socialLog = { ahead, met, meetDone, stampOf, dayDone, stamp, dayTick, future, past, whoOf, houseOf, kit, whoSay, packSheet, faceOf, say, openOf, moveMeet, rowOf, giftRow, logFace, logOf, withOf, fresh, meetSheet };
})();
