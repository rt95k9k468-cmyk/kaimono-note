/* social の近況・連絡の目安・あとで・帰省と旅行・去年の今ごろ（docs/social/screen.md）。提案は social-rules.js が棚を読んで作る。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node } = KN.util;
  const V = () => KN.social;
  const L = () => KN.store.social;
  const S = () => KN.screens.social;
  const F = () => KN.socialFace;

  /* 種類は知識カード event.* の eventKind と同じ id。 */
  const EVENT_KINDS = [{ id: "pregnancy", label: "妊娠" }, { id: "birth", label: "出産" }, { id: "marriage", label: "結婚" }, { id: "death", label: "訃報" },
    { id: "hospital", label: "入院" }, { id: "moving", label: "引っ越し" }, { id: "enrollment", label: "入園・入学" },
    { id: "stay", label: "お世話になった" }];
  const kindLabel = (k) => (EVENT_KINDS.find((x) => x.id === k) || { label: "近況" }).label;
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

  /** 近況の紙：ひとことと、だれのこと。種類（出産・訃報など）を選べば出来事として棚 events に入り、お祝いや香典の用事が出る。
      選ばなければ、その人の updates に一行。preset は新しく作るときの既定（{ personIds, kind, memo, date }）。 */
  function eventSheet(id, preset) {
    const t = KN.util.todayKey(), d = (id && L().get("events", id)) || { kind: null, date: t, personIds: [], ...(preset || {}) };
    let kind = d.kind, mourn = true, extra = [];
    const ids = new Set(d.personIds || []), P = live(L().list("people")).filter((p) => !p.deathDate || ids.has(p.id)).sort(S().byFamily);
    const body = node(html`
      <div class="sc-form sc-event-form">
        <label class="field"><span class="field-label">内容</span>
          <input class="input js-memo" value="${d.memo || ""}" autocomplete="off" enterkeyhint="done"></label>
        <div class="field is-wrap"><span class="field-label">だれの<wbr>こと</span><div class="js-who"></div></div>
        <label class="field"><span class="field-label">日</span>
          <input type="hidden" class="input js-date" data-when="day" data-chips="past" aria-label="日" value="${d.date || t}"></label>
        <div class="field is-wrap"><span class="field-label">種類</span><div class="js-kind"></div></div>
        <label class="field js-due-f" hidden><span class="field-label">出産<wbr>予定日</span>
          <input type="hidden" class="input js-due" data-when="day" data-clear aria-label="出産予定日" value="${d.dueDate || ""}"></label>
        <div class="field is-wrap js-mourn-f" hidden><span class="field-label">喪中</span><div class="js-mourn"></div></div>
      </div>
    `);
    const $ = (q) => body.querySelector(q);
    const paint = () => {
      /* 入っている出来事は種類を外せない（外すと行き先の棚が変わる）。 */
      S().pickChips($(".js-kind"), EVENT_KINDS, () => kind, (k) => { kind = k; paint(); }, !id);
      $(".js-due-f").hidden = kind !== "pregnancy";
      /* 喪中にするかは、新しい訃報で家のある人を選んだときだけ訊く。 */
      const f = $(".js-mourn-f");
      f.hidden = !!id || kind !== "death" || ![...ids].some((i) => (P.find((p) => p.id === i) || {}).householdId);
      if (!f.hidden) S().pickChips($(".js-mourn"), [{ id: "yes", label: "その家を喪中に" }, { id: "no", label: "しない" }], () => (mourn ? "yes" : "no"), (v) => { mourn = v === "yes"; }, false);
    };
    S().fewChips($(".js-who"), S().whoItems(P), S().whoTop(P), { picked: ids, onChange: paint, find: true, add: { ...S().ADD_PERSON, then: (it) => P.push(it.rec) } });
    paint();
    const read = () => {
      const memo = $(".js-memo").value.trim();
      if (!kind && !memo) { $(".js-memo").focus(); return null; }
      if (!ids.size) { KN.ui.toast("人を選んでください"); return null; }
      const rec = { kind, date: $(".js-date").value || t, personIds: [...ids], memo, ...(kind === "pregnancy" ? { dueDate: $(".js-due").value || null } : {}) };
      extra = id ? [] : deathPatches(rec, L().list("people"), L().list("households")).filter((x) => mourn || x.kind === "people");
      return rec;
    };
    /** 新しい一件：種類があれば棚へ、無ければその人たちの近況へ。 */
    const write = (r) => {
      if (r.kind) { const e = L().add("events", r); return () => L().remove("events", e.id); }
      const ps = r.personIds.map((i) => L().get("people", i)).filter(Boolean);
      ps.forEach((p) => L().update("people", p.id, { updates: [...(p.updates || []), { date: r.date, text: r.memo }] }));
      return () => ps.forEach((p) => L().update("people", p.id, { updates: p.updates || [] }));
    };
    const also = { save: () => extra.forEach((x) => L().update(x.kind, x.id, x.patch)), undo: () => extra.forEach((x) => L().update(x.kind, x.id, x.back)) };
    return S().formSheet({ kind: "events", id, title: id ? kindLabel(d.kind) : "近況", body, read, also, ...(id ? {} : { write }),
      first: d.memo ? null : $(".js-memo"), watch: () => JSON.stringify([kind, mourn, [...ids]]), draft: () => ({ ...preset, kind, personIds: [...ids] }) });
  }

  /* ---------- 連絡の目安・次に会ったら ---------- */

  const GAPS = [{ id: "0", label: "なし" }, { id: "30", label: "1か月" }, { id: "90", label: "3か月" }, { id: "180", label: "半年" }, { id: "365", label: "1年" }];
  const words = (x) => String(x || "").split(/、|[,，](?!\d{3}(?!\d))/).map((w) => w.trim()).filter(Boolean);

  /** 人の最後に会った日と次に会う日（やりとりの棚と lastContact から。今日はまだ「次」）。 */
  function meetOf(p, interactions, today) {
    const ds = live(interactions).filter((i) => (i.personIds || []).includes(p.id)).map((i) => i.date).filter(Boolean);
    const last = [p.lastContact, ...ds.filter((d) => d < today)].filter(Boolean).sort().pop() || null;
    const next = ds.filter((d) => d >= today).sort()[0] || null;
    return { last, next };
  }

  /** 人の紙の畳み「次に会ったら・連絡の目安」。el を紙に差し、read() の欄を保存に混ぜる。知らない間隔の値は札を押すまで残す。 */
  function tiesFields(d) {
    let gap = d.keepInTouchDays > 0 ? String(d.keepInTouchDays) : "0";
    const m = d.id ? meetOf(d, L().list("interactions"), KN.util.todayKey()) : { last: null, next: null };
    const el = node(html`
      <details class="set-more sc-more js-ties">
        <summary>次に会ったら・連絡の目安</summary>
        <label class="field"><span class="field-label">次に<wbr>会ったら</span>
          <input class="input js-ask" value="${(d.askNext || []).join("、")}" autocomplete="off" enterkeyhint="next"></label>
        <div class="field is-wrap"><span class="field-label">連絡の<wbr>目安</span><div class="js-gap"></div></div>
        ${m.last || m.next ? html`<p class="sc-meet-line">${[m.last ? `前に会った ${KN.util.formatDay(m.last)}` : "", m.next ? `次に会う ${KN.util.formatDay(m.next)}` : ""].filter(Boolean).join("・")}</p>` : ""}
      </details>
    `);
    el.open = gap !== "0" || !!(d.askNext || []).length;
    const paint = () => KN.ui.chipRow(el.querySelector(".js-gap"), GAPS, { activeId: gap, onPick: (v) => { gap = v; KN.motion.fire("select"); paint(); } });
    paint();
    return { el, read: () => ({ keepInTouchDays: +gap || null, askNext: words(el.querySelector(".js-ask").value) }) };
  }

  /** ひとことから、名前だけ・日だけの語を落とした残り（元の字のまま。贈り物の読みはきっかけのことばを食うので item は使わない）。
      meet は会う・会ったの紙：「◯◯さんと会った」も落とす（題が言う）。 */
  const MEET = /^(と|に)?(会った|会いました|会ってきた|会う|会います|会える)$/;
  function noteOf(text, ctx, meet) {
    return String(text).normalize("NFKC").split(/\s+/).filter((w) => {
      const x = w && V().parseGift(w, { ...ctx, tag: null }), rest = x && x.item && !(meet && MEET.test(x.item));
      return x && !((x.personIds.length || x.dateFound) && !rest) && !(meet && MEET.test(w));
    }).join(" ").trim();
  }

  /* ---------- あとで（棚 holds） ----------
     新しくは作らない（思い出す日のある「やること」に一本化）。前に入れたものと AI の取り込みの分は、日が来たら「やること」に出る。 */

  /** あとで を 戻ってきた（resurfaceOn が今日まで。古い順）と 待っている（日の近い順）に分ける。 */
  function holdsOf(holds, today) {
    const L0 = live(holds).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.resurfaceOn || "")).sort((a, b) => a.resurfaceOn.localeCompare(b.resurfaceOn));
    return { due: L0.filter((x) => x.resurfaceOn <= today), wait: L0.filter((x) => x.resurfaceOn > today) };
  }

  /** あとで の紙（直す・消す）。 */
  function holdSheet(id) {
    const d = L().get("holds", id), body = node(html`
      <div class="sc-form sc-hold-form">
        <label class="field"><span class="field-label">内容</span>
          <input class="input js-text" value="${d.text || ""}" autocomplete="off" enterkeyhint="done"></label>
        <label class="field"><span class="field-label">思い<wbr>出す日</span>
          <input type="hidden" class="input js-date" data-when="day" data-chips="next" aria-label="思い出す日" value="${d.resurfaceOn || ""}"></label>
      </div>
    `), $ = (q) => body.querySelector(q);
    return S().formSheet({ kind: "holds", id, title: "あとで", body, draft: () => 0,
      read: () => { const text = $(".js-text").value.trim(); if (!text) { $(".js-text").focus(); return null; } return { text, resurfaceOn: $(".js-date").value || d.resurfaceOn }; } });
  }

  /** あとで の済（印を消す）・あとで（1週間）。5秒の「元に戻す」。quiet は丸がもう震わせたとき。 */
  function holdAct(x, kind, quiet) {
    if (!quiet) KN.motion.fire("save");
    if (kind === "done") {
      L().remove("holds", x.id);
      return KN.ui.toast("済にしました", { action: { label: "元に戻す", onClick: () => L().restore("holds", x.id) } });
    }
    L().update("holds", x.id, { resurfaceOn: V().addDays(KN.util.todayKey(), 7) });
    KN.ui.toast("1週間あとに出します", { action: { label: "元に戻す", onClick: () => L().update("holds", x.id, { resurfaceOn: x.resurfaceOn }) } });
  }
  /** あとで の一行（やることの中）：相手の顔か砂時計の台・内容・思い出す日。戻ってきたものは右に済ませる丸と払い。 */
  function holdRow(x, live2) {
    const p = x.personId && L().get("people", x.personId);
    const li = F().row({ lead: p ? F().face(p, 40) : F().ped("misc", 40, "hourglass"), title: x.text, sub: [KN.util.formatDay(x.resurfaceOn), p && p.displayName].filter(Boolean).join("・"),
      end: false, go: () => holdSheet(x.id), cls: "sc-hold", attrs: { id: x.id } });
    if (live2) { F().dot(li, x.text, () => holdAct(x, "done", true)); S().swipeOn(li, (k) => holdAct(x, k)); }
    return li;
  }
  /* ---------- 帰省・旅行（棚 trips）と 去年の今ごろ ---------- */

  const BOOK_LEAD = 45;
  const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
  /** 予約を始める日：入れた日、無ければ出発の45日前（知識カード「帰省」の準備開始と同じ）。 */
  const bookOn = (t) => (isDay(t.bookOn) ? t.bookOn : isDay(t.start) ? V().addDays(t.start, -BOOK_LEAD) : null);
  /** その年のその月日（2/29 は平年なら 3/1）。 */
  const inYear = (d, y) => (!isDay(d) ? "" : d.slice(5) === "02-29" && !((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0) ? `${y}-03-01` : `${y}-${d.slice(5)}`);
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

  /** 帰省・旅行の紙。準備・お土産・お年玉は畳む（中身があれば開いておく）。preset は新しく作るときの既定。 */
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
        <div class="sc-two">
          <label class="field"><span class="field-label">出発</span>
            <input type="hidden" class="input js-start" data-when="day" data-chips="next" aria-label="出発" value="${isDay(d.start) ? d.start : ""}"></label>
          <label class="field"><span class="field-label">帰り</span>
            <input type="hidden" class="input js-end" data-when="day" data-clear aria-label="帰り" value="${isDay(d.end) ? d.end : ""}"></label>
        </div>
        <div class="field is-wrap"><span class="field-label">行き先</span><div class="js-house"></div></div>
        <details class="set-more sc-more js-prep"><summary>予約・持ち物</summary>
          <label class="field"><span class="field-label">予約を<wbr>始める日</span>
            <input type="hidden" class="input js-book" data-when="day" data-clear aria-label="予約を始める日" value="${isDay(d.bookOn) ? d.bookOn : ""}"></label>
          <label class="field"><span class="field-label">交通・<wbr>宿</span>
            <input class="input js-fare" inputmode="numeric" value="${d.fare || ""}" autocomplete="off" enterkeyhint="next"><span class="unit">円</span></label>
          <label class="field"><span class="field-label">持ち物</span>
            <input class="input js-pack" value="${(d.packing || []).join("、")}" autocomplete="off" enterkeyhint="next"></label>
          <label class="field"><span class="field-label">向こう<wbr>での<wbr>予定</span>
            <input class="input js-plan" value="${(d.plans || []).join("、")}" autocomplete="off" enterkeyhint="next"></label></details>
        <details class="set-more sc-more js-sou-more"><summary>お土産</summary>
          <div class="field is-wrap"><div class="js-sou-who"></div></div><div class="sc-form js-sou-rows"></div></details>
        <details class="set-more sc-more js-to-more"><summary>お年玉</summary>
          <div class="field is-wrap"><div class="js-to-who"></div></div><div class="sc-form js-to-rows"></div>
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
          <input class="input" inputmode="numeric" value="${toshi.get(pid) || ""}" autocomplete="off" enterkeyhint="next"><span class="unit">円</span></label>`);
        r.querySelector("input").addEventListener("input", (e) => { toshi.set(pid, e.target.value); paintSum(); });
        return r;
      });
      paintSum();
    };
    const paintWho = () => {
      const first = (p) => (house && p.householdId === house ? 0 : 1);
      const L2 = [...people].sort((a, b) => first(a) - first(b) || byName(a, b));
      /* 作った人は両方の列に出るよう、手元の一覧へ。 */
      const add = { ...S().ADD_PERSON, then: (it) => people.push(it.rec) };
      S().multiChips($(".js-sou-who"), L2.map((p) => ({ id: p.id, label: p.displayName || "名前なし" })), souIds, paintSou, add);
      S().multiChips($(".js-to-who"), L2.filter((p) => toIds.has(p.id) || kidAge(p)).map((p) => ({ id: p.id, label: p.displayName || "名前なし" })), toIds, paintTo, add);
    };
    const paintHouse = () => {
      KN.ui.chipRow($(".js-house"), houses.map((h) => ({ id: h.id, label: h.name })), { activeId: house,
        onPick: (v) => { house = house === v ? null : v; KN.motion.fire("select"); paintHouse(); paintWho(); } });
      S().addChip($(".js-house"), { ...S().ADD_HOUSE, then: (it) => houses.push(it.rec) }, (it) => { house = it.id; paintHouse(); paintWho(); });
    };
    paintHouse(); paintWho(); paintSou(); paintTo();
    $(".js-prep").open = !!(d.bookOn || d.fare || (d.packing || []).length || (d.plans || []).length);
    $(".js-sou-more").open = souIds.size > 0;
    $(".js-to-more").open = toIds.size > 0;
    const read = () => {
      const name = $(".js-name").value.trim() || "帰省", start = $(".js-start").value, end = $(".js-end").value || null, book = $(".js-book").value || null;
      if (!start) { KN.ui.toast("出発の日を選んでください"); return null; }
      if (end && end < start) { KN.ui.toast("帰りが出発より前になっています"); return null; }
      const fare = parseInt($(".js-fare").value.replace(/\D/g, ""), 10);
      return { name, start, end, householdId: house, bookOn: book, fare: fare > 0 ? fare : null,
        packing: words($(".js-pack").value), plans: words($(".js-plan").value),
        souvenirs: [...souIds].map((personId) => ({ personId, item: String(sou.get(personId) || "").trim() })).filter((r) => r.item),
        toshidama: [...toIds].map((personId) => ({ personId, amount: parseInt(String(toshi.get(personId) || "").replace(/\D/g, ""), 10) || 0 })) };
    };
    return S().formSheet({ kind: "trips", id, title: id ? d.name || "帰省" : "帰省・旅行", body, read, first: d.name ? null : $(".js-name"),
      watch: () => JSON.stringify([house, [...souIds], [...toIds]]),
      draft: () => ({ ...preset, householdId: house, souvenirs: [...souIds].map((personId) => ({ personId, item: sou.get(personId) })), toshidama: [...toIds].map((personId) => ({ personId, amount: toshi.get(personId) })) }) });
  }

  /** 帰省・旅行の行に出すぶん：予約の日・お土産とお年玉の数・費用の合計（交通・宿＋お年玉）。 */
  function tripLine(t) {
    const b = billsOf((t.toshidama || []).map((x) => +x.amount || 0));
    return { book: bookOn(t), souvenirs: (t.souvenirs || []).length, toshidama: b.n, total: (+t.fare || 0) + b.sum };
  }

  /** 去年の今ごろ：去年やったこと（ひとこと・場所つきの会った／帰省）を一年あとへ寄せ、これから45日のうちに来て、まだ入っていないもの。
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

  /** 今年に入れる：会った＝予定のやりとり、帰省＝去年の写し（お土産は新しく選ぶので移さない）。戻す関数を返す。 */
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

  /** 去年の今ごろ の行（[日, 行]）：入れる・しない（今年だけ）。義務にしない＝通知も「やること」も作らない。 */
  function stapleRows() {
    const off = L().settings().staplesOff;
    return staplesOf(stapleCtx(), KN.util.todayKey(), off).map((c) => {
      /* 右に積まず、しない・入れるは副の行（AUDIT A2）。 */
      const li = F().row({ lead: F().ped("meet", 40, c.kind === "trip" ? "suitcase" : "users-three"), title: c.label, attrs: { key: c.key },
        pill: [node(html`<button type="button" class="btn btn-soft btn-sm sc-step js-no">しない</button>`), node(html`<button type="button" class="btn btn-soft btn-sm sc-step js-put">入れる</button>`)] });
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
      return [c.date, li];
    });
  }

  KN.socialTies = { EVENT_KINDS, kindLabel, deathPatches, eventSheet, GAPS, meetOf, tiesFields, noteOf, holdsOf, holdSheet, holdRow,
    bookOn, billsOf, souvenirClash, tripSheet, tripLine, staplesOf, staplePut, stapleRows, stapleCount };
})();
