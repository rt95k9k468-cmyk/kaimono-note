/* social の行事の紙に書くもの（docs/social/screen.md「行事の紙」・data.md「行事の紙に書くもの」）：担当・だれに×額・渡す日・メモ。
   担当・メモ・渡す日は棚 playbooks（鍵＝カード|対象。準備と同じ一件なので来年も引き継ぐ）、額は贈り物の記録（渡す前は planned・丸で given）。
   前回・目安・去年の相手は引くだけで、触るまで書かない（写さず引く）。 */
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
      if (isDay(g.date)) { if (g.date.slice(0, 4) !== d.slice(0, 4)) return false; } else {
        const c = KN.util.dayKey(new Date(g.createdAt));
        if (g.direction !== "planned" || c > d || d >= V().addDays(c, 365)) return false;
      }
    }
    if (isMany(s)) return true;
    const ids = g.personIds || [];
    return s.personId ? ids.includes(s.personId) : g.householdId === s.householdId || ids.some((i) => (L().get("people", i) || {}).householdId === s.householdId);
  }
  const giftsOf = (s) => { const m = meetOf(s); return L().list("gifts").filter((g) => belongs(s, g, m)); };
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
  /** 並べる行：{ key, personIds, householdId, g 記録か null, hint 記録が無くても出す行, last 前回, rate 目安 }。
      記録の無い行は、この2年にその行事であげた相手と、お年玉なら金額の目安のある子。並びは家族の順（記録しても動かさない）。 */
  function linesOf(s) {
    const occ = occasionOf(s), y = when(s).slice(0, 4), P = L().list("people").filter((p) => !p.deathDate).sort(S().byFamily), at = new Map(P.map((p, i) => [p.id, i]));
    const past = L().list("gifts").filter((g) => !g.deletedAt && g.direction === "given" && g.occasion === occ && isDay(g.date) && g.date.slice(0, 4) < y).sort((a, b) => b.date.localeCompare(a.date));
    const X = { people: P, G: V().graph(P), today: when(s) }, rates = V().ratesOf(L().list("customs")).filter((r) => r.occasion === occ);
    const rateOf = (w) => {
      const p = w.personIds.length === 1 && P.find((q) => q.id === w.personIds[0]), rel = p && rates.length ? V().relationOf(p, X) : "";
      return (rel && (rates.find((r) => r.rel === rel) || rates.find((r) => r.rel === rel.replace(/^.*の/, "")))) || null;
    };
    const lastOf = (w) => past.find((g) => (w.personIds.length ? w.personIds.every((i) => (g.personIds || []).includes(i)) : g.householdId === w.householdId)) || null;
    const rows = giftsOf(s).map((g) => ({ g, personIds: g.personIds || [], householdId: g.householdId || null }));
    const took = new Set(rows.flatMap((x) => (x.personIds.length ? x.personIds : [`h:${x.householdId}`]))), hints = new Map();
    const hint = (w) => { if (!hints.has(keyOf(w))) hints.set(keyOf(w), w); };
    if (!isMany(s)) hint({ personIds: s.personId ? [s.personId] : [], householdId: s.householdId || null });
    else {
      for (const g of past) if (+g.date.slice(0, 4) >= +y - 2) {
        const ids = (g.personIds || []).filter((i) => at.has(i));
        if (ids.length || (!(g.personIds || []).length && g.householdId && L().get("households", g.householdId))) hint({ personIds: ids, householdId: g.householdId || null });
      }
      if (occ === "お年玉" && rates.length) for (const p of P) if (V().schoolText(p, when(s)) && rateOf({ personIds: [p.id] })) hint({ personIds: [p.id], householdId: p.householdId || null });
    }
    for (const x of rows) x.hint = hints.has(keyOf(x));
    for (const w of hints.values()) if (isMany(s) ? !(w.personIds.length ? w.personIds.some((i) => took.has(i)) : took.has(keyOf(w))) : !rows.length) rows.push({ ...w, g: null, hint: true });
    const rank = (x) => (at.has(x.personIds[0]) ? at.get(x.personIds[0]) : P.length);
    return rows.map((x) => ({ ...x, key: keyOf(x), last: lastOf(x), rate: rateOf(x), who: x.personIds.map((i) => P[at.get(i)] || L().get("people", i)).filter(Boolean) }))
      .sort((a, b) => rank(a) - rank(b) || String((a.g || {}).createdAt || "").localeCompare(String((b.g || {}).createdAt || "")));
  }
  /** 薄く出す額：品物の無い行だけ。前回、無ければ目安。 */
  const faintOf = (x) => (x.g && x.g.item ? null : (x.last && typeof x.last.amount === "number" ? x.last.amount : x.rate ? x.rate.amount : null));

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
      const got = xs.filter((x) => x.g && typeof x.g.amount === "number" && x.g.amount > 0), b = KN.socialTies.billsOf(got.filter((x) => !x.g.item).map((x) => x.g.amount));
      sumEl.hidden = !many || !got.length;
      sumEl.textContent = [`${got.length}${got.every((x) => x.who.length) ? "人" : "件"}`, yen(got.reduce((n, x) => n + x.g.amount, 0)), /お年玉|入園入学/.test(occ) && b.text && `新札 ${b.text}`].filter(Boolean).join("・");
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
    const markOf = (list) => JSON.stringify(list.map((x) => [x.key, x.g && [x.g.id, x.g.direction, x.g.amount, x.g.item], x.last && x.last.id, x.rate, x.who.map((p) => p.displayName)]));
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
      const near = L().list("interactions").filter((m) => !m.deletedAt && isDay(m.date) && m.date.slice(0, 4) === d.slice(0, 4) && m.date >= V().addDays(d, -14) && m.date <= V().addDays(d, 31) && !(now && m.id === now.id))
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

  KN.socialPlan = { occasionOf, isMany, presetOf, gaveOn, carried, giveList, dayList, ownerChips, memoField, linesOf, giftsOf, meetOf };
})();
