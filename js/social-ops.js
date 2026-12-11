/* social の運営の頁（夫婦。docs/social/screen.md「運営」）：見直し・相談・持ち主・決定・記念日・家の情報。計算は上、画面は下。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon } = KN.util;
  const L = () => KN.store.social;
  const S = () => KN.screens.social;
  const V = () => KN.social;

  const live = (a) => (Array.isArray(a) ? a : []).filter((x) => x && !x.deletedAt);
  const hasRole = (p, r) => Array.isArray(p.roles) && p.roles.includes(r);
  const OWNERS = [{ id: "self", label: "自分" }, { id: "spouse", label: "妻" }, { id: "both", label: "二人" }];
  const ownerLabel = (id) => (OWNERS.find((o) => o.id === id) || OWNERS[2]).label;
  const INFO_KINDS = [{ id: "emergency", label: "緊急連絡先" }, { id: "doctor", label: "かかりつけ" }, { id: "school", label: "園・学校" },
    { id: "docs", label: "書類の置き場所" }, { id: "other", label: "ほか" }];
  const infoKind = (id) => (INFO_KINDS.find((k) => k.id === id) || INFO_KINDS[4]);
  /* 領域の見本（知識カードの分類・題と同じ字。持ち主が提案に効く）。 */
  const AREA_PRESETS = ["年賀状", "お中元", "お歳暮", "子ども", "記念日", "出来事"];

  /* ---------------- 計算（画面なし・記録に書かない） ---------------- */

  const dayDiff = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 864e5);
  const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

  /** 'MM-DD' が今日以後に初めて来る日。2/29 は平年なら 2/28。 */
  function nextMd(md, today) {
    const at = (y) => `${y}-${md === "02-29" && !leap(y) ? "02-28" : md}`;
    const y = +today.slice(0, 4), c = at(y);
    return c >= today ? c : at(y + 1);
  }

  /** 記念日：結婚記念日（無ければ日なしの一行）と、自分・妻の誕生日。近い順（日なしは最後）。 */
  function anniversaries(ctx, today) {
    const out = [], wd = ctx.settings && /^\d{4}-\d{2}-\d{2}$/.test(ctx.settings.weddingDate || "") ? ctx.settings.weddingDate : null;
    const add = (o, md, from) => {
      const date = nextMd(md, today);
      out.push({ ...o, date, left: dayDiff(today, date), years: from ? +date.slice(0, 4) - from : null });
    };
    if (wd) add({ key: "wedding", label: "結婚記念日" }, wd.slice(5), +wd.slice(0, 4));
    else out.push({ key: "wedding", label: "結婚記念日", date: null, left: Infinity, years: null });
    for (const a of (ctx.settings && ctx.settings.annivs) || []) add({ key: `custom:${a.id}`, label: a.label, customId: a.id }, a.date.slice(5), +a.date.slice(0, 4));
    for (const r of ["self", "spouse"]) {
      const p = live(ctx.people).find((x) => hasRole(x, r) && !x.deathDate);
      if (!p) continue;
      const md = /^\d{4}-\d{2}-\d{2}$/.test(p.birthDate || "") ? p.birthDate.slice(5) : /^\d{2}-\d{2}$/.test(p.birthMonthDay || "") ? p.birthMonthDay : null;
      if (md) add({ key: `birth:${p.id}`, label: `${p.displayName}の誕生日`, personId: p.id }, md, p.birthDate ? +p.birthDate.slice(0, 4) : 0);
    }
    return out.sort((a, b) => a.left - b.left);
  }

  /** 夫婦のあいだの贈り物（相手が自分と妻だけ）。新しい日の順、日の無いものが先頭。 */
  function coupleGifts(ctx) {
    const ids = new Set(live(ctx.people).filter((p) => hasRole(p, "self") || hasRole(p, "spouse")).map((p) => p.id));
    return live(ctx.gifts).filter((g) => (g.personIds || []).length && g.personIds.every((i) => ids.has(i)))
      .sort((a, b) => (b.date || "9999").localeCompare(a.date || "9999"));
  }

  /** 見直しの二つめ：この1週間（今日を含む7日）にもらった物。お礼がまだのものが先。 */
  function weekReceived(ctx, today) {
    const from = V().addDays(today, -6);
    return live(ctx.gifts).filter((g) => g.direction === "received" && g.date && g.date >= from && g.date <= today)
      .sort((a, b) => (a.thanks === "done") - (b.thanks === "done") || b.date.localeCompare(a.date));
  }

  /** 見直しの日（設定の曜日）で、まだ今日は終えていない。 */
  function dueReview(settings, today) {
    const s = settings || {}, wr = s.weeklyReview || {};
    const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
    return dow === (wr.weekday == null ? 0 : wr.weekday) && s.lastReview !== today;
  }

  /* ---------------- 画面 ---------------- */

  const today = () => KN.util.todayKey();
  const dayText = (d) => (d ? KN.util.formatDay(d) : "");
  const ctxOf = () => ({ people: L().list("people"), gifts: L().list("gifts"), settings: L().settings() });
  const newest = (a, b) => (b.createdAt < a.createdAt ? -1 : b.createdAt > a.createdAt ? 1 : 0);

  function chips(host, items, get, set) {
    const paint = () => KN.ui.chipRow(host, items, { activeId: get(), onPick: (id) => { set(id); KN.motion.fire("select"); paint(); } });
    paint();
  }
  const emptyNode = (text) => node(html`<div class="empty"><div class="empty-art">${KN.util.raw(KN.emptyArt.house)}</div><h2 class="empty-title">${text}</h2></div>`);
  const addBar = (label, on) => {
    const b = node(html`<div class="sc-tools"><button type="button" class="btn btn-soft js-add">${icon("plus")}<span>${label}</span></button></div>`);
    b.querySelector(".js-add").addEventListener("click", on);
    return b;
  };
  const rowOf = (id, main, tag, when, on) => {
    const li = node(html`<li class="sc-row" data-id="${id}"><button type="button" class="sc-row-hit">
      <span class="sc-row-text">${main}${tag ? html`<span class="sc-tag">${tag}</span>` : ""}</span>
      ${when ? html`<span class="sc-row-when">${when}</span>` : ""}</button></li>`);
    li.querySelector(".sc-row-hit").addEventListener("click", on);
    return li;
  };
  const listOf = (rows) => { const ul = node(html`<ul class="card sc-rows"></ul>`); rows.forEach((r) => ul.append(r)); return ul; };
  const nameOf = (people, id) => ((people.find((p) => p.id === id) || {}).displayName || "");

  /* 見直し：受信箱 → もらった物のお礼 → 4週間先 → 保留 → 夫婦で決めること（10分）。 */
  function reviewPart() {
    const ctx = ctxOf(), t = today(), wrap = node(html`<div class="sc-review"></div>`);
    const take = (part) => (part ? [...part.children].filter((c) => !c.classList.contains("sc-h")) : []);
    const step = (n, title, count, ...body) => {
      const sec = node(html`<section class="sc-part ${count ? "" : "is-none"}" aria-label="${title}"><h2 class="sc-h"><span class="sc-no">${"0" + n}</span><span>${title}</span><span class="sc-n">${count ? count + "件" : "なし"}</span></h2></section>`);
      body.filter(Boolean).forEach((x) => sec.append(x));
      wrap.append(sec);
    };
    const inbox = S().inboxPart();
    step(1, "受信箱", L().list("inbox").length, ...take(inbox));
    const got = weekReceived(ctx, t);
    step(2, "お礼", got.filter((g) => g.thanks !== "done").length, got.length ? listOf(got.map((g) => {
      const li = rowOf(g.id, g.item || g.occasion, nameOf(ctx.people, g.personIds[0]), dayText(g.date), () => S().giftSheet(g.id));
      li.classList.toggle("is-done", g.thanks === "done");
      if (g.thanks !== "done") {
        const b = node(html`<button type="button" class="btn btn-soft btn-sm sc-step js-thx">お礼済</button>`);
        b.addEventListener("click", () => {
          L().update("gifts", g.id, { thanks: "done" });
          KN.motion.fire("save");
          KN.ui.toast("お礼済にしました", { action: { label: "元に戻す", onClick: () => L().update("gifts", g.id, { thanks: g.thanks || "none" }) } });
        });
        li.append(b);
      }
      return li;
    })) : null);
    const out = S().soonPart(undefined, true), hold = KN.socialTies.holdPart();
    step(3, "4週間先まで", out ? out.querySelectorAll(".sc-soon-card").length : 0, ...take(out));
    step(4, "保留", hold ? hold.querySelectorAll(".sc-row").length : 0, ...take(hold));
    const ag = L().list("agenda").sort((a, b) => newest(b, a));
    step(5, "夫婦で決めること", ag.length, ag.length ? agendaRows(ag) : null);
    const done = node(html`<div class="sc-tools"><button type="button" class="btn btn-primary js-end">見直しを終えた</button>
      ${ctx.settings.lastReview ? html`<span class="sc-ai-note">前回 ${dayText(ctx.settings.lastReview)}</span>` : ""}</div>`);
    done.querySelector(".js-end").addEventListener("click", () => {
      const was = ctx.settings.lastReview || null;
      L().setSettings({ lastReview: t });
      KN.motion.fire("save");
      KN.ui.toast("見直しを終えました", { action: { label: "元に戻す", onClick: () => L().setSettings({ lastReview: was }) } });
    });
    wrap.append(done);
    return wrap;
  }

  /* 相談したいこと箱。入れたものは見直しの「夫婦で決めること」に出る。決めたら決定の紙へ（箱からは外れる）。 */
  function agendaRows(list) {
    const ul = listOf(list.map((x) => {
      const li = rowOf(x.id, x.text, "", dayText(KN.util.dayKey(new Date(x.createdAt))), () => agendaSheet(x.id));
      const b = node(html`<button type="button" class="btn btn-soft btn-sm sc-step js-dec">決めた</button>`);
      b.addEventListener("click", () => decisionSheet(null, { text: x.text }, { save: () => L().remove("agenda", x.id), undo: () => L().restore("agenda", x.id) }));
      li.append(b);
      return li;
    }));
    return ul;
  }
  function agendaSheet(id) {
    const d = (id && L().get("agenda", id)) || {};
    const body = node(html`<div class="sc-form"><label class="field"><span class="field-label">相談したいこと</span>
      <input class="input js-text" value="${d.text || ""}" autocomplete="off" enterkeyhint="done"></label></div>`);
    const f = body.querySelector(".js-text");
    return S().formSheet({ kind: "agenda", id, title: "相談したいこと", body, first: f,
      read: () => { const text = f.value.trim(); if (!text) { f.focus(); return null; } return { text }; } });
  }
  function agendaPart() {
    const list = L().list("agenda").sort(newest), w = node(html`<div class="sc-ops-part"></div>`);
    w.append(addBar("相談", () => agendaSheet(null)));
    w.append(list.length ? agendaRows(list) : emptyNode("相談したいことはありません"));
    return w;
  }

  /* 決定ログ：決めたこと・見送った案・理由・日。 */
  function decisionSheet(id, preset, also) {
    const d = (id && L().get("decisions", id)) || { date: today(), ...(preset || {}) };
    const body = node(html`<div class="sc-form">
      <label class="field"><span class="field-label">決めたこと</span><input class="input js-text" value="${d.text || ""}" autocomplete="off" enterkeyhint="next"></label>
      <label class="field"><span class="field-label">見送った案</span><input class="input js-rej" value="${d.rejected || ""}" autocomplete="off" enterkeyhint="next"></label>
      <label class="field"><span class="field-label">理由</span><input class="input js-why" value="${d.reason || ""}" autocomplete="off" enterkeyhint="next"></label>
      <label class="field"><span class="field-label">日</span><input class="input js-date" value="${d.date || ""}" placeholder="12/24・2026/12/24" autocomplete="off" enterkeyhint="done"></label></div>`);
    const $ = (q) => body.querySelector(q);
    return S().formSheet({ kind: "decisions", id, title: "決めたこと", body, first: $(".js-text"), also,
      read: () => {
        const text = $(".js-text").value.trim();
        if (!text) { $(".js-text").focus(); return null; }
        const day = V().parseDay($(".js-date").value || today(), today());
        if (!day || !day.date) { $(".js-date").focus(); KN.ui.toast("日を読めませんでした"); return null; }
        return { text, rejected: $(".js-rej").value.trim(), reason: $(".js-why").value.trim(), date: day.date };
      } });
  }
  function logPart() {
    const list = L().list("decisions").sort((a, b) => (b.date || "").localeCompare(a.date || "") || newest(a, b)), w = node(html`<div class="sc-ops-part"></div>`);
    w.append(addBar("決定", () => decisionSheet(null)));
    w.append(list.length ? listOf(list.map((x) => rowOf(x.id, x.text,
      [x.rejected ? `見送り：${x.rejected}` : "", x.reason].filter(Boolean).join("・"), dayText(x.date), () => decisionSheet(x.id)))) : emptyNode("決めたことはありません"));
    return w;
  }

  /* 持ち主ボード：家ごと（家の持ち主＝提案の持ち主）と領域（年賀状・子どもなど。家のない提案の持ち主）。どちらも最低限の約束を書ける。 */
  function boardSheet(kind, id) {
    const d = (id && L().get(kind, id)) || { owner: "both", name: "" };
    let owner = OWNERS.some((o) => o.id === d.owner) ? d.owner : "both";
    const area = kind === "areas";
    const body = node(html`<div class="sc-form">
      ${area ? html`<label class="field"><span class="field-label">領域</span><input class="input js-name" value="${d.name || ""}" autocomplete="off" enterkeyhint="next"></label>
        <div class="field is-wrap js-pre"></div>` : html`<div class="sc-h-sub">${d.name}</div>`}
      <div class="field is-wrap"><span class="field-label">持ち主</span><div class="js-owner"></div></div>
      <label class="field"><span class="field-label">最低限の約束</span><input class="input js-min" value="${d.minimumStandard || ""}" placeholder="お礼は3日以内" autocomplete="off" enterkeyhint="done"></label></div>`);
    const $ = (q) => body.querySelector(q);
    chips($(".js-owner"), OWNERS, () => owner, (v) => { owner = v; });
    if (area) KN.ui.chipRow($(".js-pre"), AREA_PRESETS.map((n) => ({ id: n, label: n })), { activeId: null, onPick: (n) => { $(".js-name").value = n; } });
    return S().formSheet({ kind, id, title: area ? "領域" : d.name, body, nodel: !area, first: area ? $(".js-name") : null,
      read: () => {
        const rec = { owner, minimumStandard: $(".js-min").value.trim() };
        if (!area) return rec;
        const name = $(".js-name").value.trim();
        if (!name) { $(".js-name").focus(); return null; }
        return { ...rec, name };
      } });
  }
  function boardPart() {
    const w = node(html`<div class="sc-ops-part"></div>`), houses = L().list("households"), areas = L().list("areas");
    w.append(addBar("領域", () => boardSheet("areas", null)));
    if (!houses.length && !areas.length) { w.append(emptyNode("持ち主はありません")); return w; }
    const row = (kind) => (x) => rowOf(x.id, x.name, ownerLabel(x.owner), x.minimumStandard || "", () => boardSheet(kind, x.id));
    if (houses.length) w.append(listOf(houses.map(row("households"))));
    if (areas.length) w.append(listOf(areas.map(row("areas"))));
    return w;
  }

  /* 記念日：結婚記念日・誕生日（自分・妻）と、夫婦のあいだの贈り物の履歴。 */
  function weddingSheet() {
    const was = L().settings().weddingDate || null;
    const body = node(html`<div class="sc-form"><label class="field"><span class="field-label">結婚記念日</span>
      <input class="input js-date" value="${was || ""}" placeholder="2020/5/3" autocomplete="off" enterkeyhint="done"></label></div>`);
    const f = body.querySelector(".js-date"), foot = node(html`<div class="btn-row"><button class="btn btn-soft js-cancel grow">キャンセル</button><button class="btn btn-primary js-ok grow">保存</button></div>`);
    const h = KN.ui.sheet({ title: "結婚記念日", content: body, footer: foot, guard: true });
    const submit = () => {
      const v = f.value.trim(), day = v ? V().parseDay(v, today()) : { date: null };
      if (v && (!day || !day.date || !/\d{4}/.test(v))) { f.focus(); KN.ui.toast("年から入れてください"); return; }
      h.close();
      L().setSettings({ weddingDate: day.date });
      KN.motion.fire("save");
      KN.ui.toast("直しました", { action: { label: "元に戻す", onClick: () => L().setSettings({ weddingDate: was }) } });
    };
    foot.querySelector(".js-ok").addEventListener("click", submit);
    foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
    f.addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); submit(); } });
    return h;
  }
  /* 自由な記念日（名前＋年から入れた日）。設定の annivs に持つ。空にして保存すると消える。 */
  function annivSheet(cid) {
    const all = L().settings().annivs || [], was = all.find((a) => a.id === cid) || null;
    const body = node(html`<div class="sc-form"><label class="field"><span class="field-label">名前</span>
      <input class="input js-name" value="${was ? was.label : ""}" autocomplete="off" enterkeyhint="next"></label>
      <label class="field"><span class="field-label">日</span>
      <input class="input js-date" value="${was ? was.date : ""}" placeholder="2020/5/3" autocomplete="off" enterkeyhint="done"></label></div>`);
    const nm = body.querySelector(".js-name"), f = body.querySelector(".js-date");
    const foot = node(html`<div class="btn-row">${was ? html`<button class="btn btn-soft js-del">消す</button>` : ""}<button class="btn btn-soft js-cancel grow">キャンセル</button><button class="btn btn-primary js-ok grow">保存</button></div>`);
    const h = KN.ui.sheet({ title: "記念日", content: body, footer: foot, guard: true });
    const put = (list) => L().setSettings({ annivs: list });
    const submit = () => {
      const label = nm.value.trim(), day = V().parseDay(f.value.trim(), today());
      if (!label) { nm.focus(); return; }
      if (!day || !day.date || !/\d{4}/.test(f.value)) { f.focus(); KN.ui.toast("年から入れてください"); return; }
      h.close();
      put(was ? all.map((a) => (a.id === cid ? { ...a, label, date: day.date } : a)) : [...all, { id: `an_${Date.now().toString(36)}`, label, date: day.date }]);
      KN.motion.fire("save");
      KN.ui.toast("保存しました", { action: { label: "元に戻す", onClick: () => put(all) } });
    };
    foot.querySelector(".js-ok").addEventListener("click", submit);
    foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
    const del = foot.querySelector(".js-del");
    if (del) del.addEventListener("click", () => { h.close(); put(all.filter((a) => a.id !== cid)); KN.ui.toast("消しました", { action: { label: "元に戻す", onClick: () => put(all) } }); });
    body.addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); submit(); } });
    return h;
  }
  function annivPart() {
    const ctx = ctxOf(), t = today(), w = node(html`<div class="sc-ops-part"></div>`), list = anniversaries(ctx, t);
    w.append(addBar("記念日", () => annivSheet(null)));
    w.append(listOf(list.map((a) => rowOf(a.key, a.label, [a.years > 0 ? (a.personId ? `${a.years}歳` : `${a.years}年目`) : "", dayText(a.date)].filter(Boolean).join("・"),
      a.date ? `あと${a.left}日` : "", () => (a.personId ? S().personSheet(a.personId) : a.customId ? annivSheet(a.customId) : weddingSheet())))));
    const spouse = ctx.people.find((p) => hasRole(p, "spouse") && !p.deletedAt), gifts = coupleGifts(ctx);
    if (spouse) w.append(addBar("夫婦の贈り物", () => S().giftSheet(null, { direction: "given", personIds: [spouse.id] })));
    if (gifts.length) w.append(listOf(gifts.map((g) => rowOf(g.id, g.item || g.occasion,
      [g.direction === "received" ? "もらった" : "あげた", g.occasion].join("・"), dayText(g.date), () => S().giftSheet(g.id)))));
    return w;
  }

  /* 家の大事な情報：行には名前だけ。内容は押した紙に（範囲＝自分だけ｜二人。AI のブリーフには入れない）。 */
  function infoSheet(id) {
    const d = (id && L().get("info", id)) || { kind: "emergency", visibility: "self" };
    let kind = d.kind, vis = d.visibility === "couple" ? "couple" : "self";
    const body = node(html`<div class="sc-form">
      <div class="field is-wrap"><span class="field-label">種類</span><div class="js-kind"></div></div>
      <label class="field"><span class="field-label">名前</span><input class="input js-label" value="${d.label || ""}" autocomplete="off" enterkeyhint="next"></label>
      <label class="field"><span class="field-label">内容</span><input class="input js-value" value="${d.value || ""}" autocomplete="off" enterkeyhint="done"></label>
      <div class="field is-wrap"><span class="field-label">範囲</span><div class="js-vis"></div></div></div>`);
    const $ = (q) => body.querySelector(q);
    chips($(".js-kind"), INFO_KINDS, () => kind, (v) => { kind = v; });
    chips($(".js-vis"), [{ id: "self", label: "自分だけ" }, { id: "couple", label: "二人" }], () => vis, (v) => { vis = v; });
    return S().formSheet({ kind: "info", id, title: "家の情報", body, first: $(".js-label"),
      read: () => {
        const label = $(".js-label").value.trim();
        if (!label) { $(".js-label").focus(); return null; }
        return { kind, label, value: $(".js-value").value.trim(), visibility: vis };
      } });
  }
  function infoPart() {
    const list = L().list("info"), w = node(html`<div class="sc-ops-part"></div>`);
    w.append(addBar("情報", () => infoSheet(null)));
    if (!list.length) { w.append(emptyNode("家の情報はありません")); return w; }
    for (const k of INFO_KINDS) {
      const xs = list.filter((x) => infoKind(x.kind).id === k.id);
      if (!xs.length) continue;
      const sec = node(html`<section class="sc-part" aria-label="${k.label}"><h2 class="sc-h"><span>${k.label}</span></h2></section>`);
      sec.append(listOf(xs.map((x) => rowOf(x.id, x.label, x.visibility === "couple" ? "二人" : "", "", () => infoSheet(x.id)))));
      w.append(sec);
    }
    return w;
  }

  /** 運営の頁（その他から。id は見直し・相談箱・持ち主・決定・記念日・家の情報）。 */
  function face(id) {
    const wrap = node(html`<div class="sc-ops" data-tab="${id}"></div>`);
    wrap.append(({ agenda: agendaPart, board: boardPart, log: logPart, anniv: annivPart, info: infoPart }[id] || reviewPart)());
    return wrap;
  }

  /** ホームの一行：見直しの日（設定の曜日）で、今日はまだなら。押すと運営の見直しへ。 */
  function nudge() {
    if (!dueReview(L().settings(), today())) return null;
    const sec = node(html`<section class="sc-part sc-nudge" aria-label="見直し"><div class="sc-tools"><button type="button" class="btn btn-soft js-go">週次レビュー</button></div></section>`);
    sec.querySelector(".js-go").addEventListener("click", () => S().toFace("review"));
    return sec;
  }

  KN.socialOps = { OWNERS, INFO_KINDS, nextMd, anniversaries, coupleGifts, weekReceived, dueReview, face, nudge, decisionSheet };
})();
