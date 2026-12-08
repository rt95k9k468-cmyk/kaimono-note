/* =========================================================
   くらしノート — social の計算（画面を持たない）
   日付の計算は docs/social/PLAN.md §5.2（試験は tests/social.js）、呼び方と別名の照合は docs/social/data.md。
   日はみな 'YYYY-MM-DD' の文字列で受け渡す（時差に触れないよう UTC の暦で数える）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;

  /* ---------------- 日付 ---------------- */

  const pad = (n) => String(n).padStart(2, "0");
  const keyOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  function parts(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
    return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  }
  const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  function addDays(key, n) {
    const p = parts(key);
    if (!p) return "";
    const t = new Date(Date.UTC(p.y, p.m - 1, p.d + n));
    return keyOf(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  /** その年のその月日。2/29 は平年なら 3/1（前日の 2/28 に年を取る）。 */
  function sameDayIn(key, y) {
    const p = parts(key);
    if (!p) return "";
    return p.m === 2 && p.d === 29 && !isLeap(y) ? keyOf(y, 3, 1) : keyOf(y, p.m, p.d);
  }

  /** 満年齢。誕生日の前日に一つ加わる（年齢計算に関する法律。学年の境目も同じ扱い）。 */
  function ageOn(birth, on) {
    const b = parts(birth), o = parts(on);
    if (!b || !o || on < birth) return null;
    return o.y - b.y - (on < addDays(sameDayIn(birth, o.y), -1) ? 1 : 0);
  }
  /** 満の月齢（年齢と同じく前日に加わる）。 */
  function monthsOn(birth, on) {
    const b = parts(birth), o = parts(addDays(on, 1));
    if (!b || !o || on < birth) return null;
    const dim = new Date(Date.UTC(o.y, o.m, 0)).getUTCDate();
    return (o.y - b.y) * 12 + (o.m - b.m) - (o.d < Math.min(b.d, dim) ? 1 : 0);
  }
  /** 年度（4月はじまり）。 */
  const fiscalYear = (on) => { const o = parts(on); return o ? (o.m >= 4 ? o.y : o.y - 1) : null; };
  /** 小学校の入学年。04-01 生まれまでは生年＋6、04-02 からは＋7。 */
  function entryYear(birth) {
    const b = parts(birth);
    if (!b) return null;
    return b.y + (pad(b.m) + pad(b.d) <= "0401" ? 6 : 7);
  }
  /** 年度 FY のクラス年齢（保育。0〜5、外れは null）。 */
  function classAge(birth, fy) {
    const e = entryYear(birth), n = e == null ? null : fy - e + 6;
    return n != null && n >= 0 && n <= 5 ? n : null;
  }
  /** 年度 FY の学年（1〜6 小・7〜9 中・10〜12 高、外れは null）。 */
  function grade(birth, fy) {
    const e = entryYear(birth), n = e == null ? null : fy - e + 1;
    return n != null && n >= 1 && n <= 12 ? n : null;
  }
  /** 数え年。 */
  const kazoe = (birth, y) => { const b = parts(birth); return b ? y - b.y + 1 : null; };
  /** 満（その年に満◯歳になる）か数えかで、◯歳の年。 */
  function yearOfAge(birth, age, basis) {
    const b = parts(birth);
    return b ? b.y + age - (basis === "kazoe" ? 1 : 0) : null;
  }

  /** 七五三の候補（女 3・7、男 3・5。性別が無ければ三つとも）。当日の目安は 11-15、写真館は180日前から。 */
  function shichigosan(birth, sex, basis) {
    if (!parts(birth)) return [];
    const ages = sex === "female" ? [3, 7] : sex === "male" ? [3, 5] : [3, 5, 7];
    return ages.map((age) => {
      const y = yearOfAge(birth, age, basis), date = keyOf(y, 11, 15);
      return { age, year: y, date, bookFrom: addDays(date, -180) };
    });
  }

  /** 年忌。一周忌＝命日＋1年、n回忌（n≥3）＝命日の年＋(n−1)年。 */
  const MEMORIAL = [1, 3, 7, 13, 17, 23, 27, 33];
  function memorials(death) {
    const d = parts(death);
    if (!d) return [];
    return MEMORIAL.map((n) => ({ nth: n, date: sameDayIn(death, d.y + (n === 1 ? 1 : n - 1)) }));
  }

  /** 長寿の祝い。満なら生年＋年齢、数えなら生年＋年齢−1。 */
  const LONGEVITY = [[60, "還暦"], [70, "古希"], [77, "喜寿"], [80, "傘寿"], [88, "米寿"], [90, "卒寿"],
    [99, "白寿"], [100, "百寿"]];
  function longevity(birth, basis) {
    if (!parts(birth)) return [];
    return LONGEVITY.map(([age, name]) => ({ age, name, year: yearOfAge(birth, age, basis) }));
  }

  /** 第n曜日（month は 1〜12、weekday は 0＝日）。 */
  function nthWeekday(y, month, weekday, nth) {
    const first = new Date(Date.UTC(y, month - 1, 1)).getUTCDay();
    const d = 1 + ((weekday - first + 7) % 7) + (nth - 1) * 7;
    return d <= new Date(Date.UTC(y, month, 0)).getUTCDate() ? keyOf(y, month, d) : "";
  }
  const mothersDay = (y) => nthWeekday(y, 5, 0, 2);
  const fathersDay = (y) => nthWeekday(y, 6, 0, 3);
  const keiroDay = (y) => nthWeekday(y, 9, 1, 3);

  /** 誕生日の欄を読む：「2020/4/1」「2020-04-01」「◯年◯月◯日」「20200401」→ birthDate、
      「4/1」「4月1日」→ 年なしの birthMonthDay。空なら両方 null、読めなければ null。 */
  function parseBirth(s) {
    const t = String(s || "").normalize("NFKC").trim();
    if (!t) return { birthDate: null, birthMonthDay: null };
    const ymd = /^(\d{4})\D+(\d{1,2})\D+(\d{1,2})\D*$/.exec(t) || /^(\d{4})(\d{2})(\d{2})$/.exec(t);
    const md = !ymd && /^(\d{1,2})\D+(\d{1,2})\D*$/.exec(t);
    const [y, m, d] = ymd ? [+ymd[1], +ymd[2], +ymd[3]] : md ? [2000, +md[1], +md[2]] : [];
    if (!m || m > 12 || !d || d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null;
    return ymd ? { birthDate: keyOf(y, m, d), birthMonthDay: null } : { birthDate: null, birthMonthDay: `${pad(m)}-${pad(d)}` };
  }

  /* ---------------- 人の表示 ---------------- */

  /** 年齢の短い字（年が分からない・亡くなった人は ""）。3歳まではか月も。 */
  function ageText(p, on) {
    if (!p || p.deathDate || !parts(p.birthDate)) return "";
    const a = ageOn(p.birthDate, on);
    if (a == null) return "";
    if (a >= 3) return `${a}歳`;
    const m = monthsOn(p.birthDate, on);
    return a < 1 ? `${m}か月` : `${a}歳${m - a * 12}か月`;
  }
  const CLASS = ["0歳児", "1歳児", "2歳児", "年少", "年中", "年長"];
  /** クラス・学年の短い字（保育のクラス年齢か、小1〜高3。外れは ""）。 */
  function schoolText(p, on) {
    if (!p || p.deathDate || !parts(p.birthDate)) return "";
    const fy = fiscalYear(on), g = grade(p.birthDate, fy);
    if (g) return g <= 6 ? `小${g}` : g <= 9 ? `中${g - 6}` : `高${g - 9}`;
    const c = classAge(p.birthDate, fy);
    return c == null ? "" : CLASS[c];
  }
  /** 誕生日の月日（'MM-DD'。年が分からない人は birthMonthDay から）。 */
  function monthDay(p) {
    const b = p && parts(p.birthDate);
    if (b) return `${pad(b.m)}-${pad(b.d)}`;
    return p && /^\d{2}-\d{2}$/.test(p.birthMonthDay || "") ? p.birthMonthDay : "";
  }

  /* ---------------- 呼び方 ----------------
     relations の一件 { toPersonId: B, kind } は「B は この人の kind」。逆向きは書かずに読む（片方だけ直して食い違わない）。
     役（roles）の self・spouse・child も線にする：自分と配偶者は夫婦、子は二人の子。 */
  const INV = { parent: "child", child: "parent", spouse: "spouse", sibling: "sibling" };
  const hasRole = (p, r) => Array.isArray(p.roles) && p.roles.includes(r);
  function graph(people) {
    const live = (people || []).filter((p) => p && p.id && !p.deletedAt);
    const byId = new Map(live.map((p) => [p.id, p]));
    const g = new Map(live.map((p) => [p.id, []]));
    const link = (a, b, k) => {
      if (a === b || !byId.has(a) || !byId.has(b) || !INV[k]) return;
      if (!g.get(a).some((e) => e.to === b)) g.get(a).push({ to: b, kind: k });
      if (!g.get(b).some((e) => e.to === a)) g.get(b).push({ to: a, kind: INV[k] });
    };
    for (const p of live) for (const r of Array.isArray(p.relations) ? p.relations : []) {
      if (r) link(p.id, r.toPersonId, r.kind);
    }
    const self = live.find((p) => hasRole(p, "self")) || null;
    const spouse = live.find((p) => hasRole(p, "spouse")) || null;
    if (self && spouse) link(self.id, spouse.id, "spouse");
    const kids = live.filter((p) => hasRole(p, "child"));
    for (const c of kids) { if (self) link(c.id, self.id, "parent"); if (spouse) link(c.id, spouse.id, "parent"); }
    return { g, byId, self, spouse, kids };
  }

  /** 見る人から相手までの近い道（{ kind, id } の列。4歩まで）。 */
  function pathOf(G, from, to) {
    if (from === to || !G.byId.has(from) || !G.byId.has(to)) return null;
    const prev = new Map([[from, null]]), depth = new Map([[from, 0]]), q = [from];
    while (q.length && !prev.has(to)) {
      const id = q.shift();
      if (depth.get(id) >= 4) continue;
      for (const e of G.g.get(id)) {
        if (prev.has(e.to)) continue;
        prev.set(e.to, { from: id, kind: e.kind });
        depth.set(e.to, depth.get(id) + 1);
        q.push(e.to);
      }
    }
    if (!prev.has(to)) return null;
    const steps = [];
    for (let c = to; prev.get(c); c = prev.get(c).from) steps.unshift({ kind: prev.get(c).kind, id: c, from: prev.get(c).from });
    return fold(steps);
  }
  /* 回り道を縮める：親の子＝きょうだい、子の親＝配偶者、きょうだいの親＝親、きょうだいのきょうだい＝きょうだい、
     配偶者の子＝子、子のきょうだい＝子。 */
  const SHORT = { "parent.child": "sibling", "child.parent": "spouse", "sibling.parent": "parent",
    "sibling.sibling": "sibling", "spouse.child": "child", "child.sibling": "child" };
  function fold(steps) {
    for (let i = 0; i < steps.length - 1;) {
      const k = SHORT[steps[i].kind + "." + steps[i + 1].kind];
      if (k) { steps.splice(i, 2, { kind: k, id: steps[i + 1].id, from: steps[i].from }); i = Math.max(0, i - 1); } else i++;
    }
    return steps;
  }

  /* 男・女・分からない の三つ。きょうだいは「上|下」。 */
  const ADULT = {
    spouse: ["夫", "妻", "配偶者"], parent: ["父", "母", "親"], child: ["息子", "娘", "子"],
    sibling: ["兄|弟", "姉|妹", "きょうだい"],
    "parent.parent": ["祖父", "祖母", "祖父母"], "parent.parent.parent": ["曽祖父", "曽祖母", "曽祖父母"],
    "child.child": ["孫", "孫", "孫"], "child.child.child": ["ひ孫", "ひ孫", "ひ孫"],
    "parent.sibling": ["おじ", "おば", "おじ・おば"], "parent.sibling.child": ["いとこ", "いとこ", "いとこ"],
    "sibling.child": ["甥", "姪", "甥・姪"], "spouse.sibling.child": ["甥", "姪", "甥・姪"],
    "spouse.parent": ["義父", "義母", "義理の親"], "spouse.sibling": ["義兄|義弟", "義姉|義妹", "義理のきょうだい"],
    "child.spouse": ["義理の息子", "義理の娘", "子の配偶者"],
  };
  const KID = {
    parent: ["お父さん", "お母さん", "親"], sibling: ["お兄ちゃん|弟", "お姉ちゃん|妹", "きょうだい"],
    "parent.parent": ["おじいちゃん", "おばあちゃん", "祖父母"],
    "parent.parent.parent": ["ひいおじいちゃん", "ひいおばあちゃん", "曽祖父母"],
    "parent.sibling": ["おじさん", "おばさん", "おじ・おば"], "parent.sibling.spouse": ["おじさん", "おばさん", "おじ・おば"],
    "parent.sibling.child": ["いとこ", "いとこ", "いとこ"],
  };
  function pick(row, target, from) {
    const s = row[target.sex === "male" ? 0 : target.sex === "female" ? 1 : 2];
    if (!s.includes("|")) return s;
    /* 上か下かは生まれた日で。どちらか分からなければ「きょうだい」の形。 */
    const a = parts(target.birthDate) && target.birthDate, b = from && parts(from.birthDate) && from.birthDate;
    if (!a || !b || a === b) return row[2];
    return s.split("|")[a < b ? 0 : 1];
  }
  function termOf(G, steps, table) {
    if (!steps || !steps.length) return "";
    const key = steps.map((s) => s.kind).join(".");
    const last = steps[steps.length - 1];
    if (table[key]) return pick(table[key], G.byId.get(last.id), G.byId.get(last.from));
    if (ADULT[key] && table !== ADULT) return pick(ADULT[key], G.byId.get(last.id), G.byId.get(last.from));
    /* 一語が無ければ「母の妹」のようにつなぐ（頭の一歩は見る人の言い方、残りはその人から見た言い方）。 */
    const head = termOf(G, steps.slice(0, 1), table), rest = termOf(G, steps.slice(1), ADULT);
    return head && rest ? `${head}の${rest}` : "";
  }

  /** viewer から見た target の呼び方（線が無ければ ""）。子（役 child）から見るときは子どもの言い方。 */
  function kin(people, viewerId, targetId, G) {
    G = G || graph(people);
    const v = G.byId.get(viewerId);
    if (!v) return "";
    return termOf(G, pathOf(G, viewerId, targetId), hasRole(v, "child") ? KID : ADULT);
  }

  /** viewer から見た target の道の名（縮めたあとの "parent"・"sibling.child" ほか。無ければ ""）。家系図の段分けに。 */
  function relKey(people, viewerId, targetId, G) {
    const s = pathOf(G || graph(people), viewerId, targetId);
    return s ? s.map((x) => x.kind).join(".") : "";
  }

  /** 人の詳細に出す呼び方の行：自分・配偶者・子（子どもどうしで同じなら一行に）。 */
  function views(people, targetId) {
    const G = graph(people), out = [];
    for (const v of [G.self, G.spouse]) {
      if (v && v.id !== targetId) {
        const term = kin(people, v.id, targetId, G);
        if (term) out.push({ viewerIds: [v.id], term });
      }
    }
    const kids = new Map();
    for (const c of G.kids) {
      if (c.id === targetId) continue;
      const term = kin(people, c.id, targetId, G);
      if (!term) continue;
      if (!kids.has(term)) kids.set(term, []);
      kids.get(term).push(c.id);
    }
    for (const [term, ids] of kids) out.push({ viewerIds: ids, term, kid: true });
    return out;
  }

  /* ---------------- さがす（名前・ふりがな・別名） ---------------- */

  const fk = (s) => KN.util.foldKana(s);
  /* 呼びかけの「さん・くん・ちゃん・様」は落として探す（「山田さん」→ 山田）。 */
  const bare = (q) => String(q || "").trim().replace(/(さん|くん|君|ちゃん|様|さま)$/, "");

  /** 人をさがす。名前・ふりがな・別名のどれかに含む人を、頭から合う順に。hit は合った字（別名で合ったら別名）。 */
  function findPeople(people, q) {
    const k = fk(bare(q)) || fk(q);
    if (!k) return [];
    const out = [];
    for (const p of people || []) {
      if (!p || p.deletedAt) continue;
      const fields = [p.displayName, p.kana, ...(Array.isArray(p.aliases) ? p.aliases : [])];
      let best = null;
      fields.forEach((f, i) => {
        const at = f ? fk(f).indexOf(k) : -1;
        if (at < 0) return;
        const rank = (at === 0 ? 0 : 2) + (i >= 2 ? 1 : 0);
        if (!best || rank < best.rank) best = { rank, hit: i >= 2 ? f : "" };
      });
      if (best) out.push({ person: p, hit: best.hit, rank: best.rank });
    }
    return out.sort((a, b) => a.rank - b.rank || String(a.person.kana || a.person.displayName)
      .localeCompare(String(b.person.kana || b.person.displayName), "ja"));
  }

  const REGIONS = ["北海道", "東北", "関東", "北陸", "東海", "関西", "中国", "四国", "九州", "沖縄"];

  /* ---------------- 贈答（PLAN.md §2.4・§4 Gift） ---------------- */

  const DIRECTIONS = [{ id: "received", label: "もらった" }, { id: "given", label: "あげた" },
    { id: "planned", label: "予定" }, { id: "idea", label: "アイデア" }];
  const OCCASIONS = ["出産", "結婚", "入園入学", "卒業", "就職", "新築", "見舞い", "快気", "香典", "法事", "お中元", "お歳暮",
    "誕生日", "クリスマス", "お年玉", "初誕生", "七五三", "節句", "長寿", "母の日", "父の日", "敬老の日", "お土産", "お下がり",
    "もてなし", "その他"];
  const NAME_ON = [{ id: "couple", label: "夫婦" }, { id: "self", label: "自分" }, { id: "spouse", label: "妻" },
    { id: "child", label: "子ども" }];
  const WALLETS = [{ id: "shared", label: "共通" }, { id: "self", label: "自分" }, { id: "spouse", label: "妻" }];

  /** 日の欄を読む：「2026/12/24」「12/24」「12月24日」「20261224」→ { date }（年が無ければ today の年）。空は date:null、読めなければ null。 */
  function parseDay(s, today) {
    const t = String(s || "").normalize("NFKC").trim();
    if (!t) return { date: null };
    const ymd = /^(\d{4})\D+(\d{1,2})\D+(\d{1,2})\D*$/.exec(t) || /^(\d{4})(\d{2})(\d{2})$/.exec(t);
    const md = !ymd && /^(\d{1,2})\D+(\d{1,2})\D*$/.exec(t);
    const y0 = +String(today || "").slice(0, 4) || new Date().getFullYear();
    const [y, m, d] = ymd ? [+ymd[1], +ymd[2], +ymd[3]] : md ? [y0, +md[1], +md[2]] : [];
    if (!m || m > 12 || !d || d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null;
    return { date: keyOf(y, m, d) };
  }

  /** 贈答の年（日の年。日が無ければ作った年）。 */
  const giftYear = (g) => +String(g.date || g.createdAt || "").slice(0, 4) || null;

  /** 贈答を絞る。f = { dir, person, house, occasion, year, nameOn, wallet }（無い・null は絞らない）。
      家は、その家に属する相手が一人でもいるか、家そのものに贈ったもの。新しい日の順（日の無いものは先頭）。 */
  function filterGifts(gifts, f, people) {
    const home = new Map((people || []).map((p) => [p.id, p.householdId || null]));
    const ok = (g) => (!f.dir || g.direction === f.dir)
      && (!f.person || (g.personIds || []).includes(f.person))
      && (!f.house || g.householdId === f.house || (g.personIds || []).some((i) => home.get(i) === f.house))
      && (!f.occasion || g.occasion === f.occasion)
      && (!f.year || giftYear(g) === f.year)
      && (!f.nameOn || g.nameOn === f.nameOn)
      && (!f.wallet || g.wallet === f.wallet);
    return (gifts || []).filter(ok).sort((a, b) => {
      if (!a.date !== !b.date) return a.date ? 1 : -1;
      return String(b.date || "").localeCompare(String(a.date || "")) || String(b.createdAt).localeCompare(String(a.createdAt));
    });
  }

  KN.social = {
    REGIONS, DIRECTIONS, OCCASIONS, NAME_ON, WALLETS, parseDay, giftYear, filterGifts, parseBirth, addDays, ageOn, monthsOn, fiscalYear, entryYear, classAge, grade, kazoe, yearOfAge,
    shichigosan, memorials, longevity, nthWeekday, mothersDay, fathersDay, keiroDay,
    ageText, schoolText, monthDay, graph, kin, relKey, views, findPeople,
  };
})();
