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
    return parts;
  }

  KN.socialKids = { kidsOf, plan, nextMark, face, kidParts, addKid };
})();
