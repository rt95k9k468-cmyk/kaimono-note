/* =========================================================
   ぜんぶをさがす（docs/screens-nav.md の「ぜんぶをさがす」）

   虫めがねの役目は**今のまま**：そのタブの中を絞り込む。窓のすぐ下に、
   どの席でも同じ並びの札：いまの席 → ほかの席
   （帯の順・席の印と件数）→ 過去の日付の言葉 → 設定の入口。札を押すと
   同じ並びの紙が開き（押した席まで送る）、行を押せばその日・その品へ。
   いまの席の一覧に出るものが無ければ、札でなく当たりそのものをその場に並べる（行を一度押せば着く）。

   - 一行を窓の下に置くのは、タブの一覧の「終わり」だと長い一覧では
     指が届かないから（そして、タブの中に一件も無いときほど要る）。
   - 場所：やること（済んだものも）・買うもの（品物と価格）・daily
     （日記の本文・積み上げ）・からだ（食べたもの・メモ・お酒）・ノート
     （題・本文・ノートブック・タグ。行を押すとノートの席でそのノートを開く）。
   - 日付の言葉は、その月・その日へ飛ぶ口として出します。`when-parse` は先の日しか読まない決めごとなので、
     過ぎた月（`pastWhen`）と過ぎた日（`daysWhen`）はここで読み、先の日だけ借ります。
   - **記録は増やさない。** 数えて並べるだけ（Daily Log の「写さず引く」）。
   - 日記の本文は照合にだけ使い、行には当たった前後を少しだけ出します
     （利用者が自分の端末で自分の日記を探すための表示）。本文を読めない
     とき（`KN.diaryIdb.body()` が "ok" でない）は本文を探さず、紙に
     そう一言（docs/storage.md の「読み込み中と、読めない日」）。
   - 意味で探す（埋め込み）はしない。言葉と日付で足りる。
   ========================================================= */
