/* =========================================================
   くらしノート — utilities
   ========================================================= */
(function () {
  "use strict";

  const KN = (window.KN = window.KN || {});

  /* ---------- safe HTML templating ---------- */

  class Raw {
    constructor(s) { this.value = String(s); }
    toString() { return this.value; }
  }

  function raw(s) { return new Raw(s); }

  /** 題を文節の切れ目で分ける（折る所。升の題と暦の札が分け合う）。 */
  const phrases = (s) => String(s || "").replace(/を(?=.)|[のにへとでがはも](?=[おご][一-龠])|[ぁ-ぉか-こさ-ぢつ-ん](?=[一-龠々ァ-ヶA-Za-z0-9])/g, "$&\u200b").split("\u200b");

  /** 折り目に <wbr> を入れた題（css は word-break: keep-all と overflow-wrap: anywhere）。 */
  const foldTitle = (s) => phrases(s).map((x, i) => html`${i ? raw("<wbr>") : ""}${x}`);

  function escapeHtml(v) {
    return String(v).replace(/[&<>"']/g, (c) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }

  function interp(v) {
    if (v == null || v === false || v === true) return "";
    if (v instanceof Raw) return v.value;
    if (Array.isArray(v)) return v.map(interp).join("");
    return escapeHtml(v);
  }

  /** Tagged template that escapes interpolated values unless wrapped in raw(). */
  function html(strings, ...values) {
    let out = "";
    for (let i = 0; i < strings.length; i++) {
      out += strings[i];
      if (i < values.length) out += interp(values[i]);
    }
    return raw(out);
  }

  /** Build a single element from a template result. Extra roots would be
   *  silently dropped, so surface that as a loud mistake instead. */
  function node(h) {
    const tpl = document.createElement("template");
    tpl.innerHTML = String(h).trim();
    if (tpl.content.childElementCount > 1) {
      console.error(
        "node() received %d root elements — only the first is kept. Use frag().",
        tpl.content.childElementCount, tpl.content.firstElementChild
      );
    }
    return plain(tpl.content).firstElementChild;
  }
  /** 欄は、書いてなければ自動入力の候補（連絡先・合言葉）を出させない。 */
  function plain(top) {
    top.querySelectorAll("input:not([autocomplete]), textarea:not([autocomplete])").forEach((x) => { x.autocomplete = "off"; });
    return top;
  }

  /** Build a document fragment (multiple roots) from a template result. */
  function frag(h) {
    const tpl = document.createElement("template");
    tpl.innerHTML = String(h);
    return plain(tpl.content);
  }

  /* ---------- ids & misc ---------- */

  function uid(prefix) {
    const rnd = (crypto && crypto.randomUUID)
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
    return (prefix ? prefix + "-" : "") + Date.now().toString(36) + rnd;
  }

  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

  function debounce(fn, ms) {
    let t;
    return function (...args) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), ms);
    };
  }

  /* ---------- numbers & money ---------- */

  /* 数の書式は、一度作って使い回す（docs/motion.md の「押した一拍を軽く」）。
     `toLocaleString("ja-JP")` は呼ぶたびに書式の道具を作り直すので、品物の多い一覧を
     組むたびにそれだけで重くなる。出る字は同じ。作れない端末では toLocaleString で。 */
  let yenFmt = null, yenFineFmt = null;
  function fmtOf(opts) {
    try { return new Intl.NumberFormat("ja-JP", opts); } catch (_) { return null; }
  }

  /** ¥1,280 — rounded to whole yen. */
  function yen(n) {
    if (!isFinite(n)) return "—";
    if (!yenFmt) yenFmt = fmtOf() || { format: (v) => v.toLocaleString("ja-JP") };
    return "¥" + yenFmt.format(Math.round(n));
  }

  /** Keeps one decimal for small values (unit prices like ¥0.6). */
  function yenFine(n) {
    if (!isFinite(n)) return "—";
    if (Math.abs(n) >= 100) return yen(n);
    const r = Math.round(n * 10) / 10;
    if (!yenFineFmt) yenFineFmt = fmtOf({ maximumFractionDigits: 1 })
      || { format: (v) => v.toLocaleString("ja-JP", { maximumFractionDigits: 1 }) };
    return "¥" + yenFineFmt.format(r);
  }

  function parseNum(v) {
    const n = parseFloat(String(v).replace(/[^\d.\-]/g, ""));
    return isFinite(n) ? n : NaN;
  }

  /* ---------- dates ---------- */

  /* Folds text down to one comparable form so searching does not depend on
     which kana the shopper happened to reach for. 「え」finds「エマール」,
     half-width ﾏ finds マ, and case stops mattering for latin names. */
  function foldKana(s) {
    return String(s || "")
      .normalize("NFKC")            // ﾏ → マ, Ａ → A, ㍑ → リットル
      .toLowerCase()
      // Katakana to hiragana. Long vowel marks and small kana come along
      // unchanged, so ロール and ろーる still meet.
      .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
      .replace(/\s+/g, "");
  }

  /* ---------- 語の切れ目 ---------- */

  /* カタカナとラテン字は、続けて書くと**どこが語の切れ目か分からなくなる**
     ——「タコス」の中に「たこ」が、「オレンジジュース」の中に「おれんじ」が
     居ます。ひらがな・漢字の混ざる文はそこで切れ目が見えるので、この話は
     カタカナ（とラテン字）の連なりだけのものです。

     `foldRuns` は `foldKana` と同じ文字列に、同じ長さの**字の種類**を添えて
     返します（1＝カタカナの連なり、2＝ラテン字と数字、0＝そのどちらでもない）。
     `foldKana` は NFKC → 小文字 → カタカナをひらがなへ → 空白を落とす、の順で、
     カタカナ→ひらがなの置き換えは一字が一字になるので、**位置がずれません**
     ——だから折りたたむ前の字から取った種類を、折りたたんだあとの位置で読めます。
     （空白を落とす順だけ入れ替えてありますが、空白はかなの置き換えに関わらない
     ので、出てくる文字列は `foldKana` と同じものです。） */
  const RUN_KANA = /[ァ-ヿ]/;   /* 小書き・長音符「ー」も含む */
  const RUN_LATIN = /[0-9a-z]/;
  function foldRuns(s) {
    const pre = String(s || "").normalize("NFKC").toLowerCase().replace(/\s+/g, "");
    const text = pre.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
    const cls = new Array(pre.length);
    for (let i = 0; i < pre.length; i++) {
      cls[i] = RUN_KANA.test(pre[i]) ? 1 : RUN_LATIN.test(pre[i]) ? 2 : 0;
    }
    return { text, cls };
  }

  /** その言葉が、**語として**含まれているか。
   *
   *  ただの `includes` と違うのは一点だけ——カタカナ（ラテン字）の連なりを
   *  **途中で切った当たり**を、そのままでは採りません。「タコス」の「たこ」、
   *  「ペットボトル」の「ぺっと」、「オレンジジュース」の「おれんじ」がそれです。
   *
   *  見るのは**後ろ側だけ**。日本語のカタカナ語は**後ろが主役**です
   *  （オレンジ**ジュース**はジュース、ポテト**サラダ**はサラダ）。だから：
   *
   *  - 連なりの**終わりまで**届く当たりは、途中から始まっていても採る。
   *  - 途中で切れている当たりは、**残りの後ろが辞書にある語なら譲る**
   *    （オレンジ｜ジュース）。ただし**譲る相手には丈が要ります**（下記）。
   *  - 後ろが辞書に無いときだけ、前半を採る——連なりの**頭から**始まって
   *    いるなら4字以上、**途中から**なら5字以上（下記）。
   *
   *  ### 譲る相手には、丈が要る（`TAIL_SLACK`）
   *
   *  「譲る」を無条件にすると、**長い頭が短い後ろに席を譲る**——「カップヌードル｜チリトマト」
   *  がトマトに、「バープロテイン｜ブラック」が ぶ｜**らっく** で棚になる。後ろが主役なのは
   *  **後ろが主名詞のとき**の話で、商品名のうしろに味や色の名前が続く書き方は
   *  そうではありません。
   *
   *  **構造では分けられません。**「カップヌードル｜チリトマト」（頭が正解）と
   *  「ノンアルコール｜ビール」（後ろが正解）は、長い頭＋3文字の後ろという
   *  まったく同じ形です。分かれ目は語そのものの性質——修飾語か品物の名前か
   *  ——で、それは `product-icons.js` の `MODIFIER` が持ちます。ここで引ける
   *  のは丈だけなので、**1字ぶんの遊び**（`TAIL_SLACK`）で線を引きます：
   *  後ろが自分より2字以上短ければ譲らない。`とまと`(3)は
   *  `かっぷぬーどる`(7)に譲らず、`どりんく`(4)は`よーぐると`(5)に譲ります。
   *
   *  ### 連なりの途中から始まる当たりも、長ければ採る（`MID_MIN`）
   *
   *  「頭から始まっているものに限る」と、`バー|プロテイン|ブラック`
   *  の `ぷろていん`(5) が落ちる。5字あれば連なりの中でたまたま揃う
   *  ものではないので、途中からでも採ります（4字だと `ノンア|ルコール` の
   *  あるこーる が消毒液として立ってしまうため、ここだけ一段高い）。
   *
   *  @param {{text:string, cls:number[]}} f `foldRuns` の返り値
   *  @param {(s:string)=>boolean} [isWord] その文字列が辞書の言葉か */
  const HEAD_MIN = 4;
  const MID_MIN = 5;
  const TAIL_SLACK = 1;

  /** `hasWord` と同じ判定で、**採った場所**を返します（無ければ -1）。
   *
   *  同じ語が二度出てくる文——「食パン(チーズ)とチーズ」のような——では、
   *  最初の当たりが落ちて二つめが採られることがあります。`indexOf` で
   *  取り直すと、**落ちたほうの場所**を見てしまう。括弧の内外を見る側
   *  （`product-icons.js` の `findKey`）にはそれが効くので、判定した本人に
   *  場所を言わせます。**判定は一か所だけ**——`hasWord` はこれの薄い衣です。 */
  function wordAt(f, w, isWord) {
    if (!w) return -1;
    const { text, cls } = f;
    for (let i = text.indexOf(w); i >= 0; i = text.indexOf(w, i + 1)) {
      const end = i + w.length;
      if (end >= text.length) return i;
      const last = cls[end - 1];
      if (last === 0 || cls[end] !== last) return i;
      /* ここから先は、連なりの途中で切っている当たりだけの話。 */
      let r = end;
      while (r < text.length && cls[r] === last) r++;
      let tailIsWord = false;
      if (isWord) {
        for (let p = end; p < r && !tailIsWord; p++) {
          if (r - p < w.length - TAIL_SLACK) continue;   /* 短い後ろには譲らない */
          tailIsWord = isWord(text.slice(p, r));
        }
      }
      if (tailIsWord) continue;
      if (w.length >= HEAD_MIN && (i === 0 || cls[i - 1] !== last)) return i;
      if (w.length >= MID_MIN) return i;
    }
    return -1;
  }

  function hasWord(f, w, isWord) { return wordAt(f, w, isWord) >= 0; }

  function today() { return new Date().toISOString(); }

  /** 年を言わなくてよい日か：今年か、近い日（前へ半年・先へ10か月。年末の「1/15」は来月、年始の「12/31」はおととい）。 */
  function nearYear(d) {
    const n = daysUntil(dayKey(d));
    return d.getFullYear() === new Date().getFullYear() || (n > -184 && n < 300);
  }

  function formatDate(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const md = `${d.getMonth() + 1}/${d.getDate()}`;
    return nearYear(d) ? md : `${d.getFullYear()}/${md}`;
  }

  /** 「8/12 14:05」 — the date, plus the clock time it happened at.
      Several things get archived on one day, and the order they went in is
      most of what tells them apart afterwards. A stored value that is only a
      day (older records, or a due date) has no hour to show, so it stays a
      plain date rather than pretending to be midnight. */
  function formatStamp(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const date = formatDate(iso);
    if (!/\d{1,2}:\d{2}/.test(String(iso))) return date;
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${date} ${hh}:${mm}`;
  }

  /* ---------- a time of day ----------

     Stored as 「19:30」 — local, no date, no zone, because it belongs to
     whatever day the todo is for and moves with it when the day does. A
     repeating 「毎週火曜 19:30」 keeps its half past seven whichever Tuesday
     it lands on. */

  const isTime = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ""));

  /** 「19:30」 → 夜. The three parts of the day, read off the clock, so a time
      and a 朝/午後/夜 never have to be kept in step by hand. */
  function partOfTime(hhmm) {
    if (!isTime(hhmm)) return null;
    const h = Number(String(hhmm).slice(0, 2));
    if (h < 12) return "am";
    if (h < 18) return "pm";
    return "night";
  }

  /** The clock right now, in the same 「19:30」 shape, so 「もう過ぎたか」 is a
      string comparison rather than two Date objects and a timezone. */
  function nowTime() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  /* ---------- a day, without a time ----------

     A due date is a day, not an instant: 「金曜まで」 means the whole of
     Friday wherever you are standing. Stored as 「2026-08-14」 — local, no
     zone, no hour — so it cannot slide a day backwards the way a UTC
     timestamp does for anyone east of Greenwich. */

  const pad2 = (n) => (n < 10 ? "0" + n : String(n));

  /** The local day of a Date, as 「YYYY-MM-DD」. */
  function dayKey(d) {
    const x = d instanceof Date ? d : new Date(d);
    if (isNaN(x.getTime())) return "";
    return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`;
  }

  const todayKey = () => dayKey(new Date());

  /** A day key back into a Date at local midnight. */
  function dayDate(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  /** Days from today to this day: negative is past, 0 is today. */
  function daysUntil(key) {
    const d = dayDate(key);
    if (!d) return null;
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((d.getTime() - start.getTime()) / 86400000);
  }

  /** Shift a day key by n days. */
  function shiftDay(key, n) {
    const d = dayDate(key);
    if (!d) return "";
    d.setDate(d.getDate() + n);
    return dayKey(d);
  }

  /** 週は月曜はじまり。`getDay()`（日曜=0）を、月曜=0・日曜=6の**列の位置**
   *  へ読み替えるための一手間。週の開始をここだけで決めるので、動かすなら
   *  ここ一か所——`WEEKDAYS` はいじりません（`repeatDays` や「(火)」の
   *  表記が `getDay()` の生の値と結びついているので、そちらの並びを
   *  変えると保存済みのくり返し設定の意味がズレます）。 */
  const weekCol = (wd) => (wd + 6) % 7;
  /** 曜日の見出し行を月曜はじまりで描くための並び（実際の曜日番号）。
   *  三画面（やること／daily／ダイエット）が同じこの並びを見出しにも
   *  くり返しの曜日チップにも使います——書き写すと、片方だけ直した日に
   *  並びが割れるので。 */
  const WEEKDAY_COLS = [1, 2, 3, 4, 5, 6, 0];

  /** その月の暦を七日そろいにするために要る、**隣の月の日**。
   *
   *  暦は月ごとに組みますが、週は月をまたぎます。8/31（月）で月が終わる週は
   *  9/1〜9/5 まで続いているのに、その月のマスしか無いと後半が空白のまま
   *  でした——「週で見る」と言いながら、月末の週だけ二日しか出ません。
   *
   *  前の月ぶん（lead）と次の月ぶん（trail）を、日付の鍵で返します。
   *  月で見ているあいだは伏せるので（CSS の .is-out）、月の見た目は
   *  これまでどおりです。 */
  function outDays(year, month) {
    const lead = [];
    const trail = [];
    const first = new Date(year, month, 1);
    for (let i = weekCol(first.getDay()); i > 0; i--) lead.push(dayKey(new Date(year, month, 1 - i)));
    const last = new Date(year, month + 1, 0);
    for (let i = 1; i <= 6 - weekCol(last.getDay()); i++) {
      trail.push(dayKey(new Date(year, month + 1, i)));
    }
    return { lead, trail };
  }

  /** その日を含む一週間（月曜はじまり）の、両端の日。
   *  カレンダーを一週ぶんに畳むときに、どのマスを残すかを決めます。 */
  function weekOf(key) {
    const d = dayDate(key);
    if (!d) return { from: "", to: "" };
    const col = weekCol(d.getDay());
    return { from: shiftDay(key, -col), to: shiftDay(key, 6 - col) };
  }

  /** Same date n months on, clamped to the month's last day — 1/31 monthly is
   *  2/28, not 3/3. */
  function shiftMonth(key, n) {
    const d = dayDate(key);
    if (!d) return "";
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return dayKey(d);
  }

  const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
  const weekdayJa = (key) => { const d = dayDate(key); return d ? WEEKDAYS[d.getDay()] : ""; };
  /** 数と小さな単位（回す列など）。 */
  const figure = (n, u) => html`${n}<small>${u}</small>`;
  /** 日付で始まる見出し（「2026年12月」「12月22日(火)」）も、数字と小さな単位に。 */
  const figured = (t) => (/^\d+[年月]/.test(t) ? String(t).split(/(\d+[年月日]|\(.\)$)/).map((p) => (/^\d+[年月日]$/.test(p) ? figure(p.slice(0, -1), p.slice(-1)) : /^\(/.test(p) ? html`<small>${p}</small>` : p)) : t);
  /** その日の刷り色の番号（0＝日曜・祝日 〜 6＝土曜。base.css の data-accent="d◯" と data-ink）。 */
  const inkOf = (key) => { const d = dayDate(key); return !d || (KN.holiday && KN.holiday.of(key)) ? 0 : d.getDay(); };
  const dayOfWeek = (key) => { const d = dayDate(key); return d ? d.getDay() : null; };

  /* ---------- 第◯◯曜日 ----------

     「第2火曜」 and 「最終金曜」 are how a bin day or a rent day is actually
     said, and they are not the same as a date: the second Tuesday moves every
     month. nth is 1..5, or -1 for 「最終」. */

  /** The nth weekday of a given month, or "" when that month has no such day. */
  function nthWeekdayOf(year, monthIndex, nth, weekday) {
    if (nth === -1) {
      const last = new Date(year, monthIndex + 1, 0);
      last.setDate(last.getDate() - ((last.getDay() - weekday + 7) % 7));
      return dayKey(last);
    }
    const first = new Date(year, monthIndex, 1);
    const forward = (weekday - first.getDay() + 7) % 7;
    const d = new Date(year, monthIndex, 1 + forward + (nth - 1) * 7);
    return d.getMonth() === monthIndex ? dayKey(d) : "";
  }

  /** Which 「第◯」 this day is in its own month, and whether it is the last one. */
  function weekdayNth(key) {
    const d = dayDate(key);
    if (!d) return null;
    const nth = Math.floor((d.getDate() - 1) / 7) + 1;
    const last = d.getDate() + 7 > new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    return { nth, last, weekday: d.getDay() };
  }

  /* Near days by name, the rest by number. 「明日」 is read faster than a date
     and needs no arithmetic; 「9/2(火)」 needs no calendar. */
  function formatDay(key) {
    const d = dayDate(key);
    if (!d) return "";
    const n = daysUntil(key);
    if (n === 0) return "今日";
    if (n === 1) return "明日";
    if (n === 2) return "明後日";
    if (n === -1) return "昨日";
    const md = `${d.getMonth() + 1}/${d.getDate()}`;
    const wd = `(${WEEKDAYS[d.getDay()]})`;
    return nearYear(d) ? md + wd : `${d.getFullYear()}/${md}${wd}`;
  }

  /* ---------- 上の帯の、日付の題 ----------

     三画面が同じ一つの書式を使う（書き写すと、片方だけ直した日に題の顔が違う）。
     画面が答えるのは「いま見ている日」だけ。
     四つに割って返すのは、**色を当てる相手が二つある**から——年（いつも差し色）と、
     日にちの数（**当日のときだけ**差し色）。

     **括弧は半角**（`(火)`）。全角は前後に見えない余白を抱え、
     320px 級で題の字が欠ける。**もし実機で括弧が上下にずれて見えたら、
     ここの一行を全角へ戻すこと**（ASCII の括弧はラテン字の中心に合わせて描かれている）。 */
  function dayTitleParts(key) {
    const d = dayDate(key);
    if (!d) return null;
    const today = todayKey();
    /* 題は「年・節気」の小さな一行と、月日・曜日（docs/redesign.md 5節）。節気は season.js が後から読まれるので、塗るときに訊く。 */
    const sk = KN.season && KN.season.of(key);
    return {
      y: String(d.getFullYear()),
      k: sk ? sk.sekki : "",
      m: String(d.getMonth() + 1),
      pre: "月",
      d: String(d.getDate()),
      post: "日",
      w: `${WEEKDAYS[d.getDay()]}曜日`,
      isToday: key === today,
      /* 「今日へ戻る」の矢がどちらを向くか。未来の日から戻るのは時間を
         遡る＝左、過去の日から戻るのは時間を進める＝右。 */
      isFuture: key > today,
    };
  }

  /** 読み上げ用の一本の字。上の四つを、そのままつないだもの。 */
  function dayTitleText(key) {
    const p = dayTitleParts(key);
    return p ? `${p.y}年${p.m}${p.pre}${p.d}日(${p.w[0]})` : "";
  }

  /** 上の帯に置く、日付の題と、その右の「今日へ戻る」。三画面で同じ形です。

      **「›」は置かない。** `--cal-p` で回して暦の開き具合を言っても、
      daily では題を押すと月を選ぶ小窓が開く（暦の開閉ではない）ので回る意味が無く、
      開いているかどうかは暦そのものの高さがもう言っている——同じことを二か所で言わない。

      **跡地には「今日へ戻る」。** 今日から離れる道（暦を払う・紙を払う・暦の日を押す）に対して、
      戻る道が「暦から今日のマスを探して押す」だけだと、
      今日が画面に出ていない週まで行っているとき二手三手になる。

      **今日を見ているあいだは、隠す。** 押しても行き先が無いので、
      薄くして残す意味が無い（向き——左か右か——も決まらない）。**題の幅は vw基準の clamp で、
      この矢の有無とは無関係**——矢を隠しても、動くのは矢の右にある探す・設定の位置だけで、
      題の字も帯の高さも動かない（矢の有無で題の字を落とすと、
      今日とそれ以外で題の大きさが変わって見える）。 */
  function dayTitleBar() {
    return html`
      <div class="topbar-dayrow" role="heading" aria-level="1">
        <button type="button" class="topbar-day js-day-title">
          <span class="topbar-title"><span class="day-m"></span><span class="day-pre"></span><span
                class="day-d"></span><span class="day-post"></span><small class="day-w"></small></span>
          <span class="head-eye" aria-hidden="true"><span class="day-y"></span><span class="day-k"></span></span>
        </button>
        <button type="button" class="topbar-today js-go-today">${icon("back")}</button>
      </div>
    `;
  }

  /* ---------------- いま見ている日は、全タブで一つ ----------------

     上の帯（題と暦）は全タブで同じもの、という作り（docs/shared-header.md）。
     帯が同じなら、題が言う日も同じでなければなりません——タブを移った
     とたんに題の日付が変われば、帯は動いて見えます。

     持つのは「どの日か」と、それが**他の画面によって**変わったかどうかを
     見分けるための番号だけ。null は今日（日付を焼き込まないのは、開き
     っぱなしで日付が変わっても今日についていくため——各画面の viewDay と
     同じ決めごと）。保存はしません（前から各画面の viewDay も持たない）。

     流れ：席を移るとき、`app.js` の `show()` が出ていく画面の日を
     `set` し、入ってくる画面は `render()` の頭で番号を見て、変わっていれば
     その日を引き取ります（`take`）。 */
  const dayShare = (() => {
    let day = null, ver = 0;
    const norm = (d) => (d && d !== todayKey() ? String(d) : null);
    return {
      /** いま見ている日（今日なら今日のキー）。 */
      get: () => norm(day) || todayKey(),
      set(d) {
        const n = norm(d);
        if (n !== norm(day)) { day = n; ver++; }
        return ver;
      },
      /** 前に見た番号から変わっていれば、その日を返します（なければ null）。
          呼んだ側は返ってきた番号を覚えておきます。 */
      take(seen) {
        return seen === ver ? { ver, day: null } : { ver, day: norm(day) || todayKey() };
      },
    };
  })();

  /** 題の数字の満ちぐあい（css の .day-d）：今日は 0時から 24時までの割合、過ぎた日は 100、先の日は 0。毎分 app.js の onMinute も呼ぶ。 */
  function fillDay(row) {
    const el = row && row.querySelector(".day-d"), key = row && row.dataset.dayKey, t = todayKey(), d = new Date();
    if (el && key) setVar(el, "--p", `${key < t ? 100 : key > t ? 0 : Math.round((d.getHours() * 60 + d.getMinutes()) / 14.4)}%`);
  }

  /**
   * 組んだひと組に、その日を書きます。
   * @param {Element} row  .topbar-dayrow（の中を持っているもの）
   * @param {string} key   いま見ている日
   * @param {string} [action] 題を押すと何が起きるか（読み上げ用）
   */
  function paintDayTitleInto(row, key, action) {
    if (!row) return;
    const p = dayTitleParts(key);
    if (!p) return;
    const q = (s) => row.querySelector(s);
    const dEl = q(".day-d");
    if (!dEl) return;
    /* 日が変わったときだけ、変わった字を転がして入れ替えます（下の
       `rollText`）。初めて塗るとき・同じ日を塗り直すとき（組み直し・
       席を移る）は、そのまま書きます——帯は全タブで一つなので、席を
       移るたびに転がると「動かない帯」が動いて見えます。 */
    const prev = row.dataset.dayKey;
    row.dataset.dayKey = key;
    if (KN.app && KN.app.applyInk) KN.app.applyInk(key);   // その日の刷り色
    const roll = !!prev && prev !== key && row.isConnected
      && !(KN.motion && KN.motion.still());
    const dir = key > prev ? 1 : -1;
    rollText(q(".day-y"), p.y, roll, dir, 0);
    rollText(q(".day-m"), p.m, roll, dir, 1);
    rollText(q(".day-pre"), p.pre, roll, dir, 1);
    rollText(dEl, p.d, roll, dir, 2);
    dEl.classList.toggle("is-today", p.isToday);
    if (KN.plan) dEl.dataset.load = KN.plan.loadOf(key);   // 数字の太さ（その日の重さ）
    fillDay(row);
    rollText(q(".day-post"), p.post, roll, dir, 3);
    rollText(q(".day-w"), p.w, roll, dir, 4);
    const kEl = q(".day-k");
    if (kEl && kEl.textContent !== p.k) kEl.textContent = p.k;
    const btn = q(".js-day-title");
    if (btn) btn.setAttribute("aria-label", dayTitleText(key) + (action ? `。${action}` : ""));
    /* 今日を見ているあいだは隠します。押せる日だけ、向きも決まります
       ——未来の日から戻るのは時間を遡る＝左向き、過去の日から戻るのは
       時間を進める＝右向き（`.is-flip` が CSS で左右反転させます）。 */
    const home = q(".js-go-today");
    if (home) {
      home.hidden = p.isToday;
      if (!p.isToday) {
        home.classList.toggle("is-flip", !p.isFuture);
        home.setAttribute("aria-label", "今日に戻る");
      }
    }
  }

  /* ---------------- 題の字を、転がして入れ替える ----------------

     日を送るたびに数字がぱっと差し替わるのは、機械が数を書き換えている
     ように見えます。**変わった字だけ**を、
     古い字が上へ抜けていき、新しい字が下から浮かんでくる形で入れ替えます
     （前の日へ戻るときは逆向き）。「28日」→「29日」なら動くのは「8」だけ、
     曜日も「(日)」→「(月)」の中の一字だけ。年・月・日・曜日の順に、少し
     ずつ遅らせて流します。

     去る字は **疑似要素**（`::before` の `attr(data-old)`）で描きます。
     DOM の字ではないので、転がっているあいだも `textContent` は新しい
     日のまま——読み上げも、題を読む試験も、途中の姿を拾いません。
     終わったら素の字に戻します（span を残さない）。

     速さは `--m-roll`（css/base.css）。数字で書かないこと。 */
  function rollText(el, text, roll, dir, order) {
    if (!el) return;
    const old = el.textContent;
    if (old === text) return;
    if (el._rollT) { clearTimeout(el._rollT); el._rollT = 0; }
    if (!roll || !old) { el.textContent = text; return; }
    let a = 0;
    while (a < old.length && a < text.length && old[a] === text[a]) a++;
    let b = 0;
    while (b < old.length - a && b < text.length - a
      && old[old.length - 1 - b] === text[text.length - 1 - b]) b++;
    const r = document.createElement("span");
    r.className = `roll ${dir > 0 ? "is-up" : "is-down"}`;
    r.dataset.old = old.slice(a, old.length - b);
    r.style.setProperty("--roll-i", String(order));
    const inner = document.createElement("span");
    inner.className = "roll-in";
    inner.textContent = text.slice(a, text.length - b);
    r.append(inner);
    const stay = (s) => { const x = document.createElement("span"); x.className = "roll-stay"; x.textContent = s; return x; };
    el.replaceChildren(...[stay(text.slice(0, a)), r, stay(text.slice(text.length - b))].filter((x) => x === r || x.textContent));
    const M = KN.motion;
    const wait = M ? M.ms("--m-roll") + order * M.ms("--m-roll-step") : 0;
    el._rollT = setTimeout(() => {
      el._rollT = 0;
      if (el.textContent === text) el.textContent = text;
    }, wait + 60);
  }

  /** 日を送って週をまたいだとき、週の帯を送った向きから滑り込ませます。

      週で見ているときの暦は、週の外のマスを隠しているだけなので、週が
      変わると一行がぱっと差し替わっていました——紙は横に滑って隣の日へ
      行ったのに、帯だけ瞬間移動する。次の週は右から、前の週は左から。
      動くのは `.cal-grid` の transform と opacity だけで、Web Animations で
      かけるので、横に払う手つき（cal-swipe）が書く transform とは取り合い
      ません（あちらが動いていないときにしか呼ばれない）。
      @param {Element} sec  暦（.cal）
      @param {number} dir   +1 ＝ 次の週へ／-1 ＝ 前の週へ */
  function slideWeek(sec, dir) {
    if (!sec || !dir || !sec.classList.contains("is-week")) return;
    const M = KN.motion;
    if (!M || M.still()) return;
    const grid = sec.querySelector(".cal-grid");
    if (!grid || !grid.animate) return;
    grid.animate([
      { transform: `translateX(${dir * 28}px)`, opacity: 0 },
      { transform: "none", opacity: 1 },
    ], { duration: M.ms("--m-nav"), easing: M.ease("--ease-out") });
  }

  /** 二つの日が別の週か（週の頭で比べる）。 */
  const otherWeek = (a, b) => !!a && !!b && weekOf(a).from !== weekOf(b).from;

  /** カスタムプロパティを、**値が変わるときだけ**書きます。

      継承する数を画面の根っこに書くと、読む相手が何個であろうと画面
      ぜんぶの style が計算し直されます。同じ値の書き直しでも、ブラウザに
      よってはそれが起きる——日を払い終えた一拍で、暦の開き具合（`--cal-p`）
      を毎回同じ値で書き直していて、そのぶんのスタイル計算が乗っていました。 */
  function setVar(el, name, value) {
    if (!el) return;
    if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
  }

  /* 伸びる欄（.grow-field）を CSS に任せられるか（`field-sizing: content`。roadmap-3.1 の S2）。
     任せられる端末では html に fit-fields を付け、欄は中身に合わせて自分で伸びる——JS は測らない
     （測るために縮めると、送りが頭へ戻される。traps の「伸びる欄を測るために縮めない」）。
     効かない端末は、それぞれの grow が今までどおり測る。 */
  const fitFields = !!(window.CSS && CSS.supports && CSS.supports("field-sizing", "content"));
  if (fitFields) document.documentElement.classList.add("fit-fields");

  function relativeDate(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const days = Math.round((startOf(new Date()) - startOf(d)) / 86400000);
    if (days <= 0) return "今日";
    if (days === 1) return "昨日";
    if (days < 7) return `${days}日前`;
    if (days < 30) return `${Math.floor(days / 7)}週間前`;
    return formatDate(iso);
  }

  /* ---------- price per item ---------- */

  /* Counted units first: those are the ones the price gets divided by.
     Volume and weight are kept because writing 「500ml」 on a product is
     useful as a note to self, but nobody shops by the 100ml — a bottle of
     detergent is one bottle whatever it holds. */
  const COUNTED_UNITS = ["個", "袋", "本", "枚", "ロール", "パック"];
  const UNITS = [...COUNTED_UNITS, "ml", "L", "g", "kg"];

  const isCounted = (unit) => COUNTED_UNITS.indexOf(unit) >= 0;

  /**
   * Price of one of them. Only counted units divide: 「10個 ¥298」 is
   * ¥29.8 each, while 「500ml ¥298」 is just ¥298 — there is nothing to
   * split. Returns null when the price is already the price of one, so a
   * caller can simply skip the line.
   */
  function perItemPrice(price, amount, unit) {
    if (!isFinite(price) || !isCounted(unit)) return null;
    if (!isFinite(amount) || amount < 2) return null;
    const per1 = price / amount;
    return { text: `1${unit}あたり ${yenFine(per1)}`, value: per1, label: unit, count: amount };
  }

  /** "500ml" / "3個" — human readable size of a product. */
  function formatSize(amount, unit) {
    if (!isFinite(amount) || amount <= 0 || !unit) return "";
    const n = Math.round(amount * 100) / 100;
    return `${n.toLocaleString("ja-JP")}${unit}`;
  }

  /* ---------- icons ---------- */

  /* 絵そのものは、ここにはもうありません。名前がどの絵に当たるかは
     js/icons.js（取り次ぎ）が決め、絵は js/icons-phosphor.js が持ちます。

     **画面の呼び方は変わりません。** `icon("gear")` のまま——だから
     一族を入れ替えても、画面には一行も触らずに済みます。 */
  function icon(name, cls) {
    return raw(KN.icons.svg(name, cls));
  }

  /* ---------- arithmetic in a text field ---------- */

  /* iOS gives a numeric keypad and no operator keys, and there is no way to ask
     it for a calculator. So the field takes an expression and this works it
     out: 「198+250」、「128*3」、「980/2」. Written out rather than handed to
     eval — a shopping note has no business running code, and the grammar here
     is four operators and a number, which is a dozen lines. */
  /* 二つの字は一字ずつ同じ位置で対応する（「／」の位置がずれると、全角の「980／2」が 9802 になる）。 */
  const FULLWIDTH = "０１２３４５６７８９．＋－×÷／＊％";
  const ASCII     = "0123456789.+-*//*%";

  function normalizeExpr(v) {
    return String(v == null ? "" : v)
      .replace(/[０-９．＋－×÷／＊％]/g, (c) => ASCII[FULLWIDTH.indexOf(c)])
      .replace(/[×✕✖]/g, "*")
      .replace(/÷/g, "/")
      .replace(/[−–—ー]/g, "-")
      .replace(/[\s,、¥￥円]/g, "");
  }

  /** True when this looks like a sum rather than a plain number. */
  function isExpression(v) {
    const s = normalizeExpr(v);
    return /\d[+\-*/]/.test(s) || s.indexOf("%") >= 0;
  }

  /* A discount is written on the shelf as 「398円 −12%」, and that is how it is
     written here: the price, then the rate, with the % at the end. Keeping it
     in the text rather than in a hidden mode means the field still shows the
     whole story and ⌫ takes it apart a character at a time. The answer drops
     the fraction of a yen, the way the till does. */
  const DISCOUNT = /^(.+?)([+-])(\d+(?:\.\d+)?)%$/;

  /**
   * Evaluate `1+2*3`, `398-12%` and friends. Returns null for anything that is
   * not a complete, well-formed sum — a trailing operator, or a % with no rate
   * behind it yet, is not an error while you are still typing, it just has no
   * answer yet.
   */
  function calc(v) {
    const src = normalizeExpr(v);
    const off = src.match(DISCOUNT);
    if (off) {
      const base = plainCalc(off[1]);
      if (base == null) return null;
      const rate = parseFloat(off[3]) / 100;
      const out = base * (off[2] === "-" ? 1 - rate : 1 + rate);
      return isFinite(out) ? Math.floor(out) : null;
    }
    return plainCalc(src);
  }

  function plainCalc(src) {
    if (!src || !/^[\d.+\-*/]+$/.test(src)) return null;

    const tokens = src.match(/\d+(?:\.\d+)?|\.\d+|[+\-*/]/g);
    if (!tokens) return null;

    const nums = [], ops = [];
    let wantNumber = true;
    for (const t of tokens) {
      const isOp = /^[+\-*/]$/.test(t);
      if (isOp === wantNumber) return null;   // two in a row, either way
      if (isOp) ops.push(t);
      else nums.push(parseFloat(t));
      wantNumber = isOp;
    }
    if (wantNumber) return null;              // ends on an operator

    for (let i = 0; i < ops.length; ) {
      if (ops[i] === "*" || ops[i] === "/") {
        const r = ops[i] === "*" ? nums[i] * nums[i + 1] : nums[i] / nums[i + 1];
        nums.splice(i, 2, r);
        ops.splice(i, 1);
      } else i++;
    }
    let out = nums[0];
    for (let i = 0; i < ops.length; i++) {
      out = ops[i] === "+" ? out + nums[i + 1] : out - nums[i + 1];
    }
    return isFinite(out) ? out : null;
  }

  /* ---------- 選んでいる指 ---------- */

  const TEXT_FIELD = "textarea, [contenteditable]:not([contenteditable='false']), input:not([type=checkbox])"
    + ":not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=file])"
    + ":not([type=range]):not([type=color])";

  /**
   * いま、文字を選んでいる指か。払う・引く・送るは、これが true なら始めない・
   * 動きだしていても元へ戻す（docs/traps.md「選んでいる指は送らない」）。
   * 選択の取っ手を動かしているあいだは選択が空にならないので、`isCollapsed` で拾える。
   * マウスで引けば字が選ばれるのはふつうなので、マウスは置いた瞬間の選択だけを見る。
   * @param {Event} [e] 指の出来事。置いた出来事（pointerdown・touchstart）の target が
   *   カーソルを持っている打つ欄の中なら、それだけで true（欄の中のカーソル送りも選択と同じ。
   *   カーソルの無い欄の上からの払いは、ふつうの払い——ノートの紙は中身から引いて閉じる）
   */
  function selecting(e) {
    const a = document.activeElement;
    const start = !!e && (e.type === "pointerdown" || e.type === "touchstart");
    const field = start && e.target && e.target.closest ? e.target.closest(TEXT_FIELD) : null;
    if (field && a && field.contains(a)) return true;
    if (e && e.pointerType === "mouse" && !start) return false;
    if (a && typeof a.selectionStart === "number" && a.selectionStart !== a.selectionEnd) return true;
    const sel = window.getSelection && window.getSelection();
    return !!(sel && sel.rangeCount && !sel.isCollapsed);
  }

  /* ---------- feedback ---------- */

  /* まだ一度も触れていない頁では震わせない（起動の一枚目で呼ぶと、ブラウザが断って誤りの行を残す）。 */
  const touched = () => !navigator.userActivation || navigator.userActivation.hasBeenActive;
  function haptic(ms) {
    if (!navigator.vibrate) { if (KN.feel) KN.feel.pulse(); return; }    // iPhone（js/feel.js）
    if (touched()) { try { navigator.vibrate(ms || 8); } catch (_) {} }
  }

  /* ---------- 写す ---------- */

  /**
   * 字をクリップボードへ写す、ただ一つの口（roadmap-unify の U2）。iOS でも書き込みは
   * 権限を通らずに通りますが、断られたら見えない欄で `execCommand("copy")` をもう一度。
   * それも駄目なら受け皿を出します——`field` を渡せばその欄を選び、`show` なら字を
   * 入れた欄を画面に出して選んでおく（長押しから「コピー」を拾えるように）。
   * 言葉（トースト）は呼ぶ側が出します。
   * @param {string} text
   * @param {{field?: HTMLInputElement|HTMLTextAreaElement, show?: boolean}} [opts]
   * @returns {Promise<boolean>} 写せたら true（例外は投げません）
   */
  function copy(text, opts) {
    const o = opts || {};
    if (KN.feel) KN.feel.pulse();                // iPhone は、写し終わった拍（押したあと）には震わせられない
    const byCommand = () => {
      const ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.append(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (_) { ok = false; }
      ta.remove();
      return ok;
    };
    const fallback = () => {
      if (byCommand()) return true;
      if (o.field) {
        o.field.focus();
        try { o.field.setSelectionRange(0, o.field.value.length); } catch (_) { /* 読めれば足ります */ }
      } else if (o.show) {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.cssText = "position:fixed;top:50%;left:4%;width:92%;height:40%;z-index:9999";
        document.body.append(ta);
        ta.select();
        ta.addEventListener("blur", () => ta.remove());
      }
      return false;
    };
    const cb = navigator.clipboard;
    if (!cb || !cb.writeText) return Promise.resolve(fallback());
    let p;
    try { p = cb.writeText(text); } catch (_) { return Promise.resolve(fallback()); }
    return Promise.resolve(p).then(() => true, fallback);
  }

  /* 改行キー。変換を決める改行（isComposing、古い WebKit は keyCode 229 だけ）は数えない。
     改行を見る所はみなこれを通す（tests/ime-enter.js が見張る）。 */
  function isEnter(e) { return e.key === "Enter" && !e.isComposing && e.keyCode !== 229; }

  /* 打つ欄の字を候補で差し替える。変換の途中（下線の字）のまま中身を替えると、iPhone のキーボードが
     途中の字を持ったまま迷子になり、そのあと一字も入らない。同じ欄を同じ拍に離して戻しても iPhone には
     届かない（キーボードは打ちかけを持ったまま）。変換中・決めた直後なら、見えない欄へキーボードを一度
     渡し、落ち着いてから範囲だけ setRangeText で替えて（value の丸ごとの代入は直後の「一字消す」が効かない）戻す。
     range は決めたあとの中身から [from, to]（三つ目に字を返せばその字で）を返す関数（省けば全部）。
     then は置いて戻したあと（渡したときは百数十ms後）。値を読む後始末はみな then へ。tests/predict.js が見張る。 */
  let composingEl = null, endedEl = null, endedAt = 0, handing = null;
  if (typeof document !== "undefined") {
    document.addEventListener("compositionstart", (e) => { composingEl = e.target; }, true);
    document.addEventListener("compositionend", (e) => { composingEl = null; endedEl = e.target; endedAt = Date.now(); }, true);
    document.addEventListener("focusout", (e) => { if (e.target === composingEl) composingEl = null; }, true);
  }
  const imeBusy = (el) => document.activeElement === el
    && (composingEl === el || (endedEl === el && Date.now() - endedAt < 600));
  /** キーボードを el の隣の見えない欄へ渡し、届いた打ちかけ（そちらへ落ちる）が止むのを待って戻す。 */
  function handOff(el, job) {
    const h = document.createElement("textarea");
    h.tabIndex = -1;
    h.spellcheck = false;
    h.setAttribute("aria-hidden", "true");
    h.setAttribute("data-own-scroll", "");   // ui.js の nudgeIntoView に送らせない
    h.setAttribute("autocapitalize", el.getAttribute("autocapitalize") || "none");
    h.style.cssText = `position:absolute;left:${el.offsetLeft}px;top:${el.offsetTop}px;width:${el.offsetWidth}px;`
      + `height:${el.offsetHeight}px;opacity:0;pointer-events:none;font-size:16px;margin:0;padding:0;border:0;resize:none`;
    el.after(h);   // 同じ箱の中（紙・食事の枠の「まだ打っている」の見張りがそのまま効く）
    handing = { el, jobs: [job] };
    h.focus({ preventScroll: true });
    if (document.activeElement !== h) el.blur();   // 渡せなければ、前の手（離して決めさせる）
    const t0 = Date.now();
    let last = t0;
    ["input", "compositionstart", "compositionupdate", "compositionend"].forEach((t) => h.addEventListener(t, () => { last = Date.now(); }));
    const tick = () => {
      const now = Date.now();
      if ((now - t0 < 120 || now - last < 60 || composingEl === h) && now - t0 < 600) { setTimeout(tick, 30); return; }
      const { jobs } = handing;
      handing = null;
      if (el.isConnected) {
        jobs.forEach((j) => j.put());
        const a = document.activeElement;
        if (a === h || !a || a === document.body) el.focus({ preventScroll: true });
      }
      h.remove();
      if (el.isConnected) jobs.forEach((j) => j.then && j.then());
    };
    setTimeout(tick, 30);
  }
  function putText(el, text, range, then) {
    const job = {
      put() {
        const [from, to, put] = range ? range(el.value) : [0, el.value.length];
        el.setRangeText(put != null ? put : text, from, to, "end");
      },
      then,
    };
    if (handing && handing.el === el) { handing.jobs.push(job); return; }
    if (imeBusy(el)) { handOff(el, job); return; }
    job.put();
    if (document.activeElement !== el) el.focus({ preventScroll: true });
    if (then) then();
  }
  /** 打ちかけを渡しているあいだ（el の箱の外へ focus が出ても、閉じない）。 */
  const handingOff = (el) => !!handing && handing.el === el;

  /* 畳んだ面（docs/settings.md の「畳んだ面」）。名前がここにあれば出さない。
     実行時の印だけで、保存しない——記録・設定の鍵はそのまま。戻すときは名前を消す。試験は delete して開く。 */
  const FOLDED = new Set([
    "calShortcut",   // 設定 tasks →「カレンダー」（オンのあいだは出す）
    "sekki",         // 見直す →「節気の初日に揃える」（オンのあいだは出す）
  ]);
  const folded = (k) => FOLDED.has(k);

  KN.util = {
    FOLDED, folded, inkOf, figure, figured,
    raw, html, node, frag, escapeHtml, phrases, foldTitle,
    uid, clamp, debounce,
    yen, yenFine, parseNum,
    today, nearYear, formatDate, formatStamp, relativeDate, foldKana, foldRuns, hasWord, wordAt,
    isTime, partOfTime, nowTime,
    dayKey, todayKey, dayDate, daysUntil, shiftDay, shiftMonth, weekOf, outDays, weekdayJa, formatDay,
    dayOfWeek, WEEKDAYS, WEEKDAY_COLS, nthWeekdayOf, weekdayNth,
    dayTitleParts, dayTitleText, dayTitleBar, paintDayTitleInto, fillDay, dayShare, setVar, fitFields,
    slideWeek, otherWeek,
    perItemPrice, formatSize, UNITS, COUNTED_UNITS, isCounted,
    calc, isExpression,
    icon, haptic, copy, isEnter, putText, handingOff, selecting,
  };
})();
