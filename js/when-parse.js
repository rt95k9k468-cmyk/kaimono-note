/* js/when-parse.js — 打った字から「いつ」を読む（「10:00 病院」→ その日の 10:00 に「病院」）
 *
 * **純粋な部品**：DOM も store も触らず、字を受け取って「いつ」
 * を返すだけ（欄へ入れるのは screen-todo.js）。
 * 取りかたの決めごと（docs/todo-items.md「打った字から「いつ」を読む」に理由）：
 *
 * - **頭かお尻のかたまりとしてだけ取る**（「12時の鐘を鳴らす」の 12時 は題）。
 *   取ったあと題が空になるなら、取らない（日付だけになって題が消える）。
 * - **すぐ後ろが「まで・ごろ・くらい・すぎ・前・後」
 *   なら取らない。** あいだに空きがあれば別の言葉（「10:00 前田さんに電話」）。
 * - **落とすのは境目の助詞ひとつまで**、しかも次が仮名でないときだけ（「明日からあげを作る」
 *   の「から」を落とさない）。
 * - **過ぎた日付は、次に来るその日。** 昨日・一昨日、毎朝・毎晩は読まない。
 * - **「明日まで」は期限（`deadline`）、日付（`due`）ではなく**（CLAUDE.md「長期タスクと、
 *   期限」）。時刻の「まで」は読まない。
 * - **裸の長さ（「30分」）は、日付・時刻・くり返し・期限のどれかといっしょのときだけ**（「10分休
 *   憩」「腕立て30回」）。
 */
