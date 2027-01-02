/* social のルールエンジン（docs/social/PLAN.md §5・data.md）。カード×人・家×設定から発生と準備開始日を毎回計算（反応だけ suggestions へ）。日は UTC の暦の 'YYYY-MM-DD'。 */
(function () {
  "use strict";

  const KN = window.KN;
  const V = () => KN.social;
  const SEED = () => KN.socialSeed;

  /* 今日から何日先までの準備を出すか（準備開始日がこの日までのもの）。 */
  const HORIZON = 120;
  /* 期限の何日前に知らせるか（段階）。 */
  const NOTICE = [14, 7, 3, 1];

  /* ---------------- 日付 ---------------- */

  const pad = (n) => String(n).padStart(2, "0");
  const keyOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  function parts(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
    return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  }
  const utc = (key) => { const p = parts(key); return p ? Date.UTC(p.y, p.m - 1, p.d) : NaN; };
  /** a から b までの日数（b が後なら正）。 */
  const daysTo = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
  const add = (key, n) => V().addDays(key, n);
  /* 作った時刻（UTC の ISO）を手元の日に。頭の10字を切ると、日本の0〜9時に作ったものが前の日になる。 */
  const localDay = (iso) => {
    if (parts(iso)) return iso;   // 日だけの字はそのまま（new Date は UTC の0時と読む）
    const d = new Date(iso || "");
    return isNaN(d) ? "" : KN.util.dayKey(d);
  };
  /** その年のその月日（2/29 は平年なら 2/28）。 */
  const onYear = (md, y) => V().onYear(md, y);
  /** 月を足す（月末は詰める：1/31 の1か月後は 2/28）。 */
  function addMonths(key, n) {
    const p = parts(key);
    if (!p) return "";
    const t = p.m - 1 + n, y = p.y + Math.floor(t / 12), m = ((t % 12) + 12) % 12 + 1;
    return keyOf(y, m, Math.min(p.d, new Date(Date.UTC(y, m, 0)).getUTCDate()));
  }
  /** 'M/D'。 */
  const md = (key) => { const p = parts(key); return p ? `${p.m}/${p.d}` : ""; };

  /* ---------------- 旧暦（沖縄のお中元＝旧暦 7/13〜7/15） ----------------
     旧暦の7月は「処暑（太陽黄経150度）を含む月」。その月の朔（新月）の日が 7/1。日本時間の日で比べる。
     新月は Meeus『天文アルゴリズム』49章の主な項、太陽の黄経は25章の略式（どちらも誤差は数分〜十数分）。 */
  const RAD = Math.PI / 180;
  const sin = (deg) => Math.sin(deg * RAD);
  function newMoonJde(k) {
    const T = k / 1236.85;
    const E = 1 - 0.002516 * T - 0.0000074 * T * T;
    const M = 2.5534 + 29.1053567 * k - 0.0000014 * T * T;
    const Mp = 201.5643 + 385.81693528 * k + 0.0107582 * T * T + 0.00001238 * T * T * T;
    const F = 160.7108 + 390.67050284 * k - 0.0016118 * T * T;
    const Om = 124.7746 - 1.56375588 * k + 0.0020672 * T * T;
    return 2451550.09766 + 29.530588861 * k + 0.00015437 * T * T
      - 0.4072 * sin(Mp) + 0.17241 * E * sin(M) + 0.01608 * sin(2 * Mp) + 0.01039 * sin(2 * F)
      + 0.00739 * E * sin(Mp - M) - 0.00514 * E * sin(Mp + M) + 0.00208 * E * E * sin(2 * M)
      - 0.00111 * sin(Mp - 2 * F) - 0.00057 * sin(Mp + 2 * F) + 0.00056 * E * sin(2 * Mp + M)
      - 0.00042 * sin(3 * Mp) + 0.00042 * E * sin(M + 2 * F) + 0.00038 * E * sin(M - 2 * F)
      - 0.00024 * E * sin(2 * Mp - M) - 0.00017 * sin(Om) - 0.00007 * sin(Mp + 2 * M);
  }
  function sunLongitude(jd) {
    const T = (jd - 2451545) / 36525;
    const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
    const C = (1.914602 - 0.004817 * T) * sin(M) + (0.019993 - 0.000101 * T) * sin(2 * M) + 0.000289 * sin(3 * M);
    const lon = L0 + C - 0.00569 - 0.00478 * sin(125.04 - 1934.136 * T);
    return ((lon % 360) + 360) % 360;
  }
  /** ユリウス日 → 日本時間の日。 */
  function jstDay(jd) {
    const t = new Date((jd - 2440587.5) * 864e5 + 9 * 3600e3);
    return keyOf(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  /** y 年に太陽の黄経が lon 度になる日（日本時間）。春分0・小暑105・立秋135・処暑150・秋分180・立春315。 */
  function termDay(y, lon) {
    let jd = Date.UTC(y, 0, 1) / 864e5 + 2440587.5 + ((79 + (lon / 360) * 365.2422) % 365.2422);
    for (let i = 0; i < 5; i++) {
      const d = ((lon - sunLongitude(jd) + 540) % 360) - 180;
      jd += (d / 360) * 365.2422;
    }
    return jstDay(jd);
  }
  /** その年の旧暦 7/1（グレゴリオ暦の日）。 */
  function lunar7(y) {
    const shosho = termDay(y, 150);
    const k0 = Math.floor((y + 0.64 - 2000) * 12.3685);
    let best = "";
    for (let k = k0 - 2; k <= k0 + 2; k++) {
      const day = jstDay(newMoonJde(k));
      if (day <= shosho && day > best) best = day;
    }
    return best;
  }
  /** 'MM-DD'・'lunar-MM-DD'（旧暦は7月だけ）・'term-黄経±日'（節気から何日。'term-315-1'＝立春の前日）を、その年の日に。 */
  function dayIn(spec, y) {
    const lu = /^lunar-07-(\d{2})$/.exec(spec || "");
    if (lu) return add(lunar7(y), +lu[1] - 1);
    const te = /^term-(\d{1,3})([+-]\d+)?$/.exec(spec || "");
    if (te) return add(termDay(y, +te[1]), te[2] ? +te[2] : 0);
    return /^\d{2}-\d{2}$/.test(spec || "") ? onYear(spec, y) : "";
  }

  /* ---------------- 下ごしらえ ---------------- */

  const live = (a) => (Array.isArray(a) ? a : []).filter((x) => x && !x.deletedAt);
  const hasRole = (p, r) => Array.isArray(p.roles) && p.roles.includes(r);
  const NONE = Object.freeze([]);
  /** 鍵ごとの束（元の順のまま）。束は読むだけ（引いた側で書き換えない）。 */
  function groupBy(list, keyOf) {
    const m = new Map();
    for (const x of list) { const k = keyOf(x), a = m.get(k); if (a) a.push(x); else m.set(k, [x]); }
    return m;
  }

  /** ctx = { people, households, gifts, events, interactions, suggestions, customs, settings }（どれも store の一覧）。 */
  function prep(ctx) {
    const c = ctx || {};
    const all = live(c.people);
    const P = all.filter((p) => !p.deathDate);
    const G = V().graph(all);
    const H = live(c.households);
    const settings = c.settings || {};
    const gifts = live(c.gifts);
    return {
      all, P, G, H, settings,
      region: settings.region || "",
      /* byOcc：行事ごとの贈答（gifts の順のまま）。前回・済の引きは札×相手ごとに通るので、全部をなめ直さない（人400・贈答1500で daily の組み直し 140ms）。 */
      gifts, byOcc: groupBy(gifts, (g) => g.occasion), events: live(c.events), interactions: live(c.interactions), todos: c.todos || [], trips: live(c.trips), areas: live(c.areas),
      sugg: Array.isArray(c.suggestions) ? c.suggestions.filter(Boolean) : [],
      customs: live(c.customs).filter((x) => typeof x.key === "string" && !x.key.startsWith(V().RATE_PREFIX)),
      house: new Map(H.map((h) => [h.id, h])),
      kids: G.kids.filter((k) => !k.deathDate),
      /* 帰省を入れてある 帰省の札（お盆・年末年始）の発生。札は出さず、帰省の一行がその代わり（消せば戻る）。 */
      homes: new Set(live(c.trips).map((t) => KN.socialTies.homeOf(t)).filter(Boolean).map((o) => o.key)),
    };
  }
  const nameOf = (x) => (x ? x.displayName || x.name || "" : "");
  /** 家の人（X.P の順）。家ごとの束は一度だけ組む（札×家ごとに通るので）。 */
  const membersOf = (X, hid) => (X.mem || (X.mem = groupBy(X.P, (p) => p.householdId))).get(hid) || NONE;
  const houseOfPerson = (X, p) => (p && p.householdId && X.house.get(p.householdId)) || null;

  /** 自分から見た続き（"parent"・"spouse.parent"・"sibling.child" ほか）。 */
  function relFromSelf(X, p) {
    const self = X.G.self;
    if (!self || self.id === p.id) return "";
    return V().relKey(X.all, self.id, p.id, X.G);
  }
  /* 役の条件（付録A の conditions.role）。roles に書いてあればそれで、無ければ続柄の道から。 */
  const ROLE_TEST = {
    mother: (X, p, k) => hasRole(p, "mother") || ((k === "parent" || k === "spouse.parent") && p.sex === "female"),
    father: (X, p, k) => hasRole(p, "father") || ((k === "parent" || k === "spouse.parent") && p.sex === "male"),
    parent: (X, p, k) => ["mother", "father", "parent"].some((r) => hasRole(p, r)) || k === "parent" || k === "spouse.parent",
    /* 敬老の日：子どもから見た祖父母（＝自分と妻の親）。子がいなければ自分の祖父母。 */
    grandparent: (X, p, k) => hasRole(p, "grandparent")
      || (X.kids.length ? X.kids.some((c) => V().relKey(X.all, c.id, p.id, X.G) === "parent.parent") : k === "parent.parent"),
    nephewNiece: (X, p, k) => hasRole(p, "nephewNiece") || k === "sibling.child" || k === "spouse.sibling.child",
  };
  const parentsHouse = (X, h) => membersOf(X, h.id).some((m) => roleIs(X, m, "parent"));
  function roleIs(X, p, role) {
    const t = ROLE_TEST[role];
    return t ? t(X, p, relFromSelf(X, p)) : hasRole(p, role);
  }

  /* ---------------- 発生 ---------------- */

  /* カード → 贈答の行事（去年の履歴を引くため）。 */
  const OCCASION = {
    "annual.otoshidama": "お年玉", "annual.hinamatsuri": "節句", "annual.tango": "節句", "annual.nyugaku-iwai": "入園入学",
    "annual.hahanohi": "母の日", "annual.chichinohi": "父の日", "annual.ochugen": "お中元", "annual.keiro": "敬老の日",
    "annual.oseibo": "お歳暮", "annual.christmas": "クリスマス", "age.birthday": "誕生日", "age.hatsutanjo": "初誕生",
    "age.shichigosan": "七五三", "age.choju": "長寿", "anniv.memorial": "法事",
    "annual.hatsuzekku-hina": "節句", "annual.hatsuzekku-tango": "節句", "anniv.hatsubon": "法事",
  };
  /* 家の条件「贈る・出す家」と、家の欄 flags の名。 */
  const SENDS = ["sendsOchugen", "sendsOseibo", "sendsNengajo", "sendsShochu"];

  /** 一つの条件を満たすか。t は対象（{ kind, person?, house? }）、date はその発生の日。 */
  function condOk(X, card, t, key, want, date) {
    const p = t.person, h = t.house;
    const y = +date.slice(0, 4);
    switch (key) {
      case "role": return !!p && roleIs(X, p, want);
      case "enrolled": {
        if (!p) return false;
        const inSchool = !!(p.childInfo && p.childInfo.enrolled) || !!V().grade(p.birthDate, V().fiscalYear(date));
        return want ? inSchool : !inSchool;
      }
      /* 親の家：自分か配偶者の親が住む家（親の銀婚式・金婚式）。 */
      case "parentsHouse": return !!h && parentsHouse(X, h) === !!want;
      case "wantsDaycare": return !!p && !!(p.childInfo && p.childInfo.wantsDaycare) === !!want;
      case "hasGirl": case "hasBoy": {
        if (!h) return false;
        const sex = key === "hasGirl" ? "female" : "male";
        return membersOf(X, h.id).some((m) => m.sex === sex && (() => { const a = V().ageOn(m.birthDate, date); return a != null && a <= 12; })()) === !!want;
      }
      /* 初節句：その性別の子で、節句の日に0歳（節句より前に生まれた）がいる家。noFirstSekku はその逆（いつもの節句のカード）。 */
      case "firstSekku": case "noFirstSekku": {
        if (!h) return false;
        const first = membersOf(X, h.id).some((m) => m.sex === want && parts(m.birthDate) && m.birthDate < date && V().ageOn(m.birthDate, date) === 0);
        return key === "firstSekku" ? first : !first;
      }
      /* 寒中見舞い（1〜6月）は前の年の暮れの年賀状で見る（greetings の year は12月の年。1月の表で入れた分も読む）。
         わが家が喪中だった年は、年賀状を出すはずだった家・もらった家にも。 */
      case "needsKanchu": {
        if (!h || ownHouse(X, h)) return false;
        const gy = +date.slice(5, 7) <= 6 ? y - 1 : y, gs = (Array.isArray(h.greetings) ? h.greetings : []).filter((x) => x && (x.year === gy || x.year === y));
        const any = (k) => gs.some((x) => !!x[k]), nengajo = SEED().cards.find((c) => c.id === "annual.nengajo") || card;
        const self = selfMourning(X, gy) && (any("nengajoReceived") || sends(X, nengajo, h, "sendsNengajo", gy, true));
        return (self || any("mourning") || (any("nengajoReceived") && !any("nengajoSent"))) === !!want;
      }
      case "mourningThisYear": return selfMourning(X, y) === !!want;
      default:
        if (SENDS.includes(key)) return !!h && sends(X, card, h, key, y) === !!want;
        return true;
    }
  }
  /* ---------------- 上書き：ならわし → 去年の履歴 → 知識カード（PLAN.md §5.1） ----------------
     ならわしは「お歳暮：やらない」「七五三：数え」のような 鍵：値。鍵はカードの題（括弧の前）か、その頭（「長寿」→ 長寿祝い）か id。
     家のならわし（家の紙の customs と、棚の scope household）が全体（棚の scope global）より先。 */
  const NO = /^(しない|やらない|なし|無し|送らない|出さない|贈らない|やめる|やめた|不要|いらない|使わない)$/;
  const YES = /^(する|やる|送る|出す|贈る|あり|要る|使う)$/;
  const bareTitle = (t) => String(t || "").replace(/[（(].*$/, "").replace(/\s+/g, "");
  function keyHits(card, key) {
    const k = String(key || "").replace(/\s+/g, ""), t = bareTitle(card.title);
    return !!k && (k === t || k === card.id || (k.length >= 2 && t.startsWith(k)));
  }
  /** カードに当たるならわしの値（家 → 全体。同じ段では新しいもの）。無ければ ""。 */
  function ruleOf(X, card, h) {
    const newest = (list) => list.filter((c) => c && keyHits(card, c.key))
      .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")))[0];
    const house = h ? newest([...(Array.isArray(h.customs) ? h.customs : []), ...X.customs.filter((c) => c.scope === "household" && c.householdId === h.id)]) : null;
    if (house && String(house.value || "").trim()) return String(house.value).trim();
    const all = newest(X.customs.filter((c) => c.scope !== "household"));
    return all ? String(all.value || "").trim() : "";
  }
  /** ならわしで「しない」か。 */
  const ruledOff = (X, card, h) => NO.test(ruleOf(X, card, h));
  /** 全体で使わないカードか（知識の面の「使わない」。棚の scope global）。 */
  const cardOff = (X, card) => NO.test(ruleOf(X, card, null)) || optOff(X, card);
  /** 選んで使うカード（optIn）：全体のならわし「使う」で出し、「使わない」で消す。値が無ければ optIn に挙げた地域だけ出す。 */
  const offByDefault = (X, card) => !!card.optIn && !(Array.isArray(card.optIn) && card.optIn.includes(X.region));
  function optOff(X, card) {
    if (!card.optIn) return false;
    const v = ruleOf(X, card, null);
    return YES.test(v) ? false : NO.test(v) ? true : offByDefault(X, card);
  }

  /** 贈答の日の読み：日が正しいか（ok）・その年（y）・日の無い予定が効く間（作った手元の日 from から until の前まで）。
      札×相手ごとに同じ贈答を読むので、X ごとに一度だけ。 */
  function dayOf(X, g) {
    const m = X.gday || (X.gday = new Map());
    let d = m.get(g);
    if (!d) {
      const ok = !!parts(g.date), c = ok ? "" : localDay(g.createdAt), on = !ok && !!parts(c);
      d = { ok, y: ok ? g.date.slice(0, 4) : "", from: on ? c : "", until: on ? add(c, 365) : "" };
      m.set(g, d);
    }
    return d;
  }

  /** 対象への前回の贈答（あげた・その行事・before より前）。 */
  function lastGiven(X, card, t, before) {
    const occasion = OCCASION[card.id];
    if (!occasion) return null;
    const ids = t.kind === "household" ? new Set(membersOf(X, t.id).map((p) => p.id)) : new Set(t.person ? [t.person.id] : []);
    return (X.byOcc.get(occasion) || NONE).filter((g) => g.direction === "given" && g.occasion === occasion && dayOf(X, g).ok && g.date < before
      && ((t.kind === "household" && g.householdId === t.id) || (g.personIds || []).some((i) => ids.has(i))))
      .sort((a, b) => b.date.localeCompare(a.date))[0] || null;
  }

  /** その発生を済にする贈り物（AUDIT A4・B4）：その行事・その相手（家なら家か家の人）・その年の「あげた／予定」。
      日の無い予定は、入れた日から1年の間の発生（期限が入れた日より後）に効く。済の印は書かない（写さず引く。贈り物を消せば提案は戻る）。 */
  function paidBy(X, card, t, date, due) {
    const occasion = OCCASION[card.id];
    if (!occasion) return null;
    const ids = t.kind === "household" ? new Set(membersOf(X, t.id).map((p) => p.id)) : new Set(t.person ? [t.person.id] : []);
    const y = date.slice(0, 4);
    return (X.byOcc.get(occasion) || NONE).find((g) => {
      /* 額だけ決めた渡す予定（行事の紙。品物なし）では済にしない——渡す日まで紙も行も残す。 */
      if ((g.direction !== "given" && !(g.direction === "planned" && g.item)) || g.occasion !== occasion) return false;
      const d = dayOf(X, g);
      if (d.ok ? d.y !== y : !(g.direction === "planned" && d.from && d.from <= (due || date) && date < d.until)) return false;
      return (t.kind === "household" && g.householdId === t.id) || (g.personIds || []).some((i) => ids.has(i));
    }) || null;
  }

  /* 年賀状・寒中・暑中は、家の年ごとの欄 greetings（「年賀状など」の表）が記録。出したの印があればその発生は済（写さず引く）。
     表の year は12月の年なので、寒中見舞い（1〜6月）は前の年の欄（1月の表で入れた分も読む）。 */
  const GREET = { "annual.nengajo": "nengajoSent", "annual.kanchu": "kanchuSent", "annual.shochu": "shochuSent" };
  /** この発生の済を書く先 { id 家, y, key }。あいさつ状でなければ null。 */
  function greetOf(s) {
    const key = GREET[s.cardId], d = s.date || s.dueDate;
    return key && s.householdId && d ? { id: s.householdId, key, y: +d.slice(0, 4) - (key === "kanchuSent" && +d.slice(5, 7) <= 6 ? 1 : 0) } : null;
  }
  function greeted(h, g, date) {
    return !!g && (Array.isArray(h.greetings) ? h.greetings : []).some((x) => x && x[g.key] && (x.year === g.y || (g.key === "kanchuSent" && x.year === +date.slice(0, 4))));
  }

  /** 親等（続柄の道から。親子は1・きょうだいは2・配偶者は0、親の配偶者は親と読む）。線が無い人と、身内でない人
      （子の配偶者の親・配偶者のきょうだいの配偶者＝配偶者を途中か両端に挟む道）は Infinity。 */
  const STEP = { parent: 1, child: 1, sibling: 2, spouse: 0 };
  function degreeOf(key) {
    const s = String(key || "").replace(/parent\.spouse/g, "parent").split(".");
    if (!s[0] || s.slice(1, -1).includes("spouse") || (s.length > 2 && s[0] === "spouse" && s[s.length - 1] === "spouse")) return Infinity;
    return s.reduce((n, k) => n + STEP[k], 0);
  }
  /** わが家が喪中の年か（自分か配偶者の二親等までの身内がその年に亡くなった。おじ・おば・甥・姪は入れない）。 */
  function selfMourning(X, y) {
    return X.all.some((q) => q.deathDate && +q.deathDate.slice(0, 4) === y && degreeOf(relFromSelf(X, q)) <= 2);
  }
  /** 自分の住む家（年賀状・お歳暮の相手にしない）。 */
  const ownHouse = (X, h) => !!(X.G.self && X.G.self.householdId && X.G.self.householdId === h.id);

  /** 家が「贈る・出す」か：ならわし → 家の欄 flags → 履歴（2年以内にその行事であげた・年賀状を出した）。
      mourn を立てると わが家の喪中を見ない（喪中の年に「本当なら出す家」を寒中見舞いへ回すため）。 */
  function sends(X, card, h, flag, y, mourn) {
    if (ownHouse(X, h)) return false;
    /* 喪中の家と、わが家が喪中の年には年賀状を出さない（自動で外す。ならわしの「送る」より先）。 */
    if (flag === "sendsNengajo" && ((Array.isArray(h.greetings) ? h.greetings : []).some((g) => g && g.year === y && g.mourning) || (!mourn && selfMourning(X, y)))) return false;
    const v = ruleOf(X, card, h);
    if (NO.test(v)) return false;
    if (YES.test(v)) return true;
    const f = h.flags && h.flags[flag];
    if (f === true || f === false) return f;
    if (flag === "sendsNengajo") return (Array.isArray(h.greetings) ? h.greetings : []).some((g) => g && g.nengajoSent && g.year <= y && g.year >= y - 2);
    const last = lastGiven(X, card, { kind: "household", id: h.id }, keyOf(y, 1, 1));
    return !!last && +last.date.slice(0, 4) >= y - 2;
  }

  /** カードの当てはまる相手（appliesTo と conditions）。 */
  function targetsOf(X, card, date) {
    const conds = Object.entries(card.conditions || {});
    const ok = (t) => conds.every(([k, v]) => condOk(X, card, t, k, v, date));
    let list;
    switch (card.appliesTo) {
      case "household": list = X.H.map((h) => ({ kind: "household", id: h.id, house: h, name: h.name })); break;
      case "person": list = X.P.filter((p) => !hasRole(p, "self")).map((p) => ({ kind: "person", id: p.id, person: p, house: houseOfPerson(X, p), name: nameOf(p) })); break;
      case "child": list = X.kids.map((p) => ({ kind: "person", id: p.id, person: p, house: houseOfPerson(X, p), name: nameOf(p) })); break;
      /* わが家向け：家族の基本（自分）が入るまでは出さない。 */
      default: list = X.G.self ? [{ kind: "self", id: "self", name: "" }] : [];
    }
    return list.filter(ok);
  }

  /** 毎年の型（annual・annualRange・nthWeekday・anniversary）の、y 年の { date, due, where }。 */
  function yearly(X, card, y, t) {
    const tr = card.trigger;
    switch (tr.type) {
      case "annual": { const d = keyOf(y, tr.month, tr.day); return { date: d, due: d }; }
      case "nthWeekday": { const d = V().nthWeekday(y, tr.month, tr.weekday, tr.nth); return d ? { date: d, due: d } : null; }
      case "annualRange": {
        let s = tr.start, e = tr.end, where = "";
        if (tr.regionTable) {
          const table = SEED()[tr.regionTable] || {};
          where = (t.house && t.house.region) || X.region;
          const row = table[where] || table[X.region] || table[""];
          s = row.start; e = row.end;
        }
        const ds = dayIn(s, y), de0 = dayIn(e, y);
        if (!ds || !de0) return null;
        const de = de0 < ds ? dayIn(e, y + 1) : de0;
        return { date: ds, due: de, where };
      }
      case "anniversary": {
        const base = X.settings[tr.field];
        const b = parts(base);
        if (!b || y <= b.y) return null;
        const d = onYear(base.slice(5), y);
        return { date: d, due: d, nth: y - b.y };
      }
      default: return null;
    }
  }

  /** 人に付く型（birthday・age・schoolYear・shichigosan・longevity・memorial）の日の一覧 [{ date, due, label }]。 */
  function personal(X, card, p) {
    const tr = card.trigger, out = [];
    const birth = parts(p.birthDate) ? p.birthDate : "";
    switch (tr.type) {
      case "birthday": {
        const m = V().monthDay(p);
        if (!m || p.deathDate) break;
        for (const y of X.years) {
          const d = onYear(m, y);
          const a = birth ? y - +birth.slice(0, 4) : null;
          if (!birth || d > birth) out.push({ date: d, due: d, label: a != null ? `${a}歳` : "" });
        }
        break;
      }
      case "age": {
        if (!birth || p.deathDate) break;
        const d = tr.months ? addMonths(birth, tr.months) : onYear(birth.slice(5), +birth.slice(0, 4) + (tr.years || 0));
        out.push({ date: d, due: d, label: tr.months ? `生後${tr.months}か月` : `${tr.years}歳` });
        break;
      }
      case "schoolYear": {
        if (!birth || p.deathDate) break;
        const e = V().entryYear(birth);
        const fys = tr.grades ? tr.grades.map((g) => [e + g - 1, g]) : [[e + (tr.classAge - 6), null]];
        for (const [fy, g] of fys) {
          /* end：その学年の年度のうちの日（1〜3月なら翌年）。無ければ、その学年に上がる前の日（入学祝いは前の3月）。 */
          const d = keyOf(fy + (tr.end && tr.month <= 3 ? 1 : 0), tr.month, tr.day);
          out.push({ date: d, due: d, label: g ? gradeName(g) : "" });
        }
        break;
      }
      /* 二十歳のつどい：20歳になる年度の成人の日（1月の第2月曜）。 */
      case "comingOfAge": {
        if (!birth || p.deathDate) break;
        const d = V().nthWeekday(V().entryYear(birth) + 14, 1, 1, 2);
        out.push({ date: d, due: d, label: "二十歳のつどい" });
        break;
      }
      /* 数え年の◯歳の年の月日（十三参り）。 */
      case "kazoe": {
        if (!birth || p.deathDate) break;
        const d = keyOf(+birth.slice(0, 4) + tr.age - 1, tr.month, tr.day);
        out.push({ date: d, due: d, label: `数え${tr.age}歳` });
        break;
      }
      /* 本厄（数え年）：その年の元日から節分まで。性別が無ければ出さない。 */
      case "yakudoshi": {
        if (!birth || p.deathDate) break;
        for (const a of (tr.ages[p.sex] || [])) {
          const y = +birth.slice(0, 4) + a - 1;
          out.push({ date: keyOf(y, 1, 1), due: dayIn("term-315-1", y), label: `本厄（数え${a}歳）` });
        }
        break;
      }
      /* 初盆：忌明け（命日から49日）のあとの最初のお盆（8/13）。 */
      case "hatsubon": {
        if (!parts(p.deathDate)) break;
        const after = add(p.deathDate, 49);
        let d = keyOf(+after.slice(0, 4), 8, 13);
        if (d < after) d = keyOf(+after.slice(0, 4) + 1, 8, 13);
        out.push({ date: d, due: d, label: "初盆" });
        break;
      }
      case "shichigosan": {
        if (!birth || p.deathDate) break;
        const basis = basisOf(X, card, p, "shichigosan");
        const ages = p.sex === "female" ? tr.ages.female : p.sex === "male" ? maleAges(X, card, p, tr.ages.male) : [...new Set([...tr.ages.female, ...tr.ages.male])].sort();
        for (const a of ages) {
          const d = keyOf(V().yearOfAge(birth, a, basis), 11, 15);
          out.push({ date: d, due: d, label: `${a}歳（${basis === "kazoe" ? "数え" : "満"}）` });
        }
        break;
      }
      case "longevity": {
        if (!birth || p.deathDate) break;
        const basis = basisOf(X, card, p, "longevity");
        for (const l of V().longevity(birth, basis).filter((x) => tr.ages.includes(x.age))) {
          const d = onYear(birth.slice(5), l.year);
          out.push({ date: d, due: d, label: `${l.name}（${basis === "kazoe" ? "数え" : "満"}${l.age}歳）` });
        }
        break;
      }
      case "memorial": {
        for (const m of V().memorials(p.deathDate).filter((x) => tr.nths.includes(x.nth))) {
          out.push({ date: m.date, due: m.date, label: m.nth === 1 ? "一周忌" : `${m.nth}回忌` });
        }
        break;
      }
      default: break;
    }
    return out;
  }
  /* 満か数えか：人の欄（七五三）→ ならわし（その人の家 → 全体）→ 満。 */
  function basisOf(X, card, p, kind) {
    const own = kind === "shichigosan" && p.childInfo && p.childInfo.shichigosanBasis;
    if (own === "kazoe" || own === "man") return own;
    const v = ruleOf(X, card, houseOfPerson(X, p));
    return /数え/.test(v) ? "kazoe" : "man";
  }
  /* 男の子の3歳も祝う地域・家（ならわし「七五三：男の子3歳も」）。 */
  function maleAges(X, card, p, ages) {
    return /3歳|三歳/.test(ruleOf(X, card, houseOfPerson(X, p))) ? [...new Set([3, ...ages])].sort((a, b) => a - b) : ages;
  }

  /** 持ち主：家の持ち主 → 領域（areas）の持ち主 → 既定（自分）。 */
  const OWNERS = ["self", "spouse", "both"];
  function ownerOf(X, card, t) {
    const h = t.house || (t.person && houseOfPerson(X, t.person)) || null;
    if (h && OWNERS.includes(h.owner)) return h.owner;
    const area = X.areas.find((a) => (h && Array.isArray(a.householdIds) && a.householdIds.includes(h.id))
      || (!h && (a.name === card.title || a.name === card.category)));
    return area && OWNERS.includes(area.owner) ? area.owner : "self";
  }

  /** 一つの発生を組む。理由（why）には地域と、前回の贈答（去年の履歴）。 */
  function occ(X, card, t, o, period) {
    const light = card.id === "age.birthday" && !!X.dear && !X.dear(t.id);   // 贈り合わない相手の誕生日は、当日だけ（social-who.js の dear）
    const lead = !light && Number.isFinite(card.leadDays) ? card.leadDays : 0;
    const last = t.kind === "person" || t.kind === "household" ? lastGiven(X, card, t, o.date) : null;
    const paid = t.kind === "person" || t.kind === "household" ? paidBy(X, card, t, o.date, o.due) : null;
    const sent = t.kind === "household" && t.house && greeted(t.house, greetOf({ cardId: card.id, householdId: t.house.id, date: o.date }), o.date);
    const why = [];
    if (o.where) why.push(o.where);
    if (last) why.push(`前回 ${last.item || last.occasion}（${last.date.slice(0, 4)}）`);
    return {
      key: `${card.id}|${t.kind === "self" ? "self" : (t.kind === "household" ? "h:" : t.kind === "event" ? "e:" : "p:") + t.id}|${period}`,
      cardId: card.id, title: card.title, text: card.suggestion, noshi: card.noshi || "", source: "card",
      target: t.kind, targetId: t.kind === "self" ? null : t.id, name: t.name || "",
      personId: t.person ? t.person.id : null, householdId: t.house ? t.house.id : null,
      label: o.label || "", where: o.where || "", why,
      date: o.date, dueDate: o.due, startDate: o.start || add(o.date, -lead), owner: ownerOf(X, card, t), paidBy: paid ? paid.id : sent ? "greet" : null, ...(light ? { light } : {}),
    };
  }

  /** カード一枚の発生（窓の外も含む。窓で切るのは occurrences）。 */
  function cardOccurrences(X, card) {
    const tr = card.trigger || {}, out = [];
    switch (tr.type) {
      case "annual": case "annualRange": case "nthWeekday": case "anniversary":
        for (const y of X.years) {
          const probe = yearly(X, card, y, {});
          if (!probe) continue;
          for (const t of targetsOf(X, card, probe.date)) {
            const o = tr.regionTable ? yearly(X, card, y, t) : probe;
            if (!o) continue;
            if (o.nth) o.label = `${o.nth}年`;
            out.push(occ(X, card, t, o, y));
          }
        }
        break;
      case "once": {
        const d = tr.date;
        for (const t of targetsOf(X, card, d)) out.push(occ(X, card, t, { date: d, due: d }, d));
        break;
      }
      case "birthday": case "age": case "schoolYear": case "shichigosan": case "longevity": case "memorial":
      case "comingOfAge": case "kazoe": case "yakudoshi": case "hatsubon": {
        /* 厄年は自分も入る（わが家の人）。 */
        const base = card.appliesTo === "child" ? X.kids : tr.type === "memorial" || tr.type === "hatsubon" ? X.all.filter((p) => p.deathDate)
          : tr.type === "yakudoshi" ? X.P : X.P.filter((p) => !hasRole(p, "self"));
        for (const p of base) {
          const t = { kind: "person", id: p.id, person: p, house: houseOfPerson(X, p), name: nameOf(p) };
          for (const o of personal(X, card, p)) {
            if (Object.entries(card.conditions || {}).every(([k, v]) => condOk(X, card, t, k, v, o.date))) out.push(occ(X, card, t, o, o.date));
          }
        }
        break;
      }
      case "event": {
        for (const ev of X.events.filter((e) => e.kind === tr.eventKind && parts(e.date))) {
          const ids = Array.isArray(ev.personIds) ? ev.personIds : [];
          const ps = ids.map((i) => X.G.byId.get(i)).filter(Boolean);
          const house = (ev.householdId && X.house.get(ev.householdId)) || houseOfPerson(X, ps[0]) || null;
          const t = { kind: "event", id: ev.id, person: ps[0] || null, house, name: ps.length ? ps.map(nameOf).join("・") : (house ? house.name : "") };
          out.push(occ(X, card, t, { date: ev.date, due: add(ev.date, EVENT_DAYS[tr.eventKind] || 14), start: ev.date }, ev.date));
        }
        break;
      }
      /* 家の結婚した日（household.weddingDate）から years 年目。欄の無い家は出さない。 */
      case "houseAnniv": {
        for (const h of X.H.filter((x) => parts(x.weddingDate))) {
          const d = onYear(h.weddingDate.slice(5), +h.weddingDate.slice(0, 4) + tr.years);
          const t = { kind: "household", id: h.id, house: h, name: h.name };
          if (Object.entries(card.conditions || {}).every(([k, v]) => condOk(X, card, t, k, v, d))) out.push(occ(X, card, t, { date: d, due: d, label: `${tr.years}年` }, d.slice(0, 4)));
        }
        break;
      }
      /* 妊娠：出来事 pregnancy の出産予定日（dueDate）から。from・to は妊娠の日数（0日目＝予定日の280日前）。
         わが家（人が自分か配偶者だけ）のときだけ。予定日の無い記録は出さない。inu は from〜to の戌の日。 */
      case "pregnancy": {
        const ours = (p) => hasRole(p, "self") || hasRole(p, "spouse") || relFromSelf(X, p) === "spouse";
        for (const ev of X.events.filter((e) => e.kind === "pregnancy" && parts(e.dueDate))) {
          const ps = (Array.isArray(ev.personIds) ? ev.personIds : []).map((i) => X.G.byId.get(i)).filter(Boolean);
          if (!ps.every(ours)) continue;
          const day = (n) => add(ev.dueDate, n - 280), from = day(tr.from), to = day(tr.to != null ? tr.to : tr.from);
          const t = { kind: "event", id: ev.id, person: ps[0] || null, house: houseOfPerson(X, ps[0]), name: ps.map(nameOf).join("・") };
          let o;
          if (tr.inu) {
            const inu = [];
            for (let d = from; d <= to; d = add(d, 1)) if (isInu(d)) inu.push(d);
            if (!inu.length) continue;
            o = { date: inu[0], due: inu[0], label: `戌の日 ${inu.map(md).join("・")}` };
          } else o = { date: from, due: to, label: from === to ? md(from) : `${md(from)}〜${md(to)}` };
          out.push(occ(X, card, t, o, ev.dueDate));
        }
        break;
      }
      case "interval": {
        for (const p of X.P.filter((q) => q.keepInTouchDays > 0 && !hasRole(q, "self"))) {
          const seen = [p.lastContact, ...X.interactions.filter((i) => (i.personIds || []).includes(p.id)).map((i) => i.date), ...X.todos.filter((i) => i.personIds.includes(p.id)).map((i) => i.date),
            ...KN.socialTies.stayDays(p, X.trips, X.today)]
            .filter((d) => parts(d)).sort().pop() || localDay(p.createdAt);
          if (!parts(seen)) continue;
          const d = add(seen, p.keepInTouchDays), due = d < X.today ? X.today : d;
          const t = { kind: "person", id: p.id, person: p, house: houseOfPerson(X, p), name: nameOf(p) };
          const o = occ(X, card, t, { date: due, due, start: due }, seen);
          o.why.push(`前回は${md(seen)}`);
          out.push(o);
        }
        break;
      }
      default: break;   /* giftReceived は贈答から（区切り4） */
    }
    return out;
  }
  /* 戌の日：1900-01-01 が甲戌。そこから12日ごと。 */
  const isInu = (d) => (((Date.parse(d + "T00:00:00Z") - Date.parse("1900-01-01T00:00:00Z")) / 864e5) % 12 + 12) % 12 === 0;
  /* 出来事の知らせ：何日まで出すか（目安）。 */
  const EVENT_DAYS = { birth: 30, marriage: 30, death: 7, hospital: 14, moving: 30, enrollment: 30, stay: 2 };

  /* ---------------- 贈答のあと（PLAN.md §5.4） ----------------
     もらった贈答から：お礼（期限 thanksDue。過ぎても残す）と、お返し（要る・済んでいない・期限ありなら、期限の14日前から）。
     欄は贈答のまま読む（提案の棚へ写さない）。済は贈答の欄（thanks・returnStage）を進める。 */
  const GIFT_CARD = "event.gift-received";
  const yen = (n) => "¥" + Number(n).toLocaleString("ja-JP");
  function giftOccurrences(X) {
    const card = SEED().cards.find((c) => c.id === GIFT_CARD) || { id: GIFT_CARD, title: "いただき物のお礼", suggestion: "" };
    /* 同じ日に同じ相手からもらった物は一つの知らせ（giftIds に全部。鍵は先頭の一件の鍵のまま＝一件のときと同じ）。 */
    const groups = new Map();
    for (const g of X.gifts) {
      if (g.direction !== "received") continue;
      const k = V().giftBundleKey(g) || "g:" + g.id;
      groups.set(k, [...(groups.get(k) || []), g]);
    }
    const out = [];
    for (const gs of [...groups.values()].map((xs) => xs.sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || ""))))) {
      const g = gs[0], ps = (Array.isArray(g.personIds) ? g.personIds : []).map((i) => X.G.byId.get(i)).filter(Boolean);
      const house = (g.householdId && X.house.get(g.householdId)) || houseOfPerson(X, ps[0]) || null;
      const t = { kind: ps.length ? "person" : house ? "household" : "self", person: ps[0] || null, house };
      const base = { cardId: card.id, source: "gift", target: t.kind, targetId: ps.length ? ps[0].id : house ? house.id : null,
        name: ps.length ? ps.map(nameOf).join("・") : house ? house.name : "", personId: ps.length ? ps[0].id : null,
        householdId: house ? house.id : null, label: g.occasion || "", where: "", owner: ownerOf(X, card, t) };
      const items = (xs) => xs.map((x) => x.item || x.occasion || "").filter(Boolean);
      const ids = (xs) => ({ giftId: xs[0].id, ...(xs.length > 1 ? { giftIds: xs.map((x) => x.id) } : {}) });
      const open = gs.map((x) => ({ x, due: parts(x.thanksDue) ? x.thanksDue : parts(x.date) ? add(x.date, 3) : null })).filter((y) => !V().thanked(y.x) && y.due);
      if (open.length) {
        const f = open[0].x, due = open.map((y) => y.due).sort()[0], xs = open.map((y) => y.x);
        out.push({ ...base, ...ids(xs), key: `${card.id}|g:${f.id}|thanks`, part: "thanks", title: "お礼", text: card.suggestion, noshi: "",
          why: items(xs), date: f.date || due, startDate: parts(f.date) ? f.date : due, dueDate: due });
      }
      const ret = gs.filter((x) => x.returnPolicy === "required" && x.returnStage !== "done" && parts(x.returnDue));
      if (ret.length) {
        const fs = ret.map((x) => V().followOf(x, { people: X.all })), due = ret.map((x) => x.returnDue).sort()[0];
        const lo = fs.reduce((a, f) => a + (f.lo || 0), 0), hi = fs.reduce((a, f) => a + (f.hi || 0), 0), why = items(ret);
        if (fs.some((f) => f.lo != null)) why.push(lo === hi ? `目安 ${yen(lo)}` : `目安 ${yen(lo)}〜${yen(hi)}`);
        if (fs[0].note) why.push(fs[0].note);
        out.push({ ...base, ...ids(ret), key: `${card.id}|g:${ret[0].id}|return`, part: "return", title: "お返し", text: "", noshi: fs[0].noshi || "",
          why, date: due, startDate: add(due, -NOTICE[0]), dueDate: due });
      }
    }
    return out;
  }

  /** 窓の中の発生：期限が今日以後で、準備開始日が今日から HORIZON 日先まで。並べ替え済み。
      贈答のあとの分は、期限を過ぎても済むまで残す。back … 期限の過ぎたものも、その日数だけ（行事のあとの準備。over の印つき）。 */
  function occurrences(ctx, today, horizon, back) {
    const X = prep(ctx);
    X.today = today;
    X.dear = ctx && ctx.dear;
    const y = +today.slice(0, 4);
    X.years = [y - 1, y, y + 1, y + 2];
    const end = add(today, horizon || HORIZON), low = back ? add(today, -back) : today;
    const out = [];
    for (const card of SEED().cards) {
      if (optOff(X, card)) continue;
      for (const o of cardOccurrences(X, card)) {
        if (X.homes.has(o.key)) continue;
        /* ならわし（家 → 全体）で「しない」なら作らない。 */
        if (o.dueDate >= low && o.startDate <= end && !ruledOff(X, card, o.householdId ? X.house.get(o.householdId) : null)) out.push(o.dueDate < today ? { ...o, over: true } : o);
      }
    }
    for (const o of giftOccurrences(X)) if (o.startDate <= end) out.push(o);
    return sortOf(oneFirst(out), today);
  }
  /* 1歳の誕生日は初誕生へまとめる（同じ子・同じ年に初誕生が出ているときだけ。反応の棚には触れない）。 */
  function oneFirst(list) {
    const first = new Set(list.filter((o) => o.cardId === "age.hatsutanjo").map((o) => `${o.personId}|${o.date.slice(0, 4)}`));
    return first.size ? list.filter((o) => !(o.cardId === "age.birthday" && first.has(`${o.personId}|${o.date.slice(0, 4)}`))) : list;
  }

  /* ---------------- 並べ替え・知らせ ---------------- */

  /** 並びの段：①期限を過ぎたお礼 ②準備開始日を過ぎた（期限の近い順） ③今日が準備開始日 ④その他。 */
  function rankOf(s, today) {
    if (s.part === "thanks" && s.dueDate && s.dueDate < today) return 0;
    if (s.startDate < today) return 1;
    if (s.startDate === today) return 2;
    return 3;
  }
  function sortOf(list, today) {
    return list.map((s) => ({ ...s, left: s.dueDate ? daysTo(today, s.dueDate) : null, notice: noticeOf(s.dueDate, today) }))
      .sort((a, b) => rankOf(a, today) - rankOf(b, today) || String(a.dueDate).localeCompare(String(b.dueDate))
        || String(a.startDate).localeCompare(String(b.startDate)) || a.title.localeCompare(b.title, "ja") || a.key.localeCompare(b.key));
  }
  /** 知らせる日か：期限の 14・7・3・1 日前ならその数、ほかは null。 */
  function noticeOf(due, today) {
    if (!parts(due)) return null;
    const n = daysTo(today, due);
    return NOTICE.includes(n) ? n : null;
  }
  /** 今日知らせるもの：期限の 14・7・3・1 日前にあたるもの（贈り合わない相手の誕生日は前の日だけ）と、期限を過ぎたお礼。 */
  function alertsOf(list, today) {
    return list.filter((s) => !s.hidden && ((s.light ? s.notice === 1 : s.notice != null) || (s.part === "thanks" && s.dueDate < today)));
  }
  /** 今日の分：準備開始日が今日までのもの（知らせるのは準備開始日から。PLAN.md §0.3）の上から limit 件。 */
  function todayOf(list, today, limit) {
    return list.filter((s) => s.startDate <= today).slice(0, Math.max(0, limit == null ? 3 : limit));
  }

  /* ---------------- 反応（PLAN.md §5.3） ----------------
     反応だけを suggestions の棚に書く（occurrenceKey で発生と突き合わせる）。発生そのものは毎回計算する（写さず引く）。 */
  const REACTIONS = [{ id: "done", label: "完了" }, { id: "later", label: "あとで" },
    { id: "skip", label: "今年はしない" }, { id: "nextYear", label: "来年からにする" }];
  const STATUS = { done: "done", later: "snoozed", skip: "skipThisYear", drop: "skipThisYear", nextYear: "fromNextYear", never: "never" };
  const CLOSED = ["done", "skipThisYear", "fromNextYear", "never"];
  /* カード＋対象（鍵の頭二つ）。「この家とはやめる（never）」はこの単位で効く。 */
  const pairOf = (key) => String(key).split("|").slice(0, 2).join("|");

  /** 棚の反応：occurrenceKey → 新しい一件。 */
  function storedOf(list) {
    const m = new Map();
    for (const r of live(list)) {
      const k = r.occurrenceKey;
      if (!k) continue;
      const w = m.get(k);
      if (!w || String(r.updatedAt || "") > String(w.updatedAt || "")) m.set(k, r);
    }
    return m;
  }
  /** 閉じているか（済・今年はしない・来年から・やめる、あとでの間）。 */
  const closed = (s, today) => CLOSED.includes(s.status) || (s.status === "snoozed" && !!s.snoozeUntil && s.snoozeUntil > today);

  /** 提案の一覧：発生に棚の反応を重ね、閉じたものを外して並べる（opts.all で閉じたものも hidden つきで。opts.horizon で先の窓の日数、opts.back で期限を過ぎたものも over つきで）。
      棚にだけある提案（手で入れた・AI）も、開いていれば混ぜる。 */
  function suggestionsOf(ctx, today, opts) {
    const all = !!(opts && opts.all);
    const stored = storedOf(ctx && ctx.suggestions);
    const never = new Set([...stored.values()].filter((r) => r.status === "never").map((r) => pairOf(r.occurrenceKey)));
    /* 行事の紙で選んだ担当（棚 playbooks、鍵＝カード|対象。来年も同じ）。無ければ ownerOf。 */
    const own = new Map(live(ctx && ctx.playbooks).filter((r) => OWNERS.includes(r.owner)).reverse().map((r) => [r.key, r.owner]));
    const ownBy = (key, was) => own.get(pairOf(key)) || was;
    /* 「日時を決める」で daily に入れた用事（socialTodo.ties）：済ませていれば済として見せ（棚には書かない。お礼・お返しは贈り物の欄が進むので見ない）、まだなら todoId に。 */
    const tieOf = (key) => (ctx && ctx.ties && ctx.ties.get(key)) || {};
    const out = [], seen = new Set();
    for (const o of occurrences(ctx, today, opts && opts.horizon, opts && opts.back)) {
      if (!o.over) seen.add(o.key);
      if (never.has(pairOf(o.key))) continue;
      const r = stored.get(o.key);
      /* 贈り物の記録があれば済として見せる（棚には書かない。閉じた反応はそのまま）。 */
      const st = r ? r.status : "open";
      if (!o.paidBy && KN.socialPlan.everyGiven(o, ctx)) o.paidBy = "all";   // お年玉：全員に渡した
      const tie = tieOf(o.key), did = !!tie.done && !o.giftId;
      const s = { ...o, owner: ownBy(o.key, o.owner), status: (o.paidBy || did) && !CLOSED.includes(st) ? "done" : st, todoId: did ? null : tie.open || null, snoozeUntil: (r && r.snoozeUntil) || null, recId: r ? r.id : null, askNever: false,
        booked: !!(r && r.booked), bookedOn: (r && r.bookedOn) || "", escort: (r && r.escort) || "", memo: (r && r.memo) || "" };
      /* 今年はしない が2年続いたら「やめる」を出す。 */
      const per = o.key.split("|")[2];
      if (/^\d{4}$/.test(per)) {
        const pair = pairOf(o.key);
        s.askNever = [1, 2].every((n) => { const x = stored.get(`${pair}|${+per - n}`); return !!x && x.status === "skipThisYear"; });
      }
      s.hidden = closed(s, today);
      if (all || !s.hidden) out.push(s);
    }
    for (const r of live(ctx && ctx.suggestions)) {
      if (r.source !== "manual" && r.source !== "ai") continue;
      if (seen.has(r.occurrenceKey) || !parts(r.startDate)) continue;
      const tie = tieOf(r.occurrenceKey || `rec:${r.id}`);
      const s = { key: r.occurrenceKey || `rec:${r.id}`, cardId: r.cardId || null, title: r.title || "", text: "", noshi: "",
        source: r.source, target: r.targetPersonId ? "person" : r.targetHouseholdId ? "household" : "self",
        targetId: r.targetPersonId || r.targetHouseholdId || null, name: "", personId: r.targetPersonId || null,
        householdId: r.targetHouseholdId || null, label: "", where: "", why: r.why ? [r.why] : [],
        date: r.dueDate || r.startDate, dueDate: r.dueDate || null, startDate: r.startDate, owner: ownBy(r.occurrenceKey || `rec:${r.id}`, r.owner || "self"),
        status: tie.done && !CLOSED.includes(r.status) ? "done" : r.status, todoId: tie.done ? null : tie.open || null, snoozeUntil: r.snoozeUntil || null, recId: r.id, askNever: false,
        booked: !!r.booked, bookedOn: r.bookedOn || "", escort: r.escort || "", memo: r.memo || "" };
      s.hidden = closed(s, today);
      if (all || !s.hidden) out.push(s);
    }
    return sortOf(out, today);
  }

  /** あとで：次に知らせる日（期限の 14・7・3・1 日前のうち今日より後）まで。ただし7日まで、少なくとも明日。 */
  function snoozeTo(s, today) {
    const cap = add(today, 7);
    const next = parts(s.dueDate) ? NOTICE.map((n) => add(s.dueDate, -n)).filter((d) => d > today).sort()[0] : "";
    const d = next && next < cap ? next : cap;
    return d > today ? d : add(today, 1);
  }

  /** 反応の書き方。{ id（棚の一件。無ければ足す）, rec（棚に書く欄） } か、贈答の済は { gift: { id, patch }, gifts（束ねた全部） }。 */
  function reaction(s, kind, today) {
    if (s.giftId && kind === "done") {
      const patch = s.part === "thanks" ? { thanks: "done" } : { returnStage: "done" }, gifts = (s.giftIds || [s.giftId]).map((id) => ({ id, patch }));
      return { gift: gifts[0], gifts };
    }
    /* 丸の長押し「今回は不要」：お礼・お返しは、その欄の「不要」。 */
    if (s.giftId && kind === "drop") {
      const patch = s.part === "thanks" ? { thanks: "skip" } : { returnPolicy: "notRequired" }, gifts = (s.giftIds || [s.giftId]).map((id) => ({ id, patch }));
      return { gift: gifts[0], gifts };
    }
    const greet = kind === "done" && greetOf(s);
    if (greet) return { greet };
    const status = STATUS[kind];
    if (!status) return null;
    const snoozeUntil = status === "snoozed" ? snoozeTo(s, today) : null;
    if (s.source === "manual" || s.source === "ai") return { id: s.recId, rec: { status, snoozeUntil } };
    return { id: s.recId || null, rec: { ...baseRec(s), status, snoozeUntil } };
  }
  /* 棚に新しく書く一件の土台（反応も、予約・付き添いもこれから）。 */
  const baseRec = (s) => ({
    cardId: s.cardId || null, title: s.title, why: (s.why || []).join("・"),
    targetPersonId: s.personId || null, targetHouseholdId: s.householdId || null, relatedGiftIds: s.giftIds || (s.giftId ? [s.giftId] : []),
    owner: s.owner || "self", startDate: s.startDate, dueDate: s.dueDate || null,
    source: s.source === "gift" ? "event" : "card", occurrenceKey: s.key,
  });

  /* 健診・予防接種：反応の一件に booked・bookedOn・escort だけ足す（状態は変えない）。 */
  const CARE = /^age\.(vaccine|kenshin)/;
  const isCare = (cardId) => CARE.test(String(cardId || ""));
  /** 予約・付き添いの書き方 { id, rec }。 */
  function care(s, patch) {
    if (s.recId) return { id: s.recId, rec: patch };
    return { id: null, rec: { ...baseRec(s), status: "open", snoozeUntil: null, ...patch } };
  }

  /* ---------------- 知識の面の字 ---------------- */
  const WEEK = "日月火水木金土";
  const CLASS_NAME = ["0歳児", "1歳児", "2歳児", "年少", "年中", "年長"];
  const gradeName = (g) => (g <= 6 ? `小${g}` : g <= 9 ? `中${g - 6}` : g <= 12 ? `高${g - 9}` : `大${g - 12}`);
  const TERM = { 0: "春分", 105: "小暑", 135: "立秋", 150: "処暑", 180: "秋分", 315: "立春" };
  function specText(s) {
    const te = /^term-(\d{1,3})([+-]\d+)?$/.exec(s);
    if (te) { const n = te[2] ? +te[2] : 0; return `${TERM[+te[1]] || `黄経${te[1]}度`}${n ? `の${Math.abs(n) === 1 && n < 0 ? "前日" : `${Math.abs(n)}日${n < 0 ? "前" : "後"}`}` : ""}`; }
    return /^lunar-/.test(s) ? `旧暦${+s.slice(6, 8)}/${+s.slice(9)}` : `${+s.slice(0, 2)}/${+s.slice(3)}`;
  }
  /** 同じ節気の前後 n 日（彼岸）なら「春分の前後3日」。 */
  function rangeText(a, b) {
    const x = /^term-(\d{1,3})-(\d+)$/.exec(a), y = /^term-(\d{1,3})\+(\d+)$/.exec(b);
    if (x && y && x[1] === y[1] && x[2] === y[2]) return `${TERM[+x[1]]}の前後${x[2]}日`;
    return a === b ? specText(a) : `${specText(a)}〜${specText(b)}`;
  }
  /** カードの時期の短い字（お中元は地域の表から）。 */
  function whenOf(card, region) {
    const tr = card.trigger || {};
    switch (tr.type) {
      case "annual": return `${tr.month}/${tr.day}`;
      case "annualRange": {
        if (!tr.regionTable) return rangeText(tr.start, tr.end);
        const table = SEED()[tr.regionTable] || {}, row = table[region] || table[""];
        return rangeText(row.start, row.end);
      }
      case "nthWeekday": return `${tr.month}月の第${tr.nth}${WEEK[tr.weekday]}曜`;
      case "birthday": return "誕生日";
      case "age": return tr.months ? `生後${tr.months}か月` : `${tr.years}歳`;
      case "schoolYear": return `${tr.grades ? tr.grades.map(gradeName).join("・") + (tr.end ? "の" : "になる年の") : CLASS_NAME[tr.classAge] + "の"}${tr.month}/${tr.day}`;
      case "comingOfAge": return "20歳になる年度の成人の日";
      case "kazoe": return `数え${tr.age}歳の${tr.month}/${tr.day}ごろ`;
      case "yakudoshi": return `本厄の年の元日〜節分（数え年で男性${tr.ages.male.join("・")}歳、女性${tr.ages.female.join("・")}歳）`;
      case "hatsubon": return "忌明け後の最初のお盆";
      case "shichigosan": return `女の子${tr.ages.female.join("・")}歳、男の子${tr.ages.male.join("・")}歳の11/15`;
      case "longevity": return `${tr.ages.join("・")}歳`;
      case "memorial": return tr.nths.map((n) => (n === 1 ? "一周忌" : `${n}回忌`)).join("・");
      case "anniversary": return "記念日";
      case "houseAnniv": return `結婚${tr.years}年の日`;
      case "pregnancy": {
        const w = (n) => Math.floor(n / 7);
        if (tr.inu) return `妊娠${w(tr.from)}〜${w(tr.to)}週の戌の日`;
        return tr.to == null || tr.to === tr.from ? `出産予定日の${(280 - tr.from) / 7}週間前` : `妊娠${w(tr.from)}〜${w(tr.to)}週`;
      }
      case "event": return "知らせを受けた後";
      case "giftReceived": return "もらったあと";
      case "interval": return "しばらく会っていないとき";
      case "once": return tr.date.replace(/-0?/g, "/");
      default: return "";
    }
  }
  /** 全体で使わないカードの id。 */
  function offIds(ctx) {
    const X = prep(ctx);
    return new Set(SEED().cards.filter((c) => cardOff(X, c)).map((c) => c.id));
  }

  KN.socialRules = { greetOf,
    HORIZON, NOTICE, OCCASION, REACTIONS, occurrences, suggestionsOf, reaction, care, isCare, snoozeTo, rankOf, noticeOf, todayOf, alertsOf, GIFT_CARD,
    lunar7, termDay, dayIn, daysTo, addMonths, roleIs, keyHits, bareTitle, NO, YES, whenOf, offIds, isInu,
    /** hid の家が自分か配偶者の親の家か（家の紙に「結婚した日」を出すか）。 */
    parentsHouse: (ctx, hid) => { const X = prep(ctx), h = X.house.get(hid); return !!h && parentsHouse(X, h); },
    /** 選んで使うカードで、ならわしが無いときは出さないか（optIn の地域の外）。 */
    offByDefault: (ctx, card) => offByDefault(prep(ctx), card),
    /** カードに当たるならわしの値（hid の家 → 全体）。 */
    ruleFor: (ctx, card, hid) => { const X = prep(ctx); return ruleOf(X, card, hid ? X.house.get(hid) || null : null); },
    /** y 年に「贈る・出す」家（カードの id と家の欄の名。ならわし → 家の欄 → 去年の履歴。喪中の年賀状は外れる）。 */
    sendsTo: (ctx, cardId, flag, y) => { const X = prep(ctx), card = SEED().cards.find((c) => c.id === cardId); return card ? X.H.filter((h) => sends(X, card, h, flag, y)) : []; },
    /** 全体で使わないカードか。 */
    isOff: (ctx, card) => cardOff(prep(ctx), card),
    _prep: prep,
  };
})();
