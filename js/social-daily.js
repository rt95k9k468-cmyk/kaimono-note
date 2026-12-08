/* =========================================================
   くらしノート — daily と social のつなぎ（docs/social/PLAN.md §2.11）
   ・「今日」：social の今日の件数と、期限の近いお礼を一枚の札に（押すと提案の紙、右の「済」、頭の矢印で social のホームへ）。
   ・「週」「月」：social の行事の日と準備開始日を、行の形のまま色を変えて重ねる（設定の「daily に重ねる」でオフにできる）。
   記録に書かない（毎回引く）。daily は評価しない（目標・達成率・警告色を持たない）。screen-todo.js からはこの口だけを呼ぶ。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon } = KN.util;
  const R = () => KN.socialRules;
  const V = () => KN.socialView;
  const L = () => KN.store.social;
  const S = () => KN.screens.social;

  /* social に何も無いなら、何も引かない（daily の組み直しのたびに通る道なので軽く）。 */
  const used = () => !!L() && (L().list("people").length > 0 || L().list("gifts").length > 0);
  const overlayOn = () => used() && L().settings().dailyOverlay !== false;

  /* ---- 今日の札 ---- */

  /** 今日出すもの：今日の件数ぶんの提案と、期限が14日以内（過ぎたお礼も）のお礼・お返し。 */
  function todayItems() {
    if (!used()) return [];
    const today = KN.util.todayKey(), ctx = S().ruleCtx();
    const list = R().suggestionsOf(ctx, today);
    const act = R().todayOf(V().nowOf(list), today, L().settings().todayLimit);
    const wait = V().waitingOf(list).filter((s) => s.startDate <= today && s.dueDate && s.left <= R().NOTICE[0]);
    return [...act, ...wait];
  }

  /** 札（無ければ null）。 */
  function card() {
    const list = todayItems();
    if (!list.length) return null;
    const sec = node(html`
      <section class="card sd-card" aria-label="social">
        <button type="button" class="sd-head js-home"><span class="sd-h">social</span><span class="sd-go">${icon("chevron")}</span></button>
        <ul class="sd-rows"></ul>
      </section>`);
    sec.querySelector(".js-home").addEventListener("click", () => { KN.app.showScreen("social"); S().toFace("home"); });
    const ul = sec.querySelector(".sd-rows");
    list.forEach((s) => {
      const { text, tag } = S().sayOf(s);
      const li = node(html`
        <li class="sd-row" data-key="${s.key}">
          <button type="button" class="sd-hit"><span class="sd-t">${text}</span>${tag ? html`<span class="sd-tag">${tag}</span>` : ""}</button>
          <button type="button" class="btn btn-soft btn-sm js-done">済</button>
        </li>`);
      li.querySelector(".sd-hit").addEventListener("click", () => S().suggSheet(s));
      li.querySelector(".js-done").addEventListener("click", () => S().react(s, "done"));
      ul.append(li);
    });
    return sec;
  }

  /* ---- 週・月の重ね ---- */

  const byKey = new Map();
  /** from〜to（両端を含む）の日ごとの印：Map 日 → [{ kind, title, name, done, s }]。オフ・無いときは空。 */
  function marks(from, to) {
    const out = new Map();
    if (!overlayOn()) return out;
    const ctx = S().ruleCtx();
    const yms = [];
    for (let k = from.slice(0, 7); k <= to.slice(0, 7); k = KN.social.addDays(`${k}-01`, 32).slice(0, 7)) yms.push(k);
    const seen = new Set();
    for (const ym of yms) {
      for (const m of V().marks(R().suggestionsOf(ctx, `${ym}-01`, { all: true }), from, to)) {
        const id = `${m.kind}|${m.s.key}`;
        if (seen.has(id)) continue;
        seen.add(id);
        byKey.set(id, m.s);
        if (!out.has(m.date)) out.set(m.date, []);
        out.get(m.date).push({ kind: m.kind, title: m.s.title, name: m.s.name || "", done: m.done, s: m.s, id });
      }
    }
    return out;
  }

  /** 週・月の一行（wk-ev と同じ形・色だけ別）。時刻の列には準備開始のときだけ「準備」。 */
  const line = (m) => html`<button type="button" class="wk-ev is-social js-social ${m.kind === "prep" ? "is-prep" : ""} ${m.done ? "is-done" : ""}" data-sid="${m.id}"><span class="wk-t">${m.kind === "prep" ? "準備" : ""}</span><span class="chip-dot" style="--cat:var(--kind-social)"></span><span class="wk-n">${m.title}${m.name ? ` ${m.name}` : ""}</span></button>`;
  const lines = (map, k) => (map.get(k) || []).map(line);

  /** 押した行の提案の紙。 */
  function open(id) {
    const s = byKey.get(id);
    if (s) S().suggSheet(s);
  }

  /** 組み直すかの見分け（sheetDigest に入れる）。今日の札と、出している週・月の印。 */
  function sig(face, day) {
    if (!used()) return "";
    const today = KN.util.todayKey(), U = KN.util;
    const out = [day === today ? todayItems().map((s) => [s.key, s.status, s.snoozeUntil, s.left]) : ""];
    if (overlayOn() && (face === "week" || face === "month")) {
      let from, to;
      if (face === "week") { const w = U.weekOf(day); from = w.from; to = w.to; }
      else { from = `${day.slice(0, 7)}-01`; to = `${day.slice(0, 7)}-31`; }
      const m = marks(from, to);
      out.push([...m.entries()].map(([k, v]) => [k, v.map((x) => [x.id, x.done])]));
    }
    return JSON.stringify(out);
  }

  KN.socialDaily = { card, marks, lines, open, sig, overlayOn };
})();
