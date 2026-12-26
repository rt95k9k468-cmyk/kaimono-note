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

  /* ---- 今日の札 ---- */

  /** 今日出すもの：今日の件数ぶんの提案と、期限が14日以内（過ぎたお礼も）のお礼・お返し。 */
  function todayItems() {
    if (!used()) return [];
    const today = KN.util.todayKey();
    return remember(`today|${today}`, () => {
      const list = R().suggestionsOf(S().ruleCtx(), today);
      const act = R().todayOf(V().nowOf(list), today, L().settings().todayLimit);
      const wait = V().waitingOf(list).filter((s) => s.startDate <= today && s.dueDate && s.left <= R().NOTICE[0]);
      return [...act, ...wait];
    }).slice();
  }

  /** その日の自分の予定（会う・帰省・渡す物・記念日）。今日と先の日だけ。 */
  const ownOn = (day) => (used() && day >= KN.util.todayKey() ? remember(`own|${day}`, () => { const t = KN.util.todayKey(), inCard = KN.socialPlan.carried(() => R().suggestionsOf(S().ruleCtx(), t, { all: true })); return G().future(t).filter((x) => x.date === day && !inCard(x)); }) : []);
  /** 同じものを、daily の表の行の材料に：{ id, kind, title, sub, icon, time（決めてあれば）, open }。 */
  function plansOn(day) {
    const own = ownOn(day), X = own.length ? G().kit() : null;
    return own.map((x) => {
      const y = G().say(x, X, true), time = KN.util.isTime(x.rec.time) ? x.rec.time : "";
      return { id: x.id, kind: x.kind, title: y.title, sub: time ? y.sub.replace(time, "").replace(/^・/, "") : y.sub, icon: icoOf(y.k, y.ico), time, open: () => G().openOf(x), menu: () => KN.socialMenus.fact(x) };
    });
  }

  /** これからの用事の札（無ければ null）。fold（電話）… 頭の一行に畳む（{ open, flip }）。広い幅は開いたままで、頭を押すと social へ。 */
  function card(fold) {
    const list = todayItems();
    if (!list.length) return null;
    /* 同じ人・同じ日は一行（AUDIT A3）。束は押すと束の紙（済は中で一件ずつ）。 */
    const rows = V().bundle(list.map((s) => ({ s, date: s.date, kind: "due", done: false }))), shut = fold && !fold.open;
    const now = rows.filter((b) => b.date === KN.util.todayKey()).length;   // 畳んでいても、今日のことは頭で分かるように
    const sec = node(html`
      <section class="card sd-card${fold ? " is-fold" : ""}" aria-label="social">
        <button type="button" class="sd-head js-home"><span class="sd-h">social</span>${fold ? html`<span class="cat-head-count">${rows.length}</span>${now ? html`<span class="sd-now">今日 ${now}</span>` : ""}` : ""}<span class="sd-go">${icon("chevron")}</span></button>
        ${shut ? "" : html`<ul class="sd-rows"></ul>`}
      </section>`), head = sec.querySelector(".js-home");
    if (fold) head.setAttribute("aria-expanded", String(!shut));
    head.addEventListener("click", () => { if (fold) fold.flip(); else { KN.app.showScreen("social"); S().toFace("home"); } });
    if (shut) return sec;
    const ul = sec.querySelector(".sd-rows");
    rows.forEach((b) => {
      const s = b.s, many = b.items.length > 1, { text, tag } = many ? { text: S().bundleSay(b).title, tag: S().bundleSay(b).sub } : S().sayOf(s);
      const li = node(html`
        <li class="sd-row" data-key="${s.key}">
          <button type="button" class="sd-hit">${b.date ? html`<time class="sd-d" datetime="${b.date}">${+b.date.slice(5, 7)}/${+b.date.slice(8)}</time>` : ""}<span class="sd-t">${text}</span>${tag ? html`<span class="sd-tag">${tag}</span>` : ""}</button>
          ${many ? "" : html`<button type="button" class="check js-done" aria-label="${text} を完了にする">${icon("check")}</button>`}
        </li>`);
      li.querySelector(".sd-hit").addEventListener("click", () => S().openPlan(b));
      KN.ui.rowMenu(li, () => KN.socialMenus.plan(b, li));
      if (!many) li.querySelector(".js-done").addEventListener("click", () => S().react(s, "done"));
      ul.append(li);
    });
    KN.ui.holdMenu(sec);
    return sec;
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
    const seen = new Set(), ms = [];
    for (const ym of yms) {
      for (const m of V().marks(R().suggestionsOf(ctx, `${ym}-01`, { all: true }), from, to)) {
        const id = `${m.kind}|${m.s.key}`;
        if (!seen.has(id)) { seen.add(id); ms.push(m); }
      }
    }
    /* 自分で入れたもの：会う・会った、帰省・旅行（居るあいだの毎日）、渡す物、記念日。季節・手続きは重ねない。 */
    const t = KN.util.todayKey(), X = G().kit(), own = [...G().future(t).map((x) => [x, true]), ...G().past(t).filter((x) => x.kind === "meet" || x.kind === "trip").map((x) => [x, false])];
    for (const [x, soon] of own) {
      const a = x.kind === "trip" ? x.rec.start : x.date, z = (x.kind === "trip" && x.rec.end) || a, y = G().say(x, X, soon);
      for (let d = a > from ? a : from; a && d <= z && d <= to; d = KN.social.addDays(d, 1)) {
        const id = `own|${x.kind}|${x.id}`;
        byKey.set(id, x);
        out.set(d, [...(out.get(d) || []), { kind: "own", title: y.title, name: x.kind === "trip" ? "" : y.ps.map((p) => p.displayName).slice(0, 2).join("・"), icon: icoOf(y.k, y.ico),
          time: x.kind !== "trip" && KN.util.isTime(x.rec.time) ? x.rec.time : "", done: false, id }]);
      }
    }
    for (const b of V().bundle(ms.filter((m) => !V().quiet(m.s)))) {
      const id = `${b.kind}|${b.s.key}`, many = b.items.length > 1;
      byKey.set(id, b);
      if (!out.has(b.date)) out.set(b.date, []);
      out.get(b.date).push({ kind: b.kind, title: many ? S().bundleSay(b).title : b.s.title, name: many ? "" : b.s.name || "", icon: icoOf(KN.socialFace.kind(b.s)), time: "", done: b.done, s: b.s, b, id });
    }
    return out;
  }

  /** 押した升の提案の紙（週・月の升は screen-todo.js の dayTiles が marks から描く）。 */
  function open(id) {
    const b = byKey.get(id);
    if (b && b.rec) G().openOf(b); else if (b) S().openPlan(b);
  }

  /** 週・月の升の小窓。 */
  const menu = (id) => { const b = byKey.get(id); return !b ? [] : b.rec ? KN.socialMenus.fact(b) : KN.socialMenus.plan(b); };

  /** 組み直すかの見分け（sheetDigest に入れる）。今日の札と、出している週・月の印。 */
  function sig(face, day) {
    if (!used()) return "";
    const today = KN.util.todayKey(), U = KN.util;
    const out = [L().settings().maskNames === true, day === today ? todayItems().map((s) => [s.key, s.status, s.snoozeUntil, s.left]) : "", ownOn(day).map((x) => [x.kind, x.id, x.rec.updatedAt])];
    if (overlayOn() && (face === "week" || face === "month")) {
      let from, to;
      if (face === "week") { const w = U.weekOf(day); from = w.from; to = w.to; }
      else { from = `${day.slice(0, 7)}-01`; to = `${day.slice(0, 7)}-31`; }
      const m = marks(from, to);
      out.push([...m.entries()].map(([k, v]) => [k, v.map((x) => [x.id, x.done, x.title, x.time])]));
    }
    return JSON.stringify(out);
  }

  KN.socialDaily = { card, plansOn, marks, open, menu, sig, overlayOn };
})();
