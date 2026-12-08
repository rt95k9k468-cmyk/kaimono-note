/* =========================================================
   くらしノート — social の「子ども」の面（docs/social/PLAN.md §2.6・docs/social/screen.md「子ども（Phase 6）」）
   計算（節目と準備開始日・将来）は画面なしで引けるように分け、記録に書かない（写さず毎回引く）。
   日はみな 'YYYY-MM-DD'（UTC の暦で数える。js/social.js と同じ）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node } = KN.util;
  const V = () => KN.social;
  const L = () => KN.store.social;
  const S = () => KN.screens.social;
  const pad = (n) => String(n).padStart(2, "0");
  const keyOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const hasRole = (p, r) => Array.isArray(p.roles) && p.roles.includes(r);
  const ok = (key) => /^\d{4}-\d{2}-\d{2}$/.test(String(key || ""));

  /* ---------------- 計算 ---------------- */

  /** 子ども：役に child を持つ、亡くなっていない人（ふりがな→名前の順）。 */
  function kidsOf(people) {
    return (people || []).filter((p) => p && !p.deletedAt && !p.deathDate && hasRole(p, "child"))
      .sort((a, b) => String(a.kana || a.displayName || "").localeCompare(String(b.kana || b.displayName || ""), "ja"));
  }

  /** 節目と準備開始日。{ date, kind: 'mark'|'prep', label, of?, approx? } の日の順（今日より前は出さない）。
      節目：次の誕生日・初誕生・七五三（満か数えは childInfo.shichigosanBasis。既定は満）・入園（年少）・小中高の入学と卒業・成人。
      準備（due は節目の日。始まっていても節目の前なら出す）：初誕生の段取り（60日前）・七五三の写真館（180日前）・入園の申込（前の年の10月）・ランドセル（年中の5月）・
      就学前の手続き（年長の10月）・成人のお祝い（30日前）。卒業は月だけ（approx）。 */
  function plan(child, today) {
    const b = child && child.birthDate;
    if (!ok(b) || !ok(today)) return [];
    const U = V(), out = [];
    const mark = (date, label, approx) => out.push({ date, kind: "mark", label, approx: !!approx });
    const prep = (date, label, of, due) => out.push({ date, kind: "prep", label, of, due });
    const age = U.ageOn(b, today);
    /* 次の誕生日（今日が誕生日なら今日）。 */
    for (let y = +today.slice(0, 4); y <= +today.slice(0, 4) + 1; y++) {
      const d = sameDay(b, y);
      if (d >= today && d > b) { mark(d, `誕生日（${U.ageOn(b, d)}歳）`); break; }
    }
    if (age === 0) {
      const d = sameDay(b, +b.slice(0, 4) + 1);
      prep(U.addDays(d, -60), "初誕生の段取り", "初誕生（1歳）", d);
    }
    const basis = child.childInfo && child.childInfo.shichigosanBasis === "kazoe" ? "kazoe" : "man";
    for (const x of U.shichigosan(b, child.sex, basis)) {
      mark(x.date, `七五三（${x.age}歳）`);
      prep(x.bookFrom, "七五三の写真館・衣装", `七五三（${x.age}歳）`, x.date);
    }
    const e = U.entryYear(b);
    const enrolled = !!(child.childInfo && child.childInfo.enrolled);
    mark(keyOf(e - 3, 4, 1), enrolled ? "年少" : "入園（年少）");
    if (!enrolled) prep(keyOf(e - 4, 10, 1), "入園の申込", "入園（年少）", keyOf(e - 3, 4, 1));
    prep(keyOf(e - 2, 5, 1), "ランドセル選び", "小学入学", keyOf(e, 4, 1));
    prep(keyOf(e - 1, 10, 1), "就学前の手続き", "小学入学", keyOf(e, 4, 1));
    mark(keyOf(e, 4, 1), "小学入学");
    mark(keyOf(e + 6, 3, 31), "小学卒業", true);
    mark(keyOf(e + 6, 4, 1), "中学入学");
    mark(keyOf(e + 9, 3, 31), "中学卒業", true);
    mark(keyOf(e + 9, 4, 1), "高校入学");
    mark(keyOf(e + 12, 3, 31), "高校卒業", true);
    const adult = sameDay(b, +b.slice(0, 4) + 18);
    mark(adult, "成人（18歳）");
    prep(U.addDays(adult, -30), "成人のお祝い", "成人（18歳）", adult);
    /* 誕生日の行は次の一つだけ（上で入れた）。1歳の誕生日は初誕生と呼ぶ。 */
    return out.filter((x) => (x.kind === "prep" ? x.due : x.date) >= today)
      .map((x) => (x.kind === "mark" && /^誕生日（1歳）$/.test(x.label) ? { ...x, label: "初誕生（1歳）" } : x))
      .sort((a, c) => a.date.localeCompare(c.date) || (a.kind === c.kind ? 0 : a.kind === "prep" ? -1 : 1));
  }
  /* 生まれた月日の y 年の日（2/29 生まれは平年なら 3/1。js/social.js の sameDayIn と同じ）。 */
  function sameDay(birth, y) {
    const m = +birth.slice(5, 7), d = +birth.slice(8, 10);
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    return m === 2 && d === 29 && !leap ? keyOf(y, 3, 1) : keyOf(y, m, d);
  }

  /** 次の節目（誕生日を除く。初誕生は入る）。無ければ null。 */
  const nextMark = (rows) => rows.find((x) => x.kind === "mark" && !/^誕生日/.test(x.label)) || null;

  /* ---------------- ことばの記録（棚 words。PLAN.md §4 WordLog） ---------------- */

  const WORD_KINDS = [
    { id: "firstWord", label: "はじめて" }, { id: "word", label: "ことば" }, { id: "twoWord", label: "二語文" },
    { id: "mistake", label: "言い間違い" }, { id: "book", label: "絵本" }, { id: "other", label: "ほか" },
  ];
  const kindLabel = (id) => (WORD_KINDS.find((k) => k.id === id) || WORD_KINDS[WORD_KINDS.length - 1]).label;
  /* 語彙に数える種類（はじめて・ことば）。同じ字は一つ（ひらがな・カタカナ・全角半角の違いは同じに読む）。 */
  const VOCAB = ["firstWord", "word"];
  const norm = (t) => String(t || "").normalize("NFKC").trim().replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

  /** その子のことば。日の新しい順（同じ日は作った順の新しい順）。 */
  function wordsOf(list, childId) {
    return (list || []).filter((w) => w && !w.deletedAt && w.childId === childId && ok(w.date))
      .sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  }

  /** 語彙数の推移：最初の記録の月から today の月まで、月ごとの { ym, n（その月末までの語彙の数）, added（その月に増えた数） }。 */
  function vocab(list, today) {
    const first = new Map();
    for (const w of [...(list || [])].sort((a, b) => a.date.localeCompare(b.date))) {
      if (!VOCAB.includes(w.kind)) continue;
      const k = norm(w.text);
      if (k && !first.has(k)) first.set(k, w.date.slice(0, 7));
    }
    if (!first.size) return [];
    const added = new Map();
    for (const ym of first.values()) added.set(ym, (added.get(ym) || 0) + 1);
    const out = [], end = String(today || "").slice(0, 7);
    let ym = [...added.keys()].sort()[0], n = 0;
    while (ym <= end || (out.length === 0 && ym)) {
      const a = added.get(ym) || 0;
      n += a;
      out.push({ ym, n, added: a });
      const y = +ym.slice(0, 4), m = +ym.slice(5);
      ym = m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
      if (out.length > 240) break;
    }
    return out;
  }

  /* ---------------- 画面 ---------------- */

  /* いま見ている子（記録ではない。読み直すと最初の子）。 */
  let kidId = null;

  const whenText = (x) => (x.approx ? `${+x.date.slice(0, 4)}年${+x.date.slice(5, 7)}月` : KN.util.formatDay(x.date));
  const yearText = (x) => `${+x.date.slice(0, 4)}年${x.approx || x.date.slice(5) !== "04-01" ? `${+x.date.slice(5, 7)}月` : "春"}`;

  /** 子どもの面。子がいなければ空の絵と「子どもを入れる」。 */
  function face() {
    const kids = kidsOf(L().list("people"));
    if (!kids.length) {
      const e = S().emptyOf("kids");
      const b = node(html`<button type="button" class="btn btn-primary sc-start js-add-kid">子どもを入れる</button>`);
      b.addEventListener("click", () => addKid());
      e.append(b);
      return e;
    }
    if (!kids.some((k) => k.id === kidId)) kidId = kids[0].id;
    const wrap = node(html`<div class="sc-kids"><div class="sc-lens js-kid"></div><div class="js-kid-body"></div></div>`);
    const pick = wrap.querySelector(".js-kid"), body = wrap.querySelector(".js-kid-body");
    pick.hidden = kids.length < 2;
    const paint = () => body.replaceChildren(...kidParts(kids.find((k) => k.id === kidId)));
    const paintPick = () => KN.ui.chipRow(pick, kids.map((k) => ({ id: k.id, label: k.displayName || "名前なし" })), {
      activeId: kidId,
      onPick: (id) => {
        if (id === kidId) return;
        kidId = id;
        KN.motion.fire("select");
        paintPick();
        paint();
      },
    });
    if (!pick.hidden) paintPick();
    paint();
    return wrap;
  }

  function addKid() {
    const self = L().list("people").find((p) => hasRole(p, "self"));
    S().personSheet(null, { roles: ["child"], ...(self && self.householdId ? { householdId: self.householdId } : {}) });
  }

  /** 一人ぶん：カード（年齢・クラス・次の節目）→ 節目と準備（2年）→ 将来。 */
  function kidParts(k) {
    const today = KN.util.todayKey(), U = V();
    const rows = plan(k, today), next = nextMark(rows);
    const facts = [U.ageText(k, today), U.schoolText(k, today)].filter(Boolean).join("・");
    const card = node(html`
      <section class="sc-part sc-kid" data-id="${k.id}" aria-label="${k.displayName || "子ども"}">
        <button type="button" class="card sc-kid-card js-open">
          <span class="sc-kid-name">${k.displayName || "名前なし"}</span>
          ${facts ? html`<span class="sc-kid-facts">${facts}</span>` : ""}
          ${next ? html`<span class="sc-kid-next">次：${next.label}・${whenText(next)}</span>` : ""}
        </button>
      </section>
    `);
    card.querySelector(".js-open").addEventListener("click", () => S().personSheet(k.id));
    if (!ok(k.birthDate)) {
      const b = node(html`<button type="button" class="btn btn-soft sc-start js-birth">誕生日を入れる</button>`);
      b.addEventListener("click", () => S().personSheet(k.id));
      card.append(b);
      return [card];
    }
    const end = U.addDays(today, 730);
    const near = rows.filter((x) => x.date <= end), far = rows.filter((x) => x.date > end && x.kind === "mark");
    const parts = [card];
    if (near.length) {
      const sec = node(html`<section class="sc-part sc-kid-plan" aria-label="節目と準備"><h2 class="sc-h"><span>節目と準備</span></h2><ul class="card sc-rows"></ul></section>`);
      const ul = sec.querySelector(".sc-rows");
      for (const x of near) {
        ul.append(node(html`
          <li class="sc-row" data-kind="${x.kind}">
            <span class="sc-row-when sc-day">${whenText(x)}</span>
            <span class="sc-row-text">${x.kind === "prep" ? html`<span class="sc-mark">準備</span>` : ""}${x.label}${x.kind === "prep" ? html`<span class="sc-tag">${x.of}</span>` : ""}</span>
          </li>
        `));
      }
      parts.push(sec);
    }
    if (far.length) {
      const sec = node(html`<section class="sc-part sc-kid-far" aria-label="将来"><h2 class="sc-h"><span>将来</span></h2><ul class="card sc-rows"></ul></section>`);
      const ul = sec.querySelector(".sc-rows");
      for (const x of far) {
        ul.append(node(html`<li class="sc-row"><span class="sc-row-when sc-day">${yearText(x)}</span><span class="sc-row-text">${x.label}<span class="sc-tag">${`${U.ageOn(k.birthDate, x.date)}歳`}</span></span></li>`));
      }
      parts.push(sec);
    }
    parts.push(wordsPart(k));
    return parts;
  }

  /** ことばの段：数（語彙）・推移（月ごとの棒）・日の新しい順の一覧（10件より先は畳む）・足す。 */
  function wordsPart(k) {
    const today = KN.util.todayKey();
    const list = wordsOf(L().list("words"), k.id), trend = vocab(list, today);
    const n = trend.length ? trend[trend.length - 1].n : 0;
    const sec = node(html`
      <section class="sc-part sc-words" aria-label="ことば">
        <h2 class="sc-h"><span>ことば</span>${n ? html`<span class="sc-n">${`語彙 ${n}`}</span>` : ""}
          <button type="button" class="btn btn-soft btn-sm sc-h-btn js-add-word">${KN.util.icon("plus")}<span>足す</span></button></h2>
      </section>
    `);
    sec.querySelector(".js-add-word").addEventListener("click", () => wordSheet(k, null));
    if (trend.length > 1) {
      const max = Math.max(...trend.map((x) => x.n)) || 1;
      const box = node(html`<ul class="card sc-rows sc-vocab" aria-label="語彙数の推移"></ul>`);
      for (const x of trend.slice(-12)) {
        box.append(node(html`
          <li class="sc-row" data-ym="${x.ym}">
            <span class="sc-row-when">${`${+x.ym.slice(0, 4) === +today.slice(0, 4) ? "" : `${+x.ym.slice(0, 4)}年`}${+x.ym.slice(5)}月`}</span>
            <span class="sc-bar"><span class="sc-bar-fill" style="width:${String(Math.max(2, Math.round((x.n / max) * 100)))}%"></span></span>
            <span class="sc-bar-n">${String(x.n)}</span>
          </li>
        `));
      }
      sec.append(box);
    }
    if (!list.length) return sec;
    const row = (w) => {
      const li = node(html`
        <li class="sc-row" data-id="${w.id}" data-kind="${w.kind}">
          <button type="button" class="sc-row-hit">
            <span class="sc-row-when sc-day">${KN.util.formatDay(w.date)}</span>
            <span class="sc-row-text">${w.text}<span class="sc-tag">${kindLabel(w.kind)}</span></span>
          </button>
        </li>
      `);
      li.querySelector(".sc-row-hit").addEventListener("click", () => wordSheet(k, w));
      return li;
    };
    const ul = node(html`<ul class="card sc-rows sc-word-rows"></ul>`);
    list.slice(0, 10).forEach((w) => ul.append(row(w)));
    sec.append(ul);
    if (list.length > 10) {
      const more = node(html`<details class="set-more sc-more"><summary>${`ほか${list.length - 10}件`}</summary><ul class="card sc-rows sc-word-rows"></ul></details>`);
      list.slice(10).forEach((w) => more.querySelector("ul").append(row(w)));
      sec.append(more);
    }
    return sec;
  }

  /** ことばの紙：字・種類・日・メモ。直すときは「消す」も（元に戻す可）。 */
  function wordSheet(k, w) {
    let kind = (w && w.kind) || "word";
    const body = node(html`
      <div class="sc-form sc-word">
        <label class="field"><span class="field-label">ことば</span>
          <input class="input js-text" value="${(w && w.text) || ""}" autocomplete="off" enterkeyhint="done"></label>
        <div class="field"><span class="field-label">種類</span><div class="js-kind is-wrap"></div></div>
        <label class="field"><span class="field-label">日</span>
          <input class="input js-date" type="date" value="${(w && w.date) || KN.util.todayKey()}"></label>
        <label class="field"><span class="field-label">メモ</span>
          <input class="input js-memo" value="${(w && w.memo) || ""}" autocomplete="off" enterkeyhint="done"></label>
      </div>
    `);
    const foot = node(html`
      <div class="btn-row">
        ${w ? html`<button class="btn btn-soft js-del">消す</button>` : ""}
        <button class="btn btn-soft js-cancel grow">キャンセル</button>
        <button class="btn btn-primary js-ok grow">${w ? "保存" : "足す"}</button>
      </div>
    `);
    const kinds = body.querySelector(".js-kind"), input = body.querySelector(".js-text");
    const paintKinds = () => KN.ui.chipRow(kinds, WORD_KINDS, {
      activeId: kind,
      onPick: (id) => { kind = id; KN.motion.fire("select"); paintKinds(); },
    });
    paintKinds();
    const h = KN.ui.sheet({ title: `${k.displayName || "子ども"}のことば`, content: body, footer: foot, guard: false, as: "dialog" });
    function submit() {
      const text = input.value.trim(), date = body.querySelector(".js-date").value;
      if (!text) { input.focus(); return; }
      const rec = { childId: k.id, text, kind, date: ok(date) ? date : KN.util.todayKey(), memo: body.querySelector(".js-memo").value.trim() };
      h.close();
      KN.motion.fire("save");
      if (w) {
        const back = { text: w.text, kind: w.kind, date: w.date, memo: w.memo || "" };
        L().update("words", w.id, rec);
        KN.ui.toast("直しました", { action: { label: "元に戻す", onClick: () => L().update("words", w.id, back) } });
      } else {
        const x = L().add("words", rec);
        KN.ui.toast("ことばを足しました", { action: { label: "元に戻す", onClick: () => L().remove("words", x.id) } });
      }
    }
    input.addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); submit(); } });
    foot.querySelector(".js-ok").addEventListener("click", submit);
    foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
    const del = foot.querySelector(".js-del");
    if (del) del.addEventListener("click", () => {
      h.close();
      L().remove("words", w.id);
      KN.ui.toast("消しました", { action: { label: "元に戻す", onClick: () => L().restore("words", w.id) } });
    });
    if (!w) setTimeout(() => input.focus(), 0);
  }

  KN.socialKids = { kidsOf, plan, nextMark, face, kidParts, addKid, WORD_KINDS, wordsOf, vocab, wordSheet };
})();
