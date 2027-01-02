/* social の AI の頁（docs/social/screen.md「AI」）。計算は social-ai.js。札・打ちかけ・読んだ結果は記録ではない。外の AI は呼ばない。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon } = KN.util;
  const L = () => KN.store.social;
  const S = () => KN.screens.social;
  const A = () => KN.socialAi;

  const TABS = [{ id: "brief", label: "プロンプト" }, { id: "paste", label: "回答を貼り付け" }, { id: "log", label: "履歴" }];
  const LEVELS = [{ id: "1", label: "実名" }, { id: "2", label: "呼び名" }, { id: "3", label: "続柄のみ" }];
  const COUNTS = [["add", "追加"], ["change", "変更"], ["done", "完了"], ["drop", "削除"], ["check", "要確認"], ["inbox", "メモ"]];

  /* 札・打ちかけ・読んだ結果。store を書くと面が組み直されるので、組み直しても残るよう外に置く。 */
  let tab = "brief";
  const st = { purpose: "today", level: null, inc: new Set(), params: {}, people: new Set(), houses: new Set(), constraints: "",
    frozen: "", cur: null, text: "", parsed: null, last: null };

  const today = () => KN.util.todayKey();
  const ctxOf = () => ({ ...S().ruleCtx(), today: today(), holds: L().list("holds"), trips: L().list("trips"), ai: L().list("ai", { all: true }) });
  const parseCtx = () => ({ ...S().ruleCtx(), today: today(), ...A().tablesOf(L()) });
  const when = (iso) => {
    const d = new Date(iso);
    return `${KN.util.formatDay(KN.util.dayKey(d))} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  const countText = (c) => COUNTS.filter(([k]) => c && c[k] > 0).map(([k, w]) => `${w}${c[k]}`).join("・");
  const levelOf = () => st.level || String(L().settings().privacyDefault || 2);

  function build() {
    const o = { level: +levelOf(), considerations: st.inc.has("considerations"), amounts: st.inc.has("amounts"), params: st.params, constraints: st.constraints };
    if (st.people.size) o.personIds = [...st.people];
    if (st.houses.size) o.householdIds = [...st.houses];
    return A().brief(st.purpose, ctxOf(), o);
  }

  /* ---------------- ブリーフ ---------------- */

  function briefPart() {
    const P = A().purposeOf(st.purpose);
    const sec = node(html`
      <section class="sc-part sc-ai-part" aria-label="プロンプト">
        <div class="field is-wrap"><span class="field-label">用途</span><div class="js-purpose"></div></div>
        <div class="sc-form js-params"></div>
        <div class="field is-wrap"><span class="field-label">名前の<wbr>表記</span><div class="js-level"></div></div>
        <details class="set-more sc-more">
          <summary>範囲</summary>
          <div class="sc-form">
            <div class="field is-wrap"><span class="field-label">含める<wbr>内容</span><div class="js-inc"></div></div>
            <div class="field is-wrap js-people-f"><span class="field-label">人物</span><div class="js-people"></div></div>
            <div class="field is-wrap js-houses-f"><span class="field-label">家</span><div class="js-houses"></div></div>
            <label class="field"><span class="field-label">制約</span>
              <input class="input js-cons" autocomplete="off" enterkeyhint="done"></label>
          </div>
        </details>
        <button type="button" class="btn btn-primary js-copy">コピー</button>
        <textarea class="textarea sc-ai-text js-out" readonly rows="10" aria-label="プロンプト"></textarea>
        <p class="sc-ai-note js-note"></p>
      </section>
    `);
    const $ = (q) => sec.querySelector(q);
    const out = $(".js-out");
    const paintText = () => {
      const b = st.frozen ? null : build();
      out.value = st.frozen || b.text;
      $(".js-note").textContent = [`${out.value.length}字`, b && b.trimmed ? `${b.trimmed}件を省略` : ""].filter(Boolean).join("・");
    };
    const touch = () => { st.frozen = ""; paintText(); };

    KN.ui.chipRow($(".js-purpose"), A().PURPOSES.map((p) => ({ id: p.id, label: p.label })), {
      activeId: st.purpose,
      onPick: (id) => { st.purpose = id; st.frozen = ""; KN.motion.fire("select"); const host = sec.parentNode; if (host) host.replaceChildren(briefPart()); },
    });
    const pp = $(".js-params");
    pp.hidden = !P.params.length;
    for (const k of P.params) {
      const f = node(html`<label class="field"><span class="field-label">${k}</span><input class="input" autocomplete="off" enterkeyhint="next"></label>`);
      const inp = f.querySelector("input");
      inp.value = st.params[k] || "";
      inp.addEventListener("input", () => { st.params[k] = inp.value; touch(); });
      pp.append(f);
    }
    const paintLevel = () => KN.ui.chipRow($(".js-level"), LEVELS, {
      activeId: levelOf(), onPick: (id) => { st.level = id; KN.motion.fire("select"); paintLevel(); touch(); },
    });
    paintLevel();
    S().multiChips($(".js-inc"), [{ id: "considerations", label: "気をつけること" }, { id: "amounts", label: "金額" }], st.inc, touch);
    const people = L().list("people"), houses = L().list("households");
    $(".js-people-f").hidden = !people.length;
    $(".js-houses-f").hidden = !houses.length;
    if (people.length) KN.socialWho.pick($(".js-people"), { ids: st.people, self: true, title: "人物", onChange: touch });
    if (houses.length) S().multiChips($(".js-houses"), KN.socialWho.now().homes.map(({ house: h }) => ({ id: h.id, label: h.name || "名前なし" })), st.houses, touch);
    const cons = $(".js-cons");
    cons.value = st.constraints;
    cons.addEventListener("input", () => { st.constraints = cons.value; touch(); });
    paintText();

    $(".js-copy").addEventListener("click", async () => {
      const b = build();
      const ok = await KN.util.copy(b.text, { field: out });
      if (ok) tab = "paste"; else st.frozen = b.text;
      /* 渡した往復を残す（T-番号と呼び方の表が、貼り戻しの読みに要る）。書くと面が組み直される。 */
      st.cur = A().remember(L(), b).id;
      KN.motion.fire("save");
      KN.ui.toast(ok ? "コピーしました" : "自動でコピーできませんでした。選択した文章をコピーしてください");
    });
    return sec;
  }

  /* ---------------- 貼り戻し ---------------- */

  /** 名前の選び（見つからない・複数）：受信箱へ／新しく作る／候補。 */
  function choiceRow(it, r) {
    const row = node(html`<div class="sc-ai-pick"><span class="sc-ai-who">${r.name}</span><div class="js-c"></div></div>`);
    const opts = [{ id: "inbox", label: "メモに追加" }];
    if (r.status === "missing" && !r.keep) opts.push({ id: "create", label: "新規作成" });
    for (const id of [...(r.ids || []), ...(r.near || [])]) {
      const rec = r.kind === "household" ? L().get("households", id) : L().get("people", id);
      opts.push({ id, label: (rec && (rec.displayName || rec.name)) || "名前なし" });
    }
    const paint = () => KN.ui.chipRow(row.querySelector(".js-c"), opts, {
      activeId: it.choice[r.name] || "inbox", onPick: (id) => { it.choice[r.name] = id; KN.motion.fire("select"); paint(); },
    });
    paint();
    return row;
  }

  function toggle(on, label, flip) {
    const b = node(html`<button type="button" class="sc-ai-on" aria-pressed="${String(on)}" aria-label="${label}">${icon("check")}</button>`);
    b.addEventListener("click", () => { const v = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", String(v)); KN.motion.fire("select"); flip(v); });
    return b;
  }

  function diffPart(p, clear, edit) {
    const box = node(html`<div class="sc-ai-diff"></div>`);
    if (!p.found) { box.append(node(html`<p class="sc-none">取り込める内容はありません</p>`)); return box; }
    const n = () => p.items.filter((i) => i.on).length + p.check.filter((c) => c.on).length + p.inbox.length;
    const head = node(html`<p class="sc-ai-sum"></p>`);
    const acts = node(html`<div class="btn-row"><button type="button" class="btn btn-soft js-clear grow">クリア</button><button type="button" class="btn btn-soft js-edit grow">編集</button><button type="button" class="btn btn-primary js-go grow">反映</button></div>`);
    const go = acts.querySelector(".js-go"), fresh = new Set();
    acts.querySelector(".js-clear").addEventListener("click", clear);
    acts.querySelector(".js-edit").addEventListener("click", edit);
    const sync = () => {
      head.textContent = p.again ? "反映済みの回答です" : [countText(p.counts), p.open ? "終了の印がありません" : ""].filter(Boolean).join("・") || "読み取れる行がありません";
      go.textContent = `反映（${n()}件）`;
      go.disabled = n() === 0;
    };
    box.append(head);
    if (p.items.length) {
      const ul = node(html`<ul class="card sc-rows sc-ai-rows"></ul>`);
      for (const it of p.items) {
        /* 「新しいリスト」は、そのリストの一行目にだけ。 */
        const nl = it.warn.includes("新しいリスト") && it.fields.list, warn = nl && fresh.has(nl) ? it.warn.filter((w) => w !== "新しいリスト") : it.warn;
        if (nl) fresh.add(nl);
        const li = node(html`
          <li class="sc-row sc-ai-row" data-id="${it.id}">
            <div class="sc-ai-main"><span class="sc-row-text">${it.label}${it.show.length ? html`<span class="sc-tag">${it.show.map((x, i) => html`${i ? "・" : ""}<span class="${x.includes("→") ? "" : "sc-ai-bit"}">${x}</span>`)}</span>` : ""}</span>
              ${warn.length ? html`<span class="sc-ai-warn">${warn.join("・")}</span>` : ""}
              <div class="sc-ai-picks"></div></div>
          </li>
        `);
        const picks = li.querySelector(".sc-ai-picks");
        for (const r of it.refs) if (r.status !== "ok") picks.append(choiceRow(it, r));
        const paintPicks = () => { picks.hidden = !it.on || !picks.childElementCount; li.classList.toggle("is-off", !it.on); };
        li.prepend(toggle(it.on, `${it.label}を取り込む`, (v) => { it.on = v; paintPicks(); sync(); }));
        paintPicks();
        ul.append(li);
      }
      box.append(ul);
    }
    if (p.check.length) {
      const ul = node(html`<ul class="card sc-rows sc-ai-rows" aria-label="要確認"></ul>`);
      for (const c of p.check) {
        const li = node(html`<li class="sc-row sc-ai-row"><div class="sc-ai-main"><span class="sc-row-text">要確認：${c.text}<span class="sc-tag">${c.why}</span></span></div></li>`);
        li.prepend(toggle(c.on, `${c.text}をメモに追加`, (v) => { c.on = v; li.classList.toggle("is-off", !v); sync(); }));
        li.classList.toggle("is-off", !c.on);
        ul.append(li);
      }
      box.append(ul);
    }
    if (p.inbox.length) {
      const ul = node(html`<ul class="card sc-rows sc-ai-rows" aria-label="メモに追加"></ul>`);
      for (const x of p.inbox) ul.append(node(html`<li class="sc-row sc-ai-row"><div class="sc-ai-main"><span class="sc-row-text">${x.text}</span></div></li>`));
      box.append(ul);
    }
    /* 一度きり。面が組み直されるまでの間に続けて押しても、二度は入れない（失敗したときだけ、もう一度押せる）。 */
    go.addEventListener("click", () => { if (go.disabled || p.sent) return; p.sent = true; go.disabled = true; if (!reflect(p)) { p.sent = false; sync(); } });
    box.append(acts);
    sync();
    return box;
  }

  /** 反映する。往復の記録に返答・差分・反映した行を残し、5秒の「元に戻す」。書くと面が組み直される。戻り 入ったか。 */
  function reflect(p) {
    const Lx = L(), cur = st.cur && Lx.get("ai", st.cur);
    const rec = cur && !cur.response ? cur : A().remember(Lx, { purpose: cur ? cur.purpose : "paste", text: "", ids: {}, names: {}, level: cur ? cur.level : 2 });
    /* 書くたびに面が組み直されるので、打ちかけは先に空にする（失敗なら戻す）。 */
    const text = st.text;
    st.cur = null; st.text = ""; st.parsed = null; st.last = rec.id;
    let res;
    try { res = A().apply(p, parseCtx(), Lx, rec.id); } catch (_) { st.text = text; st.parsed = p; st.last = null; KN.ui.toast("反映できませんでした"); return false; }
    const lines = [...p.items.filter((i) => i.on).map((i) => i.label), ...p.check.filter((c) => c.on).map((c) => `要確認：${c.text}`), ...p.inbox.map((x) => x.text)];
    Lx.update("ai", rec.id, { response: text, diff: res.diff, counts: res.counts, to: res.to, applied: lines, appliedAt: new Date().toISOString(), undone: false });
    KN.motion.fire("save");
    /* 行き先と件数（「贈り物に1・予定に1」）。 */
    KN.ui.toast(A().toText(res.to) || "反映しました", { action: { label: "元に戻す", onClick: () => undoRec(rec.id) } });
    return true;
  }

  /** 読む。前に反映した同じ回答（元に戻していないもの）なら、足す行を外して出す（入れたければ印を付ける）。壊れた行はもうメモにある。 */
  function read(text) {
    const p = A().parse(text, parseCtx()), key = (x) => String(x || "").replace(/\s+/g, "");
    if (!p.found || !A().history(L()).some((r) => r.diff && !r.undone && key(r.response) === key(text))) return p;
    for (const it of p.items) if (it.op === "add" && it.on) { it.on = false; it.warn = ["すでに登録されています"]; }
    for (const c of p.check) c.on = false;
    p.inbox = []; p.again = true;
    return p;
  }

  function undoRec(id) {
    const r = L().get("ai", id);
    if (!r || !r.diff || r.undone) return 0;
    const kept = A().undo(r.diff, L(), r.appliedAt);
    L().update("ai", id, { undone: true });
    KN.motion.fire("save");
    return kept;
  }

  /** 反映のあと：何がどこへ入ったか・入ったリストへの道・元に戻す。次を貼るか、戻すまで残る（入ったと分かるように）。 */
  function donePart() {
    const r = st.last && L().get("ai", st.last);
    if (!r || !r.diff || r.undone) return null;
    const F = KN.socialFace, names = {};
    for (const a of [...(r.diff.adds || []), ...(r.diff.edits || [])]) { const x = a.shelf === "lists" && L().get("lists", a.id); if (x) names[x.list] = (names[x.list] || 0) + 1; }
    const w = node(html`<div class="sc-ai-done"><p class="sc-ai-sum">反映済み：${A().toText(r.to) || countText(r.counts)}</p></div>`), ks = Object.keys(names);
    if (ks.length) {
      const ul = node(html`<ul class="card sc-rows"></ul>`);
      for (const k of ks) ul.append(F.row({ lead: F.ped("misc", 40, "list"), title: k, end: `${names[k]}件`, go: () => S().openList(k), attrs: { list: k } }));
      w.append(ul);
    }
    const b = node(html`<button type="button" class="btn btn-soft js-undo">元に戻す</button>`);
    b.addEventListener("click", () => { st.last = null; undoRec(r.id); });
    w.append(b);
    return w;
  }

  /** 貼る面。読めたら貼った字はしまい、読んだ差分と「反映」だけを出す（「編集」で字へ戻る）。 */
  function pastePart() {
    const sec = node(html`
      <section class="sc-part sc-ai-part" aria-label="回答を貼り付け">
        <div class="js-diff"></div>
        <textarea class="textarea is-ruled sc-ai-in grow-field js-in" rows="6" autocomplete="off" aria-label="AI の回答"></textarea>
        <div class="btn-row js-acts">
          <button type="button" class="btn btn-soft js-clear grow">クリア</button>
          <button type="button" class="btn btn-primary js-read grow">読み取る</button>
        </div>
      </section>
    `);
    const $ = (q) => sec.querySelector(q);
    const inp = $(".js-in"), diff = $(".js-diff"), acts = $(".js-acts");
    inp.value = st.text;
    const paint = () => {
      const p = st.parsed, got = !!(p && p.found), done = p || st.text ? null : donePart();
      inp.hidden = acts.hidden = got;
      diff.replaceChildren(...(p ? [diffPart(p, clear, edit)] : done ? [done] : []));
      diff.hidden = !diff.childElementCount;
    };
    const clear = () => { inp.value = ""; st.text = ""; st.parsed = null; paint(); };
    const edit = () => { st.parsed = null; paint(); inp.focus({ preventScroll: true }); };
    const show = () => { st.parsed = read(st.text); paint(); if (st.parsed.found) KN.app.scrollerOf(document.getElementById("screen-social")).scrollTop = 0; };
    inp.addEventListener("input", () => { st.text = inp.value; st.last = null; if (!diff.hidden) { st.parsed = null; paint(); } });
    /* 【取り込み】を貼ったら、読むまで済ませる（「読む」を押す手を省く）。 */
    inp.addEventListener("paste", () => setTimeout(() => {
      if (!inp.value.includes("【取り込み】")) return;
      st.text = inp.value; st.last = null; show();
    }, 0));
    $(".js-acts .js-clear").addEventListener("click", clear);
    $(".js-read").addEventListener("click", () => { st.text = inp.value; KN.motion.fire("select"); show(); });
    paint();
    return sec;
  }

  /* ---------------- 履歴 ---------------- */

  const purposeLabel = (r) => (r.purpose === "paste" ? "回答を貼り付け" : A().purposeOf(r.purpose).label);

  function recSheet(id) {
    const r = L().get("ai", id);
    if (!r) return;
    const body = node(html`<div class="sc-form sc-ai-rec"></div>`);
    body.append(node(html`<p class="sc-say">${when(r.createdAt)}${r.undone ? "・取り消し済み" : ""}</p>`));
    if (r.applied && r.applied.length) {
      const ul = node(html`<ul class="rows"></ul>`);
      for (const x of r.applied) ul.append(node(html`<li class="row"><span class="row-main">${x}</span></li>`));
      body.append(ul);
    }
    const area = (label, text, copyLabel) => {
      const d = node(html`<details class="set-more sc-more"><summary>${label}</summary><textarea class="textarea sc-ai-text" readonly rows="8"></textarea>
        <button type="button" class="btn btn-soft js-cp">${copyLabel}</button></details>`);
      const ta = d.querySelector("textarea");
      ta.value = text;
      d.querySelector(".js-cp").addEventListener("click", async () => { const ok = await KN.util.copy(text, { field: ta }); KN.ui.toast(ok ? "コピーしました" : "自動でコピーできませんでした。選択した文章をコピーしてください"); });
      return d;
    };
    if (r.brief) body.append(area("送ったプロンプト", r.brief, "コピー"));
    if (r.response) body.append(area("貼り付けた回答", r.response, "コピー"));
    const last = A().history(L()).find((x) => x.diff && !x.undone);
    if (last && last.id === r.id) {
      const b = node(html`<button type="button" class="btn btn-soft js-undo">元に戻す</button>`);
      b.addEventListener("click", () => { const kept = undoRec(r.id); h.close(); KN.ui.toast(kept ? `元に戻しました。あとから編集した${kept}件は残しました` : "元に戻しました"); });
      body.append(b);
    }
    const h = KN.ui.sheet({ title: purposeLabel(r), content: body });
  }

  function logPart() {
    const list = A().history(L());
    if (!list.length) return S().emptyOf("ai");
    const F = KN.socialFace, sec = node(html`<section class="sc-part" aria-label="履歴"><ul class="card sc-rows"></ul></section>`);
    let prev = "";
    for (const r of list) {
      const day = KN.util.dayKey(new Date(r.createdAt));
      sec.firstChild.append(F.row({ lead: day === prev ? null : F.dblock(day, today()), title: purposeLabel(r), attrs: { id: r.id }, go: () => recSheet(r.id),
        sub: r.undone ? "取り消し済み" : (r.to ? A().toText(r.to, "") : countText(r.counts)), end: when(r.createdAt).split(" ").pop() }));
      prev = day;
    }
    return sec;
  }

  function face() {
    const wrap = node(html`<div class="sc-ai"><div class="sc-lens js-tab"></div><div class="js-main"></div></div>`);
    const main = wrap.querySelector(".js-main");
    const paint = () => {
      KN.ui.chipRow(wrap.querySelector(".js-tab"), TABS, { activeId: tab, onPick: (id) => { tab = id; KN.motion.fire("select"); paint(); } });
      main.replaceChildren(tab === "brief" ? briefPart() : tab === "paste" ? pastePart() : logPart());
    };
    paint();
    return wrap;
  }

  /** ほかの口（ひとことの紙）に貼られた【取り込み】を持って「返事を貼る」を開き、読んだ差分まで出す。 */
  function openPaste(text) {
    tab = "paste"; st.text = String(text || ""); st.last = null; st.parsed = st.text ? read(st.text) : null;
    KN.motion.fire("select");
    if (S().face() === "ai") S().render(); else S().toFace("ai");
  }

  KN.socialAiUi = { face, undoRec, openPaste };
})();
