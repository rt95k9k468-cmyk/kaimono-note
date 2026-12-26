/* social の子ども（docs/social/screen.md「子ども」）。計算は画面なしで引け、記録に書かない。日は UTC の暦の 'YYYY-MM-DD'。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node } = KN.util;
  const V = () => KN.social;
  const L = () => KN.store.social;
  const S = () => KN.screens.social;
  const F = () => KN.socialFace;
  const pad = (n) => String(n).padStart(2, "0");
  const keyOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const hasRole = (p, r) => Array.isArray(p.roles) && p.roles.includes(r);
  const ok = (key) => /^\d{4}-\d{2}-\d{2}$/.test(String(key || ""));

  /* ---------------- 計算 ---------------- */

  function kidsOf(people) {
    return (people || []).filter((p) => p && !p.deletedAt && !p.deathDate && hasRole(p, "child"))
      .sort((a, b) => String(a.kana || a.displayName || "").localeCompare(String(b.kana || b.displayName || ""), "ja"));
  }

  /** 節目と準備開始日。{ date, kind: 'mark'|'prep', label, of?, approx? } の日の順（今日より前は出さない）。
      節目：次の誕生日・初誕生・七五三（満か数えは childInfo.shichigosanBasis。既定は満）・入園（年少）・小中高の入学と卒業・成人。
      0歳：お七夜・出生届・お宮参りと内祝い・お食い初め・ハーフバースデー・初正月（飾り）・初節句。
      準備（due は節目の日。始まっていても節目の前なら出す）：初誕生の段取り（60日前）・七五三の写真館（180日前）・入園の申込（前の年の10月）・ランドセル（年中の5月）・
      就学前の手続き（年長の10月）・成人のお祝い（30日前）。卒業は月だけ（approx）。 */
  function plan(child, today) {
    const b = child && child.birthDate;
    if (!ok(b) || !ok(today)) return [];
    const U = V(), out = [];
    const mark = (date, label, approx) => out.push({ date, kind: "mark", label, approx: !!approx });
    const prep = (date, label, of, due) => out.push({ date, kind: "prep", label, of, due });
    const age = U.ageOn(b, today);
    for (let y = +today.slice(0, 4); y <= +today.slice(0, 4) + 1; y++) {
      const d = sameDay(b, y);
      if (d >= today && d > b) { mark(d, `誕生日（${U.ageOn(b, d)}歳）`); break; }
    }
    if (age === 0) {
      const d = sameDay(b, +b.slice(0, 4) + 1);
      prep(U.addDays(d, -60), "初誕生の段取り", "初誕生（1歳）", d);
      /* 0歳の節目（生まれた日を1日目と数える）。お宮参りは男の子31日目・女の子32日目が目安。 */
      mark(U.addDays(b, 6), "お七夜・命名");
      prep(b, "出生届（14日以内）", "出生届の期限", U.addDays(b, 13));
      const miya = U.addDays(b, child.sex === "female" ? 31 : 30);
      mark(miya, "お宮参り");
      prep(U.addDays(b, 7), "出産内祝い（お宮参りのころ）", "お宮参り", miya);
      mark(U.addDays(b, 99), "お食い初め（100日）");
      mark(KN.socialRules.addMonths(b, 6), "ハーフバースデー");
      const ny = keyOf(+b.slice(0, 4) + 1, 1, 1);
      prep(keyOf(+b.slice(0, 4), 12, 1) < b ? b : keyOf(+b.slice(0, 4), 12, 1), "初正月の飾り（破魔弓・羽子板）", "初正月", ny);
      mark(ny, "初正月");
      const sekku = child.sex === "female" ? [[3, 3, "ひな祭り"]] : child.sex === "male" ? [[5, 5, "端午"]] : [[3, 3, "ひな祭り"], [5, 5, "端午"]];
      for (const [m, dd, name] of sekku) {
        const y0 = +b.slice(0, 4), s0 = keyOf(y0, m, dd);
        mark(s0 > b ? s0 : keyOf(y0 + 1, m, dd), `初節句（${name}）`);
      }
    }
    const basis = child.childInfo && child.childInfo.shichigosanBasis === "kazoe" ? "kazoe" : "man";
    for (const x of U.shichigosan(b, child.sex, basis)) {
      mark(x.date, `七五三（${x.age}歳）`);
      prep(x.bookFrom, "七五三の写真館・衣装", `七五三（${x.age}歳）`, x.date);
    }
    const e = U.entryYear(b);
    const enrolled = !!(child.childInfo && child.childInfo.enrolled);
    mark(keyOf(e - 3, 4, 1), enrolled ? "年少" : "入園（年少）");
    if (!enrolled) prep(keyOf(e - 4, 10, 1), "入園の申し込み", "入園（年少）", keyOf(e - 3, 4, 1));
    prep(keyOf(e - 2, 5, 1), "ランドセル選び", "小学校入学", keyOf(e, 4, 1));
    prep(keyOf(e - 1, 10, 1), "就学前の手続き", "小学校入学", keyOf(e, 4, 1));
    mark(keyOf(e, 4, 1), "小学校入学");
    mark(keyOf(e + 6, 3, 31), "小学校卒業", true);
    mark(keyOf(e + 6, 4, 1), "中学校入学");
    mark(keyOf(e + 9, 3, 31), "中学校卒業", true);
    mark(keyOf(e + 9, 4, 1), "高校入学");
    mark(keyOf(e + 12, 3, 31), "高校卒業", true);
    const adult = sameDay(b, +b.slice(0, 4) + 18);
    mark(adult, "成人（18歳）");
    prep(U.addDays(adult, -30), "成人のお祝い", "成人（18歳）", adult);
    /* 1歳の誕生日は初誕生と呼ぶ。 */
    return out.filter((x) => (x.kind === "prep" ? x.due : x.date) >= today)
      .map((x) => (x.kind === "mark" && /^誕生日（1歳）$/.test(x.label) ? { ...x, label: "初誕生（1歳）" } : x))
      .sort((a, c) => a.date.localeCompare(c.date) || (a.kind === c.kind ? 0 : a.kind === "prep" ? -1 : 1));
  }
  /* 生まれた月日の y 年の日（2/29 生まれは平年なら 2/28）。 */
  const sameDay = (birth, y) => V().onYear(birth.slice(5), y);

  const nextMark = (rows) => rows.find((x) => x.kind === "mark" && !/^誕生日/.test(x.label)) || null;

  /* ---------------- 時期カード（提案から引く。写さない） ---------------- */

  /* 家向けのカードのうち子どもに関わるもの。節句は性別で絞る（無ければどちらも）。 */
  const HOUSE_CARDS = ["annual.hoikusho", "annual.hinamatsuri", "annual.tango", "annual.hatsuzekku-hina", "annual.hatsuzekku-tango", "once.kodomo-nisa"];
  const SEKKU_SEX = { "annual.hinamatsuri": "female", "annual.tango": "male", "annual.hatsuzekku-hina": "female", "annual.hatsuzekku-tango": "male" };

  /** その子の時期カード（開いている提案から。cards は知識カード＝分類の引き）。 */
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

  /* ---------------- 行事の段取り（固定の見本。PLAN.md §4 Playbook。写さない） ---------------- */

  const OWNER = { self: "自分", spouse: "妻", both: "二人" };
  const PLAYBOOKS = [
    { id: "birthday", name: "誕生日会", steps: [
      [-30, "日時と場所を決めて、招待する人に連絡する", "both"], [-21, "ケーキ・料理・飾りを決める", "both"],
      [-14, "贈り物とほしい物リストを確かめる", "self"], [-7, "ケーキの予約・買い出し", "spouse"],
      [-1, "飾りつけと写真の用意", "both"], [0, "当日：写真を撮る・いただいた物を記録する", "both"], [3, "お礼を送る", "self"]] },
    { id: "shichigosan", name: "七五三", basis: true, steps: [
      [-180, "写真館の予約・衣装を決める", "spouse"], [-120, "参拝先と日取りを決める", "both"],
      [-90, "祖父母に日取りを知らせる", "self"], [-60, "食事会の予約", "self"], [-30, "草履・髪飾りなど小物と髪型", "spouse"],
      [-7, "衣装・持ち物の確認", "both"], [0, "当日：参拝と写真", "both"], [7, "お礼・お返しの確認", "self"]] },
    { id: "enter", name: "入園", steps: [
      [-90, "入園までの書類と提出日を確かめる", "both"], [-60, "制服・持ち物をそろえる", "spouse"],
      [-30, "持ち物に名前を付ける", "spouse"], [-14, "通園の道順と所要時間を確かめる", "self"], [0, "入園式", "both"], [7, "いただいたお祝いのお礼", "self"]] },
    { id: "school", name: "入学", steps: [
      [-330, "ランドセルを選びはじめる（展示会・カタログ）", "both"], [-215, "ランドセルを決める（人気の色は夏に売り切れる）", "both"], [-90, "学用品を確かめる", "spouse"], [-60, "入学祝いの確認と、お礼の準備", "self"],
      [-30, "持ち物に名前を付ける", "spouse"], [-14, "通学路を歩く", "self"], [0, "入学式", "both"], [7, "お礼を送る", "self"]] },
    { id: "sekku", name: "初節句", steps: [
      [-30, "飾りを出す・用意する", "both"], [-21, "祖父母に知らせる・贈り物を確かめる", "self"],
      [-7, "料理と食事会の用意", "spouse"], [0, "当日：お祝いと写真", "both"], [7, "飾りをしまう・お礼", "both"]] },
  ];

  /** 段取りの本番の日 { date, label }（無ければ null）。七五三は basis（man|kazoe）。 */
  function playEvent(id, k, rows, today, basis) {
    const U = V(), mark = (re) => (rows || []).find((x) => x.kind === "mark" && re.test(x.label));
    if (id === "birthday") { const m = mark(/^(誕生日|初誕生)/); return m && { date: m.date, label: m.label }; }
    if (id === "enter") { const m = mark(/^入園/); return m && { date: m.date, label: m.label }; }
    if (id === "school") { const m = mark(/^小学校入学/); return m && { date: m.date, label: m.label }; }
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
  function playSteps(pb, eventDate) {
    return pb.steps.map(([n, text, owner]) => ({ date: V().addDays(eventDate, n), text, owner })).sort((a, b) => a.date.localeCompare(b.date));
  }

  /* ---------------- まわりの人：人の欄 circles に子ごとの一件 { childId, kind, cls, of（保護者→友だちの id）, until }。
     役は先生・友だちだけ teacher・friend。子（child）にはしない＝子の一覧に混ざらない。 */
  const CIRCLE_KINDS = [{ id: "teacher", label: "先生" }, { id: "friend", label: "友だち" }, { id: "guardian", label: "保護者" }];
  const circleKind = (id) => (CIRCLE_KINDS.find((c) => c.id === id) || CIRCLE_KINDS[1]).label;
  const circleOne = (p, kidId) => (Array.isArray(p && p.circles) ? p.circles : []).find((c) => c && c.childId === kidId) || null;

  function circleOf(people, kidId) {
    const rank = { teacher: 0, friend: 1, guardian: 2 };
    const all = (people || []).filter((p) => p && !p.deletedAt).map((p) => ({ p, c: circleOne(p, kidId) })).filter((x) => x.c)
      .sort((a, b) => (rank[a.c.kind] ?? 3) - (rank[b.c.kind] ?? 3)
        || String(a.p.kana || a.p.displayName || "").localeCompare(String(b.p.kana || b.p.displayName || ""), "ja"));
    return { now: all.filter((x) => !x.c.until), past: all.filter((x) => x.c.until) };
  }
  function classChange(people, kidId, today) {
    return circleOf(people, kidId).now.filter((x) => x.c.kind === "teacher").map(({ p }) => ({
      id: p.id, was: p.circles, circles: p.circles.map((c) => (c && c.childId === kidId ? { ...c, until: today } : c)),
    }));
  }

  /* ---------------- ことばの記録（棚 words。PLAN.md §4 WordLog） ---------------- */

  const WORD_KINDS = [
    { id: "firstWord", label: "はじめて" }, { id: "word", label: "ことば" }, { id: "twoWord", label: "二語文" },
    { id: "mistake", label: "言い間違い" }, { id: "book", label: "絵本" }, { id: "other", label: "その他" },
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

  const sayDay = (d) => KN.util.formatDay(d);
  const ESCORTS = [{ id: "none", label: "未定" }, { id: "self", label: "自分" }, { id: "spouse", label: "妻" }, { id: "both", label: "二人" }];

  /** 選ぶものは帯（REDESIGN 2節）。 */
  function segIn(host, items, on, pick) {
    host.replaceChildren(node(html`<div class="seg" role="group">${items.map((x) => html`<button type="button" class="seg-btn" data-id="${x.id}" aria-pressed="${String(x.id === on)}">${x.label}</button>`)}</div>`));
    host.firstChild.addEventListener("click", (e) => { const b = e.target.closest(".seg-btn"); if (b && b.dataset.id !== on) { KN.motion.fire("select"); pick(b.dataset.id); } });
  }
  function careBlock(s) {
    if (!KN.socialRules.isCare(s.cardId)) return null;
    const st = { id: s.recId || null, booked: !!s.booked, bookedOn: s.bookedOn || "", escort: s.escort || "" };
    const wrap = node(html`
      <div class="sc-care" data-care="${s.cardId}">
        <div class="field is-wrap"><span class="field-label">予約</span><div class="js-booked"></div></div>
        <label class="field js-on-field"><span class="field-label">予約日</span>
          <input type="hidden" class="input js-on" data-when="day" data-chips="next" data-clear aria-label="予約日" value="${st.bookedOn}"></label>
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
      segIn($(".js-booked"), [{ id: "no", label: "未予約" }, { id: "yes", label: "予約済み" }], st.booked ? "yes" : "no",
        (id) => put(id === "yes" ? { booked: true } : { booked: false, bookedOn: "" }, id === "yes" ? "「予約済み」に変更しました" : "「未予約」に変更しました"));
      segIn($(".js-escort"), ESCORTS, st.escort || "none", (id) => put({ escort: id === "none" ? "" : id }, id === "none" ? "付き添いを「未定」に変更しました" : `付き添い：${OWNER[id]}`));
      $(".js-on-field").hidden = !st.booked;
      $(".js-on").value = st.bookedOn;
    }
    KN.ui.whenFields(wrap);
    $(".js-on").addEventListener("change", () => {
      const d = $(".js-on").value;
      if (d !== st.bookedOn) put({ bookedOn: d }, d ? `予約日：${sayDay(d)}` : "予約日を削除しました");
    });
    paint();
    return wrap;
  }

  function timelyPart(k, today) {
    const cards = KN.socialSeed.cards, by = new Map(cards.map((c) => [c.id, c]));
    const list = timely(KN.socialRules.suggestionsOf(S().ruleCtx(), today), k, cards);
    if (!list.length) return null;
    const sec = node(html`<section class="sc-part sc-kid-timely" aria-label="今の時期"><h2 class="sc-h"><span>今の時期</span></h2></section>`);
    /* 行の文法（AUDIT A2）：日付の塊（「あと◯日」は塊が言う）・題・副に始まりと予約と付き添い、右は「公式」だけ。 */
    sec.append(F().days(list.map((x) => {
      const c = by.get(x.cardId), d = x.dueDate || x.startDate;
      const tags = [x.startDate <= today ? (x.left > 14 ? `あと${x.left}日` : "") : `${sayDay(x.startDate)}から`,
        x.booked ? (x.bookedOn ? `予約 ${sayDay(x.bookedOn)}` : "予約済み") : "", x.escort ? `付き添い：${OWNER[x.escort] || x.escort}` : ""];
      const li = F().row({ title: x.title, sub: tags.filter(Boolean).join("・"), end: false, go: () => S().suggSheet(x), attrs: { card: x.cardId } });
      if (c && c.source) li.append(node(html`<a class="sc-src sc-row-src" href="${c.source}" target="_blank" rel="noopener noreferrer">公式</a>`));
      return [d, li];
    }), today));
    return sec;
  }

  function playPart(k, rows, today) {
    const basis0 = k.childInfo && k.childInfo.shichigosanBasis === "kazoe" ? "kazoe" : "man";
    const items = PLAYBOOKS.map((pb) => ({ pb, ev: playEvent(pb.id, k, rows, today, basis0) })).filter((x) => x.ev).sort((a, b) => String(a.ev.date).localeCompare(String(b.ev.date)));
    if (!items.length) return null;
    const sec = node(html`<section class="sc-part sc-kid-play" aria-label="行事の段取り"><h2 class="sc-h"><span>行事の段取り</span></h2></section>`);
    sec.append(F().years(items.map(({ pb, ev }) => [ev.date, F().row({ title: ev.label, go: () => playSheet(k, pb, rows, today, basis0), attrs: { play: pb.id } })]), today));
    return sec;
  }

  function playSheet(k, pb, rows, today, basis0) {
    let basis = basis0;
    const body = node(html`<div class="sc-form sc-plan" data-play="${pb.id}"><div class="field" hidden><span class="field-label">数え方</span><div class="js-basis"></div></div>
      <div class="field"><span class="field-label">当日</span><span class="field-out js-ev"></span></div><div class="js-steps"></div></div>`);
    const $ = (q) => body.querySelector(q);
    const paint = () => {
      const ev = playEvent(pb.id, k, rows, today, basis);
      $(".js-ev").textContent = ev ? `${ev.label}・${sayDay(ev.date)}` : "日付は未定です";
      $(".js-steps").replaceChildren(...(ev ? [F().years(playSteps(pb, ev.date).map((x) => [x.date, F().row({ title: x.text, sub: x.owner ? OWNER[x.owner] : "", end: false, cls: `sc-step-row${x.date < today ? " is-past" : ""}` })]), today)] : []));
    };
    if (pb.basis) {
      $(".js-basis").parentElement.hidden = false;
      const paintBasis = () => KN.ui.chipRow($(".js-basis"), [{ id: "man", label: "満年齢" }, { id: "kazoe", label: "数え年" }], {
        activeId: basis, onPick: (id) => { basis = id; KN.motion.fire("select"); paintBasis(); paint(); },
      });
      paintBasis();
    }
    paint();
    /* 節句は二年目から「初」が付かない。 */
    const ev0 = pb.id === "sekku" && playEvent(pb.id, k, rows, today, basis);
    return KN.ui.sheet({ title: `${k.displayName || "子ども"}の${ev0 && !/^初/.test(ev0.label) ? "節句" : pb.name}`, content: body });
  }

  /** alone（その段だけの頁）で空なら、絵と「〜はありません」。 */
  function circlePart(k, alone) {
    const today = KN.util.todayKey(), people = L().list("people"), { now, past } = circleOf(people, k.id);
    const name = new Map(people.map((p) => [p.id, p.displayName]));
    const sec = node(html`
      <section class="sc-part sc-circle" aria-label="先生・友だち">
        <h2 class="sc-h"><span>先生・友だち</span>
          ${now.some((x) => x.c.kind === "teacher") ? html`<button type="button" class="btn btn-soft btn-sm sc-h-btn js-class-change"><span>クラス替え</span></button>` : ""}</h2>
      </section>
    `);
    const cc = sec.querySelector(".js-class-change");
    if (cc) cc.addEventListener("click", () => {
      const ch = classChange(people, k.id, today);
      for (const x of ch) L().update("people", x.id, { circles: x.circles });
      KN.motion.fire("save");
      KN.ui.toast("先生を「前のクラス」に移動しました", { action: { label: "元に戻す", onClick: () => ch.forEach((x) => L().update("people", x.id, { circles: x.was })) } });
    });
    const row = ({ p, c }) => {
      const tag = c.kind === "guardian" ? (c.of && name.get(c.of) ? `${name.get(c.of)}の保護者` : "") : c.cls || "";
      return S().withMenu(F().row({ lead: F().face(p, 40), title: p.displayName || "名前なし", sub: [circleKind(c.kind), tag].filter(Boolean).join("・"),
        go: () => circleSheet(k, p), attrs: { id: p.id, kind: c.kind } }), () => KN.socialMenus.person(p.id, () => circleSheet(k, p)));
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
    if (alone && !now.length && !past.length) sec.append(S().emptyOf("kids", "先生・友だちの登録はありません"));
    return sec;
  }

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
        <div class="field is-wrap js-of-f"><span class="field-label">だれの<wbr>保護者</span><div class="js-of"></div></div>
        ${was ? html`<div class="field is-wrap"><span class="field-label">前の<wbr>クラス</span><div class="js-past"></div></div>` : ""}
      </div>
    `);
    const $ = (q) => body.querySelector(q);
    const paint = () => {
      KN.ui.chipRow($(".js-kind"), CIRCLE_KINDS, { activeId: kind, onPick: (id) => { kind = id; KN.motion.fire("select"); paint(); } });
      $(".js-cls-f").hidden = kind === "guardian";
      $(".js-of-f").hidden = kind !== "guardian";
      if (!$(".js-of-f").hidden) {
        KN.ui.chipRow($(".js-of"), pals.map((x) => ({ id: x.p.id, label: x.p.displayName })), { activeId: of, onPick: (id) => { of = of === id ? null : id; KN.motion.fire("select"); paint(); } });
        /* 友だちがまだ居なければ、ここで名前だけの友だちを作る。 */
        S().addChip($(".js-of"), { what: "友だち", kind: "people", place: false, extra: { roles: ["friend"], circles: [{ childId: k.id, kind: "friend" }] }, skip: () => (p ? [p.id] : []),
          then: (it) => { if (!pals.some((x) => x.p.id === it.id)) pals.push({ p: it.rec, c: circleOne(it.rec, k.id) || {} }); } }, (it) => { of = it.id; paint(); });
      }
      const pe = $(".js-past");
      if (pe) KN.ui.chipRow(pe, [{ id: "no", label: "現在" }, { id: "yes", label: "前のクラス" }], { activeId: past ? "yes" : "no", onPick: (id) => { past = id === "yes"; KN.motion.fire("select"); paint(); } });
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
    return S().formSheet({ kind: "people", id: p ? p.id : null, title: `${k.displayName || "子ども"}の先生・友だち`, body, read, first: $(".js-name") });
  }

  function face() {
    const kids = kidsOf(L().list("people"));
    if (!kids.length) {
      const e = S().emptyOf("kids");
      const b = node(html`<button type="button" class="btn btn-primary sc-start js-add-kid">子どもを追加</button>`);
      b.addEventListener("click", () => addKid());
      e.append(b);
      return e;
    }
    if (!kids.some((k) => k.id === kidId)) kidId = kids[0].id;
    const sec = kidSec;
    const wrap = node(html`<div class="sc-kids"><div class="sc-lens js-kid"></div><div class="js-kid-body"></div></div>`);
    const pick = wrap.querySelector(".js-kid"), body = wrap.querySelector(".js-kid-body");
    pick.hidden = kids.length < 2 || !!sec;
    const paint = () => body.replaceChildren(...kidParts(kids.find((k) => k.id === kidId), sec));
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

  /** 下の帯の＋で足せるもの（出ている段だけ。[字, 絵, 開く]。AUDIT A5）。誕生日待ちの頁は無し。 */
  function adds() {
    const kids = kidsOf(L().list("people")), k = kids.find((x) => x.id === kidId) || kids[0], sec = kidSec, want = (x) => !sec || sec === x;
    if (!k || (!ok(k.birthDate) && (want("plan") || want("future")))) return [];
    const today = KN.util.todayKey();
    return [want("circle") && ["先生・友だち", "users-three", () => circleSheet(k, null)], want("words") && ["ことば", "quote", () => wordSheet(k, null)],
      !sec && ["もらった物", "gift", () => S().giftSheet(null, { direction: "received", nameOn: "child", childId: k.id, occasion: occNow(today), date: today })],
      !sec && ["ほしい物", "heart", () => wishSheet(k, -1)]].filter(Boolean);
  }

  function addKid() {
    const self = L().list("people").find((p) => hasRole(p, "self"));
    S().personSheet(null, { roles: ["child"], ...(self && self.householdId ? { householdId: self.householdId } : {}) });
  }

  /* 子どもの記録の四つ（子の人の頁の札から一つずつ開く。REDESIGN 4節）。sec が無ければ全部（子どもの面）。 */
  const SECS = [["words", "ことばの記録", "quote"], ["circle", "先生・友だち", "users-three"], ["plan", "節目と行事", "flag"], ["future", "入学・卒業の年", "steps"]];
  let kidSec = null;
  function open(id, sec) { kidId = id; kidSec = sec; S().toFace("kids"); }
  /** いまの子と段（social の来た道に残し、戻ったら戻す）。引数なしで読む。 */
  function at(v) { if (v === undefined) return { id: kidId, sec: kidSec }; if (v) kidId = v.id; kidSec = v ? v.sec : null; return null; }

  function kidParts(k, sec) {
    const today = KN.util.todayKey(), U = V(), want = (x) => !sec || sec === x;
    const rows = plan(k, today), next = nextMark(rows);
    /* 左の列に年（大きな数字と単位。か月は下に）。 */
    const age = /^(\d+)(歳|か月)(.*)$/.exec(U.ageText(k, today)), school = U.schoolText(k, today);
    const card = sec ? node(html`<div></div>`) : node(html`
      <section class="sc-part sc-kid" data-id="${k.id}" aria-label="${k.displayName || "子ども"}">
        <button type="button" class="card sc-kid-card js-open">
          <span class="sc-kid-name">${k.displayName || "名前なし"}</span>
          ${age ? html`<span class="sc-kid-age"><b>${age[1]}</b>${age[2]}<small>${age[3]}</small></span>` : ""}
          ${school ? html`<span class="sc-kid-facts">${school}</span>` : ""}
          ${next ? html`<span class="sc-kid-next">次：${next.label}・${whenText(next)}</span>` : ""}
        </button>
      </section>
    `);
    if (!sec) card.querySelector(".js-open").addEventListener("click", () => S().personSheet(k.id));
    const parts = sec ? [] : [card];
    if (!ok(k.birthDate) && (want("plan") || want("future"))) {
      const b = node(html`<button type="button" class="btn btn-soft sc-start js-birth">誕生日を登録</button>`);
      b.addEventListener("click", () => S().personSheet(k.id));
      b.classList.toggle("sc-pad", !!sec);
      if (!sec) { card.append(b); return parts; }
      return [b];
    }
    const end = U.addDays(today, 730);
    const near = rows.filter((x) => x.date <= end), far = rows.filter((x) => x.date > end && x.kind === "mark");
    if (want("plan")) parts.push(timelyPart(k, today));
    if (want("plan") && near.length) {
      /* 年の見出しと日付の塊（日の分からないものは月の塊）・題・準備は灰の丸薬と何の準備か（朱は要ることだけ。AUDIT A2）。 */
      const sec = node(html`<section class="sc-part sc-kid-plan" aria-label="節目と準備"><h2 class="sc-h"><span>節目と準備</span></h2></section>`);
      const rowOf = (x) => F().row({ title: x.label, sub: x.kind === "prep" ? x.of : "", pill: x.kind === "prep" && ["準備", "none"], attrs: { kind: x.kind } });
      sec.append(F().years(near.map((x) => [x.date, rowOf(x)]), today));
      for (const x of near.filter((x) => x.approx)) sec.querySelector(`.sc-dblock[data-date="${x.date}"]`)?.replaceWith(F().mblock(x.date, today));
      parts.push(sec);
    }
    if (want("plan")) parts.push(playPart(k, rows, today));
    if (want("future") && far.length) {
      const sec = node(html`<section class="sc-part sc-kid-far" aria-label="将来"><h2 class="sc-h"><span>将来</span></h2><ul class="card sc-rows"></ul></section>`);
      sec.lastChild.append(...far.map((x) => F().row({ lead: F().mblock(x.date, today), title: x.label, sub: /\d歳/.test(x.label) ? "" : `${U.ageOn(k.birthDate, x.date)}歳` })));
      parts.push(sec);
    }
    if (want("circle")) parts.push(circlePart(k, !!sec));
    if (want("words")) parts.push(wordsPart(k, !!sec));
    if (!sec) parts.push(giftPart(k), wishPart(k));
    return parts.filter(Boolean);
  }

  const yen = (n) => `${Number(n).toLocaleString("ja-JP")}円`;
  /* 足すときの行事の見当（1月お年玉・12月クリスマス）。 */
  const occNow = (today) => (today.slice(5, 7) === "01" ? "お年玉" : today.slice(5, 7) === "12" ? "クリスマス" : "誕生日");

  function giftPart(k) {
    const today = KN.util.todayKey();
    const kids = kidsOf(L().list("people"));
    const byId = new Map(L().list("people").map((p) => [p.id, p]));
    const years = giftYears(giftsOf(L().list("gifts"), k, kids.length));
    const gift = (g, o) => S().withMenu(F().row(o), (li) => KN.socialMenus.fact({ kind: "gift", id: g.id, rec: g, date: g.date }, li));
    const sec = node(html`
      <section class="sc-part sc-kid-gifts" aria-label="もらった物">
        <h2 class="sc-h"><span>もらった物</span></h2>
      </section>
    `);
    for (const y of years) {
      const box = node(html`
        <div class="sc-week" data-year="${y.year}">
          <h3 class="sc-wk-h">${y.year ? `${+y.year}年` : "日付なし"}${y.total ? html`<span class="sc-tag">${yen(y.total)}${y.unused ? `・使い道未定 ${yen(y.unused)}` : ""}</span>` : ""}</h3>
          <ul class="card sc-rows"></ul>
        </div>
      `);
      const ul = box.querySelector(".sc-rows");
      for (const g of y.list) {
        const from = (g.personIds || []).map((id) => (byId.get(id) || {}).displayName).filter(Boolean).join("・");
        const occ = g.occasion && g.occasion !== "その他" && g.occasion !== g.item ? g.occasion : "";
        ul.append(gift(g, { lead: ok(g.date) ? F().dblock(g.date, today) : null, title: [occ, g.item].filter(Boolean).join(" ") || g.occasion || "贈り物",
          sub: [from, String(g.use || "").trim() && `→ ${g.use}`].filter(Boolean).join("・"), end: typeof g.amount === "number" ? yen(g.amount) : null,
          go: () => S().giftSheet(g.id), attrs: { id: g.id } }));
      }
      sec.append(box);
    }
    return sec;
  }

  function wishPart(k) {
    const list = (Array.isArray(k.wishes) ? k.wishes : []).map((w, i) => ({ w, i })).filter((x) => x.w && x.w.text && !x.w.done);
    const sec = node(html`
      <section class="sc-part sc-wishes" aria-label="ほしい物">
        <h2 class="sc-h"><span>ほしい物</span></h2>
      </section>
    `);
    if (!list.length) return sec;
    const ul = node(html`<ul class="card sc-rows"></ul>`);
    for (const { w, i } of list) {
      ul.append(S().withMenu(F().row({ title: w.text, sub: String(w.by || "").trim(), go: () => wishSheet(k, i), attrs: { i: String(i) } }), () => KN.socialMenus.wish(k.id, w)));
    }
    const copy = node(html`<button type="button" class="btn btn-soft sc-start js-wish-copy">送る文章をコピー</button>`);
    copy.addEventListener("click", () => {
      const fresh = L().get("people", k.id) || k;
      KN.util.copy(wishText(fresh, KN.util.todayKey()), { show: true }).then((done) => { if (done) KN.ui.toast("コピーしました"); });
    });
    sec.append(ul, copy);
    return sec;
  }

  function wishSheet(k, i) {
    const was = Array.isArray(k.wishes) ? k.wishes : [];
    const w = i >= 0 ? was[i] : null;
    const body = node(html`
      <div class="sc-form sc-wish">
        <label class="field"><span class="field-label">品物</span>
          ${KN.ui.line("js-text", w && w.text, "next")}</label>
        <label class="field"><span class="field-label">URL</span>
          <input class="input js-url" value="${(w && w.url) || ""}" inputmode="url" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">用意<wbr>する人</span>
          <input class="input js-by" value="${(w && w.by) || ""}" autocomplete="off" enterkeyhint="done"></label>
      </div>
    `);
    const foot = node(html`
      <div class="btn-row">
        ${w ? html`<button class="btn btn-soft js-done">もらった</button>` : ""}
        <button class="btn btn-soft js-cancel grow">キャンセル</button>
        <button class="btn btn-primary js-ok grow">${w ? "保存" : "追加"}</button>
      </div>
    `);
    const $ = (q) => body.querySelector(q);
    const h = KN.ui.sheet({ title: `${k.displayName || "子ども"}のほしい物`, content: body, footer: foot, guard: true, edit: !!w, as: "dialog", draft: { kind: "social", id: ["wish", k.id, i] } });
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
      put(w ? was.map((x, j) => (j === i ? one : x)) : [...was, one], w ? "保存しました" : "ほしい物に追加しました");
    }
    $(".js-text").addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); $(".js-url").focus(); } });
    $(".js-by").addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); submit(); } });
    foot.querySelector(".js-ok").addEventListener("click", submit);
    foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
    const done = foot.querySelector(".js-done");
    /* もらったら、だれから・お礼を残せるよう、もらった物の紙をそのまま開く（ほしい物は済にしてから）。 */
    if (done) done.addEventListener("click", () => {
      const today = KN.util.todayKey();
      put(was.map((x, j) => (j === i ? { ...x, done: true } : x)), "「もらった物」に移動しました");
      S().giftSheet(null, { direction: "received", nameOn: "child", childId: k.id, item: w.text, url: w.url || "", occasion: occNow(today), date: today });
    });
    if (!w) setTimeout(() => $(".js-text").focus(), 0);
  }

  function wordsPart(k, alone) {
    const today = KN.util.todayKey();
    const list = wordsOf(L().list("words"), k.id), trend = vocab(list, today);
    const n = trend.length ? trend[trend.length - 1].n : 0;
    const sec = node(html`
      <section class="sc-part sc-words" aria-label="ことばの記録">
        <h2 class="sc-h"><span>ことば</span>${n ? html`<span class="sc-n">${`語彙数 ${n}`}</span>` : ""}</h2>
      </section>
    `);
    if (trend.length > 1) {
      const max = Math.max(...trend.map((x) => x.n)) || 1;
      const box = node(html`<ul class="card sc-rows sc-vocab" aria-label="語彙数の推移"></ul>`);
      for (const x of trend.slice(-12)) {
        box.append(node(html`
          <li class="sc-row" data-ym="${x.ym}">
            <span class="sc-bar-m">${`${+x.ym.slice(0, 4) === +today.slice(0, 4) ? "" : `${+x.ym.slice(0, 4)}年`}${+x.ym.slice(5)}月`}</span>
            <span class="sc-bar"><span class="sc-bar-fill" style="width:${String(Math.max(2, Math.round((x.n / max) * 100)))}%"></span></span>
            <span class="sc-bar-n">${String(x.n)}</span>
          </li>
        `));
      }
      sec.append(box);
    }
    if (!list.length) { if (alone) sec.append(S().emptyOf("kids", "ことばの記録はありません")); return sec; }
    /* 日付の塊（年をまたげば年の見出し）・ことば・種類（AUDIT A2）。 */
    const rowsOf = (xs) => { const w = F().years(xs.map((w) => [w.date, S().withMenu(F().row({ title: w.text, sub: kindLabel(w.kind), go: () => wordSheet(k, w), attrs: { id: w.id, kind: w.kind } }), () => KN.socialMenus.word(k, w))]), today);
      w.classList.add("sc-word-rows"); return w; };
    sec.append(rowsOf(list.slice(0, 10)));
    if (list.length > 10) {
      const more = node(html`<details class="set-more sc-more"><summary>${`ほか${list.length - 10}件`}</summary></details>`);
      more.append(rowsOf(list.slice(10)));
      sec.append(more);
    }
    return sec;
  }

  function wordSheet(k, w) {
    let kind = (w && w.kind) || "word";
    const body = node(html`
      <div class="sc-form sc-word">
        <label class="field"><span class="field-label">ことば</span>
          ${KN.ui.line("js-text", w && w.text, "next")}</label>
        <div class="field is-wrap"><span class="field-label">種類</span><div class="js-kind"></div></div>
        <label class="field"><span class="field-label">日付</span>
          <input class="input js-date" value="${(w && w.date) || ""}" placeholder="12/24・2026/12/24" autocomplete="off" enterkeyhint="next"></label>
        <label class="field"><span class="field-label">メモ</span>
          ${KN.ui.line("js-memo", w && w.memo)}</label>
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
      const day = V().parseDay($(".js-date").value, KN.util.todayKey(), true);
      if (!day) { $(".js-date").focus(); KN.ui.toast("日付を読み取れませんでした"); return null; }
      return { childId: k.id, text, kind, date: day.date || KN.util.todayKey(), memo: $(".js-memo").value.trim() };
    };
    return S().formSheet({ kind: "words", id: w ? w.id : null, title: `${k.displayName || "子ども"}のことば`, body, read, first: $(".js-text"), draft: () => ({ childId: k.id }) });
  }


  KN.socialKids = { adds, circleOf, classChange, CIRCLE_KINDS, circleSheet, timely, PLAYBOOKS, playEvent, playSteps, careBlock, kidsOf, plan, nextMark, face, kidParts, addKid, SECS, open, at, sec: () => kidSec, leave: () => { kidSec = null; }, WORD_KINDS, wordsOf, vocab, wordSheet, giftsOf, giftYears, wishText, wishSheet };
})();