(function () {
  "use strict";

  const KN = (window.KN = window.KN || {});
  const U = KN.util;
  const { html, node, icon } = U;

  /** 一つの場所に並べる行の上限（それより多ければ「ほか◯件」）。 */
  const LIMIT = 30;

  /* 畳み（かな・全角半角・大小）は安くないので、同じ字は一度だけ。日記の
     本文は3000日ぶんになりうる——打つたびに畳み直すと重い。 */
  const folded = new Map();
  function fold(s) {
    const k = String(s || "");
    if (!k) return "";
    let v = folded.get(k);
    if (v === undefined) {
      if (folded.size > 20000) folded.clear();
      v = U.foldKana(k);
      folded.set(k, v);
    }
    return v;
  }

  /* ---------------- 過去の日付の言葉 ---------------- */

  const SEASON = { 春: 3, 夏: 6, 秋: 9, 冬: 12 };
  const YEAR_WORD = { 今年: 0, ことし: 0, 去年: -1, 昨年: -1, きょねん: -1, おととし: -2, 一昨年: -2 };

  /**
   * 「2025年9月」「2025/9」「去年の夏」「去年の9月」「先月」「9月」を、
   * いまより前（今月まで）の月として読みます。読めない・先の月なら null。
   * @returns {{ym: string, label: string} | null}
   */
  function pastWhen(q, now) {
    const s = String(q || "").normalize("NFKC").replace(/\s+/g, "");
    if (!s) return null;
    const d = now || new Date();
    const cy = d.getFullYear(), cm = d.getMonth() + 1;
    let y = null, m = null;
    let r;
    if ((r = s.match(/^(\d{4})年(\d{1,2})月?$/)) || (r = s.match(/^(\d{4})[/.-](\d{1,2})$/))) {
      y = +r[1]; m = +r[2];
    } else if ((r = s.match(/^(\d{4})年$/))) {
      y = +r[1]; m = 1;
    } else if (s === "先月") {
      y = cy; m = cm - 1;
    } else if (s === "先々月") {
      y = cy; m = cm - 2;
    } else if ((r = s.match(/^(今年|ことし|去年|昨年|きょねん|おととし|一昨年)の?(?:(春|夏|秋|冬)|(\d{1,2})月)?$/))) {
      y = cy + YEAR_WORD[r[1]];
      if (r[2]) m = SEASON[r[2]];
      else if (r[3]) m = +r[3];
      else m = 1;
      /* 今年の冬は、まだ12月が来ていなければ年の初めの冬（1月）。 */
      if (r[2] === "冬" && y === cy && cm < 12) m = 1;
    } else if ((r = s.match(/^(\d{1,2})月$/))) {
      /* 年の無い「9月」は、いちばん近い過去の9月（今月なら今月）。 */
      m = +r[1];
      y = m <= cm ? cy : cy - 1;
    } else {
      return null;
    }
    while (m < 1) { m += 12; y -= 1; }
    if (!(m >= 1 && m <= 12) || y < 1900) return null;
    if (y > cy || (y === cy && m > cm)) return null;   // 先の月は when-parse の持ち場
    return { ym: `${y}-${String(m).padStart(2, "0")}`, label: `${y}年${m}月` };
  }

  const DAY_WORD = { 今日: 0, きょう: 0, 昨日: -1, きのう: -1, おととい: -2, 一昨日: -2 }, WEEK_WORD = { 先々週: -14, 先週: -7, 今週: 0 };
  /**
   * 日の言葉を日の並びに：年月日・「去年の5/3」「きのう」「3日前」「先週の金曜」「1年前の今日」。年の無い「5/3」「15日」「金曜」は
   * 前のと次の二つ。先の日（来週の木曜・来月10日）は when-parse に読ませる。前の日が先。
   */
  function daysWhen(q, now) {
    const s = String(q || "").normalize("NFKC").replace(/\s+/g, ""), d = now || new Date(), today = U.dayKey(d);
    const Y = d.getFullYear(), M = d.getMonth() + 1, D = d.getDate(), out = new Set();
    const at = (y, m, x) => { const v = new Date(y, m - 1, x); return v.getDate() === x ? U.dayKey(v) : null; };
    const last = (f) => { for (let i = 0; i < 9; i++) { const k = f(i); if (k && k <= today) return k; } return null; };   // 2/29・31日は、ある年・ある月まで戻る
    let r;
    if (s in DAY_WORD) out.add(U.shiftDay(today, DAY_WORD[s]));
    else if ((r = s.match(/^(?:(\d{4})[年/.-]|(今年|ことし|去年|昨年|きょねん|おととし|一昨年)の?)?(\d{1,2})[月/.-](\d{1,2})日?$/))) {
      out.add(r[1] || r[2] ? at(r[1] ? +r[1] : Y + YEAR_WORD[r[2]], +r[3], +r[4]) : last((i) => at(Y - i, +r[3], +r[4])));
    } else if ((r = s.match(/^(\d{1,2})日$/))) out.add(last((i) => at(Y, M - i, +r[1])));
    else if ((r = s.match(/^(\d{1,3})(日|週間|年)前(?:の今日)?$/))) out.add(r[2] === "年" ? at(Y - r[1], M, D) : U.shiftDay(today, -r[1] * (r[2] === "日" ? 1 : 7)));
    else if ((r = s.match(/^(去年|昨年|おととし|一昨年)の今日$/))) out.add(at(Y + YEAR_WORD[r[1]], M, D));
    else if ((r = s.match(/^(先々週|先週|今週)の?([月火水木金土日])曜?日?$/))) out.add(U.shiftDay(today, WEEK_WORD[r[1]] - (d.getDay() + 6) % 7 + "月火水木金土日".indexOf(r[2])));
    else if ((r = s.match(/^(?:この前の|前の)?([日月火水木金土])曜日?$/))) out.add(U.shiftDay(today, -((d.getDay() - "日月火水木金土".indexOf(r[1]) + 6) % 7 + 1)));
    const w = s && !/週の?[^間]/.test(s) || /^来週/.test(s) ? KN.whenParse.parse(`${s} あ`, { today }) : {};
    if (w.title === "あ" && !w.time && !w.repeat) out.add(w.due);
    return [...out].filter(Boolean);
  }

  /** 日付の言葉の行き先。過ぎた日は archive（からだの席なら、からだ）、今日からは daily。先の日には、その日の用事の名を添える。 */
  function jumpsOf(raw, from, s) {
    const today = U.todayKey(), m = pastWhen(raw), days = daysWhen(raw);
    if (PLACE_OF[from] !== "daily" && PLACE_OF[from] !== "body") days.reverse();
    return days.map((day) => {
      const seat = day >= today ? "todo" : from === "diet" ? "diet" : "archive";
      const plan = seat !== "todo" ? "" : s.todos.filter((t) => !t.trace && !t.done && t.due && t.due <= day && (t.endDay || t.due) >= day)
        .sort((a, b) => ((a.time || "99") < (b.time || "99") ? -1 : 1)).slice(0, 3).map((t) => (t.time ? t.time.replace(/^0/, "") + " " : "") + t.title).join("・");
      return { title: dayLabel(day), sub: plan || `${{ todo: "daily", diet: "health" }[seat] || seat} でこの日を開く`, go: { screen: seat, day } };
    }).concat(m ? { title: m.label, sub: "archive でこの月を開く", go: { screen: "archive", day: monthDay(m.ym) } } : []);
  }

  /* ---------------- 探す ---------------- */

  /** いまのタブが受け持つ場所（紙では先頭に、「ほかの場所」の数には入れない）。 */
  const PLACE_OF = { todo: "todo", list: "shop", prices: "shop", archive: "daily", social: "social", diet: "body", notes: "notes" };

  /* q は当て方の並び（KN.yomi.alts：打った字と、その仮名で始まる覚えた言葉）。 */
  const has = (s, q) => { const f = fold(s); return q.some((a) => f.includes(a)); };

  /** 当たった前後を少しだけ（本文・メモの行に）。 */
  function around(text, q) {
    const t = String(text || "").replace(/\d{1,2}:\d{2}\u2060/g, " ").replace(/\s+/g, " ").trim();   // 日記の時刻の印は、途中で切れると読めない
    const f = fold(t);
    const at = Math.max(...q.map((a) => f.indexOf(a)));
    if (at < 0) return t.slice(0, 40);
    /* at は畳んだ字の位置（空白を落とし、㍑→リットルのように増えもする）。元の字の位置へ数え直す。 */
    let i = 0;
    for (let n = 0; i < t.length && n < at; i++) n += fold(t[i]).length;
    while (t[i] === " ") i++;
    const from = Math.max(0, i - 12);
    return (from > 0 ? "…" : "") + t.slice(from, from + 40) + (from + 40 < t.length ? "…" : "");
  }

  function dayLabel(day) {
    const d = U.dayDate(day);
    if (!d) return "";
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日(${U.WEEKDAYS[d.getDay()]})`;
  }

  const byDayDesc = (a, b) => (a.day || "") < (b.day || "") ? 1 : (a.day || "") > (b.day || "") ? -1 : 0;

  function findTodo(s, q) {
    const out = [];
    (s.todos || []).forEach((t) => {
      if (!t || t.trace) return;
      if (!has(t.title, q) && !has(t.memo, q)) return;
      const day = t.done ? (t.doneAt ? U.dayKey(t.doneAt) : null) : (t.due || null);
      /* メモだけの当たりは、当たった前後を行に。押すとメモのある所（用事の紙）まで開く。 */
      const memo = !has(t.title, q);
      out.push({
        title: t.title || "（無題）", x: memo ? around(t.memo, q) : "",
        sub: [day ? dayLabel(day) : "日付なし", t.done ? "完了" : ""].filter(Boolean).join("・"),
        day, go: day ? { screen: "todo", day, todo: t.id, memo } : memo ? { screen: "todo", todo: t.id, memo } : { screen: "todo", query: true },
      });
    });
    /* 日付のあるものを新しい順に。日付の無い長期タスクは終わりへ。 */
    return out.sort((a, b) => (!a.day) - (!b.day) || byDayDesc(a, b));
  }

  function findShop(s, q) {
    const onList = new Set((s.items || []).map((i) => i.productId));
    return (s.products || [])
      .filter((p) => p && has(p.name, q))
      .map((p) => {
        const has = onList.has(p.id);
        const n = (p.prices || []).length;
        return {
          title: p.name,
          sub: has ? "買うものに追加済み" : n ? `価格の記録 ${n}件` : "商品",
          go: { screen: has ? "list" : "prices", query: true },
          rank: has ? 0 : 1,
        };
      })
      .sort((a, b) => a.rank - b.rank);
  }

  function findDaily(s, q, bodyOk) {
    const out = [];
    const arc = s.archive || {};
    if (bodyOk) {
      (arc.days || []).forEach((d) => {
        if (d && d.memo && has(d.memo, q)) {
          out.push({ text: true, title: around(d.memo, q), sub: `${dayLabel(d.date)}・日記`, day: d.date,
            go: { screen: "archive", day: d.date, hit: true } });
        }
      });
    }
    /* 積み上げはやめた（一冊のノートへ。ノートの検索が引く）。 */
    return out.sort(byDayDesc);
  }

  function findBody(s, q) {
    const out = [];
    const diet = s.diet || {};
    (diet.meals || []).forEach((m) => {
      if (!m) return;
      const names = (m.items || []).map((i) => KN.diet.foodName(i.name)).filter((n) => has(n, q));
      const memo = has(m.memo, q);
      if (!names.length && !memo) return;
      out.push({ title: names.length ? names.join("・") : around(m.memo, q), sub: `${dayLabel(m.day)}・食事`,
        day: m.day, go: { screen: "diet", day: m.day, slot: m.slot } });
    });
    (diet.drinks || []).forEach((d) => {
      if (!d || !(has(d.name, q) || has(d.kindLabel, q))) return;
      out.push({ title: d.name || d.kindLabel, sub: `${dayLabel(d.day)}・お酒`, day: d.day,
        go: { screen: "diet", day: d.day, slot: "drink" } });
    });
    return out.sort(byDayDesc);
  }

  /** ノート（docs/notes.md の段3）。題・本文・ノートブック・タグに
      当てます。読み終えていない・開けない日は探しません。 */
  function findNotes(s, q) {
    const N = KN.notes;
    if (!N || N.state() !== "on") return [];
    /* 画像の参照の行は探さない。 */
    const bodyOf = (n) => (KN.noteFormat ? KN.noteFormat.searchable(n.body) : n.body);
    return N.list()
      .filter((n) => has(`${n.title}\n${bodyOf(n)}\n${n.notebook}\n${n.tags.join("\n")}`, q))
      .map((n) => {
        const head = N.headOf(n);
        const text = !has(head, q) && has(bodyOf(n), q);
        const d = new Date(n.updatedAt);
        return {
          title: head || "（無題）", x: text ? around(bodyOf(n), q) : "",
          sub: [isNaN(d.getTime()) ? "" : dayLabel(U.dayKey(d)), n.notebook].filter(Boolean).join("・"),
          go: { screen: "notes", note: n.id },
        };
      });
  }

  /** social（docs/social/screen.md「さがす」）。人・家・リストは頁へ、一件は紙をその場で。 */
  function findSocial(s, q, _ok, raw) {
    return KN.socialFind.hits(raw).flatMap((g) => g.list.map((x) => ({
      title: x.title, sub: [x.day && dayLabel(x.day), x.sub || g.label].filter(Boolean).join("・"), go: { run: x.go },
    })));
  }

  /* 並びは下の帯の席の順（X1。どの席でも同じ並びで、いまの席だけ先頭へ）。名前と印も帯と同じ。 */
  const PLACES = [
    { id: "daily", label: "archive", ico: "book", find: findDaily },
    { id: "notes", label: "notes", ico: "notes", find: findNotes },
    { id: "todo", label: "daily", ico: "checklist", find: findTodo },
    { id: "shop", label: "買うもの", ico: "cart", find: findShop },
    { id: "social", label: "social", ico: "users-three", find: findSocial },
    { id: "body", label: "health", ico: "heart", find: findBody },
  ];

  /* 設定の入口（X1）。打った字が名前か言葉に当たれば、その一枚へ（`goTo` の道。中身は読まない）。
     言葉は設定の行の名前と、人が探すときの言い方。設定に行を足したら、ここにも。 */
  const SETTINGS = [
    ["表示と操作", ["look"], "表示 操作 操作方法 指の動き 手つき ジェスチャ スワイプ 長押し 払う 外観 外観モード キーボード ショートカットキー 近道 文字サイズ 文字の大きさ 字の大きさ 文字 書体 フォント 明朝 明るさ 暗い 明るい ダークモード 夜 色 テーマカラー 背景色 紙の色 背景 上の帯 空の写真 2週間の予定 これからの二週間"],
    ["通知とロック", ["privacy"], "通知 知らせる お知らせ 音 バッジ 数を出す ロック 鍵 暗証 パスコード 顔認証 Face ID プライバシー"],
    /* 道は設定の木と同じ一本（docs/settings.md「一つの道」）。 */
    ["Dropbox", ["dropbox"], "Dropbox ドロップボックス 送る ノートの同期 ウィジェット 小窓 職場 写し 閲覧専用 接続 送信"],
    ["バックアップ", ["keep"], "データ バックアップ 控え 保存 復元 戻す 消えた 機種変更"],
    ["ストレージ", ["keep", "device"], "ストレージ この端末 容量 空き容量 外す 移動 過去の記録"],
    ["連携", ["links"], "連携"],
    ["端末間の同期", ["links", "sync"], "端末間の同期 同期 部屋 サーバー"],
    ["ショートカットの作り方", ["links"], "ショートカット 作り方 オートメーション Siri Watch ウォッチ ウィジェット ホーム画面"],
    ["中継サーバー", ["links", "relay"], "中継サーバー 中継所 健康 ヘルスケア"],
    ["困ったときは", ["help"], "困った ヘルプ エラー 診断情報 不具合 点検 チェック"],
    ["archive の設定", ["daily"], "archive アーカイブ 日記 表示形式 表示範囲 見せ方 時刻ごと 過去の同じ時期 いまごろ 起床 就寝 天気 現在地 季節の写真 季節の絵 季節のひとこと 二十四節気 七十二候"],
    ["daily の設定", ["tasks"], "daily デイリー タイムライン 時間割 1日の概要 1日の開始時刻 1日の終了時刻 一日の始まり 一日の終わり 見直しの間隔 見直す間隔 日付なし いつか 待ち 待つ 切れそう Google カレンダー リマインダー 外部アプリ 取り込み 取り込む"],
    ["notes の設定", ["notes"], "notes ノート 並び 並び順 並べ替え 先哲 スキップ 見送れる 整理 片付ける"],
    ["health の設定", ["health"], "health ヘルス 体重 目標 気づいたこと ヘルスケア 分析 書き出し 書き出す 取り込み 取り込む"],
    ["日記の書き出し・取り込み", ["daily"], "書き出し 書き出す 取り込み 取り込む 日記 1年分 年の本"],
    ["ノートの書き出し・取り込み", ["notes"], "書き出し 書き出す 取り込み 取り込む"],
    ["お店", ["tasks", "stores"], "お店 店"],
    ["カテゴリ", ["tasks", "cats"], "カテゴリ 分類 棚"],
    ["学習した分類", ["tasks", "learned"], "学習した分類 自動分類 振り分け"],
    ["ノートブック", ["notes", "notesBooks"], "ノートブック"],
    ["タグ", ["notes", "notesTags"], "タグ"],
    ["social の設定", ["social"], "social ソーシャル 家族 通知 知らせ 続柄 名前 写真 AI 書き出し 書き出す"],
  ];
  /* 記録がどこにも無いとき（alone）は、打った字のほうが長くても当てる（「文字を大きくしたい」→ 文字）。 */
  function findSettings(q, alone) {
    if (!q || q.length < 2) return [];
    let hit = SETTINGS.filter(([label, , words]) => fold(`${label} ${words}`).includes(q));
    if (!hit.length && alone) hit = SETTINGS.filter(([, , words]) => words.split(" ").some((w) => w.length > 1 && q.includes(fold(w))));
    return hit.slice(0, alone ? 5 : 2).map(([label, path]) => ({ label, path }));
  }

  /**
   * 打った字で、どの場所も探します。いまのタブの場所は先頭に（here）。
   * @param {string} raw 打ったままの字
   * @param {string} from いまのタブ
   * @returns total はほかの場所の件数（いまの場所は数えない）
   */
  function find(raw, from) {
    const q = fold(String(raw || "").trim());
    const s = KN.store.get();
    const bodyState = KN.diaryIdb ? KN.diaryIdb.body() : "ok";
    const mine = PLACE_OF[from];
    const groups = [];
    let total = 0;
    if (q) {
      PLACES.forEach((p) => {
        if (KN.lock && KN.lock.hides(p.id)) return;   // 鍵のかかった daily・ノート（js/lock.js）
        const rows = p.find(s, KN.yomi.alts(raw), bodyState === "ok", raw);
        if (!rows.length) return;
        const here = p.id === mine;
        if (!here) total += rows.length;
        const g = { id: p.id, label: p.label, ico: p.ico, here, count: rows.length, rows: rows.slice(0, LIMIT) };
        if (here) groups.unshift(g); else groups.push(g);
      });
    }
    return {
      groups, total,
      when: jumpsOf(raw, from, s),
      settings: findSettings(q, !groups.length),
      /* daily を探したのに、本文だけは探せなかった */
      bodyNote: q && bodyState !== "ok" && !(KN.lock && KN.lock.hides("daily")) ? bodyState : null,
    };
  }

  /* ---------------- 窓の下の一行 ---------------- */

  /** wireSearch（ui.js）が打つたびに呼びます。 */
  const timers = new WeakMap();
  function hint(els) {
    const wrap = els.searchWrap;
    if (!wrap) return;
    clearTimeout(timers.get(wrap));
    const raw = els.search.value;
    if (!raw.trim() || wrap.classList.contains("is-rest")) { paintHint(wrap, null); return; }
    /* 札の一段は、打った拍に空けておく（探し終えてから出すと、下の一覧が一段ずれる）。 */
    if (!wrap.querySelector(".sa-hint")) wrap.append(node(html`<div class="sa-hint"></div>`));
    /* 打ち終わるまで少し待つ（一字ごとに日記ぜんぶを見ないように）。 */
    timers.set(wrap, setTimeout(() => {
      const scr = wrap.closest(".screen");
      const from = scr ? scr.dataset.screen : "";
      paintHint(wrap, find(raw, from), raw, from);
    }, 180));
  }

  /** 札の並び（X1・どの席でも同じ）：いまの席 → ほかの席 → 日付の言葉 → 設定の入口。 */
  function paintHint(wrap, r, raw, from) {
    let row = wrap.querySelector(".sa-hint");
    /* この席に無ければ（archive は画面を絞らないので、いつも）ほかの席の当たりをその場に。席の中身は css が伏せる。 */
    const scr = wrap.parentElement, old = scr.querySelector(":scope > .sa-in");
    const any = !!r && (r.groups.length > 0 || r.when.length > 0 || r.settings.length > 0);
    const here = any && (from === "archive" || !r.groups.some((g) => g.here));
    if (old) old.remove();
    wrap.classList.toggle("is-found", here);
    if (here) {
      const box = node(html`<div class="sa sa-in"></div>`);
      r.groups.concat(jumps(r)).forEach((g) => box.append(groupEl(g, raw, 5, () => open(raw, from, g.id))));
      wrap.after(box);
    }
    /* daily はこの画面では絞らない（字はここへ渡すだけ）ので、どこにも無いときに何も出ないと、
       探せたのかが分からない。
       ほかの画面は自分の一覧が「見つかりませんでした」と言う。 */
    const none = !!r && !any && from === "archive";
    if (!r || here || (!any && !none)) { if (row) row.remove(); return; }
    if (!row) {
      row = node(html`<div class="sa-hint"></div>`);
      wrap.append(row);
    }
    row.innerHTML = "";
    if (none) { row.append(node(html`<p class="sa-none">見つかりませんでした</p>`)); return; }
    r.groups.forEach((g) => {
      const b = node(html`<button type="button" class="sa-link sa-seat${g.here ? " is-here" : ""}" data-place="${g.id}">${icon(g.ico)}${g.label}<b>${g.count}</b></button>`);
      b.addEventListener("click", () => { U.haptic(); open(raw, from, g.id); });
      row.append(b);
    });
    r.when.forEach((x) => {
      const b = node(html`<button type="button" class="sa-link">${icon("calendar")}${x.title}</button>`);
      b.addEventListener("click", () => go(x.go, raw));
      row.append(b);
    });
    r.settings.forEach((x) => {
      const b = node(html`<button type="button" class="sa-link sa-set">${icon("gear")}${x.label}</button>`);
      b.addEventListener("click", () => go({ set: x.path }, raw));
      row.append(b);
    });
  }

  /** その月の daily で開く日：今月なら今日、過ぎた月なら1日。 */
  function monthDay(ym) {
    const today = U.todayKey();
    return today.slice(0, 7) === ym ? today : `${ym}-01`;
  }

  /* ---------------- 紙 ---------------- */

  let handle = null;

  /** 当たった字に印を付ける。畳みは字数を変えるので（… → ...）、元の字の上で頭と終わりを探す。 */
  function marked(t, raw) {
    const f = U.foldKana, q = KN.yomi.alts(raw).find((a) => f(t).includes(a)) || fold(String(raw).trim());
    let i = 0;
    while (i < t.length && !f(t.slice(i)).startsWith(q)) i++;
    if (i === t.length) return t;
    while (/\s/.test(t[i])) i++;   // 畳みは空白を落とすので、前の空白からも当たる
    let j = i + 1;
    while (j < t.length && f(t.slice(i, j)).length < q.length) j++;
    return html`${t.slice(0, i)}<mark>${t.slice(i, j)}</mark>${t.slice(j)}`;
  }

  /** 一つの場所のまとまり。more があれば、残りの件数を押せる（紙で開く）。 */
  function groupEl(g, raw, max, more) {
    const rest = (g.count || 0) - Math.min(max, g.rows.length);
    const sec = node(html`
      <section class="sa-group${g.here ? " is-here" : ""}" data-place="${g.id}">
        <h3 class="sa-head">${icon(g.ico)}${g.label}${g.count ? html`<b>${g.count}</b>` : ""}</h3>
        <div class="sa-rows"></div>
        ${rest > 0 ? (more ? html`<button type="button" class="sa-link sa-more">ほか ${rest}件</button>` : html`<p class="sa-note">ほか ${rest}件</p>`) : ""}
      </section>`);
    const box = sec.querySelector(".sa-rows");
    g.rows.slice(0, max).forEach((x) => {
      const b = node(html`
        <button type="button" class="sa-row${x.text ? " is-text" : ""}">
          <span class="sa-title">${marked(x.title, raw)}</span>
          ${x.x ? html`<span class="sa-x">${marked(x.x, raw)}</span>` : ""}
          ${x.sub ? html`<span class="sa-sub">${x.sub}</span>` : ""}
        </button>`);
      b.addEventListener("click", () => go(x.go, raw));
      box.append(b);
    });
    if (rest > 0 && more) sec.querySelector(".sa-more").addEventListener("click", more);
    return sec;
  }

  /** 日付の言葉と設定の入口も、記録と同じまとまりで（数は出さない）。 */
  const jumps = (r) => [
    ...(r.when.length ? [{ id: "when", ico: "calendar", label: "カレンダー", rows: r.when }] : []),
    ...(r.settings.length ? [{ id: "set", ico: "gear", label: "設定", rows: r.settings.map((x) => ({ title: x.label, go: { set: x.path } })) }] : []),
  ];

  /** 窓の下と同じ並びの紙。at の場所があれば、そこまで送って開きます。 */
  function open(raw, from, at) {
    const r = find(raw, from);
    const body = node(html`<div class="sa"></div>`);
    r.groups.concat(jumps(r)).forEach((g) => body.append(groupEl(g, raw, LIMIT)));
    if (r.bodyNote) {
      body.append(node(html`<p class="sa-note">${r.bodyNote === "loading"
        ? "日記の本文は読み込み中です"
        : "日記の本文は現在読み込めません"}</p>`));
    }
    if (!r.groups.length && !r.when.length && !r.settings.length) {
      body.append(node(html`<p class="sa-note">見つかりませんでした</p>`));
    }
    handle = KN.ui.sheet({ title: `「${raw.trim()}」の検索結果`, content: body });
    const sec = at && body.querySelector(`.sa-group[data-place="${at}"]`);
    if (sec && sec.previousElementSibling) requestAnimationFrame(() => sec.scrollIntoView({ block: "start" }));
    return handle;
  }

  /**
   * その日・その品へ。日のあるものは共通の日（dayShare）を置いてその
   * タブを組み直し、日の無いもの（品物・長期タスク）はそのタブの窓に
   * 同じ字を入れて絞り込みます。
   */
  function go(to, raw) {
    U.haptic();
    /* 紙から選んだなら、戻ったとき同じ所を開けるように控える（rest）。 */
    const sb = handle && handle.el && handle.el.querySelector(".sheet-body");
    const paper = sb ? { at: null, top: sb.scrollTop } : null;
    if (handle) { handle.close(); handle = null; }
    /* 設定の入口（X1）：根っこから、その一枚まで重ねて開きます（動かさずに。app.js の居た場所と同じ道）。 */
    if (to.set) {
      if (KN.app.activeScreen() !== "settings") KN.app.showScreen("settings");
      const S = KN.screens.settings;
      if (S && S.goTo) S.goTo([{ id: "" }, ...to.set.map((id) => ({ id }))]);
      return;
    }
    if (to.run) { to.run(); return; }
    const scr = to.screen;
    /* 先に移ってから日を置く——移るとき app.js の show() が、出ていく
       画面の日で共通の日を上書きするので。 */
    /* ノートの席へ移ってから、そのノートを開きます。 */
    if (to.note) {
      if (KN.app.activeScreen() !== "notes") KN.app.showScreen("notes");
      if (KN.screens.notes && KN.screens.notes.open) KN.screens.notes.open(to.note, null, { hit: raw });
      return;
    }
    const same = KN.app.activeScreen() === scr;
    if (!same) KN.app.showScreen(scr);
    const S = KN.screens[scr];
    if (to.day) {
      /* 着いた席に結果を出したままにしない（その日が結果の下に隠れて「押しても何も起きない」に見える）。同じ席の当たりから
         着いたなら字は残し、欄か虫めがねを押すと結果へ戻る（ui.js の wireSearch）。日付の言葉と、ほかの席からは閉じる。 */
      const box = document.querySelector(`#screen-${scr} .js-search`), hit = to.hit || to.slot || to.todo;
      if (box) box.dispatchEvent(same && hit && box.value ? new CustomEvent("kn-rest", { detail: paper }) : new Event("kn-close"));
      if (scr === "todo" && S.goDay) S.goDay(to.day);
      else { U.dayShare.set(to.day); if (S && S.render) S.render(); }
      if (hit) landOn(scr, to, raw);
      return;
    }
    if (to.todo) { S.open(to.todo); return; }
    if (to.query) {
      const el = document.querySelector(`#screen-${scr} .js-search`);
      if (!el) return;
      const wrap = el.closest(".js-search-wrap");
      if (wrap) wrap.hidden = false;
      el.value = raw;
      el.dispatchEvent(new Event("input"));
    }
  }

  /** 着いた席で、当たった所まで（js/hits.js）。組み終わり、日記の長い一件の畳みを測り終えて（一コマ）から。 */
  function landOn(scr, to, raw) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const H = KN.hits, root = document.getElementById(`screen-${scr}`);
      if (KN.app.activeScreen() !== scr) return;
      if (scr === "archive") { KN.screens.archive.showHit(to.day, raw); return; }
      if (scr === "todo") {
        H.flash(root.querySelector(`.tl-row[data-todo-id="${CSS.escape(to.todo)}"], .item-wrap[data-todo-id="${CSS.escape(to.todo)}"]`));
        if (to.memo) KN.screens.todo.open(to.todo);
        return;
      }
      const el = root.querySelector(to.slot === "drink" ? ".js-drink" : `.diet-slot[data-slot="${CSS.escape(to.slot)}"]`);
      if (!H.land(el, raw)) H.flash(el);
    }));
  }

  KN.searchAll = { find, pastWhen, daysWhen, hint, open, go, around: (text, raw) => around(text, KN.yomi.alts(raw)), marked, landOn, LIMIT };
})();
