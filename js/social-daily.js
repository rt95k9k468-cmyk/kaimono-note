/* daily と social のつなぎ（docs/social/PLAN.md §2.11）：今日の札と、週・月の重ね。記録に書かない。daily は評価しない（目標・達成率・警告色なし）。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon } = KN.util;
  const R = () => KN.socialRules;
  const V = () => KN.socialView;
  const L = () => KN.store.social;
  const S = () => KN.screens.social;
  const G = () => KN.socialLog;
  /** 種類の絵（social の台と同じ）。k … social-face の種類、ico … その一件だけの絵。 */
  const icoOf = (k, ico) => ico || (KN.socialFace.KIND[k] || KN.socialFace.KIND.misc)[0];

  /* 覚え：daily は組み直すたびに見分け（sig）と札（card）で同じ提案を二度引き、記録が動かなくても組み直す。
     提案は記録と日だけで決まるので、store の version（記録が動くたびに増える）と日が同じなら前の答え。返すのは読むだけの写し。 */
  const memo = new Map();
  function remember(key, make) {
    const v = KN.store.version(), m = memo.get(key);
    if (m && m.v === v) return m.val;
    if (memo.size > 24) memo.clear();
    const val = make();
    memo.set(key, { v, val });
    return val;
  }

  /* social に何も無いなら、何も引かない（daily の組み直しのたびに通る道なので軽く）。 */
  const used = () => remember("used", () => !!L() && ["people", "gifts", "interactions", "trips"].some((k) => L().list(k).length > 0));
  const overlayOn = () => used() && L().settings().dailyOverlay !== false;

  /* 提案を引くのは一日ぶん一度だけ（人400で一度 0.1〜2秒）：今日の札・準備・週と月が同じ答えから取る。
     過ぎたばかりの行事も一緒に（over。そのあとの準備＝お礼のため。いちばん遅い「◯日後」＋7日まで）。 */
  const NEAR = 7;
  const tailOf = (ctx) => NEAR + Math.min(60, Math.max(0, ...Object.values(KN.socialSeed.prep).flat().map((x) => x[0]), ...ctx.playbooks.flatMap((r) => (r.steps || []).map((x) => (x && +x.offsetDays) || 0))));
  const pull = (day) => remember(`pull|${day}`, () => { const ctx = S().ruleCtx(), tail = tailOf(ctx); return { ctx, tail, list: R().suggestionsOf(ctx, day, { all: true, back: tail }) }; });
  /** その日から見た提案ぜんぶ（閉じたものも hidden つきで）。 */
  const allOf = (day) => pull(day).list.filter((s) => !s.over);

  /* ---- 準備：行事の名ではなく、することの名で出す。写さず引く（docs/social/screen.md「daily の準備」） ---- */

  const shift = (d, n) => KN.util.shiftDay(d, n);
  const SHUT = ["skipThisYear", "fromNextYear", "never"];
  /** 準備の一覧の棚を一度だけ引いて渡す（行ごとに棚を写さない）。 */
  const booksOf = (ctx) => new Map([...ctx.playbooks].reverse().map((r) => [r.key, r]));
  /** 準備のある行事（day を今日として）：提案・札の代わりに入れた帰省（出発から数える）・札の無い子の節目。過ぎたばかりの行事も（そのあとのお礼のために）。 */
  const occsOf = (day) => remember(`occs|${day}`, () => {
    const { ctx, tail, list } = pull(day), t = KN.util.todayKey(), K = KN.socialKids, m = new Map(), books = booksOf(ctx), from = shift(day, -tail);
    const put = (s) => {
      if (!s || !s.key || !s.dueDate || s.giftId || s.cardId === V().KEEP || m.has(s.key)) return;
      if (SHUT.includes(s.status) || (s.status === "snoozed" && s.snoozeUntil > t)) return;
      const steps = S().prepSteps(s, books.get(S().prepKey(s)) || null);
      if (steps.length) m.set(s.key, { s, steps });
    };
    for (const x of ctx.trips) { const s = x.start >= from && KN.socialTies.homeOf(x); if (s) put({ ...s, title: x.name || s.title, name: "", date: x.start, dueDate: x.start, trip: x.id }); }
    list.forEach(put);
    for (const k of K.kidsOf(ctx.people)) { const seen = new Set();
      for (const at of [from, day]) for (const x of K.plan(k, at)) { const d = x.due || x.date, id = `${x.card}|${d}`;
        if (/^kid\./.test(x.card) && !seen.has(id) && d <= shift(day, 400)) { seen.add(id); put(K.markOf(k, x, t)); } } }
    return [...m.values()];
  });
  /** その行事の、いま出す一件 { s, x, day }（無ければ null）：7日前から番が来る。番の来たもの → 過ぎて7日までのもの → far なら、まだ先のもの。
      担当が妻のもの・済んだもの・日時を決めて daily に入れたものは出さない。行事のあとの準備は、その日が来てから。済にした行事は、あとの準備だけ。 */
  function nextOf({ s, steps }, t, far) {
    const at = s.date || s.dueDate, gone = at < t || s.status === "done";
    const xs = steps.filter((x) => Number.isFinite(x.offsetDays) && (x.offsetDays > 0 || !gone) && (x.owner || s.owner) !== "spouse" && !S().prepOn(s, x) && !S().prepTie(s, x).todoId)
      .map((x) => ({ s, x, day: shift(at, x.offsetDays) }));
    const next = xs.find((o) => o.day >= t), due = next && next.day <= shift(t, NEAR) && (next.x.offsetDays <= 0 || at <= t);
    return (due && next) || xs.filter((o) => o.day < t && o.day >= shift(t, -NEAR)).pop() || (far && next) || null;
  }
  /** 同じ日・同じ字（お歳暮を贈る家ぜんぶ）は一つに：{ day, text, items: [{ s, x }], id }。 */
  function gather(xs) {
    const m = new Map();
    for (const o of xs) { const k = `${o.day}|${o.s.cardId || o.s.key}|${o.x.text}`, g = m.get(k); if (g) g.items.push(o); else m.set(k, { day: o.day, text: o.x.text, items: [o], id: `prep|${k}` }); }
    return [...m.values()].sort((a, b) => a.day.localeCompare(b.day));
  }
  const prepsOf = (t) => remember(`preps|${t}`, () => gather(occsOf(t).map((o) => nextOf(o, t)).filter(Boolean)));
  /** その準備の、行事の名と相手（三つからは「ほか◯件」）。 */
  function prepOwner(g) {
    const ns = [...new Set(g.items.map(({ s }) => s.name || ((s.householdId && L().get("households", s.householdId)) || {}).name).filter(Boolean))];
    return [S().sayOf(g.items[0].s).text, ns.length > 2 ? `${ns[0]} ほか${ns.length - 1}件` : ns.join("・")].filter(Boolean);
  }
  /** 準備の行・升を押す：その行事の紙（帰省なら帰省の紙、束なら束の紙）。 */
  function openPrep(g) {
    const s = g.items[0].s;
    if (s.trip) KN.socialTies.tripSheet(s.trip);
    else S().openPlan({ date: s.date, kind: "due", s, done: false, by: g.items.length > 1 ? "card" : "", items: g.items.map((o) => ({ s: o.s, date: s.date, kind: "due", done: false })) });
  }
  /** 準備の丸：行事の紙の丸と同じ一つ。 */
  function donePrep(g) {
    const back = g.items.map((o) => S().prepTick(o.s, o.x, true));
    KN.ui.toast(`「${g.text}」を完了しました`, { action: { label: "元に戻す", onClick: () => back.reverse().forEach((f) => f()) } });
  }
  /** 準備の丸の長押し＝今回は不要（この回だけ）。 */
  function dropPrep(g) {
    const back = g.items.map((o) => S().prepSkip(o.s, o.x));
    KN.ui.toast(`「${g.text}」を今回は不要にしました`, { action: { label: "元に戻す", onClick: () => back.reverse().forEach((f) => f()) } });
  }
  const prepMenu = (g) => KN.socialMenus.prep(g.items, () => { KN.motion.fire("check"); donePrep(g); });

  /* ---- 今日の札 ---- */

  /** 今日出すもの：今日の件数ぶんの提案と、期限が14日以内（過ぎたお礼も）のお礼・お返し。準備が代わりに出ている行事と、日時を決めて daily に入れたものは除く（準備は件数に数えない）。 */
  function todayItems() {
    if (!used()) return [];
    const today = KN.util.todayKey();
    return remember(`today|${today}`, () => {
      /* 同じ人・同じ日の行事（誕生日と古希）は一行（AUDIT A3）なので、準備が出ていれば連れのぶんも出さない。 */
      const twin = (s) => (s.personId && !s.giftId ? `${s.personId}|${s.date}` : s.key), shown = new Set(prepsOf(today).flatMap((g) => g.items.map((o) => twin(o.s))));
      const list = allOf(today).filter((s) => !s.hidden && !s.todoId && !shown.has(twin(s)));
      /* 贈り合わない相手の誕生日（light）は当日だけ出る知らせなので、件数に数えず、その日は必ず出す。 */
      const now = V().nowOf(list), born = now.filter((s) => s.light && s.date === today);
      const act = [...born, ...R().todayOf(now.filter((s) => !s.light), today, L().settings().todayLimit)];
      const wait = V().waitingOf(list).filter((s) => s.startDate <= today && s.dueDate && s.left <= R().NOTICE[0]);
      return [...act, ...wait];
    }).slice();
  }

  const timeOf = (x) => (x.kind !== "trip" && KN.util.isTime(x.rec.time) ? x.rec.time : "");
  /** daily に同じ予定が、その日々（from〜to）にもうあるか（二つ並べない）。結びがあれば相手も見る（同じ「ランチ」でも、相手がちがえば別）。題だけで見るのは、結びの無いときの控え。
      どちらにも時刻があって違うなら、別の用事。who … social の側の相手（人の id）。 */
  const apart = (t, who) => { const ids = t.social && who.length ? KN.store.todoLink(t).personIds : []; return ids.length > 0 && !ids.some((i) => who.includes(i)); };
  const inDaily = (title, from, to, time, who = []) => KN.store.get().todos.some((t) => t.kind === "event" && !t.archived && t.due && t.title === title
    && ((t.due <= to && (t.endDay || t.due) >= from) || (t.repeat && from === to && KN.store.fallsOn(t, from))) && !(time && t.time && t.time !== time) && !apart(t, who));
  /** その日の自分の予定（会う・帰省・渡す物・記念日）。今日と先の日だけ。行事の行が持っている渡す物は入れない。[{ x 予定, y 字と絵, time }] */
  const ownOn = (day) => (used() && day >= KN.util.todayKey() ? remember(`own|${day}`, () => {
    const t = KN.util.todayKey(), inCard = KN.socialPlan.carried(() => allOf(t));
    const own = G().future(t).filter((x) => x.date === day && !inCard(x) && !(day === t && G().dayDone(x, t))), X = own.length ? G().kit() : null;
    return own.map((x) => ({ x, y: G().say(x, X, true), time: timeOf(x) })).filter((o) => !inDaily(o.y.title, day, day, o.time, o.y.ps.map((p) => p.id)));
  }) : []);
  /** そのうち時刻を決めたもの（板の升になる）。日付だけのものは、板の下の一行（card）に。 */
  const plansOn = (day) => ownOn(day).filter((o) => o.time).map(({ x, y, time }) => ({ id: x.id, kind: x.kind, title: y.title,
    sub: y.sub.replace(time, "").replace(/^・/, ""), icon: icoOf(y.k, y.ico), time, minutes: Number(x.rec.minutes) || null, rec: x.rec, open: () => G().openOf(x), menu: () => KN.socialMenus.fact(x), done: doneOf(x, y, day) }));
  /** 丸で済ませる口（無ければ null）：渡す物は あげた。ほかは今日のものだけ——会う予定は会った、帰省・記念日・命日は今日のぶん。 */
  const doneOf = (x, y, day) => (x.kind === "gift" ? () => KN.socialHome.gave(x.rec) : day !== KN.util.todayKey() ? null : x.kind === "meet" ? () => G().meetDone(x.id, y.title) : () => G().dayTick(x, y.title));
  /** 今日、丸で済ませたもの（板の頭の印と、開いた一覧に）。 */
  const metToday = () => (used() ? remember(`met|${KN.util.todayKey()}`, () => {
    const t = KN.util.todayKey(), xs = [...L().list("interactions").filter((r) => r.date === t && G().met(r)).map((rec) => ({ kind: "meet", id: rec.id, date: t, rec })),
      ...G().future(t).filter((x) => x.date === t && G().dayDone(x, t))], X = xs.length ? G().kit() : null;
    return xs.map((x) => { const y = G().say(x, X, false);
      return { id: x.id, title: y.title, icon: icoOf(y.k, y.ico), time: timeOf(x), doneAt: G().stampOf(x), rec: x.rec, open: () => G().openOf(x), menu: () => KN.socialMenus.fact(x), undo: () => G().stamp(x, null) }; });
  }) : []);

  const md = (k) => `${+k.slice(5, 7)}/${+k.slice(8)}`;
  /** その日の札（無ければ null）：日付だけの自分の予定と、今日ならこれからの用事（準備・行事・期限の近いお礼）。
      fold（電話）… 板のすぐ下の一行に畳む（{ open, flip }）。いちばん近い一件の日と名が読める——数だけでは、何を用意するのか分からない。
      広い幅は開いたままで、頭を押すと social へ。 */
  function card(fold, day = KN.util.todayKey()) {
    const today = KN.util.todayKey(), list = day === today ? todayItems() : [];
    /* 同じ人・同じ日は一行（AUDIT A3）。束は押すと束の紙（一件ずつ）、丸でまとめて済。 */
    const rows = [...ownOn(day).filter((o) => !o.time).map((o) => ({ own: o, date: day })), ...(day === today ? prepsOf(today).map((g) => ({ prep: g, date: g.day })) : []), ...V().bundle(list.map((s) => ({ s, date: s.date, kind: "due", done: false })))];
    if (!rows.length) return null;
    const on = (b) => (b.s && b.s.part === "thanks" && b.s.dueDate) || b.date;   // お礼は期限の日（もらった日でなく。social の「◯/◯まで」と同じ日）
    const rank = (b) => (on(b) === day ? "0" : on(b) || "9");   // その日のものが先、あとは日の近い順、日の無いものは後ろ
    rows.sort((a, b) => rank(a).localeCompare(rank(b)));
    const first = rows[0], shut = fold && !fold.open;
    const near = () => {
      const at = on(first), when = at === today ? "今日" : at && at !== day && !(first.prep && at < today) ? md(at) : "", s = first.s;
      const name = first.own ? first.own.y.title : first.prep ? [first.prep.text, ...prepOwner(first.prep)].join(" ") : first.items.length > 1 || S().isBorn(first) ? [S().bundleSay(first)].map((y) => `${y.title} ${y.sub}`)[0] : [S().sayOf(s).text, s.name].filter(Boolean).join(" ");
      return html`<span class="sd-near">${when ? html`<b>${when}</b> ` : ""}${name}</span>${rows.length > 1 ? html`<span class="sd-more">ほか${rows.length - 1}件</span>` : ""}`;
    };
    const sec = node(html`
      <section class="card sd-card${fold ? " is-fold" : ""}" aria-label="social">
        <button type="button" class="sd-head js-home"><span class="sd-h">social</span>${shut ? near() : ""}<span class="sd-go">${icon("chevron")}</span></button>
        ${shut ? "" : html`<ul class="sd-rows"></ul>`}
      </section>`), head = sec.querySelector(".js-home");
    if (fold) head.setAttribute("aria-expanded", String(!shut));
    KN.keep.row(KN.keep.box(sec).firstElementChild).addEventListener("click", () => { if (fold) fold.flip(); else { KN.app.showScreen("social"); S().toFace("home"); } });
    KN.ui.holdMenu(sec);   // 畳んだ姿にも（器は、開いたあとも前の物のまま残る）
    if (shut) return sec;
    const ul = KN.keep.box(sec.querySelector(".sd-rows"));
    rows.forEach((b) => {
      if (b.own) { ul.append(ownRow(b.own, b.date)); return; }
      if (b.prep) { ul.append(prepRow(b.prep)); return; }
      const s = b.s, many = b.items.length > 1, { text, tag } = many || S().isBorn(b) ? { text: S().bundleSay(b).title, tag: S().bundleSay(b).sub } : S().sayOf(s);
      const li = node(html`
        <li class="sd-row" data-key="${s.key}">
          <button type="button" class="sd-hit">${on(b) ? html`<time class="sd-d" datetime="${on(b)}">${md(on(b))}</time>` : ""}${said(text, tag)}</button>
          <button type="button" class="check js-done" aria-label="${text} を完了にする">${icon("check")}</button>
        </li>`);
      li.querySelector(".sd-hit").addEventListener("click", () => S().openPlan(b));
      KN.ui.rowMenu(li, () => KN.socialMenus.plan(b, li));
      const done = li.querySelector(".js-done");
      if (!many) KN.socialFace.holdDrop(done, `social:${s.key}`, () => S().react(s, "drop"));
      done.addEventListener("click", () => (many ? S().reactAll(b.items.map((x) => x.s)) : S().react(s, "done")));
      ul.append(KN.keep.copy(li, b));
    });
    return sec;
  }

  /** 行の字：題と、その下に副（広い列でも横に並べない——一行の行と二行の行が混ざる）。どちらも文節で折る。続柄で出すときは折る前に差し替える（折り目で名が切れると、見張りが見つけられない）。 */
  const said = (text, tag) => { const f = (x) => KN.util.foldTitle(KN.socialFace.maskText(x)); return html`<span class="sd-t">${f(text)}</span>${tag ? html`<span class="sd-tag">${f(tag)}</span>` : ""}`; };

  /** 準備の一行：その準備の日（過ぎた日は言わない）・すること・行事の名（色は付けない）。 */
  function prepRow(g) {
    const li = node(html`
      <li class="sd-row" data-prep="${g.items[0].s.key}">
        <button type="button" class="sd-hit">${g.day < KN.util.todayKey() ? "" : html`<time class="sd-d" datetime="${g.day}">${md(g.day)}</time>`}${said(g.text, prepOwner(g).join("・"))}</button>
      </li>`);
    li.querySelector(".sd-hit").addEventListener("click", () => openPrep(g));
    KN.ui.rowMenu(li, () => prepMenu(g));
    return KN.keep.copy(KN.socialFace.dot(li, g.text, () => donePrep(g), () => dropPrep(g)), g);
  }

  /** 日付だけの自分の予定の一行。丸は doneOf のあるものだけ。 */
  function ownRow({ x, y }, date) {
    const li = node(html`
      <li class="sd-row" data-own="${x.kind}">
        <button type="button" class="sd-hit"><time class="sd-d" datetime="${date}">${md(date)}</time>${said(y.title, y.sub)}</button>
      </li>`);
    li.querySelector(".sd-hit").addEventListener("click", () => G().openOf(x));
    KN.ui.rowMenu(li, () => KN.socialMenus.fact(x, li));
    const done = doneOf(x, y, date);
    return KN.keep.copy(done ? KN.socialFace.dot(li, y.title, done) : li, x);
  }

  /* ---- 週・月の重ね ---- */

  const byKey = new Map();
  /** from〜to（両端を含む）の日ごとの印：Map 日 → [{ kind, title, name, icon, time（決めてあれば）, done, s, b, id }]。同じ人・同じ日は束ねて一つ（AUDIT A3）。オフ・無いときは空。 */
  function marks(from, to) {
    if (!overlayOn()) return new Map();
    return remember(`marks|${from}|${to}`, () => marksOf(from, to));
  }
  function marksOf(from, to) {
    const out = new Map();
    const ctx = S().ruleCtx();
    const yms = [];
    for (let k = from.slice(0, 7); k <= to.slice(0, 7); k = KN.social.addDays(`${k}-01`, 32).slice(0, 7)) yms.push(k);
    const seen = new Set(), ms = [], every = [];
    for (const ym of yms) {
      const all = allOf(`${ym}-01`);
      every.push(...all);
      for (const m of V().marks(all, from, to)) {
        const id = `${m.kind}|${m.s.key}`;
        if (!seen.has(id)) { seen.add(id); ms.push(m); }
      }
    }
    /* 準備の印は、準備の一覧があればその準備の日へ（下）。日時を決めて daily に入れた用事は、daily の升が言う。 */
    const books = booksOf(ctx), listed = (s) => S().prepSteps(s, books.get(S().prepKey(s)) || null).length > 0;
    const bs = V().bundle(ms.filter((m) => !V().quiet(m.s) && !V().held(m.s) && !(m.kind === "prep" && listed(m.s)))), twice = (title, d, time, who) => inDaily(title, d, d, time, who);
    /* 同じ日の同じ行事は一つ：行事の札が言っている渡す物は並べない。渡す物がまだなら、札も済にしない。 */
    const P = KN.socialPlan, said = new Set(), wait = new Set();
    for (const b of bs) if (b.kind === "due") for (const { s } of b.items) if (P.occasionOf(s)) for (const g of P.giftsOf(s)) if (g.date === b.date) { said.add(g.id); if (g.direction === "planned") wait.add(b); }
    /* 自分で入れたもの：会う・会った、日帰り、渡す物、記念日。何日も居る帰省・旅行は帯（spans）。季節・手続きは重ねない。
       行事の札の無い日の渡す物は、その日に残す。同じ日に同じ物が何人ぶんあっても一つで、名を並べる。 */
    const t = KN.util.todayKey(), X = G().kit(), one = new Map(), own = [...G().future(t).map((x) => [x, true]), ...G().past(t).filter((x) => x.kind === "meet" || x.kind === "trip").map((x) => [x, false])];
    for (const [x, soon] of own) {
      const d = x.kind === "trip" ? x.rec.start : x.date, y = d && d >= from && d <= to && !long(x) && !said.has(x.id) ? G().say(x, X, soon) : null, time = timeOf(x);
      if (!y || twice(y.title, d, time, y.ps.map((p) => p.id))) continue;
      const id = `own|${x.kind}|${x.id}`, names = x.kind === "trip" ? [] : y.ps.map((p) => p.displayName), key = `${d}|${y.title}`, twin = x.kind === "gift" && one.get(key);
      if (twin) { twin.names.push(...names); twin.xs.push(x); continue; }
      byKey.set(id, x);
      const m = { kind: "own", title: y.title, names, xs: [x], icon: icoOf(y.k, y.ico), time, done: x.kind === "meet" && G().met(x.rec), id };
      if (x.kind === "gift") one.set(key, m);
      out.set(d, [...(out.get(d) || []), m]);
    }
    /* 何人ぶんかの渡す物は、押すとその行事の紙（だれに×額）。行事が引けなければ、はじめの一件の紙のまま。 */
    for (const [key, m] of one) if (m.xs.length > 1) {
      const s = every.find((e) => P.occasionOf(e) && P.giftsOf(e).some((g) => g.id === m.xs[0].id));
      if (s) { m.id = `gifts|${key}`; byKey.set(m.id, { kind: "due", date: key.slice(0, 10), s, items: [{ s, done: false }], by: "" }); }
    }
    for (const xs of out.values()) for (const m of xs) { const ns = m.names.filter((n) => !m.title.includes(n)); m.name = `${ns.slice(0, 2).join("・")}${ns.length > 2 ? ` ほか${ns.length - 2}人` : ""}`; }   // 題が言う名は足さない
    for (const b of bs) {
      const id = `${b.kind}|${b.s.key}`, many = b.items.length > 1, title = many ? S().bundleSay(b).title : b.s.title;
      if (b.kind !== "prep" && twice(title, b.date, "", b.items.map((x) => x.s.personId).filter(Boolean))) continue;
      byKey.set(id, b);
      if (!out.has(b.date)) out.set(b.date, []);
      out.get(b.date).push({ kind: b.kind, title, name: many || title.includes(b.s.name || "") ? "" : b.s.name, icon: icoOf(KN.socialFace.kind(b.s)), time: "", done: b.done && !wait.has(b), s: b.s, b, id });
    }
    /* 準備：行事ごとに次の一件だけ。行事の日そのものの準備は、行事の升があればそちらが言う。 */
    const days = new Set(bs.filter((b) => b.kind === "due").flatMap((b) => b.items.map((x) => `${x.s.key}|${b.date}`)));
    const base = `${from.slice(0, 7)}-01`;   // 先の月は、その月の頭から（上で引いた答え）
    for (const g of gather(occsOf(base > t ? base : t).map((o) => nextOf(o, t, true)).filter((o) => o && o.day >= from && o.day <= to && !days.has(`${o.s.key}|${o.day}`)))) {
      byKey.set(g.id, { prep: g });
      out.set(g.day, [...(out.get(g.day) || []), { kind: "prep", title: g.text, name: prepOwner(g).join(" "), icon: icoOf(KN.socialFace.kind(g.items[0].s)), time: "", done: false, s: g.items[0].s, b: { items: g.items }, id: g.id }]);
    }
    return out;
  }
  const long = (x) => x.kind === "trip" && [x.rec.start, x.rec.end].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "")) && x.rec.end > x.rec.start;
  /** from〜to に掛かる、何日も居る帰省・旅行：[{ id, title, icon, from, to }]。居る日ごとの升にせず、daily のまたがる予定と同じ帯に（週は縦の帯、月は始まりの日の升）。 */
  function spans(from, to) {
    if (!overlayOn()) return [];
    return remember(`spans|${from}|${to}`, () => {
      const t = KN.util.todayKey(), X = G().kit();
      return [...G().future(t), ...G().past(t)].filter((x) => long(x) && x.rec.start <= to && x.rec.end >= from).map((x) => {
        const y = G().say(x, X, x.rec.end >= t), id = `own|trip|${x.id}`;
        byKey.set(id, x);
        return { id, title: y.title, icon: icoOf(y.k, y.ico), from: x.rec.start, to: x.rec.end };
      }).filter((o) => !inDaily(o.title, o.from, o.to)).map((o) => ({ ...o, title: KN.socialFace.maskText(o.title) }));
    });
  }

  /** 押した升の提案の紙（週・月の升は screen-todo.js の dayTiles が marks から描く）。 */
  function open(id) {
    const b = byKey.get(id);
    if (b && b.prep) openPrep(b.prep); else if (b && b.rec) G().openOf(b); else if (b) S().openPlan(b);
  }

  /** 週・月の升の小窓。 */
  const menu = (id) => { const b = byKey.get(id); return !b ? [] : b.prep ? prepMenu(b.prep) : b.rec ? KN.socialMenus.fact(b) : KN.socialMenus.plan(b); };

  /** 組み直すかの見分け（sheetDigest に入れる）。今日の札と、出している週・月の印。 */
  function sig(face, day) {
    if (!used()) return "";
    const today = KN.util.todayKey(), U = KN.util;
    const out = [L().settings().maskNames === true, KN.socialTodo.sig(), day === today ? [todayItems().map((s) => [s.key, s.status, s.snoozeUntil, s.left]), prepsOf(today).map((g) => [g.id, g.items.map((o) => [o.s.key, o.x.id]), prepOwner(g)])] : "", ownOn(day).map(({ x }) => [x.kind, x.id, x.rec.updatedAt]), day === today ? metToday().map((x) => [x.id, x.title, x.time, x.doneAt]) : ""];
    if (overlayOn() && (face === "week" || face === "month")) {
      let from, to;
      if (face === "week") { const w = U.weekOf(day); from = w.from; to = w.to; }
      else { from = `${day.slice(0, 7)}-01`; to = `${day.slice(0, 7)}-31`; }
      const m = marks(from, to);
      out.push([...m.entries()].map(([k, v]) => [k, v.map((x) => [x.id, x.done, x.title, x.name, x.time])]), spans(from, to));
    }
    return JSON.stringify(out);
  }

  /* ---- 時刻の知らせ（notify.js・bell.js・due-sheet.js から） ----
     時刻を決めた自分の予定（板の升になるもの）も、やることと同じく時刻で。鳴らした控えはこの端末だけ（bell.js の控えと同じ置き方。記録には書かない）。 */
  const RUNG = "kaimono-note-bell-social", occOf = (a) => `${a.id} ${a.due} ${a.time}`;
  function heard() { try { const a = JSON.parse(localStorage.getItem(RUNG) || "[]"); return Array.isArray(a) ? a : []; } catch (err) { return []; } }
  /** その日に鳴るもの：[{ id, due, time, title, memo 相手と場所, open }]。形は やること と同じ（id は social:種類:id）。 */
  const alarms = (day) => { const M = KN.socialFace.maskText;
    return plansOn(day).map((p) => ({ id: `social:${p.kind}:${p.id}`, due: day, time: p.time, title: M(p.title), memo: M(p.sub), open: p.open })); };
  /** 時刻の来た、まだ鳴らしていない今日の予定。 */
  const toRing = () => { const had = heard(), now = KN.util.nowTime(); return alarms(KN.util.todayKey()).filter((a) => a.time <= now && !had.includes(occOf(a))); };
  /** 鳴らした（xs は alarms か、閉じているあいだに鳴った控え { id, occ }）。今日のぶんだけ持つ。 */
  function markRung(xs) {
    const t = KN.util.todayKey(), was = heard(), now = [...new Set([...was, ...xs.map((a) => (a.occ ? `${a.id} ${a.occ}` : occOf(a)))])].filter((k) => k.includes(` ${t} `));
    if (now.join() !== was.join()) try { localStorage.setItem(RUNG, JSON.stringify(now)); } catch (err) { /* 次に */ }
  }
  const isRung = (a) => heard().includes(occOf(a));

  KN.socialDaily = { card, plansOn, metToday, marks, spans, open, menu, sig, overlayOn, alarms, toRing, markRung, isRung };
})();