(function () {
  const KN = (window.KN = window.KN || {});
  const U = KN.util;

  const pad2 = (n) => (n < 10 ? "0" + n : String(n));
  const WDS = "日月火水木金土";

  /* ---------- 長さの変わらない正規化 ----------
   *
   * 全角の数字や「：」を読むために置き換えますが、**一字は一字のまま**に
   * します（`foldRuns` が字の種類を添えて返すのと同じ手）。長さが変わると、
   * ここで見つけた場所を元の字へ持ち帰れません——落とすのは元の字のほう
   * なので、位置がずれると題が壊れます。 */
  const WIDE   = "０１２３４５６７８９：／．－～　−–~";
  const NARROW = "0123456789:/.-〜 --〜";
  function flatten(s) {
    let out = "";
    for (const ch of String(s == null ? "" : s)) {
      const i = WIDE.indexOf(ch);
      out += i >= 0 ? NARROW[i] : ch;
    }
    return out;
  }

  const isHira = (c) => !!c && c >= "ぁ" && c <= "ゖ";
  /* 題として残るものが、助詞と記号だけになっていないか。 */
  const MEAT = /[^\s　のにはがをへとでや、,・:\-]/;

  /* ---------- 日付をつくる ---------- */

  /** y年m月d日を鍵に。実在しない日（2月30日）は null。 */
  function ymd(y, m, d) {
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    return U.dayKey(dt);
  }

  /** 「9/1」。今年のその日が過ぎていたら、来年のその日。 */
  function nextMd(mo, da, ctx) {
    const y0 = Number(ctx.today.slice(0, 4));
    for (let i = 0; i <= 4; i++) {
      const key = ymd(y0 + i, mo, da);
      if (key && key >= ctx.today) return key;
    }
    return null;
  }

  /** 「15日」。今月のその日が過ぎていたら、次にその日が来る月。 */
  function nextDom(da, ctx) {
    const base = U.dayDate(ctx.today) || new Date();
    for (let i = 0; i <= 13; i++) {
      const p = new Date(base.getFullYear(), base.getMonth() + i, 1);
      const key = ymd(p.getFullYear(), p.getMonth() + 1, da);
      if (key && key >= ctx.today) return key;
    }
    return null;
  }

  /** その曜日が次に来る日（その日自身も数える）。 */
  function nextWd(wd, from) {
    for (let i = 0; i < 7; i++) {
      const k = U.shiftDay(from, i);
      if (U.dayOfWeek(k) === wd) return k;
    }
    return null;
  }

  /** その日を含む週の月曜日。アプリの暦・週の面（util.weekOf）と同じ月曜はじまり（日曜はじまりだと、
      土曜の「今週の金曜」がきのう、日曜の「来週」が週の面の来週の外になる）。 */
  const weekTop = (key) => U.weekOf(key).from;
  /** 今週の土曜。週の終わりの日曜なら、その日（「今週末」「今週中」）。 */
  const weekEnd = (key) => (U.dayOfWeek(key) === 0 ? key : nextWd(6, key));

  /** その月の最後の日。 */
  function endOfMonth(key, add) {
    const d = U.dayDate(key);
    if (!d) return null;
    return U.dayKey(new Date(d.getFullYear(), d.getMonth() + (add || 0) + 1, 0));
  }

  /* ---------- 時刻を読む ----------
   *
   * **「3時」は昼の3時**として読みます（1〜4時だけ＋12）。時間割が扱うのは
   * 5:00〜23:00 の一日で、深夜3時に用事を置く人はまず居ません。「深夜3時」
   * 「午前3時」と書いてあれば、書いてあるほうを採ります。
   * **「:」で書いてあるときは、いつも書いてあるとおり**（10:00 は 10:00）。 */
  const T_PRE = "(?:午前|午後|ごぜん|ごご|AM|PM|am|pm|今朝|今夜|今晩|朝|お?昼|夕方|夕|夜|晩|深夜|未明)";
  const T_ONE = "(?:正午|" + T_PRE + "?[ \\u3000]?\\d{1,2}(?::\\d{2}|時(?:\\d{1,2}分|半)?))";

  function readTime(src) {
    const s = String(src);
    if (/正午/.test(s)) return "12:00";
    const am = /午前|ごぜん|AM|am|朝|深夜|未明/.test(s);
    const pm = !am && /午後|ごご|PM|pm|夕|夜|晩/.test(s);
    const noon = /昼/.test(s);
    const m = /(\d{1,2})(?::(\d{2})|時(?:(\d{1,2})分|(半))?)/.exec(s);
    if (!m) return null;
    const colon = m[2] != null;
    let h = Number(m[1]);
    const mi = colon ? Number(m[2]) : m[3] != null ? Number(m[3]) : m[4] ? 30 : 0;
    if (h > 23 || mi > 59) return null;
    if (pm || (noon && h < 12)) h = (h % 12) + 12;
    else if (am) h = h % 12;
    else if (!colon && h >= 1 && h <= 4) h += 12;
    if (h > 23) return null;
    return pad2(h) + ":" + pad2(mi);
  }

  /** 「今夜8時」「今朝7時」は今日。 */
  const tonight = (s, c) => (/^今[朝夜晩]/.test(s) ? { due: c.today } : {});

  const toMin = (hhmm) => {
    const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || ""));
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const toTime = (min) => pad2(Math.floor(min / 60) % 24) + ":" + pad2(min % 60);

  /** はじめ a と終わり b から。「午後5時〜7時」「夜8時〜10時」の終わりは、書いていない午後。 */
  function between(a, b, src, c) {
    if (!a) return null;
    const from = toMin(a);
    let to = b ? toMin(b) : null;
    if (to != null && to <= from && to < 720) to += 720;
    const span = to != null ? cleanSpan(to - from) : null;
    return { ...tonight(src, c), time: a, ...(span ? { minutes: span } : {}) };
  }

  /** 長さは store の cleanMinutes と同じ丸め（5分きざみ・12時間まで）。 */
  function cleanSpan(n) {
    if (!isFinite(n) || n <= 0) return null;
    return Math.min(720, Math.max(5, Math.round(n / 5) * 5));
  }

  /* ---------- 読む言葉の表 ----------
   *
   * 上から順に当てます。**長いものが先**——「3日後」は「3日」より先に
   * 当たらないと、「後」だけが題に残ります。 */
  const RE_WD = "(?:今度の|次の)?([日月火水木金土])曜日?";
  const RE_WEEK = "(今週|来週|再来週)";

  /* 日付のあとに添えた曜日（「25日(金)」「12/25（金・祝）」「1月8日金曜」。知らせやメールの書き方）。読まずに食べる
     ——日は数字のほうが言っている。かっこの無いものは、あとが空き・時刻・「の」「に」・まで・端のときだけ。 */
  const WD_IN = "[ \\u3000]?[(（][日月火水木金土](?:曜日?)?(?:[・･]?[祝休])?[)）]";
  const WD_NOTE = "(?:" + WD_IN + "|[ \\u3000]?[日月火水木金土]曜日?(?=[\\s　\\dのに]|まで|迄|$))?";

  /* 日付を言う語。**期限（まで）にも同じ語を使う**ので、
     ここへ切り出してあります——二か所に書くと、片方だけ日付の言葉を
     増やした日に、期限のほうだけ古いままになります。 */
  const DATE_RAW = [
    { re: "(\\d{4})[/-](\\d{1,2})[/-](\\d{1,2})" + WD_NOTE,
      read: (m) => { const d = ymd(+m[1], +m[2], +m[3]); return d ? { due: d } : null; } },
    { re: "(\\d{4})年(\\d{1,2})月(\\d{1,2})日" + WD_NOTE,
      read: (m) => { const d = ymd(+m[1], +m[2], +m[3]); return d ? { due: d } : null; } },
    { re: "来年の?(\\d{1,2})[月/](\\d{1,2})日?" + WD_NOTE,
      read: (m, c) => { const d = ymd(+c.today.slice(0, 4) + 1, +m[1], +m[2]); return d ? { due: d } : null; } },
    { re: "元日|元旦", read: (m, c) => ({ due: nextMd(1, 1, c) }) },
    { re: "大晦日|大みそか", read: (m, c) => ({ due: nextMd(12, 31, c) }) },
    { re: "(\\d{1,2})月(\\d{1,2})日" + WD_NOTE,
      read: (m, c) => { const d = nextMd(+m[1], +m[2], c); return d ? { due: d } : null; } },
    { re: "(\\d{1,2})/(\\d{1,2})(?!カップ|個|本|枚|丁|束|株|玉|量)" + WD_NOTE,
      read: (m, c) => { const d = nextMd(+m[1], +m[2], c); return d ? { due: d } : null; } },
    { re: "(?:今日|本日|きょう)(?:" + WD_IN + ")?", read: (m, c) => ({ due: c.today }) },
    { re: "(?:明々後日|明明後日|しあさって)", read: (m, c) => ({ due: U.shiftDay(c.today, 3) }) },
    { re: "(?:明後日|あさって)(?:" + WD_IN + ")?", read: (m, c) => ({ due: U.shiftDay(c.today, 2) }) },
    { re: "(?:明日|あした|あす)(?:" + WD_IN + ")?", read: (m, c) => ({ due: U.shiftDay(c.today, 1) }) },
    { re: "(\\d{1,3})日後", read: (m, c) => ({ due: U.shiftDay(c.today, Number(m[1])) }) },
    { re: "(\\d{1,2})週間後", read: (m, c) => ({ due: U.shiftDay(c.today, Number(m[1]) * 7) }) },
    { re: "(\\d{1,2})[ヶケかカ箇]?月後",
      read: (m, c) => ({ due: U.shiftMonth(c.today, Number(m[1])) }) },
    { re: "(今月|来月|再来月)の?(\\d{1,2})日" + WD_NOTE, read: (m, c) => {
        const p = U.dayDate(c.today), first = new Date(p.getFullYear(), p.getMonth() + (m[1] === "来月" ? 1 : m[1] === "再来月" ? 2 : 0), 1);
        const d = ymd(first.getFullYear(), first.getMonth() + 1, +m[2]);
        return d && d >= c.today ? { due: d } : null;
      } },
    { re: "(今月|来月|再来月)末",
      read: (m, c) => ({ due: endOfMonth(c.today, m[1] === "来月" ? 1 : m[1] === "再来月" ? 2 : 0) }) },
    { re: "(1[0-2]|[1-9])月末", read: (m, c) => ({ due: endOfMonth(c.today, (+m[1] - +c.today.slice(5, 7) + 12) % 12) }) },
    { re: "月末", read: (m, c) => ({ due: endOfMonth(c.today, 0) }) },
    { re: RE_WEEK + "末", read: (m, c) => {
        const add = m[1] === "来週" ? 7 : m[1] === "再来週" ? 14 : 0;
        return { due: add ? U.shiftDay(weekTop(c.today), add + 5) : weekEnd(c.today) };
      } },
    { re: "週末", read: (m, c) => ({ due: nextWd(6, c.today) }) },
    { re: RE_WEEK + "の?" + RE_WD, read: (m, c) => {
        const add = m[1] === "来週" ? 7 : m[1] === "再来週" ? 14 : 0;
        const wd = WDS.indexOf(m[2]);
        const d = nextWd(wd, U.shiftDay(weekTop(c.today), add));
        /* 今週のその曜日がもう過ぎていたら、次に来るその曜日（過ぎた日へは置かない）。 */
        return { due: !add && d < c.today ? nextWd(wd, c.today) : d };
      } },
    /* 「来週」だけのときは、その週のはじめ（月曜）。日を言っていないので、
       週の頭に置いて、あとから動かしてもらう。 */
    { re: "(来週|再来週)", read: (m, c) => ({
        due: U.shiftDay(weekTop(c.today), m[1] === "来週" ? 7 : 14) }) },
    { re: RE_WD, read: (m, c) => ({ due: nextWd(WDS.indexOf(m[1]), c.today) }) },
    { re: "(\\d{1,2})日" + WD_NOTE, read: (m, c) => { const d = nextDom(+m[1], c); return d ? { due: d } : null; } },
  ];

  /* 何日にもまたがる：1/15〜1/17・1/15-17・1月15〜17日・明日から3日間・1/15 2泊3日・金曜〜日曜。終わりは始まりより後だけ。
     「2〜3日」は長さの言い方なので読まない。期限より先に試す（「1/15〜1/17まで」）。 */
  const TO = "[ \\u3000]?(?:〜|-|から)[ \\u3000]?";
  const TILL = "(?:(?:" + TO + "|[ \\u3000])(?:(\\d{1,2})(日|週)間|(\\d{1,2})泊(?:\\d{1,2}日)?)(?:で(?![ぁ-ん]))?|"
    + TO + "(?:(?:(?:\\d{4}[/年])?(\\d{1,2})[月/])?(\\d{1,2})日?" + WD_NOTE + "(?![\\d:時分/月週年人回個件])|([日月火水木金土])曜日?)(?:まで)?)";
  const SPANS = DATE_RAW.concat({ re: "(?:(\\d{1,2})月)?(\\d{1,2})(?=" + TO + "\\d{1,2}日)",
    read: (m, c) => ({ due: m[1] ? nextMd(+m[1], +m[2], c) : +m[2] > 9 ? nextDom(+m[2], c) : null }) }).map((r) => ({
    kind: "date", re: "(?:" + r.re + ")" + TILL, read: (m, c) => {
      const [days, unit, nights, mon, dom, wd] = m.slice(-6);
      let { due } = r.read(m, c) || {};
      if (!due) return null;
      const on = mon && nextMd(+mon, +dom, c);
      if (on && on < due && +mon * 100 + +dom > +due.slice(5).replace("-", "")) due = +due.slice(0, 4) - 1 + due.slice(4);   // もう始まっている（12/20〜12/25 を23日に）
      const end = days ? U.shiftDay(due, days * (unit === "週" ? 7 : 1) - 1) : nights ? U.shiftDay(due, +nights)
        : wd ? nextWd(WDS.indexOf(wd), due) : mon ? nextMd(+mon, +dom, { today: due }) : nextDom(+dom, { today: due });
      return end > due ? { due, endDay: end } : null;
    },
  }));

  /* すぐ後ろに何かが続くと別の意味になってしまう言葉（「30分」の直後に
     「休憩」と続けば、それは長さではなく活動の名前）を締め出すための
     境目チェック。空きか、文字列の端でだけ止まってよい。 */
  const WORD_END = "(?=[\\s　]|$)";

  /* 「◯日ごと」の後ろの境目。「に」ならそのまま食べ、でなければ空き・読点・
     端でだけ止まる。**「の」では止まらない**——「3日ごとの記録をつける」の
     「3日ごとの」は記録の中身を言っていて、くり返しの指定とは限らないので。 */
  const EVERY_END = "(?:に|(?=[\\s　、,]|$))";

  /** ◯日ごと。1日は毎日、7日ちょうどの「1週間ごと」も暦の毎週ではなく
      済ませてから7日（週の言い方でも日の言い方でも、同じ意味に揃える）。 */
  function everyDays(n) {
    if (!Number.isInteger(n) || n < 1 || n > 365) return null;
    if (n === 1) return { repeat: "daily" };
    return { repeat: "after", repeatEvery: n };
  }

  /* 「月曜」「月・金曜」「火曜日と金曜日」。**最後の一つには必ず「曜」が要る**——ここを緩めて
     裸の一字を許すと、「毎週水やり」の「水」を曜日として食べます（実際に食べました）。
     あいだの一字は、区切り（・、と）が続くときだけ曜日として読みます。 */
  const WD_LIST = "(?:の?[日月火水木金土](?:曜日?)?[・、,と])*の?[日月火水木金土]曜日?";

  /** WD_LIST に当たった字を、毎週のその曜日に。 */
  function weeklyOn(str, c) {
    const days = [];
    /* 「曜」「曜日」を先に落とすこと——落とさないと「火曜日」の
       **日**を日曜として数えます（実測：火金のつもりが日火金）。 */
    String(str).replace(/曜日?/g, "・").replace(/[日月火水木金土]/g, (w) => {
      const n = WDS.indexOf(w);
      if (days.indexOf(n) < 0) days.push(n);
      return "";
    });
    days.sort((a, b) => a - b);
    /* その日をいつにするかは、いちばん早く来る曜日。保存のときに
       store.snapToRule が同じことをしますが、打った直後の紙にも
       出ていないと「入ったのかどうか」が読めません。 */
    let due = null;
    for (let i = 0; i < 7 && !due; i++) {
      const k = U.shiftDay(c.today, i);
      if (days.indexOf(U.dayOfWeek(k)) >= 0) due = k;
    }
    return { repeat: "weekly", repeatDays: days, due };
  }

  /** ◯週ごと。**曜日か時刻もいっしょに言えば暦の◯週ごと、どちらも無ければ済ませてから◯×7日**
      （会議は暦、シーツは済ませた日から）。曜日がくっついていれば
      ここで暦に決め、離れた曜日・時刻は parse() の最後で `weeks` を見て決め直す。 */
  function everyWeeks(n, wdStr, c) {
    if (wdStr && Number.isInteger(n) && n >= 1 && n <= 52) {
      const w = weeklyOn(wdStr, c);
      return n > 1 ? { ...w, repeatWeeks: n } : w;
    }
    const r = everyDays(n * 7);
    return r && r.repeat === "after" && n <= 52 ? { ...r, weeks: n } : r;
  }

  const RAW = [
    /* ---- くり返し ---- */
    { kind: "repeat", re: "毎月第([1-5])" + RE_WD,
      read: (m) => ({ repeat: "monthly", repeatNth: { nth: Number(m[1]), weekday: WDS.indexOf(m[2]) } }) },
    { kind: "repeat", re: "毎月最終" + RE_WD,
      read: (m) => ({ repeat: "monthly", repeatNth: { nth: -1, weekday: WDS.indexOf(m[1]) } }) },
    { kind: "repeat", re: "毎月(\\d{1,2})日",
      read: (m, c) => { const due = nextDom(Number(m[1]), c); return due ? { repeat: "monthly", due } : null; } },
    { kind: "repeat", re: "毎月", read: () => ({ repeat: "monthly" }) },
    /* 「毎週月曜」「毎週月・金曜」「毎週火曜日と金曜日」（WD_LIST の決めごと）。 */
    { kind: "repeat", re: "毎週" + WD_LIST, read: (m, c) => weeklyOn(m[0].slice(2), c) },
    /* 「毎週土日」「毎週月水金」：曜の字の無い並びは、二つ以上でそこで切れるときだけ（「毎週水やり」の水は食べない）。 */
    { kind: "repeat", re: "毎週([日月火水木金土]{2,7})(?:曜日?)?(?=[\\s　のには]|$)", read: (m, c) => weeklyOn(m[1], c) },
    { kind: "repeat", re: "毎週", read: () => ({ repeat: "weekly", repeatDays: [] }) },
    /* 平日：毎平日か、すぐあとに時刻があるときだけ（「平日の過ごし方」は題）。 */
    { kind: "repeat", re: "(?:毎平日|平日毎日|平日(?=[はのに]?[ \\u3000]*" + T_ONE + "))", read: (m, c) => weeklyOn("月火水木金", c) },
    /* 隔週は暦の二週ごと（月曜はじまりの週を due から数える。store.planField の repeatWeeks）。 */
    { kind: "repeat", re: "隔週(" + WD_LIST + ")?",
      read: (m, c) => ({ ...(m[1] ? weeklyOn(m[1], c) : { repeat: "weekly", repeatDays: [] }), repeatWeeks: 2 }) },
    /* 毎年：日を言えばその日（過ぎていれば来年。2月29日は次のうるう年）、言わなければ紙の日。 */
    { kind: "repeat", re: "毎年(\\d{1,2})月(\\d{1,2})日",
      read: (m, c) => { const due = nextMd(+m[1], +m[2], c); return due ? { repeat: "yearly", due } : null; } },
    { kind: "repeat", re: "毎年(\\d{1,2})/(\\d{1,2})",
      read: (m, c) => { const due = nextMd(+m[1], +m[2], c); return due ? { repeat: "yearly", due } : null; } },
    { kind: "repeat", re: "毎年", read: () => ({ repeat: "yearly" }) },

    /* 「3日ごと」「2週間ごと」「10日に1回」→ 済ませてから◯日。
     *
     * **後ろに境目が要ります**：「に」か、空き・読点・文字列の端。
     * 「30日ごとチャレンジ」の頭を食べて「チャレンジ」だけにしないため。
     * **「おき」は読みません**：辞書では「1日おき」は隔日（2日ごと）なのに、
     * 「10日おき」は10日ごとの意味で打たれることが多く、どちらに決めても
     * 片方を黙って読み違えます（docs/todo-items.md の誤読の表）。
     * 月の「ごと」も読みません（暦の毎月と、日数のどちらか決まらないので）。 */
    { kind: "repeat", re: "(\\d{1,3})日(?:ごと|毎)" + EVERY_END,
      read: (m) => everyDays(Number(m[1])) },
    { kind: "repeat", re: "(\\d{1,2})週間?(?:ごと|毎)(?:に?の?(" + WD_LIST + ")|" + EVERY_END + ")",
      read: (m, c) => everyWeeks(Number(m[1]), m[2], c) },
    { kind: "repeat", re: "(\\d{1,3})日に[1１一]回" + EVERY_END,
      read: (m) => everyDays(Number(m[1])) },
    { kind: "repeat", re: "(\\d{1,2})週間?に[1１一]回(?:の?(" + WD_LIST + ")|" + EVERY_END + ")",
      read: (m, c) => everyWeeks(Number(m[1]), m[2], c) },
    { kind: "repeat", re: "毎日", read: () => ({ repeat: "daily" }) },

    ...SPANS,

    /* ---- 期限（まで）----
     *
     * 「明日まで レポート」は**期限**（`deadline`）で、いつやるか（`due`）
     * ではありません（CLAUDE.md「長期タスクと、期限」）。日付を言う語は
     * DATE_RAW と同じものを使い、後ろに「まで／迄」が付いたときだけ
     * ここで捕まえます。**日付ルールより先に試すこと**——先に裸の日付
     * ルールが「明日」だけを食べてしまうと、残った「まで」が題に残ります。 */
    ...DATE_RAW.map((r) => ({
      kind: "deadline",
      re: "(?:" + r.re + ")(?:(?:まで|迄)(?:に|には)?|[ \\u3000]?(?:締め?切り?|〆切|必着|期限))",
      read: (m, c) => { const p = r.read(m, c); return p && p.due ? { deadline: p.due } : null; },
    })),
    { kind: "deadline", re: "(?:今日|本日|きょう)中(?:に)?", read: (m, c) => ({ deadline: c.today }) },
    { kind: "deadline", re: "(?:明日|あした)中(?:に)?", read: (m, c) => ({ deadline: U.shiftDay(c.today, 1) }) },
    { kind: "deadline", re: "年内(?:に|" + WORD_END + ")", read: (m, c) => ({ deadline: c.today.slice(0, 4) + "-12-31" }) },
    { kind: "deadline", re: "今週中(?:に)?", read: (m, c) => ({ deadline: weekEnd(c.today) }) },
    { kind: "deadline", re: "今月中(?:に)?", read: (m, c) => ({ deadline: endOfMonth(c.today, 0) }) },

    /* ---- 日付 ---- */
    ...DATE_RAW.map((r) => ({ kind: "date", re: r.re, read: r.read })),

    /* ---- 時刻 ---- */
    /* 「30分後」「1時間半後」：いまから。5分きざみに切り上げ、日をまたげば明日。 */
    { kind: "time", re: "(?:(\\d{1,2})時間(?:(半)|(\\d{1,2})分)?|(\\d{1,3})分)後",
      read: (m, c) => {
        const add = m[4] ? +m[4] : +m[1] * 60 + (m[2] ? 30 : +(m[3] || 0));
        if (!add || add > 1440) return null;
        const at = Math.ceil((c.now + add) / 5) * 5;
        return { due: U.shiftDay(c.today, Math.floor(at / 1440)), time: toTime(at % 1440) };
      } },
    { kind: "time", re: "(" + T_ONE + ")[ \\u3000]?(?:〜|-|から)[ \\u3000]?(" + T_ONE + ")(?:まで)?",
      read: (m, c) => between(readTime(m[1]), readTime(m[2]), m[1], c) },
    /* 「13〜15時」「午後1〜3時」：頭の「時」は省いて書く。 */
    { kind: "time", re: "(" + T_PRE + "?)[ \\u3000]?(\\d{1,2})[ \\u3000]?(?:〜|-)[ \\u3000]?(\\d{1,2}時(?:\\d{1,2}分|半)?)(?:まで)?",
      read: (m, c) => between(readTime(m[1] + m[2] + "時"), readTime(m[1] + m[3]), m[1], c) },
    /* 終わりを言わない「15時〜」の〜も食べる（あとに時刻が続くなら、読めなかった範囲なので残す）。 */
    { kind: "time", re: "(" + T_ONE + ")(?:[ \\u3000]?〜(?![ \\u3000]?\\d{1,2}(?::|/|日|月|時(?!間))))?",
      read: (m, c) => { const t = readTime(m[1]); return t ? { ...tonight(m[1], c), time: t } : null; } },

    /* ---- 長さ（分）----
     *
     * **日付・時刻・くり返し・期限のどれかと一緒に打たれたときだけ**
     * 読みます（`guard`）。「10分休憩」「腕立て30回」のように、長さでも
     * 回数でも読める言葉が日本語には多く、単独では区別が付きません
     * （実際に「10分休憩」を誤って読みました）。「10:00 30分 ジョギング」の
     * ように、いつ・どれくらいを続けて打つ人の字だけを読みます。
     *
     * 直後に境目（空きか文字列の端）が無ければ止めます——「30分休憩」の
     * ように直後へ字が続くのは、長さではなく活動の名前の一部だからです。 */
    { kind: "minutes", guard: (taken) => !!(taken.date || taken.time || taken.repeat || taken.deadline),
      re: "(\\d{1,2})時間(\\d{1,2})分" + WORD_END,
      read: (m) => ({ minutes: cleanSpan(Number(m[1]) * 60 + Number(m[2])) }) },
    { kind: "minutes", guard: (taken) => !!(taken.date || taken.time || taken.repeat || taken.deadline),
      re: "(\\d{1,2})時間半" + WORD_END,
      read: (m) => ({ minutes: cleanSpan(Number(m[1]) * 60 + 30) }) },
    { kind: "minutes", guard: (taken) => !!(taken.date || taken.time || taken.repeat || taken.deadline),
      re: "(\\d{1,2})時間" + WORD_END,
      read: (m) => ({ minutes: cleanSpan(Number(m[1]) * 60) }) },
    { kind: "minutes", guard: (taken) => !!(taken.date || taken.time || taken.repeat || taken.deadline),
      re: "(\\d{1,3})分(?:間)?" + WORD_END,
      read: (m) => ({ minutes: cleanSpan(Number(m[1])) }) },
  ];

  /* 頭とお尻ぶんを、一度だけ組んでおきます（打つたびに 50本 組み直さない）。 */
  const RULES = RAW.map((r) => ({
    kind: r.kind, read: r.read, guard: r.guard,
    head: new RegExp("^(?:" + r.re + ")"),
    tail: new RegExp("(?:" + r.re + ")" + (r.kind === "time" ? "(?:から)?" : "") + "$"),
  }));

  /* すぐ後ろにこれが**くっついて**いたら、その言葉は時刻ではなく、
     時刻を指す別のこと（締め切り・目安・前後）を言っています。
     あいだに空きがあれば別の言葉なので、ここでは trim しません。 */
  const NOT_AFTER = ["まで", "ごろ", "頃", "くらい", "ぐらい", "すぎ", "過ぎ",
    "以降", "以内", "以前", "ほど", "近く", "前", "後", "間", "分", "目",
    "おき", "ごと", "ぶり", "半ば", "年", "月"];
  const blocked = (s) => NOT_AFTER.some((w) => s.startsWith(w));
  /* 日の言葉で始まるが、ひとつの名前。読むあいだだけ伏せる（題の字はそのまま）。 */
  const WHOLE = /明日葉|あしたば(?!ん)|日曜大工|毎日新聞/g;

  /** 頭の語を落としたあと、境目に残る助詞ひとつぶん。落とす字数を返す。 */
  function seamHead(s) {
    let i = 0;
    while (i < s.length && /[\s　]/.test(s[i])) i++;
    const m = /^(から|より|の|に|は|、|,|・|:|-|〜(?![ \u3000]?\d))/.exec(s.slice(i));
    if (m) {
      const nx = s[i + m[0].length];
      /* 次が仮名なら、それは助詞ではなく語の頭かもしれない
         （明日｜からあげ、明日｜はやめる）。触らない。次が無い（「10時から」）のは
         ぶら下がった助詞——落とす。残りが空になるので、取らずに字のまま残る。 */
      if (!nx || !isHira(nx)) i += m[0].length;
    }
    while (i < s.length && /[\s　]/.test(s[i])) i++;
    return i;
  }

  /** お尻の語を落としたあと、手前に残る助詞ひとつぶん。残す字数を返す。 */
  function seamTail(s) {
    let i = s.length;
    while (i > 0 && /[\s　]/.test(s[i - 1])) i--;
    if (i > 1 && "はがをにので、,・".indexOf(s[i - 1]) >= 0 && !isHira(s[i - 2])) i--;
    while (i > 0 && /[\s　]/.test(s[i - 1])) i--;
    return i;
  }

  /** いちばん先に当たる語をひとつ取り、残りの字といっしょに返す。 */
  function takeOne(text, taken, ctx) {
    const flat = flatten(text).replace(WHOLE, (w) => "＿".repeat(w.length));
    const a = flat.length - flat.replace(/^[\s　]+/, "").length;
    const b = flat.replace(/[\s　]+$/, "").length;
    if (a >= b) return null;
    const span = flat.slice(a, b);

    for (const rule of RULES) {
      if (taken[rule.kind]) continue;
      if (rule.guard && !rule.guard(taken)) continue;

      const h = rule.head.exec(span);
      if (h) {
        const end = a + h[0].length;
        if (!blocked(flat.slice(end, b))) {
          const patch = rule.read(h, ctx);
          if (patch) {
            const drop = seamHead(flat.slice(end, b));
            const rest = text.slice(0, a) + text.slice(end + drop);
            if (MEAT.test(rest)) return { rest, patch, kind: rule.kind, text: text.slice(a, end) };
          }
        }
      }

      const t = rule.tail.exec(span);
      if (t) {
        const start = a + t.index + /^[\s　]*/.exec(t[0])[0].length;   // 「1/15 10時」：頭の空きは語に数えない（数えると手前の 5 に続いて見える）
        const prev = flat[start - 1];
        /* 数字や「第」の続き、仮名の続きの仮名なら、それは語の一部（第3金曜・1510時・らっきょう・べんきょう）。 */
        if (!(prev && (/\d/.test(prev) || prev === "第" || (isHira(prev) && isHira(flat[start]))))) {
          const patch = rule.read(t, ctx);
          if (patch) {
            const keep = seamTail(flat.slice(a, start));
            const rest = text.slice(0, a + keep) + text.slice(b);
            if (MEAT.test(rest)) return { rest, patch, kind: rule.kind, text: text.slice(start, b) };
          }
        }
      }
    }
    return null;
  }

  /**
   * 打った字から「いつ」を読む。
   *
   * @param {string} text  題の欄に打たれた字
   * @param {{today?: string, now?: number}} [opts]  今日・いま（0時からの分。試験のために外から渡せる）
   * @returns {{title: string, hits: Array, due?: string, time?: string,
   *            minutes?: number, repeat?: string, repeatDays?: number[],
   *            repeatNth?: object, repeatWeeks?: number, deadline?: string, endDay?: string}}
   *          見つからなかった欄は**置きません**（null と「言っていない」を
   *          分けるため。画面の側は、来た欄だけを書き換えます）。
   */
  function parse(text, opts) {
    const o = opts || {};
    const at = new Date();
    const ctx = { today: o.today || U.todayKey(), now: o.now != null ? o.now : at.getHours() * 60 + at.getMinutes() };
    const out = { title: String(text == null ? "" : text).trim(), hits: [] };
    const taken = {};
    let cur = String(text == null ? "" : text);

    /* くり返し・期限・日付・時刻・長さ、の五種類まで一度に読めます
       （「毎週月曜 明日まで 10:00 30分 ゴミ出し」のような字を想定した数）。 */
    for (let pass = 0; pass < 5; pass++) {
      const hit = takeOne(cur, taken, ctx);
      if (!hit) break;
      cur = hit.rest;
      Object.keys(hit.patch).forEach((k) => { if (k !== "due" || hit.kind !== "time" || !taken.date) out[k] = hit.patch[k]; });   // 日を言っていれば、そちら
      if (hit.patch.due) taken.date = true;
      if (hit.patch.time) taken.time = true;
      if (hit.patch.repeat) taken.repeat = true;
      taken[hit.kind] = true;
      out.hits.push({ text: hit.text, kind: hit.kind });
    }
    /* 離れて打った「2週ごと 月曜」「10:00 2週ごと」は暦の◯週ごと（everyWeeks）。 */
    if (out.weeks) {
      const wd = out.hits.some((h) => h.kind === "date" && /[日月火水木金土]曜/.test(h.text));
      if (wd || out.time) {
        out.repeat = "weekly";
        out.repeatDays = wd && out.due ? [U.dayOfWeek(out.due)] : [];
        if (out.weeks > 1) out.repeatWeeks = out.weeks;
        delete out.repeatEvery;
      }
      delete out.weeks;
    }
    out.title = cur.trim();
    /* 字がぜんぶ「いつ」の言葉（「来週木曜」「あした15時」）：一語だけ題に残すと「来週」と「木曜」に割れ、次の一字で
       別の日になる。題は打ったまま、読みは丸ごと返す（bare。画面は次の字を待ってから移す）。 */
    if (out.hits.length && !o.bare) {
      const all = parse(`${text} あ`, { ...o, bare: true });
      if (all.title === "あ") return { ...all, title: String(text).trim(), bare: true };
    }
    return out;
  }

  /** 何か読めたか。 */
  const found = (res) => !!(res && res.hits && res.hits.length);

  /** くり返しを、札と同じ言い方で。 */
  function repeatWord(res) {
    if (res.repeat === "daily") return "毎日";
    if (res.repeat === "after") return `完了してから${res.repeatEvery || 7}日ごと`;
    if (res.repeat === "yearly") return "毎年";
    if (res.repeat === "weekly") {
      const d = res.repeatDays || [];
      const w = res.repeatWeeks > 1 ? (res.repeatWeeks === 2 ? "隔週" : `${res.repeatWeeks}週間ごと`) : "毎週";
      return d.length ? w + " " + d.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((n) => WDS[n]).join("・") : w;   // 紙と同じ月曜はじまり
    }
    if (res.repeat === "monthly") {
      const n = res.repeatNth;
      if (!n) return "毎月";
      return n.nth === -1 ? `毎月 最終${WDS[n.weekday]}曜` : `毎月 第${n.nth}${WDS[n.weekday]}曜`;
    }
    return "";
  }

  /** 「2027/1/15(金)〜1/17(日)」（end が無ければ始まりの日だけ）。 */
  const days = (day, end) => U.formatDay(day) + (end ? `〜${U.formatDay(end).replace(day.slice(0, 4) + "/", "")}` : "");

  /**
   * 読めたものを一行で。予告にもトーストにも**同じもの**を使います
   * ——二か所で書くと、片方だけ直した日に違うことを言います。
   */
  function describe(res, extra) {
    const e = extra || {};
    const bits = [];
    if (res.repeat) bits.push(repeatWord(res));
    const day = res.due || e.due;
    const at = res.time || e.time;
    if (day) bits.push(days(day, res.endDay));
    if (at) {
      const len = res.minutes || e.minutes;
      const end = len != null && toMin(at) != null ? toTime(toMin(at) + len) : null;
      const bare = (s) => s.replace(/^0/, "");   // 紙と同じ 9:00
      bits.push(end ? `${bare(at)}〜${bare(end)}` : bare(at));
    }
    const deadline = res.deadline || e.deadline;
    if (deadline) bits.push(`${U.formatDay(deadline)}まで`);
    return bits.join(" ");
  }

  KN.whenParse = { parse, describe, days, found, readTime, flatten };
  if (window.document) setTimeout(() => parse("あ い"), 4000);   // 規則の組み立ては最初の一回だけ重い（一打目がつかえる）。起きて落ち着いたころに済ませておく
})();
