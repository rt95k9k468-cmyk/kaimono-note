/* social の行事の紙に書くもの（docs/social/screen.md「行事の紙」・data.md「行事の紙に書くもの」）：担当・だれに×額・渡す日・メモ。
   担当・メモ・渡す日は棚 playbooks（鍵＝カード|対象。準備と同じ一件なので来年も引き継ぐ）、額は贈り物の記録（渡す前は planned・丸で given）。
   前回・目安・去年の相手は引くだけで、触るまで書かない（写さず引く）。
   お年玉は、この紙・帰省の紙（tripPart）・ひとこと（fromWord）が同じ贈り物の記録を読み書きする。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon } = KN.util;
  const V = () => KN.social;
  const L = () => KN.store.social;
  const S = () => KN.screens.social;
  const F = () => KN.socialFace;
  const G = () => KN.socialLog;
  const yen = (n) => "¥" + Number(n).toLocaleString("ja-JP");
  const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
  const when = (s) => s.date || s.dueDate || "";
  const occasionOf = (s) => (s.giftId ? "" : KN.socialRules.OCCASION[s.cardId] || "");
  /** 相手を選んで何人でも（お年玉・クリスマス）。ほかは相手が決まっている（誕生日・お中元）。 */
  const isMany = (s) => !s.personId && !s.householdId;
  const TOSHI = "annual.otoshidama", OTOSHI = "お年玉", gap = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
  /** 贈り物の日が、どの年の行事のぶんか。12月に渡すお年玉は、次の元日のぶん。 */
  const yearOf = (occ, d) => +d.slice(0, 4) + (occ === OTOSHI && d.slice(5, 7) === "12" ? 1 : 0);

  /* ---------------- 渡す日（予定とつなぐ） ---------------- */

  /** その年の鍵（発生の鍵の三つ目）。渡す日は年ごと：playbooks.days = { 年: 会の id }。 */
  const termOf = (s) => String(s.key || "").split("|")[2] || when(s).slice(0, 4);
  function meetOf(s) {
    const id = ((S().bookOf(s) || {}).days || {})[termOf(s)], m = id && L().get("interactions", id);
    return m && !m.deletedAt && isDay(m.date) ? m : null;
  }
  const dayOf = (s, m = meetOf(s)) => (m ? m.date : when(s));
  /** 丸を押した日：会が済んでいればその日、ほかは今日（行事と年が違うときは行事の日。年で引くので）。 */
  function gaveOn(s) {
    const m = meetOf(s), d = dayOf(s, m), t = KN.util.todayKey();
    return (m && d <= t) || t.slice(0, 4) !== when(s).slice(0, 4) ? d : t;
  }

  /* ---------------- だれに×額 ---------------- */

  /** その発生の贈り物か：同じ行事・同じ年（か渡す日の会の物）・その相手の「渡す予定／あげた」。 */
  function belongs(s, g, m) {
    const d = when(s);
    if (g.deletedAt || !occasionOf(s) || g.occasion !== occasionOf(s) || (g.direction !== "planned" && g.direction !== "given")) return false;
    if (!(m && g.meetId === m.id)) {
      if (isDay(g.date)) { if (yearOf(g.occasion, g.date) !== +d.slice(0, 4)) return false; } else {
        const c = KN.util.dayKey(new Date(g.createdAt));
        if (g.direction !== "planned" || c > d || d >= V().addDays(c, 365)) return false;
      }
    }
    if (isMany(s)) return true;
    const ids = g.personIds || [];
    return s.personId ? ids.includes(s.personId) : g.householdId === s.householdId || ids.some((i) => (L().get("people", i) || {}).householdId === s.householdId);
  }
  const giftsOf = (s, gifts = L().list("gifts"), m = meetOf(s)) => gifts.filter((g) => belongs(s, g, m));
  /** 行事の一行が言っている渡す物か（これから・daily で二重に並べない）。品物の決まった物は自分の行を持つ。allOf は提案の一覧（要るときだけ引く）。 */
  function carried(allOf) {
    let all = null;
    return (x) => {
      const g = x.rec;
      if (x.kind !== "gift" || g.item || g.direction !== "planned") return false;
      all = all || allOf().filter((s) => occasionOf(s) && !s.hidden && s.status !== "done");
      return all.some((s) => belongs(s, g, meetOf(s)));
    };
  }

  const keyOf = (w) => ((w.personIds || []).length ? [...w.personIds].sort().join("+") : `h:${w.householdId || ""}`);
  /** 帰省に近い元日の年（前後45日か、またぐもの）。年末年始でなければ null。 */
  function tripYear(t) {
    if (!isDay(t.start)) return null;
    const y = +t.start.slice(0, 4) + (t.start.slice(5, 7) >= "07" ? 1 : 0), d = `${y}-01-01`;
    return gap(t.start, d) <= 45 || (isDay(t.end) && t.start <= d && t.end >= d) ? y : null;
  }
  /** 帰省の紙に前に書いた額（棚 trips の toshidama。読むだけで、贈り物へは移さない）：[{ id, amount, y }]。 */
  const oldOf = (t) => (t.toshidama || []).filter((r) => r && r.personId && +r.amount > 0).map((r) => ({ id: r.personId, amount: +r.amount, y: tripYear(t) }));

  /** 並べる行：{ key, personIds, householdId, g 記録か null, hint 記録が無くても出す行, last 前回, rate 目安, wrote 帰省の紙に前に書いた額 }。
      記録の無い行は、この2年にその行事であげた相手と、お年玉なら金額の目安のある子。並びは家族の順（記録しても動かさない）。
      c は引く棚（提案の計算は、渡された一覧だけで数える）。 */
  function linesOf(s, c) {
    const of = (k) => (c ? c[k] || [] : L().list(k)).filter((x) => x && !x.deletedAt), G0 = of("gifts");
    const occ = occasionOf(s), y = +when(s).slice(0, 4), P = of("people").filter((p) => !p.deathDate).sort(S().byFamily), at = new Map(P.map((p, i) => [p.id, i]));
    const past = G0.filter((g) => g.direction === "given" && g.occasion === occ && isDay(g.date) && yearOf(occ, g.date) < y).sort((a, b) => b.date.localeCompare(a.date));
    const old = occ === OTOSHI ? of("trips").flatMap(oldOf).filter((o) => o.y && at.has(o.id)).sort((a, b) => b.y - a.y) : [];
    const X = { people: P, G: V().graph(P), today: when(s) }, rates = V().ratesOf(of("customs")).filter((r) => r.occasion === occ);
    const rateOf = (w) => {
      const p = w.personIds.length === 1 && P.find((q) => q.id === w.personIds[0]), rel = p && rates.length ? V().relationOf(p, X) : "";
      return (rel && (rates.find((r) => r.rel === rel) || rates.find((r) => r.rel === rel.replace(/^.*の/, "")))) || null;
    };
    const oldAt = (w, ok) => (w.personIds.length === 1 && old.find((o) => o.id === w.personIds[0] && ok(o.y))) || null;
    const lastOf = (w) => past.find((g) => (w.personIds.length ? w.personIds.every((i) => (g.personIds || []).includes(i)) : g.householdId === w.householdId)) || oldAt(w, (n) => n < y);
    const rows = giftsOf(s, G0, c ? null : undefined).map((g) => ({ g, personIds: g.personIds || [], householdId: g.householdId || null }));
    const took = new Set(rows.flatMap((x) => (x.personIds.length ? x.personIds : [`h:${x.householdId}`]))), hints = new Map();
    const hint = (w) => { if (!hints.has(keyOf(w))) hints.set(keyOf(w), w); };
    if (!isMany(s)) hint({ personIds: s.personId ? [s.personId] : [], householdId: s.householdId || null });
    else {
      for (const g of past) if (yearOf(occ, g.date) >= y - 2) {
        const ids = (g.personIds || []).filter((i) => at.has(i));
        if (ids.length || (!(g.personIds || []).length && g.householdId && L().get("households", g.householdId))) hint({ personIds: ids, householdId: g.householdId || null });
      }
      for (const o of old) if (o.y <= y && o.y >= y - 2) hint({ personIds: [o.id], householdId: P[at.get(o.id)].householdId || null });
      if (occ === OTOSHI && rates.length) for (const p of P) if (V().schoolText(p, when(s)) && rateOf({ personIds: [p.id] })) hint({ personIds: [p.id], householdId: p.householdId || null });
    }
    for (const x of rows) x.hint = hints.has(keyOf(x));
    for (const w of hints.values()) if (isMany(s) ? !(w.personIds.length ? w.personIds.some((i) => took.has(i)) : took.has(keyOf(w))) : !rows.length) rows.push({ ...w, g: null, hint: true });
    const rank = (x) => (at.has(x.personIds[0]) ? at.get(x.personIds[0]) : P.length);
    return rows.map((x) => ({ ...x, key: keyOf(x), last: lastOf(x), rate: rateOf(x), wrote: (oldAt(x, (n) => n === y) || {}).amount || null, who: x.personIds.map((i) => P[at.get(i)] || L().get("people", i)).filter(Boolean) }))
      .sort((a, b) => rank(a) - rank(b) || String((a.g || {}).createdAt || "").localeCompare(String((b.g || {}).createdAt || "")));
  }
  /** お年玉の札の済：紙に並ぶ全員（薄い行も）に渡したか。印は書かないので、丸を外せば戻る。c は linesOf と同じ。 */
  function everyGiven(s, c) {
    if (s.cardId !== TOSHI || !(c ? c.gifts || [] : L().list("gifts")).some((g) => g.direction === "given" && belongs(s, g, null))) return false;
    return linesOf(s, c).every((x) => x.g && x.g.direction === "given");
  }
  /** 薄く出す額：品物の無い行だけ。帰省の紙に書いた額、前回、目安の順。 */
  const faintOf = (x) => (x.g && x.g.item ? null : x.wrote ? x.wrote : (x.last && typeof x.last.amount === "number" ? x.last.amount : x.rate ? x.rate.amount : null));

  /** 贈り物の紙へ渡す始めの形（日は行事の日か渡す日。その日が来ていれば「あげた」）。 */
  function presetOf(s, w = {}) {
    const m = meetOf(s), date = dayOf(s, m);
    return { direction: date > KN.util.todayKey() ? "planned" : "given", occasion: occasionOf(s), personIds: w.personIds || (s.personId ? [s.personId] : []), householdId: w.householdId || s.householdId || null,
      date, ...(m ? { meetId: m.id } : {}) };
  }
  function addGift(s, x, more) {
    const homes = [...new Set(x.who.map((p) => p.householdId || null))];
    return L().add("gifts", { ...presetOf(s, x), direction: "planned", householdId: homes.length === 1 ? homes[0] : x.householdId, item: "", amount: null, ...more });
  }

  /** 人数・合計・新札の字（額を書いた記録だけ）：[「3人」, 「¥8,000」, 「新札 …」]。無ければ空。 */
  function totalOf(xs, occ) {
    const got = xs.filter((x) => x.g && typeof x.g.amount === "number" && x.g.amount > 0), b = KN.socialTies.billsOf(got.filter((x) => !x.g.item).map((x) => x.g.amount));
    return !got.length ? [] : [`${got.length}${got.every((x) => x.who.length) ? "人" : "件"}`, yen(got.reduce((n, x) => n + x.g.amount, 0)), /お年玉|入園入学/.test(occ) && b.text && `新札 ${b.text}`].filter(Boolean);
  }

  /** だれに×額：名（押すと贈り物の紙）・額（その場で）・丸（渡した）。下に ＋追加 と 人数・合計・新札。{ el, paint, flush }。 */
  function giveList(s) {
    const many = isMany(s), occ = occasionOf(s), el = node(html`<div class="sc-prep sc-give"><ul class="sc-steps"></ul><button type="button" class="chip js-add">${icon("plus")}追加</button><p class="sc-hint js-sum" hidden></p></div>`);
    const ul = el.firstElementChild, sumEl = el.querySelector(".js-sum");
    let xs = [], busy = false;
    const mine = (fn) => { busy = true; try { return fn(); } finally { busy = false; } };
    const nameOf = (x) => x.who.map((p) => p.displayName).join("・") || (x.householdId && (L().get("households", x.householdId) || {}).name) || occ;
    const titleOf = (x) => (many ? nameOf(x) : (x.g && x.g.item) || (x.g && x.g.direction === "given" ? occ : "未定"));
    function subOf(x) {
      const last = x.last && [x.last.item, typeof x.last.amount === "number" && yen(x.last.amount)].filter(Boolean).join(" ");
      return [many && x.who.length === 1 && (V().schoolText(x.who[0], when(s)) || V().ageText(x.who[0], when(s))), many && x.g && x.g.item, last && `前回 ${last}`, x.rate && !(many && last) && `目安 ${yen(x.rate.amount)}`].filter(Boolean).join("・");
    }
    const paintSum = () => {
      const got = totalOf(xs, occ);
      sumEl.hidden = !many || !got.length;
      sumEl.textContent = got.join("・");
    };
    function paintRow(x) {
      const on = !!x.g && x.g.direction === "given", f = faintOf(x), i = x.li.querySelector(".js-yen"), c = x.li.querySelector(".check"), sub = subOf(x);
      x.li.classList.toggle("is-done", on);
      c.setAttribute("aria-checked", String(on));
      x.li.querySelector(".sc-row-text").textContent = titleOf(x);
      x.li.querySelector(".sc-row-when").textContent = sub;
      x.li.querySelector(".sc-row-when").hidden = !sub;
      i.placeholder = f == null ? "金額" : yen(f);
      if (document.activeElement !== i) i.value = x.g && typeof x.g.amount === "number" ? yen(x.g.amount) : "";
    }
    /** 額を書く。消したら、記録だけだった薄い行は元へ（ほかは額だけ空に）。 */
    function put(x, n) {
      const g = x.g;
      if (n === (g && typeof g.amount === "number" ? g.amount : null)) return;
      mine(() => {
        if (g && n == null && x.hint && g.direction === "planned" && !g.item && !g.memo) { L().remove("gifts", g.id); x.g = null; }
        else if (g) x.g = L().update("gifts", g.id, { amount: n });
        else x.g = addGift(s, x, { amount: n });
      });
      x.born = false;
      paintSum();
    }
    function commit(x) {
      clearTimeout(x.timer);
      if (!x.typed) return true;
      const n = S().parseYen(x.li.querySelector(".js-yen").value);
      x.typed = false;
      if (n === undefined) { KN.ui.toast("金額を読み取れませんでした"); return false; }
      put(x, n || null);
      return true;
    }
    /** 丸：渡した／もう一度で渡す前へ。額が空なら薄く出ている額で。丸で作った記録は、外せば消す。 */
    function tick(x) {
      commit(x);
      const g = x.g, f = faintOf(x), on = !!g && g.direction === "given";
      mine(() => {
        if (on && x.born) { L().remove("gifts", g.id); x.g = null; x.born = false; }
        else if (on) x.g = L().update("gifts", g.id, { direction: "planned", date: dayOf(s) });
        else {
          const p = { direction: "given", date: gaveOn(s), ...(f != null && !(g && typeof g.amount === "number") ? { amount: f } : {}) };
          x.born = !g;
          x.g = g ? L().update("gifts", g.id, p) : addGift(s, x, p);
        }
      });
      if (!on) KN.motion.fire("check");
      paintRow(x); paintSum();
    }
    function build(x) {
      x.li = node(html`<li class="sc-step-row sc-prep-row" data-key="${x.key}"><button type="button" class="sc-prep-hit"><span class="sc-row-text"></span><span class="sc-row-when"></span></button>
        <input class="input js-yen" inputmode="numeric" autocomplete="off" enterkeyhint="next" aria-label="${nameOf(x)} 金額"><button type="button" class="check" role="checkbox" aria-label="${nameOf(x)} 渡した">${icon("check")}</button></li>`);
      const i = x.li.querySelector(".js-yen");
      x.li.querySelector(".sc-prep-hit").addEventListener("click", () => { commit(x); if (x.g) S().giftSheet(x.g.id); else S().giftSheet(null, presetOf(s, x)); });
      x.li.querySelector(".check").addEventListener("click", () => tick(x));
      i.addEventListener("focus", () => { const n = x.g && typeof x.g.amount === "number" ? x.g.amount : faintOf(x); i.value = n == null ? "" : String(n); i.select(); });
      /* 打つそばから書く（紙を閉じずにアプリを離れても残る）。空にした途中では消さない。 */
      i.addEventListener("input", () => { x.typed = true; clearTimeout(x.timer); x.timer = setTimeout(() => { const n = S().parseYen(i.value); if (n) put(x, n); }, 500); });
      i.addEventListener("blur", () => { commit(x); setTimeout(() => { if (ul.isConnected && document.activeElement !== i) paintRow(x); }, 0); });
      /* 改行：薄く出ている額のままでも、それで決めて次の欄へ。 */
      i.addEventListener("keydown", (e) => {
        if (!KN.util.isEnter(e)) return;
        e.preventDefault();
        x.typed = true;
        commit(x);
        const all = [...ul.querySelectorAll(".js-yen")], next = all[all.indexOf(i) + 1];
        if (next) next.focus(); else i.blur();
      });
      paintRow(x);
      return x.li;
    }
    /** ほかの紙で足した・直したとき。同じ中身なら触らない（メモを離れた拍の保存で組み直すと、いま押した欄や丸が消えて押しそびれる）。 */
    const markOf = (list) => JSON.stringify(list.map((x) => [x.key, x.g && [x.g.id, x.g.direction, x.g.amount, x.g.item], x.last && [x.last.id, x.last.amount], x.rate, x.wrote, x.who.map((p) => p.displayName)]));
    function paint() {
      if (busy || ul.contains(document.activeElement)) return;
      const now = linesOf(s), born = new Set(xs.filter((x) => x.born && x.g).map((x) => x.g.id));
      if (xs.length && markOf(now) === markOf(xs)) return;
      xs = now;
      for (const x of xs) x.born = !!x.g && born.has(x.g.id);
      ul.replaceChildren(...xs.map(build));
      paintSum();
    }
    paint();
    el.querySelector(".js-add").addEventListener("click", () => S().giftSheet(null, { ...presetOf(s), ...(many ? { personIds: [], householdId: null } : {}) }));
    return { el, paint, flush: () => xs.forEach(commit) };
  }

  /** 会を渡す日にする（null で外す）。行事の日のままだった贈り物も、その日へ。 */
  function setDay(s, m) {
    const old = meetOf(s), was = dayOf(s, old), days = { ...((S().bookOf(s) || {}).days || {}) }, gs = giftsOf(s);
    if (m) days[termOf(s)] = m.id; else delete days[termOf(s)];
    S().bookSet(s, { days });
    for (const g of gs) if ((!g.date || g.date === was) && (!g.meetId || (old && g.meetId === old.id))) L().update("gifts", g.id, { date: m ? m.date : when(s), ...(m || g.meetId ? { meetId: m ? m.id : null } : {}) });
  }
  /** 渡す日：つないだ予定の一行（押すと選び直す）、無ければ ＋追加。{ el, paint }。 */
  function dayList(s) {
    const el = node(html`<div></div>`);
    const lineOf = (m, X) => ({ title: G().say({ kind: "meet", rec: m, date: m.date }, X, true).title, sub: [KN.util.formatDay(m.date), m.place].filter(Boolean).join("・") });
    const make = () => {
      const had = new Set(L().list("interactions").map((x) => x.id)), ids = [...new Set(linesOf(s).flatMap((x) => (x.g ? x.personIds : [])))];
      G().meetSheet(null, { planned: true, date: when(s), personIds: ids }, { save: () => { const m = L().list("interactions").find((x) => !had.has(x.id)); if (m) setDay(s, m); }, undo: () => setDay(s, null) });
    };
    const pick = () => {
      const now = meetOf(s), d = when(s), X = G().kit(), to = new Set(giftsOf(s).flatMap((g) => g.personIds || [])), hit = (m) => ((m.personIds || []).some((i) => to.has(i)) ? 0 : 1);
      const near = L().list("interactions").filter((m) => !m.deletedAt && isDay(m.date) && yearOf(occasionOf(s), m.date) === +d.slice(0, 4) && m.date >= V().addDays(d, -14) && m.date <= V().addDays(d, 31) && !(now && m.id === now.id))
        .sort((a, b) => hit(a) - hit(b) || a.date.localeCompare(b.date)).slice(0, 6);
      if (!near.length && !now) { make(); return; }
      KN.ui.actionSheet([...near.map((m) => { const y = lineOf(m, X); return { label: y.title, sub: y.sub, icon: "calendar", onPick: () => setDay(s, m) }; }), { label: "予定を追加", icon: "plus", onPick: make },
        ...(now ? [{ label: "予定を開く", icon: "edit", onPick: () => G().meetSheet(now.id) }, { label: "つながりを外す", icon: "close", onPick: () => setDay(s, null) }] : [])], "渡す日");
    };
    let was = null;
    const paint = () => {
      const m = meetOf(s), mark = JSON.stringify(m);
      if (mark === was) return;
      was = mark;
      if (m) { el.replaceChildren(S().rowsOf([F().row({ ...lineOf(m, G().kit()), go: pick, attrs: { id: m.id } })])); return; }
      const b = node(html`<button type="button" class="chip js-add">${icon("plus")}追加</button>`);
      b.addEventListener("click", pick);
      el.replaceChildren(b);
    };
    paint();
    return { el, paint };
  }

  /* ---------------- お年玉：ほかの口（帰省の紙・ひとこと） ---------------- */

  /** その年のお年玉の発生。提案に無ければ（過ぎた年・家族の基本がまだ）同じ形を組む。light は引かずに組むだけ（鍵と日で足りるとき）。 */
  function toshiOf(y, light) {
    const date = `${y}-01-01`, c = KN.socialSeed.cards.find((x) => x.id === TOSHI);
    const s = !light && KN.socialRules.suggestionsOf(S().ruleCtx(), KN.util.todayKey(), { all: true, horizon: 400 }).find((x) => x.cardId === TOSHI && x.date === date);
    const o = { key: `${TOSHI}|self|${y}`, cardId: TOSHI, title: c.title, text: c.suggestion, why: [], target: "self", date, dueDate: date, startDate: V().addDays(date, -c.leadDays), status: "open" };
    return s || (light ? o : { ...o, owner: (S().bookOf(o) || {}).owner || "self" });
  }

  /** 帰省の紙の「お年玉」：その年の行事の紙と同じ記録の一行（押すとその紙。帰省の側には書かない）。前に帰省へ書いた額は、まだ記録の無い人のぶんを読むだけ。
      get() は { start, end, toshidama }。年末年始でなく、前の額も無ければ出さない。{ el, paint }。 */
  function tripPart(get) {
    const el = node(html`<div class="field sc-plan-part js-to" role="group" aria-label="お年玉"><span class="field-label">お年玉</span><div></div></div>`), box = el.lastElementChild;
    let was = null;
    function paint() {
      const t = get(), today = KN.util.todayKey(), y = tripYear(isDay(t.start) ? t : { start: today }), xs = y ? linesOf(toshiOf(y, true)).filter((x) => x.g) : [];
      const took = new Set(xs.flatMap((x) => x.personIds)), left = oldOf(t).filter((o) => !took.has(o.id)).map((o) => `${(L().get("people", o.id) || {}).displayName || "名前なし"} ${yen(o.amount)}`);
      const [n, sum, bills] = totalOf(xs, OTOSHI), mark = JSON.stringify([y, n, sum, bills, left]);
      el.hidden = !y && !left.length;
      if (mark === was) return;
      was = mark;
      const go = () => S().suggSheet(toshiOf(y)), out = [];
      if (n) out.push(S().rowsOf([F().row({ title: `${n}・${sum}`, sub: bills || "", go })]));
      else if (y) { const b = node(html`<button type="button" class="chip js-add">${icon("plus")}追加</button>`); b.addEventListener("click", go); out.push(b); }
      if (left.length) out.push(node(html`<p class="sc-hint js-old">以前の入力：${left.join("・")}</p>`));
      box.replaceChildren(...out);
    }
    paint();
    const off = KN.store.subscribe(() => { if (el.isConnected) paint(); else off(); });
    return { el, paint };
  }

  const YEN = /\d[\d,]*\s*[万千]?\s*円|¥\s*\d[\d,]*/g, yens = (t) => (t.match(YEN) || []).length;
  /** 一句の { 人の id の並び, 額 }。人だけ・額だけの句は片方が空。もらった物・知らない名前・ほかの字が残る句は null。 */
  function wordPart(t, c) {
    const read = (x) => { const g = V().parseGift(x, c), left = g.item.replace(/(?:を|の)?(?:用意|準備|予定)(?:する|した)?|お?年玉|ずつ/g, "").replace(/^[\sをのにはへ]+|[\sをのにはへ]+$/g, ""), bare = g.amount == null && left ? S().parseYen(left) : undefined;
      return { g, n: g.amount == null ? bare || null : g.amount, left: bare ? "" : left }; };
    let x = read(t);
    if (x.left && /と/.test(t)) x = read(t.replace(/と/g, "、"));   // 「甲と乙に」
    const g = x.g, role = (r) => g.personIds.some((i) => ((L().get("people", i) || {}).roles || []).includes(r));
    /* わが子の「◯◯のお年玉」はもらった物かもしれない。「に・へ」か「あげた」があるときだけ。 */
    if (g.direction === "received" || g.unknown.length || g.ambiguous.length || x.left || yens(t) > 1 || role("self") || (role("child") && !g.direction && !/[にへ]/.test(t))) return null;
    return { ids: g.personIds, n: x.n };
  }
  /** ひとこと「◯◯にお年玉 3000円」（「、」で何人でも）を、その年のお年玉の記録へ。もう書いた相手は、その一件の額を直す。
      日が無ければ渡す日（元日か、つないだ予定）で、先なら渡す予定・過ぎていれば渡した。読めなければ null（ほかの読みへ）。{ undo, edit }。 */
  function fromWord(text, c) {
    const t = String(text || "").normalize("NFKC"), today = c.today;
    if (!/年玉/.test(t)) return null;
    const g = V().parseGift(t, c), list = [];
    if (g.occasion !== OTOSHI || g.direction === "received") return null;
    for (const x of yens(t) > 1 ? t.split(/[、。;\n]|,(?!\d{3}(?!\d))/).filter((z) => z.trim()) : [t]) {
      const w = wordPart(x, c);
      if (!w || (w.ids.length ? !w.n : w.n)) return null;
      for (const id of w.ids) list.push([id, w.n]);
    }
    if (!list.length) return null;
    /* 年も向きも書いていない日は、今日に近いほうの年（暮れの「1/1」は次の元日）。 */
    const near = (d) => (g.direction || /\d{4}[/\-.年]/.test(t) || d.endsWith("02-29") ? d : [-1, 0, 1].map((k) => `${+d.slice(0, 4) + k}${d.slice(4)}`).sort((a, b) => gap(a, today) - gap(b, today))[0]);
    const d = g.dateFound ? near(g.date) : "", y = d ? yearOf(OTOSHI, d) : +today.slice(0, 4) + (today.slice(5, 7) >= "10" ? 1 : 0);
    const s = toshiOf(y, true), m = meetOf(s), way = g.direction || ((d || dayOf(s, m)) > today ? "planned" : "given"), date = d || (way === "given" ? gaveOn(s) : dayOf(s, m)), undo = [], ids = [];
    for (const [id, amount] of list) {
      const p = L().get("people", id), old = giftsOf(s).find((x) => !x.item && (x.personIds || []).length === 1 && x.personIds[0] === id);
      const put = { amount, ...(old && !d && (old.direction === "given" || way === "planned") ? {} : { direction: old && old.direction === "given" ? "given" : way, date, ...(d && m && d !== m.date ? { meetId: null } : {}) }) };
      if (old) {
        const back = Object.fromEntries(Object.keys(put).map((k) => [k, old[k] === undefined ? null : old[k]]));
        L().update("gifts", old.id, put);
        undo.push(() => L().update("gifts", old.id, back)); ids.push(old.id);
      } else { const r = addGift(s, { who: [p], personIds: [id], householdId: p.householdId || null }, put); undo.push(() => L().remove("gifts", r.id)); ids.push(r.id); }
    }
    return { undo: () => undo.reverse().forEach((f) => f()), edit: () => (ids.length === 1 ? S().giftSheet(ids[0]) : S().suggSheet(toshiOf(y))) };
  }

  /* ---------------- 担当・メモ ---------------- */

  /** 担当の札（一つ。来年も引き継ぐ）。 */
  function ownerChips(s, owners) {
    const el = node(html`<div class="js-own"></div>`);
    let now = s.owner || "self";
    const paint = () => KN.ui.chipRow(el, owners, { activeId: now, onPick: (id) => { KN.motion.fire("select"); if (id !== now) { now = id; S().bookSet(s, { owner: id }); } paint(); } });
    paint();
    return el;
  }
  /** メモの欄（打つそばから書く。来年も引き継ぐ）。{ el, flush }。 */
  function memoField(s) {
    const el = node(html`<label class="field"><span class="field-label">メモ</span>${KN.ui.line("js-note", (S().bookOf(s) || {}).memo || "", "done")}</label>`), t = el.querySelector(".js-note");
    let timer = 0;
    const flush = () => { clearTimeout(timer); const v = t.value.trim(); if (v !== ((S().bookOf(s) || {}).memo || "")) S().bookSet(s, { memo: v }); };
    t.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(flush, 500); });
    t.addEventListener("blur", flush);
    t.addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); t.blur(); } });
    return { el, flush };
  }

  KN.socialPlan = { occasionOf, isMany, presetOf, gaveOn, carried, giveList, dayList, ownerChips, memoField, linesOf, giftsOf, meetOf, everyGiven, tripPart, fromWord };
})();
