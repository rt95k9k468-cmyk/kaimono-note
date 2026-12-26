/* social に切り替えた やること（docs/social/screen.md「切り替えた用事」）。記録は daily の一件のまま、ここは引いて見せるだけ（写さない・移さない）。
   結びは やることの欄 `social: { personIds, householdId, about, of }`（store.js の linkField・todoLink）。紙・丸・長押しは daily の道をそのまま使う。
   socialLog の future・past には、頼まれたときだけ混ざる（{ todo: true }）——daily の重ね・知らせ・.ics・ぜんぶをさがす は、もう daily の側で持っている。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node } = KN.util;
  const L = () => KN.store.social, S = () => KN.screens.social, F = () => KN.socialFace, G = () => KN.socialLog, D = () => KN.screens.todo;
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
  const shift = (d, n) => KN.util.shiftDay(d, n);

  /* ---------------- 計算（記録に書かない） ---------------- */

  const isEv = (r) => r.kind === "event";
  const linked = () => KN.store.get().todos.filter((r) => r.social);
  const of = (r, date) => ({ kind: "todo", id: r.id, date, rec: r, ln: KN.store.todoLink(r) });
  /** 日の過ぎた予定（丸を押さなくても、過ぎれば済んだこと）。 */
  const over = (r, t) => isEv(r) && !r.repeat && !!r.due && (r.endDay || r.due) < t;
  /** 次に立つ日。くり返しの予定は次の一回、またがる予定の途中は今日。日が無ければ期限（どちらも無ければ null）。 */
  function nextOf(r, t) {
    if (!r.due) return r.deadline || null;
    if (!isEv(r)) return r.due;
    return r.repeat && r.repeat !== "after" ? KN.store.firstFallOn(r, r.due > t ? r.due : t) : r.due < t ? t : r.due;
  }
  /** 済んだ日：済ませた日。前の日のぶんを あとで押したら、その日。 */
  function wentOn(r) {
    const d = r.done && r.doneAt ? KN.util.dayKey(new Date(r.doneAt)) : null;
    return d && r.due ? (r.due < d ? r.due : d) : d || r.due || null;
  }
  /** これから：まだの用事（くり返しは次の一回だけ）。 */
  const future = (t) => linked().filter((r) => !r.done && !r.archived && !r.trace && !over(r, t)).map((r) => of(r, nextOf(r, t)));
  /** 済んだこと。くり返しの跡と「できなかった」は並べない。 */
  const past = (t) => linked().filter((r) => !r.trace && !r.skipped && (r.done || (!r.archived && over(r, t)))).map((r) => of(r, wentOn(r)));

  /** 連絡の目安に数える日 [{ personIds, date }]：済んだ日（くり返しの跡も）と、日を決めた先の日。相手が家だけなら、その家の人みんな。 */
  function seen() {
    const rs = linked(), out = [];
    if (!rs.length) return out;
    const t = KN.util.todayKey(), P = L().list("people");
    for (const r of rs) {
      const next = r.done || r.archived || !r.due ? null : nextOf(r, t);
      const date = r.skipped ? null : r.done ? wentOn(r) : !r.archived && over(r, t) ? r.due : next && next >= t ? next : null;
      if (!date) continue;
      const ln = KN.store.todoLink(r);
      if (ln.of && ln.of.includes("#")) continue;   // 準備（贈り物を決める）は、連絡したことにしない
      const personIds = ln.personIds.length ? ln.personIds : ln.householdId ? P.filter((p) => p.householdId === ln.householdId).map((p) => p.id) : [];
      if (personIds.length) out.push({ personIds, date });
    }
    return out;
  }

  /* ---------------- 日時を決める（of＝その用事そのもの：発生の鍵か「鍵#準備の id」。束は改行でつなぐ） ---------------- */

  const ofs = (r) => String((KN.store.todoLink(r) || {}).of || "").split("\n").filter(Boolean);
  let tied = null;
  /** 元の鍵 → { open まだの用事の id, done 済ませた用事の id }。やめた・できなかった・消したものは居ない＝元の行が戻る。 */
  function ties() {
    const v = KN.store.version();
    if (tied && tied.v === v) return tied.m;
    const m = new Map();
    for (const r of linked()) if (r.social.of && !r.skipped && (r.done || !r.archived)) for (const k of ofs(r)) m.set(k, { ...m.get(k), [r.done ? "done" : "open"]: r.id });
    tied = { v, m };
    return m;
  }
  /** 提案と同じ欄で：済ませていれば status、まだなら todoId。 */
  const tieOf = (key) => { const x = ties().get(key) || {}; return x.done ? { status: "done", todoId: null } : { todoId: x.open || null }; };
  /** お礼・お返しの用事を済ませた（on）・戻したとき、贈り物の欄も一緒に。戻す関数を返す（動かすものが無ければ null）。store.toggleTodo から。 */
  function advance(r, on) {
    const back = [];
    for (const k of ofs(r)) {
      const [, id, part] = /\|g:([^|]+)\|(thanks|return)$/.exec(k) || [], g = id && L().get("gifts", id), key = part === "thanks" ? "thanks" : "returnStage";
      if (!g || g.deletedAt || (on ? g[key] === "done" || g[key] === "skip" : g[key] !== "done")) continue;
      const p = { [key]: on ? "done" : null }, was = S().undoPatch(g, p);
      L().update("gifts", id, p);
      back.push(() => L().update("gifts", id, was));
    }
    return back.length ? () => back.forEach((f) => f()) : null;
  }
  /** daily の紙を、題・相手・期限と結びを入れて開く。xs … [{ s 発生, x 準備（あれば） }]（一行に束ねたものは一件の用事に）。 */
  function schedule(xs) {
    const { s, x } = xs[0], t = KN.util.todayKey(), keep = s.cardId === KN.socialView.KEEP, at = s.date || s.dueDate, uniq = (a) => [...new Set(a.filter(Boolean))];
    const gift = s.giftId && L().get("gifts", s.giftId), personIds = uniq(xs.flatMap((o) => (gift ? gift.personIds || [] : [o.s.personId]))), homes = uniq(xs.map((o) => !o.s.personId && o.s.householdId));
    const limit = keep ? [] : [x && at && Number.isFinite(x.offsetDays) && shift(at, x.offsetDays), s.dueDate, s.recId && !s.dueDate ? null : at];
    const own = s.giftId || s.recId && s.key.startsWith("rec:"), of = xs.flatMap((o) => (o.x ? [`${o.s.key}#${o.x.id}`] : o.s.giftId ? (o.s.giftIds || [o.s.giftId]).map((id) => o.s.key.replace(/\|g:[^|]+\|/, `|g:${id}|`)) : [o.s.key]));
    D().openNew({ focus: false, due: t, deadline: limit.find((d) => d && d >= t) || null,
      title: x ? `${x.text}（${s.title.replace(/（.*$/, "")}）` : keep ? `${s.name}に連絡` : S().sayOf(s).text,
      social: { ...(personIds.length ? { personIds } : {}), ...(!personIds.length && homes.length === 1 ? { householdId: homes[0] } : {}), ...(own || keep ? {} : { about: aboutOf(s) }), ...(keep ? {} : { of: uniq(of).join("\n") }) } });
  }

  /* ---------------- 行事（about＝準備と同じ鍵「カード|対象」） ---------------- */

  /** その発生の鍵。家ごとの行事（お歳暮ほか）はカードだけ——どの家かは相手が言う。 */
  const aboutOf = (s) => { const k = S().prepKey(s); return /\|h:/.test(k) ? s.cardId : k; };
  function belongs(ln, s) {
    if (!ln.about || ln.about !== aboutOf(s)) return false;
    if (!s.householdId || ln.about !== s.cardId || (!ln.personIds.length && !ln.householdId)) return true;
    return ln.householdId === s.householdId || ln.personIds.some((i) => (L().get("people", i) || {}).householdId === s.householdId);
  }
  function aboutName(ln) {
    if (!ln.about) return "";
    const [id, to] = ln.about.split("|"), card = KN.socialSeed.cards.find((c) => c.id === id), pid = (/^p:(.+)$/.exec(to || "") || [])[1];
    const p = pid && !ln.personIds.includes(pid) && L().get("people", pid);
    return card ? `${card.title}${p && !p.deletedAt ? `（${p.displayName}）` : ""}` : "";
  }
  const CLOSED = ["done", "skipThisYear", "fromNextYear", "never"];
  /** 選べる行事：始まったものと60日以内。同じ鍵は一つ。[{ id: about, label }] 日の近い順。 */
  function occasions() {
    const t = KN.util.todayKey(), end = shift(t, 60), m = new Map();
    const all = KN.socialRules.suggestionsOf(S().ruleCtx(), t, { all: true, horizon: 60 })
      .filter((s) => s.key && s.date && !s.giftId && !["manual", "ai"].includes(s.source) && s.cardId !== KN.socialView.KEEP && !CLOSED.includes(s.status) && (s.date <= end || s.startDate <= t))
      .sort((a, b) => a.date.localeCompare(b.date));
    for (const s of all) { const id = aboutOf(s); if (!m.has(id)) m.set(id, { id, label: s.personId && s.name ? `${s.title}（${s.name} ${md(s.date)}）` : s.title }); }
    return [...m.values()];
  }

  /* ---------------- 字と行 ---------------- */

  /** 一件の字と絵（socialLog.say と同じ形）。 */
  function say(x, X, bare) {
    const r = x.rec, ps = x.ln.personIds.filter((i) => i !== X.me).map((i) => X.P.get(i)).filter(Boolean), home = !x.ln.personIds.length && X.fo.houses.find((h) => h.id === x.ln.householdId);
    return { k: isEv(r) ? "cele" : "letter", ico: isEv(r) ? "calendar" : "check", title: r.title, sub: [r.time, G().whoSay(x.ln.personIds, X) || (home && home.name), !bare && aboutName(x.ln)].filter(Boolean).join("・"), pill: null, ps, home };
  }
  /** 一行。soon＝まだの用事：右に daily と同じ丸（終日の予定・先の予定には無い）。day＝やる日も丸薬で（日付の塊の外の行）。bare＝行事の紙の中（行事の名と左の絵は出さない）。 */
  function row(x, X, { soon, day, bare } = {}) {
    const r = x.rec, y = say(x, X, bare), one = y.ps.length === 1 ? y.ps[0] : !y.ps.length && y.home, T = F(), box = !!soon && !KN.store.replica() && (!isEv(r) || (!!r.time && !!x.date && x.date <= X.t));
    const pill = !soon ? null : [day && r.due && [md(x.date), T.near(x.date, X.t)], r.deadline && [`${md(r.deadline)}まで`, T.near(r.deadline, X.t)]].filter(Boolean);
    const li = T.row({ lead: bare ? null : one && (box || !soon) ? T.face(one, 40, X.fo) : T.ped(y.k, 40, y.ico), title: y.title, sub: y.sub, pill: pill && pill.length ? pill : null,
      end: box ? false : soon && one ? T.face(one, 24, X.fo) : null, go: () => D().open(r.id), cls: box ? "sc-act" : "", attrs: { kind: "todo", id: r.id } });
    KN.ui.rowMenu(li, () => D().rowMenu(r.id, li));
    if (!box) return li;
    T.dot(li, y.title, () => D().tick(r.id));
    D().holdSkip(li.querySelector(":scope > .check"), r.id);
    /* 長押し（できなかった）を決めた指の click は、組み直しで新しい丸に届く。 */
    li.addEventListener("click", (e) => { if (e.target.closest(".check") && D().held(r.id)) e.stopPropagation(); }, true);
    return li;
  }
  /** 日時を決めた用事の一行（行事の紙の「日時」）。まだの用事が無ければ null。 */
  function rowOfTie(s) {
    const X = G().kit(), id = tieOf(s.key).todoId, x = id && future(X.t).find((y) => y.id === id);
    return x ? row(x, X, { soon: true, day: true, bare: true }) : null;
  }
  /** 行事の紙の「準備」に出す行：まだの用事 → 済んだ用事（その回のぶんだけ＝行事の日の前後200日）。日時を決めた用事は、元の行（準備・「日時」）が言うので並べない。 */
  function rowsFor(s) {
    const X = G().kit(), at = s.date || s.dueDate, mine = (x) => belongs(x.ln, s) && !x.ln.of;
    const gone = past(X.t).filter((x) => mine(x) && at && x.date > shift(at, -200) && x.date < shift(at, 200));
    return [...future(X.t).filter(mine).sort((a, b) => String(a.date || "9").localeCompare(String(b.date || "9"))).map((x) => row(x, X, { soon: true, day: true, bare: true })),
      ...gone.map((x) => { const li = row(x, X, { bare: true }); li.classList.add("is-done"); return li; })];
  }

  /* ---------------- daily の側（升の顔・紙の「social」） ---------------- */

  /* 人と家の一覧は、升ごとに引かない（引くたびに棚ぜんぶの写しを作る）。 */
  let memo = null;
  const kit = () => { const v = KN.store.version(); return memo && memo.v === v ? memo.X : (memo = { v, X: G().kit() }).X; };
  /** social に人が居るか（居なければ、紙にも長押しにも出さない）。写しの端末では口を出さない。 */
  const can = () => !!L() && !KN.store.replica() && L().list("people").length > 0;
  /** 結びの顔：相手（一人目）・家・行事の絵。何も選んでいなければ null。 */
  function faceOf(link) {
    const ln = link && KN.store.todoLink({ social: link }), X = ln && kit(), x = ln && (X.P.get(ln.personIds[0]) || X.fo.houses.find((h) => h.id === ln.householdId));
    return x ? F().face(x, 24, X.fo) : ln && aboutName(ln) ? F().ped(F().kind(ln.about.split("|")[0]), 24) : null;
  }
  /** 結びの字：相手 → 家 → 行事。 */
  function nameOf(link) {
    const ln = KN.store.todoLink({ social: link }), X = kit();
    return G().whoSay(ln.personIds, X) || (X.fo.houses.find((h) => h.id === ln.householdId) || {}).name || aboutName(ln);
  }
  /** 升の顔に出る字と写真の見分け（socialDaily.sig へ）。 */
  function sig() {
    const rs = linked();
    if (!rs.length) return "";
    const X = kit(), ids = new Set(rs.flatMap((r) => { const ln = KN.store.todoLink(r); return [ln.personIds[0], ln.householdId]; }));
    return [L().settings().hidePhotos === true, ...[...X.fo.people, ...X.fo.houses].filter((x) => ids.has(x.id)).map((x) => [x.id, x.updatedAt])];
  }

  /** 相手と行事を選ぶ紙。押すたびに set(結び)。 */
  function pick(link, set) {
    const ln = KN.store.todoLink({ social: link || {} }), P = L().list("people").filter((p) => !p.deathDate || ln.personIds.includes(p.id)).sort(S().byFamily), H = L().list("households"), homes = new Set(H.map((h) => h.id));
    const ids = new Set([...ln.personIds, ln.householdId].filter(Boolean)), occ = occasions();
    let about = ln.about;
    if (about && !occ.some((o) => o.id === about)) occ.unshift({ id: about, label: aboutName(ln) || "行事" });
    const body = node(html`<div class="sc-form sc-link"><div class="field is-wrap"><span class="field-label">だれ</span><div class="js-who"></div></div><div class="field is-wrap js-occ-f"><span class="field-label">行事</span><div class="js-occ"></div></div></div>`);
    const put = () => set({ personIds: [...ids].filter((i) => !homes.has(i)), householdId: [...ids].find((i) => homes.has(i)) || null, about, of: ln.of });
    /* 家は一つだけ（あとから押したほう）。 */
    const onWho = () => { const hs = [...ids].filter((i) => homes.has(i)); if (hs.length > 1) ids.delete(hs[0]); put(); };
    S().fewChips(body.querySelector(".js-who"), [...S().whoItems(P), ...H.map((h) => ({ id: h.id, label: h.name }))], S().whoTop(P), { picked: ids, onChange: onWho, find: true });
    body.querySelector(".js-occ-f").hidden = !occ.length;
    S().fewChips(body.querySelector(".js-occ"), occ, occ.slice(0, 4).map((o) => o.id), { get: () => about, set: (v) => { about = v; put(); }, find: occ.length > 12 });
    return KN.ui.sheet({ title: "social", content: body });
  }

  KN.socialTodo = { isEv, future, past, seen, say, row, rowsFor, can, faceOf, nameOf, sig, pick, ties, tieOf, advance, schedule, rowOfTie };
})();
