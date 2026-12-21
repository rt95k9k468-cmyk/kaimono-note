/* social の運営の頁（夫婦。docs/social/screen.md「運営」）：見直し・相談・記念日・家の情報。計算は上、画面は下。 */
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
  const INFO_KINDS = [{ id: "emergency", label: "緊急連絡先" }, { id: "doctor", label: "かかりつけ" }, { id: "school", label: "園・学校" },
    { id: "docs", label: "書類の置き場所" }, { id: "other", label: "ほか" }];
  const infoKind = (id) => (INFO_KINDS.find((k) => k.id === id) || INFO_KINDS[4]);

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
      .sort((a, b) => V().thanked(a) - V().thanked(b) || b.date.localeCompare(a.date));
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
  /** 行（AUDIT A2 の行の文法。右は when か「›」の一つだけ）。 */
  const rowOf = (id, main, tag, when, on) => KN.socialFace.row({ title: main, sub: tag, end: when || null, go: on, attrs: { id } });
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
    step(1, "書きとめたメモ", L().list("inbox").length, ...take(inbox));
    const got = weekReceived(ctx, t);
    step(2, "お礼", got.filter((g) => !V().thanked(g)).length, got.length ? listOf(got.map((g) => {
      /* 右は「お礼済」だけ（日は副の行）。 */
      const li = KN.socialFace.row({ title: g.item || g.occasion, sub: [nameOf(ctx.people, g.personIds[0]), dayText(g.date)].filter(Boolean).join("・"),
        end: V().thanked(g) ? null : false, go: () => S().giftSheet(g.id), attrs: { id: g.id } });
      li.classList.toggle("is-done", V().thanked(g));
      if (!V().thanked(g)) {
        const b = node(html`<button type="button" class="btn btn-soft btn-sm sc-step js-thx">お礼済</button>`);
        b.addEventListener("click", () => {
          L().update("gifts", g.id, { thanks: "done" });
          KN.motion.fire("save");
          KN.ui.toast("お礼済にしました", { actions: [{ label: "元に戻す", onClick: () => L().update("gifts", g.id, { thanks: g.thanks || "none" }) },
            { label: "書く", onClick: () => S().giftSheet(g.id) }] });
        });
        li.append(b);
      }
      return li;
    })) : null);
    const out = S().soonPart(undefined, true), hold = KN.socialTies.holdPart();
    step(3, "4週間先まで", out ? out.querySelectorAll(".sc-row").length : 0, ...take(out));
    step(4, "保留", hold ? hold.querySelectorAll(".sc-row").length : 0, ...take(hold));
    const ag = L().list("agenda").sort((a, b) => newest(b, a));
    step(5, "相談したいこと", ag.length, ag.length ? agendaRows(ag) : null);
    const done = node(html`<div class="sc-tools"><button type="button" class="btn btn-primary js-end">ふり返りを終えた</button>
      ${ctx.settings.lastReview ? html`<span class="sc-ai-note">前回 ${dayText(ctx.settings.lastReview)}</span>` : ""}</div>`);
    done.querySelector(".js-end").addEventListener("click", () => {
      const was = ctx.settings.lastReview || null;
      L().setSettings({ lastReview: t });
      KN.motion.fire("save");
      KN.ui.toast("ふり返りを終えました", { action: { label: "元に戻す", onClick: () => L().setSettings({ lastReview: was }) } });
    });
    wrap.append(done);
    return wrap;
  }

  /* 相談したいこと箱。入れたものは見直しの「夫婦で決めること」に出る。。 */
  function agendaRows(list) {
    const ul = listOf(list.map((x) => {
      const li = rowOf(x.id, x.text, "", dayText(KN.util.dayKey(new Date(x.createdAt))), () => agendaSheet(x.id));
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
    w.append(list.length ? agendaRows(list) : emptyNode("相談したいことはありません"));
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
    const foot = node(html`<div class="btn-row"><button class="btn btn-soft js-cancel grow">キャンセル</button><button class="btn btn-primary js-ok grow">保存</button></div>`);
    let h = null;
    const put = (list) => L().setSettings({ annivs: list });
    const menu = was ? KN.ui.delMenu(() => { put(all.filter((a) => a.id !== cid)); return () => put(all); }, { sheet: () => h }) : null;
    h = KN.ui.sheet({ title: "記念日", content: body, footer: foot, guard: true, menu });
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
    body.addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); submit(); } });
    return h;
  }
  function annivPart() {
    const ctx = ctxOf(), t = today(), w = node(html`<div class="sc-ops-part"></div>`), list = anniversaries(ctx, t);
    /* 日付の塊（「あと◯日」は塊が言う）・何の日・副に何歳／何年目（AUDIT A2）。 */
    w.append(KN.socialFace.years(list.map((a) => [a.date, rowOf(a.key, a.label, a.years > 0 ? (a.personId ? `${a.years}歳` : `${a.years}年目`) : "", "",
      () => (a.personId ? S().personSheet(a.personId) : a.customId ? annivSheet(a.customId) : weddingSheet()))]), t));
    const gifts = coupleGifts(ctx);
    if (gifts.length) w.append(KN.socialFace.years(gifts.map((g) => [g.date, rowOf(g.id, g.item || g.occasion,
      [g.direction === "received" ? "もらった" : "あげた", g.occasion].join("・"), "", () => S().giftSheet(g.id))]), t));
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
    return S().formSheet({ kind: "info", id, title: "連絡先と置き場所", body, first: $(".js-label"),
      read: () => {
        const label = $(".js-label").value.trim();
        if (!label) { $(".js-label").focus(); return null; }
        return { kind, label, value: $(".js-value").value.trim(), visibility: vis };
      } });
  }
  function infoPart() {
    const list = L().list("info"), w = node(html`<div class="sc-ops-part"></div>`);
    if (!list.length) { w.append(emptyNode("連絡先と置き場所はありません")); return w; }
    for (const k of INFO_KINDS) {
      const xs = list.filter((x) => infoKind(x.kind).id === k.id);
      if (!xs.length) continue;
      const sec = node(html`<section class="sc-part" aria-label="${k.label}"><h2 class="sc-h"><span>${k.label}</span></h2></section>`);
      sec.append(listOf(xs.map((x) => rowOf(x.id, x.label, x.visibility === "couple" ? "二人" : "", "", () => infoSheet(x.id)))));
      w.append(sec);
    }
    return w;
  }

  /* ---------------- 行きたい所（棚 spots。REDESIGN-2 11-2）：星・点数・回数・写真・地図は作らない ---------------- */
  const SPOT_KINDS = [["play", "遊ぶ", "sun"], ["stay", "泊まる", "bed"], ["izakaya", "居酒屋", "drink"], ["dinner", "ディナー", "meal"],
    ["takeout", "テイクアウト", "snack"], ["other", "ほか", "map-pin"]].map(([id, label, ico]) => ({ id, label, ico }));
  /** 知らない kind は記録に残したまま「ほか」として読む。 */
  const spotKind = (id) => SPOT_KINDS.find((k) => k.id === id) || SPOT_KINDS[5];
  const webUrl = (u) => (/^https?:\/\/\S+$/i.test(String(u || "").trim()) ? String(u).trim() : "");
  function spotSheet(id) {
    const d = (id && L().get("spots", id)) || {};
    let kind = d.kind || "play";
    const f = (k, label, v, ty = "text") => html`<label class="field"><span class="field-label">${label}</span><input class="input" data-k="${k}" type="${ty}" value="${v || ""}" autocomplete="off" enterkeyhint="next"></label>`;
    const body = node(html`<div class="sc-form">${f("name", "名前", d.name)}<div class="field"><span class="field-label">種類</span><div class="js-kind"></div></div>
      ${f("area", "どこ", d.area)}${f("url", "リンク", d.url, "url")}${f("memo", "メモ", d.memo)}</div>`);
    const $ = (k) => body.querySelector(`[data-k="${k}"]`), url = webUrl(d.url);
    if (url) body.append(node(html`<a class="btn btn-soft btn-sm sc-spot-open" href="${url}" target="_blank" rel="noopener noreferrer">開く</a>`));
    const paint = () => KN.ui.chipRow(body.querySelector(".js-kind"), SPOT_KINDS, { activeId: spotKind(kind).id, onPick: (k) => { KN.motion.fire("select"); kind = k; paint(); } });
    paint();
    return S().formSheet({ kind: "spots", id, title: id ? d.name : "行きたい所を追加", body, first: $("name"),
      read: () => { const name = $("name").value.trim(); if (!name) { $("name").focus(); return null; }
        return { name, kind, area: $("area").value.trim(), url: $("url").value.trim(), memo: $("memo").value.trim() }; } });
  }
  /** 行った（丸）・戻す（丸を外す）。どちらも「元に戻す」つき。 */
  function wentTo(x, on) {
    const was = x.wentOn || null;
    L().update("spots", x.id, { wentOn: on ? KN.util.todayKey() : null });
    KN.ui.toast(on ? "行ったにしました" : "戻しました", { action: { label: "元に戻す", onClick: () => L().update("spots", x.id, { wentOn: was }) } });
  }
  function spotRow(x) {
    const F = KN.socialFace, k = spotKind(x.kind);
    const li = F.row({ lead: F.ped("meet", 40, k.ico), title: x.name, sub: [x.area, x.memo].filter(Boolean).join("・") || undefined, end: false, go: () => spotSheet(x.id), attrs: { id: x.id } });
    if (!x.wentOn) return F.dot(li, x.name, () => wentTo(x, true));
    const b = node(html`<button type="button" class="check" role="checkbox" aria-checked="true" aria-label="${x.name}を行っていないに戻す">${icon("check")}</button>`);
    b.addEventListener("click", () => wentTo(x, false));
    li.append(b);
    return li;
  }
  function spotsPart() {
    const list = L().list("spots").sort((a, b) => String(a.name).localeCompare(String(b.name), "ja"));
    if (!list.length) return null;
    const w = node(html`<div class="sc-ops-part sc-spots"></div>`), open = list.filter((x) => !x.wentOn), went = list.filter((x) => x.wentOn);
    for (const k of SPOT_KINDS) {
      const xs = open.filter((x) => spotKind(x.kind).id === k.id);
      if (!xs.length) continue;
      const sec = node(html`<section class="sc-part" aria-label="${k.label}"><h2 class="sc-h"><span>${k.label}</span></h2></section>`);
      sec.append(listOf(xs.map(spotRow)));
      w.append(sec);
    }
    if (went.length) {
      const d = node(html`<details class="set-more sc-more sc-pad sc-went"><summary>行った</summary></details>`);
      d.append(listOf(went.sort((a, b) => String(b.wentOn).localeCompare(String(a.wentOn))).map(spotRow)));
      w.append(d);
    }
    return w;
  }

  /* ---------------- リスト（棚 lists。一行一件・どのリストかは行の欄 list。並びと件数は描くたびに引く。docs/social/screen.md「リスト」） ----------------
     リストは名前をつけていくつでも（一件も無いリストは無い）。行きたい所は棚 spots のまま、リストの一つとして頭に。写真は付けない。 */
  const SPOTS = "行きたい所";
  const byMade = (a, b) => String(a.createdAt).localeCompare(String(b.createdAt));
  /** リストの名前（一件目を足した順）。 */
  const listNames = () => [...new Set(L().list("lists").sort(byMade).map((x) => x.list || "リスト"))];
  const itemsOf = (name) => L().list("lists").filter((x) => (x.list || "リスト") === name).sort(byMade);
  const nChev = (n) => node(html`<span class="sc-chev">${n ? html`<span class="sc-n">${String(n)}</span>` : ""}${icon("chevron")}</span>`);
  /** リストの一覧（上の札の5つ目）：行きたい所と、名前をつけたリスト。件数はまだ済んでいない数。 */
  function listsPart() {
    const F = KN.socialFace, go = (to) => () => S().toFace(to);
    const rows = [F.row({ lead: F.ped("meet", 40, "map-pin"), title: SPOTS, go: go("spots"), attrs: { to: "spots" }, end: nChev(L().list("spots").filter((x) => !x.wentOn).length) }),
      ...listNames().map((n) => F.row({ lead: F.ped("misc", 40, "list"), title: n, go: () => S().openList(n), attrs: { list: n }, end: nChev(itemsOf(n).filter((x) => !x.doneOn).length) }))];
    const w = node(html`<div class="sc-ops-part sc-lists"></div>`);
    w.append(listOf(rows));
    return w;
  }
  /** 済み（丸）・戻す。どちらも「元に戻す」つき。 */
  function doneTo(x, on) {
    const was = x.doneOn || null;
    L().update("lists", x.id, { doneOn: on ? KN.util.todayKey() : null });
    KN.ui.toast(on ? "済みにしました" : "戻しました", { action: { label: "元に戻す", onClick: () => L().update("lists", x.id, { doneOn: was }) } });
  }
  function itemRow(x) {
    const F = KN.socialFace, li = F.row({ title: x.text, sub: x.memo || undefined, end: false, go: () => listSheet(x.id), attrs: { id: x.id } });
    if (!x.doneOn) return F.dot(li, x.text, () => doneTo(x, true));
    const b = node(html`<button type="button" class="check" role="checkbox" aria-checked="true" aria-label="${x.text}を済んでいないに戻す">${icon("check")}</button>`);
    b.addEventListener("click", () => doneTo(x, false));
    li.append(b);
    return li;
  }
  /** 一つのリスト：まだのもの（足した順）と、畳んだ「済み」（新しい順）。 */
  function listPart(name) {
    const xs = itemsOf(name);
    if (!xs.length) return null;
    const w = node(html`<div class="sc-ops-part sc-list"></div>`), open = xs.filter((x) => !x.doneOn), done = xs.filter((x) => x.doneOn);
    if (open.length) w.append(listOf(open.map(itemRow)));
    if (done.length) {
      const d = node(html`<details class="set-more sc-more sc-pad sc-went"><summary>済み</summary></details>`);
      d.append(listOf(done.sort((a, b) => String(b.doneOn).localeCompare(String(a.doneOn))).map(itemRow)));
      w.append(d);
    }
    return w;
  }
  /** 一件の紙。name が無い（リストの一覧の＋）ときだけ、どのリストかを選ぶ・新しい名前を打つ。 */
  function listSheet(id, name) {
    const d = (id && L().get("lists", id)) || {}, pick = !id && !name, names = listNames();
    const f = (k, label, v) => html`<label class="field"><span class="field-label">${label}</span><input class="input" data-k="${k}" value="${v || ""}" autocomplete="off" enterkeyhint="next"></label>`;
    const body = node(html`<div class="sc-form">${pick ? html`${f("list", "リスト", "")}${names.length ? html`<div class="js-lists"></div>` : ""}` : ""}
      ${f("text", "内容", d.text)}${f("memo", "メモ", d.memo)}</div>`);
    const $ = (k) => body.querySelector(`[data-k="${k}"]`);
    const paint = () => KN.ui.chipRow(body.querySelector(".js-lists"), names.map((n) => ({ id: n, label: n })),
      { activeId: $("list").value.trim(), onPick: (k) => { KN.motion.fire("select"); KN.util.putText($("list"), k, null, () => { paint(); $("text").focus(); }); } });
    if (pick && names.length) { paint(); $("list").addEventListener("input", paint); }
    return S().formSheet({ kind: "lists", id, title: id ? d.text : name ? `${name}に追加` : "リストに追加", body, first: pick ? $("list") : $("text"),
      read: () => {
        const list = pick ? $("list").value.trim() : d.list || name, text = $("text").value.trim();
        if (!list) { $("list").focus(); return null; }
        if (!text) { $("text").focus(); return null; }
        return id ? { text, memo: $("memo").value.trim() } : { list, text, memo: $("memo").value.trim() };
      } });
  }
  /** リストの名前を直す・リストを消す（どの行も印だけ。元に戻すつき）。moved(新しい名前か null)。 */
  function listNameSheet(name, moved) {
    const body = node(html`<div class="sc-form"><label class="field"><span class="field-label">リストの名前</span>
      <input class="input js-name" value="${name}" autocomplete="off" enterkeyhint="done"></label></div>`);
    const nm = body.querySelector(".js-name"), ids = itemsOf(name).map((x) => x.id);
    const foot = node(html`<div class="btn-row"><button class="btn btn-soft js-cancel grow">キャンセル</button><button class="btn btn-primary js-ok grow">保存</button></div>`);
    let h = null;
    const menu = KN.ui.delMenu(() => { ids.forEach((id) => L().remove("lists", id)); moved(null); return () => ids.forEach((id) => L().restore("lists", id)); }, { sheet: () => h });
    h = KN.ui.sheet({ title: name, content: body, footer: foot, guard: true, menu });
    const rename = (to) => { moved(to); ids.forEach((id) => L().update("lists", id, { list: to })); };
    const submit = () => {
      const to = nm.value.trim();
      if (!to || to === SPOTS) { nm.focus(); return; }
      h.close();
      if (to === name) return;
      rename(to);
      KN.motion.fire("save");
      KN.ui.toast("直しました", { action: { label: "元に戻す", onClick: () => rename(name) } });
    };
    nm.addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); submit(); } });
    foot.querySelector(".js-ok").addEventListener("click", submit);
    foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
    return h;
  }

  /** 運営の頁（その他から。id は見直し・相談箱・持ち主・決定・記念日・家の情報・行きたい所）。 */
  function face(id) {
    const part = ({ agenda: agendaPart, anniv: annivPart, info: infoPart, spots: spotsPart }[id] || reviewPart)();
    if (!part) return null;
    const wrap = node(html`<div class="sc-ops" data-tab="${id}"></div>`);
    wrap.append(part);
    return wrap;
  }

  /** ホームの一行：見直しの日（設定の曜日）で、今日はまだなら。押すと運営の見直しへ。 */
  function nudge() {
    if (!dueReview(L().settings(), today())) return null;
    const sec = node(html`<section class="sc-part sc-nudge" aria-label="週のふり返り"><div class="sc-tools"><button type="button" class="btn btn-soft js-go">週のふり返り</button></div></section>`);
    sec.querySelector(".js-go").addEventListener("click", () => S().toFace("review"));
    return sec;
  }

  KN.socialOps = { agendaSheet, annivSheet, infoSheet, OWNERS, INFO_KINDS, SPOT_KINDS, spotSheet, SPOTS, listNames, listsPart, listPart, listSheet, listNameSheet, nextMd, anniversaries, coupleGifts, weekReceived, dueReview, face, nudge };
})();
