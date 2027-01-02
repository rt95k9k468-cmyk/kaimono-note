/* social の「これから」と ＋（docs/social/screen.md「これから」「＋」）。
   これから＝やること（始まった用事）→ 予定（その日が来るもの・自分で入れたもの。一覧かカレンダー）→ 季節・手続き → 去年の今ごろ → メモ。
   ＋＝どの面でも同じ一枚：ひとこと と、入れるものの札。どれも記録に写さず、開くたびに引く。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon } = KN.util;
  const L = () => KN.store.social;
  const S = () => KN.screens.social;
  const V = () => KN.social;
  const W = () => KN.socialView;
  const F = () => KN.socialFace;
  const T = () => KN.socialTies;
  const G = () => KN.socialLog;
  const R = () => KN.socialRules;
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
  const shift = (d, n) => KN.util.shiftDay(d, n);

  /* やることの「近い」日数（前にも先にも）・並べる件数・予定に出す日数・見通す日数（一年に一日足りない＝同じ行事の来年の分は出さない）。 */
  const NEAR = 14, LEAST = 5, SPAN = 30, FAR = 364;
  /* 予定の見方・月・選んだ日。記録ではない（読み直すと一覧から）。 */
  let mode = "list", ym = "", day = "";

  /** 畳み：中は開いたときに組む（一年ぶんの行を、開くまで作らない）。 */
  function fold(cls, label, make) {
    const d = KN.keep.box(node(html`<details class="set-more sc-more ${cls}"><summary>${label}</summary></details>`), make);
    d.addEventListener("toggle", () => { if (d.open && d.childElementCount < 2) d.append(KN.keep.now(d)()); });
    return d;
  }

  /** 一度だけ引く材料。 */
  function gather() {
    const X = G().kit();
    const all = R().suggestionsOf(S().ruleCtx(), X.t, { all: true, horizon: FAR }), inCard = KN.socialPlan.carried(() => all);
    return { t: X.t, X, all, own: G().future(X.t, { todo: true }).filter((x) => !inCard(x)) };
  }

  /* ---------------- やること ---------------- */

  const mine = (s) => s.source === "manual" || s.source === "ai";
  const dueOf = (s) => (mine(s) ? s.dueDate : s.dueDate || s.date) || null;
  /** 始まっていて、まだの用事（季節・手続きは別の段）。お礼・お返しは、もらった日から出しておく（先のお返しがどこにも無い間を作らない）。 */
  const started = (s, t) => !s.hidden && (s.giftId || s.startDate <= t) && W().isTask(s) && !W().quiet(s) && !W().held(s);

  /** 用事の一行：相手の顔か種類の台・題・相手と期限・右に済ませる丸（払っても同じ）。自分で入れたものは押すと直す紙。 */
  function taskRow(s, H) {
    const d = dueOf(s), say = S().sayOf(s).text, lim = d && [`${md(d)}まで`, F().near(d, H.t)], keep = s.cardId === W().KEEP;
    const st = keep ? null : R().isCare(s.cardId) ? [S().stOf(s, false, H.t), lim && [lim[0], "none"]].filter(Boolean) : lim;
    const li = F().row({ lead: S().leadOf(s, H.X.fo), title: keep ? `${s.name}に連絡` : say, sub: keep ? (s.why || []).join("・") : S().subOf(s), pill: st, end: false,
      go: () => (mine(s) ? todoSheet(s.recId) : S().suggSheet(s)), cls: "sc-act", attrs: { key: s.key } });
    KN.keep.copy(li, s);
    S().nextPrep(li, s, H.t);
    S().swipeOn(li, (k) => S().react(s, k));
    KN.ui.rowMenu(li, () => KN.socialMenus.plan({ s }, li));
    return F().dot(li, say, () => S().react(s, "done", true));
  }
  /** 同じ用事が二件以上（年賀状を出す家ぜんぶ・初誕生のお礼など。題と期限が同じ）は一行に。押すと一件ずつの紙、丸でまとめて済に。 */
  function groupRow(xs, H) {
    const s = xs[0], d = dueOf(s), say = S().sayOf(s).text, ns = [...new Set(xs.map((x) => S().subOf(x) || (H.X.fo.houses.find((h) => h.id === x.householdId) || {}).name).filter(Boolean))];
    const li = F().row({ lead: F().pedOf(s, 40), title: say, sub: ns.length > 2 ? `${ns[0]} ほか${ns.length - 1}件` : ns.join("・"), pill: d && [`${md(d)}まで`, F().near(d, H.t)], end: false,
      go: () => S().openPlan({ date: d || s.startDate, kind: "due", s, done: false, by: "card", items: xs.map((x) => ({ s: x, date: d, kind: "due", done: false })) }), cls: "sc-act", attrs: { key: s.key, n: String(xs.length) } });
    KN.ui.rowMenu(li, () => KN.socialMenus.plan({ s, by: "card", items: xs.map((x) => ({ s: x })) }));
    KN.keep.copy(li, xs);
    return F().dot(li, say, () => S().reactAll(xs));
  }
  const groupKey = (s) => (mine(s) || s.cardId === W().KEEP || R().isCare(s.cardId) ? s.key : `${S().sayOf(s).text}|${dueOf(s)}`);
  /** 日の来た「渡す物」：丸で あげた に（日が決まっていればその日のまま）。 */
  function giveRow(x, H) {
    const g = x.rec, li = F().row({ lead: S().leadOf({ personId: (g.personIds || [])[0], householdId: g.householdId, giftId: g.id }, H.X.fo), title: g.item || g.occasion, sub: G().say(x, H.X, true).sub,
      pill: [md(x.date), F().near(x.date, H.t)], end: false, go: () => S().giftSheet(g.id), cls: "sc-act", attrs: { kind: "gift", id: g.id } });
    KN.ui.rowMenu(li, () => KN.socialMenus.fact(x, li));
    KN.keep.copy(li, x);
    return F().dot(li, g.item || g.occasion, () => gave(g));
  }
  /** 渡す物を「あげた」に（daily の札の丸も同じ一つ）。 */
  function gave(g) {
    L().update("gifts", g.id, { direction: "given" });
    KN.ui.toast("「あげた」にしました", { actions: [{ label: "元に戻す", onClick: () => L().update("gifts", g.id, { direction: "planned" }) }, { label: "編集", onClick: () => S().giftSheet(g.id) }] });
  }

  const task = (x) => x.kind === "todo" && !KN.socialTodo.isEv(x.rec);
  /** やること：期限の順（14日以内 → 日なし → その先 → 14日より前に過ぎたもの）に5件。過ぎて14日までと、今日・明日のものは5件を越えても出す。残りと待っている「あとで」は畳む
      （ぜんぶ並べると、溜まるほど予定とカレンダーが画面の外へ出る）。畳んだ中の、前に過ぎたものは「まとめて完了」で片づく。
      rows は [期限, 行を組む, 済ませるもの（reactAll に渡す）]。 */
  function todoPart(H) {
    const { due, wait } = T().holdsOf(L().list("holds"), H.t), edge = shift(H.t, NEAR), past = shift(H.t, -NEAR), soon = shift(H.t, 1), rows = [];
    const same = new Map();
    for (const s of H.all) if (started(s, H.t)) { const k = groupKey(s); same.set(k, [...(same.get(k) || []), s]); }
    for (const xs of same.values()) rows.push([xs[0].cardId === W().KEEP ? "8" : dueOf(xs[0]), () => (xs.length > 1 ? groupRow(xs, H) : taskRow(xs[0], H)), xs]);
    for (const x of H.own) if (x.kind === "gift" && x.date && x.date <= H.t) rows.push([x.date, () => giveRow(x, H), [() => { L().update("gifts", x.id, { direction: "given" }); return () => L().update("gifts", x.id, { direction: "planned" }); }]]);
    /* social に切り替えた用事（daily の一件）。待ち・いつかに置いたものは「それ以降」へ。 */
    for (const x of H.own) if (task(x)) rows.push([x.rec.shelf ? "9" : x.date, () => G().rowOf(x, H.X, { soon: true, day: true }), [() => KN.store.toggleTodo(x.id).undo]]);
    for (const x of due) rows.push([null, () => T().holdRow(x, true)]);
    if (!rows.length && !wait.length) return null;
    const rank = ([d]) => (!d ? 1 : d < past && rows.length > LEAST ? 3 : d <= edge ? 0 : 2);
    rows.sort((a, b) => rank(a) - rank(b) || String(a[0] || "").localeCompare(String(b[0] || "")));
    const n = Math.max(rows.filter(([d]) => d && d >= past && d <= soon).length, Math.min(LEAST, rows.length)), rest = rows.length - n + wait.length;
    const sec = S().partOf("sc-todo", "やること");
    if (n) sec.append(S().rowsOf(rows.slice(0, n).map((r) => r[1]())));
    if (rest) sec.append(fold("js-later", `ほか${rest}件`, () => {
      const w = KN.keep.box(node(html`<div class="sc-rest"></div>`)), xs = rows.slice(n), gone = xs.filter((r) => rank(r) === 3), next = [...xs.filter((r) => rank(r) < 3).map((r) => r[1]()), ...wait.map((x) => T().holdRow(x, false))];
      if (next.length) w.append(S().rowsOf(next));
      if (gone.length) {
        const h = node(html`<h3 class="sc-wk-h js-gone"><span>期限が過ぎたもの</span><button type="button" class="sc-h-link js-clear">まとめて完了</button></h3>`);
        KN.keep.copy(h, gone.map((r) => r[2].length)).lastElementChild.addEventListener("click", () => S().reactAll(gone.flatMap((r) => r[2])));
        w.append(h, S().rowsOf(gone.map((r) => r[1]())));
      }
      return w;
    }));
    return sec;
  }

  /* ---------------- 予定（一覧・カレンダー） ---------------- */

  /** これから来るもの：自分で入れたもの → 行事・まだ始まっていない用事。[日 か null, 行を組む] を日の順に。
      やることに出ているもの・済んだ用事・季節の手続きは入れない。 */
  function plans(H) {
    const out = H.own.filter((x) => !task(x) && !(x.kind === "gift" && x.date && x.date <= H.t)).map((x) => [x.date, () => G().rowOf(x, H.X, { soon: true })]);
    const ms = W().marks(H.all, H.t, shift(H.t, FAR)).filter((m) => m.kind === "due" && !W().quiet(m.s) && !W().held(m.s) && !started(m.s, H.t) && !(m.done && W().isTask(m.s)));
    for (const b of W().bundle(ms)) out.push([b.date, () => S().planRow(b, H.t, H.X.fo)]);
    return out.sort((a, b) => String(a[0] || "9").localeCompare(String(b[0] || "9")));
  }

  function planPart(H) {
    const month = mode === "month", sec = S().partOf("sc-plans", month ? "カレンダー" : "今後の予定", html`<button type="button" class="sc-h-link js-mode">${icon(month ? "list" : "calendar")}${month ? "一覧" : "カレンダー"}</button>`);
    KN.keep.row(sec.querySelector(".js-mode")).addEventListener("click", () => turn(!month));
    if (month) { sec.append(monthPart(H)); return sec; }
    const xs = plans(H), dated = xs.filter(([d]) => d), none = xs.filter(([d]) => !d), edge = shift(H.t, SPAN);
    const n = Math.max(dated.filter(([d]) => d <= edge).length, Math.min(LEAST, dated.length)), make = (l) => F().months(l.map(([d, f]) => [d, f()]), H.t);
    if (n) sec.append(make(dated.slice(0, n)));
    if (none.length) sec.append(node(html`<h3 class="sc-wk-h">日付なし</h3>`), S().rowsOf(none.map((x) => x[1]())));
    if (!xs.length) sec.append(node(html`<p class="sc-none">予定はありません</p>`));
    if (dated.length > n) sec.append(fold("js-far", `それ以降 ${dated.length - n}件`, () => make(dated.slice(n))));
    return sec;
  }

  const shiftYm = (m, n) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };
  const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
  /** だれの日か（「誕生日」だけでは分からない）。 */
  const ofWho = (s) => (s.personId && s.name && !s.title.includes(s.name) ? s.name : "");
  /** その月の日ごとのもの：行事（季節の手続きも）・自分の予定・済んだ記録（灰）。Map 日 → [{ k 種類, who 相手（点の色はその家）, past, label, row }]。 */
  function monthOf(H, m) {
    const at = new Map(), { X, t } = H, put = (d, x) => { if (isDay(d) && d.slice(0, 7) === m) at.set(d, [...(at.get(d) || []), x]); };
    const own = (x, soon) => { const y = G().say(x, X, soon), it = { k: y.k, who: y.ps[0] || y.home, past: !soon, label: y.title, row: () => G().rowOf(x, X, { soon, day: false }) };
      /* 帰省・旅行は、居るあいだの日ぜんぶに（二日から帯）。 */
      if (x.kind !== "trip" || !isDay(x.rec.start)) return put(x.date, it);
      const end = isDay(x.rec.end) ? x.rec.end : x.rec.start;
      if (end > x.rec.start) it.to = end, it.from = x.rec.start;
      for (let d = x.rec.start, i = 0; d <= end && i < 62; d = shift(d, 1), i++) put(d, it);
      return undefined; };
    H.own.forEach((x) => own(x, true));
    G().past(t, { todo: true }).forEach((x) => own(x, false));
    /* 提案は、その月の頭を今日にして引く（過ぎた月・ずっと先の月も出る）。 */
    for (const [d, xs] of W().monthMarks(R().suggestionsOf(S().ruleCtx(), `${m}-01`, { all: true }), m))
      for (const b of W().bundle(xs.filter((x) => x.kind === "due").map((x) => ({ ...x, date: d })))) put(d, { k: F().kind(b.s), who: { householdId: b.s.householdId || (X.P.get(b.s.personId) || {}).householdId }, past: b.done, label: b.items.length > 1 ? S().bundleSay(b).title : b.s.title, of: b.items.length > 1 ? "" : ofWho(b.s), born: b.items.length < 2 && b.s.cardId === "age.birthday", row: () => S().planRow(b, t, X.fo) });
    return at;
  }
  /** 盤の字（ほかの席の暦の札と同じ部品）：二行まで。一件なら二行に折り（だれの日かがあれば、名の下に題）、二件からは一行ずつ（誕生日は名から）、入りきらない数は終わりの行に「+n」。 */
  const cellSay = (xs, rows) => {
    const one = xs.length === 1 && rows > 1 ? xs[0] : null, ys = one && one.of ? [{ ...one, label: one.of }, one] : xs;
    if (one && !one.of) return KN.calGrid.names([one.label], one.past);
    return ys.slice(0, rows).map((x, i) => `<i class="cal-name is-line${x.past ? " is-past" : ""}"><b>${KN.util.escapeHtml(x.born && x.of && ys === xs ? `${x.of.split(/\s+/).pop()} ${x.label}` : x.label)}</b>${i === rows - 1 && ys.length > rows ? `<small>+${ys.length - rows}</small>` : ""}</i>`).join("");
  };
  /** 重なる帯は段を分ける（二段まで）。 */
  function lanesOf(at) {
    const m = new Map();
    for (const k of [...at.keys()].sort()) { const on = at.get(k).filter((x) => x.to), used = new Set(on.map((x) => m.get(x)));
      for (const x of on) if (!m.has(x)) { let i = 0; while (used.has(i)) i++; used.add(i); m.set(x, i); } }
    return m;
  }
  /** カレンダー：月の送り → 盤（その日の名）→ 選んだ日の行。 */
  function monthPart(H) {
    const now = H.t.slice(0, 7), w = node(html`<div class="sc-cal"></div>`), go = (m) => { ym = m; day = ""; S().render(); };
    ym = ym || now;
    const at = monthOf(H, ym), days = [...at.keys()].sort();
    if (!day) day = ym === now ? H.t : days[0] || `${ym}-01`;
    w.append(S().calNav(`${+ym.slice(0, 4)}年${+ym.slice(5)}月`, (n) => go(shiftYm(ym, n)), () => go(now)));
    const sec = node(html`<section class="cal sc-month"><div class="cal-wds"></div><div class="cal-grid"></div></section>`), lanes = lanesOf(at);
    const first = `${ym}-01`, last = shift(`${shiftYm(ym, 1)}-01`, -1);
    KN.calGrid.fill(sec, { year: +ym.slice(0, 4), month: +ym.slice(5) - 1, here: day, pick: (k) => { ym = k.slice(0, 7); day = k; S().render(); },
      mark: (k, out) => {
        const xs = out ? [] : at.get(k) || [], bands = xs.filter((x) => lanes.get(x) < 2), deep = Math.max(0, ...bands.map((x) => lanes.get(x) + 1));
        return { html: cellSay(xs.filter((x) => !x.to), 2 - deep), load: xs.length ? 2 : 0, label: xs.map((x) => ` ${x.of ? `${x.of} ` : ""}${x.label}`).join(""),
          nodes: bands.map((x) => KN.calGrid.band(k, { from: x.from, to: x.to, title: x.label, lane: lanes.get(x) }, first, last)) };
      } });
    const d = new Date(day + "T00:00:00Z"), xs = at.get(day) || [];
    w.append(sec, node(html`<h3 class="sc-wk-h js-day">${`${d.getUTCMonth() + 1}月${d.getUTCDate()}日（${"日月火水木金土"[d.getUTCDay()]}）`}</h3>`),
      xs.length ? S().rowsOf(xs.map((x) => x.row())) : node(html`<p class="sc-none">予定はありません</p>`));
    return w;
  }

  /* ---------------- 季節・手続き、去年の今ごろ、メモ ---------------- */

  /** 季節・手続き：暦や制度から来る知らせ。畳んで件数だけ。 */
  function quietPart(H) {
    const xs = H.all.filter((s) => W().quiet(s) && !s.hidden && s.startDate <= H.t && dueOf(s)).map((s) => ({ date: dueOf(s), kind: "due", s, done: false })).sort((a, b) => a.date.localeCompare(b.date));
    if (!xs.length) return null;
    const bs = W().bundle(xs);
    return S().padOf(fold("sc-quiet", `季節・手続き ${bs.length}件`, () => F().days(bs.map((b) => { const li = S().planRow(b, H.t, H.X.fo, { bare: b.items.length < 2 });
      return [b.date, b.items.length > 1 ? li : F().dot(li, S().sayOf(b.s).text, () => S().react(b.s, "done", true))]; }), H.t)));
  }
  /** 去年の今ごろ：会ったこと・帰省で、今年まだ入っていないもの（入れる・しない）。 */
  function lastYearPart(H) {
    const n = T().stapleCount();
    return n ? S().padOf(fold("sc-staples", `去年の今ごろ ${n}件`, () => F().days(T().stapleRows(), H.t))) : null;
  }
  /** メモ：＋で書いて行き先の決まらなかった字。やることのすぐ下に畳んで件数だけ（面の終わりに置くと、溜まっても目に入らない）。押すと同じ＋の紙で行き先を選ぶ、丸で外す。 */
  function memoPart() {
    const xs = L().list("inbox").sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    if (!xs.length) return null;
    return S().padOf(fold("sc-inbox", `メモ ${xs.length}件`, () => S().rowsOf(xs.map((x) => F().dot(S().withMenu(KN.keep.copy(F().row({ lead: F().ped("misc", 40, "tray"), title: x.text, sub: KN.util.formatDay(KN.util.dayKey(new Date(x.createdAt))), end: false, go: () => addSheet({ memo: x }), attrs: { id: x.id } }), x), () => KN.socialMenus.memo(x)),
      x.text, () => { L().remove("inbox", x.id); KN.ui.toast("メモを削除しました", { action: { label: "元に戻す", onClick: () => L().restore("inbox", x.id) } }); })))));
  }

  /** これからの面。広い幅は二段（左にやること・右に予定）。カレンダーは、狭い幅ではいちばん上に（やることの下に開くと、盤が画面に入らない）。 */
  function homeFace(wide) {
    const H = gather(), ready = KN.socialSetup.card(), todo = todoPart(H), plan = planPart(H), memo = memoPart(), rest = [quietPart(H), lastYearPart(H)];
    const w = KN.keep.box(node(html`<div class="sc-home"></div>`)), left = [todo, memo, ...rest].filter(Boolean);
    const col = (xs) => { const c = KN.keep.box(node(html`<div class="sc-home-col"></div>`)); c.append(...xs); return c; };
    if (ready) w.append(ready);
    w.append(...(wide && left.length ? [col(left), col([plan])] : [...(mode === "month" ? [plan, todo, memo] : [todo, memo, plan]), ...rest].filter(Boolean)));
    return w;
  }

  /* ---------------- やることの紙 ---------------- */

  /** 前に手で入れた やること（提案の棚に source manual）と、AI の取り込みの分を直す紙。新しく書くものは daily の一件（socialTodo.write）。id の無い道は、前の版の書きかけを戻すときだけ。 */
  function todoSheet(id, preset, also) {
    const t = KN.util.todayKey(), d = (id && L().get("suggestions", id)) || { title: "", dueDate: null, startDate: null, ...(preset || {}) };
    const P = L().list("people").filter((p) => !p.deathDate || p.id === d.targetPersonId).sort(S().byFamily);
    let who = d.targetPersonId || null;
    const body = node(html`
      <div class="sc-form">
        <label class="field"><span class="field-label">内容</span>
          ${KN.ui.line("js-text", d.title)}</label>
        <div class="sc-two">
          <label class="field"><span class="field-label">期限</span>
            <input type="hidden" class="input js-date" data-when="day" data-chips="next" data-clear aria-label="期限" value="${d.dueDate || ""}"></label>
          <label class="field"><span class="field-label">表示<wbr>開始日</span>
            <input type="hidden" class="input js-from" data-when="day" data-clear aria-label="表示開始日" value="${d.startDate > t ? d.startDate : ""}"></label>
        </div>
        <div class="field is-wrap"><span class="field-label">だれの<wbr>こと</span><div class="js-who"></div></div>
      </div>
    `);
    const $ = (q) => body.querySelector(q);
    KN.socialWho.pick($(".js-who"), { get: () => who, set: (v) => { who = v; }, self: true, title: "だれのこと" });
    const read = () => {
      const title = $(".js-text").value.trim();
      if (!title) { $(".js-text").focus(); return null; }
      const due = $(".js-date").value || null, from = $(".js-from").value || (id && d.startDate <= t ? d.startDate : t);
      const rec = { title, dueDate: due, startDate: due && due < from ? due : from, targetPersonId: who };
      return id ? rec : { ...rec, why: "", owner: "self", status: "open", source: "manual" };
    };
    return S().formSheet({ kind: "suggestions", id, title: "やること", body, read, also, first: d.title ? null : $(".js-text"), watch: () => String(who), draft: () => ({ ...preset, targetPersonId: who }) });
  }

  /* ---------------- ＋（どの面でも同じ一枚） ---------------- */

  /* [名, 字, 絵, 色]。上の段＝あったこと・中＝これから・下＝人と物。 */
  const ADDS = [["received", "もらった", "gift", "gift"], ["given", "あげた", "hand-gift", "gift"], ["meet", "会った", "users-three", "meet"],
    ["plan", "予定", "calendar", "cele"], ["todo", "やること", "check", "letter"], ["trip", "帰省・旅行", "suitcase", "meet"],
    ["news", "近況", "chat", "misc"], ["list", "リスト", "list", "misc"], ["person", "人物", "user-plus", "kid"]];
  const ctx = () => ({ people: L().list("people"), households: L().list("households"), today: KN.util.todayKey() });
  /* 前の版の受信箱の頭の札（「会った：」など）は落として読む。 */
  const bare = (x) => String(x || "").replace(/^(もらった|あげた|会った|近況|ほしい物|決めた|保留|メモ)：/, "");

  /** 書いた字を読めたところまで入れて、本物の紙を開く。way は年の無い日の寄せ方（1＝これからのこと・-1＝済んだこと）。 */
  function openAdd(kind, text, pre, also) {
    /* お年玉（季節だけの札）：書いた字が「◯◯に3000円」と読めれば入れてから、読めなければメモに残して、あげた・もらったの一枚へ。 */
    if (kind === "toshi") {
      const w = text && KN.socialPlan.fromWord(/年玉/.test(text) ? text : `お年玉 ${text}`, ctx());
      if (w && also) also.save(); else if (text && !w && !also) { L().add("inbox", { text }); KN.ui.toast("メモに追加しました"); }
      return S().suggSheet(KN.socialPlan.toshiOf(KN.socialPlan.toshiNow() || +KN.util.todayKey().slice(0, 4)));
    }
    const c = ctx(), t = c.today, dir = { received: "もらった", given: "あげた" }[kind], g = text ? V().parseGift(text, { ...c, tag: dir || null }) : null;
    const ids = g && g.personIds.length ? g.personIds : pre.personIds || [], note = text ? T().noteOf(text, c, kind === "meet" || kind === "plan") : "", year = /\d{4}/.test(text || "");
    const on = (way) => { const d = (g && g.dateFound && g.date) || pre.date || null; if (!d || !g || !g.dateFound || year) return d;
      return way > 0 && d < t ? `${+d.slice(0, 4) + 1}${d.slice(4)}` : way < 0 && d > shift(t, 31) ? `${+d.slice(0, 4) - 1}${d.slice(4)}` : d; };
    if (dir) {
      if (text && !also) { const many = V().parseGifts(text, { today: t, tag: dir }); if (many.gifts.length > 1) return KN.socialAiUi.openPaste(KN.socialAi.giftsText(many)); }
      const back = pre.date && pre.date <= t ? { date: pre.date } : {};
      return S().giftSheet(null, { ...(g ? { ...g.rec, ...(g.dateFound ? {} : { ...back }) } : back), direction: kind, personIds: ids, ...(ids.length || (g && g.householdId) || !pre.householdId ? {} : { householdId: pre.householdId }) }, also);
    }
    if (kind === "meet") return G().meetSheet(null, { summary: note, personIds: ids, ...(on(-1) ? { date: on(-1) } : {}) }, also);
    if (kind === "plan") return G().meetSheet(null, { planned: true, summary: note, personIds: ids, ...(on(1) ? { date: on(1) } : {}) }, also);
    if (kind === "todo") return KN.socialTodo.write({ title: text, read: true, due: pre.date, pre: { personIds: ids, householdId: (g && g.householdId) || pre.householdId } }, also);
    return S().carrying(also, () => ({
      trip: () => T().tripSheet(null, { name: note, ...(on(1) ? { start: on(1) } : {}), householdId: (g && g.householdId) || pre.householdId || null }),
      news: () => T().eventSheet(null, { kind: null, personIds: ids, memo: note, ...(on(-1) ? { date: on(-1) } : {}) }),
      list: () => KN.socialOps.listSheet(null, null, { text }),
      person: () => S().personSheet(null, { displayName: text, ...(pre.householdId ? { householdId: pre.householdId } : {}) }),
    })[kind]());
  }

  /** ＋の紙。pre：memo（メモの一件＝行き先を選ぶ）・personIds・householdId・date（いまの頁の人・家・選んだ日）。
      札を押すと、その紙へ。押さずに「入れる」なら読めたところへ、読めなければメモへ。 */
  function addSheet(pre = {}) {
    const memo = pre.memo || null, was = memo ? memo.text : "";
    const body = node(html`
      <div class="sc-add">
        <label class="field">${KN.ui.line("js-text", was, "done", 'placeholder="ひとこと" aria-label="ひとこと"')}</label>
        <div class="sc-add-grid">${KN.socialPlan.toshiNow() ? html`<button type="button" class="sc-add-tile is-wide" data-add="toshi" data-k="gift">${F().pic("coins")}<span>お年玉</span></button>` : ""}${ADDS.map(([id, l, ico, k]) => html`<button type="button" class="sc-add-tile" data-add="${id}" data-k="${k}">${F().pic(ico)}<span>${l}</span></button>`)}</div>
      </div>
    `);
    const foot = S().okFoot(memo ? "" : "追加");
    const input = body.querySelector(".js-text"), undoMemo = () => L().restore("inbox", memo.id);
    let h = null;
    const menu = memo ? KN.ui.delMenu(() => { L().remove("inbox", memo.id); return undoMemo; }, { sheet: () => h }) : null;
    /* 払って閉じても、書いた字は「入れる」と同じ（読めたところへ、読めなければメモへ。元に戻せる）。 */
    h = KN.ui.sheet({ title: memo ? "メモ" : "追加", content: body, footer: foot, guard: true, edit: !!memo, as: "dialog", menu, rec: [["social.inbox", memo && memo.id]], draft: { kind: "social", id: ["add", null, pre] } });
    /* 足す紙は、書くまで「追加」を押せない（daily・買うものと同じ）。 */
    const ok = foot.querySelector(".js-ok"), idle = () => { ok.disabled = !memo && !input.value.trim(); };
    input.addEventListener("input", idle);
    idle();
    /* メモの字を直して選ぶときは貼る口を読まない（一行のまま）。 */
    if (memo) input.dataset.ai = "off";
    const done = (say, undo, edit) => { h.close(); KN.motion.fire("save"); KN.ui.toast(say, { actions: [{ label: "元に戻す", onClick: undo }, ...(edit ? [{ label: "編集", onClick: edit }] : [])] }); };
    body.querySelector(".sc-add-grid").addEventListener("click", (e) => {
      const b = e.target.closest("[data-add]");
      if (!b) return;
      KN.motion.fire("select");
      h.close();
      openAdd(b.dataset.add, bare(input.value.trim()), pre, memo ? { save: () => L().remove("inbox", memo.id), undo: undoMemo } : null);
    });
    function submit() {
      const text = input.value.trim(), c = ctx();
      if (!text) { input.focus(); return undefined; }
      if (memo) { if (text !== was) L().update("inbox", memo.id, { text }); h.close(); return undefined; }
      const toshi = !text.includes("【取り込み】") && KN.socialPlan.fromWord(text, c);
      if (toshi) return done("贈り物に追加しました", toshi.undo, toshi.edit);
      /* AI の【取り込み】と、一文に何件もの贈り物は「返事を貼る」の確かめへ（1件ずつ外せる・元に戻せる）。 */
      const many = V().parseGifts(text, { today: c.today });
      if (text.includes("【取り込み】") || many.gifts.length > 1) { h.close(); return KN.socialAiUi.openPaste(many.gifts.length > 1 ? KN.socialAi.giftsText(many) : text); }
      const g = V().parseGift(text, c), sure = g.personIds.length && !g.unknown.length && !g.ambiguous.length;
      /* 「◯◯さんにみかんをあげた」はきっかけが無くても（その他）。家の子に「薬をあげた」は贈り物でない。 */
      const gave = sure && g.direction === "given" && g.item && !g.personIds.some((i) => (L().get("people", i).roles || []).some((r) => r === "child" || r === "self"));
      if (g.ok || gave) { const r = L().add("gifts", S().withFollow({ ...g.rec, occasion: g.rec.occasion || "その他", ...KN.socialPlan.forKid(g.rec) })); return done("贈り物に追加しました", () => L().remove("gifts", r.id), () => S().giftSheet(r.id)); }
      const met = /会った|会いました|遊んだ|遊びました/.test(text), will = /会う|会います|会える|遊ぶ|約束|予定/.test(text);
      if (sure && (met || (will && g.dateFound))) {
        const d = !g.dateFound ? c.today : !met && g.date < c.today && !/\d{4}/.test(text) ? `${+g.date.slice(0, 4) + 1}${g.date.slice(4)}` : g.date;
        const r = L().add("interactions", { date: d, personIds: g.personIds, summary: T().noteOf(text, c, true), ...(!met && d === c.today ? { planned: true } : {}) });
        return done(d > c.today || !met ? "予定に追加しました" : "記録に追加しました", () => L().remove("interactions", r.id), () => G().meetSheet(r.id));
      }
      const p = sure && g.personIds.length === 1 && /ほしい|欲しい/.test(text) && L().get("people", g.personIds[0]), wish = p && g.item.replace(/(が|を)?(ほしい|欲しい)(そう|って|らしい)?.*$/, "").replace(/^ほしい物\s*/, "").trim();
      if (wish) {
        const before = p.wishes || [];
        L().update("people", p.id, { wishes: [...before, { text: wish, addedAt: c.today, done: false }] });
        return done("ほしい物に追加しました", () => L().update("people", p.id, { wishes: before }), () => S().tasteSheet(p.id));
      }
      const one = sure && g.personIds.length === 1 ? L().get("people", g.personIds[0]) : null;
      /* 「◯◯さんの誕生日 3/4」は、その人の誕生日に（もう入っている人はメモへ）。 */
      const born = one && g.dateFound && !g.direction && !g.guessed && g.item === "誕生日";
      if (born && !one.birthDate && !one.birthMonthDay) {
        L().update("people", one.id, /\d{4}/.test(text) ? { birthDate: g.date } : { birthMonthDay: g.date.slice(5) });
        return done("誕生日を登録しました", () => L().update("people", one.id, { birthDate: null, birthMonthDay: null }), () => S().personSheet(one.id));
      }
      /* 用事の形（電話する・返す）は やること、日のある名（保護者会 1/15 10時）は 予定。日と時刻の読みは用事の題と同じ（when-parse）。 */
      const w = KN.whenParse.parse(text, { today: c.today }), due = w.due || w.deadline || null;
      /* 用事は daily の一件（はじめから切り替えてある）。 */
      if (!born && KN.capture.isTask(w.title) && !(will && due)) {
        KN.app.ready("todo");
        const r = KN.capture.toTodo(text, w, { due: pre.date >= c.today ? pre.date : null, social: KN.socialTodo.linkFor(text, sure ? g : pre) });
        return done(`${r.kind === "event" ? "予定" : "やること"}に追加しました`, () => KN.store.removeTodo(r.id), () => KN.screens.todo.open(r.id));
      }
      if (!born && !w.repeat && !w.minutes) {
        if (due >= c.today && due && !g.direction) {
          const item = V().parseGift(w.title, c), r = L().add("interactions", { date: due, personIds: sure ? g.personIds : [], summary: (sure && !item.occasion ? item.item : w.title) + (w.endDay ? `（${KN.whenParse.days(due, w.endDay)}）` : ""), ...(w.time ? { time: w.time } : {}), ...(due === c.today ? { planned: true } : {}) });
          return done("予定に追加しました", () => L().remove("interactions", r.id), () => G().meetSheet(r.id));
        }
      }
      const r = L().add("inbox", { text });
      return done("メモに追加しました", () => L().remove("inbox", r.id), () => addSheet({ memo: r }));
    }
    input.addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); submit(); } });
    ok.addEventListener("click", submit);
    return h;
  }

  const plansNow = () => document.querySelector("#screen-social .sc-sheet:not(.sc-ghost) .sc-plans");
  /** 一覧とカレンダーを替える。カレンダーは面の頭へ送り、一覧へ戻るときは、押した見出しを同じ高さに残す（段の並びが替わるので、送りのままだと別の所を見せる）。 */
  function turn(month) {
    const was = plansNow(), y = was ? was.getBoundingClientRect().top : 0;
    mode = month ? "month" : "list"; ym = day = "";
    KN.motion.fire("select");
    if (S().face() === "home") S().render(); else S().toFace("home");
    const sec = plansNow(), sc = sec && sec.closest(".sc-sheet");
    if (sc) sc.scrollTop = month ? 0 : was ? sc.scrollTop + sec.getBoundingClientRect().top - y : sc.scrollTop;
  }
  /** 上の日付を押す：これからの「カレンダー」を開く。もう一度で一覧へ（ほかの席の暦と同じ）。 */
  const calendar = () => turn(!(S().face() === "home" && mode === "month"));

  /** ＋が引き継ぐもの：カレンダーで選んだ日。 */
  const picked = () => (mode === "month" && day ? { date: day } : {});

  /* iOS に閉じられたら、書きかけを戻す（ui.js の keepDraft）。札で選んだものは紙ごとの draft が種として渡す。 */
  KN.ui.reopen("social", ([kind, id, seed]) => {
    const O = KN.socialOps, C = KN.socialKids, kid = (x) => L().get("people", x);
    if (seed && seed.made) { S().madeBefore(seed.made); delete seed.made; }
    ({ add: (_, pre) => addSheet(pre), wish: (k, i) => C.wishSheet(kid(k), i), words: (w, p) => C.wordSheet(kid(p.childId), w && L().get("words", w)), suggestions: todoSheet,
      gifts: S().giftSheet, people: S().personSheet, households: S().houseSheet, interactions: G().meetSheet, events: T().eventSheet, trips: T().tripSheet, holds: T().holdSheet,
      agenda: O.agendaSheet, decisions: O.decideSheet, info: O.infoSheet, spots: O.spotSheet, lists: (x, p) => O.listSheet(x, p.list) }[kind])(id, seed == null ? undefined : seed);
  });

  KN.socialHome = { calendar, fold, homeFace, todoSheet, addSheet, openAdd, picked, plans, gather, gave, ADDS };
})();
