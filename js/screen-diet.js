/* =========================================================
   くらしノート — ダイエット
   =========================================================

   一枚の画面に、上から順に

     今日     … 体重と、その一歩ぶんの動き
     グラフ   … 実測と7日平均、そして目標線
     からだ   … 歩数・距離・消費・睡眠・運動（ヘルスケアから）
     食事     … 今日の合計と、朝昼夕間食
     気づき   … 溜まった記録から読める「関連」
     目標     … 身長・目標・見込み

   ぜんぶを毎日読むためではありません。上の二つで「いまどうなっているか」
   が終わり、下は用があるときだけ降りていくところです。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon } = KN.util;
  const U = KN.util;
  const store = KN.store;
  const D = KN.diet;
  const DR = KN.drinks;

  let root = null;
  let els = {};
  /* カルーセルを指で払っているあいだ（横だと決まってから、滑り終わる
     まで）。この間は render() を呼びません——お店の外の理由（30秒ごとの
     見直しや、自動同期の書き込みなど）で store が動いても、指の下の紙が
     ガタッと組み直されないように。次の render() は、離した直後に自分で
     呼びます。 */
  let dragging = false;
  /* グラフの期間。まず7日を出します——「最近どうか」を見るのに、
     30日は入り口としては長すぎます（30日ぶんの点は、電話の幅では
     一日ぶんが10pxほどになり、日々の上下が読めません）。 */
  /* 保存してある期間から始めます（初めてなら7日）。ここで store を読むのは
     モジュールを組んでいる最中なので、`let state = load()` より後に走る
     screen-diet.js からなら安全です。 */
  let range = store.dietRange();   // グラフの期間（日）。0 は全期間。
  let analysisWindow = 30;

  /* いま見ている日。null は「今日」——日付を焼き込まないのは、日付が
     変わったあともアプリを開きっぱなしにしていることがあるからです。 */
  let viewDay = null;
  /* 「食べたものを探す」の文字。入っているあいだは、その日の紙のかわりに
     見つかった日を並べます（下の renderFound）。 */
  let query = "";
  const curDay = () => viewDay || U.todayKey();
  /** ＋ で書く先の日。まだ来ていない日を見ているときは、今日へ書きます。 */
  const writeDay = () => (curDay() > U.todayKey() ? U.todayKey() : curDay());
  /** 見出しに出す日の呼び名。今日なら「今日」、ほかの日は「8月17日」。
      引数を渡せばその日、渡さなければ**いま見ている日**（既定の使い方）。
      カルーセルの前日・翌日の紙は、いま見ている日とは別の日を描くので、
      その紙の日を明示して呼びます。 */
  const dayName = (day) => {
    const d = day || curDay();
    return d === U.todayKey() ? "今日" : U.formatDay(d);
  };

  /* 一日の順に、日の高さで。朝は昇る日、昼は真上の日、夜は月——
     間食だけは時刻ではないので、食べもののほうを描きます。 */
  /* short は札や帯に出す一文字ぶんの名前。label は文の中で使う名前です
     （「朝食を直す」と「朝 300kcal」では、要る長さが違います）。食事の欄の見出しは画面も紙も label
     （同じ欄の名を画面と紙でずらさない）。 */
  const SLOTS = [
    { id: "breakfast", label: "朝食", short: "朝",   ico: "sunrise" },
    { id: "lunch",     label: "昼食", short: "昼",   ico: "sun" },
    { id: "dinner",    label: "夕食", short: "夜",   ico: "moon" },
    { id: "snack",     label: "間食", short: "間食", ico: "snack" },
  ];

  /** いま時刻なら、たぶんこの食事。夜遅くに開いたら間食です。 */
  function guessSlot() {
    const h = new Date().getHours();
    if (h < 10) return "breakfast";
    if (h < 15) return "lunch";
    if (h < 21) return "dinner";
    return "snack";
  }

  const kg = (v) => (v == null ? "—" : v.toFixed(1));
  const n0 = (v) => (v == null ? "—" : Math.round(v).toLocaleString());
  /* 0 は「±0.0」と書きます。「0.0」だけだと、増減の欄なのか実測の欄なのかが
     ぱっと読めません。 */
  const signed = (v, d) => {
    if (v == null) return "—";
    const s = v.toFixed(d == null ? 1 : d);
    return /^-?0(\.0+)?$/.test(s) ? "±" + s.replace("-", "") : (v > 0 ? "+" + s : s);
  };
  /* 横に四つ並べる枠のための、短い書き方。「6時間40分」は7文字で、
     四等分した枠には入りません。 */
  const hm = (min) => (min == null ? "—" : `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, "0")}m`);

  /* ---------------- 組み立て ---------------- */

  /** 上の帯（全タブで一つ）の持ち主が、いまこの画面か（js/head.js）。 */
  function mine() { return KN.head.mine("diet"); }

  function mount(el) {
    root = el;
    root.innerHTML = "";

    /* 上の帯（題・今日へ戻る・さがす・設定）と暦は、この画面の外——全タブで
       一つの帯（js/head.js）に居ます（docs/shared-header.md）。題を押すと
       暦が月ぜんぶに開く——応えだけが、この画面のもの。ここに残るのは帯より
       下：探す窓（暦の下に開く）と紙。 */
    const chrome = node(html`
      <div class="stack">
        ${/* ほかの三画面と同じバーです。題の裏に隠してあって、少し下へ
              引くと出てきます（ui.js の parkSearch）。探す先だけが違って、
              ここは**食べたもの**——「あの日、何食べたっけ」に答えます。 */""}
        <div class="search-wrap js-search-wrap">
          <div class="search-bar">
            ${icon("search")}
            <input class="search-input js-search" placeholder="食べたものを探す" aria-label="食べたものを探す"
                   autocomplete="off" spellcheck="false" enterkeyhint="search">
            <button class="icon-btn js-search-clear is-sm" aria-label="検索をクリア" hidden>${icon("close")}</button>
          </div>
        </div>

        <div class="js-body"></div>
      </div>
    `);
    root.append(chrome);

    const head = KN.head.els;
    els = {
      dayRow: head.dayRow,
      dayTitle: head.dayTitle,
      body: chrome.querySelector(".js-body"),
      screen: root,
      mine,
      searchBtn: head.searchBtn,
      searchWrap: chrome.querySelector(".js-search-wrap"),
      search: chrome.querySelector(".js-search"),
      searchClear: chrome.querySelector(".js-search-clear"),
    };

    /* 題を押すと、暦が月ぜんぶに開きます（やること・daily の「›」と同じ）。
       題は上のバーにいるので、結ぶのは組み立てのとき一度きりです。 */
    els.dayTitle.addEventListener("click", () => {
      if (!mine()) return;               // 帯は一つ。応えるのは持ち主だけ
      KN.motion.fire("select");
      /* 滑らせる（cal-peek の glide。組み直しは store を書いた拍の subscribe が、その場で）。 */
      KN.calPeek.glide(peekOpts, () => store.setCalPref("diet", KN.head.nextStep(calShown(), calOpen())));
    });

    /* 題の右の「今日へ戻る」。`viewDay` も `calMonth` も落とすと、どちらも
       今日を指しなおします（curDay / shownMonth の既定がそれ）。今日を見て
       いるあいだは `paintDayTitleInto` が押せなくしています。 */
    head.today.addEventListener("click", () => {
      if (!mine()) return;
      KN.motion.fire("select");
      viewDay = null;
      calMonth = null;
      render();
    });


    KN.ui.wireSearch(els, () => render(), (q) => { query = q; });

    /* **紙（`.tl-sheet`）が器になったので**（やること・daily と同じ）、上の
       バーも暦も、掴み手が避ける相手ではなくなりました——どちらも紙の外の、
       送られない場所に居ます。掴み手は紙の上端に貼りつくだけ（css の
       `#screen-diet .tl-grip { top: 0; }`）。厚みを測って `--topbar-h` /
       `--cal-h` を渡す仕事は、もう要りません。

       境目の線（is-stuck）は、やること・daily・買うものと同じく出しません
       ——貼りつく相手（バー・暦）の下に線を引く仕掛け自体は他の三つにも
       あるが、線を出す聞き手が付いていないので実際には一度も出ない
       （3画面とも同じ）。ここだけ線を出す仕掛けを足すと、この画面だけ
       違う顔になる。 */

    wireKeyboardScroll();
  }

  /* ---------------- 入力欄がキーボードに隠れないように ----------------

     食事の四枠は、シートの中ではなく画面にじかに置いています。シートは
     自分の可視高さを持っていて、フォーカスした欄を scrollIntoView で
     戻せますが（ui.js）、この画面でそれをやると「文書ぜんぶに見せて」と
     頼んでしまい、ノッチのタップ用の1px（app.js）を巻き込みます。
     なので、この画面自身の scrollTop を、手で計算して動かします。

     動かすのは**足りないぶんだけ**です。欄の下端がキーボードの上に
     ちょうど乗る、その一点まで。決め打ちの待ち時間で何度も測り直すと、
     可視領域がまだ動いている途中の値をつかんで、二度・三度と重ねて
     動かしてしまいます（それが「大きく揺れる」の正体でした）。
     いまは **可視領域が実際に変わったとき** だけ測り直し、すでに
     ほぼ同じ行き先なら黙って何もしません。

     **動かす相手は `root` ではなく、いまの紙**です。紙が器になったので
     （やること・daily と同じ）、`root`（画面そのもの）は overflow:hidden
     でもう送れません。紙は render() のたびに別の要素になるので、ここは
     毎回 `KN.app.scrollerOf(root)` を呼び直します——変数に控えて使い回すと、
     控えたあとの render() で差し替わった紙を見失います。 */
  const sheetEl = () => KN.app.scrollerOf(root);
  let kbScrollBase = null;   // ずらす前の位置。キーボードが閉じたら、ここへ戻します。
  let kbTarget = null;       // 直前に動かした先（同じ先には、もう一度動かしません）。
  let kbField = null;        // いま追っている欄。

  const KB_MARGIN = 10;      // 欄の下端と、可視領域の下端のあいだに残す、最小限のすきま。

  /** 欄がキーボードに隠れているぶんだけ、画面を持ち上げます。隠れていなければ何もしません。 */
  function nudgeIntoView(field) {
    if (!root || document.activeElement !== field) return;
    const appEl = document.getElementById("app");
    const visibleBottom = (appEl ? appEl.getBoundingClientRect().bottom : window.innerHeight) - KB_MARGIN;
    /* 食事の枠をその場で書いているときは、欄の下の候補の列まで見せます。 */
    const shown = field.closest(".diet-slot-edit") || field;
    const over = shown.getBoundingClientRect().bottom - visibleBottom;

    /* 足りないぶんだけ持ち上げる——だけでなく、**行きすぎたぶんは戻します**。

       欄に触れると、ブラウザ自身も「見えるところへ」動かします。ところが
       その動きは必要最小限とは限らず、実際この画面では必要な548に対して
       732まで送っていました（欄が真ん中あたりに来る位置）。こちらは
       「もう見えている」と判断して何もしないので、行きすぎがそのまま
       残ります——押した欄が画面のずっと上のほうへ飛んだように見えます。

       上へ戻すのは、**始めた位置より上には行かない**範囲だけです。
       そこから先は、その人が自分で見ていた場所なので。 */
    const SLACK = 24;            // これ以内の行きすぎは、直しません（揺り戻しに見えるので）
    const sc = sheetEl();
    if (over <= 2 && !(kbScrollBase != null && over < -SLACK
                       && sc.scrollTop > kbScrollBase)) return;
    const want = sc.scrollTop + over;
    const target = Math.round(kbScrollBase != null ? Math.max(kbScrollBase, want) : want);
    if (Math.abs(target - sc.scrollTop) < 3) return;
    if (kbTarget != null && Math.abs(target - kbTarget) < 3) return;   // ほぼ同じ先へは、動かし直さない
    kbTarget = target;
    KN.app.glideTo(sc, target);
  }

  function armKeyboardFollow(field) {
    if (!root) return;
    /* フォーカスした瞬間、ブラウザが「見えるところに置く」ため自分で
       スクロールを一度動かすことがあります（フォーカスの仕様の一部で、
       focusin より先に効きます）。こちらの計算はキーボードぶんの
       すきまを見た**必要最小限**のはずなのに、ブラウザの分がその上に
       乗ると、合計では「大きく動いた」ように見えてしまいます。
       指を置いた時点（pointerdown、下の wireKeyboardScroll）の位置を
       覚えておき、ここで一度そこへ戻してから、こちらの計算だけを
       乗せます——動くのはこちらの分だけになります。 */
    /* ブラウザのスクロールは巻き戻さない（巻き戻すと「上に動いてから戻る」三手に見えた）。nudgeIntoView は
       欄のいまの位置から足りないぶんだけ動かすので、動きは一度で済む。 */
    if (kbScrollBase == null) kbScrollBase = sheetEl().scrollTop;
    kbField = field;
    kbTarget = null;
    /* ここではまだ動かしません。キーボードがこれから出る（＝可視領域が
       これから縮む）ところなら、いま測っても出はじめの中途半端な高さを
       つかむだけです。それで一度動かし、キーボードが出終わってから
       正しい高さでもう一度動かすと、「動いてから、また動く」という
       いちばん避けたい二段の動きになります。

       実際に可視領域が変わった瞬間（下の visualViewport）にだけ、
       そこで初めて測って動かします——例外は、キーボードがもう出ている
       とき（他の欄から続けて打っている）です。そのときは可視領域は
       これ以上動かないので、ここで測ってすぐ合わせます。 */
    if (document.documentElement.classList.contains("kb-open")) nudgeIntoView(field);
  }

  function wireKeyboardScroll() {
    /* 指を置いた時点の位置を、いちばん早いところで覚えておきます
       （タップ→フォーカス→ブラウザ自身のスクロール、の一番手前）。 */
    root.addEventListener("pointerdown", (e) => {
      const field = e.target.closest && e.target.closest("input, textarea, select");
      if (field && kbScrollBase == null) kbScrollBase = sheetEl().scrollTop;
    }, true);
    root.addEventListener("focusin", (e) => {
      const field = e.target.closest && e.target.closest("input, textarea, select");
      if (field) armKeyboardFollow(field);
    });
    root.addEventListener("focusout", () => {
      // 少し待って、移った先も入力欄かどうかを見ます（欄から欄への移動では戻さない）。
      setTimeout(() => {
        if (kbScrollBase == null) return;
        const active = document.activeElement;
        const stillTyping = active && root.contains(active) && active.matches("input, textarea, select");
        if (stillTyping) return;
        /* 動いたぶんは、誰が動かしたのであれ戻す（たいていブラウザが送っている）。触れる前に見ていた場所へ。 */
        /* 食事の枠をその場で書いたときだけは戻しません（キーボードで押し上げたら、
           しまっても動かないほうがいい）。下がらないように、
           縮んだぶんは紙の底に余白として残してあります（kbRoom）。 */
        const slotEdit = kbField && kbField.closest && kbField.closest(".diet-slot-edit");
        if (!slotEdit && Math.abs(sheetEl().scrollTop - kbScrollBase) > 2) KN.app.glideTo(sheetEl(), kbScrollBase);
        kbScrollBase = null; kbTarget = null; kbField = null;
      }, 80);
    });
    /* キーボードの出入りは、可視領域（visualViewport）をその**過程で
       何度も**動かします（一段飛びではなく、じわじわ縮む・じわじわ
       広がる）。その途中の値を追いかけて何度も補正すると、それ自体が
       「動いては、また動く」に見えてしまうので、ここは動きが止まって
       からの**一回だけ**にします——最後の変化から120ms、何も起きなければ
       「落ち着いた」とみなします。 */
    const vv = window.visualViewport;
    if (vv) {
      let t = 0;
      const onChange = () => {
        clearTimeout(t);
        t = setTimeout(() => { if (kbField) nudgeIntoView(kbField); }, 120);
      };
      vv.addEventListener("resize", onChange);
      vv.addEventListener("scroll", onChange);
    }
  }

  /**
   * その日の紙を、まるごと一枚。カルーセルの三枚（前日・今日・翌日）は
   * どれもこれで作ります——要約ではなく本物なので、隣の日を払っている
   * あいだも、止まったときと同じ中身が見えます。
   *
   * peek（前日・翌日側）は inert にします。指はカルーセルの外枠が
   * 引き受けるので、紙そのものは押せなくてかまいません——押せるままだと
   * 消えていく紙のボタンやテキストエリアにフォーカスが残ることがあります。
   */
  function buildDaySlide(day, opts) {
    const peek = !!(opts && opts.peek);
    const card = (opts && opts.card) || D.dayCard(day);
    // range === 0 は「全部」。365で丸めると、グラフ本体（chart()）は
    // 全期間を描くのに、隣の前回比・7日平均などのサマリーだけ直近365日に
    // 切り詰まってしまうので、ここだけ別に大きく取ります
    // （chart() 側の daysBetween と同じ上限=4000日）。
    const win = range === 0 ? 4000 : Math.max(range, 30);
    const sum = (opts && opts.sum) || D.weightSummary(win, day);
    /* R4（docs/redesign.md 6節）：四つの札 → 体重と食事 → 今日の食事 → 飲みたくなった → 体重の推移。
       一つの格子に平らに並べ、幅ごとに置き場だけを替える（電話は一列・中身 768px から二段・1180px から三段。screens.css の R4）。 */
    const slide = node(html`
      <section class="day-slide diet-day ${peek ? "is-peek" : "js-day-card"}" data-day="${day}">
        <div class="hl-body js-body-stats"></div>
        <button type="button" class="card hl-hero is-kg js-weight"></button>
        <button type="button" class="card hl-hero is-kcal js-kcal"></button>
        <div class="hl-meals js-meals"></div>
        <div class="card hl-chart js-trend-card"></div>
      </section>
    `);
    renderBodyStats(slide.querySelector(".js-body-stats"), card);
    renderToday(slide.querySelector(".js-weight"), card, sum);
    renderKcal(slide.querySelector(".js-kcal"), card);
    renderMeals(slide.querySelector(".js-meals"), card, { peek });
    renderGraph(slide.querySelector(".js-trend-card"), opts && opts.chartEl, sum);
    if (peek) slide.inert = true;
    return slide;
  }

  /* ---------------- 見つかった日を並べる ----------------

     ここで探しているのは「言葉」ではなく「日」です。「唐揚げ」と打つ人は
     文そのものではなく、**唐揚げを食べた日**を探しています。だから答えは
     日付の一覧で、押せばその日の紙へ跳びます（跳んだら探すのはやめます
     ——行き先に着いたら、地図はしまうものなので）。 */
  function renderFound() {
    const found = store.searchDietDays(query);
    els.body.innerHTML = "";
    /* 見つかった数は、結果のすぐ上に。上のバーに出していましたが、そこは
       いま見ている日の題の場所になりました——探しているあいだは日を見て
       いないので、題のところに数を置くと、二つが同じ場所で入れ替わります。 */
    if (found.length) {
      els.body.append(node(html`<p class="diet-found-n">${found.length}日 見つかりました</p>`));
    }

    if (!found.length) {
      els.body.append(node(html`
        <section class="card section">
          <p class="arc-log-empty">見つかりませんでした</p>
        </section>
      `));
      return;
    }

    const list = node(html`<section class="card section diet-found"></section>`);
    found.slice(0, 60).forEach((f) => {
      const dt = U.dayDate(f.day);
      const slots = f.slots
        .map((id) => (SLOTS.find((s) => s.id === id) || {}).short || "メモ")
        .join("・");
      const row = node(html`
        <button type="button" class="arc-log-row diet-found-row" data-day="${f.day}">
          <span class="arc-log-day">
            <b>${String(dt ? dt.getDate() : "")}</b>
            <i>${dt ? U.weekdayJa(f.day) : ""}</i>
          </span>
          <span class="arc-log-text">
            <span class="arc-log-memo">${f.text.join(" ／ ")}</span>
            <span class="arc-log-times">${U.formatDate(f.day)}${slots ? " ・ " + slots : ""}</span>
          </span>
        </button>
      `);
      row.addEventListener("click", () => {
        viewDay = f.day === U.todayKey() ? null : f.day;
        calMonth = null;
        els.search.value = "";
        els.searchClear.hidden = true;
        query = "";
        KN.motion.fire("select");
        render();
        if (root) KN.app.scrollerOf(root).scrollTop = 0;
      });
      list.append(row);
    });
    if (found.length > 60) {
      list.append(node(html`<p class="arc-log-empty">ほかにも ${String(found.length - 60)}日 あります。</p>`));
    }
    els.body.append(list);
  }

  let laidDay = null;
  function render() {
    // 食事の四枠を保存した直後は、組み直しません（上の saving を参照）。
    if (saving) return;
    // 指でカルーセルを払っているあいだも、組み直しません（上の dragging を参照）。
    if (dragging) return;
    heldRender = false;
    takeSharedDay();
    /* 食事の四枠は打った先から保存しますが、最後の一拍が残っている
       ことがあります。組み直す前に落とします（消える書きかけを
       作らないため）。 */
    flushSlots();
    flushSlots = () => {};
    const keepTop = root ? KN.app.scrollerOf(root).scrollTop : 0;
    /* 暦は帯（画面の外、全タブで一つ）に置く。**探しているあいだも出したまま**——帯の暦が消えると帯
       の厚みが変わり、「探しているタブだけ帯が縮む」。 */
    els.cal = monthCalendar();
    KN.head.putCal("diet", els.cal);
    // 探しているあいだは、その日の紙のかわりに、見つかった日を並べます。
    if (query.trim()) { renderFound(); placeRing(true); return; }
    const day = curDay();
    const card = D.dayCard(day);
    // range === 0 は「全部」。365で丸めると、グラフ本体（chart()）は
    // 全期間を描くのに、隣の前回比・7日平均などのサマリーだけ直近365日に
    // 切り詰まってしまうので、ここだけ別に大きく取ります
    // （chart() 側の daysBetween と同じ上限=4000日）。
    const win = range === 0 ? 4000 : Math.max(range, 30);
    // 上の枠はその日の話、下の「目標」はいまの話。
    const sum = D.weightSummary(win, day);

    /* 日付は暦と、その日の紙の見出しが持っています。題の下でもう一度
       言う必要はありません（「さがす」の結果だけは、ここに出します）。 */
    els.body.innerHTML = "";
    /* その日の話は、一枚の紙にまとめます。からだ・食事・体重は
       別々の話ではなく、同じ一日の三つの面なので——横に払って日を
       めくるときも、三つが**一緒に**流れたほうが「日が変わった」と読めます。
       区切りは線ではなく地の色で。線は「別のもの」と言いますが、
       ここで言いたいのは「同じ一日の、別の面」です。 */
    /* 暦から下は、掴める一枚として扱います（やること・daily と同じ）。
       ここは白い紙にしません——中の「今日のからだ」がすでに端から端まで
       の面を持っていて、その上にもう一枚白を敷くと、面が二重になります。
       出すのは掴み手だけ。**下へ引けば暦が月ぜんぶまで開き**、掴み手から
       上へ押せば週へ戻ります。 */
    const sheet = node(html`
      <div class="tl-sheet is-bare"></div>
    `);
    els.body.append(sheet);

    sheet.append(node(html`
      <div class="diet">
        ${/* 並べておくのは、いま見ている日の一枚だけ。隣の二枚は、横に
              払うと決まった瞬間に day-swipe.js がその場で組みます——
              要約ではなく、その日の紙そのものが、指のぶんだけ連続して
              入ってきます。戻ってきたら、その二枚は片づきます。 */""}
        <div class="day-car js-carousel">
          <div class="day-track js-track"></div>
        </div>
        <section class="card section diet-look">
          <div class="js-insight"></div>
        </section>
      </div>
    `));

    /* 並べておくのは、いま見ている日の一枚だけです。隣の二枚は、横に
       払うと決まった瞬間に day-swipe.js が組みます（下の slide）。 */
    const track = els.body.querySelector(".js-track");
    /* まだ来ていない日は、見るだけ（隣の日を覗くときと同じ、押せない紙）。
       見ている日は全タブで一つなので、やることで来週を見たまま移って
       くると、ここにその日が来ます（docs/shared-header.md）。 */
    track.append(buildDaySlide(day, { peek: day > U.todayKey(), card, sum, chartEl: chart() }));
    /* 日が替わったら、棒・帯・線を描き直す（払った・暦で選んだ。保存の組み直しでは動かない。RM） */
    if (laidDay && laidDay !== day) KN.motion.arrive(track.firstElementChild);
    laidDay = day;

    /* 「気づいたこと」は、出すと決めた人にだけ出します（設定 → ダイエット）。
       出さないなら、この紙自体を置きません（中身が無い枠が浮くので）。 */
    const showInsight = store.get().settings.showInsight === true;
    const lookCard = els.body.querySelector(".diet-look");
    if (showInsight) renderInsight(els.body.querySelector(".js-insight"));
    else if (lookCard) lookCard.remove();

    /* その日の紙は、横に払えば日をめくれます。カレンダーまで手を
       伸ばさずに、昨日・一昨日と辿れるように。仕掛けは day-swipe.js が
       持ちます——やること・daily と同じ一つを分け合っています。 */
    KN.daySwipe.wire({
      viewport: els.body.querySelector(".js-carousel"),
      track,
      /* 指を受けるのは紙ぜんぶ（「気づいたこと」や下の空白からも払える）。 */
      surface: sheet,
      /* 書いている枠の候補の列は横に流すので、そこでは日をめくりません。 */
      ignore: ".diet-slot-cands",
      /* 着いたら画面ごと組み直すので、控えの回し直しも先組みも要りません。 */
      recycle: false,
      day: curDay,
      /* 先の日へも行けます。先の紙は見るだけ（peek）。 */
      step: (d, dir) => U.shiftDay(d, dir),
      slide: (d) => buildDaySlide(d, { peek: true, chartEl: chart() }),
      /* **ここだけは、着いてから組み直します**（`kept` を受け取りません）。
         やること・daily は隣の紙も本物なので、滑りきった一枚をそのまま
         据えられますが、この画面の隣の二枚は `peek: true` ——押せない・
         打てない作りで、食事の段も別に組まれています（`buildSlotBoxes` の
         `!peek`）。それを据えると、着いた先の紙に**何も書き込めません**。

         払いはじめのカクつきのほうは、隣の二枚を先に組んでおく仕掛け
         （day-swipe.js の控え）が受け持つので、ここは素直に組み直します。 */
      commit: (next) => {
        const was = curDay();
        viewDay = next === U.todayKey() ? null : next;
        const dd = U.dayDate(next);
        calMonth = { year: dd.getFullYear(), month: dd.getMonth() };
        render();
        // 週をまたいだら、週の帯を送った向きから（やること・daily と同じ）。
        if (U.otherWeek(was, next)) U.slideWeek(els.cal, next > was ? 1 : -1);
      },
      lock: (on) => { dragging = on; },
    });

    /* 輪は、並んでから置きます。組み立て中はまだ幅が無く、どこにも
       置けません（測れないので）。ここは組み直しなので、滑らせません。 */
    placeRing(true);
    putKbRoom();

    if (root && keepTop) {
      const sc = KN.app.scrollerOf(root);
      sc.scrollTop = Math.min(keepTop, Math.max(0, sc.scrollHeight - sc.clientHeight));
    }
  }

  /* ---------------- カレンダー ----------------

     やることのタブと同じ月の顔です（見た目のCSSはそのまま使い回します）。
     違うのは押したあと——あちらは棚まで運びますが、こちらは**その日の
     記録に画面ごと切り替わります**。過去の日も、今日と同じように書けます。

     やることの側の実装をそのまま持ってこなかったのは、あれが棚の並びや
     スクロール追従と編み込まれているからです。ここで要るのは、月をめくる
     ことと、日を選ぶことだけ。 */

  let calMonth = null;                 // {year, month}、null は「今日の月」

  /* カレンダーを月ぜんぶ出すか、いまの週だけに畳むか。
     既定は週です——月の顔は画面の36%（306px）を使って、日付31個と点数個しか
     運んでいませんでした。畳めば、その日の記録が最初の画面に入ります。
     月の顔が要るときは押せば開き、その選択は覚えます（設定に持ちます）。

     畳んでもマスは**ぜんぶ組んで**あります。隠すだけなので、開くのに
     組み直しは要らず、輪の位置も測り直さずに済みます。 */
  const calOpen = () => store.calPrefs("diet").open;
  const calShown = () => store.calPrefs("diet").shown;
  /** 題を押して段を替えるとき、cal-peek の glide へ渡す口（やることの peekOpts と同じ形）。 */
  const peekOpts = {
    get root() { return root; },
    cal: () => els.cal,
    isOpen: () => calOpen(),
    isShown: () => calShown(),
    here: () => curDay(),
    tagOffWeek: (sec, here) => tagOffWeek(sec, here),
    ring: () => placeRing(true),
    commit: () => placeRing(true),
  };

  /** いま出している週だけを残して、ほかのマスに印を付けます。 */
  function markWeek(sec, here) {
    const open = calOpen();
    const shown = calShown();
    sec.classList.toggle("is-week", !open);
    sec.classList.toggle("is-hidden", !shown);
    /* 「どれだけ開いているか」を一つの数（0＝週、1＝月）で持ちます。題の
       右の「›」の傾きも、隣の週の濃さも、これを見て決まります（やること・
       daily と同じ）。 */
    if (root) KN.util.setVar(root, "--cal-p", open ? "1" : "0");
    /* 「週／月」の札はここにありました。題（日付）を押す形に移したので、
       塗るものはもうありません。 */
    paintDayTitle();
    if (open) {
      sec.querySelectorAll(".is-off-week").forEach((c) => c.classList.remove("is-off-week"));
      return;
    }
    tagOffWeek(sec, here);
  }

  /** いまの週の外にあるマスに印を付けます。週で見ているときは CSS が隠し、
      指で引いているあいだは、その印が「濃さ」の目印になります。 */
  function tagOffWeek(sec, here) {
    /* 選んでいる日が、いま出している月に無いことがあります（先の月を
       覗いているとき）。そのときはその月の頭の週を出します——空っぽの
       週を出すよりは、行き先のある週のほうが役に立ちます。 */
    const first = sec.querySelector(".cal-day");
    const hasHere = !!sec.querySelector(`.cal-day[data-day="${here}"]`);
    const anchor = hasHere ? here : (first ? first.dataset.day : here);
    const w = U.weekOf(anchor);
    sec.querySelectorAll(".cal-day").forEach((c) => {
      const k = c.dataset.day;
      c.classList.toggle("is-off-week", k < w.from || k > w.to);
    });
    // 月の頭の空きマスは、その週を出しているときだけ残します。
    const padsOn = !!first && first.dataset.day >= w.from && first.dataset.day <= w.to;
    sec.querySelectorAll(".cal-pad").forEach((c) => c.classList.toggle("is-off-week", !padsOn));
  }

  /** 画面の題に、いま見ている日を書きます（書式は KN.util が持ちます）。 */
  function paintDayTitle() {
    // 帯は全タブで一つ。持ち主でないときに塗ると、よそのタブの題を上書きします。
    if (!els.dayRow || !mine()) return;
    U.paintDayTitleInto(els.dayRow, curDay(),
      `押すと暦を${calOpen() ? "たたむ" : "ひらく"}`);
    els.dayTitle.setAttribute("aria-expanded", String(calOpen()));
  }

  function shownMonth() {
    if (calMonth) return calMonth;
    const d = U.dayDate(curDay()) || new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  }

  /* その日の帯。出すのは**飲酒**だけにしました。

     「体重を書いた」「食事を書いた」は、カレンダーで見たいことでは
     ありません（開けば分かります）。カレンダーで見たいのは**流れ**——
     休肝日が続いているか、続けて飲んだ日があるか。

     長さはその日の量（目安に対する割合）、色はその意味。飲まなかった日は
     青、目安の内なら緑、超えた日は赤。何も書いていない日は出しません
     ——使う前の日々が「飲んでいない日」として青く並ぶのは、記録ではなく
     作り話です。 */
  function drinkBar(d) {
    const t = store.drinkTotals(d);
    if (!t) {
      /* 今日の、まだ夕方前は、まだ何も言えません。歩数が入っただけで
         「休肝日」の青い帯が朝から立つと、暦がその日を先に採点します
         （輪のほうと同じ——renderBodyStats の drinkPending）。 */
      if (d === U.todayKey() && U.partOfTime(U.nowTime()) !== "night") return null;
      // 何かしら書いてある日だけ、「飲まなかった」と言えます。
      const any = store.weightOfDay(d) || store.mealsOfDay(d).length
        || store.healthValue(d, "steps") != null || store.healthValue(d, "sleep") != null;
      return any ? { kind: "dry", pct: 100, g: 0 } : null;
    }
    const pct = Math.round((t.alcoholG / alcoholGuide()) * 100);
    return { kind: pct > 100 ? "over" : "ok", pct: Math.max(6, Math.min(100, pct)), g: t.alcoholG };
  }

  function monthCalendar() {
    const sec = node(html`<section class="cal"></section>`);
    /* 三層（曜日の行／伸び縮みする窓／その中のずらしと日のマス）は
       cal-peek.js が組みます。やること・daily の暦と同じものです。

       「今日へ」の札は無くしました。隠れているあいだは場所を取らない
       ボタンでしたが、出た瞬間だけ暦の高さが伸びて、下の紙が押し下げ
       られていました。今日へ戻る道は、暦から今日のマスを選ぶことで
       足ります。 */
    const grid = KN.calPeek.mount(sec).grid;

    /* 送りの刻みは、出しているものに合わせます——週だけ出しているときに
       月ごと飛ぶと、押した先に自分の週が無くなります。 */
    const goTo = (delta) => {
      KN.motion.fire("nav");
      if (!calOpen()) {
        const next = stepWeek(delta);
        viewDay = next === U.todayKey() ? null : next;
        const d = U.dayDate(next);
        calMonth = { year: d.getFullYear(), month: d.getMonth() };
        render();
        return;
      }
      const m = shownMonth();
      const d = new Date(m.year, m.month + delta, 1);
      const key = KN.calGrid.landing(d.getFullYear(), d.getMonth());
      viewDay = key === U.todayKey() ? null : key;
      calMonth = { year: d.getFullYear(), month: d.getMonth() };
      render();
    };

    /* 手つきは三画面で分け合う一つ（js/cal-swipe.js）です。週だけ出して
       いるときは、隣の週が指のぶんだけ先に入ってきます。 */
    KN.calSwipe.wire({
      sec, grid,
      isWeek: () => !calOpen(),
      here: curDay,
      step: stepWeek,
      monthGrid: monthGridFor,
      go: goTo,
    });
    fillCalendar(sec);
    return sec;
  }

  /** 週を送った先の日。先の週へも行けます。 */
  function stepWeek(delta) {
    return U.shiftDay(curDay(), delta * 7);
  }

  /** その月ぶんの日のマス。隣の週を先に見せるために cal-swipe が呼びます
      （作りは四つの暦で一つ——KN.calGrid）。 */
  const monthGridFor = KN.calGrid.monthGridFor({
    live: () => els.cal, shown: () => shownMonth(), fill: (tmp, only) => fillCalendar(tmp, only),
  });

  /* ---------------- 選んでいる日の輪 ----------------

     輪は枠ごとに描かず、一つだけ置いて滑らせます。日を押したとき、
     消えて別の場所に現れるのではなく、**そこまで動いて**ほしいので。
     月をめくったときや、画面を組み直したときは滑らせません（前にいた
     場所と関係のないところから飛んでくるため）。 */
  function moveRing(grid, cell, jump) {
    if (!grid) return;
    let ring = grid.querySelector(".cal-ring");
    if (!ring) {
      ring = node(html`<i class="cal-ring is-jump" aria-hidden="true"></i>`);
      grid.prepend(ring);
    }
    if (!cell) { ring.classList.remove("is-on"); return; }
    const n = cell.querySelector(".cal-n");
    if (!n) return;
    const g = grid.getBoundingClientRect();
    const b = n.getBoundingClientRect();
    if (!g.width || !b.width) return;              // まだ並んでいない
    const first = !ring.classList.contains("is-on");
    ring.classList.toggle("is-jump", !!jump || first);
    ring.style.transform = `translate(${(b.left - g.left).toFixed(1)}px, ${(b.top - g.top).toFixed(1)}px)`;
    ring.classList.add("is-on");
    if (jump || first) {
      // 次からは滑らせます（描き直した直後の一回だけ跳ばせたいので）。
      requestAnimationFrame(() => requestAnimationFrame(() => ring.classList.remove("is-jump")));
    }
  }

  /** いま見ている日へ、輪を置きます。 */
  function placeRing(jump) {
    if (!els.cal) return;
    moveRing(els.cal.querySelector(".cal-grid"),
      els.cal.querySelector(".cal-day.is-here"), jump);
  }

  /**
   * @param {Element} sec  組む先の `.cal`
   * @param {{year:number,month:number}} [only]  その月で組みます。渡すのは
   *   **離れたところへ組むとき**だけ（隣の週を先に見せるため）。そのぶんは
   *   画面に出ないので、最後の二つ——いまの週の印と、選んだ日の輪——は
   *   置きません。置くと、出ていない盤のために生きている題まで塗り直します。
   */
  function fillCalendar(sec, only) {
    const today = U.todayKey();
    const here = curDay();
    const { year, month } = only || shownMonth();
    /* 日の印は、その日に飲んだ量の帯。先の日には出しません（記録は過去に
       しか無いので）。隣の月のマス（週で見るときだけ姿を見せる）は空のまま。 */
    const grid = KN.calGrid.fill(sec, {
      year, month, here,
      mark: (key, out) => {
        const bar = out || key > today ? null : drinkBar(key);
        return bar && {
          html: `<span class="cal-bar"><i class="is-${bar.kind}" style="width:${bar.pct}%"></i></span>`,
          label: bar.kind === "dry" ? " 飲酒なし" : ` 純アルコール${bar.g}g`,
        };
      },
      /* 押せば、その日へ移ります。その月のマスは先に輪だけ動かします——
         組み直しのあとに置き直すと、そのときにはもう新しい枠なので、
         輪は滑らずに現れることになります。 */
      pick: (key, cell, out) => {
        viewDay = key === U.todayKey() ? null : key;
        const on = U.dayDate(key);
        if (on) calMonth = { year: on.getFullYear(), month: on.getMonth() };
        KN.motion.fire("select");
        if (!out) moveRing(grid, cell);
        render();
      },
    });
    if (only) return;                     // 離れたところへ組んだぶん（上を参照）
    // 隠すぶんを先に決めます——輪は並んだ位置から測るので、隠したあとで。
    markWeek(sec, here);
    // 描いたあとに、選んでいる日へ置きます（並んでいないと測れません）。
    moveRing(grid, grid.querySelector(".cal-day.is-here"), true);
  }


  /* ---------------- 今日 ---------------- */

  /* 体重の枠。読む順は「いくつか」→「増えたか減ったか」で、
     どちらも**一目**で終わってほしいところです。

     ・「タップして直す」は書きません。数字を押せば直せるのは、この
       アプリのどの数字でも同じことなので、一行ぶんの高さを使って
       言うほどのことではありません。
     ・体脂肪は体重の下に。同じ「いまの体」の話なので、縦に続けます。
     ・傾き・平均・目標までは**右側**に。下に置くと枠が縦に伸びて、
       グラフを見るのにいちいちスクロールすることになります。
     ・この三つは、文字のところを押すと出す日数・目標体重を直せます
       （平均・傾きは何日ぶんで均すか、目標まではいくつを狙うか）。 */
  function renderToday(host, card, sum) {
    const w = card.weight;
    /* 大きな数も平均・線と同じく服を引いた値（層と重さが分かる日だけ。紙の欄は量った値のまま）。 */
    const wk = w ? D.bodyKg(w) : null;
    const when = dayName(card.day);
    /* 開いたとき、大きな数は**前の記録から**数えて変わる（U16・countWeight）。0 からでは大げさ。 */
    const pts = sum.points, last = pts[pts.length - 1];
    const from = w && last && last.day === card.day && pts.length > 1
      && Math.abs(pts[pts.length - 2].kg - wk) >= 0.05 ? pts[pts.length - 2].kg : null;

    /* カードごと押すと体重の紙（見本の #health）。平均・傾きの日数は「目標」の紙の畳み、目標は推移のカードの下の札から。
       傾きの色は目標へ向かっているときだけ若竹（推移の線の光と同じ決め）。 */
    const tw = sum.trendPerWeek, goal = sum.goal.targetKg, now = sum.ma7Now;
    const toward = goal != null && tw != null && now != null && Math.abs(now - goal) >= 0.1
      && (now > goal ? tw < -0.03 : tw > 0.03);
    const extra = [w && w.source === "health" ? "ヘルスケア" : "", w && w.fat != null ? `体脂肪 ${w.fat.toFixed(1)}%` : ""].filter(Boolean).join("・");
    /* 「この傾きなら◯kg は◯日ごろ」は出さない（目標の紙の「その日はおよそ◯kg」は残す）。 */
    const sec = node(html`
      <span class="hl-hero-in">
        <span class="hl-hero-h diet-hero-label">${icon("scale")}${when === "今日" ? "" : when + "の"}体重</span>
        <span class="hl-hero-v diet-hero-value"><b class="mono-num">${w ? kg(wk) : "—"}</b><small>kg</small></span>
        <span class="hl-hero-s"><span>${sum.avgWindowDays}日平均 <b>${now == null ? "—" : now.toFixed(1)}</b></span>・<span><b class="${toward ? "is-toward" : ""}">${tw == null ? "—" : signed(tw, 1)}</b> /週</span></span>
        ${extra ? html`<span class="hl-hero-s is-sub">${extra}</span>` : ""}
        ${KN.util.raw(spark(card.day, sum.avgWindowDays))}
      </span>
    `);
    if (from != null) sec.querySelector(".diet-hero-value b").dataset.from = from;
    host.addEventListener("click", () => openWeightSheet(card.weight, card.day));
    host.append(sec);
  }

  /* 体重のカードの細い線：その日までの14日の N日平均（推移と同じ trendLine。記録の頭から均す）。面は薄い朱、
     描かれるときは上に被せた紙色の幕が右へ退く（線は scale で。docs/redesign.md 7節）。2日ぶん無ければ引かない。 */
  function spark(day, n) {
    const from = U.shiftDay(day, -13);
    const m = D.trendLine(D.weightPoints(null, day), n || 7).filter((x) => x.day >= from && x.value != null);
    if (m.length < 2) return "";
    const vs = m.map((x) => x.value);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    if (hi - lo < 0.6) { const c = (hi + lo) / 2; lo = c - 0.3; hi = c + 0.3; }
    const t0 = U.dayDate(from).getTime();
    const ps = m.map((x) => ({ x: (U.dayDate(x.day).getTime() - t0) / 86400000 / 13 * 150, y: 4 + (1 - (x.value - lo) / (hi - lo)) * 32 }));
    const d = curve(ps);
    return `<span class="hl-spark" aria-hidden="true"><svg viewBox="0 0 150 40" preserveAspectRatio="none">`
      + `<path class="hl-spark-a" d="${d} L${ps[ps.length - 1].x.toFixed(1)} 40 L${ps[0].x.toFixed(1)} 40 Z"/>`
      + `<path class="hl-spark-l" d="${d}"/></svg><i class="hl-wipe"></i></span>`;
  }

  /* ---------------- 食事のカード ----------------

     合計と、入れた枠の色の帯。帯は総消費に対する割合（分からない日・超えた日は摂取が全体）。
     区分の色は下の「今日の食事」の台と同じなので、凡例は置かない。目安があれば残り／超過。
     押すと「食事を書く」の紙。 */
  function renderKcal(host, card) {
    const t = card.totals, rem = card.remaining, sp = D.energySplit(card.day);
    const st = D.slotTotals(card.day);
    const names = SLOTS.filter((sl) => store.slotMemo(card.day, sl.id) || (st && st[sl.id])).map((sl) => sl.short)
      .concat(card.drinkTotals && card.drinkTotals.kcal > 0 ? ["お酒"] : []);
    const fill = sp ? Math.min(100, sp.parts.reduce((a, x) => a + x.pct, 0)) : 0;
    /* 総消費と比べる数なので、お酒のぶんも入れた一日の摂取（帯の飲酒の色と同じ）。 */
    const drinkK = card.drinkTotals ? card.drinkTotals.kcal : 0;
    const intakeK = t ? t.kcal + drinkK : (drinkK > 0 ? drinkK : null);
    /* 帯の色は帯の真下の点で言う（名前の並びだけでは朝とお酒が読み分けられなかった）。 */
    const KEY = { breakfast: "朝", lunch: "昼", dinner: "夜", snack: "間食", other: "ほか", drink: "お酒" };
    const key = sp ? sp.parts.map((x) => `<span><i class="chip-dot is-${x.id}"></i>${KEY[x.id]}</span>`).join("") : "";
    /* たんぱく質：目標の P か、無ければ体重×1.6g（目安の札と同じ置き方）に対して。数の無い日は出さない。 */
    const g = store.get().diet.goal, lw = store.latestWeight();
    const pGoal = g.pTarget || (lw ? Math.round(lw.kg * 1.6) : null);
    const pPct = t && t.p > 0 && pGoal ? Math.round((t.p / pGoal) * 100) : null;
    const sec = node(html`
      <span class="hl-hero-in">
        <span class="hl-hero-h">${icon("meal")}${dayName(card.day) === "今日" ? "" : dayName(card.day) + "の"}食事</span>
        <span class="hl-hero-v">${t && (t.estimated || t.low != null) ? html`<small class="is-about">約</small>` : ""}<b class="mono-num">${intakeK != null ? Math.round(intakeK).toLocaleString() : "—"}</b><small>kcal</small></span>
        ${key ? "" : html`<span class="hl-hero-s">${names.join("・")}</span>`}
        ${rem ? html`<span class="hl-hero-s is-rem ${rem.kcal < 0 ? "is-over" : ""}">${rem.kcal >= 0
          ? `残り ${rem.kcal.toLocaleString()}` : `${Math.abs(rem.kcal).toLocaleString()} 超過`}</span>` : ""}
        <span class="hl-foot ${t && t.p > 0 ? "is-mid" : ""}"><span class="hl-stack ${sp && sp.over ? "is-over" : ""}" role="img" aria-label="${sp
          ? (sp.known ? `総消費${Math.round(sp.burned).toLocaleString()}kcalのうち、摂取${sp.intake.toLocaleString()}kcal` : `摂取${sp.intake.toLocaleString()}kcalの内わけ`)
          : "まだ"}"><span class="hl-stack-fill" style="width:${fill.toFixed(1)}%">${KN.util.raw(sp ? sp.parts.map((x) =>
            `<i class="is-${x.id}" style="flex-grow:${x.kcal}"></i>`).join("") : "")}</span></span>${key
          ? html`<span class="hl-key">${KN.util.raw(key)}</span>` : ""}</span>
        ${t && t.p > 0 ? html`<span class="hl-prot">
          <span class="hl-prot-h">たんぱく質<b class="mono-num">${Math.round(t.p)}</b><small>g</small>${pPct != null
            ? html`<b class="hl-prot-pct mono-num">${pPct}<small>%</small></b>` : ""}</span>
          ${pPct != null ? html`<span class="hl-prot-bar" role="img" aria-label="目安${pGoal}gの${pPct}%"><i class="hl-prot-fill" style="width:${Math.min(100, pPct)}%"></i></span>` : ""}
        </span>` : ""}
      </span>
    `);
    host.addEventListener("click", () => openMealMemoSheet(card.day));
    host.append(sec);
  }

  /* ---------------- グラフ ---------------- */

  const RANGES = [
    { id: 7, label: "7日" }, { id: 30, label: "30日" }, { id: 90, label: "90日" },
    { id: 365, label: "1年" }, { id: 0, label: "全部" },
  ];


  /* グラフは「推移」のカード。体重と並べて見る札（歩数・摂取…）は置かない。 */
  /* chartEl を渡されたら、それを使います（作り直しません）。三枚の
     カルーセルはどれも同じグラフ（選んだ日には依存しません）なので、
     render() 側で一度だけ作って、他の二枚には複製を渡します——履歴が
     長くなるほど chart() 自体が重くなるので、同じものを3回作らないため。 */
  function renderGraph(host, chartEl, sum) {
    /* 下の札は目標（藍。線と同じ色）——押すと「目標」の紙。決めていなければ「目標」とだけ。 */
    const goal = sum && sum.goal.targetKg;
    const sec = node(html`
      <div class="diet-graph">
        <div class="hl-chart-h">
          <h2 class="tk-h">体重の推移</h2>
          ${/* 期間は見方の切り替えなので `.seg`（丸札は絞る・選んで入れるもの）。 */""}
          <div class="seg diet-range js-range" role="group" aria-label="期間">
            ${KN.util.raw(RANGES.map((r) => `<button type="button" class="seg-btn" data-id="${r.id}"
              aria-pressed="${String(r.id === range)}">${r.label}</button>`).join(""))}
          </div>
        </div>
        <div class="diet-plot-chart js-chart"></div>
        <div class="diet-legend">
          <span class="diet-legend-item"><i class="dot-actual is-before"></i>食前</span>
          <span class="diet-legend-item"><i class="dot-actual"></i>食後</span>
          <span class="diet-legend-item"><i class="dot-ma7"></i>7日平均</span>
          ${range === 0 || range >= 30 ? html`<span class="diet-legend-item"><i class="dot-ma14"></i>14日平均</span>` : ""}
          <span class="diet-legend-item js-leg-beer"><i class="dot-beer">${icon("drink")}</i>飲んだ日</span>
          <button type="button" class="hl-goal js-goal-stat">${goal == null ? "目標" : `目標 ${goal.toFixed(1)}`}${
            goal != null && sum.toGoal != null && sum.toGoal > 0 ? html`<span class="mono-num">・あと ${sum.toGoal.toFixed(1)}</span>` : ""}</button>
        </div>
      </div>
    `);

    sec.querySelectorAll(".js-range .seg-btn").forEach((b) => b.addEventListener("click", () => {
      /* 組み直すのは store を書いた拍の subscribe（app.js）。ここで render() を重ねると二度組む（docs/traps.md）。 */
      range = Number(b.dataset.id); store.setDietRange(range);
    }));
    sec.querySelector(".js-goal-stat").addEventListener("click", openGoalSheet);

    const drawn = chartEl || chart();
    const plot = sec.querySelector(".js-chart");
    plot.append(drawn);
    /* 線が描かれるのは、描く区画に被せた紙色の幕が右へ退くことで（scale。docs/redesign.md 7節）。 */
    if (!drawn.classList.contains("diet-empty")) {
      const C = CHART;
      plot.append(node(html`<i class="hl-wipe" style="left:${(C.padL / C.W * 100).toFixed(2)}%;right:${(C.padR / C.W * 100).toFixed(2)}%;bottom:${(C.padB / C.H * 100).toFixed(2)}%"></i>`));
    }
    /* 線の無いグラフに凡例は要りません（目標の札は残す）。印の無い期間に「飲んだ日」も。 */
    if (drawn.classList.contains("diet-empty")) sec.querySelectorAll(".diet-legend-item").forEach((e) => e.remove());
    else if (!drawn.dataset.marks) sec.querySelector(".js-leg-beer").remove();
    host.append(sec);
  }

  /* 推移の図の物差し（chart() と幕の置き場が分け合う）。 */
  const CHART = { W: 320, H: 180, padL: 40, padR: 8, padB: 20 };

  /* ---- 線のなめらかさ ----

     折れ線でつないでいました。7日平均はもともと日々のぶれをならした数
     なので、それを角のある折れ線で描くと、ならした意味が見た目に出ません。

     曲げ方は単調保存（Fritsch–Carlson）を使います。ふつうの滑らかな
     曲線は、点と点のあいだで**行き過ぎ**ます——70.2 と 70.1 のあいだで
     69.9 まで垂れる曲線を引いてしまう、ということです。体重のグラフで
     それは「その日そう量った」と読まれるので、使えません。この引き方は
     与えた点より外に出ないことが保証されています。 */
  function curve(ps) {
    if (ps.length < 3) return ps.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
    const n = ps.length, dx = [], m = [], t = [];
    for (let i = 0; i < n - 1; i++) {
      dx[i] = ps[i + 1].x - ps[i].x;
      m[i] = dx[i] ? (ps[i + 1].y - ps[i].y) / dx[i] : 0;
    }
    t[0] = m[0];
    for (let i = 1; i < n - 1; i++) {
      if (m[i - 1] * m[i] <= 0) { t[i] = 0; continue; }
      const w1 = 2 * dx[i] + dx[i - 1], w2 = dx[i] + 2 * dx[i - 1];
      t[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]);
    }
    t[n - 1] = m[n - 2];
    let d = `M${ps[0].x.toFixed(1)} ${ps[0].y.toFixed(1)}`;
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      d += ` C${(ps[i].x + h).toFixed(1)} ${(ps[i].y + t[i] * h).toFixed(1)}`
        + ` ${(ps[i + 1].x - h).toFixed(1)} ${(ps[i + 1].y - t[i + 1] * h).toFixed(1)}`
        + ` ${ps[i + 1].x.toFixed(1)} ${ps[i + 1].y.toFixed(1)}`;
    }
    return d;
  }

  /**
   * SVGのおりがみ。ライブラリは入れません——線が2本と点が並ぶだけのものに
   * 数十KBを積むと、電波の無いところで開くのが遅くなります。
   */
  function chart() {
    const today = U.todayKey();
    const all = D.weightPoints(null, today);
    const from = range === 0
      ? (all.length ? all[0].day : today)
      : U.shiftDay(today, -(range - 1));
    const pts = all.filter((p) => p.day >= from);

    if (pts.length < 2) {
      return node(html`
        <div class="empty diet-empty">
          <div class="empty-text">${pts.length ? "線は2日ぶんから引けます。" : "記録はありません"}</div>
        </div>
      `);
    }

    /* 飲んだ日の印は、線とは別の帯に置きます。線の上に重ねると、
       体重が高い日の点と印が同じ高さで並んで、どちらか読めません。 */
    const hasMarks = D.daysBetween(all.length ? all[0].day : today, today)
      .some((d) => store.drinkTotals(d));
    /* AX は軸と目標の字の大きさ（css の .diet-axis・.diet-goal-tag と同じ）。図は 320 の幅で描いて縮むので、
       375 の幅で描かれて 11px を割らない大きさ（design-review の Y7）。左の余白と字の置き場はこれに合わせる。 */
    const AX = 11.5;
    const { W, H, padL, padR, padB } = CHART;
    const axW = (s) => [...s].reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 1 : 0.6), 0) * AX;
    const padT = hasMarks ? 22 : 10;
    // 線は記録の頭から均し、期間の中だけを描きます（weightSummary の「平均」と同じ数）。
    const ma7 = D.trendLine(all, 7).filter((m) => m.day >= from && m.value != null);
    const ma14 = (range === 0 || range >= 30) ? D.trendLine(all, 14).filter((m) => m.day >= from && m.value != null) : [];
    const goal = store.get().diet.goal.targetKg;

    /* 目標へ向かう帯。**新しい計算はしません**——傾き（trendPerWeek）は
       前回比・7日平均と同じ D.weightSummary() が既に持っている数字で、
       標本が薄ければ null になる既存の関所もそのまま使います。目標が
       無い・傾きが判定できない・むしろ遠ざかっている、のどれかなら
       何も塗りません（作られた弾みにしないため）。 */
    const trendWin = range === 0 ? 4000 : Math.max(range, 30);
    const trendSum = goal != null ? D.weightSummary(trendWin, today) : null;
    const trendPerWeek = trendSum ? trendSum.trendPerWeek : null;
    const towardGoal = (() => {
      if (goal == null || trendPerWeek == null || !ma7.length) return false;
      const now = ma7[ma7.length - 1].value;
      if (Math.abs(now - goal) < 0.1) return false;   // もう届いている
      return now > goal ? trendPerWeek < -0.03 : trendPerWeek > 0.03;
    })();

    /* 横の並べ方。**左詰め**、一日の幅は期間どおり。

       両端揃えは毎日量ったように見え、期間の頭を左端にすると左が空く。

       だから **記録の始まりを左端に置き、一日の幅は期間から決めます**。
       七日を選べば一日は幅の1/6で、三日ぶんなら左から2つぶんまで。
       間隔は本物のまま、余りは右に残ります。記録がそろっていれば、
       これまでどおり横いっぱいになります。 */
    const spanDays = range === 0
      ? Math.max(1, D.daysBetween(pts[0].day, pts[pts.length - 1].day).length)
      : range;
    const dayW = (W - padL - padR) / Math.max(1, spanDays - 1);
    const base = pts[0].day;
    const idx = (day) => Math.round(
      (U.dayDate(day).getTime() - U.dayDate(base).getTime()) / 86400000);

    /* ---- 縦のものさし ----

       目盛りは**丸い数**に（71.9 / 70.8 … の半端な並びは読めない）。刻みのほうを先に決めます。0.1／0.2／0.25／0.5／1……という
       決まった刻みから、四つぶんで記録が収まるいちばん細かいものを選び、
       余りを上下に振り分けてから、刻みの倍数まで下ろします。こうすると
       五本の線はぜんぶ丸い数の上に来て、間隔も等しいままです。 */
    const GRID_N = 5;
    const values = pts.map((p) => p.kg)
      .concat(ma7.map((m) => m.value), ma14.map((m) => m.value));
    let lo = Math.min(...values), hi = Math.max(...values);

    /* ---- 目標線を枠に入れるか ----
       入れても枠がいまの振れ幅の2.6倍に収まるときだけ（距離で決めると、七日の窓は八割が空白になった）。
       収まらなければ枠は記録に合わせ、目標は端に数と向きの矢印。長い窓ほど入る。 */
    const natRange = Math.max(0.6, hi - lo);
    let goalIn = false;
    if (goal != null) {
      const wLo = Math.min(lo, goal), wHi = Math.max(hi, goal);
      if (wHi - wLo <= natRange * 2.6) { lo = wLo; hi = wHi; goalIn = true; }
    }
    /* 枠の高さは最低0.6kg（量りの誤差を山脈にせず、一週間の動きは潰さない）。 */
    if (hi - lo < 0.6) { const mid = (hi + lo) / 2; lo = mid - 0.3; hi = mid + 0.3; }

    const STEPS = [0.1, 0.2, 0.25, 0.5, 1, 1.5, 2, 2.5, 5, 10, 20, 25, 50];
    const need = (hi - lo) * 1.08;                 // 端に線が触れないぶん
    const step = STEPS.find((s) => s * (GRID_N - 1) >= need)
      || Math.ceil(need / (GRID_N - 1));
    const slack = step * (GRID_N - 1) - (hi - lo);
    lo = Math.floor((lo - slack / 2) / step) * step;
    hi = lo + step * (GRID_N - 1);
    /* 丸めたぶんで、外していた目標が枠に入ることもあります。 */
    if (goal != null && goal >= lo && goal <= hi) goalIn = true;
    /* 刻みが整数なら小数点は要りません（「68」と「68.0」なら前者）。 */
    const kgText = (v) => (step % 1 ? v.toFixed(1) : String(Math.round(v)));

    /* いちばん下の線は棒の足もと、いちばん上は飲んだ日の印の下。ものさしも
       その二本のあいだに張ります——そうすれば「五本の補助線」と「五つの
       目盛り」が同じものになり、線と数がずれません。 */
    const gBot = H - padB;
    const gTop = padT + 12;
    const x = (day) => padL + idx(day) * dayW;
    const y = (v) => gTop + (1 - (v - lo) / (hi - lo)) * (gBot - gTop);

    /* 線の曲げ方は単調保存（上の curve）。 */
    const path =(rows, get) => curve(rows.map((r) => ({ x: x(r.day), y: y(get(r)) })));

    /* 印も、左端から。右の端より先には置きません（枠の外に描くと切れた印が見えます）。 */
    const lastX = W - padR;
    const days = D.daysBetween(base, today).filter((d) => x(d) <= lastX + 0.01);

    /* ---- 補助線 ----

       五本、等間隔。上で決めた刻みの倍数の上に一本ずつ立っているので、
       線と目盛りの数は同じものです（上の「縦のものさし」を参照）。 */
    const gridVals = [];
    for (let i = 0; i < GRID_N; i++) gridVals.push(lo + step * i);

    /* ---- 飲んだ日の印 ----

       「飲酒あり」とだけ出しても、350mlを一本と、一升瓶を空けた日が
       同じ顔になります。押せば中身が出るようにして、印の濃さは
       純アルコール量で変えます。 */
    const marks = days.map((d) => ({ day: d, t: store.drinkTotals(d) }))
      .filter((m) => m.t);
    const markY = 9;

    /* 面の左の縁を薄く消す幅。線が短いときに消しすぎないよう、線の長さの
       三割までにします。 */
    const areaX0 = ma7.length ? x(ma7[0].day) : padL;
    const areaFade = ma7.length > 1
      ? Math.max(6, Math.min(42, (x(ma7[ma7.length - 1].day) - areaX0) * 0.3))
      : 6;

    const svg = node(html`
      <svg class="diet-chart" viewBox="0 0 ${W} ${H}" role="img"
           aria-label="体重の推移のグラフ${towardGoal ? "。目標に近づいています" : ""}">
        ${/* 線の下の面。**いつも敷きます**——線一本だけだと、グラフというより
              針金の絵に見えます。上を濃く、下へ消えていく一枚を敷くと、
              「この高さにある」ことが面積として伝わります。 */""}
        ${/* 面の左の縁は、線が始まる日にできる**垂直の壁**です。7日平均は
              七日ぶんたまってから始まるので、壁は枠の途中に立ちます。そこに
              段差があるように見えるのを、左だけ薄く消して逃がします
              （右の縁は枠の端なので、もともと見えません）。 */""}
        ${KN.util.raw(`<defs><linearGradient id="weightArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="var(--c-primary)" stop-opacity="0.20"/>
              <stop offset="100%" stop-color="var(--c-primary)" stop-opacity="0.01"/>
            </linearGradient>`
          + `<linearGradient id="areaFade" gradientUnits="userSpaceOnUse"`
          + ` x1="${areaX0.toFixed(1)}" y1="0" x2="${(areaX0 + areaFade).toFixed(1)}" y2="0">`
          + `<stop offset="0%" stop-color="#fff" stop-opacity="0"/>`
          + `<stop offset="100%" stop-color="#fff" stop-opacity="1"/></linearGradient>`
          + `<mask id="areaEdge"><rect x="0" y="0" width="${W}" height="${H}" fill="url(#areaFade)"/></mask>`
          + `</defs>`)}
        ${KN.util.raw(gridVals.map((v, i) => {
          const yy = y(v);
          return `<line class="diet-gridline ${i ? "" : "is-base"}" x1="${padL}" y1="${yy.toFixed(1)}" x2="${W - padR}" y2="${yy.toFixed(1)}"/>`
            + `<text class="diet-axis" x="${padL - 6}" y="${(yy + AX * 0.36).toFixed(1)}" text-anchor="end">${kgText(v)}</text>`;
        }).join(""))}
        ${/* 目標は藍の点線。数は下の札が言う（同じ色）。枠の外なら、数と向きだけを端に。 */""}
        ${goal == null ? "" : goalIn
          ? KN.util.raw(`<line class="diet-goal-line" x1="${padL}" y1="${y(goal).toFixed(1)}" x2="${W - padR}" y2="${y(goal).toFixed(1)}"/>`)
          : KN.util.raw(`<text class="diet-goal-tag is-off" x="${W - padR}" y="${
              (goal < lo ? gBot - 3 : gTop + 8).toFixed(1)}" text-anchor="end">目標 ${goal.toFixed(1)} ${
              goal < lo ? "▼" : "▲"}</text>`)}
        ${ma7.length > 1 ? KN.util.raw(`<path class="diet-area" mask="url(#areaEdge)" d="${
          path(ma7, (m) => m.value)} L${x(ma7[ma7.length - 1].day).toFixed(1)} ${gBot.toFixed(1)}`
          + ` L${x(ma7[0].day).toFixed(1)} ${gBot.toFixed(1)} Z" fill="url(#weightArea)"/>`) : ""}
        ${ma14.length > 1 ? KN.util.raw(`<path class="diet-ma14" d="${path(ma14, (m) => m.value)}"/>`) : ""}
        ${/* 目標へ向かっているときは**線そのものを光らせる**（太い薄緑を線の下に一本。線の色は変えない）。 */""}
        ${towardGoal && ma7.length > 1
          ? KN.util.raw(`<path class="diet-goal-glow" pathLength="1" d="${path(ma7, (m) => m.value)}"/>`) : ""}
        ${/* pathLength="1"：開いたとき、線が左から引かれます（screens.css の「開いたとき、
              満ちる」）。長さを 1 と言っておけば、線の実の長さを測らずに済みます。 */""}
        ${ma7.length > 1 ? KN.util.raw(`<path class="diet-ma7" pathLength="1" d="${path(ma7, (m) => m.value)}"/>`) : ""}
        ${/* 量った点。線と同じ色にする（灰色だと、線とは別のものを指しているように見える）。
              今日の点だけは大きく、地の色で縁取って、線の先端がどこかを言う。 */""}
        ${KN.util.raw(pts.map((p, i) => {
          const now = i === pts.length - 1;
          /* 食前は白抜き・食後（と未記入）は塗り。印はこの二つだけ——出どころ（ヘルスケア）
             の白抜きは無い。体重は手で入れるので、食前と取り違えるだけ。 */
          return `<circle class="diet-dot ${p.meal === "before" ? "is-before" : ""} ${now ? "is-now" : ""}"`
            + ` cx="${x(p.day).toFixed(1)}" cy="${y(p.kg).toFixed(1)}" r="${now ? 3 : 2.3}"`
            /* 左からどれだけ来たところか（0〜1）。開いたとき、線がそこまで引かれた
               ころに点が出ます（screens.css の「開いたとき、満ちる」）。 */
            + ` style="--f:${Math.max(0, Math.min(1, (x(p.day) - padL) / Math.max(1, W - padL - padR))).toFixed(2)}"/>`;
        }).join(""))}
        ${KN.util.raw(marks.map((m) => {
          /* 濃さは純アルコール量で。「飲酒あり」とだけ出すと、350mlを一本と
             一升瓶を空けた日が同じ顔になります。目安（20g）の1.5倍で満ちます。 */
          const heavy = Math.min(1, (m.t.alcoholG || 0) / (DR.GUIDE_G * 1.5));
          const s = 11 / 24;                       // 絵は24四方。11pxまで縮めます
          const cx = x(m.day), cy = markY;
          return `<g class="diet-beer" data-day="${KN.util.escapeHtml(m.day)}" opacity="${(0.5 + heavy * 0.5).toFixed(2)}">`
            + `<g transform="translate(${(cx - 5.5).toFixed(1)} ${(cy - 5.5).toFixed(1)}) scale(${s.toFixed(3)})">`
            + `<path class="diet-beer-mug" d="M6.2 4.6h9.2v13.2a2 2 0 0 1-2 2H8.2a2 2 0 0 1-2-2Z"/>`
            + `<path class="diet-beer-mug" d="M15.4 7.6h2.2a2.4 2.4 0 0 1 0 4.8h-2.2"/>`
            + `<path class="diet-beer-mug" d="M6.2 9.2h9.2"/></g>`
            + `<rect class="diet-beer-hit" x="${(cx - 9).toFixed(1)}" y="${cy - 9}" width="18" height="18"/>`
            + `</g>`;
        }).join(""))}
        ${/* 端の日付。右は「いちばん新しい記録」の下に置きます——右端に
              置くと、そこに点が無いのに日付だけがある形になります。 */""}
        <text class="diet-axis" x="${padL}" y="${H - 5}">${U.formatDay(base).replace("今日", "")}</text>
        <text class="diet-axis" x="${Math.min(W - padR, Math.max(padL + axW(U.formatDay(base).replace("今日", "")) + 8
                + axW(U.formatDay(pts[pts.length - 1].day)), x(pts[pts.length - 1].day))).toFixed(1)}"
              y="${H - 5}" text-anchor="end">${U.formatDay(pts[pts.length - 1].day)}</text>
      </svg>
    `);

    /* 印は押せます。飲んだ量は、グラフの上で確かめられないと意味が薄い。 */
    svg.querySelectorAll(".diet-beer").forEach((g) => {
      g.addEventListener("click", () => { KN.motion.fire("select"); showDrinkDay(g.getAttribute("data-day")); });
    });
    // 凡例の「飲んだ日」は、この期間に印を描いたときだけ（renderGraph）。
    svg.dataset.marks = marks.length ? "1" : "";
    return svg;
  }

  /** グラフの🍺を押したとき。その日に何を飲んだかを出します。 */
  function showDrinkDay(day) {
    const rows = store.drinksOfDay(day);
    const t = DR.totals(rows);
    if (!t) return;
    const body = node(html`
      <div class="stack">
        <div class="diet-read">
          ${KN.util.raw(rows.map((d) => `
            <div class="diet-drink-row">
              <b>${d.time ? KN.util.escapeHtml(d.time) + "　" : ""}${KN.util.escapeHtml(DR.describeItem(d))}</b>
              <span>${KN.util.escapeHtml(d.abv)}%${d.estimated ? "（推定）" : ""}</span>
              <span class="mono-num">純アルコール ${d.estimated ? "約" : ""}${KN.util.escapeHtml(d.alcoholG)}g</span>
              <span class="mono-num">${d.estimated ? "約" : ""}${d.kcal.toLocaleString()}kcal</span>
              ${moodOf(d) ? `<span class="diet-mood">${KN.util.escapeHtml(moodOf(d))}</span>` : ""}
            </div>`).join(""))}
          ${rows.length > 1 ? KN.util.raw(`
            <div class="diet-drink-row is-sum">
              <b>合計</b>
              <span class="mono-num">${t.volumeMl.toLocaleString()}ml</span>
              <span class="mono-num">純アルコール ${t.estimated ? "約" : ""}${t.alcoholG}g</span>
              <span class="mono-num">${t.estimated ? "約" : ""}${t.kcal.toLocaleString()}kcal</span>
            </div>`) : ""}
        </div>
      </div>
    `);
    /* 入れ物で包みます。ボタンそのものを渡すと、あとで
       foot.querySelector(".js-edit") が自分自身を見つけられず、
       ボタンが黙って効かなくなります（一度そうしていました）。 */
    const foot = node(html`
      <div style="width:100%">
        <button class="btn btn-soft btn-block js-edit">${icon("edit")}この日の記録を直す</button>
      </div>
    `);
    const h = KN.ui.sheet({ title: U.formatDay(day) + " のお酒", content: body, footer: foot });
    foot.querySelector(".js-edit").addEventListener("click", () => { h.close(); openDrinkSheet(day); });
  }

  /* ---------------- 飲みたくなったとき ----------------

     お酒の記録は「飲んだ」しか持っていませんでした。飲まなかった晩には
     何も残らないので、**飲みたくなったこと自体が起きなかったこと**に
     なります。減らそうとしている人にとって、いちばん起きているのは
     そっちなのに。

     ここが持つのは、できごとの筋です——

       飲みたくなった → 一度立ち止まった → 何かを試した
       → 欲求がどう動いた → 最終的にどうした

     **採点はしません。** 連続日数も達成率も、成功も失敗もありません
     （daily と同じ決めごと）。「飲んだ」は失敗ではなく、その晩に起きた
     ことの記録です。ここが点数を付けはじめたら、点の悪い晩は**書かれなく
     なります**——そして書かれなかった晩こそ、あとで読み返したいものです。

     ■ 手軽さが先です

     飲みたくなっている人は、たいてい疲れているかいらだっている。そこで
     五項目を求めれば、三日でやめます（drinks.js の頭と同じ反省）。

       はじめの紙 … 強さ（必須）と「いま何を求めている？」（任意・一つ）だけ。
                    **強さを押して「記録する」の二回で保存できます**
       詳細       … 場面・試したこと・メモ。畳んであり、開けば書けます
       あとで記入 … 結果がまだの一件は日の紙の上に並び、押せば
                    しばらく後の強さと結果だけの小さな紙が開きます

     記録するときに結果は聞きません。**飲みたくなった瞬間には、まだ起きて
     いない**からです。書かれなかった記録は「未完」ではなく、そこまでしか
     書かなかった晩です。

     札は固定です（`KN.diet.URGE`）。「その他」に打った一言は保存しますが、
     札にはしません——札が増えると、数えるときに同じ場面が割れます。前の版の
     自由な言葉は書き換えず、表示と集計のときだけ読みかえます（`urgeCats`）。

     ■ 20分は、線ではありません

     「20分待てば成功」にはしません。それは条件であり、条件は採点だから
     です。出すのは**経過した分数という事実**だけ——タイマーも通知も
     ありません（ホーム画面のWebアプリでは、どちらも当てになりません）。 */

  const UC = KN.diet.URGE;
  const urgeCat = KN.diet.urgeCat, urgeCats = KN.diet.urgeCats, urgeOutcome = KN.diet.urgeOutcome;

  const URGE_OUTCOMES = [
    { id: "none",  label: "飲まなかった" },
    { id: "drank", label: "飲んだ" },
  ];
  const urgeOutcomeLabel = (id) => (URGE_OUTCOMES.find((o) => o.id === id) || {}).label || "";

  /** 書かれた時刻。直していなければ、書いた瞬間のものを使います。 */
  function urgeTime(u) {
    if (u.time) return u.time;
    const d = new Date(u.at);
    return Number.isNaN(d.getTime()) ? ""
      : String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  /** 何分たったか。今日の、まだ決まっていない一件にだけ意味があります。 */
  function urgeElapsed(u) {
    if (u.day !== U.todayKey()) return null;
    const t = urgeTime(u);
    if (!U.isTime(t)) return null;
    const [h, m] = t.split(":").map(Number);
    const then = new Date(); then.setHours(h, m, 0, 0);
    const min = Math.floor((Date.now() - then.getTime()) / 60000);
    return min >= 0 ? min : null;
  }

  const urgeSpan = (min) => (min < 60 ? `${min}分`
    : `${Math.floor(min / 60)}時間${min % 60 ? (min % 60) + "分" : ""}`);

  /* 一段の入れもの。見出し（絵＋題）と、中身。
     **近いものは近く、別のものは遠く**——段の中は 10px、段と段のあいだは 26px。 */
  function urgeSec(title, ico, opts) {
    const o = opts || {};
    return node(html`
      <section class="urge-sec">
        <div class="urge-sec-head">
          <span class="urge-sec-ico">${icon(ico)}</span>
          <span class="urge-sec-title">${title}</span>
          ${o.optional ? html`<span class="urge-sec-opt">任意</span>` : ""}
        </div>
        <div class="urge-sec-body"></div>
      </section>
    `);
  }

  /** 1〜5 を押して決める段。色は一つ——強いほど赤く、はしません（それは採点）。
      押し直すと外れます（必須なことは保存ボタンの活き死にが言います）。 */
  function urgeScale(host, value, onPick, opts) {
    const o = opts || {};
    host.innerHTML = "";
    const row = node(html`<div class="urge-scale" role="group" aria-label="${o.label || "強さ"}"></div>`);
    for (let i = 1; i <= 5; i++) {
      const on = value === i;
      const b = node(html`<button type="button" class="urge-lv ${on ? "is-on" : ""}"
        aria-pressed="${String(on)}" aria-label="${i}">${i}</button>`);
      b.addEventListener("click", () => { onPick(on ? null : i); KN.motion.fire("select"); });
      row.append(b);
    }
    host.append(row);
    host.append(node(html`<div class="urge-ends"><span>すこし</span><span>とても</span></div>`));
  }

  /**
   * 固定の札の欄ひとつぶん。`raw` は保存されている言葉そのもの（旧い言葉も
   * 入ったまま）。札の点き消しは読みかえた札で決め、押されるまで `raw` には
   * 触りません——開いて閉じただけで旧い記録が書き換わらないように。
   *
   * 一つだけ（`single`）の欄は、押した札で丸ごと置きかえます。旧い言葉で
   * 表に無いものは「その他（旧）」の札にまとめ、押せば外せます。
   * 「その他」を選ぶと一言の欄が出ます（札にはなりません）。
   */
  function urgePick(field, raw, opts) {
    const o = opts || {};
    const sec = urgeSec(o.title, o.ico, { optional: true });
    const host = sec.querySelector(".urge-sec-body");
    const chips = node(html`<div class="diet-chips"></div>`);
    host.append(chips);
    const subs = o.subs ? node(html`<div class="diet-chips urge-sub js-sub"></div>`) : null;
    if (subs) host.append(subs);
    const other = o.other != null ? node(html`<input class="input js-other" maxlength="24"
      value="${o.other}" placeholder="その他" autocomplete="off" enterkeyhint="done">`) : null;
    if (other) host.append(other);
    const sugg = other ? node(html`<div class="diet-chips urge-sub js-sugg"></div>`) : null;
    if (sugg) host.append(sugg);
    /* 「その他」に打った言葉の履歴。保存は今までどおり「その他」＋一言（札は増やさない）。
       2回以上打った言葉は札として並べ（上限3）、それ以外は打っている途中の候補に出す。 */
    const past = (() => {
      if (!other) return { tags: [], all: [] };
      const key = field + "Other", n = new Map();
      (store.get().diet.urges || []).forEach((u) => {
        const w = String(u[key] || "").trim();
        if (w) n.set(w, (n.get(w) || 0) + 1);
      });
      const all = [...n.keys()].reverse();   // 新しい順（同数ならあとに打ったものが先）
      const tags = all.filter((w) => n.get(w) >= 2).sort((a, b) => n.get(b) - n.get(a)).slice(0, 3);
      return { tags, all };
    })();
    const has = (label) => raw.some((w) => urgeCat(field, w) === label) || (o.extraOn && o.extraOn(label));
    const drop = (label) => {
      for (let i = raw.length - 1; i >= 0; i--) if (urgeCat(field, raw[i]) === label) raw.splice(i, 1);
      if (o.onDrop) o.onDrop(label);
    };
    function paint() {
      chips.innerHTML = "";
      const labels = UC[field].concat(raw.some((w) => urgeCat(field, w) === UC.OLD) ? [UC.OLD] : []);
      labels.forEach((label) => {
        const on = has(label);
        const chip = node(html`<button type="button" class="chip ${on ? "is-on" : ""}"
          aria-pressed="${String(on)}">${label}</button>`);
        chip.addEventListener("click", () => {
          if (on) drop(label);
          else if (label !== UC.OLD) { if (o.single) raw.splice(0, raw.length); raw.push(label); }
          paint(); KN.motion.fire("select");
        });
        chips.append(chip);
      });
      past.tags.forEach((word) => {
        const on = raw.includes("その他") && other.value.trim() === word;
        const chip = node(html`<button type="button" class="chip ${on ? "is-on" : ""}"
          aria-pressed="${String(on)}">${word}</button>`);
        chip.addEventListener("click", () => {
          if (on) drop("その他");
          else { if (!raw.includes("その他")) raw.push("その他"); other.value = word; }
          paint(); KN.motion.fire("select");
        });
        chips.append(chip);
      });
      if (subs) {
        /* 親の札が点いているときだけ、下の候補。選ぶと「飲み物:炭酸水」の語が足される（複数可）。 */
        subs.innerHTML = "";
        subs.hidden = !has(o.subs.parent);
        if (!subs.hidden) o.subs.items.forEach((item) => {
          const word = o.subs.prefix + item;
          const on = raw.includes(word);
          const chip = node(html`<button type="button" class="chip ${on ? "is-on" : ""}"
            aria-pressed="${String(on)}">${item}</button>`);
          chip.addEventListener("click", () => {
            if (on) raw.splice(raw.indexOf(word), 1); else raw.push(word);
            paint(); KN.motion.fire("select");
          });
          subs.append(chip);
        });
      }
      if (other) other.hidden = !raw.includes("その他");
      paintSugg();
    }
    function paintSugg() {
      if (!sugg) return;
      sugg.innerHTML = "";
      const typed = other.value.trim();
      const list = past.all.filter((w) => !past.tags.includes(w) && w !== typed && w.includes(typed)).slice(0, 4);
      sugg.hidden = other.hidden || !list.length;
      list.forEach((word) => {
        const chip = node(html`<button type="button" class="chip">${word}</button>`);
        chip.addEventListener("click", () => { other.value = word; paint(); KN.motion.fire("select"); });
        sugg.append(chip);
      });
    }
    if (other) other.addEventListener("input", paintSugg);
    paint();
    return { sec, otherText: () => (other && raw.includes("その他") ? other.value.trim() : "") };
  }

  /**
   * 飲みたくなったときの紙。
   *
   * はじめに見えるのは強さと「いま何を求めている？」の二段だけ。ほかは
   * 「詳細」に畳みます（鍵はかけません——いま全部書ける人の邪魔をしないため）。
   * 行を押して開いたときは、はじめから開いていて、結果の段もあります。
   */
  function openUrgeSheet(day0, editId) {
    const day = day0 || U.todayKey();
    const editing = editId ? (store.get().diet.urges || []).find((u) => u.id === editId) : null;

    let before  = editing ? editing.before : null;
    let after   = editing ? editing.after : null;
    let afterTime = editing ? editing.afterTime || null : null;
    let outcome = editing ? urgeOutcome(editing) : null;
    const wasWait = !!editing && editing.outcome === "wait";
    let waitOff = false;   // 旧い「もう少し待つ」を、試したことから外したか
    const trigger = editing ? editing.trigger.slice() : [];
    const scene   = editing ? editing.scene.slice() : [];
    const tried   = editing ? editing.tried.slice() : [];
    let open = !!editing;

    const elapsed = editing ? urgeElapsed(editing) : null;

    const body = node(html`
      <div class="urge-form">
        ${/* RS 2回目：何（強さ・求めているもの）→ いつ → 詳細。日と経過した分数は頭の小さな字。 */""}
        <div class="js-now"></div>
        <div class="js-want"></div>
        ${/* 時刻は、既定では押した瞬間（addUrge が控える）。あとから思い出して書くときのために、
              押すと車輪で選び直せる。直したときだけ time を渡す。 */""}
        <div class="rec-when">
          <label class="rec-when-i">${icon("clock")}<input type="hidden" class="input js-urge-time" data-when="time" aria-label="飲みたくなった時刻"
                 value="${editing ? urgeTime(editing) : U.nowTime()}"></label>
        </div>
        <button type="button" class="urge-more js-more" aria-expanded="false">
          <span class="urge-more-t"></span>
          <span class="urge-more-c">${icon("chevron")}</span>
        </button>
        <div class="urge-rest js-rest" hidden>
          <div class="js-scene"></div>
          <div class="js-tried"></div>
          <div class="js-memo"></div>
          ${editing ? html`<div class="js-after"></div><div class="js-outcome"></div><div class="js-link"></div>` : ""}
        </div>
      </div>
    `);

    KN.ui.whenFields(body);
    const timeIn = body.querySelector(".js-urge-time");
    let timeTouched = false;
    const hero = KN.ui.recHero({ ico: "clock", ink: "var(--c-yamabuki-fill)", title: editing ? "飲みたくなったとき" : "飲みたくなった" });
    const paintCap = () => {
      hero.querySelector(".js-hero-cap").textContent = `${U.formatDay(editing ? editing.day : day)} ${timeIn.nextElementSibling.textContent}${
        editing && !outcome && elapsed != null ? `・${urgeSpan(elapsed)}たちました` : ""}`;
    };
    timeIn.addEventListener("change", () => { timeTouched = true; paintCap(); });
    paintCap();

    const foot = node(html`<button class="btn btn-primary btn-block js-save">${editing ? "保存" : "追加"}</button>`);
    const h = KN.ui.sheet({
      title: editing ? "飲みたくなったとき" : "飲みたくなった", hero,
      content: body, footer: foot, guard: true,
      menu: editing ? KN.ui.delMenu(() => store.removeUrge(editing.id), { sheet: () => h, after: render }) : null,
    });
    const syncSave = () => { foot.disabled = before == null; };

    /* ---- 強さ（これだけが必須） ---- */
    const nowSec = urgeSec(editing ? "そのとき、どれくらい飲みたかったか" : "いま、どれくらい飲みたいか", "drop");
    body.querySelector(".js-now").append(nowSec);
    const paintBefore = () => urgeScale(nowSec.querySelector(".urge-sec-body"), before, (v) => {
      before = v; paintBefore(); syncSave();
    }, { label: "飲みたい強さ" });
    paintBefore();
    syncSave();

    const wantField = urgePick("trigger", trigger, { title: "いま何を求めている？", ico: "heart",
      other: editing ? editing.triggerOther || "" : "" });
    body.querySelector(".js-want").append(wantField.sec);

    /* ---- 詳細 ---- */
    const sceneField = urgePick("scene", scene, { title: "場面", ico: "clock",
      other: editing ? editing.sceneOther || "" : "" });
    body.querySelector(".js-scene").append(sceneField.sec);
    const triedField = urgePick("tried", tried, { title: "試したこと", ico: "sprout",
      subs: { parent: "別の飲み物", prefix: UC.drinkPrefix, items: UC.drinks },
      extraOn: (label) => label === "少し待つ" && wasWait && !waitOff,
      onDrop: (label) => { if (label === "少し待つ") waitOff = true; } });
    body.querySelector(".js-tried").append(triedField.sec);

    const memoSec = urgeSec("メモ", "paper", { optional: true });
    body.querySelector(".js-memo").append(memoSec);
    memoSec.querySelector(".urge-sec-body").append(node(html`
      <input class="input js-memo-in" value="${editing ? editing.memo || "" : ""}"
            >`));

    /* 結果の段は、書いたあとの紙にだけ。記録するときには聞きません。 */
    if (editing) {
      const res = urgeResultFields(body, { after, afterTime, outcome, day,
        onAfter: (v) => { after = v; }, onAfterTime: (v) => { afterTime = v; }, onOutcome: (v) => { outcome = v; },
        goDrink: () => save({ then: () => openDrinkSheet(day) }) });
      body.querySelector(".js-after").append(res.afterSec);
      body.querySelector(".js-outcome").append(res.outSec);
    }

    /* ---- 詳細の開け閉め ---- */
    const rest = body.querySelector(".js-rest");
    const more = body.querySelector(".js-more");
    function paintMore() {
      rest.hidden = !open;
      more.setAttribute("aria-expanded", String(open));
      more.classList.toggle("is-open", open);
      more.querySelector(".urge-more-t").textContent = open ? "詳細をとじる" : "詳細";
    }
    more.addEventListener("click", () => { open = !open; paintMore(); KN.motion.fire("select"); });
    paintMore();

    function save(opts) {
      if (before == null) { KN.ui.toast("飲みたい強さを選んでください"); return; }
      /* `time` は渡しません。新規なら addUrge が押した瞬間の時計を控え、
         書き足すだけなら元の時刻（＝飲みたくなった瞬間）が残ります。 */
      const patch = {
        day: editing ? editing.day : day, before, trigger, scene, tried,
        triggerOther: wantField.otherText(), sceneOther: sceneField.otherText(),
        memo: body.querySelector(".js-memo-in").value,
      };
      if (timeTouched && timeIn.value) patch.time = timeIn.value;
      if (editing) Object.assign(patch, { after, afterTime }, waitPatch(editing, outcome, tried, waitOff));
      if (editing) store.updateUrge(editing.id, patch);
      else store.addUrge(patch);
      h.close();
      render();
      KN.motion.fire("save");
      if (opts && opts.then) { opts.then(); return; }
      KN.ui.toast(editing ? "書きました" : "記録しました");
    }
    foot.addEventListener("click", () => save());
  }

  /**
   * 結果の書き方と、旧い「もう少し待つ」の扱い。
   * 結果を選ばなければ "wait" のまま残します（触らない記録は書き換えない）。
   * 結果を選んだら、その「待つ」は試したことの「少し待つ」へ移します。
   */
  function waitPatch(u, outcome, tried, waitOff) {
    const wasWait = u.outcome === "wait" && !waitOff;
    if (outcome) {
      if (wasWait && !tried.some((w) => urgeCat("tried", w) === "少し待つ")) tried.push("少し待つ");
      return { outcome, tried };
    }
    return { outcome: wasWait ? "wait" : null, tried };
  }

  /** しばらく後の強さと結果の二段。書き足しの紙と、詳細の紙で同じものを使います。 */
  function urgeResultFields(body, o) {
    let after = o.after, outcome = o.outcome;
    const afterSec = urgeSec("しばらく後の強さ", "drop", { optional: true });
    const paintAfter = () => urgeScale(afterSec.querySelector(".urge-sec-body"), after, (v) => {
      after = v; o.onAfter(v); paintAfter();
    }, { label: "しばらく後の強さ" });
    paintAfter();
    /* 感じた時刻。なければ空。あとで思い出して書くときも自分で選べる。 */
    const timeRow = node(html`
      <span class="urge-sec-time">
        <input type="hidden" class="input js-after-time" data-when="time" data-clear
               aria-label="しばらく後の時刻" value="${o.afterTime || ""}">
      </span>`);
    afterSec.querySelector(".urge-sec-head").append(timeRow);
    KN.ui.whenFields(timeRow);
    timeRow.querySelector(".js-after-time").addEventListener("change", (e) => {
      o.onAfterTime(e.target.value || null);
    });

    const outSec = urgeSec("結果", "flag", { optional: true });
    const outHost = outSec.querySelector(".urge-sec-body");
    const chipHost = node(html`<div class="diet-chips js-out"></div>`);
    const linkHost = node(html`<div class="js-link"></div>`);
    outHost.append(chipHost, linkHost);
    const paint = () => {
      chipHost.innerHTML = "";
      URGE_OUTCOMES.forEach((x) => {
        const on = outcome === x.id;
        const chip = node(html`<button type="button" class="chip ${on ? "is-on" : ""}"
          aria-pressed="${String(on)}">${x.label}</button>`);
        chip.addEventListener("click", () => {
          outcome = on ? null : x.id; o.onOutcome(outcome);
          paint(); KN.motion.fire("select");
        });
        chipHost.append(chip);
      });
      /* 「飲んだ」のときだけ、飲んだ記録への道。勝手には書きません——量も
         種類もこちらは知らないので、書けば嘘になります。 */
      linkHost.innerHTML = "";
      if (outcome === "drank") {
        const b = node(html`
          <button type="button" class="btn btn-soft btn-block js-go-drink">${icon("drink")}飲んだものも記録する</button>`);
        b.addEventListener("click", o.goDrink);
        linkHost.append(b);
      }
    };
    paint();
    return { afterSec, outSec };
  }

  /** 「あとで記入」の小さな紙。しばらく後の強さと結果だけ。 */
  function openUrgeLater(u) {
    let after = u.after, afterTime = u.afterTime || null, outcome = urgeOutcome(u);
    const body = node(html`
      <div class="urge-form">
        <div class="js-res"></div>
        <button type="button" class="urge-more js-full">
          <span class="urge-more-t">詳細</span>
          <span class="urge-more-c">${icon("chevron")}</span>
        </button>
      </div>
    `);
    const foot = node(html`<button class="btn btn-primary btn-block js-save">保存</button>`);
    const hero = KN.ui.recHero({ ico: "clock", ink: "var(--c-yamabuki-fill)", title: "あとで記入",
      cap: `${U.formatDay(u.day)} ${urgeTime(u)}・飲みたい ${u.before}` });
    const h = KN.ui.sheet({ title: "あとで記入", hero, content: body, footer: foot, guard: true });
    const save = (then) => {
      const tried = u.tried.slice();
      store.updateUrge(u.id, { after, afterTime, ...waitPatch(u, outcome, tried, false) });
      h.close(); render(); KN.motion.fire("save");
      if (then) then(); else KN.ui.toast("書きました");
    };
    const res = urgeResultFields(body, { after, afterTime, outcome,
      onAfter: (v) => { after = v; }, onAfterTime: (v) => { afterTime = v; },
      onOutcome: (v) => { outcome = v; },
      goDrink: () => save(() => openDrinkSheet(u.day)) });
    body.querySelector(".js-res").append(res.afterSec, res.outSec);
    body.querySelector(".js-full").addEventListener("click", () => { h.close(); openUrgeSheet(u.day, u.id); });
    foot.addEventListener("click", () => save());
  }

  /** 行の下に出す一行。読みかえた札を、書かれた順に並べます。 */
  function urgeSummary(u) {
    const words = (field, otherKey) => urgeCats(u, field)
      .map((c) => (c === "その他" && u[otherKey] ? `その他（${u[otherKey]}）` : c)).join("・");
    /* 試したことは、「別の飲み物」に下の候補があれば「飲み物:炭酸水」と言う。 */
    const tried = () => {
      const drinks = (u.tried || []).filter((w) => w.startsWith(UC.drinkPrefix))
        .map((w) => w.slice(UC.drinkPrefix.length));
      return urgeCats(u, "tried")
        .map((c) => (c === "別の飲み物" && drinks.length ? UC.drinkPrefix + drinks.join("・") : c)).join("・");
    };
    const parts = [words("scene", "sceneOther"), words("trigger", "triggerOther"), tried()]
      .filter(Boolean);
    if (urgeOutcome(u)) parts.push(urgeOutcomeLabel(urgeOutcome(u)));
    return parts.join(" ・ ");
  }

  /* 入口。からだの輪のすぐ下——飲酒の輪と同じ一日の、同じ面の話なので。

     結果がまだの一件は、上に「あとで記入」として並べます。**その日の紙だけ**
     ——翌日へは持ち越しません（昨日の分は昨日の紙で書けます）。**急かし
     ません**——警告色を使わず、書けば消えるだけ。書かないままでもかまいません。
     日の紙に出すのは回数だけ：「うち◯回は飲まなかった」は並べた瞬間に
     達成率になります。 */
  function renderUrges(host, card, close) {
    const go = (f) => { if (close) close(); f(); };
    const rows = card.urges || [];
    const today = U.todayKey();
    const canAdd = card.day <= today;
    /* 書き足しが一つでもあれば（あとの強さだけでも）並べません。前の版で
       あとの強さまで書いた一件が、結果が空なだけで残り続けていました。 */
    const isLater = (u) => !urgeOutcome(u) && u.after == null;
    const later = rows.filter(isLater);
    const done = rows.filter((u) => !isLater(u));
    if (!canAdd && !rows.length) return;

    /* 山吹の淡い塗りのボタン（52px）。書いた一件は、その下に一枚のカード（今日の食事と同じ行——
       46px の台に強さ・何を求めたか・時刻。あとで記入の一件が先で、時刻の横に「あとで記入」）。 */
    const sec = node(html`
      <div class="urge-bar">
        ${canAdd ? html`
          <button class="btn btn-block hl-urge-btn js-urge">${icon("clock")}飲みたくなった</button>` : ""}
        ${rows.length ? html`<div class="card urge-rows js-rows"></div>` : ""}
      </div>
    `);

    const add = sec.querySelector(".js-urge");
    if (add) add.addEventListener("click", () => { KN.motion.fire("select"); go(() => openUrgeSheet(card.day)); });

    const row = (u, onTap, isLate) => {
      const what = urgeSummary(u);
      const el = node(html`
        <button class="urge-row ${isLate ? "is-later" : ""}" type="button">
          ${/* 矢は絵なので raw で通します——`html` は補間した値を escape します。 */""}
          <span class="urge-row-lv mono-num">${u.before}${
            KN.util.raw(u.after != null ? `<i>→</i>${KN.util.escapeHtml(u.after)}` : "")}</span>
          <span class="urge-row-main">
            <span class="urge-row-text">${what || urgeTime(u)}</span>
            <span class="urge-row-time mono-num">${[what ? urgeTime(u) : "", isLate ? "あとで記入" : ""].filter(Boolean).join("・")}</span>
          </span>
          <span class="urge-row-go" aria-hidden="true">${icon("chevron")}</span>
        </button>
      `);
      el.addEventListener("click", () => { KN.motion.fire("select"); onTap(); });
      return el;
    };
    const rowsHost = sec.querySelector(".js-rows");
    if (rowsHost) {
      later.forEach((u) => rowsHost.append(row(u, () => go(() => openUrgeLater(u)), true)));
      done.forEach((u) => rowsHost.append(row(u, () => go(() => openUrgeSheet(u.day, u.id)))));
    }

    host.append(sec);
  }

  /* ---------------- からだ ---------------- */

  /* ヘルスケアから来る六種類の欄。札の紙は自分の欄だけ、＋の「今日のからだ」は六つ。直せる場所は減らさない
     （直せない値が生まれる）。今日より前の日も直せる。 */
  const BODY_ROWS = [
    /* 欄の字（8432・6.1・62）は本物の値に見えるので置かない（睡眠だけ形の「--:--」）。 */
    { type: "steps",         label: "歩数",       unit: "歩",   ico: "steps" },
    { type: "activeEnergy",  label: "アクティブ", unit: "kcal", ico: "flame" },
    { type: "restingEnergy", label: "安静時",     unit: "kcal", ico: "bed" },
    { type: "sleep",         label: "睡眠",       unit: "",     ico: "moon" },
    { type: "distance",      label: "歩行距離",   unit: "km",   ico: "route" },
    { type: "heartRate",     label: "心拍数",     unit: "bpm",  ico: "heart" },
  ];

  /** その日のその種目が手で書かれたものか。 */
  const isManual = (day, type) =>
    store.healthOfDay(day, type).some((h) => h.source === "manual");

  /** 一日の目安（純アルコールg）。決めていなければ厚労省の20g。 */
  const alcoholGuide = () => store.get().diet.goal.alcoholG || DR.GUIDE_G;

  /* からだの三つの目標。決めていなければ、届く高さの既定値を使います
     （store.js の goal のコメントを参照）。 */
  const STEPS_DEFAULT = 5000, BURN_DEFAULT = 1600, SLEEP_DEFAULT = 300;
  const stepsGoal = () => store.get().diet.goal.stepsTarget || STEPS_DEFAULT;
  const burnGoal  = () => store.get().diet.goal.burnTarget  || BURN_DEFAULT;
  const sleepGoal = () => store.get().diet.goal.sleepTarget || SLEEP_DEFAULT;

  /* ---- 開いたとき、体重の大きな数が前の記録から数えて変わる ----

     字は書き換えず、`data-show` に途中の数を書いて上に重ねる（textContent はいつも本当の数）。
     長さと曲線は `--m-fill`・`--ease-out`。前の記録が無い・同じ数なら動かない（data-from が無い）。
     四つの札の7日の棒と体重の線は CSS が描く（screens.css の R4）。 */
  const weightRun = new WeakMap();
  function countWeight(root) {
    if (!root.querySelector(".diet-hero-value b[data-from]")) return;
    const M = KN.motion, ease = M.curve("--ease-out"), dur = M.ms("--m-fill");
    const t0 = performance.now();
    const token = {};
    weightRun.set(root, token);
    const frame = (now) => {
      if (weightRun.get(root) !== token) return;
      const x = Math.max(0, Math.min(1, (now - t0) / dur));
      root.querySelectorAll(".diet-hero-value b[data-from]").forEach((b) => {
        if (x >= 1) { delete b.dataset.show; return; }
        const to = parseFloat(b.textContent), a = parseFloat(b.dataset.from);
        if (!isFinite(to) || !isFinite(a)) return;
        const show = kg(a + (to - a) * ease(x));
        if (b.dataset.show !== show) b.dataset.show = show;
      });
      if (x < 1 && root.isConnected) requestAnimationFrame(frame);
    };
    frame(t0);   // 描かれる前に前の数へ
  }
  KN.motion.onArrive((root) => {
    if (root.id !== "screen-diet") return;
    countWeight(root);
  });

  /* ---------------- 四つの札 ----------------

     歩数・総消費・睡眠・飲酒。「今日どうだったか」に答える最小の組（総消費は安静時＋アクティブをこちらで足す。
     歩行距離は記録に持ち続け、札には出さない）。値は 20px 太の丸い字に小さな単位、下に7日ぶんの小さな棒
     （その日は満ちた色・前の六日は薄く。docs/redesign.md 6節）。色は 若竹・柿・藤・山吹。

     - 棒の背は七日と目標の大きいほうに対する割合で、目標の高さに細い点線（「目標まで」は形で残す）。
       飲酒は目安（決めていなければ厚労省の 20g）。棒は scale で描く（7節）。
     - 数の無い日は棒を置かない。飲酒だけは記録の無い過ぎた日を 0g（飲まなかった日は空白ではない）。
     - **今日の夕方（18時）より前と、明日から先の飲酒は「—」**：お酒は夕方より前には出てこないので、昼までの 0g は
       成果ではなく、まだ何も起きていないだけ。夕方の境目はやることの 朝/午後/夜 と同じ。
     - 目安を超えた日の飲酒は赤い字（色だけに頼らず g も出す）。手で書いた値は名前の横に小さな筆。 */
  const METS = [
    { type: "steps",  label: "歩数",   ico: "steps", unit: "歩",   mc: "--c-take" },
    { type: "burned", label: "総消費", ico: "flame", unit: "kcal", mc: "--c-kaki" },
    { type: "sleep",  label: "睡眠",   ico: "moon",  unit: "",     mc: "--c-fuji" },
    { type: "drink",  label: "飲酒",   ico: "drink", unit: "g",    mc: "--c-yamabuki" },
  ];
  const hmm = (min) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, "0")}`;

  function renderBodyStats(host, card) {
    const today = U.todayKey();
    const dt = card.drinkTotals;
    const pending = (d) => !store.drinkTotals(d) && (d > today || (d === today && U.partOfTime(U.nowTime()) !== "night"));
    const days = Array.from({ length: 7 }, (_, i) => U.shiftDay(card.day, i - 6));
    const of = {
      steps: (d) => store.healthValue(d, "steps"),
      burned: (d) => D.burnedOf(d),
      sleep: (d) => store.healthValue(d, "sleep"),
      drink: (d) => (pending(d) ? null : ((store.drinkTotals(d) || {}).alcoholG || 0)),
    };
    const goals = { steps: stepsGoal(), burned: burnGoal(), sleep: sleepGoal(), drink: alcoholGuide() };
    const manual = {
      steps: isManual(card.day, "steps"), sleep: isManual(card.day, "sleep"),
      burned: isManual(card.day, "activeEnergy") || isManual(card.day, "restingEnergy"),
    };
    const html1 = METS.map((m, t) => {
      const vals = days.map(of[m.type]);
      const v = vals[6];
      const top = Math.max(goals[m.type] || 0, ...vals.filter((x) => x != null)) || 1;
      const shown = v == null ? "—"
        : m.type === "sleep" ? hmm(v)
        : m.type === "drink" ? `${dt && dt.estimated ? "約" : ""}${v}` : n0(v);
      const over = m.type === "drink" && v != null && v > goals.drink;
      const bars = vals.map((x, i) => (x == null ? "<i class=\"is-none\"></i>"
        : `<i class="${i === 6 ? "is-now" : ""}" style="--h:${Math.max(0.06, x / top).toFixed(3)};--i:${i}"></i>`)).join("");
      return `<button type="button" class="card hl-met js-cell${m.type === "drink" ? " js-drink" : ""}${v == null ? " is-blank" : ""}"`
        + ` data-type="${m.type}" style="--mc:var(${m.mc});--t:${t}">`
        + `<span class="hl-met-h">${icon(m.ico).value}${m.label}${manual[m.type] ? '<i class="diet-hand" title="手入力">' + icon("edit").value + "</i>" : ""}</span>`
        + `<span class="hl-met-v mono-num${over ? " is-over" : ""}">${KN.util.escapeHtml(shown)}${v != null && m.unit ? `<small>${m.unit}</small>` : ""}</span>`
        + `<span class="hl-bars" aria-hidden="true" style="--g:${Math.min(1, (goals[m.type] || 0) / top).toFixed(3)}">${bars}<b></b></span></button>`;
    }).join("");
    const fresh = freshNoteHtml(card.day, true);
    const sec = node(html`
      <div class="hl-body-in">
        <div class="hl-mets">${KN.util.raw(html1)}</div>
        ${fresh || card.workouts.length ? html`
          <div class="hl-sub">
            ${KN.util.raw(card.workouts.map((w) =>
              `<span class="badge">${KN.util.escapeHtml(w.label || "ワークアウト")} ${Math.round(w.value)}分`
              + `${w.kcal != null ? ` ・ ${Math.round(w.kcal)}kcal` : ""}</span>`).join(""))}
            ${KN.util.raw(fresh)}
          </div>` : ""}
      </div>
    `);
    sec.querySelectorAll(".js-cell").forEach((c) => {
      c.addEventListener("click", () => {
        if (c.dataset.type === "drink") { openDrinkSheet(card.day); return; }
        openBodySheet(card.day, c.dataset.type);   // 歩数・総消費・睡眠それぞれの紙
      });
    });
    const f = sec.querySelector(".js-fresh");
    if (f) f.addEventListener("click", askForFresh);
    host.append(sec);
  }

  /* ---- この数字は何時時点か ----
     その日の記録の取り込み時刻（`store.healthSeenAt`。`diet.sync.lastAt` は昨日を開いても今朝を出す）。
     言うのは今日だけ（過ぎた日はもう新しくならない）。 */

  const BODY_TYPES = ["steps", "distance", "activeEnergy", "restingEnergy", "sleep"];

  function freshNoteHtml(day, onlyMissing) {
    if (day !== U.todayKey()) return "";
    const at = store.healthSeenAt(day, BODY_TYPES);
    /* タイルの下に行を足すと隙間になるので、届いているあいだ（「何時時点」）は出さない。 */
    if (onlyMissing && at) return "";
    const here = KN.healthRelay.configured();
    /* 中継所を設定していない人に「まだ届いていません」とは言いません
       ——届く先がそもそも無いので、直しようのないことを言うことになります。
       貼り付けやファイルから入った記録があれば、その時刻は出します。 */
    if (!at && !here) return "";
    let label;
    if (at) {
      const d = new Date(at);
      label = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")} 時点`;
    } else {
      label = store.get().diet.sync.lockedAt ? "まだ読めていません" : "まだ届いていません";
    }
    if (!here) {
      return `<span class="section-note">${KN.util.escapeHtml(label)}</span>`;
    }
    const name = KN.healthRelay.shortcutName();
    return `<button type="button" class="section-note js-fresh"
      aria-label="${KN.util.escapeHtml(label + "。押すと" + (name ? "ショートカットを走らせて" : "") + "取りに行きます")}"
      >${KN.util.escapeHtml(label)}</button>`;
  }

  /* 押されたとき。

     ショートカットの名前を設定してあれば、**その場で走らせます**。これが
     いちばん確かな道です——指が触れているということは iPhone のロックが
     解けているということで、そのときの HealthKit は読めるからです（無人の
     オートメーションが空振りするのは、ロック中に鳴るときだけ）。戻ってきた
     ぶんは見張りが拾います（2分間は5秒おき）。

     名前が無ければ、中継所を覗くところまで。 */
  function askForFresh() {
    const name = KN.healthRelay.shortcutName();
    if (name) {
      if (KN.healthRelay.runShortcut(name)) return;
      KN.ui.toast("ショートカットを開けませんでした");
    }
    KN.healthRelay.pullNow({ force: true }).then((res) => {
      if (res && res.ok && (res.added || res.updated)) {
        KN.ui.toast("中継所：" + KN.healthSync.describe(res));
        return;
      }
      if (res && res.locked) { KN.ui.toast(res.error); return; }
      // Siri から買うものが届いたときは、そちらの知らせを上書きしない。
      if (res && res.inbox) return;
      if (res && res.empty) {
        KN.ui.toast("中継所に新しいデータはありません");
        return;
      }
      KN.ui.toast((res && res.error) || "取りに行けませんでした");
    });
  }

  /* ---------------- お酒 ----------------

     書いてもらうのは一行だけです。「ビール350mlを2本」。
     種類を選び、量を選び、本数を選び……を毎晩やらせると、三日でやめます。

     ただし **読んだものを黙って保存はしません**。読み違えはあるし、
     度数を書かなければ推した値です。打つそばから読み下しを出して、
     入る中身を見てから押してもらいます。確認の画面を別に挟むのではなく、
     同じ画面に出す——押す回数は増やさずに、見えるようにするだけ。 */

  /* 書く前に「よく飲むもの」の札を置きます（drinks.js の
     favorites）。押せば一本、同じ札をもう一度押すか ＋ で二本。毎晩同じものを
     飲むなら、キーボードは一度も出ません。書く欄は、札に無いもののために残します。
     直すときは一件の話なので、札は出さず書く欄だけにします。 */

  /** 札と自由入力をひと続きに。同じ言葉が二度出ないようにします。 */
  function moodOf(d) {
    const tags = (d.moodTags || []).filter(Boolean);
    const text = String(d.mood || "").trim();
    const all = text && !tags.includes(text) ? tags.concat(text) : tags;
    return all.join("・");
  }

  function openDrinkSheet(day0, editId) {
    const day = day0 || U.todayKey();
    const editing = editId ? store.drinksOfDay(day).find((d) => d.id === editId) : null;

    const body = node(html`
      <div class="stack diet-form">
        ${/* RS 2回目：何（札・ほかのお酒）→ いつ（時刻の札）→ 詳細（気分）。日は頭の小さな字。 */""}
        ${editing ? "" : html`
          <div class="field">
            <span class="field-label">よく飲むもの</span>
            <div class="drink-fav js-fav"></div>
          </div>
          <div class="drink-picks js-picks"></div>`}
        ${editing ? html`<div class="drink-pick js-step" hidden>
            <span class="drink-pick-name">本数</span>
            <div class="stepper">
              <button type="button" class="stepper-btn js-minus" aria-label="一つ減らす">${icon("minus")}</button>
              <span class="stepper-value mono-num js-n"></span>
              <button type="button" class="stepper-btn js-plus" aria-label="一つ増やす">${icon("plus")}</button>
            </div>
          </div>` : ""}
        <label class="field">
          ${editing ? html`<span class="field-label">飲んだもの</span>` : ""}
          <input class="input js-q" placeholder="${editing ? "" : "ほかのお酒"}" aria-label="飲んだもの"
                 autocomplete="off" autocapitalize="off" spellcheck="false"
                 value="${editing ? editing.raw || DR.describeItem(editing) : ""}">
        </label>
        <div class="js-read"></div>

        ${/* 飲むたびに書き足すものなので、時刻を持たせます。あとで
              「いつ飲みはじめたか」「何時間かけたか」を見るために。
              既定はいま——たいてい、飲んだそのときに書くので。 */""}
        <div class="rec-when">
          <label class="rec-when-i">${icon("clock")}<input class="input js-time" type="hidden" data-when="time" data-clear aria-label="時刻"
                 value="${editing ? (editing.time || "") : U.nowTime()}"></label>
        </div>
        <button type="button" class="urge-more js-more" aria-expanded="false">
          <span class="urge-more-t"></span><span class="urge-more-c">${icon("chevron")}</span>
        </button>
        <div class="stack js-rest" hidden>
          <label class="field">
            <span class="field-label">そのときの気分</span>
            <input class="input js-mood"
                   autocomplete="off" autocapitalize="off" spellcheck="false"
                   value="${editing ? editing.mood || "" : ""}">
          </label>
          <div class="diet-chips js-moodtags"></div>
        </div>

        <div class="js-list"></div>
        <div class="js-urges"></div>
      </div>
    `);
    /* 飲みたくなったは、お酒の紙の中に（画面には置かない＝隙間のもと）。 */
    if (!editing) renderUrges(body.querySelector(".js-urges"), { day, urges: store.urgesOfDay(day) }, () => h.close());

    const foot = node(html`
      <div class="btn-row">
        <button class="btn btn-primary js-save grow">${editing ? "保存" : "追加"}</button>
      </div>
    `);
    KN.ui.whenFields(body);
    /* 背いっぱいの丸角カード（日記の書く紙と同じ .is-card）。高さが決まっているので、
       札を押して行が増えても札が上へ逃げない（中身ぶんの紙だと上へ伸び、続けて押すと下の札に当たる）。 */
    const hero = KN.ui.recHero({ ico: "drink", ink: "var(--c-yamabuki-fill)", title: editing ? "お酒を直す" : "お酒を記録" });
    const h = KN.ui.sheet({ title: editing ? "お酒を直す" : "お酒を記録", hero, cls: "is-card", content: body, footer: foot, guard: true,
      menu: editing ? KN.ui.delMenu(() => store.removeDrink(editing.id), { sheet: () => h, after: render }) : null });
    const paintCap = () => {
      const t = body.querySelector(".js-time").value ? body.querySelector(".js-time + .when-btn").textContent : "";
      hero.querySelector(".js-hero-cap").textContent = U.formatDay(day) + (t ? ` ${t}` : "");
    };
    body.addEventListener("change", paintCap);
    paintCap();
    let open = !!(editing && (editing.mood || (editing.moodTags || []).length));
    const restEl = body.querySelector(".js-rest"), moreEl = body.querySelector(".js-more");
    const paintMore = () => {
      restEl.hidden = !open;
      moreEl.setAttribute("aria-expanded", String(open));
      moreEl.classList.toggle("is-open", open);
      moreEl.querySelector(".urge-more-t").textContent = open ? "詳細をとじる" : "詳細";
    };
    moreEl.addEventListener("click", () => { open = !open; paintMore(); KN.motion.fire("select"); });
    paintMore();

    const q = body.querySelector(".js-q");
    const readBox = body.querySelector(".js-read");
    let items = [];
    let typed = [];
    let tags = editing ? (editing.moodTags || []).slice() : [];

    /* ---- よく飲むもの ----
       並びは紙を開いたときに一度だけ決めます（押す先が逃げないように）。
       picks は札の key → 本数。0 になったら行ごと消えます。 */
    const favs = editing ? [] : DR.favorites(store.get().diet.drinks);
    const picks = new Map();
    function bump(key, by) {
      const n = Math.max(0, (picks.get(key) || 0) + by);
      if (n) picks.set(key, n); else picks.delete(key);
      KN.motion.fire("select");
      paintFav();
      paint();
    }
    function paintFav() {
      const host = body.querySelector(".js-fav");
      if (!host) return;
      host.innerHTML = "";
      favs.forEach((t) => {
        const on = picks.has(t.key);
        const chip = node(html`<button type="button" class="chip ${on ? "is-on" : ""}"
          aria-pressed="${String(on)}" aria-label="${t.detail}">
          <span class="drink-fav-ico">${KN.util.raw(KN.productIcons.byKey(t.icon) || "")}</span>
          <span class="drink-fav-name">${t.label.split(" ")[0]}</span> ${
            t.label.includes(" ") ? html`<small class="drink-fav-sub">${t.label.split(" ").slice(1).join(" ")}</small>` : ""}</button>`);
        chip.addEventListener("click", () => bump(t.key, 1));
        host.append(chip);
      });
      const list = body.querySelector(".js-picks");
      list.innerHTML = "";
      favs.filter((t) => picks.has(t.key)).forEach((t) => {
        const n = picks.get(t.key);
        const row = node(html`
          <div class="drink-pick">
            <span class="drink-pick-name">${t.detail}</span>
            <div class="stepper">
              <button type="button" class="stepper-btn js-minus" aria-label="${t.detail}を一つ減らす">${icon("minus")}</button>
              <span class="stepper-value mono-num">${String(n)}<small>${t.unit}</small></span>
              <button type="button" class="stepper-btn js-plus" aria-label="${t.detail}を一つ増やす">${icon("plus")}</button>
            </div>
          </div>`);
        row.querySelector(".js-minus").addEventListener("click", () => bump(t.key, -1));
        row.querySelector(".js-plus").addEventListener("click", () => bump(t.key, 1));
        list.append(row);
      });
    }

    /* 直す紙の本数（−／＋）。一種類のときだけ。字の欄を書き換えて読み直す——合計・保存は字から決まるので。 */
    const stepEl = body.querySelector(".js-step");
    function paintStep() {
      if (!stepEl) return;
      const one = items.length === 1 ? items[0] : null;
      stepEl.hidden = !one;
      if (one) stepEl.querySelector(".js-n").innerHTML = `${KN.util.escapeHtml(String(Math.round(one.count * 10) / 10))}<small>${KN.util.escapeHtml(one.unit)}</small>`;
    }
    if (stepEl) {
      const bumpN = (by) => {
        const b = items[0];
        if (!b) return;
        const n = Math.max(0.5, Math.round((b.count + by) * 10) / 10);
        const it = DR.fromFavorite({ kind: b.kind, kindLabel: b.kindLabel, name: b.name, ml: b.ml || (b.volumeMl / (b.count || 1)),
          abv: b.abv, unit: b.unit, estimated: false }, n);
        q.value = it.raw;
        KN.motion.fire("select");
        paint();
      };
      stepEl.querySelector(".js-minus").addEventListener("click", () => bumpN(-1));
      stepEl.querySelector(".js-plus").addEventListener("click", () => bumpN(1));
    }

    function paint() {
      const res = DR.parse(q.value);
      typed = res.items;
      const picked = favs.filter((t) => picks.has(t.key)).map((t) => DR.fromFavorite(t, picks.get(t.key)));
      items = picked.concat(typed);
      paintStep();
      readBox.innerHTML = "";
      if (!q.value.trim() && !picked.length) return;

      if (q.value.trim() && !typed.length) {
        /* ノンアルは量があっても数えない（drinks.js の NA）。読めなかったのではないので、警告にしない。 */
        readBox.append(DR.nonAlc && DR.nonAlc(q.value)
          ? node(html`<p class="diet-note">ノンアルは数えません</p>`)
          : node(html`<p class="diet-note is-warn">読めませんでした（例：ビール350ml 2本）</p>`));
        if (!picked.length) return;
      }
      const t = DR.totals(items);
      readBox.append(node(html`
        <div class="diet-read">
          ${KN.util.raw(items.map((it) => `
            <div class="diet-drink-row">
              <b>${KN.util.escapeHtml(DR.describeItem(it))}</b>
              <span>${KN.util.escapeHtml(it.abv)}%${it.estimated ? "（推定）" : ""}</span>
              <span class="mono-num">純アルコール ${it.estimated ? "約" : ""}${KN.util.escapeHtml(it.alcoholG)}g</span>
              <span class="mono-num">${it.estimated ? "約" : ""}${it.kcal.toLocaleString()}kcal</span>
            </div>`).join(""))}
          ${items.length > 1 ? KN.util.raw(`
            <div class="diet-drink-row is-sum">
              <b>合計 ${items.length}種類</b>
              <span class="mono-num">${t.volumeMl.toLocaleString()}ml</span>
              <span class="mono-num">純アルコール ${t.estimated ? "約" : ""}${t.alcoholG}g</span>
              <span class="mono-num">${t.estimated ? "約" : ""}${t.kcal.toLocaleString()}kcal</span>
            </div>`) : ""}
        </div>
      `));
    }

    q.addEventListener("input", paint);
    paintFav();
    paint();

    /* ---- 気分の札 ----

       用意された選択肢はありません。**これまでに自分が書いた言葉**が並びます。
       はじめて書く人には何も出ず、二度目からは自分の言葉が押せるようになります。
       ここに一般的な五つを並べてしまうと、その五つの中から選ぶことになって、
       自分の飲み方が他人の言葉で記録されます。 */
    function paintMoodTags() {
      const host = body.querySelector(".js-moodtags");
      const seen = DR.moodSuggestions(store.get().diet.drinks, 5);
      const words = [...new Set(seen.map((x) => x.word).concat(tags))];
      host.innerHTML = "";
      /* はじめての人には何も出さない（画面に説明文を書かない）。 */
      if (!words.length) return;
      words.forEach((w) => {
        const on = tags.includes(w);
        const chip = node(html`<button type="button" class="chip ${on ? "is-on" : ""}"
          aria-pressed="${String(on)}">${w}</button>`);
        chip.addEventListener("click", () => {
          const i = tags.indexOf(w);
          if (i >= 0) tags.splice(i, 1); else tags.push(w);
          paintMoodTags();
          KN.motion.fire("select");
        });
        host.append(chip);
      });
    }
    paintMoodTags();

    /* その日のぶんの一覧。ここから直せます。 */
    function paintList() {
      const list = body.querySelector(".js-list");
      list.innerHTML = "";
      const mine = store.drinksOfDay(day).filter((d) => !editing || d.id !== editing.id);
      if (!mine.length) return;
      list.append(node(html`<div class="section-title">この日の記録</div>`));
      const rows = node(html`<div class="rows"></div>`);
      mine.forEach((d) => {
        const row = node(html`
          <button class="row">
            <span class="row-main">
              <span class="row-title">${d.time ? d.time + "　" : ""}${DR.describeItem(d)}</span>
              <span class="row-sub">${d.estimated ? "約" : ""}${KN.util.escapeHtml(d.alcoholG)}g ・ ${d.estimated ? "約" : ""}${d.kcal.toLocaleString()}kcal${
                moodOf(d) ? "　" + moodOf(d) : ""}</span>
            </span>
            <span class="row-chevron">${icon("edit")}</span>
          </button>
        `);
        row.addEventListener("click", () => { h.close(); openDrinkSheet(day, d.id); });
        rows.append(row);
      });
      list.append(rows);
    }
    paintList();

    foot.querySelector(".js-save").addEventListener("click", () => {
      if (!items.length) { KN.ui.toast("読めませんでした。書き方を変えてみてください"); return; }
      const time = body.querySelector(".js-time").value || null;
      const mood = body.querySelector(".js-mood").value.trim();
      const extra = { day, raw: q.value.trim(), time, mood, moodTags: tags };
      /* raw は直す紙が読み直す文。一行に何種類もあれば、それぞれ自分のぶん（一行まるごとを持つと、
         片方を直す紙が全部を読んで、保存で足し直す）。札から入れたものも自分の raw。 */
      const rawOf = (it) => (typed.includes(it) && typed.length === 1 ? extra.raw : it.raw);
      if (editing) {
        // 直すときは一つぶん。二つに増えたなら、残りは足します。
        store.updateDrink(editing.id, { ...items[0], ...extra, raw: rawOf(items[0]) });
        items.slice(1).forEach((it) => store.addDrink({ ...it, ...extra, raw: rawOf(it) }));
      } else {
        items.forEach((it) => store.addDrink({ ...it, ...extra, raw: rawOf(it) }));
      }
      h.close();
      render();
      const t = DR.totals(items);
      KN.ui.toast(`お酒：${items.map((i) => DR.describeItem(i)).join("・")}（純アルコール ${t.estimated ? "約" : ""}${t.alcoholG}g）`);
      KN.motion.fire("save");
    });
  }

  /* ---------------- からだの記録を直す ----------------

     一枚で、見る・直す・消す・別の日へ移る、を全部やります。別々の画面に
     割ると「昨日の歩数を直したい」がどこにあるのか分からなくなるので。 */
  /* ---- 歩数・総消費・睡眠の紙（docs/health.md）。上に届いた中身、直す欄は畳む。＋の「今日のからだ」は六つの欄 ---- */
  const BODY_KINDS = {
    steps:  { title: "歩数",   ico: "steps", ink: "var(--c-m-steps)", rows: ["steps", "distance"] },
    burned: { title: "総消費", ico: "flame", ink: "var(--c-m-burn)",  rows: ["activeEnergy", "restingEnergy", "heartRate"] },
    sleep:  { title: "睡眠",   ico: "moon",  ink: "var(--c-m-sleep)", rows: ["sleep"] },
  };
  const SLEEP_LANES = [["awake", "覚醒"], ["rem", "レム"], ["core", "コア"], ["deep", "深い"]];

  /** 紙の上の中身（何も無い日は ""）。 */
  function bodySumHtml(kind, day) {
    const esc = KN.util.escapeHtml, v = (t) => store.healthValue(day, t);
    const at = day === U.todayKey() && store.healthSeenAt(day, BODY_KINDS[kind].rows), d = at && new Date(at);
    const val = (x, unit) => `<b class="mono-num">${esc(x)}${unit ? `<small>${unit}</small>` : ""}</b>`;
    const big = (x, unit, sub) => `<div class="bd-big">${val(x, unit)}${d ? `<span class="bd-at">${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")} 時点</span>` : ""}</div>`
      + (sub ? `<div class="bd-sub mono-num">${sub}</div>` : "");
    const kv = (label, x, unit) => `<div class="bd-kv"><span>${label}</span>${val(x, unit)}</div>`;
    const lane = (k, label, track, x) => `<div class="bd-lane" data-k="${k}"><span>${label}</span><span class="bd-track">${track}</span>${val(x)}</div>`;
    const bar = (a, w) => `<i style="--a:${a.toFixed(4)};--w:${w.toFixed(4)}"></i>`;
    if (kind === "steps") {
      const s = v("steps"), km = v("distance");
      return (s != null ? big(n0(s), "歩") : "") + (km != null ? kv("歩行距離", (Math.round(km * 10) / 10).toFixed(1), "km") : "");
    }
    if (kind === "burned") {
      const a = v("activeEnergy"), r = v("restingEnergy"), hr = v("heartRate"), tot = D.burnedOf(day), sum = (a || 0) + (r || 0);
      const wk = store.healthOfDay(day, "workout").reduce((n, w) => n + (w.kcal > 0 ? w.kcal : 0), 0);
      const parts = [["resting", "安静時", r], ["active", "アクティブ", a]].filter((p) => p[2] != null);
      return (tot != null ? big(n0(tot), "kcal") : "")
        + (parts.length ? `<div class="bd-lanes">${parts.map(([k, label, x]) => lane(k, label, bar(0, sum > 0 ? x / sum : 0), n0(x))).join("")}</div>` : "")
        + (wk > 0 && (a != null || r != null) ? kv("ワークアウト", n0(wk), "kcal") : "") + (hr != null ? kv("心拍数", n0(hr), "bpm") : "");
    }
    const log = store.dayLog(day), st = log && log.sleepStages, min = v("sleep");
    const asleep = min != null ? min : (st && st.asleepMin > 0 ? st.asleepMin : null);
    if (asleep == null) return "";
    const span = st && st.bedTime && st.wakeTime ? `${esc(st.bedTime)} – ${esc(st.wakeTime)}` : "";
    const sub = [span, st && st.inBedMin > 0 ? `ベッド ${hmm(st.inBedMin)}` : ""].filter(Boolean).join("　");
    if (!st || !SLEEP_LANES.some(([k]) => st[k] > 0)) return big(hmm(asleep), "", sub);
    const flow = KN.sleepStages.flowRuns(st.flow), top = Math.max(...SLEEP_LANES.map(([k]) => st[k] || 0));
    return big(hmm(asleep), "", sub) + `<div class="bd-lanes${flow ? " is-flow" : ""}">`
      + SLEEP_LANES.map(([k, label]) => lane(k, label, flow ? flow.runs.filter((x) => x.stage === k)
        .map((x) => bar(x.from / flow.total, x.len / flow.total)).join("") : bar(0, (st[k] || 0) / top), hmm(st[k] || 0))).join("")
      + (flow && span ? `<div class="bd-axis mono-num"><span>${span.replace(" – ", "</span><span>")}</span></div>` : "") + "</div>";
  }

  function openBodySheet(day0, kind) {
    let day = day0 || U.todayKey();
    const K = BODY_KINDS[kind] || null;
    let editOpen = null;   // null：日ごとに（値の無い日は開く）

    const body = node(html`<div class="stack"><div class="js-inner"></div></div>`);
    /* 頭の絵の台はほかの記録の紙（体重・食事・お酒）と同じ形。 */
    const hero = KN.ui.recHero({ ico: K ? K.ico : "steps", ink: K ? K.ink : "var(--c-m-steps)", title: K ? K.title : "からだの記録" });
    const h = KN.ui.sheet({ title: K ? K.title : "からだの記録", hero, content: body });

    function paint() {
      const inner = body.querySelector(".js-inner");
      inner.innerHTML = "";
      const workouts = store.healthOfDay(day, "workout");
      const isToday = day === U.todayKey();
      const rows = K ? BODY_ROWS.filter((r) => K.rows.includes(r.type)) : BODY_ROWS;
      const sum = K ? bodySumHtml(kind, day) : "";
      const fold = !!(K && sum);
      const open = !fold || (editOpen == null ? false : editOpen);
      const showWork = !K || kind === "steps";

      const el = node(html`
        <div class="stack">
          <div class="diet-daynav">
            <button class="icon-btn js-prev" aria-label="前の日">${icon("chevron", "flip-x")}</button>
            <b>${U.formatDay(day)}</b>
            <button class="icon-btn js-next" aria-label="次の日" ${isToday ? "disabled" : ""}>${icon("chevron")}</button>
            ${isToday ? "" : html`<button class="btn btn-soft btn-sm js-today">今日へ</button>`}
          </div>

          ${sum ? html`<div class="bd-sum" data-kind="${kind}" style="--mc:${K.ink}">${KN.util.raw(sum)}</div>` : ""}

          ${showWork && K ? KN.util.raw(workHtml()) : ""}

          ${fold ? html`
            <button type="button" class="urge-more js-more${open ? " is-open" : ""}" aria-expanded="${String(open)}">
              <span class="urge-more-t">${open ? "とじる" : "手で直す"}</span>
              <span class="urge-more-c">${icon("chevron")}</span>
            </button>` : ""}
          <div class="stack js-edit" ${open ? "" : "hidden"}>
          <div class="diet-edit">
            ${KN.util.raw(rows.map((r) => {
              const v = store.healthValue(day, r.type);
              const mine = isManual(day, r.type);
              const shown = v == null ? ""
                : r.type === "sleep" ? `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, "0")}`
                : String(v);
              return `
                <label class="diet-edit-row">
                  <span class="diet-edit-name">${r.label}</span>
                  <input class="input js-v" data-type="${r.type}" inputmode="${r.type === "sleep" ? "text" : "decimal"}"
                         value="${KN.util.escapeHtml(shown)}" ${r.type === "sleep" ? 'placeholder="--:--"' : ""}>
                  <span class="diet-edit-unit">${r.unit}</span>
                  <span class="diet-edit-src">${v == null ? ""
                    : mine ? "手入力" : "ヘルスケア"}</span>
                </label>`;
            }).join(""))}
          </div>

          ${showWork && !K ? KN.util.raw(workHtml()) : ""}

          <button class="btn btn-primary btn-block js-save">保存</button>
          </div>
        </div>
      `);
      inner.append(el);

      // 組み直さずに開け閉め（打ちかけを消さない）
      const more = el.querySelector(".js-more");
      const edit = el.querySelector(".js-edit");
      if (more) more.addEventListener("click", () => {
        editOpen = edit.hidden;
        edit.hidden = !editOpen;
        more.classList.toggle("is-open", editOpen);
        more.setAttribute("aria-expanded", String(editOpen));
        more.querySelector(".urge-more-t").textContent = editOpen ? "とじる" : "手で直す";
        KN.motion.fire("select");
        const first = editOpen && edit.querySelector(".js-v");
        if (first) KN.ui.focusNow(first);
      });

      el.querySelector(".js-prev").addEventListener("click", () => { day = U.shiftDay(day, -1); paint(); });
      const next = el.querySelector(".js-next");
      if (!isToday) next.addEventListener("click", () => { day = U.shiftDay(day, 1); paint(); });
      const todayBtn = el.querySelector(".js-today");
      if (todayBtn) todayBtn.addEventListener("click", () => { day = U.todayKey(); paint(); });

      el.querySelectorAll(".js-wdel").forEach((b) => b.addEventListener("click", () => {
        const undo = store.removeHealth(b.dataset.id);
        store.keepGone(undo);
        paint();
        render();
        KN.ui.toast("消しました", { action: { label: "元に戻す", onClick: () => { undo(); paint(); render(); } } });
      }));
      const wadd = el.querySelector(".js-wadd");
      if (wadd) wadd.addEventListener("click", () => addWorkout(day, paint));

      el.querySelector(".js-save").addEventListener("click", () => {
        let changed = 0;
        el.querySelectorAll(".js-v").forEach((inp) => {
          const type = inp.dataset.type;
          const raw = inp.value.normalize("NFKC").trim();   // 全角の数も（点検27）
          const before = store.healthValue(day, type);
          if (!raw) {
            if (before != null) { store.clearHealth(day, type); changed++; }
            return;
          }
          const v = type === "sleep" ? KN.healthSync.toMinutes(raw)
            : type === "distance" ? KN.healthSync.toKm(raw)
            : parseFloat(raw.replace(/[^\d.]/g, ""));
          if (v == null || !Number.isFinite(v)) return;
          if (before != null && Math.abs(before - v) < 0.0001) return;
          store.setHealth(day, type, v, { unit: KN.healthSync.UNITS[type] || "" });
          changed++;
        });
        h.close();
        render();
        KN.ui.toast(changed ? `${changed}件を直しました` : "変わりはありません");
      });

      // 何も届いていない日だけ欄へ（中身のある日に鍵盤を出すと隠れる）
      if (focusNext && K && !fold) {
        const target = el.querySelector(".js-v");
        if (target) KN.ui.focusNow(target);
      }
      focusNext = false;

      function workHtml() {
        const e = KN.util.escapeHtml;
        return `<div class="section-title">ワークアウト</div>` + (workouts.length ? `<div class="rows">${workouts.map((w) => `<div class="row">`
          + `<span class="row-main"><span class="row-title">${e(w.label || "ワークアウト")}</span><span class="row-sub">${Math.round(w.value)}分`
          + `${w.kcal != null ? ` ・ ${Math.round(w.kcal)}kcal` : ""}${w.time ? ` ・ ${e(w.time)}` : ""}</span></span>`
          + `<button class="icon-btn js-wdel" data-id="${e(w.id)}" aria-label="消す">${icon("trash").value}</button></div>`).join("")}</div>` : "")
          + `<button class="btn btn-soft btn-sm js-wadd">${icon("plus").value}ワークアウトを記録</button>`;
      }
    }

    let focusNext = true;
    paint();
  }

  function addWorkout(day, after) {
    const b = node(html`
      <div class="stack">
        <label class="field"><span class="field-label">種目</span>
          <input class="input js-n" placeholder="例：ウォーキング"></label>
        <div class="field-row">
          <label class="field grow"><span class="field-label">時間（分）</span>
            <input class="input js-m" inputmode="numeric" placeholder="42"></label>
          <label class="field grow"><span class="field-label">kcal</span>
            <input class="input js-k" inputmode="numeric" placeholder="任意"></label>
          <label class="field grow"><span class="field-label">時刻</span>
            <input type="hidden" data-when="time" data-clear class="input js-t2" value="${U.nowTime()}"></label>
        </div>
      </div>
    `);
    const f = node(html`<button class="btn btn-primary btn-block">追加</button>`);
    KN.ui.whenFields(b);
    const hh = KN.ui.sheet({ title: "ワークアウトを記録", content: b, footer: f, guard: true });
    f.addEventListener("click", () => {
      const numIn = (sel) => parseFloat(String(b.querySelector(sel).value).normalize("NFKC").replace(/[^\d.]/g, ""));   // 全角の数も
      const min = numIn(".js-m");
      if (!(min > 0)) { KN.ui.toast("時間を入れてください"); return; }
      const kcal = numIn(".js-k");
      const time = b.querySelector(".js-t2").value || null;
      store.putHealth({
        type: "workout", day, time, value: min, unit: "分",
        label: b.querySelector(".js-n").value.trim() || "ワークアウト",
        kcal: Number.isFinite(kcal) ? kcal : null,
        source: "manual",
        externalId: `manual:${day}:${time || "?"}:${min}`,
      });
      hh.close();
      after();
      render();
      KN.ui.toast("記録しました");
    });
  }

  /* ---------------- 食事 ---------------- */

  /* ---------------- 今日の食事 ----------------

     小見出し（明朝）の右に「AI推計」（詳しい紙）。下に四つの枠のカード（行 60px：枠の色の台・名前・書いたもの・
     kcal／＋）。押すとその場で書く欄になる（editSlotInline）。AI推計のひと言と、押すだけで済む
     「プロンプトをコピー」「貼り付け」はカードの底に。総消費に対する割合は上の食事のカードの帯が持つ。 */
  function renderMeals(host, card, opts) {
    const peek = !!(opts && opts.peek);
    const ai = store.dayMemo(card.day);          // AIの推計を入れておく一件
    const st = D.slotTotals(card.day);
    const foods = store.mealsOfDay(card.day)
      .reduce((a, m) => a.concat(m.items.filter((i) => i.from === "ai")), []);

    const sec = node(html`
      <div class="hl-meals-in">
        <div class="card hl-list">
          <div class="diet-slots js-slots"></div>
          <div class="diet-memo ${ai && ai.ai ? "" : "is-blank"}">
            ${/* AIの評価の文も、この枠の中に。お酒を足した合計・PFC
                  の数は出さない（細かい数と根拠はAIの返事の原文に残っている）。 */""}
            ${ai && ai.ai ? html`
              <span class="diet-memo-body">${(ai.ai.kcal == null ? "—" : ai.ai.kcal.toLocaleString())}kcal ・ 食品 ${foods.length}件${ai.ai.at ? `（${U.formatStamp(ai.ai.at)}）` : ""}${ai.ai.cost ? ` ・ ${costLabel(ai.ai.cost)}` : ""}</span>` : ""}
            <div class="diet-ai-btns">
              <button type="button" class="btn btn-sm js-ai-prompt">${icon("copy")}プロンプトをコピー</button>
              <button type="button" class="btn btn-sm js-ai-paste">${icon("download")}貼り付け</button>
            </div>
          </div>
        </div>
      </div>
    `);

    buildSlotBoxes(sec.querySelector(".js-slots"), card.day, st, { peek });

    sec.querySelector(".js-ai-prompt").addEventListener("click", () => copyAiPrompt(card.day));
    sec.querySelector(".js-ai-paste").addEventListener("click", () => pasteAiResult(card.day));
    host.append(sec);
    // 高さは、置いてからでないと測れません（幅が決まっていないので）。
    sec.querySelectorAll(".js-slot-memo").forEach(grow);
  }

  /* ---------------- 朝・昼・夜・間食の四枠 ----------------

     四つとも最初から出しておいて、開いた場所にそのまま書きます。
     時刻は聞きません——あとから使うのは「いつ食べたか」ではなく
     「どの食事だったか」だけなので、聞くと入力が一つ増えるだけです。

     打った先から保存します。「保存」を押さずに閉じても残ります
     （押し忘れで消えるほうが、間違って残るよりずっと痛い）。 */

  /* 空の枠に置くのは、例ではなくハイフンだけです。例を書いておくと、
     「この形で書かないといけない」と読まれます（書き方は自由です）。 */
  const SLOT_PLACEHOLDER = "-";

  /** 打った量に合わせて、枠の高さを伸ばします。 */
  /* 枠の高さを、中身のぶんに合わせます。

     **紙に置かれるまでは測れない。** どこにも置かれていない枠の scrollHeight は 0 で、
     そのまま下限の38px（一行ぶん）に落ち着く。食事の枠は組み立てたあとで画面へ差し込まれるので、
     その場で測ると必ず一行になり、保存した二行目から先が開くたびに隠れる。

     測れないうちは、一枚あとの絵で測り直します。それでも置かれていない
     なら、その枠は捨てられたということなので、あきらめます。 */
  function grow(ta, retry) {
    if (U.fitFields) return;   // CSS が伸ばす（KN.util.fitFields）
    if (!ta.isConnected || !ta.scrollHeight) {
      if (retry) return;
      requestAnimationFrame(() => grow(ta, true));
      return;
    }
    ta.style.height = "auto";
    ta.style.height = `${Math.max(ta.scrollHeight, 38)}px`;
  }

  /** 書きかけを、画面を組み直す前に落とします（render の頭で呼びます）。 */
  let flushSlots = () => {};
  /** 食事の四枠を保存しているあいだ（この間は組み直しません）。 */
  let saving = false;
  /* 食事の枠をその場で書いているあいだに外から来た組み直し（記録の書き込み・中継所・同期・30秒の時計）は
     預かり、書き終えたときに組む。組むと打っている欄ごと消え、iPhone ではキーボードが出たまま一字も
     入らなくなる。中から呼ぶ render()（払う・暦・今日へ）はすぐ組む。tests/done-time.js。 */
  let heldRender = false;
  function renderOutside() {
    if (editing && editing.holds()) { heldRender = true; return; }
    render();
  }

  /** 見るだけの一行。Daily Log と同じで、書いてあることをそのまま紙に
      置きます——タップすると、その枠がその場で書く欄になります
      （editSlotInline）。カルーセルの前日・翌日（peek）は押せません。 */
  function slotViewRow(day, sl, text, kcal, tappable) {
    /* 行（60px）：枠の色を敷いた 46px の台に絵・名前（16px 太）・書いたもの・右に kcal。まだ書いていない枠は
       名前だけで、右に＋の丸（「—」や「まだ」を並べない）。書いたものは折り返して全部見せる（Daily Log と同じ）。 */
    const row = node(html`
      <div class="diet-slot diet-slot-view" data-slot="${sl.id}"
           ${tappable ? U.raw('role="button" tabindex="0"') : ""}
           aria-label="${sl.label}${text ? "に食べたもの" : "を書く"}">
        <span class="diet-slot-ico">${icon(sl.ico)}</span>
        <span class="hl-slot-main"><b class="diet-slot-name">${sl.label}</b>${text ? html`<span class="diet-slot-text">${text}</span>` : ""}</span>
        ${kcal ? html`<span class="hl-slot-end"><b class="diet-slot-kcal mono-num">${kcal.toLocaleString()}</b><small>kcal</small></span>`
          : html`<span class="hl-slot-add" aria-hidden="true">${icon("plus")}</span>`}
      </div>
    `);
    if (tappable) {
      const open = () => editSlotInline(row, day, sl);
      row.addEventListener("click", () => {
        // 選んでいる最中に開くと、選んだそばから選択が消えるので開きません。
        const sel = window.getSelection && window.getSelection();
        if (sel && sel.rangeCount && !sel.isCollapsed && row.contains(sel.anchorNode)) return;
        open();
      });
      row.addEventListener("keydown", (e) => {
        if (!KN.util.isEnter(e) && e.key !== " ") return;
        e.preventDefault();
        open();
      });
    }
    return row;
  }

  /* 枠を押したら、**その枠がその場で書く欄になります**（シートは開かない。
     前に打った文字列は候補に）。浮かせた小窓にすると、
     打つたび・キーボードが上がるたびに置き直すのでグラグラし、外を押しても別のタブへ移っても残る。
     紙の中の枠のまま——浮かせないので、何も追いかけません。
     候補は欄の下に横一列（数が変わっても高さは変わらない）。打ちかけの言葉で絞り、
     押すとその言葉に置き換わります。保存は欄を離れたとき（キーボードを閉じる・ほかを押す・タブを移
     る・画面を離れる）。 */
  let editing = null;   // いま書いている枠（{ done }）
  /* キーボードで紙を押し上げたぶんの余白。キーボードをしまっても紙が下がって
     こないように、書き終えたあとも残します（このタブを開き直すまで）。 */
  let kbRoom = 0;
  function putKbRoom() {
    const sheetEl = els.body && els.body.querySelector(".tl-sheet");
    if (!sheetEl) return;
    let el = sheetEl.querySelector(":scope > .diet-kb-room");
    if (!kbRoom) { if (el) el.remove(); return; }
    if (!el) el = node(html`<div class="diet-kb-room" aria-hidden="true"></div>`);
    sheetEl.append(el);   // いつもいちばん下に
    el.style.height = `${kbRoom}px`;
  }

  function editSlotInline(row, day, sl) {
    if (editing) editing.done(true, true);
    const saved = store.slotMemo(day, sl.id);
    const words = store.mealWords(sl.id);
    const fold = U.foldKana;
    const kEl = row.querySelector(".diet-slot-kcal");
    const kcalText = kEl ? `${kEl.textContent}kcal` : "";
    const box = node(html`
      <div class="diet-slot diet-slot-edit" data-slot="${sl.id}">
        <div class="diet-slot-head">
          <span class="diet-slot-ico">${icon(sl.ico)}</span>
          <b class="diet-slot-name">${sl.label}</b>
          <span class="diet-slot-kcal mono-num">${kcalText}</span>
        </div>
        <textarea class="textarea diet-slot-memo grow-field" rows="1" spellcheck="false" data-yomi
                  autocapitalize="sentences" aria-label="${sl.label}に食べたもの"
                  placeholder="${SLOT_PLACEHOLDER}">${saved}</textarea>
        <div class="chip-row diet-slot-cands" role="list" aria-label="前に書いたもの"></div>
      </div>
    `);
    /* 前に書いた言葉がまだ一つも無い枠では、札の二段ぶん（約94px）を空けて待たない（開いているあいだは増えない）。 */
    if (!words.length) box.querySelector(".diet-slot-cands").hidden = true;
    row.replaceWith(box);
    const ta = box.querySelector("textarea");
    const cands = box.querySelector(".diet-slot-cands");
    const sc = KN.app.scrollerOf(root);
    const h0 = sc.clientHeight;
    const SEP = /[\s、,，。;；]/;
    /** カーソルの手前の、打ちかけの言葉（区切りのあと）。 */
    const typing = () => {
      const upTo = ta.value.slice(0, ta.selectionEnd == null ? ta.value.length : ta.selectionEnd);
      let i = upTo.length;
      while (i > 0 && !SEP.test(upTo[i - 1])) i--;
      return { from: i, to: upTo.length, word: upTo.slice(i) };
    };
    /* 区切りを打ち忘れて「ご飯なっと」と続けても、「なっと」で「納豆」を引く。切れ目は、字の種類が
       変わる所（2字以上残るとき）と、いちばん新しい変換を始めた所（compAt。決めたあとも残す）。 */
    let compAt = null;
    const kindOf = (ch) => (/[ぁ-ゖ]/.test(ch) ? 1 : /[ァ-ヺｦ-ﾝ]/.test(ch) ? 2 : /[㐀-鿿々〆]/.test(ch) ? 3
      : /[0-9A-Za-z０-９Ａ-Ｚａ-ｚ]/.test(ch) ? 4 : 0);
    const heads = (c, at) => {
      const out = [0];
      let prev = kindOf(c.word[0] || "");
      for (let i = 1; i < c.word.length; i++) {
        const k = kindOf(c.word[i]);
        if (c.from + i === at || (k && prev && k !== prev && c.word.length - i >= 2)) out.push(i);
        if (k) prev = k;
      }
      return out;
    };
    /** 言葉 w が打ちかけのどこから当たるか（全部なら頭でも中でも、切れ目からは頭だけ）。当たらなければ -1。 */
    const fitAt = (w, c, at) => {
      const k = fold(w);
      for (const s of heads(c, at)) {
        const q = c.word.slice(s);
        const h = fold(q) === k ? 0 : KN.yomi.hit(w, q);
        if (s === 0 ? h >= 0 : h === 0) return s;
      }
      return -1;
    };
    /* 何も打っていなければ、この枠でくり返し書いているものだけ（often）。打ちかけなら全部から
       （変換前の平仮名でも。KN.yomi）。打ちかけに当たるものが無ければ、また often を——押せば後ろへ足す。 */
    const listFor = (c) => {
      const have = new Set(ta.value.split(/[\s、,，。;；]+/).map(fold).filter(Boolean));
      const often = () => words.filter((e) => e.often && !have.has(fold(e.word))).map((e) => e.word);
      if (!c.word) return often();
      for (const s of heads(c, compAt)) {
        const q = c.word.slice(s), fq = fold(q);
        const hits = words.map((e) => {
          const k = fold(e.word);
          if (have.has(k) || k === fq) return null;
          const h = KN.yomi.hit(e.word, q);
          return (s === 0 ? h >= 0 : h === 0) ? { w: e.word, h } : null;
        }).filter(Boolean)
          /* 頭が合うものを先に（「な」で「納豆」が「バナナ」より前）。 */
          .sort((x, y) => x.h - y.h).map((x) => x.w);
        if (hits.length) return hits;
      }
      return often();
    };
    /** 押した言葉を置く [from, to, 字]。打ちかけの続きなら差し替え、そうでなければ打ったものを残して後ろへ。 */
    const place = (w, at) => {
      const c = typing();
      const next = ta.value.charAt(c.to);
      const tail = next && SEP.test(next) ? "" : " ";
      const s = c.word ? fitAt(w, c, at) : -1;
      if (s === 0) return [c.from, c.to, w + tail];
      if (s > 0) return [c.from + s, c.to, ` ${w}${tail}`];
      return [c.to, c.to, `${c.word ? " " : ""}${w}${tail}`];
    };
    let shown = null;
    const paint = () => {
      if (compAt != null && compAt > ta.value.length) compAt = null;
      const list = listFor(typing()).slice(0, 16);
      const key = list.join("\n");
      if (key === shown) return;   // 同じ札なら組み直さない（押している札が指の下から消えないように）
      shown = key;
      cands.textContent = "";
      list.forEach((w) => {
        const b = node(html`<button type="button" class="chip" role="listitem">${w}</button>`);
        /* 押しても欄から focus を外しません（キーボードが一度閉じて開くので）。 */
        b.addEventListener("pointerdown", (e) => e.preventDefault());
        b.addEventListener("mousedown", (e) => e.preventDefault());
        b.addEventListener("click", () => {
          /* 変換中に押されても打てなくならないよう putText で（決めてから置く）。 */
          const at = compAt;
          U.haptic();
          U.putText(ta, w, () => place(w, at), () => { grow(ta); paint(); });
        });
        cands.append(b);
      });
      cands.scrollLeft = 0; cands.scrollTop = 0;
    };
    /* 欄を見えるところへ上げるのは、前からある nudgeIntoView（打つ欄なら何でも）。
       ここでは、キーボードで紙が縮んだぶんを底の余白に残すだけ——しまったときに
       紙の送り幅が縮んで、上げた位置から下へ引き戻されないように。 */
    const lift = () => {
      const lost = h0 - sc.clientHeight;
      if (lost > kbRoom) { kbRoom = lost; putKbRoom(); }
    };
    const save = () => {
      const val = ta.value.trim();
      if (val === store.slotMemo(day, sl.id).trim()) return false;
      saving = true;
      try { store.setSlotMemo(day, sl.id, val); } finally { saving = false; }
      return true;
    };
    const onHide = () => { if (document.visibilityState === "hidden") save(); };
    /* iPhone では、押せないところを押しても欄から focus が外れないことがあるので、
       枠の外を押したら自分で閉じます（帯のタブも、ここで閉じる）。閉じるのは**指を
       離したあと**——押した拍に閉じると枠が縮んで下の行が上へずれ、押したはずの
       別の枠が指の下から逃げていました。払って送っただけ（pointercancel）では閉じない。 */
    let pressing = false, closing = false;
    const onDown = (e) => { pressing = !box.contains(e.target); };
    const onUp = (e) => {
      if (!pressing) return;
      pressing = false;
      if (!box.contains(e.target)) { closing = true; setTimeout(() => done(), 0); }
    };
    const onCancel = () => { pressing = false; };
    const onBlur = () => setTimeout(() => {
      if (!pressing && editing === me && document.activeElement !== ta && !U.handingOff(ta)) done();
    }, 0);
    /* カーソルだけ動いた（キーボードの空白長押し・矢印）ときも、候補をその位置の打ちかけに合わせる。 */
    const onSel = () => { if (document.activeElement === ta) paint(); };
    let me = null;
    /** 閉じる。swap … 見るだけの一行へ、その場で戻す（組み直しの前なら要らない）。
        handoff … 別の枠を開くため（預かった組み直しは、次の枠を閉じたときに）。 */
    function done(swap = true, handoff = false) {
      if (editing !== me) return;
      editing = null;
      flushSlots = () => {};
      document.removeEventListener("visibilitychange", onHide);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("pointerup", onUp, true);
      document.removeEventListener("pointercancel", onCancel, true);
      document.removeEventListener("selectionchange", onSel);
      if (window.visualViewport) window.visualViewport.removeEventListener("resize", lift);
      const changed = save();
      if (changed) KN.motion.fire("save");
      if (swap && box.isConnected) {
        const st = D.slotTotals(day);
        box.replaceWith(slotViewRow(day, sl, store.slotMemo(day, sl.id), st ? st[sl.id] : 0, true));
      }
      if (swap && !handoff && heldRender) render();
    }
    /* 打っているあいだは、外から来た組み直しを預かる（renderOutside）。枠の外を押して閉じるところなら預からない。 */
    const holds = () => !closing && ta.isConnected && document.activeElement === ta;
    me = { done, holds };
    editing = me;
    flushSlots = () => done(false);
    document.addEventListener("visibilitychange", onHide);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("pointerup", onUp, true);
    document.addEventListener("pointercancel", onCancel, true);
    document.addEventListener("selectionchange", onSel);
    if (window.visualViewport) window.visualViewport.addEventListener("resize", lift);
    ta.addEventListener("input", () => { grow(ta); paint(); });
    ta.addEventListener("click", paint);
    ta.addEventListener("keyup", paint);
    ta.addEventListener("compositionstart", () => { compAt = ta.selectionStart; });
    ta.addEventListener("compositionend", paint);
    ta.addEventListener("blur", onBlur);
    grow(ta);
    KN.ui.focusNow(ta);
    const end = ta.value.length;
    try { ta.setSelectionRange(end, end); } catch (_) { /* 置けなくても打てます */ }
    /* 候補はカーソルを末尾へ置いてから（置く前に出すと、書いてある最後の言葉を押した札で消してしまう）。 */
    paint();
  }

  function buildSlotBoxes(host, day, st, opts) {
    const inSheet = !!(opts && opts.sheet);
    // カルーセルの前日・翌日の紙（本物だが押せない・打てない）。
    const peek = !!(opts && opts.peek);

    if (!inSheet) {
      SLOTS.forEach((sl) => {
        const text = store.slotMemo(day, sl.id);
        const kcal = st ? st[sl.id] : 0;
        host.append(slotViewRow(day, sl, text, kcal, !peek));
      });
      return { boxes: [], flush: () => false };
    }

    /* ここから先は「食事を書く」の紙の中だけ。保存は紙の「保存」ボタンが
       引き受けます（打つそばからではありません）。 */
    const boxes = [];
    SLOTS.forEach((sl) => {
      const text = store.slotMemo(day, sl.id);
      const kcal = st ? st[sl.id] : 0;
      const box = node(html`
        <div class="diet-slot" data-slot="${sl.id}">
          <div class="diet-slot-head">
            <span class="diet-slot-ico">${icon(sl.ico)}</span>
            <b class="diet-slot-name">${sl.label}</b>
            <span class="diet-slot-kcal mono-num">${kcal ? `${kcal.toLocaleString()}kcal` : ""}</span>
          </div>
          <textarea class="textarea diet-slot-memo grow-field js-slot-memo" data-slot="${sl.id}" rows="1"
                    spellcheck="false" autocapitalize="sentences"
                    aria-label="${sl.label}に食べたもの"
                    placeholder="${SLOT_PLACEHOLDER}">${text}</textarea>
        </div>
      `);
      const ta = box.querySelector("textarea");
      ta.dataset.saved = text;
      boxes.push(ta);

      const save = () => {
        const val = ta.value.trim();
        if (val === ta.dataset.saved) return false;
        store.setSlotMemo(day, sl.id, val);
        ta.dataset.saved = val;
        return true;
      };

      host.append(box);
      /* 高さを合わせるのは、**紙に置いてから**です。

         ここは append より前にありました。まだどこにも置かれていない枠の
         scrollHeight は 0 なので、下限の38px（一行ぶん）に落ち着きます。
         打っているあいだは伸びるのに、書いて閉じて開き直すと一行に戻って
         いた——保存した二行目から先が、開くたびに隠れていました。 */
      grow(ta);
      ta.addEventListener("input", () => grow(ta));
      ta.__save = save;
    });
    const flush = () => boxes.reduce((a, ta) => (ta.__save ? ta.__save() : false) || a, false);
    return { boxes, flush };
  }

  /* ---------------- 食事のメモ ----------------

     一日ぶんを一枚に書きます。朝に「トースト」と書き、昼に「そば」と
     足していく——それだけで一日が残ります。

     夜、そのメモをまるごとAIに貼って、返ってきた推計をまた貼り戻す——
     その道を、二つのボタンにしました。

       「AI用プロンプトを作成」… 決まった聞き方＋その日のメモを、
                                 ひとつの文にしてコピーします。
       「AI結果を読み取る」    … 返ってきた7行から数だけを拾います。

     アプリからAIへ直接つなぎません。**鍵を持たないため**です。ここに
     APIキーを置けば、このページを開いた誰でもそれを読めます。 */

  /* 窓口で推計した日の記録には ai.cost（一回ぶんの料金の目安）が残っている。
     窓口を外したあとも帯に出す（1ドル150円で換算）。 */
  function costLabel(c) {
    if (!c) return "";
    const s = c.searches ? `・検索${c.searches}回` : "";
    if (c.usd == null) {
      return `入力${(c.inputTokens || 0).toLocaleString()}・出力${(c.outputTokens || 0).toLocaleString()}トークン${s}`;
    }
    const yen = c.usd * 150;
    return `約$${c.usd < 0.01 ? c.usd.toFixed(4) : c.usd.toFixed(3)}（約${yen < 1 ? "1円未満" : Math.round(yen) + "円"}）${s}`;
  }

  /* 聞き方は、こちらで決めて渡します。毎回ちがう聞き方をすると、
     返ってくる形もちがって、読み取れなくなるので。

     聞くのは二段です。**食品ごと**の内わけと、そのあとに一日の**合計**。
     合計だけでは「何を食べた結果そうなったか」が残らず、あとから
     「あの日の夜が重かったのか」を確かめられません。 */
  const AI_ITEM_LINES = [
    "食品: 名前",
    "量: 1パック",
    "カロリー: 数値",
    "タンパク質: 数値",
    "脂質: 数値",
    "炭水化物: 数値",
    "食物繊維: 数値",
    "区分: 朝",
    "根拠: 何を見て決めたか（例: 商品ページの栄養成分表示／標準的な食品成分データ）",
    "情報源: サイト名とURL（検索していなければ「AIの推定」）",
    "確度: 高・中・低のいずれか",
  ];
  /* 区分ごとの小計。食品の行に「区分」が付いていれば足せば出せますが、
     AIは案外そこを落とします。小計として名指しで書いてもらえば、
     区分の分からない日でも帯が引けます。 */
  const AI_SLOT_LINES = [
    "朝合計: 数値",
    "昼合計: 数値",
    "夜合計: 数値",
    "間食合計: 数値",
  ];
  const AI_LINES = [
    "摂取カロリー: 数値",
    "タンパク質: 数値",
    "脂質: 数値",
    "炭水化物: 数値",
    "食物繊維: 数値",
    "推定下限: 数値",
    "推定上限: 数値",
  ];

  /**
   * AIへの聞き方。memo は食事メモ（【朝】…の形）、ctx は今日のからだの
   * 記録と直近の記録（どちらも任意——無ければその見出しごと出しません）。
   *
   * くらしノート自身はWebを検索しません。ここで頼んでいるのは、貼り付け先の
   * ChatGPT等に検索・確認・分析までしてもらうことです——「AIへコピー」で
   * 渡す一つの文を作るのが、この関数の仕事です。
   */
  function aiPrompt(memo, ctx) {
    const c = ctx || {};
    const lines = [
      "次の「食事メモ」から、その日に食べたものの栄養を推定してください。",
      "適当に概算で済ませず、必ず先に調べて（Web検索・公式の栄養成分表示・標準成分表で確認して）から答えてください。"
        + "調べずに思いつきで数字を出すことはしないでください。",
      "",
      "【条件】",
      /* お酒は「見なかったこと」にしていましたが、その日のエネルギーの
         いちばん大きな一角になる日があります。数は【今日の記録】で渡すので、
         **評価と気づいたことでは必ず織り込んで**もらいます。

         ただし食品ごとの行と合計には入れません——アプリが摂取カロリーに
         お酒のぶんを自分で足しているので（画面の「＋お酒 Nkcal」）、
         向こうでも足すと二重になります。数える場所は一つだけにします。 */
      "・お酒（アルコール飲料）は、食品ごとの行と『摂取カロリー』の合計には"
        + "含めないでください（アプリ側で別に加算しています）。",
      "・ただし【今日の記録】の「飲酒」に、その日のお酒の量とカロリーが書いてあります。"
        + "エネルギー収支の評価と気づいたことでは、**お酒のぶんも合わせた一日**として"
        + "見てください（食事だけの評価にしないでください）。",
      "・食品の区切りは、スペース・読点（、）・中黒（・）・カンマ・スラッシュ・改行など、"
        + "どれでもかまいません。区切り記号にかかわらず、別々の食品として扱ってください。",
      "・商品名やメーカー名など、具体的な市販食品はWeb検索して栄養成分を確認してください。"
        + "可能な限り、公式サイト・メーカーの商品ページ・パッケージの栄養成分表示を優先してください。",
      "・銘柄の分からない一般的な食品は、日本食品標準成分表など信頼できる標準的な"
        + "食品成分データを使ってください。",
      "・検索して確認できた食品は、情報源（サイト名とURL）を書いてください。"
        + "確認できなかった食品は、根拠にAIによる推定であることを明示してください。",
      "・分量が書いていないものは、一般的な一人前として妥当な量を推定してください。",
      "・細かすぎる値にはせず、妥当な範囲の概数で答えてください。",
      "・カロリーは kcal、ほかは g で答えてください（数値のほかに単位は付けず、"
        + "説明は「根拠」の行にまとめてください）。",
      "・「区分」は 朝・昼・夜・間食 のどれかで、メモの【朝】【昼】【夜】【間食】に合わせてください。",
      "・推定下限と推定上限は、その日の摂取カロリーの推定の幅です。",
      "・「今日の記録」が渡されていれば、摂取と総消費の差からその日のエネルギー収支を計算してください。",
      "・最後の「評価」は、その時点で重要なことだけを200文字以内で書いてください。",
      "・内容は「①エネルギー収支、②栄養面で特に重要な点、③必要なら直近の傾向」の順で、"
        + "重要なものだけを書いてください。すべての項目に触れる必要はありません——"
        + "特に気づきがなければ、無理に追加しないでください。",
      "・生理学的なしくみや専門用語の詳しい説明は不要です。",
      "・「非常に優れています」「生体恒常性が保たれています」のような、大げさな評価は避けてください。",
      "・その時点の数値だけから、意味の薄い推測をしないでください。",
      "・「直近の記録」が渡されていれば、③として触れてよいですが、無理に触れる必要はありません。",
      "・相関や傾向は、そのまま原因と結果として断定しないでください。",
      /* まだ終わっていない日に、「まだ無いもの」を評価されると当たり前のことを
         言われます。昼に推してもらって「今日はお酒を飲んでいませんね」と
         褒められる——飲む時間になっていないだけです。無いのではなく、まだ無い。 */
      "・「今日はまだ終わっていません」と書かれている場合、**まだ記録の無いもの**"
        + "（お酒、これから食べる区分など）について、評価・称賛・助言をしないでください。"
        + "「まだ飲んでいない」「夜を抜いている」といった書き方もしないでください——"
        + "その時点で無いのは当たり前で、判断の材料になりません。",
      "・その場合は、**すでに記録されているもの**だけを見てください。"
        + "一日の合計や収支も「この時点まで」の話として扱ってください。",
      "",
      "【返し方】まず食品ごとに次の行を繰り返し、次に区分ごとの合計、"
        + "そのあとに一日の合計、最後に「評価」を上の指定どおりに書いてください。",
      "この形だけを返してください（前置きは要りません）。",
      "",
      AI_ITEM_LINES.join("\n"),
      "",
      "（食品の数だけ繰り返し。そのあとに区分ごとの合計）",
      "",
      AI_SLOT_LINES.join("\n"),
      "",
      "（そのあとに一日の合計）",
      "",
      AI_LINES.join("\n"),
      "",
      "（そのあとに、上の指定に沿った評価）",
      "評価: 文章（200文字以内）",
      "",
      "【食事メモ】",
      String(memo || "").trim(),
    ];
    if (c.body) lines.push("", "【今日の記録】", c.body);
    if (c.recent) lines.push("", "【直近の記録】", c.recent);
    return lines.join("\n");
  }

  /* 返事の読み取り。行の頭の飾り（- や *）、全角のコロン、単位、
     「約」「およそ」、1800〜2000 のような幅——どれが来ても数を拾います。
     拾えなかった項目は null のままにします（0 で埋めると、聞いていない
     ことと「0だった」ことが同じになります）。

     食品の内わけと合計は、**同じ言葉**を使います（「タンパク質」は
     どちらにも出てきます）。区切りは「摂取カロリー」で、そこから先が
     合計です。食品の行が一つも無い返事——前の形の7行だけ——も、
     これまでどおり読めます。 */
  const AI_KEYS = [
    { key: "low",   re: /(推定)?下限|最小|min/i },
    { key: "high",  re: /(推定)?上限|最大|max/i },
    { key: "fiber", re: /食物繊維|繊維|fiber/i },
    { key: "c",     re: /炭水化物|糖質|carb/i },
    { key: "f",     re: /脂質|脂肪|fat/i },
    { key: "p",     re: /たんぱく質|タンパク質|蛋白|protein/i },
    { key: "kcal",  re: /摂取カロリー|カロリー|エネルギー|kcal/i },
  ];

  /* 間食が先（「夜食」に「夜」が先に当たると夕食になる）。 */
  const SLOT_WORDS = [
    { slot: "snack",     re: /間食|おやつ|軽食|夜食/ },
    { slot: "breakfast", re: /朝/ },
    { slot: "lunch",     re: /昼|ランチ/ },
    { slot: "dinner",    re: /夜|夕/ },
  ];
  const slotOf = (word) => (SLOT_WORDS.find((x) => x.re.test(String(word || ""))) || {}).slot || null;

  /** 「: 」の右側。無ければ行そのもの。 */
  const rhsOf = (raw) => {
    const at = raw.search(/[:：]/);
    return at < 0 ? raw : raw.slice(at + 1).trim();
  };
  const numOf = (str) => {
    const m = String(str || "").match(/-?\d+(?:[.,]\d+)?/);
    if (!m) return null;
    const v = parseFloat(m[0].replace(",", ""));
    return Number.isFinite(v) && v >= 0 ? Math.round(v * 10) / 10 : null;
  };

  /* 「朝合計: 350」「【夜】合計: 700」「間食: 120」——どれも区分ごとの
     小計として読みます。右が数でない行（「朝: 納豆」など）は小計では
     ないので、そのまま通します。 */
  const SLOT_SUM_RE = /^[【[]?\s*(夜食|間食|おやつ|軽食|朝|昼|夕|夜)(?:食|ごはん|ご飯)?\s*[】\]]?\s*(?:の)?\s*(?:合計|小計|計|総計|カロリー|kcal)?\s*[:：]/i;

  /* 「評価:」「分析:」「気づいたこと:」から先は、数ではなく自由な文です。
     一度この見出しに入ったら、あとは全部その文として拾います
     （途中に別の見出しらしき語が出てきても、数の読み取りには戻りません
     ——評価文の中に「タンパク質」という単語が出てくることもあるので）。 */
  const ANALYSIS_HEAD_RE = /^(評価|分析|気づいたこと|エネルギー収支|コメント)\s*[:：]?\s*/;

  function readAiReply(text) {
    const out = { kcal: null, p: null, f: null, c: null, fiber: null, low: null, high: null };
    const slots = { breakfast: null, lunch: null, dinner: null, snack: null };
    const foods = [];
    const analysisLines = [];
    let cur = null;                 // いま読んでいる食品
    let inTotals = false;           // 「摂取カロリー」から先は合計
    let inAnalysis = false;         // 「評価」から先は自由文
    let found = 0;

    const closeFood = () => {
      if (cur && (cur.kcal != null || cur.name)) foods.push(cur);
      cur = null;
    };

    String(text || "").split(/\r?\n/).forEach((line) => {
      const raw = line.trim().replace(/^[-・*＊●○\s]+/, "");

      if (inAnalysis) { if (raw) analysisLines.push(raw); return; }
      if (!raw) return;

      if (ANALYSIS_HEAD_RE.test(raw)) {
        closeFood();
        inTotals = true;
        inAnalysis = true;
        const rest = raw.replace(ANALYSIS_HEAD_RE, "").trim();
        if (rest) analysisLines.push(rest);
        return;
      }

      // 食品の始まり
      if (/^(食品|品目|料理|food|item)\s*[:：]/i.test(raw)) {
        closeFood();
        inTotals = false;
        const name = rhsOf(raw).replace(/[（(].*?[)）]\s*$/, "").trim();
        cur = { name: name || "（名前なし）", amount: "", slot: null,
                kcal: null, p: null, f: null, c: null, fiber: null,
                basis: "", source: "", confidence: "" };
        return;
      }
      if (cur && /^(量|分量|目安量|amount|qty)\s*[:：]/i.test(raw)) {
        cur.amount = rhsOf(raw).slice(0, 40);
        return;
      }
      if (cur && /^(区分|食事区分|slot|meal)\s*[:：]/i.test(raw)) {
        cur.slot = slotOf(rhsOf(raw));
        return;
      }
      /* Web検索の根拠・情報源・確度。くらしノート自身は検索しません——
         貼り付け先のAIが検索した結果を、そのまま拾って残すだけです。 */
      if (cur && /^(根拠|reasoning|basis)\s*[:：]/i.test(raw)) {
        cur.basis = rhsOf(raw).slice(0, 200);
        return;
      }
      if (cur && /^(情報源|出典|参照|source)\s*[:：]/i.test(raw)) {
        cur.source = rhsOf(raw).slice(0, 300);
        return;
      }
      if (cur && /^(確度|信頼度|confidence)\s*[:：]/i.test(raw)) {
        cur.confidence = rhsOf(raw).slice(0, 20);
        return;
      }

      /* 区分ごとの小計。食品の行より先に見ます——「間食合計: 120」は
         「カロリー」の仲間ではなく、区分の話なので。 */
      const sum = raw.match(SLOT_SUM_RE);
      if (sum) {
        const sl = slotOf(sum[1]);
        const v = numOf(rhsOf(raw));
        if (sl && v != null) {
          closeFood();
          inTotals = true;
          if (slots[sl] == null) { slots[sl] = v; found++; }
          return;
        }
      }

      const hit = AI_KEYS.find((k) => k.re.test(raw));
      if (!hit) return;
      const v = numOf(rhsOf(raw));
      if (v == null) return;

      /* 「摂取カロリー」は合計の始まりです（食品のほうは「カロリー」）。 */
      const totalsHead = /摂取カロリー|合計/.test(raw);
      if (totalsHead) { closeFood(); inTotals = true; }

      if (cur && !inTotals) {
        if (cur[hit.key] == null && ["kcal", "p", "f", "c", "fiber"].includes(hit.key)) cur[hit.key] = v;
        return;
      }
      if (out[hit.key] == null) { out[hit.key] = v; found++; }
    });
    closeFood();

    out.foods = foods;
    if (analysisLines.length) out.analysis = analysisLines.join("\n").slice(0, 2000);
    /* 小計が書かれていなくても、食品ごとに区分が付いていれば足せます。
       （どちらも無い日は null のまま——0 は「食べなかった」なので。） */
    if (!Object.keys(slots).some((k) => slots[k] != null)) {
      foods.forEach((x) => {
        if (!x.slot || x.kcal == null) return;
        slots[x.slot] = (slots[x.slot] || 0) + x.kcal;
      });
    }
    if (Object.keys(slots).some((k) => slots[k] != null)) out.slots = slots;
    /* 合計を書かずに食品だけ返してくるAIもいます。そのときは足して作ります
       ——読めているものから出せる数を、わざわざ空にする理由がありません。 */
    if (foods.length && out.kcal == null) {
      const sum = (k) => foods.reduce((a, x) => a + (x[k] || 0), 0);
      out.kcal = Math.round(sum("kcal"));
      ["p", "f", "c"].forEach((k) => { out[k] = Math.round(sum(k) * 10) / 10; });
      if (foods.some((x) => x.fiber != null)) out.fiber = Math.round(sum("fiber") * 10) / 10;
      out.summed = true;
      found += 4;
    }
    out.found = found + foods.length + (out.analysis ? 1 : 0);
    return out;
  }

  const AI_SHOW = [
    { key: "kcal",  label: "摂取カロリー", unit: "kcal" },
    { key: "p",     label: "タンパク質",   unit: "g" },
    { key: "f",     label: "脂質",         unit: "g" },
    { key: "c",     label: "炭水化物",     unit: "g" },
    { key: "fiber", label: "食物繊維",     unit: "g" },
    { key: "low",   label: "推定下限",     unit: "kcal" },
    { key: "high",  label: "推定上限",     unit: "kcal" },
  ];

  /**
   * AIの推計から、その日の合計に使う明細を作ります。
   *
   * 食品ごとに返ってきていれば、**その一件ずつ**を入れます（区分も一緒に）。
   * 合計しか返ってこなかったときは、これまでどおり「AI推計」の一件だけ。
   * どちらでも、その日の合計・PFC・気づいたことの数え方は変わりません。
   */
  function aiItem(ai) {
    if (!ai) return [];
    if (ai.foods && ai.foods.length) {
      return ai.foods.map((x) => ({
        name: x.name, amount: x.amount || "", slot: x.slot || null, grams: null,
        kcal: x.kcal || 0, p: x.p || 0, f: x.f || 0, c: x.c || 0,
        fiber: x.fiber, from: "ai", foodId: null, estimated: true,
        basis: x.basis || "", source: x.source || "", confidence: x.confidence || "",
      }));
    }
    if (ai.kcal == null && ai.p == null && ai.f == null && ai.c == null) return [];
    return [{
      name: "AI推計", grams: null, amount: "", slot: null,
      kcal: ai.kcal || 0, p: ai.p || 0, f: ai.f || 0, c: ai.c || 0,
      fiber: ai.fiber, from: "ai", foodId: null, estimated: true,
    }];
  }

  /* ---------------- 食事を書く ----------------

     朝・昼・夜・間食の四枠を、いちどに開きます。区分を選んでから書く
     のではなく、書きたいところに書く——一日ぶんを思い出しながら書くとき、
     順番はたいてい前後するので。

     時刻は聞きません。数もここでは聞きません（AIに推してもらう道が
     別にあります）。 */
  KN.ui.reopen("meal", (day) => { if (typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)) openMealMemoSheet(day); });
  function openMealMemoSheet(day0, existing, slotHint) {
    const day = day0 || curDay();
    /* 前の作りで書いた「一日ぶんのメモ」（slot:"memo"）が残っている日は、
       その文も見せます。区分に写せば、そちらの一件になります。 */
    const legacy = store.dayMemo(day);
    const legacyText = legacy && (legacy.memo || "").trim() ? legacy.memo.trim() : "";
    const hint = slotHint || (existing && existing.slot !== "memo" ? existing.slot : null);

    const body = node(html`
      <div class="stack">
        <div class="card diet-slots js-slots"></div>
        ${legacyText ? html`
          <div class="field">
            <span class="field-label">前に一日ぶんで書いたもの</span>
            <div class="diet-read"><div class="diet-drink-row"><b>${legacyText}</b></div></div>
            <button type="button" class="btn btn-soft js-legacy">この文を消す（推計は残ります）</button>
          </div>` : ""}
      </div>
    `);

    const foot = node(html`
      <button class="btn btn-primary btn-block js-save">保存</button>
    `);
    const hero = KN.ui.recHero({ ico: "meal", ink: "var(--c-kaki-fill)", title: "食事を書く", cap: U.formatDay(day) });
    const h = KN.ui.sheet({ title: "食事を書く", hero, content: body, footer: foot, guard: true,
      draft: existing ? null : { kind: "meal", id: day } });

    const built = buildSlotBoxes(body.querySelector(".js-slots"), day, D.slotTotals(day), { sheet: true });
    built.boxes.forEach(grow);
    /* タップした枠から開いたときは、そこにカーソルを置きます——「そこを
       書くために開いた」のに、いちばん上の枠を打つことになるのを避ける
       ためです。KN.ui.sheet 自身も「最初の枠へ」を 320ms 後にやるので
       （タッチ端末では退けます）、それより後にして勝つ必要があります。 */
    if (hint) {
      setTimeout(() => {
        const target = body.querySelector(`.diet-slot[data-slot="${hint}"] textarea`);
        if (!target) return;
        target.focus();
        const end = target.value.length;
        target.setSelectionRange(end, end);
      }, 340);
    }
    foot.addEventListener("click", () => {
      built.flush();
      KN.motion.fire("save");
      h.close();
      render();
      KN.ui.toast("書きました");
    });

    const leg = body.querySelector(".js-legacy");
    if (leg) leg.addEventListener("click", async () => {
      const ok = await KN.ui.confirm({ title: "この文を消しますか？", message: "AIの推計は残ります。",
                                       okLabel: "消す", danger: true });
      if (!ok) return;
      store.setDayMemo(day, "");
      h.close();
      render();
      KN.ui.toast("消しました");
    });
  }

  /**
   * その日の食事メモを、区分つきで一本の文に。AIに渡すのはこれです。
   *
   *   【朝】納豆 卵
   *   【昼】給食 そば
   *
   * 区切りを【】にしたのは、返事でも同じ言葉で区分を書いてもらうためです。
   * 「朝:」だと、メモの本文に出てくる「朝ごはんの残り」のような書き方と
   * 見分けがつきません。書いていない区分は行ごと出しません——空の行を
   * 渡すと、そこに何か推してくるAIがいます。
   */
  function dayMemoText(day) {
    /* 一つの区分に何行書いてもかまいません。渡すときは読点でつなぎます
       ——行のままだと、どこまでが【朝】の中身か分かりにくくなるので。 */
    const oneLine = (text) => String(text || "").split(/\n+/).map((x) => x.trim()).filter(Boolean).join("、");
    const rows = SLOTS.map((sl) => {
      const text = oneLine(store.slotMemo(day, sl.id));
      return text ? `【${sl.short}】${text}` : null;
    }).filter(Boolean);
    // 前の作りで書いた「一日ぶんのメモ」も、残っていれば一緒に渡します。
    const legacy = store.dayMemo(day);
    if (legacy && (legacy.memo || "").trim()) rows.push(oneLine(legacy.memo));
    return rows.join("\n");
  }

  /**
   * その日のからだの記録（体重・体脂肪率・歩数・総消費・睡眠・飲酒）を、
   * AIに渡す一つの文に。書いていない項目は行ごと出しません——空欄を
   * 「0だった」と読まれないように。
   */
  function dayBodyText(day) {
    const card = D.dayCard(day);
    const rows = [];
    /* その日がまだ終わっていないなら、いちばん先にそう言います。

       言わないと、昼に推してもらった日の「飲酒: なし」が、一日ぶんの事実
       として読まれます——まだ飲む時間になっていないだけなのに、「今日は
       飲んでいませんね」と褒められることになる。無いのではなく、**まだ
       無い**。その区別は時刻を渡さないと向こうには作れません。 */
    const live = day === U.todayKey();
    if (live) {
      rows.push(`※ この記録は ${U.nowTime()} 時点のもので、今日はまだ終わっていません。`);
    }

    if (card.weight) {
      rows.push(`体重: ${card.weight.kg}kg`);
      if (card.weight.fat != null) rows.push(`体脂肪率: ${card.weight.fat}%`);
    }
    if (card.steps != null) rows.push(`歩数: ${Math.round(card.steps)}歩`);
    if (card.burned != null) rows.push(`総消費カロリー: ${Math.round(card.burned)}kcal`);
    if (card.sleep != null) rows.push(`睡眠: ${hm(card.sleep)}`);
    /* お酒は量だけでなく kcal も渡します。渡さないまま「お酒も含めて見て」と
       頼んでも、向こうは数を持っていないので、評価に混ぜようがありません。 */
    rows.push(card.drinkTotals
      ? `飲酒: 純アルコール${card.drinkTotals.alcoholG}g`
        + `（目安${alcoholGuide()}gの${Math.round(card.drinkTotals.alcoholG / alcoholGuide() * 100)}%）`
        + ` ／ ${card.drinkTotals.estimated ? "約" : ""}${card.drinkTotals.kcal}kcal`
      : (live ? "飲酒: この時点ではまだ記録なし（未確定）" : "飲酒: なし"));
    return rows.join("\n");
  }

  /**
   * 直近の記録を、日ごと一行の表に。「必要に応じて」なので、何も無い日は
   * 出しません——空の行を並べても、傾向の材料にならないので。
   */
  function recentText(day, spanDays) {
    const n = spanDays || 7;
    const rows = [];
    for (let i = 1; i <= n; i++) {
      const d = U.shiftDay(day, -i);
      const c = D.dayCard(d);
      if (!c.weight && !c.totals && c.steps == null) continue;
      const parts = [U.formatDay(d)];
      if (c.weight) parts.push(`体重${c.weight.kg}kg`);
      if (c.totals) parts.push(`摂取${c.totals.kcal.toLocaleString()}kcal`);
      if (c.burned != null) parts.push(`総消費${Math.round(c.burned).toLocaleString()}kcal`);
      if (c.steps != null) parts.push(`歩数${Math.round(c.steps).toLocaleString()}`);
      rows.push(parts.join(" ／ "));
    }
    return rows.join("\n");
  }

  /** 保存してある明細から、AIの「食品ごと」の形に戻します。 */
  function foodsOf(rec) {
    if (!rec) return [];
    return rec.items.filter((i) => i.from === "ai" && i.name !== "AI推計").map((i) => ({
      name: i.name, amount: i.amount || "", slot: i.slot || null,
      kcal: i.kcal, p: i.p, f: i.f, c: i.c, fiber: i.fiber,
      basis: i.basis || "", source: i.source || "", confidence: i.confidence || "",
    }));
  }

  /* ---- メイン画面の二つのボタン ----

     シートを開かず、押すだけで完結させます。①はコピーだけ、②は貼り付け
     だけ——どちらも一手です。中身を見返す・raw を書き直すときは、上の
     帯（js-ai-open）から今までどおり openAiSheet が開きます。 */

  /** ①プロンプトを作ってコピー。 */
  function copyAiPrompt(day) {
    const memoText = dayMemoText(day);
    if (!memoText) { KN.ui.toast("先に食べたものを書いてください"); return; }
    const text = aiPrompt(memoText, { body: dayBodyText(day), recent: recentText(day, 7) });
    copyText(text).then((ok) => {
      KN.motion.fire("select");
      if (ok) { KN.ui.toast("コピーしました"); return; }
      // 断られる端末があります。そのときは長押しで拾えるように出します。
      openAiCopyFallback(text);
    });
  }

  /** 長押しコピー用の逃げ道。自動コピーが断られたときだけ出します。 */
  function openAiCopyFallback(text) {
    const b = node(html`
      <div class="stack">
        <p class="diet-note">自動でコピーできませんでした。下の文を長押しでコピーしてください。</p>
        <textarea class="textarea js-out" rows="10" readonly aria-label="AIに渡す文">${text}</textarea>
      </div>
    `);
    KN.ui.sheet({ title: "AIに渡す文", content: b });
    const out = b.querySelector(".js-out");
    KN.ui.focusNow(out);
    try { out.setSelectionRange(0, out.value.length); } catch (err) { /* 選べなくても読めます */ }
  }

  /** ②AIの返事を、読み取ってそのまま保存します。 */
  function saveAiReply(day, text) {
    const res = readAiReply(text);
    if (!res.found) {
      KN.ui.toast("読み取れませんでした。AIの返事をそのまま貼ってください");
      return false;
    }
    const ai = { ...res, raw: text, at: new Date().toISOString() };
    delete ai.found;
    const cur = store.dayMemo(day);
    const handItems = cur ? cur.items.filter((i) => i.from !== "ai").map((i) => ({ ...i })) : [];
    store.setDayMemo(day, cur ? cur.memo : "", handItems.concat(aiItem(ai)), ai);
    KN.motion.fire("save");
    render();
    KN.ui.toast("保存しました");
    return true;
  }

  /** ②貼り付け。押した拍のうちに、クリップボードを直接読んでそのまま
      保存します。欄も、待ち時間も、途中の画面も挟みません。

      ヘルスケア取り込み（health-sync.js）の clipboardBlocked は見ません
      ——あちらで一度断られると、この日ぶんの新しいボタンも巻き込んで
      二度と自動で読まなくなってしまいます。読めるかどうかは、その場で
      毎回確かめます。 */
  function pasteAiResult(day) {
    KN.healthSync.readClipboard().then((text) => {
      const t = (text || "").trim();
      if (!t) { KN.ui.toast("クリップボードを読み取れませんでした"); return; }
      saveAiReply(day, t);
    });
  }

  function openAiSheet(day0) {
    const day = day0 || curDay();
    const cur = store.dayMemo(day);
    const memoText = dayMemoText(day);
    // 「AIへコピー」に自動で乗せる、今日のからだの記録と直近の記録。
    const bodyText = dayBodyText(day);
    const recent = recentText(day, 7);
    /* 手で書いた明細（前の作りで入れたもの）は触りません。AIのぶんだけを
       入れ替えます。 */
    const handItems = cur ? cur.items.filter((i) => i.from !== "ai").map((i) => ({ ...i })) : [];
    let ai = cur && cur.ai ? { ...cur.ai, foods: foodsOf(cur) } : null;

    const body = node(html`
      <div class="stack">
        <div class="diet-daynav"><b>${U.formatDay(day)}</b></div>
        ${memoText ? html`
          <div class="diet-read"><div class="diet-drink-row"><b>${memoText}</b></div></div>
        ` : html`
          <p class="diet-note is-warn">先に「食事を書く」で食べたものを入れてください。</p>`}
        <button class="btn btn-soft btn-block js-prompt">${icon("copy")}AIに渡す文を作る</button>
        <p class="diet-note">コピーして AI に貼り、返ってきた文を下の欄に貼り戻します。</p>

        <div class="divider"></div>
        <div class="section-title">AI推計結果</div>
        ${/* 貼ったら、その場で読みます。押すボタンを一つ挟むと、逐次
              貼り替える使い方では毎回二度手間になります。消すボタンは
              枠の中に——次を貼るのに、まず選んで消す必要がないように。 */""}
        <div class="ta-wrap">
          <textarea class="textarea js-ai" rows="8" spellcheck="false"
                    autocapitalize="off" autocorrect="off"
                    placeholder="食品: 納豆&#10;量: 1パック&#10;カロリー: 90&#10;タンパク質: 7&#10;脂質: 5&#10;炭水化物: 5&#10;食物繊維: 3&#10;区分: 朝&#10;…&#10;朝合計: 350&#10;摂取カロリー: 1700"
                    aria-label="AIの返事">${cur && cur.ai ? cur.ai.raw : ""}</textarea>
          <button type="button" class="ta-clear js-clear" aria-label="消して貼り直す" hidden>
            ${icon("close")}
          </button>
        </div>
        <div class="js-got"></div>
        <div class="js-items"></div>
      </div>
    `);

    const foot = node(html`
      <div class="btn-row">
        <button class="btn btn-primary js-save grow">保存</button>
      </div>
    `);
    const h = KN.ui.sheet({ title: "AIに推してもらう", content: body, footer: foot, guard: true });
    const aiTa = body.querySelector(".js-ai");

    /* ---- ① プロンプトを作ってコピー ---- */
    body.querySelector(".js-prompt").addEventListener("click", () => {
      if (!memoText) { KN.ui.toast("先に食べたものを書いてください"); return; }
      const text = aiPrompt(memoText, { body: bodyText, recent });
      copyText(text).then((ok) => {
        KN.motion.fire("select");
        if (ok) { KN.ui.toast("コピーしました"); return; }
        // 断られる端末があります。その時は、長押しで拾えるように出します。
        showPrompt(text);
        KN.ui.toast("コピーできませんでした");
      });
    });

    function showPrompt(text) {
      const host = body.querySelector(".js-got");
      host.innerHTML = "";
      const box = node(html`
        <div class="stack">
          <textarea class="textarea js-out" rows="8" readonly aria-label="AIに渡す文">${text}</textarea>
        </div>
      `);
      host.append(box);
      const out = box.querySelector(".js-out");
      out.focus();
      try { out.setSelectionRange(0, out.value.length); } catch (err) { /* 選べなくても読めます */ }
    }

    /* ---- ② 返ってきたものを読み取る ---- */
    function paintAI() {
      const host = body.querySelector(".js-items");
      host.innerHTML = "";
      if (!ai) {
        host.append(node(html`<p class="diet-note">まだ推計はありません。</p>`));
        return;
      }
      /* 食品ごとの数は、保存はしますが並べません（読み合わせても
         次の一手が変わらないので）。ここで見せるのは、区分ごとの合計と
         一日の合計——帯と数に出るのはこの二つだけです。
         情報源・確度は、件数の要約だけ添えます（何を確認できたかが
         分かれば十分で、一件ずつ見比べる場面は多くないので）。 */
      if (ai.foods && ai.foods.length) {
        const sourced = ai.foods.filter((x) => x.source && !/^AIの推定/.test(x.source)).length;
        const high = ai.foods.filter((x) => /高/.test(x.confidence || "")).length;
        host.append(node(html`
          <p class="diet-note">食品 ${ai.foods.length}件を読み取りました
            ${sourced ? `（情報源つき ${sourced}件${high ? `・確度「高」${high}件` : ""}）` : ""}。</p>`));
      }
      if (ai.slots) {
        host.append(node(html`
          <div class="diet-read">
            ${KN.util.raw(SLOTS.map((sl) => `
              <div class="diet-read-row">
                <span class="diet-read-name">${sl.label}</span>
                <b class="mono-num">${ai.slots[sl.id] == null ? "—" : ai.slots[sl.id].toLocaleString()}</b>
                <span class="diet-read-day">${ai.slots[sl.id] == null ? "書かれていません" : "kcal"}</span>
              </div>`).join(""))}
          </div>`));
      }
      host.append(node(html`
        <div class="diet-read">
          ${KN.util.raw(AI_SHOW.map((r) => `
            <div class="diet-read-row">
              <span class="diet-read-name">${r.label}</span>
              <b class="mono-num">${ai[r.key] == null ? "—" : ai[r.key].toLocaleString()}</b>
              <span class="diet-read-day">${ai[r.key] == null ? "読めませんでした" : r.unit}</span>
            </div>`).join(""))}
        </div>
      `));
      if (ai.analysis) {
        host.append(node(html`
          <div class="field">
            <span class="field-label">その日の評価</span>
            <div class="diet-read"><div class="diet-drink-row"><b>${ai.analysis}</b></div></div>
          </div>`));
      }
      if (ai.summed) host.append(node(html`
        <p class="diet-note">合計が無かったので、食品ごとの数を足しました。</p>`));
    }

    /* 貼った（打った）そばから読みます。読めた・読めないは下に出るので、
       押して確かめるボタンは要りません。読めない文をそのままにしても、
       いまの推計は消しません——**読めたときだけ**入れ替えます。 */
    const clearBtn = body.querySelector(".js-clear");
    let readTimer = 0;
    let said = "";
    function paintClear() { clearBtn.hidden = !aiTa.value.trim(); }

    function readNow() {
      const raw = aiTa.value.trim();
      paintClear();
      if (!raw) { ai = null; said = ""; paintAI(); return; }
      const res = readAiReply(raw);
      if (!res.found) { paintAI(); return; }
      ai = { ...res, raw, at: new Date().toISOString() };
      delete ai.found;
      paintAI();
      // 同じ中身で何度も言いません（打ちながらだと一文字ごとに鳴ります）。
      const nSlot = res.slots ? Object.keys(res.slots).filter((k) => res.slots[k] != null).length : 0;
      const line = res.foods.length
        ? `食品${res.foods.length}件${nSlot ? `・区分${nSlot}件` : ""}と合計を読み取りました`
        : (nSlot ? `区分${nSlot}件と合計を読み取りました` : "合計を読み取りました");
      if (line !== said) { said = line; KN.ui.toast(line); KN.motion.fire("select"); }
    }

    aiTa.addEventListener("input", () => {
      paintClear();
      clearTimeout(readTimer);
      readTimer = setTimeout(readNow, 180);
    });
    // 貼り付けは、打つのと違って一度で終わります。待たずに読みます。
    aiTa.addEventListener("paste", () => { clearTimeout(readTimer); setTimeout(readNow, 0); });

    clearBtn.addEventListener("click", () => {
      aiTa.value = "";
      ai = null;
      said = "";
      paintClear();
      paintAI();
      KN.ui.focusNow(aiTa);
      KN.motion.fire("select");
    });

    paintClear();
    paintAI();

    foot.querySelector(".js-save").addEventListener("click", () => {
      /* 打ち終えた直後（読み取りの一拍が来る前）に押されることがあります。
         そのときのために、保存の前にもう一度だけ読みます。 */
      clearTimeout(readTimer);
      if (aiTa.value.trim() && (!ai || ai.raw !== aiTa.value.trim())) {
        const res = readAiReply(aiTa.value);
        if (res.found) { ai = { ...res, raw: aiTa.value.trim(), at: new Date().toISOString() }; delete ai.found; }
      }
      if (!aiTa.value.trim()) ai = null;
      const rec = store.dayMemo(day);
      store.setDayMemo(day, rec ? rec.memo : "", handItems.concat(aiItem(ai)), ai);
      KN.motion.fire("save");
      h.close();
      render();
      KN.ui.toast("保存しました");
    });
  }

  /** クリップボードへ。断られたら false を返します（写すのは KN.util.copy 一か所）。 */
  function copyText(text) { return U.copy(text); }

  /* 気づいたことの絵。何の話かを、読む前に見せます。 */
  const FINDING_ICON = {
    change:        "trend",
    "steps-weeks": "steps",
    "kcal-weeks":  "flame",
    sleep:         "moon",
    weekend:       "sun",
    weekday:       "calendar",
    "walk-sleep":  "steps",
    "busy-urge":   "calendar",
    "dinner-time": "clock",
    pfc:           "meal",
    balance:       "flame",
    expenditure:   "flame",
    slot:          "meal",
    dinner:        "moon",
    fiber:         "heart",
    drink:         "drink",
    "drink-sleep": "bed",
    "urge-cause":  "clock",
    "urge-shift":  "trend",
    "urge-tried":  "sprout",
    meal:         "meal",
    clothed:       "scale",
  };

  /* ---------------- 気づいたこと ---------------- */

  function renderInsight(host) {
    /* 席をまたぐ気づき（H3）は insights.js から、からだの項目のあとに。 */
    const found = D.analyze(analysisWindow).concat(KN.insights.across(analysisWindow));
    const cov = D.coverage(analysisWindow);

    const sec = node(html`
      <div class="stack">
        <div class="section-title">${icon("sparkles")}気づいたこと</div>
        <div class="js-win"></div>
        ${found.length ? html`
          <div class="diet-findings">
            ${KN.util.raw(found.map((f) => `
              <div class="diet-finding is-${f.tone || "info"}">
                <span class="diet-finding-ico">${icon(FINDING_ICON[f.id] || "sparkles")}</span>
                <div class="diet-finding-text">
                  <b>${KN.util.escapeHtml(f.title)}</b>
                  <p>${KN.util.escapeHtml(f.text)}</p>
                </div>
              </div>`).join(""))}
          </div>
        ` : html`
          <div class="empty diet-empty">
            <div class="empty-text">まだ言えることがありません。<br>
              直近${cov.days}日：体重 ${cov.weight}日・食事 ${cov.meals}日・歩数 ${cov.steps}日</div>
          </div>`}
      </div>
    `);

    KN.ui.chipRow(sec.querySelector(".js-win"),
      [{ id: 14, label: "14日" }, { id: 30, label: "30日" }, { id: 90, label: "90日" }],
      { activeId: analysisWindow, onPick: (id) => { analysisWindow = Number(id); render(); } });

    host.append(sec);
  }

  /* ---------------- 体重を書く ---------------- */

  /* 量る条件。体重は、食前か食後かで1kg近く、着ているかいないかで0.5kg
     以上ふつうに動きます。同じ人の同じ日でも、条件が違えば別の数です。
     ここを書き留めておくと、あとで「増えた」と「着替えなかった」を
     分けて読めます。 */
  const MEAL_CHIPS = [
    { id: "before", label: "食前" },
    { id: "after", label: "食後" },
  ];
  /* 服装は重ね着の層（D.WEAR）を足し引きする札と「着衣なし」。何も押していなければ未記入。
     層を書いた日は、設定（目標の紙の「服の重さ」）の重さを線・平均から引く。 */

  /* 二桁打ったら、三桁目の前に小数点を入れます。体重も体脂肪率も
     「58.6」「13.2」の形にしかならないので、毎回「.」を探して打つのは
     ただの手数です。

     ただし**打ち消せる形**にします。三桁の整数（105kgなど）を書きたい
     ときに、こちらの都合で書けなくなるのは困ります——入った点を自分で
     消せば、その欄では以後もう入れません。 */
  /**
   * 三桁打ったら小数点を入れます（573 → 57.3）。
   *
   * next を渡すと、点を入れたところで**次の欄へ移ります**。体重を打ち終えた
   * 合図はその瞬間にはっきり出ているので、指を持ち上げて体脂肪の枠を狙う
   * 一手を省けます。自分で点を打った人（68.4）も同じ扱いにします——
   * 「打ち終えた」ことに変わりはないので。
   */
  function autoDecimal(input, next) {
    let stop = false;
    let hadDot = input.value.includes(".");
    const advance = () => {
      if (!next) return;
      /* 最後の欄（体脂肪）は移る先が無いので、キーボードを閉じます。
         打ち終えたのに鍵盤が残ると、下の保存ボタンが隠れたままになります。 */
      if (next === "close") { setTimeout(() => input.blur(), 60); return; }
      /* 一拍おきます。iOS はこの入力の直後にまだ自分の仕事（変換の確定や
         キーボードの差し替え）をしていて、その最中に focus を移すと
         移った先の枠にキャレットが乗りません。 */
      setTimeout(() => { if (!next.value) KN.ui.focusNow(next); }, 60);
    };
    input.addEventListener("input", (e) => {
      const v = input.value;
      const del = !!(e && e.inputType && e.inputType.indexOf("delete") === 0);
      if (del && hadDot && !v.includes(".")) stop = true;   // 点を自分で外した
      hadDot = v.includes(".");
      if (stop || del) return;
      if (hadDot) {
        // 自分で点を打って、小数第一位まで入った（68.4）。それも打ち終わり。
        if (/^\d{2,3}\.\d$/.test(v)) advance();
        return;
      }
      if (!/^\d{3}$/.test(v)) return;
      input.value = v.slice(0, 2) + "." + v.slice(2);
      hadDot = true;
      try { input.setSelectionRange(input.value.length, input.value.length); } catch (err) { /* type=number など */ }
      advance();
    });
  }

  /* iOS に閉じられたら、書きかけを戻す（ui.js の keepDraft・N8）。日付は欄にあるので、それも戻る。 */
  KN.ui.reopen("weight", (id) => {
    const w = id ? store.get().diet.weights.find((x) => x.id === id) : null;
    if (!id || w) openWeightSheet(w);
  });
  function openWeightSheet(existing, dayHint) {
    const w = existing || null;
    /* 新しく書くときは、前回と同じ条件を出しておきます。量る条件は
       ふつう毎日おなじなので、毎回二つ選ばせるのは手数の無駄。
       一度も選んでいなければ、どちらも未記入のままです。 */
    const seed = w || store.lastWeightCondition();
    let meal = seed.meal || null;
    let clothed = seed.clothed == null ? null : seed.clothed;
    let wear = clothed === true && Array.isArray(seed.wear) ? seed.wear.slice() : null;

    /* 何（体重・体脂肪）→ いつ（日付と時刻の札）→ 量ったとき・服装・メモ（畳まない。前回の条件が入っている）。 */
    const last = w ? null : store.latestWeight();
    const body = node(html`
      <div class="stack diet-form">
        <div class="field-row">
          <label class="field grow">
            <span class="field-label">体重 (kg)</span>
            <input class="input js-kg" inputmode="decimal" placeholder="${last ? String(last.kg) : ""}"
                   value="${w ? String(w.kg) : ""}">
          </label>
          <label class="field grow">
            <span class="field-label">体脂肪率 (%)</span>
            <input class="input js-fat" inputmode="decimal" placeholder="任意"
                   value="${w && w.fat != null ? String(w.fat) : ""}">
          </label>
        </div>
        <div class="field">
          <span class="field-label">量ったとき</span>
          <div class="seg js-meal" role="group" aria-label="量ったとき">
            ${KN.util.raw(MEAL_CHIPS.map((m) => `<button type="button" class="seg-btn" data-id="${m.id}">${m.label}</button>`).join(""))}
          </div>
        </div>
        <div class="field">
          <span class="field-label wear-head">服装<span class="wear-off js-wear-off"></span></span>
          <div class="seg js-clothed" role="group" aria-label="服装">
            <button type="button" class="seg-btn" data-id="no">着衣なし</button>
            <button type="button" class="seg-btn" data-id="yes">着衣あり</button>
          </div>
          <div class="wear-grid js-wear" hidden>
            ${KN.util.raw(D.WEAR.filter((L) => !L.old || (wear && wear.includes(L.id))).map((L) => `
            <button type="button" class="wear-tile" data-id="${L.id}">
              <span class="wear-ico">${icon(L.ico)}</span>
              <span class="wear-t"><span class="wear-name">${L.label}</span><span class="wear-g js-g"></span></span>
            </button>`).join(""))}
          </div>
          ${/* 服の重さ（g）。打つとその場で設定へ。 */""}
          <details class="diet-why js-wear-set" hidden>
            <summary>服の重さ (g)</summary>
            <div class="wear-set">
              ${KN.util.raw(D.WEAR.filter((L) => !L.old).map((L) => `
              <label class="field">
                <span class="field-label">${L.label}</span>
                <input class="input js-wg" data-key="${L.key}" inputmode="numeric" value="${store.get().diet.goal[L.key] == null ? "" : String(store.get().diet.goal[L.key])}">
              </label>`).join(""))}
            </div>
          </details>
        </div>
        <label class="field">
          <span class="field-label">メモ</span>
          <input class="input js-memo" value="${w ? w.memo : ""}">
        </label>
        ${w && w.source === "health" ? html`
          <p class="diet-note">ヘルスケアから入った記録です。直すと手入力になります。</p>` : ""}
      </div>
    `);

    const foot = node(html`
      <div class="btn-row">
        <button class="btn btn-primary js-save grow">${w ? "保存" : "追加"}</button>
      </div>
    `);

    /* いつ（日付・時刻）は頭の小さな字そのもの。押すと暦・車輪。 */
    const hero = KN.ui.recHero({ ico: "scale", ink: "var(--c-ai)", title: w ? "体重を直す" : "体重を記録" });
    hero.querySelector(".js-hero-cap").append(node(html`<span class="rec-cap">
      <input type="hidden" data-when="day" data-chips="past" class="input js-day" aria-label="日付" value="${w ? w.day : (dayHint || U.todayKey())}">
      <input type="hidden" data-when="time" data-clear class="input js-time" aria-label="時刻" value="${w && w.time ? w.time : U.nowTime()}">
    </span>`));
    KN.ui.whenFields(hero);
    const dayEl = hero.querySelector(".js-day"), timeEl = hero.querySelector(".js-time");
    const h = KN.ui.sheet({ title: w ? "体重を直す" : "体重を記録", hero, content: body, footer: foot, guard: true,
      draft: { kind: "weight", id: w ? w.id : null },
      menu: w ? KN.ui.delMenu(() => store.removeWeight(w.id), { sheet: () => h, after: render }) : null });
    const kgEl = body.querySelector(".js-kg");
    const fatEl = body.querySelector(".js-fat");
    // 体重を打ち終えたら、そのまま体脂肪へ。
    autoDecimal(kgEl, fatEl);
    autoDecimal(fatEl, "close");   // 打ち終えたら鍵盤を閉じる

    /* 食前｜食後の二つ。選んでいるほうをもう一度押すと未記入。 */
    const mealEl = body.querySelector(".js-meal");
    const paintMeal = () => mealEl.querySelectorAll(".seg-btn").forEach((el) => el.setAttribute("aria-pressed", String(el.dataset.id === meal)));
    mealEl.addEventListener("click", (e) => {
      const el = e.target.closest(".seg-btn");
      if (!el) return;
      meal = meal === el.dataset.id ? null : el.dataset.id;
      paintMeal(); KN.motion.fire("select");
    });
    /* 着衣なし｜着衣あり（食前｜食後と同じ形。もう一度押すと未記入）。ありのときだけ層の板と重さの畳みが出る。
       層は押すたびに着る・脱ぐ。全部外しても「着衣あり」のまま（層なしは引かない。前からの記録と同じ）。 */
    const clothEl = body.querySelector(".js-clothed");
    const wearEl = body.querySelector(".js-wear");
    const setEl = body.querySelector(".js-wear-set");
    const paintWear = () => {
      const day = dayEl.value;
      clothEl.querySelectorAll(".seg-btn").forEach((el) => el.setAttribute("aria-pressed",
        String(el.dataset.id === "yes" ? clothed === true : clothed === false)));
      wearEl.hidden = setEl.hidden = clothed !== true;
      wearEl.querySelectorAll(".wear-tile").forEach((el) => {
        const id = el.dataset.id;
        el.setAttribute("aria-pressed", String(!!(wear && wear.includes(id))));
        const kg = D.wearKg({ day, clothed: true, wear: [id] });
        el.querySelector(".js-g").textContent = kg ? `${Math.round(kg * 1000)}g` : "";
      });
      /* 引く重さ。量っていない層があれば出さない（引かない）。 */
      const off = D.wearKg({ day, clothed, wear });
      body.querySelector(".js-wear-off").textContent = off ? `−${off.toFixed(2).replace(/0$/, "")}kg` : "";
    };
    clothEl.addEventListener("click", (e) => {
      const el = e.target.closest(".seg-btn");
      if (!el) return;
      const v = el.dataset.id === "yes";
      clothed = clothed === v ? null : v;
      if (clothed !== true) wear = null;
      paintWear(); KN.motion.fire("select");
    });
    wearEl.addEventListener("click", (e) => {
      const el = e.target.closest(".wear-tile");
      if (!el) return;
      const id = el.dataset.id;
      const on = new Set(wear || []);
      const L = D.WEAR.find((x) => x.id === id);
      if (on.has(id)) on.delete(id);
      else {
        if (L && L.group) D.WEAR.forEach((x) => { if (x.group === L.group || (x.old && L.group === "pajama")) on.delete(x.id); });
        on.add(id);
      }
      wear = D.WEAR.map((L) => L.id).filter((x) => on.has(x));
      if (!wear.length) wear = null;
      clothed = true;
      paintWear(); KN.motion.fire("select");
    });
    setEl.addEventListener("input", (e) => {
      const f = e.target.closest(".js-wg");
      if (!f) return;
      const n = parseFloat(String(f.value).normalize("NFKC").replace(/[^\d.]/g, ""));
      store.setGoal({ [f.dataset.key]: n > 0 ? Math.min(5000, Math.round(n)) : null });
      paintWear();
    });
    hero.addEventListener("change", paintWear);   // 前の記録の「パジャマ」は日付が夏冬をまたぐと重さが変わる
    paintMeal();
    paintWear();

    foot.querySelector(".js-save").addEventListener("click", () => {
      /* 全角の「６３．５」も読む（NFKC）。全角の三桁「６３０」は
         打つあいだの autoDecimal を通らないので、ここで同じく 63.0 に。 */
      let kgText = String(kgEl.value).normalize("NFKC").replace(/[^\d.]/g, "");
      if (/^\d{3}$/.test(kgText)) kgText = `${kgText.slice(0, 2)}.${kgText.slice(2)}`;
      const val = parseFloat(kgText);
      if (!(val > 0)) { KN.ui.toast("体重を入れてください"); return; }
      // 体脂肪も同じ（全角・三桁）。百を超えないので三桁はいつも小数。
      let fatText = String(fatEl.value).normalize("NFKC").replace(/[^\d.]/g, "");
      if (/^\d{3}$/.test(fatText)) fatText = `${fatText.slice(0, 2)}.${fatText.slice(2)}`;
      const fatRaw = parseFloat(fatText);
      const patch = {
        day: dayEl.value || U.todayKey(),
        time: timeEl.value || null,
        kg: val,
        fat: Number.isFinite(fatRaw) && fatRaw > 0 ? fatRaw : null,
        memo: body.querySelector(".js-memo").value.trim(),
        meal, clothed, wear,
        // 手が入ったものは手が入ったものです。次の取り込みで機械の値に
        // 戻されないよう、出どころを書き換えます。
        source: "manual",
      };
      if (w) store.updateWeight(w.id, patch);
      else store.addWeight(patch);
      KN.motion.fire("save");
      h.close();
      render();
      KN.ui.toast(w ? "直しました" : "記録しました");
    });
  }

  /* ---------------- 食事を書く ---------------- */

  function openMealSheet(existing, slotHint) {
    const meal = existing || null;
    let items = meal ? meal.items.map((i) => ({ ...i })) : [];
    let slot = meal ? meal.slot : (slotHint || guessSlot());

    const body = node(html`
      <div class="stack">
        <div class="js-slots"></div>
        <div class="field-row">
          <label class="field grow">
            <span class="field-label">日付</span>
            <input type="hidden" data-when="day" class="input js-day" value="${meal ? meal.day : U.todayKey()}">
          </label>
          <label class="field grow">
            <span class="field-label">時刻</span>
            <input type="hidden" data-when="time" data-clear class="input js-time" value="${meal && meal.time ? meal.time : U.nowTime()}">
          </label>
        </div>

        <label class="field">
          <span class="field-label">食べたもの</span>
          <div class="input-group">
            <input class="input js-food" placeholder="例：ご飯150g / 卵2個 / 鶏むね肉100g"
                   autocomplete="off" spellcheck="false" enterkeyhint="enter">
            <button class="btn btn-primary btn-sm js-add">${icon("plus")}</button>
          </div>
        </label>
        <div class="js-suggest"></div>
        <p class="diet-note">出典：${KN.foodData.SOURCE}</p>

        <div class="js-items"></div>
        <div class="js-total"></div>

        <label class="field">
          <span class="field-label">メモ</span>
          <input class="input js-memo" placeholder="任意" value="${meal ? meal.memo : ""}">
        </label>
      </div>
    `);

    const foot = node(html`
      <div class="btn-row">
        <button class="btn btn-primary js-save grow">${meal ? "保存" : "追加"}</button>
      </div>
    `);

    KN.ui.whenFields(body);
    const h = KN.ui.sheet({ title: meal ? "食事を直す" : "食事を記録", content: body, footer: foot, guard: true,
      menu: meal ? KN.ui.delMenu(() => store.removeMeal(meal.id), { sheet: () => h, after: render }) : null });

    KN.ui.chipRow(body.querySelector(".js-slots"), SLOTS, {
      activeId: slot,
      onPick: (id) => { slot = id; KN.ui.chipRow(body.querySelector(".js-slots"), SLOTS, { activeId: slot, onPick: () => {} }); },
    });

    const foodEl = body.querySelector(".js-food");
    const itemsEl = body.querySelector(".js-items");
    const totalEl = body.querySelector(".js-total");
    const sugEl = body.querySelector(".js-suggest");

    function paint() {
      itemsEl.innerHTML = "";
      if (!items.length) {
        itemsEl.append(node(html`<p class="diet-note">まだ何も入っていません。</p>`));
      } else {
        const rows = node(html`<div class="rows diet-items"></div>`);
        items.forEach((it, i) => {
          const row = node(html`
            <div class="row">
              <button class="row-main js-edit">
                <span class="row-title">${it.name}${it.estimated ? html`<span class="badge badge-muted">推定</span>` : ""}</span>
                <span class="row-sub">${it.grams != null ? `${Math.round(it.grams)}g ・ ` : ""}P${it.p} F${it.f} C${it.c}</span>
              </button>
              <span class="row-value mono-num">${it.estimated ? "約" : ""}${it.kcal.toLocaleString()}</span>
              <button class="icon-btn js-drop" aria-label="外す">${icon("close")}</button>
            </div>
          `);
          row.querySelector(".js-drop").addEventListener("click", () => { items.splice(i, 1); paint(); });
          row.querySelector(".js-edit").addEventListener("click", () => editItem(i));
          rows.append(row);
        });
        itemsEl.append(rows);
      }

      const sum = items.reduce((a, i) => ({
        kcal: a.kcal + i.kcal, p: a.p + i.p, f: a.f + i.f, c: a.c + i.c,
      }), { kcal: 0, p: 0, f: 0, c: 0 });
      totalEl.innerHTML = "";
      totalEl.append(node(html`
        <div class="diet-total">
          <b class="mono-num">${Math.round(sum.kcal).toLocaleString()}</b><small>kcal</small>
          <span class="mono-num">P ${sum.p.toFixed(1)} ・ F ${sum.f.toFixed(1)} ・ C ${sum.c.toFixed(1)}</span>
        </div>
      `));
    }

    function editItem(i) {
      const it = items[i];
      const b = node(html`
        <div class="stack">
          <label class="field"><span class="field-label">名前</span>
            <input class="input js-n" value="${it.name}"></label>
          <div class="field-row">
            <label class="field grow"><span class="field-label">量 (g)</span>
              <input class="input js-g" inputmode="decimal" value="${it.grams == null ? "" : it.grams}"></label>
            <label class="field grow"><span class="field-label">kcal</span>
              <input class="input js-k" inputmode="numeric" value="${it.kcal}"></label>
          </div>
          <div class="field-row">
            <label class="field grow"><span class="field-label">P (g)</span>
              <input class="input js-p" inputmode="decimal" value="${it.p}"></label>
            <label class="field grow"><span class="field-label">F (g)</span>
              <input class="input js-f" inputmode="decimal" value="${it.f}"></label>
            <label class="field grow"><span class="field-label">C (g)</span>
              <input class="input js-c" inputmode="decimal" value="${it.c}"></label>
          </div>
          ${it.estimated ? html`<p class="diet-note">推定の数です。</p>` : ""}
        </div>
      `);
      const f = node(html`<button class="btn btn-primary btn-block">保存</button>`);
      const hh = KN.ui.sheet({ title: "数を直す", content: b, footer: f, guard: true });
      f.addEventListener("click", () => {
        const num = (sel, d) => {
          const v = parseFloat(String(b.querySelector(sel).value).replace(/[^\d.]/g, ""));
          return Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : 0;
        };
        const before = { kcal: it.kcal, p: it.p, f: it.f, c: it.c };
        it.name = b.querySelector(".js-n").value.trim() || it.name;
        const gv = parseFloat(String(b.querySelector(".js-g").value).replace(/[^\d.]/g, ""));
        it.grams = Number.isFinite(gv) && gv > 0 ? gv : null;
        it.kcal = num(".js-k", 0); it.p = num(".js-p", 1); it.f = num(".js-f", 1); it.c = num(".js-c", 1);
        // 数に手が入ったのなら、それはもう推定ではなくその人の申告です。
        if (it.estimated && (before.kcal !== it.kcal || before.p !== it.p || before.f !== it.f || before.c !== it.c)) {
          it.estimated = false;
          it.from = "user";
        }
        hh.close();
        paint();
      });
    }

    /** 一行を食品に当てて、明細に足します。 */
    function addLine(text) {
      const parsed = KN.foodData.parseLine(text);
      if (!parsed || !parsed.name) return false;
      const food = store.findFood(parsed.name);
      if (!food) {
        // 引けなかったものも捨てません。名前だけ入れて、数は本人に任せます。
        items.push({ name: parsed.name, grams: null, kcal: 0, p: 0, f: 0, c: 0, from: "manual", estimated: false, foodId: null });
        paint();
        KN.ui.toast(`「${parsed.name}」は表にありません。数を入れてください`);
        editItem(items.length - 1);
        return true;
      }
      const per100 = food.per !== "unit";
      let grams = KN.foodData.gramsOf(food, parsed.qty, parsed.unit);
      if (grams == null) {
        grams = KN.foodData.defaultServing(food);
        KN.ui.toast(`「${parsed.unit}」では数えられないので、${Math.round(grams)}gにしました`);
      }
      const nut = per100
        ? KN.foodData.nutrientsOf(food, grams)
        // 市販品などで「1個あたり」で登録されているものは、個数ぶん掛けます。
        : (() => {
            const q = parsed.qty == null ? 1 : parsed.qty;
            return { kcal: Math.round(food.kcal * q), p: Math.round(food.p * q * 10) / 10,
                     f: Math.round(food.f * q * 10) / 10, c: Math.round(food.c * q * 10) / 10 };
          })();
      items.push({
        name: food.name, grams: per100 ? Math.round(grams) : (food.unitGrams || null),
        kcal: nut.kcal, p: nut.p, f: nut.f, c: nut.c,
        from: food.kind === "base" ? "base" : food.kind,
        foodId: food.id, estimated: false,
      });
      paint();
      return true;
    }

    function commitInput() {
      const raw = foodEl.value;
      if (!raw.trim()) return;
      // 何行かまとめて貼られたら、行ごとに読みます。
      const lines = raw.split(/[\n,、]/).map((x) => x.trim()).filter(Boolean);
      lines.forEach(addLine);
      foodEl.value = "";
      sugEl.innerHTML = "";
      foodEl.focus();
    }

    body.querySelector(".js-add").addEventListener("click", commitInput);
    foodEl.addEventListener("keydown", (e) => {
      if (KN.util.isEnter(e)) { e.preventDefault(); commitInput(); }
    });

    /* 打っているそばから候補を出します。名前の部分だけで探すので、
       「ご飯150」まで打っても候補は消えません。 */
    foodEl.addEventListener("input", () => {
      const parsed = KN.foodData.parseLine(foodEl.value);
      const q = parsed ? parsed.name : "";
      sugEl.innerHTML = "";
      if (q.length < 1) return;
      const mine = store.get().diet.foods
        .filter((f) => U.foldKana(f.name).includes(U.foldKana(q))).slice(0, 3);
      const found = mine.concat(KN.foodData.search(q, 8)).slice(0, 8);
      if (!found.length) return;
      const row = node(html`<div class="chip-row diet-suggest"></div>`);
      found.forEach((f) => {
        const b = node(html`<button type="button" class="chip">${f.name}<span class="chip-count">${Math.round(f.kcal)}</span></button>`);
        b.addEventListener("click", () => {
          // 打った量はそのまま活かします——「とりむね200g」の「200g」は、
          // 候補を押した瞬間に消えていい情報ではありません。
          const tail = parsed && parsed.qty != null ? `${parsed.qty}${parsed.unit || "g"}` : "";
          U.putText(foodEl, f.name + tail, null, commitInput);
        });
        row.append(b);
      });
      sugEl.append(row);
    });

    foot.querySelector(".js-save").addEventListener("click", () => {
      const memo = body.querySelector(".js-memo").value.trim();
      if (!items.length && !memo) { KN.ui.toast("食べたものを入れてください"); return; }
      const patch = {
        day: body.querySelector(".js-day").value || U.todayKey(),
        time: body.querySelector(".js-time").value || null,
        slot, items, memo,
      };
      if (meal) store.updateMeal(meal.id, patch);
      else store.addMeal(patch);
      KN.motion.fire("save");
      h.close();
      render();
      KN.ui.toast(meal ? "直しました" : "記録しました");
    });

    paint();
  }

  /* ---------------- 目標を決める ---------------- */

  function openGoalSheet() {
    const g = store.get().diet.goal;
    const body = node(html`
      <div class="stack">
        <div class="field-row">
          <label class="field grow">
            <span class="field-label">身長 (cm)</span>
            <input class="input js-h" inputmode="decimal"
                   value="${g.heightCm == null ? "" : String(g.heightCm)}">
          </label>
          <label class="field grow">
            <span class="field-label">目標体重 (kg)</span>
            <input class="input js-tw" inputmode="decimal"
                   value="${g.targetKg == null ? "" : String(g.targetKg)}">
          </label>
        </div>
        <div class="field">
          <span class="field-label">目標日</span>
          <div class="date-row">
            <span class="date-cell">
              <input class="input js-td" type="hidden" data-when="far" value="${g.targetDay || ""}"
                     aria-label="目標日">
            </span>
            <button type="button" class="icon-btn js-td-clear" aria-label="目標日をはずす" hidden>
              ${icon("close")}
            </button>
          </div>
          <p class="diet-outlook js-td-est" hidden></p>
        </div>

        <div class="divider"></div>
        <div class="section-title">一日の目安</div>
        <div class="field-row is-4">
          <label class="field grow">
            <span class="field-label">kcal</span>
            <input class="input js-kcal" inputmode="numeric" value="${g.kcalTarget == null ? "" : String(g.kcalTarget)}">
          </label>
          <label class="field grow">
            <span class="field-label">P (g)</span>
            <input class="input js-p" inputmode="numeric" value="${g.pTarget == null ? "" : String(g.pTarget)}">
          </label>
          <label class="field grow">
            <span class="field-label">F (g)</span>
            <input class="input js-f" inputmode="numeric" value="${g.fTarget == null ? "" : String(g.fTarget)}">
          </label>
          <label class="field grow">
            <span class="field-label">C (g)</span>
            <input class="input js-c" inputmode="numeric" value="${g.cTarget == null ? "" : String(g.cTarget)}">
          </label>
        </div>
        <div class="js-suggest-box"></div>

        <div class="divider"></div>
        <div class="section-title">からだの目標</div>
        <div class="field-row">
          <label class="field grow">
            <span class="field-label">歩数</span>
            <input class="input js-steps" inputmode="numeric" placeholder="${STEPS_DEFAULT}"
                   value="${g.stepsTarget == null ? "" : String(g.stepsTarget)}">
          </label>
          <label class="field grow">
            <span class="field-label">総消費 (kcal)</span>
            <input class="input js-burn" inputmode="numeric" placeholder="${BURN_DEFAULT}"
                   value="${g.burnTarget == null ? "" : String(g.burnTarget)}">
          </label>
          <label class="field grow">
            <span class="field-label">睡眠 (時間)</span>
            <input class="input js-sleep" inputmode="decimal" placeholder="${SLEEP_DEFAULT / 60}"
                   value="${g.sleepTarget == null ? "" : String(Math.round(g.sleepTarget / 6) / 10)}">
          </label>
        </div>

        <label class="field">
          <span class="field-label">お酒の目安（純アルコール g/日）</span>
          <input class="input js-alc" inputmode="decimal" placeholder="20"
                 value="${g.alcoholG == null ? "" : String(g.alcoholG)}">
        </label>
        ${/* 平均・傾きを何日ぶんで均すか（まれな手順としてここへ畳む）。空なら7日。 */""}
        <details class="diet-why">
          <summary>平均と傾きの日数</summary>
          <div class="field-row">
            <label class="field grow">
              <span class="field-label">平均（日）</span>
              <input class="input js-avg-days" inputmode="numeric" placeholder="7" value="${g.avgWindowDays == null ? "" : String(g.avgWindowDays)}">
            </label>
            <label class="field grow">
              <span class="field-label">傾き（日）</span>
              <input class="input js-trend-days" inputmode="numeric" placeholder="7" value="${g.trendWindowDays == null ? "" : String(g.trendWindowDays)}">
            </label>
          </div>
        </details>
      </div>
    `);

    const foot = node(html`<button class="btn btn-primary btn-block js-save">保存</button>`);
    KN.ui.whenFields(body);
    const h = KN.ui.sheet({ title: "目標", content: body, footer: foot, guard: true });

    renderKcalSuggestion(body.querySelector(".js-suggest-box"), body);

    /* 目標日は決めなくてもかまいません。年月日のドラム（遠い日・U8）には空へ戻す
       手つきが無いので、外すための口を横に置きます。 */
    const tdEl = body.querySelector(".js-td");
    const tdClear = body.querySelector(".js-td-clear");
    /* H1：日を選ぶと「その日はおよそ◯kg」（今の傾きを延ばすだけ。見通しが立たなければ出さない）。 */
    const tdEst = body.querySelector(".js-td-est");
    const ol = D.outlook(D.weightSummary(30));
    function paintTargetDay() {
      if (tdClear) tdClear.hidden = !tdEl.value;
      const kg = ol && tdEl.value ? ol.kgOn(tdEl.value) : null;
      tdEst.hidden = kg == null;
      tdEst.textContent = kg == null ? "" : `その日はおよそ ${kg.toFixed(1)}kg`;
    }
    tdEl.addEventListener("change", paintTargetDay);
    if (tdClear) {
      tdClear.addEventListener("click", () => {
        tdEl.value = "";
        paintTargetDay();
        KN.motion.fire("select");
      });
    }
    paintTargetDay();

    foot.addEventListener("click", () => {
      const num = (sel) => {
        // 全角の数も（読めないと空になり、決めてあった目標が消える）
        const v = parseFloat(String(body.querySelector(sel).value).normalize("NFKC").replace(/[^\d.]/g, ""));
        return Number.isFinite(v) && v > 0 ? v : null;
      };
      store.setGoal({
        heightCm: num(".js-h"),
        targetKg: num(".js-tw"),
        targetDay: body.querySelector(".js-td").value || null,
        kcalTarget: num(".js-kcal"),
        pTarget: num(".js-p"),
        fTarget: num(".js-f"),
        cTarget: num(".js-c"),
        alcoholG: num(".js-alc"),
        stepsTarget: num(".js-steps"),
        burnTarget: num(".js-burn"),
        // 睡眠だけは「時間」で聞いて、分で持ちます（記録のほうが分なので）。
        sleepTarget: (() => { const hrs = num(".js-sleep"); return hrs == null ? null : Math.round(hrs * 60); })(),
        avgWindowDays: (() => { const n = num(".js-avg-days"); return n == null ? null : Math.min(90, Math.round(n)); })(),
        trendWindowDays: (() => { const n = num(".js-trend-days"); return n == null ? null : Math.min(90, Math.round(n)); })(),
      });
      h.close();
      render();
      KN.ui.toast("保存しました");
    });
  }

  /**
   * kcalの目安。年齢も性別も持っていないので、式では出しません——
   * 代わりに、この人のヘルスケアが実際に記録した消費から出します。
   * 実測が無ければ、この案内自体を出しません。
   */
  function renderKcalSuggestion(host, body) {
    const today = U.todayKey();
    const days = D.daysBetween(U.shiftDay(today, -13), today);
    const burn = days.map((d) => {
      const a = store.healthValue(d, "activeEnergy");
      const r = store.healthValue(d, "restingEnergy");
      return a != null && r != null ? a + r : null;
    }).filter((v) => v != null);
    if (burn.length < 3) return;

    const avg = Math.round(burn.reduce((a, b) => a + b, 0) / burn.length);
    const pace = D.neededPace();
    // 体脂肪1kgぶんの熱量はおよそ7,200〜7,700kcal。真ん中を採ります。
    const perKg = 7450;
    const deficit = pace != null ? Math.round((-pace * perKg) / 7) : null;
    const suggest = deficit != null ? Math.max(1200, avg - deficit) : null;

    /* 目安は押せる一つだけ（空の欄の字と目安の数で足りる）。 */
    if (suggest == null) return;
    const el = node(html`
      <div class="diet-suggest-box">
        <button class="btn btn-soft btn-sm js-use">目安 ${Math.round(suggest).toLocaleString()}kcal を入れる</button>
      </div>
    `);
    const use = el.querySelector(".js-use");
    if (use) use.addEventListener("click", () => {
      const k = Math.round(suggest);
      body.querySelector(".js-kcal").value = String(k);
      // PFCは、たんぱく質を体重×1.6g、脂質を熱量の25%、残りを炭水化物に。
      // 減量中のよくある置き方で、そう決めたことは画面にも書いてあります。
      const last = store.latestWeight();
      if (last) {
        const p = Math.round(last.kg * 1.6);
        const f = Math.round((k * 0.25) / 9);
        const c = Math.max(0, Math.round((k - p * 4 - f * 9) / 4));
        body.querySelector(".js-p").value = String(p);
        body.querySelector(".js-f").value = String(f);
        body.querySelector(".js-c").value = String(c);
        KN.ui.toast("P=体重×1.6g、F=熱量の25%、残りをCにしました");
      }
    });
    host.append(el);
  }

  /* ---------------- ヘルスケアの取り込み ----------------

     ここは説明の画面でもあります。iPhoneのヘルスケアはWebアプリからは
     読めないので、あいだにショートカットを一つ挟むことになる——その
     「なぜ」と「どうやって」を、外のどこかではなくここに置きます。

     並べる順は、作る順です。まず手で一行打って動くのを見て、それから
     その一行を機械に書かせる。16個のアクションを先に並べてから動かない
     理由を探すのは、いちばん心の折れる順番なので。 */

  /* 見本の日は開いた日（読み込んだ日に焼き込むと、開きっぱなしで日をまたいだとき前の日へ入る）。 */
  const sampleMin = () => ["day=" + U.todayKey(), "steps=8432", "sleep=7:12"].join("\n");

  const shortcutSample = () => [
    "くらしノート健康データ v1",
    "day=" + U.todayKey(),
    "steps=8432",
    "distance=6.1km",
    "activeEnergy=430",
    "restingEnergy=1520",
    "sleep=7:12",
    "weight=68.4",
    "bodyFat=21.3",
    "heartRate=62",
    "workout=ウォーキング,42,210",
  ].join("\n");

  const keyHelp = () => [
    ["steps", "歩数", "8432"],
    ["distance", "歩行距離", "6.1km / 6100m"],
    ["activeEnergy", "アクティブエネルギー", "430"],
    ["restingEnergy", "安静時エネルギー", "1520"],
    ["sleep", "睡眠", "7:12 / 432 / 7時間12分"],
    ["weight", "体重", "68.4"],
    ["bodyFat", "体脂肪率", "21.3"],
    ["heartRate", "心拍数", "62"],
    ["workout", "ワークアウト", "ウォーキング,42,210"],
    ["day", "どの日のぶんか", U.todayKey()],
    ["source", "どの機械のぶんか", "Apple Watch"],
  ];

  function openSyncSheet() {
    const sync = store.get().diet.sync;
    /* 取り込む口を先に。手順は一度組めば読まないので、その下へ。 */
    const body = node(html`
      <div class="stack">
        <div class="rows">
          <button class="row js-relay">
            <span class="row-main">
              <span class="row-title">中継所から取り込む</span>
              ${KN.healthRelay.configured() ? "" : html`<span class="row-sub">未設定</span>`}
            </span>
            <span class="row-chevron">${icon("download")}</span>
          </button>
          <button class="row js-paste">
            <span class="row-main">
              <span class="row-title">コピーしたものを取り込む</span>
            </span>
            <span class="row-chevron">${icon("chevron")}</span>
          </button>
          <button class="row js-file">
            <span class="row-main">
              <span class="row-title">ファイルから取り込む</span>
              <span class="row-sub">テキストや JSON</span>
            </span>
            <span class="row-chevron">${icon("chevron")}</span>
          </button>
        </div>
        <div class="js-got"></div>
        ${sync.lastAt ? html`<p class="diet-note">最後の取り込み：${U.formatStamp(sync.lastAt)}</p>` : ""}
        ${sync.lockedAt ? html`
          <p class="diet-note is-warn">
            ${U.formatStamp(sync.lockedAt)} の便は、iPhone のロック中で読めなかったので取り込んでいません。
          </p>
          <details class="set-more">
            <summary>ロック中でも取れるようにする</summary>
            <ol class="diet-steps">
              <li>オートメーションの<b>「実行前に尋ねる」を切り</b>、時刻を<b>ふだん端末を使う時間</b>に寄せる</li>
              <li>先頭に<b>「待機 30秒」→ もう一度ヘルスサンプルを検索</b>を足す</li>
              <li><b>「If 歩数 が 0 でない」</b>で囲み、読めなかった日は送らない</li>
            </ol>
          </details>` : ""}

        <div class="divider"></div>
        <div class="section-title">① 手で試す</div>
        <p class="diet-note">打つと、読めたものがその場に出ます。</p>
        <textarea class="textarea js-t" rows="4" spellcheck="false"
                  autocapitalize="off" autocorrect="off">${sampleMin()}</textarea>
        <div class="js-preview"></div>
        <button class="btn btn-primary btn-block js-take">これを取り込む</button>

        <div class="divider"></div>
        <div class="section-title">② ショートカットに書かせる</div>
        <p class="diet-note">まず「歩数」だけで作り、動いたら足していきます。</p>
        <ol class="diet-steps">
          <li>「ショートカット」アプリ →「＋」で新規作成</li>
          <li><b>「ヘルスサンプルを検索」</b>を追加。
            <b>種類</b>を「歩数」、<b>フィルタ</b>を「開始日」が「今日」に</li>
          <li><b>「統計を計算」</b>を追加。<b>合計</b>を選び、対象は上の結果</li>
          <li><b>「テキスト」</b>を追加して、こう打つ：<br>
            <code>steps=</code> と打ち、その右に一つ前の結果の変数を差し込む</li>
          <li><b>「クリップボードにコピー」</b>を追加</li>
          <li>実行 → このアプリに戻って、上の<b>「コピーしたものを取り込む」</b></li>
        </ol>
        <p class="diet-note">「テキスト」は一つにまとめ、行ごとに並べます。全部そろうとこうなります。</p>
        <pre class="diet-code">${shortcutSample()}</pre>
        <button class="btn btn-soft btn-sm js-copy">この形をコピー</button>
        <p class="diet-note">
          オートメーション（毎朝7時など）に登録すると楽です。
          <b>ロック中はヘルスケアを読めない</b>ので、ふだん端末を触っている時間に。
        </p>

        <div class="divider"></div>
        <div class="section-title">③ 中継所でコピーも省く</div>
        <p class="diet-note">
          最後を<b>「URLの内容を取得」（POST）</b>に変えると、開いたときに自動で入ります。
          ${KN.healthRelay.configured()
            ? html`いまの中継所：<b>${KN.healthRelay.host()}</b>`
            : html`建て方は<b>設定 → health → 取り込み → 中継所</b>。`}
        </p>

        <div class="divider"></div>
        <div class="section-title">書ける言葉</div>
        <div class="diet-keys">
          ${KN.util.raw(keyHelp().map(([k, name, ex]) => `
            <div class="diet-key">
              <code>${k}</code>
              <span class="diet-key-name">${name}</span>
              <span class="diet-key-ex">${KN.util.escapeHtml(ex)}</span>
            </div>`).join(""))}
        </div>
        <p class="diet-note">同じ種類が何行もあれば合計します。JSON も読めます。</p>
        <details class="set-more">
          <summary>歩行距離が二重になるとき</summary>
          <p>Apple Watch と iPhone の両方を足すと倍近くになります。<code>source=</code> で分けて送れば、Apple Watch のほうを採ります。</p>
          <pre class="diet-code">source=Apple Watch
distance=7.8km
source=iPhone
distance=6.0km</pre>
        </details>
      </div>
    `);

    const h = KN.ui.sheet({ title: "ヘルスケアから取り込む", content: body });

    const done = (res) => {
      let msg = KN.healthSync.describe(res);
      KN.ui.toast(msg);
      if (res && res.ok) { h.close(); render(); }
    };

    /* ① 打つそばから「何が読めたか」を出します。ショートカットを直すのは
       だいたいここで、返ってくるのが「取り込めませんでした」の一言だけだと、
       どの行が悪いのか永久に分かりません。 */
    const ta = body.querySelector(".js-t");
    const pv = body.querySelector(".js-preview");
    function paintPreview() {
      const res = KN.healthSync.preview(ta.value);
      pv.innerHTML = "";
      if (!res.ok) {
        pv.append(node(html`<p class="diet-note is-warn">${res.error}</p>`));
        return;
      }
      pv.append(node(html`
        <div class="diet-read">
          ${KN.util.raw(res.rows.map((r) => `
            <div class="diet-read-row">
              <span class="diet-read-name">${r.label}</span>
              <b class="mono-num">${KN.util.escapeHtml(r.value)}</b>
              <span class="diet-read-day">${KN.util.escapeHtml(U.formatDay(r.day))}
                ${r.extra ? "・" + KN.util.escapeHtml(r.extra) : ""}</span>
            </div>`).join(""))}
          ${res.unknown ? `<p class="diet-note">読めなかった行が ${res.unknown} 行あります。</p>` : ""}
        </div>
      `));
    }
    ta.addEventListener("input", paintPreview);
    paintPreview();

    body.querySelector(".js-take").addEventListener("click", () => {
      done(KN.healthSync.importText(ta.value));
    });
    /* 「中継所から取り込む」。自動のときと違って、ここでは黙りません——
       押したのに何も言われないのが、いちばん困ります。 */
    body.querySelector(".js-relay").addEventListener("click", () => {
      if (!KN.healthRelay.configured()) {
        KN.ui.toast("設定 → health → 取り込み → 中継所 でURLを入れてください");
        return;
      }
      const btn = body.querySelector(".js-relay");
      btn.disabled = true;
      // 押したのだから、見張りの間隔も最初（1分）へ戻します。
      // force：自動を切ってあっても、自分で押したぶんは取りに行きます。
      KN.healthRelay.pullNow({ force: true }).then((res) => {
        if (res.text != null) showGot(res.text);
        if (res.ok) { done(res); return; }
        if (res.text != null) {          // 受け取れたが、中身が読めなかった
          ta.value = res.text;
          paintPreview();
        }
        KN.ui.toast(res.error || "取り込めませんでした");
      }).catch((err) => {
        KN.ui.toast("中継所につなげませんでした（" + (err && err.message || err) + "）");
      }).finally(() => { btn.disabled = false; });
    });

    /* 「コピーしたものを取り込む」。
       読めればそのまま、読めなければ **貼り付けの欄** に切り替えます。
       クリップボードのAPIは環境しだいで断られる道なので、断られたときに
       行き止まりを出すのではなく、必ず通る道へ案内します。 */
    body.querySelector(".js-paste").addEventListener("click", () => {
      /* 一度断られた端末で、毎日おなじ失敗を踏ませません。断られたことを
         覚えて、次からは貼り付けの欄をまっすぐ開きます（欄の中に、また
         自動で読めるか試す口を残してあります——iOSは変わるので）。 */
      if (store.get().settings.clipboardBlocked) {
        openPasteSheet({ why: "この端末では前に断られています" }, done);
        return;
      }
      KN.healthSync.importFromClipboard().then((res) => {
        // 読めた文字列は、うまくいってもいかなくても、そのまま見せます。
        if (res.text != null) showGot(res.text);
        if (res.ok) { done(res); return; }
        if (res.text != null) {
          // 読めたが、中身が取り込めなかった。①の欄に落として、どこが
          // 悪いのかを読み下しで見せます。
          ta.value = res.text;
          paintPreview();
          KN.ui.toast(res.error);
          return;
        }
        // そもそも読めなかった。覚えておいて、理由を添えて貼り付けの道へ。
        store.update((st) => { st.settings.clipboardBlocked = true; });
        openPasteSheet(res, done);
      });
    });

    /* 読めた文字列そのもの。加工しません——「取れているつもりで取れていない」
       を切り分けられるのは、生の中身だけです。 */
    function showGot(text) {
      const host = body.querySelector(".js-got");
      host.innerHTML = "";
      host.append(node(html`
        <div class="diet-got">
          <span class="diet-got-head">クリップボードから取得した文字列（${text.length}文字）</span>
          <pre>${text || "（空）"}</pre>
        </div>
      `));
    }
    body.querySelector(".js-file").addEventListener("click", () => {
      const input = node(html`<input type="file" accept=".txt,.json,text/plain,application/json" hidden>`);
      document.body.append(input);
      input.addEventListener("change", () => {
        const f = input.files && input.files[0];
        input.remove();
        if (!f) return;
        const r = new FileReader();
        r.onload = () => {
          const text = String(r.result || "");
          const res = KN.healthSync.importText(text);
          if (!res.ok) { ta.value = text.slice(0, 4000); paintPreview(); }
          done(res);
        };
        r.onerror = () => KN.ui.toast("ファイルを読めませんでした");
        r.readAsText(f);
      });
      input.click();
    });
    body.querySelector(".js-copy").addEventListener("click", () => {
      U.copy(shortcutSample());
      KN.ui.toast("コピーしました");
    });
  }

  /* 貼り付けの欄。iOSの「ペースト」はブラウザの権限を通らないので、
     APIが断られても必ず通ります。開いた瞬間に欄へ入れておき、
     長押しから一手で貼れるようにします。 */
  function openPasteSheet(diag, done) {
    const b = node(html`
      <div class="stack">
        <p class="diet-note">自動で読めませんでした。<b>下の欄を長押しして「ペースト」</b>してください。</p>
        <textarea class="textarea js-p" rows="4" spellcheck="false"
                  autocapitalize="off" autocorrect="off"
                  placeholder="ここに長押し →「ペースト」"></textarea>
        <div class="js-got2"></div>
        <div class="js-pv"></div>
        <button class="btn btn-primary btn-block js-take2">取り込む</button>
        <button class="btn btn-ghost btn-sm js-retry">自動で読めるか、もう一度試す</button>
        ${diag && diag.why ? html`
          <details class="diet-why">
            <summary>読み取れなかった理由</summary>
            <p class="diet-note">${diag.why}</p>
          </details>` : ""}
      </div>
    `);
    const h2 = KN.ui.sheet({ title: "貼り付けて取り込む", content: b });
    const ta2 = b.querySelector(".js-p");
    KN.ui.focusNow(ta2);

    function refresh() {
      const text = ta2.value;
      const got = b.querySelector(".js-got2");
      const pv = b.querySelector(".js-pv");
      got.innerHTML = "";
      pv.innerHTML = "";
      if (!text.trim()) return;
      got.append(node(html`
        <div class="diet-got">
          <span class="diet-got-head">貼り付けられた文字列（${text.length}文字）</span>
          <pre>${text}</pre>
        </div>
      `));
      const res = KN.healthSync.preview(text);
      if (!res.ok) {
        pv.append(node(html`<p class="diet-note is-warn">${res.error}</p>`));
        return;
      }
      pv.append(node(html`
        <div class="diet-read">
          ${KN.util.raw(res.rows.map((r) => `
            <div class="diet-read-row">
              <span class="diet-read-name">${r.label}</span>
              <b class="mono-num">${KN.util.escapeHtml(r.value)}</b>
              <span class="diet-read-day">${KN.util.escapeHtml(U.formatDay(r.day))}</span>
            </div>`).join(""))}
        </div>
      `));
    }

    // paste でも、キーボードで打っても、同じように読み直します。
    ta2.addEventListener("paste", () => setTimeout(refresh, 0));
    ta2.addEventListener("input", refresh);

    b.querySelector(".js-retry").addEventListener("click", () => {
      KN.healthSync.importFromClipboard().then((res) => {
        if (res.text != null) {
          // 読めた。次からはまた自動で読みにいきます。
          store.update((st) => { st.settings.clipboardBlocked = false; });
          ta2.value = res.text;
          refresh();
          if (res.ok) { h2.close(); done(res); return; }
          KN.ui.toast(res.error);
          return;
        }
        KN.ui.toast(res.why || res.error);
      });
    });

    b.querySelector(".js-take2").addEventListener("click", () => {
      // 手入力とまったく同じ道。
      const res = KN.healthSync.importText(ta2.value);
      if (res.ok) h2.close();
      done(res);
    });
  }

  /* ---------------- タブを押したら、そのまま読む ----------------

     ダイエットを開くのは、たいてい「ショートカットを走らせた直後」です。
     だったら開いた時点で一度読みにいけば、押すボタンが一つ減ります。

     三つだけ気をつけます。

       1. **黙って失敗する。** クリップボードに買い物のURLが入っている日の
          ほうが多いので、読めなかった・健康データでなかったときは何も
          言いません。知らせるのは入ったときだけ。
       2. **同じものを何度も知らせない。** 一度読んだ中身は覚えておいて、
          変わっていなければ触りません（タブを行き来するたびに
          「1件を更新」と出るのは、報告ではなく騒音です）。
       3. **切れる。** クリップボードを覗く動きなので、設定で止められます。

     読み取りそのものはタブを押した一拍のうちに始めます——そこを外すと、
     ブラウザは「操作のない読み取り」として断ります。

     中継所を設定してあれば、まずそちらを覗きます。クリップボードと違って
     こちらは操作の一拍を必要としないので、非同期でも構いません。中継所に
     届いていなければ、これまでどおりクリップボードを見にいきます——
     どちらか一方に寄せると、片方しか使っていない日に取りこぼします。 */

  let lastAuto = "";

  /** タブを押した一拍のうちに呼ばれます（app.js の show から）。 */
  function onEnter() {
    kbRoom = 0;
    putKbRoom();
    const st = store.get().settings;
    if (st.dietAutoSync === false) return;
    /* 中継所は「操作のうち」に縛られないので、先に走らせて構いません。
       ただしクリップボードの読み取りは一拍のうちに始める必要があるので、
       中継所の返事を待たずに、同じ拍で並べて始めます。

       **覗き続けているのは health-relay.js の見張り**で、この画面ではあり
       ません（開いていない画面にも届くように移しました）。ここで呼ぶのは、
       開いたその瞬間の一度ぶんです。 */
    KN.healthRelay.pullNow();
    /* 中継所を設定してあれば、クリップボードは覗きません（iOSが毎回
       「ペースト」のふきだしを出すため）。手で貼る取り込みは残ります。 */
    if (KN.healthRelay.configured()) return;
    if (st.clipboardBlocked) return;
    const state = KN.healthSync.clipboardState();
    if (!state.api) return;

    KN.healthSync.readClipboard().then((text) => {
      if (text == null) return;                 // 読めなかった：黙って引く
      if (text === lastAuto) return;            // さっきと同じ中身
      // 健康データの形をしていなければ、触りません。
      const look = KN.healthSync.preview(text);
      if (!look.ok) return;
      lastAuto = text;
      const res = KN.healthSync.importText(text);
      if (!res.ok) return;
      if (!res.added && !res.updated) return;   // 何も変わらなかった
      render();
      KN.ui.toast("ヘルスケア：" + KN.healthSync.describe(res));
    }).catch(() => { /* 黙って引く */ });
  }

  /* ---------------- ロック中に走ったショートカットのこと ----------------

     iPhoneがロックされているあいだ、HealthKit は暗号化されたままで読めません。
     一時間おきのオートメーションはそこに当たることがあって、ショートカットは
     "Protected health data is inaccessible" を返すか、0 を並べて送ってきます。

     それを取り込めば、その日の歩数も睡眠も 0 で塗り替わります。だから
     **入れません**（health-sync.js が断ります。記録は動きません）。 */

  /* ---------------- ＋ ---------------- */

  function dockButton() {
    const fab = node(html`
      <div class="quick-add">
        <button class="add-fab js-open-add" aria-label="記録する" aria-haspopup="menu">${icon("plus")}</button>
      </div>
    `);
    /* ＋ から始められることは三つあります。いちばん多いのは食事ですが、
       からだ も 体重 も、これまでは画面を探して該当の枠を押しにいくしか
       ありませんでした——押したその場に三つ並べます（使う回数の多い順）。 */
    fab.querySelector(".js-open-add").addEventListener("click", (e) => {
      e.stopPropagation();
      KN.app.fabMenu(e.currentTarget, [
        { label: "今日の食事", icon: "meal", onPick: () => openMealMemoSheet(writeDay()) },
        { label: "今日のからだ", icon: "steps", onPick: () => openBodySheet(writeDay()) },
        { label: "体重", icon: "scale", onPick: () => openWeightSheet(null, writeDay()) },
      ]);
    });
    return fab;
  }

  KN.screens = KN.screens || {};
  /* 他のタブで日が動いていたら、その日を引き取ります（util の dayShare。
     席を移るとき app.js の show() が置いていきます）。暦の月もその日へ。 */
  let dayVer = 0;
  function takeSharedDay() {
    const t = U.dayShare.take(dayVer);
    dayVer = t.ver;
    if (!t.day || t.day === curDay()) return;
    viewDay = t.day === U.todayKey() ? null : t.day;
    const d = U.dayDate(t.day);
    const now = U.dayDate(U.todayKey());
    calMonth = (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth())
      ? null : { year: d.getFullYear(), month: d.getMonth() };
  }

  KN.screens.diet = { mount, render: renderOutside, dockButton, onEnter, day: curDay,
    // 設定やテストから開けるように
    openWeightSheet, openMealSheet, openMealMemoSheet, openAiSheet, openGoalSheet, openSyncSheet, openDrinkSheet,
    // 前の名前でも開けるように（設定や、外から呼んでいるところのため）
    openMemoSheet: openMealMemoSheet,
    // 聞き方と読み取りは、画面を通さずに確かめられるように出しておきます。
    aiPrompt, readAiReply };
})();
