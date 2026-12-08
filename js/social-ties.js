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

  /* ---------- つきあい（連絡の間隔・次に会ったら・会った） ---------- */

  const GAPS = [{ id: "0", label: "なし" }, { id: "30", label: "1か月" }, { id: "90", label: "3か月" }, { id: "180", label: "半年" }, { id: "365", label: "1年" }];
  const words = (x) => String(x || "").split(/[、,，]/).map((w) => w.trim()).filter(Boolean);

  /** 人の最後に会った日と次に会う日（やりとりの棚と lastContact から。今日はまだ「次」）。 */
  function meetOf(p, interactions, today) {
    const ds = live(interactions).filter((i) => (i.personIds || []).includes(p.id)).map((i) => i.date).filter(Boolean);
    const last = [p.lastContact, ...ds.filter((d) => d < today)].filter(Boolean).sort().pop() || null;
    const next = ds.filter((d) => d >= today).sort()[0] || null;
    return { last, next };
  }

  /** 人の紙の畳み「つきあい」。el を紙に差し、read() の欄を保存に混ぜる。知らない間隔の値は札を押すまで残す。 */
  function tiesFields(d) {
    let gap = d.keepInTouchDays > 0 ? String(d.keepInTouchDays) : "0";
    const m = d.id ? meetOf(d, L().list("interactions"), KN.util.todayKey()) : { last: null, next: null };
    const el = node(html`
      <details class="set-more sc-more js-ties">
        <summary>つきあい</summary>
        <div class="field is-wrap"><span class="field-label">連絡の間隔</span><div class="js-gap"></div></div>
        <label class="field"><span class="field-label">次に会ったら</span>
          <input class="input js-ask" value="${(d.askNext || []).join("、")}" autocomplete="off" enterkeyhint="next"></label>
        ${m.last || m.next ? html`<p class="sc-meet-line">${[m.last ? `前に会った ${KN.util.formatDay(m.last)}` : "", m.next ? `次に会う ${KN.util.formatDay(m.next)}` : ""].filter(Boolean).join("・")}</p>` : ""}
      </details>
    `);
    el.open = gap !== "0" || !!(d.askNext || []).length;
    const paint = () => KN.ui.chipRow(el.querySelector(".js-gap"), GAPS, { activeId: gap, onPick: (v) => { gap = v; KN.motion.fire("select"); paint(); } });
    paint();
    return { el, read: () => ({ keepInTouchDays: +gap || null, askNext: words(el.querySelector(".js-ask").value) }) };
  }

  /** ＋の札「会った」「近況」のひとこと。相手が一人以上に決まり、知らない名前が無いときだけ記録（rec と元に戻す）。
      会った：やりとり（日が今日より先なら予定＝次に会う人に出る）。近況：その人の updates に一件。 */
  function quickTie(tag, text, ctx) {
    if (tag !== "会った" && tag !== "近況") return null;
    const g = V().parseGift(text, { ...ctx, tag: null });
    const ids = g.personIds.length ? g.personIds : [];
    if (!ids.length || g.unknown.length || g.ambiguous.length) return null;
    /* メモは元の字から、名前か日だけの語を落としたもの（贈答の読みは行事のことばを食うので item は使わない）。 */
    const note = String(text).normalize("NFKC").split(/\s+/).filter((w) => {
      const x = w && V().parseGift(w, { ...ctx, tag: null });
      return x && !((x.personIds.length || x.dateFound) && !x.item);
    }).join(" ").trim();
    const day = g.date || ctx.today;
    if (tag === "会った") {
      const r = L().add("interactions", { date: day, personIds: ids, summary: note });
      return { say: day > ctx.today ? "会う予定に入れました" : "会ったに入れました", undo: () => L().remove("interactions", r.id) };
    }
    if (!note) return null;
    const ps = ids.map((i) => L().get("people", i)).filter(Boolean);
    ps.forEach((p) => L().update("people", p.id, { updates: [...(p.updates || []), { date: day, text: note }] }));
    return { say: "近況に入れました", undo: () => ps.forEach((p) => L().update("people", p.id, { updates: p.updates || [] })) };
  }

  /* ---------- 保留（ティックラー） ---------- */

  /** 保留を 戻ってきた（resurfaceOn が今日まで。古い順）と 待っている（日の近い順）に分ける。 */
  function holdsOf(holds, today) {
    const L0 = live(holds).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.resurfaceOn || "")).sort((a, b) => a.resurfaceOn.localeCompare(b.resurfaceOn));
    return { due: L0.filter((x) => x.resurfaceOn <= today), wait: L0.filter((x) => x.resurfaceOn > today) };
  }

  /** ＋の札「保留」：日が読めたら保留へ（相手が一人に決まればその人に結ぶ）。日が無ければ null（受信箱へ）。 */
  function quickHold(text, ctx) {
    const g = V().parseGift(text, { ...ctx, tag: null });
    if (!g.dateFound) return null;
    const words2 = String(text).normalize("NFKC").split(/\s+/).filter((w) => !V().parseGift(w, { ...ctx, tag: null }).dateFound);
    const rec = L().add("holds", { text: words2.join(" ").trim() || text, resurfaceOn: g.date,
      ...(g.personIds.length === 1 && !g.ambiguous.length ? { personId: g.personIds[0] } : {}) });
    return { say: `${KN.util.formatDay(g.date)}に戻します`, undo: () => L().remove("holds", rec.id) };
  }

  function holdSheet(id) {
    const d = L().get("holds", id);
    const body = node(html`
      <div class="sc-form sc-hold-form">
        <label class="field"><span class="field-label">内容</span>
          <input class="input js-text" value="${d.text || ""}" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">戻す日</span>
          <input class="input js-date" value="${dayText(d.resurfaceOn)}" autocomplete="off" enterkeyhint="done"></label>
      </div>
    `);
    const $ = (q) => body.querySelector(q);
    const read = () => {
      const text = $(".js-text").value.trim();
      if (!text) { $(".js-text").focus(); return null; }
      const day = V().parseDay($(".js-date").value, KN.util.todayKey());
      if (!day || !day.date) { $(".js-date").focus(); KN.ui.toast("日を読めませんでした"); return null; }
      return { text, resurfaceOn: day.date };
    };
    return S().formSheet({ kind: "holds", id, title: "保留", body, read, first: $(".js-text") });
  }

  /** ホームの「保留」：戻ってきたものに 済（印）・あとで（1週間）。待っているものは畳む。 */
  function holdPart() {
    const today = KN.util.todayKey(), { due, wait } = holdsOf(L().list("holds"), today);
    if (!due.length && !wait.length) return null;
    const sec = node(html`<section class="sc-part sc-holds" aria-label="保留"><h2 class="sc-h"><span>保留</span></h2></section>`);
    const row = (x, live2) => {
      const li = node(html`
        <li class="sc-row" data-id="${x.id}">
          <button type="button" class="sc-row-hit"><span class="sc-row-when sc-day">${KN.util.formatDay(x.resurfaceOn)}</span>
            <span class="sc-row-text">${x.text}</span></button>
          ${live2 ? html`<button type="button" class="btn btn-soft btn-sm sc-step js-later">あとで</button><button type="button" class="btn btn-soft btn-sm sc-step js-done">済</button>` : ""}
        </li>`);
      li.querySelector(".sc-row-hit").addEventListener("click", () => holdSheet(x.id));
      if (live2) {
        li.querySelector(".js-done").addEventListener("click", () => {
          L().remove("holds", x.id);
          KN.motion.fire("save");
          KN.ui.toast("済にしました", { action: { label: "元に戻す", onClick: () => L().restore("holds", x.id) } });
        });
        li.querySelector(".js-later").addEventListener("click", () => {
          L().update("holds", x.id, { resurfaceOn: V().addDays(today, 7) });
          KN.motion.fire("save");
          KN.ui.toast("1週間あとに戻します", { action: { label: "元に戻す", onClick: () => L().update("holds", x.id, { resurfaceOn: x.resurfaceOn }) } });
        });
      }
      return li;
    };
    if (due.length) {
      const ul = node(html`<ul class="card sc-rows sc-hold-due"></ul>`);
      due.forEach((x) => ul.append(row(x, true)));
      sec.append(ul);
    }
    if (wait.length) {
      const more = node(html`<details class="set-more sc-more sc-hold-wait"><summary>${`待っている ${wait.length}件`}</summary><ul class="card sc-rows"></ul></details>`);
      wait.forEach((x) => more.querySelector("ul").append(row(x, false)));
      sec.append(more);
    }
    return sec;
  }

  KN.socialTies = { EVENT_KINDS, deathPatches, eventSheet, eventParts, GAPS, meetOf, tiesFields, quickTie, holdsOf, quickHold, holdSheet, holdPart };
})();
