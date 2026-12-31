/* =========================================================
   くらしノート — state, persistence, selectors
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { uid, today, todayKey, foldKana } = KN.util;

  const KEY = "kaimono-note-v2";
  const LEGACY_KEY = "kaimono-note-v1";
  const SCHEMA = 2;

  /* ---------------- defaults ---------------- */

  /* Each category carries a colour. It tints the rows of everything in it, so
     a glance down the list groups itself without reading a word. Mid-tone
     hues on purpose: they are mixed into the card surface at a low percentage,
     and a colour that is already pale has nothing left to give in light mode
     while a dark one goes muddy against the dark surface. */
  const CATEGORY_COLORS = [
    "#5ea55a", "#d4695f", "#d79a4a", "#5b9bd5", "#4fb3c4",
    "#9b7ede", "#48b39a", "#e07fa8", "#8d968f", "#c2853f", "#7a8fd4",
  ];

  const DEFAULT_CATEGORIES = [
    { id: "c-veg",    name: "野菜・くだもの", emoji: "🥬", color: "#5ea55a" },
    { id: "c-meat",   name: "肉・魚",         emoji: "🐟", color: "#d4695f" },
    { id: "c-food",   name: "食品",           emoji: "🍞", color: "#d79a4a" },
    { id: "c-cold",   name: "冷蔵・冷凍",     emoji: "🧊", color: "#5b9bd5" },
    { id: "c-drink",  name: "飲みもの",       emoji: "🥤", color: "#4fb3c4" },
    { id: "c-daily",  name: "日用品",         emoji: "🧴", color: "#9b7ede" },
    { id: "c-clean",  name: "掃除・洗剤",     emoji: "🧻", color: "#48b39a" },
    { id: "c-health", name: "薬・衛生",       emoji: "💊", color: "#e07fa8" },
    { id: "c-other",  name: "その他",         emoji: "📦", color: "#8d968f" },
  ];

  const STORE_COLORS = [
    "#3b82f6", "#f59e0b", "#10b981", "#ef4444",
    "#8b5cf6", "#ec4899", "#14b8a6", "#f97316",
    "#6366f1", "#84cc16",
  ];

  const OTHER_CATEGORY = "c-other";
  /* 装い（12月22日で終わり。前の見た目の値として消さずに持つ）。知らない値は "now" へ（reconcile）。 */
  const ATTIRES = ["now", "modern", "washi-shu", "washi-enji", "season", "polish"];

  function emptyState() {
    return {
      schema: SCHEMA,
      categories: DEFAULT_CATEGORIES.map((c, i) => ({ ...c, order: i })),
      stores: [],
      products: [],
      items: [],
      /* いつもの組（R11。「カレー」と品物の id の並び）。機能は外したが、保存済みの組は消さずに持つ（描かないだけ）。既定は空。 */
      sets: [],
      // やること。買い物とは別の暮らしの用事で、値段も店も持たない代わりに
      // 日付と繰り返しを持つ。
      todos: [],
      // Corrections the user has made by hand: folded product name → category.
      learned: {},
      /* ダイエット。買い物ともやることとも混ざらない、体の記録の置き場です。
         中身をひとつの入れ物にまとめてあるのは、「体重だけ消す」「食事だけ
         書き出す」がひとまとまりで済むから——そして、この機能を使わない人の
         保存データに、空の配列が五つも散らばらないためです。 */
      diet: emptyDiet(),
      /* daily（積み上げ・日記・出さない日）。からだと同じく一つの入れ物に（daily だけ書き出す・使わない人に空の配列を散らさない）。 */
      archive: emptyArchive(),
      /* social（家・人・贈答ほか。docs/social/PLAN.md §4）。からだ・daily と同じく一つの入れ物に棚を並べる。 */
      social: emptySocial(),
      /* 今日の問いの元（docs/thinking.md）。利用者の記述から書いた字なので、配る器（js/）には
         載せず、この端末の記録にだけ持つ。{ g, w, from, hint, q }。既定は空。 */
      asks: [],
      /* アイコンの言い換え（自分だけの上書き）。買うもの・やることは記録
         そのものに `icon` 欄を持てますが、食事メモは自由記述の一文なので
         そういう入れ物がありません。かわりに**入力した文字列そのもの**を
         鍵にした小さな辞書を持ちます——「一本満足バープロテインブラック」
         と打つたびに、選んだ絵を思い出します。`KN.util.foldKana` で畳んだ
         文字列が鍵（大文字小文字・全角半角・カタカナひらがなの違いを
         吸収するため）。値が無ければ辞書（findKey）に任せます。
         買うもの・やることの `icon` 欄のほうが強いので、そちらにすでに
         絵が決まっている記録には効きません（product-icons.js の findKey
         を参照）。 */
      iconOverrides: {},
      /* 「この絵はちがう」の報告。開発者へ送る経路が無い（中継所URLは
         資格情報なので触れない）ので、**この端末に溜めるだけ**——見返す、
         またはコピーして次のセッションで渡す先です。設定の
         「絵が見つからない言葉」と対になる場所ですが、あちらは「絵が
         無い」を自動で集めるのに対し、こちらは「絵はあるが違う」を
         手で残します。

         **困りごとは二種類あって、種類は自分で判る**（`kind`）——辞書が
         その言葉を一つも引けないのが「言葉が無い」（`"missing"`）、
         引けたのに出てきた絵が別物なのが「絵がちがう」（`"wrong"`）。
         直しかたが根本から違います：前者は辞書に言葉を足せば済み、
         後者は絵そのもの（型の割り当て）を直すしかない。分けずに
         溜めると、渡された側がもう一度分け直すことになります。 */
      iconReports: [],
      // layout: "rows" | "tiles" — one setting for both lists, because a
      // person who wants square tiles wants them on the screen they are
      // looking at, not on one of the two.
      /* showInsight は既定で false です。「気づいたこと」は、標本が足りない
         うちは当たり障りのないことしか言えません——出しておくと、画面の
         一等地を「大したことを言っていない枠」が占めます。要ると思ったときに
         設定から出せます。 */
      /* searchBar は既定で false です。探すのはたまにすることなのに、窓は
         いつも一等地に居座っていました。虫めがねを押せば出るので、置き
         っぱなしにする理由がありません。

         digest（daily の月のまとめ）は既定で true・下です——これまでも
         daily ログの下に出ていたので、いまお使いの方の画面が変わりません。
         要らない方は設定で消せます。 */
      settings: {
        theme: "auto", accent: "orange", textSize: "std", showChecked: true, layout: "rows",
        showInsight: false, searchBar: false, showDigest: true, digestPos: "bottom",
        /* 書体。"gothic"（端末のゴシック）・"maru"・"mincho"（docs/look.md の「書体は三つ」）。 */
        font: "gothic",
        /* 装い（前の見た目の値。上の ATTIRES）。 */
        attire: "now",
        /* 見出しの書体（前の見た目の値）。 */
        headFont: "mincho",
        /* 紙の色（前の見た目の値）。 */
        paper: "kinari",
        /* 刷り色（ACCENTS。既定は「曜日」）と紙の色（PAPERS。既定は白）。上の accent・attire・headFont・paper は前の見た目の値で、
           もう読まない（消さない）。 */
        ink: "day", leaf: "white",
        /* 季節のひとこと（二十四節気・七十二候、R2）。既定は出す。設定で消せる。 */
        showSeason: true,
        /* 新しく付ける見直す日を、日数を過ぎた最初の節気の初日に揃える（roadmap-3.1 の K3）。既定は今のまま。 */
        reviewSekki: false,
        /* 使っていない面は既定で畳む（roadmap-3.1 の S4。利用者が選んだ三つ）。設定から戻せる。
           そろそろ切れそう・これからの二週間・ノートを道に置く。 */
        showLow: false, showUpcoming: false, noteRoad: false,
        /* ショートカットの小窓へ、今日の予定と今週の印を Dropbox の glance.json に写す（docs/todo-items.md 段4）。
           既定は切。入れても書くのは仕事だけ（glanceWork）。 */
        glance: false, glanceWork: true,
        /* PC 側：＋の一行を Dropbox の受け箱（inbox/）へ置く（段4の③）。取り込むのは控えを送る端末。既定は切。 */
        inboxPost: false,
        /* どの＋からでも行き先を言い直せる（R4）。札を押して行き先を変えた字
           → "todo" | "list"。既定は空（js/capture.js の learn）。 */
        captureDest: {},
        /* 2.0 の見た目を試す切り替えだった（V1）。V26 で 2.0 を既定にして切り替えを外した。
           もう読まないが、記録に残った鍵は消さない（後方互換）。 */
        v2: false,
        /* 左の列を畳む（広い幅。docs/desk.md）。reconcile が足す鍵は、空から始めた記録にも置く——
           無いと読み直すたびに中身が変わり、Dropbox が同じ中身を送り直した。 */
        railFolded: false,
        taxPct: {},          // 品ごとに直した税の率（taxRate。既定と違う品だけ）
      },
    };
  }

  /* ---------------- daily ----------------

     二つの入れ物に分けてあります。分けているのは **書く動機** です。

       entries … 積み上がるもの。読んだ・学んだ・考えた・した・変わった。
                 一つ一つが独立していて、日付は「いつのことか」でしかない。
       days    … その日の地の文。起きた時刻・寝た時刻と、一、二行の覚え書き。
                 一日に一つだけで、増えません。

     混ぜないのは、寿命が違うからです。entries は後から検索して掘り返す
     ものですが、days はその月を眺めるときの背景で、単独では読みません。

     **ここに goal も streak も置きません。** 目標値を持たせれば達成率が
     欲しくなり、連続日数を数えれば途切れが見えます。このアプリは積み上がりを
     残す場所で、達成度を測る場所ではないので、**そもそも型として持ちません**。
     後から足せてしまう形にしておくと、いつか足します。 */
  function emptyArchive() {
    return { entries: [], days: [], quiet: [] };
  }

  /* ---------------- social（docs/social/PLAN.md §4・docs/social/data.md） ----------------
     棚ごとの id の頭（p）と、欠けたときに補う値（d）。表は関数の中に（load の途中で呼ばれる。TDZ）。
     どの一件も id・createdAt・updatedAt・deletedAt（論理削除）・visibility を持つ。
     settings と ai（ブリーフの全文。大きい）は端末だけ（js/sync.js の LOCAL）、ほかの棚は送る。 */
  function socialShelves() {
    return {
      households: { p: "lh", d: { name: "", region: null, owner: "both", customs: [], greetings: [], flags: {} } },
      people: { p: "lp", d: { displayName: "", aliases: [], roles: [], relations: [] } },
      gifts: { p: "lg", d: { direction: "received", personIds: [], item: "", occasion: "その他",
        nameOn: "couple", wallet: "shared", thanks: "none" } },
      events: { p: "le", d: { kind: "other", date: null, personIds: [] } },
      interactions: { p: "li", d: { date: null, personIds: [] } },
      suggestions: { p: "ls", d: { title: "", why: "", owner: "both", startDate: null, status: "open",
        source: "manual", occurrenceKey: "" } },
      customs: { p: "lc", d: { scope: "global", key: "", value: "" } },
      decisions: { p: "ld", d: { date: null, text: "" } },
      areas: { p: "la", d: { name: "", owner: "both" } },
      inbox: { p: "lx", d: { text: "" } },
      words: { p: "lw", d: { childId: null, date: null, kind: "other", text: "" } },
      playbooks: { p: "lb", d: { name: "", steps: [] } },
      holds: { p: "lo", d: { text: "", resurfaceOn: null } },
      trips: { p: "lt", d: { name: "", start: null, end: null, souvenirs: [], toshidama: [], packing: [], plans: [] } },
      ai: { p: "lai", d: { purpose: "", brief: "" } },
      agenda: { p: "lq", d: { text: "" } },
      info: { p: "lv", d: { kind: "other", label: "", value: "" } },
      spots: { p: "ly", d: { name: "", kind: "other", wentOn: null } },
      lists: { p: "lr", d: { list: "", text: "", doneOn: null } },
    };
  }
  function socialSettingsBase() {
    return { region: null, todayLimit: 3, quietHours: null, weeklyReview: { weekday: 0, time: "20:00" },
      privacyDefault: 2, seasonalTips: true, dailyOverlay: true, swipeAct: true, weddingDate: null, annivs: [], lastReview: null, csvHeaders: null, csvCategory: "交際費", staplesOff: [] };
  }
  function emptySocial() {
    const out = {};
    for (const k of Object.keys(socialShelves())) out[k] = [];
    out.settings = socialSettingsBase();
    return out;
  }
  /* 一件を読める形に。**欠けた欄を補うだけ**で、ある値は書き換えない（知らない列挙の値も残す——新しい版の値を
     古い版が既定へ戻さないため。画面は知らない値を既定として読む）。配列・物の欄に別の型が入っていたら既定へ。 */
  function socialRec(x, sh, now) {
    const o = { ...x };
    if (typeof o.id !== "string" || !o.id) o.id = uid(sh.p);
    if (typeof o.createdAt !== "string" || !o.createdAt) o.createdAt = now;
    if (typeof o.updatedAt !== "string" || !o.updatedAt) o.updatedAt = o.createdAt;
    if (typeof o.deletedAt !== "string" || !o.deletedAt) o.deletedAt = null;
    if (o.visibility == null) o.visibility = "self";
    for (const [k, v] of Object.entries(sh.d)) {
      const arr = Array.isArray(v), obj = !arr && !!v && typeof v === "object";
      const bad = o[k] == null || (arr && !Array.isArray(o[k]))
        || (obj && (typeof o[k] !== "object" || Array.isArray(o[k])));
      if (bad) o[k] = arr ? [] : obj ? {} : v;
    }
    return o;
  }
  function reconcileSocial(l) {
    const src = l && typeof l === "object" && !Array.isArray(l) ? l : {};
    const S = socialShelves(), now = new Date().toISOString();
    const out = { ...src };
    for (const k of Object.keys(S)) {
      out[k] = (Array.isArray(src[k]) ? src[k] : [])
        .filter((x) => x && typeof x === "object" && !Array.isArray(x)).map((x) => socialRec(x, S[k], now));
    }
    out.settings = socialSettingsOf(src.settings);
    return out;
  }
  function socialSettingsOf(s) {
    const base = socialSettingsBase();
    const src = s && typeof s === "object" && !Array.isArray(s) ? s : {};
    const out = { ...base, ...src };
    const wr = src.weeklyReview && typeof src.weeklyReview === "object" ? src.weeklyReview : {};
    out.weeklyReview = { ...base.weeklyReview, ...wr };
    const lim = Number(out.todayLimit);
    out.todayLimit = Number.isFinite(lim) && lim >= 1 ? Math.min(10, Math.round(lim)) : base.todayLimit;
    if (![1, 2, 3].includes(out.privacyDefault)) out.privacyDefault = base.privacyDefault;
    out.seasonalTips = out.seasonalTips !== false;
    out.dailyOverlay = out.dailyOverlay !== false;
    out.swipeAct = out.swipeAct !== false;
    /* 交際費 CSV の列名（列の id → 字。空の字は「その列を出さない」）と、区分の列に入れる字。 */
    if (!out.csvHeaders || typeof out.csvHeaders !== "object" || Array.isArray(out.csvHeaders)) out.csvHeaders = null;
    if (typeof out.csvCategory !== "string" || !out.csvCategory.trim()) out.csvCategory = base.csvCategory;
    if (!Array.isArray(out.staplesOff)) out.staplesOff = [];
    out.annivs = (Array.isArray(out.annivs) ? out.annivs : []).filter((a) => a && typeof a.id === "string" && typeof a.label === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.date || ""));
    return out;
  }

  /* ---------------- 基調色 ----------------

     選べる基調色の一覧です。**実際の色は CSS が持ちます**（base.css の
     :root[data-accent="…"]）。ここにあるのは、id と名前と、設定画面の
     見本に出す一色だけ——同じ数値を二か所に書くと、片方だけ直したときに
     静かに食い違うので。

     id は data-accent の値になります。既定の一色だけは札を付けないので
     （:root の素の値がそのまま効きます）、CSS 側に規則がありません。

     既定は朱。**id は前のまま**（"orange" ほか）——保存してある設定の値を書き換えずに色だけを引き直せるからで、
     移行も `reconcile()` の変更も要らない。id は保存された値との約束、label は人に見せる名前。
     2026年11月10日に八つを同じ濃さの伝統色へ引き直し、「季節」（今日の節気の色）を足した（docs/redesign.md 4節）。
     見本の色（swatch）は明るい面の `--c-primary` と同じ数値。 */
  const ACCENTS = [
    { id: "day",     label: "曜日",   swatch: "linear-gradient(90deg, #715a74 14.3%, #84604d 0 28.6%, #457075 0 42.9%, #5d7358 0 57.1%, #867249 0 71.4%, #426281 0 85.7%, #865353 0)" },
    { id: "sumi",    label: "墨",     swatch: "var(--c-text)" },
    { id: "orange",  label: "朱",     swatch: "#bf4128" },
    { id: "blue",    label: "藍",     swatch: "#2b5a8c" },
    { id: "green",   label: "松葉",   swatch: "#3f6b2f" },
    { id: "violet",  label: "江戸紫", swatch: "#6b4a94" },
    { id: "mustard", label: "山吹",   swatch: "#8a6410" },
    { id: "sky",     label: "浅葱",   swatch: "#1c6f80" },
    { id: "apricot", label: "柿",     swatch: "#a04d17" },
    { id: "rose",    label: "臙脂",   swatch: "#9e3443" },
    { id: "season",  label: "季節",   swatch: "linear-gradient(90deg, #9f4f6c 25%, #49742f 0 50%, #935d0d 0 75%, #59688b 0)" },
  ];
  const cleanAccent = (v) => (ACCENTS.some((a) => a.id === v) ? v : "orange");
  /* 紙の色（2026年12月17日、利用者「暗いし地味」→ 見比べた四つを「どれも選べるように」）。id は data-paper の値。
     既定の白は札を付けない。見本の色（swatch）は base.css の「紙の色」の --c-bg と同じ数値。 */
  const PAPERS = [
    { id: "white",  label: "白",     swatch: "#ffffff" },
    { id: "pale",   label: "象牙",   swatch: "#fdfbf6" },
    { id: "kinari", label: "生成り", swatch: "#faf6ec" },
    { id: "sora",   label: "空色",   swatch: "#f3f7fb" },
    { id: "anzu",   label: "杏色",   swatch: "#fff8f1" },
  ];

  /* 五つの種類。色は「意味」ではなく「見分け」のために持たせます——月の
     一覧で目が種類ごとにまとまるだけで、良し悪しは一切言いません。
     カテゴリの色（CATEGORY_COLORS）と同じ考え方で、同じ濃度で使います。 */
  const ARCHIVE_TYPES = [
    { id: "reading", label: "読書",   icon: "book",      color: "#5b9bd5", unit: "ページ" },
    { id: "study",   label: "学習",   icon: "edit",      color: "#48b39a", unit: "分" },
    { id: "seed",    label: "種",     icon: "sprout",    color: "#9b7ede", unit: "" },
    { id: "done",    label: "達成",   icon: "check",     color: "#5ea55a", unit: "" },
    { id: "change",  label: "変化",   icon: "trend",     color: "#c2853f", unit: "" },
  ];
  const archiveType = (id) => ARCHIVE_TYPES.find((t) => t.id === id) || ARCHIVE_TYPES[0];

  /* ---------------- ダイエット ----------------

     入れ物を四つに分けてあります。分けているのは種類ではなく **出どころ** です。

       weights  … 体重・体脂肪。手で書いたものと、ヘルスケアから来たものが
                  同じ並びに入りますが、source でどちらか分かります。
       meals    … 食事。人が書くものしかありません。
       foods    … その人だけの食品（表の値を直したもの、市販商品、AIの推定）。
       health   … 歩数・睡眠・運動など、機械が測ったもの。

     手で書いたものと機械が測ったものを、ひとつの配列に混ぜて後から
     見分けようとしないこと。混ぜると、取り込みのたびに「これは前に自分で
     書いたやつだろうか」を値で当てにいく羽目になり、いつか必ず外します。 */
  function emptyDiet() {
    return {
      weights: [],
      meals: [],
      foods: [],
      health: [],
      // お酒。食事とは別に持ちます——飲んだ量と純アルコール量は、
      // 食べたものの栄養とは別の軸で見るものなので。
      drinks: [],
      /* 飲みたくなったとき。drinks の裏返しではなく、**別の軸**です。
         drinks が持っているのは「飲んだという行い」で、こちらが持つのは
         「飲みたくなった、というできごとと、その後どうなったか」。
         飲まなかった日には drinks に何も残りませんが、飲みたくなった
         ことは起きているので、そこが記録できる場所がありませんでした。

         **評価はしません**（daily と同じ決めごとです）。連続日数・達成率・
         成功/失敗・点数を持たないので、そういう欄がここにも無い。
         あとから読めるのは「何回あったか」「どんなきっかけだったか」
         「何を試したか」——数えられる事実だけです。 */
      urges: [],
      goal: {
        heightCm: null,
        targetKg: null,
        targetDay: null,
        // 「平均」「傾き」に使う日数。null ならどちらも7日——増やすほど
        // 揺れは減りますが、直近の変化には鈍くなります。
        avgWindowDays: null,
        trendWindowDays: null,
        // 一日の目安。null なら画面は「残り」を出しません——目標が無いのに
        // 「残り1800kcal」と出すのは、勝手に決めた線を事実のように言うことです。
        kcalTarget: null, pTarget: null, fTarget: null, cTarget: null,
        /* お酒の一日の目安（純アルコールg）。null なら 20g——厚生労働省の
           「節度ある適度な飲酒」の量です。40g（男性で生活習慣病のリスクを
           高めるとされる量）を目安に置きたい人もいるので、変えられます。 */
        alcoholG: null,
        /* からだの三つの目標（歩数・総消費kcal・睡眠分）。null なら
           5,000歩 / 1,600kcal / 5時間。

           ここは **届く高さ** に置いてあります。直近の平均を基準にすると、
           歩いた人ほど基準も上がって、いつまでも埋まらないリングになります
           ——頑張るほど遠のく目盛りは、目盛りとして間違っています。
           固定の線なら超えられますし、超えたぶんも見えます。 */
        stepsTarget: null, burnTarget: null, sleepTarget: null,
        /* 服の重さ（g）。体重の線・平均は、量った値から着ていた層の重さを引いて描く（記録の wear）。
           null は「量っていない」——その層を着た日は引かない。パジャマは夏（6〜9月）と冬で別、空ならもう一方。 */
        wearUnderG: null, wearInnerG: null, wearPajamaG: null, wearPajamaSummerG: null,
      },
      /* 最後にヘルスケアを取り込んだ時刻と、そのとき入った件数。
         lockedAt は「読めない便が届いた時刻」——iPhoneがロックされている
         あいだ、ショートカットは HealthKit を読めません。取り込めなかった
         ことを画面で言うために持ちます（入った時点で消えます）。 */
      sync: { lastAt: null, added: 0, updated: 0, lockedAt: null },
    };
  }

  const HEALTH_TYPES = [
    "steps", "distance", "activeEnergy", "restingEnergy",
    "workout", "sleep", "heartRate",
    /* 体脂肪率は、ふつうは体重の記録に寄り添って weights に入ります。
       ここにも居場所があるのは、体重を測らずに体脂肪だけ取れた日を
       捨てないためです。 */
    "bodyFat",
  ];
  /* 一日ぶんで一つに決まるもの。同じ日のぶんが二度来たら、後から来た
     ほうが正しい——朝7時に取り込んだ歩数より、夜に取り込んだ歩数の
     ほうが一日を写しています。逆にワークアウトは一日に何度もあるので、
     こちらは足していきます。 */
  const DAILY_TYPES = ["steps", "distance", "activeEnergy", "restingEnergy", "sleep", "heartRate", "bodyFat"];

  function num(v) { const n = Number(v); return Number.isFinite(n) ? n : null; }
  function posNum(v) { const n = num(v); return n != null && n > 0 ? n : null; }
  function dayStr(v) { return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null; }
  /* 記録の日。**欠けた・読めない日を today() で埋めない**——あれは時刻つきの
     UTC の文字列で、どの日のかぎ（YYYY-MM-DD）とも一致しないので、記録が
     どの日にも出なくなります（しかも読み込むたびに新しい時刻へ書き換わる）。
     時刻を持つ値はローカルの日に直し（toDayKey）、何の手がかりも無いときだけ
     今日に置きます。load の途中（reconcileDiet）から呼ばれるので、巻き上がる
     function 宣言で。 */
  function recDay(v) { return toDayKey(v) || todayKey(); }

  function cleanWeight(w, i) {
    const kg = posNum(w.kg);
    if (!kg || kg > 400) return null;
    return {
      id: w.id || uid("w"),
      day: recDay(w.day),
      time: KN.util.isTime(w.time) ? w.time : null,
      kg: Math.round(kg * 100) / 100,
      // 体脂肪率。0 は「測れなかった」であって 0% ではないので、null に倒します。
      fat: (() => { const f = posNum(w.fat); return f != null && f < 80 ? Math.round(f * 10) / 10 : null; })(),
      memo: typeof w.memo === "string" ? w.memo : "",
      /* どんな条件で量ったか。体重は、食前か食後かで1kg近く、着ているか
         いないかで0.5kg以上ふつうに動きます。条件を書き留めておかないと、
         その差が「増えた」「減った」として並びに混ざります。

         書かなかったときは **null のまま** です——たいてい食前だろう、と
         こちらで埋めると、埋めた値がそのまま統計の材料になります。
         分からないものは分からないままにしておきます。 */
      meal: (w.meal === "before" || w.meal === "after") ? w.meal : null,
      clothed: w.clothed === true ? true : (w.clothed === false ? false : null),
      /* 着ていた層（"under" 下着・"inner" 長袖下着・"pajama"）。clothed が true のときだけ意味を持つ——
         古い版が着衣を「なし」「未記入」に直すと、ここは残っても clothed に従って消える。
         null は「層を書いていない」（前からの「着衣あり」はこれ。重さが分からないので引かない）。 */
      wear: w.clothed === true && Array.isArray(w.wear)
        ? [...new Set(w.wear.filter((x) => typeof x === "string" && x && x.length <= 20))].slice(0, 8)
        : null,
      source: w.source === "health" ? "health" : "manual",
      externalId: typeof w.externalId === "string" ? w.externalId : null,
      importedAt: w.importedAt || null,
      createdAt: w.createdAt || new Date().toISOString(),
      order: typeof w.order === "number" ? w.order : i,
    };
  }

  /* "memo" は、朝昼夜間食に分けずに書き連ねる一日ぶんの控えです。
     前からある四つはそのまま残します——すでに書かれたものが、
     読めなくなったり別の時間帯に化けたりしないように。 */
  const MEAL_SLOTS = ["breakfast", "lunch", "dinner", "snack", "memo"];

  function cleanMealItem(it) {
    const name = String(it && it.name || "").trim();
    if (!name) return null;
    return {
      name,
      grams: posNum(it.grams),
      kcal: Math.max(0, Math.round(num(it.kcal) || 0)),
      p: Math.max(0, Math.round((num(it.p) || 0) * 10) / 10),
      f: Math.max(0, Math.round((num(it.f) || 0) * 10) / 10),
      c: Math.max(0, Math.round((num(it.c) || 0) * 10) / 10),
      /* 食物繊維。前からある記録は持っていないので、null のままにします
         （0 と書くと「無かった」ではなく「0gだった」ことになります）。 */
      fiber: posNum(it.fiber),
      /* どの食事のぶんか。AIに食品ごとに推してもらうと、一日の合計だけでなく
         「朝がいくつ、夜がいくつ」まで数えられます。前からある明細は持って
         いないので null——区分の分からないものとして扱います。 */
      slot: MEAL_SLOTS.includes(it.slot) && it.slot !== "memo" ? it.slot : null,
      /* 「1パック」「茶碗1杯」のような、人が書いたままの量。g に直せない
         ことのほうが多いので、数にせず言葉のまま持ちます。 */
      amount: typeof it.amount === "string" ? it.amount.trim().slice(0, 40) : "",
      // どこから来た値か。base=成分表, user=自分で直した, product=市販品,
      // ai=写真からの推定。数字の重みが違うので、捨てずに持ちます。
      from: ["base", "user", "product", "ai", "manual"].includes(it.from) ? it.from : "manual",
      foodId: typeof it.foodId === "string" ? it.foodId : null,
      // 推定値かどうか。UIで「約」を付けるのはこの旗ひとつで決めます。
      estimated: it.estimated === true,
      /* 外部AIがWeb検索して確認した根拠・情報源（サイト名やURL）・確度。
         くらしノート自身は検索しません——ChatGPT等に貼って返ってきた
         行から、そのまま拾って残すだけです。無ければ空文字のまま
         （前からある記録もここは空文字になります）。 */
      basis: typeof it.basis === "string" ? it.basis.trim().slice(0, 200) : "",
      source: typeof it.source === "string" ? it.source.trim().slice(0, 300) : "",
      confidence: typeof it.confidence === "string" ? it.confidence.trim().slice(0, 20) : "",
    };
  }

  /* お酒の一杯。
     読み取りは直せますが、**本人が書いた文はもう手に入りません**。
     だから raw を必ず持ちます。あとで読み方を良くしたときに、
     古い記録も読み直せます。 */
  function cleanDrink(d) {
    if (!d || typeof d !== "object") return null;
    /* drinks.js は store.js より前に読む（index.html / sw.js / build-standalone.js）。
       `let state = load()` の時点で KN.drinks が無いと、kinds が空になって
       保存済みの kind がぜんぶ "other" に書き換わる。 */
    const kinds = (KN.drinks && KN.drinks.KINDS) || [];
    const kind = kinds.some((k) => k.id === d.kind) ? d.kind : "other";
    const label = String(d.kindLabel || "").trim()
      || ((kinds.find((k) => k.id === kind) || {}).label || "お酒");
    const volumeMl = Math.max(0, Math.round((num(d.volumeMl) || 0) * 10) / 10);
    if (!volumeMl) return null;
    return {
      id: d.id || uid("dr"),
      day: recDay(d.day),
      time: KN.util.isTime(d.time) ? d.time : null,
      kind,
      kindLabel: label,
      name: String(d.name || "").trim().slice(0, 40),
      ml: Math.max(0, Math.round((num(d.ml) || 0) * 10) / 10),
      count: Math.max(0, Math.round((num(d.count) || 1) * 100) / 100) || 1,
      unit: ["本", "杯"].includes(d.unit) ? d.unit : "本",
      volumeMl,
      abv: Math.max(0, Math.round((num(d.abv) || 0) * 10) / 10),
      alcoholG: Math.max(0, Math.round((num(d.alcoholG) || 0) * 10) / 10),
      kcal: Math.max(0, Math.round(num(d.kcal) || 0)),
      // 推した値かどうか。画面で「約」を付けるのはこの旗ひとつで決めます。
      estimated: d.estimated !== false,
      /* そのときの気分。自由に書いたものと、押した札の両方を持ちます——
         自由入力だけでは数えられず、札だけでは実感が落ちるので。
         札の中身は、その人が書いた言葉から作られます（決め打ちしません）。 */
      mood: String(d.mood || "").trim().slice(0, 120),
      moodTags: (Array.isArray(d.moodTags) ? d.moodTags : [])
        .map((t) => String(t || "").trim())
        .filter(Boolean)
        .slice(0, 6),
      // 書いた文はそのまま残しますが、際限なく伸ばさないよう meal.ai.raw と
      // 同じ上限（4000字）で切ります。
      raw: typeof d.raw === "string" ? d.raw.slice(0, 4000) : "",
      at: d.at || new Date().toISOString(),
    };
  }

  /* 飲みたくなったときの一件。

     **強さ（1〜5）が無ければ、記録として成り立ちません**——きっかけも
     試したことも空でよいが、「どれくらい飲みたかったか」が無いと、
     あとから読んでも何のことか分かりません。だから before だけが必須です。
     逆に言えば、**押すもの一つで記録が済む**ということでもあります。

     `after` / `outcome` が null なのは「まだ書いていない」で、0 や「無かった」
     ではありません（when-parse.js の「null と言っていないは別」と同じ）。
     一度に五つ書かせないための null です——飲みたくなった瞬間に
     「しばらく経った後の強さ」は、まだこの世に存在しないので。

     `scene` と `trigger` は**別の欄**です。認知行動療法の機能分析が、
     飲む前の状況を **外側（external antecedent ＝ いつ・どこ・誰と）** と
     **内側（internal antecedent ＝ 気持ち・考え・からだ）** に分けるのと
     同じ切り方です。一つの欄にまとめると「帰宅後」と「疲れた」が同じ列で
     競合して、**「帰宅後はどんな気分でも飲みたくなる」と「疲れていれば
     いつでも」が見分けられなくなります**。手の打ち方も別で、外側は
     段取りを変えて避けられ、内側は別の行動で乗り切るものです。

     `trigger` / `tried` / `scene` は**その人が書いた言葉**を持ちます。
     候補を出すかどうかは画面側の判断で、ここは受け取った語をそのまま
     しまうだけです。語彙は drinks の moodTags と分け合うので、すでに
     お酒を記録している人には、はじめから自分の札が出ます。 */
  function cleanUrge(u) {
    if (!u || typeof u !== "object") return null;
    const lv = (v) => {
      const n = num(v);
      if (n == null) return null;
      const r = Math.round(n);
      return r >= 1 && r <= 5 ? r : null;
    };
    const before = lv(u.before);
    if (before == null) return null;
    const words = (a) => [...new Set((Array.isArray(a) ? a : [])
      .map((t) => String(t || "").trim().slice(0, 24))
      .filter(Boolean))].slice(0, 12);
    const OUTCOMES = ["none", "wait", "drank"];
    return {
      id: u.id || uid("ur"),
      /* ローカルの日（todayKey）。`today()` は UTC なので、ここで混ぜると
         JST の夜9時の記録が翌日に付きます——飲みたくなるのはたいてい夜
         なので、この機能ではそのずれが毎日出ます。 */
      day: recDay(u.day),
      time: KN.util.isTime(u.time) ? u.time : null,
      before,
      /* どんなときか（外側）。持っていない古い記録は空で足すだけなので、
         入れ直しても既存のデータは何も動きません。 */
      scene: words(u.scene),
      trigger: words(u.trigger),
      tried: words(u.tried),
      /* 「その他」を選んだときの一言。札にはしません（候補は固定）。
         持っていない古い記録は空で足すだけです。 */
      triggerOther: String(u.triggerOther || "").trim().slice(0, 24),
      sceneOther: String(u.sceneOther || "").trim().slice(0, 24),
      after: lv(u.after),
      /* しばらく後の強さを感じた時刻。持っていない古い記録は null（まだ決めていない）で足すだけ。 */
      afterTime: KN.util.isTime(u.afterTime) ? u.afterTime : null,
      outcome: OUTCOMES.includes(u.outcome) ? u.outcome : null,
      memo: String(u.memo || "").trim().slice(0, 200),
      at: u.at || new Date().toISOString(),
      closedAt: u.closedAt || null,
    };
  }

  /** AIの推計。何も無ければ null（「まだ聞いていない」と「0だった」は別）。 */
  function cleanMealAI(a, keep) {
    if (!a || typeof a !== "object") return null;
    const raw = typeof a.raw === "string" ? a.raw.slice(0, 4000) : "";
    const out = {
      kcal: posNum(a.kcal), p: posNum(a.p), f: posNum(a.f), c: posNum(a.c),
      fiber: posNum(a.fiber), low: posNum(a.low), high: posNum(a.high),
      raw,
      at: a.at || new Date().toISOString(),
    };
    /* その日のエネルギー収支の評価・傾向分析など、外部AIが返した自由文。
       数とは別に持ちます——数は帯やグラフに使い、これは読みものとして
       そのまま出します。 */
    const analysis = typeof a.analysis === "string" ? a.analysis.trim().slice(0, 2000) : "";
    if (analysis) out.analysis = analysis;
    /* 区分ごとの合計。AIが「朝合計」まで書いてくれた日だけ入ります。
       食品ごとの区分が拾えなかった日でも、これがあれば帯を引けます。
       書かれていない区分は null のまま——0 にすると「食べなかった」に
       なってしまいます。 */
    const slots = {};
    let hasSlot = false;
    ["breakfast", "lunch", "dinner", "snack"].forEach((k) => {
      const v = posNum(a.slots ? a.slots[k] : null);
      slots[k] = v;
      if (v != null) hasSlot = true;
    });
    if (hasSlot) out.slots = slots;
    /* 窓口に推計を頼んだときの、その一回の料金の目安。貼り付けた推計と
       前からある記録は持ちません（欄ごと無し）。 */
    if (a.cost && typeof a.cost === "object") {
      const c = a.cost;
      const n = (v) => (v != null && v !== "" && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);
      const cost = { usd: n(c.usd), searches: n(c.searches) || 0,
        inputTokens: n(c.inputTokens), outputTokens: n(c.outputTokens),
        model: typeof c.model === "string" ? c.model.slice(0, 60) : "" };
      if (cost.usd != null || cost.inputTokens != null) out.cost = cost;
    }
    const anyNum = ["kcal", "p", "f", "c", "fiber", "low", "high"].some((k) => out[k] != null);
    if (!(anyNum || hasSlot || raw || analysis)) return null;
    if (keep) {
      if (out.slots && a.slots && typeof a.slots === "object") keepUnknown(a.slots, out.slots);
      if (out.cost) keepUnknown(a.cost, out.cost);
      keepUnknown(a, out, ["analysis", "slots", "cost"]);   // 読めない値は欄ごと落とすもの
    }
    return out;
  }

  /* keep：保存された記録を読むとき（reconcile）だけ、明細と AI の欄の知らない欄を残す（keepUnknown）。
     足す・直すときの明細は画面から来るので残さない。 */
  function cleanMeal(m, i, keep) {
    const items = (Array.isArray(m.items) ? m.items : [])
      .map((it) => (keep ? keepUnknown(it, cleanMealItem(it)) : cleanMealItem(it))).filter(Boolean);
    const ai = cleanMealAI(m.ai, keep);
    if (!items.length && !ai && !String(m.memo || "").trim()) return null;
    return {
      id: m.id || uid("m"),
      day: recDay(m.day),
      time: KN.util.isTime(m.time) ? m.time : null,
      slot: MEAL_SLOTS.includes(m.slot) ? m.slot : "snack",
      items,
      memo: typeof m.memo === "string" ? m.memo : "",
      /* AIに推してもらった結果。**返事の原文ごと**持ちます——数だけ残すと、
         あとで読み方を良くしたときに読み直せませんし、そもそもどんな聞き方に
         対する答えだったのかが分からなくなります。
         数のうち kcal/P/F/C は items にも一件だけ入れてあります（その日の
         合計や棒は items を数えているので、そこを作り替えずに済ませます）。 */
      ai,
      // 写真そのものは持ちません（localStorage に画像は入りません）。
      // 解析にかけたかどうかだけを覚えておきます。
      photoAnalyzed: m.photoAnalyzed === true,
      createdAt: m.createdAt || new Date().toISOString(),
      order: typeof m.order === "number" ? m.order : i,
    };
  }

  function cleanUserFood(f) {
    const name = String(f && f.name || "").trim();
    if (!name) return null;
    return {
      id: f.id || uid("uf"),
      name,
      kind: ["user", "product", "ai"].includes(f.kind) ? f.kind : "user",
      kcal: Math.max(0, num(f.kcal) || 0),
      p: Math.max(0, num(f.p) || 0),
      f: Math.max(0, num(f.f) || 0),
      c: Math.max(0, num(f.c) || 0),
      // 市販品はパッケージの表示が「1個あたり」のことも多いので、
      // 100g あたりか 1つあたりかを持ちます。
      per: f.per === "unit" ? "unit" : "100g",
      unitName: typeof f.unitName === "string" ? f.unitName : "個",
      unitGrams: posNum(f.unitGrams),
      barcode: typeof f.barcode === "string" ? f.barcode : null,
      // 表の値を直したものは、どれを直したのかを覚えておきます。
      basedOn: typeof f.basedOn === "string" ? f.basedOn : null,
      createdAt: f.createdAt || new Date().toISOString(),
    };
  }

  function cleanHealth(h) {
    if (!HEALTH_TYPES.includes(h && h.type)) return null;
    const value = num(h.value);
    if (value == null) return null;
    return {
      id: h.id || uid("h"),
      type: h.type,
      day: recDay(h.day),
      time: KN.util.isTime(h.time) ? h.time : null,
      value,
      unit: typeof h.unit === "string" ? h.unit : "",
      // ワークアウトの種目名など、その一件にだけ付く名前。
      label: typeof h.label === "string" ? h.label : "",
      /* ワークアウトの消費カロリー。その一本に付いている数なので、ここに
         持ちます——一日のアクティブエネルギーの列に流し込むと、同じ熱量が
         二度数えられるか、その日の合計を上書きするかのどちらかになります。 */
      kcal: (() => { const n = h.kcal == null || h.kcal === "" ? null : num(h.kcal); return n != null && n >= 0 ? Math.round(n) : null; })(),
      // 何が測ったのか（Apple Watch、iPhone、手入力）。取り込み元の申告です。
      source: typeof h.source === "string" ? h.source : "health",
      // ヘルスケア側の一意な印。重複を弾く唯一まともな手がかりなので、
      // 来ていれば必ず残します。
      externalId: typeof h.externalId === "string" ? h.externalId : null,
      importedAt: h.importedAt || null,
    };
  }

  function reconcileDiet(d) {
    const base = emptyDiet();
    const src = (d && typeof d === "object" && !Array.isArray(d)) ? d : {};
    /* 知らない欄は残す（keepUnknown。箱も一件も）。食事は明細と AI の欄まで（cleanMeal の keep）。
       物でない一件（null など）は落とす——前は体重・食事の一件が null だと読み込みごと投げた。 */
    const objs = (a) => (Array.isArray(a) ? a.filter((x) => x && typeof x === "object" && !Array.isArray(x)) : []);
    const list = (a, clean) => objs(a).map((x, i) => keepUnknown(x, clean(x, i))).filter(Boolean);
    const out = {
      ...src,
      weights: list(src.weights, cleanWeight),
      meals: objs(src.meals).map((m, i) => keepUnknown(m, cleanMeal(m, i, true))).filter(Boolean),
      foods: list(src.foods, cleanUserFood),
      health: list(src.health, cleanHealth),
      /* drinks・urges の無い前の記録は空で足すだけ（既存は動かない）。 */
      drinks: list(src.drinks, cleanDrink),
      urges: list(src.urges, cleanUrge),
      goal: { ...base.goal, ...(src.goal && typeof src.goal === "object" ? src.goal : {}) },
      sync: { ...base.sync, ...(src.sync && typeof src.sync === "object" ? src.sync : {}) },
    };
    out.goal.heightCm = posNum(out.goal.heightCm);
    out.goal.targetKg = posNum(out.goal.targetKg);
    out.goal.targetDay = dayStr(out.goal.targetDay);
    ["kcalTarget", "pTarget", "fTarget", "cTarget", "alcoholG",
     "stepsTarget", "burnTarget", "sleepTarget"].forEach((k) => { out.goal[k] = posNum(out.goal[k]); });
    ["avgWindowDays", "trendWindowDays"].forEach((k) => {
      const n = posNum(out.goal[k]);
      out.goal[k] = n == null ? null : Math.min(90, Math.round(n));
    });
    ["wearUnderG", "wearInnerG", "wearPajamaG", "wearPajamaSummerG"].forEach((k) => {
      const n = posNum(out.goal[k]);
      out.goal[k] = n == null ? null : Math.min(5000, Math.round(n));
    });
    return out;
  }

  /* ---------------- persistence ----------------

     **ここから下で使うものは、この行より上に置くこと。**

     `let state = load()` は module の評価の途中で走ります。つまり load() が
     触るものは、その時点で初期化済みでなければいけません。下に書いた
     const / let は「初期化前の参照」で落ち、しかも落ち方が静かです。

     この注意書きは二度書き直しました。一度目は所要時間の上限（const）で、
     人のデータを消しました。二度目は**その事故を塞ぐための退避先の鍵**を
     やはり下に置いて、今度は store ごと立ち上がらなくしました。
     関数宣言は巻き上がるので安全ですが、値は上に置くしかありません。 */

  // 読めなかった生の文字列の退避先。live のデータとは別の鍵にします。
  const RESCUE_KEY = KEY + "-rescue";
  let loadError = null;

  /* 書いた回数。writeLive のたびに一つ進め、localStorage の一本に一緒に
     書きます（`lsSeq`）。日記の写し（js/diary-idb.js）が、元と写しの
     どちらが新しいかを比べるための番号で、**state の欄ではありません**
     （読むときに外すので、画面にも書き出しにも控えにも乗りません）。
     loadInfo は、読んだときの番号と、元に何か入っていたか。 */
  let lsSeq = 0;
  let loadInfo = { seq: 0, hadData: false };

  /* 一度の保存で大きく減ったら、減る前の元を控えへ（writeLive の「大きく減る前」）。
     減った数が SHRINK_MIN 以上、かつ残りが前の SHRINK_KEEP 未満のとき。
     `bulk` は、利用者が選んだ置き換え（すべて削除・復元・サンプル・写しから戻す）の
     印——それぞれ自分の控えを取っているので、ここでは取らない。
     `lastTotal` は最後に書いた（読んだ）記録の数。`wroteLive` は元へ一度でも
     書けたか（「使っているうちに元が消えた」を見分けるため）。 */
  const SHRINK_MIN = 10;
  const SHRINK_KEEP = 0.7;
  let bulk = false;
  /* 丸ごと入れ替えた回数（復元・すべて削除・サンプル・写しから戻す）。3台の同期が「送る前に訊く」に使う（js/sync.js）。 */
  let replacedN = 0;
  let lastTotal = null;
  let wroteLive = false;
  /** 最後に元へ書けた時刻（打っているあいだの間隔。persist の typingWait）。load より上（TDZ）。 */
  let lastWriteAt = 0;
  /* 守4（二つの窓）：譲ったときに呼ぶもの（app.js が「ほかの窓が書いた」と同じ読み直しを渡す）・
     最後に控えへ入れた中身（同じものを二度入れない）・読み直したあとの一言の印（窓ごと＝sessionStorage）。 */
  let clashHook = null;
  let lastYield = null;
  let yieldP = null;   // その控えを取り終える約束（頁を読み直す前に待つ。閉じる瞬間に取りかけると届かない）
  const YIELD_KEY = KEY + "-yield";

  /* 写しの端末（docs/desk.md「段15」）。この端末だけの印 `kn-replica`（記録の外。控えで iPhone へ渡らない）。
     入っているあいだは記録（KEY）に書かない。データの欄は iPhone の控えの写し（js/replica.js が showReplica で渡す。
     来るまでは空）、設定だけこの端末のもの（印の settings に書く）。データを変える update は元へ戻す。 */
  const REPLICA_KEY = "kn-replica";
  const replica = readReplica();
  let replicaData = null;     // 写しのデータの欄（settings を除く）の字。update が比べる
  let replicaWrote = "";

  let migratedOnLoad = false;
  let state = load();
  if (replica) state = replicaStart(state);
  try { lastTotal = totalOf(state); } catch (_) { lastTotal = null; }
  const listeners = new Set();
  // update()/reload() のたびに上がる版数。ダイエットの日付索引（下の
  // dietIndex_）を、state が本当に動いたときだけ作り直すために使います。
  let version = 0;

  /* 保存してあるものが読めなかったとき。

     ここは**空のアプリで再開してはいけない**場所です。読めなかっただけで
     データは残っているのに、空で立ち上がってしまうと、次に何か触った瞬間の
     保存が本物を上書きします。読めなかったことが、消したことになる。

     実際にそれをやりました。reconcile の中で ReferenceError（初期化前の
     const 参照）が出て、この catch に静かに入り、空のアプリが立ち上がり、
     次の保存で人のデータが消えました。落ちた側のバグは直しましたが、
     **同じ形の事故がもう起きないように、ここを塞ぎます。**

     生の文字列を別の鍵へ退避し、保存そのものを止めます。書けないので、
     元の鍵に残っているものも無事です。 */
  function rescue(raw, err) {
    loadError = String((err && err.message) || err);
    console.error("state load failed — data left untouched", err);
    try {
      // 退避は一度だけ。二度目で、退避したものまで壊さないように。
      if (!localStorage.getItem(RESCUE_KEY)) localStorage.setItem(RESCUE_KEY, raw);
    } catch (_) { /* 書けなくても、元の鍵はそのままなので失われません */ }
  }

  function readReplica() {
    try {
      const v = JSON.parse(localStorage.getItem(REPLICA_KEY) || "null");
      return v && typeof v === "object" && v.on === true ? v : null;
    } catch (_) { return null; }
  }
  /* 写しの端末で開いたとき：データは空、設定は記録の設定に印の settings を重ねたもの。記録は読んだだけ。 */
  function replicaStart(own) {
    const s = reconcile({ settings: { ...(own.settings || {}), ...(replica.settings || {}) } });
    replicaData = dataText(s);
    return s;
  }
  function dataText(s) { return JSON.stringify({ ...s, settings: undefined }); }

  function load() {
    let rawV2 = null;
    try { rawV2 = localStorage.getItem(KEY); } catch (_) { /* 読めない端末 */ }
    return loadFrom(rawV2);
  }

  /* 元の文字列から state を作ります（load と、写しから戻す adoptRaw）。 */
  function loadFrom(rawV2) {
    lsSeq = 0;
    loadInfo = { seq: 0, hadData: !!rawV2 };
    if (rawV2) {
      try {
        const parsed = JSON.parse(rawV2);
        const seq = parsed && typeof parsed === "object" ? Number(parsed.lsSeq) : 0;
        if (seq > 0 && isFinite(seq)) { lsSeq = seq; loadInfo.seq = seq; }
        return reconcile(parsed);
      }
      catch (err) { rescue(rawV2, err); return emptyState(); }
    }
    try {
      const rawV1 = localStorage.getItem(LEGACY_KEY);
      if (rawV1) {
        migratedOnLoad = true;
        return migrateV1(JSON.parse(rawV1));
      }
    } catch (err) {
      console.warn("legacy state unreadable", err);
    }
    return emptyState();
  }

  /* 日のかぎ（YYYY-MM-DD）に揃えます。**時刻を持つ値はローカルの日に直す**
     ——先頭10文字で切ると UTC の日付になり、日本時間の0〜9時のものが前の日に
     付きます（today() と dayKey() の取り違え）。読めない値は ""。
     load の途中（reconcile）から呼ばれるので、巻き上がる function 宣言で。 */
  function toDayKey(v) {
    const str = String(v == null ? "" : v).trim();
    if (!str) return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const d = new Date(str);
    return isNaN(d.getTime()) ? "" : KN.util.dayKey(d);
  }

  /** Fill in anything a older/partial save is missing so the app never crashes. */
  function reconcile(s) {
    const base = emptyState();
    const out = { ...base, ...s };
    delete out.lsSeq;   // 書いた回数（上の lsSeq）。state の欄ではありません
    out.settings = { ...base.settings, ...(s.settings || {}) };
    /* 知らない基調色は、既定へ戻します。色を減らした・名前を変えたときに、
       選んだ覚えのない色で画面が出てこないように。 */
    out.settings.accent = cleanAccent(out.settings.accent);
    out.settings.digestPos = out.settings.digestPos === "top" ? "top" : "bottom";
    out.settings.showSeason = out.settings.showSeason !== false;
    out.settings.reviewSekki = out.settings.reviewSekki === true;
    for (const k of ["showLow", "showUpcoming", "noteRoad"]) out.settings[k] = out.settings[k] === true;
    out.settings.glance = out.settings.glance === true;
    out.settings.glanceWork = out.settings.glanceWork !== false;
    out.settings.inboxPost = out.settings.inboxPost === true;
    out.settings.v2 = out.settings.v2 === true;
    out.settings.railFolded = out.settings.railFolded === true;   // 左の列を畳む（広い幅。docs/desk.md）
    /* 品ごとに直した税の率（taxRate が 8 と 10 だけ読む）。知らない欄は落とさない（tests/unknown-keep.js）。
       taxRates は 11月12日の一版だけの名前（消さずに引き継ぐ）。 */
    { const t = out.settings.taxPct || out.settings.taxRates;
      out.settings.taxPct = t && typeof t === "object" && !Array.isArray(t) ? t : {}; }
    /* 写しの端末の受け箱から取りこんだ依頼の id と時刻（js/desk-inbox.js。二度当てない）。持つ記録だけ。 */
    if (s.inboxSeen != null) {
      const seen = {};
      const v = s.inboxSeen;
      if (v && typeof v === "object" && !Array.isArray(v)) Object.keys(v).forEach((k) => { const n = Number(v[k]); if (Number.isFinite(n)) seen[k] = n; });
      out.inboxSeen = seen;
    }
    { const cd = out.settings.captureDest;
      out.settings.captureDest = (cd && typeof cd === "object" && !Array.isArray(cd)) ? cd : {}; }
    /* 文字の大きさも、知らない値は既定（いままでと同じ大きさ）へ。 */
    if (!["std", "l", "xl", "auto"].includes(out.settings.textSize)) out.settings.textSize = "std";
    if (!["gothic", "maru", "mincho"].includes(out.settings.font)) out.settings.font = "gothic";
    if (!ATTIRES.includes(out.settings.attire)) out.settings.attire = "now";
    if (out.settings.headFont !== "same") out.settings.headFont = "mincho";
    if (!PAPERS.some((p) => p.id === out.settings.paper)) out.settings.paper = "kinari";
    if (!ACCENTS.some((a) => a.id === out.settings.ink)) out.settings.ink = "day";
    if (!PAPERS.some((p) => p.id === out.settings.leaf)) out.settings.leaf = "white";
    /* 並びの中の物でない一件（null・字・数）は落とす（やることと同じ。2026年11月26日、利用者が選んだ）。前は一つでも
       混ざると下の c.order・p.prices で投げ、読めない記録として保存を止めていた。中身のある一件は動かさない。 */
    const objs = (a) => (Array.isArray(a) ? a.filter((x) => x && typeof x === "object" && !Array.isArray(x)) : []);
    const cats = objs(s.categories);
    out.categories = cats.length ? cats : base.categories;
    out.stores   = objs(s.stores);
    out.products = objs(s.products);
    out.items    = objs(s.items);
    /* いつもの組（R11）。鍵が無い保存（この機能より前）は空。名前の無いもの・
       形の崩れたものは落とし、品物の id は重ねない。消えた品物を指す id は
       ここでは消しません（使うときに見ないだけ）——復元で品物が戻れば、また
       つながるように。 */
    out.sets = Array.isArray(s.sets)
      ? s.sets.filter((g) => g && typeof g === "object" && g.id && typeof g.name === "string" && g.name.trim())
        .map((g) => keepUnknown(g, {
          id: String(g.id),
          name: g.name.trim(),
          productIds: Array.isArray(g.productIds)
            ? [...new Set(g.productIds.filter((x) => typeof x === "string" && x))]
            : [],
          createdAt: typeof g.createdAt === "string" ? g.createdAt : null,
        }))
      : [];
    out.todos    = Array.isArray(s.todos)    ? s.todos    : [];
    out.asks     = cleanAsks(s.asks, true);
    out.learned  =(s.learned && typeof s.learned === "object" && !Array.isArray(s.learned)) ? s.learned : {};
    out.iconOverrides = (s.iconOverrides && typeof s.iconOverrides === "object" && !Array.isArray(s.iconOverrides)) ? s.iconOverrides : {};
    out.iconReports = Array.isArray(s.iconReports)
      ? s.iconReports.filter((r) => r && r.id && r.text).map((r) => keepUnknown(r, cleanIconReport(r)))
      : [];

    /* daily。この機能より前に保存された人には、空の箱を渡します。 */
    const arc = (s.archive && typeof s.archive === "object" && !Array.isArray(s.archive)) ? s.archive : {};
    out.archive = {
      ...arc,   // 知らない欄は残す（keepUnknown と同じ）
      entries: Array.isArray(arc.entries) ? arc.entries : [],
      days:    Array.isArray(arc.days)    ? arc.days    : [],
      /* 出さない日（R9）。「あの日」「同じ日の年々」に出さない日付の並び。
         鍵が無い保存（この機能より前）は空——どの日も今までどおり出ます。
         印は日の行（days）に持たせません：空にした行は行ごと消えるので、
         一緒に印まで消えます。 */
      quiet: Array.isArray(arc.quiet)
        ? [...new Set(arc.quiet.map((d) => toDayKey(d)).filter(Boolean))].sort()
        : [],
    };
    /* 書いた時刻・直した時刻。並び順がこれで決まるので、持っていないものが
       混ざると先頭に来たり最後に沈んだりします。日付しか無いものには、その日を
       充てておきます（嘘の時刻を作るより、粗いほうがまだ読めます）。

       **日付そのものが無い・読めないとき**は、まず記録自身の作成時刻の日から
       取ります。前はいきなり今日で埋めていたので、読み込んだ日へ黙って
       引っ越し、次の保存でそのまま固まっていました。今日で埋めるのは、何の
       手がかりも無いときだけ——どの日にも出ない記録になるよりは、まだ
       見つけて直せるので。 */
    out.archive.entries = out.archive.entries.filter((e) => e && e.id && e.type);
    out.archive.entries.forEach((e) => {
      e.date = toDayKey(e.date) || toDayKey(e.createdAt) || todayKey();
      if (!e.createdAt) e.createdAt = e.date;
      if (!e.updatedAt) e.updatedAt = e.createdAt;
      if (!Array.isArray(e.tags)) e.tags = [];
      if (!ARCHIVE_TYPES.some((t) => t.id === e.type)) e.type = "done";
      // この機能より前に保存された記録には、無かった項目を補います。
      if (typeof e.favorite !== "boolean") e.favorite = false;
      if (e.kind !== "book" && e.kind !== "paper") e.kind = e.type === "reading" ? "book" : null;
      if (e.author != null && typeof e.author !== "string") e.author = null;
      if (typeof e.pageFrom !== "number" || !isFinite(e.pageFrom)) e.pageFrom = null;
      if (typeof e.pageTo !== "number" || !isFinite(e.pageTo)) e.pageTo = null;
      /* 3.0 の受け皿（T0）。無い欄は足さず（読むときは null）、崩れた値だけ null に。 */
      if ("minutes" in e) e.minutes = cleanMinutes(e.minutes);
      if ("at" in e && !KN.util.isTime(e.at)) e.at = null;
      if ("todo" in e && !(typeof e.todo === "string" && e.todo)) e.todo = null;
      if ("note" in e && !(typeof e.note === "string" && e.note)) e.note = null;
      /* 生まれた元のノート（段6の橋。docs/bridge-design.md）。note と同じ形。 */
      if ("fromNote" in e && !(typeof e.fromNote === "string" && e.fromNote)) e.fromNote = null;
    });
    out.archive.days = out.archive.days.filter((d) => d && d.date);
    out.archive.days.forEach((d) => {
      /* 中身のある日だけ、持っていない時刻を日付で埋めます。空の行は
         「日が変わったので用意しただけ」の今日なので、null のまま——
         画面では「-」と出ます。ここで埋めると、書いてもいない日に
         作成時刻が付きます。 */
      /* 本文を外した印（memoOut）は、本文が空のときだけ意味を持ちます。
         本文があれば、ふつうの行です（docs/storage.md の「段2の案」）。 */
      if (d.memoOut !== true || d.memo) delete d.memoOut;
      const written = !!(String(d.memo || "").trim() || d.wake || d.sleep || memoOut(d));
      if (written) {
        if (!d.updatedAt) d.updatedAt = d.date;
        if (!d.createdAt) d.createdAt = d.updatedAt;
      }
      /* この機能より前に書かれた時刻は、ぜんぶ人が打ったものです——
         取り込みに上書きさせないよう manual としておきます。 */
      if (d.wakeSource !== "health" && d.wakeSource !== "manual") d.wakeSource = "manual";
      if (d.sleepSource !== "health" && d.sleepSource !== "manual") d.sleepSource = "manual";
      delete d.timeSource;   // 起床・就寝で兼ねていた古い印
      if (d.sleepStages && typeof d.sleepStages !== "object") delete d.sleepStages;
    });
    // Each entry keeps the name as it was typed as well as the folded key it is
    // matched on, so 設定 can show 「コンソメ」 rather than 「こんそめ」.
    Object.keys(out.learned).forEach((k) => {
      const v = out.learned[k];
      if (typeof v === "string") out.learned[k] = { category: v, label: k };
      else if (!v || !v.category) delete out.learned[k];
    });

    out.categories.forEach((c, i) => {
      if (typeof c.order !== "number") c.order = i;
      // Lists saved before categories had colours, and any the user made by
      // hand, get one off the palette rather than none.
      if (!c.color) c.color = CATEGORY_COLORS[i % CATEGORY_COLORS.length];
    });
    out.products.forEach((p) => {
      p.prices = objs(p.prices);
      /* 手で並べた順。触っていないカテゴリの商品は null のままで、
         そこは五十音のままです（並べた覚えのない棚が勝手に並び替わって
         いるほうが、よほど分からない）。 */
      if (typeof p.order !== "number" || !isFinite(p.order)) p.order = null;
      if (!p.categoryId || !out.categories.some((c) => c.id === p.categoryId)) {
        p.categoryId = OTHER_CATEGORY;
      }
    });
    // Drop items whose product vanished.
    out.items = out.items.filter((i) => out.products.some((p) => p.id === i.productId));
    // Lists saved before favourites existed carry no flag; absent means off.
    out.items.forEach((i) => { i.fav = i.fav === true; });

    /* Todos, filled in rather than trusted: this list is also what an imported
       backup lands in, and a half-written todo would take the screen down. A
       due date is either a 「YYYY-MM-DD」 day or nothing at all — anything
       else (an old ISO timestamp, a typo) is dropped rather than shown as
       「Invalid Date」. */
    /* 知らない欄は元の一件から残す（keepUnknown）。下の …Field が読めない値を欄ごと落とす欄は、足し戻さない。 */
    out.todos = out.todos.filter((t) => t && typeof t === "object").map((t, i) => keepUnknown(t, {
      id: t.id || uid("t"),
      title: String(t.title || "").trim(),
      due: /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : null,
      /* 期限。**`due` とは別のことです。**

         `due` は「その日の時間割に居る」——いつ**やる**か。`deadline` は
         いつ**まで**か。長期タスク（`due` を持たないもの）は、やる日を
         まだ決めていないだけで、締め切りはあることがあります
         （「今月中に免許の更新」）。同じ欄で兼ねると、締め切りを書いた
         とたんにその日の時間割へ入ってしまいます。

         持っていない記録は null に落ちるので、古い保存もそのまま読めます。 */
      deadline: /^\d{4}-\d{2}-\d{2}$/.test(t.deadline) ? t.deadline : null,
      repeat: cleanRepeat(t.repeat),
      // 毎週 on named days, and 毎月 on a 「第2火曜」 rather than a date.
      repeatDays: cleanDays(t.repeatDays),
      repeatNth: cleanNth(t.repeatNth),
      /* 「済ませてから◯日」の◯（R6）。repeat が "after" のときだけ持ちます。
         持っていない古い記録は null に落ちるだけで、読み方は変わりません。 */
      repeatEvery: t.repeat === "after" ? cleanEvery(t.repeatEvery) : null,
      // 毎朝 / 毎晩、または時刻そのもの。どちらか一方だけを持ちます——両方ある
      // と食い違えるので。日のなかの並びは todoPart() が時刻から読みます。
      part: cleanPart(t.part),
      time: KN.util.isTime(t.time) ? t.time : null,
      /* かかる時間（分）。持たないものは null のままです——**0 ではなく**。
         0 と書くと「一瞬で終わる用事」になってしまいますが、実際には
         「まだ決めていない」がほとんどなので。時間軸はこれを読んで
         その用事の帯の長さを決め、持たないものには既定の長さを当てます。 */
      minutes: cleanMinutes(t.minutes),
      /* 出る時刻（段7・2026年9月29日）。時刻の何分前に出るか（15・30・60）。
         持っていない古い記録は null——「前の時間なし」。移し替えは要りません。 */
      lead: cleanLead(t.lead),
      /* 前の日から運んだ印（段3）。
         ここに無かったので、同じ日に二回目に開くと印が落ち、「前の日から運んだ
         もの」が黙って消えていました。持っていない記録には欄を足しません。 */
      ...carriedField(t.carried),
      /* 3.0 の受け皿（docs/roadmap-3.0.md の T0）。書く画面より先に、読んで残すだけ。
         ここに無い欄は保存のたびに消えるので。どれも持っていない記録は既定に落ちます。 */
      ...actField(t.act, true),
      ...planField({ ...t, repeat: cleanRepeat(t.repeat) }),
      ...googleField(t),
      ...linkField(t.social, true),
      shelf: /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? null : cleanShelf(t.shelf),   // 日のあるものは待つ・いつかに居ない
      waitFor: cleanWaitFor(t.waitFor),
      review: /^\d{4}-\d{2}-\d{2}$/.test(t.review) ? t.review : null,
      slips: cleanSlips(t.slips),
      editedAt: cleanIso(t.editedAt),
      // 「YYYY-MM-DD HH:MM」 of the occurrence already announced, if any.
      notifiedFor: typeof t.notifiedFor === "string" ? t.notifiedFor : null,
      memo: typeof t.memo === "string" ? t.memo : "",
      flagged: t.flagged === true,
      done: t.done === true,
      doneAt: t.doneAt || null,
      archived: t.archived === true,
      archivedAt: t.archivedAt || null,
      /* 繰り返すものを済ませたときに残す「やった記録」。

         繰り返しは、済ませると次の日へ移ります。そのぶん**その日に
         やったこと自体が画面から消えて**いました。朝のルーティンや育児の
         ように毎日やるものほど、やった跡が残らないことになります。

         なので、済ませた日に一件だけ写しを置きます。写しは繰り返しません
         （もう終わったその日ぶんなので）。棚（アーカイブ）には入れません
         ——あそこは「やらずに片づけたもの」の置き場で、性格が違います。 */
      trace: t.trace === true,
      /* 「買い物へ行く」の一件。★を付けた買うものを、その日の予定に
         一件として置いたものです。中身（何を買うか）は買うもの側が持ち
         つづけるので、ここは**行くという用事**だけを持ちます。 */
      shop: t.shop === true,
      /* 中の段取り。「朝のしたく」のような一件は、それ自体がいくつかの
         手順です。手順を別々の用事に割ると一日が細切れに見え、一件に
         まとめると何が残っているか分かりません。中に持たせます。

         繰り返しと合わせると、そのままルーティンになります——毎朝の一件が、
         中に同じ手順を持って毎日戻ってくる。だから「ルーティン」という
         別の種類は作りません。同じものに名前を二つ付けることになるので。 */
      subs: cleanSubs(t.subs, t.subs),
      /* 手順の、今日と翌日以降を分ける薄い上書き。持っていない古い記録は
         {} に落ちるので、これまでどおり読めます（新しく増えた欄なので、
         reconcile の既定値フォールバックで足りています——データの
         移り替えは要りません）。 */
      subState: cleanSubState(t.subState),
      /* 「この回だけ」直したとき、くり返しの側が立たなくなる日。持っていない古い記録は []。 */
      skipDays: cleanSkipDays(t.skipDays),
      /* 長押しで「できなかった」として終わらせた印（−）。done と一緒に立つ。持たない古い記録は false。 */
      skipped: !!t.skipped,
      /* 自分で選んだ絵。決めていなければ null——その場合は題から絵を
         推す（KN.productIcons.find）のを、時間割の側がやります。買うもの
         の商品アイコンと同じ選び方で、「迷ったときは丸のまま」ではなく、
         中身にいちばん近い絵を積極的に選ぶという方針もそちらと揃えます。 */
      icon: cleanIcon(t.icon),
      createdAt: t.createdAt || today(),
      order: typeof t.order === "number" ? t.order : i,
    }, ["carried", "act", "kind", "side", "endDay", "repeatWeeks", "weekMark", "gid", "gbatch", "social"]))
      .filter((t) => t.title).map(fixBookend);
    /* 元から外した過去のやることの id（印。R26 の段2・js/todo-past.js）。棚から戻るまで持ち越す。
       いま記録にある id は落とす（戻った・前の版が書き戻した）。無ければ欄ごと持たない。 */
    {
      const have = new Set(out.todos.map((t) => t.id));
      const marks = Array.isArray(s.todoOut)
        ? [...new Set(s.todoOut.filter((id) => typeof id === "string" && id && !have.has(id)))] : [];
      if (marks.length) out.todoOut = marks;
      else delete out.todoOut;
    }

    out.diet = reconcileDiet(s.diet);
    /* 元から外したからだの過去の印（保2・js/diet-past.js）。`"meals:<id>"` の形。やることの todoOut と同じく、
       棚から戻るまで持ち越し、いま記録にある行・知らない種類は落とす。無ければ欄ごと持たない。 */
    {
      const kinds = dietPastKinds();
      const have = new Set();
      kinds.forEach((k) => out.diet[k].forEach((r) => have.add(`${k}:${r.id}`)));
      const marks = Array.isArray(s.dietOut)
        ? [...new Set(s.dietOut.filter((m) => typeof m === "string" && kinds.includes(m.split(":")[0])
          && m.length > m.indexOf(":") + 1 && !have.has(m)))] : [];
      if (marks.length) out.dietOut = marks;
      else delete out.dietOut;
    }
    /* 前の名前 `living` の記録は、`social` が無いときだけ中身を写す。`living` は消さない（古い版が読んでも壊れない。
       `{ ...base, ...s }` が知らない欄として残す）。 */
    out.social = reconcileSocial((s.social && typeof s.social === "object" && !Array.isArray(s.social)) ? s.social : s.living);

    out.schema = SCHEMA;
    return out;
  }

  /* 朝・午後・夜のほかに、日の両端に立つ二つ。「毎朝」と「毎晩」は、その日の
     どこかではなく、その日の *はじめ* と *おわり* — 起きてすること、寝る前に
     すること。だから同じ日のほかの用事は、この二つに挟まれて並びます。

     「毎」と名乗る以上くり返しなので、選べば毎日になります。そこを別々の欄に
     しておくと「毎朝だが一度きり」が作れてしまい、それは言葉と食い違います。 */
  /* Function declarations, not consts: reconcile() runs while this module is
     still being evaluated (`let state = load()` below the definitions), so a
     `const` down here would still be in its dead zone and every load would
     throw — quietly, into load()'s catch, and come back as an empty app. */
  function isBookendPart(p) { return p === "dawn" || p === "dusk"; }

  /* Only the two ends are stored any more. 朝・午後・夜 were a way of saying
     roughly when in the day something belonged, and a written clock time says
     it better; anything saved under the old names is dropped on load, because
     nothing shows it and nothing can set it. A *time* still reads as one of
     them for sorting (todoPart below) — that is arithmetic, not a stored
     choice. */
  function cleanPart(v) { return isBookendPart(v) ? v : null; }

  /* かかる時間（分）。5分から12時間まで。

     上を12時間で止めるのは、それより長いものは「用事」ではなく
     「その日の全部」だからです。一日を組み立てるための数なので、
     一日を食べ尽くす数は受け取りません。5分刻みに丸めるのは、
     人が見積もるときの粒がそれより細かくならないためです。

     **数は関数の中に置きます**（reconcile() が module の評価中に呼ぶ。外の const は TDZ で落ち、
     load() の catch に入って空のアプリになる——実際にデータを消した）。 */
  /* 出る時刻の「前に◯分」。5分きざみ・3時間まで。**function 宣言**（load の
     途中の reconcile から呼ばれるので。const だと TDZ で落ちる）。 */
  function cleanLead(v) {
    const n = Number(v);
    if (!isFinite(n) || n <= 0) return null;
    return Math.min(180, Math.max(5, Math.round(n / 5) * 5));
  }

  /* 運んだ印 `carried: { on: 日, time: 時刻|null }`。日の読めないものは印ごと
     落とし（無ければ「運んでいない」）、時刻だけ崩れていれば null に。 */
  /* 知らない欄を残す（docs/storage.md「知らない欄」）。正した一件 out に、元の src にあって out に無い欄を
     足し戻す。drop は知っていてわざと消す欄（読めない値は欄ごと落とすもの）。新しい版の欄を、古い版が
     開いて保存しても落とさないため。**元が保存された記録のときだけ**使う（画面から来た物の余計な欄は残さない）。
     load の道から呼ぶので function 宣言。 */
  function keepUnknown(src, out, drop) {
    if (!src || typeof src !== "object" || Array.isArray(src) || !out || typeof out !== "object") return out;
    for (const k of Object.keys(src)) {
      if (!(k in out) && !(drop && drop.includes(k))) out[k] = src[k];
    }
    return out;
  }

  function carriedField(c) {
    if (!c || typeof c !== "object" || !/^\d{4}-\d{2}-\d{2}$/.test(c.on)) return {};
    return { carried: keepUnknown(c, { on: c.on, time: KN.util.isTime(c.time) ? c.time : null }) };
  }

  /* 3.0 の受け皿（T0）。**function 宣言**で、数も中に置きます（上の TDZ）。 */
  /* 活動 `act: { type, entry, note }`。種類の読めないものは欄ごと落とします。 */
  function actField(a, keep) {
    const TYPES = ["reading", "study", "seed", "done", "change"];
    if (!a || typeof a !== "object" || !TYPES.includes(a.type)) return {};
    const id = (v) => (typeof v === "string" && v ? v : null);
    const act = { type: a.type, entry: id(a.entry), note: id(a.note) };
    return { act: keep ? keepUnknown(a, act) : act };
  }
  /* 仕事の予定とやること（docs/todo-items.md「仕事の予定とやること」の足す欄）。**既定の値は持たせず、
     持っているものだけ返します**——欠けた記録に null を足すと、開いただけで全件の形が変わる（既存の記録は
     書き換えない）。kind "event"＝予定（無ければやること）／side "work"＝仕事（無ければくらし）／
     endDay＝何日にもまたがる予定の終わりの日（due より後だけ）／repeatWeeks＝毎週の「◯週ごと」（2〜52）／
     weekMark＝今週の印（印を付けた週のどこかの日。週が変われば読むときに外れる：`inWeek`）。 */
  function planField(t) {
    const out = {};
    const DAY = /^\d{4}-\d{2}-\d{2}$/;
    if (t.kind === "event") out.kind = "event";
    if (t.side === "work") out.side = "work";
    if (DAY.test(t.endDay) && DAY.test(t.due) && t.endDay > t.due) out.endDay = t.endDay;
    const w = Number(t.repeatWeeks);
    if (t.repeat === "weekly" && Number.isInteger(w) && w >= 2 && w <= 52) out.repeatWeeks = w;
    if (DAY.test(t.weekMark)) out.weekMark = t.weekMark;
    return out;
  }
  /* Google から取り込んだ印。持つものだけ返す（planField と同じ）。function 宣言。 */
  function googleField(t) {
    const out = {};
    if (typeof t.gid === "string" && t.gid) out.gid = t.gid.slice(0, 300);
    if (typeof t.gbatch === "string" && t.gbatch) out.gbatch = t.gbatch;
    return out;
  }
  /* social に切り替えた用事の結び `social: { personIds, householdId, about, of }`（docs/social/data.md「切り替えた用事」）。
     持つものだけ返す（相手なしは空の {}）。about は準備と同じ鍵「カード|対象」、of は「日時を決める」で入れた元（発生の鍵か「鍵#準備の id」。束は改行でつなぐ）。
     読めないものは欄ごと落とす。function 宣言。 */
  function linkField(v, keep) {
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out = {}, ids = [...new Set((Array.isArray(v.personIds) ? v.personIds : []).filter((x) => typeof x === "string" && x))];
    if (ids.length) out.personIds = ids;
    if (typeof v.householdId === "string" && v.householdId) out.householdId = v.householdId;
    if (typeof v.about === "string" && v.about) out.about = v.about;
    if (typeof v.of === "string" && v.of) out.of = v.of;
    return { social: keep ? keepUnknown(v, out, ["personIds", "householdId", "about", "of"]) : out };
  }
  /* 別の一件へ写すときの結び（複製・前に書いた題）：元（of）は連れていかない——写しを済ませて、元の行事まで済にしないため。function 宣言。 */
  function linkTwin(v) {
    if (!v) return null;
    const out = JSON.parse(JSON.stringify(v));
    delete out.of;
    return out;
  }
  function cleanShelf(v) { return v === "wait" || v === "someday" ? v : null; }
  function cleanWaitFor(v) {
    if (typeof v !== "string") return null;
    const s = Array.from(v.trim()).slice(0, 30).join("");
    return s || null;
  }
  function cleanIso(v) {
    return typeof v === "string" && v && isFinite(Date.parse(v)) ? v : null;
  }
  /* 置き直しの控えを一つ書く（3.0 の B2。記録の中で書き換える。function 宣言）。くり返しには書かない。 */
  function pushSlip(t, how, from, time) {
    const on = KN.util.todayKey();
    t.slips = cleanSlips((Array.isArray(t.slips) ? t.slips : []).concat({ on, from: from || null, time: time || null, how }));
  }
  /* 置き直しの控え。新しい20件まで（後ろほど新しい）。日の読めないものは捨てます。 */
  function cleanSlips(v) {
    const MAX = 20, HOW = ["carry", "passed", "hand"];
    const day = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
    if (!Array.isArray(v)) return [];
    return v.filter((x) => x && typeof x === "object" && day(x.on) && HOW.includes(x.how))
      .map((x) => keepUnknown(x, { on: x.on, from: day(x.from), time: KN.util.isTime(x.time) ? x.time : null, how: x.how }))
      .slice(-MAX);
  }

  function cleanMinutes(v) {
    const MIN = 5, MAX = 720;
    const n = Number(v);
    if (!isFinite(n) || n <= 0) return null;
    return Math.min(MAX, Math.max(MIN, Math.round(n / 5) * 5));
  }

  /* 中の段取りを整えます。**function 宣言**であることが大事です
     ——読み込みは load() がこの下より前で走るので、const にすると
     読めない箱になり、読み込みごと落ちます（一度やりました）。
     数え上げの上限は、中に置いてあります。 */
  /* was：保存されている手順の並び。同じ id の手順から知らない欄を引き継ぐ（画面から来た欄は残さない）。 */
  function cleanSubs(v, was) {
    const MAX = 50;
    if (!Array.isArray(v)) return [];
    const prev = new Map((Array.isArray(was) ? was : []).filter((s) => s && s.id).map((s) => [s.id, s]));
    return v.map((s, i) => keepUnknown(s && s.id ? prev.get(s.id) : null, {
      id: (s && s.id) || ("s" + i + "-" + Math.random().toString(36).slice(2, 8)),
      title: String((s && s.title) || "").trim(),
      done: !!(s && s.done),
      // 「できなかった」。完了とは別の状態——同時には立ちません（下のtoggleが守ります）。
      skipped: !!(s && s.skipped),
    })).filter((s) => s.title).slice(0, MAX);
  }

  /** 繰り返す用事の手順を、今日と翌日以降で別物として扱うための、
      日ごとの薄い上書き。{ "YYYY-MM-DD": { subId: "done"|"skipped" } }。
      古いものは黙って落とします（直近60日ぶんだけ持てば十分——それより
      前の分は、済ませたときの「やった記録」（trace）のほうにもう写しが
      残っています）。 */
  function cleanSkipDays(v) {
    if (!Array.isArray(v)) return [];
    return v.filter((d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().slice(-60);
  }

  function cleanSubState(v) {
    if (!v || typeof v !== "object") return {};
    const out = {};
    Object.keys(v).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort().slice(-60)
      .forEach((day) => {
        const row = v[day];
        if (!row || typeof row !== "object") return;
        const clean = {};
        Object.keys(row).forEach((subId) => {
          if (row[subId] === "done" || row[subId] === "skipped") clean[subId] = row[subId];
        });
        if (Object.keys(clean).length) out[day] = clean;
      });
    return out;
  }

  /* **function 宣言**であることが大事です（cleanMinutes/cleanSubs と
     同じ理由——load() はこの下より前で走るので、const だと読めない箱に
     なります）。存在しない絵の鍵が紛れ込んでいたら、null に戻します
     （手描きの絵の数が減った・キーが変わった、といった将来の変更で
     用事が壊れて見えないように）。 */
  function cleanIcon(key) {
    if (!key) return null;
    /* 絵は二冊あります——品物（product-icons）と、こと（icons-todo）。
       **両方に聞くこと**。片方だけ見ていると、やることで選んだ「こと」の絵が
       次に開いたとき黙って消えます。 */
    const P = KN.productIcons, T = KN.iconsTodo;
    /* どちらも読めていないなら、判定せずに**そのまま残します**。読み込みに
       失敗した日に、利用者が選んだ絵をこちらが消してしまわないように。 */
    if (!P && !T) return String(key);
    if (P && P.byKey(key)) return String(key);
    if (T && T.byKey(key)) return String(key);
    return null;
  }

  /**
   * 毎朝／毎晩は、言葉のとおり「毎日・ある日から」です。
   *
   * かつては時刻も落としていました（「朝」と「7:30」は同じ問いへの二つの
   * 答えだから）。いまは残します——**並び順と、報せる時刻は別のこと**だと
   * 分かったためです。毎朝は一日のいちばん上に居てほしい、でもバッジは
   * 7時に出てほしい。前者は part が、後者は time が決めます。
   * 並び順で time に負けないことは、下の todoPart() が受け持ちます。
   */
  function fixBookend(t) {
    if (!isBookendPart(t.part)) return t;
    t.repeat = "daily";
    t.repeatDays = [];
    t.repeatNth = null;
    if (!t.due) t.due = KN.util.todayKey();
    return t;
  }

  /**
   * くり返しの種類。暦どおりの三つ（毎日・毎週・毎月）と、R6 の
   * 「済ませてから◯日」（"after"）。知らない字は「くり返さない」に落とします。
   *
   * **function 宣言にしてあること。** reconcile() が load() の道から呼ぶので、
   * 種類の表を const で下に置くと TDZ で落ちます（CLAUDE.md の約束事）。
   */
  function cleanRepeat(v) {
    return v === "daily" || v === "weekly" || v === "monthly" || v === "yearly" || v === "after" ? v : null;
  }

  /** 「済ませてから◯日」の◯。1〜365 の整数、それ以外は既定の 7。 */
  function cleanEvery(v) {
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= 365 ? n : 7;
  }

  /** 0..6, no repeats, in week order — anything else is not a set of days. */
  function cleanDays(v) {
    if (!Array.isArray(v)) return [];
    const out = [...new Set(v.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))];
    return out.sort((a, b) => a - b);
  }

  /** 「第◯◯曜日」: nth is 1..5 or -1 for 最終. */
  function cleanNth(v) {
    if (!v || typeof v !== "object") return null;
    const nth = Number(v.nth), weekday = Number(v.weekday);
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) return null;
    if (!(nth === -1 || (Number.isInteger(nth) && nth >= 1 && nth <= 5))) return null;
    return { nth, weekday };
  }

  /** v1 stored store names inline on each price; lift them into real store records. */
  function migrateV1(old) {
    const s = emptyState();
    const storeByName = new Map();
    const catByName = new Map(s.categories.map((c) => [c.name, c.id]));

    function storeIdFor(name) {
      const key = String(name).trim();
      if (!key) return null;
      if (storeByName.has(key)) return storeByName.get(key);
      const rec = {
        id: uid("s"),
        name: key,
        color: STORE_COLORS[storeByName.size % STORE_COLORS.length],
        order: storeByName.size,
      };
      s.stores.push(rec);
      storeByName.set(key, rec.id);
      return rec.id;
    }

    function categoryIdFor(name) {
      const key = String(name || "").trim();
      if (!key) return OTHER_CATEGORY;
      if (catByName.has(key)) return catByName.get(key);
      const rec = { id: uid("c"), name: key, emoji: "🏷️", order: s.categories.length };
      s.categories.push(rec);
      catByName.set(key, rec.id);
      return rec.id;
    }

    (old.products || []).forEach((p) => {
      s.products.push({
        id: p.id || uid("p"),
        name: p.name,
        categoryId: categoryIdFor(p.category),
        amount: null,
        unit: "",
        note: "",
        prices: (p.prices || []).map((pr) => ({
          id: pr.id || uid("pr"),
          storeId: storeIdFor(pr.store),
          price: Number(pr.price) || 0,
          amount: null,
          date: pr.date || today(),
        })).filter((pr) => pr.storeId),
      });
    });

    (old.listItems || []).forEach((i) => {
      if (!s.products.some((p) => p.id === i.productId)) return;
      s.items.push({
        id: i.id || uid("i"),
        productId: i.productId,
        qty: Number(i.qty) || 1,
        memo: i.memo || "",
        checked: !!i.checked,
        addedAt: i.addedAt || today(),
      });
    });

    return s;
  }

  /* 保存できなかった状態を覚えておきます。編集は画面には反映されますが、
     ディスクには書けていません——120msごとに黙って失敗し続けると
     トーストだけが鳴り続けるので、**状態が変わったとき**（失敗し始めた・
     戻った）だけ知らせます。設定画面はこれを見て、直っていないあいだ
     ずっと出る行を表示できます（一度きりのトーストは読み飛ばされるので）。 */
  let saveError = null;

  /* live を書きます。**容量で落ちたら、自動の控えに退いてもらってから**
     もう一度書きます（backup.js の makeRoom）。控えは本体を守るための
     ものなので、控えのせいで本体が書けないのは逆さまです——前はこの順番を
     控えの側（backup.js の write）しか守っていませんでした。 */
  function writeLive() {
    /* 読めなかった日は、書きません（persist と同じ理由）。flushPending は
       前これを見ずに書いていたので、隠れる直前の一拍だけは、空の state で
       本物を上書きできました。ここで塞げば、どの道から来ても同じです。 */
    if (loadError) return;
    if (replica) { writeReplica(); return; }
    let prev = null;
    try { prev = localStorage.getItem(KEY); } catch (_) { /* 読めない端末 */ }
    const disk = seqIn(prev);
    // ほかの窓が先に書いていたら、書かずに譲る（守4。下の yieldTo）。利用者の選んだ置き換えは上書きする。
    if (!bulk && disk > lsSeq) { yieldTo(disk); return "yield"; }
    /* 元の番号より上へ。置き換え（bulk）を古い記憶の窓がすると、前は番号が戻り、ほかの窓が譲らずに上書きした。 */
    const seq = Math.max(lsSeq, disk) + 1;
    const json = JSON.stringify(Object.assign({}, liveShape(), { lsSeq: seq }));
    watchBefore(prev, disk);
    try {
      try {
        localStorage.setItem(KEY, json);
      } catch (err) {
        const makeRoom = KN.backup && KN.backup.makeRoom;
        if (!makeRoom || !makeRoom(() => localStorage.setItem(KEY, json))) throw err;
      }
      lsSeq = seq;
      wroteLive = true;
      lastWriteAt = Date.now();
    } finally {
      /* 日記の写しへ（js/diary-idb.js）。**元が書けなかったときも**写しには
         書きます——容量で落ちているあいだに書いた日記を、写しの側に残すため。 */
      if (KN.diaryIdb) KN.diaryIdb.afterWrite(seq, lsSeq === seq);
      /* 記録の写しへ（js/live-idb.js）。同じ理由で、書けなかったときも。 */
      if (KN.liveIdb) KN.liveIdb.afterWrite(json, seq);
      /* 過去のやることの棚へ（js/todo-past.js。R26 の段2）。同じ理由で、書けなかったときも。 */
      if (KN.todoPast) KN.todoPast.afterWrite();
      /* からだの過去の棚へ（js/diet-past.js。保2）。同じ理由で、書けなかったときも。 */
      if (KN.dietPast) KN.dietPast.afterWrite();
    }
  }

  /* 写しの端末は設定だけを印へ（記録・日記の写し・記録の写し・過去のやることの棚には触れない）。
     ほかの窓で印を切っていたら書かない（切ったのを入れ直さない）。 */
  function writeReplica() {
    if (!readReplica()) return;
    const text = JSON.stringify({ on: true, settings: state.settings });
    if (text === replicaWrote) return;
    localStorage.setItem(REPLICA_KEY, text);
    replicaWrote = text;
  }

  /** 写しを見せる（js/replica.js）。iPhone の控えの字。読めなければ投げる（今の写しのまま）。
      控えの付けたし（addonKey）は入れない。設定はこの端末のもの。
      lay … まだ取りこまれていない依頼を重ねる（js/desk-inbox.js）。重ねた形が写しになる。 */
  function showReplica(text, lay) {
    if (!replica) return false;
    const { next } = readBackup(text);
    const s = {};
    Object.keys(next).forEach((k) => {
      if (!addonKey(k)) s[k] = next[k];
    });
    s.settings = state.settings;
    if (lay) { try { lay(s); } catch (err) { console.warn("replica lay", err); } }
    clearTimeout(saveTimer);
    saveTimer = null;
    state = s;
    replicaData = dataText(s);
    version++;
    emit();
    return true;
  }

  /* 写しのあいだの update。データの欄が変わったら写しへ戻し、指で押した直後なら言う（設定だけの変更は残す）。 */
  let refusedAt = 0;
  function replicaUpdate(mutator) {
    mutator(state);
    if (dataText(state) !== replicaData) {
      const settings = state.settings;
      const after = state;
      state = JSON.parse(replicaData);
      state.settings = settings;
      /* 買うものだけの直しは受け箱の依頼へ（js/desk-inbox.js の edit。写しに重なって見える）。 */
      let taken = false;
      if (KN.deskInbox && KN.deskInbox.edit) {
        try { taken = KN.deskInbox.edit(JSON.parse(replicaData), after); } catch (err) { console.warn("replica edit", err); }
      }
      if (!taken && Date.now() - handAt < HAND_MS && Date.now() - refusedAt > 1500 && KN.ui) {
        refusedAt = Date.now();
        KN.ui.toast("この操作は iPhone で行ってください");
      }
    }
    version++;
    persist();
    emit();
  }

  /* 元を書き換える直前に、いまの元を見ます（docs/storage.md の「記録の写し」）。
     - 使っているうちに元が消えていた（読めた・書けたのに元が無い）→ 開いた記録へ。
       記憶の中の記録はそのままなので、この保存で元は戻ります。
     - ほかの窓が先に書いていた（元の番号のほうが大きい）→ ふだんは writeLive が譲る。置き換え（bulk）だけ開いた記録へ。
     - この保存で記録が一度に大きく減る → 減る前の元を控えへ（「大きく減る前」）。
       利用者の選んだ置き換え（bulk）は、それぞれ自分の控えを取っているので除く。
     ここで何が起きても、保存は止めない。 */
  function watchBefore(prev, disk) {
    try {
      if (prev === null && (loadInfo.hadData || wroteLive)) {
        if (KN.liveIdb) KN.liveIdb.note({ kind: "vanished", seq: lsSeq });
      } else if (prev) {
        // ここへ来るのは利用者の選んだ置き換え（bulk）だけ。ふだんは yieldTo が先に譲る。
        if (disk > lsSeq && KN.liveIdb) KN.liveIdb.note({ kind: "other", seq: lsSeq, disk });
      }
      const total = totalOf(state);
      if (!bulk && lastTotal != null && prev && shrinks(lastTotal, total) && KN.backup) {
        const was = JSON.parse(prev);
        delete was.lsSeq;
        KN.backup.take("大きく減る前", { state: was, now: true }).catch(() => {});
        if (KN.liveIdb) KN.liveIdb.note({ kind: "shrink", seq: lsSeq, from: lastTotal, to: total });
      }
      lastTotal = total;
    } catch (err) {
      console.warn("watch before write", err);
    } finally {
      bulk = false;
    }
  }

  /* 元の字の末尾の番号（liveShape のあとに足すので、いつも最後）。無ければ 0。 */
  function seqIn(raw) {
    const m = raw ? /"lsSeq":(\d+)\}$/.exec(raw.slice(-40)) : null;
    return m ? Number(m[1]) : 0;
  }

  /* 守4（二つの窓。docs/storage.md「二つの窓」）。元の番号が自分より大きい＝ほかの窓が先に書いた。
     前はそのまま上書きし、ほかの窓の変更が両方から消えた（保存待ちの 120ms・閉じる瞬間の flush・読み直しの頭の flush）。
     書かずに：この窓の記憶は控え「ほかの窓を読む前」（間引かない）へ。日記の本文だけは写しへ載せる
     （番号を元と同じにして、読み直しの突き合わせで写しが勝つ）。記録の写し・過去の棚へは書かない（古い記憶を広げない）。
     番号は進めない——読み直すまで何度来ても譲る。読み直しは呼んだ側（saveOnce・reload・閉じる瞬間は閉じるだけ）。 */
  function yieldTo(disk) {
    try {
      if (KN.liveIdb) KN.liveIdb.note({ kind: "yield", seq: lsSeq, disk });
      if (KN.diaryIdb) KN.diaryIdb.afterWrite(disk, true);
      const mine = JSON.stringify(state);
      if (mine !== lastYield && KN.backup) {
        lastYield = mine;
        /* 前の控えのあとへ続ける。取る前にもっと新しい記憶が来ていたら、そちらに任せる（中身は積み重ね）。
           届いたかを true/false で——届かなければ読み直さない（この窓の記憶が唯一の在りか。app.js の otherWindow）。 */
        yieldP = Promise.resolve(yieldP).then(() => {
          if (mine !== lastYield) return true;
          return KN.backup.take("ほかの窓を読む前", { state: JSON.parse(mine), now: true, force: true })
            .then((r) => r !== "failed", () => false)
            .then((ok) => {
              if (ok) return true;
              if (lastYield === mine) lastYield = null;   // 次に譲るとき、同じ中身でも取り直す
              if (KN.liveIdb) KN.liveIdb.note({ kind: "yield-failed", seq: lsSeq, disk });
              return false;
            });
        }).catch(() => false);
      }
      try { sessionStorage.setItem(YIELD_KEY, "1"); } catch (_) { /* 印が無くても、記録は守れている */ }
    } catch (err) {
      console.warn("yield to other window", err);
    }
  }

  /* 譲った控えが届いたか（譲っていなければ true）。日記の写しへの書き足しも待つ。待つあいだに次の控えが来たら、
     それも待つ（前は最初の一つだけ待ち、そのあいだに打った分の控えが届く前に頁を読み直しえた）。 */
  async function yielded() {
    for (;;) {
      const p = yieldP;
      const [ok] = await Promise.all([p || true, KN.diaryIdb && KN.diaryIdb.idle ? KN.diaryIdb.idle() : null]);
      if (p === yieldP) return ok !== false;
    }
  }

  /* 譲ったあと読み直したら、一言（一度だけ）。app.js の起動と reload から。 */
  function sayYield() {
    try {
      if (!sessionStorage.getItem(YIELD_KEY)) return;
      sessionStorage.removeItem(YIELD_KEY);
    } catch (_) { return; }
    if (KN.ui && KN.ui.toast) KN.ui.toast("ほかのウィンドウでの変更を読み込みました");
  }

  /* 記録の数（countsOf の合計）。 */
  function totalOf(s) {
    const c = countsOf(s);
    return c.products + c.stores + c.items + c.todos + c.days + c.entries + c.diet + c.social;
  }
  const isBlank = (s) => totalOf(s) === 0;
  function shrinks(before, after) {
    return before - after >= SHRINK_MIN && after < before * SHRINK_KEEP;
  }

  /** 元にいまある文字列（無ければ null）。 */
  function rawLive() {
    try { return localStorage.getItem(KEY); } catch (_) { return null; }
  }

  /**
   * 記録の写し（js/live-idb.js）の文字列を元へ戻して、記憶の中の記録もそれに
   * します。開いたときに元が無かった・元が写しより古かったときだけ呼ばれます。
   * 読めない文字列なら何もせず false。元に書けなくても（容量）記憶はそれにして、
   * 保存の失敗として知らせます。
   */
  function adoptRaw(raw) {
    if (replica) return false;
    try {
      const p = JSON.parse(raw);
      if (!p || typeof p !== "object" || Array.isArray(p)) return false;
    } catch (_) { return false; }
    clearTimeout(saveTimer);
    saveTimer = null;
    let wrote = true;
    try { localStorage.setItem(KEY, raw); } catch (_) { wrote = false; }
    state = loadFrom(raw);
    replacedN++;
    try { lastTotal = totalOf(state); } catch (_) { lastTotal = null; }
    version++;
    if (!wrote) { bulk = true; persist(); }
    if (KN.diaryIdb) KN.diaryIdb.reloaded();
    if (KN.todoPast) KN.todoPast.reloaded();
    if (KN.dietPast) KN.dietPast.reloaded();
    emit();
    return true;
  }

  /* 元（localStorage）へ書く形。日記の本文を元から外したあと（段2の2b）は、
     写しに届いた本文を外した複製（js/diary-idb.js の forLive）。記憶の中の
     state は本文つきのまま。作れなければ、本文つきのまま書きます（あふれれば
     保存が落ちて知らせるだけで、何も失いません）。 */
  /* 過去のやることを外したあと（R26 の段2b）は、棚に届いた行も抜く（js/todo-past.js の forLive）。
     `o.todosIn`：抜かない形（「記録に戻す」を出せるか量るとき）。作れなければ抜かずに書きます。 */
  function liveShape(o) {
    let s = state;
    try {
      s = KN.diaryIdb && KN.diaryIdb.forLive ? KN.diaryIdb.forLive(state) : state;
    } catch (err) {
      console.error("live shape", err);
      s = state;
    }
    if (!(o && o.todosIn) && KN.todoPast && KN.todoPast.forLive) {
      try { s = KN.todoPast.forLive(s); } catch (err) { console.error("live past", err); }
    }
    // からだの過去（保2 の 2b。js/diet-past.js）。`o.dietIn`：抜かない形（「戻す」を出せるか量るとき）。
    if (!(o && o.dietIn) && KN.dietPast && KN.dietPast.forLive) {
      try { s = KN.dietPast.forLive(s); } catch (err) { console.error("live diet past", err); }
    }
    try { s = slimTodos(s); } catch (err) { console.error("live slim", err); }
    return s;
  }

  /* やることの既定値の欄を省いた浅い複製（R26 の段1。docs/storage.md「R26 の案」）。元と写しへ
     書くときだけ。reconcile() が同じ既定で埋め戻すので、記憶・書き出し・控え・Dropbox は今のまま。
     省くのは下の一覧（許す欄）だけ——欠けても reconcile() の値が一つに決まり、ほかの欄の読み方を
     変えない欄。id・題・作成日（今日で埋まる）・並び（何件目かで埋まる）・repeatEvery（種類で 7 か
     null）は入れない。足すときは tests/live-slim.js の形にも足す。表は関数の中に（TDZ）。 */
  function slimDefaults() {
    return {
      due: null, deadline: null, repeat: null, repeatDays: [], repeatNth: null, part: null, time: null,
      minutes: null, lead: null, shelf: null, waitFor: null, review: null, slips: [], editedAt: null,
      notifiedFor: null, memo: "", flagged: false, done: false, doneAt: null, archived: false,
      archivedAt: null, trace: false, shop: false, subs: [], subState: {}, skipDays: [], skipped: false, icon: null,
    };
  }
  function slimTodos(s) {
    if (!s || !Array.isArray(s.todos) || !s.todos.length) return s;
    const D = new Map(Object.entries(slimDefaults()));
    const isDefault = (v, d) => (Array.isArray(d) ? Array.isArray(v) && !v.length
      : d && typeof d === "object" ? !!v && typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length
      : v === d);
    const todos = s.todos.map((t) => {
      if (!t || typeof t !== "object") return t;
      const out = {};
      for (const k of Object.keys(t)) if (!(D.has(k) && isDefault(t[k], D.get(k)))) out[k] = t[k];
      return out;
    });
    return { ...s, todos };
  }

  let saveTimer = null;
  let saveDue = 0;      // まとめる待ちが明けた時刻（動きを待ち始めた時刻）
  let saveByHand = false;
  function persist() {
    clearTimeout(saveTimer);
    saveDue = 0;
    saveByHand = Date.now() - handAt < HAND_MS;
    const wait = typingWait();
    saveLong = wait > 120;
    saveTimer = setTimeout(saveWhenStill, wait);
  }

  /* **打っているあいだは、前に書いてから TYPE_GAP に一度**（守4・docs/storage.md「書く回数」）。一回書くのは
     記録ぜんぶ（約160万字）で、日記の欄は手が 0.5 秒止まるたびに store へ渡すので、120ms のままだと
     打っているあいだ 0.6 秒に一回ほど書いていた。打っている＝字の欄に手があり、最後に打ってから TYPE_MS のうち。
     押す・届いたものは 120ms のまま。隠れる・閉じる瞬間の flush・saveNow・読み直す前の書き出しは待たない。 */
  const TYPE_GAP = 2000;
  const TYPE_MS = 1500;
  let typeAt = -Infinity;
  let saveLong = false;   // いまの待ちが打っているあいだの長いほうか（欄を離れたら 120ms へ縮める）
  const isText = (el) => !!el && (el.isContentEditable || el.tagName === "TEXTAREA"
    || (el.tagName === "INPUT" && /^(text|search|url|email|tel|number|password|)$/.test(el.getAttribute("type") || "")));
  function typingWait() {
    try {
      if (Date.now() - typeAt >= TYPE_MS || typeof document === "undefined" || !isText(document.activeElement)) return 120;
      return Math.max(120, TYPE_GAP - (Date.now() - lastWriteAt));
    } catch (_) { return 120; }
  }

  /* **書くのは、動きの外で**（docs/motion.md の「押した一拍を軽く」・2026年10月9日）。
     一度書くのは、記録ぜんぶを字にして元と写しへ置く仕事で、記録が大きいと 30〜100ms
     かかります（1年ぶん・CPU 1倍）。120ms の待ちは、ちょうど✓が描かれ・取り消し線が
     引かれているさなかに明けるので、その動きがそこで止まって見えました。
     待ちが明けたとき、**主の糸が描いている動き**（✓の幕・取り消し線・色の移りなど）が
     走っていれば、それが終わるまでもう少し待ちます——**ただし STILL_MAX まで**。
     - 待たない動き：`transform` と `opacity` だけの動き（行が滑る・紙・席の流れ。描くのは
       合成の糸で、主の糸が詰まっても止まらない）と、くり返す動き。
     - 待つのは**指やキーで何かした直後の書き換え**だけ（HAND_MS のうち）。起動の片づけ・
       届いた歩数・ほかの道から来た書き換えは、これまでどおり 120ms で書きます。
     - 隠れる・閉じる瞬間の書き出し（flush）と、今すぐ書く saveNow はこれまでどおり
       待ちません（saveTimer は待っているあいだ立ったまま）。 */
  const STILL_MAX = 450;
  const HAND_MS = 1000;
  let handAt = -Infinity;
  if (typeof window !== "undefined" && window.addEventListener) {
    ["pointerdown", "keydown", "input"].forEach((t) =>
      window.addEventListener(t, (e) => {
        handAt = Date.now();
        if (t !== "pointerdown" && isText(e.target)) typeAt = handAt;
      }, { capture: true, passive: true }));
    /* 欄を離れた（紙を閉じた・ほかを押した）ら、打っているあいだは終わり。長い待ちは 120ms へ。 */
    window.addEventListener("focusout", (e) => {
      if (!saveLong || !saveTimer || !isText(e.target)) return;
      typeAt = -Infinity;
      saveLong = false;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(saveWhenStill, 120);
    }, { capture: true, passive: true });
  }
  function saveWhenStill() {
    const now = Date.now();
    if (!saveDue) saveDue = now;
    const left = STILL_MAX - (now - saveDue);
    const busy = saveByHand && left > 0 ? paintingFor() : 0;
    if (busy > 0) {
      saveTimer = setTimeout(saveWhenStill, Math.min(busy + 20, left));
      return;
    }
    saveOnce();
  }

  /** 主の糸が描いている動きが、あと何 ms で止まるか（合成に乗る動き・くり返すもの・
      止まっているものは数えない）。 */
  const ON_COMPOSITOR = new Set(["transform", "translate", "scale", "rotate", "opacity"]);
  const META_KEYS = new Set(["offset", "computedOffset", "easing", "composite"]);
  function paintsOnMain(a) {
    if (a.transitionProperty) return !ON_COMPOSITOR.has(a.transitionProperty);
    const props = new Set();
    (a.effect.getKeyframes ? a.effect.getKeyframes() : []).forEach((k) =>
      Object.keys(k).forEach((p) => { if (!META_KEYS.has(p)) props.add(p); }));
    if (!props.size) return false;
    return [...props].some((p) => !ON_COMPOSITOR.has(p));
  }
  function paintingFor() {
    try {
      if (typeof document === "undefined" || !document.getAnimations
        || document.visibilityState === "hidden") return 0;
      let most = 0;
      document.getAnimations().forEach((a) => {
        if (a.playState !== "running" || !a.effect || !a.effect.getComputedTiming) return;
        const t = a.effect.getComputedTiming();
        const end = Number(t.endTime), at = Number(t.localTime);
        if (!isFinite(end) || !isFinite(at) || end - at <= 0) return;
        if (!paintsOnMain(a)) return;
        const rate = Math.abs(a.playbackRate || 1);
        most = Math.max(most, (end - at) / rate);
      });
      return most;
    } catch (_) { return 0; }
  }

  /* 一度書きます。書けたら true。 */
  function saveOnce() {
    /* 走り終えたら手を離します。ここを忘れていたので、saveTimer は
       一度でも保存すればずっと真のままでした。reload() は「書きかけが
       あるなら先に書き出す」ためにこの値を見るので、**いつでも
       書き出してから読み直す**ことになり、外から書き換えられた控えを
       毎回踏み潰していました（読み直す意味がありませんでした）。 */
    saveTimer = null;
    /* 読めなかった日は、書きません。空の state で上書きしてしまうので。
       直った版で開き直せば、そのまま元のデータが読めます。 */
    if (loadError) return false;
    try {
      if (writeLive() === "yield") {
        // ほかの窓が書いた。読み直す（app.js が渡した道。無ければここで）。書いていないので false。
        if (clashHook) clashHook(); else reload();
        return false;
      }
      if (saveError) {
        saveError = null;
        KN.ui && KN.ui.toast("保存を再開しました");
        emit();   // 設定画面が出したままの警告行を、直った時点で引っ込めるため
      }
      return true;
    } catch (err) {
      console.error("save failed", err);
      /* 困ったときの記録（R23、js/errlog.js）。store の外の鍵に控える。 */
      if (KN.errlog) KN.errlog.note("save", err, { file: "store.js" });
      if (!saveError) {
        saveError = String((err && err.message) || err);
        KN.ui && KN.ui.toast("保存できませんでした（空き容量を確認してください）");
        emit();   // 開いている画面があれば、その場で警告行を出すため
      }
      return false;
    }
  }

  /* いま書きます（待っている保存も、まとめて）。日記を外す・戻すときに、
     書けたかどうかをその場で知るため。 */
  function saveNow() {
    clearTimeout(saveTimer);
    return saveOnce();
  }

  function emit() {
    listeners.forEach((fn) => fn(state));
  }

  /** Apply a mutation, persist, and notify. */
  function update(mutator) {
    if (replica) { replicaUpdate(mutator); return; }
    mutator(state);
    version++;
    persist();
    emit();
  }

  /** ほかの端末の版を当てる（js/sync.js の対等の道）。当てたあと、開いたときと同じ整え（reconcile）を通す——版の違う端末から
      届いた一件に欄が欠けていても、画面が落ちないように。丸ごとの入れ替えではないので、replacedN は進めない。 */
  function absorb(mutator) {
    if (replica || loadError) return false;
    update((s) => {
      mutator(s);
      const r = reconcile(s);
      Object.keys(s).forEach((k) => { if (!(k in r)) delete s[k]; });
      Object.assign(s, r);
    });
    return true;
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  // 120msの間だけ待っている保存があれば、いま書き出します。
  function flushPending() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    saveTimer = null;
    try { writeLive(); } catch (err) { /* the next save reports it */ }
  }

  /* Re-read what is actually on disk. Each tab — or the same installed app
     opened in two places — keeps its own copy in memory, and the `storage`
     event only reaches tabs that were already open. Pulling to refresh is how
     you ask for whatever the other one wrote. Our own pending save goes out
     first, so a refresh can never discard an edit that had not landed yet.
     （ほかの窓が先に書いていたら、その一拍は元へ書かずに控えへ——writeLive の yieldTo。守4） */
  function reload() {
    if (replica) { if (KN.replica) KN.replica.refresh(true); return; }
    flushPending();
    /* 読み直そうとしたら元が無い（使っているうちに消えた）。空を読み込まず、
       記憶の中の記録を書き戻します。 */
    if ((loadInfo.hadData || wroteLive) && rawLive() === null && !isBlank(state)) {
      if (KN.liveIdb) KN.liveIdb.note({ kind: "vanished", seq: lsSeq, on: "reload" });
      persist();
      return;
    }
    state = load();
    try { lastTotal = totalOf(state); } catch (_) { lastTotal = null; }
    version++;
    if (KN.diaryIdb) KN.diaryIdb.reloaded();
    if (KN.todoPast) KN.todoPast.reloaded();
    if (KN.dietPast) KN.dietPast.reloaded();
    emit();
    sayYield();   // 先の書き出しがほかの窓に譲っていたら（守4）
  }

  /* iOSでアプリを閉じる・タブを切り替えるとき、120msのデバウンス待ちの
     まっただ中だと、その一拍が保存されずに終わることがあります。
     pagehide／visibilitychange（隠れた瞬間）で呼び、待っている保存が
     あればその場で書き出します。 */
  function flush() {
    flushPending();
  }

  // A v1 upgrade only lived in memory until the first edit; write it out now so
  // the converted data survives even if the user just looks and leaves.
  if (migratedOnLoad) persist();

  /* ---------------- selectors ---------------- */

  const get = () => state;

  const getProduct  = (id) => state.products.find((p) => p.id === id) || null;
  const getStore    = (id) => state.stores.find((s) => s.id === id) || null;
  const getCategory = (id) => state.categories.find((c) => c.id === id)
                              || state.categories.find((c) => c.id === OTHER_CATEGORY)
                              || state.categories[0];

  function sortedCategories() {
    return [...state.categories].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  function sortedStores() {
    return [...state.stores].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  /* 名前 → 棚。**絵の引き当てが先**：product-icons.js の見出し（野菜・菓子…）を棚に読み替える（言葉の表を二つ持たない）。
     見出しと棚がずれる鍵は KEY_SHELF、絵が黙る言葉と銘柄だけ CATEGORY_HINTS。当たりは tests/shop-sheet-v2.js が数える。 */
  const SECTION_SHELF = { "野菜": "c-veg", "果物": "c-veg", "肉・魚": "c-meat", "パン・主食": "c-food", "調味料・粉": "c-food", "菓子": "c-food",
    "乳製品・卵": "c-cold", "大豆製品・和食材": "c-cold", "惣菜・冷凍・乾物": "c-cold", "飲みもの": "c-drink", "掃除・洗濯": "c-clean", "薬・健康": "c-health",
    "衛生・美容": "c-daily", "キッチン道具": "c-daily", "文具・書類": "c-daily", "衣類": "c-daily", "家具・寝具": "c-daily", "家電・機器": "c-daily",
    "工具・DIY": "c-daily", "ベビー・こども": "c-daily" };
  const keysOf = (o) => Object.entries(o).flatMap(([to, ks]) => ks.split(" ").map((k) => [k, to]));
  const KEY_SHELF = Object.fromEntries(keysOf({
    "c-food": "nori furikake dashiPack mochi tuna katsuobushi driedShiitake koyaTofu fu cannedFruit cannedCorn cannedFish driedSeaweedSoup instantSoup condensedMilk driedFruit formula babyFood groceries beans",
    "c-cold": "frozen dumpling kamaboko chikuwa", "c-veg": "saladPack", "c-health": "mask diaper babyWipes",
    "c-daily": "shampoo rinse bodySoap handSoap soapBar toothpaste toothbrush faceWash sunscreen wrap foil razor cottonSwab battery bulb socks petFood zipBag stationery household toner milkyLotion baby insect catLitter petSheet paperPlate paperCup chopsticks straw toothpick container icePack ecoBag coolerBag hanger clothespin laundryNet",
  }));
  /* 自分で作った棚の名前に、見出しの言葉か下の言葉が入っていれば、そちらが先（お菓子・お酒・ペット用品）。 */
  const OWN_SHELF = keysOf({ "酒": "beer sake wine whisky plum cocktail", "魚": "fish sushi shrimp squid octopus shellfish roe eel crab shirasu scallop grilledFish",
    "パン": "bread croissant baguette sandwich toast bagel sweetBun melonBun", "麺": "noodles pasta soba udon somen yakisoba driedNoodle cupNoodle",
    "ペット": "petFood catLitter petSheet", "アイス": "iceCream icePop shavedIce" });
  const CATEGORY_HINTS = keysOf({
    "c-veg": "やさい 果物 フルーツ 山菜 ビーツ ふきのとう トマト りんご バナナ",
    "c-meat": "とり さけ シーフード チャーシュー",
    "c-cold": "絹ごし 木綿 ミルク チーズ",
    "c-drink": "コーヒー ドリンク ティー ポカリ ノンアル ネスカフェ いろはす ウィルキンソン",
    "c-food": "めん 麦 醤 ソルト シナモン エッセンス コーンスターチ いりこ サッポロ一番 アンチョビ オリーブ ピクルス ヌテラ ハッピーターン えびせん ピューレ ソース カレー パン",
    "c-clean": "せんざい 漂白 アリエール ナノックス ボールド ファーファ チャーミー オキシ スクラビング リセッシュ 消臭 スコッティ エリエール ネピア クリネックス 激落ち ユニッシュ セスキ クリーナー ワイパー",
    "c-health": "ムーニー メリーズ パンパース グーン マミーポコ ソフィ ロリエ おりもの バファリン ロキソニン パブロン 正露丸 ムヒ オロナイン サロンパス アンメルツ ビオフェルミン 虫刺され テーピング のどスプレー コンドーム マスク",
    "c-daily": "家具 家電 充電 カップ ボウル マット ホッチキス 芯 ペンシル じょうろ リボン 包装 ろうそく 線香 ライター マッチ チャッカマン 花 プランター つっぱり 結束 制汗 メリット いち髪 ビオレ ニベア パンテーン ペット シャンプー タオル ケース",
  });

  /** Best-guess category id for a product name; falls back to その他.
   *  The longest matching keyword wins rather than the first category listed,
   *  so 「牛乳」beats 「牛」and 「化粧水」beats 「水」. */
  /* Corrections, longest key first — same rule as everything else here, so a
     learned 「コンソメ」 also catches 「味の素 コンソメ」. Entries pointing at a
     category that has since been deleted are skipped rather than dropped: the
     category might come back, and silently forgetting is worse than ignoring. */
  function learnedPairs() {
    return Object.entries(state.learned || {})
      .filter(([, v]) => v && state.categories.some((c) => c.id === v.category))
      .map(([key, v]) => [key, v.category])
      .sort((a, b) => b[0].length - a[0].length);
  }

  /** Everything learned, for showing in 設定. */
  function learnedList() {
    return Object.entries(state.learned || {}).map(([key, v]) => ({
      key,
      label: (v && v.label) || key,
      categoryId: v && v.category,
      category: state.categories.find((c) => c.id === (v && v.category)) || null,
    }));
  }

  /** Remember that this product belongs in this category, for next time. */
  function learnCategory(name, categoryId) {
    const label = String(name || "").trim();
    const key = KN.util.foldKana(label);
    if (!key || !categoryId) return;
    update((s) => {
      if (!s.learned) s.learned = {};
      s.learned[key] = { category: categoryId, label };
    });
  }

  function forgetCategory(key) {
    update((s) => { if (s.learned) delete s.learned[key]; });
  }

  function forgetAllCategories() {
    update((s) => { s.learned = {}; });
  }

  /**
   * Best-guess category id for a product name; falls back to その他.
   *
   * Four sources, in order of how much they know:
   *
   *  1. What the user corrected by hand. If they once moved 「コンソメ」 into
   *     調味料, that is not a guess any more, and nothing below may overrule it.
   *  2. The categories' own names. 「コンソメ(調味料)」 says where it goes, and
   *     this is what makes renaming work for someone who threw the built-in
   *     categories away and wrote their own — the keyword table below is keyed
   *     to the default ids and knows nothing about a category called 調味料.
   *  3. 品物の絵（product-icons.js の見出し）。4. 絵が黙る言葉だけの表。
   *
   * Within each source the longest match wins rather than the first listed, so
   * 「牛乳」 beats 「牛」 and 「化粧水」 beats 「水」.
   */
  function guessCategory(name) {
    const raw = String(name || "");
    if (!raw.trim()) return OTHER_CATEGORY;
    const folded = KN.util.foldKana(raw);

    for (const [key, id] of learnedPairs()) {
      if (folded.includes(key)) return id;
    }

    let namedId = null, namedLen = 0;
    state.categories.forEach((c) => {
      const key = KN.util.foldKana(c.name);
      // One character is too little to go on — a category called 「肉」 would
      // claim 「肉まん」 and everything else that happens to contain it.
      // はじめからある名前（食品）は手がかりにしない——「食品ラップ」「冷凍食品」を食品に取るので。
      if (key.length >= 2 && key.length > namedLen && folded.includes(key) && !DEFAULT_CATEGORIES.some((d) => d.id === c.id && d.name === c.name)) {
        namedId = c.id;
        namedLen = key.length;
      }
    });
    if (namedId) return namedId;

    const text = raw.normalize("NFKC");
    const has = (id) => state.categories.some((c) => c.id === id);
    const key = KN.productIcons.findKey(raw), sec = KN.productIcons.sectionOf(key);
    if (key) {
      const said = [...OWN_SHELF.filter(([k]) => k === key).map(([, w]) => w), ...sec.split("・").filter((w) => w !== "パン")];
      const own = state.categories.find((c) => !DEFAULT_CATEGORIES.some((d) => d.id === c.id) && said.some((w) => c.name.includes(w)));
      if (own) return own.id;
    }
    /* 冷凍うどんは冷凍の棚、桃缶・天ぷら粉・りんご酢は食品、食洗機用洗剤は洗剤。 */
    const by = KEY_SHELF[key] || SECTION_SHELF[sec] || "";
    const food = !by || FOOD_CATS.has(by);
    const shelf = food && /冷凍|れいとう/.test(text) ? "c-cold"
      : food && by !== "c-drink" && /(の素|缶|粉|酢|たれ)(?=$|[\s\d])/.test(text) ? "c-food"
      : /洗剤/.test(text) ? "c-clean" : by;
    if (has(shelf)) return shelf;

    let bestId = OTHER_CATEGORY, bestLen = 0;
    /* カタカナだけの手がかり（バナナ）は、ひらがなで打った品（ばなな）にも当てる。
       逆（ひらがなの「とり」をトリートメントに当てる）はしない。 */
    const hira = (w) => (/^[ァ-ヶー]+$/.test(w) ? w.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)) : null);
    for (const [w, id] of CATEGORY_HINTS) {
      // A category the user deleted must not shadow a still-valid match.
      if (w.length > bestLen && has(id) && (text.includes(w) || (hira(w) && text.includes(hira(w))))) { bestId = id; bestLen = w.length; }
    }
    return bestId;
  }

  /** 表の言葉そのもの（銘柄「アリエール」・「花」）か。一言の行き先（capture.js）が使う。 */
  const knownWord = (name) => { const k = KN.util.foldKana(String(name || "")); return CATEGORY_HINTS.some(([w]) => KN.util.foldKana(w) === k); };

  /** 「その他」に居て、名前から棚が分かる品（手で「その他」を選んだ品は除く）。押されたときだけ移し、元に戻す口を返す。 */
  const isStray = (p) => p.categoryId === OTHER_CATEGORY && !p.catManual && guessCategory(p.name) !== OTHER_CATEGORY;
  function sortStrays() {
    const ids = new Set(state.products.filter(isStray).map((p) => p.id));
    const put = (to) => update((s) => s.products.forEach((p) => { if (ids.has(p.id)) p.categoryId = to(p); }));
    put((p) => guessCategory(p.name));
    return { n: ids.size, undo: () => put(() => OTHER_CATEGORY) };
  }

  /** The colour a product's rows are tinted with — its category's. */
  function productColor(product) {
    if (!product) return "";
    return getCategory(product.categoryId).color || "";
  }
  /* カテゴリの色を描くときだけ札（var()）へ読み替える（記録の色は変えない・知らない色はそのまま）。
     札なので明暗に従う。絵の塗り（SVG の fill）は var() を読めないので productColor のまま。 */
  const CAT_INK = {
    "#5ea55a": "var(--c-take)", "#d4695f": "var(--c-kaki)", "#d79a4a": "var(--c-yamabuki)", "#5b9bd5": "var(--c-ai)",
    "#4fb3c4": "color-mix(in srgb, var(--c-ai) 55%, var(--c-take))", "#9b7ede": "var(--c-fuji)",
    "#48b39a": "color-mix(in srgb, var(--c-take) 60%, var(--c-ai))", "#e07fa8": "color-mix(in srgb, var(--c-kaki) 45%, var(--c-fuji))",
    "#8d968f": "var(--c-text-3)", "#c2853f": "color-mix(in srgb, var(--c-yamabuki) 55%, var(--c-kaki))",
    "#7a8fd4": "color-mix(in srgb, var(--c-ai) 50%, var(--c-fuji))",
  };
  const catInk = (color) => CAT_INK[String(color || "").toLowerCase()] || color || "";

  /**
   * The picture beside a product — always a drawn one (see product-icons.js).
   *
   * Three tries, each less specific than the last. The name first. Then the
   * category's name, because a category is a thing with a picture too: once
   * 「コンソメ」 is known to be 調味料, a salt cellar says far more than a
   * blank carton did. Only when neither says anything does it fall back to a
   * plain package, painted in the category's colour so the row still belongs
   * to a group by sight.
   * @returns raw HTML, ready to drop into an html`` template
   */
  /**
   * 絵の名前 → 絵。**単色のシルエットだけを引きます。**
   *
   * 道具など（`iconsGoods`）→ 食材（`iconsFood`）の順。**キーは一文字も
   * 変えていない**ので、利用者が手で選んだ絵も、キーワードの表も動きません。
   *
   * 色つきの絵（`icons-v2.js`）は 2026年9月28日に消しました。
   * `KN.productIcons.byKey()` も、いまはこの二つと同じところを見に行くだけの
   * 窓口です（`product-icons.js` 側の決めごと）。だからここで三つ目として
   * 呼んでも同じ答えの二度引きにしかならず、書きません。
   */
  function markOf(key) {
    if (!key) return "";
    return (KN.iconsGoods && KN.iconsGoods.byKey(key))
      || (KN.iconsFood && KN.iconsFood.byKey(key)) || "";
  }

  function productMark(product) {
    if (!product) return "";
    // Chosen by hand: nothing else gets to argue with it.
    const own = markOf(product.icon);
    return own ? KN.util.raw(own) : autoMark(product);
  }

  /** What the picture would be if nobody had chosen one. */
  function autoMark(product) {
    if (!product) return "";
    const cat = getCategory(product.categoryId);
    const key = KN.productIcons.findKey(product.name)
      || (cat && KN.productIcons.findKey(cat.name));
    return KN.util.raw(
      markOf(key) || KN.productIcons.fallback()
    );
  }

  function findProductByName(name) {
    const n = String(name).trim().toLowerCase();
    return state.products.find((p) => p.name.trim().toLowerCase() === n) || null;
  }

  function findStoreByName(name) {
    const n = String(name).trim().toLowerCase();
    return state.stores.find((s) => s.name.trim().toLowerCase() === n) || null;
  }

  /**
   * Latest recorded price per store for a product, cheapest first.
   * Older entries for the same store are treated as history, not offers.
   */
  function currentPrices(product) {
    if (!product) return [];
    const latest = new Map();
    [...product.prices]
      .sort((a, b) => new Date(a.date) - new Date(b.date))
      .forEach((pr) => latest.set(pr.storeId, pr));
    return [...latest.values()]
      .filter((pr) => getStore(pr.storeId))
      .sort((a, b) => a.price - b.price);
  }

  function bestPrice(product) {
    const list = currentPrices(product);
    return list.length ? list[0] : null;
  }

  /** Price of `product` at `storeId` right now, or null. */
  function priceAt(product, storeId) {
    return currentPrices(product).find((pr) => pr.storeId === storeId) || null;
  }

  /* 税抜で打つときの率（docs/shopping.md「S1〜S4」）。食べもの（野菜・肉魚・食品・冷蔵・飲みもの）は 8%、ほかは 10%。
     品ごとに直した率は settings.taxPct（品の id → 8 か 10。既定と違うときだけ）。記録の値段は今までどおり税込の一つの数。 */
  const FOOD_CATS = new Set(["c-veg", "c-meat", "c-food", "c-cold", "c-drink"]);
  const catRate = (p) => (p && FOOD_CATS.has(p.categoryId) ? 8 : 10);
  function taxRate(product) {
    const own = product ? (state.settings.taxPct || {})[product.id] : null;
    return (own === 8 || own === 10 ? own : catRate(product)) / 100;
  }
  function setTaxRate(productId, rate) {
    const p = getProduct(productId);
    const pct = Math.round(rate * 100);
    if (!p || Math.round(taxRate(p) * 100) === pct) return;
    update((s) => {
      const m = { ...(s.settings.taxPct || {}) };
      delete m[productId];
      if (pct !== catRate(p)) m[productId] = pct;
      s.settings.taxPct = m;
    });
  }
  /** これまでの最安（記録のぜんぶから・今ある店だけ。同じ値なら新しいほう）。S4。 */
  function lowestEver(product) {
    return (product ? product.prices : []).filter((pr) => getStore(pr.storeId))
      .reduce((a, b) => (!a || b.price < a.price || (b.price === a.price && new Date(b.date) > new Date(a.date)) ? b : a), null);
  }
  /** 前回の値段：その店の最後の記録、無ければどの店でも最後の記録。S4。 */
  function lastPrice(product, storeId) {
    const list = (product ? product.prices : []).filter((pr) => getStore(pr.storeId))
      .sort((a, b) => new Date(a.date) - new Date(b.date));
    const here = list.filter((pr) => pr.storeId === storeId);
    return (here.length ? here : list).pop() || null;
  }

  /* ---------------- mutations ---------------- */

  function addStore(name, color) {
    const clean = String(name).trim();
    if (!clean) return null;
    const existing = findStoreByName(clean);
    if (existing) return existing;
    const rec = {
      id: uid("s"),
      name: clean,
      color: color || STORE_COLORS[state.stores.length % STORE_COLORS.length],
      order: state.stores.length,
    };
    update((s) => { s.stores.push(rec); });
    return rec;
  }

  function addProduct({ name, categoryId, amount, unit, note }) {
    const clean = String(name).trim();
    if (!clean) return null;
    const existing = findProductByName(clean);
    if (existing) return existing;
    const rec = {
      id: uid("p"),
      name: clean,
      categoryId: categoryId || OTHER_CATEGORY,
      // 並べたことのない商品。並べ替えた棚に入るときは、いちばん後ろへ。
      order: null,
      amount: isFinite(amount) && amount > 0 ? amount : null,
      unit: unit || "",
      note: note || "",
      prices: [],
    };
    update((s) => { s.products.push(rec); });
    return rec;
  }

  /* ---------------- やること ----------------

     A todo is a much smaller thing than a product: a line of text, and at most
     a day it is wanted by. Everything else here exists because of that day —
     what is overdue, what repeats, what the icon should count. */

  /* 一件ぶんの記録を組む（まだ入れない）。addTodo と importGoogle が使う。function 宣言。 */
  function buildTodo({ title, due = null, deadline = null, part = null, time = null,
                     repeat = null, repeatDays = [],
                     repeatNth = null, repeatEvery = null, memo = "", flagged = false, minutes = null,
                     lead = null, shop = false, subs = [], icon = null, act = null,
                     kind = null, side = null, endDay = null, repeatWeeks = null, weekMark = null,
                     done = false, doneAt = null, gid = null, gbatch = null, social = null } = {}) {
    const name = String(title || "").trim();
    if (!name) return null;
    const at = KN.util.isTime(time) ? time : null;
    const rec = {
      // 活動（3.0 の A1）。種類（読書・学習・種）を持つ予定。
      ...actField(act),
      // 予定かやることか・仕事かくらしほか。持つものだけ（reconcile と同じ形）。
      ...planField({ kind, side, endDay, repeatWeeks, weekMark, due, repeat: cleanRepeat(repeat) }),
      ...googleField({ gid, gbatch }),
      ...linkField(social),
      id: uid("t"),
      title: name,
      due: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null,
      // いつまでに。やる日（due）とは別（上の reconcile の但し書きを見ること）。
      deadline: /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : null,
      repeat: cleanRepeat(repeat),
      repeatDays: cleanDays(repeatDays),
      repeatNth: cleanNth(repeatNth),
      repeatEvery: repeat === "after" ? cleanEvery(repeatEvery) : null,
      /* 時刻があっても part は落としません。毎朝・毎晩は「一日の端に置く」
         という並び順の指定で、時刻は「いつ報せるか」——別のことなので。
         （毎朝・毎晩でない part は、そもそも cleanPart が落とします。） */
      part: cleanPart(part),
      time: at,
      // かかる時間（分）。決めていなければ null。時間軸が読みます。
      minutes: cleanMinutes(minutes),
      // 出る時刻の「前に◯分」（段7）。時刻が無ければ持たない。
      lead: at ? cleanLead(lead) : null,
      notifiedFor: null,
      memo: String(memo || ""),
      flagged: !!flagged,
      done: done === true,
      doneAt: done === true && typeof doneAt === "string" ? doneAt : null,
      archived: false,
      archivedAt: null,
      trace: false,
      shop: shop === true,
      subs: cleanSubs(subs),
      subState: {},
      skipDays: [],
      skipped: false,
      icon: cleanIcon(icon),
      createdAt: today(),
      order: 0,
      /* reconcile() が開くたびに足す欄も、はじめから同じ形で持つ。欠けていると
         次に開いたとき中身が変わり、Dropbox が同じ記録をもう一度送る。 */
      shelf: null,
      waitFor: null,
      review: null,
      slips: [],
      editedAt: null,
    };
    fixBookend(rec);
    /* 日の無いものは「これから」へ入った（3.0 の B1）。見直す日を書く。 */
    if (!rec.due && !rec.repeat && !rec.done) rec.review = reviewFrom(null);
    return rec;
  }

  /** いちばん上に足すときの並びの値。**ほかの行はずらさない**——ずらすと、一件足すたびに全部の行が直したことになり、
      同期の部屋へ100件あまり送る。過去のやること（棚 todoPast に写す行。順番の値は古いまま）は数えない。 */
  function topOrder(s) {
    const cut = pastCutoff();
    return s.todos.reduce((m, t) => (isPastTodo(t, cut) ? m : Math.min(m, (t.order || 0) - 1)), 0);
  }
  /** やることの手の並び（ids … 一つの群の行を、置いた順に）。一日の中は order で並ぶ。**この群の中で値を入れ替えるだけ**——全部を振り直すと、一つ運ぶ
      たびに100件あまりが直したことになって同期の部屋へ送られ、ほかの日の並びまで、この端末の配列の順に変わる。過去のやることは触らない（docs/storage.md の罠d）。
      持っているあいだに用事が消えていたら書かない（数が食い違うと用事が一つ消えて空が入り、消えたまま次の保存に乗る）。 */
  function reorderTodos(ids) {
    update((s) => {
      const on = new Set(ids), slots = [], byId = new Map(s.todos.map((t) => [t.id, t])), want = ids.filter((id) => byId.has(id));
      s.todos.forEach((t, i) => { if (on.has(t.id)) slots.push(i); });
      if (want.length !== slots.length) return;
      want.forEach((id, k) => { s.todos[slots[k]] = byId.get(id); });
      const cut = pastCutoff(), rows = want.map((id) => byId.get(id)).filter((t) => !isPastTodo(t, cut)), vals = rows.map((t) => t.order || 0).sort((a, b) => a - b);
      rows.forEach((t, i) => { if (i && vals[i] <= vals[i - 1]) vals[i] = vals[i - 1] + 1; t.order = vals[i]; });
    });
  }
  function addTodo(args) {
    const rec = buildTodo(args);
    if (!rec) return null;
    update((s) => {
      rec.order = topOrder(s);
      s.todos.unshift(rec);
    });
    return rec;
  }

  /* ---- 過去のやること（R26 の段2。js/todo-past.js・docs/storage.md「R26 の案」） ----
     閉じた（済ませた・片づけた）日が30日より前の単発。くり返しの元・未完・閉じた日の無いものは入らない。
     くり返しの「やった記録」（trace）は単発なので入る。表と数は関数の中に（TDZ）。 */
  function pastCutoff() {
    return KN.util.shiftDay(KN.util.todayKey(), -30);
  }
  function pastDay(t) {
    const at = t && (t.doneAt || t.archivedAt);
    return at ? KN.util.dayKey(at) : "";
  }
  function isPastTodo(t, cut) {
    if (!t || !t.id || t.repeat || !(t.done || t.archived)) return false;
    const day = pastDay(t);
    return !!day && day < (cut || pastCutoff());
  }
  /** 元から外した過去のやることの id（印）。 */
  function todoOut(s) {
    const st = s || state;
    return Array.isArray(st && st.todoOut) ? st.todoOut.slice() : [];
  }
  /** 棚から読んだ行を記録へ戻して、印を外します。戻した件数。 */
  function bringTodos(list) {
    const ids = new Set();
    const fresh = reconcile({ todos: Array.isArray(list) ? list : [] }).todos
      .filter((t) => (ids.has(t.id) ? false : ids.add(t.id)));
    if (!fresh.length) return 0;
    let n = 0;
    update((s) => {
      const have = new Set(s.todos.map((t) => t.id));
      fresh.forEach((t) => { if (!have.has(t.id)) { s.todos.push(t); n++; } });
      const marks = todoOut(s).filter((id) => !ids.has(id));
      if (marks.length) s.todoOut = marks;
      else delete s.todoOut;
    });
    return n;
  }
  /* 戻すファイルの印へ、いま記録にある行を当てます（fillMemoOut と同じ考え。無ければ印のまま）。 */
  function fillTodoOut(next, s) {
    const marks = todoOut(next);
    if (!marks.length) return;
    const have = new Map((s.todos || []).map((t) => [t.id, t]));
    const left = [];
    marks.forEach((id) => {
      const mine = have.get(id);
      if (mine) next.todos.push(JSON.parse(JSON.stringify(mine)));
      else left.push(id);
    });
    if (left.length) next.todoOut = left;
    else delete next.todoOut;
  }

  /* ---- からだの過去（保2。js/diet-past.js・shots/ho2-plan-2026-12-17.md） ----
     その日（`day`。ローカルの日）が30日より前の食事（AI の原文ごと）・お酒・飲みたい。体重・中継所から届く
     health・自分の食品は入らない。印 dietOut は `"種類:id"`。表は関数の中に（TDZ。reconcile が load の途中で呼ぶ）。 */
  function dietPastKinds() {
    return ["meals", "drinks", "urges"];
  }
  function isPastDiet(r, cut) {
    return !!(r && r.id && typeof r.day === "string" && r.day && r.day < (cut || pastCutoff()));
  }
  /** 元から外したからだの過去の印（`"meals:<id>"`）。 */
  function dietOut(s) {
    const st = s || state;
    return Array.isArray(st && st.dietOut) ? st.dietOut.slice() : [];
  }
  /** 棚から読んだ行（`{ kind, rec }`）を記録へ戻して、印を外します。戻した件数。 */
  function bringDiet(rows) {
    const kinds = dietPastKinds();
    const by = {};
    kinds.forEach((k) => { by[k] = []; });
    (Array.isArray(rows) ? rows : []).forEach((x) => { if (x && by[x.kind] && x.rec) by[x.kind].push(x.rec); });
    const clean = reconcileDiet(by);
    const marks = new Set();
    const fresh = [];
    kinds.forEach((k) => clean[k].forEach((r) => {
      const m = `${k}:${r.id}`;
      if (!marks.has(m)) { marks.add(m); fresh.push([k, r]); }
    }));
    if (!fresh.length) return 0;
    let n = 0;
    update((s) => {
      const have = new Set();
      kinds.forEach((k) => s.diet[k].forEach((r) => have.add(`${k}:${r.id}`)));
      fresh.forEach(([k, r]) => { if (!have.has(`${k}:${r.id}`)) { s.diet[k].push(r); n++; } });
      const left = dietOut(s).filter((m) => !marks.has(m));
      if (left.length) s.dietOut = left;
      else delete s.dietOut;
    });
    return n;
  }
  /* 戻すファイルの印へ、いま記録にある行を当てます（fillTodoOut と同じ。無ければ印のまま）。 */
  function fillDietOut(next, s) {
    const marks = dietOut(next);
    if (!marks.length) return;
    const left = [];
    marks.forEach((m) => {
      const at = m.indexOf(":");
      const k = m.slice(0, at);
      const id = m.slice(at + 1);
      const mine = ((s.diet && s.diet[k]) || []).find((r) => r && r.id === id);
      if (mine && next.diet && Array.isArray(next.diet[k])) next.diet[k].push(JSON.parse(JSON.stringify(mine)));
      else left.push(m);
    });
    if (left.length) next.dietOut = left;
    else delete next.dietOut;
  }

  /* ---- Google からの取り込み（js/google-import.js。docs/todo-items.md「Google 取り込み」） ----
     入れた記録は gid（元の ID）と gbatch（取り込みを始めた時刻）を持つ。gid が同じものは二度目に飛ばし、
     gbatch で束ごと元に戻す。一回の update で全部入れる（addTodo を件数ぶん呼ぶと順番の振り直しが重い）。 */
  function googleIds() {
    return new Set(get().todos.filter((t) => t.gid).map((t) => t.gid));
  }
  function importGoogle(list, batch) {
    const recs = (list || []).map((x) => buildTodo({ ...x, gbatch: batch })).filter(Boolean);
    if (!recs.length) return 0;
    update((s) => {
      const top = topOrder(s) - recs.length + 1;
      recs.forEach((r, i) => { r.order = top + i; });
      s.todos.unshift(...recs);
    });
    return recs.length;
  }
  /** 束ごと元に戻す。取り込んだあとに直したものは残す。 */
  function unimportGoogle(batch) {
    let gone = 0, kept = 0;
    update((s) => {
      s.todos = s.todos.filter((t) => {
        if (t.gbatch !== batch) return true;
        if (t.editedAt && t.editedAt > batch) { kept++; return true; }
        gone++;
        return false;
      });
    });
    return { gone, kept };
  }
  function googleBatches() {
    const m = new Map();
    get().todos.forEach((t) => { if (t.gbatch) m.set(t.gbatch, (m.get(t.gbatch) || 0) + 1); });
    return [...m].map(([batch, n]) => ({ batch, n })).sort((a, b) => (a.batch < b.batch ? 1 : -1));
  }

  /* ---------------- 暦の見かたは、タブごとに ----------------

     長らく settings.calOpen ひとつを三つの画面で分け合っていました。
     ところが見たい単位は画面ごとに違います——ダイエットは月ぜんぶを
     眺めたいが、やることは今週だけでいい、というように。一つの札を
     分け合っていると、片方を月にした瞬間もう片方も月になります。

     出す・しまうも同じで、画面ごとに持ちます。暦が無いほうが広く使える
     画面があるので。 */


  /* **→ 2026年9月27日から、全タブで一つに戻しました**（docs/shared-header.md）。
     上の帯と暦を全タブで同じ一つにする作りでは、席を移っても暦が動いては
     いけません——タブごとに段が違えば、移ったとたんに暦が伸び縮みします。

     札は新しく `settings.calAll` に一つ。**タブごとの `calBy` は消さずに
     残し、読まなくなるだけ**です（戻したくなったら、ここを戻せば元どおり）。
     `calAll` をまだ持っていない保存は、これまでのやることの見かたから
     始めます——いちばん開く画面の見かたが、いきなり変わらないように。
     引数の `tab` は、呼ぶ側を書き換えずに済むよう受けたまま使いません。 */
  function calPrefsOf(s, key) {
    const by = (s.calBy && typeof s.calBy === "object") ? s.calBy : {};
    const one = (by[key] && typeof by[key] === "object") ? by[key] : {};
    return {
      /* 月ぜんぶを出すか（false なら今週だけ）。古い calOpen は、まだ
         自分の札を持っていない画面の初期値として使います——これまでの
         見かたが、いきなり変わらないように。 */
      open: one.open === undefined ? s.calOpen === true : one.open === true,
      // 暦そのものを出すか。既定は出す。
      shown: one.shown === undefined ? true : one.shown === true,
    };
  }

  function calPrefs(tab) {
    const s = get().settings;
    const base = calPrefsOf(s, "todo");
    const all = (s.calAll && typeof s.calAll === "object") ? s.calAll : null;
    if (!all) return base;
    return {
      open: typeof all.open === "boolean" ? all.open : base.open,
      shown: typeof all.shown === "boolean" ? all.shown : base.shown,
    };
  }

  function setCalPref(tab, patch) {
    const cur = calPrefs(tab);
    update((s) => {
      s.settings.calAll = { open: cur.open, shown: cur.shown, ...patch };
    });
  }

  /* 体重のグラフの期間。開くたびに 7日 に戻ると、30日で見ている人は
     毎回押し直すことになります。見かたは持ち物なので、覚えます。

     既定は 7日のまま。読むほうで値を絞ってあるので、古い保存（この札を
     持っていない）も、知らない値が入っていても既定に落ちます——
     `reconcile()` を通さずに済むのは、そのためです。 */
  const DIET_RANGES = [0, 7, 30, 90, 365];

  function dietRange() {
    const v = get().settings.dietRange;
    return DIET_RANGES.includes(v) ? v : 7;
  }

  function setDietRange(days) {
    const v = Number(days);
    if (!DIET_RANGES.includes(v)) return;
    update((s) => { s.settings.dietRange = v; });
  }

  /* ---------------- 中の段取り ---------------- */

  /** 手順を丸ごと差し替えます（並べ替え・書き直し・足す・消すの全部）。
      消えた手順ぶんの日ごとの印（下の subState）も、ここで一緒に
      片づけます——残しておいても二度と読まれない、ただのゴミなので。 */
  function setSubs(id, subs) {
    update((s) => {
      const t = s.todos.find((x) => x.id === id);
      if (!t) return;
      t.subs = cleanSubs(subs, t.subs);
      if (t.subState && Object.keys(t.subState).length) {
        const ids = new Set(t.subs.map((x) => x.id));
        const next = {};
        Object.keys(t.subState).forEach((day) => {
          const row = {};
          Object.keys(t.subState[day]).forEach((subId) => {
            if (ids.has(subId)) row[subId] = t.subState[day][subId];
          });
          if (Object.keys(row).length) next[day] = row;
        });
        t.subState = next;
      }
    });
  }

  /** 手順ひとつの、いまの済み方を返します。単発の用事は t.subs をそのまま
      見ますが、繰り返す用事は day 基準の上書き（t.subState）を見ます。

      繰り返しの記録は1件だけで、先の日には fallsOn() が「出す」と
      答えるだけです（store.js 冒頭の fallsOn の但し書き）。そこへ
      素直に t.subs を出すと、今日チェックした手順が明日の同じ行にも
      チェック済みで出てしまいます——今日と明日以降が、同じ手順の状態を
      指しているからです。subState はその手順ぶんだけ日で分けた、薄い
      上書きです（用事そのものは増やしません。据え置き）。 */
  function subStatus(t, sub, day) {
    if (t && t.repeat && day) {
      const v = t.subState && t.subState[day] && t.subState[day][sub.id];
      return { done: v === "done", skipped: v === "skipped" };
    }
    return { done: !!(sub && sub.done), skipped: !!(sub && sub.skipped) };
  }

  function setSubState(t, day, subId, value) {
    if (!t.subState) t.subState = {};
    if (!t.subState[day]) t.subState[day] = {};
    if (value) t.subState[day][subId] = value;
    else delete t.subState[day][subId];
    if (!Object.keys(t.subState[day]).length) delete t.subState[day];
  }

  /** 手順ひとつを、済んだ／まだに切り替えます。スキップとは同時に立ちません。
      繰り返す用事で day を渡すと、その日だけの上書きになります
      （subStatus の但し書きを見ること）。 */
  function toggleSub(id, subId, day) {
    const keep = subsSnap(id);
    update((s) => {
      const t = s.todos.find((x) => x.id === id);
      const sub = t && (t.subs || []).find((x) => x.id === subId);
      if (!sub) return;
      if (t.repeat && day) {
        const cur = subStatus(t, sub, day);
        setSubState(t, day, subId, cur.done ? null : "done");
        return;
      }
      sub.done = !sub.done;
      if (sub.done) sub.skipped = false;
    });
    return syncParentDone(id, day, keep);
  }

  /** 手順ひとつを、できなかった／まだに切り替えます（長押し）。完了とは
      同時に立ちません。day の扱いは toggleSub と同じです。 */
  function toggleSubSkip(id, subId, day) {
    const keep = subsSnap(id);
    update((s) => {
      const t = s.todos.find((x) => x.id === id);
      const sub = t && (t.subs || []).find((x) => x.id === subId);
      if (!sub) return;
      if (t.repeat && day) {
        const cur = subStatus(t, sub, day);
        setSubState(t, day, subId, cur.skipped ? null : "skipped");
        return;
      }
      sub.skipped = !sub.skipped;
      if (sub.skipped) sub.done = false;
    });
    return syncParentDone(id, day, keep);
  }

  /** 手順を触ったその拍で、親の済み方を合わせます。全部片づいた
      （できた／できなかった、どちらでも）ら親も完了、そうでなくなったら
      親も未完了へ——手順を触っていないとき（親の完了ボタンを直接押した
      とき）はここを通らないので、サブタスクが残っていても手動で完了に
      できることは変わりません。
      親を済ませたときだけ toggleTodo の返り（元に戻すは、最後に押した手順ごと戻す）を、ほかは null を返す。 */
  function syncParentDone(id, day, keep) {
    const t = getTodo(id);
    if (!t) return null;
    const sc = subCount(t, day);
    if (!sc.total) return null;
    if (sc.done === sc.total && !t.done) {
      const res = toggleTodo(id);
      return { ...res, undo: () => { res.undo(); restoreSubs(id, keep); } };
    }
    if (sc.done < sc.total && t.done) toggleTodo(id);
    return null;
  }
  /* 手順を押す前の印の控え（くり返しを済ませると t.subs は空に戻るので、戻すときに要る）。 */
  function subsSnap(id) {
    const t = getTodo(id);
    return t ? JSON.parse(JSON.stringify({ subs: t.subs || [], subState: t.subState || {} })) : null;
  }
  function restoreSubs(id, keep) {
    if (!keep) return;
    update((s) => {
      const t = s.todos.find((x) => x.id === id);
      if (!t) return;
      t.subs = keep.subs;
      t.subState = keep.subState;
    });
  }

  /** 残りいくつか。{done, total}。手順が無ければ total は 0。
      「片が付いた」数なので、スキップも分子に数えます——見た目に印は
      ついているのに帯だけ進んでいない、という食い違いを避けるためです。
      繰り返す用事は day を渡すこと（渡さないと、まだ何もしていない
      扱いになります——用事そのものの subs は据え置きなので）。 */
  function subCount(t, day) {
    const subs = (t && t.subs) || [];
    const done = subs.filter((s) => {
      const st = subStatus(t, s, day);
      return st.done || st.skipped;
    }).length;
    return { done, total: subs.length };
  }

  /* ---------------- その日にあったこと（Daily Log の材料） ----------------

     **写しません。引きます。**

     その日の Daily Log は、新しい入れものではありません。すでにどこかに
     ある記録を、その日ぶんだけ集めて並べた**眺め**です。だから、

       ・二重に出ることが構造上ありません（元をひとつずつ読むだけなので）
       ・Daily 側から元を壊せません（Daily は何も持っていないので）
       ・「どちらが本物か」が生まれません（本物はいつも元のほうです）

     写しを作る道を選ぶと、この三つを自分で守りつづけることになります。
     ——守れなかったときに、黙って壊れる種類の約束です。

     返すのは読み取り専用の並びで、id は**元のid**です。押したときに元へ
     辿れるように（消すのも直すのも、元の関数へ回します）。 */

  /* 時刻つきの記録が「何日のことか」。

     **dayKeyOf は使えません。** あれは文字列の頭10文字を切るだけで、
     doneAt / checkedAt は UTC の ISO（today() が toISOString を返す）です。
     一方その日を指す鍵（todayKey）はローカルの日付。日本時間だと9時間
     ずれるので、朝に済ませたものが前の日へ回り、時刻も9時間ずれて出て
     いました。時刻を持つ値は、いったんローカルの日時に直してから数えます。

     日付だけの値（積み上げの date は "YYYY-MM-DD"）はそのまま通します
     ——あれは初めからローカルの日付なので、Date に通すとかえってずれます。 */
  function dayOfStamp(v) {
    const str = String(v || "");
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    /* 直した答えは覚えておきます（docs/motion.md の「押した一拍を軽く」）。ひと月の
       まとめは、その月の日ごとに記録ぜんぶを日に直すので、同じ字を何万回も直していました
       （daily へ移るたびに 約30ms。1年ぶんの記録・CPU 1倍）。 */
    const memo = stampMemo();
    let key = memo.get(str);
    if (key === undefined) {
      key = KN.util.dayKey(new Date(str)) || dayKeyOf(str);
      memo.set(str, key);
    }
    return key;
  }
  /* 覚えた答えは、端末の時刻帯で決まります（同じ時刻でも、日本とよそでは日が違う）。
     時刻帯が変わったら（旅先）、忘れてから数え直します。見るのは一秒に一度。
     `let state = load()` より先に呼ばれても落ちないよう、置き場は関数そのものに
     （下に const で置くと TDZ。CLAUDE.md の「コードの罠」）。 */
  function stampMemo() {
    const m = stampMemo;
    const now = Date.now();
    if (!m.map || now - m.at > 1000) {
      const tz = new Date().getTimezoneOffset();
      if (!m.map || m.tz !== tz || m.map.size > 50000) { m.map = new Map(); m.tz = tz; }
      m.at = now;
    }
    return m.map;
  }

  function dayFeed(day) {
    const key = dayKeyOf(day);
    const s = get();
    const out = [];

    /* ① その日に済ませた「やること」。ただし一度きりのものだけです。

       毎朝・毎晩の繰り返しは入れません。毎日必ず並ぶので、日記の側は
       「歯みがき」「洗濯」で埋まってしまい、その日にしかなかったことが
       埋もれます。日記に残したいのは「その日のこと」で、いつもと同じこと
       ではありません。繰り返しそのものの動きは、これまでどおりです
       ——やることタブでは変わらず出て、済ませられます。

       写し（trace）も同じ理由で外します。写しは繰り返しを済ませたときに
       できるものなので、入れれば結局、毎日の同じ用事が並びます。 */
    s.todos.forEach((t) => {
      if (!t.done && !t.archived) return;
      if (t.repeat || t.trace) return;
      /* 前は、積み上げと結んだ活動をここで外していた（二度並べない）。積み上げを出さなくなったので、ここが言う。 */
      const at = todoClosedAt(t);
      if (!at || dayOfStamp(at) !== key) return;
      out.push({ src: "todo", id: t.id, at, title: t.title, icon: t.icon || null,
                 minutes: t.minutes || null, repeat: false, trace: false });
    });

    /* 積み上げ（`archive.entries`）は出さない（2026年10月12日にやめた。一冊のノートへ。docs/thinking.md）。 */

    /* ③ その日に買ったもの。 */
    (s.items || []).forEach((i) => {
      if (!i.checked || !i.checkedAt) return;
      if (dayOfStamp(i.checkedAt) !== key) return;
      const p = s.products.find((x) => x.id === i.productId);
      out.push({ src: "item", id: i.id, at: i.checkedAt,
                 title: (p && p.name) || "", icon: (p && p.icon) || null });
    });

    /* 時刻の順に。時刻を持たないものは、その日の頭に来ます。 */
    return out.sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")));
  }

  /* ---------------- ひと月のまとめ ----------------

     Daily Log と**同じ材料**から作ります（dayFeed をその月ぶん回すだけ）。
     別の数え方を持たせると、まとめと日々の並びが食い違ったときに、
     どちらが本当か決められなくなります。

     数えるのは、あったことだけです。割合も、続いた日数も、先月との比べも
     出しません——この画面が答えるのは「あの月はどんな月だったか」で、
     良し悪しではないので（daily-rules.js が、その器を持っていないことを
     見張っています）。 */
  function monthDigest(ym) {
    const key = String(ym || "").slice(0, 7);
    const bySrc = { todo: 0, entry: 0, item: 0 };
    const daysWith = [];
    let total = 0;

    const [y, m] = key.split("-").map(Number);
    if (!y || !m) return { daysWith, bySrc, total };

    const last = new Date(y, m, 0).getDate();
    for (let d = 1; d <= last; d++) {
      const day = `${key}-${String(d).padStart(2, "0")}`;
      const feed = dayFeed(day);
      if (!feed.length) continue;
      daysWith.push(day);
      total += feed.length;
      feed.forEach((f) => { if (bySrc[f.src] != null) bySrc[f.src] += 1; });
    }

    /* 地の文（日記）だけ書いた日も「記録のあった日」です。 */
    (get().archive.days || []).forEach((row) => {
      if (String(row.date || "").slice(0, 7) !== key) return;
      if (!String(row.memo || "").trim() && !memoOut(row)) return;
      if (!daysWith.includes(row.date)) daysWith.push(row.date);
    });
    daysWith.sort();
    return { daysWith, bySrc, total };
  }

  /* ---------------- 買うものを、その日の予定に ----------------

     ★を付けたものは「今回の買い物」です。それは買うもの側の話で、
     **いつ行くか**は予定側の話——別のことなので、二重に持たせません。
     予定に置くのは「買い物へ行く」という一件だけで、何を買うかは
     買うもののほうがずっと持ちつづけます。数も、そちらを数えます
     （写しておくと、★を足した瞬間に古くなるので）。 */

  /** いま★が付いていて、まだ買っていないものの数。 */
  function tripCount() {
    return get().items.filter((i) => i.fav && !i.checked).length;
  }

  /** その日に置いた「買い物へ行く」。無ければ null。 */
  function tripTodo(day) {
    return get().todos.find((t) => t.shop && t.due === day && !t.archived && !t.trace) || null;
  }

  /** その日の予定に置きます。すでにあれば、そのまま返します。 */
  function planTrip(day, minutes = 60) {
    const had = tripTodo(day);
    if (had) return had;
    return addTodo({ title: "買い物へ行く", due: day, minutes, shop: true });
  }

  /** 予定から外します。外せたら true。 */
  function unplanTrip(day) {
    const t = tripTodo(day);
    if (!t) return false;
    update((s) => { s.todos = s.todos.filter((x) => x.id !== t.id); });
    return true;
  }

  function getTodo(id) { return get().todos.find((t) => t.id === id) || null; }

  function updateTodo(id, patch, opts) {
    /* 置き直しの控え（3.0 の B2）。opts.slip は "carry"／"passed"／"hand"、false で書かない。
       渡さなければ、やる日を後ろへ動かしたときだけ "hand"。 */
    const slipHow = opts && "slip" in opts ? opts.slip : undefined;
    update((s) => {
      const t = s.todos.find((x) => x.id === id);
      if (!t) return;
      const dueWas = t.due || null;
      const timeWas = t.time || null;
      if ("title" in patch) t.title = String(patch.title || "").trim() || t.title;
      if ("due" in patch) t.due = /^\d{4}-\d{2}-\d{2}$/.test(patch.due) ? patch.due : null;
      /* 五つの状態（3.0 の B1）。日を決めたら待つ・いつかから外れ、日を外して「これから」へ
         入れたら見直す日を書く（どちらも状態は保存しない。due と shelf から読む）。 */
      if ("due" in patch && t.due && t.shelf) { t.shelf = null; t.waitFor = null; }
      if ("due" in patch && !t.due && dueWas && !t.repeat) t.review = reviewFrom(null);
      /* 手が入った時刻（見直す日の読み替え・C1 のすすめに使う）。 */
      t.editedAt = stamp();
      const later = "due" in patch && dueWas && t.due && t.due > dueWas;
      const how = slipHow === undefined ? (later ? "hand" : null) : slipHow;
      if (how && !t.repeat && !t.trace) pushSlip(t, how, dueWas, timeWas);
      if ("repeat" in patch) {
        t.repeat = cleanRepeat(patch.repeat);
      }
      if ("repeat" in patch || "repeatEvery" in patch) {
        t.repeatEvery = t.repeat === "after"
          ? cleanEvery("repeatEvery" in patch ? patch.repeatEvery : t.repeatEvery) : null;
      }
      /* 時刻と毎朝・毎晩は両立する（buildTodo の但し書き）。 */
      if ("time" in patch) {
        t.time = KN.util.isTime(patch.time) ? patch.time : null;
      }
      // 日か時刻を自分で決め直したら、もう「運んできたもの」ではない（段3）。
      if (("due" in patch || "time" in patch) && t.carried) delete t.carried;
      if ("part" in patch) t.part = cleanPart(patch.part);
      if (!t.due) { t.part = null; t.time = null; }
      fixBookend(t);
      if ("deadline" in patch) {
        t.deadline = /^\d{4}-\d{2}-\d{2}$/.test(patch.deadline) ? patch.deadline : null;
      }
      if ("repeatDays" in patch) t.repeatDays = cleanDays(patch.repeatDays);
      if ("repeatNth" in patch) t.repeatNth = cleanNth(patch.repeatNth);
      if ("memo" in patch) t.memo = String(patch.memo || "");
      if ("flagged" in patch) t.flagged = !!patch.flagged;
      if ("minutes" in patch) t.minutes = cleanMinutes(patch.minutes);
      if ("lead" in patch) t.lead = cleanLead(patch.lead);
      /* 出る時刻は時刻に付くもの（段7）。時刻が外れたら一緒に外す
         ——あとで別の時刻を付けたとき、前の「前に30分」が黙って蘇らないように。 */
      if (!t.time) t.lead = null;
      if ("icon" in patch) t.icon = cleanIcon(patch.icon);
      if ("act" in patch) {
        const a = actField(patch.act).act;
        if (a) t.act = a; else delete t.act;
      }
      if ("social" in patch) {
        const ln = linkField(patch.social).social;
        if (ln) t.social = ln; else delete t.social;
      }
      /* 足す欄（planField）。渡されたものを入れ替え、日やくり返しが変わって成り立たなくなったもの
         （終わりの日が due より前・毎週でない◯週ごと）も一緒に落とす。 */
      const PLAN = ["kind", "side", "endDay", "repeatWeeks", "weekMark"];
      const merged = { ...t };
      /* 日だけを動かしたら、何日にもまたがる予定は長さのまま動く（終わりの日を置いていくと、越えた途端に一日の予定になる）。 */
      if (t.endDay && t.due && dueWas) merged.endDay = KN.util.shiftDay(t.endDay, KN.util.daysUntil(t.due) - KN.util.daysUntil(dueWas));
      PLAN.forEach((k) => { if (k in patch) merged[k] = patch[k]; });
      const plan = planField(merged);
      PLAN.forEach((k) => { if (k in plan) t[k] = plan[k]; else delete t[k]; });
    });
  }

  /**
   * くり返しの用事を直すとき、どこまで効かせるか。
   *   "this"   … この回だけ。この日の一件を単発の写しに分け、くり返しのほうはその日を飛ばす
   *   "future" … 以後すべて（これまでの updateTodo + setSubs と同じ。過ぎた日の跡は触らない）
   *   "all"    … これまでも含めて全部。過ぎた日の跡（同じ題・区分の trace）にも題・メモ・時刻・
   *              長さ・絵・旗・手順の字を写す（済みの印・日・済ませた時刻は触らない）
   * @returns {() => void} 直す前に戻す手（作った写しは消し、書き換えた記録は元へ）。
   */
  function editRepeating(id, patch, subs, scope, day) {
    const live = getTodo(id);
    if (!live) return () => {};
    const before = JSON.parse(JSON.stringify(live));   // 生きた記録は直すと変わるので控えを取る
    const snap = new Map();
    const keep = (t) => { if (t && !snap.has(t.id)) snap.set(t.id, JSON.parse(JSON.stringify(t))); };
    keep(before);
    let made = null;
    if (scope === "this" && before.repeat && day) {
      made = uid("t");
      const src = JSON.parse(JSON.stringify(before));
      const sub0 = (before.subs || []);
      const copy = {
        ...src, id: made, repeat: null, repeatDays: [], repeatNth: null, repeatEvery: null,
        skipDays: [], subState: {}, notifiedFor: null, trace: false, done: false, doneAt: null, skipped: false,
        archived: false, archivedAt: null,
        due: day,
        subs: sub0.map((x) => { const st = subStatus(before, x, day); return { ...x, done: st.done, skipped: st.skipped }; }),
      };
      delete copy.carried;
      update((s) => {
        const t = s.todos.find((x) => x.id === id);
        if (!t) return;
        s.todos.push(copy);
        t.skipDays = cleanSkipDays((t.skipDays || []).concat(day));
        if (t.due && t.skipDays.includes(t.due)) {
          let d = t.due;
          for (let i = 0; i < 400; i++) {
            d = nextDue({ ...t, due: d });
            if (!t.skipDays.includes(d)) break;
          }
          t.due = d;
        }
      });
      const p = { ...patch };
      ["repeat", "repeatDays", "repeatNth", "repeatEvery"].forEach((k) => delete p[k]);
      updateTodo(made, { ...p, repeat: null });
      if (subs) setSubs(made, subs);
    } else {
      updateTodo(id, patch);
      if (subs) setSubs(id, subs);
      if (scope === "all") {
        const after = getTodo(id);
        const keepIds = new Set((after.subs || []).map((x) => x.id));
        const names = new Map((after.subs || []).map((x) => [x.id, x.title]));
        const traces = get().todos.filter((t) => t.trace && !t.repeat
          && t.title === before.title && t.part === before.part);
        traces.forEach(keep);
        update((s) => {
          s.todos.forEach((t) => {
            if (!snap.has(t.id) || t.id === id) return;
            t.title = after.title; t.memo = after.memo; t.flagged = after.flagged;
            t.minutes = after.minutes; t.icon = after.icon; t.part = after.part;
            t.time = t.due ? after.time : null; t.lead = t.time ? after.lead : null;
            if ("social" in patch) { if (after.social) t.social = JSON.parse(JSON.stringify(after.social)); else delete t.social; }
            t.subs = (t.subs || []).filter((x) => keepIds.has(x.id))
              .map((x) => ({ ...x, title: names.get(x.id) }));
          });
        });
      }
    }
    return () => update((s) => {
      if (made) s.todos = s.todos.filter((t) => t.id !== made);
      s.todos = s.todos.map((t) => snap.get(t.id) || t);
    });
  }

  /** @returns {() => void} puts it back, in its place. */
  function removeTodo(id) {
    return takeOut("todos", id);
  }

  /** The day after this one for a repeating todo, counted from the due date. */
  function nextDue(todo) {
    const U = KN.util;
    const from = todo.due || U.todayKey();

    /* Counted from the due date, then walked forward past any dates already
       gone: ticking off a bin day three weeks late should set the next one to
       the coming week, not to a date still in the past. */
    /* 「済ませてから◯日」は、暦ではなく**済ませた日**から数えます。
       次の日は済ませたその日（今日）＋◯日——予定より早く済ませても、
       遅れて済ませても、そこから数え直すのがこの種類の意味です。 */
    if (todo.repeat === "after") return U.shiftDay(U.todayKey(), cleanEvery(todo.repeatEvery));

    let next = from;
    const step = () => {
      if (todo.repeat === "daily") { next = U.shiftDay(next, 1); return; }

      if (todo.repeat === "weekly") {
        const days = todo.repeatDays || [];
        // 「毎週 火・金」 is two bin days a week, not one every seven — so the
        // next one is the next named day, which may be two days away.
        // 「◯週ごと」は、休みの週を飛ばして次に立つ日（数えるのは fallsOn と同じく due の週から）。
        const w = todo.repeatWeeks || 1;
        if (w > 1) {
          const rule = { ...todo, skipDays: [] };
          for (let i = 1; i <= 7 * w + 7; i++) {
            const cand = U.shiftDay(next, i);
            if (fallsOn(rule, cand)) { next = cand; return; }
          }
        }
        if (days.length) {
          for (let i = 1; i <= 7; i++) {
            const cand = U.shiftDay(next, i);
            if (days.includes(U.dayOfWeek(cand))) { next = cand; return; }
          }
        }
        next = U.shiftDay(next, 7);
        return;
      }

      /* 毎年は同じ月日。2月29日は、うるう年まで飛ばします（毎月と同じく丸めない）。 */
      if (todo.repeat === "yearly") {
        const [m, d] = (todo.due || next).slice(5).split("-").map(Number);
        for (let y = Number(next.slice(0, 4)) + 1, i = 0; i < 8; i++, y++) {
          if (new Date(y, m - 1, d).getDate() === d) { next = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`; return; }
        }
        next = U.shiftMonth(next, 12);
        return;
      }

      /* 「第2火曜」 is not a date: it moves every month, so the next one is
         worked out in the next month rather than added to this one. A month
         with no fifth Tuesday is skipped rather than rounded. */
      const nth = todo.repeatNth;
      if (nth) {
        const d = U.dayDate(next) || new Date();
        for (let m = 1; m <= 12; m++) {
          const probe = new Date(d.getFullYear(), d.getMonth() + m, 1);
          const key = U.nthWeekdayOf(probe.getFullYear(), probe.getMonth(), nth.nth, nth.weekday);
          if (key && key > next) { next = key; return; }
        }
      }
      /* 日にちの毎月は丸めない（fallsOn と同じ）。31日の用事は、31日の無い月を飛ばす。前は月末へ丸めていて、
         済ませた拍に due が 30日・28日へ移り、以後ずっとその日に立っていた（2026年11月26日の点検）。 */
      if (!nth && todo.repeat === "monthly") {
        const dd = Number(String(todo.due || next).slice(8, 10));
        const d = U.dayDate(next);
        for (let m = 1; d && dd && m <= 12; m++) {
          const probe = new Date(d.getFullYear(), d.getMonth() + m, dd);
          if (probe.getDate() === dd) { next = U.dayKey(probe); return; }
        }
      }
      next = U.shiftMonth(next, 1);
    };

    step();
    let guard = 0;
    while (U.daysUntil(next) < 0 && guard++ < 500) step();
    return next;
  }

  /**
   * その用事が、その日に立つか。
   *
   * くり返しの用事は記録としては**一件**で、`due` は「次にやる日」（`due === day` では一日にしか出ない）。
   *
   * ここは**出す／出さない**を答えるだけで、記録は増やしません。日ごとの
   * 控えを作り始めると、済ませた印をどちらに付けるかという問題が生まれて、
   * 二重管理になります（Daily Log を「写さず引く」ことにしたのと同じ理由）。
   *
   * **function 宣言**にしてあります。この下の load() の道からは呼びませんが、
   * 上の cleanMinutes に書いてあるとおり、ここは const を置くと静かに
   * 落ちる場所なので、揃えておきます。
   */
  function fallsOn(todo, day) {
    const U = KN.util;
    if (!todo || !day) return false;
    if (!todo.repeat) return todo.due === day;
    if (todo.skipDays && todo.skipDays.includes(day)) return false;
    // くり返しは「その日から」。始まる前の日には立ちません。
    if (!todo.due || day < todo.due) return todo.due === day;
    if (todo.due === day) return true;

    /* 「済ませてから◯日」の次は、済ませるまで決まりません。先の日に
       「たぶんこの日」と立てると、済ませた日しだいで嘘になるので、
       立つのは次にやる日（due）だけです。 */
    if (todo.repeat === "after") return false;

    if (todo.repeat === "daily") return true;

    if (todo.repeat === "weekly") {
      const days = todo.repeatDays || [];
      // 「◯週ごと」（隔週＝2）。休みの週には立たない。週は月曜はじまりで数える（設定の週の頭に左右されない）。
      if (todo.repeatWeeks > 1 && weeksApart(todo.due, day) % todo.repeatWeeks) return false;
      if (days.length) return days.includes(U.dayOfWeek(day));
      // 曜日を選んでいない「毎週」は、due と同じ曜日。
      return U.dayOfWeek(day) === U.dayOfWeek(todo.due);
    }

    if (todo.repeat === "monthly") {
      const nth = todo.repeatNth;
      if (nth) {
        const d = U.dayDate(day);
        if (!d) return false;
        return U.nthWeekdayOf(d.getFullYear(), d.getMonth(), nth.nth, nth.weekday) === day;
      }
      // 「第◯曜日」でない毎月は、due と同じ日にち。月末の丸めはしません
      // ——31日の用事が、30日しかない月に勝手に生えないように。
      return day.slice(8) === todo.due.slice(8);
    }

    if (todo.repeat === "yearly") return day.slice(5) === todo.due.slice(5);

    return false;
  }

  /** くり返しの**予定**が、過ぎたその日に立っていたか。日が変わると due は次の回へ進み（rescheduleOverdue）、過ぎた回は
      どこにも残らないので、いまの決まりを前へたどって引く（写しは作らない）。始まりの日は持っていないので、作った日から。
      「済ませてから◯日」は前の回が決まらない。 */
  function fellOn(todo, day) {
    if (!todo || todo.kind !== "event" || !todo.repeat || todo.repeat === "after" || !todo.due || !day) return false;
    if (day >= todo.due || day >= KN.util.todayKey() || day < (toDayKey(todo.createdAt) || todo.due)) return false;
    // 決まりをそのまま読めるよう、ずっと前の同じ回を due と見なす（◯週ごとの刻みは崩さない）。
    const far = todo.repeat === "weekly" ? KN.util.shiftDay(todo.due, -7 * (todo.repeatWeeks || 1) * 600) : "1990" + todo.due.slice(4);
    return fallsOn({ ...todo, due: far }, day);
  }

  /** 二つの日の、月曜はじまりの週の隔たり（b が後なら正）。 */
  function weeksApart(a, b) {
    const mon = (k) => {
      const [y, m, d] = k.split("-").map(Number);
      const n = Date.UTC(y, m - 1, d) / 864e5;
      return n - ((new Date(n * 864e5).getUTCDay() + 6) % 7);
    };
    return Math.round((mon(b) - mon(a)) / 7);
  }

  /** 今週の印が、いまの週のものか（weekMark）。週が変われば、書き換えずに外れたと読む。 */
  function inWeek(t, day) {
    const U = KN.util;
    return !!(t && t.weekMark) && U.weekOf(t.weekMark).from === U.weekOf(day || U.todayKey()).from;
  }

  /** The first day on or after `from` that the repeat rule actually falls on. */
  function snapToRule(todo, from) {
    const U = KN.util;
    if (!from) return from;
    if (todo.repeat === "weekly" && (todo.repeatDays || []).length) {
      for (let i = 0; i <= 7; i++) {
        const cand = U.shiftDay(from, i);
        if (todo.repeatDays.includes(U.dayOfWeek(cand))) return cand;
      }
    }
    if (todo.repeat === "monthly" && todo.repeatNth) {
      const d = U.dayDate(from) || new Date();
      for (let m = 0; m <= 12; m++) {
        const probe = new Date(d.getFullYear(), d.getMonth() + m, 1);
        const key = U.nthWeekdayOf(probe.getFullYear(), probe.getMonth(),
          todo.repeatNth.nth, todo.repeatNth.weekday);
        if (key && key >= from) return key;
      }
    }
    return from;
  }

  /**
   * Tick a todo off, or put it back.
   *
   * A repeating one is never finished: ticking it moves it to its next day and
   * leaves it on the list, which is the whole point of 「毎週」. Undo has to
   * know which of the two happened, so it is handed back rather than guessed.
   *
   * @returns {{repeated: boolean, due: string|null, undo: () => void}}
   */
  function toggleTodo(id, skip) {
    const before = getTodo(id);
    if (!before) return { repeated: false, due: null, undo: () => {} };
    const was = { done: before.done, doneAt: before.doneAt, due: before.due };
    const repeating = !before.done && !!before.repeat;
    const due = repeating ? nextDue(before) : before.due;

    /* 繰り返すものを済ませたら、その日に「やった」の写し（単発の done）を一件残す。元は次の日へ。アーカイブには入れない。 */
    const traceId = repeating ? uid("t") : null;
    /* 「済ませてから◯日」を先の日で早めに済ませたら、やった跡は**済ませた
       今日**に残します（次もそこから数えるので、跡と数え始めを揃える）。 */
    const todayK = KN.util.todayKey();
    const traceDay = before.repeat === "after" && before.due && before.due > todayK
      ? todayK : before.due;

    update((s) => {
      const t = s.todos.find((x) => x.id === id);
      if (!t) return;
      if (repeating) {
        if (t.due) {
          s.todos.push({
            ...t,
            id: traceId,
            due: traceDay,       // 済ませた、その日のぶん
            repeat: null, repeatDays: [], repeatNth: null, repeatEvery: null,
            notifiedFor: null,
            done: true,
            doneAt: today(),
            archived: false, archivedAt: null,
            trace: true,
            /* その日の手順の印（subState）を、写しの subs に一度だけ焼き込む。以後は subs を読む。 */
            subs: (t.subs || []).map((x) => {
              const st = subStatus(t, x, t.due);
              return { ...x, done: st.done, skipped: st.skipped };
            }),
            subState: {},
            order: (t.order || 0),
          });
        }
        t.due = due;
        t.done = false;
        t.doneAt = null;
        /* 翌日へ行くほうは、手順の印をまっさらに（手順そのものは残す）。 */
        t.subs = (t.subs || []).map((x) => ({ ...x, done: false, skipped: false }));
      } else {
        t.done = !t.done;
        t.doneAt = t.done ? today() : null;
        if (!t.done) t.skipped = false;
        // Un-ticking is 「まだだった」, which also means it is back on the list.
        if (!t.done) { t.archived = false; t.archivedAt = null; }
      }
    });

    /* お礼・お返しの用事は、贈り物の欄も一緒に進める・戻す（social-todo.js の advance。「できなかった」では動かさない）。 */
    const gave = !skip && !before.skipped && before.social && before.social.of && KN.socialTodo ? KN.socialTodo.advance(before, !was.done) : null;
    const doneId = was.done ? null : repeating ? (before.due ? traceId : null) : id;
    return {
      repeated: repeating,
      due: repeating ? due : null,
      /* 済ませた時刻を直すときの宛先（くり返しなら、その日に残した写し）。 */
      doneId,
      undo: () => {
        update((s) => {
          const t = s.todos.find((x) => x.id === id);
          if (!t) return;
          t.done = was.done;
          t.doneAt = was.doneAt;
          t.due = was.due;
          // 戻すなら、やった記録も一緒に取り消します。
          if (traceId) s.todos = s.todos.filter((x) => x.id !== traceId);
        });
        if (gave) gave();
      },
    };
  }

  /** 長押し＝「できなかった」（−）として終わらせる。済ませたときと同じく一覧から消え、記録に − で残る。
      くり返しは、その日の一回だけ（写しに印）。toggleTodo の戻り値と同じ形を返す（undo が印も外す）。 */
  function skipTodo(id) {
    const before = getTodo(id);
    if (!before || before.done) return null;
    const res = toggleTodo(id, true);
    const target = res.repeated ? res.doneId : id;
    if (target) update((s) => { const t = s.todos.find((x) => x.id === target); if (t) t.skipped = true; });
    return { ...res, skipped: true, undo: () => { res.undo(); update((s) => { const t = s.todos.find((x) => x.id === id); if (t) t.skipped = false; }); } };
  }

  /* ---------------- 活動（3.0 の A1。docs/roadmap-3.0.md） ----------------

     活動は `act` 付きのやること。済ませても積み上げは作らない（2026年10月12日にやめた。
     docs/thinking.md）。前からの結び（`act.entry` と `entry.todo`）は**両方が指し合って
     いるときだけ**読み、道が前の長さと時刻を描くのに使うだけ。題は「読書『…』」の形。 */
  const actLabel = (type) => archiveType(type).label;
  function actTitle(type, name) { return `${actLabel(type)}『${String(name || "").trim()}』`; }
  /** 予定の題から、積み上げの題を引きます（「読書『坊っちゃん』」→「坊っちゃん」）。 */
  function actName(t) {
    const m = /^(.+?)『(.+)』$/.exec(String((t && t.title) || ""));
    return m && t.act && m[1] === actLabel(t.act.type) ? m[2] : String((t && t.title) || "");
  }
  /** やることに結ばれた積み上げ（指し合っているときだけ）。 */
  function actEntry(t) {
    if (!t || !t.act || !t.act.entry) return null;
    const e = get().archive.entries.find((x) => x.id === t.act.entry);
    return e && e.todo === t.id ? e : null;
  }
  /** 積み上げに結ばれたやること（指し合っているときだけ）。 */
  function entryTodo(e) {
    if (!e || !e.todo) return null;
    const t = getTodo(e.todo);
    return t && t.act && t.act.entry === e.id ? t : null;
  }

  /**
   * 済ませた時刻を直します（押し忘れて、あとで押したとき）。日はそのまま、
   * 時と分だけ。doneAt は UTC の ISO なので、地元の時刻で組んでから直します。
   *
   * @returns {(() => void)|null} 元に戻す
   */
  function setDoneTime(id, h, m) {
    const t0 = getTodo(id);
    if (!t0 || !t0.doneAt) return null;
    const d = new Date(t0.doneAt);
    if (isNaN(d.getTime())) return null;
    const prev = t0.doneAt;
    d.setHours(h, m, 0, 0);
    const next = d.toISOString();
    if (next === prev) return null;
    const put = (v) => update((s) => {
      const t = s.todos.find((x) => x.id === id);
      if (t && t.doneAt) t.doneAt = v;
    });
    put(next);
    return () => put(prev);
  }

  /* 自分の速さ（段4）。

     くり返しの用事の「いつもは25分くらい」を、済ませた記録（写し）から
     そのつど引きます。**記録は増やしません**——始めた時刻は持っていないので、
     時刻を決めてあった回だけ「済ませた時刻 − 決めていた時刻」を長さの代わりに
     使います。遅れて始めた日・あとでまとめて済ませた日は長く出るので、
     1〜240分の回だけ、新しいほうから8回の**中央値**にして、5分に丸めます。
     3回に満たなければ言いません（言えるほど記録が無い）。

     写しと元は、undoTrace と同じく題と区分でつながっています。題を変えると
     それまでの記録から切れます（新しい欄で結ぶのはやめた——記録を増やさない）。

     出すのは長さだけで、速い・遅い・前より、は言いません。 */
  const USUAL_MIN = 1, USUAL_MAX = 240, USUAL_LAST = 8, USUAL_ENOUGH = 3;
  let usualIx = null, usualVer = -1;
  const usualKey = (t) => `${t.title}\u0001${t.part || ""}`;
  function usualIndex() {
    if (usualIx && usualVer === version) return usualIx;
    const runs = new Map();
    get().todos.forEach((t) => {
      if (!t.trace || !t.doneAt || !t.due || !KN.util.isTime(t.time)) return;
      const at = new Date(t.doneAt);
      /* 済ませたのが別の日なら、その日の長さとは言えません。 */
      if (isNaN(at.getTime()) || KN.util.dayKey(at) !== t.due) return;
      const [h, m] = t.time.split(":").map(Number);
      const took = at.getHours() * 60 + at.getMinutes() - (h * 60 + m);
      if (took < USUAL_MIN || took > USUAL_MAX) return;
      const k = usualKey(t);
      if (!runs.has(k)) runs.set(k, []);
      runs.get(k).push({ due: t.due, took });
    });
    const ix = new Map();
    runs.forEach((list, k) => {
      const last = list.sort((a, b) => (a.due < b.due ? 1 : a.due > b.due ? -1 : 0))
        .slice(0, USUAL_LAST).map((x) => x.took).sort((a, b) => a - b);
      if (last.length < USUAL_ENOUGH) return;
      const n = last.length;
      const mid = n % 2 ? last[(n - 1) / 2] : (last[n / 2 - 1] + last[n / 2]) / 2;
      ix.set(k, Math.max(5, Math.round(mid / 5) * 5));
    });
    usualIx = ix; usualVer = version;
    return ix;
  }

  /** くり返しの用事の、いつもの長さ（分）。言えなければ null。 */
  function usualMinutes(t) {
    if (!t || t.trace || !t.repeat || !t.title) return null;
    return usualIndex().get(usualKey(t)) || null;
  }

  /** これまでに書いたやることの題（足す紙の候補。2026年10月29日）。写さず引く——
      開くたびに todos から数えます。同じ題（折った形）は一つ、言い方・絵・長さは
      いちばん新しいもの。score は書いた日ごとに古いほど軽く（30日で半分）。
      いま続いているくり返し（自分で立つもの）は出さない。 */
  function todoTitles() {
    const fold = KN.util.foldKana;
    const today = KN.util.dayDate(KN.util.todayKey());
    const live = new Set(get().todos.filter((t) => t.repeat && !t.trace && !t.done && !t.archived).map((t) => fold(t.title)));
    const seen = new Map();
    get().todos.forEach((t) => {
      const title = String(t.title || "").trim();
      const k = fold(title);
      if (!k || title.length > 40 || live.has(k)) return;
      const day = toDayKey(t.due || t.doneAt || t.createdAt);   // 時刻つき（UTC）はローカルの日へ
      const d = KN.util.dayDate(day);
      const age = d && today ? Math.max(0, Math.round((today - d) / 864e5)) : 365;
      const e = seen.get(k) || { title, icon: null, minutes: null, score: 0, day: "", days: new Set() };
      if (!e.days.has(day)) { e.days.add(day); e.score += Math.pow(0.5, age / 30); }
      if (day >= e.day) {
        e.day = day; e.title = title; e.icon = t.icon || null; e.minutes = t.minutes || null;
        // 手順は題だけ（済みの印は借りない）・予定｜やること・仕事｜くらし（F3 の T3）
        e.subs = (t.subs || []).map((x) => String(x.title || "").trim()).filter(Boolean);
        e.kind = t.kind === "event" ? "event" : null; e.side = t.side === "work" ? "work" : null;
        e.social = linkTwin(t.social);
      }
      seen.set(k, e);
    });
    return [...seen.values()]
      .sort((a, b) => (b.score - a.score) || b.day.localeCompare(a.day))
      .map(({ title, icon, minutes, subs, kind, side, social, score }) => ({ title, icon, minutes, subs, kind, side, social, often: score >= 1.5 }));
  }

  /**
   * 「やった記録」を取り消します。
   *
   * 繰り返すものを済ませると、その日に写しが一件残り、元は次の日へ進みます。
   * うっかり押したとき、**今日から外す方法がありませんでした**——写しは
   * 押せない飾りで、元は明日に立っているので、今日の画面には何も無い。
   *
   * 写しを消して、元をその日へ戻します。返りは「元に戻す」の手です。
   */
  function undoTrace(traceId) {
    const trace = getTodo(traceId);
    if (!trace || !trace.trace) return null;
    /* 元は「同じ題で、繰り返しを持っていて、記録より先の日付」のもの。
       題で探すのは頼りないようですが、写しは元から作られるので、
       題・繰り返し・区分がそろっているものが元です。 */
    const origin = get().todos.find((t) => !t.trace && t.repeat
      && t.title === trace.title && t.part === trace.part);
    const wasDue = origin ? origin.due : null;
    update((s) => {
      s.todos = s.todos.filter((t) => t.id !== traceId);
      if (origin) {
        const o = s.todos.find((t) => t.id === origin.id);
        if (o) o.due = trace.due;
      }
    });
    return () => update((s) => {
      if (origin) {
        const o = s.todos.find((t) => t.id === origin.id);
        if (o) o.due = wasDue;
      }
      s.todos.push({ ...trace });
    });
  }

  /* ---------------- しるし帳（F3 の T4・docs/todo-items.md「しるし帳」） ----------------
     くり返しの済みの写し（trace）から引く。欄は足さない。元と写しは題と区分でそろえる（undoTrace・usualKey と同じ）。 */
  /** from〜to に済ませた日。Map(usualKey → Set(日)) */
  function traceDays(from, to) {
    const m = new Map();
    get().todos.forEach((t) => {
      if (!t.trace || !t.done || !t.due || t.due < from || t.due > to) return;
      const k = usualKey(t);
      if (!m.has(k)) m.set(k, new Set());
      m.get(k).add(t.due);
    });
    return m;
  }
  /** くり返しの元 id の、その日の済み・戻し。今日に立っている回は済ませる道（toggleTodo）そのもの。ほかの日は写しを
      一件足す・外すだけ（元は動かさない）。今日の写しを外して、元がその写しで次へ進んでいたなら、元を今日へ戻す。
      先の日は書かない。返りは元に戻す手。 */
  function toggleMark(id, day) {
    const o = getTodo(id);
    if (!o || !o.repeat || o.trace || !day || day > KN.util.todayKey()) return null;
    const k = usualKey(o);
    const tr = get().todos.find((t) => t.trace && t.done && t.due === day && usualKey(t) === k);
    if (tr) {
      const today = KN.util.todayKey();
      if (day === today && o.due > today && nextDue({ ...o, due: today }) === o.due) return undoTrace(tr.id);
      update((s) => { s.todos = s.todos.filter((t) => t.id !== tr.id); });
      return () => update((s) => { s.todos.push({ ...tr }); });
    }
    if (o.due === day && !o.done) return toggleTodo(id).undo;
    const rec = { ...o, id: uid("t"), due: day, repeat: null, repeatDays: [], repeatNth: null, repeatEvery: null,
      notifiedFor: null, done: true, doneAt: today(), archived: false, archivedAt: null, trace: true,
      subs: (o.subs || []).map((x) => ({ ...x, done: false, skipped: false })), subState: {} };
    update((s) => { s.todos.push(rec); });
    return () => update((s) => { s.todos = s.todos.filter((t) => t.id !== rec.id); });
  }

  /* Overdue first, then by day, then by hand-order. Undated ones come last:
     they are things to do, not things due, and a list that mixed them in
     would bury the ones with a day on them. */
  /* 毎朝 at one end of the day and 毎晩 at the other, with everything else
     between them — and inside that middle, whatever carries a clock sorts by
     it. The am/pm/night keys are never stored: they are what a *time* reads
     as, so 08:00 lands ahead of 14:30 ahead of 21:00 without a second field.
     「いつでも」 sits ahead of all of them: it is not early, it is unplaced,
     and unplaced things go where nothing is competing for the slot. */
  const PART_ORDER = { dawn: 0, am: 2, pm: 3, night: 4, dusk: 5 };
  const NO_PART_ORDER = 1;

  /** 朝 / 午後 / 夜 — from the clock when there is one, otherwise from what was
      chosen by hand. Which shelf a todo lands on is read from here, so a
      「19:30」 files itself under 夜 without anyone having said 夜. */
  /* 日のなかのどこに置くか。ふつうは時刻から読みますが、**毎朝・毎晩は
     時刻より part が勝ちます**——あれは「一日の端」という置き場所の指定で、
     時刻はいつ報せるかの指定です。7:30 の毎朝を「朝の部」に混ぜてしまうと、
     いちばん上に居るという約束が破れます。 */
  const todoPart = (t) => {
    if (!t) return null;
    if (isBookendPart(t.part)) return t.part;
    return t.time ? KN.util.partOfTime(t.time) : (t.part || null);
  };

  function sortedTodos() {
    const rank = (t) => (t.due ? KN.util.daysUntil(t.due) : Number.MAX_SAFE_INTEGER);
    // Within a day, 朝 before 午後 before 夜 — the order the day happens in.
    // Something with no part is not 「早い」, it is 「いつでも」, so it sits first
    // where nothing competes with it.
    const part = (t) => { const p = todoPart(t); return p ? PART_ORDER[p] : NO_PART_ORDER; };
    /* And within one part of a day, the clock decides. A row that says 19:30
       sits above one that says 21:00 whatever order they were typed in — that
       is what writing a time down was for. The ones with no time keep their
       hand-order and follow, since 「いつでも」 cannot be early. */
    const at = (t) => (t.time ? 0 : 1);
    /* 日の遠さと部は並べる前に一度だけ読む。比べるたびに読むと、千件で日付の読みが約3万回になり、
       起動の並べ替えだけで CPU 4倍の見立てで約80ms かかっていた。値は同じなので並びも同じ。 */
    const list = get().todos;
    const R = new Map(list.map((t) => [t, rank(t)])), P = new Map(list.map((t) => [t, part(t)]));
    return list.slice().sort((a, b) =>
      R.get(a) - R.get(b)
      || P.get(a) - P.get(b)
      || at(a) - at(b)
      || String(a.time || "").localeCompare(String(b.time || ""))
      || (b.flagged === true) - (a.flagged === true)
      || (a.order || 0) - (b.order || 0));
  }

  /* Put away without doing it. 「もうやらない」 and 「やった」 are different
     things about the same line, so they are different flags — but they end in
     the same drawer, because what both mean to the list is 「片づいた」. */
  function archiveTodo(id, on) {
    const before = getTodo(id);
    if (!before) return () => {};
    const was = { archived: !!before.archived, archivedAt: before.archivedAt || null };
    update((s) => {
      const t = s.todos.find((x) => x.id === id);
      if (!t) return;
      t.archived = !!on;
      t.archivedAt = on ? today() : null;
    });
    return () => update((s) => {
      const t = s.todos.find((x) => x.id === id);
      if (!t) return;
      t.archived = was.archived;
      t.archivedAt = was.archivedAt;
    });
  }

  /** Still on the list: neither done nor put away. */
  const openTodos = () => get().todos.filter((t) => !t.done && !t.archived);

  /* ---------------- 五つの状態と見直す（3.0 の B1。docs/todo-items.md の「五つの状態」） ----------------

     状態は**保存しない**——`due`・`shelf` から毎回読む（一つの事実を二か所に持たない）。
       今日 … due が今日（過ぎた日は見回りが今日へ運ぶ）／予定あり … due が明日以降
       これから … due なし・shelf なし／待つ … shelf "wait"／いつか … shelf "someday"
     見直す日（`review`）は、これから・待つ・いつかへ入れたときに書く。持っていない古い長期
     タスクは書き換えず、**読むときに**手が入った日（`editedAt`、無ければ `createdAt`）＋これからの日数。
     見直す日は期限ではない——過ぎても運ばず、数を言うだけ。 */
  const REVIEW_DEFAULT = { next: 14, wait: 7, someday: 30 };
  function reviewDays() {
    const r = (get().settings && get().settings.reviewDays) || {};
    const ok = (v, d) => (Number.isInteger(v) && v >= 1 && v <= 365 ? v : d);
    return { next: ok(r.next, REVIEW_DEFAULT.next), wait: ok(r.wait, REVIEW_DEFAULT.wait),
             someday: ok(r.someday, REVIEW_DEFAULT.someday) };
  }
  /* その棚の見直す日（今日から）。function 宣言（addTodo・updateTodo が呼ぶ）。
     設定 `reviewSekki`（K3）なら、日数を過ぎた最初の節気の初日へ——見直しが同じ日にまとまる。
     書くときだけ揃える：付いている見直す日・読むときの reviewOn・暦で選んだ日は動かさない。 */
  function reviewFrom(shelf) {
    const d = reviewDays();
    const day = KN.util.shiftDay(KN.util.todayKey(), shelf === "wait" ? d.wait : shelf === "someday" ? d.someday : d.next);
    return ((get().settings || {}).reviewSekki === true && KN.season && KN.season.sekkiFrom(day)) || day;
  }
  /** "today" | "planned" | "next" | "wait" | "someday"（過ぎた日も "today"＝運ばれるので）。 */
  function stateOf(t) {
    if (t.due) return t.due > KN.util.todayKey() ? "planned" : "today";
    return t.shelf === "wait" ? "wait" : t.shelf === "someday" ? "someday" : "next";
  }
  /** 見直す日（読むとき）。日のあるもの・くり返しは null。 */
  function reviewOn(t) {
    if (!t || t.due || t.repeat) return null;
    if (t.review) return t.review;
    const base = toDayKey(t.editedAt) || toDayKey(t.createdAt) || KN.util.todayKey();
    return KN.util.shiftDay(base, reviewDays().next);
  }
  /** 見直す日が来た用事（これから・待つ・いつか）。古い順。 */
  function reviewDue() {
    const today = KN.util.todayKey();
    return openTodos().filter((t) => !t.trace && !t.due && !t.repeat && reviewOn(t) <= today)
      .sort((a, b) => reviewOn(a).localeCompare(reviewOn(b)) || (a.order || 0) - (b.order || 0));
  }
  /* 書き換える前の控え（元に戻すが全部を戻すように）。 */
  const SHELF_KEYS = ["due", "time", "lead", "part", "deadline", "carried", "shelf", "waitFor", "review",
                      "editedAt", "archived", "archivedAt", "minutes", "slips", "weekMark", "endDay"];
  function keepFields(id) {
    const t0 = getTodo(id);
    if (!t0) return () => {};
    const was = {};
    SHELF_KEYS.forEach((k) => { was[k] = k in t0 ? JSON.parse(JSON.stringify(t0[k])) : undefined; });
    return () => update((s) => {
      const t = s.todos.find((x) => x.id === id);
      if (!t) return;
      SHELF_KEYS.forEach((k) => { if (was[k] === undefined) delete t[k]; else t[k] = was[k]; });
    });
  }
  /**
   * 棚を移す。shelf は null（これから）| "wait" | "someday"。日と時刻は外し、見直す日を書く。
   * 待つは何を待つか（`waitFor`、30字まで。無くてよい）。くり返しは移さない。
   * @returns {() => void} 元に戻す
   */
  function setShelf(id, shelf, waitFor) {
    const t0 = getTodo(id);
    if (!t0 || t0.repeat) return () => {};
    const undo = keepFields(id);
    const today = KN.util.todayKey();
    const lapsed = t0.deadline && t0.deadline < today;   // 過ぎた期限は見回りがすぐ今日へ運び返すので外す
    updateTodo(id, lapsed ? { due: null, time: null, deadline: null } : { due: null, time: null });
    update((s) => {
      const t = s.todos.find((x) => x.id === id);
      if (!t) return;
      t.shelf = shelf === "wait" || shelf === "someday" ? shelf : null;
      t.waitFor = t.shelf === "wait" ? cleanWaitFor(waitFor) : null;
      t.review = reviewFrom(t.shelf);
      delete t.carried;
    });
    return undo;
  }
  /** 見直した：後日計画する（棚はそのまま、次の見直しを先へ）。days を渡せばその日数、無ければ棚の日数。 */
  function keepShelf(id, days) {
    const t0 = getTodo(id);
    if (!t0) return () => {};
    const undo = keepFields(id);
    const n = Number.isInteger(days) && days >= 1 && days <= 365 ? days : null;
    update((s) => {
      const t = s.todos.find((x) => x.id === id);
      if (t) t.review = n ? KN.util.shiftDay(KN.util.todayKey(), n) : reviewFrom(t.shelf);
    });
    return undo;
  }
  /* ---------------- 崩れ方の事実（3.0 の D1。控え slips を読むだけ） ----------------

     **並べるだけ**で、多い・少ない・原因は言わない。daily には出さない（daily は評価しない）。
     時刻は控えの「前に置いていた時刻」、長さは用事の「決めていた長さ」（控えは長さを持たないので、いまの長さ）。 */
  const PARTS = [["朝", 5 * 60, 11 * 60], ["昼", 11 * 60, 15 * 60], ["夕方", 15 * 60, 18 * 60], ["夜", 18 * 60, 29 * 60]];
  const LENS_D1 = [["15分以内", 0, 15], ["16〜30分", 16, 30], ["31〜60分", 31, 60], ["1時間超", 61, 1e9]];
  function slipFacts(days = 28) {
    const from = KN.util.shiftDay(KN.util.todayKey(), -(days - 1));
    /* fine は分け方を見直す材料（D1 の見直し・2026年10月27日）。区切らない生の数：時（0–23）・曜日（0=日。
       前に置いていた日、無ければ書いた日）・置き直し方・長さ（分。0＝決めていない）・用事ごとの回数。 */
    const out = { todos: 0, slips: 0, parts: {}, lens: {}, fine: { hours: {}, noTime: 0, dows: [0, 0, 0, 0, 0, 0, 0], hows: {}, mins: {}, per: {} } };
    const fine = out.fine;
    PARTS.forEach(([k]) => { out.parts[k] = 0; });
    out.parts["時刻なし"] = 0;
    LENS_D1.forEach(([k]) => { out.lens[k] = 0; });
    out.lens["未設定"] = 0;
    get().todos.forEach((t) => {
      if (t.trace) return;
      const recent = (t.slips || []).filter((x) => x.on >= from);
      if (!recent.length) return;
      out.todos++;
      out.slips += recent.length;
      fine.per[recent.length] = (fine.per[recent.length] || 0) + 1;
      recent.forEach((x) => {
        const m = KN.util.isTime(x.time) ? Number(x.time.slice(0, 2)) * 60 + Number(x.time.slice(3, 5)) : null;
        const hit = m == null ? null : PARTS.find(([, a, b]) => (m >= a && m < b) || (m + 24 * 60 >= a && m + 24 * 60 < b));
        out.parts[hit ? hit[0] : "時刻なし"]++;
        if (m == null) fine.noTime++;
        else fine.hours[Math.floor(m / 60)] = (fine.hours[Math.floor(m / 60)] || 0) + 1;
        const [y, mo, d] = (x.from || x.on).split("-").map(Number);
        fine.dows[new Date(y, mo - 1, d).getDay()]++;
        fine.hows[x.how] = (fine.hows[x.how] || 0) + 1;
      });
      const len = Number(t.minutes) > 0 ? Number(t.minutes) : 0;
      const lh = len ? LENS_D1.find(([, a, b]) => len >= a && len <= b) : null;
      out.lens[lh ? lh[0] : "未設定"]++;
      fine.mins[len] = (fine.mins[len] || 0) + 1;
    });
    return out;
  }

  /**
   * 組み直しを一度に書く（3.0 の B3）。moves は [{ id, to, day }]。to は
   * "tomorrow"（base の翌日。無ければ明日）| "day"（day の日へ）| "next"（これから）| "someday"（いつか）| "half"（今日は長さを半分）。
   * 明日・後日は日を後ろへ動かすので控え（hand）を書く。**元に戻す一回で全部戻る。**
   * @returns {() => void}
   */
  function applyRefit(moves, base) {
    const U = KN.util;
    const today = U.todayKey();
    const undos = [];
    (moves || []).forEach((m) => {
      const t = getTodo(m.id);
      if (!t || t.repeat || t.done) return;
      if (m.to === "next" || m.to === "someday") { undos.push(setShelf(m.id, m.to === "next" ? null : "someday")); return; }
      const undo = keepFields(m.id);
      if (m.to === "tomorrow") updateTodo(m.id, { due: U.shiftDay(base || today, 1), time: null });
      else if (m.to === "day" && /^\d{4}-\d{2}-\d{2}$/.test(m.day)) updateTodo(m.id, { due: m.day, time: null });
      else if (m.to === "half") {
        const len = Number(t.minutes) > 0 ? Number(t.minutes) : (usualMinutes(t) || 30);
        updateTodo(m.id, { minutes: Math.max(5, Math.round(len / 2 / 5) * 5) }, { slip: false });
      }
      update((s) => { const x = s.todos.find((y) => y.id === m.id); if (x) delete x.carried; });
      undos.push(undo);
    });
    return () => undos.slice().reverse().forEach((u) => u());
  }
  /**
   * 詰めるを一度に書く（docs/todo-timeline.md の「詰める」。Sorted のオートスケジュールに当たる）。o は
   *   day    … その日
   *   times  … [{ id, time }]。その日のその時刻へ（日を後ろへ動かさないので控えは書かない）
   *   events … [id]。予定にする（もう詰めるで動かない）
   *   outs   … [{ id, to, day }]。入らないもの（applyRefit と同じ行き先）
   *   gap / guess … ゆとり・決めていない長さ。設定に覚える（次も使う値なので、元に戻すでは戻さない）
   * 予定・くり返し・済んだものの時刻は書かない。**元に戻す一回で全部戻る。**
   * @returns {() => void}
   */
  function applyFill(o) {
    const U = KN.util;
    const day = o && o.day;
    const undos = [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day || "")) return () => {};
    (o.times || []).forEach((m) => {
      const t = getTodo(m.id);
      if (!t || t.repeat || t.done || t.trace || t.kind === "event" || !U.isTime(m.time)) return;
      undos.push(keepFields(m.id));
      updateTodo(m.id, { due: day, time: m.time }, { slip: false });
    });
    (o.events || []).forEach((id) => {
      const t = getTodo(id);
      if (!t || t.kind === "event") return;
      undos.push(keepFields(id));
      undos.push(() => update((s) => { const x = s.todos.find((y) => y.id === id); if (x) delete x.kind; }));
      updateTodo(id, { kind: "event" }, { slip: false });
    });
    if (o.outs && o.outs.length) undos.push(applyRefit(o.outs, day));
    const gap = Number(o.gap), guess = Number(o.guess);
    update((s) => {
      if ([0, 5, 10, 15].includes(gap)) s.settings.fillGap = gap;
      if ([15, 30].includes(guess)) s.settings.fillGuess = guess;
    });
    return () => undos.slice().reverse().forEach((u) => u());
  }
  /**
   * AI とほどいた答えを取り込む（3.0 の C1）。選んだものだけ。o は
   *   subs  … この用事の手順に足す題の並び
   *   todos … 別の用事としてこれからへ（[{ title, minutes }]）
   *   memo  … メモの尻に足す字（完了条件・前提）
   *   today … 次の一歩を今日に（{ title, minutes }。時刻は付けない＝連れ）
   * **元に戻す一回で全部戻る**（足した用事は消し、元の用事は控えに戻す）。
   */
  function importUnfold(id, o) {
    const t0 = getTodo(id);
    if (!t0) return () => {};
    const snap = JSON.parse(JSON.stringify(t0));
    const made = [];
    update((s) => {
      const t = s.todos.find((x) => x.id === id);
      if (!t) return;
      const subs = (o.subs || []).map((x) => String(x || "").trim()).filter(Boolean);
      if (subs.length) t.subs = cleanSubs((t.subs || []).concat(subs.map((title) => ({ title }))), t.subs);
      const memo = String(o.memo || "").trim();
      if (memo) t.memo = t.memo && t.memo.trim() ? `${t.memo.replace(/\s+$/, "")}\n\n${memo}` : memo;
      t.editedAt = stamp();
    });
    (o.todos || []).forEach((x) => { const r = addTodo({ title: x.title, minutes: x.minutes || null }); if (r) made.push(r.id); });
    if (o.today && o.today.title) {
      const r = addTodo({ title: o.today.title, minutes: o.today.minutes || null, due: KN.util.todayKey() });
      if (r) made.push(r.id);
    }
    return () => update((s) => {
      s.todos = s.todos.filter((x) => !made.includes(x.id)).map((x) => (x.id === id ? snap : x));
    });
  }
  /** 見直しの紙・置き直しの紙の「今日」「明日」「別の日」（元に戻すつき）。time は今日の空きの時刻（無ければ時刻なし）。 */
  function planOn(id, day, time) {
    const undo = keepFields(id);
    updateTodo(id, KN.util.isTime(time) ? { due: day, time } : { due: day });
    update((s) => { const t = s.todos.find((x) => x.id === id); if (t) delete t.carried; });
    return undo;
  }
  /** 選ぶ紙の「今週へ」「今日へ」（today＝今日の道へも）。今週の印を付け、見直す日は来週へ・いつかから出す。元に戻すつき。 */
  function pickWeek(id, today) {
    const t0 = getTodo(id);
    if (!t0) return () => {};
    const undo = keepFields(id);
    const day = KN.util.todayKey();
    updateTodo(id, today ? { due: day, weekMark: day } : { weekMark: day });
    update((s) => {
      const t = s.todos.find((x) => x.id === id);
      if (!t) return;
      if (t.shelf === "someday") t.shelf = null;
      if (!t.due) t.review = KN.util.shiftDay(KN.util.weekOf(day).to, 1);
      delete t.carried;
    });
    return undo;
  }
  /** 選ぶ紙の「いつかへ」。今週の印も外す。 */
  function pickSomeday(id) {
    const undo = setShelf(id, "someday");
    updateTodo(id, { weekMark: null }, { slip: false });
    return undo;
  }
  function stopTodo(id) {
    const undo = keepFields(id);
    archiveTodo(id, true);
    return undo;
  }
  /**
   * 「前の日から」の一件を置き直す（今日の面の頭の行き先の札・2026年10月28日、利用者）。where は
   * "today" | "tomorrow" | "day"（day の日へ）| "week"（日を外して今週の印）| "later"（日を外す＝これから）| "stop"（やめる）。
   * 日を後ろへ動かしたぶんは控えの「前の日から運んだ」（`carry`）。時刻は外す（昨日の約束を別の日の停留所にしない。
   * 前の時刻は控えに残る）。元に戻す一回で全部戻る。
   */
  function movePrev(id, where, day) {
    const t0 = getTodo(id);
    if (!t0) return () => {};
    if (where === "stop") return stopTodo(id);
    const U = KN.util, today = U.todayKey();
    const undo = keepFields(id);
    if (where === "today") updateTodo(id, { due: today, time: null, weekMark: today }, { slip: "carry" });
    else if (where === "tomorrow") updateTodo(id, { due: U.shiftDay(today, 1), time: null }, { slip: "carry" });
    else if (where === "day" && day && day >= today) updateTodo(id, { due: day, time: null }, { slip: "carry" });
    else if (where === "week") {
      // 選ぶ紙の「今週へ」と同じく、見直すのは来週から。
      updateTodo(id, { due: null, weekMark: today }, { slip: "carry" });
      update((s) => { const t = s.todos.find((x) => x.id === id); if (t && !t.due) t.review = U.shiftDay(U.weekOf(today).to, 1); });
    } else if (where === "later") updateTodo(id, { due: null, weekMark: null }, { slip: false });
    return undo;
  }

  /** The day a closed todo was closed, whichever way it closed. */
  const todoClosedAt = (t) => t.doneAt || t.archivedAt || null;

  /**
   * Not done, not put away, and wanted *now* — the badge.
   *
   * A time on a todo is a statement about when it starts being your problem.
   * 「19:30 に薬」 is not something the icon should be nagging about over
   * breakfast: a 1 sitting there all day for a thing that cannot be done yet
   * is the kind of number you learn to stop reading. So a timed todo joins the
   * count when its clock comes round. Yesterday's is not counted: it went back
   * to 今週・これから, and a number that only grows is one more 済まなかった数.
   *
   * 終日の予定（時刻の無い予定）も数えません。時刻が来る用事ではないので、数えると
   * 朝から一日じゅう残る数になります。予定そのものは表の頭の「終日」に出ます。
   */
  function todosDue() {
    const now = KN.util.nowTime();
    const today = KN.util.todayKey();
    return openTodos().filter((t) => {
      if (!t.due || KN.plan.wholeDay(t, today)) return false;
      // 過ぎた日のものは数えない（決めごと4：済まなかった数は出さない）。
      if (KN.util.daysUntil(t.due) !== 0) return false;
      return !t.time || t.time <= now;
    });
  }

  /**
   * 日が変わったら、**ルーティンだけ**を次に当たる日へ進めます（docs/todo-items.md の
   * 「期限切れは作らない」）。逃したものは、今日から先で決まりに当たる最初の日へ。
   * 毎日なら今日、毎週火曜なら次の火曜。逃した日には何も残しません。
   *
   * くり返しでない用事は**書き換えません**（X25〜X30 の決めごと1「元の場所へ戻るだけ」・
   * 2026年10月18日、利用者）。日の過ぎたまだのやることは、週の面が読むときに今週か
   * これからへ見せ、期限の過ぎた長期タスクは期限の欄に居ます。前は今日へ運び、時刻を
   * 外して印（carried）と控え（slips）に書いていた——その記録は消さずに残してあります。
   *
   * 呼ぶ側（app.js）が、起動したとき・日の変わり目・戻ってきたときに呼びます。
   * 何も動かさないときは、何も書きません。
   */
  function rescheduleOverdue() {
    const today = KN.util.todayKey();
    const moves = new Map();          // id → 新しい due
    openTodos().forEach((t) => {
      if (!t.repeat || !t.due || t.due >= today) return;
      // 「済ませてから◯日」は、決まりに当たる日が今日から先に無い
      // （fallsOn は due の日だけ）。逃したら、今日へ。
      const next = t.repeat === "after" ? today : firstFallOn(t, today);
      if (next && next !== t.due) moves.set(t.id, next);
    });
    if (!moves.size) return;
    update((s) => {
      s.todos.forEach((t) => { if (moves.has(t.id)) t.due = moves.get(t.id); });
    });
  }

  /* ---- 段3：運んだものの置き直し ----

     運ぶのは上の rescheduleOverdue が黙ってやります（9月27日の決めごとのまま）。
     ここは、運んできたものを朝に一度「今日のどこか・明日・今週・長期タスクへ・
     やめる」から選び直せるようにするだけ。選ばなければ今日に居続けます。
     印（`carried`）は今日のものだけ数えます——日が変われば、印ごと古くなる。 */

  /** 今日、前の日から運んできたもので、まだ選び直していないもの。 */
  function carriedToday() {
    const today = KN.util.todayKey();
    return openTodos().filter((t) =>
      !t.repeat && !t.trace && t.carried && t.carried.on === today && t.due === today);
  }

  /** 「今週」の行き先。週の終わりまで二日を切っていたら、来週の終わり。 */
  function carryWeek() {
    const U = KN.util;
    const today = U.todayKey();
    const end = U.weekOf(today).to;
    if (end > U.shiftDay(today, 1)) return { day: end, next: false };
    return { day: U.weekOf(U.shiftDay(end, 1)).to, next: true };
  }

  /**
   * 運んだものを選び直す。where は "today" | "tomorrow" | "week" | "someday" | "stop"。
   * @returns {() => void} 元に戻す
   */
  function settleCarried(id, where) {
    const U = KN.util;
    const t0 = getTodo(id);
    if (!t0) return () => {};
    const keys = ["due", "time", "lead", "part", "deadline", "carried", "archived", "archivedAt",
                  "shelf", "waitFor", "review", "editedAt", "slips"];
    const was = {};
    keys.forEach((k) => { was[k] = k in t0 ? t0[k] : undefined; });
    const today = U.todayKey();
    /* 過ぎた期限を持ったまま長期タスクへ戻すと、見回りがすぐ今日へ運び返すので
       外します（元に戻せば戻る）。 */
    const lapsed = t0.deadline && t0.deadline < today;
    if (where === "tomorrow") updateTodo(id, { due: U.shiftDay(today, 1) }, { slip: "carry" });
    else if (where === "week") {
      const end = carryWeek().day;
      const keep = t0.deadline && t0.deadline >= today && t0.deadline < end;
      updateTodo(id, { due: null, deadline: keep ? t0.deadline : end }, { slip: "carry" });
    } else if (where === "someday") updateTodo(id, lapsed ? { due: null, deadline: null } : { due: null });
    else if (where === "stop") archiveTodo(id, true);
    update((s) => {
      const t = s.todos.find((x) => x.id === id);
      if (t) delete t.carried;
    });
    return () => update((s) => {
      const t = s.todos.find((x) => x.id === id);
      if (!t) return;
      keys.forEach((k) => { if (was[k] === undefined) delete t[k]; else t[k] = was[k]; });
    });
  }

  /* ---- 段5：その日のうちの置き直し ----

     段3は日をまたいだ崩れを拾います。ここは**その日のうちに**崩れたもの——10:00 に
     やるつもりの用事が、11時を過ぎてもまだ、という場面。道では時計が通った停留所は
     塗られ、「10:00」という過ぎた約束のまま後ろに残ります。黙って時刻を外すことは
     しません（決めるのは本人）。あることと、置き直す口だけを出します。 */

  /** 今日、時刻を決めてあって、その時刻（長さがあれば終わり、無ければ30分後）を
      過ぎたのにまだのもの。くり返しの用事は入れません——時刻を外すと毎回の時刻が
      消えるので（段3と同じく、ルーティンは前のまま）。 */
  function passedToday() {
    const U = KN.util;
    const today = U.todayKey();
    const toMin = (hm) => { const m = /^(\d{1,2}):(\d{2})$/.exec(hm); return m ? +m[1] * 60 + +m[2] : null; };
    const now = toMin(U.nowTime());
    return openTodos().filter((t) => {
      // 予定は過ぎるだけ（X25）。時刻を過ぎても置き直しに出さない。
      if (t.repeat || t.trace || t.kind === "event" || t.due !== today || !U.isTime(t.time)) return false;
      const end = toMin(t.time) + (Number(t.minutes) > 0 ? Number(t.minutes) : 30);
      return end <= now;
    }).sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
  }

  /**
   * 時刻を過ぎたものを選び直す。where は
   * "now"（いまから：at に付け直す）| "loose"（時刻を外して連れに）| "tomorrow" |
   * "someday"（長期タスクへ）| "stop"（やめる＝アーカイブ）。
   * 明日と長期タスクへは時刻も外します——過ぎた「10:00」を明日の約束にしないので。
   * @returns {() => void} 元に戻す
   */
  function settlePassed(id, where, at) {
    const U = KN.util;
    const t0 = getTodo(id);
    if (!t0) return () => {};
    const keys = ["due", "time", "lead", "part", "deadline", "carried", "archived", "archivedAt",
                  "shelf", "waitFor", "review", "editedAt", "slips"];
    const was = {};
    keys.forEach((k) => { was[k] = k in t0 ? t0[k] : undefined; });
    const today = U.todayKey();
    const lapsed = t0.deadline && t0.deadline < today;
    if (where === "now") updateTodo(id, { time: at });
    else if (where === "loose") updateTodo(id, { time: null }, { slip: "passed" });
    else if (where === "tomorrow") updateTodo(id, { due: U.shiftDay(today, 1), time: null }, { slip: "passed" });
    else if (where === "someday") updateTodo(id, lapsed ? { due: null, deadline: null } : { due: null });
    else if (where === "stop") archiveTodo(id, true);
    return () => update((s) => {
      const t = s.todos.find((x) => x.id === id);
      if (!t) return;
      keys.forEach((k) => { if (was[k] === undefined) delete t[k]; else t[k] = was[k]; });
    });
  }

  /** くり返しの用事が、`from` の日から先で最初に立つ日（`fallsOn` の読み方で）。
      見つからなければ null（決まりが壊れているなど。そのときは動かしません）。 */
  function firstFallOn(t, from) {
    const U = KN.util;
    for (let i = 0, day = from; i <= 400; i++, day = U.shiftDay(from, i)) {
      if (fallsOn(t, day)) return day;
    }
    return null;
  }

  /* ---- 「もう言った」 ----

     A todo is announced once per occurrence, and an occurrence is the day and
     the time it was for. Storing that pair rather than a flag means a repeating
     todo announces itself again next Tuesday, and moving 19:30 to 20:00 makes
     it a new thing to say — without anyone having to remember to clear a flag.
     Written into the record so a closed app does not forget and repeat itself
     on the way back in. */
  const occurrenceOf = (t) => (t.due && t.time ? `${t.due} ${t.time}` : null);

  /** Timed todos whose time has come and which have not been announced yet. */
  function todosToAnnounce() {
    const now = KN.util.nowTime();
    return openTodos().filter((t) => {
      if (!t.due || !t.time) return false;
      if (KN.util.daysUntil(t.due) !== 0) return false;   // 今日のぶんだけ
      if (t.time > now) return false;
      return t.notifiedFor !== occurrenceOf(t);
    });
  }

  /** Remember that these were announced, so they are not announced twice. */
  function markAnnounced(ids) {
    const want = new Set(ids);
    if (!want.size) return;
    update((s) => {
      s.todos.forEach((t) => {
        if (want.has(t.id)) t.notifiedFor = occurrenceOf(t);
      });
    });
  }

  function addItem(productId, { qty = 1, memo = "" } = {}) {
    const rec = {
      id: uid("i"),
      productId,
      qty: Math.max(1, Math.round(qty) || 1),
      memo,
      checked: false,
      // Marks the item as part of the trip being shopped right now.
      fav: false,
      addedAt: today(),
    };
    update((s) => {
      s.items.unshift(rec);
      // Putting something on the list is using it again, so it comes back out
      // of the archive. Otherwise it would sit on the list and be missing
      // from the price screen at the same time.
      const prod = s.products.find((x) => x.id === productId);
      if (prod && prod.archived) prod.archived = false;
    });
    return rec;
  }

  /** 買った日時を直す（今日買ったとは限らない）。買った拍に打った値段（date が checkedAt と同じ）も一緒に動かす。
      返りは元に戻す手（変わらなければ null）。 */
  function setBoughtAt(itemId, when) {
    const it = get().items.find((i) => i.id === itemId);
    const d = new Date(when);
    if (!it || !it.checked || !it.checkedAt || isNaN(d.getTime())) return null;
    const prev = it.checkedAt, next = d.toISOString();
    if (prev === next) return null;
    const put = (from, to) => update((s) => {
      const r = s.items.find((i) => i.id === itemId);
      if (!r || !r.checked || r.checkedAt !== from) return;
      r.checkedAt = to;
      const p = s.products.find((x) => x.id === r.productId);
      if (p) (p.prices || []).forEach((pr) => { if (pr.date === from) pr.date = to; });
    });
    put(prev, next);
    return () => put(next, prev);
  }

  /**
   * Put a product away, or bring it back.
   *
   * Archived means "not in play", and that has to be true on both screens at
   * once: the card leaves the price list's main run, and the product also
   * comes off the shopping list, because something being bought today is not
   * something put away. (The reverse already holds — addItem un-archives.)
   *
   * @returns {() => void} undoes exactly this call, list rows and all.
   */
  function setArchived(productId, on) {
    const prev = getProduct(productId);
    const was = !!(prev && prev.archived);
    // The day it went in, so the drawer reads as a record of when rather than
    // an undated heap. Restored exactly on undo — an undone archiving never
    // happened, and should not leave a date behind saying it did.
    const wasAt = (prev && prev.archivedAt) || null;
    // Kept with their positions so an undo puts the rows back where they were,
    // not at the top of the list.
    const dropped = [];
    get().items.forEach((it, i) => { if (it.productId === productId) dropped.push({ at: i, item: it }); });

    update((s) => {
      const p = s.products.find((x) => x.id === productId);
      if (p) { p.archived = on; p.archivedAt = on ? today() : null; }
      if (on) s.items = s.items.filter((i) => i.productId !== productId);
    });

    return () => update((s) => {
      const p = s.products.find((x) => x.id === productId);
      if (p) { p.archived = was; p.archivedAt = wasAt; }
      if (!on) return;
      const next = s.items.slice();
      // Ascending, so each splice lands in the slot the one before it made.
      dropped.forEach(({ at, item }) => next.splice(Math.min(at, next.length), 0, item));
      s.items = next;
    });
  }

  /* いつもの組（R11）は 2026年9月29日に外した（利用者が「要らない」と）。
     保存済みの `sets` は消さずに持ち続ける——読み込み・書き出し・控えには
     今までどおり乗る。描かないだけ（CLAUDE.md の「保存済みの欄は消さない」）。 */

  function addPrice(productId, { storeId, price, amount, date }) {
    const rec = {
      id: uid("pr"),
      storeId,
      price: Number(price),
      amount: isFinite(amount) && amount > 0 ? amount : null,
      date: date || today(),
    };
    update((s) => {
      const p = s.products.find((x) => x.id === productId);
      if (p) p.prices.push(rec);
    });
    return rec;
  }

  /** 値段の一件の日を直す（見た日が今日とは限らない）。返りは元に戻す手（変わらなければ null）。 */
  function setPriceDate(productId, priceId, when) {
    const p = getProduct(productId);
    const pr = p && (p.prices || []).find((x) => x.id === priceId);
    const d = new Date(when);
    if (!pr || isNaN(d.getTime()) || pr.date === d.toISOString()) return null;
    const prev = pr.date, next = d.toISOString();
    const put = (v) => update((s) => {
      const q = s.products.find((x) => x.id === productId);
      const r = q && q.prices.find((x) => x.id === priceId);
      if (r) r.date = v;
    });
    put(next);
    return () => put(prev);
  }

  /**
   * カテゴリの中の並び順。
   *
   * 触っていないうちは五十音のままです——並べた覚えのない棚が勝手に
   * 並び替わっているのは、便利ではなく不気味なので。一度でも持ち上げて
   * 動かしたら、その棚は **並べたとおり** になります。あとから増えた商品は
   * 順番を持たないので、いちばん後ろに付きます。
   */
  function productOrder(a, b) {
    const ao = typeof a.order === "number" ? a.order : Infinity;
    const bo = typeof b.order === "number" ? b.order : Infinity;
    if (ao !== bo) return ao - bo;
    return kanaOrder(a, b);
  }

  const kanaOrder = (a, b) =>
    KN.util.foldKana(a.name).localeCompare(KN.util.foldKana(b.name), "ja");

  /**
   * その商品の絵の名前。手で選んでいればそれ、選んでいなければ名前から、
   * 名前で当たらなければカテゴリの名前から。当たらなければ "" です。
   *
   * productMark() が絵を決める順番と、ここは同じでなければいけません。
   * 違うと「同じ絵に見えるのに離れて並ぶ」ことになります。
   */
  function iconKeyOf(p) {
    if (!p) return "";
    if (p.icon && KN.productIcons.byKey(p.icon)) return artKeyOf(p.icon);
    const own = KN.productIcons.findKey(p.name);
    if (own) return artKeyOf(own);
    const cat = getCategory(p.categoryId);
    return artKeyOf((cat && KN.productIcons.findKey(cat.name)) || "");
  }

  /**
   * その絵の**型**の名前。単色シルエットでは、いくつものキーが同じ型
   * （＝同じ絵）を使います——こぴー用紙も契約書も「紙」です。
   * 並べ替えが寄せたいのは**同じに見えるもの**なので、キーではなく
   * 型で答えます。型を持たないキーは、そのキー自身が答えです。
   */
  function artKeyOf(key) {
    if (!key) return "";
    const G = KN.iconsGoods, F = KN.iconsFood;
    if (G) {
      const k = (G.SAME && G.SAME[key]) || key;
      if (G.ICONS[k]) return "g:" + k;
      if (G.OF[k]) return "g:" + G.OF[k];
    }
    if (F && F.OF[key]) return "f:" + F.OF[key];
    return key;
  }

  /**
   * ひとつのカテゴリの中を並べます。
   *
   * 手で並べた棚は、並べたとおり。触っていない棚は五十音——ただし
   * **同じ絵のものは寄せます**。「牛乳」と「低脂肪牛乳」が五十音の
   * 都合で棚の端と端に離れているのは、探すときの見え方と合いません。
   * 目は文字より先に絵を拾うので、絵が同じものは近くにあってほしい。
   *
   * 寄せ方は「グループごと動かす」のではなく、**そのグループでいちばん
   * 早い名前の場所へ、仲間を連れてくる** 形にします。こうすると全体は
   * 五十音のままに見えて、同じ絵だけが束になります。
   *
   * @param {Array} list ひとつのカテゴリの商品
   */
  function sortProductsInCategory(list) {
    const rows = [...list];
    // 手で並べた商品が一つでもあるなら、その棚は人の決めた順が全部に優先。
    if (rows.some((p) => typeof p.order === "number")) return rows.sort(productOrder);

    /* 絵の名前は、商品ひとつにつき一度だけ引きます。
       iconKeyOf() は当たるまでキーワード表（いま1,700語、絵を増やせば 3,000語）を
       上から舐めるので、比較関数の中から呼ぶと 1 回の並べ替えで数千回走ります。
       ここで一度引いて表にしておけば、比較は文字列の突き合わせだけになります。 */
    const keyOf = new Map();
    rows.forEach((p) => keyOf.set(p, iconKeyOf(p) || ("\u0000" + p.id)));

    const first = new Map();          // 絵の名前 → その絵でいちばん早い名前
    rows.forEach((p) => {
      const k = keyOf.get(p);                        // 絵の無いものは束ねない
      const cur = first.get(k);
      if (!cur || kanaOrder(p, cur) < 0) first.set(k, p);
    });

    return rows.sort((a, b) => {
      const ka = keyOf.get(a);
      const kb = keyOf.get(b);
      if (ka === kb) return kanaOrder(a, b);          // 同じ絵の中は五十音
      return kanaOrder(first.get(ka), first.get(kb))  // 束どうしは、先頭の名前で
        || ka.localeCompare(kb);
    });
  }

  /**
   * ひとつのカテゴリを、渡された並びに固定します。
   * そのカテゴリの商品を **ぜんぶ** 番号で振り直すので、一度並べれば
   * その棚は以後ずっと並べたとおり。ほかのカテゴリには触りません。
   * @returns 初めてその棚に手を入れたなら true
   */
  function reorderProducts(ids) {
    let first = false;
    update((s) => {
      const byId = new Map(s.products.map((p) => [p.id, p]));
      first = ids.every((id) => {
        const p = byId.get(id);
        return p && typeof p.order !== "number";
      });
      ids.forEach((id, i) => {
        const p = byId.get(id);
        if (p) p.order = i;
      });
    });
    return first;
  }

  /* ---------------- ダイエットの出し入れ ---------------- */

  const diet = () => state.diet;

  /* weights/meals/drinks/health は増える一方の配列で、weightOfDay 等は
     グラフの期間や分析の日数ぶん、日ごとに何度も呼ばれます。毎回
     ぜんぶを filter() すると、記録が長くなるほど遅くなるので、
     日付→その日の記録、という索引を作って使い回します。
     作り直すのは state が本当に動いたとき（version が変わったとき）
     だけです——読み出し用の索引なので、直接は書き換えません。 */
  let dietIndexVersion = -1;
  let dietIndex = null;

  function groupByDay(list) {
    const map = new Map();
    list.forEach((rec) => {
      let arr = map.get(rec.day);
      if (!arr) map.set(rec.day, arr = []);
      arr.push(rec);
    });
    return map;
  }

  function dietIndex_() {
    if (dietIndexVersion === version) return dietIndex;
    const d = diet();
    dietIndex = {
      weights: groupByDay(d.weights),
      meals: groupByDay(d.meals),
      drinks: groupByDay(d.drinks),
      urges: groupByDay(d.urges),
      health: groupByDay(d.health),
    };
    dietIndexVersion = version;
    return dietIndex;
  }

  /* --- 体重 --- */

  function addWeight({ day, time, kg, fat, memo, meal, clothed, wear, source, externalId } = {}) {
    const rec = cleanWeight({
      day: day || KN.util.todayKey(),
      time: time || KN.util.nowTime(),
      kg, fat, memo, meal, clothed, wear, source, externalId,
      importedAt: source === "health" ? new Date().toISOString() : null,
    }, 0);
    if (!rec) return null;
    update((s) => { s.diet.weights.push(rec); });
    return rec;
  }

  function updateWeight(id, patch) {
    update((s) => {
      const w = s.diet.weights.find((x) => x.id === id);
      if (!w) return;
      const next = cleanWeight({ ...w, ...patch }, 0);
      if (next) Object.assign(w, next, { id: w.id });
    });
  }

  function removeWeight(id) {
    return takeOut("diet.weights", id);
  }

  /** 新しい順。同じ日に何度も乗ることがあるので、日だけでなく時刻まで見ます。 */
  function sortedWeights() {
    return [...diet().weights].sort((a, b) =>
      (b.day + " " + (b.time || "00:00")).localeCompare(a.day + " " + (a.time || "00:00")));
  }

  /** その日の代表値。一日に何度も測った日は、最初の一回を採ります——
      起き抜けの体重がいちばん条件がそろっているので。 */
  function weightOfDay(day) {
    const list = (dietIndex_().weights.get(day) || []).slice()
      .sort((a, b) => (a.time || "00:00").localeCompare(b.time || "00:00"));
    return list.length ? list[0] : null;
  }

  function latestWeight() {
    const list = sortedWeights();
    return list.length ? list[0] : null;
  }

  /**
   * 前回どんな条件で量ったか。次の一件にそのまま出しておくためのものです。
   * 量る条件はふつう毎日おなじなので、毎回二つ選ばせるのは手数の無駄。
   * それでも **既定では埋めません**——一度も選んでいない人に、こちらが
   * 決めた条件を書き込むのは、記録ではなく作り話なので。
   */
  function lastWeightCondition() {
    const found = sortedWeights().find((w) => w.meal != null || w.clothed != null);
    return found ? { meal: found.meal, clothed: found.clothed, wear: found.wear || null }
      : { meal: null, clothed: null, wear: null };
  }

  /* --- 食事 --- */

  function addMeal({ day, time, slot, items, memo, ai } = {}) {
    const rec = cleanMeal({
      day: day || KN.util.todayKey(),
      // time: null は「時刻を持たない」です（区分だけで書く記録がこれ）。
      time: time === null ? null : (time || KN.util.nowTime()),
      slot, items, memo, ai,
    }, 0);
    if (!rec) return null;
    update((s) => { s.diet.meals.push(rec); });
    return rec;
  }

  function updateMeal(id, patch) {
    update((s) => {
      const m = s.diet.meals.find((x) => x.id === id);
      if (!m) return;
      // 明細・AI の欄を渡されていなければ保存されたままなので、その知らない欄も残す（keepUnknown）。
      const next = cleanMeal({ ...m, ...patch }, 0, !(patch && ("items" in patch || "ai" in patch)));
      if (next) Object.assign(m, next, { id: m.id });
    });
  }

  function removeMeal(id) {
    return takeOut("diet.meals", id);
  }

  function mealsOfDay(day) {
    const order = { memo: -1, breakfast: 0, lunch: 1, dinner: 2, snack: 3 };
    return (dietIndex_().meals.get(day) || []).slice()
      .sort((a, b) => (order[a.slot] - order[b.slot]) || String(a.time).localeCompare(String(b.time)));
  }

  /* --- 区分ごとの食事メモ ---

     朝・昼・夜・間食の四つを、それぞれ一枚の紙として読み書きします。
     入れ物は前と同じ meals のままです（作り替えると、いままでの記録が
     読めなくなります）。同じ区分に何件も残っている古い記録は、読むときに
     つなげて一つの文として見せ、書くときに一件へまとめます——ただし、
     数（items）を持っている記録は消しません。文だけを預かります。 */

  /* ---------------- アイコンの言い換え・報告 ----------------

     食事メモは自由記述なので、買うもの・やることのように記録へ
     `icon` 欄を持たせられません。かわりに、**入力した文字列そのもの**を
     鍵にした辞書を一つ持ちます。買うもの・やることの絵選びと同じ
     `KN.util.foldKana` で畳むので、表記の揺れ（全角半角・かな）は
     吸収されます。 */

  function foldOverrideKey(name) {
    return KN.util.foldKana(String(name == null ? "" : name).trim());
  }

  /** その文字列に、自分で決めた絵があれば返します（無ければ ""）。
      `product-icons.js` の `findKey` が、辞書を引くより先にここへ聞きます。 */
  function getIconOverride(name) {
    const k = foldOverrideKey(name);
    return k ? (state.iconOverrides[k] || "") : "";
  }

  /** 絵を決めます。key が無ければ「おまかせ」に戻す＝辞書ごと削除します
      （空文字列を値として持たせると、"何も出さないのが正解" だったのか
      "まだ決めていない" だったのかが区別できなくなるため）。 */
  function setIconOverride(name, key) {
    const k = foldOverrideKey(name);
    if (!k) return;
    update((s) => {
      if (key) s.iconOverrides[k] = key;
      else delete s.iconOverrides[k];
    });
  }

  /** 報告を一件、いまの形へそろえます。`kind` / `chosen` / `note` は
      2026年9月に足した欄なので、それより前に残した報告は持っていません
      ——**欠けていたら `gotIcon` から割り出します**（絵が出ていたなら
      「絵がちがう」、出ていなかったなら「言葉が無い」）。読む側は、いつ
      書かれた報告でも同じ形で受け取れます。

      `reconcile()` から呼ばれる＝**load の経路にいる**ので、`function` 宣言で
      置くこと（`const` で下に書くと TDZ で落ちます）。 */
  function cleanIconReport(r) {
    const gotIcon = String(r.gotIcon || "");
    const kind = (r.kind === "missing" || r.kind === "wrong")
      ? r.kind
      : (gotIcon ? "wrong" : "missing");
    return {
      id: r.id,
      text: String(r.text),
      screen: String(r.screen || ""),
      gotIcon,
      kind,
      /* 「正しくはこの絵」。報告のついでに選び直したものがあれば、その鍵。
         「おまかせにする」を選んだときは空——**空文字列と「選んでいない」を
         区別しません**。どちらも「正解はまだ言えていない」で同じなので
         （`iconOverrides` が空を値に持たない理由とは、逆向きに同じ話です）。 */
      chosen: String(r.chosen || ""),
      note: String(r.note || ""),
      createdAt: r.createdAt || "",
    };
  }

  /** 「この絵はちがう」の記録を1件足します。送り先が無いので、この端末に
      残すだけです——見返す、またはコピーして次に伝える先。

      `kind` は**呼ぶ側が渡します**。引く順番（やること＝こと辞書→品物辞書、
      買うもの＝品物辞書）を知っているのは画面の側だけなので、ここで
      引き直すと画面と違う答えを出しかねません。渡されなければ `gotIcon`
      から割り出します。

      同じ言葉・同じ画面の報告がすでにあれば**差し替えます**。同じ言葉が
      並ぶと、渡された側は何件あるのか数えることになりますが、知りたいのは
      「どの言葉が困っているか」だけなので。新しいほうが選び直した絵
      （`chosen`）を持っている、という理由もあります。 */
  function addIconReport({ text, screen, gotIcon, kind, chosen, note }) {
    const t = String(text || "").trim();
    if (!t) return;
    const rec = cleanIconReport({
      id: KN.util.uid("ir"), text: t, screen: screen || "", gotIcon: gotIcon || "",
      kind, chosen, note, createdAt: KN.util.today(),
    });
    const same = (r) => r.text === rec.text && r.screen === rec.screen;
    update((s) => {
      s.iconReports = [rec, ...s.iconReports.filter((r) => !same(r))];
    });
  }

  function removeIconReport(id) {
    update((s) => { s.iconReports = s.iconReports.filter((r) => r.id !== id); });
  }

  /** その区分に書いてあることを、一本の文にして返します。 */
  function slotMemo(day, slot) {
    return mealsOfDay(day)
      .filter((m) => m.slot === slot && String(m.memo || "").trim())
      .map((m) => m.memo.trim())
      .join("\n");
  }

  /** これまでに書いた食事の言葉（打つときの候補。2026年10月3日）。写さず引く——
      記録から開くたびに数えます。区切りは空白・読点・改行。
      { word, score, often } を score の高い順に返します（2026年10月4日）。
      score … 書いた日ごとに、古いほど軽く（21日で半分）。ほかの区分の日は 1/4。
      often … 何も打っていなくても出す言葉。**この区分で**くり返し、いまも書いている
              もの（この区分だけの score が 1.5 以上——一度きりの機内食や旅先の
              食事は出ず、朝の卵は朝にだけ出る）。打ちかけで絞るときは全部から。 */
  function mealWords(slot) {
    const fold = KN.util.foldKana;
    const today = KN.util.dayDate(KN.util.todayKey());
    const seen = new Map();
    diet().meals.forEach((m) => {
      const d = KN.util.dayDate(m.day);
      const age = d && today ? Math.max(0, Math.round((today - d) / 864e5)) : 365;
      const w8 = Math.pow(0.5, age / 21);
      const days = new Set();   // 一つの記録に同じ言葉が二度あっても一回
      String(m.memo || "").split(/[\s、,，。;；]+/).forEach((w) => {
        if (!w || w.length > 24) return;
        const k = fold(w);
        if (!k || days.has(k)) return;
        days.add(k);
        const e = seen.get(k) || { word: w, same: 0, other: 0, day: "", dayKeys: new Set() };
        const dk = `${m.slot}|${m.day}`;
        if (!e.dayKeys.has(dk)) {
          e.dayKeys.add(dk);
          if (m.slot === slot) e.same += w8; else e.other += w8;
        }
        if (String(m.day) >= e.day) { e.day = String(m.day); e.word = w; }
        seen.set(k, e);
      });
    });
    return [...seen.values()]
      .map((e) => ({ word: e.word, score: e.same + e.other / 4, often: e.same >= 1.5, day: e.day }))
      .sort((a, b) => (b.score - a.score) || b.day.localeCompare(a.day))
      .map(({ word, score, often }) => ({ word, score, often }));
  }

  /* 前にAIに推してもらった食品を覚える（写さず引く：入れ物を持たない・移行なし）。
     名前（括弧の中は外す）→ いちばん新しい日の数。その日の枠の言葉と品目が一対一に
     当たれば、利用者の書いた言葉でも引ける（「ご飯」→「ご飯（茶碗1杯）」）。 */
  const FOOD_SEP = /[\s、,，。;；・/／]+/;
  function foodKey(s) {
    return foldKana(String(s || "").replace(/[（(【[][^）)】\]]*[）)】\]]/g, "").trim().toLowerCase());
  }
  let foodMemIx = null, foodMemVer = -1;
  function foodMemory() {
    if (foodMemIx && foodMemVer === version) return foodMemIx;
    const ix = new Map();
    const put = (k, it, day) => {
      if (!k || k.length > 24) return;
      const cur = ix.get(k);
      if (cur && cur.day > day) return;
      ix.set(k, { kcal: it.kcal, p: it.p, f: it.f, c: it.c, fiber: it.fiber == null ? null : it.fiber, day });
    };
    const byDay = new Map();
    diet().meals.forEach((m) => {
      if (!byDay.has(m.day)) byDay.set(m.day, []);
      byDay.get(m.day).push(m);
    });
    byDay.forEach((meals, day) => {
      const ai = [];
      meals.forEach((m) => m.items.forEach((it) => {
        if (it.from !== "ai" || it.name === "AI推計" || !(it.kcal > 0)) return;
        ai.push({ it, key: foodKey(it.name), slot: it.slot || (m.slot !== "memo" ? m.slot : null) });
      }));
      if (!ai.length) return;
      ai.forEach((a) => put(a.key, a.it, day));
      MEAL_SLOTS.forEach((sl) => {
        if (sl === "memo") return;
        const words = [...new Set(meals.filter((m) => m.slot === sl)
          .flatMap((m) => String(m.memo || "").split(FOOD_SEP)).map(foodKey).filter(Boolean))];
        const its = ai.filter((a) => a.slot === sl);
        const hits = (w, a) => a.key && (a.key.includes(w) || w.includes(a.key));
        words.forEach((w) => {
          if (its.some((a) => a.key === w)) return;
          const m = its.filter((a) => hits(w, a));
          if (m.length !== 1 || words.filter((v) => hits(v, m[0])).length !== 1) return;
          put(w, m[0].it, day);
        });
      });
    });
    foodMemIx = ix; foodMemVer = version;
    return ix;
  }

  /** その区分の文を書き換えます。空にすると、数を持たない記録は消えます。 */
  function setSlotMemo(day, slot, text) {
    if (!MEAL_SLOTS.includes(slot) || slot === "memo") return null;
    const list = mealsOfDay(day).filter((m) => m.slot === slot);
    const memo = String(text == null ? "" : text).trim();
    if (!list.length) return memo ? addMeal({ day, slot, time: null, memo }) : null;
    // 一件目に文をまとめ、残りからは文だけを外します（数は残します）。
    list.slice(1).forEach((m) => {
      if (m.items.length || m.ai) updateMeal(m.id, { memo: "" });
      else removeMeal(m.id);
    });
    const head = list[0];
    if (!memo && !head.items.length && !head.ai) { removeMeal(head.id); return null; }
    updateMeal(head.id, { memo });
    return diet().meals.find((m) => m.id === head.id) || null;
  }

  /**
   * 食べたもの・書いたことから、文字でさがします。
   *
   * 探す先は、人が**自分で書いた文**（各区分のメモと、その日の一言）と、
   * 数として並べた食品の名まえです。日ごとにまとめて、新しい順に返します。
   * 「あの日、何食べたっけ」に答えるためのものなので、日そのものが答え
   * ——画面はここから、その日へ跳びます。
   */
  function searchDietDays(q) {
    const needle = foldKana(String(q || "").trim().toLowerCase());
    if (!needle) return [];
    const hit = (s) => !!s && foldKana(String(s).toLowerCase()).indexOf(needle) >= 0;
    const byDay = new Map();
    diet().meals.forEach((m) => {
      const found = [];
      if (hit(m.memo)) found.push(String(m.memo).trim());
      m.items.forEach((it) => { if (hit(it.name)) found.push(it.name); });
      if (!found.length) return;
      const cur = byDay.get(m.day) || { day: m.day, slots: [], text: [] };
      if (!cur.slots.includes(m.slot)) cur.slots.push(m.slot);
      found.forEach((w) => { if (!cur.text.includes(w)) cur.text.push(w); });
      byDay.set(m.day, cur);
    });
    return [...byDay.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
  }

  /* --- 一日ぶんの食事メモ ---

     時間帯に分けて書くのは、続きません。書くのは一本の文で、
     あとから数を足したくなったらその同じ一件に足します
     （別の入れ物にすると、メモと数が離れて、どちらが本当か分からなく
     なります）。一日に一件だけです。 */
  function dayMemo(day) {
    return diet().meals.find((m) => m.day === day && m.slot === "memo") || null;
  }

  /**
   * メモを書き換えます。空にすると、数も持っていなければ消えます。
   * items と ai は、渡さなければ **いまのものを残します**（メモだけ直したい
   * ときに、AIの推計まで消えてしまわないように）。
   */
  function setDayMemo(day, text, items, ai) {
    const cur = dayMemo(day);
    const memo = String(text == null ? (cur ? cur.memo : "") : text);
    const next = items === undefined ? (cur ? cur.items : []) : items;
    const nextAi = ai === undefined ? (cur ? cur.ai : null) : ai;
    if (!memo.trim() && !(next || []).length && !nextAi) {
      if (cur) removeMeal(cur.id);
      return null;
    }
    if (cur) { updateMeal(cur.id, { memo, items: next, ai: nextAi }); return dayMemo(day); }
    return addMeal({ day, slot: "memo", memo, items: next, ai: nextAi });
  }

  /* --- お酒 --- */

  function addDrink(d) {
    const rec = cleanDrink(d);
    if (!rec) return null;
    update((st) => { st.diet.drinks.push(rec); });
    return rec;
  }

  function updateDrink(id, patch) {
    let out = null;
    update((st) => {
      const i = st.diet.drinks.findIndex((x) => x.id === id);
      if (i < 0) return;
      const merged = keepUnknown(st.diet.drinks[i], cleanDrink({ ...st.diet.drinks[i], ...patch, id }));
      if (merged) { st.diet.drinks[i] = merged; out = merged; }
    });
    return out;
  }

  function removeDrink(id) {
    return takeOut("diet.drinks", id);
  }

  function drinksOfDay(day) {
    return (dietIndex_().drinks.get(day) || []).slice()
      .sort((a, b) => String(a.time || "").localeCompare(String(b.time || ""))
                   || String(a.at).localeCompare(String(b.at)));
  }

  /** その日の合計。飲んでいない日は null（0 と「無い」は別のことです）。 */
  function drinkTotals(day) {
    return KN.drinks ? KN.drinks.totals(drinksOfDay(day)) : null;
  }

  /* --- 飲みたくなったとき --- */

  function addUrge(u) {
    const rec = cleanUrge({ time: KN.util.nowTime(), ...u, day: (u && u.day) || todayKey() });
    if (!rec) return null;
    // あとから一気に書いた一件（結果まで入っている）も、決まった時刻を持ちます
    // ——updateUrge と同じ扱いにしないと、書き方で欄の有無が変わります。
    if (rec.outcome && !rec.closedAt) rec.closedAt = rec.at;
    update((st) => { st.diet.urges.push(rec); });
    return rec;
  }

  function updateUrge(id, patch) {
    let out = null;
    update((st) => {
      const i = st.diet.urges.findIndex((x) => x.id === id);
      if (i < 0) return;
      const was = st.diet.urges[i];
      const merged = keepUnknown(was, cleanUrge({ ...was, ...patch, id }));
      if (!merged) return;
      /* 「どうなったか」を書いた時刻。あとから「何分で決まったか」を
         数えるために持ちます——書いた本人にしか分からない数なので、
         推さずに、書かれた瞬間のものを取ります。一度入ったら、その後
         書き直しても最初の時刻のままにします（決まったのはそのときなので）。 */
      if (merged.outcome && !was.outcome) merged.closedAt = new Date().toISOString();
      if (!merged.outcome) merged.closedAt = null;
      st.diet.urges[i] = merged;
      out = merged;
    });
    return out;
  }

  function removeUrge(id) {
    return takeOut("diet.urges", id);
  }

  function urgesOfDay(day) {
    return (dietIndex_().urges.get(day) || []).slice()
      .sort((a, b) => String(a.time || "").localeCompare(String(b.time || ""))
                   || String(a.at).localeCompare(String(b.at)));
  }

  /** --- その人の食品 --- */

  function addUserFood(food) {
    const rec = cleanUserFood(food);
    if (!rec) return null;
    update((s) => { s.diet.foods.push(rec); });
    return rec;
  }

  /** その人の食品を先に、無ければ成分表から。直した値のほうが本人には正しい。 */
  function findFood(name) {
    const key = KN.util.foldKana(String(name || "").trim());
    if (!key) return null;
    const mine = diet().foods.find((f) => KN.util.foldKana(f.name) === key);
    if (mine) return mine;
    return KN.foodData.lookup(name);
  }

  /* --- 機械が測ったもの --- */

  /**
   * ヘルスケアからの一件を入れる。同じものが二度入らないようにするのが
   * ここの仕事です。見分け方は二段構え——
   *   1. externalId が来ていれば、それが同じなら同じもの（上書き）
   *   2. 一日ぶんで一つに決まる種目（歩数など）は、その日のぶんを差し替え
   * どちらでもなければ新しい一件として足します。
   * @returns "added" | "updated" | null
   */
  function putHealth(sample) {
    const rec = cleanHealth({ ...sample, importedAt: new Date().toISOString() });
    if (!rec) return null;
    let result = "added";
    update((s) => {
      const list = s.diet.health;
      let at = -1;
      if (rec.externalId) {
        at = list.findIndex((h) => h.externalId && h.externalId === rec.externalId);
      }
      /* 日ごとに一つの種目でも、外の印を持っている一件は差し替えの相手に
         しません。印があるということは「その一件」を指しているので、
         その日ぜんぶの代表として上書きしてよいものではありません。 */
      if (at < 0 && !rec.externalId && DAILY_TYPES.includes(rec.type)) {
        at = list.findIndex((h) => h.type === rec.type && h.day === rec.day && !h.externalId);
      }
      /* 手で書いた値は、取り込みで消しません——体重と同じ扱いです。
         打ったということは、その人がその数を正しいと思ったということ。
         また機械に任せたくなったら、記録の画面でその値を消せば、次の
         取り込みからまた入ってくるようになります。 */
      if (at >= 0 && list[at].source === "manual" && rec.source !== "manual") {
        result = "kept";
        return;
      }
      if (at >= 0) {
        const keepId = list[at].id;
        list[at] = { ...rec, id: keepId };
        result = "updated";
      } else {
        list.push(rec);
      }
    });
    return result === "kept" ? null : result;
  }

  /** 手で書く／直す。取り込みとは別の入口です。 */
  function setHealth(day, type, value, extra) {
    const rec = cleanHealth({
      type, day, value,
      unit: (extra && extra.unit) || "",
      label: (extra && extra.label) || "",
      kcal: extra && extra.kcal,
      time: extra && extra.time,
      source: "manual",
    });
    if (!rec) return null;
    update((s) => {
      const at = s.diet.health.findIndex((h) => h.type === type && h.day === day && !h.externalId);
      if (at >= 0) s.diet.health[at] = { ...rec, id: s.diet.health[at].id };
      else s.diet.health.push(rec);
    });
    return rec;
  }

  /** その日のその種目を消す。消せば、次の取り込みでまた機械の値が入ります。 */
  function clearHealth(day, type) {
    update((s) => {
      s.diet.health = s.diet.health.filter((h) => !(h.day === day && h.type === type));
    });
  }

  function removeHealth(id) {
    return takeOut("diet.health", id);
  }

  /** その日のその種目。日ごとに一つのものは一件、ワークアウトは全部。 */
  function healthOfDay(day, type) {
    const list = dietIndex_().health.get(day) || [];
    return type ? list.filter((h) => h.type === type) : list.slice();
  }

  /* その日の数字が、いつ入ったか。

     `diet.sync.lastAt` とは別のものです。あちらは「最後に何かが取り込まれた
     時刻」で、いま見ている日の話をしていません——昨日を開いていても今朝の
     時刻が出ます。画面で言いたいのは「**この数字は何時時点か**」なので、
     その日の記録そのものが持っている `importedAt` のいちばん新しいものを
     見ます。

     手で書いた記録は数えません。あれは取り込みの新しさとは関係が無く、
     混ぜると「さっき手で直したから最新」に見えてしまいます。
     どの種目を見るかは呼ぶ側が決めます（渡さなければ、その日ぜんぶ）。

     @returns {string|null} ISO の時刻。機械から入った記録が無ければ null。 */
  function healthSeenAt(day, types) {
    const want = Array.isArray(types) && types.length ? types : null;
    let best = null;
    (dietIndex_().health.get(dayKeyOf(day)) || []).forEach((h) => {
      if (!h || h.source === "manual" || !h.importedAt) return;
      if (want && want.indexOf(h.type) < 0) return;
      if (best == null || h.importedAt > best) best = h.importedAt;
    });
    return best;
  }

  /** その日のその種目の合計。無ければ null——0 と「測っていない」は違います。 */
  function healthValue(day, type) {
    const list = healthOfDay(day, type);
    if (!list.length) return null;
    if (DAILY_TYPES.includes(type)) {
      // 日ごとに一つのはずですが、外から入ったものが並んだときは最大を採ります
      // （一日の途中で取り込んだ半端な歩数が、夜のぶんを消さないように）。
      return list.reduce((max, h) => Math.max(max, h.value), 0);
    }
    return list.reduce((sum, h) => sum + h.value, 0);
  }

  function setGoal(patch) {
    update((s) => { s.diet.goal = { ...s.diet.goal, ...patch }; });
  }

  function markSynced(counts) {
    update((s) => {
      // 入ったのだから、読めなかった印はここで消えます。
      s.diet.sync = { lastAt: new Date().toISOString(), added: counts.added || 0,
                      updated: counts.updated || 0, lockedAt: null };
    });
  }

  /** 読めない便が届いた（ロック中のショートカット）。記録には触りません。 */
  function markSyncLocked() {
    update((s) => { s.diet.sync = { ...s.diet.sync, lockedAt: new Date().toISOString() }; });
  }

  /* ---------------- daily ---------------- */

  /* 日付は「日のかぎ」（YYYY-MM-DD）で持ちます。today() は時刻まで持つので、
     そのまま入れると こよみの粒も「その日だけ」の絞り込みも当たりません
     （月の絞り込みだけは先頭7文字で偶然当たるので、気づきにくい種類の食い違い
     です）。入口で一度だけ削ります。

     **削る前に、時刻を持つ値はローカルの日に直します**（toDayKey）。先頭
     10文字で切るだけだと、today() の値は UTC の日になり、日本時間の0〜9時の
     ものが前の日に付きます。いまの呼び出し元はみな日のかぎを渡しているので
     実際には起きていませんが、切るだけの形は、渡し間違えた日にだけ静かに
     ずれる罠なので。読めない値だけは、これまでどおり先頭10文字。 */
  const dayKeyOf = (v) => {
    const s = String(v || todayKey());
    return toDayKey(s) || s.slice(0, 10);
  };

  const archive = () => state.archive || (state.archive = emptyArchive());
  const stamp = () => new Date().toISOString();

  /**
   * 積み上がりを一つ足します。
   *
   * **必須は type と title だけ**です。amount も unit も memo も、無いまま
   * 記録が成立します——「何ページ読んだか」を思い出せないと書けない仕組みは、
   * 書かない理由になります。ここで入力を止めないことのほうが、数の正確さより
   * ずっと大事です。
   */
  function addEntry(e) {
    const at = stamp();
    const row = {
      id: uid(),
      date: dayKeyOf(e.date),
      type: e.type || "done",
      title: String(e.title || "").trim(),
      amount: (e.amount === "" || e.amount == null) ? null : Number(e.amount),
      unit: e.unit || null,
      memo: e.memo ? String(e.memo) : "",
      tags: Array.isArray(e.tags) ? e.tags : [],
      favorite: false,
      // 読書だけが使います。他の種類では null のままです。
      kind: e.kind || null,
      author: e.author ? String(e.author).trim() : null,
      pageFrom: (e.pageFrom === "" || e.pageFrom == null) ? null : Number(e.pageFrom),
      pageTo: (e.pageTo === "" || e.pageTo == null) ? null : Number(e.pageTo),
      createdAt: at,
      updatedAt: at,
      /* 道の上の長さと始まり・結んだやること（3.0 の A1）。持たない記録には欄を足さない（T0）。 */
      ...(e.minutes != null ? { minutes: cleanMinutes(e.minutes) } : {}),
      ...(e.at != null ? { at: KN.util.isTime(e.at) ? e.at : null } : {}),
      ...(e.todo ? { todo: String(e.todo) } : {}),
      ...(e.note ? { note: String(e.note) } : {}),
      ...(e.fromNote ? { fromNote: String(e.fromNote) } : {}),
    };
    if (!isFinite(row.amount)) row.amount = null;
    if (!isFinite(row.pageFrom)) row.pageFrom = null;
    if (!isFinite(row.pageTo)) row.pageTo = null;
    applyReadingPages(row);
    update((s) => { s.archive.entries.push(row); });
    return row;
  }

  /* 開始・終了ページから、読んだページ数を出します。120→150 なら 31ページ。
     終了が開始より小さい・どちらか欠けている、のときは何も計算しません
     ——当てずっぽうの数を出すより、空のほうがまだ正直です。 */
  function applyReadingPages(row) {
    if (row.type !== "reading") return;
    if (row.pageFrom != null && row.pageTo != null && row.pageTo >= row.pageFrom) {
      // 開始・終了の両方を読んだページに数えます（120ページ目から150ページ目
      // までなら、両端を含めて31ページぶん読んだことになります）。
      row.amount = row.pageTo - row.pageFrom + 1;
      row.unit = "ページ";
    } else {
      row.amount = null;
    }
  }

  function removeEntry(id) {
    return takeOut("archive.entries", id);
  }

  /* 一件を外し、**同じものを同じ場所へ戻す関数**を返す（消したときの「元に戻す」。
     roadmap-2.0 の V18）。記録の形は変えない。戻すときにもう同じ id があれば何もしない（二度押し）。
     戻す関数には `gone`（どこの・何番目の・何を）を付ける——本人が消したところだけが keepGone へ渡す
     （足したのを取り消す removeTodo などは渡さない）。 */
  const PLACES = {
    "todos": [(s) => s, "todos"],
    "diet.weights": [(s) => s.diet, "weights"],
    "diet.meals": [(s) => s.diet, "meals"],
    "diet.drinks": [(s) => s.diet, "drinks"],
    "diet.urges": [(s) => s.diet, "urges"],
    "diet.health": [(s) => s.diet, "health"],
    "archive.entries": [(s) => s.archive, "entries"],
  };
  function takeOut(path, id) {
    const [host, key] = PLACES[path];
    const at = host(get())[key].findIndex((x) => x.id === id);
    if (at < 0) return () => {};
    const snapshot = JSON.parse(JSON.stringify(host(get())[key][at]));
    update((s) => { host(s)[key] = host(s)[key].filter((x) => x.id !== id); });
    const undo = () => { putIn(path, at, snapshot); dropGone(path, id); };
    undo.gone = { path, at, item: snapshot };
    return undo;
  }
  function putIn(path, at, item) {
    const [host, key] = PLACES[path];
    if (host(get())[key].some((x) => x.id === item.id)) return;
    update((s) => {
      const next = host(s)[key].slice();
      next.splice(Math.min(at, next.length), 0, item);
      host(s)[key] = next;
    });
  }
  /** 入れたばかりの一件を外す手（記録した知らせの元に戻す）。消すのではないので delMenu を通さず、さっき消したものにも控えない。 */
  function unrecord(path, id) {
    return () => {
      const [host, key] = PLACES[path] || [];
      if (host && host(get())[key].some((x) => x.id === id)) update((s) => { host(s)[key] = host(s)[key].filter((x) => x.id !== id); });
    };
  }
  /** 直す前の控え。返りは、その一件をそのまま前の姿へ戻す手（からだの記録の［時刻］・直したあとの元に戻す）。 */
  function keepRecord(path, id) {
    const [host, key] = PLACES[path] || [];
    const cur = host && host(get())[key].find((x) => x.id === id);
    if (!cur) return () => {};
    const snap = JSON.parse(JSON.stringify(cur));
    return () => update((s) => {
      const list = host(s)[key];
      const i = list.findIndex((x) => x.id === id);
      if (i >= 0) list[i] = snap;
    });
  }
  /** 記録の時刻（"HH:MM"）だけ直す。返りは元に戻す手（変わらなければ null）。 */
  function setRecordTime(path, id, time) {
    const [host, key] = PLACES[path] || [];
    const cur = host && host(get())[key].find((x) => x.id === id);
    if (!cur || !KN.util.isTime(time) || cur.time === time) return null;
    const undo = keepRecord(path, id);
    update((s) => { const r = host(s)[key].find((x) => x.id === id); if (r) r.time = time; });
    return undo;
  }

  /* さっき消したもの（roadmap-seamless の N13 の X18 (c)）。本人が消した一件を、最後の5件・15分だけ
     **記録の外**（`kaimono-note-gone`。書き出し・自動の控え・Dropbox に乗せない）に控える。
     設定 → バックアップの「さっき消したもの」から戻す。消した知らせが出たまま iOS に閉じられたら、
     戻ったときに知らせを出し直す（`up`。ui.js の takeGone）。読めなければ黙って捨てる。 */
  const GONE_KEY = "kaimono-note-gone", GONE_MS = 15 * 60 * 1000, GONE_MAX = 5;
  function readGone() {
    try {
      const list = JSON.parse(localStorage.getItem(GONE_KEY) || "[]");
      const now = Date.now();
      return Array.isArray(list) ? list.filter((g) => g && typeof g === "object" && PLACES[g.path]
        && g.item && typeof g.item === "object" && g.item.id != null
        && now - g.t >= 0 && now - g.t < GONE_MS) : [];
    } catch (_) { return []; }
  }
  function writeGone(list) {
    if (replica) return;
    try {
      if (list.length) localStorage.setItem(GONE_KEY, JSON.stringify(list));
      else localStorage.removeItem(GONE_KEY);
    } catch (_) { /* 置けなくても、消すことは妨げない */ }
  }
  /** takeOut が返した戻す関数を受け取り、控える（新しい順）。まとめて消したとき（配列）は、件数を越えてもその回のぶんは全部。 */
  function keepGone(undo) {
    const mine = [].concat(undo).map((u) => u && u.gone).filter(Boolean).map((g) => ({ t: Date.now(), path: g.path, at: g.at, item: g.item }));
    if (!mine.length) return;
    writeGone(mine.concat(readGone().filter((x) => !mine.some((g) => x.path === g.path && x.item.id === g.item.id))).slice(0, Math.max(GONE_MAX, mine.length)));
  }
  function dropGone(path, id) {
    const list = readGone();
    const rest = list.filter((x) => !(x.path === path && x.item.id === id));
    if (rest.length !== list.length) writeGone(rest);
  }
  /** 控えの一覧（新しい順）。 */
  function goneList() { return readGone(); }
  /** 控えた一件を同じ場所へ戻す（もう同じ id があれば戻さない）。 */
  function putBackGone(g) {
    if (!g || !PLACES[g.path]) return;
    putIn(g.path, g.at, g.item);
    dropGone(g.path, g.item.id);
  }
  /** 隠れる瞬間に出ている消した知らせ（出した時刻 ats）に当たる控えへ印。戻ったら [] で外す。 */
  function markGone(ats) {
    const list = readGone();
    let changed = false;
    list.forEach((g) => {
      const up = (ats || []).some((at) => at >= g.t && at - g.t < 2000);
      if (!!g.up !== up) { g.up = up; changed = true; }
    });
    if (changed) writeGone(list.map((g) => (g.up ? g : { t: g.t, path: g.path, at: g.at, item: g.item })));
  }
  /** 印の付いた一番新しい控えを返し、印は全部外す。 */
  function takeGoneUp() {
    const list = readGone();
    const hit = list.find((g) => g.up) || null;
    markGone([]);
    return hit;
  }

  /* ---- その日の地の文 ---- */

  const dayLog = (day) => archive().days.find((d) => d.date === day) || null;

  /**
   * 本文を元（localStorage）から外した行か（docs/storage.md の「段2の案」）。
   * 外した行は `memo: ""` と印 `memoOut: true` を持ち、本文は日記の写し
   * （js/diary-idb.js）にだけあります。**印の行は「本文がある行」**——消さない・
   * 空と見なさない・上書きしない・印を落とさない。印を外すのは、写しから
   * 本文を戻したとき（突き合わせ・復元で当てたとき）だけ。印があっても本文が
   * 空でなければ、ふつうの行です（段1の版が本文を書き戻した場合）。
   * `let state = load()` より先に呼ばれるので、巻き上げられる function で。
   */
  function memoOut(d) {
    return !!(d && d.memoOut === true && !d.memo);
  }

  /**
   * その日の行を、無ければ用意します。
   *
   * 日が変わったら、その日の欄が**最初からそこにある**ようにするためです。
   *
   * 中身は空のまま——内容も時刻も「-」で出ます。setDayLog の「空なら消す」
   * とは別の道を通します（あちらは人が消したときの話で、こちらは
   * 「まだ何も書いていない今日」を置く話なので）。
   */
  function ensureDayLog(day) {
    const d = dayKeyOf(day);
    if (dayLog(d)) return dayLog(d);
    update((s) => {
      if (s.archive.days.some((x) => x.date === d)) return;
      s.archive.days.push({
        date: d, memo: "", wake: null, sleep: null,
        wakeSource: "manual", sleepSource: "manual",
        createdAt: null,      // まだ人が書いていないので、作成時刻も持ちません（「-」で出ます）
        updatedAt: null,
      });
    });
    return dayLog(d);
  }

  /**
   * 一日ぶんを書き換えます。**空にしたら行ごと消えます**——書きかけの空行が
   * 溜まると、月を眺めたときに「何も書いていない日」と「空の行がある日」が
   * 見分けられなくなります（setDayMemo と同じ考え方）。
   */
  /**
   * 本文を、書いてあるものが `from` と同じ日だけ `to` に置き換えます（まとめて一度に書く）。
   * 並び・時刻・作成・更新・書き手の印には触れません（人が書き直したわけではないので）。
   * 本文を外した行（memoOut）・同じ日付の二つ目は見ません。置き換えた数を返します。
   * @param {{date: string, from: string, to: string}[]} list
   */
  function swapMemos(list) {
    let n = 0;
    const want = (list || []).filter((c) => c && c.date && typeof c.from === "string" && typeof c.to === "string" && c.to);
    if (!want.length) return 0;
    update((s) => {
      want.forEach((c) => {
        const cur = s.archive.days.find((d) => d.date === c.date);
        if (!cur || memoOut(cur) || cur.memo !== c.from) return;
        cur.memo = c.to;
        n++;
      });
    });
    return n;
  }

  function setDayLog(day, patch, opts) {
    /* 誰が書いたか。人が打ったものは "manual"、ヘルスケアからの取り込みは
       "health"。**取り込みは手で打った時刻を上書きしません**——毎朝の便が
       黙って直しにくると、直したことのほうが消えるので（putHealth が体重で
       やっているのと同じ決めごとです）。 */
    const from = (opts && opts.source) || "manual";
    update((s) => {
      const cur = s.archive.days.find((d) => d.date === day);
      /* 本文を外した行（memoOut）は、本文に触れません——空にも、上書きにも
         しません。本文は写しにだけあるので、ここで空と見なすと、行ごと消えて
         写しからも消えます。時刻だけは書けます（読めない日の紙と同じ）。 */
      const out = memoOut(cur);
      /* 印は**起床と就寝で別々に**持ちます。一つで兼ねると、取り込みが
         起床を書いた時点で印が health に変わり、その同じ便の次の一手で
         就寝の手入力保護が外れます（実データで踏みました）。 */
      const srcOf = (field) => {
        const k = field === "wake" ? "wakeSource" : "sleepSource";
        return (cur && cur[k]) ? cur[k] : "manual";
      };
      const keepTime = (field) => {
        const mine = cur ? cur[field] : null;
        // 取り込みは、人が入れた時刻には触れません。
        if (from !== "manual" && mine && srcOf(field) === "manual") return { v: mine, kept: true };
        if (patch[field] === undefined) return { v: mine, kept: true };
        return { v: patch[field] || null, kept: false };
      };
      const w = keepTime("wake"), sl = keepTime("sleep");
      const next = {
        date: day,
        memo: out ? "" : patch.memo === undefined ? (cur ? cur.memo : "") : String(patch.memo || ""),
        wake: w.v,
        sleep: sl.v,
        /* 空の一件（`ensureDayLog` が置いたもの）は `createdAt` を持ちません
           ——まだ人が書いていないので。だから**持っていなければ、いま押す**
           こと。`cur ? cur.createdAt : stamp()` と書いていたころは、紙を一度
           開いてから書いた日だけ「作成 -」のまま残りました。 */
        createdAt: (cur && cur.createdAt) ? cur.createdAt : stamp(),
      };
      /* 実際に書き替えた欄だけ、書き手の印を更新します（メモだけ直したときに
         時刻の出どころが人へ移ってしまわないように）。 */
      next.wakeSource = w.kept ? srcOf("wake") : from;
      next.sleepSource = sl.kept ? srcOf("sleep") : from;

      /* 睡眠の四つの型。持っていれば残し、渡されたら差し替えます。
         画面には出しません——月の書き出しに載せるためのものです。 */
      const stages = patch.sleepStages === undefined
        ? (cur ? cur.sleepStages : null)
        : (patch.sleepStages || null);
      if (stages) next.sleepStages = stages;
      if (out) next.memoOut = true;
      /* 知らない欄・今日の一枚（photo）は元の一件から残す（docs/storage.md「知らない欄」。組み直す欄は落とす）。 */
      keepUnknown(cur, next, ["sleepStages", "memoOut", "updatedAt"]);

      const empty = !out && !next.memo.trim() && !next.wake && !next.sleep && !next.sleepStages && !photoOf(next);
      /* 差し替えるのは先の一つ（cur）だけ、位置もそのまま——同じ日付の二つ目（前の版の控え由来）の本文を消さず、
         どれが「先の一つ」かも変えない（写しは先の一つを持つ）。 */
      const at = s.archive.days.indexOf(cur);
      if (empty) {
        if (at >= 0) s.archive.days.splice(at, 1);
      } else {
        /* 「更新」は**人が書き直したこと**を言う印です。毎朝の取り込みで
           動かすと、触ってもいない日が更新済みになり、何も言わなくなります。
           取り込みは更新日時に触れません。 */
        next.updatedAt = from === "manual" ? stamp() : (cur ? cur.updatedAt : stamp());
        if (at >= 0) s.archive.days[at] = next; else s.archive.days.push(next);
      }
    });
    return dayLog(day);
  }

  /**
   * 日記の取り込み（D7。設定 → 日記を取り込む）。取り込み道具
   * （tools/diary-import.html）の控えを開いた、`[{date, body}]` を入れます。
   *
   * **すでに本文のある日には、一字も触れません**（上書きしない・書き足さない）。
   * 入れるのは、その日の行が無い日と、行はあっても本文が空の日だけ。同じ本文
   * なら何もしません（取り込みを二度押しても、同じものが二つにならない）。
   * 同じ日付の行が二つあるときは、先の一つだけを見ます（日記の写しと同じ。
   * docs/storage.md）。
   *
   * 取り込んだ行の「作成」「更新」は空のまま（「-」で出ます）——いま作った
   * わけでも、いま書き直したわけでもないので。
   *
   * **上掛け（`replace`。2026年9月30日、利用者が決めた）**：くらしノートで
   * 書いてからジャーナルに写し、そこで書き足す使い方があるので、本文のある日を
   * 控えの本文で置き換えることもできます。本文のある日は三つに分けて見ます
   * （空白・改行と全角半角の違いは、PDF の読み取りで変わるので見ません）。
   *   - 同じ（`same`）…… 何もしない。
   *   - 書き足し（`grow`）…… くらしノートの文が、控えの本文の中にそのまま
   *     ある。`replace` が "grow" か "all" なら置き換える。
   *   - 変わった（`differ`）…… それ以外。`replace` が "all" のときだけ置き換える。
   *     どの日かは `differDays` に（画面が日付を見せて、利用者が決める）。
   *   本文を外した行（memoOut）は、どのときも触れません。
   *   置き換えても「作成」「更新」は動かしません（取り込みは更新日時に触れない）。
   *
   * @param {Array<{date:string, body:string}>} list
   * @param {{dry?: boolean, replace?: ""|"grow"|"all"}} [opts] dry なら数えるだけで書きません
   * @returns {{add:number, fill:number, same:number, kept:number, grow:number,
   *   differ:number, differDays:string[], replaced:number, chars:number,
   *   from:string, to:string}}
   *   kept は、本文があって、そのままにする日（置き換えない書き足し・変わった日も含む）。
   *   chars は、書けば記録に増える字数のおおよそ（容量の見積もり用）。
   *   from / to は、読めた日の最初と最後（暦に無い日は含まない）。
   *   bodies は、入れる本文 { date, memo, at }（日記を元から外したあと、写しへ
   *   先に届けるため。docs/storage.md の罠b）。
   */
  function importDiary(list, opts) {
    const replace = (opts && opts.replace) || "";
    const r = { add: 0, fill: 0, same: 0, kept: 0, grow: 0, differ: 0, differDays: [], replaced: 0, chars: 0, from: "", to: "", bodies: [] };
    /* 比べるときだけの形。PDF から読んだ字は、改行や空白の位置、全角半角が
       くらしノートの本文と違ってくるので、そこは見ません。 */
    const flat = (t) => String(t).normalize("NFKC").replace(/\s+/g, "");
    const want = new Map();
    (Array.isArray(list) ? list : []).forEach((x) => {
      const d = x && toDayKey(x.date);
      const body = x && typeof x.body === "string" ? x.body : "";
      // 同じ日が二度来たら、先のものを。空の本文は入れる意味が無いので飛ばします。
      // 暦に無い日（2月30日など）は、どの日にも出ない行になるので入れません。
      const real = d && KN.util.dayKey(KN.util.dayDate(d)) === d;
      if (real && d === x.date && body.trim() && !want.has(d)) want.set(d, body);
    });
    const keys = [...want.keys()].sort();
    r.from = keys[0] || "";
    r.to = keys[keys.length - 1] || "";
    const plan = (days) => {
      const act = [];
      want.forEach((body, date) => {
        const cur = days.find((d) => d.date === date);
        const mine = cur ? String(cur.memo || "") : "";
        if (cur && mine === body) { r.same++; return; }
        // 本文を外した行（memoOut）も、本文のある日です。上掛けでも触れません。
        if (cur && memoOut(cur)) { r.kept++; return; }
        if (cur && mine.trim()) {
          const a = flat(mine), b = flat(body);
          if (a === b) { r.same++; return; }
          const grow = b.includes(a);
          if (grow) r.grow++;
          else { r.differ++; r.differDays.push(date); }
          if (!(replace === "all" || (grow && replace === "grow"))) { r.kept++; return; }
          r.replaced++;
          r.chars += Math.max(0, JSON.stringify(body).length - JSON.stringify(mine).length);
          act.push({ date, body, cur: true });
          return;
        }
        if (cur) r.fill++; else r.add++;
        /* JSON にしたときの長さ。行を足すなら、欄の名前ぶんも。 */
        r.chars += JSON.stringify(body).length + (cur ? 0 : 160);
        act.push({ date, body, cur: !!cur });
      });
      r.differDays.sort();
      return act;
    };
    if (opts && opts.dry) {
      const days = archive().days;
      r.bodies = plan(days).map(({ date, body, cur }) => {
        const row = cur ? days.find((d) => d.date === date) : null;
        return { date, memo: body, at: (row && row.updatedAt) || null };
      });
      return r;
    }
    update((s) => {
      plan(s.archive.days).forEach(({ date, body, cur }) => {
        if (cur) {
          s.archive.days.find((d) => d.date === date).memo = body;
          return;
        }
        s.archive.days.push({
          date, memo: body, wake: null, sleep: null,
          wakeSource: "manual", sleepSource: "manual",
          createdAt: null, updatedAt: null,
        });
      });
    });
    return r;
  }

  /* 月ぶんの地の文。**日付の新しい順**です。
     いちどは「書いた・直した順」にしていましたが、これは日誌には向きません
     ——26日に一行足しただけで、26日が27日の上に来ます。暦の並びが崩れると、
     どこを読んでいるのか分からなくなる。積み上がり（entries）が更新順なのは
     一つ一つが独立しているからで、日誌は日付そのものが背骨です。 */
  const daysOfMonth = (ym) =>
    archive().days.filter((d) => String(d.date).slice(0, 7) === ym)
      .slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));

  /* 出さない日（R9）。つらい日を思い出させないための印で、既定は出す。
     消すのではなく**出さないだけ**——その日の記録も本文もそのまま残り、
     暦から行けばいつでも読めます。 */
  /* 印は読まない（2026年10月6日・利用者）。付け外しの札を外したので、付いている印も
     効かせない——どの日も「あの日」に出る。印のデータ（archive.quiet）は消さずに残す。 */
  function isQuietDay() {
    return false;
  }
  /* 問いの元。本文（q）の無いもの・同じ本文の二つ目は落とす。function 宣言なのは reconcile（load の途中）から呼ぶため。 */
  function cleanAsks(list, keep) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    return list.filter((a) => a && typeof a === "object" && typeof a.q === "string" && a.q.trim())
      .filter((a) => !seen.has(a.q.trim()) && seen.add(a.q.trim()))
      .map((a) => {
        const rec = {
          g: typeof a.g === "string" ? a.g : "",
          w: [1, 2, 3].includes(a.w) ? a.w : 2,
          from: typeof a.from === "string" ? a.from : "",
          hint: typeof a.hint === "string" ? a.hint : "",
          q: a.q.trim(),
        };
        return keep ? keepUnknown(a, rec) : rec;   // 保存された記録（reconcile）だけ残す
      });
  }

  /** 問いの元を入れ替える（取り込み）。入れた数を返す。答えたかは本文で照らすので、同じ本文なら答えは残る。 */
  function setAsks(list) {
    const next = cleanAsks(list);
    update((s) => { s.asks = next; });
    return next.length;
  }

  function setQuietDay(date, on) {
    const day = toDayKey(date);
    if (!day) return;
    update((s) => {
      const list = (s.archive.quiet || []).filter((d) => d !== day);
      if (on) list.push(day);
      s.archive.quiet = list.sort();
    });
  }

  /** 今日の一枚（F6 の D2）：日の行の参照 `photo: { id, s }`（大きい一枚と小さい写し。ノートの画像の入れ物の id）。読めなければ null。
      function 宣言なのは setDayLog（load の途中で呼ばれうる）から呼ぶため。 */
  function photoOf(d) {
    const p = d && d.photo;
    const ok = (x) => typeof x === "string" && /^[0-9a-f]{16}$/.test(x);
    return p && typeof p === "object" && ok(p.id) && ok(p.s) ? { id: p.id, s: p.s } : null;
  }

  /** その日の一枚を付ける・替える（ref）・外す（null）。行が無ければ作る。外しても行は残す（ほかの欄は触らない）。 */
  function setDayPhoto(day, ref) {
    const date = toDayKey(day);
    const p = ref && photoOf({ photo: ref });
    if (!date || (ref && !p)) return;
    update((s) => {
      let cur = s.archive.days.find((d) => d.date === date);
      if (!cur) {
        if (!p) return;
        cur = { date, memo: "", wake: null, sleep: null, wakeSource: "manual", sleepSource: "manual", createdAt: stamp() };
        s.archive.days.push(cur);
      }
      if (p) cur.photo = p; else delete cur.photo;
      cur.updatedAt = stamp();
    });
  }

  /** 偶然の一日（F6 の D1）：書いてある過ぎた日のどれか（except は除く。ok … 絞るとき）。無ければ null。数えない。 */
  function archiveAny(except, ok) {
    const today = todayKey();
    const past = [...new Set(archive().days.filter((d) => (String(d.memo || "").trim() || memoOut(d)) && (!ok || ok(d))).map((d) => d.date))]
      .filter((d) => d && d < today && d !== except);
    return past.length ? past[Math.floor(Math.random() * past.length)] : null;
  }

  /**
   * 月ぶんを、まるごと一つの形にして返します。
   *
   * いまは書き出しにしか使いませんが、**後でこの月がどんな時間だったかを
   * 言葉にしてもらう**ときに、そのまま渡せる形にしてあります。数だけ渡すと
   * 数の話しか返ってきません。地の文（days）が一緒に入っているのはそのためです。
   */
  /** 書き出しの写しの一日：よかったことの印を「よかった：」の字に（KN.diaryPosts.outText。記録は変えない）。 */
  const outDay = (d) => {
    const P = KN.diaryPosts;
    if (!P || !d || typeof d.memo !== "string") return d;
    const memo = P.outText(d.memo);
    return memo === d.memo ? d : Object.assign({}, d, { memo });
  };

  function exportMonth(ym) {
    return {
      app: "kaimono-note",
      kind: "daily-month",
      ym,
      exportedAt: stamp(),
      days: daysOfMonth(ym).map(outDay),
    };
  }

  /** 期間ぶん（roadmap-2.0 の V22）。始まりと終わりの日を含みます。中身の形は
      月ぶんと同じで、ym の代わりに from・to。逆に渡されたら入れ替えます。
      読む用なので、機械の時刻（createdAt・updatedAt）は外します（利用者が見本に
      印を付けた・10月4日）。記録そのものからは消しません——写しから外すだけ。 */
  function exportRange(from, to) {
    const [a, b] = String(from) <= String(to) ? [from, to] : [to, from];
    const inside = (d) => { const k = String(d).slice(0, 10); return k >= a && k <= b; };
    const bare = (x) => { const { createdAt, updatedAt, ...rest } = x; return rest; };
    return {
      app: "kaimono-note",
      kind: "daily-range",
      from: a,
      to: b,
      exportedAt: stamp(),
      days: archive().days.filter((d) => inside(d.date))
        .slice().sort((x, y) => String(y.date).localeCompare(String(x.date))).map(bare).map(outDay),
    };
  }

  /* ---------------- import / export ---------------- */

  /** `at` を渡すと、その時刻を書き出し日時にします（保存できたと分かった
      ときに、同じ時刻を「前回の書き出し」として記録するため）。 */
  /** `extra` は記録の外のもの（ノートの `noteBook`。docs/notes.md）を、呼ぶ側から
      一番上の鍵として足すための口。記録の鍵とぶつかったら記録が勝ちます。 */
  /* compact：字下げを外す（Dropbox へ送る中身。約−25%。JSON のままで戻し道は同じ）。手の書き出しは人が読む形のまま。 */
  function exportJSON(at, extra, compact) {
    const settings = { ...(state.settings || {}) };
    keyUrls().forEach((k) => delete settings[k]);
    return JSON.stringify({ ...(extra || {}), ...state, settings, exportedAt: at || today(), app: "kaimono-note" }, null, compact ? undefined : 2);
  }

  /* 中継所・AI の窓口（外したが、前の版で入れた値が残る）の URL は資格情報。端末の外へ出る控え（書き出し・Dropbox）には
     載せず、戻すときは控えに無ければ今の値を残す。端末の中の自動の控えには載る。 */
  function keyUrls() { return ["healthRelayUrl", "dietAiUrl"]; }

  /** 記録の数。復元の前後・自動の控え・書き出しの確かめで、同じ物差しを
      使うためのものです。daily の日は、中身のある日だけを数えます。 */
  function countsOf(s) {
    const st = s || state;
    const len = (a) => (Array.isArray(a) ? a.length : 0);
    const d = (st && st.diet) || {};
    const arc = (st && st.archive) || {};
    const days = (Array.isArray(arc.days) ? arc.days : []).filter((x) => x
      && (String(x.memo || "").trim() || x.wake || x.sleep || x.sleepStages || memoOut(x))).length;
    return {
      products: len(st && st.products),
      stores: len(st && st.stores),
      items: len(st && st.items),
      todos: len(st && st.todos) + len(st && st.todoOut),   // 外した過去のやること（印）も
      days,
      entries: len(arc.entries),
      diet: len(d.weights) + len(d.meals) + len(d.health) + len(d.drinks)
        + len(d.foods) + len(d.urges) + len(st && st.dietOut),   // 外したからだの過去（印）も
      /* social の棚ぜんぶ（消した印の一件も）。これだけ書いている人の記録も「空」としないため。 */
      social: Object.keys(socialShelves()).reduce((n, k) => n + len(((st && (st.social || st.living)) || {})[k]), 0),
    };
  }

  /* ---------------- social の読み書き（KN.store.social） ----------------
     棚の名は socialShelves() の鍵。消すは印だけ（deletedAt）——同期の部屋にも「消した」が残り、元に戻すで戻る。
     list は消した一件を除く（{ all: true } で含める）。返す一件は写し（直すのは update で）。 */
  function socialShelf(kind) {
    const sh = socialShelves()[kind];
    if (!sh) throw new Error("social: 不明な種類 " + kind);
    return sh;
  }
  const socialCopy = (x) => (x ? JSON.parse(JSON.stringify(x)) : null);
  const socialArr = (kind) => ((state.social || {})[kind]) || [];
  function socialList(kind, opts) {
    socialShelf(kind);
    const all = !!(opts && opts.all), a = socialArr(kind), m = socialMoved();
    const xs = socialCopy(all ? a : a.filter((x) => !x.deletedAt));
    if (!m.size || kind === "ai") return xs;
    const moved = new Set(), out = xs.map((x) => { const y = socialMove(x, m); if (y.hit) moved.add(x.id); return y.rec; });
    /* 寄せて鍵が重なった準備・提案は、新しいほうだけ。 */
    const key = SOCIAL_KEY[kind];
    if (all || !key || !moved.size) return out;
    const top = new Map();
    for (const x of out) { const k = x[key], was = k && top.get(k); if (k && (!was || String(x.updatedAt) >= String(was.updatedAt))) top.set(k, x); }
    const hit = new Set(out.filter((x) => moved.has(x.id)).map((x) => x[key]));
    return out.filter((x) => !x[key] || !hit.has(x[key]) || top.get(x[key]) === x);
  }
  function socialGet(kind, id) {
    socialShelf(kind);
    const m = socialMoved(), x = socialCopy(socialArr(kind).find((y) => y.id === (m.get(id) || id)));
    return x && m.size && kind !== "ai" ? socialMove(x, m).rec : x;
  }

  /* ---- 統合（docs/social/data.md「統合」） ----
     同じ人・家が二つあるとき、片方に行き先 mergedInto と消した印を付ける。贈り物・予定・準備ほかの記録は一字も書き換えず、
     読む口（上の二つ）だけが、その id を残したほうへ寄せて返す。だから分け直せば元どおり。ai の棚は寄せない（元に戻す の控えなので）。 */
  const SOCIAL_KEY = { playbooks: "key", suggestions: "occurrenceKey" };
  const socialSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /** 統合した id → 残した id（続けて統合したら終わりまで）。残した先が無ければ寄せない。 */
  function socialMoved() {
    const m = new Map();
    for (const k of ["people", "households"]) for (const x of socialArr(k)) if (x.deletedAt && x.mergedInto) m.set(x.id, x.mergedInto);
    if (!m.size) return m;
    const ids = new Set(["people", "households"].flatMap((k) => socialArr(k).map((x) => x.id))), out = new Map();
    for (const id of m.keys()) {
      const seen = new Set([id]);
      let to = m.get(id);
      while (m.has(to) && !seen.has(to)) { seen.add(to); to = m.get(to); }
      if (!seen.has(to) && ids.has(to)) out.set(id, to);
    }
    return out;
  }
  /** 一件（写し）の中の id を寄せる。鍵の中の「p:<id>」「h:<id>」も。寄せて重なった並びは一つに（人ごとの行は、品を「、」で、額は足して）。 */
  function socialMove(x, m) {
    if (x.deletedAt && x.mergedInto) return { rec: x, hit: false };
    let hit = false;
    const swap = (s) => {
      const t = m.get(s) || (s.includes(":") ? s.replace(/\b([ph]):([^|+]+)/g, (a, k, id) => (m.has(id) ? `${k}:${m.get(id)}` : a)) : s);
      if (t !== s) hit = true;
      return t;
    };
    const idOf = (o) => (o && typeof o === "object" ? o.personId || o.toPersonId || o.childId || null : null);
    const walk = (v) => {
      if (typeof v === "string") return swap(v);
      if (!v || typeof v !== "object") return v;
      if (!Array.isArray(v)) { for (const k of Object.keys(v)) v[k] = walk(v[k]); return v; }
      const ids = v.map(idOf), out = v.map(walk);
      if (out.some((y, i) => typeof y === "string" && y !== v[i])) return [...new Set(out)];
      if (!ids.some((id, i) => id && id !== idOf(out[i]))) return out;
      const by = new Map(), rows = [];
      for (const y of out) {
        const id = idOf(y), was = id && by.get(id);
        if (!was) { if (id) by.set(id, y); rows.push(y); continue; }
        for (const [k, z] of Object.entries(y)) {
          if (was[k] == null || was[k] === "") was[k] = z;
          else if (k === "amount" && typeof z === "number" && typeof was[k] === "number") was[k] += z;
          else if (k === "item" && z && was[k] !== z) was[k] = `${was[k]}、${z}`;
        }
      }
      return rows;
    };
    const id = x.id;
    walk(x);
    x.id = id;
    if (Array.isArray(x.relations)) x.relations = x.relations.filter((r) => !r || r.toPersonId !== id);
    return { rec: x, hit };
  }
  /** やることの結び（無ければ null）。統合した人・家は残したほうへ寄せ、消した人・家は落として見せる（記録は書き換えない）。 */
  function todoLink(t) {
    if (!t || !t.social) return null;
    const m = socialMoved(), raw = { personIds: [], householdId: null, about: null, of: null, ...socialCopy(t.social) }, x = m.size ? socialMove(raw, m).rec : raw;
    const live = (kind, id) => !!id && socialArr(kind).some((y) => y.id === id && !y.deletedAt);
    return { personIds: x.personIds.filter((i) => live("people", i)), householdId: live("households", x.householdId) ? x.householdId : null, about: x.about, of: x.of };
  }
  /** from を into へ統合する。patch は残すほうへ足す欄だけ（何が変わったかは mergeBack に控え、分け直すときに戻す）。 */
  function socialMerge(kind, from, into, patch) {
    if (!["people", "households"].includes(kind) || !from || from === into) return null;
    const sh = socialShelf(kind);
    let out = null;
    update((st) => {
      const a = st.social[kind], at = (id) => a.findIndex((x) => x.id === id && !x.deletedAt), i = at(from), j = at(into);
      if (i < 0 || j < 0) return;
      const now = new Date().toISOString(), p = JSON.parse(JSON.stringify(patch || {})), back = {};
      for (const k of ["id", "createdAt", "updatedAt", "deletedAt", "mergedInto", "mergeBack"]) delete p[k];
      for (const k of Object.keys(p)) back[k] = { was: a[j][k], now: p[k] };   // 無かった欄は was なし（分け直すと欄ごと消える）
      a[j] = socialRec({ ...a[j], ...p, updatedAt: now }, sh, now);
      a[i] = socialRec({ ...a[i], mergedInto: into, mergeBack: JSON.parse(JSON.stringify(back)), deletedAt: now, updatedAt: now }, sh, now);
      out = socialCopy(a[j]);
    });
    return out;
  }
  /** 分け直す：id（統合して隠れたほう）を戻し、残したほうへ足した分を外す。統合のあとで直した欄はそのまま。 */
  function socialSplit(kind, id) {
    const sh = socialShelf(kind);
    let out = null;
    update((st) => {
      const a = st.social[kind], i = a.findIndex((x) => x.id === id && x.deletedAt && x.mergedInto);
      if (i < 0) return;
      const now = new Date().toISOString(), j = a.findIndex((x) => x.id === a[i].mergedInto), back = a[i].mergeBack || {};
      if (j >= 0) {
        const p = {};
        for (const [k, b] of Object.entries(back)) {
          const cur = a[j][k];
          if (socialSame(cur, b.now)) p[k] = b.was;
          else if (Array.isArray(cur) && Array.isArray(b.now)) {
            const had = new Set((Array.isArray(b.was) ? b.was : []).map((x) => JSON.stringify(x))), more = new Set(b.now.map((x) => JSON.stringify(x)).filter((x) => !had.has(x)));
            p[k] = cur.filter((x) => !more.has(JSON.stringify(x)));
          }
        }
        a[j] = socialRec({ ...a[j], ...p, updatedAt: now }, sh, now);
      }
      const { mergedInto, mergeBack, ...own } = a[i];
      a[i] = socialRec({ ...own, deletedAt: null, updatedAt: now }, sh, now);
      out = socialCopy(a[i]);
    });
    return out;
  }
  /** その人・家へ統合した一件ずつ（生の形。統合した順）。 */
  function socialMerged(kind, id) {
    socialShelf(kind);
    return socialCopy(socialArr(kind).filter((x) => x.deletedAt && x.mergedInto === id).sort((a, b) => String(a.deletedAt).localeCompare(String(b.deletedAt))));
  }
  function socialAdd(kind, rec) {
    const sh = socialShelf(kind), now = new Date().toISOString();
    const src = rec && typeof rec === "object" && !Array.isArray(rec) ? rec : {};
    const r = socialRec({ ...src, id: uid(sh.p), createdAt: now, updatedAt: now, deletedAt: null }, sh, now);
    update((st) => { st.social[kind].push(r); });
    return socialCopy(r);
  }
  /* 共通の欄（id・作った日・消した印）は patch で変えない。消す・戻すは remove／restore で。 */
  function socialPut(kind, id, fn) {
    const sh = socialShelf(kind);
    let out = null;
    update((st) => {
      const a = st.social[kind], i = a.findIndex((x) => x.id === id);
      if (i < 0) return;
      const now = new Date().toISOString();
      a[i] = socialRec({ ...fn(a[i], now), id, createdAt: a[i].createdAt, updatedAt: now }, sh, now);
      out = socialCopy(a[i]);
    });
    return out;
  }
  function socialUpdate(kind, id, patch) {
    const p = { ...(patch || {}) }, m = kind === "ai" ? null : socialMoved();
    delete p.deletedAt;
    if (m && m.size) {
      id = m.get(id) || id;
      /* 寄せて見せた字のまま返ってきた欄は書かない（元の id を残す。分け直すと元どおり）。 */
      const raw = socialArr(kind).find((x) => x.id === id), seen = raw && socialMove(socialCopy(raw), m).rec;
      if (raw) for (const k of Object.keys(p)) if (!socialSame(raw[k], seen[k]) && socialSame(p[k], seen[k])) delete p[k];
    }
    return socialPut(kind, id, (was) => ({ ...was, ...p }));
  }
  function socialRemove(kind, id) { return socialPut(kind, id, (was, now) => ({ ...was, deletedAt: now })); }
  function socialRestore(kind, id) { return socialPut(kind, id, ({ mergedInto, mergeBack, ...was }) => ({ ...was, deletedAt: null })); }
  function socialSettings() { return socialCopy(socialSettingsOf((state.social || {}).settings)); }
  function setSocialSettings(patch) {
    let out = null;
    update((st) => {
      const was = st.social.settings || {};
      const p = patch && typeof patch === "object" ? patch : {};
      const wr = p.weeklyReview ? { weeklyReview: { ...(was.weeklyReview || {}), ...p.weeklyReview } } : {};
      st.social.settings = socialSettingsOf({ ...was, ...p, ...wr });
      out = socialCopy(st.social.settings);
    });
    return out;
  }

  /* 丸ごとのバックアップではないもの。どれも同じ .json なので、ファイルを
     選ぶ画面では見分けがつきません。前はこれも古い形（v1）として読み、
     買うものしか拾わない migrateV1 が**空の state** を返して、全部を
     置き換えていました（しかも「復元しました」と出ました）。 */
  const NOT_BACKUP = {
    "daily-month": "日記の書き出しファイルです",
    "diary-sealed": "日記の取り込み用ファイルです",
  };

  /** 読んで、確かめて、戻せる形にします。**何も書き換えません。**
      バックアップでなければ、理由を言う Error を投げます。 */
  function readBackup(text) {
    let parsed;
    try { parsed = JSON.parse(text); } catch (err) { throw new Error("JSON 形式のファイルではありません"); }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("形式が正しくありません");
    // 丸ごとのバックアップ（書き出し・自動の控え）は kind を持ちません。
    if (parsed.kind) throw new Error(`${NOT_BACKUP[parsed.kind] || "完全なバックアップのファイルではありません"}。バックアップではありません`);
    if (parsed.app && parsed.app !== "kaimono-note") throw new Error("くらしノートのファイルではありません");
    if (parsed.schema >= 2) return { parsed, next: reconcile(parsed) };
    // 古い形（v1）は、買うものを必ず持っていました。
    if (Array.isArray(parsed.products)) return { parsed, next: migrateV1(parsed) };
    throw new Error("バックアップの形式ではありません");
  }

  /* 控えの付けたし（元に書かない欄）：exportedAt・app・lsSeq と、名前が …Book で終わるもの
     （noteBook はノート丸ごと。元へ入れると枠があふれる）。付けたしを足すときは …Book で終わる名前に。
     量り（inspectBackup）・戻す（applyBackup）・写し（showReplica）はここだけを見る——別々に持つと
     片方だけ変わって量りが小さく出る（tests/restore-practice.js の G）。 */
  function addonKey(k) {
    return k === "exportedAt" || k === "app" || k === "lsSeq" || /Book$/.test(k);
  }

  /** 戻す前・確かめるときに、中身を見るだけ。`{ ok, reason, exportedAt, counts }` */
  function inspectBackup(text) {
    try {
      const { parsed, next } = readBackup(text);
      /* bare：本文を外した行（memoOut）がある——日記の保存場所を読めない日に
         書き出したもの。件数は言いません。size：戻したときの記録の大きさ。 */
      const bare = ((next.archive && next.archive.days) || []).some(memoOut);
      /* pastBare：入っていない過去のやること（印 todoOut）がある。past：過去のやることの字数
         （外してあれば、戻しても元には書かない分。R26 の段2b）。 */
      const cut = pastCutoff();
      const past = next.todos.reduce((n, t) => n + (isPastTodo(t, cut) ? JSON.stringify(t).length + 1 : 0), 0);
      // size は applyBackup が元へ戻す欄だけ（付けたし addonKey は元に書かない）。
      const kept = {};
      Object.keys(next).forEach((k) => { if (!addonKey(k)) kept[k] = next[k]; });
      return {
        ok: true, exportedAt: parsed.exportedAt || null, counts: countsOf(next), bare,
        pastBare: todoOut(next).length > 0 || dietOut(next).length > 0, past, size: JSON.stringify(kept).length,
      };
    } catch (err) {
      return { ok: false, reason: String((err && err.message) || err) };
    }
  }

  /* 戻すファイルの、本文を外した行（memoOut）へ、**いま持っている本文**を
     当てます。当てるものが無ければ印のまま（写しの行は、書くたびの diffInto が
     印の日を消さないので残ります）。当てるのはファイルの時点の本文ではなく、
     いまの本文です——ファイルに無い本文は、ファイルからは戻せません
     （docs/storage.md の「段2の案」）。 */
  function fillMemoOut(next, s) {
    const have = new Map();
    ((s.archive && s.archive.days) || []).forEach((d) => {
      if (d && d.date && !have.has(d.date)) have.set(d.date, d);
    });
    ((next.archive && next.archive.days) || []).forEach((d) => {
      if (!memoOut(d)) return;
      const mine = have.get(d.date);
      if (!mine || memoOut(mine) || typeof mine.memo !== "string" || !mine.memo) return;
      d.memo = mine.memo;
      delete d.memoOut;
    });
  }

  function importJSON(text) {
    applyBackup(readBackup(text).next);
  }

  /* 本文のある行（同じ日付は先の一つ）を、写しへ届ける形で。 */
  function bodiesOf(s) {
    const seen = new Set();
    const out = [];
    ((s.archive && s.archive.days) || []).forEach((d) => {
      if (!d || !d.date || seen.has(d.date)) return;
      seen.add(d.date);
      if (typeof d.memo === "string" && d.memo) out.push({ date: d.date, memo: d.memo, at: d.updatedAt || null });
    });
    return out;
  }

  /**
   * 復元の口（ファイル・自動の控え。約束で返ります）。日記の本文を元から外した
   * あと（段2の2b）は、戻す本文を**写しへ先に届けてから**置き換えます——
   * 届いた本文は外した形で元へ書かれるので、大きな日記の入ったファイルでも
   * 元の枠からあふれません。外していなければ・写しを読めない日は importJSON と同じ。
   */
  async function importBackup(text) {
    const { next } = readBackup(text);
    const D = KN.diaryIdb;
    if (D && D.isOut && D.isOut() && D.body() === "ok") {
      fillMemoOut(next, state);
      await D.deliver(bodiesOf(next));
    }
    // 過去のやることを外してあれば、同じく棚へ先に（R26 の罠e）。
    const P = KN.todoPast;
    if (P && P.isOut && P.isOut() && P.status().phase === "on") {
      fillTodoOut(next, state);
      await P.deliver(next.todos);
    }
    // 過去のからだの記録を外してあれば、同じく棚へ先に（保2 の 2b）。
    const Q = KN.dietPast;
    if (Q && Q.isOut && Q.isOut() && Q.status().phase === "on") {
      fillDietOut(next, state);
      await Q.deliver(next.diet);
    }
    applyBackup(next);
  }

  function applyBackup(next) {
    bulk = true;
    replacedN++;
    update((s) => {
      fillMemoOut(next, s);
      fillTodoOut(next, s);
      fillDietOut(next, s);
      keyUrls().forEach((k) => {
        if (next.settings && !(k in next.settings) && s.settings && s.settings[k]) next.settings[k] = s.settings[k];
      });
      /* 戻す欄は **emptyState() の鍵ぜんぶ**。前は一つずつ列挙していて、
         おぼえた振り分け（learned）と daily を足し忘れて直したあとも、
         `iconOverrides`（食事メモの絵の言い換え）と `iconReports` が
         漏れていました——書き出しと自動の控えには入っているのに、戻すと
         入らない。足し忘れる形そのものをやめます。書き出しの付けたし
         （exportedAt・app）は state の欄ではないので、戻しません。 */
      Object.keys(emptyState()).forEach((k) => { s[k] = next[k]; });
      // 外した過去のやることの印（R26 の段2）は emptyState() に無い欄なので、ここで。
      if (next.todoOut) s.todoOut = next.todoOut;
      else delete s.todoOut;
      if (next.dietOut) s.dietOut = next.dietOut;   // からだの過去の印（保2）も同じ
      else delete s.dietOut;
      /* emptyState() に無い一番上の鍵（新しい版の棚）も戻す（docs/storage.md「知らない欄」）。
         書き出しの付けたし（addonKey）は戻さない。 */
      const known = emptyState();
      Object.keys(next).forEach((k) => {
        if (k in known || k === "todoOut" || k === "dietOut" || addonKey(k)) return;
        s[k] = next[k];
      });
      s.schema = SCHEMA;
    });
  }

  function reset() {
    bulk = true;
    replacedN++;
    update((s) => {
      const fresh = emptyState();
      Object.keys(s).forEach((k) => delete s[k]);
      Object.assign(s, fresh);
    });
  }

  /* ---------------- sample data ---------------- */

  function loadSample() {
    const fresh = emptyState();
    const mk = (name, color, order) => ({ id: uid("s"), name, color, order });
    const aeon   = mk("イオン",        STORE_COLORS[0], 0);
    const gyomu  = mk("業務スーパー",  STORE_COLORS[2], 1);
    const drug   = mk("ドラッグ100",   STORE_COLORS[1], 2);
    fresh.stores = [aeon, gyomu, drug];

    const P = (name, categoryId, amount, unit, prices) => {
      const p = {
        id: uid("p"), name, categoryId,
        amount: amount || null, unit: unit || "", note: "", prices: [],
      };
      prices.forEach(([store, price]) => {
        p.prices.push({ id: uid("pr"), storeId: store.id, price, amount: null, date: today() });
      });
      fresh.products.push(p);
      return p;
    };

    const soap  = P("食器用洗剤",         "c-clean", 500, "ml", [[aeon, 298], [drug, 258], [gyomu, 320]]);
    const paper = P("トイレットペーパー", "c-clean", 12,  "ロール", [[aeon, 398], [drug, 358]]);
    const milk  = P("牛乳",               "c-cold",  1,   "L",  [[aeon, 218], [gyomu, 188]]);
    const egg   = P("卵",                 "c-cold",  10,  "個", [[aeon, 268], [gyomu, 228]]);
    const rice  = P("お米",               "c-food",  5,   "kg", [[aeon, 2480], [gyomu, 2280]]);
    const onion = P("玉ねぎ",             "c-veg",   3,   "個", [[gyomu, 158]]);
    const tea   = P("お茶",               "c-drink", 2,   "L",  [[drug, 138], [aeon, 158]]);

    [[soap, 1, "詰め替え用"], [paper, 1, ""], [milk, 2, ""], [egg, 1, ""],
     [rice, 1, ""], [onion, 1, ""], [tea, 3, ""]].forEach(([p, qty, memo]) => {
      fresh.items.push({
        id: uid("i"), productId: p.id, qty, memo,
        checked: false, addedAt: today(),
      });
    });

    /* A few やること too, so the sample shows what the day-grouping is for:
       one for today that comes round every week, one already late, one with
       no day at all. */
    const T = (title, due, repeat) => fresh.todos.push({
      id: uid("t"), title, due: due || null, repeat: repeat || null,
      memo: "", flagged: false, done: false, doneAt: null,
      createdAt: today(), order: fresh.todos.length,
    });
    T("ゴミ出し", KN.util.todayKey(), "weekly");
    T("電球を買いに行く", KN.util.shiftDay(KN.util.todayKey(), -1), null);
    T("写真を整理する", null, null);

    bulk = true;
    replacedN++;
    update((s) => {
      Object.keys(s).forEach((k) => delete s[k]);
      Object.assign(s, fresh);
    });
  }

  KN.store = {
    KEY, SCHEMA, STORE_COLORS, CATEGORY_COLORS, OTHER_CATEGORY,
    /* 読めなかったかどうか。画面はこれを見て「保存を止めています」と
       言えます（黙って動かないのが、いちばん困るので）。 */
    loadError: () => loadError,
    replaced: () => replacedN,
    /* 記録が動くたびに増える数（読むだけ）。同じなら記録も同じ——外の計算の覚え（js/social-daily.js の今日の札）の鍵に。 */
    version: () => version,
    // 写しの端末か（docs/desk.md「段15」。js/replica.js）。
    replica: () => !!replica, showReplica, REPLICA_KEY,
    // 書いた回数と、読んだときの様子。日記の写し（js/diary-idb.js）が使います。
    lsSeq: () => lsSeq, loadInfo: () => loadInfo,
    /* 番号を、写しの番号より下にしない。元が読めなかった日（空で始まった日）
       にも、次の番号が写しの番号の続きになるように——でないと、元の番号が
       1 から振り直され、次に元が読めた日に古い元が「新しい」と見なされます。 */
    seqAtLeast: (n) => { if (Number(n) > lsSeq) lsSeq = Number(n); },
    // 記録の写し（js/live-idb.js）が使います。
    rawLive, adoptRaw, totalOf, isBlank, shrinks,
    // 守4：ほかの窓に譲ったときの読み直し（app.js の otherWindow）と、読み直したあとの一言。
    onYield: (fn) => { clashHook = fn; }, sayYield,
    yielded,
    get, update, absorb, subscribe, reload, flush, saveNow, saveSoon: persist,
    // まだ元に書いていない変更があるか（js/sync.js：書けていない記録は部屋へ送らない）。
    pending: () => !!saveTimer,
    // 戻したらどんな記録になるか（読むだけ。バックアップの形でなければ投げる）。
    peek: (text) => readBackup(text).next,
    // 元（localStorage）に書く形の字数（日記の本文を外したあとは、外した形で）。
    liveChars: (o) => JSON.stringify(liveShape(o)).length,
    slimKeys: () => Object.keys(slimDefaults()),
    saveError: () => saveError,
    getProduct, getStore, getCategory,
    sortedCategories, sortedStores,
    findProductByName, findStoreByName, guessCategory, knownWord, isStray, sortStrays,
    learnCategory, forgetCategory, forgetAllCategories, learnedList,
    productMark, autoMark, productColor, catInk, productInk: (p) => catInk(productColor(p)),
    currentPrices, bestPrice, priceAt, taxRate, setTaxRate, lowestEver, lastPrice, setBoughtAt, setPriceDate,
    addStore, addProduct, addItem, addPrice, setArchived,
    reorderProducts, sortProductsInCategory,
    addTodo, buildTodo, topOrder, reorderTodos, importGoogle, unimportGoogle, pastCutoff, pastDay, isPastTodo, todoOut, bringTodos, dietPastKinds, isPastDiet, dietOut, bringDiet, googleIds, googleBatches, getTodo, updateTodo, editRepeating, removeTodo, toggleTodo, skipTodo, setDoneTime, undoTrace, usualMinutes, todoTitles, sortedTodos, todosDue, rescheduleOverdue, inWeek, carriedToday, carryWeek, settleCarried, passedToday, settlePassed, nextDue, snapToRule,
    tripCount, tripTodo, planTrip, unplanTrip,
    setSubs, toggleSub, toggleSubSkip, subCount, subStatus,
    dayFeed, monthDigest,
    calPrefs, setCalPref, dietRange, setDietRange, fallsOn, fellOn, firstFallOn, todoLink, linkTwin,
    archiveTodo, openTodos, todoClosedAt, todoPart, traceDays, toggleMark, usualKeyOf: (t) => usualKey(t),
    todosToAnnounce, markAnnounced,
    HEALTH_TYPES, MEAL_SLOTS,
    addWeight, updateWeight, removeWeight, weightOfDay, latestWeight,
    lastWeightCondition,
    addMeal, updateMeal, removeMeal, mealsOfDay, mealWords, foodMemory, foodKey, FOOD_SEP, dayMemo, setDayMemo, searchDietDays,
    slotMemo, setSlotMemo,
    getIconOverride, setIconOverride, addIconReport, removeIconReport,
    addDrink, updateDrink, removeDrink, drinksOfDay, drinkTotals,
    addUrge, updateUrge, removeUrge, urgesOfDay,
    addUserFood, findFood,
    putHealth, setHealth, clearHealth, removeHealth, healthOfDay, healthValue, healthSeenAt,
    setGoal, markSynced, markSyncLocked,
    archiveType, ACCENTS, PAPERS,
    addEntry, removeEntry,
    keepGone, goneList, putBackGone, markGone, takeGoneUp, unrecord, keepRecord, setRecordTime,
    actTitle, actName, actEntry, entryTodo,
    stateOf, reviewOn, reviewDue, reviewDays, reviewFrom, setShelf, keepShelf, planOn, pickWeek, pickSomeday, stopTodo, movePrev, applyRefit, applyFill, importUnfold, slipFacts,
    dayLog, memoOut, swapMemos, setDayLog, ensureDayLog, importDiary, daysOfMonth, exportMonth, exportRange, archiveAny, photoOf, setDayPhoto, isQuietDay, setQuietDay,
    setAsks,
    exportJSON, importJSON, importBackup, inspectBackup, countsOf, reset, loadSample,
    social: {
      shelves: () => Object.keys(socialShelves()), list: socialList, get: socialGet, add: socialAdd,
      update: socialUpdate, remove: socialRemove, restore: socialRestore, merge: socialMerge, split: socialSplit, merged: socialMerged,
      settings: socialSettings, setSettings: setSocialSettings,
    },
  };
})();
