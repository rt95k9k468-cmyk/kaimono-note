/* =========================================================
   くらしノート — daily

   買い物は「何を買う」、やることは「いつまでに何をする」を答えます。
   ここが答えるのは **「あの月は、どんな月だったか」** です。過去にしか
   向いていない画面で、締切も、次にやることも出てきません。

   だから、この画面には **測るものが一つもありません**。目標も、達成率も、
   何日続いたかも、先月より多いか少ないかも出しません。積み上がったものを
   置いておくと、後から読み返せる——それだけの場所です。

   一画面に、ずっと四つ並びます（種はお気に入り・完了の印・並び替えで見つかる）。

     ①こよみ        … 他のタブと同じ作り（週／月・フリック・輪）
     ②月の積み上がり … その月の内訳。数だけを言うので、常に短く
     ③Daily Log     … その日あったこと・したこと。一、二行
     ④積み上げ項目   … 読書・学習・種・達成・変化。並び替えとお気に入り付き

   カレンダーは、やること・ダイエットと**同じコード**にしてあります
   （置き場所と印だけを変えて三つ目を足す、という前二つと同じやり方です）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const U = KN.util;
  const { html, node, icon } = U;
  const store = KN.store;

  /* 日記の本文を、いま読める・書けるか（js/diary-idb.js の body()）。
     "loading" は開いた直後の一瞬（写しとの突き合わせの途中）で、本文を
     書かせない・書き出させない。"off" は大きな保存場所を読めなかった日で、
     本文だけ「読めません」と出して書かせない（docs/storage.md）。 */
  const diaryBody = () => (KN.diaryIdb ? KN.diaryIdb.body() : "ok");
  const UNREAD = "読めません";
  const MISSING = "本文が見つかりません";
  /* notes へ移って開いた紙を閉じたら、ここへ帰る。 */
  function backHere() { if (KN.app.activeScreen() === "notes") KN.app.showScreen("archive"); }
  /** 本文を元から外した行（store.memoOut。docs/storage.md の「段2の案」）の、
      本文の欄に出す字。印の行でなければ null。印の行は本文のある日です
      ——写しから戻る前は「読み込み中」、写しにも無ければ「本文が見つかりません」。 */
  function outText(d) {
    if (!store.memoOut(d)) return null;
    const b = diaryBody();
    return b === "loading" ? "読み込み中" : b === "off" ? UNREAD : MISSING;
  }
  /* 日記だけの鍵（js/lock.js）。閉じているあいだ本文は出さず、読む・写す手前で開けてもらう。 */
  const diaryShut = () => !!(KN.lock && KN.lock.hides("diary"));
  const askDiary = () => (KN.lock ? KN.lock.ask() : Promise.resolve(true));
  const SHUT = html`<span class="arc-diary-shut">${icon("lock")}開ける</span>`;

  /** 本文に触る操作の前に。できないときは理由を言って true を返します。 */
  /* 頭の「日付」「育休完了まであと◯日」の行は、鍵が閉じていても出す（定型の字で、秘密が無い）。 */
  /* 育休の行は二つの形：「あと◯日」と、前の数え方を括弧に残した「あと◯日（04.01を含めるとあと◯日）」（recountLeave）。 */
  const LEAVE_LINE = /^育休完了まであと\d+日(（04\.01を含めるとあと\d+日）)?$/;
  const STAMP_LINE = /^(\d{4}\.\d{1,2}\.\d{1,2}（[日月火水木金土]）)$/;
  const isStampLine = (l) => STAMP_LINE.test(l) || LEAVE_LINE.test(l);
  function stampHead(memo) {
    const out = [];
    for (const l of String(memo || "").split("\n")) {
      const t = l.trim();
      if (!t) continue;
      if (isStampLine(t)) out.push(t); else break;
    }
    return out;
  }
  function bodyBlocked() {
    const b = diaryBody();
    if (b === "ok") return false;
    if (b === "loading") {
      KN.ui.toast("日記を読み込んでいるところです");
    } else {
      const again = KN.diaryIdb.retry();
      KN.ui.toast(again ? "日記の保存場所を、もう一度読みにいっています"
        : "日記の本文を読めません");
    }
    return true;
  }

  let root = null;
  /* 暦の厚みを測り直す。mount が中身を入れます（render から呼びます）。 */
  let fitCalH = () => {};
  let calLater = () => {};
  let els = {};

  /* 見ている月。null は「今月」。 */
  let viewMonth = null;
  /* 日で絞っているとき、その日。null は「月ぜんぶ」。 */
  let viewDay = null;

  /** daily の見え方の設定。まとめてここから読みます（既定はぜんぶ「出す」）。 */
  const S = () => store.get().settings;

  const ymOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const curYm = () => viewMonth || ymOf(new Date());
  const ymParts = (ym) => ({ year: +ym.slice(0, 4), month: +ym.slice(5, 7) - 1 });
  const isThisMonth = () => curYm() === ymOf(new Date());
  /** 値が無ければ「-」。空欄をグレーの説明文で埋めない、という決めごとの担当。 */
  const orDash = (v) => (v == null || v === "" ? "-" : v);

  /** 見ている日。日を選んでいなければ、今日（その月でなければ月の頭）。 */
  const focusDay = () => viewDay || (isThisMonth() ? U.todayKey() : `${curYm()}-01`);
  let bound = null;   // めくっている最中の行き先（題と刷り色は紙より先に動く）
  /** 一日ぶんだけ出すか、月ぜんぶを並べるか。**既定は一日ぶん**。 */
  const oneDayLog = () => S().dailyScope !== "month";
  /* 日記を時刻ごとに見せるか（思考のホーム。既定は時刻ごと、設定で「一枚」。docs/thinking.md）。
     本文の形はどちらも同じ一つの文字。変わるのは見せ方と書く紙だけ。 */
  const chatView = () => S().diaryView !== "page";

  /* 他のタブで日が動いていたら、その日を引き取ります（util の dayShare。
     席を移るとき app.js の show() が置いていきます）。月もその日へ。 */
  let dayVer = 0;
  function takeSharedDay() {
    const t = U.dayShare.take(dayVer);
    dayVer = t.ver;
    if (!t.day || t.day === focusDay()) return;
    const today = U.todayKey();
    viewDay = t.day === today ? null : t.day;
    const ym = t.day.slice(0, 7);
    viewMonth = ym === ymOf(new Date()) ? null : ym;
  }

  /** クリップボードへ。断られたら false を返します（写すのは KN.util.copy 一か所）。 */
  function copyText(text) { return U.copy(text); }

  /** その日の日記・起床就寝・やること・買うもの・からだを一つの文に。日付は本文の頭の行（dailyStamp）、無ければ写しの頭にだけ足す
      （AI が「明日」を日記の日から数える。plan.md 取1）。
      dayFeed は済ませたものだけ（写さず引く）。見出しは「完了したこと」のように済んだと分かる言い方——AIが
      まだの予定と読まないように。 */
  const DIET_SLOTS = [
    { id: "breakfast", label: "朝食" },
    { id: "lunch", label: "昼食" },
    { id: "dinner", label: "夕食" },
    { id: "snack", label: "間食" },
  ];

  function dailyCopyText(day) {
    const cur = store.dayLog(day) || {};
    const blocks = [];
    /* よかったことの印は、ここで「よかった：」の字に（本文には書かない。KN.diaryPosts.outText）。 */
    const memo = KN.diaryPosts.outText((cur.memo || "").trim());
    if (!stampHead(cur.memo).some((l) => STAMP_LINE.test(l))) blocks.push(`${day.replace(/-/g, ".")}（${U.weekdayJa(day)}）`);
    if (memo) blocks.push(memo);
    const wx = KN.weather && KN.weather.of(day);
    if (wx) blocks.push(`気温 最高${wx.max}度 ・ 最低${wx.min}度（${wx.label}）`);
    if (cur.wake || cur.sleep) blocks.push(`起床 ${orDash(cur.wake)} ・ 就寝 ${orDash(cur.sleep)}`);
    const feed = store.dayFeed(day);
    const todos = feed.filter((f) => f.src === "todo");
    const items = feed.filter((f) => f.src === "item");
    if (todos.length) blocks.push(["完了したこと（この日にやり終えたもの）", ...todos.map((t) => `・${t.title}`)].join("\n"));
    if (items.length) blocks.push(["購入したもの（この日に買い終えたもの）", ...items.map((i) => `・${i.title}`)].join("\n"));

    /* からだは KN.diet.dayCard の値（ここで数えなおさない）。目標に対する割合は出さない（daily は評価しない）。何時時点かも
       添えない（画面が言う）。総消費・睡眠は一行ずつ内わけを括弧に（型は sleepStages。手で直した日は付けない）。 */
    const card = KN.diet.dayCard(day);
    const bodyParts = [];
    const n = (v) => Math.round(v).toLocaleString();
    const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ""}` : `${m}分`);
    if (card.weight && card.weight.kg != null) bodyParts.push(`体重 ${KN.diet.bodyKg(card.weight)}kg`);
    if (card.weight && card.weight.fat != null) bodyParts.push(`体脂肪率 ${card.weight.fat}%`);
    if (card.steps != null) bodyParts.push(`歩数 ${n(card.steps)}歩`);
    if (card.drinkTotals) bodyParts.push(`飲酒 純アルコール${card.drinkTotals.alcoholG}g`);
    const body = bodyParts.length ? [`・${bodyParts.join(" ・ ")}`] : [];
    if (card.burned != null) body.push(`・総消費 ${n(card.burned)}kcal（安静時 ${n(card.restingEnergy)}kcal、アクティブ ${n(card.activeEnergy)}kcal）`);
    if (card.sleep != null) {
      const st = cur.sleepStages, m = Math.round(card.sleep);
      const det = st && Math.abs((st.asleepMin || 0) - m) <= 1
        ? [["deep", "深い"], ["core", "コア"], ["rem", "レム"], ["awake", "覚醒"]].filter(([k]) => st[k] > 0).map(([k, l]) => `${l} ${hm(Math.round(st[k]))}`) : [];
      body.push(`・睡眠 ${Math.floor(m / 60)}時間${String(m % 60).padStart(2, "0")}分${det.length ? `（${det.join("、")}）` : ""}`);
    }
    if (body.length) blocks.push(["からだの記録", ...body].join("\n"));

    const mealLines = DIET_SLOTS
      .map((sl) => ({ ...sl, text: (store.slotMemo(day, sl.id) || "").trim() }))
      .filter((sl) => sl.text)
      .map((sl) => `・${sl.label}: ${sl.text}`);
    if (mealLines.length) blocks.push(["食べたもの（この日に食べ終えたもの）", ...mealLines].join("\n"));

    // 先の予定・長期タスクは写さない（この日の記録ではない）
    return blocks.join("\n\n");
  }

  /** その日へ移る。月をまたいでも暦がついてくるように、二つ一緒に動かします。 */
  function goToDay(day) {
    if (!day) return;
    viewMonth = String(day).slice(0, 7);
    viewDay = day;
    render();
    // 暦は上にあるので、押した位置から画面ごと頭へ戻します。
    if (root) root.scrollTo({ top: 0, behavior: KN.motion.smooth() });
  }

  /* ================================================================
     こよみ

     やること・ダイエットのカレンダーと、作りをそろえてあります
     （週⇄月・フリックで月送り・今日の赤丸・選んだ日の緑の輪）。
     新しく考えたのは「どの日にどの色の粒が乗るか」だけです。
     ================================================================ */

  const calOpen = () => store.calPrefs("archive").open;
  const calShown = () => store.calPrefs("archive").shown;

  function markWeek(sec, here) {
    const open = calOpen();
    const shown = calShown();
    sec.classList.toggle("is-week", !open);
    sec.classList.toggle("is-hidden", !shown);
    /* 「どれだけ開いているか」を一つの数（0＝週、1＝月）で持ちます。題の
       右の「›」の傾きも、隣の週の濃さも、これを見て決まります。指で
       引いているあいだは、この数が指について動きます（やることと同じ）。 */
    if (root) KN.util.setVar(root, "--cal-p", open ? "1" : "0");
    /* 「週／月」の札はここにありました。題（日付）を押す形に移したので、
       塗るものはもうありません——開いているかどうかは、題の右の「›」が
       回ることで言います（paintDayTitle）。 */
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
    const first = sec.querySelector(".cal-day");
    const hasHere = !!sec.querySelector(`.cal-day[data-day="${here}"]`);
    const anchor = hasHere ? here : (first ? first.dataset.day : here);
    const w = U.weekOf(anchor);
    sec.querySelectorAll(".cal-day").forEach((c) => {
      const k = c.dataset.day;
      c.classList.toggle("is-off-week", k < w.from || k > w.to);
    });
    const padsOn = !!first && first.dataset.day >= w.from && first.dataset.day <= w.to;
    sec.querySelectorAll(".cal-pad").forEach((c) => c.classList.toggle("is-off-week", !padsOn));
  }

  /** 画面の題に、いま見ている日を書きます（やること・ダイエットと同じ
      ひと組。書式は KN.util が持ちます）。

      「日を選んでいなければ月まで」という書き方をしていました。あれは
      月ぜんぶを縦に並べていたころの決めごとで、紙が一日ぶんになったいま、
      題だけ月を言うと**紙と題が違うことを言います**。日を選んでいない
      ときに紙が出しているのは focusDay()——そこを、そのまま題にします。 */
  function paintDayTitle() {
    // 帯は全タブで一つ。持ち主でないときに塗ると、よそのタブの題を上書きします。
    if (!els.dayRow || !mine()) return;
    KN.util.paintDayTitleInto(els.dayRow, bound || focusDay(), "押すと月を選ぶ");
    els.dayTitle.setAttribute("aria-expanded", String(calOpen()));
  }

  function shownMonth() {
    if (viewMonth) return ymParts(viewMonth);
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  }

  function calendar() {
    /* 見出しの行（月・年・「週」の札・‹ ›）は、まるごと上のバーへ移しました
       ——やることと同じ組みです。日付の題そのものが「押すと暦が開く」
       ボタンで、月をめくるのは横に払う手つき。

       「今月へ」の札は無くしました。隠れているあいだは場所を取らない
       ボタンでしたが、出た瞬間だけ暦の高さが伸びて、下の紙が押し下げ
       られていました。今月へ戻る道は、暦を送って探すことで足ります。 */
    const sec = node(html`<section class="cal"></section>`);
    /* 三層（曜日の行／伸び縮みする窓／その中のずらしと日のマス）は
       cal-peek.js が組みます。やることの暦と、同じものを使うためです。 */
    const grid = KN.calPeek.mount(sec).grid;

    /* 暦を横に払ったときの送りは、出しているものに合わせます——月ぜんぶ
       なら月、週だけならその週。手つきは三画面で分け合う一つ（js/cal-swipe.js）です。 */
    KN.calSwipe.wire({
      sec, grid,
      isWeek: () => !calOpen(),
      here: focusDay,
      step: stepWeek,
      monthGrid: monthGridFor,
      go: (delta) => { if (calOpen()) goMonth(delta); else goWeek(delta); },
    });
    return sec;
  }

  /** 週を送った先の日。先の週へも行けます。 */
  function stepWeek(delta) {
    return U.shiftDay(focusDay(), delta * 7);
  }

  /** その月ぶんの日のマス。隣の週を先に見せるために cal-swipe が呼びます
      （作りは四つの暦で一つ——KN.calGrid）。 */
  const monthGridFor = KN.calGrid.monthGridFor({
    live: () => els.cal, shown: () => shownMonth(), fill: (tmp, only) => fillCalendar(tmp, only),
  });

  /** 月を送ります。暦を払っても、紙を払っても、ここへ来ます。 */
  function goMonth(delta, quiet) {
    const m = shownMonth();
    const d = new Date(m.year, m.month + delta, 1);
    if (!quiet) KN.motion.fire("select");
    viewMonth = ymOf(d) === ymOf(new Date()) ? null : ymOf(d);
    viewDay = null;
    render();
    return true;
  }

  /** 週を送ります。暦が週だけを出しているとき、横に払うとここへ来ます。
      日を送る道と同じ `goDayTo` に乗せます——月をまたいでも暦がついて
      くる仕事は、もう向こうが持っているので。先の週へも行けます（先の紙は見るだけ）。 */
  function goWeek(delta) {
    const next = U.shiftDay(focusDay(), delta * 7);
    KN.motion.fire("select");
    goDayTo(next);
  }

  /* ---------------- 日へ飛ぶ ----------------

     題を押したときに開きます（題からふくらむ小窓）。題が言っているのは
     年月日と曜日なので、応えるのは**どの年月日へも**。

     面は三つ、**押すたびに一段ずつ寄る／引く**（日 → 月 → 年）。開いたときは
     いま見ている日の月の日の面——近くへは一手、遠くへは頭を押して引く。
     頭の字を押すと一段引き（月の一覧・年の一覧）、升目を押すと一段寄る。
     日を押せば閉じてその日へ。面を替えても小窓の大きさは変えない（升目の
     段が変わっても、帯の高さは一つ——CSS の `.mp-pane`）。先の日へも行けます
     （払う・暦と同じ）。 */
  function openDayPicker(o) {
    o = o || {};
    const today = U.todayKey();
    const here = focusDay();
    const at = U.dayDate(here) || new Date();
    let level = o.year ? "month" : "day";   // 棚の背表紙からは、その年の月ぜんぶ（構4b）
    let year = o.year || at.getFullYear();
    let month = at.getMonth();

    const body = node(html`
      <div class="stack gap-3">
        <div class="mp-head">
          <button type="button" class="icon-btn js-prev flip-x" aria-label="前へ">${icon("chevron")}</button>
          <button type="button" class="mp-year js-up"><span class="js-up-t"></span>${icon("chevron", "mp-up-i")}</button>
          <button type="button" class="icon-btn js-next" aria-label="次へ">${icon("chevron")}</button>
        </div>
        <div class="mp-pane js-pane"></div>
      </div>
    `);

    /* 一つを選ぶだけなので小窓。帯の暦より上に出す（lift）。 */
    const handle = KN.ui.popOver(o.anchor || els.dayTitle, { side: "left", label: "日を選ぶ", cls: "is-month", lift: true });
    handle.el.append(body);

    const pane = body.querySelector(".js-pane");
    const up = body.querySelector(".js-up");
    const yearsFrom = () => Math.floor(year / 12) * 12;
    const pad = (n) => String(n).padStart(2, "0");

    function cell(label, cls, onPick) {
      const c = node(html`<button type="button" class="mp-cell ${cls}">${label}</button>`);
      c.addEventListener("click", () => { KN.motion.fire("select"); onPick(); });
      return c;
    }

    function dayGrid() {
      const wrap = node(html`<div class="mp-days"></div>`);
      const wds = node(html`<div class="mp-grid is-day mp-wds" aria-hidden="true"></div>`);
      U.WEEKDAY_COLS.forEach((wd) => wds.append(node(html`
        <span class="mp-wd ${wd === 0 ? "is-sun" : (wd === 6 ? "is-sat" : "")}">${U.WEEKDAYS[wd]}</span>`)));
      const grid = node(html`<div class="mp-grid is-day"></div>`);
      const ym = `${year}-${pad(month + 1)}`;
      const logged = {};
      store.daysOfMonth(ym).forEach((d) => { logged[d.date] = true; });
      const lead = (new Date(year, month, 1).getDay() + 6) % 7;     // 月曜はじまり（暦と同じ）
      const last = new Date(year, month + 1, 0).getDate();
      for (let i = 0; i < lead; i++) grid.append(node(html`<span class="mp-blank"></span>`));
      for (let n = 1; n <= last; n++) {
        const key = `${ym}-${pad(n)}`;
        const wd = (lead + n - 1) % 7;
        const hol = KN.holiday ? KN.holiday.of(key) : null;
        const c = cell(String(n), `${key === here ? "is-here" : ""} ${key === today ? "is-now" : ""}
          ${hol || wd === 6 ? "is-sun" : (wd === 5 ? "is-sat" : "")} ${logged[key] ? "is-log" : ""}`, () => {
          handle.close();
          goDayTo(key);
        });
        if (key === here || key === today) c.dataset.ink = U.inkOf(key);
        c.setAttribute("aria-label", `${month + 1}月${n}日${key === today ? "（今日）" : ""}${logged[key] ? " 日記あり" : ""}`);
        grid.append(c);
      }
      wrap.append(wds, grid);
      return wrap;
    }

    function monthGrid() {
      const grid = node(html`<div class="mp-grid"></div>`);
      const hereYm = here.slice(0, 7), nowYm = today.slice(0, 7);
      for (let m = 0; m < 12; m++) {
        const ym = `${year}-${pad(m + 1)}`;
        grid.append(cell(`${m + 1}月`, `${ym === hereYm ? "is-here" : ""} ${ym === nowYm ? "is-now" : ""}`,
          () => { month = m; paint("day", 1); }));
      }
      return grid;
    }

    function yearGrid() {
      const grid = node(html`<div class="mp-grid"></div>`);
      const from = yearsFrom();
      for (let y = from; y < from + 12; y++) {
        grid.append(cell(`${y}`, `${y === at.getFullYear() ? "is-here" : ""} ${String(y) === today.slice(0, 4) ? "is-now" : ""}`,
          () => { year = y; paint("month", 1); }));
      }
      return grid;
    }

    /** 面を描きます。dir … 1 寄った・-1 引いた・0 送った（字だけ入れ替える）。 */
    function paint(next, dir) {
      if (next) level = next;
      const from = yearsFrom();
      up.querySelector(".js-up-t").replaceChildren(...(level === "day" ? [node(html`<small>${year}年</small>`), `${month + 1}月`] : [level === "month" ? `${year}年` : `${from}–${from + 11}`]));
      up.disabled = level === "year";
      up.setAttribute("aria-label", level === "day" ? `${year}年${month + 1}月（月を選ぶ）` : level === "month" ? `${year}年（年を選ぶ）` : `${from}年から${from + 11}年`);
      const face = level === "day" ? dayGrid() : level === "month" ? monthGrid() : yearGrid();
      if (dir) face.classList.add(dir > 0 ? "is-in" : "is-out");
      pane.replaceChildren(face);
    }

    function step(d) {
      KN.motion.fire("select");
      if (level === "day") {
        const t = new Date(year, month + d, 1);
        year = t.getFullYear(); month = t.getMonth();
      } else year += level === "month" ? d : d * 12;
      paint(null, 0);
    }

    body.querySelector(".js-prev").addEventListener("click", () => step(-1));
    body.querySelector(".js-next").addEventListener("click", () => step(1));
    up.addEventListener("click", () => {
      if (level === "year") return;
      KN.motion.fire("select");
      paint(level === "day" ? "month" : "year", -1);
    });
    paint();
    handle.place();
  }

  /* ---------------- 左右に払って、日を送る ----------------

     紙に出ているのは「その日」なので、払って動くのも日です（遠くの日は上の題を
     押せば選べます）。先の日へは行きません——記録を見るところで、まだ
     来ていない日には記録がないので。

     仕掛けそのものは js/day-swipe.js が持ちます（やること・ダイエットと
     分け合うため）。ここが答えるのは「いま見ている日は何か」「隣はどこか」
     「その日の紙をどう組むか」「決まったら何をするか」だけです。

     **動くのは紙そのもの**です（指がどこまで行けば送られるかが絵に出る）。 */
  let swiping = false, missed = false;

  /** その隣の日。先の日へも行けます。 */
  function stepDay(key, dir) {
    const d = U.dayDate(key);
    if (!d) return null;
    const next = U.dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + dir));
    return next;
  }

  /** その日へ移ります（暦の月も、その日を含む月へ連れていきます）。

      紙が見えていれば、払ったのと同じに一枚めくります（day-swipe.js）。 */
  function goDayTo(key) {
    if (!(root && !root.hidden && laidDay === focusDay() && KN.daySwipe.flipIn(root, 0, key))) landDay(key);
  }
  /** その日に据えます。keep は「紙はもうそこに居るので、組み直さなくてよい」（めくって着いたとき）。 */
  function landDay(key, keep) {
    const was = focusDay(), ym = key.slice(0, 7);
    bound = null;
    viewMonth = ym === ymOf(new Date()) ? null : ym;
    viewDay = key === U.todayKey() ? null : key;
    if (!keep) { render(); return; }
    /* 払って着いた紙は、もうこの日の紙です（次に組み直すとき、読んでいた位置へ返す相手）。 */
    laidDay = focusDay();
    /* 組み直さないので、季節の絵もここで着いた日の候へ（払うと前の候のままになる）。 */
    if (KN.seasonArt) KN.seasonArt.apply(root, laidDay, "daily");
    const here = viewDay || U.todayKey();
    if (els.cal) {
      markWeek(els.cal, here);
      const grid = els.cal.querySelector(".cal-grid");
      const cell = els.cal.querySelector(`.cal-day[data-day="${here}"]`);
      /* **`is-here` も付け替えること。** ここは組み直しのときに
         `fillCalendar` が書いている印で（やることの `paintHere` にあたる
         ものが、この画面には無い）、組み直さないと前の日に残ります
         ——輪だけが動いて、色の付いたマスが一日ずれる。 */
      els.cal.querySelectorAll(".cal-day.is-here")
        .forEach((c) => c.classList.remove("is-here"));
      if (cell) cell.classList.add("is-here");
      /* 週をまたいだら、週の帯を送った向きから滑り込ませ、輪は滑らせずに
         置き直します（やることの commit と同じ）。 */
      const crossed = U.otherWeek(was, here);
      if (crossed) U.slideWeek(els.cal, here > was ? 1 : -1);
      if (grid) KN.calGrid.ring(grid, cell, crossed);
    }
  }

  function wireDaySwipe(viewport, track, surface) {
    KN.daySwipe.wire({
      viewport,
      track,
      surface,
      day: focusDay,
      step: stepDay,
      slide: daySlide,
      /* **組み直しません。** 滑りきった `kept` が、もう「その日」の紙です
         （`daySlide` は覗き見用の作りを持たないので、そのまま本物です）。
         塗り直すのは紙の**外**だけ——週の帯と題（`markWeek`）と、暦の輪。

         月をまたいだときは盤ごと変わるので、そこだけ組み直します。 */
      mark: (key) => { bound = key; paintDayTitle(); },
      commit: (key, kept) => landDay(key, !!kept && key.slice(0, 7) === (viewMonth || ymOf(new Date()))),
      lock: (on) => {
        swiping = on;
        if (!on && missed) { missed = false; queueMicrotask(render); }   // 滑るあいだに届いた変化は、据えたあとに組む
      },
    });
  }

  /* その日の積み上げ。やることのカレンダーと同じ絵で出します
     （`.cal-mark`——種類の色に染まった丸の中に、その種類の絵）。三つまで。
     log だけあって積み上げが無い日は、灰色の小さな一粒にします——書いた
     ことは書いたことなので、何も出さないと「その日は空白」に見えて
     しまいます。 */
  /**
   * @param {Element} sec  組む先の `.cal`
   * @param {{year:number,month:number}} [only]  その月で組みます。渡すのは
   *   **離れたところへ組むとき**だけ（隣の週を先に見せるため）。そのぶんは
   *   画面に出ないので、最後の二つ——いまの週の印と、選んだ日の輪——は
   *   置きません。置くと、出ていない盤のために生きている題まで塗り直します。
   */
  function fillCalendar(sec, only) {
    const today = U.todayKey();
    const { year, month } = only || shownMonth();
    const ym = `${year}-${String(month + 1).padStart(2, "0")}`;
    const logged = {};
    store.daysOfMonth(ym).forEach((d) => { logged[d.date] = true; });

    /* 日の印は log の点だけ。 */
    const grid = KN.calGrid.fill(sec, {
      year, month, here: viewDay || today,
      mark: (key, out) => {
        if (out) return { html: "" };
        return { html: logged[key] ? '<i class="is-log"></i>' : "", label: logged[key] ? " 日記あり" : "" };
      },
      /* 押せば、その日へ移ります。その月のマスは先に輪だけ動かします。 */
      pick: (key, cell, out) => {
        KN.motion.fire("select");
        viewDay = key === U.todayKey() ? null : key;
        const at = String(key).slice(0, 7);
        viewMonth = at === ymOf(new Date()) ? null : at;
        if (!out) KN.calGrid.ring(grid, cell);
        render();
      },
    });
    if (only) return;                     // 離れたところへ組んだぶん（上を参照）
    markWeek(sec, viewDay || today);
    KN.calGrid.ring(grid, grid.querySelector(`.cal-day[data-day="${viewDay || today}"]`), true);
  }


  /* ================================================================
     ②いまごろ・年々のつまみ（構2・shots/vision/README.md 6.1・8）——「あの日」の札の代わり
     ================================================================

     **無い過去のことは、何も言わない。** 頁の無い年は行ごと出さず、年の数も言わない
     （空いた年を置くと、書かなかった年の一覧になる）。頁＝日記か、した・買った（からだ・食事は数えない）。
     出すのは今日の紙だけ、「いまごろ・年々」（showThen）と日記の鍵が効く。日の鍵から引くだけ（KN.dayPage）。 */
  const hasDiary = (d) => !!(d && (String(d.memo || "").trim() || store.memoOut(d)));
  /* any：どの日の頁にも（先の日も。前の年の同じ日は先の日から見ても過ぎている）。 */
  const showYears = (day, any) => (any || day === U.todayKey()) && S().showThen !== false && !diaryShut();

  /** 頁の小さな写しの一行：日記の最初の一行（頭の日付・育休の行は飛ばす）。読めなければその旨。 */
  function leadOf(d) {
    const out = outText(d);
    if (out != null) return { text: out, blank: true };
    if (diaryBody() === "off") return { text: UNREAD, blank: true };
    const texts = KN.diaryPosts ? KN.diaryPosts.parse(d.memo || "").map((p) => p.text || "") : [String(d.memo || "")];
    const line = texts.join("\n").split("\n").map((l) => l.trim()).find((l) => l && !isStampLine(l)) || "";
    return { text: line, blank: false };
  }
  /** いまごろの本文：日の印の行・空行を除いた全部。 */
  function bodyOf(d) {
    const l = leadOf(d);
    if (l.blank || !KN.diaryPosts) return l;
    const text = KN.diaryPosts.parse(d.memo || "").map((p) => KN.diaryPosts.bare(p.text)).join("\n")
      .split("\n").map((s) => s.trim()).filter((s) => s && !isStampLine(s)).join("\n");
    return { text, blank: false };
  }
  /* 八行より長いか（置かれてから測る。watchFold と同じ）。 */
  function watchLong(sec) {
    const texts = [...sec.querySelectorAll(".ima-page .ima-text:not(.is-blank)")];
    if (!texts.length || typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver((list) => {
      const seen = list.filter((e) => e.target.clientWidth > 0).map((e) => [e.target, e.target.scrollHeight > e.target.clientHeight + 1]);
      seen.forEach(([t, long]) => { ro.unobserve(t); t.parentNode.classList.toggle("is-long", long); });
    });
    texts.forEach((t) => ro.observe(t));
  }

  /** その日の日記の全文を読む紙（いまごろの頭の一行を押すと。鍵が閉じたら閉じる）。
      一件を押すと、頁と同じ道具（直す・写す）。直すは紙を閉じてその一件の直す紙へ。 */
  function openRead(day) {
    if (diaryShut()) { askDiary(); return; }
    if (bodyBlocked()) return;
    const P = KN.diaryPosts;
    const d = store.dayLog(day) || {};
    const items = P.parse(d.memo || "").filter((x) => P.bare(x.text).trim());
    const dt = U.dayDate(day);
    const box = node(html`<div class="arc-read">${items.map((x, k) => {
      const tools = !(!x.mark && stampOnly(x.text));
      return html`<p class="arc-read-p ${x.mark ? "" : "is-untimed"}" data-k="${k}">${x.mark ? html`<time>${x.at || ""}</time>` : ""}${tools
        ? html`<span class="arc-read-t" role="button" tabindex="0" aria-expanded="false">` : html`<span class="arc-read-t">`}${P.bare(x.text)}</span>${tools ? html`<span class="arc-read-acts"
          ><button type="button" class="arc-post-act js-read-edit">${icon("edit")}<span>直す</span></button
          ><button type="button" class="arc-post-act js-read-copy">${icon("copy")}<span>写す</span></button></span>` : ""}</p>`;
    })}</div>`);
    const selecting = (el) => {
      const sel = window.getSelection && window.getSelection();
      return !!(sel && sel.rangeCount && !sel.isCollapsed && el.contains(sel.anchorNode));
    };
    const setTools = (el, on) => {
      el.querySelector(".arc-read-t").setAttribute("aria-expanded", String(on));
      KN.motion.reveal(el, on, (v) => el.classList.toggle("is-tools", v), el.querySelector(".arc-read-acts"));
    };
    box.querySelectorAll(".arc-read-p").forEach((el) => {
      const x = items[Number(el.dataset.k)];
      const text = el.querySelector(".arc-read-t");
      if (!x || !el.querySelector(".arc-read-acts")) return;
      const toggle = () => {
        if (selecting(el)) return;
        const on = text.getAttribute("aria-expanded") !== "true";
        box.querySelectorAll(".arc-read-p.is-tools").forEach((o) => { if (o !== el) setTools(o, false); });
        setTools(el, on);
        KN.motion.fire("select");
      };
      text.addEventListener("click", toggle);
      text.addEventListener("keydown", (e) => { if (!KN.util.isEnter(e) && e.key !== " ") return; e.preventDefault(); toggle(); });
      el.querySelector(".js-read-edit").addEventListener("click", (e) => {
        e.stopPropagation();
        KN.motion.fire("select");
        h.close();
        openPost(day, x);
      });
      el.querySelector(".js-read-copy").addEventListener("click", (e) => {
        e.stopPropagation();
        if (bodyBlocked()) return;
        copyText(P.outText(x.text)).then((ok) => {
          KN.motion.fire("select");
          KN.ui.toast(ok ? "コピーしました" : "コピーできませんでした");
        });
      });
    });
    let unwatch = () => {};
    const h = KN.ui.sheet({
      title: `${dt.getMonth() + 1}月${dt.getDate()}日の日記`,
      content: box,
      cls: "is-card",
      footer: node(html`<button class="btn btn-primary btn-block js-ok">閉じる</button>`),
      onClose: () => unwatch(),
    });
    if (KN.lock) unwatch = KN.lock.diarySheet(() => h.close());
    h.el.querySelector(".js-ok").addEventListener("click", () => { KN.motion.fire("select"); h.close(); });
  }

  /** 年の印。その年のその日の、曜日の刷り色。 */
  const yearMark = (k, more) => `<span class="ima-y" data-ink="${U.inkOf(k)}">${k.slice(0, 4)}${more || ""}</span>`;
  /** いまごろ：同じ候の、ほかの年の頁を年ごとに横へ。同じ月日の頁に栞。下に、その候に した・買った を一行ずつ（あった順・数えない）。 */
  function imaCard(day, go) {
    if (!showYears(day, true) || !KN.dayPage || !KN.season) return null;
    const kouOf = (d) => { const r = KN.season.of(d); return r ? r.k : null; };
    const once = (list) => [...new Set(list.filter(Boolean))];
    /* 各年の「同じ月日」の一日だけ。新しい年から（この頁の日は、archive の頭では一番上。見開きの右では左の頁が今日なので出さない）。後の年は今日まで。 */
    const sameDays = KN.dayPage.kouYears(day, kouOf, U.todayKey()).filter((g) => g.same).map((g) => ({ year: Number(g.same.slice(0, 4)), same: g.same })).reverse();
    if (!go) sameDays.unshift({ year: Number(String(day).slice(0, 4)), same: day });
    const years = sameDays.map((g) => {
      const pages = [store.dayLog(g.same)].filter(hasDiary);
      const feed = store.dayFeed(g.same);
      const did = once(feed.filter((f) => f.src === "todo").map((f) => f.title));
      const got = once(feed.filter((f) => f.src === "item").map((f) => f.title));
      return pages.length || did.length || got.length ? { year: g.year, same: g.same, pages, did, got } : null;
    }).filter(Boolean);
    if (!years.length) return null;
    const kou = KN.season.of(day);
    const line = (label, list) => (list.length
      ? `<p class="ima-line"><b>${label}</b><span>${U.escapeHtml(list.join("・"))}</span></p>` : "");
    const sec = node(html`
      <section class="card arc-then is-ima">
        <span class="arc-then-head" role="heading" aria-level="2">
          <b>いまごろ</b>
          ${kou ? html`<i class="arc-then-when">${kou.kou}</i>` : ""}
        </span>
        ${U.raw(years.map((y) => `<div class="ima-year"${y.pages.length || y.same === day ? "" : ` data-go="${U.escapeHtml(y.same)}"`}>${y.pages.length ? "" : yearMark(y.same)}`
          + (y.pages.length ? `<div class="ima-pages">${y.pages.map((d) => {
            const dt = U.dayDate(d.date), l = bodyOf(d);
            return `<button type="button" class="ima-page${d.date === y.same ? " is-same" : ""}" data-day="${U.escapeHtml(d.date)}">`
              + `<span class="ima-d">${yearMark(d.date)}${dt.getMonth() + 1}月${dt.getDate()}日<small>${U.escapeHtml(U.weekdayJa(d.date))}</small></span>`
              + `<span class="ima-text${l.blank ? " is-blank" : ""}">${U.escapeHtml(l.text)}</span>`
              + (l.blank ? "" : `<span class="ima-tail" aria-hidden="true">${U.escapeHtml(l.text)}</span>`) + `</button>`;
          }).join("")}</div>` : "")
          + line("した", y.did) + line("買った", y.got) + `</div>`).join(""))}
      </section>
    `);
    /* 日記の無い年（した・買ったの行だけ）は、押すとその日へ。 */
    sec.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => {
      KN.motion.fire("select");
      (go || goHere)(b.dataset.go);
    }));
    /* どの年の頁も、その日へ移らず全文を読む紙（今年と同じ）。 */
    sec.querySelectorAll(".ima-page").forEach((b) => b.addEventListener("click", () => {
      KN.motion.fire("select");
      openRead(b.dataset.day);
    }));
    watchLong(sec);
    return sec;
  }

  /* 見開きの右の頁（構6・shots/vision/README.md 10。席3 の今日の面の右の段）。年々＝同じ月日のほかの年の頁を新しい順に三つまで、
     いまごろ＝imaCard（押すと全文を読む紙）。年々を押すと席1 のその日。頁の無い年は出さない・showThen と日記の鍵が効く・先の日にも出す。 */
  const goHere = (day) => {
    if (KN.app.activeScreen && KN.app.activeScreen() !== "archive") KN.app.showScreen("archive");
    goDayTo(day);
    if (root) root.scrollTo({ top: 0 });
  };
  const firstLine = (t) => String(t || "").split("\n").map((l) => l.trim()).find((l) => l && !isStampLine(l)) || "";
  function yearsCard(day) {
    if (!showYears(day, true) || !KN.dayPage) return null;
    const did = (d) => store.dayFeed(d).filter((f) => f.src === "todo" || f.src === "item");
    const days = KN.dayPage.yearTabs(day, (d) => hasDiary(store.dayLog(d)) || did(d).length > 0, 3).reverse();
    if (!days.length) return null;
    const once = (list) => [...new Set(list.filter(Boolean))];
    const block = (k) => {
      const d = Object.assign({ date: k, memo: "" }, store.dayLog(k) || {});
      const lines = !hasDiary(d) ? []
        : outText(d) != null || diaryBody() !== "ok" || !KN.diaryPosts ? [{ at: "", text: leadOf(d).text, blank: true }]
          : KN.diaryPosts.parse(d.memo || "").map((p) => ({ at: p.date ? "" : p.at || "", text: firstLine(p.text) })).filter((p) => p.text).slice(0, 4);
      const feed = did(k);
      const tag = (label, src) => { const l = once(feed.filter((f) => f.src === src).map((f) => f.title)); return l.length ? `<p class="ima-line"><b>${label}</b><span>${U.escapeHtml(l.join("・"))}</span></p>` : ""; };
      return `<button type="button" class="ima-year fc-year" data-day="${U.escapeHtml(k)}">${yearMark(k, `<small>${U.escapeHtml(U.weekdayJa(k))}曜日</small>`)}`
        + lines.map((l) => `<span class="fc-line">${l.at ? `<time>${U.escapeHtml(l.at)}</time>` : ""}<span class="ima-text${l.blank ? " is-blank" : ""}">${U.escapeHtml(l.text)}</span></span>`).join("")
        + tag("した", "todo") + tag("買った", "item") + "</button>";
    };
    const sec = node(html`<section class="card arc-then is-years">${U.raw(days.map(block).join(""))}</section>`);
    sec.querySelectorAll(".fc-year").forEach((b) => b.addEventListener("click", () => { KN.motion.fire("select"); goHere(b.dataset.day); }));
    return sec;
  }
  const facing = (day) => ({ years: yearsCard(day), ima: imaCard(day, goHere) });

  /* ================================================================
     ③ Daily Log — その日あったこと・したこと
     ================================================================ */

  function dailyLog(ym, day) {
    /* **その日ぶんだけ**を紙に出します（設定で月ぜんぶにも戻せます）。

       月ぜんぶを縦に並べていました。書いた日が増えるほど、今日の一行は
       下へ流れていきます——毎日開くのは「今日を書く」ためなのに、今日が
       だんだん遠くなる、という作りでした。日を移すのは暦のほうの役目です。

       その日にまだ何も無いときは、**空のまま一行を出します**。無いことを
       言うためではなく、押せば書けるところがそこに要るからです。 */
    /* どの日ぶんを出すか。隣の日の紙を組むときは、その日を渡してもらい
       ます（day-swipe.js の slide）——渡されなければ、いま見ている日。 */
    const only = oneDayLog() ? (day || focusDay()) : viewDay;
    const all = store.daysOfMonth(ym);
    const mine = only ? all.filter((d) => d.date === only) : all;
    /* 記録の無い日は、**空の一行**を作って出します。`isBlank` を立てて
       おくのは、`createdAt` の有無で見分けると取りこぼすから——古い記録は
       持っていないことがあります。 */
    /* 「何も書いていない日」は、**記録が無い日だけではありません。**
       日記の紙を開いて何も書かずに閉じると、`ensureDayLog` が空の一件を
       置いていきます。それを「ある日」として描くと、意味のない横棒が
       四つ並びました——「20 日　—　起床 - ・ 就寝 -　作成 -」。
       決めごとは「書いていない日は、起床・就寝も帳簿も出さない」なので、
       **有無ではなく中身で見分けること。** */
    // 本文を外した行（印）は、本文のある日です。
    const blank = (d) => !String(d.memo || "").trim() && !d.wake && !d.sleep && !store.memoOut(d);
    const days = (only && !mine.length ? [{ date: only, memo: "", isBlank: true }] : mine)
      .map((d) => (d.isBlank || blank(d)) ? Object.assign({}, d, { isBlank: true }) : d);
    const sec = node(html`
      <section class="arc-log">
        <header class="arc-log-head">
          ${/* 見出しから年月を外しました。すぐ上の暦が「8月 2026」と言っていて、
                さらにその上の帯も月を言っていた——一画面に三回。行そのものは
                日の数字を持っているので、ここは名前だけで足ります。

                「今日を書く」のボタンも外しました。すぐ下の行そのものが
                押せば開くもので、＋の中にも同じ口があります——同じことへ
                三つ目の入口を作ると、見出しの重さがそのぶん増えるだけです。 */""}
          <h2>Daily Log</h2>
          ${/* 月ぜんぶを並べる設定のときは、見出しの下に複数の日が並ぶので
                「どの日を」が一つに決まりません。一日ぶんのときだけ出します。 */
              oneDayLog() ? html`
            <button type="button" class="icon-btn js-log-copy" aria-label="この日の記録をコピー">
              ${icon("copy")}
            </button>` : ""}
          ${/* 今日の一枚（F6 の D2）を付ける・替える・外す。一日ぶん・鍵が開いている・写真の入れ物が使える日だけ。 */
              oneDayLog() && !diaryShut() && logMore(only).length ? html`
            <button type="button" class="icon-btn js-log-more" aria-label="ほかの操作">${icon("more")}</button>` : ""}
        </header>
        <div class="arc-log-body"></div>
      </section>
    `);
    const body = sec.querySelector(".arc-log-body");
    const moreBtn = sec.querySelector(".js-log-more");
    if (moreBtn) moreBtn.addEventListener("click", () => KN.ui.popMenu(moreBtn, logMore(only)));
    /* 開いた日は本文の上に一枚（額の背は CSS が先に取る）。月ぜんぶのときは日の行の右に小さく（下の rows）。 */
    const pic = only && !diaryShut() && KN.dayPhoto ? KN.dayPhoto.frame(days[0], false) : null;
    if (pic) body.append(pic);
    const thumb = (d) => (!only && !diaryShut() && KN.dayPhoto ? KN.dayPhoto.frame(d, true) : null);
    const copyBtn = sec.querySelector(".js-log-copy");
    if (copyBtn) copyBtn.addEventListener("click", () => {
      if (diaryShut()) { askDiary(); return; }   // 開けたら、もう一度押して写す
      if (bodyBlocked()) return;   // 写しから戻るはずの本文が、まだ入っていないことがある
      copyText(dailyCopyText(only)).then((ok) => {
        KN.motion.fire("select");
        KN.ui.toast(ok ? "コピーしました" : "コピーできませんでした");
      });
    });

    if (!days.length) {
      body.append(node(html`<p class="arc-log-empty">-</p>`));
    }
    /* 大きな保存場所を読めなかった日は、本文の欄だけ「読めません」。
       書いていない日も同じ字にする——元から本文を外したあとは、
       どの日に書いてあったかも分からないので、その形に揃える。 */
    const unread = diaryBody() === "off";
    const shutNow = diaryShut();
    days.forEach((d) => {
      const head = shutNow ? stampHead(d.memo) : [];
      const stampJust = head.length && String(d.memo || "").split("\n").every((l) => !l.trim() || isStampLine(l.trim())) && !store.memoOut(d);
      const shut = shutNow && !d.isBlank && !unread && !stampJust && !!(String(d.memo || "").trim() || store.memoOut(d));
      /* 時刻ごと（既定）：書いた日は一件ずつ。空の日・読めない日・本文を外した日は下の一行のまま
         （押せば書く紙。言うことも色も一枚のときと同じ）。 */
      if (chatView() && !d.isBlank && !unread && !outText(d) && !shut) {
        const cr = chatRow(d, !!only);
        const th = thumb(d);
        if (th) cr.append(th);
        body.append(cr);   // 済ませたこと・買ったものは頁の行の中（構1）
        return;
      }
      const edited = edits(d);
      const out = unread ? null : outText(d);
      /* **button ではなく div です。** iOS も含め、button の中の字は選べません
         （長押しは「押しっぱなし」として扱われ、選択もコピーの吹き出しも
         出ません）。ここに出ているのはその日に書いた文そのものなので、
         開き直さずに拾えるほうが自然です。押せることは role と tabindex と
         下の keydown で持たせます——見た目も振る舞いも今までどおり。 */
      const row = node(html`
        <div role="button" tabindex="0" class="arc-log-row ${d.date === U.todayKey() ? "is-today" : ""}"
             data-day="${d.date}">
          ${only && !wxOf(d.date) ? "" : dayCell(d.date)}
          <span class="arc-log-text">
            ${/* 何も書いていない日の一行は、**押せば書けることを言います**。
                  「—」だけでは押せる行だと伝わらず、日記のいちばん大事な入口が
                  横棒一本になっていました（docs/improvements.md の B8）。
                  言うのは一日ぶんを出しているときだけ——月ぜんぶを並べると、
                  書いていない日ごとに同じ字が並んで「書かなかった日」の一覧に
                  見えるので、そちらは「—」のまま。色は薄い字（`.is-blank`）の
                  まま、責める色は当てません（daily は評価しない）。 */""}
            ${/* 一日ぶんで、まだ何も書いていない日も、頭の日付と育休の行は出す（書いた日と同じ顔。
                  `.arc-log-memo` の字は変えない）。月ぜんぶを並べるときは出さない。 */""}
            ${only && !unread && (d.isBlank || (!String(d.memo || "").trim() && !store.memoOut(d))) ? html`<span class="arc-log-stamp">${dailyStamp(d.date).trim()}</span>` : ""}
            ${/* 「数行」は**終わりの数行**。日記は頭に決まった行が
                  並ぶので、その日の地の文は終わりのほうにある。下に寄せて上を切ります。 */""}
            <span class="arc-log-memo ${S().logFull === false && !shut ? "is-tail" : ""} ${d.isBlank || unread || out ? "is-blank" : ""} ${only && d.isBlank && !unread && !shut ? "is-write" : ""}"
                  style="--tail-n: ${S().logLines === 3 ? 3 : 5}"
                  >${only && d.isBlank && !unread && !shut ? icon("edit") : ""}<span>${shut ? (head.length ? html`${head.join("\n")}\n${SHUT}` : SHUT) : unread ? UNREAD : out || (d.isBlank ? (only ? "この日のことを書く" : "—") : orDash(d.memo))}</span></span>
            ${/* その日のことを言う時刻（起床・就寝）と、書いた記録の時刻
                  （作成・更新）が、数字として同じ顔で並んでいました。前者は
                  中身、後者は帳簿です。帳簿のほうを薄い地に沈めて、目が
                  中身のほうに先に行くようにします。どちらも、要らない人は
                  設定で消せます（数字が四つ並ぶのが邪魔なときがあるので）。 */""}
            ${S().showDayTimes === false || d.isBlank ? "" : html`
              <span class="arc-log-times">起床 ${orDash(d.wake)} ・ 就寝 ${orDash(d.sleep)}</span>`}
            ${S().showStamps === false || d.isBlank ? "" : html`
              <span class="arc-log-meta">
                <span class="arc-stamp">作成 ${U.formatStamp(d.createdAt) || "-"}</span>
                ${edited ? html`<span class="arc-stamp">更新 ${U.formatStamp(d.updatedAt)}</span>` : ""}
              </span>`}
          </span>
        </div>
      `);
      /* 選び終えて指を離すと click も鳴ります。そこで紙を開くと、選んだ
         そばから選択が消えます——選んでいるときは、開きません。 */
      /* 時刻ごとのときは、空の日の一行も書く紙（新しい一件）へ。 */
      const write = () => (shut ? askDiary() : chatView() && d.isBlank && diaryBody() === "ok" ? openPost(d.date, null) : openLogSheet(d.date));
      row.addEventListener("click", () => {
        const sel = window.getSelection && window.getSelection();
        if (sel && sel.rangeCount && !sel.isCollapsed
            && row.contains(sel.anchorNode)) return;
        write();
      });
      row.addEventListener("keydown", (e) => {
        if (!KN.util.isEnter(e) && e.key !== " ") return;
        e.preventDefault();
        write();
      });
      const th = thumb(d);
      if (th) row.append(th);
      body.append(row);
      /* 上を切ったときだけ、頭を薄くして「続きは上に」を見せます。 */
      const tail = row.querySelector(".arc-log-memo.is-tail");
      if (tail) tailSeen().observe(tail);
      /* 手で書いた文の下に、その日ほかで起きたことを続けます。行の外に
         置くのは、押したときの行き先が違うからです——上の文は「その日の
         日記」を開き、下の一つ一つは**それぞれの元**を開きます。 */
      const feed = feedRows(d.date);
      if (feed) body.append(feed);
    });

    return sec;
  }

  /* 終わりの数行で頭が切れたか。行はまだ紙に付いていないので、付いて背が決まったとき
     （と字の大きさが変わったとき）に測ります。 */
  let tailRO = null;
  function tailSeen() {
    if (!tailRO) tailRO = new ResizeObserver((list) => list.forEach(({ target: m }) => {
      if (!m.isConnected) { tailRO.unobserve(m); return; }
      m.classList.toggle("is-cut", m.firstElementChild.offsetHeight > m.clientHeight + 1);
    }));
    return tailRO;
  }

  /* その日、ほかのタブで起きたこと。

     ここには**何も持っていません**。store.dayFeed が、やること・積み上げ・
     買うものから、その日ぶんを集めて返したものを並べるだけです。だから
     同じことが二度出ることも、ここから元が壊れることもありません。

     押すと、それぞれの元へ行きます。積み上げはその記録の紙が開き、
     やること・買うものはそのタブへ移ります——「ここで直せそうに見えて、
     直しても元に伝わらない」という形にだけはしないためです。 */
  const FEED_LABEL = { todo: "やること", item: "買うもの" };
  /* 出す順番。その日の並びは時刻順ですが、**枠は種類ごと**にまとまるので、
     枠そのものの順は決めておきます（日によって入れ替わると読みにくい）。 */
  const FEED_ORDER = ["todo", "item"];

  /** 時刻つきの記録の「何時何分」。ローカルの時計で読みます——
      しまってあるのは UTC の ISO なので、文字を切ると9時間ずれます。 */
  function feedClock(v) {
    const str = String(v || "");
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return "";   // 日付だけの記録には時刻が無い
    const d = new Date(str);
    if (isNaN(d.getTime())) return "";
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function feedRows(day) {
    const feed = store.dayFeed(day);
    if (!feed.length) return null;

    /* 小さな札で引く（docs/redesign.md 6節）。種類は絵が言う（やること＝✓・買うもの＝カート）——
       枠と「やること」の見出しは置かない。並びは種類ごと、中は時刻の順。時刻は読み上げにだけ残す。 */
    const wrap = node(html`<div class="arc-feed"></div>`);
    FEED_ORDER.forEach((src) => feed.filter((f) => f.src === src).forEach((f) => {
      const at = feedClock(f.at);
      const row = node(html`
        <button type="button" class="arc-feed-row" data-src="${f.src}" data-feed-id="${f.id}"
                aria-label="${FEED_LABEL[src] || ""} ${at} ${f.title}">${icon(src === "todo" ? "check" : "cart")}<span class="arc-feed-title">${f.title}</span></button>
      `);
      row.addEventListener("click", () => {
        KN.motion.fire("select");
        /* やること・買うものは、それぞれのタブが本体です。 */
        KN.app.showScreen(f.src === "todo" ? "todo" : "list");
      });
      wrap.append(row);
    }));
    return wrap;
  }

  /* 「◯月のまとめ」の数の札は置かない（README 12節。月を見るのは一年の一冊と月の頁の役。store.monthDigest は残す）。 */

  /* 育休の期間（2026.04.01〜2027.03.31）。ユーザーに確認済みの固定日付——ここだけ
     直接書く。「あと◯日」の行は、この期間の日にだけ出る（前でも後でも出さない）。
     最後の日（3/31）が「あと1日」。 */
  const LEAVE_FROM_DAY = "2026-04-01";
  const LEAVE_LAST_DAY = "2027-03-31";
  const LEAVE_END_DAY = "2027-04-01";

  /** 空の日を開いたときだけ、本文の頭に日付とカウントダウンを下書きします。
      書いた跡がある日には触れません（既存の記録はそのまま）。 */
  function dailyStamp(day) {
    const dt = U.dayDate(day);
    if (!dt) return "";
    const lines = [`${day.replace(/-/g, ".")}（${U.weekdayJa(day)}）`];
    /* U.daysUntil は「今日から」の日数なので、二回呼んで引き算すれば
       「day 基準」に直せます——「今日」が両方から消えるので。 */
    if (inLeave(day)) lines.push(`育休完了まであと${leaveRemain(day)}日`);
    return `${lines.join("\n")}\n\n`;
  }

  const inLeave = (day) => day >= LEAVE_FROM_DAY && day <= LEAVE_LAST_DAY;
  const leaveRemain = (day) => U.daysUntil(LEAVE_END_DAY) - U.daysUntil(day);

  /* ---------------- 前の数え方の育休の行を、今の数え方へ ----------------

     古い下書きは一日多く数えていた（4/1 も入れて、3/31 が「あと2日」）。期間の日の本文の頭
     （三行まで）にある「育休完了まであとN日」のうち、**N が前の数え方とぴったり同じ行だけ**を
     「あと(N-1)日（04.01を含めるとあとN日）」に置き換える。開いたら走る。置き換えた行・今の数え方の行は
     もう当たらないので、何度走っても一度きりと同じ（印を持たない——控えから戻した古い記録も同じ形になる）。
     当たる行があるときだけ、先に控えを一本取る（間引かない名前）。取れなければ何もしない。
     本文がまだ読めない（大きな保存場所の突き合わせ前・読めない日）ときも何もしない。 */
  async function recountLeave() {
    if (KN.diaryIdb) {
      try { await KN.diaryIdb.ready(); } catch (_) { return 0; }
      if (KN.diaryIdb.body() !== "ok") return 0;
    }
    const plan = () => {
      const seen = new Set(), out = [];
      (store.get().archive.days || []).forEach((d) => {
        if (seen.has(d.date)) return;               // 同じ日付の二つ目は見ない（写しと同じ）
        seen.add(d.date);
        if (!inLeave(d.date) || store.memoOut(d) || !d.memo) return;
        const old = leaveRemain(d.date) + 1;
        const lines = String(d.memo).split("\n");
        const i = lines.slice(0, 3).findIndex((l) => l.trim() === `育休完了まであと${old}日`);
        if (i < 0) return;
        lines[i] = `育休完了まであと${old - 1}日（04.01を含めるとあと${old}日）`;
        out.push({ date: d.date, from: d.memo, to: lines.join("\n") });
      });
      return out;
    };
    if (!plan().length) return 0;
    if (KN.backup) {
      const r = await KN.backup.take("育休の数え直し前", { force: true });
      if (r !== "taken" && r !== "same") return 0;
    }
    return store.swapMemos(plan());
  }

  /* opts.over：ほかの紙の上に重ねる（設定の「日記の抜け」から）。設定の中では紙が「設定の一枚」になり、
     上の紙の下に潜るので、紙のまま開く（as: "dialog" は ui.sheet で一枚へ移さない印。形は変わらない）。 */
  function openLogSheet(day, opts) {
    /* 開いた直後（写しとの突き合わせの途中）は開きません。大きな保存場所を
       読めなかった日は、本文の欄を出さずに開きます——起きた・寝たは本文では
       ないので、書けます（本文だけ「読めません」）。 */
    if (diaryShut() && (memoOf(day).trim() || store.memoOut(store.dayLog(day) || {}))) {
      askDiary().then((ok) => { if (ok) openLogSheet(day, opts); });
      return;
    }
    const can = diaryBody();
    if (can === "loading") { bodyBlocked(); return; }
    if (can !== "ok") KN.diaryIdb.retry();
    const cur = store.dayLog(day) || {};
    /* 本文を元から外した行（印）で、写しにも本文が無い日も、本文の欄を出し
       ません。書かせると、どこかに残っているかもしれない本文の上に書くことに
       なるので（印の行は上書きしない。store.setDayLog も本文を受け取りません）。 */
    const missing = can === "ok" && store.memoOut(cur);
    const readable = can === "ok" && !missing;
    const dt = U.dayDate(day);
    const label = dt ? `${dt.getMonth() + 1}月${dt.getDate()}日(${U.weekdayJa(day)})` : day;
    const memoInit = !readable ? "" : (cur.memo || "").trim() ? cur.memo : dailyStamp(day);

    /* 文字数の上限は置かない（書ける量をこちらが決める理由が無い）。 */
    const body = node(html`
      <div class="stack gap-4">
        ${readable ? html`
        ${/* 見出しは置かない。紙の題が「◯月◯日 の log」。 */""}
        <label class="field arc-memo-field">
          <textarea class="textarea js-memo" rows="5" aria-label="日記">${memoInit}</textarea>
        </label>` : html`
        <div class="field">
          <p class="field-hint js-memo-unread">${missing
            ? `${MISSING}（バックアップから戻せることがあります）`
            : UNREAD}</p>
        </div>`}
        <div class="arc-times">
          <label class="field">
            <span class="field-label">起床</span>
            <input type="hidden" data-when="time" data-clear class="input js-wake" aria-label="起床" value="${cur.wake || ""}">
          </label>
          <label class="field">
            <span class="field-label">就寝</span>
            <input type="hidden" data-when="time" data-clear class="input js-sleep" aria-label="就寝" value="${cur.sleep || ""}">
          </label>
        </div>
      </div>
    `);

    /* 「この日を『あの日』に出さない」の札は外した。
       付いている印（store の quiet）と、その効き目はそのまま残す。 */

    KN.ui.whenFields(body);
    const memo = body.querySelector(".js-memo");
    const wakeEl = body.querySelector(".js-wake");
    const sleepEl = body.querySelector(".js-sleep");

    /* 打った先から保存します。「保存」を押さずに閉じても残る——押し忘れで
       消えるほうが、間違って残るよりずっと痛いので（食事の四枠と同じ考え）。
       打つたびに書くと重いので、手が止まってから 500ms 後に一度だけ。 */
    let timer = 0;
    /* 下書きした日付・カウントダウンは、開いただけでは保存しません。
       ここを cur.memo（元の値）ではなく memoInit（下書き後の値）に
       しておけば、何も打たずに閉じたときは「変わっていない」扱いになり
       ます——空の日を覗いただけで記録ができてしまうのを防ぎます。 */
    let last = JSON.stringify([memoInit, cur.wake || "", cur.sleep || ""]);
    const first = last;
    /* 下書き（日付とカウントダウン）は、**本文に触れたときだけ**残します。
       時刻だけ入れたとき、下書きの日付だけの本文が残らないように。触れていなければ、本文は元のまま。 */
    const drafted = memoInit !== (cur.memo || "");
    let touched = false;
    if (memo) memo.addEventListener("input", () => { touched = true; });
    const memoOut = () => (drafted && !touched ? (cur.memo || "") : memo.value);
    const save = () => {
      clearTimeout(timer); timer = 0;
      const now = JSON.stringify([memo ? memo.value : "", wakeEl.value, sleepEl.value]);
      if (now === last) return;
      last = now;
      const times = { wake: wakeEl.value || null, sleep: sleepEl.value || null };
      // 本文の欄が無い（読めない日）ときは、本文を渡しません——元の本文はそのまま。
      store.setDayLog(day, memo ? Object.assign({ memo: memoOut() }, times) : times);
      /* daily が出ていれば、いまの setDayLog で store の subscribe がもう組み直しています
         （app.js）。ここでも組むと、打っているあいだ 3 秒おきに画面を二度組んでいました
         （docs/motion.md の「押した一拍を軽く」）。出ていないときだけ、ここで。 */
      if (!root || !root.classList.contains("is-active")) render();
    };
    /* 音声入力で話し続けると、手が止まる 500ms が来ないまま字が増えていきます。
       待ちは最初の一字から数えて 3 秒まで——話し続けていても 3 秒おきには残ります。 */
    let since = 0;
    const queue = () => {
      clearTimeout(timer);
      if (!timer) since = Date.now();
      timer = setTimeout(save, Math.max(0, Math.min(500, since + 3000 - Date.now())));
    };
    [memo, wakeEl, sleepEl].filter(Boolean).forEach((el) => {
      el.addEventListener("input", queue);
      el.addEventListener("change", save);
      el.addEventListener("blur", save);
    });
    /* 裏へ回る・閉じられる瞬間は、待っている分をその場で書きます。app.js の
       store.flush() はこれより先に走るので、ここでもう一度 flush します。 */
    const hide = () => { if (timer) { save(); store.flush(); } };
    const onVis = () => { if (document.visibilityState === "hidden") hide(); };
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", onVis);
    let unwatch = () => {};
    const close = () => {
      unwatch();
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", onVis);
      save();
      /* 自動で残す紙は、閉じたときに一言（開いたときと変わっていれば）。 */
      if (last !== first) KN.ui.toast("更新しました");
    };

    const h = KN.ui.sheet({
      title: `${label} の日記`,
      content: body,
      /* 日記・積み上げの書く紙は、ノートと同じ四隅の丸い白いカード。後ろは暗くしない。 */
      cls: "is-card",
      clear: true,
      // 自動で保存しているので、閉じるときに引き止めません。
      guard: false,
      footer: histFoot(memo, node(html`<button class="btn btn-primary btn-block js-ok">閉じる</button>`)),
      onClose: close,
      ...(opts && opts.over ? { as: "dialog" } : {}),
    });
    /* 書く行のすぐ上（いちばん新しい行）が見える位置から始める。 */
    { const pv = h.el.querySelector(".wr-prev"); if (pv) requestAnimationFrame(() => { pv.scrollTop = pv.scrollHeight; }); }
    /* 日記だけの鍵が閉じたら、この紙も閉じる（閉じれば残す）。 */
    if (KN.lock) unwatch = KN.lock.diarySheet(() => h.close());
    h.el.querySelector(".js-ok").addEventListener("click", () => {
      save();
      KN.motion.fire("select");
      h.close();
    });

    /* 開いてすぐには入力モードにしません（キーボードを自動で出さない）。
       カーソルは押して打ち始めたときのために**いちばん後ろ**へ。先頭に
       置くと、続きを書こうとした人が毎回いちばん下まで指で送ることに
       なります（日記は足していくものなので、書き足す場所はいつも末尾
       です）。 */
    if (!memo) return;
    const end = memo.value.length;
    try { memo.setSelectionRange(end, end); } catch (_) { /* time 欄などでは投げます */ }
    memo.scrollTop = memo.scrollHeight;
  }

  /* ================================================================
     思考のホーム・時刻ごとの日記（docs/thinking.md）
     本文は一つの文字のまま（KN.diaryPosts）。一件は「このアプリが書いた時刻の行」（見えない印つき）から次のその行の前まで。
     ================================================================ */

  const dayLabel = (day) => {
    const dt = U.dayDate(day);
    return dt ? `${dt.getMonth() + 1}月${dt.getDate()}日(${U.weekdayJa(day)})` : day;
  };
  const memoOf = (day) => String((store.dayLog(day) || {}).memo || "");

  /* 今日の問い（store.asks。この端末の記録にだけある）：日付で引き、どこにもしまわない。その日より前に「？問い」の行を書いた問いは引かない
     （全部書いたら一周して元の並び）。三つに一つは、その日より前に自分で書いた「？」の問い（元の並びに無いもの）。
     「別の問い」は開いているあいだだけ、出た問いを避けてでたらめに飛ぶ（決まった順に回さない）。 */
  const askKey = (s) => String(s || "").normalize("NFKC").replace(/\s+/g, "").replace(/\?+$/, "");
  /** その日より前に書いた「？」の行：ノート（作った日がその日より前）だけ。日記からは引かない。鍵のかかったノートは引かない。 */
  function pastAsks(day) {
    const F = KN.noteFormat, out = [];
    if (!F) return out;
    if (KN.notes && KN.notes.state() === "on" && !(KN.lock && KN.lock.hides("notes"))) {
      KN.notes.list().forEach((n) => {
        if (U.dayKey(new Date(n.createdAt)) < day) F.asks(n.body).forEach((a) => out.push({ text: a.text, note: n.id, line: a.line }));
      });
    }
    return out;
  }
  /* 日ごとの今の引き（daily は隣の日も組むので、日ごとに持つ）。読み込み直せば空。 */
  const askTurns = new Map();
  /* 最近出た問い（設定 askSeen＝問いの字の鍵の並び、新しい順。reconcile に足さず読むところで既定）。 */
  const ASK_SEEN = 60;
  const askSeenOf = () => { const a = (store.get().settings || {}).askSeen; return Array.isArray(a) ? a : []; };
  function askSaw(text) {
    const k = askKey(text);
    if (!k) return;
    const list = [k].concat(askSeenOf().filter((x) => x !== k)).slice(0, ASK_SEEN);
    setTimeout(() => store.update((s) => { s.settings.askSeen = list; }), 0);   // 組み立ての最中に書かない
  }
  /** でたらめに引く。最近出た問いと今の問いを避け、出尽くしたら今の問いだけ避ける。 */
  function askPick(day, past, now) {
    const seen = new Set(askSeenOf());
    let other = 0;
    for (let i = 0; i < 80; i++) {
      const n = Math.floor(Math.random() * 1e6) + 1, t = askOf(day, past, n).text;
      if (!t || t === now) continue;
      if (!seen.has(askKey(t))) return n;
      other = other || n;
    }
    return other;
  }
  let askRepaint = null, askAway = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { askAway = Date.now(); return; }
    if (askAway && Date.now() - askAway > 2 * 60 * 1000 && askRepaint) askRepaint();
    askAway = 0;
  });
  function askOf(day, past, turn) {
    const known = new Set((store.get().asks || []).map((a) => askKey(a.q)));
    const done = new Set(past.map((a) => askKey(a.text)));
    /* 一区切りにした問い（設定 askRest）は引かない。 */
    const rm = (store.get().settings || {}).askRest;
    const rest = rm && typeof rm === "object" ? rm : {};
    /* 考えない問い（設定 askNo。問いの面・今日の問いの「考えない」）は、どこにも引かない。 */
    const nm = (store.get().settings || {}).askNo;
    const no = nm && typeof nm === "object" ? nm : {};
    const all = (store.get().asks || []).filter((a) => !no[askKey(a.q)]);
    const fresh = all.filter((a) => !done.has(askKey(a.q)) && !rest[askKey(a.q)]);
    /* 重さは引く日を選ぶだけ（平日は重い問いを外し、休みの日は軽い問いを外す）。出さない。 */
    const dt = U.dayDate(day), off = dt && (dt.getDay() === 0 || dt.getDay() === 6);
    const fit = (list) => { const f = list.filter((a) => (off ? a.w !== 1 : a.w !== 3)); return f.length ? f : list; };
    const awake = all.filter((a) => !rest[askKey(a.q)]);
    const base = fit(fresh.length ? fresh : awake.length ? awake : all);
    const seen = new Set();
    const mine = past.filter((a) => { const k = askKey(a.text); if (known.has(k) || seen.has(k) || rest[k]) return false; seen.add(k); return true; });
    let h = 0;
    for (const c of String(day)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const k = h + (turn != null ? turn : askTurns.get(day) || 0);
    if (mine.length && k % 3 === 2) return { ...mine[Math.floor(k / 3) % mine.length], mine: true };
    const a = base[k % base.length] || {};
    return { text: a.q || "", hint: a.hint || "", from: a.from || "" };
  }

  /** daily の冒頭：ノート・思考 の小さな札と、今日の問い。説明は書かない。日記を書く口は線の筆と＋。 */
  function thinkHome(day) {
    if (day !== U.todayKey()) return null;
    const el = node(html`
      <div class="think-home">
        <section class="think-today">
          <span class="think-today-t js-think-t"></span>
          <p class="think-today-q js-think-q"></p>
          <div class="ask-ctx js-think-ctx" hidden><p class="ask-ctx-from js-think-from"></p><p class="ask-ctx-t js-think-hint"></p></div>
          <div class="think-today-acts">
            <button type="button" class="think-today-go js-think-today">${icon("thought")}<span>考える</span></button>
            <button type="button" class="think-today-other js-think-other">${icon("shuffle")}<span>別の問い</span></button>
            <button type="button" class="think-today-other js-think-no" aria-label="考えない">${icon("close")}</button>
          </div>
        </section>
      </div>
    `);
    /* 今日の問いは今日だけ。 */
    const q = el.querySelector(".js-think-q"), qt = el.querySelector(".js-think-t");
    const past = pastAsks(day);
    /* 開くたびに（読み込み・しばらく離れて戻る・日が替わる）でたらめに引き直す。同じ画面の組み直しでは替えない。 */
    const fresh = !askTurns.has(day);
    if (fresh) askTurns.set(day, askPick(day, past, ""));
    let cur;
    /* 問いの下に出典と文脈（そのときのこと）。思い出すきっかけなので畳まない。自分の問いには無い。 */
    const ctx = el.querySelector(".js-think-ctx"), from = el.querySelector(".js-think-from"), hint = el.querySelector(".js-think-hint");
    const noBtn = el.querySelector(".js-think-no");
    const paint = () => {
      cur = askOf(day, past); q.textContent = cur.text; qt.textContent = cur.mine ? "あなたの問い" : "今日の問い";
      from.textContent = cur.from || ""; from.hidden = !cur.from;
      hint.textContent = cur.hint || ""; hint.hidden = !cur.hint;
      ctx.hidden = !cur.from && !cur.hint;
      noBtn.hidden = !!cur.mine;
    };
    paint();
    if (fresh) askSaw(cur.text);
    askRepaint = () => { if (!el.isConnected) return; askTurns.set(day, askPick(day, past, cur.text)); paint(); askSaw(cur.text); };
    /* 問いの元が無い端末（取り込む前・ほかの人）で、自分の問いも無いときは、札ごと出さない。 */
    if (!cur.text) return null;
    else el.querySelector(".js-think-other").addEventListener("click", () => {
      KN.motion.fire("select");
      askTurns.set(day, askPick(day, past, cur.text));
      paint();
      askSaw(cur.text);
      turnIn();
    });
    /* 問いが替わった一拍：字が下から浮かんで入る（m-add と同じ形。字が黙って差し替わると、替わったと気づけない）。 */
    const turnIn = () => {
      if (KN.motion.still()) return;
      const t = { duration: KN.motion.ms("--m-add"), easing: KN.motion.ease("--ease-out") };
      [q, ctx].forEach((x, i) => !x.hidden && x.animate([{ opacity: 0, translate: "0 8px" }, { opacity: 1, translate: "0 0" }],
        { ...t, delay: i * KN.motion.ms("--m-stagger") }));
    };
    /* 考えない：この問いを二度と引かない（設定 askNo。字と系統も持つ。問いの面の畳んだ段から戻せる）。 */
    if (cur.text) noBtn.addEventListener("click", () => {
      if (cur.mine) return;
      KN.motion.fire("select");
      const a = (store.get().asks || []).find((x) => askKey(x.q) === askKey(cur.text)) || { q: cur.text };
      const k = askKey(a.q);
      const put = (on) => store.update((s) => {
        const m = { ...(s.settings.askNo && typeof s.settings.askNo === "object" ? s.settings.askNo : {}) };
        if (on) m[k] = { t: new Date().toISOString(), q: a.q, g: a.g || "" }; else delete m[k];
        s.settings.askNo = m;
      });
      askTurns.set(day, askPick(day, past, cur.text));
      put(true);
      KN.ui.toast("考えない問いにしました", { action: { label: "元に戻す", onClick: () => put(false) } });
      if (el.isConnected) { paint(); askSaw(cur.text); turnIn(); }
      if (!cur.text && el.isConnected) { const t = el.querySelector(".think-today"); if (t) t.remove(); }
    });
    /* 答える紙（問いは欄の外。保存は「？問い」を頭にしたノート）。ノートが開けなければ、「？」の行を頭に置いた
       日記の紙。打つまでは書かない。自分の問いは写さず、書いたところ（そのノートの行）へ。 */
    const go = el.querySelector(".js-think-today");
    if (go) go.addEventListener("click", () => {
      const NS = KN.screens.notes;
      /* 答える紙は今日の問いの札から膨らみ、閉じると札へ縮んで戻る。 */
      const grow = { from: el.querySelector(".think-today"), back: () => document.querySelector(".screen.is-active .think-today") };
      if (!cur.mine) { if (!(NS && NS.answer && NS.answer(cur.text, grow))) openPost(day, null, `？${cur.text}\n`); return; }
      KN.motion.fire("select");
      /* 答えのノート（頭の行が「？問い」。＋でつくった問いも）は答える紙で続きを。 */
      if (cur.note && cur.line === 0 && NS && NS.answer && NS.answer(cur.text, grow)) return;
      if (cur.note) { KN.app.showScreen("notes"); KN.screens.notes.open(cur.note, null, { line: cur.line, after: backHere }); }
    });
    return el;
  }

  /* 長い一件は頭の三行と終わりの三行だけ見せて畳み（どこまで書いたかがすぐ読めるように）、吹き出しを押すと
     伸びる・もう一度で縮む。終わりの三行は同じ字の写し（.arc-post-tail。読み上げない）。直す・コピーは左の余白の
     ボタンで（押す先が被らないように）。畳むかどうかは置かれてから測る（隣の日の紙は document の外で組むので、
     組んだときには測れない）。見張りは行ごと（捨てた行と一緒に消える）。開いた一件は覚えておき、組み直しても
     開いたまま——測るまでは畳んでおき、長いと分かってから開く（短い一件に「縮む」が出ないように）。 */
  const postOpen = new Set();
  const FOLD_OVER = 8; /* 畳むのは八行より長いときだけ（隠すのが二行以下なら畳まない） */
  function watchFold(posts) {
    if (!posts.length) return;
    if (typeof ResizeObserver !== "function") { posts.forEach((p) => p.classList.remove("is-folded")); return; }
    const ro = new ResizeObserver((list) => {
      /* 測るのはまとめて先に、書くのはあと（traps の「測るのは書く前に」）。 */
      const seen = list.filter((e) => e.target.clientWidth > 0)
        .map((e) => [e.target, e.target.scrollHeight > e.target.clientHeight * FOLD_OVER / 3 + 1]);
      seen.forEach(([t, long]) => {
        ro.unobserve(t);
        const p = t.closest(".arc-post");
        p.classList.toggle("can-more", long);
        if (!long || postOpen.has(p.dataset.key)) setFold(p, false);
      });
    });
    posts.forEach((p) => ro.observe(p.querySelector(".arc-post-text")));
  }
  function setFold(p, folded) {
    p.classList.toggle("is-folded", folded);
    const more = p.querySelector(".arc-post-more");
    if (more) { more.setAttribute("aria-expanded", String(!folded)); more.setAttribute("aria-label", folded ? "全文を読む" : "たたむ"); }
    if (folded) postOpen.delete(p.dataset.key); else if (p.classList.contains("can-more")) postOpen.add(p.dataset.key);
  }
  /* 頭が日付と育休の行だけ（日記の下書きの字）なら、直す・コピーのボタンは出さない（直す要が無い）。 */
  const stampOnly = (text) => String(text).split("\n").every((l) => !l.trim()
    || isStampLine(l.trim()));

  /** Daily Log の ⋯：今日の一枚と、時刻ごとの頁では一枚で開く（作成・更新の時刻は ⋯ の中。構1）。 */
  function logMore(day) {
    const out = day <= U.todayKey() && KN.dayPhoto ? KN.dayPhoto.items(day).slice() : [];
    const d = store.dayLog(day);
    if (chatView() && d && (d.createdAt || d.wake || d.sleep || String(d.memo || "").trim())) {
      const sub = S().showStamps === false || !d.createdAt ? ""
        : `作成 ${U.formatStamp(d.createdAt)}${edits(d) ? ` ・ 更新 ${U.formatStamp(d.updatedAt)}` : ""}`;
      out.push({ icon: "edit", label: "一枚で開く", sub, onPick: () => openLogSheet(day) });
    }
    return out;
  }

  /** 「更新」を出すか。同じ分のうちに直しただけなら、作成と同じ字が二つ並ぶだけなので出さない。 */
  function edits(d) {
    return !!(d.updatedAt && d.createdAt && d.updatedAt !== d.createdAt
      && U.formatStamp(d.updatedAt) !== U.formatStamp(d.createdAt));
  }

  /** 時刻ごとの日記の行。本文の字は足し引きせず、切って並べるだけ。
      本文がまだ無い日（起床・就寝だけ入った日）も、一日ぶんなら頭の日付と育休の行を出す（空の日と同じ顔）。 */
  /** 天気の一行（F6 の D3・js/weather.js）：日の数字の下に絵と「最高°／最低°」。場所を選んでいない・無い日は何も出さない。 */
  function wxOf(day) {
    const w = KN.weather && KN.weather.of(day);
    return w ? html`<span class="arc-log-wx" role="img" aria-label="${w.label} 最高${w.max}度 最低${w.min}度">${icon(w.icon)}<span>${w.max}°／${w.min}°</span></span>` : "";
  }

  /* 頁の材料（構1・README 6.2）。記録から引くだけ（写しを持たない）。並べるのは KN.dayPage.rows。
     からだは今の daily のコピーと同じ範囲（体重・歩数・睡眠・食事。飲酒は出さない）。 */
  const pad2 = (n) => String(n).padStart(2, "0");
  function localOf(iso) {
    const t = new Date(iso);
    return isNaN(t) ? {} : { day: U.dayKey(t), clock: `${pad2(t.getHours())}:${pad2(t.getMinutes())}` };
  }
  function pageOf(d, items, noDone) {
    const day = d.date;
    const feed = store.dayFeed(day).filter((f) => !noDone || f.src !== "todo");
    const byId = new Map(store.get().todos.map((t) => [t.id, t]));
    const times = S().showDayTimes !== false;
    const w = store.weightOfDay(day);
    return KN.dayPage.rows({
      day, posts: items,
      todos: feed.filter((f) => f.src === "todo").map((f) => {
        const t = byId.get(f.id) || {}, l = localOf(f.at);
        return { id: f.id, title: f.title, due: t.due || null, time: t.time || null, doneDay: l.day, doneClock: l.clock };
      }),
      bought: feed.filter((f) => f.src === "item").map((f) => Object.assign({ id: f.id, title: f.title }, localOf(f.at))),
      meals: store.mealsOfDay(day).map((m) => ({ slot: m.slot, time: m.time,
        text: String(m.memo || "").trim() || (m.items || []).map((x) => x.name).join("、") })),
      weight: w ? { time: w.time, kg: KN.diet.bodyKg(w) } : null,   /* 服を引いた値（線・平均と同じ） */
      wake: times ? d.wake : null, sleep: times ? d.sleep : null,
      sleepMin: store.healthValue(day, "sleep"), steps: store.healthValue(day, "steps"),
      slotOf: KN.sky ? (min) => { const t = U.dayDate(day); t.setHours(0, min, 0, 0); return KN.sky.slotOf(t); } : null,
    });
  }
  const sleepLabel = (m) => `${Math.floor(m / 60)}時間${pad2(Math.round(m % 60))}分`;
  const pgAt = (x, cls) => html`<span class="pg-at ${cls || ""} ${x.showAt === false ? "is-same" : ""} ${x.brk ? "is-brk" : ""}">${x.at}</span>`;
  const pgTitles = (x) => (x.items || [x.item]).map((i) => i.title).join("、");
  /** 頁の事実の行（起床・就寝・体重・食事・済ませた・買った）。頁と書く紙の直前の行で同じもの。 */
  function pgFact(x) {
    switch (x.kind) {
      case "wake": return html`<span class="pg-row is-fact is-times js-times" role="button" tabindex="0">${pgAt(x)}<span class="pg-body">起床${x.sleepMin != null ? `　眠り ${sleepLabel(x.sleepMin)}` : ""}</span></span>`;
      case "sleep": return html`<span class="pg-row is-fact is-times js-times" role="button" tabindex="0">${pgAt(x)}<span class="pg-body">就寝</span></span>`;
      case "weight": return html`<span class="pg-row is-fact">${pgAt(x)}<span class="pg-body">体重 ${x.kg}kg</span></span>`;
      case "meal": return html`<span class="pg-row is-fact ${x.brk ? "is-brk" : ""}">${pgAt(x)}<span class="pg-body">${x.text}</span></span>`;
      case "done": case "bought": return html`<button type="button" class="pg-row is-${x.kind} ${x.many ? "is-many" : ""} ${x.brk ? "is-brk" : ""}" data-src="${x.kind === "done" ? "todo" : "item"}"
          aria-label="${x.kind === "done" ? "済ませたこと" : "買ったもの"} ${x.at} ${pgTitles(x)}">${pgAt(x)}<span class="pg-body">${icon(x.kind === "done" ? "check" : "cart")}<span class="pg-title">${pgTitles(x)}</span></span></button>`;
      default: return "";
    }
  }

  /* 「いま」の線と、線の下の今日のこれから（構3②③・README 6.3・6.1）。今日の頁だけ。線は時刻の丸薬・線・筆だけ
     （残り・割合は足さない。予定が無い日は線と筆だけ）。これからは今の時間割と同じ並び（KN.plan.buildDay。今日済ませた
     ものも渡して、これからの時間を食べさせない）。過ぎてもまだの用事も線の下（赤くしない）。丸＝やることの済ませる（tick）、
     押す＝用事の紙。動かす・詰める・長さは無い。置き直しは分の拍（nowTick）で、並びが替わる分（data-next）に来たときだけ。 */
  const nowMin = () => { const t = new Date(); return t.getHours() * 60 + t.getMinutes(); };
  const rankOf = (x) => (x.kind === "sleep" && x.min < 300 ? x.min + 1440 : x.min);   // 就寝の 0〜5時は夜の続き（day-page の night）
  /* まん中の頁（構4a・shots/vision/stages.md 構4）：tasks の今日の面の頭に、「いま」より上を daily の頁と同じ行で（組み・道具も同じ）。
     切り目は時計（「いま」より後の時刻の行と、あとから・足もとから下を切る）。頭の日付と育休だけの一件・足もとは出さない（日付は題が言う）。鍵のあいだ・本文を読めない日は
     daily と同じく頁を組まない（面は覆わない）。済ませた用事は面の下の「済ませたもの」が持つ（MID_DONE＝false。✓で戻す口が
     あるので。見比べ shots/vision/09-4a-compare.jpg の B）。 */
  const MID_DONE = false;
  const midReadable = (d) => diaryBody() === "ok" && !outText(d);   // 本文を出さない頁なので、日記の鍵では消さない
  const midDay = (day) => Object.assign({ date: day, memo: "" }, store.dayLog(day) || {});
  function midCut(list) {
    const m = nowMin();
    /* 鍵が閉じているあいだは、食事のメモと体重の行も組まない（日記の頁と同じ）。 */
    const shut = diaryShut();
    const rows = list.filter((x) => x.zone !== "foot" && !(x.kind === "head" && stampOnly(x.post.text))
      && !(shut && (x.kind === "meal" || x.kind === "weight")));
    const cut = rows.findIndex((x) => x.zone === "end" || (x.zone === "time" && rankOf(x) > m));
    return cut < 0 ? rows : rows.slice(0, cut);
  }
  /** まん中の頁の行（無ければ null）。 */
  function midPage(day) {
    const d = midDay(day);
    const row = midReadable(d) && chatRow(d, true, true);
    return row && row.querySelector(".pg-row") ? row : null;
  }
  /** まん中の頁の組み直しの印（tasks の sheetDigest が足す）。 */
  function midSig(day) {
    const d = midDay(day);
    return midReadable(d) ? JSON.stringify(midCut(pageOf(d, KN.diaryPosts.parse(d.memo || ""), !MID_DONE))) : "";
  }

  /** 左の列の日付（その日の刷り色の数字と曜、天気のある日は天気）。 */
  const dayCell = (key) => { const t = U.dayDate(key); return html`<span class="arc-log-day" data-ink="${U.inkOf(key)}"><b>${t ? String(t.getDate()) : ""}</b><i>${t ? U.weekdayJa(key) : ""}</i>${wxOf(key)}</span>`; };

  /** 時刻ごとの日記を頁の行に（構1・README 6.1・6.4）。左の列に時刻、右に中身。
      よかったことは字の下の罫が刷り色、済ませたこと・事実は一行。箱は持たない。言葉の行を押すと道具（直す・写す・ノートへ移す）。
      本文の字は足し引きせず、切って並べるだけ。本文がまだ無い日も、一日ぶんなら頭の日付と育休の行。 */
  function chatRow(d, one, mid) {
    const items = KN.diaryPosts.parse(d.memo || "");
    const list = pageOf(d, items, mid && !MID_DONE);
    /* 一日ぶんの頁では、日付は頭が言う（天気のある日だけ、左の列に）。 */
    const cell = one && !wxOf(d.date) ? "" : dayCell(d.date);
    const post = (x, first) => {
      const p = x.post, good = KN.diaryPosts.isGood(p.text);
      /* まん中（席3）は本文を出さず「時刻 日記」の一行（押すとその一件の直す紙）。 */
      if (mid) return html`<button type="button" class="pg-row is-fact is-diary-at ${x.brk ? "is-brk" : ""}" data-k="${x.k}" aria-label="${p.mark ? x.at : ""} 日記を直す"><span class="pg-at">${p.mark ? x.at : ""}</span><span class="pg-body">日記</span></button>`;
      const tools = !(!p.mark && stampOnly(p.text));
      return html`
        <span class="arc-post pg-row is-folded ${p.mark ? "" : "is-head"} ${good ? "is-good" : ""} ${x.brk ? "is-brk" : ""}" data-k="${x.k}" data-key="${d.date}|${p.start}"
          >${first ? html`<span class="pg-at">${cell}</span>` : p.mark ? html`<span class="pg-at arc-post-at ${x.showAt === false ? "is-same" : ""} ${x.brk ? "is-brk" : ""} ${p.date ? "is-later" : ""}">${good ? icon("sun") : ""}${x.at}</span>` : html`<span class="pg-at"></span>`}<span class="arc-post-body"
            >${tools ? html`<span class="arc-post-text" role="button" tabindex="0" aria-expanded="false">` : html`<span class="arc-post-text">`}${KN.diaryPosts.bare(p.text)}</span
            ><button type="button" class="arc-post-more" aria-expanded="false" aria-label="全文を読む">${icon("chevron-down")}<span>全文を読む</span></button
            ><span class="arc-post-tail" aria-hidden="true">${KN.diaryPosts.bare(p.text)}</span
            >${tools ? html`<span class="arc-post-acts"
              ><button type="button" class="arc-post-act js-post-edit">${icon("edit")}<span>直す</span></button
              ><button type="button" class="arc-post-act js-post-copy">${icon("copy")}<span>写す</span></button
              ><button type="button" class="arc-post-act js-post-move">${icon("notes")}<span>ノートへ移す</span></button></span>` : ""}</span></span>`;
    };
    const rows = mid ? midCut(list) : list.filter((x) => x.zone !== "foot");
    const foot = list.filter((x) => !mid && x.zone === "foot").map((x) => x.kind === "steps" ? `歩数 ${Math.round(x.steps).toLocaleString()}歩`
      : x.kind === "weight" ? `体重 ${x.kg}kg` : `眠り ${sleepLabel(x.sleepMin)}`);
    const hasPost = items.length > 0;
    const firstHead = !mid && rows.length && rows[0].kind === "head";
    const row = node(html`
      <div class="arc-log-row is-chat is-page ${mid ? "is-mid" : ""} ${d.date === U.todayKey() ? "is-today" : ""}" data-day="${d.date}">
        <span class="arc-log-text">
          <span class="arc-posts">${firstHead || mid || (hasPost && !cell) ? "" : html`<span class="pg-row is-day"><span class="pg-at">${cell}</span>${hasPost ? html`<span class="pg-body"></span>` : html`<span class="pg-body">${one ? html`<span class="arc-log-stamp">${dailyStamp(d.date).trim()}</span>` : ""}<span class="arc-post is-blank" data-k="-1"><span class="arc-post-body"><span class="arc-post-text" role="button" tabindex="0">${icon("edit")}この日のことを書く</span></span></span></span>`}</span>`}${rows.map((x, i) => (x.post ? post(x, i === 0 && firstHead) : pgFact(x)))}</span>
          ${foot.length ? html`<span class="pg-foot">${foot.join("　")}</span>` : ""}
        </span>
      </div>
    `);
    row.querySelectorAll(".js-times").forEach((el) => {
      el.addEventListener("click", () => openLogSheet(d.date));
      el.addEventListener("keydown", (e) => {
        if (!KN.util.isEnter(e) && e.key !== " ") return;
        e.preventDefault();
        openLogSheet(d.date);
      });
    });
    /* やること・買うものは、それぞれのタブが本体です。 */
    row.querySelectorAll("button.pg-row[data-src]").forEach((el) => el.addEventListener("click", () => {
      KN.motion.fire("select");
      KN.app.showScreen(el.dataset.src === "todo" ? "todo" : "list");
    }));
    row.querySelectorAll("button.is-diary-at").forEach((el) => el.addEventListener("click", () => {
      const x = items[Number(el.dataset.k)];
      if (diaryShut()) { askDiary(); return; }   // 本文が開く紙なので、鍵が閉じていれば開けてから（もう一度押す）
      if (x) openPost(d.date, x);
    }));
    /* 選んでいるあいだは押したことにしない（選んだそばから選択が消えないように）。 */
    const selecting = (el) => {
      const sel = window.getSelection && window.getSelection();
      return !!(sel && sel.rangeCount && !sel.isCollapsed && el.contains(sel.anchorNode));
    };
    /* 道具は器ごと伸び縮み（一コマで出て下の行が跳んでいた。motion の reveal）。 */
    const setTools = (el, on) => {
      const tx = el.querySelector(".arc-post-text");
      if (tx) tx.setAttribute("aria-expanded", String(on));
      KN.motion.reveal(el, on, (v) => el.classList.toggle("is-tools", v), el.querySelector(".arc-post-acts"));
    };
    row.querySelectorAll(".arc-post").forEach((el) => {
      const k = Number(el.dataset.k);
      if (k < 0) {
        const text = el.querySelector(".arc-post-text");
        const go = () => openPost(d.date, null);
        text.addEventListener("click", go);
        text.addEventListener("keydown", (e) => { if (!KN.util.isEnter(e) && e.key !== " ") return; e.preventDefault(); go(); });
        return;
      }
      const x = items[k];
      const edit = el.querySelector(".js-post-edit");
      if (edit) edit.addEventListener("click", (e) => { e.stopPropagation(); setTools(el, false); openPost(d.date, x); });
      const copy = el.querySelector(".js-post-copy");
      if (copy) copy.addEventListener("click", (e) => {
        e.stopPropagation();
        if (bodyBlocked()) return;
        copyText(KN.diaryPosts.outText(x.text)).then((ok) => {
          KN.motion.fire("select");
          KN.ui.toast(ok ? "コピーしました" : "コピーできませんでした");
        });
      });
      const move = el.querySelector(".js-post-move");
      if (move) move.addEventListener("click", (e) => {
        e.stopPropagation();
        setTools(el, false);
        if (diaryShut() || bodyBlocked()) return;
        const m = memoOf(d.date);
        if (!KN.diaryPosts.still(m, x)) { KN.ui.toast("日記が変わっていました"); render(); return; }
        moveToNote(d.date, { at: KN.diaryPosts.chunkAt(x), chunk: KN.diaryPosts.chunkOf(m, x), mark: x.mark, text: x.text });
      });
      el.querySelector(".arc-post-more").addEventListener("click", (e) => {
        e.stopPropagation();
        setFold(el, !el.classList.contains("is-folded"));
      });
      /* 言葉の行を押すと道具（もう一度で畳む）。ほかの行の道具は閉じる。 */
      const text = el.querySelector(".arc-post-text");
      if (!el.querySelector(".arc-post-acts")) return;
      const toggle = () => {
        if (selecting(el)) return;
        const on = text.getAttribute("aria-expanded") !== "true";   // 縮んでいる途中も is-tools は付いている
        row.querySelectorAll(".arc-post.is-tools").forEach((o) => setTools(o, false));
        setTools(el, on);
        KN.motion.fire("select");
      };
      text.addEventListener("click", toggle);
      text.addEventListener("keydown", (e) => { if (!KN.util.isEnter(e) && e.key !== " ") return; e.preventDefault(); toggle(); });
    });
    watchFold([...row.querySelectorAll(".arc-post.is-folded")]);
    return row;
  }

  /* 日記の紙の ↶ ↷。ノートの帯と同じ控え
     （KN.noteFormat.history）で、紙を開いているあいだだけの記憶。貼ったのは一手。戻した字は
     input を出して、打ったときと同じ保存の道を通す。押しても欄からカーソルを奪わない。 */
  function histFoot(memo, ok, lead) {
    const foot = node(html`<div class="arc-foot"></div>`);
    if (lead) foot.append(lead);
    if (memo) {
      foot.append(node(html`<button type="button" class="note-tool js-hist" data-k="undo" aria-label="取り消す" aria-disabled="true">${icon("undo")}</button>`));
      foot.append(node(html`<button type="button" class="note-tool js-hist" data-k="redo" aria-label="やり直す" aria-disabled="true">${icon("redo")}</button>`));
    }
    foot.append(ok);
    if (!memo) return foot;
    const hist = KN.noteFormat.history(
      () => ({ v: memo.value, s: memo.selectionStart, e: memo.selectionEnd }),
      (st) => {
        memo.value = st.v;
        try { memo.setSelectionRange(st.s, st.e); } catch (_) { /* 欄が出ていない */ }
        memo.dispatchEvent(new Event("input", { bubbles: true }));
      },
    );
    const btns = [...foot.querySelectorAll(".js-hist")];
    /* 字が変わるたびに呼ぶので、変わったときだけ書く（音声入力の邪魔をしない）。 */
    const paint = () => {
      const can = hist.can();
      btns.forEach((b) => {
        const off = String(!can[b.dataset.k]);
        if (b.getAttribute("aria-disabled") !== off) b.setAttribute("aria-disabled", off);
      });
    };
    memo.addEventListener("beforeinput", (e) => {
      const t = e.inputType || "";
      if (t === "historyUndo" || t === "historyRedo") return;
      const paste = t === "insertFromPaste" || t === "insertFromDrop";
      hist.note(paste ? "paste" : t.startsWith("delete") ? "del" : "type", paste);
    });
    memo.addEventListener("input", paint);
    const keep = (e) => { if (e.target.closest(".js-hist")) e.preventDefault(); };
    foot.addEventListener("pointerdown", keep);
    foot.addEventListener("mousedown", keep);
    foot.addEventListener("click", (e) => {
      const b = e.target.closest(".js-hist");
      if (!b || b.getAttribute("aria-disabled") === "true") return;
      U.haptic();
      hist[b.dataset.k]();
      paint();
    });
    return foot;
  }

  /** 書く紙の直前の行（構3・README 6.5）：頁と同じ組みを薄く、書く時刻までの全部（指で送って読める）。押せない。
      item … 直す一件（その前の行）。無ければ書く時刻まで（過ぎた日は頁の終わり）。鍵のあいだは組まない。 */
  function ghostRows(day, item) {
    if (diaryShut()) return "";
    const d = Object.assign({ date: day }, store.dayLog(day) || {});
    const list = pageOf(d, KN.diaryPosts.parse(d.memo || "")).filter((x) => x.zone === "time" || x.zone === "end");
    const now = new Date(), min = now.getHours() * 60 + now.getMinutes();
    let cut = list.length;
    if (item) cut = Math.max(0, list.findIndex((x) => x.post && x.post.start === item.start));
    else if (day === U.todayKey()) { const i = list.findIndex((x) => x.zone === "end" || x.kind === "sleep" || x.min > min); if (i >= 0) cut = i; }
    const two = list.slice(0, cut).map((x, i) => (i ? x : Object.assign({}, x, { showAt: true, brk: false })));
    if (!two.length) return "";
    const row = (x) => {
      if (!x.post) return pgFact(x);
      const p = x.post, good = KN.diaryPosts.isGood(p.text);
      return html`<span class="arc-post pg-row is-folded ${good ? "is-good" : ""}"><span class="pg-at arc-post-at ${p.date ? "is-later" : ""}">${good ? icon("sun") : ""}${x.at || ""}</span><span class="arc-post-body"><span class="arc-post-text">${KN.diaryPosts.bare(p.text)}</span></span></span>`;
    };
    return html`<div class="wr-prev" tabindex="-1"><div>${two.map(row)}</div></div>`;
  }

  /**
   * 時刻ごとの一件を書く・直す紙。item が無ければ新しい一件（時刻は打ち始めた時）。
   * 足すのは本文の終わりに。直すのは、開いたときの字が同じ場所にまだあるときだけ
   * ——無ければ上書きせず、新しい一件として残す（どちらに転んでも字は消えない）。
   * 打った先から残す（日記の紙と同じ：手が止まって 500ms、最初の一字から 3 秒まで）。
   * 直しても時刻の行は打ったときのまま。
   */
  function openPost(day, item, seed) {
    if (item && diaryShut()) { askDiary().then((ok) => { if (ok) openPost(day, item, seed); }); return; }
    if (bodyBlocked()) return;
    const P = KN.diaryPosts;
    if (store.memoOut(store.dayLog(day))) { KN.ui.toast(MISSING); return; }
    /* 写しの端末は記録に書かず、閉じたときに依頼を置く（js/desk-inbox.js）。 */
    if (KN.deskInbox && KN.deskInbox.on()) {
      KN.deskInbox.post(day, item, seed, `${dayLabel(day)}${item && item.mark ? ` ${item.date ? `${item.date} ` : ""}${item.at}` : ""}`);
      return;
    }
    const fresh = !item;
    /* 開いたときの一件が、もう同じ場所に無い（ほかで直した）なら、開かずに組み直す。 */
    if (!fresh && !P.still(memoOf(day), item)) { KN.ui.toast("日記が変わっていました"); render(); return; }
    /* 紙は頁と同じ組み（構3・README 6.5）：直前の行を薄く、いま書く行は時刻の列と枠の無い欄。
       よかったこと（docs/thinking.md）は帯の札で、この一件の印を付け外す（印は欄に見せない）。 */
    const good = !fresh && P.isGood(item.text);
    /* 紙ぜんぶで：最初に書く前の本文と、最後に書いた本文（新しく書いて空にしたら、そっくり戻す）。 */
    let before = null, after = null;
    const atOf = (mk) => { const m = P.markOf(mk); return m ? `${m.date ? `${m.date} ` : ""}${m.at}` : ""; };
    const atText = fresh ? atOf(P.mark(new Date(), day)) : item.mark ? atOf(item.mark) : "";

    const body = node(html`
      <div class="wr-page">
        ${ghostRows(day, item)}
        <div class="pg-row wr-cur ${good ? "is-good" : ""}">
          <span class="pg-at arc-post-at wr-at ${atText.includes("/") ? "is-later" : ""}">${icon("sun")}<span class="js-at">${atText}</span></span>
          <label class="field arc-memo-field wr-field">
            <textarea class="textarea grow-field js-memo" rows="3" aria-label="${good ? "よかったこと" : "日記"}" placeholder="${good ? "よかったこと" : "いまのことを一行から"}">${fresh ? seed || "" : P.bare(item.text)}</textarea>
          </label>
        </div>
      </div>
    `);
    const memo = body.querySelector(".js-memo");
    const cur = body.querySelector(".wr-cur");
    KN.ui.fit(memo);
    memo.addEventListener("input", () => KN.ui.fit(memo));
    /* 時刻の列は打ち始めた時（開いてから分が替わっても）。 */
    if (fresh) memo.addEventListener("input", () => { body.querySelector(".js-at").textContent = atOf(P.mark(new Date(), day)); }, { once: true });

    /* 書いた一件の、いまの場所。書いた場所にそのままあればそこ、無ければ同じ字の一件が一つだけのときその場所
       （同じ紙のもう一つの欄が前で長さを変えた）。どちらでもなければ -1。 */
    const where = (m, w) => {
      if (m.slice(w.at, w.at + w.chunk.length) === w.chunk) return w.at;
      const hit = P.parse(m).filter((x) => x.mark && P.chunkOf(m, x) === w.chunk);
      return hit.length === 1 ? P.chunkAt(hit[0]) : -1;
    };

    /**
     * 一つの欄が書く一件。lead … 中身の頭に置く印（よかったことは P.GOOD）。
     * 打った先から残す（日記の紙と同じ：手が止まって 500ms、最初の一字から 3 秒まで）。
     * wrote … この欄が本文に書いた（直す前は、開いたときの）字と場所。text は一件の中身。
     */
    const pen = (ta, lead, it) => {
      const p = {
        ta, lead, gone: false,
        wrote: it ? { at: P.chunkAt(it), chunk: P.chunkOf(memoOf(day), it), mark: it.mark, text: it.text } : null,
        /* 前からの一件は、打ったときだけ書く（開いて閉じただけで本文の形を変えない）。 */
        touched: false, changed: false, timer: 0,
      };
      let started = null, since = 0;
      p.empty = () => !P.clean(ta.value);
      p.save = () => {
        clearTimeout(p.timer); p.timer = 0;
        /* 書かないのは、まだ打っていないときだけ（読めない日は開く前に断っている。一枚の紙と同じ）。 */
        if (!p.touched || p.gone) return;
        const t = P.clean(ta.value);
        if (!t) return;                       // 空のうちは書かない（閉じたときに決める）
        const text = p.lead + t;
        const m = memoOf(day);
        const w = p.wrote;
        if (!w) {
          const mk = P.mark(started || new Date(), day);
          /* 本文の無い日は、頭に日付と育休の行（日記の紙の下書きと同じもの。コピーが日付を言わないので）。 */
          const r = P.add(m, text, mk, m.trim() ? "" : dailyStamp(day));
          if (!r) return;
          if (before == null) before = m;
          store.setDayLog(day, { memo: r.memo });
          p.wrote = { at: r.at, chunk: r.chunk, mark: mk, text };
          after = r.memo;
          return;
        }
        const next = P.chunk(w, text);
        if (next === w.chunk) return;
        const i = where(m, w);
        /* 書いた場所に、書いた字がもう無い：上書きせず、新しい一件として残す。 */
        if (i < 0) { p.wrote = null; p.save(); return; }
        w.at = i;
        const out = P.swap(m, w.at, w.chunk, next);
        store.setDayLog(day, { memo: out });
        w.chunk = next;
        w.text = text;
        after = out;
        p.changed = true;
      };
      /** この欄の一件を外した本文（外せなければ m のまま）。 */
      p.cut = (m) => {
        p.gone = true;
        const i = p.wrote ? where(m, p.wrote) : -1;
        const out = i < 0 ? null : P.take(m, i, p.wrote.chunk);
        return out == null ? m : out;
      };
      ta.addEventListener("input", () => {
        p.touched = true;
        if (!started) started = new Date();
        clearTimeout(p.timer);
        if (!p.timer) since = Date.now();
        p.timer = setTimeout(p.save, Math.max(0, Math.min(500, since + 3000 - Date.now())));
      });
      ta.addEventListener("blur", p.save);
      return p;
    };
    const main = pen(memo, good ? P.GOOD : "", item);
    const pens = [main];
    const saveAll = () => pens.forEach((p) => p.save());

    /* よかったことの札：押すとこの一件の印を付け外す（打ったのと同じ道で残す）。欄からカーソルを奪わない。 */
    const chip = node(html`<button type="button" class="arc-post-act wr-good" aria-pressed="${String(good)}">${icon("sun")}<span>よかったこと</span></button>`);
    const keepCaret = (e) => e.preventDefault();
    chip.addEventListener("pointerdown", keepCaret);
    chip.addEventListener("mousedown", keepCaret);
    chip.addEventListener("click", () => {
      const on = chip.getAttribute("aria-pressed") !== "true";
      U.haptic();
      chip.setAttribute("aria-pressed", String(on));
      cur.classList.toggle("is-good", on);
      memo.placeholder = on ? "よかったこと" : "いまのことを一行から";
      memo.setAttribute("aria-label", on ? "よかったこと" : "日記");
      main.lead = on ? P.GOOD : "";
      main.touched = true;
      main.save();
    });

    /* 裏へ回る・閉じられる瞬間は、待っている分をその場で（日記の紙と同じ）。 */
    const hide = () => { if (pens.some((p) => p.timer)) { saveAll(); store.flush(); } };
    const onVis = () => { if (document.visibilityState === "hidden") hide(); };
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", onVis);

    /** 一件を外す（空にして閉じた・「消す」）。この紙で書いた一件だけなら書く前の本文へ戻し、
        前からの一件は「元に戻す」を出す。 */
    let gone = false;
    const drop = (loud, list) => {
      const mine = list.filter((p) => p.wrote && !p.gone);
      if (!mine.length) return;
      const all = pens.every((p) => !p.wrote || p.gone || mine.includes(p));
      if (all) gone = true;
      const m = memoOf(day);
      let out = m;
      if (fresh && all && after != null && m === after) { out = before; mine.forEach((p) => { p.gone = true; }); }
      else mine.forEach((p) => { out = p.cut(out); });
      if (out === m) return;
      store.setDayLog(day, { memo: out });
      /* 新しく書いて空にしたのは、書かなかったのと同じ（黙って戻す）。それ以外は「元に戻す」。 */
      if (fresh && !loud) return;
      KN.ui.toast("消しました", { action: { label: "元に戻す", onClick: () => {
        if (memoOf(day) === out) store.setDayLog(day, { memo: m });
      } } });
    };
    /* 書き終えた字は同じ場所に残る（構3）：紙はその場で薄れ、頁はその一件の字が欄のあった高さに来るまで送る。 */
    let landY = null;
    const land = (at, y) => {
      if (at < 0) return;
      const screen = document.getElementById("screen-archive");
      if (!screen || screen.hidden) return;   // tasks の「いま」の筆から書いたとき（構4c）：隠れた頁は送らない
      const go = (n) => requestAnimationFrame(() => {
        const el = screen && screen.querySelector(`.arc-post[data-key="${day}|${at}"] .arc-post-text`);
        if (!el) { if (n) go(n - 1); return; }
        const sc = KN.app.scrollerOf(screen);
        const dy = el.getBoundingClientRect().top - y;
        if (sc && Math.abs(dy) > 1) sc.scrollTop += dy;
      });
      go(3);
    };
    let toNote = false, toPage = false;
    let unwatch = () => {};
    const close = () => {
      unwatch();
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", onVis);
      saveAll();
      if (gone) return;
      drop(false, pens.filter((p) => p.touched && p.empty()));
      if (gone) return;
      const kept = pens.filter((p) => p.wrote && !p.gone);
      if (toNote && main.wrote && !main.gone) { const c = Object.assign({}, main.wrote); setTimeout(() => moveToNote(day, c), 0); return; }
      /* 一枚で開く：本文ぜんぶと起床・就寝の紙へ（書いた一件は残してから）。 */
      if (toPage) { setTimeout(() => openLogSheet(day), 0); return; }
      if (landY != null && main.wrote && !main.gone) land(where(memoOf(day), main.wrote), landY);
      /* 書いた先から残す紙の一言（docs/look.md）：新しい一件は「保存しました」、直したら「更新しました」。 */
      if (fresh ? kept.length : main.changed) KN.ui.toast(fresh ? "保存しました" : "更新しました");
    };

    let h = null;
    const menu = [
      { icon: "notes", label: "ノートへ移す", onPick: () => { toNote = true; h.close(); } },
      { icon: "edit", label: "一枚で開く", onPick: () => { toPage = true; h.close(); } },
      { icon: "trash", label: "消す", danger: true, onPick: () => { saveAll(); drop(true, pens); h.close(); } },
    ];
    h = KN.ui.sheet({
      title: dayLabel(day),
      /* 開いた拍に日記の紙と分かるよう、書く口の「日記に書く」と同じ絵を題の前に（RS 2回目）。 */
      content: body,
      menu,
      cls: "is-card is-write",
      clear: true,
      // 打った先から残しているので、閉じるときに引き止めません。
      guard: false,
      footer: histFoot(memo, node(html`<button class="btn btn-primary btn-block wr-go js-ok">書き終える</button>`), chip),
      onClose: close,
    });
    /* 日記だけの鍵が閉じたら、この紙も閉じる（閉じれば残す）。 */
    if (KN.lock) unwatch = KN.lock.diarySheet(() => h.close());
    h.el.querySelector(".js-ok").addEventListener("click", () => {
      saveAll();
      KN.motion.fire("select");
      /* 測ってから書く（docs/traps.md）。下へ帰らず、いまの位置のまま薄れる。 */
      landY = memo.getBoundingClientRect().top;
      const s = h.el, prev = s.querySelector(".wr-prev"), foot = s.querySelector(".sheet-foot");
      /* 鍵盤が下がる拍に背・前の行・釦が伸びて字が跳ばないよう、姿をこの瞬間で止める。 */
      if (prev) prev.style.maxHeight = `${prev.offsetHeight}px`;
      foot.style.setProperty("--foot-drop", getComputedStyle(foot).getPropertyValue("--foot-drop"));
      Object.assign(s.style, { transform: getComputedStyle(s).transform, top: `${s.offsetTop}px`, bottom: "auto", height: `${s.offsetHeight}px` });
      s.classList.remove("is-from-origin", "is-ink");   // ＋へは帰らないので、＋の色に染まらない（画面ぜんぶが一瞬光る）
      h.el.style.transition = `opacity ${KN.motion.ms("--m-sheet-close")}ms ${KN.motion.ease("--ease-in")}`;
      h.el.style.opacity = "0";
      h.close();
    });
    /* 新しい一件は、押した流れのまま欄へ（iOS は同期で focus しないとキーボードを出さない）。
       前からの一件は日記の紙と同じく、カーソルを終わりに置くだけ。 */
    if (fresh) KN.ui.focusNow(memo);
    if (fresh && !seed) return;
    const end = memo.value.length;
    try { memo.setSelectionRange(end, end); } catch (_) { /* 投げる端末がある */ }
  }

  /** 一件の時刻（ノートの作った日へ）。時刻の無い頭は、その日のまま（時刻を作らない）。 */
  function postTime(day, c) {
    const dt = U.dayDate(day);
    const m = c.mark ? KN.diaryPosts.markOf(c.mark) : null;
    if (!dt || !m) return null;
    let y = dt.getFullYear(), mo = dt.getMonth(), d = dt.getDate();
    if (m.date) {
      const [mm, dd] = m.date.split("/").map(Number);
      /* 日記の日より前の月日なら、年をまたいで書いた（12/31 の日記を 1/2 に）。 */
      if (mm - 1 < mo || (mm - 1 === mo && dd < d)) y += 1;
      mo = mm - 1; d = dd;
    }
    const [hh, mi] = m.at.split(":").map(Number);
    return new Date(y, mo, d, hh, mi).toISOString();
  }

  /**
   * 一件をノートへ移す。新しいノートか、選んだノートの終わりへ（日付と時刻の行をはさむ）。
   * **ノートに書けたと確かめてから**日記から外す——書けなければ日記はそのまま。
   * 日記がそのあいだに変わっていたら外さない（同じ字が二か所にあっても、消えるよりよい）。
   */
  function moveToNote(day, c) {
    const N = KN.notes;
    const NS = KN.screens.notes;
    if (!N || N.state() !== "on" || !NS || !NS.pick) { KN.ui.toast("ノートを開けませんでした"); return; }
    const text = KN.diaryPosts.clean(KN.diaryPosts.outText(c.text));
    if (!text) return;
    const put = async (id) => {
      let note, back;
      if (!id) {
        note = N.draft();
        note.body = text;
        const iso = postTime(day, c);
        if (iso) note.createdAt = iso;
        if (!N.put(note)) { KN.ui.toast("ノートを開けませんでした"); return; }
        back = () => { const n = N.get(note.id); if (n && n.body === text && !n.title) N.drop(note.id); else N.remove(note.id); };
      } else {
        note = N.get(id);
        if (!note || note.deletedAt) return;
        const prev = note.body;
        const mk = c.mark ? KN.diaryPosts.markOf(c.mark) : null;
        const src = `${dayLabel(day)}${mk ? ` ${mk.date ? `${mk.date} ` : ""}${mk.at}` : ""}`;
        const next = `${prev.replace(/\s+$/, "")}${prev.trim() ? "\n\n" : ""}${src}\n${text}`;
        if (!N.edit(id, { body: next })) { KN.ui.toast("ノートを開けませんでした"); return; }
        back = () => { const n = N.get(id); if (n && n.body === next) N.edit(id, { body: prev }); };
      }
      await N.flush();
      if (N.pending(note.id)) { KN.ui.toast("ノートに保存できませんでした"); return; }
      const m = memoOf(day);
      const out = KN.diaryPosts.take(m, c.at, c.chunk);
      if (out == null || diaryBody() !== "ok") { KN.ui.toast("ノートに写しました"); return; }
      store.setDayLog(day, { memo: out });
      KN.ui.toast("ノートへ移しました", { actions: [
        { label: "開く", onClick: () => NS.open(note.id) },
        { label: "元に戻す", onClick: () => { if (memoOf(day) === out) store.setDayLog(day, { memo: m }); back(); } },
      ] });
    };
    NS.pick((id) => { put(id); }, { title: "ノートへ移す", fresh: "新しいノート", topics: "thinking" });
  }

  /* ================================================================
     画面
     ================================================================ */

  /** 上の帯（全タブで一つ）の持ち主が、いまこの画面か（js/head.js）。 */
  function mine() { return KN.head.mine("archive"); }

  function mount(el) {
    root = el;
    root.innerHTML = "";
    /* 上の帯（題・今日へ戻る・さがす・設定）と暦は、この画面の外——全タブで
       一つの帯（js/head.js）に居ます（docs/shared-header.md）。題は、いま
       見ている**日**（やること・ダイエットと同じひと組を KN.util から）。
       押すと月を選ぶ小窓が開く——応えだけが、この画面のもの。ここに残るのは
       帯より下：探す窓（暦の下に開く）と紙。 */
    root.append(node(html`
      <div class="stack">
        <div class="search-wrap js-search-wrap">
          <div class="search-bar">
            ${icon("search")}
            <input class="search-input js-search" placeholder="文字でさがす" aria-label="文字でさがす"
                   autocomplete="off" spellcheck="false" enterkeyhint="search">
            <button class="icon-btn js-search-clear is-sm" aria-label="検索をクリア" hidden>${icon("close")}</button>
          </div>
        </div>

        <div class="js-body arc-body"></div>
      </div>
    `));

    const head = KN.head.els;
    els = {
      body: root.querySelector(".js-body"),
      screen: root,
      dayRow: head.dayRow,
      dayTitle: head.dayTitle,
      searchBtn: head.searchBtn,
      searchWrap: root.querySelector(".js-search-wrap"),
      search: root.querySelector(".js-search"),
      searchClear: root.querySelector(".js-search-clear"),
      mine,
    };

    /* ほかの三画面とまったく同じ配線です。バーは題の裏に隠してあって、
       少し下へ引くと出てきます（ui.js の parkSearch）。 */
    /* 打った字は「ぜんぶをさがす」へ渡すだけ（この画面では絞らない）。
       だから打つたびに組み直さない——絞らないのに一字ごとに画面ぜんぶを組むと、
       字が引っかかる（×の出し入れは wireSearch が自分でする）。 */
    KN.ui.wireSearch(els, () => {}, () => {});

    /* 題を押すと、日を選ぶ小窓が開きます（`openDayPicker`）。
       題は上のバーにいるので、結ぶのは組み立てのとき一度きりです
       ——暦は描き直されますが、バーは残るので。 */
    els.dayTitle.addEventListener("click", () => {
      if (!mine()) return;               // 帯は一つ。応えるのは持ち主だけ
      KN.motion.fire("select");
      openDayPicker();
    });

    /* 題の右の「今日へ戻る」。今日を見ているあいだは `paintDayTitleInto` が
       押せなくしているので、ここで日を見る必要はありません。 */
    head.today.addEventListener("click", () => {
      if (!mine()) return;
      KN.motion.fire("select");
      goDayTo(U.todayKey());
    });


    /* 暦の厚み。**掴み手はこのぶんだけ下に貼りつきます**——暦もバーも
       sticky で上に居るので、数えないと掴み手がその裏へ潜ります
       （実際そうなっていて、暦を出しているあいだだけ掴み手が消えていた）。

       暦は組み直しのたびに**別の要素**になるので、そのつど引き直して、
       見張る相手も付け替えます。書くのは変わったときだけ——書くたびに
       ResizeObserver が鳴ると、輪になります。 */
    let calRO = null, calSeen = null, calH = -1;
    fitCalH = () => {
      /* 暦は帯（画面の外）に居るので、根っこから探さずに持っている一枚を。 */
      const c = els.cal;
      /* **引いているあいだは測りません。** 紙を引くと暦は月ぜんぶの姿で
         留められる（cal-peek の begin）ので、そのまま測ると床が月の高さに
         なり、掴み手だけが暦の中へ食い込みます。床は始めた段のままでよく、
         紙の transform が一緒に運んでくれます。 */
      if (c && (c.classList.contains("is-peek") || c.classList.contains("is-settling"))) return;
      /* 帯から外れた暦（ほかの席へ移った）は測らない。外れた暦は 0 を返し、出ていく画面の床（--cal-h）が
         流れの途中で 0 へ跳ねて、その画面の様式を組み直させる。戻れば組み直しが測り直す。 */
      if (c && !c.isConnected) return;
      const h = c && !c.classList.contains("is-hidden")
        ? Math.round(c.getBoundingClientRect().height) : 0;
      if (h !== calH) { calH = h; root.style.setProperty("--cal-h", h + "px"); }
      watchCal(c);
    };
    /* 見張りは、つながる前から付けておきます（下の calLater が使うので）。 */
    const watchCal = (c) => {
      if (c === calSeen || !window.ResizeObserver) return;
      if (calRO) calRO.disconnect();
      calSeen = c;
      if (c) { calRO = new ResizeObserver(() => fitCalH()); calRO.observe(c); }
    };
    /* 組み直したあとは**その場で測らない**。組んだばかりの紙ごと配置を強いて、
       daily に入る一拍が重くなる（inspection.md）。見張りを付け直すと、
       次の配置のあと・描く前に一度だけ鳴る（ResizeObserver の決まり）ので、最初の絵から床は合う。 */
    calLater = () => {
      const c = els.cal;
      if (!window.ResizeObserver || !c) { fitCalH(); return; }
      watchCal(c);
      calRO.unobserve(c);
      calRO.observe(c);
    };
    fitCalH();
    window.addEventListener("resize", () => fitCalH());

    /* 帯と暦の「貼りついた」印（is-stuck・境目の線）は、もう付けません。
       帯は画面の外に居て送られないので——付けると、全タブで一つの帯が
       タブごとに違う顔をします（screen-todo.js と同じ）。 */

    /* 題の右にあった暦ボタンは外しました。紙の掴み手を上へ押せば暦は
       消え、下へ引けば戻ります（js/cal-peek.js の三段）。設定の daily にも
       札があります。 */

    els.cal = calendar();
    // 初めて開いたときも、今日の欄が待っているように。
    store.ensureDayLog(U.todayKey());
    /* ここに store.subscribe(() => render()) がありました。**二重でした**
       ——app.js が「state が変わったら、いま見ている画面を描き直す」を
       すでにやっています（app.js の store.subscribe）。他の画面はどれも
       自前で購読していません。daily だけが二回描いていました。

       見た目には出ませんでした（二度描いても同じ絵になるので）。表に
       出たのは FLIP を入れたときです——一度目で「新しく来た行」に印を
       付け、二度目がその行ごと作り直して印を消していました。無駄な仕事は、
       たいてい無駄なままでは終わりません。 */
  }

  /* 描き直している最中に、描き直しが始まらないように。

     store を触ると subscribe が render を呼びます。描いている途中でそれが
     起きると、内側の render が本体を空にしてから描き、外側は**その上に
     もう一度**積みます——同じ行が二つ並びます（今日の行を用意する処理を
     描画の中に置いたとき、実際にそうなりました）。 */
  let rendering = false;
  /* 前に組んだときの日（下の render が、同じ日なら読んでいた位置へ返すため）。 */
  let laidDay = null;

  /** 組み直した紙を、読んでいた位置へ返す（docs/motion.md の「押した一拍を軽く」）。
      返す先は**新しい紙**——紙は組み直しのたびに作り直されるので、組む前に掴んだ器へ
      返しても、もう外された紙が動くだけ（記録が届く・足すたびに頭へ飛ぶ）。
      iPhone は差しこんだばかりの器への scrollTop を落とすことが
      あるので、一拍あとに効いたかを見直す（screen-todo.js の restoreTop と同じ）。 */
  function holdTop(top) {
    const sc = KN.app.scrollerOf(root);
    if (!sc || !top) return;
    sc.scrollTop = top;
    requestAnimationFrame(() => {
      if (!sc.isConnected || sc.scrollTop > 1) return;
      const again = Math.min(top, Math.max(0, sc.scrollHeight - sc.clientHeight));
      if (again > 1) sc.scrollTop = again;
    });
  }

  /** その日ぶんの紙まるごと。横に払うと、この一枚が隣の日のものと
      入れ替わります。 */
  /** 候の札（R6・docs/redesign.md 6節）：候の写真・節気・候の名・読みと期間、当たる日は雑節・祝日。
      行の字と並びは `KN.season.rows` のまま
      （試験と同じものを見る）。一日ぶんのときだけ。絵は `season-art.js` がこの画面に置く `--season-img`。 */
  function seasonCard(day) {
    if (!oneDayLog() || S().showSeason === false || !KN.season) return null;
    const s = KN.season.of(day);
    if (!s) return null;
    const rows = KN.season.rows(day);
    const row = (i, inner) => html`<span class="arc-season-row${seasonTurn(day, i) ? " is-turn" : ""}">${inner}</span>`;
    const main = html`<p class="arc-season-main">
          ${row(0, html`<span class="arc-season-k">${rows[0][0]}</span>${rows[0][1]}<span class="arc-season-span">${rows[0][2]}</span>`)}
          ${row(1, html`<span class="arc-season-k">${rows[1][0]}</span><b class="arc-season-name">${s.kou}</b><span class="arc-season-yomi">${s.kouYomi}</span><span class="arc-season-span">${rows[1][2]}</span>`)}
          ${rows.slice(2).map(([k, v], i) => row(i + 2, html`<span class="arc-season-k">${k}</span>${v}`))}
        </p>`;
    if (day <= U.todayKey()) return seasonDoor(day, s, rows, main);   // 先の日だけ小さな札（見るだけ）
    return node(html`
      <section class="card arc-season" data-day="${day}">
        ${S().seasonArt === false ? "" : html`<span class="arc-season-art"></span>`}
        ${main}
      </section>
    `);
  }

  /** 章の扉（構4b・README 8）：今日と過ぎた日の節気と期間・候の名（横書き）・読み、その下に候の写真を縁まで。
      押すと季節のひとこと（候の札の行）が開く・閉じる。変わり目の日は開いたまま。候の初日は面も is-turn（構7④の扉）。 */
  function seasonDoor(day, s, rows, main) {
    const open = rows.some((_, i) => seasonTurn(day, i));
    const el = node(html`
      <section class="arc-season arc-door${open ? " is-open" : ""}" data-day="${day}">
        <button type="button" class="arc-door-face${S().seasonArt === false ? "" : " arc-season-art"}${s.first ? " is-turn" : ""}" aria-expanded="${open}" aria-label="${s.kou} ${s.kouYomi}、${s.sekki} ${["初候", "次候", "末候"][s.part]} ${rows[1][2]}。季節のひとこと">
          <b class="arc-door-ko">${s.kou}</b><span class="arc-door-yomi">${s.kouYomi}</span>
          <span class="arc-door-sekki">${s.sekki}　${["初候", "次候", "末候"][s.part]}<b>${rows[1][2]}</b></span>
        </button>
        ${main}
      </section>
    `);
    const face = el.querySelector(".arc-door-face");
    face.addEventListener("click", () => {
      KN.motion.fire("select");
      const on = face.getAttribute("aria-expanded") !== "true";
      face.setAttribute("aria-expanded", String(on));
      KN.motion.reveal(el, on, (v) => el.classList.toggle("is-open", v), el.querySelector(".arc-season-main"));
    });
    return el;
  }

  /** 棚（構4b・README 8）：年の背表紙（記録のある年と今年。新しい年から）。色は年ごとに決め打ちで、幅と高さは
      どの年も同じ（年を比べない）。今年に栞。押すと月ぜんぶ（月の頁）と年の本（一年の一冊）。どちらも js/season-book.js（構5）。
      日記の鍵のあいだは開ける前に聞く。右の端に偶然の一日。 */
  let shelfSig = "", shelfYears = [];
  function shelfOf(day) {
    const now = day.slice(0, 4), st = store.get();
    /* 年を数え直すのは日と買ったものの件数が変わったときだけ（years は買った記録を全部並べる。組み直しのたびには重い）。 */
    const sig = `${((st.archive || {}).days || []).length}/${(st.items || []).length}`;
    if (sig !== shelfSig && KN.yearbook) { shelfSig = sig; shelfYears = KN.yearbook.years(); }
    const years = [...new Set([now].concat(shelfYears))].sort().reverse();
    const el = node(html`
      <section class="arc-shelf"><div>
        ${years.map((y) => html`<button type="button" class="arc-spine${y === now ? " is-now" : ""}" data-year="${y}" data-c="${String(+y % 6)}" aria-label="${y}年"${y === now ? KN.util.raw(' aria-current="true"') : ""}><b>${y}</b></button>`)}</div>
      </section>
    `);
    el.querySelectorAll(".arc-spine").forEach((b) => b.addEventListener("click", () => {
      const y = b.dataset.year;
      const menu = () => KN.ui.popMenu(b, [
        { label: "月ぜんぶ", icon: "calendar", onPick: () => KN.seasonBook.openMonth(y, KN.seasonBook.monthFor(y)) },
        { label: "年の本", icon: "book", onPick: () => KN.seasonBook.openBook(y) },
      ]);
      KN.motion.fire("select");
      if (diaryShut()) askDiary().then((ok) => { if (ok && b.isConnected) menu(); });
      else menu();
    }));
    const any = anyDay(day);
    if (any) el.append(any);
    return el;
  }

  /* 偶然の一日（F6 の D1）：押すたびに書いてある過ぎた日のどれかへ（いまの日は除く）。今日は棚の右端、過ぎた日は頁の足もと。 */
  function anyDay(day) {
    if (day > U.todayKey() || S().showThen === false || diaryShut() || !store.archiveAny(day)) return null;
    const any = node(html`<button type="button" class="btn btn-soft btn-sm arc-any">${icon("shuffle")}どこかの一日</button>`);
    any.addEventListener("click", () => {
      KN.motion.fire("select");
      const was = focusDay(), to = store.archiveAny(was);
      goToDay(to);
      /* ぱらぱら（構7③・css の kn-riffle）。印は払い終えたら外す（席を戻るとまためくれる） */
      const c = to && !KN.motion.still() && els.body.querySelector(".day-car");
      if (c) {
        c.dataset.riffle = to < was ? "back" : "fwd";
        c.onanimationend = c.onanimationcancel = (e) => e.target !== c && e.pseudoElement && delete c.dataset.riffle;
      }
    });
    return any;
  }

  /* 今日の机（意6・shots/design 05）：候の札のすぐ下の紙色の一枚。一行の書く口（押すと今の書く紙）・写す（小さな絵）、
     その下に今日の問い（考える＝答える紙・別の問い・考えない）。問いの無い日は行に小さな「考える」（notes の思考）。朱は筆の絵だけ。 */
  const askOK = () => chatView();   // 今日の問いは鍵の対象ではない
  function todayDesk(day) {
    const el = node(html`
      <section class="arc-desk">
        <div class="arc-desk-row">
          <button type="button" class="arc-desk-write js-desk-write">${icon("edit")}<span>いまのことを一行から</span></button>
          <button type="button" class="arc-desk-ic is-word js-desk-think">考える</button>
          <button type="button" class="arc-desk-ic js-desk-copy" aria-label="${day === U.todayKey() ? "今日" : "この日"}の日記をコピー">${icon("copy")}</button>
        </div>
      </section>
    `);
    el.querySelector(".js-desk-write").addEventListener("click", () => {
      KN.motion.fire("select");
      if (chatView()) openPost(day, null);
      else openLogSheet(day);
    });
    el.querySelector(".js-desk-think").addEventListener("click", () => {
      KN.motion.fire("select");
      KN.app.showScreen("notes");
      KN.screens.notes.think({ after: backHere });
    });
    el.querySelector(".js-desk-copy").addEventListener("click", () => {
      if (diaryShut()) { askDiary(); return; }   // 開けたら、もう一度押して写す
      if (bodyBlocked()) return;
      copyText(dailyCopyText(day)).then((ok) => {
        KN.motion.fire("select");
        KN.ui.toast(ok ? "コピーしました" : "コピーできませんでした");
      });
    });
    /* 先哲の一枚（docs/cards-spec.md）：日記の一行と今日の問いのあいだ。今日だけ。 */
    const sage = day === U.todayKey() && KN.cards ? KN.cards.desk() : null;
    if (sage) el.append(sage);
    const ask = askOK() ? thinkHome(day) : null;
    if (ask) { el.append(ask); el.querySelector(".js-desk-think").remove(); }
    return el;
  }

  function daySlide(day) {
    const ym = day.slice(0, 7);
    const el = node(html`<div class="day-slide m-in" data-ink="${U.inkOf(day)}"></div>`);   // 刷り色は紙が持つ（めくるとき、隣の日は隣の日の色で入ってくる）
    /* 二段の器：電話は一列（候の札 → 書く口 → Daily Log → いまごろ）、中身 768px からは左に書く口と Daily Log、
       右に候の札といまごろ（CSS の grid。紙を払う幅は変えない）。 */
    /* 今日（一日ぶん）は扉・机・棚・いまごろ（構4b）。過ぎた日も同じ形で、机の下に Daily Log（docs/daily.md「章の扉・棚」）。 */
    const front = day <= U.todayKey() && oneDayLog(), past = front && day < U.todayKey();
    const season = seasonCard(day);
    if (season) el.append(season);
    const log = () => { const main = node(html`<div class="day-main"></div>`); main.append(dailyLog(ym, day)); return main; };
    if (front) { el.classList.add("is-front"); el.append(todayDesk(day)); if (past) { el.classList.add("is-past"); el.append(log()); } el.append(shelfOf(day)); }
    else el.append(log());
    const then = imaCard(day);
    if (then) el.append(then);
    /* 今日で右の段（いまごろ）が無いときは一列（広い幅で右半分が空いていた）。 */
    else if (front) el.classList.add("is-alone");
    const any = !front && anyDay(day);
    if (any) el.append(any);
    /* まだ来ていない日は、見るだけ。daily の中からは行けませんが、見ている
       日は全タブで一つなので、やることで来週を見たまま移ってくると、ここに
       その日が来ます（docs/shared-header.md）。書き込む口は閉じておきます。
       いまごろ（前の年の日記を読むだけ・その日へ移るだけ）は押せる。 */
    if (day > U.todayKey()) { [...el.children].forEach((c) => { if (c !== then) c.inert = true; }); el.classList.add("is-ahead"); }
    return el;
  }

  function render() {
    if (!root || rendering) return;
    /* 紙を横に払っているあいだは、組み直しません（day-swipe.js が上げ下げ
       します）。指の下で紙が組み直されると、掴んでいたものが別の絵に
       なります。 */
    if (swiping) { missed = true; return; }
    takeSharedDay();

    /* 組み直すと、画面はいちばん上に戻ります。絞り込みや並び替えを押した人は
       **その場**を見ているので、押した瞬間に頭まで飛ばされると、もう一度
       同じところまで指で戻ることになります。位置を覚えて、組んだあとに返します。 */
    const keepScroller = KN.app.scrollerOf(root);
    const keepTop = keepScroller.scrollTop;
    /* 返すのは**同じ日を組み直したとき**だけ。別の日へ移ったなら、その日の頭から。 */
    const day = focusDay();
    const sameDay = day === laidDay;

    /* 季節の絵。選んでいる日の候の色と、あれば絵を候の札の額に（紙には敷かない）。 */
    if (KN.seasonArt) KN.seasonArt.apply(root, focusDay(), "daily");

    rendering = true;
    els.searchClear.hidden = !els.search.value;
    els.body.innerHTML = "";

    /* daily は暦を持たない（ノートと同じ）。日は題の小窓と横に払う手で選ぶ。 */
    KN.head.putCal("archive", null);
    paintDayTitle();

    /* 暦から下は、**白い紙**の上に乗ります（やることと同じ組み）。角の丸い
       一枚と上の掴み手が「ここから下は別の層」と言っていて、線を一本も
       引かずに、暦と中身が別の面にあることが読めます。

       紙は掴めます——下へ引くと暦が月ぜんぶまで開きます（cal-peek.js）。 */
    const sheet = node(html`
      <div class="tl-sheet is-daily"></div>
    `);
    els.body.append(sheet);

    /* 中身は、横に払える一枚（.day-slide）にまとめて入れます。払っている
       あいだ、隣の日の紙が指のぶんだけ入ってきます。 */
    const car = node(html`<div class="day-car"><div class="day-track"></div></div>`);
    const track = car.querySelector(".day-track");
    track.append(daySlide(focusDay()));
    sheet.append(car);
    /* 指を受けるのは紙ぜんぶ（中身の下の空白からも払えるように）。 */
    wireDaySwipe(car, track, sheet);

    if (keepTop && sameDay) holdTop(keepTop);
    laidDay = day;
    rendering = false;
    /* 暦は組み直しのたびに別の要素になるので、厚みも測り直します
       （掴み手はそのぶん下に貼りつくので）。測るのは配置のあと（calLater）。 */
    calLater();
  }

  KN.screens = KN.screens || {};
  /* ---------------- 中継所を覗く ----------------

     睡眠が来ると、起床・就寝は**この画面**に出ます。だからここでも覗いて
     いました——朝いちばんに daily を開いた人が、ダイエットへ寄り道するまで
     昨夜の記録を見られないのはおかしいので。

     いまは**覗き続けるのは health-relay.js の見張り**です（画面がどれで
     あっても、見えているあいだは覗きます）。ここは開いた瞬間の一度だけ。
     入ったことは store の変化が伝えるので、ここで render を呼ぶ必要も
     ありません（app.js の subscribe）。 */
  /* 日が変わっていれば、その日の行を用意します。開いたときに今日の欄が
     待っているように——描画の中ではなくここで呼ぶのは、store を触ると
     描き直しが走るためです（上の rendering を参照）。
     **組む前に**（app.js の show が、組む直前に呼びます。そのあいだ subscribe は
     組みません）。組んだあとに呼ぶと二度組む（docs/motion.md の「押した一拍を軽く」）。 */
  function prepare() {
    store.ensureDayLog(U.todayKey());
  }

  function onEnter() {
    if (KN.healthRelay) KN.healthRelay.pullNow();
    if (KN.weather) KN.weather.pull();   // 場所を選んでいなければ何もしない
  }

  /* 季節の変わり目の一拍（roadmap-seamless の N7・docs/daily.md の「季節のひとこと」）。
     その日に変わる行——節気の初日の節気・雑節か五節句・祝日（rows の三行目から）——だけ。 */
  function seasonTurn(day, i) {
    if (i >= 2) return true;
    const sp = i === 0 && KN.season.span(day, 3);
    return !!(sp && sp.from === day);
  }
  /* 変わり目の日に、**その日はじめて開いたときだけ**その行が一度満ちる・扉の紙がめくれる（帯の今日の丸と同じ作り。
     head.js の BEAT_KEY）。打つかはここ、どう満ちるかは CSS（`.is-season-first`）。今日の行が
     見えていないとき（ほかの日・月ぜんぶ・ひとことを消した）は、見たことにしない。暦の事実なので評価ではない。 */
  const SEASON_BEAT_KEY = "kn-season-beat";
  KN.motion.onArrive((el) => {
    if (el !== root) return;
    let first = false;
    let seen = true;
    try { seen = localStorage.getItem(SEASON_BEAT_KEY) === U.todayKey(); } catch (_) { /* 残せない端末では満ちない */ }
    const row = seen ? null : root.querySelector(`.arc-season[data-day="${U.todayKey()}"] .is-turn`);
    if (row && row.offsetWidth) {
      try {
        localStorage.setItem(SEASON_BEAT_KEY, U.todayKey());
        first = true;
      } catch (_) { /* 残せない端末では満ちない */ }
    }
    root.classList.toggle("is-season-first", first);
  });

  /* ＋は日記を書く紙（＋が無いと帯の大きさが席で変わる）。
     見ている日が過ぎた日ならその日へ、ほかは今日へ。机の「いまのことを一行から」と同じ紙。 */
  function dockButton() {
    const fab = node(html`<div class="quick-add"><button class="add-fab js-open-add" aria-label="日記を書く">${icon("plus")}</button></div>`);
    fab.querySelector(".js-open-add").addEventListener("click", () => {
      const today = U.todayKey();
      const day = viewDay && viewDay < today ? viewDay : today;
      if (chatView()) openPost(day, null);
      else openLogSheet(day);
    });
    return fab;
  }

  KN.screens.archive = { mount, render, prepare, onEnter, dockButton, day: () => bound || focusDay(),
    goDay: (d, turn) => (turn ? goDayTo : landDay)(d), lead: (d) => (hasDiary(d) ? leadOf(d) : null), recountLeave,   // lead：一年の一冊・月の頁の一行（season-book.js）
    midPage, midSig,   // midPage・midSig：tasks の今日の面の頭（構4a）
    facing,   // 見開きの右の頁の 年々・いまごろ（構6）
    shelf: (day) => { const el = shelfOf(day); el.querySelectorAll(".arc-any").forEach((x) => x.remove()); return el; },   // 左の列の棚（構6・app.js の railMini）
    pen: (day) => openPost(day, null),
    write: (day) => openLogSheet(day, { over: true }) };   // その日の log の紙（設定の「日記の抜け」から。daily へ移らない）   // tasks の今日の「いま」の筆（構4c）：線の筆と同じ紙

  /* 開いたら一度、落ち着いてから（立ち上がりの一拍を重くしない）。 */
  window.addEventListener("load", () => setTimeout(() => {
    recountLeave().catch((err) => console.error("recountLeave failed", err));
  }, 1500));
})();
