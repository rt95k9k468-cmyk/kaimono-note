/* =========================================================
   ぜんぶをさがす（docs/screens-nav.md の「ぜんぶをさがす」）

   字があるあいだ、どの席でも同じ一枚（`.sa-in`）が席の中身の代わりに出る：いまの席 → ほかの席（帯の順）→ 日付の言葉 →
   設定の入口。席ごとに5行、残りは「ほか◯件」で同じ並びの紙へ。行は 左に日付か絵・題と副一行・右に値段や額と、その場で
   押せる手（済ませる・買った・買うものに足す）。押せばその日・その一件へ。

   - 席は自分の一覧を絞らない（字はここへ渡すだけ）。social だけは、来た道（戻る・左端で引く）があるので、同じ一枚を自分の紙に置く。
   - 場所：daily（済んだものも）・買うもの・価格・archive（日記の本文）・health（食べたもの・メモ・お酒）・notes
     （題・本文・ノートブック・タグ。行を押すとノートの席でそのノートを開く）・social。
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

  /** 一つの場所に並べる行：その場では HERE、紙では LIMIT ずつ。 */
  const HERE = 5, LIMIT = 30;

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

  /* 行：{ title, x（当たった前後）, sub, text（題が本文の抜き書き）, day（左の列の日）か lead()（左の絵）, end（右の値段・額）,
     check か add（右の手。{ on, label, write(), say() }。write は { undo } を返す）, menu(el)（長押し）, go }。 */

  /** いまのタブが受け持つ場所（先頭に出し、「ほかの場所」の数には入れない）。NEXT … その次に並べる組（買うもの ⇄ 価格）。 */
  const PLACE_OF = { todo: "todo", list: "shop", prices: "price", archive: "daily", social: "social", diet: "body", notes: "notes" };
  const NEXT = { shop: "price", price: "shop" };

  /* q は当て方の並び（KN.yomi.alts：打った字と、その仮名で始まる覚えた言葉）。 */
  const has = (s, q) => { const f = fold(s); return q.some((a) => f.includes(a)); };

  /** 当たった前後を少しだけ（本文・メモの行に。幅いっぱいの二行に足りる長さで、はみ出すぶんは css が切る）。 */
  function around(text, q) {
    const t = String(text || "").replace(/\d{1,2}:\d{2}\u2060/g, " ").replace(/\s+/g, " ").trim();   // 日記の時刻の印は、途中で切れると読めない
    const f = fold(t);
    const at = Math.max(...q.map((a) => f.indexOf(a)));
    if (at < 0) return t.slice(0, AROUND);
    /* at は畳んだ字の位置（空白を落とし、㍑→リットルのように増えもする）。元の字の位置へ数え直す。 */
    let i = 0;
    for (let n = 0; i < t.length && n < at; i++) n += fold(t[i]).length;
    while (t[i] === " ") i++;
    const from = Math.max(0, i - 12);
    return (from > 0 ? "…" : "") + t.slice(from, from + AROUND) + (from + AROUND < t.length ? "…" : "");
  }
  const AROUND = 76;

  function dayLabel(day) {
    const d = U.dayDate(day);
    if (!d) return "";
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日(${U.WEEKDAYS[d.getDay()]})`;
  }

  const byDayDesc = (a, b) => (a.day || "") < (b.day || "") ? 1 : (a.day || "") > (b.day || "") ? -1 : 0;

  /** やること。まだのものを今日に近い順に（過ぎたものも）、日付の無いもの、済んだもの（新しい順）。 */
  function findTodo(s, q) {
    const today = U.dayDate(U.todayKey()), far = (x) => Math.abs(U.dayDate(x.day) - today), out = [];
    (s.todos || []).forEach((t) => {
      if (!t || t.trace) return;
      /* メモだけの当たりは、当たった前後を行に。押すとメモのある所（用事の紙）まで開く。 */
      const memo = !has(t.title, q);
      if (memo && !has(t.memo, q)) return;
      const old = !!(t.done || t.archived), day = t.done ? (t.doneAt ? U.dayKey(t.doneAt) : null) : (t.due || null), open = memo || old;
      out.push({
        title: t.title || "（無題）", x: memo ? around(t.memo, q) : "", day, lead: () => { const art = KN.screens.todo.artOf(t.title, t.icon); return art ? U.raw(String(art)) : icon("checklist"); }, rank: old ? 2 : day ? 0 : 1, at: t.time || "99",
        sub: t.done ? "完了" : old ? "アーカイブ" : t.time ? t.time.replace(/^0/, "") : "",
        check: { on: !!t.done, label: `「${t.title}」を完了にする`, write: () => KN.store.toggleTodo(t.id), say: (res) => KN.screens.todo.sayDone(t, res) },
        menu: (el) => { KN.app.ready("todo"); return KN.screens.todo.rowMenu(t.id, el); },
        go: day ? { screen: "todo", day, todo: t.id, memo: open } : { screen: "todo", todo: t.id },
      });
    });
    return out.sort((a, b) => a.rank - b.rank || (a.rank === 2 ? byDayDesc(a, b) : a.day ? far(a) - far(b) || byDayDesc(b, a) || (a.at < b.at ? -1 : a.at > b.at ? 1 : 0) : 0));
  }

  /** 品。買うものに居る品（on。メモとカテゴリの名でも当たる）と、居ない品（価格）で組を分ける。打った字そのものの名を先に。 */
  const findGoods = (on) => (s, q) => {
    const S = KN.store, M = KN.shopMenus, by = new Map((s.items || []).filter((i) => !i.checked).map((i) => [i.productId, i]));
    const near = (p) => { const f = fold(p.name); return q.includes(f) ? 0 : q.some((a) => f.startsWith(a)) ? 1 : 2; };
    return (s.products || []).filter((p) => {
      const i = p && by.get(p.id);
      return p && !!i === on && (has(p.name, q) || (on && (has(i.memo, q) || has((S.getCategory(p.categoryId) || {}).name, q))));
    }).map((p) => {
      const i = by.get(p.id), best = S.bestPrice(p), shop = best && S.getStore(best.storeId), now = () => S.getProduct(p.id) || p;
      return {
        title: p.name, x: on && !has(p.name, q) && has(i.memo, q) ? around(i.memo, q) : "", rank: p.archived ? 3 : near(p),
        sub: [p.archived && "アーカイブ", shop && shop.name, shop && U.relativeDate(best.date)].filter(Boolean).join("・"),
        lead: () => html`${S.productMark(p)}`, end: best ? U.yen(best.price * ((i && i.qty) || 1)) : "",
        ...(on ? { check: { on: false, label: `「${p.name}」を購入済みにする`, write: () => ({ undo: M.buy([S.get().items.find((x) => x.id === i.id) || i], new Date()) }) } }
          : { add: { on: false, label: `「${p.name}」を買うものに追加`, write: () => { const flip = () => KN.screens.prices.toggleListed(now()); flip(); return { undo: flip }; } } }),
        menu: () => M.product(now()), go: { product: p.id, item: i && i.id },
      };
    }).sort((a, b) => a.rank - b.rank);
  };

  function findDaily(s, q, bodyOk) {
    const out = [];
    const arc = s.archive || {};
    if (bodyOk) {
      (arc.days || []).forEach((d) => {
        if (d && d.memo && has(d.memo, q)) {
          out.push({ text: true, title: around(d.memo, q), day: d.date, go: { screen: "archive", day: d.date, hit: true } });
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
      out.push({ title: names.length ? names.join("・") : around(m.memo, q), sub: KN.diet.MEAL_NAME[m.slot] || "食事", day: m.day, go: { screen: "diet", day: m.day, slot: m.slot } });
    });
    (diet.drinks || []).forEach((d) => {
      if (!d || !(has(d.name, q) || has(d.kindLabel, q))) return;
      out.push({ title: d.name || d.kindLabel, sub: "お酒", day: d.day, go: { screen: "diet", day: d.day, slot: "drink" } });
    });
    return out.sort(byDayDesc);
  }

  /** ノート（docs/notes.md の段3）。題・ノートブック・タグに当たったものを先に、本文だけのものを後に、どちらも左の列の日の新しい順。
      読み終えていない・開けない日は探しません。 */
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
        const d = new Date(n.createdAt);   // 一覧の左の日と同じ（作った日）
        return {
          title: head || "（無題）", x: text ? around(bodyOf(n).split("\n").map(KN.noteFormat.plain).filter(Boolean).join(" "), q) : "",
          sub: [n.notebook, ...n.tags.filter((g) => has(g, q))].filter(Boolean).join("・"), day: isNaN(d.getTime()) ? null : U.dayKey(d),
          menu: () => KN.screens.notes.rowMenu(n.id), go: { screen: "notes", note: n.id }, rank: text ? 1 : 0,
        };
      }).sort((a, b) => a.rank - b.rank || byDayDesc(a, b));
  }

  /** social（docs/social/screen.md「さがす」）。人・家・リストは頁へ、一件は紙をその場で。 */
  const findSocial = (s, q, _ok, raw) => KN.socialFind.hits(raw).flatMap((g) => g.list.map((x) => ({ ...x, part: g.label, sub: x.sub || g.label, go: { run: x.go } })));

  /* 並びは下の帯の席の順（X1。どの席でも同じ並びで、いまの席だけ先頭へ）。名前と印も帯と同じ。 */
  const PLACES = [
    { id: "daily", label: "archive", ico: "book", find: findDaily },
    { id: "notes", label: "notes", ico: "notes", find: findNotes },
    { id: "todo", label: "daily", ico: "checklist", find: findTodo },
    { id: "shop", label: "買うもの", ico: "cart", find: findGoods(true) },
    { id: "price", label: "価格", ico: "tag", find: findGoods(false) },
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
        groups.push({ id: p.id, label: p.label, ico: p.ico, here, count: rows.length, rows });
      });
      const turn = (g) => (g.here ? 0 : NEXT[mine] === g.id ? 1 : 2);
      groups.sort((a, b) => turn(a) - turn(b));
    }
    return {
      groups, total,
      when: jumpsOf(raw, from, s),
      settings: findSettings(q, !groups.length),
      /* daily を探したのに、本文だけは探せなかった */
      bodyNote: q && bodyState !== "ok" && !(KN.lock && KN.lock.hides("daily")) ? bodyState : null,
    };
  }

  /* ---------------- 窓の下の一枚 ---------------- */

  /** wireSearch（ui.js）が打つたびに呼びます。打ち終わるまで少し待つ（一字ごとに日記ぜんぶを見ないように）。 */
  const timers = new WeakMap();
  function hint(els) {
    const wrap = els.searchWrap, scr = wrap && wrap.closest(".screen"), from = scr ? scr.dataset.screen : "", raw = els.search.value;
    if (!wrap || from === "social") return;   // social は同じ一枚を自分の紙に置く（screen-social.js の build）
    const on = timers.get(wrap);
    clearTimeout(on);
    if (raw.trim() && !wrap.classList.contains("is-rest")) { timers.set(wrap, setTimeout(() => paint(wrap, raw, from), WAIT)); return; }
    paint(wrap, "");
    timers.delete(wrap);
    if (on && !leaving) KN.screens[from].render();   // 伏せているあいだに組んだ面は、幅も背も測れていない
  }
  const WAIT = 180;
  let leaving = false;   // 当たりから着くところ（go が、着いた日でこれから組む）

  /** 窓のすぐ後ろに一枚を置く（raw が空なら外す）。送る器は席の紙と同じ .tl-sheet。席の中身は css が伏せる。 */
  function paint(wrap, raw, from) {
    const old = wrap.parentElement.querySelector(":scope > .sa-in"), box = raw && board(raw, from);
    wrap.classList.toggle("is-found", !!box);
    if (box) box.classList.add("tl-sheet");
    if (!box) { if (old) old.remove(); } else if (!old) wrap.after(box); else if (!KN.keep.swap(old, box, raw)) old.replaceWith(box);
  }
  /** さがすを終える（席をもう一度・暦の日・ほかの面へ）。結果が出ていれば true。 */
  function close() {
    const box = document.querySelector(".screen.is-active .search-wrap.is-found .js-search");
    if (box) box.dispatchEvent(new Event("kn-close"));
    return !!box;
  }
  /** 記録が変わったら、出ている一枚も引き直す（app.js の repaint が、席を組んだあとに呼ぶ）。打ち終わりを待っている分も、いま並べる（keys.js）。 */
  function again() {
    const wrap = !still && document.querySelector(".screen.is-active .search-wrap");
    if (!wrap || !timers.has(wrap)) return;
    clearTimeout(timers.get(wrap));
    paint(wrap, wrap.querySelector(".js-search").value, wrap.closest(".screen").dataset.screen);
  }

  /** 結果の一枚：いまの席 → ほかの席 → 日付の言葉 → 設定の入口。 */
  function board(raw, from) {
    const r = find(raw, from), box = KN.keep.box(node(html`<div class="sa sa-in"></div>`));
    r.groups.concat(jumps(r)).forEach((g) => box.append(groupEl(g, raw, HERE, (part) => open(raw, from, g.id, part))));
    box.append(...notes(r));
    return box;
  }
  /** 探せなかった本文のことと、どこにも無いとき。 */
  function notes(r) {
    const say = r.bodyNote ? (r.bodyNote === "loading" ? "日記の本文は読み込み中です" : "日記の本文は現在読み込めません")
      : r.groups.length || r.when.length || r.settings.length ? "" : "見つかりませんでした";
    return say ? [node(html`<p class="sa-note">${say}</p>`)] : [];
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

  /** 左の列の日（ほかの一覧と同じ塊）。半年より前と10か月より先は、曜の代わりに年（formatDay と同じ分かれ目）。 */
  function dayEl(day) {
    const el = KN.socialFace.dblock(day);
    if (!U.nearYear(U.dayDate(day))) el.querySelector("i").textContent = day.slice(0, 4);
    return el;
  }

  /** 場所の中の束（social の 人物・家・記録…。行の part）。紙一枚（LIMIT）に収まらない数のときだけ [[名, 行]]。 */
  function partsOf(g) {
    const by = new Map();
    if (g.rows.length > LIMIT) for (const x of g.rows) if (x.part) (by.get(x.part) || by.set(x.part, []).get(x.part)).push(x);
    return by.size > 1 ? [...by] : null;
  }

  /** 一つの場所のまとまり。max 行まで。残りは more（紙で開く。束があれば「記録 540」の口が並び、そこから開く）、無ければ LIMIT 行ずつその場に足す
      （束があれば小見出しごとに PART 行から）。 */
  const PART = 10;
  function groupEl(g, raw, max, more) {
    const sec = KN.keep.box(node(html`
      <section class="sa-group${g.here ? " is-here" : ""}" data-place="${g.id}" data-key="${g.id}">
        <h3 class="sa-head">${icon(g.ico)}${g.label}${g.count ? html`<b>${g.count}</b>` : ""}</h3>
      </section>`)), parts = partsOf(g);
    const fill = (rows, max, rest) => {
      const box = KN.keep.box(node(html`<div class="sa-rows"></div>`)), n = rows.length;
      const put = (from, to) => box.append(...rows.slice(from, to).map((x) => rowEl(x, raw)));
      put(0, max);
      sec.append(box);
      if (n <= max || rest) return;
      const b = node(html`<button type="button" class="sa-link sa-more">ほか ${n - max}件</button>`);
      b.addEventListener("click", () => {
        if (more) { more(); return; }
        put(max, max + LIMIT);
        max += LIMIT;
        if (n > max) b.textContent = `ほか ${n - max}件`; else b.remove();
      });
      sec.append(KN.keep.copy(b, n, raw));
    };
    if (!parts) fill(g.rows, max);
    else if (more) {
      fill(g.rows, max, true);
      const at = node(html`<div class="sa-parts">${parts.map(([name, rows]) => html`<button type="button" class="sa-link" data-part="${name}">${name}<b>${rows.length}</b></button>`)}</div>`);
      at.addEventListener("click", (e) => { const b = e.target.closest("[data-part]"); if (b) more(b.dataset.part); });
      sec.append(KN.keep.copy(at, parts.map(([name, rows]) => name + rows.length).join(), raw));
    } else for (const [name, rows] of parts) {
      sec.append(node(html`<h4 class="sa-part" data-part="${name}">${name}<b>${rows.length}</b></h4>`));
      fill(rows.map((x) => (x.sub === name ? { ...x, sub: "" } : x)), PART);   // 副の無い行の「家」は、小見出しが言う
    }
    return sec;
  }

  function rowEl(x, raw) {
    const row = node(html`
      <div class="sa-row${x.text ? " is-text" : ""}${x.check && x.check.on ? " is-done" : ""}">
        <button type="button" class="sa-hit">
          <span class="sa-lead"></span>
          <span class="sa-main">
            <span class="sa-title">${marked(x.title, raw)}</span>
            ${x.sub || x.x ? html`<span class="sa-sub">${x.sub || ""}${x.sub && x.x ? "・" : ""}${x.x ? marked(x.x, raw) : ""}</span>` : ""}
          </span>
          ${x.end ? html`<span class="sa-end">${x.end}</span>` : ""}
        </button>
      </div>`), hit = row.firstElementChild, c = !KN.store.replica() && (x.check || x.add);
    const lead = x.day ? dayEl(x.day) : x.lead && x.lead();
    if (lead) hit.firstElementChild.append(lead.nodeType ? lead : node(html`${lead}`));   // 絵は字（svg）、顔と種類の台は要素
    hit.addEventListener("click", () => go(x.go, raw));
    if (x.menu) KN.ui.pressMenu(row, () => x.menu(row));
    if (c) row.append(sideEl(c, row, !!x.add));
    return KN.keep.copy(row, x, raw);
  }

  /** 右の手（丸か ＋）。書くのは押した拍。行は押した所に残り、もう一度押せば戻る（still）——並べ直すのは、次に打つか、ほかの手で記録が
      変わったとき。 */
  let still = false;
  function sideEl(c, row, add) {
    const b = add ? node(html`<button type="button" class="icon-btn sa-add" aria-pressed="false" aria-label="${c.label}">${icon("plus")}</button>`)
      : node(html`<button type="button" class="check" role="checkbox" aria-checked="${String(c.on)}" aria-label="${c.label}">${icon("check")}</button>`);
    let on = c.on, did = null;
    b.addEventListener("click", () => {
      const held = KN.app.heldTick(row), ms = KN.motion.ms("--m-check"), was = did;
      if (held && held.twice) return;
      on = !on;
      b.setAttribute(add ? "aria-pressed" : "aria-checked", String(on));
      if (add) b.querySelector("svg").outerHTML = KN.icons.svg(on ? "check" : "plus"); else row.classList.toggle("is-done", on);
      if (on && !add) KN.ui.burst(b);
      if (was) clearTimeout(was.say);
      did = KN.app.holdTick(row, was ? was.res.undo : c.write, { ms, away: (rows, paint) => { still = true; try { paint(); } finally { still = false; } } });
      if (was) did = null; else if (on && c.say) { const h = did; h.say = setTimeout(() => c.say(h.res), ms); }
      if (was || !add) KN.motion.fire(on ? "check" : "uncheck");
    });
    return b;
  }

  /** 日付の言葉と設定の入口も、記録と同じまとまりで（数は出さない）。 */
  const jumps = (r) => [
    ...(r.when.length ? [{ id: "when", ico: "calendar", label: "カレンダー", rows: r.when }] : []),
    ...(r.settings.length ? [{ id: "set", ico: "gear", label: "設定", rows: r.settings.map((x) => ({ title: x.label, go: { set: x.path } })) }] : []),
  ];

  /** 窓の下と同じ並びの紙。at の場所（part はその中の束）があれば、そこまで送って開きます。 */
  function open(raw, from, at, part) {
    const r = find(raw, from);
    const body = node(html`<div class="sa"></div>`);
    r.groups.concat(jumps(r)).forEach((g) => body.append(groupEl(g, raw, LIMIT)));
    body.append(...notes(r));
    handle = KN.ui.sheet({ title: `「${raw.trim()}」の検索結果`, content: body });
    const sec = at && body.querySelector(`.sa-group[data-place="${at}"]`), to = (part && sec && [...sec.querySelectorAll(".sa-part")].find((x) => x.dataset.part === part)) || sec;
    if (to && (to !== sec ? to.previousElementSibling !== sec.firstElementChild : sec.previousElementSibling)) requestAnimationFrame(() => to.scrollIntoView({ block: "start" }));
    return handle;
  }

  /** その日・その一件へ。日のあるものは共通の日（dayShare）を置いてその席を組み直し、品・ノート・日の無い用事はその紙を開く。 */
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
    if (to.product) { KN.productSheet.open(to.product, { itemId: to.item }); return; }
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
      leaving = true;
      if (box) box.dispatchEvent(same && hit && box.value ? new CustomEvent("kn-rest", { detail: paper }) : new Event("kn-close"));
      leaving = false;
      if (scr === "todo" && S.goDay) S.goDay(to.day);
      else { U.dayShare.set(to.day); if (S && S.render) S.render(); }
      if (hit) landOn(scr, to, raw);
      return;
    }
    if (to.todo) S.open(to.todo);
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

  KN.searchAll = { find, pastWhen, daysWhen, hint, again, close, still: () => still, board, WAIT, open, go, landOn, LIMIT };
})();
