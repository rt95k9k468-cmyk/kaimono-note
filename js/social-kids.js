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

  /* ---------------- 時期カード（今の時期の行事・準備・手続き。知識カード＝提案から引く。写さない） ---------------- */

  /* 子に結びつかない（家向けの）カードのうち、子どもに関わるもの。節句は性別で絞る（性別が無ければどちらも）。 */
  const HOUSE_CARDS = ["annual.hoikusho", "annual.hinamatsuri", "annual.tango", "once.kodomo-nisa"];
  const SEKKU_SEX = { "annual.hinamatsuri": "female", "annual.tango": "male" };

  /** その子の時期カード：提案（suggestionsOf の開いているもの）から、その子の子どものカードと、家向けの子ども関連。
      cards は知識カードの一覧（分類の引きに使う）。 */
  function timely(list, k, cards) {
    const by = new Map((cards || []).map((c) => [c.id, c]));
    return (list || []).filter((x) => {
      const c = x && x.cardId && by.get(x.cardId);
      if (!c || x.hidden) return false;
      if (x.personId) return x.personId === k.id && c.category === "子ども";
      if (x.householdId && k.householdId && x.householdId !== k.householdId) return false;
      if (!HOUSE_CARDS.includes(c.id)) return false;
      return !SEKKU_SEX[c.id] || !k.sex || k.sex === SEKKU_SEX[c.id];
    });
  }

  /* ---------------- 行事の段取り（「◯日前に何を・持ち主」。型は PLAN.md §4 Playbook。固定の見本で、記録に写さない） ---------------- */

  const OWNER = { self: "自分", spouse: "妻", both: "二人" };
  const PLAYBOOKS = [
    { id: "birthday", name: "誕生日会", steps: [
      [-30, "日と場所を決め、呼ぶ人に声をかける", "both"], [-21, "ケーキ・料理・飾りを決める", "both"],
      [-14, "贈り物とほしい物リストを確かめる", "self"], [-7, "ケーキの予約・買い出し", "spouse"],
      [-1, "飾りつけと写真の用意", "both"], [0, "当日：写真を撮る・いただいた物を記録する", "both"], [3, "お礼を送る", "self"]] },
    { id: "shichigosan", name: "七五三", basis: true, steps: [
      [-180, "写真館の予約・衣装を決める", "spouse"], [-120, "参拝先と日取りを決める", "both"],
      [-90, "祖父母に日取りを知らせる", "self"], [-60, "食事会の予約", "self"], [-30, "草履・髪飾りなど小物と髪型", "spouse"],
      [-7, "衣装・持ち物の確認", "both"], [0, "当日：参拝と写真", "both"], [7, "お礼・お返しの確認", "self"]] },
    { id: "enter", name: "入園", steps: [
      [-90, "入園までの書類と提出日を確かめる", "both"], [-60, "制服・持ち物をそろえる", "spouse"],
      [-30, "名前つけ", "spouse"], [-14, "通園の道と時間を試す", "self"], [0, "入園式", "both"], [7, "いただいたお祝いのお礼", "self"]] },
    { id: "school", name: "入学", steps: [
      [-150, "ランドセルを決める", "both"], [-90, "学用品を確かめる", "spouse"], [-60, "入学祝いの確認と、お礼の準備", "self"],
      [-30, "名前つけ", "spouse"], [-14, "通学路を歩く", "self"], [0, "入学式", "both"], [7, "お礼を送る", "self"]] },
    { id: "sekku", name: "初節句", steps: [
      [-30, "飾りを出す・用意する", "both"], [-21, "祖父母に知らせる・贈り物を確かめる", "self"],
      [-7, "料理と食事会の用意", "spouse"], [0, "当日：お祝いと写真", "both"], [7, "飾りをしまう・お礼", "both"]] },
  ];

  /** 段取りの本番の日：{ date, label }（無ければ null）。基準は plan() の節目（今日以後）。七五三は basis（man|kazoe）で。 */
  function playEvent(id, k, rows, today, basis) {
    const U = V(), mark = (re) => (rows || []).find((x) => x.kind === "mark" && re.test(x.label));
    if (id === "birthday") { const m = mark(/^(誕生日|初誕生)/); return m && { date: m.date, label: m.label }; }
    if (id === "enter") { const m = mark(/^入園/); return m && { date: m.date, label: m.label }; }
    if (id === "school") { const m = mark(/^小学入学/); return m && { date: m.date, label: m.label }; }
    if (id === "shichigosan") {
      const x = U.shichigosan(k.birthDate, k.sex, basis === "kazoe" ? "kazoe" : "man").find((y) => y.date >= today);
      return x && { date: x.date, label: `七五三（${x.age}歳）` };
    }
    if (id === "sekku") {
      const sexes = k.sex === "female" ? [[3, 3, "ひな祭り"]] : k.sex === "male" ? [[5, 5, "端午の節句"]] : [[3, 3, "ひな祭り"], [5, 5, "端午の節句"]];
      const y = +today.slice(0, 4), c = [];
      for (const [m, d, name] of sexes) for (const yy of [y, y + 1]) if (keyOf(yy, m, d) >= today) c.push({ date: keyOf(yy, m, d), name });
      c.sort((a, b) => a.date.localeCompare(b.date));
      const e = c[0];
      return e && { date: e.date, label: U.ageOn(k.birthDate, e.date) === 0 ? `初節句（${e.name}）` : e.name };
    }
    return null;
  }
  /** 段取りの一覧：日つき（本番の日 + 日数）の { date, text, owner }。 */
  function playSteps(pb, eventDate) {
    return pb.steps.map(([n, text, owner]) => ({ date: V().addDays(eventDate, n), text, owner })).sort((a, b) => a.date.localeCompare(b.date));
  }

  /* ---------------- まわりの人（先生・友だち・その保護者。人の欄 circles に子ごとの一件。新しい棚は作らない） ----------------
     circles の一件：{ childId, kind: teacher|friend|guardian, cls（クラス・組の名）, of（保護者のとき、どの友だちの人の id）, until（前のクラスになった日） }。
     先生・友だちには役 teacher・friend も付ける（人と家の面で探せる）。保護者は役なし。子（child）にはしない＝子の一覧に混ざらない。 */
  const CIRCLE_KINDS = [{ id: "teacher", label: "先生" }, { id: "friend", label: "友だち" }, { id: "guardian", label: "保護者" }];
  const circleKind = (id) => (CIRCLE_KINDS.find((c) => c.id === id) || CIRCLE_KINDS[1]).label;
  const circleOne = (p, kidId) => (Array.isArray(p && p.circles) ? p.circles : []).find((c) => c && c.childId === kidId) || null;

  /** その子のまわりの人：{ now, past }（それぞれ { p, c } の並び。先生→友だち→保護者、ふりがな→名前の順）。 */
  function circleOf(people, kidId) {
    const rank = { teacher: 0, friend: 1, guardian: 2 };
    const all = (people || []).filter((p) => p && !p.deletedAt).map((p) => ({ p, c: circleOne(p, kidId) })).filter((x) => x.c)
      .sort((a, b) => (rank[a.c.kind] ?? 3) - (rank[b.c.kind] ?? 3)
        || String(a.p.kana || a.p.displayName || "").localeCompare(String(b.p.kana || b.p.displayName || ""), "ja"));
    return { now: all.filter((x) => !x.c.until), past: all.filter((x) => x.c.until) };
  }
  /** クラス替え：いまの先生を前のクラスに（友だち・保護者はそのまま）。{ id, circles }の並び（書き換える circles は新しい配列）。 */
  function classChange(people, kidId, today) {
    return circleOf(people, kidId).now.filter((x) => x.c.kind === "teacher").map(({ p }) => ({
      id: p.id, was: p.circles, circles: p.circles.map((c) => (c && c.childId === kidId ? { ...c, until: today } : c)),
    }));
  }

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

  /* ---------------- もらった物（棚 gifts）とほしい物（人の wishes） ---------------- */

  /** その子がもらった物：もらった（received）で名義が子。贈答の childId がその子か、childId が無く子が一人だけなら。
      日の新しい順。 */
  function giftsOf(gifts, k, kidCount) {
    return (gifts || []).filter((g) => g && !g.deletedAt && g.direction === "received"
      && (g.childId ? g.childId === k.id : g.nameOn === "child" && kidCount === 1))
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  }

  /** 年ごと：{ year, list, total（金額の合計）, unused（使い道の無い金額の合計） }。日の無い物は年 "" に。 */
  function giftYears(list) {
    const by = new Map();
    for (const g of list) {
      const y = ok(g.date) ? g.date.slice(0, 4) : "";
      if (!by.has(y)) by.set(y, []);
      by.get(y).push(g);
    }
    const sum = (l) => l.reduce((n, g) => n + (typeof g.amount === "number" ? g.amount : 0), 0);
    return [...by.keys()].sort().reverse().map((year) => {
      const l = by.get(year);
      return { year, list: l, total: sum(l), unused: sum(l.filter((g) => !String(g.use || "").trim())) };
    });
  }

  /** ほしい物の送る文（祖父母・親戚へ）。まだ決まっていない物と、用意する人が決まった物（かぶらないように）を分けて。 */
  function wishText(k, today) {
    const list = (Array.isArray(k.wishes) ? k.wishes : []).filter((w) => w && w.text && !w.done);
    if (!list.length) return "";
    const name = k.displayName || "子ども";
    const free = list.filter((w) => !String(w.by || "").trim()), taken = list.filter((w) => String(w.by || "").trim());
    const lines = [`${name}のほしい物（${+today.slice(5, 7)}/${+today.slice(8, 10)}）`];
    for (const w of free) lines.push(`・${w.text}${w.url ? ` ${w.url}` : ""}`);
    if (taken.length) {
      lines.push("", "用意する人が決まっている物");
      for (const w of taken) lines.push(`・${w.text}（${String(w.by).trim()}）`);
    }
    return lines.join("\n");
  }

  /* ---------------- 画面 ---------------- */

  /* いま見ている子（記録ではない。読み直すと最初の子）。 */
  let kidId = null;

  const whenText = (x) => (x.approx ? `${+x.date.slice(0, 4)}年${+x.date.slice(5, 7)}月` : KN.util.formatDay(x.date));
  const yearText = (x) => `${+x.date.slice(0, 4)}年${x.approx || x.date.slice(5) !== "04-01" ? `${+x.date.slice(5, 7)}月` : "春"}`;

  const sayDay = (d) => KN.util.formatDay(d);
  const ESCORTS = [{ id: "none", label: "未定" }, { id: "self", label: "自分" }, { id: "spouse", label: "妻" }, { id: "both", label: "二人" }];

  /** 健診・予防接種の提案の紙に差す「予約した（日）」「付き添い」。ほかのカードは null。反応の一件に足す（状態は変えない）。 */
  function careBlock(s) {
    if (!KN.socialRules.isCare(s.cardId)) return null;
    const st = { id: s.recId || null, booked: !!s.booked, bookedOn: s.bookedOn || "", escort: s.escort || "" };
    const wrap = node(html`
      <div class="sc-care" data-care="${s.cardId}">
        <div class="field is-wrap"><span class="field-label">予約</span><div class="js-booked"></div></div>
        <label class="field js-on-field"><span class="field-label">予約の日</span>
          <input class="input js-on" value="${st.bookedOn}" placeholder="12/24・2026/12/24" autocomplete="off" enterkeyhint="done"></label>
        <div class="field is-wrap"><span class="field-label">付き添い</span><div class="js-escort"></div></div>
      </div>
    `);
    const $ = (q) => wrap.querySelector(q);
    const put = (patch, msg) => {
      const r = KN.socialRules.care({ ...s, recId: st.id }, patch);
      st.id = S().writeRec(r, msg);
      Object.assign(st, patch);
      paint();
    };
    function paint() {
      KN.ui.chipRow($(".js-booked"), [{ id: "no", label: "まだ" }, { id: "yes", label: "予約した" }], {
        activeId: st.booked ? "yes" : "no",
        onPick: (id) => { KN.motion.fire("select"); put(id === "yes" ? { booked: true } : { booked: false, bookedOn: "" }, id === "yes" ? "予約したにしました" : "予約を外しました"); },
      });
      KN.ui.chipRow($(".js-escort"), ESCORTS, {
        activeId: st.escort || "none",
        onPick: (id) => { KN.motion.fire("select"); put({ escort: id === "none" ? "" : id }, id === "none" ? "付き添いを外しました" : `付き添い：${OWNER[id]}`); },
      });
      $(".js-on-field").hidden = !st.booked;
      $(".js-on").value = st.bookedOn ? sayDay(st.bookedOn) : "";
    }
    $(".js-on").addEventListener("change", () => {
      const raw = $(".js-on").value.trim();
      if (!raw) { if (st.bookedOn) put({ bookedOn: "" }, "予約の日を外しました"); return; }
      const day = V().parseDay(raw, KN.util.todayKey());
      if (!day || !day.date) { KN.ui.toast("日を読めませんでした"); $(".js-on").value = st.bookedOn ? sayDay(st.bookedOn) : ""; return; }
      if (day.date !== st.bookedOn) put({ bookedOn: day.date }, `予約の日：${sayDay(day.date)}`);
    });
    paint();
    return wrap;
  }

  /** 時期カードの段：今の時期の行事・準備・手続き。一行は 日・題・（あと◯日／◯日から）・予約済・付き添い、右に「公式」（根拠のあるカードだけ）。 */
  function timelyPart(k, today) {
    const cards = KN.socialSeed.cards, by = new Map(cards.map((c) => [c.id, c]));
    const list = timely(KN.socialRules.suggestionsOf(S().ruleCtx(), today), k, cards);
    if (!list.length) return null;
    const sec = node(html`<section class="sc-part sc-kid-timely" aria-label="今の時期"><h2 class="sc-h"><span>今の時期</span></h2><ul class="card sc-rows"></ul></section>`);
    for (const x of list) {
      const c = by.get(x.cardId), tags = [];
      tags.push(x.startDate <= today ? (x.left >= 1 ? `あと${x.left}日` : x.left === 0 ? "今日" : "") : `${sayDay(x.startDate)}から`);
      if (x.booked) tags.push(x.bookedOn ? `予約 ${sayDay(x.bookedOn)}` : "予約済");
      if (x.escort) tags.push(`付き添い：${OWNER[x.escort] || x.escort}`);
      const li = node(html`
        <li class="sc-row" data-card="${x.cardId}">
          <button type="button" class="sc-row-hit"><span class="sc-row-when sc-day">${sayDay(x.dueDate || x.startDate)}</span><span class="sc-row-text">${x.title}${tags.filter(Boolean).map((t) => html`<span class="sc-tag">${t}</span>`)}</span></button>
          ${c && c.source ? html`<a class="sc-src sc-row-src" href="${c.source}" target="_blank" rel="noopener noreferrer">公式</a>` : ""}
        </li>`);
      li.querySelector(".sc-row-hit").addEventListener("click", () => S().suggSheet(x));
      sec.querySelector(".sc-rows").append(li);
    }
    return sec;
  }

  /** 行事の段取りの段：見本ごとに 本番の日と名。押すと「◯日前に何を・持ち主」の紙（七五三は 満｜数え の両案）。 */
  function playPart(k, rows, today) {
    const basis0 = k.childInfo && k.childInfo.shichigosanBasis === "kazoe" ? "kazoe" : "man";
    const items = PLAYBOOKS.map((pb) => ({ pb, ev: playEvent(pb.id, k, rows, today, basis0) })).filter((x) => x.ev);
    if (!items.length) return null;
    const sec = node(html`<section class="sc-part sc-kid-play" aria-label="行事の段取り"><h2 class="sc-h"><span>行事の段取り</span></h2><ul class="card sc-rows"></ul></section>`);
    for (const { pb, ev } of items) {
      const li = node(html`<li class="sc-row" data-play="${pb.id}"><button type="button" class="sc-row-hit"><span class="sc-row-when sc-day">${sayDay(ev.date)}</span><span class="sc-row-text">${ev.label}</span></button></li>`);
      li.querySelector(".sc-row-hit").addEventListener("click", () => playSheet(k, pb, rows, today, basis0));
      sec.querySelector(".sc-rows").append(li);
    }
    return sec;
  }

  /** 段取りの紙：本番の日と、日ごとの「何を・持ち主」（過ぎた日は薄く）。七五三は 満｜数え で本番の日が変わる（見るだけ。記録しない）。 */
  function playSheet(k, pb, rows, today, basis0) {
    let basis = basis0;
    const body = node(html`<div class="sc-form sc-play" data-play="${pb.id}"><div class="js-basis" hidden></div><p class="sc-say js-ev"></p><ul class="sc-steps"></ul></div>`);
    const $ = (q) => body.querySelector(q);
    const paint = () => {
      const ev = playEvent(pb.id, k, rows, today, basis);
      $(".js-ev").textContent = ev ? `${ev.label}・${sayDay(ev.date)}` : "日が決まりません";
      $(".sc-steps").replaceChildren(...(ev ? playSteps(pb, ev.date) : []).map((x) => node(html`
        <li class="sc-step-row ${x.date < today ? "is-past" : ""}"><span class="sc-row-when sc-day">${sayDay(x.date)}</span><span class="sc-row-text">${x.text}${x.owner ? html`<span class="sc-tag">${OWNER[x.owner]}</span>` : ""}</span></li>`)));
    };
    if (pb.basis) {
      $(".js-basis").hidden = false;
      const paintBasis = () => KN.ui.chipRow($(".js-basis"), [{ id: "man", label: "満年齢" }, { id: "kazoe", label: "数え年" }], {
        activeId: basis, onPick: (id) => { basis = id; KN.motion.fire("select"); paintBasis(); paint(); },
      });
      paintBasis();
    }
    paint();
    return KN.ui.sheet({ title: `${k.displayName || "子ども"}の${pb.name}`, content: body });
  }

  /** まわりの人の段：先生・友だち・保護者（クラスの名と、保護者は誰の）。「クラス替え」でいまの先生を前のクラスへ。前のクラスは畳む。 */
  function circlePart(k) {
    const today = KN.util.todayKey(), people = L().list("people"), { now, past } = circleOf(people, k.id);
    const name = new Map(people.map((p) => [p.id, p.displayName]));
    const sec = node(html`
      <section class="sc-part sc-circle" aria-label="まわりの人">
        <h2 class="sc-h"><span>まわりの人</span>
          ${now.some((x) => x.c.kind === "teacher") ? html`<button type="button" class="btn btn-soft btn-sm sc-h-btn js-class-change"><span>クラス替え</span></button>` : ""}
          <button type="button" class="btn btn-soft btn-sm sc-h-btn js-add-circle">${KN.util.icon("plus")}<span>足す</span></button></h2>
      </section>
    `);
    sec.querySelector(".js-add-circle").addEventListener("click", () => circleSheet(k, null));
    const cc = sec.querySelector(".js-class-change");
    if (cc) cc.addEventListener("click", () => {
      const ch = classChange(people, k.id, today);
      for (const x of ch) L().update("people", x.id, { circles: x.circles });
      KN.motion.fire("save");
      KN.ui.toast("先生を前のクラスにしました", { action: { label: "元に戻す", onClick: () => ch.forEach((x) => L().update("people", x.id, { circles: x.was })) } });
    });
    const row = ({ p, c }) => {
      const tag = c.kind === "guardian" ? (c.of && name.get(c.of) ? `${name.get(c.of)}の保護者` : "") : c.cls || "";
      const li = node(html`
        <li class="sc-row" data-id="${p.id}" data-kind="${c.kind}">
          <button type="button" class="sc-row-hit"><span class="sc-row-when">${circleKind(c.kind)}</span>
            <span class="sc-row-text">${p.displayName || "名前なし"}${tag ? html`<span class="sc-tag">${tag}</span>` : ""}</span></button>
        </li>`);
      li.querySelector(".sc-row-hit").addEventListener("click", () => circleSheet(k, p));
      return li;
    };
    if (now.length) {
      const ul = node(html`<ul class="card sc-rows sc-circle-rows"></ul>`);
      now.forEach((x) => ul.append(row(x)));
      sec.append(ul);
    }
    if (past.length) {
      const more = node(html`<details class="set-more sc-more sc-circle-past"><summary>${`前のクラス ${past.length}人`}</summary><ul class="card sc-rows"></ul></details>`);
      past.forEach((x) => more.querySelector("ul").append(row(x)));
      sec.append(more);
    }
    return sec;
  }

  /** まわりの人の紙：名前・種類・クラス・（保護者は 誰の）・（直すときは 前のクラス）。足す・直す・消す（⋯）・元に戻すは formSheet。 */
  function circleSheet(k, p) {
    const was = circleOne(p, k.id);
    let kind = (was && was.kind) || "teacher", of = (was && was.of) || null, past = !!(was && was.until);
    const friends = circleOf(L().list("people"), k.id);
    const pals = [...friends.now, ...friends.past].filter((x) => x.c.kind === "friend" && (!p || x.p.id !== p.id));
    const body = node(html`
      <div class="sc-form sc-circle-form">
        <label class="field"><span class="field-label">名前</span>
          <input class="input js-name" value="${(p && p.displayName) || ""}" autocomplete="off" enterkeyhint="next"></label>
        <div class="field is-wrap"><span class="field-label">種類</span><div class="js-kind"></div></div>
        <label class="field js-cls-f"><span class="field-label">クラス</span>
          <input class="input js-cls" value="${(was && was.cls) || ""}" autocomplete="off" enterkeyhint="done"></label>
        <div class="field is-wrap js-of-f"><span class="field-label">誰の</span><div class="js-of"></div></div>
        ${was ? html`<div class="field is-wrap"><span class="field-label">前のクラス</span><div class="js-past"></div></div>` : ""}
      </div>
    `);
    const $ = (q) => body.querySelector(q);
    const paint = () => {
      KN.ui.chipRow($(".js-kind"), CIRCLE_KINDS, { activeId: kind, onPick: (id) => { kind = id; KN.motion.fire("select"); paint(); } });
      $(".js-cls-f").hidden = kind === "guardian";
      $(".js-of-f").hidden = kind !== "guardian" || !pals.length;
      if (!$(".js-of-f").hidden) KN.ui.chipRow($(".js-of"), pals.map((x) => ({ id: x.p.id, label: x.p.displayName })), { activeId: of, onPick: (id) => { of = of === id ? null : id; KN.motion.fire("select"); paint(); } });
      const pe = $(".js-past");
      if (pe) KN.ui.chipRow(pe, [{ id: "no", label: "いま" }, { id: "yes", label: "前のクラス" }], { activeId: past ? "yes" : "no", onPick: (id) => { past = id === "yes"; KN.motion.fire("select"); paint(); } });
    };
    paint();
    const read = () => {
      const name = $(".js-name").value.trim();
      if (!name) { $(".js-name").focus(); return null; }
      const one = { childId: k.id, kind, ...(kind !== "guardian" && $(".js-cls").value.trim() ? { cls: $(".js-cls").value.trim() } : {}),
        ...(kind === "guardian" && of ? { of } : {}), ...(past ? { until: (was && was.until) || KN.util.todayKey() } : {}) };
      const keep = ((p && p.roles) || []).filter((r) => r !== "teacher" && r !== "friend");
      return { displayName: name, roles: kind === "guardian" ? keep : [...keep, kind],
        circles: [...((p && Array.isArray(p.circles) ? p.circles : []).filter((c) => !(c && c.childId === k.id))), one] };
    };
    return S().formSheet({ kind: "people", id: p ? p.id : null, title: `${k.displayName || "子ども"}のまわりの人`, body, read, first: $(".js-name") });
  }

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
    const timelyEl = timelyPart(k, today);
    if (timelyEl) parts.push(timelyEl);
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
    const playEl = playPart(k, rows, today);
    if (playEl) parts.push(playEl);
    if (far.length) {
      const sec = node(html`<section class="sc-part sc-kid-far" aria-label="将来"><h2 class="sc-h"><span>将来</span></h2><ul class="card sc-rows"></ul></section>`);
      const ul = sec.querySelector(".sc-rows");
      for (const x of far) {
        ul.append(node(html`<li class="sc-row"><span class="sc-row-when sc-day">${yearText(x)}</span><span class="sc-row-text">${x.label}<span class="sc-tag">${`${U.ageOn(k.birthDate, x.date)}歳`}</span></span></li>`));
      }
      parts.push(sec);
    }
    parts.push(circlePart(k), wordsPart(k), giftPart(k), wishPart(k));
    return parts;
  }

  const yen = (n) => `${Number(n).toLocaleString("ja-JP")}円`;
  /* 足すときの行事の見当：1月はお年玉、12月はクリスマス、ほかは誕生日。 */
  const occNow = (today) => (today.slice(5, 7) === "01" ? "お年玉" : today.slice(5, 7) === "12" ? "クリスマス" : "誕生日");

  /** もらった物の段：年ごと（金額の合計と、使い道の無い分）・行は 日・くれた人・品・金額・使い道。押すと贈答の紙。 */
  function giftPart(k) {
    const today = KN.util.todayKey();
    const kids = kidsOf(L().list("people"));
    const byId = new Map(L().list("people").map((p) => [p.id, p]));
    const years = giftYears(giftsOf(L().list("gifts"), k, kids.length));
    const sec = node(html`
      <section class="sc-part sc-kid-gifts" aria-label="もらった物">
        <h2 class="sc-h"><span>もらった物</span>
          <button type="button" class="btn btn-soft btn-sm sc-h-btn js-add-gift">${KN.util.icon("plus")}<span>足す</span></button></h2>
      </section>
    `);
    sec.querySelector(".js-add-gift").addEventListener("click", () => S().giftSheet(null, {
      direction: "received", nameOn: "child", childId: k.id, occasion: occNow(today), date: today }));
    for (const y of years) {
      const box = node(html`
        <div class="sc-week" data-year="${y.year}">
          <h3 class="sc-wk-h">${y.year ? `${+y.year}年` : "日なし"}${y.total ? html`<span class="sc-tag">${yen(y.total)}${y.unused ? `・使い道なし ${yen(y.unused)}` : ""}</span>` : ""}</h3>
          <ul class="card sc-rows"></ul>
        </div>
      `);
      const ul = box.querySelector(".sc-rows");
      for (const g of y.list) {
        const from = (g.personIds || []).map((id) => (byId.get(id) || {}).displayName).filter(Boolean).join("・");
        const occ = g.occasion && g.occasion !== "その他" && g.occasion !== g.item ? g.occasion : "";
        const what = [occ, g.item, typeof g.amount === "number" ? yen(g.amount) : ""].filter(Boolean).join(" ");
        const li = node(html`
          <li class="sc-row" data-id="${g.id}">
            <button type="button" class="sc-row-hit">
              <span class="sc-row-when sc-day">${ok(g.date) ? KN.util.formatDay(g.date) : ""}</span>
              <span class="sc-row-text">${what}${from ? html`<span class="sc-tag">${from}</span>` : ""}${String(g.use || "").trim() ? html`<span class="sc-mark">${`→ ${g.use}`}</span>` : ""}</span>
            </button>
          </li>
        `);
        li.querySelector(".sc-row-hit").addEventListener("click", () => S().giftSheet(g.id));
        ul.append(li);
      }
      sec.append(box);
    }
    return sec;
  }

  /** ほしい物の段：まだの物（用意する人が決まっていれば添える）・足す・送る文を写す。押すと一件の紙。 */
  function wishPart(k) {
    const list = (Array.isArray(k.wishes) ? k.wishes : []).map((w, i) => ({ w, i })).filter((x) => x.w && x.w.text && !x.w.done);
    const sec = node(html`
      <section class="sc-part sc-wishes" aria-label="ほしい物">
        <h2 class="sc-h"><span>ほしい物</span>
          <button type="button" class="btn btn-soft btn-sm sc-h-btn js-add-wish">${KN.util.icon("plus")}<span>足す</span></button></h2>
      </section>
    `);
    sec.querySelector(".js-add-wish").addEventListener("click", () => wishSheet(k, -1));
    if (!list.length) return sec;
    const ul = node(html`<ul class="card sc-rows"></ul>`);
    for (const { w, i } of list) {
      const li = node(html`
        <li class="sc-row" data-i="${String(i)}">
          <button type="button" class="sc-row-hit"><span class="sc-row-text">${w.text}${String(w.by || "").trim() ? html`<span class="sc-tag">${w.by}</span>` : ""}</span></button>
        </li>
      `);
      li.querySelector(".sc-row-hit").addEventListener("click", () => wishSheet(k, i));
      ul.append(li);
    }
    const copy = node(html`<button type="button" class="btn btn-soft sc-start js-wish-copy">送る文を写す</button>`);
    copy.addEventListener("click", () => {
      const fresh = L().get("people", k.id) || k;
      KN.util.copy(wishText(fresh, KN.util.todayKey()), { show: true }).then((done) => { if (done) KN.ui.toast("写しました"); });
    });
    sec.append(ul, copy);
    return sec;
  }

  /** ほしい物の一件：品・URL・用意する人・もらった（済）。i が -1 なら足す。 */
  function wishSheet(k, i) {
    const was = Array.isArray(k.wishes) ? k.wishes : [];
    const w = i >= 0 ? was[i] : null;
    const body = node(html`
      <div class="sc-form sc-wish">
        <label class="field"><span class="field-label">品</span>
          <input class="input js-text" value="${(w && w.text) || ""}" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">URL</span>
          <input class="input js-url" value="${(w && w.url) || ""}" inputmode="url" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">用意する人</span>
          <input class="input js-by" value="${(w && w.by) || ""}" autocomplete="off" enterkeyhint="done"></label>
      </div>
    `);
    const foot = node(html`
      <div class="btn-row">
        ${w ? html`<button class="btn btn-soft js-done">もらった</button>` : ""}
        <button class="btn btn-soft js-cancel grow">キャンセル</button>
        <button class="btn btn-primary js-ok grow">${w ? "保存" : "足す"}</button>
      </div>
    `);
    const $ = (q) => body.querySelector(q);
    const h = KN.ui.sheet({ title: `${k.displayName || "子ども"}のほしい物`, content: body, footer: foot, guard: false, as: "dialog" });
    /* 書くのは人の wishes の一件だけ（ほかの物と、知らない欄はそのまま）。 */
    const put = (next, msg) => {
      h.close();
      KN.motion.fire("save");
      L().update("people", k.id, { wishes: next });
      KN.ui.toast(msg, { action: { label: "元に戻す", onClick: () => L().update("people", k.id, { wishes: was }) } });
    };
    function submit() {
      const text = $(".js-text").value.trim();
      if (!text) { $(".js-text").focus(); return; }
      const url = $(".js-url").value.trim(), by = $(".js-by").value.trim();
      const one = { ...(w || { addedAt: KN.util.todayKey(), done: false }), text, url, by };
      put(w ? was.map((x, j) => (j === i ? one : x)) : [...was, one], w ? "直しました" : "ほしい物に入れました");
    }
    $(".js-text").addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); $(".js-url").focus(); } });
    $(".js-by").addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); submit(); } });
    foot.querySelector(".js-ok").addEventListener("click", submit);
    foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
    const done = foot.querySelector(".js-done");
    if (done) done.addEventListener("click", () => put(was.map((x, j) => (j === i ? { ...x, done: true } : x)), "もらった物にしました"));
    if (!w) setTimeout(() => $(".js-text").focus(), 0);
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

  /** ことばの紙：字・種類・日・メモ。足す・直す・消す（⋯）・元に戻すは人と家の紙と同じ（formSheet）。 */
  function wordSheet(k, w) {
    let kind = (w && w.kind) || "word";
    const body = node(html`
      <div class="sc-form sc-word">
        <label class="field"><span class="field-label">ことば</span>
          <input class="input js-text" value="${(w && w.text) || ""}" autocomplete="off" enterkeyhint="next"></label>
        <div class="field is-wrap"><span class="field-label">種類</span><div class="js-kind"></div></div>
        <label class="field"><span class="field-label">日</span>
          <input class="input js-date" value="${(w && w.date) || ""}" placeholder="12/24・2026/12/24" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">メモ</span>
          <input class="input js-memo" value="${(w && w.memo) || ""}" autocomplete="off" enterkeyhint="done"></label>
      </div>
    `);
    const $ = (q) => body.querySelector(q);
    const paintKinds = () => KN.ui.chipRow($(".js-kind"), WORD_KINDS, {
      activeId: kind,
      onPick: (id) => { kind = id; KN.motion.fire("select"); paintKinds(); },
    });
    paintKinds();
    /* 日は空なら今日。読めなければ止まる（贈答の日と同じ読み方）。 */
    const read = () => {
      const text = $(".js-text").value.trim();
      if (!text) { $(".js-text").focus(); return null; }
      const day = V().parseDay($(".js-date").value, KN.util.todayKey());
      if (!day) { $(".js-date").focus(); KN.ui.toast("日を読めませんでした"); return null; }
      return { childId: k.id, text, kind, date: day.date || KN.util.todayKey(), memo: $(".js-memo").value.trim() };
    };
    return S().formSheet({ kind: "words", id: w ? w.id : null, title: `${k.displayName || "子ども"}のことば`, body, read, first: $(".js-text") });
  }


  KN.socialKids = { circleOf, classChange, CIRCLE_KINDS, circleSheet, timely, PLAYBOOKS, playEvent, playSteps, careBlock, kidsOf, plan, nextMark, face, kidParts, addKid, WORD_KINDS, wordsOf, vocab, wordSheet, giftsOf, giftYears, wishText, wishSheet };
})();
