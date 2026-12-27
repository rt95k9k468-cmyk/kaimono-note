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
  /** 日の過ぎた予定。over … 七日より前に過ぎて、丸を押さなくても済んだ側に置くもの（それまでは、これからに丸つきで残る）。 */
  const gone = (r, t) => isEv(r) && !r.repeat && !!r.due && (r.endDay || r.due) < t;
  const over = (r, t) => gone(r, t) && (r.endDay || r.due) < KN.util.shiftDay(t, -7);
  /** 次に立つ日。くり返しの予定は次の一回、またがる予定の途中は今日。日が無ければ期限（どちらも無ければ null）。 */
  function nextOf(r, t) {
    if (!r.due) return r.deadline || null;
    if (!isEv(r)) return r.due;
    return r.repeat && r.repeat !== "after" ? KN.store.firstFallOn(r, r.due > t ? r.due : t) : r.due < t && r.endDay >= t ? t : r.due;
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
      const date = r.skipped ? null : r.done ? wentOn(r) : !r.archived && gone(r, t) ? r.due : next && next >= t ? next : null;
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
  /** 選べる行事：始まったものと60日以内。同じ鍵は一つ。[{ id: about, label }] 日の近い順。打つたびに引かない（人が多いと一度 0.1〜2秒）。 */
  let occMemo = null;
  function occasions() {
    const v = KN.store.version(), t = KN.util.todayKey();
    if (!occMemo || occMemo.v !== v || occMemo.t !== t) occMemo = { v, t, xs: occasionsOf(t) };
    return occMemo.xs.slice();
  }
  function occasionsOf(t) {
    const end = shift(t, 60), m = new Map();
    const all = KN.socialRules.suggestionsOf(S().ruleCtx(), t, { all: true, horizon: 60 })
      .filter((s) => s.key && s.date && !s.giftId && !["manual", "ai"].includes(s.source) && s.cardId !== KN.socialView.KEEP && !CLOSED.includes(s.status) && (s.date <= end || s.startDate <= t))
      .sort((a, b) => a.date.localeCompare(b.date));
    for (const s of all) { const id = aboutOf(s); if (!m.has(id)) m.set(id, { id, label: s.personId && s.name ? `${s.title}（${s.name} ${md(s.date)}）` : s.title }); }
    return [...m.values()];
  }

  /* ---------------- 題から読む（手を一つ減らすだけ。結ぶのは、スイッチか札を押したとき） ----------------
     外すくらいなら読まない：二人に当たる名、前に同じ種類の字が続くもの（飛翔・校正）、後ろが 助詞・敬称・区切り でないもの（母子手帳・そらまめ）。 */

  const HON = "さん|くん|君|ちゃん|様|さま|先生", CALL = new RegExp(`^(?:${HON})`), STOP = "$|[\\s、,，・。.!?()「」『』/&:〜~-]";
  const TAIL = new RegExp(`^(?:${HON}|から|より|って|[にへをのでとがはもや]|${STOP})`), CLOSE = new RegExp(`^(?:${HON}|から|と|${STOP})`);
  /* 名にもなる、ありふれた一字（「海に行く」「花を買う」）は、敬称か「と・から」のときだけ。 */
  const PLAIN = /^[海空花桜葵光月星雪森林川山風愛心春夏秋冬虹]$/;
  const sort = (c) => (/[一-龯々]/.test(c) ? "漢" : /[ぁ-ゖ]/.test(c) ? "か" : /[ァ-ヶー]/.test(c) ? "カ" : /[a-z0-9]/i.test(c) ? "a" : "");
  const DAYS = [["annual.hahanohi", /母の日/], ["annual.chichinohi", /父の日/], ["annual.keiro", /敬老の日/], ["annual.oseibo", /お?歳暮/], ["annual.ochugen", /お?中元/], ["annual.otoshidama", /お?年玉/],
    ["annual.christmas", /クリスマス/], ["annual.nengajo", /年賀状/], ["annual.shochu", /暑中見舞い/], ["annual.zansho", /残暑見舞い/], ["annual.kanchu", /寒中見舞い/], ["annual.hinamatsuri", /ひな祭り|雛祭り/], ["age.birthday", /(?:お?誕生日|バースデー)/]];
  let words = null;
  /** 照らす字の表（長い順）：{ homes, people } の [字, id の並び, 種類]。種類は kin 続柄・last 姓だけ・name 名前。 */
  function wordsOf() {
    const v = KN.store.version();
    if (words && words.v === v) return words;
    const P = L().list("people"), H = L().list("households"), V = KN.social, X = V.graph(P), me = X.self, tbl = KN.socialAi.kinTable(P, H), homes = new Map(), people = new Map();
    const nk = (s) => String(s || "").normalize("NFKC").trim().toLowerCase(), put = (m, w, id, kind) => { if (!w) return; const x = m.get(w) || { ids: new Set(), kind }; x.ids.add(id); if (kind !== x.kind && kind === "name") x.kind = kind; m.set(w, x); };
    for (const h of H) { put(homes, nk(h.name), h.id); const n = nk(h.name); if (n && !/家|宅/.test(n)) put(homes, `${n}家`, h.id); }
    for (const p of P) {
      for (const n of [p.displayName, p.kana, ...(p.aliases || [])].map(nk)) {
        const ws = n.split(/[\s・]+/).filter(Boolean);
        if (!n || (n.length < 2 && sort(n) !== "漢")) continue;
        put(people, n, p.id, "name");
        if (ws.length < 2) continue;
        put(people, ws.join(""), p.id, "name"); put(people, ws[0], p.id, "last");
        if (ws[ws.length - 1].length > 1 || sort(ws[ws.length - 1]) === "漢") put(people, ws[ws.length - 1], p.id, "name");
        if (p.householdId && n === nk(p.displayName)) put(homes, `${ws[0]}家`, p.householdId);
      }
    }
    /* 続柄は、この人から見た呼び方だけ（「友人」「知人」では結ばない）。 */
    const kin = new Set(me ? P.flatMap((p) => [V.kin(P, me.id, p.id, X), ...V.kinWords(P, me.id, p.id, X)]) : []);
    for (const [k, ids] of Object.entries(tbl)) {
      const [, what, w] = /^(person|household):(.+)$/.exec(k) || [];
      if (what === "household" && /実家$/.test(w)) ids.forEach((id) => put(homes, w, id));
      if (what === "person" && (kin.has(w) || /^[長次三][男女]$/.test(w)) && !people.has(w)) people.set(w, { ids: new Set(ids), kind: "kin" });
    }
    const list = (m) => [...m].map(([w, x]) => [w, [...x.ids], x.kind]).sort((a, b) => b[0].length - a[0].length);
    return (words = { v, P, X, me, homes: list(homes), people: list(people) });
  }
  /** 題の相手と行事：{ personIds, householdId, about } の、読めたものだけ。何も読めなければ null。 */
  function whoIn(text) {
    if (!can()) return null;
    const W = KN.whenParse, raw = String(text || "").normalize("NFKC").trim(), w0 = W && raw ? W.parse(raw) : null, T = wordsOf();
    let t = (w0 && W.found(w0) && w0.title ? w0.title : raw).normalize("NFKC").toLowerCase();
    if (!t) return null;
    const eat = (i, n) => { t = t.slice(0, i) + " ".repeat(n) + t.slice(i + n); }, got = new Map(), mine = T.me && T.me.householdId;
    /** その字の立つ所（前と後ろの決まりを通ったもの）。 */
    const spots = (w, tail) => { const out = []; for (let i = t.indexOf(w); i >= 0; i = t.indexOf(w, i + 1)) { const b = t[i - 1] || ""; if (!(b && sort(b) && sort(b) === sort(w[0])) && tail.test(t.slice(i + w.length))) out.push(i); } return out; };
    let home = null, about = null;
    for (const [w, ids] of T.homes) for (const i of spots(w, TAIL)) {
      /* だれの実家か分からないもの（友人の実家・ご実家）は読まない。 */
      if (!(w === "実家" && /[のごお]$/.test(t.slice(0, i))) && ids.length === 1 && ids[0] !== mine) home = home || ids[0];
      eat(i, w.length);
    }
    const day = DAYS.map(([card, re]) => [card, re.exec(t)]).find(([, m]) => m);
    if (day) eat(day[1].index, day[1][0].length);
    /* 「妻の母」「健の母」は、その人から見た続柄。引けなければ、どちらも結ばない。 */
    for (const [w, ids, kind] of T.people) for (const i of spots(w, kind === "last" ? CALL : PLAIN.test(w) ? CLOSE : TAIL)) { got.set(i, { w, ids, kind }); eat(i, w.length); }
    const src = [...got].sort((a, b) => a[0] - b[0]), out = new Set();
    for (let n = 0; n < src.length; n++) {
      const [i, x] = src[n], prev = src[n - 1], own = x.kind === "kin" && /の[おご]?$/.test(t.slice(0, i));
      if (!own) { if (x.ids.length === 1) out.add(x.ids[0]); continue; }
      const from = prev && prev[1].ids.length === 1 && /^(?:さん|くん|君|ちゃん|様|さま)?の[おご]?$/.test(t.slice(prev[0] + prev[1].w.length, i)) ? prev[1].ids[0] : null;
      if (!from) continue;
      out.delete(from);
      const hit = T.P.filter((p) => p.id !== from && KN.social.kinWords(T.P, from, p.id, T.X).includes(x.w));
      if (hit.length === 1) out.add(hit[0].id);
    }
    if (T.me) out.delete(T.me.id);
    if (day) {
      const ps = [...out], xs = occasions().map((o) => o.id).filter((id) => id.split("|")[0] === day[0]), named = xs.filter((id) => ps.some((p) => id.endsWith(`|p:${p}`)));
      about = named.length === 1 ? named[0] : xs.length === 1 && (!ps.length || !/\|p:/.test(xs[0])) ? xs[0] : null;
    }
    const ln = { ...(out.size ? { personIds: [...out] } : {}), ...(home ? { householdId: home } : {}), ...(about ? { about } : {}) };
    return Object.keys(ln).length ? ln : null;
  }
  /** social で書いた用事の結び：題の相手 → 開いている人・家。相手が無くても切り替えてある（空の {}）。 */
  function linkFor(text, pre = {}) {
    const ids = pre.personIds || [];
    return whoIn(text) || (ids.length ? { personIds: ids.slice() } : pre.householdId ? { householdId: pre.householdId } : {});
  }
  /** social の「やることに追加」：はじめから切り替えてある daily の用事の紙。o … { title, due やる日, limit 期限, pre 相手（題に無いとき）, read 題の「いつ」を読む, about }。 */
  function write(o = {}, also) {
    const t = KN.util.todayKey();
    KN.app.ready("todo");
    D().openNew({ title: o.title || "", focus: !o.title, due: o.due || t, deadline: o.limit || null, still: !o.read, also: also || null, social: { ...linkFor(o.title, o.pre), ...(o.about ? { about: o.about } : {}) } });
  }

  /* ---------------- 形を替える・記録する ---------------- */

  /** social にしか無い欄を持つ形へ替えられる用事か（くり返し・済んだもの・「日時を決める」で入れたものは替えない）。 */
  const canTurn = (r) => !!r && !r.repeat && !r.trace && !r.done && !(r.social && r.social.of);
  /** 渡す物（gift）・帰省と旅行（trip）の紙を、用事の中身を入れて開く。保存したら元の用事を外し、元に戻すで両方戻る。 */
  function turn(id, as) {
    const r = KN.store.getTodo(id), P = L().list("people"), H = L().list("households");
    if (!canTurn(r)) return;
    const ln = KN.store.todoLink(r) || { personIds: [] }, card = String(ln.about || "").split("|")[0], c = { people: P, households: H, today: KN.util.todayKey() }, note = [r.memo, ...(r.subs || []).map((x) => x.title)].filter(Boolean);
    let back = null;
    const also = { save: () => { back = KN.store.removeTodo(id); }, undo: () => { if (back) back(); back = null; } };
    if (as === "gift") {
      const g = KN.social.parseGift(r.title, { ...c, tag: "予定" }), ids = ln.personIds.length ? ln.personIds : g.personIds, home = ln.householdId || (ids.length ? null : g.householdId);
      S().giftSheet(null, { direction: "planned", item: g.item || r.title, occasion: KN.socialRules.OCCASION[card] || g.occasion || "その他", personIds: ids, ...(home ? { householdId: home } : {}),
        ...(g.amount != null ? { amount: g.amount } : {}), date: r.deadline || r.due || null, memo: note.join("、") }, also);
      return;
    }
    const mine = (P.find((p) => (p.roles || []).includes("self")) || {}).householdId, home = ln.householdId || ln.personIds.map((i) => (P.find((p) => p.id === i) || {}).householdId).find((h) => h && h !== mine) || null;
    S().carrying(also, () => KN.socialTies.tripSheet(null, { name: KN.socialTies.noteOf(r.title, c) || r.title, start: r.due || null, end: r.endDay || null, householdId: home, plans: note }));
  }
  /** 済ませた一言の「記録する」：お礼・お返しはその贈り物、贈る行事は あげた物、帰省は帰省、相手が居れば 会った。書く所が無ければ null。 */
  function writeOf(x) {
    const ln = x.ln, keys = ofs(x.rec), card = String(ln.about || "").split("|")[0], gifts = [...new Set(keys.map((k) => (/\|g:([^|]+)\|/.exec(k) || [])[1]).filter(Boolean))], t = KN.util.todayKey();
    if (gifts.length) return gifts.length > 1 ? null : () => S().giftSheet(gifts[0]);
    if (keys.some((k) => k.includes("#"))) return null;   // 準備は、贈ったことでも会ったことでもない
    const to = (/\|p:(.+)$/.exec(ln.about || "") || [])[1], ids = ln.personIds.length ? ln.personIds : to && (L().get("people", to) || {}).displayName ? [to] : [], occasion = KN.socialRules.OCCASION[card];
    if (occasion) return () => S().giftSheet(null, { direction: "given", occasion, personIds: ids, ...(ln.householdId ? { householdId: ln.householdId } : {}), date: t });
    if (/kisei/.test(card)) return () => KN.socialTies.tripSheet(null, { start: x.rec.due || null, householdId: ln.householdId || null });
    return ids.length ? () => G().meetSheet(null, { personIds: ids, summary: KN.socialTies.noteOf(x.rec.title, { people: L().list("people"), households: L().list("households"), today: t }, true), date: t }) : null;
  }

  /* ---------------- 字と行 ---------------- */

  /** 一件の字と絵（socialLog.say と同じ形）。 */
  function say(x, X, bare) {
    const r = x.rec, ps = x.ln.personIds.filter((i) => i !== X.me).map((i) => X.P.get(i)).filter(Boolean), home = !x.ln.personIds.length && X.fo.houses.find((h) => h.id === x.ln.householdId);
    return { k: isEv(r) ? "cele" : "letter", ico: isEv(r) ? "calendar" : "check", art: isEv(r) ? null : D().artOf(r.title, r.icon) || '<i class="todo-dot"></i>', title: r.title, sub: [r.time, G().whoSay(x.ln.personIds, X) || (home && home.name), !bare && aboutName(x.ln)].filter(Boolean).join("・"), pill: null, ps, home };
  }
  /** 一行。soon＝まだの用事：右に daily と同じ丸（先の予定には無い。数日の終日の予定は終わりの日から）。day＝やる日も丸薬で（日付の塊の外の行）。bare＝行事の紙の中（行事の名と左の絵は出さない）。 */
  function row(x, X, { soon, day, bare } = {}) {
    const r = x.rec, y = say(x, X, bare), one = y.ps.length === 1 ? y.ps[0] : !y.ps.length && y.home, T = F(), box = !!soon && !KN.store.replica() && (!isEv(r) || (!!x.date && (x.date < X.t || (x.date === X.t && (!!r.time || !r.endDay || r.endDay <= X.t)))));
    const pill = !soon ? null : [day && r.due && [md(x.date), T.near(x.date, X.t)], r.deadline && [`${md(r.deadline)}まで`, T.near(r.deadline, X.t)]].filter(Boolean);
    const li = T.row({ lead: bare ? null : one && (box || !soon) ? T.face(one, 40, X.fo) : T.ped(y.k, 40, y.art || y.ico), title: y.title, sub: y.sub, pill: pill && pill.length ? pill : null,
      end: box ? false : soon && one ? T.face(one, 24, X.fo) : null, go: () => D().open(r.id), cls: box ? "sc-act" : "", attrs: { kind: "todo", id: r.id } });
    KN.ui.rowMenu(li, () => D().rowMenu(r.id, li));
    if (!box) return li;
    T.dot(li, y.title, () => D().tick(r.id, null, writeOf(x)));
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

  /** 相手と行事を選ぶ紙。押すたびに set(結び)。as(形) … 形を替えられる用事だけ（canTurn）。 */
  function pick(link, set, as) {
    const ln = KN.store.todoLink({ social: link || {} }), P = L().list("people").filter((p) => !p.deathDate || ln.personIds.includes(p.id)).sort(S().byFamily), H = L().list("households"), homes = new Set(H.map((h) => h.id));
    const ids = new Set([...ln.personIds, ln.householdId].filter(Boolean)), occ = occasions();
    let about = ln.about;
    if (about && !occ.some((o) => o.id === about)) occ.unshift({ id: about, label: aboutName(ln) || "行事" });
    const body = node(html`<div class="sc-form sc-link"><div class="field is-wrap"><span class="field-label">だれ</span><div class="js-who"></div></div><div class="field is-wrap js-occ-f"><span class="field-label">行事</span><div class="js-occ"></div></div>
      ${as ? html`<div class="field is-wrap"><span class="field-label">種類</span><div class="chip-row js-as"><button type="button" class="chip" data-as="gift">渡す物に変更</button><button type="button" class="chip" data-as="trip">帰省・旅行に変更</button></div></div>` : ""}</div>`);
    const put = () => set({ personIds: [...ids].filter((i) => !homes.has(i)), householdId: [...ids].find((i) => homes.has(i)) || null, about, of: ln.of });
    /* 家は一つだけ（あとから押したほう）。 */
    const onWho = () => { const hs = [...ids].filter((i) => homes.has(i)); if (hs.length > 1) ids.delete(hs[0]); put(); };
    S().fewChips(body.querySelector(".js-who"), [...S().whoItems(P), ...H.map((h) => ({ id: h.id, label: h.name }))], S().whoTop(P), { picked: ids, onChange: onWho, find: true });
    body.querySelector(".js-occ-f").hidden = !occ.length;
    S().fewChips(body.querySelector(".js-occ"), occ, occ.slice(0, 4).map((o) => o.id), { get: () => about, set: (v) => { about = v; put(); }, find: occ.length > 12 });
    const h = KN.ui.sheet({ title: "social", content: body });
    body.querySelectorAll("[data-as]").forEach((b) => b.addEventListener("click", () => { h.close(); as(b.dataset.as); }));
    return h;
  }

  KN.socialTodo = { isEv, future, past, seen, say, row, rowsFor, can, faceOf, nameOf, sig, pick, whoIn, linkFor, write, canTurn, turn, ties, tieOf, advance, schedule, rowOfTie };
})();
