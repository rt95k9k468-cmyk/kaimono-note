/* social のリスト（日付のない物。docs/social/screen.md「リスト」）：行きたい所・名前をつけたリスト・相談したいこと・決めたこと・連絡先と置き場所。記念日の紙もここ。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon } = KN.util;
  const L = () => KN.store.social;
  const S = () => KN.screens.social;
  const V = () => KN.social;
  const F = () => KN.socialFace, { box } = KN.keep;

  const INFO_KINDS = [{ id: "emergency", label: "緊急連絡先" }, { id: "doctor", label: "かかりつけ" }, { id: "school", label: "園・学校" },
    { id: "docs", label: "書類の置き場所" }, { id: "other", label: "その他" }];
  const infoKind = (id) => (INFO_KINDS.find((k) => k.id === id) || INFO_KINDS[4]);

  /* ---------------- 計算（画面なし・記録に書かない） ---------------- */

  const dayDiff = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 864e5);

  /** 'MM-DD' が今日以後に初めて来る日。2/29 は平年なら 2/28。 */
  function nextMd(md, today) {
    const y = +today.slice(0, 4), c = KN.social.onYear(md, y);
    return c >= today ? c : KN.social.onYear(md, y + 1);
  }

  /** 記念日：結婚記念日（無ければ日なしの一行）と、名前をつけた記念日。次に来る順（日なしは最後）。誕生日は人の側。 */
  function anniversaries(settings, today) {
    const wd = /^\d{4}-\d{2}-\d{2}$/.test((settings && settings.weddingDate) || "") ? settings.weddingDate : null;
    const of = (o, d) => { const date = d ? nextMd(d.slice(5), today) : null; return { ...o, date, left: date ? dayDiff(today, date) : Infinity, years: date ? +date.slice(0, 4) - +d.slice(0, 4) : null }; };
    return [of({ key: "wedding", label: "結婚記念日" }, wd), ...((settings && settings.annivs) || []).map((a) => of({ key: `custom:${a.id}`, label: a.label, customId: a.id }, a.date))].sort((a, b) => a.left - b.left);
  }

  /* ---------------- 画面 ---------------- */

  const today = () => KN.util.todayKey();
  const dayText = (d) => (d ? KN.util.formatDay(d) : "");
  const newest = (a, b) => (b.createdAt < a.createdAt ? -1 : b.createdAt > a.createdAt ? 1 : 0);

  function chips(host, items, get, set) {
    const paint = () => KN.ui.chipRow(host, items, { activeId: get(), onPick: (id) => { set(id); KN.motion.fire("select"); paint(); } });
    paint();
  }
  const listOf = (rows) => { const ul = box(node(html`<ul class="card sc-rows"></ul>`)); rows.forEach((r) => ul.append(r)); return ul; };
  const boxOf = (el) => { const w = node(html`<div class="sc-ops-part"></div>`); w.append(el); return w; };

  /* ---------------- 相談したいこと・決めたこと ----------------
     だれの（personIds）と、どの行事の（about＝準備の鍵）は、付けたときだけ持つ。 */

  /** 紙の「だれの」：何人でも・任意。read(rec) は、選んだか前にあったときだけ書く。 */
  function whoField(label, d) {
    const P = L().list("people").sort(S().byFamily), ids = new Set(d.personIds || []);
    const el = node(html`<div class="field is-wrap js-who-f"><span class="field-label">${label}</span><div class="js-who"></div></div>`);
    el.hidden = !P.length;
    if (P.length) KN.socialWho.pick(el.querySelector(".js-who"), { ids, self: true, title: String(label).replace("<wbr>", "") });
    return { el, ids, read: (rec) => ({ ...rec, ...(ids.size || (d.personIds || []).length ? { personIds: [...ids] } : {}), ...(d.about ? { about: d.about } : {}) }) };
  }
  const namesOf = (x) => (x.personIds || []).map((i) => (L().get("people", i) || {}).displayName).filter(Boolean).join("・");
  /** 移すとき（相談→決めた・もう一度相談）に連れていく欄。 */
  const linksOf = (x) => ({ ...((x.personIds || []).length ? { personIds: x.personIds } : {}), ...(x.about ? { about: x.about } : {}) });
  function agendaRow(x) {
    return F().dot(S().withMenu(F().row({ title: x.text, sub: [namesOf(x), dayText(KN.util.dayKey(new Date(x.createdAt)))].filter(Boolean).join("・"), end: false, go: () => agendaSheet(x.id), attrs: { id: x.id } }), () => KN.socialMenus.agenda(x)), x.text, () => {
      L().remove("agenda", x.id);
      KN.ui.toast("完了にしました", { actions: [{ label: "元に戻す", onClick: () => L().restore("agenda", x.id) }, { label: "記録する", onClick: () => decideSheet(null, { text: x.text, ...linksOf(x) }) }] });
    });
  }
  const decisionRow = (x) => S().withMenu(F().row({ title: x.text, sub: [namesOf(x), x.reason, x.rejected && `見送り：${x.rejected}`].filter(Boolean).join("・"), go: () => decideSheet(x.id), attrs: { id: x.id } }), () => KN.socialMenus.decision(x));
  const byDate = (a, b) => String(b.date || "").localeCompare(String(a.date || "")) || newest(a, b);
  /** 人の頁・行事の紙に出す行：match に合う相談（済んでいないもの）→ 決めたこと → 行きたい所（まだのもの）。 */
  function linked(match, kinds) {
    const of = (k) => (kinds.includes(k) ? L().list(k).filter(match) : []), went = wentDays();
    return [...of("agenda").sort(newest).map(agendaRow), ...of("decisions").sort(byDate).map(decisionRow), ...(kinds.includes("takeout") ? L().list("spots").filter((x) => match(x) && isTake(x)) : of("spots").filter((x) => !isTake(x))).filter((x) => !went(x)).map((x) => spotRow(x, went))];
  }

  /** 相談したいこと：丸で済み（元に戻す・決めたことを書く）。 */
  function agendaPart() {
    const list = L().list("agenda").sort(newest);
    return list.length ? boxOf(listOf(list.map(agendaRow))) : null;
  }
  function agendaSheet(id, preset) {
    const d = (id && L().get("agenda", id)) || { ...(preset || {}) };
    const body = node(html`<div class="sc-form"><label class="field"><span class="field-label">内容</span>
      ${KN.ui.line("js-text", d.text)}</label></div>`);
    const f = body.querySelector(".js-text"), who = whoField(html`だれの<wbr>こと`, d);
    body.append(who.el);
    return S().formSheet({ kind: "agenda", id, title: "相談したいこと", body, first: d.text ? null : f, watch: () => String([...who.ids]), draft: () => ({ ...preset, personIds: [...who.ids] }),
      read: () => { const text = f.value.trim(); if (!text) { f.focus(); return null; } return who.read({ text }); } });
  }
  /** 決めたこと：年ごとに新しい順。理由と、見送った案は副の行。 */
  function decidedPart() {
    const list = L().list("decisions").sort(byDate);
    if (!list.length) return null;
    return boxOf(F().years(list.map((x) => [x.date || null, decisionRow(x)]), today()));
  }
  function decideSheet(id, preset) {
    const d = (id && L().get("decisions", id)) || { date: today(), ...(preset || {}) }, f = (k, label, hint) => html`<label class="field"><span class="field-label">${label}</span>${KN.ui.line(`js-${k}`, d[k], hint)}</label>`;
    const body = node(html`<div class="sc-form">${f("text", "内容", "next")}
      <label class="field"><span class="field-label">日付</span><input type="hidden" class="input js-date" data-when="day" data-chips="past" aria-label="日付" value="${d.date || ""}"></label>
      ${f("reason", "理由", "next")}${f("rejected", "見送った案", "done")}</div>`), $ = (k) => body.querySelector(`.js-${k}`);
    const who = whoField(html`だれの<wbr>こと`, d);
    body.append(who.el);
    return S().formSheet({ kind: "decisions", id, title: "決めたこと", body, first: d.text ? null : $("text"), watch: () => String([...who.ids]), draft: () => ({ ...preset, personIds: [...who.ids] }),
      read: () => { const text = $("text").value.trim(); if (!text) { $("text").focus(); return null; } return who.read({ text, date: $("date").value || null, reason: $("reason").value.trim(), rejected: $("rejected").value.trim() }); } });
  }

  /* ---------------- 記念日（わが家の頁の段。年なしでは入れないので手で打つ） ---------------- */
  function weddingSheet() {
    const was = L().settings().weddingDate || null;
    const body = node(html`<div class="sc-form"><label class="field"><span class="field-label">日付</span>
      <input class="input js-date" value="${was || ""}" placeholder="2020/5/3" autocomplete="off" enterkeyhint="done"></label></div>`);
    const f = body.querySelector(".js-date"), foot = S().okFoot();
    const h = KN.ui.sheet({ title: "結婚記念日", content: body, footer: foot, guard: true, edit: !!was });
    const submit = () => {
      const v = f.value.trim(), day = v ? V().parseDay(v, today()) : { date: null };
      if (v && (!day || !day.date || !/\d{4}/.test(v.normalize("NFKC")))) { f.focus(); KN.ui.toast("年も入力してください"); return; }
      h.close();
      L().setSettings({ weddingDate: day.date });
      KN.motion.fire("save");
      KN.ui.toast("保存しました", { action: { label: "元に戻す", onClick: () => L().setSettings({ weddingDate: was }) } });
    };
    foot.querySelector(".js-ok").addEventListener("click", submit);
    f.addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); submit(); } });
    return h;
  }
  /* 自由な記念日（名前＋年から入れた日）。設定の annivs に持つ。空にして保存すると消える。 */
  function annivSheet(cid) {
    const all = L().settings().annivs || [], was = all.find((a) => a.id === cid) || null;
    const body = node(html`<div class="sc-form"><label class="field"><span class="field-label">名前</span>
      <input class="input js-name" value="${was ? was.label : ""}" autocomplete="off" enterkeyhint="next"></label>
      <label class="field"><span class="field-label">日付</span>
      <input class="input js-date" value="${was ? was.date : ""}" placeholder="2020/5/3" autocomplete="off" enterkeyhint="done"></label></div>`);
    const nm = body.querySelector(".js-name"), f = body.querySelector(".js-date");
    const foot = S().okFoot();
    let h = null;
    const put = (list) => L().setSettings({ annivs: list });
    const menu = was ? KN.ui.delMenu(() => { put(all.filter((a) => a.id !== cid)); return () => put(all); }, { sheet: () => h }) : null;
    h = KN.ui.sheet({ title: "記念日", content: body, footer: foot, guard: true, edit: !!was, menu });
    const submit = () => {
      const label = nm.value.trim(), day = V().parseDay(f.value.trim(), today());
      if (!label) { nm.focus(); return; }
      if (!day || !day.date || !/\d{4}/.test(f.value.normalize("NFKC"))) { f.focus(); KN.ui.toast("年も入力してください"); return; }
      h.close();
      put(was ? all.map((a) => (a.id === cid ? { ...a, label, date: day.date } : a)) : [...all, { id: `an_${Date.now().toString(36)}`, label, date: day.date }]);
      KN.motion.fire("save");
      KN.ui.toast("保存しました", { action: { label: "元に戻す", onClick: () => put(all) } });
    };
    foot.querySelector(".js-ok").addEventListener("click", submit);
    body.addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); submit(); } });
    return h;
  }
  function annivPart() {
    const t = today(), sec = S().partOf("sc-annivs sc-pad", "記念日", html`<button type="button" class="sc-h-link js-anniv">${icon("plus")}追加</button>`);
    sec.querySelector(".js-anniv").addEventListener("click", () => annivSheet(null));
    sec.append(listOf(anniversaries(L().settings(), t).map((a) => F().row({ lead: F().ped("cele", 40), title: a.label, sub: a.date ? [dayText(a.date), a.years > 0 && `${a.years}年目`].filter(Boolean).join("・") : "日付を入力",
      go: () => (a.customId ? annivSheet(a.customId) : weddingSheet()), attrs: { id: a.key } }))));
    return sec;
  }

  /* 連絡先と置き場所：行には名前だけ。内容は押した紙に（AI のブリーフには入れない）。 */
  function infoSheet(id, preset) {
    const d = (id && L().get("info", id)) || { kind: "emergency", ...preset };
    let kind = d.kind;
    const body = node(html`<div class="sc-form">
      <div class="field is-wrap"><span class="field-label">種類</span><div class="js-kind"></div></div>
      <label class="field"><span class="field-label">名前</span><input class="input js-label" value="${d.label || ""}" autocomplete="off" enterkeyhint="next"></label>
      <label class="field"><span class="field-label">内容</span><input class="input js-value" value="${d.value || ""}" autocomplete="off" enterkeyhint="done"></label></div>`);
    const $ = (q) => body.querySelector(q);
    chips($(".js-kind"), INFO_KINDS, () => kind, (v) => { kind = v; });
    return S().formSheet({ kind: "info", id, title: "連絡先と置き場所", body, first: $(".js-label"), draft: () => ({ kind }),
      read: () => {
        const label = $(".js-label").value.trim();
        if (!label) { $(".js-label").focus(); return null; }
        return { kind, label, value: $(".js-value").value.trim() };
      } });
  }
  function infoPart() {
    const list = L().list("info"), w = node(html`<div class="sc-ops-part"></div>`);
    if (!list.length) return null;
    for (const k of INFO_KINDS) {
      const xs = list.filter((x) => infoKind(x.kind).id === k.id);
      if (!xs.length) continue;
      const sec = node(html`<section class="sc-part" aria-label="${k.label}"><h2 class="sc-h"><span>${k.label}</span></h2></section>`);
      sec.append(listOf(xs.map((x) => S().withMenu(F().row({ title: x.label, go: () => infoSheet(x.id), attrs: { id: x.id } }), () => KN.socialMenus.info(x)))));
      w.append(sec);
    }
    return w;
  }

  /* ---------------- 行きたい所（棚 spots。REDESIGN-2 11-2）：星・点数・回数・写真・地図は作らない ---------------- */
  const SPOT_KINDS = [["play", "遊ぶ", "sun"], ["stay", "泊まる", "bed"], ["izakaya", "居酒屋", "drink"], ["dinner", "ディナー", "meal"],
    ["takeout", "テイクアウト", "snack"], ["other", "その他", "map-pin"]].map(([id, label, ico]) => ({ id, label, ico }));
  /** 知らない kind は記録に残したまま「ほか」として読む。 */
  const spotKind = (id) => SPOT_KINDS.find((k) => k.id === id) || SPOT_KINDS[5];
  /** テイクアウトの部門（欄 genre）。下の三つと、自分で足した名。 */
  const genresOf = () => [...new Set(["バーガー", "パン", "惣菜", ...L().list("spots").filter((x) => x.kind === "takeout").sort(byMade).map((x) => x.genre).filter(Boolean)])];
  /** テイクアウトは同じ棚の kind=takeout を、行きたい所とは別の一つとして見せる。 */
  const SPOTS = "行きたい所", TAKE = "テイクアウト", isTake = (x) => x.kind === "takeout";
  /** 札で一つ選ぶ・もう一度で外す・足す（部門）。names() は出す名の並び。 */
  function tagChips(host, label, names, get, set) {
    const all = [...new Set([...names(), get()].filter(Boolean))], again = (v) => { set(v); tagChips(host, label, names, get, set); };
    const row = KN.ui.chipRow(host, all.map((n) => ({ id: n, label: n })), { activeId: get(), onPick: (k) => { KN.motion.fire("select"); again(k === get() ? "" : k); } });
    if (row.querySelector(".js-tag-add")) return;
    const add = node(html`<button type="button" class="chip js-tag-add" aria-label="${label}を追加">${icon("plus")}</button>`);
    add.addEventListener("click", async () => { const v = String((await KN.ui.prompt({ title: `${label}を追加`, label: "名前" })) || "").trim(); if (v) again(v); });
    row.append(add);
  }
  /** 見出しごとに分けて w へ（of(一件)＝見出しの鍵、heads＝[鍵, 字] の並び。空の見出しは出さない）。 */
  function byHead(w, xs, of, heads, row) {
    for (const [key, label] of heads) {
      const on = xs.filter((x) => of(x) === key);
      if (!on.length) continue;
      const sec = box(node(html`<section class="sc-part" aria-label="${label}"><h2 class="sc-h"><span>${label}</span></h2></section>`));
      sec.append(listOf(on.map(row)));
      w.append(sec);
    }
  }
  /** 名の並びを見出しに（名の無い物は、終わりの「その他」）。 */
  const REST = "その他", headsOf = (names) => [...names.filter((n) => n !== REST), REST].map((n) => [n, n]);
  const webUrl = (u) => (/^https?:\/\/\S+$/i.test(String(u || "").trim()) ? String(u).trim() : "");
  function spotSheet(id, preset) {
    const d = (id && L().get("spots", id)) || { ...(preset || {}) };
    const take = isTake(d);
    let kind = d.kind || "play", genre = d.genre || "";
    const f = (k, label, v, ty = "text") => html`<label class="field"><span class="field-label">${label}</span><input class="input" data-k="${k}" type="${ty}" value="${v || ""}" autocomplete="off" enterkeyhint="next"></label>`;
    const body = node(html`<div class="sc-form">${f("name", "名前", d.name)}${take ? html`<div class="field is-wrap js-genre"><span class="field-label">部門</span><div class="js-genres"></div></div>` : html`<div class="field"><span class="field-label">種類</span><div class="js-kind"></div></div>`}
      ${f("area", "場所", d.area)}${f("url", "リンク", d.url, "url")}${f("memo", "メモ", d.memo)}</div>`);
    const $ = (k) => body.querySelector(`[data-k="${k}"]`), url = webUrl(d.url), who = whoField("だれと", d);
    body.querySelector('[data-k="memo"]').closest(".field").before(who.el);
    if (id && !wentDays()(d)) {
      const b = node(html`<button type="button" class="btn btn-soft btn-sm sc-spot-plan js-plan">${d.kind === "stay" ? "旅行を追加" : "予定を追加"}</button>`);
      b.addEventListener("click", () => planFrom({ ...d, personIds: [...who.ids] }));
      body.append(b);
    }
    if (url) body.append(node(html`<a class="btn btn-soft btn-sm sc-spot-open" href="${url}" target="_blank" rel="noopener noreferrer">開く</a>`));
    if (take) tagChips(body.querySelector(".js-genres"), "部門", genresOf, () => genre, (v) => { genre = v; });
    else KN.socialWho.plates(body.querySelector(".js-kind"), SPOT_KINDS.filter((k) => k.id !== "takeout"), { get: () => spotKind(kind).id, set: (k) => { kind = k; }, must: true });
    return S().formSheet({ kind: "spots", id, title: id ? d.name : take ? TAKE : SPOTS, body, first: d.name ? null : $("name"), watch: () => String([genre, ...who.ids]), draft: () => ({ ...preset, kind, genre, personIds: [...who.ids] }),
      read: () => { const name = $("name").value.trim(); if (!name) { $("name").focus(); return null; }
        return who.read({ name, kind, area: $("area").value.trim(), url: $("url").value.trim(), memo: $("memo").value.trim(), ...(take ? { genre } : {}) }); } });
  }
  /** 行きたい所から作る予定（泊まる は帰省・旅行）。spotId を持たせる。 */
  const planFrom = (x) => {
    const with_ = (x.personIds || []).length ? { personIds: x.personIds } : {};
    return x.kind === "stay" ? KN.socialTies.tripSheet(null, { name: x.name, spotId: x.id }) : KN.socialLog.meetSheet(null, { summary: x.name, place: x.area || "", planned: true, spotId: x.id, ...with_ });
  };
  /** その所から作った予定・旅行（[棚, 一件, 日, 過ぎたか]）。 */
  function plansOf() {
    const t = today(), G = KN.socialLog;
    return [...L().list("interactions").filter((r) => r.spotId && r.date).map((r) => ["interactions", r, r.date, !G.ahead(r, t)]),
      ...L().list("trips").filter((r) => r.spotId && r.start).map((r) => ["trips", r, r.start, (r.end || r.start) < t])];
  }
  /** 行った日（写さず引く）：丸で付けた日（wentOn）か、作った予定が過ぎた日。無ければ null を返す関数。 */
  function wentDays() {
    const past = new Map();
    for (const [, r, d, done] of plansOf()) if (done && !(past.get(r.spotId) > d)) past.set(r.spotId, d);
    return (x) => x.wentOn || past.get(x.id) || null;
  }
  /** 行った（丸）・戻す（丸を外す）。戻すときは、過ぎた予定との結びも外す。どちらも「元に戻す」つき。 */
  function wentTo(x, on) {
    const was = x.wentOn || null, tied = on ? [] : plansOf().filter(([, r, , done]) => done && r.spotId === x.id);
    for (const [k, r] of tied) L().update(k, r.id, { spotId: null });
    L().update("spots", x.id, { wentOn: on ? KN.util.todayKey() : null });
    KN.ui.toast(on ? "「行った」に変更しました" : `「${isTake(x) ? TAKE : SPOTS}」に戻しました`, { action: { label: "元に戻す", onClick: () => {
      L().update("spots", x.id, { wentOn: was });
      for (const [k, r] of tied) L().update(k, r.id, { spotId: x.id });
    } } });
  }
  function spotRow(x, went = wentDays()) {
    const k = spotKind(x.kind), next = went(x) ? null : plansOf().filter(([, r, , done]) => !done && r.spotId === x.id).map((v) => v[2]).sort()[0];
    const li = F().row({ lead: F().ped("meet", 40, k.ico), title: x.name, sub: [next && `予定 ${+next.slice(5, 7)}/${+next.slice(8)}`, namesOf(x), x.area, x.memo].filter(Boolean).join("・") || undefined, end: false, go: () => spotSheet(x.id), attrs: { id: x.id } });
    S().withMenu(KN.keep.copy(li, x, went(x)), () => KN.socialMenus.spot(x));
    if (!went(x)) return F().dot(li, x.name, () => wentTo(x, true));
    const b = node(html`<button type="button" class="check" role="checkbox" aria-checked="true" aria-label="${x.name}を「${isTake(x) ? TAKE : SPOTS}」に戻す">${icon("check")}</button>`);
    b.addEventListener("click", () => { KN.motion.fire("uncheck"); wentTo(x, false); });
    li.append(b);
    return li;
  }
  /** 行きたい所は種類ごと、テイクアウトは部門ごと（部門の無い物は「その他」）。 */
  function spotsPart(take) {
    const list = L().list("spots").filter((x) => isTake(x) === take).sort((a, b) => String(a.name).localeCompare(String(b.name), "ja"));
    if (!list.length) return null;
    const wentOn = wentDays(), row = (x) => spotRow(x, wentOn);
    const w = box(node(html`<div class="sc-ops-part sc-spots"></div>`)), open = list.filter((x) => !wentOn(x)), went = list.filter((x) => wentOn(x));
    if (take) byHead(w, open, (x) => x.genre || REST, headsOf(genresOf()), row);
    else byHead(w, open, (x) => spotKind(x.kind).id, SPOT_KINDS.map((k) => [k.id, k.label]), row);
    if (went.length) {
      const d = box(node(html`<details class="set-more sc-more sc-pad sc-went"><summary>行った所</summary></details>`));
      d.append(listOf(went.sort((a, b) => wentOn(b).localeCompare(wentOn(a))).map(row)));
      w.append(d);
    }
    return w;
  }

  /* ---------------- リスト（棚 lists。一行一件・どのリストかは行の欄 list。並びと件数は描くたびに引く。docs/social/screen.md「リスト」） ----------------
     リストは名前をつけていくつでも（一件も無いリストは無い）。行きたい所・テイクアウト（棚 spots）・贈り物（贈り物の棚と、人のほしい物）・
     相談したいこと・決めたこと・連絡先と置き場所も、日付のない物としてここから。左は選んだ写真か、言葉から引いた絵（social-face.js の itemLead）。 */
  const byMade = (a, b) => String(a.createdAt).localeCompare(String(b.createdAt));
  /** リストの名前（一件目を足した順）。 */
  const listNames = () => [...new Set(L().list("lists").sort(byMade).map((x) => x.list || "リスト"))];
  const itemsOf = (name) => L().list("lists").filter((x) => (x.list || "リスト") === name).sort(byMade);
  /** 近い順に並べるリストか：名に「土産」「みやげ」があるか、店の位置（欄 geo）の付いた一件が居る（リストの設定は持たない）。 */
  const byNear = (name) => /土産|みやげ/.test(name || "") || itemsOf(name).some((x) => x.geo);
  const BANDS = [[1, "1kmまで"], [3, "3kmまで"], [5, "5kmまで"], [10, "10kmまで"], [Infinity, "それより遠く"]], NOWHERE = "位置なし";
  const kmText = (n) => (n < 1 ? `${Math.round(n * 1000)}m` : `${n}km`);
  /* 現在地は10分だけここに持つ（どこにも書かない・外へ出さない）。距離は店の位置までの直線。 */
  const KEEP = 600000;
  let here = null, tried = 0;
  const hereNow = () => (here && Date.now() - here.t < KEEP ? here : null);
  /** その一件までの km（0.1 まで）。現在地か位置が無ければ null。 */
  function farOf(x) {
    const a = hereNow(), b = x.geo, r = Math.PI / 180;
    if (!a || !b) return null;
    const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
    return Math.max(0.1, Math.round(127420 * Math.asin(Math.sqrt(h))) / 10);
  }
  const bandOf = (x) => { const d = farOf(x); return d == null ? NOWHERE : BANDS.find(([n]) => d <= n)[1]; };
  function locate(fail) {
    if (!navigator.geolocation) return fail();
    navigator.geolocation.getCurrentPosition((p) => {
      here = { lat: p.coords.latitude, lon: p.coords.longitude, t: Date.now() };
      if (KN.app.activeScreen() === "social") S().render();
    }, fail, { enableHighAccuracy: true, maximumAge: 60000, timeout: 15000 });
  }
  /** 許しが済んでいれば、開いただけで並べる（まだなら訊かない。落ちても黙ってボタンに任せる）。 */
  function locateQuietly() {
    if (Date.now() - tried < KEEP || !navigator.permissions) return;
    tried = Date.now();
    navigator.permissions.query({ name: "geolocation" }).then((p) => { if (p.state === "granted") locate(() => {}); }).catch(() => {});
  }
  function nearBtn() {
    const b = node(html`<button type="button" class="btn btn-soft btn-sm sc-near">${icon("map-pin")}${hereNow() ? "現在地を更新" : "現在地から近い順"}</button>`);
    KN.keep.row(b).addEventListener("click", () => {
      KN.motion.fire("select");
      b.disabled = true;
      locate(() => { b.disabled = false; KN.ui.toast("現在地を取得できませんでした"); });
    });
    return b;
  }
  /** 「35.68,139.76」「北緯35.68度、東経139.76度」→ { lat, lon }。日本の外・読めないものは null（順が逆でも読む）。 */
  function geoOf(s) {
    const m = /(\d+\.\d+)\D+?(\d+\.\d+)/.exec(String(s == null ? "" : s).normalize("NFKC")), [lat, lon] = m ? [+m[1], +m[2]].sort((a, b) => a - b) : [];
    return lat >= 20 && lat <= 46 && lon >= 122 && lon <= 154 ? { lat, lon } : null;
  }
  /** AI に店の位置を調べさせる文を写す（返事は ＋ の「AI の返事を貼る」で ~リスト として入る）。まだ無いものだけ、全部あれば全部。メモの人の名前は伏せる。 */
  async function askGeo(name) {
    const open = itemsOf(name).filter((x) => !x.doneOn), none = open.filter((x) => !x.geo);
    const hide = KN.social.hider(L().list("people").map((p) => [[p.displayName, p.kana, ...(p.aliases || [])], "◯◯"]));
    const ok = await KN.util.copy(["次の手土産を買える店の位置（緯度,経度）を調べてください。",
      "店がいくつもあるとき・どの店か決められないときは、どのあたりの店かを先に訊いてください。",
      "Web で店の住所を確かめ、小数5けたで。確かめられないものは行を書かず、最後にその名前だけ挙げてください。",
      "返事は次の形で、一件一行。内容= は下の字をそのまま使ってください。", "", "【取り込み】", `~リスト | リスト=${name} | 内容=… | 位置=35.68124,139.76713`, "【取り込み終わり】", "",
      ...(none.length ? none : open).map((x) => `・内容=${x.text}${x.memo ? `（メモ：${hide(x.memo).replace(/\s+/g, " ")}）` : ""}`)].join("\n"));
    KN.ui.toast(ok ? "コピーしました。AI に貼り付けてください" : "コピーできませんでした");
  }
  const nChev = (n) => node(html`<span class="sc-chev">${n ? html`<span class="sc-n">${String(n)}</span>` : ""}${icon("chevron")}</span>`);
  /** リストの一覧：行きたい所・テイクアウト・贈り物・名前をつけたリスト、わが家のこと（相談・決めたこと・連絡先）。件数はまだ済んでいない数。 */
  function listsPart() {
    const w = node(html`<div class="sc-ops-part sc-lists"></div>`), n = (k) => L().list(k).length;
    const row = (to, k, ico, title, c) => F().row({ lead: F().ped(k, 40, ico), title, go: () => S().toFace(to), attrs: { to }, end: nChev(c) });
    const want = L().list("gifts").filter((g) => g.direction === "idea").length + L().list("people").filter((p) => !p.deathDate).reduce((c, p) => c + (p.wishes || []).filter((x) => x && x.text && !x.done).length, 0);
    const went = wentDays(), open = L().list("spots").filter((x) => !went(x)), takes = open.filter(isTake).length;
    w.append(listOf([row("spots", "meet", "map-pin", SPOTS, open.length - takes), row("takeout", "meet", "snack", TAKE, takes), row("ideas", "gift", "gift", "贈り物", want),
      ...listNames().map((name) => S().withMenu(F().row({ lead: F().ped("misc", 40, KN.screens.todo.artOf(name) ? name : "list"), title: name, go: () => S().openList(name), attrs: { list: name }, end: nChev(itemsOf(name).filter((x) => !x.doneOn).length) }), () => KN.socialMenus.listName(name)))]));
    /* わが家のこと（相談・決めたこと・連絡先）は、記録がある物だけ出す（無ければ段ごと出さない。記録は消さない）。 */
    const kept = [["agenda", "letter", "thought", "相談したいこと", "agenda"], ["decided", "letter", "seal", "決めたこと", "decisions"], ["info", "misc", "lock", "連絡先と置き場所", "info"]].filter((r) => n(r[4]));
    if (kept.length) {
      const home = S().partOf("sc-lists-home", "わが家のこと");
      home.append(listOf(kept.map(([to, k, ico, title, shelf]) => row(to, k, ico, title, n(shelf)))));
      w.append(home);
    }
    return w;
  }
  /** 済み（丸）・戻す。どちらも「元に戻す」つき。 */
  function doneTo(x, on) {
    const was = x.doneOn || null;
    L().update("lists", x.id, { doneOn: on ? KN.util.todayKey() : null });
    KN.ui.toast(on ? "完了にしました" : "未完了に戻しました", { action: { label: "元に戻す", onClick: () => L().update("lists", x.id, { doneOn: was }) } });
  }
  function itemRow(x, lead) {
    const far = farOf(x);
    const li = F().row({ lead: lead ? F().itemLead(x) : null, title: x.text, sub: [far != null && kmText(far), x.memo].filter(Boolean).join("・") || undefined, end: false, go: () => listSheet(x.id), attrs: { id: x.id } });
    S().withMenu(KN.keep.copy(li, x), (el) => KN.socialMenus.listItem(x, el));
    if (!x.doneOn) return F().dot(li, x.text, () => doneTo(x, true));
    const b = node(html`<button type="button" class="check" role="checkbox" aria-checked="true" aria-label="${x.text}を未完了に戻す">${icon("check")}</button>`);
    b.addEventListener("click", () => { KN.motion.fire("uncheck"); doneTo(x, false); });
    li.append(b);
    return li;
  }
  /** 一つのリスト：まだのもの（足した順。手土産は現在地から近い順に、距離の見出しで）と、畳んだ「済み」（新しい順）。 */
  function listPart(name) {
    const xs = itemsOf(name);
    if (!xs.length) return null;
    const w = box(node(html`<div class="sc-ops-part sc-list"></div>`)), open = xs.filter((x) => !x.doneOn), done = xs.filter((x) => x.doneOn);
    const lead = xs.some(F().hasLead), row = (x) => itemRow(x, lead);   // 一件も当たらないリストは、丸を並べず左を空けたまま
    if (byNear(name) && open.length) {
      const now = hereNow(), some = open.filter((x) => x.geo);
      if (some.length) { w.append(nearBtn()); if (!now) { locateQuietly(); w.append(listOf(some.map(row))); } }
      byHead(w, now ? open.sort((a, b) => (farOf(a) || 0) - (farOf(b) || 0)) : open.filter((x) => !x.geo), bandOf, [...BANDS.map((b) => b[1]), NOWHERE].map((n) => [n, n]), row);
      const h = w.querySelector(`[aria-label="${NOWHERE}"] .sc-h`), ask = node(html`<button type="button" class="sc-h-link js-ask-geo">AI に聞く${icon("chevron")}</button>`);
      KN.keep.row(ask, name).addEventListener("click", () => askGeo(name));
      if (h) h.append(ask);
    }
    else if (open.length) w.append(listOf(open.map(row)));
    if (done.length) {
      const d = box(node(html`<details class="set-more sc-more sc-pad sc-went"><summary>完了済み</summary></details>`));
      d.append(listOf(done.sort((a, b) => String(b.doneOn).localeCompare(String(a.doneOn))).map(row)));
      w.append(d);
    }
    return w;
  }
  /** 一件の紙。name が無い（リストの一覧の＋）ときだけ、どのリストかを選ぶ・新しい名前を打つ。
      行きたい所・テイクアウトを選ぶと、書いた字を持ってその紙へ。 */
  function listSheet(id, name, preset, also) {
    const d = (id && L().get("lists", id)) || { ...(preset || {}) }, pick = !id && !name, names = listNames();
    const own = [[SPOTS, (v) => spotSheet(null, { name: v })], [TAKE, (v) => spotSheet(null, { name: v, kind: "takeout" })]];
    let h = null;
    const f = (k, label, v, more) => html`<label class="field"><span class="field-label">${label}</span>${KN.ui.line("", v, "next", `data-k="${k}" ${more || ""}`)}</label>`;
    const body = node(html`<div class="sc-form">${pick ? html`<div class="field is-wrap"><span class="field-label">リスト</span><div class="js-lists"></div></div>${f("list", html`新しい<wbr>リスト`, "")}` : ""}
      <div class="sc-see" data-see>${f("text", "内容", d.text, id ? "" : "data-stay")}<p class="sc-hint sc-added" hidden></p></div>${f("memo", "メモ", d.memo)}<div class="field is-wrap"><span class="field-label">写真</span><span class="js-dot"></span></div></div>`);
    const $ = (k) => body.querySelector(`[data-k="${k}"]`);
    /* 店の位置は、持っている一件だけ（直す・消す）。 */
    if (d.geo) $("memo").closest(".field").after(node(html`<label class="field"><span class="field-label">位置</span><input class="input" data-k="geo" value="${d.geo.lat},${d.geo.lon}" autocomplete="off" enterkeyhint="done"></label>`));
    /* 何行も貼ったら「、」でつないで見せ、そのまま足せば一行ずつ一件に（一行の欄は改行を持てない）。 */
    let many = { t: null, xs: [] };
    if (!id) $("text").addEventListener("paste", (e) => {
      const xs = ((e.clipboardData && e.clipboardData.getData("text/plain")) || "").split("\n").map((x) => x.trim()).filter(Boolean);
      if (xs.length < 2) return;
      e.preventDefault();
      many = { t: xs.join("、"), xs };
      KN.util.putText($("text"), many.t, null, () => $("text").dispatchEvent(new Event("input", { bubbles: true })));
    });
    let shots = KN.socialSetup.picsField(d);
    body.querySelector(".js-dot").replaceWith(shots.el);
    /* まだ書いている途中の写真は、書けしだいこの記録へ（その前に「元に戻す」なら入れない）。 */
    const after = (now) => { const one = shots; one.settle(now.id); return one.cancel; };
    /* 続けて：欄を空け、写真の欄を新しくして、足した字を下に並べる（リストとカーソルはそのまま）。 */
    const added = [], stay = (xs) => {
      added.push(...xs.map((x) => x.text));
      const p = body.querySelector(".sc-added"), next = KN.socialSetup.picsField({});
      p.hidden = false; p.textContent = added.slice(-6).join("・");
      shots.el.replaceWith(next.el); shots = next;
      for (const k of ["text", "memo"]) { $(k).value = ""; $(k).dispatchEvent(new Event("input", { bubbles: true })); }
      $("text").focus();
      h.see($("text"));
    };
    /* 札は最近使った六つまで（残りは「すべて見る」）。新しい名前の欄は、頼まれたときと、まだ一つも無いとき。 */
    let fresh = !names.length;
    const latest = (n) => itemsOf(n).reduce((m, x) => (x.createdAt > m ? x.createdAt : m), ""), top = pick && [...names].sort((a, b) => latest(b).localeCompare(latest(a))).slice(0, 6).concat(own.map((x) => x[0]));
    const paint = () => {
      $("list").closest(".field").hidden = !fresh;
      S().fewChips(body.querySelector(".js-lists"), [...names, ...own.map((x) => x[0])].map((n) => ({ id: n, label: n })), top, { get: () => (fresh ? null : $("list").value.trim()), add: fresh ? null : ["新しいリスト", () => { fresh = true; $("list").value = ""; paint(); $("list").focus(); }], set: (k) => {
        const go = own.find((x) => x[0] === k);
        if (go) { const v = $("text").value.trim(); h.close(); S().carrying(also, () => go[1](v)); return; }
        const was = fresh;
        fresh = false; $("list").value = k || ""; $("list").closest(".field").hidden = true;
        if (k) $("text").focus();
        if (was) setTimeout(paint, 0);   // 「＋新しいリスト」を戻す
      } });
    };
    if (pick) paint();
    h = S().formSheet({ kind: "lists", id, also, title: id ? d.text : name || "リスト", body, first: d.text || pick ? null : $("text"), watch: () => String(shots.turn()), after, stay, draft: () => ({ list: name }),
      read: () => {
        const list = pick ? $("list").value.trim() : d.list || name, text = $("text").value.trim();
        if (!list) { $("list").focus(); return null; }
        if (!text) { $("text").focus(); return null; }
        const spot = d.geo ? $("geo").value.trim() : "", geo = geoOf(spot);
        if (spot && !geo) { $("geo").focus(); return null; }
        const rec = { text, memo: $("memo").value.trim(), ...(d.geo ? { geo } : {}), ...(shots.turn() ? shots.rec() : {}) };
        return id ? rec : text === many.t && !rec.memo && !shots.turn() ? many.xs.map((x) => ({ list, text: x })) : { list, ...rec };
      } });
    return h;
  }
  /** リストの名前を直す・リストを消す（どの行も印だけ。元に戻すつき）。moved(新しい名前か null)。 */
  function listNameSheet(name, moved) {
    const body = node(html`<div class="sc-form"><label class="field"><span class="field-label">リストの<wbr>名前</span>
      <input class="input js-name" value="${name}" autocomplete="off" enterkeyhint="done"></label></div>`);
    const nm = body.querySelector(".js-name"), ids = itemsOf(name).map((x) => x.id);
    const foot = S().okFoot();
    let h = null;
    const menu = KN.ui.delMenu(() => { ids.forEach((id) => L().remove("lists", id)); moved(null); return () => ids.forEach((id) => L().restore("lists", id)); }, { sheet: () => h });
    h = KN.ui.sheet({ title: name, content: body, footer: foot, guard: true, edit: true, menu });
    const rename = (to) => { moved(to); ids.forEach((id) => L().update("lists", id, { list: to })); };
    const submit = () => {
      const to = nm.value.trim();
      if (!to || to === SPOTS || to === TAKE) { nm.focus(); return; }
      h.close();
      if (to === name) return;
      rename(to);
      KN.motion.fire("save");
      KN.ui.toast("保存しました", { action: { label: "元に戻す", onClick: () => rename(name) } });
    };
    nm.addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); submit(); } });
    foot.querySelector(".js-ok").addEventListener("click", submit);
    return h;
  }

  /** リストの中の頁（id は 行きたい所・相談したいこと・決めたこと・連絡先と置き場所）。空なら null。 */
  function face(id) {
    const part = ({ agenda: agendaPart, decided: decidedPart, info: infoPart, spots: () => spotsPart(false), takeout: () => spotsPart(true) }[id] || (() => null))();
    if (!part) return null;
    const wrap = node(html`<div class="sc-ops" data-tab="${id}"></div>`);
    wrap.append(part);
    return wrap;
  }

  KN.socialOps = { agendaSheet, decideSheet, linked, linksOf, planFrom, wentDays, annivSheet, weddingSheet, annivPart, infoSheet, INFO_KINDS, SPOT_KINDS, spotSheet, SPOTS, TAKE, listNames, byNear, geoOf, askGeo, listsPart, listPart, listSheet, listNameSheet, nextMd, anniversaries, face };
})();
