/* social の計算（画面なし）。日付は docs/social/PLAN.md §5.2、呼び方・別名は data.md。日は 'YYYY-MM-DD'（時差に触れないよう UTC の暦）。 */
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
  /** 'MM-DD' の y 年の日。2/29 は平年なら 2/28（誕生日・記念日はどの面もこれで引く）。 */
  const onYear = (md, y) => `${y}-${md === "02-29" && !isLeap(y) ? "02-28" : md}`;
  /** その年のその月日。2/29 は平年なら 3/1（年齢の計算：その前日の 2/28 に年を取る。祝う日は onYear）。 */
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

  /** 年忌。一周忌＝命日＋1年、n回忌（n≥3）＝命日の年＋(n−1)年。日は毎年の命日と同じ引き方（onYear）。 */
  const MEMORIAL = [1, 3, 7, 13, 17, 23, 27, 33];
  function memorials(death) {
    const d = parts(death);
    if (!d) return [];
    return MEMORIAL.map((n) => ({ nth: n, date: onYear(death.slice(5), d.y + (n === 1 ? 1 : n - 1)) }));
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

  /** 画面に見せる満の月齢：誕生日の当日に上がる（2/29 は平年なら 2/28。祝う日と同じ）。学齢・行事の計算は法律どおりの ageOn（前日に加わる）のまま。 */
  function monthsSeen(birth, on) {
    const b = parts(birth), o = parts(on);
    if (!b || !o || on < birth) return null;
    return (o.y - b.y) * 12 + (o.m - b.m) - (o.d < Math.min(b.d, new Date(Date.UTC(o.y, o.m, 0)).getUTCDate()) ? 1 : 0);
  }
  /** 年齢の短い字（年が分からない・亡くなった人は ""）。3歳まではか月も。 */
  function ageText(p, on) {
    const m = p && !p.deathDate ? monthsSeen(p.birthDate, on) : null, a = m == null ? null : Math.floor(m / 12);
    return a == null ? "" : a >= 3 ? `${a}歳` : a < 1 ? `${m}か月` : `${a}歳${m - a * 12}か月`;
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

  /** 見る人から広げた道（prev：届いた人 → 一歩前）。相手が見つかるまで広げ、止めた所は図 G に覚えて次の相手で続きから——
      提案は札×人×年ごとに続柄を引くので（人400で daily の組み直し 0.5秒）。広げる順は止めても同じなので、道も毎回広げ直したときと同じ。
      G は組んだあと書き換えない（読むだけ）。 */
  function reach(G, from, to) {
    const memo = G.reach || (G.reach = new Map());
    let r = memo.get(from);
    if (!r) memo.set(from, (r = { prev: new Map([[from, null]]), depth: new Map([[from, 0]]), q: [from], i: 0 }));
    const { prev, depth, q } = r;
    while (r.i < q.length && !prev.has(to)) {
      const id = q[r.i++];
      if (depth.get(id) >= 4) continue;
      for (const e of G.g.get(id)) {
        if (prev.has(e.to)) continue;
        prev.set(e.to, { from: id, kind: e.kind });
        depth.set(e.to, depth.get(id) + 1);
        q.push(e.to);
      }
    }
    return prev;
  }
  /** 見る人から相手までの近い道（{ kind, id } の列。4歩まで）。 */
  function pathOf(G, from, to) {
    if (from === to || !G.byId.has(from) || !G.byId.has(to)) return null;
    const prev = reach(G, from, to);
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

  /* ---- 並び（家族の順。見せ方だけで、記録には書かない） ---- */

  /* 近い家から：わが家・自分の親・配偶者の親・きょうだい・配偶者のきょうだい・独立した子・祖父母・おじ/おば/いとこ。道（relations）が無ければ、家の名と呼び名の字で見る。 */
  const LINE = [["", "spouse"], ["parent"], ["spouse.parent"], ["sibling"], ["spouse.sibling"], ["child"], ["parent.parent", "spouse.parent.parent"], ["parent.sibling", "spouse.parent.sibling"]];
  const LINE_WORDS = [[2, /義理?の?(父|母|両親|実家)/], [4, /義理?の?(兄|姉|弟|妹)/], [6, /祖父|祖母|本家/], [7, /叔|伯|おじさ|おばさ|いとこ|従/], [3, /兄|姉|弟|妹/], [2, /実家/], [1, /両親|お?父|お?母|じい|ばあ/]];
  const KIN_NAME = /^(?:[妻夫父母嫁]方?の)?お?(?:義理?の?)?(?:両親|[父母兄姉弟妹]|祖[父母]|[叔伯][父母]|じい|ばあ|いとこ)[じば]?(?:さん|ちゃん|さま|様|くん)?$/;
  /** 続柄だけで書いた名（おばあちゃん・お義母さん）。友人と決めた人は除く。並べる・まとめる見当にだけ使う。 */
  const kinNamed = (p) => p.tie !== "friend" && KIN_NAME.test(String(p.displayName || "").trim());
  const surname = (p) => (/^(\S+)\s+\S/.exec(String((p && p.displayName) || "")) || [])[1] || "";
  const SEI3 = /^(佐々木|長谷川|五十嵐|久保田|小笠原|大久保|佐久間|小野寺|長谷部|宇佐美|波多野|阿久津|宇都宮|海老原|仲宗根)/;
  /** 名字の見当（人の id → 字）。空けて書いた名はその前。続けて書いた名は、だれかの名字・家の名と頭が同じか、頭の二字が同じ人が居るときだけ。並べる・まとめる見当にだけ使う（名を縮めて出すのには使わない）。 */
  function surnames(people, houses) {
    const at = new Map(people.map((p) => [p.id, surname(p)])), full = (p) => String(p.displayName || "");
    const bare = people.filter((p) => !at.get(p.id) && /^[\u4e00-\u9fff々]{2}(?!の)[\u3040-\u30ff\u4e00-\u9fff々]+$/.test(full(p)));
    const known = [...new Set([...at.values(), ...(houses || []).map((h) => (/^([\u4e00-\u9fff々]{2,3}?)(?:家|の|さん|宅|$)/.exec(h.name || "") || [])[1] || "")])].filter((s) => s.length > 1).sort((a, b) => b.length - a.length);
    for (const p of bare) { const n = full(p), two = (SEI3.exec(n) || [n.slice(0, 2)])[0]; at.set(p.id, known.find((s) => n.startsWith(s) && n.length > s.length) || (bare.some((q) => q !== p && full(q).startsWith(two)) ? two : "")); }
    return at;
  }
  /** 人と家の順。{ homes: [{ house, people }]（近い順、家の中は親から子へ）, at: Map（人の id → 何番め）, seat: Map（家の id → その頭）, sei: Map（名字の見当） }。家の無い人は近い順、つながりの無い人は名前の順で後ろに。どちらも、同じ名字・関係のある人どうしは隣に。 */
  function lineup(people, houses, today, G) {
    G = G || graph(people);
    const me = G.self, seis = surnames(people, houses), sei = surname(me), now = +String(today).slice(0, 4), way = new Map(), rank = new Map();
    const year = (p) => +(/^(\d{4})-/.exec(p.birthDate || "") || [])[1] || now - 20;   // 生まれの分からない人は二十歳とみて、大人の後・子の前
    const near = (key) => { let at = 0, len = -1; LINE.forEach((ks, i) => ks.forEach((k) => { if (k.length > len && (!k || key === k || key.startsWith(k + "."))) { at = i; len = k.length; } })); return at; };
    const read = (s) => { const w = LINE_WORDS.find(([, re]) => re.test(s)); return w ? (w[0] === 2 && sei && s.startsWith(sei) ? 1 : w[0]) : 8; };
    for (const p of people) {
      const s = me && (p.id === me.id ? [] : pathOf(G, me.id, p.id));
      way.set(p.id, s ? { gen: s.reduce((n, x) => n + ({ parent: 1, child: -1 }[x.kind] || 0), 0), n: s.length } : null);
      rank.set(p.id, s ? near(s.map((x) => x.kind).join(".")) : read(String(p.displayName || "")));
    }
    /* 家の中の世代：自分からの道があればその数、無ければ家の人どうしのつながりから、それも無ければいちばん年の近い人との差から。 */
    const gensOf = (ms) => {
      const gen = new Map(ms.filter((p) => way.get(p.id)).map((p) => [p.id, way.get(p.id).gen])), here = new Set(ms.map((p) => p.id)), q = [...gen.keys()];
      const walk = () => { for (let i; (i = q.shift());) for (const e of G.g.get(i) || []) if (here.has(e.to) && !gen.has(e.to)) { gen.set(e.to, gen.get(i) + ({ parent: 1, child: -1 }[e.kind] || 0)); q.push(e.to); } };
      walk();
      for (const p of ms) if (!gen.has(p.id)) {
        const m = ms.filter((x) => gen.has(x.id)).sort((a, b) => Math.abs(year(a) - year(p)) - Math.abs(year(b) - year(p)))[0];
        gen.set(p.id, m ? gen.get(m.id) - Math.round((year(p) - year(m)) / 28) : 0); q.push(p.id); walk();
      }
      return gen;
    };
    const born = (p) => (/^\d{4}-/.test(p.birthDate || "") ? p.birthDate : `${year(p)}-99`), role = (p) => (hasRole(p, "self") ? 0 : hasRole(p, "spouse") ? 1 : hasRole(p, "child") ? 2 : 3), steps = (p) => (way.get(p.id) || { n: 2 }).n;
    const inHome = (ms) => { const gen = gensOf(ms); return [...ms].sort((a, b) => role(a) - role(b) || gen.get(b.id) - gen.get(a.id) || steps(a) - steps(b) || born(a).localeCompare(born(b))); };
    /* 家の近さ：道のある人が居ればその人から、居なければ家の名、名でも分からなければ家の人の呼び名から。 */
    const homeAt = (h, ms) => { const tied = ms.filter((p) => way.get(p.id)), said = read(String(h.name || "")); return !tied.length && said < 8 ? said : Math.min(8, ...(tied.length ? tied : ms).map((p) => rank.get(p.id))); };
    const homes = (houses || []).map((house) => { const ms = people.filter((p) => p.householdId === house.id); return { house, people: inHome(ms), at: homeAt(house, ms) }; })
      .sort((a, b) => a.at - b.at || String(a.house.createdAt || "").localeCompare(String(b.house.createdAt || "")));
    const inside = new Set(homes.flatMap((h) => h.people)), name = (p) => String(p.kana || p.displayName || "");
    const tiers = new Map(people.map((p) => [p, role(p) < 3 ? 0 : p.tie === "kin" || way.get(p.id) || kinNamed(p) ? 1 + rank.get(p.id) : 99])), tier = (p) => tiers.get(p), ja = new Intl.Collator("ja");
    const out = people.filter((p) => !inside.has(p)).sort((a, b) => tier(a) - tier(b) || ja.compare(name(a), name(b)));
    /* 家の無い人：名字か関係でつながる人どうしを一組に（組の中は家と同じ親から子へ）。親戚の組は年上から、ほかは二人以上の組を先に、名前の順。 */
    const done = new Set(), clans = [], spot = new Map(out.map((p, i) => [p, i])), byId = new Map(out.map((p) => [p.id, p])), same = new Map();
    for (const p of out) { const s = seis.get(p.id); if (s) same.has(s) ? same.get(s).push(p) : same.set(s, [p]); }
    for (const p of out) {
      if (done.has(p)) continue;
      const ms = [p];
      done.add(p);
      for (const x of ms) for (const y of [...(same.get(seis.get(x.id)) || []), ...(G.g.get(x.id) || []).map((e) => byId.get(e.to))]) if (y && !done.has(y) && tier(y) === tier(p)) { done.add(y); ms.push(y); }
      clans.push(inHome(ms.sort((a, b) => spot.get(a) - spot.get(b))));
    }
    clans.sort((a, b) => tier(a[0]) - tier(b[0]) || (tier(a[0]) === 99 ? (b.length > 1) - (a.length > 1) : born(a[0]).localeCompare(born(b[0]))));
    /* 通しの順：親戚の家 → 家の無い親戚 → 友人の家（households.tie が friend）→ ほかの人。seat は家ごとの頭の場所。 */
    const line = [], seat = new Map(), kin = (c) => tier(c[0]) < 99, lay = (pals) => homes.forEach((h) => { if ((h.house.tie === "friend") === pals) { seat.set(h.house.id, line.length - .5); line.push(...h.people); } });
    lay(false); line.push(...clans.filter(kin).flat()); lay(true); line.push(...clans.filter((c) => !kin(c)).flat());
    return { homes: [...homes].sort((a, b) => seat.get(a.house.id) - seat.get(b.house.id)), at: new Map(line.map((p, i) => [p.id, i])), seat, sei: seis };
  }

  /** 生まれた日・性別が空でも当たりうる呼び方（kin が「きょうだい」「親」としか言えない人を 兄・姉・父… で引く。一語の続柄だけ）。 */
  function kinWords(people, viewerId, targetId, G) {
    G = G || graph(people);
    const steps = pathOf(G, viewerId, targetId);
    const row = steps && steps.length && ADULT[steps.map((s) => s.kind).join(".")];
    if (!row) return [];
    const last = steps[steps.length - 1], t = G.byId.get(last.id) || {}, f = G.byId.get(last.from);
    const a = parts(t.birthDate) && t.birthDate, b = f && parts(f.birthDate) && f.birthDate;
    const side = a && b && a !== b ? (a < b ? 0 : 1) : -1;
    const cols = t.sex === "male" ? [0] : t.sex === "female" ? [1] : [0, 1];
    return [...new Set(cols.flatMap((c) => { const w = row[c].split("|"); return side < 0 || w.length < 2 ? w : [w[side]]; }))];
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

  /* ---------------- 同じ人・家か（足すときの問いと「同じ人？」。docs/social/data.md「統合」） ---------------- */

  /* 照らす字：空白・仮名の違い・「さん」は無いものとして。tail は「姉野 はると」の はると（空白の無い名は空）。 */
  const nameKey = (s) => fk(bare(s)).replace(/[・･]/g, "") || fk(s);
  const tailKey = (s) => { const w = String(s || "").trim().split(/[\s・･]+/); return w.length > 1 ? nameKey(w[w.length - 1]) : ""; };
  const nameOf = (x) => x.displayName || x.name || "";
  const aka = (x) => (Array.isArray(x.aliases) ? x.aliases : []).filter(Boolean);
  /** a と b は 丸ごと同じ名（2）・下の名だけ同じ（1）・ちがう（0）。どちらかの登録の名が相手の 名・ふりがな・呼び名 と合うか
      （ふりがな同士・呼び名同士は比べない——「じいじ」は二人いる）。 */
  function sameName(a, b) {
    const x = nameKey(nameOf(a)), y = nameKey(nameOf(b));
    if (!x || !y) return 0;
    if (x === y || [b.kana, ...aka(b)].some((s) => s && nameKey(s) === x) || [a.kana, ...aka(a)].some((s) => s && nameKey(s) === y)) return 2;
    const short = (p, k, q) => !tailKey(nameOf(p)) && [nameOf(q), q.kana].some((s) => s && tailKey(s) === k);
    return short(a, x, b) || short(b, y, a) ? 1 : 0;
  }
  /** 別の人と分かっているか：誕生日・性別が食い違う、わが家での続柄（自分・妻・子）が違う、前に「別の人」と答えた。 */
  function apart(a, b) {
    const own = (p) => ["self", "spouse", "child"].find((r) => hasRole(p, r)), no = (p, q) => Array.isArray(p.notSame) && p.notSame.includes(q.id);
    const m = [monthDay(a), monthDay(b)], y = [a.birthDate, b.birthDate].map((d) => String(d || "").slice(0, 4)), r = [own(a), own(b)];
    return !!((m[0] && m[1] && m[0] !== m[1]) || (y[0] && y[1] && y[0] !== y[1]) || (a.sex && b.sex && a.sex !== b.sex) || (r[0] && r[1] && r[0] !== r[1]) || no(a, b) || no(b, a));
  }
  /** rec と同じ名の人・家（丸ごと同じが先）。下の名だけの人は、別の人と分かっていれば外す。[{ x, full }] */
  function sameAs(list, rec) {
    return (list || []).filter((x) => x && !x.deletedAt && x.id !== rec.id).map((x) => ({ x, n: sameName(rec, x) }))
      .filter((h) => h.n === 2 || (h.n === 1 && !apart(rec, h.x))).sort((a, b) => b.n - a.n).map((h) => ({ x: h.x, full: h.n === 2 }));
  }
  /** 同じ名の組（人物の頭の「同じ人？」）。人の多い棚でも一度なめるだけ：名を鍵に束ねてから、近い組だけ比べる。 */
  function samePairs(list) {
    const live = (list || []).filter((x) => x && !x.deletedAt), by = new Map(), out = [], seen = new Set();
    const put = (k, x) => { if (!k) return; if (!by.has(k)) by.set(k, new Set()); by.get(k).add(x); };
    for (const x of live) { [nameOf(x), x.kana, ...aka(x)].forEach((s) => s && put(nameKey(s), x)); [nameOf(x), x.kana].forEach((s) => s && put(tailKey(s), x)); }
    for (const x of live) for (const y of by.get(nameKey(nameOf(x))) || []) {
      const k = [x.id, y.id].sort().join();
      if (x === y || seen.has(k)) continue;
      seen.add(k);
      if (sameName(x, y) && !apart(x, y)) out.push([x, y]);
    }
    return out;
  }

  /* 並びの一つを見分ける鍵（同じ鍵なら残すほうの一つだけ）。 */
  const ONE = { contacts: (c) => `${c.kind}|${String(c.value).replace(/[\s-]/g, "")}`, relations: (r) => r.toPersonId, circles: (c) => c.childId, wishes: (w) => w.text, updates: (u) => `${u.date}|${u.text}`, customs: (c) => c.key };
  const KEEP = new Set(["id", "createdAt", "updatedAt", "deletedAt", "visibility", "mergedInto", "mergeBack", "displayName", "name", "aliases", "birthDate", "birthMonthDay", "tie", "greetings", "flags"]);
  const none = (v) => v == null || v === "" || (typeof v === "object" && !Object.keys(v).length);
  /** keep に from を合わせるとき、keep へ足す欄だけ。空いていた欄は from から、並びは足し合わせ、どちらにもある欄は keep のまま
      （choice＝選んだ { name, 欄: 値 }。選んだ名でないほうは呼び名に残る）。 */
  function fuse(keep, from, choice = {}) {
    const p = {}, key = keep.displayName !== undefined ? "displayName" : "name";
    for (const [k, v] of Object.entries(from)) {
      if (KEEP.has(k) || none(v)) continue;
      if (Array.isArray(v)) {
        const was = Array.isArray(keep[k]) ? keep[k] : [], of = (x) => (x && typeof x === "object" && ONE[k] ? ONE[k](x) : JSON.stringify(x)), had = new Set(was.map(of));
        const more = v.filter((x) => x && !had.has(of(x)) && !(k === "relations" && x.toPersonId === keep.id));
        if (more.length) p[k] = [...was, ...more];
      } else if (none(keep[k])) p[k] = v;
    }
    if (key === "displayName") {
      if (!keep.birthDate && from.birthDate && (!keep.birthMonthDay || keep.birthMonthDay === from.birthDate.slice(5))) Object.assign(p, { birthDate: from.birthDate, birthMonthDay: null });
      else if (!keep.birthDate && !keep.birthMonthDay && from.birthMonthDay) p.birthMonthDay = from.birthMonthDay;
    }
    /* 家の年賀状ほか（年ごとの一件）と「贈る・出す」の印：どちらかに付いていれば付ける。 */
    const both = (a, b) => ({ ...b, ...a, ...Object.fromEntries(Object.keys(b || {}).filter((x) => b[x] === true).map((x) => [x, true])) });
    if (Array.isArray(from.greetings) && from.greetings.length) {
      const was = (Array.isArray(keep.greetings) ? keep.greetings : []).filter(Boolean), of = (y) => from.greetings.find((g) => g && g.year === y);
      const out = [...was.map((g) => both(g, of(g.year))), ...from.greetings.filter((g) => g && !was.some((x) => x.year === g.year))];
      if (JSON.stringify(out) !== JSON.stringify(was)) p.greetings = out;
    }
    if (!none(from.flags) && JSON.stringify(both(keep.flags, from.flags)) !== JSON.stringify(keep.flags || {})) p.flags = both(keep.flags, from.flags);
    const { name = nameOf(keep), ...rest } = choice;
    if (name !== nameOf(keep)) p[key] = name;
    Object.assign(p, rest);
    if (key === "displayName") {
      const have = new Set([nameKey(name)]), al = [...aka(keep), ...aka(from), nameOf(keep), nameOf(from)].filter((s) => { const k = nameKey(s); if (have.has(k)) return false; have.add(k); return true; });
      if (JSON.stringify(al) !== JSON.stringify(aka(keep))) p.aliases = al;
      const home = p.householdId !== undefined ? p.householdId : keep.householdId, tie = home ? null : [keep.tie, from.tie].find((x) => x && x !== "none") || keep.tie || null;
      if ((keep.tie || null) !== tie) p.tie = tie;
    }
    return p;
  }

  const REGIONS = ["北海道", "東北", "関東", "北陸", "東海", "関西", "中国", "四国", "九州", "沖縄"];

  /* ---------------- 贈答（PLAN.md §2.4・§4 Gift） ---------------- */

  const OCCASIONS = ["出産", "結婚", "入園入学", "卒業", "就職", "新築", "見舞い", "快気", "香典", "法事", "お中元", "お歳暮", "お年賀",
    "誕生日", "クリスマス", "お年玉", "初誕生", "七五三", "節句", "長寿", "母の日", "父の日", "敬老の日", "お土産", "お下がり",
    "もてなし", "その他"];
  const NAME_ON = [{ id: "couple", label: "夫婦" }, { id: "self", label: "自分" }, { id: "spouse", label: "妻" },
    { id: "child", label: "子ども" }];
  const WALLETS = [{ id: "shared", label: "共通" }, { id: "self", label: "自分" }, { id: "spouse", label: "妻" }];

  /** 日の欄を読む：「2026/12/24」「12/24」「12月24日」「20261224」→ { date }（年が無ければ today の年。past＝済んだことの欄なら、先の日は去年）。空は date:null、読めなければ null。 */
  function parseDay(s, today, past) {
    const t = String(s || "").normalize("NFKC").trim();
    if (!t) return { date: null };
    const ymd = /^(\d{4})\D+(\d{1,2})\D+(\d{1,2})\D*$/.exec(t) || /^(\d{4})(\d{2})(\d{2})$/.exec(t);
    const md = !ymd && /^(\d{1,2})\D+(\d{1,2})\D*$/.exec(t);
    const y0 = +String(today || "").slice(0, 4) || new Date().getFullYear();
    const [y, m, d] = ymd ? [+ymd[1], +ymd[2], +ymd[3]] : md ? [y0, +md[1], +md[2]] : [];
    const has = (yy) => d <= new Date(Date.UTC(yy, m, 0)).getUTCDate();
    if (!m || m > 12 || !d || !has(y)) return null;
    return { date: past && md && keyOf(y, m, d) > today && has(y - 1) ? keyOf(y - 1, m, d) : keyOf(y, m, d) };
  }

  /** 贈答の年（日の年。日が無ければ作った年——作った時刻は UTC なので手元の日に直してから。元日の0〜9時が前の年にならない）。 */
  const giftYear = (g) => {
    const s = String(g.date || g.createdAt || "");
    if (g.date || !s.includes("T")) return +s.slice(0, 4) || null;
    const at = new Date(s);
    return isNaN(at) ? +s.slice(0, 4) || null : at.getFullYear();
  };

  /* ---------------- ひとこと → 贈答（PLAN.md §7 Phase 4。「12/24 山田さん 絵本」） ---------------- */

  /* 行事のことば（上から先に合ったものを採る）。「祝い」「お礼」までいっしょに外す。 */
  const OCCASION_WORDS = [
    [/初誕生|1歳の誕生日|一歳の誕生日/, "初誕生"], [/誕生日|バースデー|バースデイ|誕プレ/, "誕生日"],
    [/出産|ご出産/, "出産"], [/結婚/, "結婚"], [/入園|入学/, "入園入学"], [/卒園|卒業/, "卒業"], [/就職|入社/, "就職"],
    [/新築|引っ越し|引越し|引越/, "新築"], [/快気/, "快気"], [/見舞い|見舞/, "見舞い"], [/香典|御霊前|御仏前/, "香典"],
    [/法事|法要|[一三七]回忌|周忌/, "法事"], [/お中元|中元/, "お中元"], [/お歳暮|歳暮/, "お歳暮"],
    [/(?:お|御)年賀(?!状|はがき|ハガキ)|お年始/, "お年賀"],
    [/クリスマス|xmas|x'mas/i, "クリスマス"], [/お年玉|年玉/, "お年玉"], [/七五三/, "七五三"],
    [/節句|ひな祭り|雛祭り|端午|こどもの日/, "節句"], [/還暦|古希|喜寿|傘寿|米寿|卒寿|白寿|長寿/, "長寿"],
    [/母の日/, "母の日"], [/父の日/, "父の日"], [/敬老/, "敬老の日"], [/お土産|おみやげ|手土産|みやげ/, "お土産"],
    [/お下がり|おさがり/, "お下がり"], [/もてなし|ご馳走|ごちそう|食事会/, "もてなし"],
  ];
  const HONOR = "(?:さん|くん|君|ちゃん|様|さま)";
  const PARTICLES = "(?:から|より|に|へ|を|の|で|と|が|は|も|や)";

  /** きっかけの見当（まだ触っていない新しい紙だけ）：品の字 → 前の年の同じころ、同じ相手との同じ向き → 誕生日の前後（もらった物は わが家の人の）。見当がつかなければ null。 */
  function occasionGuess({ direction, personIds, householdId, date, item }, { gifts, people, today }) {
    const said = item && OCCASION_WORDS.find(([re]) => re.test(item)), ids = new Set(personIds || []), day = parts(date) ? date : today;
    if (said) return said[1];
    if (!ids.size && !householdId) return null;
    /* 月日 md が、day の back 日前から ahead 日後までにあるか（年はまたいでよい）。 */
    const near = (md, back, ahead) => [-1, 0, 1].some((n) => { const d = (Date.parse(`${+day.slice(0, 4) + n}-${md}`) - Date.parse(day)) / 864e5; return d >= -back && d <= ahead; });
    const got = direction === "received", was = gifts.filter((g) => !g.deletedAt && g.direction === (got ? "received" : "given") && g.occasion && g.occasion !== "その他" && parts(g.date) && Date.parse(day) - Date.parse(g.date) > 45 * 864e5 && near(g.date.slice(5), 12, 12)
      && (ids.size ? (g.personIds || []).some((i) => ids.has(i)) : g.householdId === householdId)).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (was) return was.occasion;
    const born = (p) => (p.birthDate || "").slice(5) || p.birthMonthDay, who = people.filter((p) => (got ? ["self", "spouse", "child"].some((r) => (p.roles || []).includes(r)) : ids.has(p.id)));
    return who.some((p) => born(p) && near(born(p), got ? 14 : 7, got ? 3 : 21)) ? "誕生日" : null;
  }

  /** お礼・お返しを束ねる鍵：同じ日に同じ相手（人の並び、無ければ家）からもらった物は一つ。日か相手が無ければ ""（一件ずつ）。 */
  function giftBundleKey(g) {
    const ps = (Array.isArray(g.personIds) ? g.personIds : []).filter(Boolean).slice().sort();
    return g.direction === "received" && parts(g.date) && (ps.length || g.householdId) ? `${g.date}|${ps.length ? ps.join("+") : "h:" + g.householdId}` : "";
  }

  /** 「あげた／もらった」のひとことを贈答に読む。
      o = { people, households, today, tag }。tag は ＋の札（もらった・あげた・予定）。
      ok が真なのは、向き・品・行事・相手（人か家）が一人に決まり、知らない名前が無いときだけ（足りなければ受信箱へ）。
      rec は紙の preset にも使える（足りない欄は入れない）。 */
  function parseGift(text, o) {
    o = o || {};
    const today = o.today || KN.util.todayKey();
    let t = String(text || "").normalize("NFKC").trim();
    const out = { direction: null, item: "", personIds: [], householdId: null, occasion: null, guessed: false,
      unknown: [], ambiguous: [], dateFound: false, amount: null, date: null, ok: false, rec: null };
    out.direction = { "もらった": "received", "あげた": "given", "予定": "planned" }[o.tag] || null;

    /* 向きのことば（札が無いときの決め手。札があっても外す）。 */
    const verbs = [["received", /(いただきました|いただいた|頂いた|貰った|もらいました|もらった|もらう)/],
      ["given", /(贈りました|あげました|あげた|贈った|渡した|送った)/], ["planned", /(贈ります|あげる|贈る|渡す|送る)/]];
    for (const [dir, re] of verbs) if (re.test(t)) { if (!out.direction) out.direction = dir; t = t.replace(re, " "); }

    /* 金額（日より先に外す：「3,000円」の数字を日に読まない）。 */
    let m = /(\d+(?:,\d{3})*)\s*(万|千)?\s*円/.exec(t) || /[¥￥]\s*(\d+(?:,\d{3})*)()/.exec(t);
    if (m) {
      out.amount = +m[1].replace(/,/g, "") * (m[2] === "万" ? 10000 : m[2] === "千" ? 1000 : 1);
      t = t.replace(m[0], " ");
    }

    /* 日。 */
    const rel = { 一昨日: -2, おととい: -2, 昨日: -1, きのう: -1, 今日: 0, きょう: 0, 明日: 1, あした: 1, 明後日: 2, あさって: 2 };
    const relRe = /(一昨日|おととい|昨日|きのう|今日|きょう|明後日|あさって|明日|あした)/;
    const ymd = /(\d{4})[/\-.年](\d{1,2})[/\-.月](\d{1,2})日?/.exec(t), md = !ymd && /(\d{1,2})[/月](\d{1,2})日?/.exec(t);
    /* 週のことば：来週・再来週は その週の月曜、週末は次の土曜（日曜なら今日）、来週末は次の週の土曜。 */
    /* 日を抜く。「1月15日に母と」「1/15(金)の会」は、くっついた助詞と曜日も（次が仮名なら語の頭かもしれないので残す）。 */
    const cut = (x) => { t = `${t.slice(0, x.index)} ${t.slice(x.index + x[0].length).replace(/^(?:\([^)]*\))?(?:[にのは](?![ぁ-ん]))?/, "")}`; };
    const weekRe = /(再来週|来週末|来週|週末)/, dow = new Date(Date.parse(today + "T00:00:00Z")).getUTCDay();
    if (weekRe.test(t)) {
      const w = weekRe.exec(t)[1], mon = 7 - ((dow + 6) % 7), sat = dow === 0 ? 0 : 6 - dow;
      out.date = addDays(today, { 来週: mon, 再来週: mon + 7, 週末: sat, 来週末: (dow === 0 ? 6 : sat + 7) }[w]); out.dateFound = true; cut(weekRe.exec(t));
    } else if (relRe.test(t)) {
      const w = relRe.exec(t)[1];
      out.date = addDays(today, rel[w]); out.dateFound = true; cut(relRe.exec(t));
    } else if (ymd || md) {
      const y0 = +today.slice(0, 4);
      const [y, mo, d] = ymd ? [+ymd[1], +ymd[2], +ymd[3]] : [y0, +md[1], +md[2]];
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(y, mo, 0)).getUTCDate()) {
        let key = keyOf(y, mo, d);
        /* 年が無くて、過ぎたことのはずなのに一月より先なら、去年のこと。 */
        if (!ymd && (out.direction === "received" || out.direction === "given") && key > addDays(today, 31)) key = keyOf(y - 1, mo, d);
        /* これから渡す物なのに過ぎた日なら、来年のこと（暮れに書く「1/10」）。来年に無い日（2/29）は動かさない。 */
        if (!ymd && out.direction === "planned" && key < today && d <= new Date(Date.UTC(y + 1, mo, 0)).getUTCDate()) key = keyOf(y + 1, mo, d);
        out.date = key; out.dateFound = true; cut(ymd || md);
      }
    }

    /* 行事のことば。 */
    let kw = "";
    for (const [re, name] of OCCASION_WORDS) {
      const r2 = new RegExp("(?:" + re.source + ")(?:の?お?祝い|祝い|の?お礼)?", re.flags);
      const hit = r2.exec(t);
      if (hit) { out.occasion = name; kw = hit[0]; if (!out.direction && /\Sから/.test(t)) out.direction = "received"; t = t.replace(r2, " "); break; }   // 「母からお歳暮 みかん」
    }

    /* 相手。「◯◯さん」は名前の字を取り、ほかは区切りごとに家か人の名前と照らす。 */
    const people = (o.people || []).filter((p) => p && !p.deletedAt), houses = (o.households || []).filter((h) => h && !h.deletedAt);
    /* 名前の字から人を一人に決める。決まらなければ頭の字を一つずつ落として（「絵本を山田」→「山田」）、落とした字は品へ返す。 */
    /* 名前の中の空白（「山田 太郎」）は無いものとして照らす。 */
    const nb = (x) => (typeof x === "string" ? x.replace(/\s+/g, "") : x);
    const flat = people.map((p) => ({ ...p, displayName: nb(p.displayName), kana: nb(p.kana), aliases: (p.aliases || []).map(nb) }));
    const pick = (name) => {
      for (let i = 0; i < name.length; i++) {
        const cand = name.slice(i);
        if (i > 0 && cand.length < 2) break;
        const r = findPeople(flat, cand);
        if (!r.length || (i > 0 && r[0].rank > 1)) continue;
        const best = r.filter((x) => x.rank === r[0].rank);
        const orig = best.length === 1 ? people.find((p) => p.id === best[0].person.id) : null;
        return { p: orig || "ambiguous", lead: name.slice(0, i) };
      }
      return null;
    };
    const exact = (name) => {
      const k = fk(name).replace(/\s+/g, "");
      if (!k) return null;
      const hit = people.filter((p) => [p.displayName, p.kana, ...(p.aliases || [])].some((f) => f
        && (fk(f).replace(/\s+/g, "") === k || String(f).split(/\s+/).some((x) => x && fk(x) === k))));
      return hit.length === 1 ? hit[0] : hit.length > 1 ? "ambiguous" : null;
    };
    const got = new Set();
    const take = (p, label) => {
      if (p === "ambiguous") out.ambiguous.push(label);
      else if (p) got.add(p.id);
      else out.unknown.push(label);
    };
    t = t.replace(new RegExp("([^\\s、,，・]+?)" + HONOR, "g"), (all, name) => {
      const r = pick(name);
      take(r ? r.p : null, r && r.p !== "ambiguous" ? r.p.displayName : name);
      return " " + (r ? r.lead : "") + " ";
    });
    const rest = [];
    for (const tok of t.split(/[\s、,，・]+/).filter(Boolean)) {
      const bareTok = tok.replace(new RegExp(PARTICLES + "+$"), "");
      const h = houses.filter((x) => fk(x.name) === fk(bareTok));
      const p = bareTok ? exact(bareTok) : null;
      if (h.length === 1) out.householdId = h[0].id;
      else if (p && p !== "ambiguous") got.add(p.id);
      else {
        /* 名だけで助詞が続く（「翔太と飲んだ」）：頭の名が一人に決まれば相手、続きは品へ。 */
        let hit = null;
        for (const w of [tok, tok.replace(/^[にのはへと]/, "")]) for (let i = 2; i < w.length && !hit; i++) {
          if (!new RegExp("^" + PARTICLES).test(w.slice(i))) continue;
          const q = exact(w.slice(0, i));
          if (q && q !== "ambiguous") hit = [q, w.slice(i).replace(new RegExp("^" + PARTICLES + "+"), "")];
        }
        if (hit) { got.add(hit[0].id); if (hit[1]) rest.push(hit[1]); } else rest.push(tok);
      }
    }
    out.personIds = [...got];

    /* 品：残りのことばから、はしの助詞を外す。 */
    out.item = rest.join(" ").replace(new RegExp("^(?:" + PARTICLES + "|[\\s、,，。.「」『』])+"), "")
      .replace(new RegExp("(?:" + PARTICLES + "|[\\s、,，。.「」『』])+$"), "").trim();

    /* 品が残らなければ、行事のことばそのものを品に（「お土産」「お歳暮」）。 */
    if (!out.item && kw) out.item = kw.replace(/(?:の?お?祝い|祝い|の?お礼)$/, "").trim() || kw;

    /* 行事のことばが無いとき：日と相手から推す（誕生日・クリスマス・母の日・父の日・敬老の日）。 */
    if (!out.occasion && out.date) {
      const y = +out.date.slice(0, 4), md2 = out.date.slice(5);
      if (out.personIds.some((id) => { const m = monthDay(people.find((p) => p.id === id)); return m && onYear(m, y) === out.date; })) out.occasion = "誕生日";
      else if (md2 === "12-24" || md2 === "12-25") out.occasion = "クリスマス";
      else if (out.date === mothersDay(y)) out.occasion = "母の日";
      else if (out.date === fathersDay(y)) out.occasion = "父の日";
      else if (out.date === keiroDay(y)) out.occasion = "敬老の日";
      if (out.occasion) out.guessed = true;
    }

    /* もらった物で行事のことばが無ければ「その他」（受信箱に落とさない）。 */
    if (!out.occasion && out.direction === "received") out.occasion = "その他";
    const who = out.personIds.length || out.householdId;
    out.ok = !!(out.direction && out.item && out.occasion && who && !out.unknown.length && !out.ambiguous.length);
    out.rec = { direction: out.direction || "given", item: out.item, personIds: out.personIds, ...(out.householdId ? { householdId: out.householdId } : {}),
      ...(out.occasion ? { occasion: out.occasion } : {}), ...(out.amount != null ? { amount: out.amount } : {}),
      date: out.date || (out.direction === "planned" || out.direction === "idea" ? null : today) };
    return out;
  }

  /** 一文に何件も（「初誕生会12/20に、兄と姉から1万円、姉から絵本、父から食事代2万円と洋服、妻の実家へワインのおみやげ」）を下書きに分ける。
      「、」ごとに「◯◯から」＝もらった・「◯◯へ（への）」＝あげた、相手は「と」で何人でも、品も「と」で何件でも（金額は品ごと、金額だけなら お祝い金）。
      日と行事は文の中の一つを全部に（おみやげ・お土産の句だけ行事をお土産に）。名前は引かない（取り込みの名前引きに任せる）。
      返すのは { gifts: [{ direction, date, occasion, who: [呼び方], house, item, amount }], left: [読めなかった句] }。札が無いときは贈答らしい字（行事・金額・贈る語）が要る。 */
  function parseGifts(text, o) {
    o = o || {};
    const t = String(text || "").normalize("NFKC").trim(), out = { gifts: [], left: [] };
    const tagDir = { もらった: "received", あげた: "given" }[o.tag] || null;
    const giftish = /もらった|もらいました|いただいた|いただきました|頂いた|貰った|くれた|あげた|贈った|渡した|プレゼント|お祝い|お土産|おみやげ|手土産|円/;
    if (!tagDir && !giftish.test(t) && !OCCASION_WORDS.some(([re]) => re.test(t))) return out;
    const head = parseGift(t, { today: o.today, tag: o.tag || (/から|より/.test(t) ? "もらった" : "あげた") });
    const occ0 = head.occasion && !head.guessed && head.occasion !== "その他" ? head.occasion : "", day = head.date || o.today || KN.util.todayKey();
    const dateRe = /(\d{4})[/\-.年](\d{1,2})[/\-.月](\d{1,2})日?|(\d{1,2})[/月](\d{1,2})日?|一昨日|おととい|昨日|きのう|今日|きょう/g;
    const occRe = new RegExp(`(?:${OCCASION_WORDS.map(([re]) => re.source).join("|")})(?:会|の?お?祝い|祝い)?`, "gi");
    const souvenir = /の?(?:お土産|おみやげ|手土産|みやげ)/;
    const verbs = /(?:を|が)?(?:もらった|もらいました|いただいた|いただきました|頂いた|貰った|くれた|くれました|あげた|あげました|贈った|贈りました|渡した|渡しました|送った|持って(?:い)?った|プレゼントした)$/;
    const giveVerb = /あげた|あげました|贈った|贈りました|渡した|渡しました|送った|持って(?:い)?った/;
    const strip = (s) => s.replace(/^[\sのをはもがにへ]+|[\sのをはもがにへ]+$/g, "");
    const yenOf = (s) => { const m = /(\d+(?:,\d{3})*(?:\.\d+)?)\s*(万|千)?\s*円/.exec(s) || /(\d+(?:\.\d+)?)\s*(万)/.exec(s);
      return m ? { n: Math.round(+m[1].replace(/,/g, "") * (m[2] === "万" ? 10000 : m[2] === "千" ? 1000 : 1)), hit: m[0] } : null; };
    const whoOf = (s) => {
      const w = strip(s.replace(/ご実家/g, "実家")), r = { who: [], house: "" };
      if (/^(?:妻|嫁|奥さん|家内|夫|旦那)の?実家$|^義実家$/.test(w)) { r.house = /^(?:夫|旦那)/.test(w) ? "夫の実家" : "妻の実家"; return r; }
      if (/^実家$/.test(w)) { r.house = "実家"; return r; }
      for (let x of w.split(/と|・|&|、/).map(strip).filter(Boolean)) {
        x = x.replace(new RegExp(HONOR + "$"), "");
        if (/^(?:妻|嫁)の(?:ご)?両親$|^義(?:理の)?両親$/.test(x)) r.who.push("義父", "義母");
        else if (/^(?:ご)?両親$/.test(x)) r.who.push("父", "母");
        else if (/^祖父母$/.test(x)) r.who.push("祖父", "祖母");
        else if (/.家$/.test(x) && !r.house && !r.who.length) r.house = x;
        else r.who.push(x);
      }
      return r;
    };
    /* 「10,000円」の , では切らない。 */
    const clauses = t.replace(/とか(の)?/g, "など$1").split(/[、。;；\n]|,(?!\d{3}(?!\d))/).map((c) => c.trim().replace(/^(?:あと(?:は)?|それと|それから|また|ほかに|他に)\s*/, "")).filter(Boolean);
    for (const c of clauses) {
      const had = dateRe.test(c) || occRe.test(c);
      dateRe.lastIndex = occRe.lastIndex = 0;
      const body = c.replace(dateRe, " ").replace(/\s+/g, " ").trim();
      dateRe.lastIndex = 0;
      const rm = /^(.+?)(?:から|より)(?:は|も|の)?(.+)$/.exec(body);
      const gm = !rm && (/^(.+?)(?:への|へ)(?:は|も)?(.+)$/.exec(body) || (giveVerb.test(body) && /^(.+?)に(?:は|も)?(.+)$/.exec(body)));
      const m = rm || gm;
      if (!m) { if (!had) out.left.push(c); continue; }
      /* 相手の句に行事があれば、その前（「甥の誕生日に」）は相手ではない。 */
      const w0 = m[1].replace(occRe, " ");
      occRe.lastIndex = 0;
      const { who, house } = whoOf(w0 !== m[1] ? w0.replace(/^.*(?:に|で)\s*/, "") : w0);
      let rest = strip(m[2].replace(verbs, "").replace(/の?プレゼント$/, ""));
      let occ = occ0;
      if (souvenir.test(rest)) { occ = "お土産"; rest = strip(rest.replace(souvenir, "")) || "おみやげ"; }
      if (!occ) { const hit = OCCASION_WORDS.find(([re]) => re.test(rest)); if (hit) occ = hit[1]; }
      rest = strip(rest.replace(occRe, " ").replace(/\s+/g, " "));
      occRe.lastIndex = 0;
      if (!who.length && !house) { out.left.push(c); continue; }
      const dir = rm ? "received" : "given";
      const pieces = rest.split("と").map(strip).filter(Boolean);
      for (const p of pieces.length ? pieces : [""]) {
        const y = yenOf(p), item = strip(y ? p.replace(y.hit, " ").replace(/\s+/g, " ") : p) || (y ? (occ === "お土産" ? "おみやげ" : "お祝い金") : "");
        if (!item) continue;
        out.gifts.push({ direction: dir, date: day, occasion: occ || "その他", who, house, item, amount: y ? y.n : null });
      }
    }
    return out;
  }

  /* ---------------- もらったあとの流れ（PLAN.md §5.4・付録A returnRules） ---------------- */

  /* お返しの決まり（付録A。数値は js/social-seed.js だけに書く）。 */
  const RETURN_RULES = KN.socialSeed.returnRules;
  const RETURN_POLICIES = [{ id: "required", label: "必要" }, { id: "notRequired", label: "不要" },
    { id: "householdRule", label: "家の決まりによる" }, { id: "undecided", label: "未定" }];
  /* 期限の何日前に知らせるか（段階。知らせる側は Phase 5B。ボードは14日以内を「あと◯日」で見せる）。 */
  const NOTICE_DAYS = [14, 7, 3, 1];
  const round100 = (n) => Math.round(n / 100) * 100;

  /** もらった贈答に自動で付く欄：お礼の期限（3日後）・お返しの要否・期限・目安額（半返し〜1/3返し）・のし。
      香典は「もらった日」ではなく、命日から四十九日のあと（相手に亡くなった人がいなければ、もらった日の前60日以内で一番近い命日）。 */
  function followOf(g, ctx) {
    const people = (ctx && ctx.people) || [];
    const rule = RETURN_RULES.find((r) => r.occasion === g.occasion) || null;
    const date = g.date || null;
    const out = { thanksDue: date && !noThanks(g) ? addDays(date, 3) : null, returnPolicy: rule ? rule.policy : "undecided",
      returnDue: null, lo: null, hi: null, noshi: (rule && rule.noshi) || "", note: (rule && rule.note) || "" };
    if (!rule || rule.policy !== "required") return out;
    if (rule.dueFrom === "deathDate") {
      const ids = g.personIds || [];
      const near = people.filter((p) => p && !p.deletedAt && parts(p.deathDate) && date && p.deathDate <= date && p.deathDate >= addDays(date, -60))
        .sort((a, b) => (ids.includes(b.id) ? 1 : 0) - (ids.includes(a.id) ? 1 : 0) || b.deathDate.localeCompare(a.deathDate));
      out.returnDue = near.length ? addDays(near[0].deathDate, rule.dueDays) : null;
    } else out.returnDue = date ? addDays(date, rule.dueDays) : null;
    const rr = /^1\/(\d)(?:〜1\/(\d))?$/.exec(rule.ratio || "");
    if (rr && typeof g.amount === "number") {
      out.lo = round100(g.amount / +rr[1]);
      out.hi = round100(g.amount / (rr[2] ? +rr[2] : +rr[1]));
      if (out.lo > out.hi) [out.lo, out.hi] = [out.hi, out.lo];
    }
    return out;
  }

  /* お礼・お返しボードの段。未お礼 → お礼済 → お返し検討 → 手配済 → 完了。
     もらったものだけ。お返しが「不要」なら、お礼が済めば完了。段は欄（thanks・returnPolicy・returnStage）から読む。 */
  const STAGES = [{ id: "thanks", label: "お礼まだ" }, { id: "thanked", label: "お礼済" }, { id: "consider", label: "お返し検討" },
    { id: "arranged", label: "手配済" }, { id: "done", label: "完了" }];
  /** お礼の要らない行事か（お返しの決まりの thanks。お年玉）。記録には書かず、読むときに決める（前に入れた分にも効く）。 */
  const noThanks = (g) => (RETURN_RULES.find((r) => r.occasion === g.occasion) || {}).thanks === "notRequired";
  /** お礼が片づいたか：済んだ（done）か、しないと決めた（skip）か、要らない行事。まだ（none・無い）だけが残る。 */
  const thanked = (g) => !!g && (g.thanks === "done" || g.thanks === "skip" || noThanks(g));
  function stageOf(g) {
    if (!g || g.direction !== "received") return null;
    if (!thanked(g)) return "thanks";
    if (g.returnPolicy === "notRequired" || g.returnStage === "done") return "done";
    return g.returnStage === "arranged" ? "arranged" : g.returnStage === "considering" ? "consider" : "thanked";
  }
  /** 次の段へ進める欄と、押す札の字。完了なら null。 */
  function nextStep(g) {
    switch (stageOf(g)) {
      case "thanks": return { label: "お礼した", patch: { thanks: "done" } };
      case "thanked": return { label: "お返しを考える", patch: { returnStage: "considering" } };
      case "consider": return { label: "手配した", patch: { returnStage: "arranged" } };
      case "arranged": return { label: "済んだ", patch: { returnStage: "done" } };
      default: return null;
    }
  }
  /** 段ごとの期限（未お礼はお礼の期限、お返しの段はお返しの期限）。無ければ null。 */
  const dueOf = (g) => (stageOf(g) === "thanks" ? g.thanksDue : stageOf(g) === "done" ? null : g.returnDue) || null;

  /* ---------------- 贈る前チェック・相場表（PLAN.md §2.4） ---------------- */

  /* 贈るときの のし・表書き・水引（一般的な目安。地域・宗派で違う）。 */
  const NOSHI_GIVE = {
    "出産": "御出産祝・紅白蝶結び", "結婚": "御結婚祝・紅白結び切り", "入園入学": "御入園祝・御入学祝・紅白蝶結び",
    "卒業": "御卒業祝・紅白蝶結び", "就職": "御就職祝・紅白蝶結び", "新築": "御新築祝・紅白蝶結び", "見舞い": "御見舞・紅白結び切り（白封筒も）",
    "快気": "快気祝・紅白結び切り", "香典": "御霊前・御仏前（宗派で異なる）・黒白結び切り", "法事": "御供・黒白結び切り",
    "お中元": "御中元・紅白蝶結び", "お歳暮": "御歳暮・紅白蝶結び", "お年賀": "御年賀・紅白蝶結び", "お年玉": "お年玉（ぽち袋）", "初誕生": "祝 初誕生・紅白蝶結び",
    "七五三": "祝 七五三・紅白蝶結び", "節句": "祝 初節句・紅白蝶結び", "長寿": "祝 還暦・古希など・紅白蝶結び",
    "敬老の日": "祝 敬老・紅白蝶結び（のしなしも）", "母の日": "のしなし（感謝のカード）", "父の日": "のしなし（感謝のカード）",
    "お土産": "のしなし", "誕生日": "のしなし", "クリスマス": "のしなし",
  };
  /* 相場表は ならわし（customs）の棚に「相場／行事／関係」の鍵で入れる（棚を増やさない）。 */
  const RATE_PREFIX = "相場／";
  const rateKey = (occasion, rel) => `${RATE_PREFIX}${occasion}／${rel}`;
  /** 相場表の一覧：[{ id, occasion, rel, amount }]。同じ鍵が二つあれば新しいほう。 */
  function ratesOf(customs) {
    const m = new Map();
    for (const c of customs || []) {
      if (!c || c.deletedAt || typeof c.key !== "string" || !c.key.startsWith(RATE_PREFIX)) continue;
      const [occasion, ...r] = c.key.slice(RATE_PREFIX.length).split("／");
      const amount = parseInt(String(c.value).replace(/\D/g, ""), 10);
      if (!occasion || !r.length || !Number.isFinite(amount)) continue;
      const k = c.key, was = m.get(k);
      if (!was || String(c.updatedAt) > String(was.updatedAt)) m.set(k, { id: c.id, occasion, rel: r.join("／"), amount, updatedAt: c.updatedAt });
    }
    return [...m.values()];
  }

  /** 相手の関係の字：学齢（未就学・小学生…）＋自分から見た呼び方（「小学生の甥」「母」）。 */
  function relationOf(p, ctx) {
    const people = ctx.people || [], G = ctx.G || graph(people), self = G.self;
    const k = self && self.id !== p.id ? kin(people, self.id, p.id, G) : "";
    const sc = schoolText(p, ctx.today), age = ageOn(p.birthDate, ctx.today);
    const band = /^小/.test(sc) ? "小学生" : /^中/.test(sc) ? "中学生" : /^高/.test(sc) ? "高校生"
      : (sc || (age != null && age < 6)) ? "未就学" : "";
    return k ? (band ? `${band}の${k}` : k) : band || "その他";
  }

  /** 実績：あげた贈答（金額あり）を 行事×関係（渡した日の学齢）で。{ "行事／関係": [金額…新しい順] }。 */
  function actualsOf(gifts, ctx) {
    const byId = new Map((ctx.people || []).map((p) => [p.id, p]));
    const out = {};
    for (const g of [...(gifts || [])].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))) {
      if (g.deletedAt || g.direction !== "given" || typeof g.amount !== "number") continue;
      const p = byId.get((g.personIds || [])[0]);
      if (!p) continue;
      const k = `${g.occasion}／${relationOf(p, parts(g.date) ? { ...ctx, today: g.date } : ctx)}`;
      (out[k] = out[k] || []).push(g.amount);
    }
    return out;
  }

  /* 家どうしで贈る行事：本人への前回が無ければ、家の前回を出す。 */
  const BY_HOUSE = ["お中元", "お歳暮", "お年賀", "お土産"];
  /** 贈る前の確認。前回は本人のもの（同じ家の別の人の額を出さない）。in = { personId, occasion, item, arrive, days }、ctx = { people, households, gifts, customs, today }。 */
  function checkOf(inp, ctx) {
    const people = (ctx.people || []).filter((p) => !p.deletedAt), G = graph(people);
    const p = people.find((x) => x.id === inp.personId) || null;
    const hid = (p && p.householdId) || inp.householdId || null;
    const house = (ctx.households || []).find((h) => h.id === hid) || null;
    const members = hid ? people.filter((x) => x.householdId === hid && !x.deathDate) : p ? [p] : [];
    const ids = new Set(members.map((x) => x.id));
    const past = (ctx.gifts || []).filter((g) => !g.deletedAt && ((g.personIds || []).some((i) => ids.has(i)) || (hid && g.householdId === hid)))
      .sort((a, b) => String(b.date || b.createdAt).localeCompare(String(a.date || a.createdAt)));
    const want = fk(inp.item || "").replace(/\s+/g, "");
    const dupes = want.length >= 2 ? past.filter((g) => {
      const x = fk(g.item || "").replace(/\s+/g, "");
      return g.direction !== "idea" && x && (x.includes(want) || want.includes(x));
    }) : [];
    const given = past.filter((g) => g.direction === "given" && typeof g.amount === "number");
    const mine = p ? given.filter((g) => !(g.personIds || []).length || g.personIds.includes(p.id)) : given, same = (g) => g.occasion === inp.occasion;
    const last = (inp.occasion && (mine.find(same) || (BY_HOUSE.includes(inp.occasion) && given.find(same)))) || mine[0] || null;
    const cctx = { people, G, today: ctx.today };
    const rel = p ? relationOf(p, cctx) : "";
    const rates = ratesOf(ctx.customs);
    const rate = inp.occasion && rel ? (rates.find((r) => r.occasion === inp.occasion && r.rel === rel)
      || rates.find((r) => r.occasion === inp.occasion && r.rel === rel.replace(/^.*の/, ""))) || null : null;
    const customs = [...((house && house.customs) || []), ...(ctx.customs || []).filter((c) => !c.deletedAt && !String(c.key).startsWith(RATE_PREFIX)
      && (c.scope === "global" || (hid && c.householdId === hid)))].filter((c) => c && c.key);
    const days = Number.isFinite(inp.days) ? inp.days : 3;
    const arrive = parts(inp.arrive) ? inp.arrive : null;
    return {
      person: p, house, rel, members: members.map((x) => ({ id: x.id, name: x.displayName, age: ageText(x, ctx.today) })),
      past, dupes, last: last && { amount: last.amount, date: last.date, occasion: last.occasion, item: last.item }, rate,
      likes: (p && p.likes) || [], dislikes: (p && p.dislikes) || [], considerations: (p && p.considerations) || [],
      wishes: ((p && p.wishes) || []).filter((w) => w && w.text && !w.done), customs,
      noshi: (inp.occasion && NOSHI_GIVE[inp.occasion]) || "",
      order: arrive ? { arrive, days, date: addDays(arrive, -days) } : null,
    };
  }

  /* ---------------- 交際費・CSV（PLAN.md §2.4） ---------------- */

  /* CSV の列。列名は設定で家計簿の区分に合わせて変えられる（空にすると、その列は出さない）。 */
  const CSV_COLUMNS = [{ id: "date", label: "日付" }, { id: "who", label: "相手" }, { id: "house", label: "家" }, { id: "occasion", label: "行事" },
    { id: "item", label: "品物" }, { id: "amount", label: "金額" }, { id: "nameOn", label: "名義" }, { id: "wallet", label: "財布" },
    { id: "memo", label: "メモ" }, { id: "category", label: "区分" }];

  /** 交際費にあたるもの：あげた贈答で、金額と日があるもの。year を渡せばその年だけ。日の古い順。 */
  function expenseOf(gifts, year) {
    return (gifts || []).filter((g) => !g.deletedAt && g.direction === "given" && typeof g.amount === "number" && parts(g.date)
      && (!year || +g.date.slice(0, 4) === year)).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }
  /** 合計・月別（12）・家別。家は贈答の家、無ければ相手の家、それも無ければ「ほか」。 */
  function expenseSummary(list, ctx) {
    const home = new Map((ctx.people || []).map((p) => [p.id, p.householdId || null]));
    const name = new Map((ctx.households || []).map((h) => [h.id, h.name]));
    const months = Array(12).fill(0), houses = new Map();
    let total = 0;
    for (const g of list) {
      total += g.amount;
      months[+g.date.slice(5, 7) - 1] += g.amount;
      const hid = g.householdId || (g.personIds || []).map((i) => home.get(i)).find(Boolean) || null;
      const n = (hid && name.get(hid)) || "ほか";
      houses.set(n, (houses.get(n) || 0) + g.amount);
    }
    return { total, months, houses: [...houses].map(([n, v]) => ({ name: n, total: v })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "ja")) };
  }
  /** CSV の一つの欄。式に読まれる字（= + - @）で始まる字は先頭に ' を付ける（表計算での式の実行を避ける）。 */
  function csvCell(v, isText) {
    let s = v == null ? "" : String(v);
    if (isText && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  /** 交際費の CSV。headers は { 列の id: 列名 }（無い・null は既定の列名）。category は「区分」の列に入れる字。 */
  function giftsCsv(list, ctx, headers, category) {
    const h = headers && typeof headers === "object" ? headers : {};
    const cols = CSV_COLUMNS.map((c) => ({ id: c.id, name: typeof h[c.id] === "string" ? h[c.id].trim() : c.label })).filter((c) => c.name);
    const people = new Map((ctx.people || []).map((p) => [p.id, p])), houses = new Map((ctx.households || []).map((x) => [x.id, x.name]));
    const label = (arr, id) => (arr.find((x) => x.id === id) || { label: id || "" }).label;
    const val = (g, id) => {
      switch (id) {
        case "date": return [g.date, false];
        case "who": return [(g.personIds || []).map((i) => (people.get(i) || {}).displayName).filter(Boolean).join("・"), true];
        case "house": { const hid = g.householdId || (g.personIds || []).map((i) => (people.get(i) || {}).householdId).find(Boolean); return [houses.get(hid) || "", true]; }
        case "occasion": return [g.occasion, true];
        case "item": return [g.item, true];
        case "amount": return [g.amount, false];
        case "nameOn": return [label(NAME_ON, g.nameOn), true];
        case "wallet": return [label(WALLETS, g.wallet), true];
        case "memo": return [g.memo || "", true];
        default: return [category || "交際費", true];
      }
    };
    const lines = [cols.map((c) => csvCell(c.name, true)).join(",")];
    for (const g of list) lines.push(cols.map((c) => { const [v, t] = val(g, c.id); return csvCell(v, t); }).join(","));
    return lines.join("\r\n") + "\r\n";
  }

  /* ---------------- あいさつ状・家族年表（Phase 5B） ---------------- */

  /** 家の年ごとの欄 greetings の一つ（無ければ { year }）。 */
  const GREETINGS = [{ id: "nengajoSent", label: "出した" }, { id: "nengajoReceived", label: "もらった" }, { id: "mourning", label: "喪中" },
    { id: "kanchuSent", label: "寒中見舞い" }, { id: "shochuSent", label: "暑中見舞い" }];
  /** 「年賀状など」で今ひらく年（greetings の year＝暮れに出す年）。年が明けても6月までは前の暮れのぶん——届いた年賀状や寒中を付けるのはこの間で、
      明けた年に付けると、次の暮れの年賀状が済んだことになる。 */
  const greetYear = (today) => +today.slice(0, 4) - (+today.slice(5, 7) <= 6 ? 1 : 0);
  const greetingOf = (h, y) => (Array.isArray(h && h.greetings) ? h.greetings : []).find((g) => g && g.year === y) || { year: y };
  /** y 年の欄を patch で直した greetings の全体（ほかの年・知らない欄はそのまま）。 */
  function withGreeting(h, y, patch) {
    const arr = (Array.isArray(h && h.greetings) ? h.greetings : []).filter(Boolean);
    const i = arr.findIndex((g) => g.year === y);
    const next = { ...(i >= 0 ? arr[i] : {}), ...patch, year: y };
    return i >= 0 ? arr.map((g, j) => (j === i ? next : g)) : [...arr, next];
  }
  /** 宛名の CSV（宛名・住所）。式に読まれる字は ' を付ける。 */
  function addressCsv(houses) {
    const lines = [[csvCell("宛名", true), csvCell("住所", true)].join(",")];
    for (const h of houses) lines.push([csvCell(h.name, true), csvCell(h.address || "", true)].join(","));
    return lines.join("\r\n") + "\r\n";
  }

  /** 家族年表：今年から n 年（既定10）の、わが家（自分・配偶者のいる家と、子）の年齢・学年・節目と、全員の年忌。
      年齢は年末の満年齢。学年はその年度（4/2）のもの。節目：入園（年少）・入学・成人・七五三・長寿の祝い。 */
  /** basis(p, "shichigosan"|"longevity") は満か数えか（画面がならわしを引いて渡す）。無ければ、七五三は人の欄、長寿は満。 */
  function timeline(people, today, n, basis) {
    const bsOf = basis || ((p, k) => (k === "shichigosan" && p.childInfo && p.childInfo.shichigosanBasis === "kazoe" ? "kazoe" : "man"));
    const live = (people || []).filter((p) => p && !p.deletedAt);
    const homeIds = new Set(live.filter((p) => hasRole(p, "self") || hasRole(p, "spouse")).map((p) => p.householdId).filter(Boolean));
    const fam = live.filter((p) => !p.deathDate && (hasRole(p, "self") || hasRole(p, "spouse") || hasRole(p, "child") || homeIds.has(p.householdId)));
    const y0 = +today.slice(0, 4), out = [];
    const STAGE = { 年少: "入園", 小1: "小学校入学", 中1: "中学校入学", 高1: "高校入学" };
    for (let y = y0; y < y0 + (n || 10); y++) {
      const rows = [];
      for (const p of fam) {
        if (!parts(p.birthDate)) continue;
        const age = ageOn(p.birthDate, keyOf(y, 12, 31));
        if (age == null) continue;
        const school = schoolText(p, keyOf(y, 4, 2)), was = schoolText(p, keyOf(y - 1, 4, 2));
        const marks = [];
        if (STAGE[school] && school !== was) marks.push(STAGE[school]);
        if (age === 18) marks.push("成人");
        shichigosan(p.birthDate, p.sex, bsOf(p, "shichigosan")).filter((x) => x.year === y).forEach((x) => marks.push(`七五三（${x.age}歳）`));
        longevity(p.birthDate, bsOf(p, "longevity")).filter((x) => x.year === y).forEach((x) => marks.push(x.name));
        rows.push({ person: p, age: Math.floor(monthsSeen(p.birthDate, keyOf(y, 12, 31)) / 12), school, marks });
      }
      const memorial = [];
      for (const p of live.filter((q) => parts(q.deathDate))) {
        memorials(p.deathDate).filter((m) => +m.date.slice(0, 4) === y).forEach((m) => memorial.push({ person: p, date: m.date, label: m.nth === 1 ? "一周忌" : `${m.nth}回忌` }));
      }
      out.push({ year: y, rows, memorial });
    }
    return out;
  }

  /** 名前を伏せる一本（画面の「名前を続柄で出す」と、AI へ渡す文）。rows：[[名の並び], 置き換える字]。戻り (字) => 字。
      名そのもの・空白を抜いた形・切った語（下の名・名字・敬称の前）を、長いほうから一度で当てる。二人以上に当たる語は「◯◯」。
      一字の漢字と三字までのかなは、ほかの語の一部（葵祭・りんご・アンケート）を巻きこまないよう、前が同じ種類の字でなく
      （かなは助詞ならよい）、後ろが助詞・敬称・区切りのときだけ。後読み（?<!）は古い iPhone でファイルごと読めなくなるので、前の一字も掴んで書き戻す。 */
  const HIDE_AFTER = "さん|くん|ちゃん|さま|たち|君|様|先生|から|より|まで|って|なら|だけ|[とのはがをにもへでや]";
  const HIDE_TIGHT = [   // [その語か, 前に来てよい字, 後ろに来てよい字]
    [/^\p{Script=Han}$/u, "[^\\p{Script=Han}々]", "[^\\p{Script=Han}々\\p{Script=Hiragana}]|誕生|入園|入学|卒園|卒業|発表|用|達"],
    [/^\p{Script=Hiragana}{1,3}$/u, "[^\\p{Script=Hiragana}]|[とやのはがをにもへ]", "[^\\p{Script=Hiragana}]"],
    [/^[\p{Script=Katakana}ー]{1,3}$/u, "[^\\p{Script=Katakana}ー]", "[^\\p{Script=Katakana}ー\\p{Script=Hiragana}]"],
  ];
  function hider(rows) {
    const to = new Map(), len = (w) => [...w].length, any = (ws) => ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    for (const [names, l] of rows) {
      const words = new Set();
      for (const x of names) {
        const t = String(x || "").trim();
        for (const w of [t, t.replace(/\s+/g, ""), ...t.split(/[\s（）()・／]+/)]) { words.add(w); words.add(w.replace(/(さん|くん|君|ちゃん|様|さま|先生)$/, "")); }
      }
      for (const w of words) if (w) to.set(w, to.has(w) && to.get(w) !== l ? "◯◯" : l);
    }
    for (const [, l] of rows) if (l) to.set(l, l);   // 置き換えた先の字（呼び名「健一おじさん」）の中の名には、もう当てない
    const all = [...to.keys()].sort((a, b) => len(b) - len(a)), tight = HIDE_TIGHT.map(([is]) => all.filter((w) => is.test(w)));
    const long = any(all.filter((w) => len(w) > 1 && !tight.some((ws) => ws.includes(w))));
    /* どの組も「前の一字」「名」の二つの括り。長い語は前を見ないので空。 */
    const src = long ? [`()(${long})`] : [];
    tight.forEach((ws, i) => { if (ws.length) src.push(`(^|${HIDE_TIGHT[i][1]})${long ? `(?!${long})` : ""}(${any(ws)})(?=$|${HIDE_TIGHT[i][2]}|${HIDE_AFTER})`); });
    if (!src.length) return (t) => String(t == null ? "" : t);
    const re = new RegExp(src.join("|"), "gu");
    return (t) => String(t == null ? "" : t).replace(re, (...g) => {
      for (let i = 1; i < src.length * 2; i += 2) if (g[i + 1] !== undefined) return g[i] + to.get(g[i + 1]);
      return g[0];
    });
  }

  KN.social = {
    hider,
    GREETINGS, greetYear, greetingOf, withGreeting, addressCsv, timeline,
    REGIONS, OCCASIONS, NAME_ON, WALLETS, parseDay, giftYear, bareName: bare, parseGift, parseGifts, occasionGuess, giftBundleKey, noThanks, CSV_COLUMNS, expenseOf, expenseSummary, giftsCsv, NOSHI_GIVE, RATE_PREFIX, rateKey, ratesOf, relationOf, actualsOf, checkOf, RETURN_RULES, RETURN_POLICIES, NOTICE_DAYS, STAGES, followOf, thanked, stageOf, nextStep, dueOf, parseBirth, addDays, ageOn, fiscalYear, entryYear, classAge, grade, kazoe, yearOfAge,
    shichigosan, memorials, longevity, nthWeekday, mothersDay, fathersDay, keiroDay,
    ageText, schoolText, monthDay, onYear, graph, kin, kinWords, kinNamed, relKey, lineup, surname, views, findPeople, nameKey, sameAs, samePairs, fuse,
  };
})();
