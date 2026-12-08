/* =========================================================
   くらしノート — social の親戚・友人・季節（docs/social/PLAN.md Phase 7・docs/social/screen.md「親戚・友人・季節（Phase 7）」）
   出来事（棚 events）の紙と一覧。提案は social-rules.js の event・memorial が棚を読んで作る（写さない）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node } = KN.util;
  const V = () => KN.social;
  const L = () => KN.store.social;
  const S = () => KN.screens.social;

  /* 種類は知識カード event.* の eventKind と同じ id。 */
  const EVENT_KINDS = [{ id: "birth", label: "出産" }, { id: "marriage", label: "結婚" }, { id: "death", label: "訃報" },
    { id: "hospital", label: "入院" }, { id: "moving", label: "引っ越し" }, { id: "enrollment", label: "入園・入学" },
    { id: "stay", label: "お世話になった" }];
  const kindLabel = (k) => (EVENT_KINDS.find((x) => x.id === k) || { label: "出来事" }).label;
  const dayText = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || "") ? `${+d.slice(0, 4)}/${+d.slice(5, 7)}/${+d.slice(8, 10)}` : "");
  const live = (a) => a.filter((x) => x && !x.deletedAt);

  /** 訃報を入れたときに直すもの：亡くなった人の命日（無ければ）と、その人の家のその年の喪中。
      喪中の年は年賀状を出す年（12月の年）＝亡くなった年。返すのは [{ kind, id, patch, back }]。 */
  function deathPatches(ev, people, houses) {
    if (!ev || ev.kind !== "death" || !/^\d{4}-/.test(ev.date || "")) return [];
    const y = +ev.date.slice(0, 4), out = [], seen = new Set();
    for (const id of ev.personIds || []) {
      const p = people.find((x) => x.id === id);
      if (!p) continue;
      if (!p.deathDate) out.push({ kind: "people", id, patch: { deathDate: ev.date }, back: { deathDate: null } });
      const hid = ev.householdId || p.householdId;
      const h = hid && !seen.has(hid) && houses.find((x) => x.id === hid);
      if (!h) continue;
      seen.add(hid);
      if (!(h.greetings || []).some((g) => g && g.year === y && g.mourning)) {
        out.push({ kind: "households", id: h.id, patch: { greetings: V().withGreeting(h, y, { mourning: true }) }, back: { greetings: h.greetings || [] } });
      }
    }
    return out;
  }

  /** 出来事の紙。preset は新しく作るときの既定（{ personIds, kind }）。 */
  function eventSheet(id, preset) {
    const d = (id && L().get("events", id)) || { kind: "birth", date: KN.util.todayKey(), personIds: [], ...(preset || {}) };
    const P = live(L().list("people")).sort((a, b) => String(a.kana || a.displayName).localeCompare(String(b.kana || b.displayName), "ja"));
    let kind = d.kind, mourn = true;
    const ids = new Set(d.personIds || []);
    const body = node(html`
      <div class="sc-form sc-event-form">
        <div class="field is-wrap"><span class="field-label">種類</span><div class="js-kind"></div></div>
        <label class="field"><span class="field-label">日</span>
          <input class="input js-date" value="${dayText(d.date)}" placeholder="12/24" autocomplete="off" enterkeyhint="next"></label>
        <div class="field is-wrap"><span class="field-label">人</span><div class="js-who"></div></div>
        <div class="field is-wrap js-mourn-f" hidden><span class="field-label">喪中</span><div class="js-mourn"></div></div>
        <label class="field"><span class="field-label">メモ</span>
          <input class="input js-memo" value="${d.memo || ""}" autocomplete="off" enterkeyhint="done"></label>
      </div>
    `);
    const $ = (q) => body.querySelector(q);
    const paint = () => {
      KN.ui.chipRow($(".js-kind"), EVENT_KINDS, { activeId: kind, onPick: (k) => { kind = k; KN.motion.fire("select"); paint(); } });
      /* 喪中にするかは、新しい訃報で家のある人を選んだときだけ訊く。 */
      const f = $(".js-mourn-f");
      f.hidden = !!id || kind !== "death" || ![...ids].some((pid) => (P.find((p) => p.id === pid) || {}).householdId);
      if (!f.hidden) KN.ui.chipRow($(".js-mourn"), [{ id: "yes", label: "その家を喪中に" }, { id: "no", label: "しない" }],
        { activeId: mourn ? "yes" : "no", onPick: (v) => { mourn = v === "yes"; KN.motion.fire("select"); paint(); } });
    };
    S().multiChips($(".js-who"), P.map((p) => ({ id: p.id, label: p.displayName || "名前なし" })), ids, paint);
    paint();
    let extra = [];
    const read = () => {
      const day = V().parseDay($(".js-date").value, KN.util.todayKey());
      if (!day) { $(".js-date").focus(); KN.ui.toast("日を読めませんでした"); return null; }
      if (!ids.size) { KN.ui.toast("人を選んでください"); return null; }
      const rec = { kind, date: day.date || KN.util.todayKey(), personIds: [...ids], memo: $(".js-memo").value.trim() };
      extra = id ? [] : deathPatches(rec, L().list("people"), L().list("households")).filter((x) => mourn || x.kind === "people");
      return rec;
    };
    const also = { save: () => extra.forEach((x) => L().update(x.kind, x.id, x.patch)), undo: () => extra.forEach((x) => L().update(x.kind, x.id, x.back)) };
    return S().formSheet({ kind: "events", id, title: id ? kindLabel(d.kind) : "出来事を記録", body, read, also,
      first: $(".js-date"), watch: () => JSON.stringify([kind, [...ids]]) });
  }

  /** 人と家の面の見方「出来事」：新しい日の順。 */
  function eventParts() {
    const P = new Map(L().list("people").map((p) => [p.id, p.displayName]));
    const list = live(L().list("events")).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const sec = node(html`
      <section class="sc-part sc-events" aria-label="出来事">
        <h2 class="sc-h"><span>出来事</span>
          <button type="button" class="btn btn-soft btn-sm sc-h-btn js-add-event">${KN.util.icon("plus")}<span>出来事</span></button></h2>
      </section>
    `);
    sec.querySelector(".js-add-event").addEventListener("click", () => eventSheet(null));
    if (!list.length) return [sec];
    const ul = node(html`<ul class="card sc-rows"></ul>`);
    for (const e of list) {
      const names = (e.personIds || []).map((i) => P.get(i)).filter(Boolean).join("・");
      const li = node(html`
        <li class="sc-row" data-id="${e.id}" data-kind="${e.kind}">
          <button type="button" class="sc-row-hit"><span class="sc-row-when sc-day">${KN.util.formatDay(e.date)}</span>
            <span class="sc-row-text">${names || "—"}<span class="sc-tag">${kindLabel(e.kind)}</span></span></button>
        </li>`);
      li.querySelector(".sc-row-hit").addEventListener("click", () => eventSheet(e.id));
      ul.append(li);
    }
    sec.append(ul);
    return [sec];
  }

  KN.socialTies = { EVENT_KINDS, deathPatches, eventSheet, eventParts };
})();
