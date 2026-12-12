/* social の親戚・友人・季節（docs/social/screen.md）：出来事・つきあい・保留・帰省・定番。提案は social-rules.js が棚を読んで作る。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node } = KN.util;
  const V = () => KN.social;
  const L = () => KN.store.social;
  const S = () => KN.screens.social;

  /* 種類は知識カード event.* の eventKind と同じ id。 */
  const EVENT_KINDS = [{ id: "pregnancy", label: "妊娠" }, { id: "birth", label: "出産" }, { id: "marriage", label: "結婚" }, { id: "death", label: "訃報" },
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
        <label class="field js-due-f" hidden><span class="field-label">出産予定日</span>
          <input class="input js-due" value="${dayText(d.dueDate)}" placeholder="6/20" autocomplete="off" enterkeyhint="next"></label>
        <div class="field is-wrap"><span class="field-label">人</span><div class="js-who"></div></div>
        <div class="field is-wrap js-mourn-f" hidden><span class="field-label">喪中</span><div class="js-mourn"></div></div>
        <label class="field"><span class="field-label">メモ</span>
          <input class="input js-memo" value="${d.memo || ""}" autocomplete="off" enterkeyhint="done"></label>
      </div>
    `);
    const $ = (q) => body.querySelector(q);
    const paint = () => {
      KN.ui.chipRow($(".js-kind"), EVENT_KINDS, { activeId: kind, onPick: (k) => { kind = k; KN.motion.fire("select"); paint(); } });
      $(".js-due-f").hidden = kind !== "pregnancy";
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
      /* 出産予定日（妊娠だけ。空でよい）。月日だけで過ぎた日なら来年。 */
      if (kind === "pregnancy") {
        const t = $(".js-due").value, due = V().parseDay(t, KN.util.todayKey());
        if (!due) { $(".js-due").focus(); KN.ui.toast("日を読めませんでした"); return null; }
        rec.dueDate = due.date && !/^\s*\d{4}/.test(t.normalize("NFKC")) && due.date < KN.util.todayKey() ? `${+due.date.slice(0, 4) + 1}${due.date.slice(4)}` : due.date;
      }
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
        <div class="field is-wrap"><span class="field-label">連絡の目安</span><div class="js-gap"></div></div>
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

  /** 保留の済（印を消す）・あとで（1週間）。5秒の「元に戻す」。quiet は丸がもう震わせたとき。 */
  function holdAct(x, kind, quiet) {
    if (!quiet) KN.motion.fire("save");
    if (kind === "done") {
      L().remove("holds", x.id);
      return KN.ui.toast("済にしました", { action: { label: "元に戻す", onClick: () => L().restore("holds", x.id) } });
    }
    L().update("holds", x.id, { resurfaceOn: V().addDays(KN.util.todayKey(), 7) });
    KN.ui.toast("1週間あとに戻します", { action: { label: "元に戻す", onClick: () => L().update("holds", x.id, { resurfaceOn: x.resurfaceOn }) } });
  }
  /** 保留の一行（ホームのすること・週次レビュー）：相手の顔か砂時計の台・内容・戻す日。戻ってきたものは右に済ませる丸と払い。 */
  function holdRow(x, live2) {
    const p = x.personId && L().get("people", x.personId), F = KN.socialFace;
    const li = F.row({ lead: p ? F.face(p, 40) : F.ped("misc", 40, "hourglass"), title: x.text, sub: [KN.util.formatDay(x.resurfaceOn), p && p.displayName].filter(Boolean).join("・"),
      end: false, go: () => holdSheet(x.id), cls: "sc-hold", attrs: { id: x.id } });
    if (live2) { F.dot(li, x.text, () => holdAct(x, "done", true)); S().swipeOn(li, (k) => holdAct(x, k)); }
    return li;
  }
  /** 週次レビューの「保留」：戻ってきたものと、待っているもの（畳む）。 */
  function holdPart() {
    const today = KN.util.todayKey(), { due, wait } = holdsOf(L().list("holds"), today);
    if (!due.length && !wait.length) return null;
    const sec = node(html`<section class="sc-part sc-holds" aria-label="保留"><h2 class="sc-h"><span>保留</span></h2></section>`);
    if (due.length) {
      const ul = node(html`<ul class="card sc-rows sc-hold-due"></ul>`);
      ul.append(...due.map((x) => holdRow(x, true)));
      sec.append(ul);
    }
    if (wait.length) sec.append(holdWait(wait));
    return sec;
  }
  const holdWait = (wait) => { const d = node(html`<details class="set-more sc-more sc-hold-wait"><summary>${`待っている ${wait.length}件`}</summary><ul class="card sc-rows"></ul></details>`);
    d.querySelector("ul").append(...wait.map((x) => holdRow(x, false)));
    return d; };

  /* ---------- 帰省プランナー（棚 trips）と 我が家の定番 ---------- */

  const BOOK_LEAD = 45;
  const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
  /** 予約を始める日：入れた日、無ければ出発の45日前（知識カード「帰省」の準備開始と同じ）。 */
  const bookOn = (t) => (isDay(t.bookOn) ? t.bookOn : isDay(t.start) ? V().addDays(t.start, -BOOK_LEAD) : null);
  /** その年のその月日（2/29 は平年なら 3/1）。 */
  const inYear = (d, y) => (!isDay(d) ? "" : d.slice(5) === "02-29" && !((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0) ? `${y}-03-01` : `${y}-${d.slice(5)}`);
  const mdText = (d) => (isDay(d) ? `${+d.slice(5, 7)}/${+d.slice(8, 10)}` : "");
  const yen = (n) => `${Math.round(n).toLocaleString("ja-JP")}円`;

  /** お年玉の袋の数と合計と、要る新札（1万・5千・千円）。千円に満たない分は小銭として数えない。 */
  function billsOf(amounts) {
    const bills = { 10000: 0, 5000: 0, 1000: 0 };
    let sum = 0;
    const list = amounts.filter((a) => Number.isFinite(a) && a > 0);
    for (const a of list) {
      sum += a;
      let r = Math.floor(a / 1000) * 1000;
      for (const b of [10000, 5000, 1000]) { bills[b] += Math.floor(r / b); r %= b; }
    }
    return { n: list.length, sum, bills, text: [[10000, "1万円"], [5000, "5千円"], [1000, "千円"]].filter(([k]) => bills[k]).map(([k, l]) => `${l}×${bills[k]}`).join("・") };
  }

  /** 相手別のお土産のかぶり。返すのは { 人の id: ["理由"…] }。前に同じ家へ贈った／もらった物（贈答の棚）と、同じ家で別の人に持っていく物、
      ほかの帰省で同じ家に持っていった物。ctx = { people, households, gifts, customs, trips, today }。 */
  function souvenirClash(trip, ctx) {
    const fk = (x) => KN.util.foldKana(String(x || "")).replace(/\s+/g, "");
    const near = (a, b) => a.length >= 2 && b.length >= 2 && (a.includes(b) || b.includes(a));
    const people = live(ctx.people || []), hid = (id) => (people.find((p) => p.id === id) || {}).householdId || null;
    const rows = (trip.souvenirs || []).filter((r) => r && r.personId && fk(r.item));
    const out = {};
    for (const r of rows) {
      const why = [], w = fk(r.item), h = hid(r.personId);
      const c = V().checkOf({ personId: r.personId, occasion: "お土産", item: r.item }, ctx);
      c.dupes.slice(0, 2).forEach((g) => why.push(`${KN.util.formatDay(g.date) || "前に"} ${g.item}`));
      const same = (x) => x.personId === r.personId || (h && hid(x.personId) === h);
      for (const o of rows) if (o !== r && same(o) && near(fk(o.item), w)) why.push("同じ家に持っていく物");
      for (const t of live(ctx.trips || [])) {
        if (t.id === trip.id) continue;
        for (const o of t.souvenirs || []) if (o && same(o) && near(fk(o.item), w)) why.push(`${t.name || "前の帰省"}にも`);
      }
      if (why.length) out[r.personId] = [...new Set(why)];
    }
    return out;
  }

  const tripCtx = () => ({ people: L().list("people"), households: L().list("households"), gifts: L().list("gifts"),
    customs: L().list("customs"), trips: L().list("trips"), today: KN.util.todayKey() });

  /** お年玉の既定の額：我が家の相場、無ければ前にあげた額。 */
  function otoshidamaOf(personId, ctx) {
    const c = V().checkOf({ personId, occasion: "お年玉" }, ctx);
    return (c.rate && c.rate.amount) || (c.last && c.last.amount) || 0;
  }

  /** 帰省の日の欄：年が無ければ、出発・帰りは from より前なら翌年（12月に「1/3」と書けば来年）、予約の日（back）は from より後なら前の年。 */
  function dayFrom(text, from, back) {
    const r = V().parseDay(text, from);
    if (!r || !r.date || /\d{4}/.test(String(text).normalize("NFKC"))) return r;
    const y = +r.date.slice(0, 4);
    return back ? (r.date > from ? { date: inYear(r.date, y - 1) } : r) : (r.date < from ? { date: inYear(r.date, y + 1) } : r);
  }

  /** 帰省の紙。preset は新しく作るときの既定。 */
  function tripSheet(id, preset) {
    const d = (id && L().get("trips", id)) || { name: "", start: null, end: null, souvenirs: [], toshidama: [], packing: [], plans: [], ...(preset || {}) };
    const ctx = tripCtx(), people = live(L().list("people")).filter((p) => !p.deathDate && !(p.roles || []).includes("self"));
    const houses = live(L().list("households")).sort((a, b) => String(a.name).localeCompare(String(b.name), "ja"));
    const byName = (a, b) => String(a.kana || a.displayName).localeCompare(String(b.kana || b.displayName), "ja");
    let house = d.householdId || null;
    const sou = new Map((d.souvenirs || []).filter((r) => r && r.personId).map((r) => [r.personId, r.item || ""]));
    const toshi = new Map((d.toshidama || []).filter((r) => r && r.personId).map((r) => [r.personId, r.amount]));
    const souIds = new Set(sou.keys()), toIds = new Set(toshi.keys());
    const kidAge = (p) => { const a = V().ageOn(p.birthDate, ctx.today); return a == null ? true : a < 23; };
    const body = node(html`
      <div class="sc-form sc-trip-form">
        <label class="field"><span class="field-label">名前</span>
          <input class="input js-name" value="${d.name || ""}" placeholder="年末年始" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">出発</span>
          <input class="input js-start" value="${isDay(d.start) ? mdText(d.start) : ""}" placeholder="12/29" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">帰り</span>
          <input class="input js-end" value="${isDay(d.end) ? mdText(d.end) : ""}" placeholder="1/3" autocomplete="off" enterkeyhint="next"></label>
        <div class="field is-wrap"><span class="field-label">行き先</span><div class="js-house"></div></div>
        <label class="field"><span class="field-label">予約を始める日</span>
          <input class="input js-book" value="${isDay(d.bookOn) ? mdText(d.bookOn) : ""}" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">交通・宿</span>
          <input class="input js-fare" inputmode="numeric" value="${d.fare || ""}" placeholder="円" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">持ち物</span>
          <input class="input js-pack" value="${(d.packing || []).join("、")}" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">実家での予定</span>
          <input class="input js-plan" value="${(d.plans || []).join("、")}" autocomplete="off" enterkeyhint="next"></label>
        <details class="set-more sc-more js-sou-more"><summary>お土産</summary>
          <div class="field is-wrap"><div class="js-sou-who"></div></div><div class="js-sou-rows"></div></details>
        <details class="set-more sc-more js-to-more"><summary>お年玉</summary>
          <div class="field is-wrap"><div class="js-to-who"></div></div><div class="js-to-rows"></div>
          <p class="sc-hint js-to-sum" hidden></p></details>
      </div>
    `);
    const $ = (q) => body.querySelector(q);
    const nameOf = (pid) => (people.find((p) => p.id === pid) || {}).displayName || "名前なし";
    const draft = () => ({ id, souvenirs: [...souIds].map((personId) => ({ personId, item: sou.get(personId) || "" })) });
    const paintClash = () => {
      const bad = souvenirClash(draft(), ctx);
      body.querySelectorAll(".js-sou-row").forEach((r) => {
        const w = bad[r.dataset.id], p = r.querySelector(".sc-hint");
        p.hidden = !w;
        p.textContent = w ? `前にも贈った物：${w.join("、")}` : "";
      });
    };
    const paintSum = () => {
      const b = billsOf([...toIds].map((i) => +toshi.get(i) || 0)), el = $(".js-to-sum");
      el.hidden = !b.n;
      el.textContent = b.n ? `${b.n}人・${yen(b.sum)}${b.text ? `・新札 ${b.text}` : ""}` : "";
    };
    const rowsOf = (host, ids, make) => host.replaceChildren(...[...ids].map(make));
    const paintSou = () => {
      rowsOf($(".js-sou-rows"), souIds, (pid) => {
        const r = node(html`<div class="js-sou-row" data-id="${pid}"><label class="field"><span class="field-label">${nameOf(pid)}</span>
          <input class="input" value="${sou.get(pid) || ""}" autocomplete="off" enterkeyhint="next"></label><p class="sc-hint" hidden></p></div>`);
        r.querySelector("input").addEventListener("input", (e) => { sou.set(pid, e.target.value); paintClash(); });
        return r;
      });
      paintClash();
    };
    const paintTo = () => {
      rowsOf($(".js-to-rows"), toIds, (pid) => {
        if (!toshi.has(pid)) toshi.set(pid, otoshidamaOf(pid, ctx) || "");
        const r = node(html`<label class="field js-to-row" data-id="${pid}"><span class="field-label">${nameOf(pid)}</span>
          <input class="input" inputmode="numeric" value="${toshi.get(pid) || ""}" placeholder="円" autocomplete="off" enterkeyhint="next"></label>`);
        r.querySelector("input").addEventListener("input", (e) => { toshi.set(pid, e.target.value); paintSum(); });
        return r;
      });
      paintSum();
    };
    const paintWho = () => {
      const first = (p) => (house && p.householdId === house ? 0 : 1);
      const L2 = [...people].sort((a, b) => first(a) - first(b) || byName(a, b));
      S().multiChips($(".js-sou-who"), L2.map((p) => ({ id: p.id, label: p.displayName || "名前なし" })), souIds, paintSou);
      S().multiChips($(".js-to-who"), L2.filter((p) => toIds.has(p.id) || kidAge(p)).map((p) => ({ id: p.id, label: p.displayName || "名前なし" })), toIds, paintTo);
    };
    const paintHouse = () => KN.ui.chipRow($(".js-house"), houses.map((h) => ({ id: h.id, label: h.name })), { activeId: house,
      onPick: (v) => { house = house === v ? null : v; KN.motion.fire("select"); paintHouse(); paintWho(); } });
    paintHouse(); paintWho(); paintSou(); paintTo();
    $(".js-sou-more").open = souIds.size > 0;
    $(".js-to-more").open = toIds.size > 0;
    const read = () => {
      const t = KN.util.todayKey(), name = $(".js-name").value.trim() || "帰省";
      const st = dayFrom($(".js-start").value, t);
      if (!st || !st.date) { $(".js-start").focus(); KN.ui.toast("出発の日を読めませんでした"); return null; }
      const en = $(".js-end").value.trim() ? dayFrom($(".js-end").value, st.date) : null;
      if ($(".js-end").value.trim() && (!en || !en.date)) { $(".js-end").focus(); KN.ui.toast("帰りの日を読めませんでした"); return null; }
      const bk = $(".js-book").value.trim() ? dayFrom($(".js-book").value, st.date, true) : null;
      if ($(".js-book").value.trim() && (!bk || !bk.date)) { $(".js-book").focus(); KN.ui.toast("予約の日を読めませんでした"); return null; }
      const fare = parseInt($(".js-fare").value.replace(/\D/g, ""), 10);
      return { name, start: st.date, end: en ? en.date : null, householdId: house, bookOn: bk ? bk.date : null, fare: fare > 0 ? fare : null,
        packing: words($(".js-pack").value), plans: words($(".js-plan").value),
        souvenirs: [...souIds].map((personId) => ({ personId, item: String(sou.get(personId) || "").trim() })).filter((r) => r.item),
        toshidama: [...toIds].map((personId) => ({ personId, amount: parseInt(String(toshi.get(personId) || "").replace(/\D/g, ""), 10) || 0 })) };
    };
    return S().formSheet({ kind: "trips", id, title: id ? d.name || "帰省" : "帰省の予定", body, read, first: $(".js-name") });
  }

  /** 帰省の一覧に出す一行ぶん：予約の日・お土産とお年玉の数・費用の合計（交通・宿＋お年玉）。 */
  function tripLine(t) {
    const b = billsOf((t.toshidama || []).map((x) => +x.amount || 0));
    return { book: bookOn(t), souvenirs: (t.souvenirs || []).length, toshidama: b.n, total: (+t.fare || 0) + b.sum };
  }

  /** 暦の面「帰省」：出発の日が近い順（過ぎたものは後ろ）。 */
  function tripPart() {
    const today = KN.util.todayKey();
    const list = live(L().list("trips")).sort((a, b) => {
      const pa = String(a.end || a.start) < today, pb = String(b.end || b.start) < today;
      return pa - pb || (pa ? String(b.start).localeCompare(String(a.start)) : String(a.start).localeCompare(String(b.start)));
    });
    const sec = node(html`<section class="sc-part sc-trips" aria-label="帰省">
      <h2 class="sc-h"><span>帰省</span><button type="button" class="btn btn-soft btn-sm sc-h-btn js-add-trip">${KN.util.icon("plus")}<span>帰省</span></button></h2></section>`);
    sec.querySelector(".js-add-trip").addEventListener("click", () => tripSheet(null));
    if (!list.length) { sec.append(S().emptyOf("cal")); return sec; }
    const ul = node(html`<ul class="card sc-rows"></ul>`);
    for (const t of list) {
      const m = tripLine(t), past = String(t.end || t.start) < today;
      const tags = [!past && m.book ? (m.book <= today ? "予約できます" : `予約 ${mdText(m.book)}から`) : "", m.souvenirs ? `お土産${m.souvenirs}` : "",
        m.toshidama ? `お年玉${m.toshidama}人` : "", m.total ? yen(m.total) : ""].filter(Boolean);
      const li = node(html`<li class="sc-row" data-id="${t.id}"><button type="button" class="sc-row-hit"><span class="sc-row-when sc-day">${KN.util.formatDay(t.start)}</span>
        <span class="sc-row-text">${t.name || "帰省"}${tags.map((x) => html`<span class="sc-tag">${x}</span>`)}</span></button></li>`);
      li.querySelector(".sc-row-hit").addEventListener("click", () => tripSheet(t.id));
      ul.append(li);
    }
    sec.append(ul);
    return sec;
  }

  /** 我が家の定番：去年の今ごろにやったこと（ひとこと・場所つきの会った／帰省）を一年あとへ寄せ、これから45日のうちに来て、まだ入っていないもの。
      しない印は設定 staplesOff に「key@年」。返すのは [{ key, mark, kind, date, label, src }]（日の近い順）。 */
  function staplesOf(ctx, today, off, win) {
    const end = V().addDays(today, win || 45), out = [];
    const near = (a, b) => Math.abs((Date.parse(a) - Date.parse(b)) / 864e5) <= 30;
    const names = (ids) => (ids || []).map((i) => (live(ctx.people).find((p) => p.id === i) || {}).displayName).filter(Boolean).join("・");
    const aim = (d) => (isDay(d) ? inYear(d, +d.slice(0, 4) + 1) : "");
    const add = (kind, src, date, label, done) => {
      const key = `${kind}:${src.id}`, mark = `${key}@${date.slice(0, 4)}`;
      if (date >= today && date <= end && !done && !(off || []).includes(mark)) out.push({ key, mark, kind, date, label, src });
    };
    const that = (d, date) => isDay(d) && d.slice(0, 4) === date.slice(0, 4) && near(d, date);
    for (const x of live(ctx.interactions)) {
      const date = aim(x.date), ids = x.personIds || [];
      if (!date || !(x.summary || x.place)) continue;
      add("meet", x, date, [x.summary || x.place, names(ids)].filter(Boolean).join(" "),
        live(ctx.interactions).some((o) => o !== x && that(o.date, date) && (ids.length ? ids.some((i) => (o.personIds || []).includes(i)) : o.summary === x.summary)));
    }
    for (const t of live(ctx.trips)) {
      const date = aim(t.start);
      if (date) add("trip", t, date, t.name || "帰省", live(ctx.trips).some((o) => o.id !== t.id && (that(o.start, date) || (o.name === t.name && isDay(o.start) && o.start.slice(0, 4) === date.slice(0, 4)))));
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }

  /** 定番を今年に入れる：会った＝予定のやりとり、帰省＝去年の写し（お土産は新しく選ぶので移さない）。戻す関数を返す。 */
  function staplePut(c) {
    const y = +c.date.slice(0, 4), sh = (d) => inYear(d, y) || null;
    if (c.kind === "meet") {
      const r = L().add("interactions", { date: c.date, personIds: c.src.personIds || [], place: c.src.place, summary: c.src.summary });
      return () => L().remove("interactions", r.id);
    }
    const t = c.src, span = isDay(t.end) ? Math.round((Date.parse(t.end) - Date.parse(t.start)) / 864e5) : 0;
    const r = L().add("trips", { name: t.name, start: c.date, end: span ? V().addDays(c.date, span) : null, householdId: t.householdId || null,
      fare: t.fare || null, packing: t.packing || [], plans: t.plans || [], souvenirs: [], toshidama: t.toshidama || [], bookOn: sh(t.bookOn) });
    return () => L().remove("trips", r.id);
  }

  const stapleCtx = () => ({ people: L().list("people"), interactions: L().list("interactions"), trips: L().list("trips") });
  const stapleCount = () => staplesOf(stapleCtx(), KN.util.todayKey(), L().settings().staplesOff).length;

  /** 暦の面「定番」：入れる・しない（今年だけ）。義務にしない＝通知も「やること」も作らない。 */
  function staplePart() {
    const today = KN.util.todayKey(), off = L().settings().staplesOff;
    const list = staplesOf(stapleCtx(), today, off);
    const sec = node(html`<section class="sc-part sc-staples" aria-label="毎年のこと"><h2 class="sc-h"><span>毎年のこと</span></h2></section>`);
    if (!list.length) { sec.append(S().emptyOf("cal")); return sec; }
    const ul = node(html`<ul class="card sc-rows"></ul>`);
    for (const c of list) {
      const li = node(html`<li class="sc-row" data-key="${c.key}"><span class="sc-row-when sc-day">${KN.util.formatDay(c.date)}</span>
        <span class="sc-row-text">${c.label}<span class="sc-tag">${c.kind === "trip" ? "帰省" : "去年も"}</span></span>
        <button type="button" class="btn btn-soft btn-sm sc-step js-no">しない</button><button type="button" class="btn btn-soft btn-sm sc-step js-put">入れる</button></li>`);
      li.querySelector(".js-put").addEventListener("click", () => {
        const back = staplePut(c);
        KN.motion.fire("save");
        KN.ui.toast("今年に入れました", { action: { label: "元に戻す", onClick: back } });
      });
      li.querySelector(".js-no").addEventListener("click", () => {
        L().setSettings({ staplesOff: [...off, c.mark] });
        KN.motion.fire("save");
        KN.ui.toast("今年はしません", { action: { label: "元に戻す", onClick: () => L().setSettings({ staplesOff: off }) } });
      });
      ul.append(li);
    }
    sec.append(ul);
    return sec;
  }

  KN.socialTies = { EVENT_KINDS, deathPatches, eventSheet, eventParts, GAPS, meetOf, tiesFields, quickTie, holdsOf, quickHold, holdSheet, holdPart, holdRow, holdWait,
    bookOn, billsOf, souvenirClash, tripSheet, tripLine, tripPart, staplesOf, staplePut, staplePart, stapleCount };
})();
