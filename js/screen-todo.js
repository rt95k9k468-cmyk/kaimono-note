/* =========================================================
   くらしノート — やること

   The shopping list answers 「何を買う」. This one answers 「いつまでに何を
   する」, which is a different question with a different shape: no prices, no
   shops, no categories — a line of text and, when it matters, the day it is
   wanted by.

   Everything on this screen is arranged around that day. The list is grouped
   by it and coloured by it, the app icon counts what is due by it, dragging a
   row across a divider changes it, and 「毎週」 is what keeps it from being a
   one-off — ticking a repeating todo does not finish it, it moves it on.
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon, haptic, formatDay, todayKey, daysUntil, shiftDay } = KN.util;
  const store = KN.store;

  let root = null;
  /* 暦の厚みを測り直す。mount が中身を入れます（render から呼びます）。 */
  let fitCalH = () => {};
  let els = {};
  let query = "";

  /* くりかえしの選択肢。毎朝と毎晩は、かつて「いつまでに」の下に別の列で
     置いていましたが、あれは同じ問いを二か所で聞いていました——毎朝は
     「一日のいつか」ではなく **どれくらいの頻度でいつ** であって、
     毎日の言い換えの一つです。だから毎日の隣に置きます。

     id は "dawn"/"dusk" のまま。中では repeat="daily" と part="dawn" の
     組で持ちます（記録の形は変えていません。並べ替えも表示もそこを見ます）。 */
  /* **毎朝・毎晩は、選べる先に出さない。** 時刻そのものを書けて、
     書かなくても組み立てが場所を決めるので、残すと「毎日・7:00」と「毎朝・7:00」の二通りができて、
     同じことを二つの言い方で持つことになる。

     **すでに毎朝・毎晩で持っているものは、そのままにする。** 記録の形（part: "dawn"/"dusk"）も、
     それを見ている並べ替え・plan.js も手を付けない——選べなくなるだけで、あるものは動かない。
     作り替えが要るなら、勝手にやらずに先に相談すること。 */
  const REPEATS = [
    { id: null,      label: "なし" },
    { id: "daily",   label: "毎日" },
    { id: "weekly",  label: "毎週" },
    { id: "monthly", label: "毎月" },
    { id: "yearly",  label: "毎年" },
    /* 暦ではなく、済ませた日から数える。「14日ごと（済ませた日から）」。 */
    { id: "after",   label: "完了後" },
  ];
  /* 「済ませてから◯日」の◯の早見。これ以外は −／＋ で。 */
  const EVERY_PICKS = [3, 7, 10, 14, 30, 60, 90];
  const WD = KN.util.WEEKDAYS;

  /* 今日は一つの棚（朝・午後・夜には分けない。時刻は用事が持ち、並びは運んで決める）。両端だけ別：毎朝＝起きてすること・
     毎晩＝寝る前にすること。どちらも必ず毎日で、ほかの用事はそのあいだに並ぶ。色は灰——坂の色は締切までの近さで、毎日のことに締切は無い。 */
  const BOOKEND_COLOR = "#9aa4a0";
  const BOOKENDS = [
    { id: "dawn", label: "毎朝", color: BOOKEND_COLOR },
    { id: "dusk", label: "毎晩", color: BOOKEND_COLOR },
  ];
  const partLabel = (id) => (BOOKENDS.find((p) => p.id === id) || {}).label || "";
  const isBookend = (id) => id === "dawn" || id === "dusk";

  /** 毎週の◯週ごと（store.planField の repeatWeeks）。二週は「隔週」。 */
  const weeksWord = (n) => (n === 2 ? "隔週" : `${n}週間ごと`);

  /** The rule in as few characters as fit under a circle: 火・金, 第2火, 毎日. */
  function repeatShort(t) {
    if (!t.repeat) return "";
    if (isBookend(t.part)) return partLabel(t.part);
    if (t.repeat === "daily") return "毎日";
    if (t.repeat === "after") return `${t.repeatEvery || 7}日ごと`;
    if (t.repeat === "yearly") return "毎年";
    if (t.repeat === "weekly") {
      const d = t.repeatDays || [];
      const on = d.map((n) => WD[n]).join("・");
      if (t.repeatWeeks > 1) return on ? `${weeksWord(t.repeatWeeks)} ${on}` : weeksWord(t.repeatWeeks);
      return on || "毎週";
    }
    const n = t.repeatNth;
    if (!n) return "毎月";
    return n.nth === -1 ? `最終${WD[n.weekday]}曜` : `第${n.nth}${WD[n.weekday]}曜`;
  }

  /* ---------------- mount ---------------- */

  /** 上の帯（全タブで一つ）の持ち主が、いまこの画面か（js/head.js）。 */
  function mine() { return KN.head.mine("todo"); }

  function mount(el) {
    root = el;
    root.innerHTML = "";
    wirePick();

    /* 上の帯（題・今日へ戻る・さがす・設定）と暦は、この画面の外——全タブで
       一つの帯（js/head.js）に居ます。タブを移っても帯が 1px も動かないのは、
       帯がタブの流れの外に居るからです（docs/shared-header.md）。ここに残るのは
       帯より下：探す窓（暦の下に開く）、期限切れの札、紙。

       題の形と書式は KN.util が持ちます（daily・ダイエットと同じひと組）。
       右上は**二つだけ**——さがす と 設定。並べ方と暦の出し入れは設定の中。 */
    const chrome = node(html`
      <div class="stack">
        <div class="search-wrap js-search-wrap">
          <div class="search-bar">
            ${icon("search")}
            <input class="search-input js-search" placeholder="やることを検索" aria-label="やることを検索"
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
      searchBtn: head.searchBtn,
      screen:     root,
      searchWrap: chrome.querySelector(".js-search-wrap"),
      search:    chrome.querySelector(".js-search"),
      searchClear: chrome.querySelector(".js-search-clear"),
      body:      chrome.querySelector(".js-body"),
      mine,
    };

    KN.ui.wireSearch(els, () => renderBody(), (q) => { query = q; });

    /* 題を押すと、暦が月ぜんぶに開きます（参考画面の「›」と同じ役目）。
       題は上のバーにいるので、結ぶのは組み立てのとき一度きりです
       ——暦は描き直されますが、バーは残るので。 */
    els.dayRow = head.dayRow;
    els.dayTitle = head.dayTitle;
    els.dayTitle.addEventListener("click", () => {
      if (!mine()) return;               // 帯は一つ。応えるのは持ち主だけ
      haptic();
      /* 滑らせる（cal-peek の glide）。月の面で押せば、暦を畳んで週の面へ。 */
      KN.calPeek.glide(peekOpts, () => {
        if (!monthFace()) { store.setCalPref("todo", KN.head.nextStep(calShown(), calOpen())); return; }
        face = "week";
        if (store.calPrefs("todo").open) store.setCalPref("todo", { open: false });
        else render();
      });
    });
    /* 題の右の「今日へ戻る」。一日ずつの紙なら日を入れ替え、一覧で見て
       いるときは今日の棚まで運びます（暦の送りと同じ二通り）。今日を見て
       いるあいだは `paintDayTitleInto` が押せなくしています。 */
    head.today.addEventListener("click", () => {
      if (!mine()) return;
      haptic();
      const today = todayKey();
      const d = KN.util.dayDate(today);
      setCalMonth(d.getFullYear(), d.getMonth(), true);
      if (oneDay()) { goDay(today); return; }
      markDay(today, true);
      jumpToDay(today);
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
      /* 暦が滑っているあいだは測りません（cal-peek の glide。背は押した一拍で行き着いた先なので、測り直すものが無い）。 */
      if (c && (c.classList.contains("is-peek") || c.classList.contains("is-settling"))) return;
      /* 帯から外れた暦（ほかの席へ移った）は測りません。外れた暦は 0 を返す（測ると、出ていく画面の床（--cal-h）
         が流れの途中で 0 へ跳ねて、その画面の様式を組み直す）。戻れば組み直しが測り直す。 */
      if (c && !c.isConnected) return;
      const h = c && !c.classList.contains("is-hidden")
        ? Math.round(c.getBoundingClientRect().height) : 0;
      if (h !== calH) { calH = h; root.style.setProperty("--cal-h", h + "px"); }
      if (c !== calSeen && window.ResizeObserver) {
        if (calRO) calRO.disconnect();
        calSeen = c;
        if (c) { calRO = new ResizeObserver(() => fitCalH()); calRO.observe(c); }
      }
    };
    fitCalH();
    window.addEventListener("resize", () => { fitTall(els.cal); fitCalH(); });

    /* 手でめくった月の留めを外す合図。指が触ったこと、そのものです。 */
    root.addEventListener("pointerdown", unpinOnTouch, { passive: true, capture: true });
    root.addEventListener("wheel", unpinOnTouch, { passive: true, capture: true });

    /* 帯と暦の「貼りついた」印（is-stuck・境目の線）は、もう付けません。
       帯は画面の外に居て、送られることがないので——付けると、送った画面と
       送っていない画面のあいだで線が出たり消えたりして、全タブで一つの帯が
       タブごとに違う顔をします。 */
    let lastTop = 0;
    const sc0 = KN.app.scrollerOf(root);
    sc0.addEventListener("scroll", () => {
      const top = sc0.scrollTop;

      /* 月を追いかけるのは、**位置が変わったとき** だけ。scroll は、行が
         増えて高さが変わっただけでも飛んできます。 */
      const moved = Math.abs(top - lastTop) > 0.5;
      lastTop = top;
      if (!moved) return;
      followScroll();
    }, { passive: true });
  }

  /* ---------------- スクロールに月がついていく ----------------

     下の棚は暦を縦にほどいたもの。画面の上に来た棚の月に上の暦を合わせ、
     暦を払って月を変えたらリストもその月の頭へ
     動く（片方だけが動くと、二つは別々のものになる）。 */

  let followFrame = 0;
  /* 手でめくった月は、留めます。その月の棚がまだ無いことはよくあり
     （10月に一件も無ければ10月の棚は出ません）、そのとき位置から月を
     読み直すと、めくった先が「いま見えている月」に上書きされて、
     ‹ › が効かなくなります。留めは、その人がじっさいにスクロールした
     ときに外れます。 */
  let calPinned = false;

  /* 留めを外すのは、**その人がリストに触ったとき**（指で聞く）。動いた距離から当てると、
     こちらが運んだぶん・描き直しで
     戻したぶん・暦の背が変わったぶんでも外れる。暦の上（矢印や払い）は「リストに触った」
     ではないので除く。 */
  function unpinOnTouch(e) {
    if (!calPinned && !dayPinned) return;
    if (els.cal && els.cal.contains(e.target)) return;
    calPinned = false;
    dayPinned = false;
  }

  /** 月の面：紙の上のきわをまたいでいる日の行に、暦の輪と題がついてくる。運んでいるあいだはつかない。 */
  function followMonth() {
    if (followFrame) return;
    followFrame = requestAnimationFrame(() => {
      followFrame = 0;
      if (!root || !els.cal || (KN.app.isGliding && KN.app.isGliding())) return;
      // 暦が滑っているあいだの送り（押した一拍に画面が書いたもの）は、人が送ったのではない。
      if (els.cal.classList.contains("is-peek")) return;
      const sc = KN.app.scrollerOf(root);
      if (sc.scrollTop < 4) return;
      // きわは貼りついた「今日｜週｜月」の帯の下（帯の裏に潜った前の日の行を拾わない）。
      const line = sc.getBoundingClientRect().top + sc.clientTop + faceFloor(true) + 1;
      let at = null;
      for (const r of root.querySelectorAll(".mo-day")) {
        if (r.getBoundingClientRect().top <= line) at = r; else break;
      }
      if (!at || at.dataset.day === hereDay) return;
      hereDay = at.dataset.day;
      paintHere();
      paintDayTitle();
    });
  }

  function followScroll() {
    /* 一日ずつのときは、画面に日は一つしかありません。スクロールで
       数え直す相手がいないので、そのまま帰ります。 */
    if (oneDay()) {
      if (monthFace()) return;   // 月の面は followMonth が（押した日・送った日を見ている日に）
      hereDay = shownDay();
      markWeek(els.cal, hereDay);
      paintHere();
      return;
    }
    if (followFrame) return;
    followFrame = requestAnimationFrame(() => {
      followFrame = 0;
      if (!root || !els.cal || query) return;
      /* 自分で滑らせているあいだは、ついていきません。こちらが運んでいる
         最中に位置から月を読み直すと、めくったばかりの月が、通り道の月に
         書き換わります。 */
      if (KN.app.isGliding && KN.app.isGliding()) return;

      const line = els.cal.getBoundingClientRect().bottom + 1;
      let at = null;
      const secs = els.body.querySelectorAll("[data-month]");
      for (let i = 0; i < secs.length; i++) {
        if (!secs[i].getAttribute("data-month")) continue;
        // 画面の上端をまたいでいる棚。まだ来ていないものは相手にしません。
        if (secs[i].getBoundingClientRect().top <= line) at = secs[i];
        else break;
      }
      if (!at) {
        // まだどの棚にも届いていない＝いちばん上。最初の棚に戻します。
        for (let i = 0; i < secs.length; i++) {
          if (secs[i].getAttribute("data-month")) { at = secs[i]; break; }
        }
      }
      if (!at) return;

      /* いま上に来ている棚の日を、カレンダーの中でも塗ります。月だけが
         ついてくると、「8月のどのあたりを見ているか」は分からないまま
         でした。棚と数字は同じ場所を指しているので、同じ印が要ります。

         月の留め（手でめくった）とは無関係に塗ります——留めているのは
         「どの月を出すか」であって、「どこを見ているか」ではないので。
         別の月を出していれば、その日の枠はそこに無く、何も塗られません。 */
      markDay(at.getAttribute("data-day") || "");

      if (calPinned) return;
      const want = at.getAttribute("data-month");
      const [y, mo] = want.split("-").map(Number);
      const cur = shownMonth();
      if (cur.year === y && cur.month === mo - 1) return;
      setCalMonth(y, mo - 1);
    });
  }

  /* いま見ている日。カレンダーを描き直すと印は消えるので、覚えておいて
     描いたあとに付け直します。 */
  let hereDay = "";
  /* 手で押した日は、留めます。押したあとリストを運ぶので、その途中の
     スクロールで「通り道の日」に書き換わってしまうためです。やることの
     無い日には棚がありませんから、運んだ先は近くの棚になり、輪だけが
     押した日から離れることになります。留めは、指がリストに触れば外れます
     （月の留めと同じ合図）。 */
  let dayPinned = false;

  /* カレンダーを月ぜんぶ出すか、いまの週だけに畳むか。既定は週です
     （月ぜんぶは画面の三分の一を、日付と点数個のために使う）。
     畳んでもマスはぜんぶ組んであり、隠しているだけです。
     **月の面の暦は月の面のもの**で、全タブの暦の札（`store.setCalPref`）には書きません。書くと、
     そのまま daily・買うもの・ダイエットへ移ったとき、暦がいきなり月で出る。 */
  const calOpen = () => monthFace() || store.calPrefs("todo").open;
  const calShown = () => monthFace() || store.calPrefs("todo").shown;

  /* 題の右にあった暦ボタン（出す／しまう）は外しました。**紙を引く手つきが
     同じことを言えます**——週から上へ押せば暦は消え、そこから下へ引けば
     戻ってきます（js/cal-peek.js の三段）。押しても引いても同じことが
     起きるなら、置くのは一つでいい。設定の「やること」にも札があります。 */

  /** いま出している週だけを残して、ほかのマスに印を付けます。 */
  function markWeek(sec, here) {
    if (!sec) return;
    const open = calOpen();
    const shown = calShown();
    sec.classList.toggle("is-week", !open);
    sec.classList.toggle("is-hidden", !shown);
    /* 「どれだけ開いているか」を一つの数（0＝週、1＝月）で持ちます。題の
       右の「›」の傾きも、隣の月の日の濃さも、これを見て決まります。指で
       引いているあいだは、この数が指について動きます。 */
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
    const anchor = (here && sec.querySelector(`.cal-day[data-day="${here}"]`))
      ? here : (first ? first.dataset.day : here);
    const w = KN.util.weekOf(anchor || todayKey());
    sec.querySelectorAll(".cal-day").forEach((c) => {
      const k = c.dataset.day;
      c.classList.toggle("is-off-week", k < w.from || k > w.to);
    });
    const padsOn = !!first && first.dataset.day >= w.from && first.dataset.day <= w.to;
    sec.querySelectorAll(".cal-pad").forEach((c) => c.classList.toggle("is-off-week", !padsOn));
  }

  function markDay(day, byHand) {
    if (dayPinned && !byHand) return;
    hereDay = day || "";
    if (byHand) dayPinned = true;
    /* 見ている日が変われば、出す週も変わります（スクロールで日が
       移っていくときも、週がそれについていくように）。 */
    markWeek(els.cal, hereDay || todayKey());
    paintHere();
    paintDayTitle();
  }

  /** 画面の題に、いま見ている日を書きます（書式は KN.util が持ちます）。 */
  function paintDayTitle() {
    // 帯は全タブで一つ。持ち主でないときに塗ると、よそのタブの題を上書きします。
    if (!els.dayRow || !mine()) return;
    const key = titleDay();
    KN.util.paintDayTitleInto(els.dayRow, key,
      `タップでカレンダーを${calOpen() ? "閉じる" : "開く"}`);
    els.dayTitle.setAttribute("aria-expanded", String(calOpen()));
  }

  function paintHere(jump, cal = els.cal) {
    if (!cal) return;
    cal.querySelectorAll(".cal-day.is-here").forEach((c) => c.classList.remove("is-here"));
    const grid = cal.querySelector(".cal-grid");
    if (!hereDay) { KN.calGrid.ring(grid, null); return; }
    const cell = cal.querySelector(`.cal-day[data-day="${hereDay}"]`);
    if (cell) cell.classList.add("is-here");
    KN.calGrid.ring(grid, cell, jump);
  }

  /** いまカレンダーが出している月。 */
  function shownMonth() {
    const now = KN.util.dayDate(todayKey());
    return calMonth || { year: now.getFullYear(), month: now.getMonth() };
  }

  /**
   * カレンダーだけを描き直します。スクロールのたびに画面ぜんぶを組み直すと
   * 指の下で列が跳ねるので、ここは差し替えるものを最小にします。
   */
  function setCalMonth(year, month, manual) {
    const now = KN.util.dayDate(todayKey());
    calMonth = (year === now.getFullYear() && month === now.getMonth())
      ? null : { year, month };
    if (manual) calPinned = true;
    fillCalendar(els.cal, store.openTodos());
  }

  /* ---------------- the add / edit sheet ---------------- */

  /* One sheet for both, because a todo written in a hurry is the same object
     as a todo corrected later, and two forms that differ by a title bar is two
     places for a field to go missing from. */
  /* from … 押した行の題（`.tl-open`）か、一覧の行（`.item-wrap`）。紙はその行から広がり、
     丸薬なら紙の頭の丸薬へ伸びていきます（ui.js の growCard・morphPill）。 */
  KN.ui.reopen("todo", (id) => {
    if (Array.isArray(id)) openSheet(typeof id[0] === "string" ? id[0] : null, null, id[1] ? { noDue: true } : null);
  });
  function openSheet(todoId, from, opts) {
    const editing = !!todoId;
    const t = editing ? store.getTodo(todoId) : null;
    if (editing && !t) return;

    /* 新しく書くものは、**いま出している日**のこと。日付なしで足すと
       「いつか」の棚に落ちて、そこは見に行かないと目に入りません。
       あとから外せます。

       今日を焼き付けるほうが不自然です——ある日を
       開いて＋を押した人が足したいのは、その日のことなので。 */
    /* 「これから」の欄から開いたもの（opts.noDue）は日を持たない。 */
    let due = editing ? t.due : (opts && opts.noDue) ? null : (opts && opts.due) || (oneDay() ? shownDay() : todayKey());
    const dueAtOpen = due;
    let endDay = (editing && t.endDay) || null;   // 何日にもまたがる予定の終わりの日
    let part = editing ? t.part : null;
    let time = editing ? t.time : (opts && opts.time) || null;   // opts.time … 空きの行から足す
    let repeat = editing ? t.repeat : null;
    let repeatDays = editing ? (t.repeatDays || []).slice() : [];
    let repeatNth = editing ? (t.repeatNth ? { ...t.repeatNth } : null) : null;
    // 「済ませてから◯日」の◯。ほかの種類のあいだも覚えておく（選び直したとき用）。
    let repeatEvery = editing && t.repeatEvery ? t.repeatEvery : 7;
    // 毎週の◯週ごと（1＝毎週）。予定かやることか・仕事かくらし（store.planField。無ければやること・くらし）。
    let repeatWeeks = editing && t.repeatWeeks > 1 ? t.repeatWeeks : 1;
    let kind = editing && t.kind === "event" ? "event" : "task";
    let side = (editing ? t.side : opts && opts.side) === "work" ? "work" : "life";
    /* 打った字に時刻があれば予定（決めごと3）。札を自分で押したら、もう替えない。 */
    let kindHand = editing, sideHand = editing || !!(opts && opts.side);
    let flagged = editing ? !!t.flagged : false;
    /* 新しい用事は1時間から。くり返しは長さに触らなければ null のまま
       保存する（いつもの長さを殺さないため。`newMins`）。 */
    let minutes = editing ? (t.minutes || null) : KN.plan.NEW_MINUTES;
    let minsPicked = false;
    // 出る時刻の「前に◯分」。時刻を決めたときだけ欄が出る。
    let lead = editing ? (t.lead || null) : null;
    /* くり返しの用事の、いつもの長さ（済ませた記録から引く。言えなければ null）。
       黙って minutes に入れはしません——決めるのは本人なので、札を一つ足すだけ。 */
    const usual = editing ? store.usualMinutes(t) : null;
    let iconKey = editing ? (t.icon || null) : null;
    let deadline = editing ? (t.deadline || null) : (opts && opts.deadline) || null;
    /* social に切り替えたか（結び。無ければ null）。social に人が居ないときと写しの端末では、行ごと出さない。 */
    const socAtOpen = (editing ? t.social : opts && opts.social) || null, socShow = !!KN.socialTodo && !store.replica() && (KN.socialTodo.can() || !!socAtOpen);
    let soc = socAtOpen, socHand = editing || !!soc;
    let socAuto = !editing && !!soc && !Object.keys(soc).length;   // 相手をまだ選んでいない：題から読んだまま（選んだら触らない）
    /* この紙で題に手が入ったか。**打った字から日付や時刻を読むのは、
       手が入ったときだけ**です（下の「打った字から『いつ』を読む」）。
       ここに置くのは、組み立ての途中（paintRows → paintHeroFacts）から
       読まれるから——下に let で書くと、そこで TDZ で落ちます。 */
    let titleTouched = !editing && !(opts && opts.still), readBare = null;   // still … 記録から写した題（social の「日時を決める」ほか）は、直すまで読まない
    haptic(10);

    /* ---------------- 詳細の紙 ----------------

       **一枚に全部を並べない**（いま決めたい一つを探すのに全部を読むことになる）。三段：
         頭   … 行の絵の続き。題を直し、絵を選び、印を付ける
         札   … 決めごとを一行ずつ（日付・時刻・くりかえし・お知らせ）。押すと、その一つだけの紙
         中身 … 手順とメモ
       札から開く紙の中身は同じ部品（札も欄も配線ごと）——変わるのは「いつ見せるか」だけ。 */
    const body = node(html`
      <div class="sheet-detail">
        ${/* ---- 決めごと ---- */""}
        <div class="d-card">
          ${[["due", "calendar"], ["end", ""], ["time", "clock"], ["repeat", "repeat"]].map(([k, i]) => html`
          <button type="button" class="d-row js-row-${k}">
            <span class="d-ico">${i && icon(i)}</span><span class="d-label"></span><span class="d-value"></span><span class="d-go">${icon("chevron")}</span>
          </button>`)}
          ${socShow ? html`
          <div class="d-row tw-row js-row-social">
            <span class="d-ico">${icon("users-three")}</span>
            <span class="d-label">social</span>
            <span class="tw-field d-soc js-soc-cell" hidden>
              <button type="button" class="tw-input js-soc-who"></button>
            </span>
            <button type="button" class="tw-sw js-soc-sw" role="switch" aria-checked="false" aria-label="social に表示">
              <span class="toggle" aria-hidden="true"><span class="toggle-mark"></span><span class="toggle-knob"></span></span>
            </button>
          </div>` : ""}
          ${editing ? "" : html`
          <div class="d-row tw-row js-row-done">
            <span class="d-ico">${icon("check")}</span>
            <span class="d-label">完了</span>
            <span class="tw-field js-done-cell" hidden>
              <button type="button" class="tw-input js-done-at" aria-label="完了時刻"></button>
            </span>
            <button type="button" class="tw-sw js-done-sw" role="switch" aria-checked="false" aria-label="完了">
              <span class="toggle" aria-hidden="true"><span class="toggle-mark"></span><span class="toggle-knob"></span></span>
            </button>
          </div>`}
          ${/* 種類は いつ の下（RS：何 → いつ → くわしく。時刻を打てば予定に寄るので、押すのはまれ）。 */""}
          <div class="d-segs">
            <div class="seg js-kind" role="group"><button type="button" class="seg-btn" data-v="task">やること</button><button type="button" class="seg-btn" data-v="event">予定</button></div>
            ${/* 仕事は札一つ（押すと仕事。くらしは書かない）。記録の side は同じ。 */""}
            <button type="button" class="chip js-side" aria-pressed="false">仕事</button>
          </div>
        </div>

        ${/* 通知とカレンダーは頭の「⋯」の中（知らせるはオンが標準、カレンダーは普段使わない）。 */""}

        ${/* ---- 中身：手順とメモ ---- */""}
        <div class="d-card">
          <div class="sub-edit js-subs"></div>
          <button type="button" class="d-add js-sub-add">
            <span class="d-add-box">${icon("plus")}</span>
            <span>手順を追加</span>
          </button>
          <textarea class="d-memo grow-field js-memo" rows="2"
                    placeholder="メモ">${editing ? t.memo || "" : ""}</textarea>
        </div>
      </div>
    `);

    /* ---- 押すと開く、一つぶんの紙 ----

       中身は前と同じ部品です。body の中には置かず、ここで組んで持って
       おきます（開くときに紙へ差し込み、閉じたら戻します）。 */
    /* 時刻の紙。時刻・時間・期限を、詳細の紙と同じ一行ずつの枠に。
         時刻 … 自前の車輪（時と5分きざみの分。選んだ時刻がまん中、上下に前後）。
                 端末の時刻欄は iPhone で5分きざみに従わない。空なら「なし」、×で外す。
         時間 … 札（なし・15分…12時間）。−／＋ は8時間まで何度も押すことになる。
         期限 … スイッチを入れたその場で日付を選ぶ。 */
    const pickTime = node(html`
      <div class="d-card tw-card">
        <div class="d-row tw-row">
          <span class="d-ico">${icon("clock")}</span>
          <span class="d-label">時刻</span>
          <span class="tw-val js-time-v"></span>
          <button type="button" class="tw-x js-time-clear" aria-label="時刻を削除" hidden>${icon("close")}</button>
        </div>
        <div class="note-wheels tw js-time-wheels"></div>
        <div class="d-row tw-row">
          <span class="d-ico">${icon("hourglass")}</span>
          <span class="d-label">所要<wbr>時間</span>
        </div>
        <div class="chip-row tw-mins js-mins"></div>
        <div class="d-row tw-row">
          <span class="d-ico">${icon("flag")}</span>
          <span class="d-label">期限</span>
          <span class="tw-field js-limit-cell" hidden>
            <button type="button" class="tw-input js-limit" aria-label="期限を選択"></button>
          </span>
          <button type="button" class="tw-sw js-limit-sw" role="switch" aria-checked="false" aria-label="期限">
            <span class="toggle" aria-hidden="true"><span class="toggle-mark"></span><span class="toggle-knob"></span></span>
          </button>
        </div>
      </div>
    `);

    const pickRepeat = node(html`
      <div class="stack gap-3">
        <div class="field">
          <div class="js-repeat"></div>
          <div class="js-repeat-detail" hidden></div>
          <span class="field-hint js-repeat-hint" hidden></span>
        </div>
      </div>
    `);

    /* 紙の中の部品を、body から探せるようにします——下の配線は
       body.querySelector で書かれているので、探す先を広げるだけで
       そのまま通ります。 */
    const parts = [body, pickTime, pickRepeat];
    body.pick = (sel) => {
      for (const el of parts) { const hit = el.querySelector(sel); if (hit) return hit; }
      return null;
    };

    /* ---- 頭。行の絵の続きで、ここが題とアイコンの持ち場です ----
       題は頭だけ（body に同じ題の欄を置かない）。下線の白い字で直に打てる。新しく足すときも敷く。 */
    const hero = node(html`
      <div class="sheet-hero" style="--cat:${editing ? tlColorOf(t) : "var(--c-primary-fill)"}">
        <span class="hero-mark">
          ${/* 粒そのものが「絵を選ぶ」ボタン（C2）。 */""}
          <button type="button" class="hero-node js-hero-node js-icon-pick"
                  aria-label="アイコンを選択"></button>
        </span>
        <span class="hero-text">
          <span class="hero-cap js-hero-when"></span>
          ${/* 長い題は折り返す。textarea なのは、貼りつけた改行（何件かに分ける）を持てるように。Enter は下で止める。 */""}
          <span class="pd-name">
            <textarea class="hero-title grow-field js-title" rows="1" placeholder="やること"
                 autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" data-yomi
                 aria-label="やること">${editing ? t.title : (opts && opts.title) || ""}</textarea>
            ${/* 星は今日の升を墨にする印なので、⋯ の中ではなく題の右に（買うものの紙と同じ場所）。 */""}
            <button type="button" class="pd-fav js-fav" aria-label="スター">${icon("star")}</button>
          </span>
          <span class="hero-side">
            <button type="button" class="dest-chip js-dest" hidden></button>
            <button type="button" class="dest-chip js-soc-chip" hidden></button>
            <button type="button" class="dest-chip js-act-note" hidden></button>
            <span class="hero-facts js-hero-facts"></span>
          </span>
        </span>
      </div>
    `);

    const titleEl = hero.querySelector(".js-title");

    /* アイコン。選んだ鍵（iconKey）と、いま打ってある題の両方が見え方を
       決めます——おまかせのときは、打つそばから推す絵が変わるので。 */
    const iconPickBtn = hero.querySelector(".js-icon-pick");
    function paintIcon() {
      hero.querySelector(".js-hero-node").innerHTML = iconMarkHtml(titleEl.value, iconKey);
    }
    paintIcon();
    iconPickBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openTodoIconPicker(iconKey, titleEl.value, (key) => { iconKey = key; paintIcon(); });
    });
    titleEl.addEventListener("input", () => { if (!iconKey) paintIcon(); });
    const foot = node(html`
      <button class="btn btn-primary btn-block js-save" ${editing ? "" : KN.util.raw("disabled")}>
        ${editing ? "保存" : "追加"}
      </button>
    `);
    /* 日を一つ送る口を、主のボタンの左に（明日へが二手）。今日までのものは明日へ、先の日と日の無いものは今日へ。
       くり返し（この回だけ、を訊く）・予定・済んだものには置かない。 */
    const hopDay = editing && !t.done && !t.archived && !t.repeat && t.kind !== "event" && !store.replica()
      ? (t.due && t.due <= todayKey() ? shiftDay(todayKey(), 1) : todayKey()) : null;
    let hop = null;
    /* 今日の終日の行に立つ予定は、同じ所に「今日は非表示」。 */
    const hide = editing ? hideAction(todoId) : null;
    const footRow = hopDay ? node(html`<div class="btn-row is-hop"><button type="button" class="btn btn-soft js-hop">${hopDay === todayKey() ? "今日" : "明日"}に変更</button></div>`)
      : hide ? node(html`<div class="btn-row is-hop"><button type="button" class="btn btn-soft js-hide">${hide.label}</button></div>`) : null;
    if (footRow) {
      footRow.append(foot);
      footRow.firstElementChild.addEventListener("click", (e) => {
        if (hopDay) { hop = hopDay; foot.click(); hop = null; return; }
        const act = hideAction(todoId);
        if (!act) return;
        act.run();
        /* 書きかけがあれば紙は閉じない（保存するかは本人）。 */
        if (handle.tryClose.changed()) e.currentTarget.textContent = hideAction(todoId).label;
        else handle.close();
      });
    }

    /* 紙の頭は、時間割の行の**続き**：押した行の絵・色・題をそのまま大きくして敷く。
       押したものと開いたものが同じだと
       目で分かるので、ふつうの題の行は要らない。
       新しく足すときは出さない（まだ何の絵でも題でもない）。 */
    /* ---- ⋯ の中 ---- たまに、一度だけ使うもの（決めごとの札のあいだに置くと、毎回目を通す列に混ざる）。 */
    const heroMenu = [
      {
        id: "notify",
        label: () => (KN.notify && KN.notify.supported() && KN.notify.enabled() && !KN.notify.blocked()
          ? "設定した時刻に通知：オン" : "設定した時刻に通知：オフ"),
        icon: "bell",
        onPick: () => toggleNotify(),
      },
      { id: "cal", label: () => "カレンダーに追加", icon: "upload", onPick: () => sendToCalendar() },
    ];
    if (editing) {
      /* 写しを作ります。似たものを続けて足すとき——同じ手順を持つ用事を
         曜日ちがいで置く、買い出しの型を使い回す——に、一から書き直すのは
         そこにある一件を無視していることになります。

         写したらすぐ、その写しの紙を開きます。作って閉じてしまうと、
         「どこへ行ったか」を時間割の中から探すことになるので。題に
         「（コピー）」を付けておくのは、開いた紙がどちらのものか、
         見た瞬間に分かるようにするためです。

         **済ませた印は写しません。** 写しはこれからやることで、
         元がもう済んでいるかどうかとは関わりがないので。 */
      heroMenu.push({
        id: "copy", label: () => "複製", icon: "copy",
        onPick: () => {
          const src = store.getTodo(todoId);
          if (!src) return;
          const made = store.addTodo({
            title: `${src.title}（コピー）`,
            due: src.due, deadline: src.deadline, part: src.part, time: src.time,
            repeat: src.repeat, repeatDays: src.repeatDays, repeatNth: src.repeatNth,
            repeatEvery: src.repeatEvery, memo: src.memo, flagged: src.flagged, minutes: src.minutes,
            lead: src.lead, shop: src.shop, icon: src.icon,
            kind: src.kind, side: src.side, endDay: src.endDay, repeatWeeks: src.repeatWeeks, act: src.act, social: store.linkTwin(src.social),
            // 手順は形だけ写して、済ませた印は落とします。
            subs: (src.subs || []).map((x) => ({ title: x.title })),
          });
          if (!made) return;
          haptic(10);
          handle.close();
          // 紙が閉じきってから開きます。重ねると、閉じる動きが新しい紙を消します。
          setTimeout(() => openSheet(made.id), 260);
        },
      });
      /* 削除ではなく、しまう。書いてやらなかったものも「やらないと決めた」
         記録で、しまった日もその一部。時間割からもしまえる。 */
      /* AI とほどく（3.0 の C1）。外の AI と往復して、選んだものだけ取り込む（js/unfold.js）。 */
      if (KN.unfold) heroMenu.push({
        id: "unfold", label: () => "AI に手順を考えてもらう", icon: "sparkles",
        onPick: () => {
          handle.tryClose();
          setTimeout(() => { if (store.getTodo(todoId)) KN.unfold.open(todoId); }, 120);
        },
      });
      /* 棚を移す（3.0 の B1）：これから・待つ・いつか。いまの棚のほかの二つ（日のあるものは三つ）。
         くり返しは移さない（日を外すと回が消える）。直しかけがあれば先に保存してから。 */
      if (!t.repeat) {
        const st = store.stateOf(t);
        [["next", "「日付なし」に移動", "list"], ["wait", "「待ち」に移動", "hourglass"], ["someday", "「いつか」に移動", "sprout"]]
          .filter(([k]) => k !== st).forEach(([k, label, ic]) => heroMenu.push({
            id: `shelf-${k}`, label: () => label, icon: ic,
            onPick: () => {
              handle.tryClose();
              setTimeout(() => { if (store.getTodo(todoId)) moveShelf(todoId, k); }, 120);
            },
          }));
      }
      heroMenu.push({
        id: "archive",
        label: () => (store.getTodo(todoId) && store.getTodo(todoId).archived
          ? "アーカイブを解除" : "アーカイブ"),
        icon: "download",
        onPick: () => {
          const cur = store.getTodo(todoId);
          if (!cur) return;
          const back = !!cur.archived;
          const undo = store.archiveTodo(todoId, !back);
          if (back && cur.done) store.toggleTodo(todoId);
          haptic(14);
          handle.close();
          KN.ui.toast(`「${cur.title}」${back ? "のアーカイブを解除しました" : "をアーカイブしました"}`, {
            action: { label: "元に戻す", onClick: undo },
          });
        },
      });
      heroMenu.push({
        id: "delete", label: () => "削除", icon: "trash", danger: true,
        onPick: () => {
          const undo = store.removeTodo(todoId);
          store.keepGone(undo);
          haptic(14);
          handle.close();
          KN.ui.toast("削除しました", { action: { label: "元に戻す", onClick: undo } });
        },
      });
    }

    /* 押した行（時間割・これから・一覧）。紙はその行から広がって出て、閉じるとその行へ縮んで
       戻る（ui.js の growCard）。 */
    const rowEl = editing && from ? from.closest(".tl-row, .item-wrap") : null;
    /* 頭へ飛ぶのは、升・行に見えている絵。 */
    const icoOf = (row) => { const e = row && row.querySelector(".tl-ico"); return e && e.getClientRects().length ? e : null; };
    const pill = from ? icoOf(from.closest(".tl-row")) : null;
    const handle = KN.ui.sheet({
      title: editing ? "やることを編集" : "やることを追加",
      hero,
      /* どこから開いても、四隅の丸いカード（＋から開いたのと同じ形）。 */
      card: true,
      grow: rowEl ? {
        from: rowEl, hide: ".tl-ico", bake: true,
        back: () => document.querySelector(`.screen.is-active ${rowEl.matches(".tl-row") ? ".tl-row" : ".item-wrap"}`
          + `[data-todo-id="${CSS.escape(todoId)}"]`),
      } : null,
      /* back … 閉じるときの帰り先。保存で時間割が組み直されると行は別の
         要素になるので、要素ではなく**引き方**を渡します（出ている画面に
         絞って、id から）。 */
      morph: editing && pill ? {
        from: pill, to: hero.querySelector(".js-hero-node"),
        back: () => icoOf(document.querySelector(`.screen.is-active .tl-row[data-todo-id="${CSS.escape(todoId)}"]`)),
      } : null,
      menu: heroMenu,
      content: body,
      footer: footRow || foot,
      /* 「これから」の欄から：何も書かずに閉じたらその＋へ帰る。 */
      home: (opts && opts.home) || null,
      /* 書きかけのまま閉じようとしたら、一度だけ聞きます。 */
      guard: true,
      edit: !!editing,
      /* 小窓で決める値は欄に無い——見張りに足す（でないと、日付だけ変えて閉じたら黙って捨てる）。hop は「明日へ」。 */
      watch: () => JSON.stringify([hop, due, endDay, time, part, minutes, repeat, repeatDays, repeatNth, repeatEvery, repeatWeeks,
        deadline, kind, side, flagged, lead, iconKey, soc]),
      /* iOS に閉じられたら、書きかけを戻す（ui.js の keepDraft・N8）。 */
      rec: [["todos", todoId]],
      draft: { kind: "todo", id: [todoId || null, !!(opts && opts.noDue)],
        more: () => ({ due, endDay, time, part, minutes, minsPicked, repeat, repeatDays, repeatNth, repeatEvery, repeatWeeks,
          deadline, kind, kindHand, side, sideHand, flagged, lead, iconKey, subs, doneAt, soc, socHand }),
        put: (m) => {
          ({ due, endDay, time, part, minutes, minsPicked, repeat, repeatDays, repeatNth, repeatEvery, repeatWeeks,
            deadline, kind, kindHand, side, sideHand, flagged, lead, iconKey, subs, doneAt, soc = null, socHand = editing } = m);
          repaintWhen(); paintPlan(); paintIcon(); paintSubs(); paintDone(); paintSoc();
        } },
      /* 別の日へ移したら、行はこの日から消えます。頭の丸薬が暦のその日へ
         飛んでいく（V15、ui.js の sendToDay）。 */
      onClose: () => {
        if (!editing || !oneDay()) return;
        const now = store.getTodo(todoId);
        if (now && now.due && now.due !== dueAtOpen && now.due !== shownDay()) {
          KN.ui.sendToDay(hero.querySelector(".js-hero-node"), now.due);
        }
      },
    });
    if (!editing && opts && opts.focus) KN.ui.focusNow(titleEl);
    /* 見直しの紙の「小さく分ける」から：手順を一つ足した形で開く。 */
    if (editing && opts && opts.addSub) requestAnimationFrame(() => body.querySelector(".js-sub-add").click());

    /* メモは打った量ぶん伸び、はみ出た先は紙（.sheet-body）が送って受ける。 */
    const memoEl = body.pick(".js-memo");
    if (memoEl) {
      KN.ui.fit(memoEl);
      memoEl.addEventListener("input", () => KN.ui.fit(memoEl));
    }

    /* 題を打ち替えたら、頭の題もついていきます。保存する前から同じものを
       指していないと、頭が「さっきのもの」を見せたままになります。 */

    /* ---- 頭の、題の上と下 ----

       上は「いつのことか」（日付と時刻）、その右の端に印（くりかえし・手順の数）、題の右に星。 */
    function paintHeroFacts() {
      /* 打ちかけの字から日付や時刻が読めているなら、**そうなる姿**を先に
         出します（点線つき。下の whenPeek）。欄へ移るのは題の欄から離れた
         ときですが、そこまで何も出さないと、読めているのかどうかが
         分かりません。 */
      const peek = whenPeek();
      const cap = hero.querySelector(".js-hero-when");
      const capDay = (peek && peek.due) || due;
      const capAt = (peek && peek.time) || time;
      cap.classList.toggle("is-peek", !!peek);
      /* 「明日まで レポート」のように、読めたのが期限だけのときは、
         `due` の欄（「日付なし」）はそのまま——期限は別欄なので、
         そちらの姿を借りると「やる日が明日になった」と誤解させます。
         かわりに「◯◯まで」とだけ言います（新しい札は置かない決めごと
         なので、この一行が兼ねます）。 */
      if (peek && peek.deadline && !peek.due) {
        cap.textContent = `${formatDay(peek.deadline)}まで`;
      } else {
        cap.textContent =
          [capDay ? KN.whenParse.days(capDay, peek && peek.due ? peek.endDay : endDay) : "日付なし", capAt ? tlClock(capAt) : ""].filter(Boolean).join("　");
      }
      const facts = hero.querySelector(".js-hero-facts");
      facts.innerHTML = "";
      const fav = hero.querySelector(".js-fav");
      fav.classList.toggle("is-on", flagged);
      fav.setAttribute("aria-pressed", String(flagged));
      if (repeat) facts.append(node(html`<span class="hero-fact">${icon("repeat")}</span>`));
      const n = subs.filter((x) => x.title.trim()).length;
      if (n) {
        const done = subs.filter((x) => x.title.trim() && (subOn(x) || subSkip(x))).length;   // 一覧の札（store.subCount）と同じ数え方
        facts.append(node(html`
          <span class="hero-fact is-subs">${icon("check")}<i>${done}/${n}</i></span>`));
      }
    }

    /* ---- 四つの札 ----

       押すと、その一つだけの小窓が開きます。時刻・くりかえしは上で組んだ pickTime / pickRepeat を
       差し込み、日付は札つきの暦（popCalendar の chips）。 */
    /* 紙ではなく**押した札のすぐ下（入らなければ上）に出る小窓**。 */
    let pickHandle = null;
    function openPick(title, el, anchor) {
      el.hidden = false;
      pickHandle = KN.ui.popOver(anchor, { side: "left", label: title, cls: "is-form",
        onClose: () => { pickHandle = null; } });
      pickHandle.el.append(el);
      pickHandle.place();
    }
    /* 日付の札（今日・明日…）は暦の小窓が押したら自分で閉じる（popCalendar）。時刻の小窓は車輪・長さ・期限を
       一つに持つので、札一つでは閉じない。 */
    function paintRows() {
      /* label を配列で渡すと、入りきらないときはその切れ目で二段になる（日付の行。名は切らない）。 */
      const row = (sel, label, value) => {
        const el = body.querySelector(sel + " .d-label");
        if (Array.isArray(label)) el.replaceChildren(...label.filter(Boolean).flatMap((x) => [node(html`<span>${x}</span>`), document.createElement("wbr")]));
        else el.textContent = label;
        body.querySelector(sel + " .d-value").textContent = value;
      };
      /* 左は**日付そのもの**、右は「今日」「明日」のような呼び名。
         両方に formatDay を使うと、今日の行が「今日／今日」になります。 */
      if (due) {
        const d = KN.util.dayDate(due);
        const n = daysUntil(due);
        const near = n === 0 ? "今日" : n === 1 ? "明日" : n === 2 ? "明後日"
          : n === -1 ? "昨日" : (n < 0 ? `${-n}日前` : `${n}日後`);
        const full = [KN.util.nearYear(d) ? "" : d.getFullYear() + "年", `${d.getMonth() + 1}月${d.getDate()}日(${WD[d.getDay()]})`];   // 年は formatDay と同じ決まり
        row(".js-row-due", full, near);
      } else {
        row(".js-row-due", "日付なし", "");
      }
      /* 終わりの日：終日の予定だけ（時刻のある予定ではまず要らない。もう持っていれば出す）。 */
      body.querySelector(".js-row-end").hidden = !(due && kind === "event" && (endDay || !(time || repeat)));
      const end = endDay && KN.util.dayDate(endDay);
      row(".js-row-end", end ? [`${end.getMonth() + 1}月${end.getDate()}日(${WD[end.getDay()]})`, "まで"] : "終了日", end ? `${daysUntil(endDay) - daysUntil(due) + 1}日間` : "なし");
      /* 時刻と時間と期限は一つの札。左が時刻（長さが決まっていれば
         「9:00 〜 9:30」）、右が長さと期限。長さが「なし」なら長さは言わない。 */
      const len = minutes || usual || null;
      const dl = deadline ? (() => { const d = KN.util.dayDate(deadline); return `${d.getMonth() + 1}/${d.getDate()}まで`; })() : "";
      row(".js-row-time",
          time ? (len ? `${tlClock(time)} 〜 ${tlClock(KN.plan.toTime(KN.plan.toMin(time) + len))}` : tlClock(time)) : kind === "event" ? "終日" : "時刻なし",
          [kind === "event" && !time ? "" : minutes ? KN.plan.humanSpan(minutes) : usual ? KN.plan.humanSpan(usual) : "", dl].filter(Boolean).join("　"));
      /* 毎朝・毎晩（part が端）は毎日として言います（札に無い "dawn" を引くと空になる）。 */
      const rid = repeatChipId();
      const rw = (REPEATS.find((r) => (r.id || "") === rid) || {}).label;
      // 表示だけ月曜はじまりに揃えます（曜日チップと同じ並び。
      // 保存している repeatDays の並びそのものは変えません）。
      const orderedRepeatDays = repeatDays.slice()
        .sort((a, b) => KN.util.WEEKDAY_COLS.indexOf(a) - KN.util.WEEKDAY_COLS.indexOf(b));
      /* 左は「くりかえし」、右に決まり（無ければ「なし」）。右を空けると、
         決めていないのか読み取れない。 */
      row(".js-row-repeat", "繰り返し",
          [rid ? (repeat === "weekly" && repeatWeeks > 1 ? weeksWord(repeatWeeks) : rw) : "なし",
            repeat === "weekly" && repeatDays.length
            ? orderedRepeatDays.map((d) => WD[d]).join("・")
            : repeat === "after" ? `${repeatEvery}日ごと` : ""].filter(Boolean).join(" "));
      paintHeroFacts();
    }
    /* 日付は札と暦の一つの小窓：今日・明日・明後日・なし と月の暦。どの日も二手。 */
    body.querySelector(".js-row-due").addEventListener("click", (e) => {
      pickHandle = KN.ui.popCalendar(e.currentTarget, { value: due, month: due || todayKey(), label: "日付",
        chips: DUE_CHIPS(), onPick: (day) => setDue(day || null), onClose: () => { pickHandle = null; } });
    });
    body.querySelector(".js-row-end").addEventListener("click", (e) => {
      const at = (n) => shiftDay(due, n - 1);
      pickHandle = KN.ui.popCalendar(e.currentTarget, { value: endDay, month: at(2), min: at(2), label: "終了日",
        chips: [{ id: "", label: "なし" }, { id: at(2), label: "2日間" }, { id: at(3), label: "3日間" }, { id: at(7), label: "1週間" }],
        onPick: (day) => { endDay = day || null; paintRows(); }, onClose: () => { pickHandle = null; } });
    });
    body.querySelector(".js-row-time").addEventListener("click", (e) => {
      /* 車輪はここで組む（paintPart は組まない）。小窓を置く前に——置き場は背で決まる。 */
      if (!wheels.h) buildWheels();
      openPick("時刻", pickTime, e.currentTarget);
      /* 車輪は紙が組まれてから合わせる（組む前は高さが無い）。 */
      syncWheels(); requestAnimationFrame(syncWheels);
    });
    body.querySelector(".js-row-repeat").addEventListener("click", (e) => openPick("繰り返し", pickRepeat, e.currentTarget));
    /* 時刻に知らせる（「⋯」の中）。入り切りは端末ぜんたいの設定。 */
    function toggleNotify() {
      const nt = KN.notify;
      if (!nt || !nt.supported()) { KN.ui.toast("この端末では通知を使用できません"); return; }
      if (nt.blocked()) { KN.ui.toast("端末の設定で、通知がオフになっています"); return; }
      haptic();
      if (nt.enabled()) { nt.disable(); paintHint(); KN.ui.toast("通知をオフにしました"); return; }
      nt.enable().then(() => { paintHint(); }).catch(() => {});
    }
    /* 端末のカレンダーへ（js/ics.js。「⋯」の中）。日付が無ければ期限の日に、終日で。
       渡すのは**この紙にいま出ている中身**
       （保存する前に直した日付や題も）。くり返しは次の一回ぶんだけ（決まりまで写すと、
       端末の読み方とずれた日に二か所で違う日に立つ）。 */
    function sendToCalendar() {
      const day = due || deadline;
      if (!day) { KN.ui.toast("日付を設定すると、カレンダーに追加できます"); return; }
      if (!KN.ics || !KN.util.dayDate(day)) return;
      const name = titleEl.value.trim() || (t && t.title) || "";
      if (!name) { KN.ui.toast("タイトルを入力すると、カレンダーに追加できます"); return; }
      haptic();
      const memoBox = body.querySelector(".js-memo");
      KN.ics.send({
        uid: `${todoId || "new-" + Date.now()}-${day}@kurashi-note`,
        title: due ? name : `${name}（期限）`,
        memo: memoBox ? memoBox.value : (t && t.memo) || "",
        day, endDay: due && kind === "event" ? endDay : null,
        time: due ? time : null,
        minutes,
      });
    }

    /* The days a todo is nearly always for, in one press each. Typing a date
       into a date field is four taps that 「明後日」 does in one, and the
       calendar underneath is still there for the ones that are a real date. */
    /* 押せる候補は、口に出して言う日だけ。「明々後日」「1週間後」「1か月後」は
       外しました——数が増えるほど探す時間が延びますし、そのあたりの日は
       たいてい下の日付欄で選んだほうが早い（「来週の火曜」は1週間後とは
       限りません）。 */
    const DUE_CHIPS = () => [
      { id: todayKey(), label: "今日" },
      { id: shiftDay(todayKey(), 1), label: "明日" },
      { id: shiftDay(todayKey(), 2), label: "明後日" },
      { id: "", label: "なし" },
    ];

    /** 日を動かす。何日にもまたがる予定は長さのまま。 */
    function moveDue(day) {
      endDay = endDay && day && due ? shiftDay(endDay, daysUntil(day) - daysUntil(due)) : null;
      due = day;
    }
    /** 日を決める（札・暦）。日付を外すと、毎朝・毎晩の立つ場所が無くなるので、くりかえしの列も塗り直す。 */
    function setDue(day) {
      const dropped = !day && isBookend(part);
      moveDue(day);
      if (!due) { part = null; time = null; }
      /* 第◯◯曜は選んだ日から読む（札は日から組むので、曜日が古いままだと別の札が点いたまま保存で日が戻る）。 */
      if (due && repeatNth) {
        const info = KN.util.weekdayNth(due);
        repeatNth = { nth: repeatNth.nth === -1 && info.last ? -1 : info.nth, weekday: info.weekday };
      }
      haptic();
      paintPart();
      paintHint();
      if (dropped) paintRepeat(); else paintRepeatDetail();
    }

    /* 札の右の値を、決めごとが変わるたびに書き直す（日付・時刻・長さのどれが変わっても通る合流点）。
       日付の小窓の下に一言は置かない（字で説明しない。知らせの入り切りは ⋯ の「時刻に知らせる」）。 */
    function paintHint() { paintRows(); }

    /* 朝・午後・夜 and the clock are one question with two grains, so they are
       drawn as one control: the chips say roughly when, the field says exactly
       when, and whichever was touched last is the answer. A time lights up the
       part it falls in, so 19:30 visibly *is* 夜 rather than something else
       sitting beside it. */
    const timeClear = body.pick(".js-time-clear");

    /* かかる時間。よく使う長さだけを札で出します——分を打たせると
       「25分か30分か」を考え始めてしまい、見積もりはそこまで細かく
       なりません。「決めない」も答えのうちなので、先頭に置きます。

       2時間までは30分刻み、そこから先は1時間刻みにします。外出や作業
       まとめのように長くかかる用事も、札を押すだけで置けるように
       （買い物へ行く、通院、旅行の移動など）。上限は cleanMinutes と
       同じ12時間——それ以上は一日の別の使い方（複数の用事に割る）の話
       なので、ここでは扱いません。 */
    /* かかる時間は札（−／＋ だと8時間まで何度も押すことになる）。先頭は「なし」
       （決めない＝minutes は null。組み立ては30分として扱う）。「いつもの◯分」
       の札は出さない（わけが分からない）。
       札に無い長さを持っているものは、その長さも札に足す。 */
    const MINS = [15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480, 600, 720];
    function paintMins() {
      const list = MINS.slice();
      if (minutes && !list.includes(minutes)) list.push(minutes), list.sort((a, b) => a - b);
      KN.ui.chipRow(body.pick(".js-mins"),
        [{ id: "", label: "なし" }]
          .concat(list.map((m) => ({ id: String(m), label: m > 60 && m % 60 === 30 ? `${m / 60}時間` : KN.plan.humanSpan(m) }))), {   // 五つ×三段の升に入るよう「1.5時間」
          activeId: minutes ? String(minutes) : "",
          onPick: (id) => {
            minutes = id ? Number(id) : null;
            minsPicked = true;
            haptic();
            paintMins();
            paintRows();
          },
        });
    }

    paintMins();

    /* ---- 中の段取りを書くところ ----

       欄をそのまま並べます。ここでも印を付けられます。 */
    let subs = editing ? (t.subs || []).map((x) => ({ ...x })) : [];
    /* 印を付ける日（くり返しの手順は日ごと）。時間割が出している日と同じ。 */
    const subDay = oneDay() ? shownDay() : todayKey();
    const subOn = (x) => {
      const cur = editing && store.getTodo(todoId);
      return cur && cur.repeat ? store.subStatus(cur, x, subDay).done : !!x.done;
    };
    /* できなかった（−）。済んだ印と同じく、記録（単発は subs・くり返しはその日の subState）から読む。 */
    const subSkip = (x) => {
      const cur = editing && store.getTodo(todoId);
      return cur && cur.repeat ? store.subStatus(cur, x, subDay).skipped : !!x.skipped;
    };
    const subHost = body.pick(".js-subs");
    function paintSubs(focusAt) {
      subHost.textContent = "";
      subs.forEach((s, i) => {
        const line = node(html`
          <div class="sub-line">
            ${/* 掴み手（四本線）。押した瞬間から運べます——長押しを待つ
                  作りにはできません。ここは字を書く欄が並んでいる段で、
                  欄の上で指を止めるのは「文字の位置を決める」手つきだから
                  です。掴むための場所を別に置いたぶん、待たせる理由も
                  無くなりました。 */""}
            <span class="sub-grip js-sub-grip" aria-hidden="true">${icon("grip")}</span>
            <button type="button" class="sub-check js-sub-check ${subOn(s) || subSkip(s) ? "is-on" : ""}" role="checkbox"
                    aria-checked="${subOn(s) ? "true" : subSkip(s) ? "mixed" : "false"}" aria-label="${i + 1}つ目の手順を完了にする${subSkip(s) ? "（できなかった）" : ""}（長押しで「できなかった」にする）">${subSkip(s) && !subOn(s) ? icon("minus") : icon("check")}</button>
            <textarea class="input grow-field js-sub" rows="1" placeholder="手順" data-blank-ok data-draft="sub:${s.id}"
                   aria-label="${i + 1}つ目の手順" autocomplete="off" enterkeyhint="enter">${s.title}</textarea>
            <button type="button" class="icon-btn js-sub-del"
                    aria-label="この手順を削除">${icon("close")}</button>
          </div>
        `);
        const field = line.querySelector(".js-sub");
        field.addEventListener("input", () => {
          const many = field.value.split(/[\r\n]+/).map((x) => x.trim()).filter(Boolean);   // 貼りつけた何行かは、一行ずつの手順に
          if (many.length > 1) {
            subs.splice(i, 1, { ...subs[i], title: many[0] }, ...many.slice(1).map((title, k) => ({ id: "s" + Date.now() + i + k, title, done: false })));
            paintSubs(i + many.length - 1);
            return;
          }
          KN.ui.fit(field);
          /* 空⇄字ありが変わったら頭の「☑ 0/1」も（改行せずにほかを押すと数が増えなかった。点検31）。 */
          const had = !!subs[i].title.trim();
          subs[i].title = field.value;
          if (had !== !!field.value.trim()) paintHeroFacts();

        });
        /* 運ぶあいだの控え（cloneNode）が打つ前の字を出さないように、掴んだ拍に中身へ写す。 */
        line.querySelector(".js-sub-grip").addEventListener("pointerdown", () => { field.textContent = field.value; });
        /* 改行で次の手順へ。 */
        field.addEventListener("keydown", (ev) => {
          if (!KN.util.isEnter(ev)) return;
          ev.preventDefault();
          subs.splice(i + 1, 0, { id: "s" + Date.now() + i, title: "", done: false });
          paintSubs(i + 1);
        });
        const check = line.querySelector(".js-sub-check");
        const key = `sheet:${s.id}`;
        /* 押せば済み（−なら外す）、長押しで「できなかった」（−）。時間割の手順と同じ。 */
        const mark = (skip) => {
          /* 詳細の紙の中でも済ませられる。保存してある
             手順は時間割の行と同じ道（toggleSub。くり返しはその日だけ）ですぐに。まだ
             保存していない手順は、紙の中の控えに印を付けて、保存で一緒に入る。 */
          const saved = editing && store.getTodo(todoId);
          if (saved && (saved.subs || []).some((x) => x.id === s.id)) {
            const res = (skip || subSkip(s) ? store.toggleSubSkip : store.toggleSub)(todoId, s.id, subDay);
            const now = store.getTodo(todoId);
            const cur = (now.subs || []).find((x) => x.id === s.id);
            if (!now.repeat && cur) { s.done = cur.done; s.skipped = cur.skipped; }
            /* ぜんぶ片づいて親が済んだら、時間割の小窓と同じく言う。元に戻したら紙の控えも記録に合わせる。 */
            if (res) sayDone(saved, { ...res, undo: () => {
              res.undo();
              const back = store.getTodo(todoId);
              if (back && !back.repeat) subs.forEach((x) => {
                const y = (back.subs || []).find((z) => z.id === x.id);
                if (y) { x.done = y.done; x.skipped = y.skipped; }
              });
              paintSubs();
            } });
          } else if (skip || s.skipped) {
            s.skipped = !s.skipped;
            s.done = false;
          } else {
            s.done = !s.done;
          }
          if (skip) KN.motion.fire("warn", check); else haptic();
          paintSubs();
        };
        onHold(check, key, () => mark(true));
        check.addEventListener("click", () => { if (!heldNow(key)) mark(false); });
        line.querySelector(".js-sub-del").addEventListener("click", () => {
          subs.splice(i, 1);
          KN.motion.fire("delete");
          paintSubs();
        });
        subHost.append(line);
        KN.ui.fit(field);
      });
      if (focusAt != null) {
        const el = subHost.querySelectorAll(".js-sub")[focusAt];
        if (el) KN.ui.focusNow(el);
      }
      paintHeroFacts();   // 頭の「☑ 2/5」も、増減についていきます
      paintSplit();       // 手順が入った紙は分けない。ボタンの字もそれに合わせる
    }
    /* 手順の並べ替え。掴み手からだけ、押した瞬間に持ち上がります。
       運び終わったら控えの配列を並べ替えて、そのまま描き直します
       ——保存はシートの「保存」が引き受けるので、ここでは store に
       触れません（**書く**のと**やる**を分ける、この紙の決めごと）。 */
    KN.reorder.attach(subHost, {
      item: ".sub-line",
      handle: ".js-sub-grip",
      ignore: ".js-sub-check",   // 丸の長押しは「できなかった」。行は持ち上げない
      onDrop: (from, to) => {
        const [moved] = subs.splice(from, 1);
        subs.splice(to, 0, moved);
        paintSubs();
      },
    });

    body.querySelector(".js-sub-add").addEventListener("click", () => {
      subs.push({ id: "s" + Date.now() + subs.length, title: "", done: false });
      KN.motion.fire("add");
      paintSubs(subs.length - 1);
    });
    paintSubs();

    /* 時刻の欄はいつも出しておきます（日付が「なし」でも、毎朝・毎晩でも）。

       かつては毎朝・毎晩のあいだ伏せていました——「朝」と「7:30」は同じ
       問いへの二つの答えだから、と。ですが**並び順と、報せる時刻は別のこと**
       です。毎朝は一日のいちばん上に居てほしい、でもバッジは7時に出てほしい。
       前者は毎朝・毎晩が、後者は時刻が決めます。 */
    /* 時刻の車輪：時（0〜23）と、5分きざみの分。選んでいる時刻がまん中の帯に乗り、
       上下に前後の時刻が並ぶ。すでに5分の目に乗っていない分（21:22 など）は、その分だけ
       列に足して、開いただけでは時刻を書き換えない。決めていないあいだは薄く出し、
       回すか、行を押すと決まる。 */
    const { WHEEL_ROW } = KN.gesture;
    const wheelBox = body.pick(".js-time-wheels");
    const wheels = {};
    const hhmm = (h, m) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    function takeWheels() {
      const next = hhmm(wheels.h.value(), wheels.m.value());
      if (next === time) return;
      time = next;
      haptic();
      paintPart(true);
      paintHint();
    }
    function wheelCol(vals, label, fmt) {
      const el = KN.ui.drum(node(html`<div class="note-wheel" role="listbox" aria-label="${label}" tabindex="0"></div>`), WHEEL_ROW, () => takeWheels());
      let t = 0;
      const col = {
        el, vals,
        index: () => Math.max(0, Math.min(vals.length - 1, Math.round(el.scrollTop / WHEEL_ROW))),
        value: () => vals[col.index()],
        /* 合わせた位置（aim）に着いた scroll は自分のもの——決めない。間を時間で黙らせると、
           開いてすぐ回したぶん（混んだ CI でも）まで捨てる。 */
        aim: null,
        go(v) {
          const i = Math.max(0, vals.indexOf(v));
          const to = i * WHEEL_ROW;
          if (Math.abs(el.scrollTop - to) > 1) {
            el.scrollTop = to;
            col.aim = el.scrollTop;
          }
          col.mark(i);
        },
        mark(i) {
          [...el.children].forEach((r, k) => r.setAttribute("aria-selected", String(k === i)));
        },
      };
      vals.forEach((v) => el.append(node(html`<div class="note-wheel-row" role="option">${fmt(v)}</div>`)));
      el.addEventListener("scroll", () => {
        col.mark(col.index());
        if (col.aim != null) {
          if (Math.abs(el.scrollTop - col.aim) <= 1) return;
          col.aim = null;
        }
        clearTimeout(t);
        t = setTimeout(takeWheels, 120);
      }, { passive: true });
      /* 行を押すとそこへ回る。まん中の行（決めていないときの薄い時刻）を押せば、それで決まる。 */
      el.addEventListener("click", (e) => {
        const r = e.target.closest(".note-wheel-row");
        if (!r) return;
        const i = [...el.children].indexOf(r);
        if (i === col.index()) { takeWheels(); return; }
        el.scrollTo({ top: i * WHEEL_ROW, behavior: KN.motion.smooth() });
      });
      return col;
    }
    function buildWheels(at) {
      const base = at || time || (() => {
        const n = KN.plan.toMin(KN.util.nowTime());
        return KN.plan.toTime(Math.min(23 * 60 + 55, Math.round(n / 5) * 5));
      })();
      const bm = Number(base.slice(3, 5));
      const mins = Array.from({ length: 12 }, (_, i) => i * 5);
      if (!mins.includes(bm)) mins.push(bm);
      mins.sort((a, b) => a - b);
      wheelBox.textContent = "";
      wheels.h = wheelCol(Array.from({ length: 24 }, (_, i) => i), "時", (v) => KN.util.figure(v, "時"));
      wheels.m = wheelCol(mins, "分", (v) => KN.util.figure(String(v).padStart(2, "0"), "分"));
      wheels.base = base;
      wheelBox.append(wheels.h.el, wheels.m.el);
    }
    /** 車輪を、いま決めている時刻（無ければ出している値）へ合わせる。紙に置かれる前は
        scrollTop が効かないので、開いたあとにもう一度呼ぶ（openPick）。 */
    function syncWheels() {
      if (!wheels.h) buildWheels();
      const v = time || wheels.base;
      const m = Number(v.slice(3, 5));
      if (!wheels.m.vals.includes(m)) buildWheels(v);
      wheels.h.go(Number(v.slice(0, 2)));
      wheels.m.go(m);
    }
    function paintPart(fromWheel) {
      body.pick(".js-time-v").textContent = time ? tlClock(time) : "なし";
      timeClear.hidden = !time;
      wheelBox.classList.toggle("is-off", !time);
      /* 車輪は時刻の小窓を開くまで組まない（紙を開く拍に、見えない 36 行を組んでいた）。開く click が組んで合わせる。 */
      if (!fromWheel && wheels.h) syncWheels();
    }
    timeClear.addEventListener("click", () => {
      time = null;
      paintPart();
      paintHint();
      haptic();
    });

    paintPart();
    paintHint();

    /* 期限。スイッチで「ある」にしたときだけ、同じ行に日付。外れても何も連れて
       いきません（時刻もくりかえしも、やる日の話なので）。 */
    const limitEl = body.pick(".js-limit");
    const limitCell = body.pick(".js-limit-cell");
    const limitSw = body.pick(".js-limit-sw");
    let limitAsked = !!deadline;
    function paintLimit() {
      limitCell.hidden = !limitAsked;
      limitEl.textContent = deadline ? formatDay(deadline) : "日付";
      limitSw.setAttribute("aria-checked", String(limitAsked));
      paintRows();
    }
    /* 入れたその場で日付の暦を出す。端末の日付欄の
       `showPicker()` は iPhone で開かず、手で開くと画面が上へずれるので、アプリの暦
       （`KN.ui.popCalendar`）を押した行のそばに出す。 */
    function openLimitPicker() {
      KN.ui.popCalendar(limitEl, {
        value: deadline, month: deadline || due || todayKey(), label: "期限",
        onPick: (day) => { deadline = day; paintLimit(); },
      });
    }
    limitEl.addEventListener("click", openLimitPicker);
    /* 作ってすぐ済ませる（新しい用事だけ）。入れると今の時刻、押すと車輪で直す。 */
    let doneAt = null;
    const doneSw = body.pick(".js-done-sw");
    function paintDone() {
      if (!doneSw) return;
      body.pick(".js-done-cell").hidden = !doneAt;
      body.pick(".js-done-at").textContent = doneAt ? tlClock(doneAt) : "";
      doneSw.setAttribute("aria-checked", String(!!doneAt));
    }
    if (doneSw) {
      doneSw.addEventListener("click", () => { doneAt = doneAt ? null : KN.util.nowTime(); haptic(); paintDone(); });
      body.pick(".js-done-at").addEventListener("click", (e) => KN.ui.popTime(e.currentTarget, {
        value: doneAt, label: "完了時刻", cls: "done-at-pop", onPick: (v) => { doneAt = v; paintDone(); } }));
    }
    /* social に切り替える：入れると右に相手（押すと 相手と行事を選ぶ紙）。切って入れ直したら、前の相手のまま。 */
    let socKeep = soc;
    function paintSoc() {
      if (!socShow) return;
      const at = body.pick(".js-soc-who"), face = soc && KN.socialTodo.faceOf(soc), name = soc ? KN.socialTodo.nameOf(soc) : "";
      body.pick(".js-soc-sw").setAttribute("aria-checked", String(!!soc));
      body.pick(".js-soc-cell").hidden = !soc;
      at.replaceChildren(...(face ? [face] : []), node(html`<span>${name || "相手を選択"}</span>`));
      at.classList.toggle("is-none", !name);
      const chip = hero.querySelector(".js-soc-chip"), read = !editing && !soc ? KN.socialTodo.whoIn(titleEl.value) : null;
      chip.hidden = !read;
      if (read) chip.textContent = `→ social ${KN.socialTodo.nameOf(read)}`;
    }
    if (socShow) {
      body.pick(".js-soc-sw").addEventListener("click", () => { if (soc) socKeep = socAuto ? null : soc; const on = !soc; soc = on ? socKeep || KN.socialTodo.whoIn(titleEl.value) || {} : null; socAuto = on && !socKeep; socHand = true; haptic(); paintSoc(); });
      body.pick(".js-soc-who").addEventListener("click", () => KN.socialTodo.pick(soc, (v) => { soc = v; socHand = true; socAuto = false; paintSoc(); },
        editing && KN.socialTodo.canTurn(store.getTodo(todoId)) ? turnTo : null));
      /* 題に名があれば札「→ social ◯◯」。押したときだけ切り替わる（新しく足す紙だけ）。 */
      titleEl.addEventListener("input", readSoc);
      hero.querySelector(".js-soc-chip").addEventListener("mousedown", (e) => e.preventDefault());
      hero.querySelector(".js-soc-chip").addEventListener("click", () => { soc = KN.socialTodo.whoIn(titleEl.value) || {}; socHand = true; socAuto = true; haptic(); paintSoc(); });
    }
    function readSoc() { if (soc && socAuto) soc = KN.socialTodo.whoIn(titleEl.value) || {}; paintSoc(); }
    /** 渡す物・帰省に替える：直しかけは先に保存してから。 */
    function turnTo(as) {
      handle.tryClose();
      setTimeout(() => { if (!handle.el.classList.contains("is-open")) KN.socialTodo.turn(todoId, as); }, 120);
    }
    paintSoc();
    /** 足した用事を、決めた時刻に済ませる。元に戻すは、済ませたのと足したのを両方。 */
    function doneNow(rec) {
      if (!rec || !doneAt) return null;
      const res = store.toggleTodo(rec.id);
      if (res.doneId) store.setDoneTime(res.doneId, Number(doneAt.slice(0, 2)), Number(doneAt.slice(3, 5)));
      return () => { res.undo(); store.removeTodo(rec.id); };
    }
    /** 新しい用事に書く長さ（上の minutes の但し書き）。 */
    const newMins = (rule) => (rule && !minsPicked ? null : minutes);

    limitSw.addEventListener("click", () => {
      limitAsked = !limitAsked;
      if (!limitAsked) deadline = null;
      haptic();
      paintLimit();
      if (limitAsked) openLimitPicker();
    });
    paintLimit();

    const detailEl = body.pick(".js-repeat-detail");
    const repeatHint = body.pick(".js-repeat-hint");

    /* 毎朝・毎晩は、記録の上では「毎日 ＋ 日の端」です。選択肢としては
       毎日の隣に一つずつ並びますが、しまうときは repeat と part に分かれます。
       だから光らせる印も、その二つから逆に組み立てます。 */
    /* 毎朝・毎晩は毎日の札を点けます（端の札は選べる先に無い）。
       上の paintRows から先に呼ばれるので function 宣言で。 */
    function repeatChipId() { return repeat || (isBookend(part) ? "daily" : ""); }

    function paintRepeat() {
      KN.ui.chipRow(body.pick(".js-repeat"),
        REPEATS.map((r) => ({ id: r.id || "", label: r.label })), {
          activeId: repeatChipId(),
          onPick: (id) => {
            if (isBookend(id)) {
              /* 毎朝・毎晩は、言葉の意味からして毎日です。そして時刻とは
                 同じ問いへの二つの答えなので、片方を選べば片方は降ります。 */
              part = id;
              repeat = "daily";
              // 時刻は残します（バッジをいつ出すかの指定なので）。
            } else {
              // 毎朝・毎晩のものが毎日を押し直しても、端の置き場は残します。
              if (!(id === "daily" && isBookend(part))) part = null;
              repeat = id || null;
            }
            if (repeat !== "weekly") { repeatDays = []; repeatWeeks = 1; }
            if (repeat !== "monthly") repeatNth = null;
            paintRepeat();
            paintPart();
            paintHint();
            haptic();
          },
        });
      paintRepeatDetail();
    }

    /* 毎週 asks which days — more than one, because 「燃えるゴミは火と金」 is
       one rule, not two todos. 毎月 asks whether it is a date or a 「第2火曜」,
       and both of those are read off the day already chosen above, so the
       question is a choice between two readings rather than a form. */
    function paintRepeatDetail() {
      paintRows();
      detailEl.innerHTML = "";
      detailEl.hidden = repeat !== "weekly" && repeat !== "monthly" && repeat !== "after";
      repeatHint.hidden = detailEl.hidden;
      if (detailEl.hidden) return;

      /* 「済ませてから◯日」。早見の数と、−／＋。打ちこむ欄は置かない
         ——数を選ぶだけのことに、キーボードを出すほどの手間はかけない。 */
      if (repeat === "after") {
        const row = node(html`<div class="chip-row js-every"></div>`);
        const setEvery = (n) => {
          repeatEvery = Math.max(1, Math.min(365, n));
          paintRepeatDetail();
          haptic();
        };
        const minus = node(html`<button type="button" class="chip js-every-minus" aria-label="1日減らす">−</button>`);
        minus.disabled = repeatEvery <= 1;
        minus.addEventListener("click", () => setEvery(repeatEvery - 1));
        row.append(minus);
        const shown = EVERY_PICKS.includes(repeatEvery) ? EVERY_PICKS : EVERY_PICKS.concat(repeatEvery).sort((a, b) => a - b);
        shown.forEach((n) => {
          const on = n === repeatEvery;
          const chip = node(html`
            <button type="button" class="chip ${on ? "is-on" : ""}" aria-pressed="${String(on)}"
                    data-every="${String(n)}">${n}日</button>
          `);
          chip.addEventListener("click", () => setEvery(n));
          row.append(chip);
        });
        const plus = node(html`<button type="button" class="chip js-every-plus" aria-label="1日増やす">＋</button>`);
        plus.disabled = repeatEvery >= 365;
        plus.addEventListener("click", () => setEvery(repeatEvery + 1));
        row.append(plus);
        detailEl.append(row);
        repeatHint.textContent = `完了した日の${repeatEvery}日後に、次回分が作成されます`;
        return;
      }

      if (repeat === "weekly") {
        const picks = [1, 2, 3, 4].includes(repeatWeeks) ? [1, 2, 3, 4] : [1, 2, 3, 4, repeatWeeks];
        KN.ui.chipRow(detailEl.appendChild(node(html`<div class="js-weeks"></div>`)),
          picks.map((n) => ({ id: String(n), label: n === 1 ? "毎週" : weeksWord(n) })), {
            activeId: String(repeatWeeks),
            onPick: (id) => { repeatWeeks = Number(id) || 1; paintRepeatDetail(); haptic(); },
          });
        const row = node(html`<div class="chip-row js-days"></div>`);
        /* 見出しと同じ月曜はじまりの並び。`n` は保存している実際の曜日番号
           （0=日〜6=土）で、`repeatDays` の意味はここでは変えません
           ——並び順を月曜はじまりに揃えるのは表示だけの話です。 */
        KN.util.WEEKDAY_COLS.forEach((n) => {
          const label = KN.util.WEEKDAYS[n];
          const on = repeatDays.includes(n);
          const chip = node(html`
            <button type="button" class="chip ${on ? "is-on" : ""}" aria-pressed="${String(on)}"
                    data-day="${String(n)}">${label}</button>
          `);
          chip.addEventListener("click", () => {
            repeatDays = repeatDays.includes(n)
              ? repeatDays.filter((x) => x !== n)
              : repeatDays.concat(n).sort((a, b) => a - b);
            paintRepeatDetail();
            haptic();
          });
          row.append(chip);
        });
        detailEl.append(row);
        const orderedDays = repeatDays.slice()
          .sort((a, b) => KN.util.WEEKDAY_COLS.indexOf(a) - KN.util.WEEKDAY_COLS.indexOf(b));
        repeatHint.textContent = repeatDays.length
          ? `毎週${orderedDays.map((n) => KN.util.WEEKDAYS[n]).join("・")}曜日に繰り返します`
          : "曜日を選択しない場合は、設定した日付と同じ曜日に繰り返します";
        return;
      }

      const base = due || KN.util.todayKey();
      const info = KN.util.weekdayNth(base);
      const d = KN.util.dayDate(base);
      const opts = [
        { id: "day", label: `毎月${d.getDate()}日` },
        { id: `nth:${info.nth}`, label: `第${info.nth}${KN.util.WEEKDAYS[info.weekday]}曜日` },
      ];
      if (info.last) opts.push({ id: "nth:-1", label: `最終${KN.util.WEEKDAYS[info.weekday]}曜日` });

      const active = repeatNth ? `nth:${repeatNth.nth}` : "day";
      const row = node(html`<div class="chip-row"></div>`);
      opts.forEach((o) => {
        const on = o.id === active;
        const chip = node(html`
          <button type="button" class="chip ${on ? "is-on" : ""}" aria-pressed="${String(on)}">${o.label}</button>
        `);
        chip.addEventListener("click", () => {
          repeatNth = o.id === "day" ? null : { nth: Number(o.id.slice(4)), weekday: info.weekday };
          paintRepeatDetail();
          haptic();
        });
        row.append(chip);
      });
      detailEl.append(row);
      repeatHint.textContent = repeatNth ? "" : "該当する日がない月は、月末になります";
    }

    paintRepeat();
    paintRows();

    hero.querySelector(".js-fav").addEventListener("click", (e) => { flagged = !flagged; KN.motion.fire("select", e.currentTarget); paintHeroFacts(); });

    titleEl.addEventListener("input", () => { foot.disabled = !titleEl.value.trim(); });
    if (!editing && titleEl.value.trim()) foot.disabled = false;   // 足す小窓の「詳しく」から、打った題ごと

    /* ---- 打った字から「いつ」を読む ---- 読むのは js/when-parse.js、ここは読めたものを欄へ移すだけ（知らせに「元に戻す」）。
       この紙で題に手を入れたときだけ（titleTouched）——「9/15 資料」を開いて保存しただけで日付が動かないように。
       readBare … 「いつ」だけの題（bare）を移したときの字。題に字が残るので、同じ字は二度読まない（手で直した日が戻るため）。 */
    titleEl.addEventListener("input", () => { titleTouched = true; });

    /* ---- 一行に並べたものを、分けて入れる（docs/roadmap.md の R1） ----

       やることは**改行だけ**で分ける（「銀行、郵便局に寄る」は一件）。
       改行が入るのは貼りつけたときだけ。分けるのは新しく足す紙だけで、
       行ごとに「いつ」を読む（when-parse）。
       手順を書いた紙は分けない（手順がどの行のものか分からない）。 */
    function splitLines() {
      if (editing || !KN.splitItems) return null;
      if (subs.some((s) => String(s.title || "").trim())) return null;
      const lines = KN.splitItems.todo(titleEl.value);
      return lines.length >= 2 ? lines : null;
    }
    /* **function で書くこと。** whenPeek は組み立ての途中（paintRows →
       paintHeroFacts）から読まれるので、const だと TDZ で落ちます。 */
    function hasBreak() { return /[\r\n]/.test(titleEl.value.trim()); }
    /* 分けないときの一件の題。改行は「、」にして一行へ。 */
    function flatTitle(v) {
      return String(v).trim().split(/\s*(?:\r?\n|\r)+\s*/).filter(Boolean).join("、");
    }

    /* ボタンが先に言います（「3件に分けて追加」）。 */
    function paintSplit() {
      KN.ui.fit(titleEl);
      if (editing) return;
      const lines = splitLines();
      const label = lines ? `${lines.length}件に分けて追加` : "追加";
      if (foot.textContent.trim() !== label) foot.textContent = label;
    }
    titleEl.addEventListener("input", paintSplit);
    subHost.addEventListener("input", paintSplit);
    /* 直しに来た紙では、貼りつけた改行は空きにします。 */
    titleEl.addEventListener("paste", (e) => {
      if (!editing) return;
      const txt = e.clipboardData && e.clipboardData.getData("text");
      if (!txt || !/[\r\n]/.test(txt)) return;
      e.preventDefault();
      const a = titleEl.selectionStart ?? titleEl.value.length;
      const b = titleEl.selectionEnd ?? a;
      titleEl.setRangeText(txt.trim().replace(/\s*(?:\r?\n|\r)+\s*/g, " "), a, b, "end");
      titleEl.dispatchEvent(new Event("input", { bubbles: true }));
    });

    function whenPeek() {
      const W = KN.whenParse;
      if (!W || !titleTouched || hasBreak()) return null;
      const res = W.parse(titleEl.value);
      return W.found(res) && !(res.bare && readBare === titleEl.value) ? res : null;
    }

    /* 題を差し替えます。**中身（textContent）にも書く**こと——運んでいる
       あいだの控え（cloneNode）が打つ前の字を出さないように（textarea の既定の字は中身）。 */
    function setTitle(v) {
      titleEl.value = v;
      titleSet();
    }
    function titleSet() {
      const v = titleEl.value;
      titleEl.textContent = v;
      foot.disabled = !v.trim();
      paintSplit();
      if (!iconKey) paintIcon();
    }

    /* 予定｜やること・仕事｜くらし の札（docs/todo-items.md「仕事の予定とやること」）。 */
    function paintPlan() {
      body.querySelectorAll(".js-kind .seg-btn").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === kind)));
      body.querySelector(".js-side").setAttribute("aria-pressed", String(side === "work"));
      paintRows();
    }
    /** しまう欄。既定（やること・くらし・毎週）は null で渡し、planField に落とさせる。 */
    function planPick(rep, weeks, k) {
      const w = weeks === undefined ? repeatWeeks : weeks;
      return { kind: (k || kind) === "event" ? "event" : null, endDay: (k || kind) === "event" ? endDay : null, side: side === "work" ? "work" : null,
        repeatWeeks: rep === "weekly" && w > 1 ? w : null };
    }
    body.querySelector(".js-kind").addEventListener("click", (e) => {
      const b = e.target.closest(".seg-btn");
      if (!b) return;
      kind = b.dataset.v; kindHand = true; paintPlan(); haptic();
    });
    body.querySelector(".js-side").addEventListener("click", () => {
      side = side === "work" ? "life" : "work"; sideHand = true; paintPlan(); haptic();
    });
    paintPlan();

    /** 日付・時刻まわりの欄と札を、まとめて描き直します。 */
    function repaintWhen() {
      paintPart();
      paintMins();
      paintRepeat();
      paintRepeatDetail();   // 中で paintRows も通ります
      paintHint();
      /* 期限（deadline）は due とは別欄です（CLAUDE.md「長期タスクと、
         期限」）。札の日付も打ち替えた値で塗り直します。 */
      limitAsked = limitAsked || !!deadline;
      paintLimit();
    }

    function whenApply(opts) {
      const W = KN.whenParse;
      if (!W || !titleTouched || hasBreak()) return;
      const res = W.parse(titleEl.value);
      if (!W.found(res) || (res.bare && ((opts && opts.live) || readBare === titleEl.value))) return;
      if (res.bare) readBare = res.title;
      const back = { title: titleEl.value, due, endDay, time, minutes, part, deadline,
        repeat, repeatDays: repeatDays.slice(), repeatNth, repeatEvery, repeatWeeks, kind };
      setTitle(res.title);
      if (res.due) { moveDue(res.due); endDay = res.endDay || endDay; }
      if (res.time) time = res.time;
      if (res.minutes) { minutes = res.minutes; minsPicked = true; }
      if (res.deadline) deadline = res.deadline;
      if (res.repeat) {
        repeat = res.repeat;
        repeatDays = res.repeatDays || [];
        repeatNth = res.repeatNth || null;
        if (res.repeatEvery) repeatEvery = res.repeatEvery;
        repeatWeeks = res.repeatWeeks || 1;
        /* 毎朝・毎晩は記録の上では「毎日＋日の端」です。くり返しを言い直された
           のだから、古い端は外します。 */
        if (isBookend(part)) part = null;
      }
      /* 時刻だけを言われたら、その日は**いま出している日**。日付が無いまま
         時刻を持たせると、保存のところで時刻ごと落ちます
         （`const at = fixed ? time : null`）。 */
      if (time && !due) due = (oneDay() ? shownDay() : todayKey()) || todayKey();
      if (res.endDay || (!kindHand && res.time)) kind = "event";
      repaintWhen();
      paintPlan();
      /* 保存のときは黙って移します——すぐ後ろに「◯◯を9/14 15:00までに」が
         続くので、同じことを二枚のトーストで言うことになります。 */
      if (opts && opts.quiet) return;
      haptic(10);
      KN.ui.toast(`${W.describe(res, { due, time, minutes, deadline })}に変更しました`, {
        action: {
          label: "元に戻す",
          onClick: () => {
            setTitle(back.title);
            due = back.due; endDay = back.endDay; time = back.time; minutes = back.minutes; part = back.part;
            deadline = back.deadline;
            repeat = back.repeat; repeatDays = back.repeatDays; repeatNth = back.repeatNth;
            repeatEvery = back.repeatEvery; repeatWeeks = back.repeatWeeks; kind = back.kind;
            repaintWhen();
            paintPlan();
          },
        },
      });
    }

    titleEl.addEventListener("input", paintHeroFacts);
    /* 行き先の札。新しく足す紙で、打った字が買うものらしいときだけ
       （「牛乳」「電池を買う」）。押せば買うものへ入り、紙は閉じる。 */
    if (!editing && KN.capture) {
      const paintDest = KN.capture.bindChip(hero.querySelector(".js-dest"), {
        from: "todo",
        text: () => titleEl.value,
        go: (g) => {
          const got = KN.capture.toList(g.title);
          handle.close();
          if (!got) return;
          haptic(12);
          if (!got.item) { KN.ui.toast(`「${got.product.name}」はすでに買うものにあります`); return; }
          KN.ui.toast(`「${got.product.name}」を買うものに追加しました`, {
            action: { label: "元に戻す", onClick: got.undo },
          });
        },
      });
      titleEl.addEventListener("input", paintDest);
    }
    /* ノートから置いた活動（3.0 の A2）は「ノート『…』」。押せばノートが開き、閉じればこの画面へ戻る。
       ノートが消えていれば出さない。 */
    const srcNote = editing && t.act && KN.activity ? KN.activity.noteOf(t.act.note) : null;
    if (srcNote) {
      const chip = hero.querySelector(".js-act-note");
      chip.hidden = false;
      chip.textContent = `ノート『${srcNote.title}』`;
      chip.addEventListener("click", () => {
        handle.close();
        setTimeout(() => KN.activity.openNote(srcNote.id), 40);
      });
    }
    /* AI とほどく（3.0 の C1）。当てはまる用事だけ、頭に札を一つ（割り込まない）。×で二度と出さない。 */
    if (editing && KN.unfold && KN.unfold.suggest(t)) {
      const hint = node(html`
        <div class="unf-hint js-unfold-hint">
          <button type="button" class="dest-chip js-unfold-go">AI に手順を考えてもらう</button>
          <button type="button" class="unf-hint-x js-unfold-hush" aria-label="表示しない">${icon("close")}</button>
        </div>`);
      body.prepend(hint);   // 中身の一行め（頭に置くと、送った行が線の無い所で切れた）
      hint.querySelector(".js-unfold-go").addEventListener("click", () => {
        handle.tryClose();
        setTimeout(() => { if (store.getTodo(todoId)) KN.unfold.open(todoId); }, 120);
      });
      hint.querySelector(".js-unfold-hush").addEventListener("click", () => {
        KN.unfold.hush(todoId);
        hint.remove();
        haptic(10);
      });
    }
    /* 打っている途中でも移す。読めた語のあとに空きを打ったら（「病院 10:00 」「10:00 病」）すぐ、
       そうでなければ打つ手が止まったら
       （「10時」まで打って「半」を足す人の字が先に動かないように）。
       変換中は触らない（値を差し替えると変換が切れる）。
       待つ長さはお尻で：言い切った時刻（10:00・10時半・30分）は 0.25 秒、「10時」は 0.45 秒、
       ほかは 0.7 秒。 */
    const liveWait = (v) => /[0-9０-９]{1,2}[:：][0-9０-９]{2}$|時半$|[0-9０-９]分$|正午$/.test(v) ? 250
      : /[0-9０-９]時$/.test(v) ? 450 : 700;
    let liveTimer = 0;
    const liveApply = () => {
      clearTimeout(liveTimer);
      if (composing || titleEl.selectionStart !== titleEl.value.length) return;
      whenApply({ live: true });
    };
    let composing = false;
    titleEl.addEventListener("compositionstart", () => { composing = true; clearTimeout(liveTimer); });
    titleEl.addEventListener("compositionend", () => { composing = false; liveTimer = setTimeout(liveApply, liveWait(titleEl.value)); });
    titleEl.addEventListener("input", (ev) => {
      clearTimeout(liveTimer);
      if (composing || ev.isComposing) return;
      const v = titleEl.value, n = v.length;
      const sp = (c) => c === " " || c === "\u3000";
      if (ev.inputType === "insertText" && n && (sp(v[n - 1]) || (n > 1 && sp(v[n - 2])))) { liveApply(); return; }
      liveTimer = setTimeout(liveApply, liveWait(v));
    });
    titleEl.addEventListener("change", () => whenApply());

    /* 前に書いた題（store.todoTitles）。新しく足す紙だけ。打つ前はくり返し書くもの、
       打ちかけなら全部から——変換前の平仮名でも引く（KN.yomi）。押すと題がその言葉に
       なり、絵・長さ・予定｜やること・仕事｜くらし・手順も前のものを借りる（自分で決めていなければ）。
       借りた手順は紙の手順の欄に並ぶので、×で外せる。別の題へ選び直したら、触っていない借りた手順は入れ替わる。 */
    if (!editing) {
      let lent = "";
      const subsKey = () => subs.map((x) => x.title).join("\n");
      const candsEl = node(html`<div class="todo-cands js-cands" role="group" aria-label="入力候補" hidden></div>`);
      handle.el.append(candsEl);   // 鍵盤のすぐ上（css）。題の下に置くと、打つたびに下の行が跳んだ
      const past = store.todoTitles();
      const paintCands = () => {
        const v = titleEl.value;
        const res = v.trim() && KN.whenParse ? KN.whenParse.parse(v) : {};
        const q = (res.title != null ? res.title : v).trim();
        const fq = KN.util.foldKana(q);
        const hits = q
          ? past.map((e) => ({ e, h: KN.yomi.hit(e.title, q) }))
            .filter((x) => x.h >= 0 && KN.util.foldKana(x.e.title) !== fq)
            .sort((a, b) => a.h - b.h).map((x) => x.e)
          : past.filter((e) => e.often);
        /* 「病院 明日10時」の「明」まで打ったあいだだけ当たらない。すぐ引くと帯が瞬くので、一拍は残す。 */
        clearTimeout(candsEl.__t);
        if (!hits.length && q && !candsEl.hidden) { candsEl.__t = setTimeout(() => { candsEl.hidden = true; }, 500); return; }
        candsEl.textContent = "";
        hits.slice(0, 12).forEach((e) => {
          const b = node(html`<button type="button" class="chip">${e.title}</button>`);
          /* 押しても欄から focus を外さない（キーボードが一度閉じて開くので）。 */
          b.addEventListener("pointerdown", (ev) => ev.preventDefault());
          b.addEventListener("mousedown", (ev) => ev.preventDefault());
          b.addEventListener("click", () => {
            haptic(10);
            /* 変換中に押されても打てなくならないよう、KN.util.putText で（打ちかけの言葉だけ替える。後始末は置いたあと）。 */
            KN.util.putText(titleEl, e.title, (cur) => {
              const at = q ? cur.lastIndexOf(q) : -1;
              return at >= 0 ? [at, at + q.length] : [0, cur.length];
            }, () => {
              titleSet();
              titleTouched = true;
              if (!iconKey && e.icon) { iconKey = e.icon; paintIcon(); }
              if (!minsPicked && e.minutes) { minutes = e.minutes; minsPicked = true; repaintWhen(); }
              if (!kindHand && e.kind) kind = e.kind;
              if (!sideHand && e.side) side = e.side;
              if (socShow && !socHand) { soc = e.social || null; paintSoc(); }
              paintPlan();
              if (e.subs.length && subsKey() === lent) {
                subs = e.subs.map((x, i) => ({ id: "s" + Date.now() + i, title: x, done: false }));
                lent = subsKey();
                paintSubs();
              }
              titleEl.dispatchEvent(new Event("input"));
            });
          });
          candsEl.append(b);
        });
        candsEl.hidden = !candsEl.childElementCount;
        candsEl.scrollLeft = 0;
      };
      titleEl.addEventListener("input", paintCands);
      paintCands();
    }
    titleEl.addEventListener("keydown", (ev) => {
      if (!KN.util.isEnter(ev)) return;
      ev.preventDefault();
      whenApply();
      titleEl.blur();
    });

    foot.addEventListener("click", () => {
      /* 打ちっぱなしで押されたぶんも、ここで読みます（欄から離れる前に
         押されたら、change はまだ来ていません）。 */
      whenApply({ quiet: true });
      if (hop) setDue(hop);
      const memo = body.pick(".js-memo").value;
      const lines = hop ? null : splitLines();
      /* 受け箱へ置く端末（settings.inboxPost）は、足すものを用事にせず受け箱へ一件ずつ（取り込む側が weekAdd で読む）。 */
      if (!editing && store.get().settings.inboxPost === true && KN.dropbox) {
        const texts = lines || [flatTitle(titleEl.value)].filter(Boolean);
        if (!texts.length) return;
        handle.close();
        Promise.all(texts.map((x) => KN.dropbox.inboxPut(x))).then(
          () => KN.ui.toast(texts.length > 1 ? `${texts.length}件を iPhone に送信しました` : `「${texts[0]}」を iPhone に送信しました`),
          () => KN.ui.toast("iPhone に送信できませんでした"));
        return;
      }
      if (lines) { addMany(lines, memo); return; }
      const title = flatTitle(titleEl.value);
      if (!title) return;
      /* 「毎週 火・金」 with a Monday on it is a rule and a date that disagree.
         The rule is the one that was just chosen on purpose, so the date moves
         to the first day the rule actually falls on. */
      const rule = { repeat, repeatDays, repeatNth };
      const fixed = due ? store.snapToRule(rule, due) : due;
      const at = fixed ? time : null;
      const when = fixed ? KN.whenParse.days(fixed, kind === "event" && endDay) + (at ? ` ${at}` : "") : "";
      /* 毎朝・毎晩は、時刻を書いても**残す**。毎朝・毎晩は「その日のどこに並ぶか」、
         時刻は「いつ報せるか」——別の問い
         （paintPart も store の todoPart もそう読む）。
         `fixed && !at ? part : null` のように捨てると、直した札が保存の瞬間に外れる。 */
      if (editing) {
        const patch = { title, due: fixed, deadline,
          part: fixed ? part : null, time: at,
          repeat, repeatDays, repeatNth, repeatEvery, memo, flagged, minutes,
          lead: at ? lead : null, icon: iconKey, ...planPick(repeat), ...(soc !== socAtOpen ? { social: soc } : {}) };
        const cur = store.getTodo(todoId);
        const finish = (scope, onDay) => {
          /* 手順は別に置きます。updateTodo は書いてよい欄を選ぶので、
             知らない欄を混ぜると黙って落ちます。 */
          const p2 = scope === "this" && fixed === cur.due ? { ...patch, due: onDay } : patch;
          const undo = store.editRepeating(todoId, p2, subs, scope, onDay);
          KN.ui.toast(hop ? `「${title}」を${hop === todayKey() ? "今日" : "明日"}に変更しました` : fixed !== due ? `${when}に変更しました` : "保存しました",
            scope === "future" && !hop ? undefined : { action: { label: "元に戻す", onClick: undo } });
          haptic(12);
          handle.close();
        };
        if (cur && cur.repeat && !cur.trace && cur.due) {
          /* くり返しは、どこまで効かせるかを訊く（この回だけ／以後すべて／これまでも含めて）。 */
          const onDay = store.fallsOn(cur, subDay) ? subDay : cur.due;
          KN.ui.actionSheet([
            { label: "この回のみ", sub: formatDay(onDay), onPick: () => finish("this", onDay) },
            { label: "この回以降すべて", onPick: () => finish("future", onDay) },
            { label: "すべて（過去の分も含む）", onPick: () => finish("all", onDay) },
          ], "変更する範囲");
          return;
        }
        finish("future", null);
        return;
      } else {
        const rec = store.addTodo({ title, due: fixed, deadline, part: fixed ? part : null, time: at,
          repeat, repeatDays, repeatNth, repeatEvery, memo, flagged, minutes: newMins(repeat),
          lead: at ? lead : null, subs, icon: iconKey, ...planPick(repeat), social: soc });
        const also = (rec && opts && opts.also) || null, undoDone = doneNow(rec);   // also … social のメモから移したとき（元のメモを外す・戻す）
        if (also) also.save();
        if (undoDone) KN.ui.toast(`「${title}」を完了しました ${tlClock(doneAt)}`, { action: { label: "元に戻す", onClick: () => { undoDone(); if (also) also.undo(); } } });
        /* 「までに」は締切の言い方で、10時の予定や「明日やる」に合わなかった（点検28）。日と時刻は「に」で。 */
        else KN.ui.toast(fixed
          ? `「${title}」を${when}に追加しました`
          : `「${title}」を追加しました`,
          rec ? { action: { label: "元に戻す", onClick: () => { store.removeTodo(rec.id); if (also) also.undo(); } } } : undefined);
      }
      haptic(12);
      handle.close();
    });

    /* 分けて入れる。紙で決めたこと（日・時刻・長さ・くり返し・期限・
       メモ・旗）は、どの行にも同じく。そのうえで行ごとに「いつ」を読み、
       読めた欄だけ差し替えます（whenApply と同じ移し方）。絵は行ごとに
       おまかせ——一つの絵を三件に配る理由はないので。 */
    function addMany(lines, memo) {
      const W = KN.whenParse;
      const made = [];
      lines.forEach((line) => {
        let v = { title: line, due, time, minutes: minsPicked ? minutes : null, part, deadline, repeat, repeatDays, repeatNth, repeatEvery, repeatWeeks, kind };
        const res = W ? W.parse(line) : null;
        if (res && W.found(res)) {
          v.title = res.title;
          if (res.due) { v.due = res.due; v.endDay = res.endDay; }
          if (res.time) v.time = res.time;
          if (res.minutes) v.minutes = res.minutes;
          if (res.deadline) v.deadline = res.deadline;
          if (res.repeat) {
            v.repeat = res.repeat;
            v.repeatDays = res.repeatDays || [];
            v.repeatNth = res.repeatNth || null;
            if (res.repeatEvery) v.repeatEvery = res.repeatEvery;
            v.repeatWeeks = res.repeatWeeks || 1;
            if (isBookend(v.part)) v.part = null;
          }
          if (v.time && !v.due) v.due = (oneDay() ? shownDay() : todayKey()) || todayKey();
          if (v.endDay || (!kindHand && res.time)) v.kind = "event";
        }
        const fx = v.due ? store.snapToRule(v, v.due) : v.due;
        const rec = store.addTodo({ title: v.title, due: fx, deadline: v.deadline,
          part: fx ? v.part : null, time: fx ? v.time : null,
          repeat: v.repeat, repeatDays: v.repeatDays, repeatNth: v.repeatNth,
          repeatEvery: v.repeatEvery, memo, flagged, minutes: v.minutes || (v.repeat ? null : KN.plan.NEW_MINUTES), social: soc && socAuto ? KN.socialTodo.whoIn(line) || {} : soc,
          ...planPick(v.repeat, v.repeatWeeks, v.kind), ...(v.endDay ? { endDay: v.endDay } : {}) });
        if (rec) { doneNow(rec); made.push(rec.id); }
      });
      haptic(12);
      handle.close();
      if (!made.length) return;
      if (opts && opts.also) opts.also.save();
      KN.ui.toast(`${made.length}件に分けて追加しました`, {
        action: {
          label: "1つにまとめる",
          /* 分けて足した行を片づけ、打ったとおりの一件に（行は「、」でつなぐ）。
             行ごとに読んだ「いつ」は使わず、紙で決めたことだけで入れ直します。 */
          onClick: () => {
            made.forEach((id) => store.removeTodo(id));
            const title = lines.join("、");
            const fixed = due ? store.snapToRule({ repeat, repeatDays, repeatNth }, due) : due;
            doneNow(store.addTodo({ title, due: fixed, deadline, part: fixed ? part : null,
              time: fixed ? time : null, repeat, repeatDays, repeatNth, repeatEvery,
              memo, flagged, minutes: newMins(repeat), icon: iconKey, ...planPick(repeat), social: soc }));
            KN.ui.toast(`「${title}」を1つにまとめました`);
          },
        },
      });
    }

    /* 削除は ⋯ の中へ移りました（上の heroMenu）。紙のいちばん下に置くと、
       毎回そこを通ることになります——たまに、一度だけ使うものなので。 */
  }

  /* ---------------- when, as a set of shelves ----------------
     下へ並べた暦（今日・明日…一週・週・月・いつか）。空でも細い線で出す（置く先が見えないと運べない）。
     色は近い＝赤 → 遠い＝青、日なし＝灰。 */

  /* 今日の色を、いまの基調色に合わせます（`--c-primary-fill`）。時間割の
     丸と背骨がこの色で塗られるので、ここが基調とずれていると、今日の
     画面だけ別のアプリの色になります。基調を切り替えたときも、ここが
     追随するので固定のコーラルにはしません。二日目から先はこれまで
     どおり、締切までの遠さを言う坂です。 */
  const DAY_COLORS = ["var(--c-primary-fill)", "#e08a3a", "#cfa93c", "#8bb34a", "#6aae55", "#5aa55a", "#4fa17a", "#49a0a0"];
  const WEEK_COLOR = "#4a8fd9";
  const MONTH_COLOR = "#6a7fd0";
  const NONE_COLOR = "#9aa4a0";

  /* Built fresh on every render, because every one of them is 「how far from
     today」 and today moves. */
  function buildGroups() {
    const today = todayKey();
    const U = KN.util;
    const out = [];

    /* 日の過ぎたまだのやること。書き換えずに元の日のまま居る（決めごと1）。赤くしない。 */
    out.push({ id: "late", label: "前日までのやること", color: NONE_COLOR, late: true, drop: null });

    /* 今日は一枚。毎朝と毎晩は、かつてそれぞれ見出しを持っていましたが、
       やめました——ほかの日はどれも見出しが一つで、今日だけ三つあるのは、
       同じ「一日」を別の作りで描いていることになります。毎朝と毎晩は
       いまも日の両端に並びますが、それは並び順が言うことで、見出しが
       言うことではありません（行の左に「毎朝」と出ます）。 */
    out.push({ id: "today", label: "今日", color: DAY_COLORS[0], today: true, day: today,
      drop: () => ({ due: today, part: null }) });

    // The coming week, a day at a time.
    for (let i = 1; i <= 7; i++) {
      const day = U.shiftDay(today, i);
      const d = U.dayDate(day);
      /* どの日も、まず日付。「明日」だけが日付を持たないと、下に並ぶ
         「8月20日 木」と読み方が変わってしまいます。呼び名はそのうしろに
         添えるもの。 */
      const date = `${d.getMonth() + 1}月${d.getDate()}日 ${U.WEEKDAYS[d.getDay()]}`;
      const label = i === 1 ? `${date} 明日` : i === 2 ? `${date} 明後日` : date;
      out.push({ id: "d" + i, label, color: DAY_COLORS[Math.min(i, DAY_COLORS.length - 1)],
        day, drop: () => ({ due: day }) });
    }

    /* Then whole weeks. 「8月 第3週」 is how a week gets referred to out loud,
       and it is close enough to aim at without being a date you have to decide
       on yet — dropping into one lands on its first day that has not gone. */
    for (let w = 0; w < 3; w++) {
      const from = U.shiftDay(today, 8 + w * 7);
      const to = U.shiftDay(from, 6);
      const d = U.dayDate(from);
      const nth = Math.floor((d.getDate() - 1) / 7) + 1;
      out.push({
        id: "w" + w, label: `${d.getMonth() + 1}月 第${nth}週`, color: WEEK_COLOR,
        from, to, drop: () => ({ due: from }),
      });
    }

    // And then whole months, from the one after the last week shown.
    const afterWeeks = U.shiftDay(today, 8 + 2 * 7 + 7);
    const aw = U.dayDate(afterWeeks);
    for (let m = 0; m < 3; m++) {
      const first = new Date(aw.getFullYear(), aw.getMonth() + m, 1);
      const year = first.getFullYear(), month = first.getMonth();
      const start = m === 0 ? afterWeeks : U.dayKey(first);
      out.push({
        id: `m${year}-${month}`, label: `${month + 1}月`, color: MONTH_COLOR,
        year, month, from: start, drop: () => ({ due: start }),
      });
    }

    const lastMonth = out[out.length - 1];
    out.push({
      id: "far", label: "それ以降", color: MONTH_COLOR, far: true, onlyWhenFull: true,
      drop: () => ({ due: U.dayKey(new Date(lastMonth.year, lastMonth.month + 1, 1)) }),
    });

    out.push({ id: "none", label: "いつか", color: NONE_COLOR, none: true,
      drop: () => ({ due: null }) });

    return out;
  }

  /** Which shelf a todo sits on. */
  function groupIdOf(t, groups) {
    if (!t.due) return "none";
    const n = daysUntil(t.due);
    // 過ぎた予定は、七日のあいだ「前日まで」に残る（完了は丸で）。それより前は、どの棚にも置かない。
    // 買い物の一件は、その日のもの（一日に一つ）。過ぎたら過ぎるだけ。
    if (n < 0 && t.shop) return "past";
    if (n < 0 && t.kind === "event") return lingers(t, KN.util.todayKey()) ? "late" : "past";
    if (n < 0) return "late";
    // 今日はひと棚。毎朝も毎晩もここに入り、並び順だけが日の両端に置きます。
    if (n === 0) return "today";
    if (n <= 7) return "d" + n;
    const week = groups.find((g) => g.from && g.to && t.due >= g.from && t.due <= g.to);
    if (week) return week.id;
    const d = KN.util.dayDate(t.due);
    const month = groups.find((g) => g.year === d.getFullYear() && g.month === d.getMonth());
    if (month) return month.id;
    return "far";
  }

  /* The painted edge says when this is due. Once it is done or put away there
     is no 「when」 left to say, and a red edge on a finished row goes on
     shouting 今日 at something nobody has to do — so the archive drops to the
     same neutral grey the undated rows wear. */
  const colorOf = (t, groups) => {
    if (t.done || t.archived) return NONE_COLOR;
    /* A repeating todo wears the same grey. The ramp answers 「あとどれくらい
       で締切か」, and 「ゴミ出し」 has no such answer — it comes round again on
       Friday whatever happens today. Painting it red among the things that
       really do have to happen today makes the red mean less. Its own mark is
       the ↻ in the circle. */
    if (t.repeat) return NONE_COLOR;
    const g = groups.find((x) => x.id === groupIdOf(t, groups));
    return (g && g.color) || NONE_COLOR;
  };

  /* やることの絵。**「こと」の辞書（icons-todo.js）を先に**、当たらなければ
     買うものの辞書（product-icons.js）を引きます（買うものの辞書だけでは用事の半分が外れた）。

     順番が大事です。「洗濯する」は洗濯機であってほしいが、「洗濯洗剤」は
     ボトルであってほしい。同じ辞書を同じ順で引くと、どちらか一方しか
     立ちません。やること側は こと を先に、買うもの側は 品物 を先に。

     選べるようにはしていません。買うものは「同じ品を何度も」なので手で
     直す値打ちがありますが、やることは一度きりの文が多く、いちいち絵を
     選ばせるのは手間のほうが大きい。名前から引くだけにしてあります。

     当たらないときは、期限の色の丸に落とします。絵の無い行だけ左端が
     空くと列が崩れるので、何かは必ず置く。丸は「まだ絵が無い」の目印で
     あって、失敗の表示ではありません。 */
  /** 買うものの絵を、やること用に。**食材はシルエットに差し替えます**
   *  （`icons-food.js`、269品目→71型）。時間割の丸薬には「こと」の
   *  シルエットが並ぶので、「牛乳を買う」だけ色つきの絵が出ると一族が
   *  割れます。買うものタブ側は色つきのままです。 */
  function productArt(key) {
    return (key && (KN.iconsGoods.byKey(key) || KN.iconsFood.byKey(key)
      || KN.productIcons.byKey(key))) || "";
  }

  /* ---------------- 引いた答えは、覚えておく ----------------

     辞書を引くのは安くない。行は組み直しのたびに作り直すので、**同じ題を何度も引く**。

     辞書は動きません。だから（どちらの引きかたか・保存済みの絵の名前・題）
     が同じなら、答えも必ず同じです。

     **`iconOverrides` が動くなら、ここを捨てること。** いまは書く側に
     呼び出し元がありません（CLAUDE.md「自分だけの言い換えと、絵の報告」）。 */
  const artCache = new Map();
  function cachedArt(kind, key, title, resolve) {
    const ck = kind + "\u0001" + (key || "") + "\u0001" + (title || "");
    let v = artCache.get(ck);
    if (v === undefined) { v = resolve() || ""; artCache.set(ck, v); }
    return v;
  }

  /** 題から推した絵（こと → 品物 → あとで聞く言葉。順は icons-todo.js の findKey）。 */
  function guessArt(title) {
    const key = KN.iconsTodo.findKey(title || "");
    return KN.iconsTodo.byKey(key) || productArt(key);
  }

  /** 自分で選んだ絵（あれば）、無ければ題から推した絵。無ければ丸だけ。
   *  シート内の「いまの見え方」プレビューと、行そのものの両方が使います。 */
  function iconMarkHtml(titleText, key) {
    /* 保存済みの絵の名前は、どちらの辞書のものかを持っていない。両方に聞いて、答えたほうを使う。 */
    const svg = cachedArt("mark", key, titleText, () =>
      (key && (KN.iconsTodo.byKey(key) || productArt(key)))
      || guessArt(titleText));
    return svg
      ? html`<span class="todo-mark">${KN.util.raw(svg)}</span>`
      : html`<span class="todo-mark is-plain"><i class="todo-dot"></i></span>`;
  }

  function todoMark(t) {
    return iconMarkHtml(t.title, t.icon);
  }

  /* ---------------- 行の絵 ----------------

     `<svg>` ではなく**マスク**で置く——色は行の字の色一つ（過ぎた・済んだ行は灰、紙の頭と運ぶ札の中では白抜き）。
     品物の絵のシルエットもここへ通す。通さないと、品物の絵で当たった行（燃えるゴミ）だけ色が違う。
     `<svg>` に落ちるのは、シルエットの無いキーで `productArt` が色つきを返すときだけ。 */
  const maskCache = new Map();
  function maskUrl(svg) {
    let u = maskCache.get(svg);
    if (u) return u;
    const s = svg
      .replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')
      .replace('fill="currentColor"', 'fill="#000"');
    u = "url('data:image/svg+xml," + encodeURIComponent(s) + "')";
    maskCache.set(svg, u);
    return u;
  }

  /** 単色シルエットの絵（無ければ ""）。 */
  function silOf(t) {
    const key = t.icon;
    /* 引きかたが `iconMarkHtml` と違う（色つきへ落ちる前に、シルエットだけを
       三つ聞く）ので、覚えも別の棚に置きます。 */
    return cachedArt("sil", key, t.title, () =>
      (key && (KN.iconsTodo.byKey(key) || KN.iconsGoods.byKey(key)
        || KN.iconsFood.byKey(key)))
      || guessArt(t.title));
  }

  /** 表の行の左の列に置く絵。シルエットならマスクで、色つきの絵ならそのまま。 */
  function tlMark(t) {
    const sil = silOf(t);
    if (!sil) return todoMark(t);
    return html`<span class="todo-mark is-split"
                      style="--icon:${KN.util.raw(maskUrl(sil))}"></span>`;
  }

  /* ---------------- やることの絵を選ぶ ----------------

     買うものの商品アイコンと、同じ絵の一覧・同じ選び方です（KN.productIcons）。
     ここではまだ何も保存しません——選んだ鍵をシートに持たせておいて、
     「追加」「保存」を押したときに他の欄と一緒に書き込みます。書きかけの
     ままシートを閉じても、その場では何も変わっていないように。 */
  function openTodoIconPicker(current, titleText, onChoose) {
    /* 紙の作りは買うものと一つ（KN.ui.iconPicker）。ここでの自動の推測は、行の絵と同じ引き方（guessArt）です。 */
    const guess = (text) => KN.iconsTodo.findKey(text || "");
    /* 一覧に出す品物の絵も、行と同じもの（食材はシルエット）に差し替えます
       ——選ぶ紙と行で違う絵が出ると、選んだものが出ていないように見えます。 */
    const art = (it) => ({ ...it, svg: productArt(it.key) || it.svg });
    return KN.ui.iconPicker({
      screen: "todo",
      current: () => current || "",
      reportOf: () => ({ text: titleText || "", gotIcon: guess(titleText) }),
      guess,
      autoMark: () => iconMarkHtml(titleText, null),
      autoSub: "タイトルから自動で選びます",
      search: (query) => KN.iconsTodo.search(query).concat(KN.productIcons.search(query).map(art)),
      /* 「もしかして」は こと を先に。用事の題を書いているところなので。 */
      maybe: () => {
        const maybe = KN.iconsTodo.suggest(titleText, 4).concat(KN.productIcons.suggest(titleText, 4));
        if (!maybe.length) return [];
        const pool = KN.iconsTodo.list().concat(KN.productIcons.list().map(art));
        return pool.filter((x) => maybe.includes(x.key))
          .sort((a, b) => maybe.indexOf(a.key) - maybe.indexOf(b.key));
      },
      /* 二つに分けて出す（こと108・品物707。混ぜると こと が沈む）。こと は束ねず、
         品物だけ見出しで束ねる。

         **流し込みは「こと」も込みで一本。** 別の格子で流し込むと、
         見出しの流し込みがそれを降ろす（こと が CHUNK を
         超えた日に黙って壊れる）。だから「こと」は先頭の見出しとして同じ一本に乗せる。 */
      groups: () => [{ label: "やること", items: KN.iconsTodo.list() }].concat(
        KN.productIcons.groups().map((g) => ({ label: g.label, items: g.items.map(art) }))),
      onChoose: (key) => {
        KN.motion.fire("select");
        onChoose(key || null);
      },
    });
  }

  /* ---------------- rows ---------------- */

  function todoRow(t, groups, shelf) {
    const closed = t.done || t.archived;
    const when = closed ? store.todoClosedAt(t) : null;
    /* The shelf already says which day, and often which part of it, so the row
       does not repeat it. 「今日」 written on a row sitting under a heading that
       says 今日 is a word that has to be read to learn nothing. Kept where the
       shelf is vaguer than the row: a week, a month, the archive, a search. */
    const sameDay = !!(shelf && shelf.day && !closed);
    /* A time is never redundant with its shelf: 夜 says which third of the
       evening block this is in, 19:30 says when. So it is shown wherever it
       exists, and it takes the place the part label would have had. */
    const at = !closed && t.due ? t.time : null;

    /* The circle carries the ↻ for a repeating todo. It is the one control on
       the row whose meaning actually changes: pressing it does not finish the
       thing, it moves it on to Friday. Saying so on the button itself puts the
       mark where the consequence is, and the tick replaces it the moment it is
       pressed. */
    const checkMark = () => (t.repeat
      ? html`${icon("check")}<span class="check-repeat">${icon("repeat")}</span>`
      : icon("check"));

    /* Short enough to live under a 26px circle: the ↻ there already says 「くり
       返し」, so the words only have to say *which* — 火・金, 第2火, 毎日. And
       not at all when the shelf overhead is already saying it. */
    const every = (!closed && t.repeat && !(shelf && shelf.part && shelf.part === t.part))
      ? repeatShort(t) : "";

    /* Whatever is left goes beside the title, on the same line, so the row
       does not grow a second one: the day (where the shelf is vaguer than the
       row), 「しまった」, the memo, and the archive's stamp. */
    /* The day goes last, hard against the star. The line is right-aligned and
       clipped from the left when it will not fit, so whatever is first is what
       gets cut — and a half-eaten date reads as a different date (「8/26」
       clipped to 「6」 is a lie you cannot see). A clipped memo is only a
       shorter memo, so the memo takes the squeeze. */
    const meta = [];
    if (t.memo) meta.push(html`<span class="item-memo">${t.memo}</span>`);
    if (t.archived && !t.done) meta.push(html`<span class="todo-tag">アーカイブ済み</span>`);
    if (closed && when) meta.push(html`<span class="item-when">${KN.util.formatStamp(when)}</span>`);
    else if (t.due && !sameDay) {
      meta.push(html`<span class="item-when">${formatDay(t.due)}</span>`);
    }

    const wrap = node(html`
      <article class="item-wrap todo-wrap"
               data-todo-id="${t.id}" data-flip="${t.id}" style="--cat:${colorOf(t, groups)}"></article>
    `);
    KN.ui.rowMenu(wrap, () => rowMenuOf(t.id, wrap));

    const row = node(html`
      <div class="item todo ${closed ? "is-checked" : ""}">
        ${/* The circle, with its own two shelves. What a row says about *when*
              — 19:30 above, 毎週火・金 below — stacks around the button rather
              than under the title, so the title keeps the middle of the row to
              itself and the row stays one line tall. */""}
        <span class="todo-lead">
          ${at ? html`<span class="todo-at">${at}</span>` : ""}
          <button class="check ${t.repeat ? "is-repeat" : ""}" role="checkbox"
                  aria-checked="${String(!!t.done)}"
                  aria-label="${t.title} を完了にする">${checkMark()}</button>
          ${every ? html`<span class="todo-every">${every}</span>` : ""}
        </span>
        ${/* 一覧（棚）だけ：丸そのものを押すと、詳細の紙を経由せずアイコン
              選びへ直行します——買うものの一覧（screen-list.js の js-emoji）
              と同じ揃え。今日の升の絵（.tl-ico）は詳細の紙のまま。 */""}
        <button type="button" class="todo-mark-btn js-icon-pick" aria-label="${t.title} のアイコンを選択">
          ${todoMark(t)}
        </button>
        <button class="item-body">
          <span class="item-name">${t.title}</span>
          ${meta.length ? html`<span class="item-meta">${meta}</span>` : ""}
        </button>
        <button class="fav ${t.flagged ? "is-on" : ""}" aria-pressed="${String(!!t.flagged)}"
                aria-label="${t.title} にスターを付ける">${icon("star")}</button>
      </div>
    `);
    wrap.append(row);

    row.querySelector(".check").addEventListener("click", (e) => tick(t.id, e.currentTarget));
    holdSkip(row.querySelector(".check"), t.id);
    row.querySelector(".fav").addEventListener("click", () => {
      store.updateTodo(t.id, { flagged: !t.flagged });
      haptic(12);
    });
    row.querySelector(".item-body").addEventListener("click", () => openSheet(t.id, wrap));

    const iconBtn = row.querySelector(".js-icon-pick");
    if (iconBtn) iconBtn.addEventListener("click", () => {
      openTodoIconPicker(t.icon, t.title, (key) => {
        store.updateTodo(t.id, { icon: key });
      });
    });

    /* 行の横払い（右で今日に・左でアーカイブ）は置きません。紙の横払いは、どの画面でも「日を移る」
       です——一覧で見て
       いるときも同じ（下の wireShelfSwipe）。アーカイブは用事の紙の ⋯ に、
       今日にするのは今日の棚へ運ぶ・紙の日付で。 */
    return KN.keep.row(wrap, t);
  }

  /* いま動いている行。二度押しで二重に走らせないための札。landing は済ませた札の並び（landFrom）。 */
  const finishing = new Set();
  let landing = [];

  /* 丸の長押し（500ms）。確定したあとの同じ指の click は、描き直しで新しいボタンに届くので、key（用事か手順の id）で
     見張って弾く（heldNow。新しい pointerdown で消す）。fire が false を返したら、決めなかったことに。 */
  const HOLD_MS = 500;
  const holdAt = new Map();
  const heldNow = (key) => Date.now() - (holdAt.get(key) || 0) < 2000;
  function onHold(btn, key, fire) {
    let timer = 0;
    let x0 = 0, y0 = 0, pid = -1;
    const clear = () => { clearTimeout(timer); timer = 0; document.removeEventListener("pointermove", moved); };
    /* 指は押さえているあいだ必ず少し揺れる。touchmove で止めると実機では長押しが決まらない——許容（HOLD_SLOP）を超えたときだけ。 */
    const moved = (ev) => {
      if (ev.pointerId !== pid || !timer) return;
      if (Math.abs(ev.clientX - x0) > KN.gesture.HOLD_SLOP || Math.abs(ev.clientY - y0) > KN.gesture.HOLD_SLOP) clear();
    };
    btn.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      holdAt.delete(key);
      clear();
      x0 = e.clientX; y0 = e.clientY; pid = e.pointerId;
      document.addEventListener("pointermove", moved);
      timer = setTimeout(() => {
        clear();   // 決まったら揺れはもう見ない（丸が描き直しで消えると pointerup が届かず、document の見張りが残った）
        if (fire() !== false) holdAt.set(key, Date.now());
      }, HOLD_MS);
    });
    btn.addEventListener("pointerup", clear);
    btn.addEventListener("pointercancel", clear);
    btn.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") clear(); });
    btn.addEventListener("touchmove", (e) => {
      const q = e.touches[0] || e.changedTouches[0];
      if (q && (Math.abs(q.clientX - x0) > KN.gesture.HOLD_SLOP || Math.abs(q.clientY - y0) > KN.gesture.HOLD_SLOP)) clear();
    }, { passive: true });   // 指は丸の外へ少しはみ出しても続ける
  }

  /** 用事の丸の長押し＝「できなかった」（−）で終わらせる。 */
  const holdSkip = (btn, id) => onHold(btn, id, () => skipRow(id, btn));
  function skipRow(id, btn) {
    const t = store.getTodo(id);
    const row = btn && rowOfCheck(btn);
    if (!t || t.done || finishing.has(id) || (row && KN.app.heldTick(row))) return false;
    KN.motion.fire("warn", btn);
    const say = (res) => KN.ui.toast(`「${t.title}」${res.repeated ? `の次回は ${formatDay(res.due)} です` : "を「できなかった」にしました"}`, {
      actions: [{ label: "元に戻す", onClick: res.undo }], say: `「${t.title}」を「できなかった」にしました` });
    if (!row) { say(store.skipTodo(id)); return; }
    btn.querySelector("svg").outerHTML = KN.icons.svg("minus");
    finish(row, btn, () => store.skipTodo(id), { id, down: true }, say);
  }

  /** ✓の行：時間割の札・週の面の行・一覧の行。題に線を引く所（字を持つ箱）は、札なら中の .tl-item。 */
  const rowOfCheck = (btn) => btn.closest(".tl-row") || btn.closest(".wk-row, .item");
  const lineOf = (row) => row.querySelector(".tl-item") || row;

  function tick(id, checkEl, write) {
    if (finishing.has(id)) return;
    if (heldNow(id)) return;   // 長押しを決めた同じ指の click
    const row = checkEl && rowOfCheck(checkEl), held = row && KN.app.heldTick(row);
    if (held) { if (!held.twice) takeBack(held, checkEl); return; }
    const t = store.getTodo(id);

    /* 外すとき：表の行は線を引き戻してから、ほかの行はその場で。 */
    if (t.done) {
      const back = () => { finishing.delete(id); store.toggleTodo(id); };
      if (!row || !row.matches(".tl-row")) { haptic(12); back(); return; }
      finishing.add(id);
      checkEl.setAttribute("aria-checked", "false");
      KN.motion.fire("uncheck");
      KN.ui.strike(lineOf(row), true);
      const ico = row.querySelector(".tl-ico");
      if (ico) ico.classList.add("is-unpop");
      setTimeout(back, KN.motion.ms("--m-check"));
      return;
    }

    if (!row) { sayDone(t, store.toggleTodo(id), write); return; }

    /* 済ませるとき：丸がひと回りして、下の帯のチェックリストも跳ねる（片づいたことを、席が受け止める）。 */
    KN.motion.fire("check");
    KN.app.pokeTab("todo");
    KN.ui.burst(checkEl);
    const ico = row.querySelector(".tl-ico");
    if (ico) ico.classList.add("is-pop");
    row.classList.add(row.matches(".tl-row") ? "is-flash" : "is-glow");
    finish(row, checkEl, () => store.toggleTodo(id), { id }, (res) => sayDone(t, res));
  }

  /** 押した行をその場で済ませる（✓も、長押しの −も）：題に線が走り、行は残る。書くのは押した拍、しまうのは最後に押して
      から一拍おいて（app.js の holdTick）。くり返しも同じ（今日に記録が残り、元は次の日へ）。 */
  function finish(row, checkEl, write, more, say) {
    const item = lineOf(row), ms = KN.ui.strike(item);
    checkEl.setAttribute("aria-checked", "true");
    sheetSig = null;   // 行に手を入れたので、次は組み直す（取り消して元どおりでも）
    const h = KN.app.holdTick(row, write, { ms, away: putAway, ...more });
    h.say = setTimeout(() => {
      KN.ui.unstrike(item);
      row.classList.remove("is-flash", "is-glow");
      item.classList.add("is-checked");
      if (row.matches(".tl-row")) row.classList.add("is-done");
      say(h.res);
    }, ms);
  }

  /** 待っている行をもう一度押した：書き戻して、行はその場で元の姿へ。 */
  function takeBack(h, checkEl) {
    const item = lineOf(h.row), ico = h.row.querySelector(".tl-ico");
    clearTimeout(h.say);
    checkEl.setAttribute("aria-checked", "false");
    if (h.res.skipped) checkEl.querySelector("svg").outerHTML = KN.icons.svg("check");
    KN.motion.fire("uncheck");
    item.classList.remove("is-checked");
    h.row.classList.remove("is-flash", "is-glow", "is-done");
    if (ico) ico.classList.remove("is-pop");
    const ms = KN.ui.strike(item, true);
    setTimeout(() => KN.ui.unstrike(item), ms);
    KN.app.holdTick(h.row, h.res.undo, { ms, off: true });
  }

  /** 済ませた行をまとめてしまう。札は下の済ませたものの行へ定まり（landTo）、一覧の行は薄れて消えるか次の日へ滑る
      （くり返し。消えると「終わった」に見える）。 */
  function putAway(rows, paint) {
    rows = rows.filter((h) => !h.row.matches(".tl-sub"));   // 手順は、その場に残る
    const gone = rows.filter((h) => h.row.matches(".item"));
    gone.forEach((h) => {
      h.row.classList.add(h.res.repeated ? "is-sliding" : "is-finishing");
      h.row.parentElement.removeAttribute("data-flip");   // 去った行は、次の日の棚に新しく立つ（元の場所から滑らせない）
    });
    const done = () => {
      landing = rows.map(landFrom).filter(Boolean);
      paint();
      landing = [];
    };
    if (gone.length) setTimeout(done, gone.some((h) => h.res.repeated) ? 300 : 240); else done();
  }

  /** 「やった記録」を取り消します。記録を消して、繰り返しを今日へ戻します。 */
  function untrace(t) {
    const undo = store.undoTrace(t.id);
    if (!undo) return;
    KN.motion.fire("uncheck");
    KN.ui.toast(`「${t.title}」を未完了に戻しました`, {
      action: { label: "元に戻す", onClick: undo },
    });
  }

  /* 済ませたら、**押した時刻**を言って、その場で直せるようにします（押し忘れがよくあるので）。
     くり返しは次の日も言います。 */
  function sayDone(t, res, write) {
    const d = res.doneId && store.getTodo(res.doneId);
    const at = d ? doneClock(d.doneAt) : "";
    const msg = res.repeated
      ? `「${t.title}」の次回は ${formatDay(res.due)} です`
      : `「${t.title}」${at ? ` ${at}` : ""}`;
    const acts = [];
    if (at && !write) acts.push({ label: "時刻", onClick: (b) => editDoneAt(res.doneId, b) });
    acts.push({ label: "元に戻す", onClick: res.undo });
    if (write) acts.push({ label: "記録する", onClick: write });   // social の行から：何をしたかを残す紙へ
    /* 見える字は短いまま、読み上げには何をしたかを言う（B3）。 */
    const say = `「${t.title}」を完了しました${res.repeated ? `。次回は ${formatDay(res.due)} です` : at ? ` ${at}` : ""}`;
    KN.ui.toast(msg, { actions: acts, say });
  }

  /** 済ませた時刻を、押したところに出る車輪で直す（`KN.ui.popTime`——止めると行へ寄り、下に OK）。
      閉じたときに一度だけ書きます（回しているあいだ毎回書くと、そのたびに組み直しと保存が走るので）。 */
  function editDoneAt(id, anchor) {
    const t0 = store.getTodo(id);
    if (!t0 || !doneClock(t0.doneAt)) return;
    const was = new Date(t0.doneAt);
    const hm = (h, m) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    KN.ui.popTime(anchor, { value: hm(was.getHours(), was.getMinutes()), label: "完了時刻", cls: "done-at-pop",
      onPick: (v) => {
        const h = Number(v.slice(0, 2)), m = Number(v.slice(3, 5));
        const undo = store.setDoneTime(id, h, m);
        if (!undo) return;
        haptic();
        KN.ui.toast(`「${t0.title}」の完了時刻を ${h}:${String(m).padStart(2, "0")} に変更しました`, {
          action: { label: "元に戻す", onClick: undo },
        });
      } });
  }


  /* ---------------- render ---------------- */

  /* No count under the title. 「残り7件」 is a fact about the app rather than
     about the day, and the number that matters — what is wanted now — is
     already on the tab, on the icon, and beside every heading below. */
  function render() {
    /* 紙を横に払っているあいだは、組み直しません（day-swipe.js が上げ下げ
       します）。指の下で紙が組み直されると、掴んでいたものが別の絵に
       なります。 */
    if (swiping) { missed = true; return; }
    takeSharedDay();
    renderBody();
    /* かごの品数は紙の見分け（sheetDigest）の外なので、紙を組み直さずにここで塗る。 */
    const cart = root && root.querySelector(".wk-cart");
    if (cart) KN.screens.list.paintCart(cart);
    /* どの面か（幅の広い画面で、今日だけ道と時間割を左右に並べる。screens.css の「幅の広い画面」）。 */
    const f = oneDay() ? face : "";
    if (root && (root.dataset.face || "") !== f) { if (f) root.dataset.face = f; else delete root.dataset.face; }
    paintDayTitle();
    /* 暦は組み直しのたびに別の要素になるので、厚みも測り直す（掴み手がそのぶん下に貼りつく）。**一
       拍おいてから**——
       組み終わりに測るとレイアウトが強制される。そのあいだ掴み手は前の床のまま（床が変わるのは月と
       週の行き来だけ）。 */
    fitCalSoon();
  }

  /* 一拍あとに一度だけ測ります。組み直しはスイッチ一つでも走るので、
     まとめないと同じ測りが何度も積まれます。 */
  let calFit = 0;
  function fitCalSoon() {
    if (calFit) return;
    calFit = requestAnimationFrame(() => { calFit = 0; fitCalH(); });
  }

  let groups = [];

  /* ---------------- 日の紙の控え ----------------

     `renderBody` が置いた `.tl-sheet` と、そのときの見分け字。次の組み直しで
     同じ字が出たら、紙には指一本触れません。 */
  let sheetNode = null;
  let sheetSig = null;

  /** 紙に出ているものを、まるごと一本の字にする。

      **数えるものを選びません。** 選ぶと、いつか選び落とします——紙は
      用事の題・メモ・時刻・長さ・手順・期限・並び順まで描くうえ、
      組み立て（`KN.plan.buildDay`）は設定の一日の始まり／終わりと、
      **いま何時か**まで見ます（時刻を書いていないものが、いまから先に
      並ぶので）。だから用事ぜんぶと設定ぜんぶをそのまま字にします（組み直しに比べてごくわずか）。

      分まで入れるのは**今日を見ているときだけ**。過ぎた日・先の日の
      組み立ては「いま」を渡されないので、分が変わっても絵は動きません。 */
  /* 時刻を決めていない用事を並べはじめる「いま」は、5分きざみ（切り捨て）。道と時間割の組み立て、紙の見分け字の三つが
     これを使う。分のままだと見分け字が分ごとに変わり、席を移って戻るたびに今日の紙を丸ごと組み直す。
     切り捨てなので先頭の一件は「いま進んでいる」のまま。「いま」の線と色は本当の時刻（paintNow）。 */
  function planNow() {
    const m = KN.plan.toMin(KN.util.nowTime());
    return KN.plan.toTime(Math.floor(m / 5) * 5);
  }

  function sheetDigest(day) {
    const st = store.get();
    return JSON.stringify([
      day, todayKey(), face, hours, weekMore, workOnly, laterOpen, doneOpen, TWO_COL.matches,
      TWO_COL.matches ? [facingPick, !!(KN.lock && KN.lock.hides("diary")), !!(KN.lock && KN.lock.hides("notes"))] : "",   // 見開き（構6）
      glanceCopyData && glanceCopyData.at, copyLaterOpen, [...copySent.keys()],   // PC の写し
      face !== "today" ? overOf(itemsOn(todayKey(), store.openTodos(), st.todos, todayKey()), nowMinute()) : day === todayKey() ? planNow() : "",   // 週・月は、終わった用事が替わるときだけ
      KN.socialDaily ? KN.socialDaily.sig(face, day) : "",   // social の札・重ね（js/social-daily.js）
      /* 暦の段（calAll。題を押して 暦なし／週／月）は紙の中身を変えない——入れると、暦を伸ばすたびに紙を丸ごと組み直す。 */
      { ...st.settings, calAll: 0 },
      (store.dayLog(day) || {}).wake || "", (store.dayLog(day) || {}).sleep || "",
      [...shelfOpen].sort(),   // 待つ・いつかの畳み（B1）
      hiddenToday(),           // 終日の行の「今日は非表示」
      st.todos,
      /* 道は活動の実績（積み上げの時刻と長さ）も引くので（3.0 の A1・js/activity.js の forRoad）。 */
      st.archive.entries.filter((e) => e.at || e.todo)
        .map((e) => [e.id, e.date, e.at, e.minutes, e.todo, e.title, e.type]),
    ]);
  }

  function renderBody() {
    /* 探しているあいだは紙が無いので、画面の地を頭から塗る（css の .is-query。写真の下端が結果の札を横切っていた）。 */
    if (root) root.classList.toggle("is-query", !!query);
    /* 読んでいた場所は動かさない（空にすると送りが0へ落ちるので、組み直したあとに返す）。 */
    const keepTop = root ? KN.app.scrollerOf(root).scrollTop : 0;

    /* 組む前に行の居場所を測り、組んだあと settle() で、もといた場所から滑らせる（ui.js の flipRows。
       日を丸ごと替えたときは向こうが見送る）。 */
    const at = oneDay() ? face + shownDay() : query ? "" : "list", settle = sheetNode && sheetNode.__at !== at ? () => {}   // 日・面を替えた一拍では滑らせない（日付なしの行だけが遠くから飛んでくる）
      : KN.ui.flipRows(els.body, ".tl-row, .tl-mark, .tl-done-row, .tl-free, .tl-under, .wk [data-flip], .item-wrap, .todo-head");   // 済ませた升は、頭の印へ滑る
    groups = buildGroups();
    const all = store.sortedTodos();
    const q = query;
    const hit = (t) => !q
      || KN.yomi.has(t.title, q) || KN.yomi.has(t.memo, q);

    const shown = all.filter(hit);
    const open = shown.filter((t) => !t.done && !t.archived);
    /* 「やった記録」（くり返しを済ませた写し）は棚に入れない（棚はやらずに片づけたもの。記録はその日の時間割だけ）。 */
    const closed = shown.filter((t) => (t.done || t.archived) && !t.trace);

    /* 暦は組み直すより先に決める（使い回せる盤は外さずに置く——外して付け直すだけで木ぶんの並べ直し）。
       置き場は帯（全タブで一つ）で、探しているあいだも出したまま（消すとそのタブだけ帯が縮む）。 */
    els.cal = monthCalendar(store.openTodos());
    KN.head.putCal("todo", deskMonth() ? null : els.cal);
    if (!deskMonth()) fitTall(els.cal);

    /* 日の紙も、変わっていなければ組み直さない（外さない）。見分けは丸ごと（sheetDigest：用事・設定・ひらいた
       手順・日・今日の分まで。buildDay が「いま何時か」も見るので、数え落とすと直した字が出ない）。 */
    const keepSheet = (!query && oneDay() && sheetNode
      && sheetNode.parentNode === els.body
      && sheetSig === sheetDigest(shownDay())) ? sheetNode : null;

    /* 紙がそのままならおしまい（払う・引く・運ぶ・30秒の拍は紙に付いたまま）。 */
    if (keepSheet) {
      // 広い幅の月の面：暦は紙の左のカードに。盤が組み直されていたら差し替える。
      const slot = deskMonth() && keepSheet.querySelector(".mo-cal");
      if (slot && slot.firstChild !== els.cal) { slot.replaceChildren(els.cal); fitTall(els.cal); }
      restoreTop(keepTop); settle(); return;
    }

    /* 一日ぶんは白い紙の上に（暦と別の層）。探しているあいだは出さない（絞った結果は「一日」ではない）。
       紙は外で組み、同じ日・同じ面の紙がもう居るなら、その中の違う物だけを差し替える（js/keep.js）。紙・送り・払う手は前のまま。 */
    const sheet = query ? els.body : KN.keep.box(node(html`
      <div class="tl-sheet"></div>
    `));
    if (query) { sheetNode = null; els.body.replaceChildren(); }
    /** 紙を置く。返すのは、画面に居る紙（前の紙か、いま組んだ紙）。 */
    const lay = () => {
      const old = sheetNode && sheetNode.parentNode === els.body && sheetNode.__at === at && sheetNode.querySelectorAll(".day-slide").length < 2 ? sheetNode : null;
      if (KN.keep.swap(old, sheet, sheetDigest(shownDay()))) { KN.daySwipe.renew(root); return old; }
      els.body.replaceChildren(sheet);
      sheet.__at = at;
      return sheetNode = sheet;
    };

    /* 空の画面は紙の中に（外に出すと、白い紙が空のまま上に残る）。一日ずつ見ているときは、用事が一件も無くても
       「今日｜週｜月」と一日の帯を出す（出さないと、初めての人が週・月へ行けない）——空は日の中で出す。 */
    if (!all.length && !oneDay()) {
      sheet.append(node(html`
        <div class="empty">
          <div class="empty-art">${KN.util.raw(KN.emptyArt.donePad)}</div>
          <h2 class="empty-title">やることはありません</h2>
        </div>
      `));
      if (!query) lay();
      restoreTop(keepTop);
      settle();
      return;
    }

    if (!shown.length && !oneDay()) {
      els.body.append(node(html`
        <p class="empty is-quiet">
          見つかりませんでした
        </p>
      `));
      restoreTop(keepTop);
      settle();
      return;
    }

    /* ---- 一日ずつ ----（画面に一日ぶんだけ。遠くの日へは週の帯を押す・払う、日付を変えるのは週の帯の日へ運ぶ
       wireDayDrop。日の過ぎたまだのやることは週の面の今週・これから＝決めごと1） */
    if (oneDay()) {
      /* 一日ぶんの中身は、横に払える一枚（.day-slide）にまとめて入れます。
         払っているあいだ、隣の日の紙が指のぶんだけ入ってきます。 */
      sheet.append(faceTabs());
      const car = KN.keep.boxes(node(html`<div class="day-car"><div class="day-track"></div></div>`), ".day-track");
      const track = car.firstElementChild;
      openNow = open;
      track.append(faceSlide(shownDay(), open));
      const desk = deskMonth(), cols = desk ? KN.keep.boxes(node(html`<div class="mo-cols"><div class="card mo-cal"></div></div>`), ".mo-cal") : sheet;
      if (desk) { KN.keep.loose(cols.firstChild, "*"); sheet.append(cols); }   // 暦は置いたあとに入れる（盤は使い回す）
      cols.append(car);
      const now = lay();
      if (desk) { const slot = now.querySelector(".mo-cal"); if (slot.firstChild !== els.cal) slot.replaceChildren(els.cal); fitTall(els.cal); }
      if (now === sheet) {
        // 月の面は、送ると暦の輪と題がついてくる。
        if (monthFace()) sheet.addEventListener("scroll", followMonth, { passive: true });
        /* 指を受けるのは紙ぜんぶ——長期タスクの下の空白からも払えるように
           （day-swipe.js の「受け口は紙ぜんぶ」）。 */
        wireDaySwipe(car, track, desk ? car : sheet);
      }

      /* 次の組み直しで使い回せるように、いまの姿を控えます。 */
      sheetSig = sheetDigest(shownDay());
      restoreTop(keepTop);
      if (settle.still) settle.still();
      const land = landTo();   // 測るのは settle の前に
      settle();
      if (land) land();
      return;
    }

    const rowsOf = (id) => open.filter((t) => groupIdOf(t, groups) === id);

    /* 棚は紙の中の一枚（.tl-shelves）に入れます。紙は送る器なので、横払いで指につかせる相手（transform）は
       紙そのものではなく中身。探しているあいだは紙が無いので、直に並べます。 */
    const shelves = sheet === els.body ? sheet : KN.keep.box(node(html`<div class="tl-shelves"></div>`));
    if (shelves !== sheet) sheet.append(shelves);

    /* 期限切れ and 「もっと先」 are the two that only appear when they have
       something in them: one is a problem rather than a place, and the other is
       an overflow rather than a shelf. */
    const late = groups.find((g) => g.late);
    if (rowsOf("late").length) shelves.append(groupSection(late, rowsOf("late")));

    /* 探しているあいだは、当たった棚だけ（空の棚は運ぶ先なのでふだんは出すが、探した結果では「無い」
       を並べるだけ。）。 */
    if (!query || rowsOf("today").length) shelves.append(todayPanel(rowsOf));

    groups.filter((g) => !g.late && !g.today).forEach((g) => {
      const rows = rowsOf(g.id);
      if (!rows.length && (g.onlyWhenFull || query)) return;
      shelves.append(groupSection(g, rows));
    });

    if (closed.length) shelves.append(archiveSection(closed));
    shelves.querySelectorAll("[data-group]").forEach((g) => { g.firstElementChild.dataset.flip = `:${g.dataset.group}`; });   // 頭も行と一緒に滑る
    if (shelves !== sheet && lay() === sheet) wireShelfSwipe(sheet, shelves);
    restoreTop(keepTop);
    settle();
  }

  /* ---------------- 一日ぶん ---------------- */

  /** 時間割で見ているか（＝一日ずつか）。探しているあいだは棚に戻ります
      ——絞った結果は「一日」ではないので。 */
  const oneDay = () => !query && timelineOn();

  /* いま出している日。null は今日です（日が変わっても勝手についてくる
     ように、todayKey() を焼き付けません）。 */
  let viewDay = null;
  const shownDay = () => viewDay || todayKey();
  /* 紙の頭の「今日｜週」（docs/todo-items.md「仕事の予定とやること」の段3）。開いたときは今日。
     どちらを見ているかは保存しない。試験の台本は sessionStorage の kn-todo-face=today で今日から、席の二度押しでも
     何もしない（台本の多くは開いたままの tasks の席を押して入るので。tests/lib.js）。 */
  const faceFixed = (() => { try { return sessionStorage.getItem("kn-todo-face") === "today"; } catch (_) { return false; } })();
  let face = (() => { try { return sessionStorage.getItem("kn-todo-face") === "week" ? "week" : "today"; } catch (_) { return "today"; } })();
  let weekMore = false;   // 今週の「ほか n」を開いているか
  let laterOpen = false;  // 週の面の「これから」を開いているか（保存しない）
  // PC の写し（copyBlock）。読んだ写し・その「これから」を開いているか・命令を置いた行（"kind:id" → { at, due }）。
  let glanceCopyData = null, glanceAsked = false, copyLaterOpen = false;
  const copySent = new Map();
  /* 週の面の頭の右の「仕事だけ」。端末ごと（記録にもバックアップにも入れない）。 */
  const WORK_KEY = "kaimono-note-todo-work";
  let workOnly = (() => { try { return localStorage.getItem(WORK_KEY) === "1"; } catch (_) { return false; } })();
  /* 今日の面の見方：升か、時刻の高さか（帯の右の釦）。端末ごと（「仕事」と同じ）。 */
  const HOURS_KEY = "kaimono-note-todo-hours";
  let hours = (() => { try { return localStorage.getItem(HOURS_KEY) === "1"; } catch (_) { return false; } })();
  /* 終日の行の「今日は非表示」。端末ごとで今日だけ——記録は書き換えず（バックアップにも入れない）、日が替われば印ごと無効。 */
  const HIDE_KEY = "kaimono-note-todo-hidden";
  function hiddenToday() {
    try { const v = JSON.parse(localStorage.getItem(HIDE_KEY) || "null"); return v && v.day === todayKey() && Array.isArray(v.ids) ? v.ids : []; } catch (_) { return []; }
  }
  function setHidden(id, on) {
    const ids = hiddenToday().filter((x) => x !== id);
    if (on) ids.push(id);
    try { if (ids.length) localStorage.setItem(HIDE_KEY, JSON.stringify({ day: todayKey(), ids })); else localStorage.removeItem(HIDE_KEY); } catch (_) {}
    render();
  }
  /** 今日の「終日」の行に立つ予定か（隠せるのはこれだけ）。 */
  function onWholeLine(t) {
    const day = todayKey();
    return !!t && !t.done && !t.archived && !store.replica() && KN.plan.wholeDay(t, day)
      && (t.endDay ? t.due <= day && day <= t.endDay : store.fallsOn(t, day));
  }
  /** 紙と長押しの口（隠していれば戻す口）。 */
  function hideAction(id) {
    const t = store.getTodo(id);
    if (!onWholeLine(t)) return null;
    const hidden = hiddenToday().includes(id);
    return { icon: hidden ? "undo" : "close", label: hidden ? "今日も表示" : "今日は非表示", run: () => {
      setHidden(id, !hidden);
      haptic();
      KN.ui.toast(hidden ? `「${t.title}」を今日も表示します` : `「${t.title}」を今日は非表示にしました`, { action: { label: "元に戻す", onClick: () => setHidden(id, hidden) } });
    } };
  }
  /** 仕事だけで絞っているなら、仕事の用事だけ（今日・週・月の面で同じ一つ）。 */
  const mineT = (t) => !workOnly || t.side === "work";
  const doneOn = (t, d) => mineT(t) && (t.done || t.archived) && (t.due || KN.util.dayKey(new Date(t.doneAt || 0))) === d;   // 日付なしは押した日
  const weekFace = () => oneDay() && face === "week";
  /* 週の面を左右に並べる幅（docs/desk.md の段4。screens.css の「幅の広い画面」の 1200px と同じ数）。またいだら組み直す。 */
  const WEEK_TWO = window.matchMedia("(min-width: 1200px)");
  WEEK_TWO.addEventListener("change", () => { if (root && weekFace()) render(); });
  /* 今日の面を二列（左に帯と時間割・右に時刻なしと今週）にしうる幅。並べるかは css が中身の幅 768px で決め、
     ここは右の段の「今週」を組むかだけ（電話では組まない）。またいだら組み直す。 */
  const TWO_COL = window.matchMedia("(min-width: 768px)");
  /* 広い幅（desk・840px〜）の月の面は、左に大きな暦のカード・右にその月の予定（見本 ?face=month）。暦は帯から紙へ移る
     （帯の暦は putCal(null) で上へしまう。ノートの席と同じ出入り）。電話・iPad の縦は帯の月の段。 */
  const DESK = window.matchMedia("(min-width: 840px)");
  DESK.addEventListener("change", () => { if (root && monthFace()) render(); });
  const deskMonth = () => monthFace() && DESK.matches;
  TWO_COL.addEventListener("change", () => { if (root && oneDay() && face === "today") render(); });
  /* 月の面。押せば暦が月の段に開き、下はその月の予定・締切を日ごとに。暦を畳めば週の面へ。 */
  const monthFace = () => oneDay() && face === "month";
  /** 題が言っている日（一日ずつの紙ならその日、一覧なら印を付けた日）。 */
  const titleDay = () => bound || (oneDay() && face !== "month" ? shownDay() : (hereDay || todayKey()));
  let bound = null;   // めくっている最中の行き先（紙はまだ前の日。題・輪・刷り色は先に動く）
  let calMoved = false;

  /* 他のタブで日が動いていたら、その日を引き取ります（util の dayShare。
     席を移るとき app.js の show() が置いていきます）。`goDay` と同じ三つ
     ——出す日・印・暦の月——を、組み直す前に書き換えるだけ。 */
  let dayVer = 0;
  function takeSharedDay() {
    const t = KN.util.dayShare.take(dayVer);
    dayVer = t.ver;
    if (!t.day || t.day === titleDay()) return;
    viewDay = t.day === todayKey() ? null : t.day;
    hereDay = t.day;
    dayPinned = true;
    const d = KN.util.dayDate(t.day);
    const now = KN.util.dayDate(todayKey());
    calMonth = (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth())
      ? null : { year: d.getFullYear(), month: d.getMonth() };
  }

  /** その日ぶんの紙まるごと（時間割＋長期タスク）。横に払うと、この一枚が
      隣の日のものと入れ替わります。 */
  function daySlide(day, open) {
    /* 済んだ物の印と升の板 → 日付なし（今週の印・これから）。中身 768px からは左に板、右に日付なしと今週（css の .tk-day）。 */
    open = open.filter(mineT);
    const el = node(html`<div class="day-slide tk-day"></div>`);
    const sec = daySection(day, open);   // きょうの記録（起床・体重・食事・日記）は席1 の今日の頁。ここには出さない
    el.append(sec);
    const side = node(html`<div class="tk-side"></div>`);
    /* 見開き（構6）：二列の幅では日付なしを左の頁（板の下）へ、右の段は相手を選ぶ頁（年々・いまごろ・あした・ノート）。 */
    if (TWO_COL.matches) {
      sec.append(somedaySection(open));
      side.classList.add("sb");
      side.append(facingPage(day, open));
      /* 右の縁に小口（その日の年。なぞると席1 のその日へ）。 */
      if (KN.seasonBook && KN.seasonBook.edgeOf) side.append(KN.seasonBook.edgeOf(day.slice(0, 4)));
    } else side.append(somedaySection(open));
    /* social の準備と日付だけの予定（js/social-daily.js。時刻のある予定は升＝timeline）。電話では板のすぐ下・日付なしの上の畳んだ一行
       （日付なしの下では、三件もあれば最初の一画面に出ない）。見開きでは右の頁の頭に開いたまま（段の外に置くと三つ目の列になって頁が潰れる）。 */
    const page = side.querySelector(".tk-facing"), soc = !workOnly && KN.socialDaily
      ? KN.socialDaily.card(page ? null : { open: shelfOpen.has("social"), flip: () => flipShelf("social") }, day) : null;
    if (soc) (page || side).prepend(soc);
    el.append(KN.keep.box(side));
    return KN.keep.box(el);
  }

  /** 右の段の「今週」（中身 768px から。電話では組まない）。七日の行は週の面と同じ組み（weekDays）、日を押せばその日。 */
  /* ---- 見開きの右の頁（shots/vision/README.md 10・docs/desk.md「見開き」） ----
     相手は 年々・いまごろ（screen-archive の facing）・あした（次の日の予定とやること・今週）・ノート（最近直した）。
     中身の無い相手は札ごと出さない（無い過去は言わない）。選んだ相手はこの窓のあいだだけ（sessionStorage・記録に入れない）。 */
  const FACING = [["years", "過去の今日"], ["ima", "同じ時期"], ["next", "明日"], ["notes", "ノート"]];
  let facingPick = (() => { try { return sessionStorage.getItem("kn-facing") || "years"; } catch (_) { return "years"; } })();
  function facingNext(day, open) {
    const k = KN.util.shiftDay(day, 1), today = todayKey();
    const rows = itemsOn(k, open, store.get().todos.filter(mineT), today);
    const box = node(html`<div class="fc-next"></div>`);
    const d = KN.util.dayDate(k);
    const list = node(html`<section class="card fc-day" data-day="${k}">
      <h2 class="tk-h">${d.getMonth() + 1}月${d.getDate()}日<span class="tk-h-n">${KN.util.weekdayJa(k)}</span></h2>
      ${rows.map((t) => html`<button type="button" class="fc-row js-open" data-id="${t.id}"><time>${t.time ? tlClock(t.time) : ""}</time><span>${t.title || ""}</span></button>`)}
    </section>`);
    list.addEventListener("click", (e) => { const b = e.target.closest(".js-open"); if (b) { haptic(); openSheet(b.dataset.id, null); } });
    box.append(KN.keep.box(list), weekCard(day, open));
    return KN.keep.box(box);
  }
  function facingNotes() {
    const NS = KN.screens.notes, list = NS && NS.recent ? NS.recent(6) : [];
    if (!list.length) return null;
    const sec = node(html`<section class="card fc-notes">
      ${list.map((n) => html`<button type="button" class="fc-row" data-note="${n.id}"><time>${KN.util.dayKey(n.updatedAt).slice(5).split("-").map(Number).join("/")}</time><span>${NS.headOf(n) || "ノート"}</span></button>`)}
    </section>`);
    sec.addEventListener("click", (e) => { const b = e.target.closest("[data-note]"); if (b) { haptic(); NS.open(b.dataset.note); } });
    return KN.keep.box(sec);
  }
  function facingPage(day, open) {
    const A = KN.screens.archive, f = A && A.facing ? A.facing(day) : {};
    const parts = { years: f.years || null, ima: f.ima || null, next: true, notes: facingNotes() };
    const have = FACING.filter(([id]) => parts[id]);
    const pick = parts[facingPick] ? facingPick : have[0][0];
    const el = node(html`<div class="tk-facing">
      <div class="seg" role="group" aria-label="表示する内容">
        ${have.map(([id, label]) => html`<button type="button" class="seg-btn" data-facing="${id}" aria-pressed="${String(id === pick)}">${label}</button>`)}
      </div>
    </div>`);
    el.append(pick === "next" ? facingNext(day, open) : parts[pick]);
    KN.keep.row(KN.keep.box(el).querySelector(".seg")).addEventListener("click", (e) => {
      const b = e.target.closest("[data-facing]");
      if (!b || b.dataset.facing === pick) return;
      haptic();
      facingPick = b.dataset.facing;
      try { sessionStorage.setItem("kn-facing", facingPick); } catch (_) {}
      render();
    });
    return el;
  }

  function weekCard(day, open) {
    const U = KN.util, today = todayKey(), w = U.weekOf(day);
    const span = `${mdJa(w.from)}〜${U.dayDate(w.from).getMonth() === U.dayDate(w.to).getMonth() ? `${U.dayDate(w.to).getDate()}日` : mdJa(w.to)}`;
    const name = w.from === U.weekOf(today).from ? "今週" : "この週";
    const sec = node(html`<section class="todo-group tk-week wk" data-group="week"><h2 class="tk-h">${name}<span class="tk-h-n">${span}</span></h2></section>`);
    sec.append(weekDays(w, open, store.get().todos.filter(mineT), today));
    sec.addEventListener("click", (e) => {
      const sc = e.target.closest(".js-social");
      if (sc) { haptic(); KN.socialDaily.open(sc.dataset.sid); return; }
      const n = e.target.closest(".js-open");
      if (n) { haptic(); openSheet(n.closest("[data-id]").dataset.id, null); return; }
      const d = e.target.closest(".js-day, .wk-evs, .wk-card");
      if (d && d.dataset.day && d.dataset.day !== shownDay()) { haptic(); goDay(d.dataset.day); }
    });
    return lineMenus(sec);
  }

  /** 週と月の面の行の小窓（時刻の一行・またがる帯・丸の行）：右クリックと、指で押さえたまま。 */
  function lineMenus(el) {
    el.querySelectorAll(".js-open[data-id]").forEach((b) => KN.ui.rowMenu(KN.keep.row(b, b.matches(WK_UP) && wkCarries(b)), () => rowMenuOf(b.dataset.id, b)));
    el.querySelectorAll(".js-social[data-sid]").forEach((b) => KN.ui.rowMenu(KN.keep.row(b), () => KN.socialDaily.menu(b.dataset.sid)));
    KN.ui.rowMenus(el, ".js-day, .wk-evs", (b) => KN.quick.cell("todo", b.dataset.day));   // 日付と、その日の空いた所
    KN.ui.holdMenu(el);
    return KN.keep.boxes(el, ".wk-main, .wk-side, .wk-week, .wk-evs, .wk-list, .wk-copy, .wk-later, .mo-list, .mo-day");
  }
  const faceSlide = (d, open) => {
    const el = monthFace() ? lineMenus(monthSlide(d, open)) : weekFace() ? lineMenus(weekSlide(d, open)) : daySlide(d, open);
    el.dataset.ink = KN.util.inkOf(d);   // その日の刷り色は紙が持つ——めくるとき、隣の日は隣の日の色で入ってくる
    return el;
  };
  /** 隣の月の一日（月の面を払ったとき）。 */
  const monthStep = (d, dir) => { const x = KN.util.dayDate(d); return KN.util.dayKey(new Date(x.getFullYear(), x.getMonth() + dir, 1)); };

  /* ---------------- 今日｜週（docs/todo-items.md「仕事の予定とやること」の段3） ----------------

     週の面は、上の暦が見ている週の中身（暦は上の帯の一つだけ。紙に七日の升は描かない）。
     期限（今週と過ぎたもの・赤くしない）→ 今週（今週の印。5行まで）→ 七日の行（予定とやることの時刻と名前。
     またがる予定は帯・毎日のくり返しは出さない・過ぎた日は予定だけ薄く）。見出しに数は出さない。 */

  /** 面を替えて、その日（週の面ならその日の週）を出す。暦は指で引いたときと同じ滑りで（cal-peek の glide。
      書いて組み直すのが先で、暦だけが元の姿から滑る）。 */
  /* 広い幅で月の面へ出入り（RM）：盆は暦の出入りの一拍で滑り（KN.head.moveCal）、今週の段は帯と紙の左のカードのあいだを
     伸び縮みしながら移る（暦ごと、段を前の段の箱へ重ねた所から。transform と opacity だけ）。 */
  function weekBox() {
    const cell = els.cal && els.cal.isConnected && els.cal.querySelector(`.cal-day[data-day="${shownDay()}"]`);
    const grid = cell && cell.closest(".cal-grid");
    if (!cell || KN.motion.still()) return null;
    const c = cell.getBoundingClientRect(), g = grid.getBoundingClientRect();
    return { left: g.left, width: g.width, top: c.top, height: c.height };
  }
  function weekHop(a, trayH) {
    KN.head.moveCal(true, trayH);
    const b = weekBox(), cal = els.cal;
    if (!b || !(b.width > 0)) return;
    const r = cal.getBoundingClientRect(), s = a.width / b.width;
    const dx = a.left - (r.left + (b.left - r.left) * s), dy = a.top - (r.top + (b.top - r.top) * s);
    cal.style.transformOrigin = "0 0";
    cal.animate([{ transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${s.toFixed(4)})`, opacity: .3 }, { transform: "none", opacity: 1 }],
      { duration: KN.motion.ms("--m-nav"), easing: KN.motion.ease("--push-e") }).onfinish = () => { cal.style.transformOrigin = ""; };
  }

  function setFace(to, day) {
    haptic();
    /* 広い幅で月の面へ出入りするときは、暦が帯と紙のあいだを移るので滑らせない（暦の出入りの一拍が受け持つ）。 */
    const desk = DESK.matches && (face === "month") !== (to === "month");
    const glide = desk ? (o, w) => w() : KN.calPeek.glide;
    const hop = desk ? weekBox() : null, trayH = desk ? KN.head.els.tray.offsetHeight : 0;
    glide(peekOpts, () => {
      // 月の面を出たら暦は週へ畳む。月の面の暦は札に書かないので、書くのは札が月を開いていたときだけ（組み直しは subscribe が）。
      const fold = face === "month" && to !== "month" && store.calPrefs("todo").open;
      face = to;
      if (fold) store.setCalPref("todo", { open: false });
      if (day && day !== shownDay()) { setDay(day); return; }
      if (!fold) render();
      keepAim++;
      if (root) KN.app.scrollerOf(root).scrollTop = 0;
      if (hop) weekHop(hop, trayH);
    });
    if (to === "today" && shownDay() === todayKey()) requestAnimationFrame(toNow);
  }

  /** 月の面で、過ぎた日を上へ隠す（今日以後の最初の日が、貼りついた「今日｜週｜月」の帯のすぐ下に来る。上へ戻せば出る）。
      今月のときだけ。暦の背に関わらない（紙の中の位置だけで決める）ので、暦が滑る前に呼んでよい。
      **基準は帯の下**——「最初の日の行があった所」へ寄せると、その上の週の幅が隠れるだけで、
      過ぎた日は帯の下に残る。
      週の面は送らずに畳む（weekSlide の「過ぎた日」。送ると見出しの無い今日の行から始まり、日曜は来週ばかりが見える）。 */
  function hidePastDays() {
    if (!root || !monthFace()) return;
    const today = todayKey();
    const days = [...root.querySelectorAll(".mo .mo-day")];
    const first = days[0], at = days.find((e) => e.dataset.day >= today);
    if (!first || !at || first === at) return;
    const sc = KN.app.scrollerOf(root);
    sc.scrollTop += at.getBoundingClientRect().top - sc.getBoundingClientRect().top - sc.clientTop - faceFloor(true);
  }

  /** 月の面へ。暦は月の段へ、背を高くして開く（月の面の暦は札に書かない——calOpen）。 */
  function openMonth() {
    haptic();
    const glide = DESK.matches ? (o, w) => w() : KN.calPeek.glide;
    const hop = DESK.matches ? weekBox() : null, trayH = DESK.matches ? KN.head.els.tray.offsetHeight : 0;
    glide(peekOpts, () => {
      face = "month";
      hereDay = shownDay();
      keepAim++;
      render();
      if (root) KN.app.scrollerOf(root).scrollTop = 0;
      if (!DESK.matches) hidePastDays();
      if (hop) weekHop(hop, trayH);
    });
  }

  function faceTabs() {
    const el = node(html`
      <div class="wk-faces">
        <div class="seg" role="group" aria-label="表示の切り替え">
          <button type="button" class="seg-btn" data-face="today" aria-pressed="${String(face === "today")}">今日</button>
          <button type="button" class="seg-btn" data-face="week" aria-pressed="${String(face === "week")}">週</button>
          <button type="button" class="seg-btn" data-face="month" aria-pressed="${String(face === "month")}">月</button>
        </div>
        ${/* 押した先の姿の絵。今日の面だけなので、いちばん左（週へ移っても「仕事」とかごが動かない。docs/shopping.md）。 */""}
        ${face === "today" ? html`<button type="button" class="wk-view" aria-label="${hours ? "ブロックで表示" : "スケジュールで表示"}">${icon(hours ? "tiles" : "clock")}</button>` : ""}
        <button type="button" class="wk-work" aria-pressed="${String(workOnly)}" aria-label="仕事のみ表示">仕事</button>
        <button type="button" class="wk-cart" aria-pressed="false">${icon("cart")}</button>
      </div>
    `);
    KN.screens.list.paintCart(el.querySelector(".wk-cart"));
    el.addEventListener("click", (e) => {
      if (e.target.closest(".wk-cart")) { KN.app.showScreen("list"); return; }
      if (e.target.closest(".wk-work")) {
        haptic();
        workOnly = !workOnly;
        restLeft = 0;   // 絞ってまだのものが減っても、済ませたのではない（祝う一枚を咲かせない）
        try { if (workOnly) localStorage.setItem(WORK_KEY, "1"); else localStorage.removeItem(WORK_KEY); } catch (_) {}
        render();
        return;
      }
      if (e.target.closest(".wk-view")) {
        haptic();
        hours = !hours;
        try { if (hours) localStorage.setItem(HOURS_KEY, "1"); else localStorage.removeItem(HOURS_KEY); } catch (_) {}
        KN.app.scrollerOf(root).scrollTop = 0;
        render();
        if (shownDay() === todayKey()) toNow();
        const v = root.querySelector(".wk-view");
        if (v) v.focus({ preventScroll: true });
        return;
      }
      const b = e.target.closest(".seg-btn");
      if (!b || b.dataset.face === face) return;
      if (b.dataset.face === "month") { openMonth(); return; }
      setFace(b.dataset.face, b.dataset.face === "today" ? todayKey() : shownDay());
    });
    KN.ui.pressMenus(el, ".seg-btn, .wk-work, .wk-cart", (b) => b.classList.contains("wk-cart") ? KN.socialMenus.tab("shop") : menus().face(b.dataset.face || "work"));
    return KN.keep.boxes(el, ".seg, button");
  }
  /** その面の、その日（週・月）へ。 */
  function faceTo(to, day) {
    if (face === to) { goDay(to === "month" ? `${day.slice(0, 7)}-01` : day); return; }
    if (to !== "month") { setFace(to, day); return; }
    if (day !== shownDay()) setDay(day);
    openMonth();
  }

  const md = (k) => `${+k.slice(5, 7)}/${+k.slice(8)}`;
  /** 週・月に重ねる social の行事・準備開始日・自分の予定。「仕事」だけのあいだは出さない（今日の面と同じ）。 */
  const socOn = (from, to) => (KN.socialDaily && !workOnly ? KN.socialDaily.marks(from, to) : new Map());
  /** from〜to に掛かる、またがるもの（始まりの順）：daily のまたがる予定と、social の帰省・旅行（data-id が無いので運べない）。 */
  const bandsOn = (from, to, all) => [
    ...all.filter((t) => t.endDay && t.due && !t.archived && (!t.done || t.kind === "event") && t.due <= to && t.endDay >= from)
      .map((t) => ({ id: t.id, title: t.title, art: lineArt(t), from: t.due, to: t.endDay, cls: "js-open", attrs: html`data-id="${t.id}"` })),
    ...(KN.socialDaily && !workOnly ? KN.socialDaily.spans(from, to) : [])
      .map((x) => ({ ...x, art: silOf({ title: x.title }) ? tlMark({ title: x.title }) : icon(x.icon), cls: "is-social js-social", attrs: html`data-sid="${x.id}"` })),
  ].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  /* 週と月の面は、日ごとの行に小さい升（docs/todo-timeline.md「週と月」）。役の色は今日の升と同じ css。出すのは 絵・右肩の一言
     （決めた時刻・「期限」・終わりの日）・題だけ——長さ・くり返しは押した紙にある。丸も置かない（見渡す面。済ませるのは長押しから）。 */
  const wkTile = (o) => html`
    <button type="button" class="wk-ev ${o.cls || ""} ${[...String(o.title)].length > 10 ? "is-long" : ""}" ${o.attrs} data-flip="${o.flip}"><span class="tl-ico" aria-hidden="true">${o.art}</span>${o.say ? html`<span class="wk-t">${o.say}</span>` : ""}<span class="wk-n"><span>${foldTitle(o.title)}</span></span>${spoken(o.cls || "", /(^| )is-star( |$)/.test(o.cls || "") && "star")}</button>`;

  /** 今日の行で、もう終わった時刻つきの用事（今日の升の「過ぎてまだ」と同じ数え方）。 */
  const overOf = (rows, min) => KN.tlLayout.tiles(rows.filter((t) => t.time).map((t) => ({ id: t.id, atMin: KN.plan.toMin(t.time),
    untilMin: KN.plan.toMin(t.time) + KN.plan.minutesOf(t), known: !!Number(t.minutes) })), { now: min }).past;
  const nowMinute = () => KN.plan.toMin(KN.util.nowTime());

  /** その日の升（週と月で同じ一つ）：終日 → 時刻の順 → 時刻なし（星が先）→ 期限 → social の提案。starts … その日に始まる、またがるもの（月。bandsOn）。 */
  function dayTiles(k, rows, { dues = [], marks = [], starts = [] }) {
    const today = todayKey(), gone = k < today, over = new Set(k === today ? overOf(rows, nowMinute()) : []), out = [];
    const put = (at, o) => out.push({ at, o });
    const of = (t, say, cls = "") => ({ title: t.title, art: tileArt(t), say, flip: `${k}:${t.id}`, attrs: html`data-id="${t.id}"`,
      cls: `js-open ${t.kind === "event" ? "is-ev" : ""} ${t.flagged && !gone && !cls ? "is-star" : ""} ${gone || over.has(t.id) ? "is-past" : ""} ${cls}` });
    starts.forEach((b) => put(0, { title: b.title, art: b.art, say: `〜${md(b.to)}`, flip: `${k}:${b.id}`, attrs: b.attrs, cls: `${b.cls} is-ev is-span ${gone ? "is-past" : ""}` }));
    rows.forEach((t) => put(t.time ? KN.plan.toMin(t.time) : t.kind === "event" ? 0 : t.flagged ? 2000 : 2001, of(t, t.time ? tlClock(t.time) : "")));
    dues.forEach((t) => put(3000, of(t, "期限", "is-due")));
    marks.forEach((m) => put(m.kind !== "own" ? 4000 : m.time ? KN.plan.toMin(m.time) : 0, { title: m.title + (m.name ? ` ${m.name}` : ""), say: m.kind === "prep" ? "準備" : m.time ? tlClock(m.time) : "",
      art: silOf({ title: m.title }) ? tlMark({ title: m.title }) : icon(m.icon), flip: `${k}:s${m.id}`, attrs: html`data-sid="${m.id}"`,
      cls: `is-social js-social ${m.kind === "prep" ? "is-prep" : "is-ev"} ${gone || m.done ? "is-past" : ""} ${m.done ? "is-done" : ""}` }));
    return out.sort((a, b) => a.at - b.at).map((x) => wkTile(x.o));
  }
  /** 今日の行に分の拍（paintNowAll）を付ける：終わった用事が替わる拍なら true（組み直して灰に）。 */
  function tickToday(el, rows) {
    const box = el.querySelector(`.wk-evs[data-day="${todayKey()}"]`), key = box && overOf(rows, nowMinute()).join();
    if (box) KN.keep.box(box, (_, min) => overOf(rows, min).join() !== key);
  }

  const wkHours = (min) => (min >= 60 ? `${Math.floor(min / 60)}時間${min % 60 ? `${min % 60}分` : ""}` : `${min}分`);
  /** 見出しの右に添えるまとめ（予定の数・作業時間・締切の数）。済まなかった数は出さない（決めごと4）。何も無ければ出さない。 */
  function wkSum(tally) {
    const parts = [tally.ev ? `予定 ${tally.ev}件` : "", tally.min ? `作業時間 ${wkHours(tally.min)}` : "", tally.due ? `期限 ${tally.due}件` : ""].filter(Boolean);
    return parts.length ? html`<span class="wk-sum">${parts.map((s) => html`<span>${s}</span>`)}</span>` : "";
  }
  /** 週の見出し：今週・来週・先週（ほかの週は日付の幅が題）。いま見ている週（tally）は、まとめと次の週への ›（払うのと同じ）——日付の幅は
      すぐ上の暦が言っている。下に続く来週は、日付の幅。 */
  function wkHead(w, tally) {
    const U = KN.util, a = U.dayDate(w.from), z = U.dayDate(w.to), now = U.weekOf(todayKey()).from;
    const span = `${mdJa(w.from)}〜${a.getMonth() === z.getMonth() ? `${z.getDate()}日` : mdJa(w.to)}`;
    const name = { [now]: "今週", [U.shiftDay(now, 7)]: "来週", [U.shiftDay(now, -7)]: "先週" }[w.from];
    return node(html`<h2 class="wk-h ${tally ? "is-top" : ""}" data-flip=":h${w.from}"><span>${name || span}</span>${tally ? wkSum(tally) : html`<span class="wk-range">${span}</span>`}${tally
      ? html`<button type="button" class="wk-next" data-day="${U.shiftDay(w.from, 7)}" aria-label="次の週">${icon("chevron")}</button>` : ""}</h2>`);
  }

  function weekSlide(day, openAll) {
    const U = KN.util;
    const today = todayKey();
    const w = U.weekOf(day);
    const now = today >= w.from && today <= w.to;
    const mine = (t) => !workOnly || t.side === "work";
    const open = openAll.filter(mine);
    const all = store.get().todos.filter(mine);
    /* 幅の広い画面（1200px〜）では左に日の行、右に期限・やること・これから（docs/desk.md の段4）。電話は一列のまま
       （並びも同じ。main・side が el そのもの）。 */
    const two = WEEK_TWO.matches;
    const el = node(html`<div class="day-slide wk ${two ? "is-two" : ""}" data-week="${w.from}"></div>`);
    const main = two ? node(html`<div class="wk-main"></div>`) : el;
    const side = two ? node(html`<div class="wk-side"></div>`) : el;
    if (two) el.append(main, side);

    const row = (t, fact) => {
      const r = node(html`
        <div class="wk-row" data-id="${t.id}">
          <span class="tl-ico" aria-hidden="true">${tileArt(t)}</span><button type="button" class="wk-name js-open">${t.title}</button>
          ${fact ? html`<span class="wk-fact">${fact}</span>` : ""}
          <button class="check ${t.repeat ? "is-repeat" : ""}" role="checkbox" aria-checked="false"
                  aria-label="${t.title} を完了にする">${icon("check")}</button>
        </div>
      `);
      r.querySelector(".check").addEventListener("click", (e) => { e.stopPropagation(); tick(t.id, e.currentTarget); });
      holdSkip(r.querySelector(".check"), t.id);
      KN.ui.rowMenu(r, () => rowMenuOf(t.id, r));
      return KN.keep.row(r);
    };
    const list = (rows) => { const box = node(html`<div class="wk-list"></div>`); rows.forEach((r) => box.append(r)); return box; };

    // 過ぎた買い物の一件は、予定と同じく過ぎるだけ（その日に一つのもの）。
    const tasks = open.filter((t) => t.kind !== "event" && !t.trace && !(t.shop && t.due && t.due < today));
    let dues = [], marked = [];
    if (now) {
      const cp = copyBlock();
      if (cp) side.append(cp);
    }
    /* 今週（まとめ・›）→ 七日の行 → 期限 → やること → 来週 → これから。大きな見出しは 今週・来週・これから の三つだけ
       （期限・やることは今週の中の小見出し）。過ぎた日は畳まず、低い灰の升で頭に（週の形はいつも七行）。 */
    const tally = { ev: 0, min: 0, due: tasks.filter((t) => t.deadline && t.deadline >= w.from && t.deadline <= w.to).length };
    const grid = weekDays(w, open, all, today, tally);
    main.append(wkHead(w, tally), grid);
    if (now) {
      dues = tasks.filter((t) => t.deadline && t.deadline <= w.to)
        .sort((a, b) => (a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : 0));
      if (dues.length) {
        side.append(node(html`<h3 class="wk-h is-sub">期限</h3>`));
        side.append(list(dues.map((t) => row(t, `${dWeek(t.deadline)}まで`))));
      }
      /* 日の過ぎたまだのやることは、書き換えずに今週へ戻って見える（決めごと1「元の場所へ戻るだけ」）。
         七日の行の過ぎた日には出さない（同じものを二か所に置かない）。先週より前のものはこれから。 */
      const back = (t) => !t.repeat && t.due && t.due >= w.from && t.due < today;
      marked = tasks.filter((t) => (store.inWeek(t, today) || back(t)) && !dues.includes(t));
      /* 今週の中の「やること」（今週の印）の右に「選ぶ」。まだ何も選んでいない週で、選べるものがあれば塗って促す（開きはしない）。 */
      const picks = pickGroups(today).length > 0;
      const ask = picks && !tasks.some((t) => store.inWeek(t, today));
      if (marked.length || picks) {
        const h = node(html`<h3 class="wk-h is-sub">やること<button type="button" class="wk-pick ${ask ? "is-ask" : ""}">選択</button></h3>`);
        h.querySelector(".wk-pick").addEventListener("click", (e) => { haptic(); pickSheet(e.currentTarget); });
        side.append(KN.keep.row(h));
      }
      if (marked.length) {
        const box = list((weekMore ? marked : marked.slice(0, 5))
          .map((t) => row(t, t.due === today ? "今日" : "")));
        if (marked.length > 5) {
          const more = node(html`<button type="button" class="wk-more">${weekMore ? "閉じる" : `ほか${marked.length - 5}件`}</button>`);
          more.addEventListener("click", () => { haptic(); weekMore = !weekMore; render(); });
          box.append(KN.keep.row(more));
        }
        side.append(box);
      }
    }

    if (now) {
      const nx = U.weekOf(U.shiftDay(w.from, 7));
      main.append(wkHead(nx), weekDays(nx, open, all, today));
      side.append(laterBlock(tasks, dues, marked, w.from, nx.to));
    }
    /* 升や行が減ったぶん、下の行・見出しも一緒に滑って上がる（flipRows。: で始まるのは、行でない印）。 */
    el.querySelectorAll(".wk-row[data-id]").forEach((r) => { r.dataset.flip = r.dataset.id; });
    el.querySelectorAll(".wk-h:not([data-flip]), .wk-more").forEach((h) => { h.dataset.flip = `:${h.textContent}`; });
    el.addEventListener("click", (e) => {
      const sc = e.target.closest(".js-social");
      if (sc) { haptic(); KN.socialDaily.open(sc.dataset.sid); return; }
      const n = e.target.closest(".js-open");
      if (n) { haptic(); openSheet(n.closest("[data-id]").dataset.id, null); return; }
      const nx = e.target.closest(".wk-next");
      if (nx) { haptic(); goDay(nx.dataset.day); return; }
      // 日の行は、どこを押してもその日の面へ。
      const d = e.target.closest(".js-day, .wk-evs, .wk-card");
      if (d) setFace("today", d.dataset.day);
    });
    el.querySelectorAll(WK_UP).forEach((b) => { if (wkCarries(b)) KN.ui.ownHold(b); });
    wireDrag(el);
    return el;
  }

  /** PC で見る iPhone の写し。受け箱へ置く端末だけ。読めるまでは何も出さない。「◯時の写し」で古さを隠さない。
     戻す道：やることの丸は済ませる、名前を押せば 今週へ・今日・明日・日を選ぶ。どれも受け箱に命令を置く
     だけで、当てるのは iPhone（記録が見たときのままなら）。置いた行は写しが変わるまで薄く。id の無い古い写しは読むだけ。 */
  const COPY_WAIT = 5 * 60 * 1000;   // これより新しい写しで変わっていなければ、iPhone が当てなかった
  const COPY_DAY = /^\d{4}-\d{2}-\d{2}$/;
  function copyBlock() {
    if (store.get().settings.inboxPost !== true || !KN.dropbox || !KN.dropbox.glanceRead) return null;
    if (!glanceAsked) {
      glanceAsked = true;
      KN.dropbox.glanceRead().then((d) => { glanceCopyData = d; glanceAsked = false; if (d) render(); }, () => { glanceAsked = false; });
    }
    const d = glanceCopyData;
    const later = Array.isArray(d && d.later) ? d.later : [];
    if (!d || (!d.events.length && !d.marks.length && !later.length)) return null;
    const todo = Array.isArray(d.todo) ? d.todo : d.marks.map((m) => ({ name: m }));
    const at = new Date(d.at);
    const lists = { event: d.events, todo, later };
    copySent.forEach((s, k) => {
      const [kind, id] = [k.slice(0, k.indexOf(":")), k.slice(k.indexOf(":") + 1)];
      const it = (lists[kind] || []).find((x) => x && x.id === id);
      if (!it || (it.due || null) !== s.due || +at - s.at > COPY_WAIT) copySent.delete(k);
    });
    const when = Number.isFinite(+at) ? `${at.getMonth() + 1}/${at.getDate()} ${at.getHours()}:${String(at.getMinutes()).padStart(2, "0")} 時点のデータ` : "";
    const box = node(html`<div class="wk-copy"><h2 class="wk-h">iPhone<span class="wk-range">${when}</span></h2><div class="wk-list"></div></div>`);
    const lst = box.querySelector(".wk-list");
    const line = (to, kind, it, fact) => {
      const name = String(it.name || "");
      const live = typeof it.id === "string";
      const sent = live && copySent.has(`${kind}:${it.id}`);
      const r = node(html`
        <div class="wk-row ${sent ? "is-sent" : ""}"><span class="tl-ico" aria-hidden="true">${tileArt({ title: name })}</span>
        <button type="button" class="wk-name">${name}</button>${fact ? html`<span class="wk-fact">${fact}</span>` : ""}
        ${kind === "todo" && live ? html`<button class="check" role="checkbox" aria-checked="${String(sent)}" aria-label="${name} を完了にする">${icon("check")}</button>` : ""}</div>`);
      const b = r.querySelector(".wk-name");
      b.disabled = !live || sent || (kind !== "later" && it.rep);
      b.addEventListener("click", () => copyPop(b, kind, it, name));
      const c = r.querySelector(".check");
      if (c) {
        c.disabled = sent;
        c.addEventListener("click", (e) => { e.stopPropagation(); copySend("done", kind, it, name); });
      }
      to.append(KN.keep.copy(r, kind, it));
    };
    d.events.forEach((e) => line(lst, "event", e, e.time ? tlClock(e.time) : ""));
    todo.forEach((t) => line(lst, "todo", t, t.due === d.day ? "今日" : ""));
    if (later.length) {
      const head = node(html`<button type="button" class="wk-h wk-later-h" aria-expanded="${String(copyLaterOpen)}">今後のやること<span class="wk-twist">${icon("chevron")}</span></button>`);
      head.addEventListener("click", () => { haptic(); copyLaterOpen = !copyLaterOpen; render(); });
      box.append(KN.keep.row(head));
      if (copyLaterOpen) {
        const l = node(html`<div class="wk-list"></div>`);
        later.forEach((t) => line(l, "later", t, t.due && COPY_DAY.test(t.due) ? mdJa(t.due) : ""));
        box.append(l);
      }
    }
    return box;
  }
  /** 写しの一行の小窓。これからは 今週へ、日の動かせるものは 今日・明日・日を選ぶ。 */
  function copyPop(anchor, kind, it, name) {
    haptic();
    const today = todayKey();
    const box = node(html`<div class="pk-acts">
      ${kind === "later" ? html`<button type="button" class="chip" data-op="week">今週</button>` : ""}
      ${it.rep ? "" : html`<button type="button" class="chip" data-day="${today}">今日</button>
        <button type="button" class="chip" data-day="${KN.util.shiftDay(today, 1)}">明日</button>
        <button type="button" class="chip" data-op="pick">日付を選択</button>`}
    </div>`);
    const pop = KN.ui.popOver(anchor, { side: "left", label: name, cls: "is-choose" });
    const go = (op, day) => { pop.close(); copySend(op, kind, it, name, day); };
    box.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.op !== "pick") { go(b.dataset.op || "day", b.dataset.day); return; }
      pop.close();
      KN.ui.popCalendar(anchor, { value: null, min: today, label: "日付を選択",
        onPick: (day) => { if (COPY_DAY.test(day || "")) copySend("day", kind, it, name, day); } });
    });
    pop.el.append(box);
    pop.place();
  }
  function copySend(op, kind, it, name, day) {
    haptic();
    const k = `${kind}:${it.id}`;
    KN.dropbox.inboxOp(op, it, day).then((path) => {
      copySent.set(k, { at: Date.now(), due: it.due || null });
      KN.motion.fire("save");
      render();
      KN.ui.toast(`「${name}」を iPhone に送信しました`, { action: { label: "元に戻す", onClick: () => KN.dropbox.inboxDrop(path).then((ok) => {
        if (ok) { copySent.delete(k); render(); } else KN.ui.toast("すでに iPhone に届いています");
      }) } });
    }, () => KN.ui.toast("iPhone に送信できませんでした"));
  }

  /** これから（畳む。開いたかは保存しない）。上の期限・今週・二週の行に出ていないやること。
     日の決まったものは日を、期限は期限を、待つものは何を待つかを小さく。その下に 待つ・いつか。 */
  function laterBlock(tasks, dues, marked, from, to) {
    const box = node(html`<div class="wk-later"></div>`);
    const head = node(html`<button type="button" class="wk-h wk-later-h" aria-expanded="${String(laterOpen)}">今後のやること<span class="wk-twist">${icon("chevron")}</span></button>`);
    head.addEventListener("click", () => { haptic(); laterOpen = !laterOpen; render(); });
    box.append(KN.keep.row(head));
    if (!laterOpen) return box;
    const rest = tasks.filter((t) => !dues.includes(t) && !marked.includes(t)
      && !(t.due && t.due >= from && t.due <= to) && !(t.repeat && t.due));
    const fact = (t) => (t.shelf === "wait" ? (t.waitFor || "")
      : t.deadline ? `${mdJa(t.deadline)}まで` : t.due ? mdJa(t.due) : "");
    const rowOf = (t) => {
      const r = node(html`
        <div class="wk-row" data-id="${t.id}">
          <span class="tl-ico" aria-hidden="true">${tileArt(t)}</span><button type="button" class="wk-name js-open">${t.title}</button>
          ${fact(t) ? html`<span class="wk-fact">${fact(t)}</span>` : ""}
          <button class="check" role="checkbox" aria-checked="false" aria-label="${t.title} を完了にする">${icon("check")}</button>
        </div>
      `);
      r.querySelector(".check").addEventListener("click", (e) => { e.stopPropagation(); tick(t.id, e.currentTarget); });
      holdSkip(r.querySelector(".check"), t.id);
      KN.ui.rowMenu(r, () => rowMenuOf(t.id, r));
      return KN.keep.row(r);
    };
    const byDay = (a, b) => ((a.due || a.deadline || "~") < (b.due || b.deadline || "~") ? -1
      : (a.due || a.deadline || "~") > (b.due || b.deadline || "~") ? 1 : (a.order || 0) - (b.order || 0));
    const part = (rows, sub) => {
      if (!rows.length) return;
      if (sub) box.append(node(html`<h3 class="wk-h is-sub">${sub}</h3>`));
      const l = node(html`<div class="wk-list"></div>`);
      rows.slice().sort(byDay).forEach((t) => l.append(rowOf(t)));
      box.append(l);
    };
    part(rest.filter((t) => !t.shelf), "");
    part(rest.filter((t) => t.shelf === "wait"), "待ち");
    part(rest.filter((t) => t.shelf === "someday"), "いつか");
    return box;
  }

  /** 選ぶ紙に並べるもの（今週の印の無いやること）。期限の近いもの → 見直す日が来たもの → 先週選んだもの → 新しいもの。
     一件は先の組にだけ。日の決まったもの（七日の行・これからに居る）は期限の組にだけ。 */
  function pickGroups(today) {
    const U = KN.util;
    const w = U.weekOf(today);
    const lastFrom = U.shiftDay(w.from, -7);
    const soon = U.shiftDay(today, 14);
    const weekAgo = U.shiftDay(today, -7);
    const pool = store.openTodos().filter((t) => t.kind !== "event" && !t.trace && !t.repeat
      && (!workOnly || t.side === "work") && !store.inWeek(t, today));
    const ids = new Set(pool.map((t) => t.id));
    const seen = new Set();
    const take = (rows) => rows.filter((t) => !seen.has(t.id) && seen.add(t.id));
    const groups = [
      ["deadline", "期限が近いもの", take(pool.filter((t) => t.deadline && t.deadline <= soon)
        .sort((a, b) => (a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : 0)))],
      ["review", "見直し", take(store.reviewDue().filter((t) => ids.has(t.id)))],
      ["last", "先週選んだもの", take(pool.filter((t) => !t.due && t.weekMark && U.weekOf(t.weekMark).from === lastFrom))],
      ["new", "最近追加したもの", take(pool.filter((t) => !t.due && !t.shelf && dayOfStamp(t.createdAt) >= weekAgo))],
    ];
    return groups.filter((g) => g[2].length).map(([key, title, rows]) => ({ key, title, rows }));
  }

  /** 選ぶ紙（今週の「選ぶ」から ふくらむ小窓）。各行に 今週へ・今日へ・いつかへ。選んだ行は、行き先に印を付けて
      その場に残す（消して詰めると、続けて選ぶ指が別の行に当たる）。もう一度押せば取り消し、別の行き先を押せば
      そちらへ。居なくなるのは次に開いたとき。みな選んだら閉じる。見直すの組の頭の「一件ずつ」は、前の頭の一行の見直しの小窓（今日の面の頭からここへ移した）。 */
  function pickSheet(anchor) {
    const box = node(html`<div class="pick-week"></div>`);
    let pop = null;
    const chosen = new Map();   // 用事の id → { to, undo }
    const mark = (row) => {
      const c = chosen.get(row.dataset.id);
      row.classList.toggle("is-picked", !!c);
      row.querySelectorAll("[data-to]").forEach((b) => b.setAttribute("aria-pressed", String(!!c && c.to === b.dataset.to)));
    };
    const paint = () => {
      pickGroups(todayKey()).forEach((g) => {
        box.append(node(html`<h3 class="pk-h" data-group="${g.key}">${g.title}${g.key === "review"
          ? html`<button type="button" class="pk-review">1件ずつ確認${icon("chevron")}</button>` : ""}</h3>`));
        g.rows.forEach((t) => box.append(node(html`
          <div class="pk-row" data-id="${t.id}">
            <div class="pk-top"><span class="pk-name">${t.title}</span>${t.deadline && g.key === "deadline"
              ? html`<span class="wk-fact">${mdJa(t.deadline)}まで</span>` : ""}</div>
            <div class="pk-acts">
              <button type="button" data-to="week">今週</button>
              <button type="button" data-to="today">今日</button>
              <button type="button" data-to="someday">いつか</button>
            </div>
          </div>
        `)));
      });
      box.querySelectorAll(".pk-row").forEach(mark);
    };
    box.addEventListener("click", (e) => {
      if (e.target.closest(".pk-review")) {
        if (pop) pop.close();
        setTimeout(() => reviewSheet(document.querySelector("#screen-todo .wk-pick") || anchor), 40);
        return;
      }
      const b = e.target.closest("[data-to]"), row = b && b.closest("[data-id]");
      const t = row && store.getTodo(row.dataset.id);
      if (!t) return;
      const to = b.dataset.to, was = chosen.get(t.id);
      const off = () => { const c = chosen.get(t.id); chosen.delete(t.id); if (c) c.undo(); mark(row); };
      if (was) off();
      if (was && was.to === to) { KN.motion.fire("uncheck"); return; }
      chosen.set(t.id, { to, undo: to === "someday" ? store.pickSomeday(t.id) : store.pickWeek(t.id, to === "today") });
      mark(row);
      haptic();
      KN.motion.fire("save");
      KN.ui.toast(`「${t.title}」を${{ someday: "「いつか」に移動", today: "今日に追加", week: "今週に追加" }[to]}しました`, { action: { label: "元に戻す", onClick: off } });
      if (chosen.size === box.querySelectorAll(".pk-row").length) setTimeout(() => { if (pop && chosen.size === box.querySelectorAll(".pk-row").length) pop.close(); }, 900);
    });
    paint();
    if (!box.childElementCount) return;
    pop = KN.ui.popOver(anchor, { side: "left", label: "選択", cls: "is-choose", lift: true, onClose: () => { pop = null; } });
    pop.el.append(box);
    pop.place();
  }

  /** 七日の行。何日にもまたがる予定（endDay）は、日の列と予定の列のあいだを縦に通る帯。 */
  /* 今日から先はくり返しも立てる（store.fallsOn）。過ぎた日は、その日の予定（済の印に関わらず。くり返しの予定の過ぎた回も
     ——store.fellOn）だけ。まだのやることは今週・これからへ戻る（決めごと1）。週の札・月の面・暦の名前で分け合う。 */
  function itemsOn(k, open, all, today) {
    return (k >= today
      ? open.filter((t) => !t.endDay && t.repeat !== "daily" && store.fallsOn(t, k))
      : all.filter((t) => !t.endDay && !t.archived && t.kind === "event" && (t.due === k || (t.repeat !== "daily" && store.fellOn(t, k)))))
      .sort((a, b) => ((a.time || "99") < (b.time || "99") ? -1 : (a.time || "99") > (b.time || "99") ? 1 : 0));
  }
  // 締切はその日にも（今日から先だけ。過ぎたものは週の面の期限に）。やる日と同じ日なら、やる日の行だけ。
  const duesAt = (k, open, today) => (k >= today ? open.filter((t) => t.kind !== "event" && t.deadline === k && !store.fallsOn(t, k)) : []);

  /** 月の面：その月の予定・やること・締切を日ごとに（何も無い日は出さない）。またがる予定は始まりの日に、名前のあとへ
      「〜終わりの日」（時刻の列に入れると列からはみ出し、その日の名前だけ右へずれていた）。 */
  function monthSlide(day, openAll) {
    const U = KN.util;
    const today = todayKey();
    const d0 = U.dayDate(day), y = d0.getFullYear(), m = d0.getMonth();
    const from = U.dayKey(new Date(y, m, 1)), to = U.dayKey(new Date(y, m + 1, 0));
    const mine = (t) => !workOnly || t.side === "work";
    const open = openAll.filter(mine);
    const all = store.get().todos.filter(mine);
    const el = node(html`<div class="day-slide wk mo" data-mo="${from}"></div>`);
    const bands = bandsOn(from, to, all);
    const tally = { ev: bands.filter((b) => !b.icon).length, min: 0, due: 0 };   // 数えるのは daily の予定だけ（social は重ね）
    const list = node(html`<div class="mo-list"></div>`);
    const days = new Map();
    for (let k = from; k <= to; k = U.shiftDay(k, 1)) days.set(k, itemsOn(k, open, all, today));
    const soc = socOn(from, to);
    for (let k = from; k <= to; k = U.shiftDay(k, 1)) {
      const rows = days.get(k), dues = duesAt(k, open, today);
      const starts = bands.filter((b) => (b.from < from ? from : b.from) === k);
      if (!rows.length && !dues.length && !starts.length && !(soc.get(k) || []).length) continue;
      tally.ev += rows.filter((t) => t.kind === "event").length;
      tally.min += rows.reduce((n, t) => n + (t.kind !== "event" && t.minutes > 0 ? t.minutes : 0), 0);
      tally.due += dues.length;
      const dd = U.dayDate(k);
      list.append(node(html`
        <div class="mo-day" data-day="${k}" data-ink="${U.inkOf(k)}">
          <button type="button" class="mo-date js-day ${k === today ? "is-today" : k < today ? "is-past" : ""} ${KN.holiday && KN.holiday.of(k) ? "is-holiday" : ""}" data-day="${k}" data-wd="${dd.getDay()}" data-load="${KN.plan.calLoad(k)}" aria-label="${mdJa(k)}">
            <span class="mo-dn">${dd.getDate()}</span><span class="mo-wd">${"日月火水木金土"[dd.getDay()]}</span></button>
          <div class="wk-evs mo-evs ${k < today ? "is-past" : ""}" data-day="${k}">${dayTiles(k, rows, { dues, starts, marks: soc.get(k) })}</div>
        </div>`));
    }
    tickToday(list, days.get(today) || []);
    // 見出しは週の面と同じ形（題・まとめ・›）。
    el.append(node(html`<h2 class="wk-h is-top"><span>${m + 1}月</span>${wkSum(tally)}<button type="button" class="wk-next" data-day="${monthStep(from, 1)}" aria-label="次の月">${icon("chevron")}</button></h2>`), list);
    el.addEventListener("click", (e) => {
      const sc = e.target.closest(".js-social");
      if (sc) { haptic(); KN.socialDaily.open(sc.dataset.sid); return; }
      const n = e.target.closest(".js-open");
      if (n) { haptic(); openSheet(n.dataset.id, null); return; }
      const nx = e.target.closest(".wk-next");
      if (nx) { haptic(); goDay(nx.dataset.day); return; }
      const d = e.target.closest(".js-day, .mo-evs");
      if (d) setFace("today", d.dataset.day);
    });
    return el;
  }

  /* またがる帯の縦の字。括弧・長音・句読点は縦の形に（横の形のまま積むと、括弧が横を向いたまま並ぶ）。 */
  const TATE = { "ー": "｜", "（": "︵", "）": "︶", "(": "︵", ")": "︶", "「": "﹁", "」": "﹂", "『": "﹃", "』": "﹄",
    "【": "︻", "】": "︼", "、": "︑", "。": "︒", "…": "︙", "：": "︓" };

  /** 七日の行の列：日付・帯の筋（n）・名前。 */
  const wkCols = (n) => `calc(var(--gut) + var(--col)) ${n ? `repeat(${n}, 30px) ` : ""}minmax(0, 1fr)`;
  function weekDays(w, open, all, today, tally = {}) {
    const U = KN.util;
    const ks = [...Array(7)].map((_, i) => U.shiftDay(w.from, i));
    // 帯の筋（重ならない帯は同じ筋に）。週の外から来る・外へ出る帯は、その端まで（is-from・is-to … 端を切り落とす）。
    const ends = [];
    const placed = bandsOn(w.from, w.to, all).map((b) => {
      let l = ends.findIndex((e) => e < b.from);
      if (l < 0) { l = ends.length; ends.push(b.to); } else ends[l] = b.to;
      return { b, l, a: Math.max(0, ks.indexOf(b.from)), z: b.to > w.to ? 6 : ks.indexOf(b.to) };
    });
    const n = ends.length, rows = ks.map((k) => itemsOn(k, open, all, today)), dues = ks.map((k) => duesAt(k, open, today));
    const soc = socOn(ks[0], ks[6]);
    tally.ev = (tally.ev || 0) + placed.filter((p) => !p.b.icon).length + rows.flat().filter((t) => t.kind === "event").length;
    tally.min = (tally.min || 0) + rows.flat().reduce((m, t) => m + (t.kind !== "event" && t.minutes > 0 ? t.minutes : 0), 0);
    // 何も無い日は日付を小さく・行を低く。
    const empty = (k, i) => !rows[i].length && !dues[i].length && !(soc.get(k) || []).length && !placed.some((p) => p.a <= i && i <= p.z);
    /* 一日を一行に：日付（今日は塗る）・またがる予定の帯・升。行の線は全部の列にまたがる .wk-card が引き、帯は行をまたいで通る。
       帯の筋（n）は、帯のある週にだけ空ける。 */
    const grid = node(html`
      <div class="wk-week" style="grid-template-columns: ${wkCols(n)}">
        ${ks.map((k, i) => html`
          <i class="wk-card ${i === 6 ? "is-last" : ""}" style="grid-row:${i + 1}" data-day="${k}" data-ink="${U.inkOf(k)}" data-flip=":c${k}"></i>
          <button type="button" class="wk-day js-day ${k === today ? "is-today" : k < today ? "is-past" : ""} ${empty(k, i) ? "is-empty" : ""} ${KN.holiday && KN.holiday.of(k) ? "is-holiday" : ""}" style="grid-row:${i + 1}" data-flip="${k}" data-day="${k}" data-ink="${U.inkOf(k)}" data-wd="${U.dayDate(k).getDay()}" data-load="${KN.plan.calLoad(k)}"
                  aria-label="${mdJa(k)}"><span class="wk-dn">${U.dayDate(k).getDate()}</span><span class="wk-wd">${"日月火水木金土"[U.dayDate(k).getDay()]}</span></button>
          <div class="wk-evs ${k < today ? "is-past" : ""}" style="grid-row:${i + 1};grid-column:-2" data-day="${k}" data-ink="${U.inkOf(k)}">${dayTiles(k, rows[i], { dues: dues[i], marks: soc.get(k) })}</div>`)}
        ${placed.map(({ b, l, a, z }) => html`
          <button type="button" class="wk-band ${b.cls} ${b.to < today ? "is-past" : ""} ${b.from < w.from ? "is-from" : ""} ${b.to > w.to ? "is-to" : ""}" ${b.attrs} data-flip=":b${b.id}" data-ink="${U.inkOf(b.from)}" aria-label="${b.title}"
                  style="grid-column:${2 + l};grid-row:${a + 1} / ${z + 2}"><b><span class="tl-ico">${b.art}</span>${[...b.title].map((c) => html`<span>${TATE[c] || c}</span>`)}</b></button>`)}
      </div>
    `);
    tickToday(grid, rows[ks.indexOf(today)] || []);
    return grid;
  }

  function daySection(day, open) {
    const sec = node(html`
      <section class="todo-group todo-day is-tl" data-group="day"
               data-month="${day.slice(0, 7)}" data-day="${day}"></section>
    `);

    /* くり返しの用事は、先の日にも立ちます（store.fallsOn）。**今日から先
       だけ**そうします——過ぎた日には済ませた跡（trace）がもう並んでいて、
       そこへ生きている一件を重ねると、同じ用事が二行になるので。 */
    const ahead = day >= todayKey();
    const all = open.filter((t) => (t.endDay ? t.due <= day && day <= t.endDay : ahead ? store.fallsOn(t, day) : t.due === day || store.fellOn(t, day)));
    const closed = store.get().todos.filter((t) => doneOn(t, day));
    /* 終日の予定は板に入れず、面の札のすぐ下の一行に（今日済ませたものは頭の印へ）。 */
    const isWhole = (t) => KN.plan.wholeDay(t, day);
    const whole = (day === todayKey() ? all : all.concat(closed)).filter(isWhole);
    const rows = all.filter((t) => !isWhole(t)), done = closed.filter((t) => !whole.includes(t));
    // 帯は板の上か下（設定で選んだときだけ）。何も無い日にも出す（何も無かった過ぎた日だけは、空の罫を置かない）。
    const below = store.get().settings.todoRoadAt === "below", some = rows.length || done.length;
    const prev = day === todayKey() ? prevRows(open) : [], plans = KN.socialDaily && !workOnly ? KN.socialDaily.plansOn(day) : [];
    const met = KN.socialDaily && !workOnly && day === todayKey() ? KN.socialDaily.metToday() : [];   // 今日、丸で済ませた social の会
    const road = roadOn() && !(day < todayKey() && !some) ? dayStrip(day, rows.concat(done), plans) : null;
    const hid = day === todayKey() ? hiddenToday() : [], shown = whole.filter((t) => !hid.includes(t.id));
    if (shown.length) sec.append(wholeLine(shown, day));
    if (road && !below) sec.append(road);
    /* 今日はいつも板がある（済ませた物の印と、みな済ませた一枚が居る）。 */
    if (day === todayKey() || some || plans.length) {
      sec.append(timeline(rows, { day, plans, prev, met }));
    }
    /* 空の日も、全く無いときと同じ形（絵と題。一段ぶんの大きさ）。 */
    if (!some && !prev.length && !plans.length && !met.length) sec.append(node(html`
        <div class="empty is-quiet">
          <div class="empty-art">${KN.util.raw(KN.emptyArt.donePad)}</div>
          <h2 class="empty-title">やることはありません</h2>
        </div>
      `));
    if (road && below) sec.append(road);
    return KN.keep.box(sec);
  }

  /** 終日の予定：面の札のすぐ下の細い一行（日付の柱に「終日」、右に小さい絵・題・終わりの日・丸。多ければ折り返す）。
      丸は今日の行だけ。何日にもまたがる予定は終わりの日だけ（途中で押すと丸ごと済みになる）。 */
  function wholeLine(whole, day) {
    const el = node(html`<div class="tl-whole"><span class="tl-whole-h">終日</span><ul></ul></div>`), ul = el.querySelector("ul");
    whole.forEach((t) => {
      const tickable = day === todayKey() && (!t.endDay || t.endDay <= day);
      const li = node(html`<li class="tl-row is-whole" data-todo-id="${t.id}" data-flip="${t.id}"><span class="tl-ico" aria-hidden="true">${lineArt(t)}</span><button
        type="button" class="tl-open"><span class="item-name">${t.title}</span>${t.endDay ? html`<span class="tl-until">〜${md(t.endDay)}</span>` : ""}</button>${tickable ? checkOf(t) : ""}</li>`);
      KN.ui.holdMenu(li);   // 運ばないので、長押しの小窓は自分で受ける
      ul.append(wireRow(li, t, day, false));
    });
    return KN.keep.boxes(el, "ul");
  }

  /* ---------------- 一日の帯（docs/redesign.md 6節） ----------------
     一日の始まりから終わりまでを横一本にして、1時間ごとに区切り、数字は3時間おき。**時刻の決まった用事だけ**を立てる——時刻の無い用事は
     組み立てが空きへ仮に詰めただけなので、立てると決めたことのように読める。過ぎた分は薄く、これからは濃く、最中の一件だけ刷り色。いまは
     刷り色の縦の一本。これから（最中も）の用事の絵は、棒の真上に（重なれば横へずらす）。
     組み立ては升と同じ buildDay（二つが別々に数えると食い違う）。升の板には要らないので、設定の「1日の概要」で上か下を選んだ
     ときだけ（既定は出さない）。 */
  const ICO_STEP = 22;   // 帯の上の絵の幅と隙間（px）
  const roadOn = () => store.get().settings.todoRoad === true;
  /** 「自動配置」の口を出す日か（今日と先の日に動かせるやることが一つでもあれば、いつも）。 */
  const fillableDay = (day, rows) => day >= todayKey() && rows.some((t) => KN.plan.canFill(t, day));

  function dayStrip(day, todos, plans = []) {
    const s = store.get().settings, P = KN.plan, act = KN.activity, isToday = day === todayKey();
    const plan = P.buildDay(day, act ? act.forRoad(day, todos) : todos, { start: s.dayStart, end: s.dayEnd, now: isToday ? planNow() : null });
    const items = plan.items.filter((it) => it.fixed).concat(plans.map((x) => ({ ...spanOf(x), until: P.toTime(spanOf(x).untilMin), at: x.time, social: x, todo: { title: x.title, kind: "event", minutes: x.minutes } })))
      .sort((a, b) => a.atMin - b.atMin), shut = (t) => !!(t.done || t.archived);
    const bars = items.map((it, k) => ({ id: k, atMin: it.atMin, untilMin: it.untilMin, known: !!Number(it.todo.minutes), done: shut(it.todo) }));
    const at = (now) => KN.tlLayout.strip(bars, { now, past: day < todayKey(), start: P.toMin(s.dayStart || P.DEFAULT_START), end: P.toMin(s.dayEnd || P.DEFAULT_END) });
    const now = isToday ? P.toMin(KN.util.nowTime()) : null, S = at(now);
    const pct = (f) => `${(f * 100).toFixed(2)}%`, states = (x) => x.bars.map((b) => b.state).join();
    /* 絵なので、読み上げの名に 最中か次の用事・予定と空き（いまから先。過ぎた日の空きは言わない）を入れる。 */
    const live = S.bars.find((b) => b.state === "live"), cur = live && Number(items[live.id].todo.minutes) ? items[live.id] : null;
    const next = now == null ? null : items.find((it) => !shut(it.todo) && it.atMin > now);
    const said = cur ? `現在は ${cur.todo.title}、${tlClock(cur.until)}まで。` : next ? `次は ${tlClock(next.at)} ${next.todo.title}、あと${P.humanSpan(next.atMin - now)}。` : "";
    const sum = [S.planned ? `予定 ${P.humanSpan(S.planned)}` : "", day < todayKey() ? "" : `空き ${P.humanSpan(Math.max(0, S.free))}`].filter(Boolean).join("・");
    /* これからの用事の絵（活動の実績は記録なので出さない）。置き場は紙の幅から。 */
    const ahead = S.bars.filter((b) => b.state !== "past" && !items[b.id].todo.act);
    const wide = Math.max(240, ((root && root.clientWidth) || window.innerWidth) - 40);
    const spots = KN.tlLayout.spread(ahead.map((b) => b.left + b.width / 2), ICO_STEP / wide);
    const box = node(html`
      <section class="card day-strip" data-day="${day}">
        <div class="strip-open" role="img" aria-label="${said}${sum}">
          <span class="strip-wrap">${ahead.length ? html`<span class="strip-icons" aria-hidden="true">${ahead.map((b, k) => html`<span class="strip-ico ${b.state ? `is-${b.state}` : ""}" style="left:${pct(spots[k])}">${items[b.id].social ? planArt(items[b.id].social) : tileArt(items[b.id].todo)}</span>`)}</span>` : ""}<span class="strip-bar" style="--at:${now == null ? 0 : S.x(now).toFixed(4)}">
            ${S.hours.map((m) => html`<i class="strip-h ${m % 180 ? "" : "is-3"}" style="left:${pct(S.x(m))}"></i>`)}
            ${S.bars.map((b) => html`<i class="strip-b ${b.state ? `is-${b.state}` : ""} ${items[b.id].todo.act ? "is-activity" : items[b.id].todo.kind === "event" ? "is-ev" : ""}" style="left:${pct(b.left)};width:${pct(b.width)}"></i>`)}
            ${now == null ? "" : html`<i class="strip-pin"></i>`}
          </span></span>
          <span class="strip-tk">${S.ticks.map((m) => html`<span style="left:${pct(S.x(m))}">${m / 60}</span>`)}</span>
        </div>
      </section>`);
    /* 分の拍（paintNowAll）：一本を動かす。棒の色が変わる拍なら true（組み直す）。 */
    return KN.keep.box(box, isToday && ((el, min) => {
      const x = at(min);
      KN.util.setVar(el.querySelector(".strip-bar"), "--at", x.x(min).toFixed(4));
      return states(x) !== states(S);
    }));
  }

  /* ---------------- 長期タスク ----------------

     やると決めているが、**いつやるかは決めていない**もの（`due` を
     持たないもの）。時間割の下に、少し離して置きます。

     時刻も、時刻の線も出しません。時刻が無いのだから、そこに何かを
     書けば嘘になります——「未定」とも書きません（列が空いていること自体が
     もう「まだ決めていない」と言っているので）。かわりに出すのは**期限**
     です。ここは締め切りだけが効いてくる場所なので。

     ここから時間割へ運べます（wireDrag は同じものを使います）。空いている
     ところへ落とせば、その日・その時刻に決まる——それがこの欄の使い道です。
     詳細の紙も、時間割の行とまったく同じものが開きます。 */
  /* 待つ・いつか・social の畳みを開いているか（保存しない——開くたびに畳んだまま）。 */
  const shelfOpen = new Set();
  function flipShelf(key) {
    haptic(10);
    if (shelfOpen.has(key)) shelfOpen.delete(key); else shelfOpen.add(key);
    render();
  }

  /* 「これから」（3.0 の B1。前の「長期タスク」）。日の無い用事の欄で、下に「待つ n」「いつか n」を
     畳んで置く（docs/todo-items.md の「五つの状態」）。状態は due と shelf から読むだけ。 */
  /** 日付なし（docs/redesign.md 6節）：今週の印・これから を一枚のカードに。前日までのやることは今日の升の中（prevRows）。 */
  function somedaySection(open) {
    const all = open.filter((t) => !t.due && !t.done && !t.archived && !t.trace);
    const today = todayKey();
    // 今週の印（決めた日の無いもの）を上に。並びの持ち主は order のまま（下の byOrder）。
    const rows = all.filter((t) => !t.shelf);
    const waits = all.filter((t) => t.shelf === "wait");
    const somes = all.filter((t) => t.shelf === "someday");
    const n = rows.length;
    const sec = node(html`
      <section class="todo-group tl-someday-sec" data-group="someday">
        <h2 class="todo-head tl-someday-head">
          ${/* 見出しは中身（日の無い用事・前の日から・今週の印）に合わせて「日付なし」（「時刻なし」だと、その日の
             時刻の無い用事に読める） */""}
          <button type="button" class="tl-someday-add" aria-label="「日付なし」に追加">
            <span class="tk-h">日付なし</span>
            ${n ? html`<span class="cat-head-count">${n}</span>` : ""}
            <span class="tl-someday-plus">${icon("plus")}</span>
          </button>
        </h2>
      </section>
    `);
    const card = node(html`<div class="card tl-any"></div>`);
    /* 欄のどこを押しても、日の無い用事を足す紙を開く（行・畳みの頭・ほかの釦は除く）。
       スクロールや運ぶ指では開かない：10px より動いた指は押したことにしない
       （運んだ後の click は wireDrag の eatClick が先に食べる）。 */
    let downAt = null;
    sec.addEventListener("pointerdown", (e) => { downAt = { x: e.clientX, y: e.clientY }; });
    sec.addEventListener("click", (e) => {
      const d = downAt; downAt = null;
      if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) return;
      if (e.target.closest("li, .tl-shelf-head, a, input, textarea, select, button:not(.tl-someday-add)")) return;
      openSheet(null, null, { noDue: true, home: () => document.querySelector("#screen-todo .tl-someday-plus") });
    });
    KN.keep.boxes(sec, ".todo-head, .tl-someday-add");
    if (!all.length) return sec;
    sec.append(KN.keep.box(card));
    /* 並びは**手で決めたもの**（order）です。期限は文字で見えているので、
       並び順まで期限に決めさせると、二つのやり方で同じことを言うことに
       なります——並べ替えられるようにした以上、並びの持ち主は order の
       ほうにします。急ぐものを上に置きたければ、運べば済みます。 */
    const byOrder = (a, b) => (a.order || 0) - (b.order || 0);
    const week = (t) => (store.inWeek(t, today) ? 0 : 1);
    const list = KN.keep.box(node(html`<ul class="tl tl-someday"></ul>`));
    rows.slice().sort((a, b) => week(a) - week(b) || byOrder(a, b)).forEach((t) => list.append(somedayRow(t)));
    if (rows.length) card.append(list);
    /* 運ぶ手つきは時間割と同じもの。day は渡しません——この欄の行は
       まだどの日のものでもないので、落とした先が日を決めます。 */
    wireDrag(list, null);
    /* 待つ・いつかは畳んで「待つ n」「いつか n」。押せば開く。 */
    [["wait", "待ち", waits], ["someday", "いつか", somes]].forEach(([key, label, items]) => {
      if (!items.length) return;
      const on = shelfOpen.has(key);
      const fold = node(html`
        <div class="tl-shelf" data-shelf="${key}">
          <button type="button" class="tl-shelf-head" aria-expanded="${String(on)}">
            <span>${label}</span><span class="cat-head-count">${items.length}</span>
            <span class="tl-shelf-chev">${icon("chevron")}</span>
          </button>
        </div>
      `);
      KN.keep.row(KN.keep.box(fold).firstElementChild).addEventListener("click", () => flipShelf(key));
      if (on) {
        const ul = KN.keep.box(node(html`<ul class="tl tl-someday is-shelf"></ul>`));
        items.slice().sort(byOrder).forEach((t) => ul.append(somedayRow(t)));
        fold.append(ul);
        wireDrag(ul, null);
      }
      card.append(fold);
    });
    return sec;
  }

  /* 前日までのやること（昨日を見に行かないと気付かないので）。日の過ぎたまだのやることを、今日の升の時刻なしの頭に七日前まで。
     記録は書き換えない（決めごと1）——済ませる・時刻へ運ぶ・紙で直す・行き先の札は手で。数は出さない・赤くしない。
     完了を押していない予定も同じ。買い物の一件・くり返し・待つ／いつかは除く。
     右にもとの日（置いてあるだけでは何もしづらい）。押すとその場で行き先（`prevMenu`）。一件ずつ・まとめて動かさない・開いたときに割り込まない。 */
  /* 終わりの日（予定はまたがる分まで）が七日以内に過ぎた、くり返さないもの。 */
  function lingers(t, today) {
    const end = t.endDay || t.due;
    return !t.repeat && !!t.due && end < today && end >= KN.util.shiftDay(today, -7);
  }
  function prevRows(open) {
    const today = todayKey();
    return open.filter((t) => lingers(t, today) && !t.trace && !t.shop && !t.shelf)
      .sort((a, b) => (a.due === b.due ? (a.order || 0) - (b.order || 0) : a.due < b.due ? 1 : -1));
  }
  function prevRow(t, role) {
    const li = tileRow({ todo: t }, null, { role, say: [html`<button type="button" class="tl-move" aria-haspopup="menu"
      aria-label="${formatDay(t.due)}・移動先を選択">${formatDay(t.due)}</button>`] });
    li.classList.add("is-prev");
    const move = li.querySelector(".tl-move");
    move.addEventListener("click", (e) => { e.stopPropagation(); haptic(); prevMenu(t, move); });
    return li;
  }

  /** 行き先の札の小窓。どれも その場で書いて「元に戻す」（`store.movePrev`）。今週は週の終わりの日には出さない。 */
  function prevMenu(t, anchor) {
    const today = todayKey();
    const go = (where, day) => {
      const undo = store.movePrev(t.id, where, day);
      haptic();
      KN.motion.fire("save");
      const to = { today: "今日", tomorrow: "明日", week: "今週", later: "日付なし" }[where] || formatDay(day);
      KN.ui.toast(where === "stop" ? `「${t.title}」をアーカイブしました` : `「${t.title}」を${to}に変更しました`,
        { action: { label: "元に戻す", onClick: undo } });
    };
    const items = [
      { label: "今日", onPick: () => go("today") },
      { label: "明日", onPick: () => go("tomorrow") },
      { label: "日付を選択", onPick: () => KN.ui.popCalendar(anchor, { min: today,
        onPick: (d) => go(d === today ? "today" : "day", d) }) },
    ];
    /* 予定は日を持つもの：今週・日付なしは出さない。 */
    const task = t.kind !== "event";
    if (task && KN.util.weekOf(today).to > today) items.push({ label: "今週", onPick: () => go("week") });
    if (task) items.push({ label: "日付なし", onPick: () => go("later") });
    items.push({ label: "アーカイブ", onPick: () => go("stop") });
    KN.ui.popMenu(anchor, items);
  }

  /** 行と札の長押し・右クリックの候補（js/todo-menus.js）。 */
  let menuKit = null;
  const menus = () => menuKit || (menuKit = KN.todoMenus({ openSheet, tick, untrace, editDoneAt, doneClock, skip: skipRow, clock: tlClock, hideAction,
    face: () => face, day: shownDay, toFace: faceTo, pickFrom: (id, el) => (el && el.matches(PICK) ? () => startPick(id) : null) }));
  /* まとめて選ぶ（js/pick-many.js）：まだの行だけ。「すべて選択」は置かない（溜まった山を今日へ運ぶだけになる。docs/todo-items.md）。 */
  const PICK = ".tl-row[data-todo-id]:not(.is-done), .wk-row[data-id], .todo-wrap[data-todo-id]:not(:has(> .is-checked))";
  let startPick = null;
  const wirePick = () => { startPick = KN.pickMany.wire(root, { rows: PICK, id: (el) => el.dataset.todoId || el.dataset.id, can: () => !store.replica(), all: false, tools: (ids, end) => menus().many(ids, end) }); };
  const rowMenuOf = (id, el) => menus().row(id, el);

  /** 一行を入れる（受け箱の取り込み・dropbox.js）。時刻があれば予定。日が今週なら今週の印、日が無ければこれから。 */
  function weekAdd(text, { side = workOnly ? "work" : null, quiet = false } = {}) {
    const W = KN.whenParse, today = todayKey();
    const res = W ? W.parse(text, { today }) : null;
    const found = !!res && W.found(res) && !!String(res.title || "").trim();
    const v = { title: found ? res.title : text, due: found ? res.due || null : null, time: found ? res.time || null : null,
      repeat: found ? res.repeat || null : null, repeatDays: found ? res.repeatDays || [] : [],
      repeatNth: found ? res.repeatNth || null : null, repeatEvery: found ? res.repeatEvery || null : null };
    if ((v.time || v.repeat) && !v.due) v.due = today;
    const due = v.due ? store.snapToRule(v, v.due) : null;
    const endDay = (found && res.endDay) || null, event = !!(v.time || endDay);
    const wk = KN.util.weekOf(today);
    const mark = !event && !v.repeat && due && wk.from <= due && due <= wk.to ? due : null;
    const rec = store.addTodo({ title: v.title, due, time: due ? v.time : null,
      minutes: (found && res.minutes) || (v.repeat ? null : KN.plan.NEW_MINUTES),
      deadline: found ? res.deadline || null : null,
      repeat: v.repeat, repeatDays: v.repeatDays, repeatNth: v.repeatNth, repeatEvery: v.repeatEvery,
      kind: event ? "event" : null, side, endDay,
      repeatWeeks: v.repeat === "weekly" && res.repeatWeeks > 1 ? res.repeatWeeks : null, weekMark: mark });
    if (!rec) return;
    if (quiet) return rec;
    haptic(12);
    const where = !due ? "日付なし" : due === today ? "今日" : mark ? "今週" : formatDay(due);
    KN.ui.toast(`「${rec.title}」を${where}に追加しました`, { action: { label: "元に戻す", onClick: () => store.removeTodo(rec.id) } });
  }

  /** 日付なしの一行。右に、ここでいちばん効く期限・今週の印・待っているもの。 */
  function somedayRow(t) {
    const say = [];
    if (t.deadline) say.push(html`<span class="tl-due ${t.deadline < todayKey() ? "is-over" : ""}">${formatDay(t.deadline)}まで</span>`);
    if (store.inWeek(t, todayKey()) && !t.due) say.push(html`<span class="tl-week">今週</span>`);
    if (t.shelf === "wait" && t.waitFor) say.push(html`<span class="tl-wait">${t.waitFor}</span>`);
    const li = itemRow(t, say);
    li.classList.add("is-someday");
    return li;
  }

  /* 見直しの番号。わざと送るところ（goDay・toNow・again）が一つ進めて、
     前の組み直しの見直しを取り消します（頭へ送ったのを、元の場所へ戻さないように）。 */
  let keepAim = 0;

  /** 組み直したあとに、読んでいた場所へ戻します。 */
  function restoreTop(top) {
    /* 描き直したら、いま見ている日を数え直します。位置を戻さないとき
       （いちばん上にいるとき）も要ります——開いた直後にスクロールが
       起きないと、印がどこにも付かないままになるので。 */
    followScroll();
    if (!root || !top) return;
    const sc = KN.app.scrollerOf(root);
    const to = Math.min(top, Math.max(0, sc.scrollHeight - sc.clientHeight));
    sc.scrollTop = to;
    /* **一拍あとに、効いたか見直します**（時刻が変わる拍に、一日の道へ上がらないように）。
       紙（.tl-sheet）は送る器そのもので、
       分が変わったあとの組み直しでは新しい要素に替わります。iPhone（WebKit）は
       差しこんだばかりの器への scrollTop を落とすことがあり、紙が頭（道）へ戻る。
       頭に落ちたままのときだけ置き直します——その一拍で指が動かして
       いれば、そちらが勝ちます。 */
    const mine = ++keepAim;
    requestAnimationFrame(() => {
      if (mine !== keepAim || !sc.isConnected || sc.scrollTop > 1) return;
      const again = Math.min(top, Math.max(0, sc.scrollHeight - sc.clientHeight));
      if (again <= 1) return;
      sc.scrollTop = again;
    });
  }

  function head(g, count) {
    return node(html`
      <h2 class="todo-head ${count ? "" : "is-empty"}" style="--cat:${g.color}">
        <span class="todo-head-dot"></span>
        <span>${g.label}</span>
        ${count ? html`<span class="cat-head-count">${count}</span>` : ""}
      </h2>
    `);
  }

  /* ---- この月 ---- 棚が言えない「今月のどのあたりか」を形で見せる。見ている月は描き直しても覚えている
     （10月を見ながら一つ済ませても今月へ戻らない）。 */

  let calMonth = null;    // {year, month}, or null for 「this one」

  /**
   * どの月の棚か。「YYYY-MM」、決められないものは空。
   * 期限切れ・いつか・もっと先は、どの月のものでもありません——そこを通っても
   * 上のカレンダーは動かないほうがいい（月の無いものを見ているあいだに
   * 勝手に月が変わるのは、ただの誤作動に見えます）。
   */
  function monthKeyOf(g) {
    if (!g) return "";
    const U = KN.util;
    if (g.year != null && g.month != null) return `${g.year}-${String(g.month + 1).padStart(2, "0")}`;
    const day = g.day || g.from;
    if (!day) return "";
    const d = U.dayDate(day);
    return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` : "";
  }

  /** Which shelf a bare date belongs to — the same reading groupIdOf does. */
  function groupIdOfDay(day) {
    const n = daysUntil(day);
    if (n < 0) return "late";
    if (n === 0) return "today";
    if (n <= 7) return "d" + n;
    const week = groups.find((g) => g.from && g.to && day >= g.from && day <= g.to);
    if (week) return week.id;
    const d = KN.util.dayDate(day);
    const month = groups.find((g) => g.year === d.getFullYear() && g.month === d.getMonth());
    return month ? month.id : "far";
  }

  const dayColor = (day) => {
    const g = groups.find((x) => x.id === groupIdOfDay(day));
    return (g && g.color) || NONE_COLOR;
  };

  /**
   * Go to a date's shelf, and say which rows were meant.
   *
   * The shelf a date lands on is often wider than the date — a week, a month,
   * 「もっと先」 — so arriving leaves you looking at a list and guessing which
   * line you asked for. The rows for that exact day light up once: long enough
   * to find, short enough not to be a state anyone has to dismiss.
   */
  /** 上に貼りついているもの（バーと、いまはカレンダー）の厚み。 */
  /* 上の帯と暦は画面の外（全タブで一つの帯）に移ったので、画面の中で
     上に貼りついて行を隠すものは、もうありません。 */
  function chromeInset() { return 0; }

  function scrollToSection(target, willStick) {
    /* Scrolled by hand rather than with scrollIntoView. That asks *every*
       ancestor to bring the row into view, the document included — and the
       document's one spare pixel is what the status-bar tap listens on, so
       revealing a row here would read as 「上へ戻れ」 and do the opposite
       (app.js). Setting the screen's own scrollTop leaves the document alone. */
    /* 送ったあとに暦が貼りつくと、着いた先の見出しがその裏に隠れます
       ——いま貼りついていないぶんは、chromeInset が数えていないので。
       これから貼りつくと分かっているときは、その高さも先に引きます。 */
    const inset = chromeInset();
    const sc = KN.app.scrollerOf(root);   // 送っているのは紙（.tl-sheet）。探しているあいだだけ画面
    const top = sc.scrollTop
      + target.getBoundingClientRect().top - sc.getBoundingClientRect().top - sc.clientTop - inset;
    KN.app.glideTo(sc, Math.max(0, top));
  }

  /**
   * その月の、いちばん上の棚まで。
   * **その月の棚が無ければ、動かしません。** 近くの棚で代用すると、
   * 見たかった月とは関係のない場所へ運んだうえ、そこの月がカレンダーに
   * 跳ね返ってきて、めくったことが取り消されます。
   */
  function scrollToMonth(year, month) {
    const key = `${year}-${String(month + 1).padStart(2, "0")}`;
    const target = [...els.body.querySelectorAll("[data-month]")]
      .find((x) => x.getAttribute("data-month") === key);
    if (target) scrollToSection(target);
  }

  function jumpToDay(day) {
    const target = els.body.querySelector(`.todo-group[data-group="${groupIdOfDay(day)}"]`)
      || els.body.querySelector(".trip.todo-today");
    /* scrollIntoView は使わない：文書まで送ってしまい、上の端を押したとき用の1画素（app.js）が「上へ戻れ」と読む。 */
    if (target) scrollToSection(target);

    const ids = new Set(store.openTodos().filter((t) => t.due === day).map((t) => t.id));
    if (!ids.size) return;
    // After the scroll, or the flash is spent on rows nobody is looking at yet.
    setTimeout(() => {
      els.body.querySelectorAll(".item-wrap").forEach((w) => {
        if (!ids.has(w.dataset.todoId)) return;
        w.classList.remove("is-flash");
        void w.offsetWidth;            // restart the animation on a second tap
        w.classList.add("is-flash");
        setTimeout(() => w.classList.remove("is-flash"), 1500);
      });
    }, 320);
  }


  /* 骨組みは一度だけ作り、月が変わったら中身だけ描き直す。position:sticky の節を差し替えると、
     ブラウザはスクロールのつなぎ目を
     取り直そうとして文書を1pxだけ動かす——その1pxは、
     ノッチのタップを聞くために置いてある1px（app.js）で、月をめくるたびに
     「上へ戻れ」になって画面がいちばん上まで飛ぶ。 */
  /* ---------------- 暦は、変わっていなければ組み直さない ----------------

     組み直しの重さも要素の数も7割ほどが暦で、組み直した木はまるごとレイアウトをやり直す。**入力が同
     じなら前の盤を使い回す**
     ——`els.body.innerHTML = ""` で外れるだけで、節も配線（cal-peek・cal-swipe・押したときの口）
     も生きている。

     **見分けるのは `calDigest`**——月・今日・棚の色と、日を持つ用事の（id・日・くり返し・絵・題）
     だけ。安いほう（期限切れの帯・
     週の印・輪）は「いま見ている日」で変わるので、使い回したときも毎回やる。 */
  let calNode = null;
  let calSig = null;

  /** 盤の絵を決めているものだけを、一本の字にする。 */
  function calDigest(open) {
    const today = todayKey();
    const m = shownMonth();
    const parts = [m.year, m.month, today, oneDay() ? 1 : 0];
    groups.forEach((g) => parts.push(g.id, g.color, g.day || "", g.from || "", g.to || ""));
    (open || []).forEach((t) => {
      if (!t.due) return;
      // 月の段の名前（calMarkOf）が読むもの：時刻・種類・くり返しの形。
      parts.push(t.id, t.due, t.repeat || "", t.icon || "", t.title, t.time || "", t.kind || "",
        (t.repeatDays || []).join(""), t.repeatWeeks || "", t.repeatEvery || "", JSON.stringify(t.repeatNth || ""), t.deadline || "");
    });
    // 帯と期限の縁（calEdges）。済んだ予定の帯も残るので全件から。
    store.get().todos.forEach((t) => {
      if (t.endDay || t.deadline) parts.push("e", t.id, t.due || "", t.endDay || "", t.deadline || "",
        t.side || "", t.kind || "", t.done ? 1 : 0, t.archived ? 1 : 0, t.title);
    });
    calDone().forEach((list, k) => list.forEach((t) => parts.push("d", t.id, k, t.title)));   // 済ませたものの名
    return parts.join("\u0001");
  }

  function monthCalendar(open) {
    const sig = calDigest(open);
    /* 前の盤がそのまま使えるなら、組みません。**外れていても外れていなくても
       同じ一枚を返します**——置き場所は呼んだ側（`renderBody`）が決めます。 */
    if (calNode && calSig === sig) {
      fillCalTail(calNode, open);
      return calNode;
    }
    const sec = buildCalendar(open);
    calNode = sec;
    calSig = sig;
    return sec;
  }

  function buildCalendar(open) {
    const sec = node(html`
      <section class="cal">
        ${/* 見出しの行は上のバーへ（日付の題と「›」）。‹ › と「今日へ」は置かない（日は週の帯・払う・今日のマスで送る。
              「今日へ」は出た瞬間だけ暦が伸びて下の紙を押し下げた）。 */""}
      </section>
    `);
    /* 三層（曜日の行／伸び縮みする窓／その中のずらしと日のマス）は
       cal-peek.js が組みます。daily の暦と、同じものを使うためです。 */
    const grid = KN.calPeek.mount(sec).grid;

    /* 月を変えたら、下のリストもその月の頭へ運びます。上だけが動くと、
       カレンダーと棚が別々のものを指したまま並ぶことになります。
       週だけ出しているときは、刻みも週です（月ごと飛ぶと、押した先に
       自分の週が無くなります）。 */
    const goTo = (delta) => {
      haptic();
      /* 暦の送りは、出しているものに合わせます——週なら週、月なら月。
         一日ずつの紙のときも同じです。日を一日ぶんだけ送る道は、紙
         そのものを払うほうにあります（day-swipe.js）。ここで日ずつ
         飛ばすと、隣の週を見るのに七回ぶん動くことになるので。 */
      if (!calOpen()) {
        const here = oneDay() ? shownDay() : (hereDay || todayKey());
        const next = KN.util.shiftDay(here, delta * 7);
        const d = KN.util.dayDate(next);
        setCalMonth(d.getFullYear(), d.getMonth(), true);
        if (oneDay()) { goDay(next, true); return; }
        markDay(next, true);
        jumpToDay(next);
        return;
      }
      const m = shownMonth();
      const d = new Date(m.year, m.month + delta, 1);
      setCalMonth(d.getFullYear(), d.getMonth(), true);
      /* 紙も題も、その月へ運びます——いまの月なら今日、ほかの月なら1日。 */
      const key = KN.calGrid.landing(d.getFullYear(), d.getMonth());
      if (oneDay()) { goDay(key, true); return; }
      markDay(key, true);
      scrollToMonth(d.getFullYear(), d.getMonth());
    };

    /* 手つきは三画面で分け合う一つ（js/cal-swipe.js）です。週だけ出して
       いるときは、隣の週が指のぶんだけ先に入ってきます。 */
    KN.calSwipe.wire({
      sec, grid,
      isWeek: () => !calOpen(),
      here: () => (oneDay() ? shownDay() : (hereDay || todayKey())),
      step: stepWeek,
      monthGrid: monthGridFor,
      go: goTo,
      /* 用事を運んでいる最中は、この指は向こうのものです。 */
      busy: () => !!tlDrag || KN.reorder.isActive(),
    });
    fillCalendar(sec, open);
    return sec;
  }

  /** 週を送った先の日。この画面は**先の日へも行けます**（これから何を
      するか組む画面なので）。だから塞ぐ向きはありません。 */
  function stepWeek(delta) {
    const here = oneDay() ? shownDay() : (hereDay || todayKey());
    return KN.util.shiftDay(here, delta * 7);
  }

  /** その月ぶんの日のマス。隣の週を先に見せるために cal-swipe が呼びます
      （作りは四つの暦で一つ——KN.calGrid）。 */
  const monthGridFor = KN.calGrid.monthGridFor({
    live: () => els.cal, shown: () => shownMonth(),
    fill: (tmp, only) => fillCalendar(tmp, store.openTodos(), only),
  });

  /* 日の印。隣の月のマス（週が月をまたぐときだけ表に出る）にも名前を出します。
     名前は日で引いているだけなので、隣の月の日もそのまま引けます。
     空のままにすると「翌月1日は何もない」と嘘をつくことになります。
     件数（読み上げ）はその月のぶんだけ。押せばその日へ行けるので、月末の週から
     翌月の頭へそのまま進めます。 */
  function calMarkOf(load, edge, names) {
    return (key, out) => {
      const n = out ? 0 : (load.get(key) || 0);
      const e = edge.get(key) || { spans: [], dues: [] };
      const nodes = e.spans.map((p) => KN.calGrid.band(key, { from: p.t.due, to: p.t.endDay, title: p.t.title, lane: p.l }));
      if (e.dues.length) nodes.push(node(html`<i class="cal-due"></i>`));
      /* 印は名前。並びは 予定（またがる予定の始まりも）→ やること → 締切 → 済ませたもの。どの日も同じ——暦に立っていた名は、
         過ぎても・済ませても消えない（過ぎた日は薄い灰）。毎日のくり返しは出さない（全部のマスに並ぶだけ）。「仕事だけ」は暦に効かせない。 */
      const today = todayKey(), isEv = (t) => t.kind === "event";
      const rows = itemsOn(key, names.open, names.all, today), done = names.done.get(key) || [];
      const from = e.spans.filter((p) => p.t.due === key).map((p) => p.t), list = [...from, ...rows.filter(isEv), ...rows.filter((t) => !isEv(t)),
        ...duesAt(key, names.open, today), ...done];
      return {
        cat: dayColor(key),
        label: (n ? ` やること${n}件` : "") + e.spans.map((p) => ` ${p.t.title}`).join("")
          + e.dues.map((t) => ` ${t.title}の期限`).join("")
          + (key < today ? [...rows, ...done].map((t) => ` ${t.title}`).join("") : ""),
        html: KN.calGrid.names(list.map((t) => t.title), key < today, from.length), nodes,
      };
    };
  }

  /** 月の面は暦を画面の65%まで背高に。マス＝残りを行の数で割る。入りきらない名前は
      最後の段を「+n」に。暦が滑っているあいだは触らない（升の上のきわを見かけで測るので、ずれた所を拾う。
      組み直しがそのあいだに来たら、滑り終えた cal-peek が `commit` で頼み直す）。 */
  const TALL = 0.65;
  function fitTall(sec) {
    if (!sec || !sec.isConnected || sec.classList.contains("is-peek") || sec.classList.contains("is-settling")) return;
    const grid = sec.querySelector(".cal-grid");
    sec.querySelectorAll(".cal-name").forEach((e) => { e.classList.remove("is-over"); e.style.removeProperty("--moret"); });
    sec.classList.remove("is-tall");
    const cells = grid ? grid.querySelectorAll(":scope > .cal-day") : [];
    if (!monthFace() || !calOpen() || !calShown() || cells.length < 8) return;
    const cell = cells[0];
    const lo = cell.offsetHeight, dots = cell.querySelector(".cal-dots").offsetTop;
    const top = grid.getBoundingClientRect().top, padB = parseFloat(getComputedStyle(sec).paddingBottom) || 0;
    const rows = Math.ceil(cells.length / 7);
    // 広い幅の月の面（紙の左のカード）は窓の下のきわまで。帯の月の段は窓の 65%。
    const lim = sec.closest(".mo-cal") ? window.innerHeight - 40 : window.innerHeight * TALL;
    const row = Math.floor((lim - top - padB - (rows - 1)) / rows);
    if (row <= lo) return;
    sec.style.setProperty("--cal-row", row + "px");
    sec.classList.add("is-tall");
    const name = grid.querySelector(".cal-name");
    if (!name) return;
    const gap = parseFloat(getComputedStyle(name.parentNode).rowGap) || 0, tall = parseFloat(getComputedStyle(name).height), band = grid.querySelector(".cal-span"), step = band ? band.offsetHeight + 2 : 0;
    grid.querySelectorAll(".cal-dots").forEach((d) => {
      /* 帯のある日は、帯の分だけ札を減らす（帯が名を言うので、始まりの日の札は出さない）。二行が入らなければ一行に。 */
      const ns = d.querySelectorAll(".cal-name:not(.is-span)"), lanes = Math.max(0, ...[...d.parentNode.querySelectorAll(".cal-span")].map((s) => +s.style.getPropertyValue("--lane") + 1));
      const room = row - dots - 1 - lanes * step, cap = Math.max(1, Math.floor((room + gap) / (tall + gap)));
      d.classList.toggle("is-tight", lanes > 0 && room < tall);
      ns.forEach((e, i) => e.classList.toggle("is-over", i >= cap));
      if (ns.length > cap) ns[cap - 1].style.setProperty("--moret", `"+${ns.length - cap}"`);
    });
  }

  /** 今日までの、済ませたやること（日 → 用事）。くり返しの写し（trace）は、元が毎日でないものだけ——写しは元のくり返し方を
      持たないので、いまある元と題・区分で照らす（元がもう無ければ出さない）。 */
  function calDone() {
    const today = todayKey(), all = store.get().todos, by = new Map();
    const usual = new Set(all.filter((t) => t.repeat && t.repeat !== "daily" && !t.trace).map(store.usualKeyOf));
    all.forEach((t) => {
      if (!(t.done || t.archived) || t.repeat || !t.due || t.due > today || t.kind === "event" || t.endDay) return;
      if (t.trace && !usual.has(store.usualKeyOf(t))) return;
      if (!by.has(t.due)) by.set(t.due, []);
      by.get(t.due).push(t);
    });
    return by;
  }

  /** 月の段の帯と期限の縁（docs/todo-items.md「仕事の予定とやること」の画面）。筋は二本まで。 */
  function calEdges(from, to) {
    const U = KN.util;
    const edge = new Map();
    const at = (k) => { if (!edge.has(k)) edge.set(k, { spans: [], dues: [] }); return edge.get(k); };
    const all = store.get().todos;
    const ends = [];
    all.filter((t) => t.endDay && t.due && !t.archived && (!t.done || t.kind === "event")
      && t.due <= to && t.endDay >= from)
      .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0))
      .forEach((t) => {
        let l = ends.findIndex((e) => e < t.due);
        if (l < 0) { l = ends.length; ends.push(t.endDay); } else ends[l] = t.endDay;
        if (l > 1) return;
        for (let k = t.due < from ? from : t.due; k <= t.endDay && k <= to; k = U.shiftDay(k, 1)) at(k).spans.push({ t, l });
      });
    all.filter((t) => t.deadline && !t.done && !t.archived && !t.trace && t.kind !== "event"
      && t.deadline >= from && t.deadline <= to).forEach((t) => at(t.deadline).dues.push(t));
    return edge;
  }

  /**
   * @param {Element} sec  組む先の `.cal`
   * @param {Array} open   やること（`store.openTodos()`）
   * @param {{year:number,month:number}} [only]  その月で組みます。渡すのは
   *   **離れたところへ組むとき**だけ（隣の週を先に見せるため）。そのぶんは
   *   画面に出ないので、最後の二つ——いまの週の印と、見ている日の輪——は
   *   置きません。置くと、出ていない盤のために生きている題まで塗り直します。
   */
  function fillCalendar(sec, open, only) {
    if (!sec) return;
    const today = todayKey();
    const { year, month } = only || shownMonth();

    /* その日の数は点で（詰まっている週が一目で分かる）。くり返しは数えない——毎週のことは、日を見分ける役に立たない。 */
    const load = new Map();
    (open || []).forEach((t) => {
      if (!t.due || t.repeat) return;
      load.set(t.due, (load.get(t.due) || 0) + 1);
    });

    /* 押した日はその日の棚へ。押した日には、その場で輪を移します。棚まで運んでから followScroll に
       数え直させると、その日に棚が無ければ（やることの無い日は棚が出ない）
       輪はどこにも移らず、押しても何も起きないように見えます。
       押した日を見ている——それがいちばん確かなことなので、先に言います。 */
    // 隣の月のマスにも出すので、前後一週ぶん広く引く。
    const edge = calEdges(KN.util.dayKey(new Date(year, month, -6)), KN.util.dayKey(new Date(year, month + 1, 7)));
    KN.calGrid.fill(sec, {
      year, month, outFocus: true,
      mark: calMarkOf(load, edge, { open: open || [], all: store.get().todos, done: calDone() }),
      pick: (key) => openDay(key),
    });
    if (only) return;                     // 離れたところへ組んだぶん（上を参照）
    /* 生きている盤へ直に描いたので、控えの見分け字はもう当てになりません
       （`setCalMonth` はここを通ります）。次の組み直しで組み直させます。 */
    if (sec === calNode) calSig = null;
    fillCalTail(sec, open);
    fitTall(sec);
  }

  /** 盤の中身ではなく、**いま見ている日**で変わるぶん。使い回した盤にも
      毎回これだけは置き直します（どれも安い）。 */
  function fillCalTail(sec, open) {
    const today = todayKey();
    /* 頭に「期限切れがあります」の札は置かない（決めごと4）。日の過ぎたまだのやることは週の面の今週・これから。 */
    // 見直す（3.0 の B1）の頭の一行は、週の面の選ぶ紙へ移した（pickSheet）。

    // 隠すぶんを先に決めます——輪は並んだ位置から測るので、隠したあとで。
    markWeek(sec, hereDay || today);
    /* 見ている日の印は、これから置く盤（sec）へ。els.cal はまだ前の盤で、探しているあいだは四角が消えていた。 */
    paintHere(true, sec);
  }

  /* ---------------- 五つの状態・見直す（3.0 の B1。docs/todo-items.md の「五つの状態」） ---------------- */
  const SHELF_TO = { next: "「日付なし」に移動しました", wait: "「待ち」に移動しました", someday: "「いつか」に移動しました" };
  /* 何を待つか。打たせず札から（決めなくてもよい）。 */
  const WAIT_FOR = ["返事", "届く", "連絡", "順番"], waitSay = (w) => (w === "届く" ? "到着" : w);   // 保存する値は「届く」のまま、見せる字だけ
  function askWaitFor(go) {
    const box = node(html`<div class="chip-row wait-for"></div>`);
    WAIT_FOR.forEach((w) => {
      const b = node(html`<button type="button" class="chip">${waitSay(w)}</button>`);
      b.addEventListener("click", () => { h.close(); setTimeout(() => go(w), 40); });
      box.append(b);
    });
    const foot = node(html`<button type="button" class="btn btn-soft btn-block js-none">指定しない</button>`);
    foot.addEventListener("click", () => { h.close(); setTimeout(() => go(null), 40); });
    const h = KN.ui.sheet({ title: "何を待っていますか？", content: box, footer: foot, as: "dialog" });
  }
  /** 棚を移す（これから・待つ・いつか）。元に戻すつき。 */
  function moveShelf(id, shelf, then) {
    const t = store.getTodo(id);
    if (!t || t.repeat) return;
    const go = (waitFor) => {
      const undo = store.setShelf(id, shelf === "next" ? null : shelf, waitFor);
      haptic();
      KN.motion.fire("save");
      KN.ui.toast(`「${t.title}」を${SHELF_TO[shelf]}`, { action: { label: "元に戻す", onClick: undo } });
      if (then) then();
    };
    if (shelf === "wait") askWaitFor(go); else go(null);
  }
  /* 「9月12日」 */
  const mdJa = (key) => { const d = KN.util.dayDate(key); return d ? `${d.getMonth() + 1}月${d.getDate()}日` : ""; };
  const dayOfStamp = (v) => {
    const s = String(v || "");
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const d = new Date(s);
    return isNaN(d.getTime()) ? "" : KN.util.dayKey(d);
  };
  /** 見直しの紙・置き直しの紙の頭の事実（「期限 10月31日 · 待つ：…」）。評価の言葉は使わない。
      置いた日・置き直しの回数は出さない（`t.slips` の欄は残す）。 */
  function factsOf(t) {
    const bits = [];
    if (t.deadline) bits.push(`期限 ${mdJa(t.deadline)}`);
    if (t.shelf === "wait" && t.waitFor) bits.push(`待ち：${waitSay(t.waitFor)}`);
    return bits.join(" · ");
  }

  /* 今日の空き（いまの次の15分きざみから、この用事の長さが入る最初の空き）。帯と同じ組み立て
     （活動・時刻の決まった予定・仮に詰めた時刻なし）を見る。入らなければ null（時刻なしで今日へ）。 */
  function todaySlot(t) {
    const P = KN.plan;
    const s = store.get().settings;
    const day = todayKey();
    const rows = store.openTodos().filter((x) => x.id !== t.id && store.fallsOn(x, day));
    const act = KN.activity;
    const plan = P.buildDay(day, act ? act.forRoad(day, rows) : rows, {
      start: s.dayStart, end: s.dayEnd, now: KN.util.nowTime(),
    });
    const len = P.minutesOf(t);
    const from = Math.ceil(P.toMin(KN.util.nowTime()) / 15) * 15;
    const f = plan.free.find((g) => g.untilMin - Math.max(g.atMin, from) >= len);
    const at = f ? Math.max(f.atMin, from) : null;
    return at != null && at < 24 * 60 ? P.toTime(at) : null;
  }
  /* 「7日（水）」 */
  const dWeek = (key) => { const d = KN.util.dayDate(key); return d ? `${d.getDate()}日（${"日月火水木金土"[d.getDay()]}）` : ""; };

  /* 見直す日が来たもの（これから・待つ・いつか）を一件ずつ。選ばなければ何も変わらない。
     日をまたいでも数が増えるだけで、色は変えない。
     状態名は出さない——「このあとどうするか」を動詞で選ぶ（docs/todo-items.md の「見直す」）。
     いちばん多い「日を決める」を上に大きく三枚（今日・明日・明後日。日の数字をその日の刷り色で）、その下に
     別の日へ・後日計画する・小さく分ける・やめる。押したらどうなるかは右の一言と、知らせの文で言う。
     下から出る紙ではなく、頭の一行（anchor）からふくらむ小窓（灰色の紙は見づらい）。 */
  function reviewSheet(anchor) {
    const ids = store.reviewDue().map((t) => t.id);
    if (!ids.length || !anchor) return;
    let i = 0;
    const box = node(html`<div class="review-one"></div>`);
    let pop = null;
    const next = () => {
      i++;
      if (i >= ids.length || !pop) { if (pop) pop.close(); return; }
      paint();
      pop.place();
    };
    const say = (msg, undo) => {
      haptic();
      KN.motion.fire("save");
      KN.ui.toast(msg, { action: { label: "元に戻す", onClick: undo } });
    };
    const leave = (fn) => { if (pop) pop.close(); setTimeout(fn, 40); };
    function paint() {
      const t = store.getTodo(ids[i]);
      if (!t) { next(); return; }
      const today = todayKey();
      const d1 = KN.util.shiftDay(today, 1);
      const d2 = KN.util.shiftDay(today, 2);
      const slot = todaySlot(t);
      const slotJa = slot ? slot.replace(/^0/, "") : "";
      const wd = (key) => `${KN.util.weekdayJa(key)}曜日`;
      const dayBtn = (k, key, name, sub, say) => html`
            <button type="button" class="rv-day" data-k="${k}" data-ink="${KN.util.inkOf(key)}" aria-label="${say}">
              <b>${name}</b><span class="rv-n">${KN.util.dayDate(key).getDate()}</span><span class="rv-sub">${sub}</span>
            </button>`;
      box.innerHTML = "";
      box.append(node(html`
        <div class="review-row" data-id="${t.id}">
          <div class="rv-head">
            <b class="rv-title">${t.title}</b>
            ${ids.length > 1 ? html`<span class="review-count">${i + 1} / ${ids.length}</span>` : ""}
          </div>
          <p class="rv-facts">${factsOf(t)}</p>
          <div class="rv-days">
            ${dayBtn("today", today, "今日", slot ? `${slotJa}から` : "時刻なし", slot ? `今日 ${slotJa} に設定` : "今日に設定（時刻なし）")}
            ${dayBtn("d1", d1, "明日", wd(d1), "明日に設定")}
            ${dayBtn("d2", d2, "明後日", wd(d2), "明後日に設定")}
          </div>
          <div class="rv-list">
            <button type="button" class="rv-go is-day" data-k="day">
              <span class="rv-ic">${icon("calendar")}</span><span class="rv-go-t">別の日</span><span class="rv-go-n">カレンダーから選択</span>
              <span class="rv-go-chev">${icon("chevron")}</span>
            </button>
            <button type="button" class="rv-go is-later" data-k="later">
              <span class="rv-ic">${icon("hourglass")}</span><span class="rv-go-t">あとで決める</span><span class="rv-go-n">見直す日を選択</span>
              <span class="rv-go-chev">${icon("chevron")}</span>
            </button>
            <button type="button" class="rv-go is-small" data-k="small" ${KN.unfold ? html`aria-expanded="false"` : ""}>
              <span class="rv-ic">${icon("checklist")}</span><span class="rv-go-t">小さく分ける</span><span class="rv-go-n">${KN.unfold ? "AI または自分で" : "手順を入力"}</span>
              <span class="rv-go-chev">${icon("chevron")}</span>
            </button>
            ${KN.unfold ? html`<div class="rv-more" data-for="small" hidden>
              <button type="button" class="rv-pick" data-small="ai">${icon("sparkles")}<span>AI に分けてもらう</span><small>手順として取り込む</small></button>
              <button type="button" class="rv-pick" data-small="hand">${icon("edit")}<span>自分で分ける</span><small>手順を入力</small></button>
            </div>` : ""}
            <button type="button" class="rv-go is-stop" data-k="stop">
              <span class="rv-ic">${icon("download")}</span><span class="rv-go-t">アーカイブ</span><span class="rv-go-n">削除せずに保管</span>
            </button>
          </div>
        </div>
      `));
      const row = box.querySelector(".review-row");
      row.querySelectorAll("[data-k]").forEach((b) => b.addEventListener("click", () => {
        const k = b.dataset.k;
        if (k === "today") {
          say(slot ? `「${t.title}」を今日 ${slotJa} に設定しました` : `「${t.title}」を今日に設定しました`, store.planOn(t.id, today, slot));
          next();
        } else if (k === "d1" || k === "d2") {
          say(`「${t.title}」を${k === "d1" ? "明日" : "明後日"}に設定しました`, store.planOn(t.id, k === "d1" ? d1 : d2));
          next();
        } else if (k === "day") {
          KN.ui.popCalendar(b, { value: null, min: today, label: "別の日", onPick: (day) => {
            say(`「${t.title}」を${formatDay(day)}に設定しました`, store.planOn(t.id, day)); next();
          } });
        } else if (k === "later") {
          /* 日は決めず、次に見直す日だけ暦から（棚はそのまま）。 */
          KN.ui.popCalendar(b, { value: null, min: d1, label: "次に見直す日", onPick: (day) => {
            say(`「${t.title}」は${mdJa(day)}にもう一度見直します`, store.keepShelf(t.id, KN.util.daysUntil(day))); next();
          } });
        } else if (k === "small") {
          if (!KN.unfold) { leave(() => openSheet(t.id, null, { addSub: true })); return; }
          haptic();
          const on = b.getAttribute("aria-expanded") !== "true";
          b.setAttribute("aria-expanded", String(on));
          row.querySelector('.rv-more[data-for="small"]').hidden = !on;
          pop.place();
        } else if (k === "stop") { say(`「${t.title}」をアーカイブしました`, store.stopTodo(t.id)); next(); }
      }));
      row.querySelectorAll("[data-small]").forEach((b) => b.addEventListener("click", () => {
        if (b.dataset.small === "ai") leave(() => KN.unfold.open(t.id));
        else leave(() => openSheet(t.id, null, { addSub: true }));
      }));
    }
    paint();
    pop = KN.ui.popOver(anchor, { side: "left", label: "見直し", cls: "is-review", lift: true, onClose: () => { pop = null; } });
    pop.el.append(box);
    pop.place();
  }

  /** 入らないものの一行（自動配置の紙）。行き先の札は outPicks が `.js-to` に置く。 */
  function outRow(t, minutes) {
    return node(html`
      <div class="carry-row refit-row" data-id="${t.id}">
        <div class="carry-head">
          <span class="carry-title">${t.title}</span>
          <span class="carry-was">${KN.plan.humanSpan(minutes)}</span>
        </div>
        <div class="js-to"></div>
      </div>
    `);
  }
  /** 入らないものの行き先の札。choice は id → { to, day }。close は「手順に分ける」が紙を閉じる手。 */
  function outPicks(row, t, minutes, choice, day, close) {
    const paint = () => {
      const c = choice.get(t.id);
      const opts = [
        { id: "tomorrow", label: day === todayKey() ? "明日" : "翌日" },
        { id: "day", label: c.to === "day" && c.day ? formatDay(c.day) : "別の日" },
        { id: "next", label: "日付なし" },
        { id: "someday", label: "いつか" },
        minutes >= 45 ? { id: "half", label: "今日は半分だけ" } : null,
        KN.unfold ? { id: "split", label: "手順に分ける" } : null,
      ].filter(Boolean);
      KN.ui.chipRow(row.querySelector(".js-to"), opts, {
        activeId: c.to,
        onPick: (id) => {
          if (id === "split") { close(); setTimeout(() => KN.unfold.open(t.id), 40); return; }
          if (id === "day") {
            const b = row.querySelector('.chip[data-id="day"]');
            KN.ui.popCalendar(b || row, { value: c.day || null, label: "別の日", onPick: (d) => {
              if (d <= day) return;
              choice.set(t.id, { to: "day", day: d }); KN.motion.fire("select"); paint();
            } });
            return;
          }
          choice.set(t.id, { to: id }); KN.motion.fire("select"); paint();
        },
      });
    };
    paint();
  }

  /* ---------------- 詰める（Sorted のオートスケジュールに当たる。docs/todo-timeline.md の「詰める」） ----------------

     その日のまだのやることを、並びの順に始める時刻から置き、あいだにゆとりを空ける（KN.plan.fill）。紙の中で長く押して
     並べ替え、押せば「今回は動かさない」「予定にする」。予定・くり返し・毎朝毎晩は動かさない。一日の終わりに入らない
     ものには行き先の札。「この時刻にする」で全部を一度に書き、元に戻す一回で全部戻る。閉じれば
     何も変わらない（ゆとりと長さも、書いたときに覚える）。 */
  const FILL_GAPS = [0, 5, 10, 15];
  const FILL_FROM = ["09:00", "13:00", "19:00"];
  function fillSheet(day) {
    const P = KN.plan;
    const s = store.get().settings;
    const isToday = day === todayKey();
    const now = isToday ? planNow() : null;
    let fromId = isToday ? "now" : FILL_FROM[0];
    let picked = null;   // 「ほか」で選んだ時刻
    let gap = FILL_GAPS.includes(Number(s.fillGap)) ? Number(s.fillGap) : 5;
    let guess = P.GUESSES.includes(Number(s.fillGuess)) ? Number(s.fillGuess) : P.DEFAULT_MINUTES;
    let order = null;    // 並べ替えたら、動かすものの id の並び
    const keep = new Set(), toEvent = new Set();   // 今回は動かさない・予定にする（書くのは「この時刻にする」で）
    const choice = new Map();                       // 入らないものの行き先
    const fromOf = () => (fromId === "now" ? now : fromId === "pick" ? picked : fromId);
    const box = node(html`
      <div class="fill">
        <div class="fill-opt"><span class="fill-k">開始</span><div class="js-from"></div></div>
        <div class="fill-opt"><span class="fill-k">間隔</span><div class="js-gap"></div></div>
        <div class="fill-opt"><span class="fill-k">所要時間<wbr>未設定</span><div class="js-guess"></div></div>
        <ol class="fill-list js-list"></ol>
        <div class="js-fixed"></div>
        <div class="js-out"></div>
      </div>
    `);
    const list = box.querySelector(".js-list");
    const foot = node(html`<button type="button" class="btn btn-primary btn-block js-apply">この時刻で設定</button>`);
    let handle = null, r = null;

    function chips() {
      const later = FILL_FROM.filter((x) => !isToday || P.toMin(x) > P.toMin(now));
      KN.ui.chipRow(box.querySelector(".js-from"), [
        isToday ? { id: "now", label: `現在 ${tlClock(now)}` } : null,
        ...later.map((x) => ({ id: x, label: tlClock(x) })),
        { id: "pick", label: fromId === "pick" ? tlClock(picked) : "その他" },
      ].filter(Boolean), {
        activeId: fromId,
        onPick: (id) => {
          if (id === "pick") {
            const b = box.querySelector('.js-from .chip[data-id="pick"]');
            KN.ui.popTime(b || box, { value: fromOf(), label: "開始", onPick: (v) => {
              picked = v; fromId = "pick"; KN.motion.fire("select"); paint();
            } });
            return;
          }
          fromId = id; KN.motion.fire("select"); paint();
        },
      });
      KN.ui.chipRow(box.querySelector(".js-gap"), FILL_GAPS.map((g) => ({ id: String(g), label: g ? `${g}分` : "なし" })), {
        activeId: String(gap), onPick: (id) => { gap = Number(id); KN.motion.fire("select"); paint(); },
      });
      KN.ui.chipRow(box.querySelector(".js-guess"), P.GUESSES.map((g) => ({ id: String(g), label: `${g}分` })), {
        activeId: String(guess), onPick: (id) => { guess = Number(id); KN.motion.fire("select"); paint(); },
      });
    }

    function paint() {
      const st = store.get().settings;
      const rows = store.openTodos().filter((t) => store.fallsOn(t, day));
      /* social の約束もよける（「仕事のみ」で板に出していなくても、その時刻は空いていない）。 */
      r = P.fill(day, rows, { from: fromOf(), gap, guess, keep: [...keep, ...toEvent], order,
                              start: st.dayStart, end: st.dayEnd, now, busy: KN.socialDaily ? KN.socialDaily.plansOn(day) : [] });
      chips();
      const seq = r.placed.map((p) => ({ todo: p.todo, at: p.at, minutes: p.minutes, guess: p.guess }))
        .concat(r.out.map((f) => ({ todo: f.todo, at: null, minutes: f.minutes, guess: !(Number(f.todo.minutes) > 0), out: true })));
      list.replaceChildren(...seq.map((x) => node(html`
        <li class="fill-row ${x.out ? "is-out" : ""}" data-id="${x.todo.id}" role="button" tabindex="0">
          <span class="fill-at">${x.at ? tlClock(x.at) : ""}</span>
          <span class="fill-t">${x.todo.title}</span>
          <span class="fill-m ${x.guess ? "is-guess" : ""}">${P.humanSpan(x.minutes)}</span>
        </li>
      `)));

      /* 動かさないもの。この紙で止めたもの（今回は動かさない・予定にする）は押せば戻る。 */
      const fx = box.querySelector(".js-fixed");
      fx.replaceChildren();
      if (r.fixed.length) {
        const ul = node(html`<ul class="fill-fixed"></ul>`);
        r.fixed.forEach((f) => {
          const t = f.todo;
          const mine = keep.has(t.id) || toEvent.has(t.id);
          const li = node(html`
            <li class="fill-row is-fixed ${mine ? "is-mine" : ""}" data-id="${t.id}">
              <span class="fill-at">${tlClock(f.at)}</span>
              <span class="fill-t">${t.title}</span>
            </li>
          `);
          if (mine) {
            li.setAttribute("role", "button"); li.tabIndex = 0;
            li.addEventListener("click", () => { keep.delete(t.id); toEvent.delete(t.id); haptic(); paint(); });
          }
          ul.append(li);
        });
        fx.append(node(html`<h3 class="refit-h">変更しない <span class="cat-head-count">${r.fixed.length}</span></h3>`), ul);
      }

      /* 入らないもの。行き先の既定はいつも翌日——こちらからは日付を外さない（外すのは本人が札を押したときだけ）。 */
      const oh = box.querySelector(".js-out");
      oh.replaceChildren();
      if (r.out.length) {
        oh.append(node(html`<h3 class="refit-h">収まらない <span class="cat-head-count">${r.out.length}</span></h3>`));
        r.out.forEach((f) => {
          const t = f.todo;
          if (!choice.has(t.id)) choice.set(t.id, { to: "tomorrow" });
          const row = outRow(t, f.minutes);
          outPicks(row, t, f.minutes, choice, day, () => { if (handle) handle.close(); });
          oh.append(row);
        });
      }
      foot.disabled = !r.placed.length && !r.out.length && !toEvent.size;
    }

    /* 長く押して並べ替え（買うものの一覧と同じ手つき）。並びは紙の中だけ——書くのは時刻。 */
    KN.reorder.attach(list, {
      item: ".fill-row",
      onDrop: (from, to) => {
        const ids = [...list.children].map((li) => li.dataset.id);
        const [m] = ids.splice(from, 1);
        ids.splice(to, 0, m);
        order = ids;
        haptic(12);
        paint();
      },
    });
    list.addEventListener("click", (e) => {
      const li = e.target.closest(".fill-row");
      const t = li && store.getTodo(li.dataset.id);
      if (!t) return;
      haptic();
      KN.ui.popMenu(li, [
        { label: "今回は変更しない", onPick: () => { keep.add(t.id); paint(); } },
        KN.util.isTime(t.time) ? { label: "予定に変更", onPick: () => { toEvent.add(t.id); paint(); } } : null,
      ].filter(Boolean));
    });

    paint();
    handle = KN.ui.sheet({ title: "自動配置", content: box, footer: foot, onClose: () => { handle = null; } });
    foot.addEventListener("click", () => {
      if (!r || foot.disabled) return;
      const outIds = new Set(r.out.map((f) => f.todo.id));
      const n = r.placed.length;
      const undo = store.applyFill({
        day,
        times: r.placed.map((p) => ({ id: p.todo.id, time: p.at })),
        events: [...toEvent],
        outs: [...choice.entries()].filter(([id]) => outIds.has(id)).map(([id, c]) => ({ id, to: c.to, day: c.day })),
        gap, guess,
      });
      haptic([16, 40, 16]);
      KN.motion.fire("save");
      if (handle) handle.close();
      KN.ui.toast(n ? `${n}件を自動配置しました` : "予定を変更しました", { action: { label: "元に戻す", onClick: undo } });
    });
  }

  function groupSection(g, rows) {
    const section = node(html`
      <section class="cat-group todo-group ${rows.length ? "" : "is-empty"}"
               data-group="${g.id}" data-month="${monthKeyOf(g)}"
               data-day="${g.day || g.from || ""}"></section>
    `);
    section.append(head(g, rows.length));
    /* 時間割はここでは描きません。**一日ずつ**の画面（daySection）だけが
       描きます。ここは「一覧で見る」ときの棚——期限切れ・来週・もっと先の
       受け皿で、どれも何日かの寄せ集めなので、一本の時間軸は引けません。 */
    if (rows.length) {
      const box = node(html`<div class="item-list js-rows"></div>`);
      rows.forEach((t) => box.append(todoRow(t, groups, g)));
      section.append(KN.keep.box(box));
      wireReorder(box, g);
    }
    return KN.keep.box(section);
  }

  /* 今日は枠の中に行が並ぶ：毎朝 → 時刻を決めていない今日のこと → 朝・午後・夜 → 毎晩。両端の見出しは、中身があるときだけ。 */
  /* 過ぎた日。その日の時間割は、持っているやること（due がその日のもの）
     から**そのつど組み立てる**——済ませたもの・済ませなかった
     もの・くり返しの写し・手順の印まで、元のデータが持っている（写しを作れば、
     元を直したときに古い姿が残る）。
     出しかたは今日と同じ部品（timeline）。過ぎた日だけ別の見せかたにすると、同じ「やること」
     に二つの読み方ができる。 */
  /** 暦で押された日へ。

      一日ずつのときは、**その日に入れ替えます**（過ぎた日も先の日も同じ扱い）。棚で見ているときは、
      その棚まで運びます。 */
  let lastPick = { day: null, at: 0 };
  function openDay(day) {
    haptic();
    if (oneDay()) {
      // 週の面で日を押したら、その日の面へ。月の段からはその週（暦は週へ畳む）。
      /* 月の面で同じ日を続けて二度押せば、その日に足す紙。一度目はいつもどおり送る。 */
      if (face === "month") {
        const now = Date.now(), twice = lastPick.day === day && now - lastPick.at < 400;
        lastPick = twice ? { day: null, at: 0 } : { day, at: now };
        if (twice) { openSheet(null, null, { due: day }); return; }
        monthAt(day);
        return;
      }
      if (face === "week") {
        if (calOpen()) { weekAt(day); return; }
        setFace("today", day);
        return;
      }
      goDay(day);
      return;
    }
    markDay(day, true);
    jumpToDay(day);
  }

  /** 紙の頭に貼りつく「今日｜週｜月」の帯の下のきわ（器の頭から。帯は掴み手の下に貼りつく——sticky の top ＋丈）。
      送った行がその裏に潜らないよう、送り先から引く（引かないと、押した日の行が帯の裏に隠れる）。 */
  function faceFloor(edge) {   // edge … 帯の下の溶かし（--faces-edge）も避ける
    const bar = root && root.querySelector(".wk-faces");
    if (!bar || !bar.getClientRects().length) return 0;
    return (parseFloat(getComputedStyle(bar).top) || 0) + bar.offsetHeight + (edge ? 16 : 0);
  }

  /** 月の面で押した日：別の月ならその月へ、同じ月ならその日（か次に予定のある日）の行へ送る。題もその日に。 */
  function monthAt(day) {
    if (day.slice(0, 7) !== shownDay().slice(0, 7)) { goDay(day); markDay(day, true); return; }
    markDay(day, true);
    requestAnimationFrame(() => {
      const rows = root ? [...root.querySelectorAll(".mo-day")] : [];
      const r = rows.find((x) => x.dataset.day >= day) || rows[rows.length - 1];
      if (!r) return;
      const sc = KN.app.scrollerOf(root);
      KN.app.glideTo(sc, Math.max(0, sc.scrollTop + r.getBoundingClientRect().top - sc.getBoundingClientRect().top - faceFloor(true)));
    });
  }

  /** 月の段で押した日の週を出し、その日の行へ送る（暦は滑って週へ畳む）。 */
  function weekAt(day) {
    KN.calPeek.glide(peekOpts, () => {
      store.setCalPref("todo", { open: false });
      if (day !== shownDay()) setDay(day);
      else markDay(day, true);
    });
    requestAnimationFrame(() => {
      const r = root && root.querySelector(`.wk-day[data-day="${day}"]`);
      if (!r) return;
      const sc = KN.app.scrollerOf(root);
      KN.app.glideTo(sc, Math.max(0, sc.scrollTop + r.getBoundingClientRect().top - sc.getBoundingClientRect().top - faceFloor(true)));
    });
  }

  /* ---------------- 左右に払って、日を送る ----------------

     仕掛けは js/day-swipe.js（daily・ダイエットと分け合う。書き写すと、
     片方だけ直した日に三つの紙が違う動きをする）。
     ここが答えるのは「いま見ている日」「隣」「その日の紙の組み方」「決まったら何をするか」
     だけ。**動くのは紙そのもの**
     （指が離れてから差し替えると、どこまで行けば送られるのかが絵に出ない）。
     つまんで運んでいる最中は取らない。 */
  let swiping = false, missed = false;

  let openNow = [];   // いまの組み直しで拾った、まだのもの（日で絞る前）。隣の日も同じ一覧から組む
  function wireDaySwipe(viewport, track, surface) {
    KN.daySwipe.wire({
      viewport,
      track,
      surface,
      day: shownDay,
      /* 先の日へも行けます。ここは「これから何をするか」を組む画面なので、
         明日・あさっての時間割にも用があります。 */
      step: (d, dir) => (monthFace() ? monthStep(d, dir) : shiftDay(d, weekFace() ? dir * 7 : dir)),   // 週の面は週ずつ・月の面は月ずつ
      slide: (d) => faceSlide(d, openNow),
      /* 隣の紙は、着いたときに据える送り位置（紙の頭。goDay と同じ）に見せる——送り位置を持ち越すと、着いた瞬間に
         中身が跳ぶ。週・月の面は今までどおり。 */
      lift: () => (dayFaceNow() ? swipeTop : 0),
      /* 紙の**外**（暦の輪・週の帯・日付の題）は、行き先が決まった拍に。月をまたいだときだけ、暦の盤を差し替える。
         週をまたいだら、週の帯を送った向きから滑り込ませ、輪は滑らせずに置き直す（帯ごと入れ替わるので、
         前の週の端から輪が横切ってくると、動きが二つ重なって見える）。 */
      mark: (next) => {
        const was = shownDay(), d = KN.util.dayDate(next), m = shownMonth();
        bound = next;
        if (d.getFullYear() !== m.year || d.getMonth() !== m.month) {
          setCalMonth(d.getFullYear(), d.getMonth());
          fitCalH();
        }
        markDay(next, true);
        if (!calMoved && KN.util.otherWeek(was, next)) {
          KN.util.slideWeek(els.cal, next > was ? 1 : -1);
          paintHere(true);
        }
      },
      /* **組み直さない。** 滑りきった `kept` が、もう「その日」の紙——もう一度組むあいだ固まると、
         次の日が「いきなり出てきた」ように見える。紙の中の「いま」の線は、`watchNow` の
         ResizeObserver が付いた瞬間に置き直す（親に付く前は高さが 0）。 */
      commit: (next, kept) => {
        bound = null;
        viewDay = next === todayKey() ? null : next;
        if (sheetNode) sheetNode.__at = face + next;
        /* **控えを捨てます。** 滑りきった一枚を据える（adopt）のは
           組み直しを通らない道なので、紙の中身は `sheetSig` が言っている
           日と違うものに変わっています。捨てないと、払って戻ってきたときに
           「字は合っているから紙はそのまま」と読まれて、**隣の日の時間割が
           そのまま居座ります**（実測：今日→明日と払って「今日へ戻る」を
           押すと、題と暦だけ今日になり、紙は明日のままでした）。 */
        sheetSig = null;
        /* 着いた一枚を、払っているあいだ見せていた位置（lift）のまま据える。ずらしは adopt が外したので、
           同じ拍で送り位置を合わせる（一拍も跳んだ絵を見せない）。 */
        if (kept && dayFaceNow() && root) {
          keepAim++;
          KN.app.scrollerOf(root).scrollTop = 0;
        }
        // 控えが渡らなかったとき（掴み直しなど）だけ、これまでどおり。
        if (!kept) render();
      },
      busy: () => !!tlDrag || KN.reorder.isActive(),
      /* 掴んだ拍の送り位置（隣を差し込む前。配置が済んでいる拍なので読んでも組み直しを起こさない）。 */
      lock: (on) => {
        swiping = on;
        if (on && root) swipeTop = KN.app.scrollerOf(root).scrollTop;
        if (!on && missed) { missed = false; queueMicrotask(render); }   // 滑るあいだに届いた変化は、据えたあとに組む
      },
    });
  }
  let swipeTop = 0;
  const dayFaceNow = () => !weekFace() && !monthFace();

  /* 一覧で見ているときの横払い。棚は日で中身が変わらないので、隣の紙は
     組みません（買うものと同じ・day-swipe.js の「隣の紙を持たない画面」）
     ——紙の中身が指に少しついて戻り、動くのは題と暦の日。着いた日の棚へ
     運ぶのは、暦でその日を押したときと同じです（`openDay`）。 */
  function wireShelfSwipe(sheet, shelves) {
    KN.daySwipe.wire({
      viewport: sheet,
      surface: sheet,
      track: shelves,
      day: titleDay,
      step: (d, dir) => shiftDay(d, dir),
      commit: (key) => {
        const d = KN.util.dayDate(key);
        setCalMonth(d.getFullYear(), d.getMonth(), true);
        markDay(key, true);
        jumpToDay(key);
      },
      busy: () => !!tlDrag || KN.reorder.isActive(),
    });
  }

  /* 三段（暦なし・週・月）ぶんを、まとめて書きます。段が変わらなかった
     ときだけ塗り直し——書けば store が組み直すので、二度手間になります。
     **月の面の暦は札に書きません**（calOpen）。指で週へ畳んだら月の面は終わり、週の面へ。 */
  function calCommit({ shown, open }) {
    const p = store.calPrefs("todo");
    if (monthFace()) {
      if (open && shown) { calSettled(); return; }
      face = "week";
      if (open !== p.open || shown !== p.shown) store.setCalPref("todo", { open, shown });
      else render();
      return;
    }
    if (open !== p.open || shown !== p.shown) store.setCalPref("todo", { open, shown });
    else calSettled();
  }

  /** 暦が収まった（段は札のまま・組み直さない）。引いているあいだ組み直しが黙っていたぶんを置き直す
      ——週の印・背の高い月の背（`fitTall`）・輪（背が変わると px の置き場がずれる）・掴み手の床。 */
  function calSettled() {
    markWeek(els.cal, hereDay || todayKey());
    fitTall(els.cal);
    paintHere(true);
    fitCalH();
  }

  /** 押して段を替えるとき（題・今日｜週｜月・月の段の日）に cal-peek の glide へ渡すもの。根は取り出す口にしておく。
      `ring`＝滑り終えたら輪を置き直す（px で置くので、段を隠した・刻みが変わったあとはずれている）。
      `commit`＝滑るあいだに組み直しが黙っていたぶんを置き直す。 */
  const peekOpts = {
    get root() { return root; },
    cal: () => els.cal,
    isOpen: () => calOpen(),
    isShown: () => calShown(),
    here: () => hereDay || todayKey(),
    tagOffWeek: (sec, here) => tagOffWeek(sec, here),
    ring: () => paintHere(true),
    commit: (st) => calCommit(st),
  };

  /** 日を替えます。紙が見えていれば、払ったのと同じに一枚めくる。still … 暦の週はもう指で動かした（重ねて滑らせない）。 */
  function goDay(day, still) {
    if (!day || day === (bound || shownDay())) return;
    calMoved = !!still;
    const on = root && sheetNode && sheetNode.__at === face + shownDay() && KN.daySwipe.flipIn(root, 0, day);
    calMoved = false;
    if (!on) setDay(day);
  }
  /** 出す日を入れ替えて組み直します。 */
  function setDay(day) {
    viewDay = day === todayKey() ? null : day;
    markDay(day, true);
    render();
    /* 入れ替えたら、読む場所は先頭から。今日だけは「いま」のところへ
       ——一日の途中で開くのはたいてい今日なので。 */
    keepAim++;
    if (root) KN.app.scrollerOf(root).scrollTop = 0;
    if (day === todayKey()) requestAnimationFrame(toNow);
  }

  function todayPanel(rowsOf) {
    const panel = node(html`<section class="trip todo-today"></section>`);
    const plain = groups.find((g) => g.id === "today");
    const rows = rowsOf("today");

    const top = node(html`
      <section class="todo-group todo-today-any ${rows.length ? "" : "is-empty"}"
               data-group="today" data-month="${monthKeyOf(plain)}"
               data-day="${plain ? plain.day : ""}"></section>
    `);
    top.append(head(plain, rows.length));
    /* ここは「一覧で見る」ときの今日の枠です。時間割は daySection が描く
       ようになったので、こちらは並べるだけになりました。 */
    if (rows.length) {
      const box = node(html`<div class="item-list js-rows"></div>`);
      rows.forEach((t) => box.append(todoRow(t, groups, plain)));
      top.append(KN.keep.box(box));
      wireReorder(box, plain);
    } else {
      top.append(node(html`<p class="todo-today-empty">今日のやることはありません</p>`));
    }
    panel.append(KN.keep.box(top));
    return KN.keep.box(panel);
  }

  /* ---------------- 今日の面：絵の升（docs/todo-timeline.md の「升」） ----------------

     用事ごとに一枚の升。目を止めるのは字ではなく、升の大きさと絵。並びと役は tl-layout.js の tiles、時刻は plan.buildDay：
       済んだ物の印 → 最中 → 次 → 星の付いた一件 → 時刻の順の残り
       → 前日まで・時刻なし → 空き。升になるのは時刻か丸のあるものだけ（終日は板の上の一行 wholeLine、social の日付だけのものは下の一行）。
     大きさはどれも同じ3分の1（最中は塗りの地と下の縁の線、次は一段濃い地で見分ける）。升の背は字が決める（測らない）。
     評価はしない——遅れていても赤くせず、済んだ量は印が並ぶだけ（件数・割合・残りは言わない）。 */

  const timelineOn = () => store.get().settings.todoTimeline !== false;

  /** @param {{day:string, plans:object[], prev:object[]}} o  plans＝social の時刻のある予定、prev＝前日までのやること、met＝丸で済ませた social の会（今日だけ） */
  function timeline(rows, { day, plans, prev, met = [] }) {
    const P = KN.plan, s = store.get().settings, isToday = day === todayKey();
    const done = store.get().todos.filter((t) => doneOn(t, day));
    /* 今日を見ているときだけ「いま」を渡す：まだの時刻なしが、いまから先へ並ぶ。 */
    const plan = P.buildDay(day, rows.concat(done), { start: s.dayStart, end: s.dayEnd, now: isToday ? planNow() : null });
    /* **今日は、済ませたものを升の板から外す**（頭の印へ。終わったことが視界を邪魔しない）。ほかの日は、その日の記録として板の中に。 */
    const closedIt = (it) => it.todo.done || it.todo.archived;
    const doneItems = isToday ? [...plan.items.filter(closedIt), ...met.map((x) => ({ social: x, at: x.time, atMin: x.time ? P.toMin(x.time) : 0, todo: { title: x.title, done: true, doneAt: x.doneAt } }))] : [];
    const items = isToday ? plan.items.filter((it) => !closedIt(it)) : plan.items;
    const nowMin = isToday ? P.toMin(KN.util.nowTime()) : null;
    /* 並べるもの。ほかの日に済ませたものは済ませた時刻の所へ。s＝social の自分の予定（長さを決めていなければ30分と見る）、p＝前日までのやること。 */
    const places = [
      ...plans.map((x, k) => ({ id: `s${k}`, atMin: P.toMin(x.time), untilMin: P.toMin(x.time) + (x.minutes || P.DEFAULT_MINUTES), known: !!x.minutes })),
      ...prev.map((t, k) => ({ id: `p${k}`, atMin: 0, loose: 1, star: t.flagged })),
      ...items.map((it, k) => (it.doneAtMin != null ? { id: k, atMin: it.doneAtMin, dot: true }
        : { id: k, atMin: it.atMin, untilMin: it.untilMin, known: !!Number(it.todo.minutes), star: it.todo.flagged && !closedIt(it),
          loose: it.fixed ? 0 : it.todo.part === "dusk" ? 3 : 2 })),
    ];
    /* 手順を押している用事は、終わりの時刻を過ぎても最中のまま——押している指の下で段が動かない。次の用事が始まるか、席を離れたら解く。 */
    const inHand = items.find((it) => `${day}:${it.todo.id}` === subsTicked && it.fixed && !closedIt(it));
    const asOf = (min) => (inHand && min >= inHand.untilMin && !items.some((it) => it.fixed && it.atMin > inHand.atMin && it.atMin <= min) ? inHand.untilMin - 1 : min);
    const lay = (min) => KN.tlLayout.tiles(places, { now: asOf(min), end: plan.endMin, gaps: day >= todayKey() });
    const T = lay(nowMin);
    /* 時刻を過ぎた予定も social の約束も、板に残る（勝手にしまわない。どちらも、丸を押して完了）。 */
    const left = items.length + plans.length;
    /* 今日のぶんをみな済ませたら、板の幅の一枚（restRow）。前日までのものが残っていれば出さない。 */
    const rest = isToday && !left && !prev.length && doneItems.some((it) => it.todo.done || it.todo.trace)
      ? restOf(nowMin, plan.endMin) : null;
    if (rest && restLeft > 0) rest.fresh = true;   // いま最後の一件を済ませた（開いただけなら咲くのは arrive）
    if (isToday) restLeft = left + prev.length;

    const sec = node(html`<div class="tl is-tiles${rest ? " is-rest" : ""}"><ol class="tl-list js-tl"></ol></div>`);
    const list = KN.keep.box(sec.querySelector(".js-tl"));
    if (isToday && !doneItems.length) doneOpen = false;
    if (doneItems.length) sec.prepend(...doneMarks(doneItems));
    const put = (el) => {
      list.append(el);
      /* 開いた手順は升に押しこまず、下に板の幅で。升と枠でひと続き（升の下の縁だけ開け、隙間は升の地で埋める。中も升の地）。
         頭は絵・題・⌃で、どこを押しても閉じる。 */
      const ol = el.querySelector(":scope > .tl-subs");
      if (!ol) return;
      const title = el.querySelector(".item-name").textContent;
      const top = node(html`<li class="tl-subs-of"><button type="button" aria-expanded="true" aria-label="${title} の手順を閉じる"><span class="tl-subs-ico" aria-hidden="true"></span><span class="tl-subs-title">${title}</span>${icon("chevron")}</button></li>`);
      top.querySelector(".tl-subs-ico").append(...[...el.querySelector(".tl-ico").childNodes].map((n) => n.cloneNode(true)));
      top.firstElementChild.addEventListener("click", () => under.previousElementSibling.querySelector(".tl-subs-chip").click());
      ol.prepend(top);
      /* 役の色は升と同じ（--t-bg ほか。css の .tl-under。最中だけ紙）。 */
      const roles = [...el.classList].filter((c) => /^is-(live|next|star|ev|past|done)$/.test(c));
      const under = node(html`<li class="tl-under ${roles.join(" ")}" data-flip=":u${el.dataset.todoId}"></li>`);
      under.append(ol);
      el.append(node(html`<i class="tl-frame" aria-hidden="true"></i>`));
      list.append(KN.keep.like(under, el));
    };
    const tileAt = (k, role = "") => {
      if (k[0] === "s") return planRow(plans[k.slice(1)], { role, now: nowMin, past: T.past.includes(k) });
      if (k[0] === "p") return prevRow(prev[k.slice(1)], role);
      return tileRow(items[k], day, { role, now: nowMin, past: T.past.includes(k) && !closedIt(items[k]) });
    };
    const fill = fillableDay(day, rows) ? fillButton(day) : null;
    if (hours && !rest) return hourBoard({ sec, list, day, items, plans, T, tileAt, put, fill, nowMin, endMin: plan.endMin, startMin: P.toMin(s.dayStart || "07:00"), lay });
    if (rest) put(restRow(rest));
    /* 席は時刻が決める（最中・次・星は色だけ）。空きはその時刻の所へ。 */
    const gap = !rest && places.length ? T.gap : null;   // みな済ませた日・何も無い日は言わない
    const free = gap || fill ? freeRow(freeTile(gap, nowMin, fill), day, gap && gap.at !== nowMin ? gap.at : null) : null;
    const roleOf = (k) => (k === T.live ? "live" : k === T.next ? "next" : T.stars.includes(k) ? "star" : "");
    let waiting = free;
    T.order.forEach((k) => {
      if (gap && waiting && k === gap.before) { put(waiting); waiting = null; }
      put(tileAt(k, roleOf(k)));
    });
    if (gap && waiting) { put(waiting); waiting = null; }
    [...T.prev, ...T.loose, ...T.last].forEach((k) => put(tileAt(k, roleOf(k))));
    if (waiting) put(waiting);   // 空きを言わず「自動配置」だけの日は、板の終わり

    /* 分の拍（paintNowAll）：残りの字（空き・あと）と過ぎた長さを直す。最中・次・空きが替わる拍なら true（組み直す）。 */
    wireDrag(list, day);
    return KN.keep.box(sec, isToday && ((el, min) => {
      paintLeft(el, min);
      const run = el.querySelector(".tl-list .tl-run");
      if (run) KN.util.setVar(run, "--run", runOf(String(T.live)[0] === "s" ? spanOf(plans[String(T.live).slice(1)]) : items[T.live], min));
      return lay(min).key !== T.key;
    }));
  }

  const paintLeft = (el, min) => el.querySelectorAll(".tl-list [data-left]").forEach((e) => { e.textContent = leftOf(e.dataset.say, e.dataset.left - min); });

  /** 時刻の高さに並べた今日の面（スケジュール）。時刻のある升だけが物差し（openRule と同じ 1分＝1px・同じ列）の上に立ち、
      時刻の無いものは、その下に升のまま——決めていない用事に時刻を言い切らない。升は同じ物なので、紙・丸・小窓・運ぶ手つきも同じ。 */
  function hourBoard({ sec, list, day, items, plans, T, tileAt, put, fill, nowMin, endMin, startMin, lay }) {
    const P = KN.plan, isToday = nowMin != null, floor = (m) => Math.floor(m / 60) * 60;
    const at = [...plans.map((x, k) => ({ id: `s${k}`, ...spanOf(x) })),
      ...items.map((it, k) => (it.fixed ? { id: k, atMin: it.atMin, untilMin: it.untilMin } : null)).filter(Boolean)];
    /* 今日は、いま（か、まだの用事のいちばん早いもの）から。ほかの日は一日の始まりから。終わりは一日の終わりまで、少なくとも6時間。 */
    const range = (min) => {
      const to = Math.min(1440, Math.ceil(Math.max(endMin || 0, (min || 0) + 60, ...at.map((x) => Math.max(x.untilMin, x.atMin + BLOCK_MIN))) / 60) * 60);
      return [Math.max(0, Math.min(floor(Math.min(isToday ? min : startMin, ...at.map((x) => x.atMin))), to - 360)), to];
    };
    const [from, to] = range(nowMin), on = new Set(at.map((x) => x.id));
    sec.classList.add("is-hours");
    list.style.setProperty("--span", String(to - from));
    for (let h = from; h < to; h += 60) { const li = freeRow(node(html`<li class="tl-hour" style="--at:${h - from}"><b aria-hidden="true">${h / 60}</b></li>`), day, h); list.append(li); }
    /* いまの札（線の上へ 21px）とかぶる時の数字（線の下 7〜24px）は出さない。 */
    const hush = (el, min) => el.querySelectorAll(".tl-hour").forEach((li, i) => { const gone = min - from - i * 60;
      li.classList.toggle("is-hush", isToday && gone > 6 && gone < 1 + 45 * (+document.documentElement.style.getPropertyValue("--fs-k") || 1)); });
    hush(list, nowMin);
    const nowEl = isToday ? node(html`<li class="tl-hour-now" aria-hidden="true" style="--at:${nowMin - from}"><b>${tlClock(P.toTime(nowMin))}</b></li>`) : null;
    if (nowEl) list.append(nowEl);
    const cells = new Map(KN.tlLayout.lanes(at.map((x) => ({ ...x, untilMin: Math.max(x.untilMin, x.atMin + BLOCK_MIN), known: true }))).map((c) => [c.id, c]));
    const role = (k) => (k === T.live ? "live" : k === T.next ? "next" : T.stars.includes(k) ? "star" : "");   // 升の面と同じ役の色
    const line = 19.5 * (+document.documentElement.style.getPropertyValue("--fs-k") || 1);   // 二行からの題の一行（css の .is-deep と同じ）
    [...at].sort((a, b) => a.atMin - b.atMin).forEach((x) => {
      const li = tileAt(x.id, role(x.id)), c = cells.get(x.id), h = Math.min(to - x.atMin, Math.max(BLOCK_MIN, x.untilMin - x.atMin)) - 2;
      li.querySelectorAll(":scope > .tl-subs, .tl-run").forEach((e) => e.remove());   // 過ぎた長さは いまの線が言う。手順は紙で（下へ開くと、用事から離れる）
      li.classList.add("is-at");
      if (c.of > 1) li.classList.add("is-thin");
      const n = Math.floor((Math.max(h - 16, 26) - 3) / line);   // 丈に入る題の行数。長い題は、時刻の行より先に続きを見せる（時刻は左の目盛りが言う）
      li.classList.toggle("is-deep", n > 1);
      li.style.cssText += `;--at:${x.atMin - from};--h:${h};--lane:${c.lane};--of:${c.of};--n:${Math.max(1, n)}`;
      list.append(li);
    });
    [...T.order, ...T.prev, ...T.loose, ...T.last].filter((k) => !on.has(k)).forEach((k) => put(tileAt(k, role(k))));
    if (fill) put(freeRow(freeTile(null, nowMin, fill), day, null));
    wireDrag(list, day);
    return KN.keep.box(sec, isToday && ((el, min) => {
      const line = el.querySelector(".tl-hour-now");
      paintLeft(el, min);
      KN.util.setVar(line, "--at", String(min - from));
      line.firstChild.textContent = tlClock(P.toTime(min));
      hush(el, min);
      return lay(min).key !== T.key || range(min).join() !== `${from},${to}`;
    }));
  }

  function fillButton(day) {
    const b = node(html`<button type="button" class="tl-fill js-fill">自動配置</button>`);
    b.addEventListener("click", () => { haptic(); fillSheet(day); });
    KN.ui.holdMenu(b);   // 押さえても、下の空きの小窓（freeRow）は出さない
    return b;
  }

  /** 開いて見ているあいだの分の拍。最中も次も替わらなければ字と一本だけ（組み直すと、読んでいる途中で升が動く）。
      替わったら組み直す（升は flipRows が滑らせる）。 */
  function paintNowAll() {
    const min = KN.plan.toMin(KN.util.nowTime());
    let moved = false;
    root.querySelectorAll(".day-slide:not(.is-peek) :is(.tl, .day-strip, .wk-evs)").forEach((el) => { const at = KN.keep.now(el); if (at) moved = at(el, min) || moved; });
    if (moved) { sheetSig = null; render(); }
  }

  /* 拍は**分の変わり目**にそろえる（30秒ごとだと、時計が変わってから最大30秒、前の分のまま残る）。 */
  const nowTick = () => setTimeout(() => {
    nowTick();
    if (!root || document.hidden) return;
    if (!root.offsetParent && root.offsetHeight === 0) return;   // 別のタブを見ている
    if (tlDrag) return;   // 運んでいる最中は触らない
    paintNowAll();
  }, 60000 - (Date.now() % 60000) + 250);
  nowTick();

  /* **戻ってきたら、すぐ一度。** 組み直しも頼む：分が変わっていれば、時刻を決めていないものの長さの見込みも変わる。
     読み込みの pageshow でも来るが、変わっていなければ紙はそのまま（sheetDigest）。 */
  function wakeNow() {
    if (!root || document.visibilityState !== "visible") return;
    if (!root.offsetParent && root.offsetHeight === 0) return;
    if (tlDrag) return;
    refoldSubs();
    render();
    paintNowAll();
  }
  document.addEventListener("visibilitychange", wakeNow);
  window.addEventListener("pageshow", wakeNow);

  /* ---------------- つまんで、置きなおす ----------------

     升の並びでは、指の高さが時刻にならない。だから運ぶあいだだけ、升が**一日の物差し**（.tl-rule）の上へ並び直る——1分＝1px、
     指の高さがそのまま時刻。離せば升へ戻る。落とせる先：

       ① **物差し** … 始まりの時刻。どこでも置ける（重なってよい）。用事の端の近くはそこへ吸いつく（tl-layout の snap）。
       ② **週の帯の日** … 日付を変える（時刻は持ったまま）。
       ③ **物差しの下の「日付なし」** … 日付と時刻を手放す。「日付なし」の欄の中から持ち上げたら、欄の中では並べ替え。
       ④ **ゴミ箱**（運ぶあいだ＋が変わる）… 消す（取り消せる）。
       ⑤ **日の行**（週の面だけ。物差しは開かない）… 日付を変える（時刻は持ったまま）。

     時刻のある升の右下の角から持ち上げたら、始まりはそのままで、終わり（＝長さ）が指につく。
     持ち上げて動かさなければ、どこを押さえていても升の小窓。 */

  /* これだけ押さえたら持ち上がる・その前にこれ以上動いたら、ただのスクロール（KN.gesture）。 */
  const { HOLD: DRAG_HOLD, HOLD_SLOP: DRAG_SLOP } = KN.gesture;
  const CORNER = 44;       // 長さを引く角（升の右下）
  const RULE_PX = 1;       // 物差しの 1分ぶんの px
  const BLOCK_MIN = 28;    // 塊の最低の丈（題の一行が入る）
  const RULE_EDGE = 56;    // 物差しの端。ここへ入ると物差しが送られる（深いほど速く）——画面の外の時刻へも運べるように
  /* 日付なしの欄の中で運ぶあいだ、紙を送る帯の厚みと、ひと呼吸あたりの送り幅。 */
  const EDGE_BAND = 84;
  const EDGE_MAX = 17;

  /* 一覧のドラッグ（下の reorder まわり）にも同じ名前の札があるので、
     こちらは今日の面のものだと分かる名前にします。 */
  let tlDrag = null;

  /** 週の面で運べる升・またがる予定の帯か。期限の升（やる日ではない）・くり返しの過ぎた回（決まりを前へたどって引いただけ）・
      読むだけの写しは、押さえても小窓だけ。 */
  const WK_UP = ":is(.wk-ev, .wk-band)[data-id]";
  const wkCarries = (b) => {
    const t = !store.replica() && !b.matches(".is-due") && store.getTodo(b.dataset.id), at = b.closest(".wk-evs");
    return !!t && !t.trace && !(t.repeat && (!at || at.dataset.day < todayKey()));
  };
  /** 帯のどの日を押さえたか。 */
  const wkDayAt = (list, y) => { const c = [...list.querySelectorAll(".wk-card")].find((e) => { const r = e.getBoundingClientRect(); return y >= r.top && y < r.bottom; }); return c && c.dataset.day; };

  /** @param {string|null} [day] 板の日（日付なしの欄は null）。週の面（.wk）では、升の居る行の日。 */
  function wireDrag(list, day) {
    const week = list.classList.contains("wk");
    list.addEventListener("pointerdown", (e) => {
      if (tlDrag) return;
      if (e.pointerType === "mouse" ? e.button !== 0 : KN.motion.rolling(e.target)) return;
      /* 掴めないのは**印だけ**。題の乗っているところ自体が button なので、
         button 全部を外すと掴む道がどこにも無くなる。掴んで欲しくないのは、
         押したら別のことが起きる小さな丸——それだけ。 */
      if (e.target.closest(".check, .fav, .tl-subs-chip, .tl-subs, .tl-doneat, .tl-move")) return;
      const row = e.target.closest(week ? WK_UP : ".tl-row:not(.is-social)");
      /* 済ませたあとでも持てます——開始時刻がわかってから、事後的に
         リスケすることがあるので。止めていたのはここ一行だけでした。 */
      if (!row || (week && !wkCarries(row))) return;

      const id = row.dataset.todoId || row.dataset.id, at = !week ? day : row.matches(".wk-band") ? wkDayAt(list, e.clientY) : row.closest(".wk-evs").dataset.day;
      const x0 = e.clientX, y0 = e.clientY, pid = e.pointerId, r = lineOf(row).getBoundingClientRect();
      const corner = row.dataset.at != null && x0 >= r.right - CORNER && y0 >= r.bottom - Math.min(CORNER, r.height / 2);   // 低い塊（スケジュール）は下の半分
      /* 持ち上がるのは長押しの途中。iPhone は触れる前の音を出さないので、音の口は今開ける。 */
      KN.motion.wakeSound();
      let timer = setTimeout(() => { timer = null; KN.motion.take(null, pid); lift(row, id, list, at, { x0, y0, corner }); }, DRAG_HOLD);

      /* 待つあいだの見張りは document で。横に払うと day-swipe.js が外枠でポインタを捕まえ、一覧まで降りて
         こない（長押しの時計が止まらず、払い終わったあとに升が持ち上がる）。 */
      const cancel = () => {
        if (timer) { clearTimeout(timer); timer = null; }
        document.removeEventListener("pointermove", moved);
        document.removeEventListener("pointerup", cancel);
        document.removeEventListener("pointercancel", cancel);
      };
      const moved = (ev) => {
        if (ev.pointerId !== pid || !timer) return;
        if (Math.abs(ev.clientX - x0) > DRAG_SLOP || Math.abs(ev.clientY - y0) > DRAG_SLOP) cancel();
      };
      document.addEventListener("pointermove", moved);
      document.addEventListener("pointerup", cancel);
      document.addEventListener("pointercancel", cancel);
    });
  }

  /** 持ち上げる。升はその場で浮くだけ。動かしたら物差しが開く（openRule）。週の面では、指の下の日の行が灯る（weekAim）。 */
  function lift(row, id, list, day, { x0, y0, corner }) {
    const t = store.getTodo(id);
    if (!t || !row.isConnected) return;   // 待つあいだに消えた・組み直された
    const someday = list.classList.contains("tl-someday");
    /* 日付なしの欄から運ぶときの落とし先は、見えている日（日付もその日になる）。板の無い空の日にも置ける。 */
    const sec = root && root.querySelector(".day-slide:not(.is-peek) .todo-day");
    const d = tlDrag = { id, row, list, sec, someday, week: row.matches(WK_UP), day: someday ? shownDay() : day, len: KN.plan.minutesOf(t), known: !!t.minutes,
      start: t.time ? KN.plan.toMin(t.time) : null, size: !!(corner && t.time), target: null, x0, y0, x: x0, y: y0, moved: false, rule: null };
    KN.motion.fire("lift");
    row.classList.add("is-lifted");
    if (d.size) row.classList.add("is-corner");
    list.classList.add("is-dragging");
    /* 持ち上がるまでの0.38秒で、もう選ばれていることがあります。 */
    try { const s = window.getSelection(); if (s) s.removeAllRanges(); } catch (_) { }

    /* 運び終えた指は、離したところで click も起こします。本文は押すと
       詳細が開くので、そのままだと**置きなおすたびに詳細が開いて**
       いました。この一回だけ、止めます。 */
    const eatClick = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
    list.addEventListener("click", eatClick, { capture: true, once: true });
    d.eatClick = eatClick;

    /* 小さな札（絵・長さ・題）。物差しの上では塊が指についてくるので、出すのは物差しの外（暦・ゴミ箱・日付なし）へ出たときと、
       日付なしの欄の中で運ぶあいだ。 */
    const gb = row.getBoundingClientRect(), mark0 = row.querySelector(".tl-ico").firstElementChild;
    const title0 = d.week ? t.title : (row.querySelector(".item-name") || row).textContent.trim(), span0 = t.minutes ? KN.plan.humanSpan(t.minutes) : "";
    const ghost = d.ghost = node(html`
      <div class="tl-ghost" style="--cat:${tlColorOf(t)}">
        <span class="tl-ghost-mark"></span>
        <span class="tl-ghost-body">
          ${span0 ? html`<span class="tl-ghost-when">${span0}</span>` : ""}
          <span class="tl-ghost-title">${title0}</span>
        </span>
      </div>
    `);
    if (mark0) ghost.querySelector(".tl-ghost-mark").append(mark0.cloneNode(true));
    if (someday) {
      /* 欄の中では、札は左の列に重ねて浮かす（持ち上げた拍に横へ跳ばない）。縦だけ指につく。 */
      ghost.style.left = Math.round(gb.left + parseFloat(getComputedStyle(row.querySelector(".tl-item")).paddingLeft) - 11) + "px";
      ghost.style.top = gb.top + gb.height / 2 - 22 + "px";
    } else ghost.hidden = true;
    document.body.append(ghost);
    /* **＋ が、赤いゴミ箱に変わります。** 運んでいるあいだだけ。落とせば
       消えますが、**必ず取り消せます**（store.removeTodo が戻す手を返す）。 */
    const dock = document.getElementById("dock");
    if (dock && !dock.hidden && !d.size) {
      const trash = node(html`<span class="tl-trash" aria-hidden="true">${icon("trash")}</span>`);
      (dock.querySelector(".quick-add") || dock).append(trash);
      dock.classList.add("is-trash");
      d.trash = trash;
      d.dock = dock;
    }

    d.scroller = KN.app.scrollerOf(list.closest(".screen")) || document.scrollingElement;
    d.raf = requestAnimationFrame(edgeScroll);

    const move = (ev) => {
      if (!tlDrag) return;
      /* 「動かした」と言えるのは、狙いが変わるだけ動いてから。指は置いた
         ままでも数px揺れるので、その揺れで時刻が書き換わっては困ります。 */
      if (Math.abs(ev.clientY - d.y0) > DRAG_SLOP || Math.abs(ev.clientX - d.x0) > DRAG_SLOP) d.moved = true;
      if (d.moved && d.menu) { d.menu.close(); d.menu = null; }   // 動かしたら、運ぶほう
      d.x = ev.clientX; d.y = ev.clientY;
      aim();
    };
    /* 運ぶあいだ画面を送らせない。止めるのは pointermove ではなく touchmove——止めそこねると
       pointercancel が来て、触れているのに運びが終わる（touch-action は始まった指には効かない）。 */
    const hold = (ev) => { if (tlDrag) ev.preventDefault(); };
    const off = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("touchmove", hold);
      document.removeEventListener("pointerup", done);
      document.removeEventListener("pointercancel", give);
    };
    const done = () => { off(); drop(true); };
    /* 取り上げられたときは、**置きません**。指を離していないのだから、
       まだどこへ置くとも言っていません。 */
    const give = () => { off(); drop(false); };
    document.addEventListener("pointermove", move);
    document.addEventListener("touchmove", hold, { passive: false });
    document.addEventListener("pointerup", done);
    document.addEventListener("pointercancel", give);
    /* 持ち上げたまま止まっていれば、升の小窓（並べ替えと同じ。reorder.js の lift）。 */
    d.wait = setTimeout(() => { if (tlDrag === d && !d.moved) d.menu = KN.ui.openRowMenu(row, true); }, KN.gesture.PEEK);
  }

  /** 紙の見えている縦の幅：上の帯（今日｜週｜月）の下から、下の帯の上まで（左の列の幅では画面の底）。 */
  function openBand(sc) {
    const sheet = sc.getBoundingClientRect(), faces = root.querySelector(".wk-faces"), bar = document.getElementById("tabbar"), bb = bar && bar.getBoundingClientRect();
    return { top: Math.max(sheet.top, faces ? faces.getBoundingClientRect().bottom : 0),
      low: Math.min(sheet.bottom, innerHeight, bb && bb.height && bb.width > bb.height ? bb.top : Infinity) };
  }

  /** 週の面：指の下の日の行。もとの日は灯さない（離せば元のまま）。過ぎた日の行に出るのは予定だけなので、やることは置けない
      （置くと、離した所から消える）。またがる予定は、押さえた日が指につき、着く日が全部灯る。 */
  function weekAim(d, over) {
    const { top, low } = openBand(d.scroller), t = store.getTodo(d.id), U = KN.util;
    const cards = d.y >= top && d.y < low ? [...root.querySelectorAll(".day-slide:not(.is-peek) .wk-card")] : [];
    const row = cards.find((c) => over(c)), day = row ? row.dataset.day : null;
    const ok = day && t && d.day && day !== d.day && (t.kind === "event" || day >= todayKey());
    if (ok) {
      const by = t.endDay ? U.daysUntil(day) - U.daysUntil(d.day) : 0, from = t.endDay ? U.shiftDay(t.due, by) : day, to = t.endDay ? U.shiftDay(t.endDay, by) : day;
      cards.forEach((c) => c.classList.toggle("is-aim", c.dataset.day >= from && c.dataset.day <= to));
      d.target = { kind: "day", day: from, row: true };
    }
    if (ok && d.said !== day) KN.motion.fire("turn");
    d.said = ok ? day : null;
  }

  /* ---------------- 物差し ----------------

     時刻のある升が、その時刻の高さへ並び直る。もとの時刻が指の下に来るように開く（動かし始めで時刻が跳ばない）。時刻の無い用事は、
     いまを板の頭に。置くのは画面（.screen）の中の一枚——紙が組み直されても、指の下は変わらない。 */
  function openRule(d) {
    const L = KN.tlLayout, col = d.sec.getBoundingClientRect(), host = root.getBoundingClientRect(), { top, low } = openBand(d.scroller);
    /* 塊：時刻のある升。短い用事も題の一行ぶんは要るので、列は見た目の丈で分ける。 */
    const from = [...d.sec.querySelectorAll(".tl-tile[data-at]")].filter((el) => el !== d.row);
    const cells = new Map(L.lanes(from.map((el, id) => ({ id, atMin: +el.dataset.at, untilMin: Math.max(+el.dataset.until, +el.dataset.at + BLOCK_MIN), known: true }))).map((c) => [c.id, c]));
    const block = (el, cls, at, len, c) => {
      const b = node(html`<div class="tl-rb ${cls}" style="--at:${at};--h:${Math.max(BLOCK_MIN, len)};--lane:${c ? c.lane : 0};--of:${c ? c.of : 1}"><span class="tl-ico"></span><span class="tl-rb-name">${(el.querySelector(".item-name") || el).textContent}</span></div>`);
      const m = el.querySelector(".tl-ico");
      if (m && m.firstElementChild) b.firstElementChild.append(m.firstElementChild.cloneNode(true));
      return b;
    };
    const tone = (el) => ["is-live", "is-star", "is-ev", "is-past", "is-done"].filter((c) => el.matches(`.${c}`)).join(" ");
    const now = d.day === todayKey() ? KN.plan.toMin(KN.util.nowTime()) : null;
    const el = node(html`
      <div class="tl-rule" aria-hidden="true">
        <div class="tl-rule-win"><div class="tl-rule-day">
          ${Array.from({ length: 25 }, (_, h) => html`<i class="tl-rule-h" style="--at:${h * 60}">${h}</i>`)}
          ${now == null ? "" : html`<i class="tl-rule-now" style="--at:${now}"><b>${tlClock(KN.plan.toTime(now))}</b></i>`}
        </div></div>
        ${d.size ? "" : html`<div class="tl-rule-any">日付なし</div>`}
      </div>`);
    const dayEl = el.querySelector(".tl-rule-day"), pairs = from.map((x, id) => [block(x, tone(x), +x.dataset.at, +x.dataset.until - x.dataset.at - 2, cells.get(id)), x]);
    if (d.start != null && !d.size) dayEl.append(node(html`<i class="tl-rule-was" style="--at:${d.start};--h:${Math.max(BLOCK_MIN, d.len) - 2}"></i>`));
    const up = block(d.row, `${tone(d.row)} is-up${d.size ? " is-size" : ""}`, d.start || 0, d.len - 2), flag = node(html`<b class="tl-rule-flag"></b>`);
    up.append(flag);
    dayEl.append(...pairs.map(([b]) => b), up);
    const lifted = d.row.getBoundingClientRect();
    Object.assign(el.style, { left: `${col.left - host.left}px`, top: `${top - host.top}px`, width: `${col.width}px`, height: `${low - top}px` });
    root.append(el);
    const win = el.querySelector(".tl-rule-win"), wb = win.getBoundingClientRect(), h = Math.max(BLOCK_MIN, d.len * RULE_PX);
    /* 用事の端：動かす塊の頭が、ほかの終わりか、ほかの始まりの手前に。もとの時刻へも戻れる。 */
    const ends = from.flatMap((x) => (d.size ? [+x.dataset.at] : [+x.dataset.until, ...(d.known ? [x.dataset.at - d.len] : [])]));
    const R = d.rule = { el, dayEl, up, flag, pairs, now, left: wb.left, right: wb.right, top: wb.top, h: wb.height, low, y0: d.y,
      grab: d.size || d.start == null ? 0 : Math.min(1, Math.max(0, (d.y0 - lifted.top) / lifted.height)) * h,
      stops: d.start == null || d.size ? ends : ends.concat(d.start), hours: [...dayEl.querySelectorAll(".tl-rule-h")], said: null };
    const y = d.y0 - R.top, open = now == null ? Math.min(9 * 60, ...from.map((x) => +x.dataset.at)) : now;
    R.t0 = d.start == null ? Math.max(0, Math.min(24 * 60 - R.h, open - RULE_EDGE)) : (d.size ? d.start + d.len : d.start + R.grab) - y;
    R.min = Math.min(0, R.t0);
    R.max = Math.max(24 * 60 - R.h, R.t0);
    d.row.classList.remove("is-corner");
    ruleAim(d);
    if (KN.motion.still()) return;
    /* 升の居た所から、時刻の高さへ。測るのは先に、まとめて。 */
    const k = { duration: KN.motion.ms("--m-settle"), easing: KN.motion.ease("--ease-settle") }, all = [...pairs, [up, d.row]];
    const to = all.map(([b]) => b.getBoundingClientRect()), was = all.map(([, x]) => x.getBoundingClientRect());
    all.forEach(([b], i) => {
      const a = was[i], z = to[i];
      b.animate([{ translate: `${a.left - z.left}px ${a.top - z.top}px`, width: `${a.width}px`, height: `${a.height}px` }, { translate: "0 0", width: `${z.width}px`, height: `${z.height}px` }], k);
    });
  }

  /** 物差しの上の塊を、指の高さへ。狙う時刻（引いているなら長さ）を決める。inside … 指が物差しの上に居るか。 */
  function ruleAim(d, inside = true) {
    const R = d.rule, L = KN.tlLayout, P = KN.plan, raw = R.t0 + (d.y - R.top) / RULE_PX;
    R.dayEl.style.transform = `translateY(${(-R.t0 * RULE_PX).toFixed(1)}px)`;
    let at = d.start, len = d.len;
    if (d.size) {
      len = Math.max(5, Math.min(24 * 60 - at, L.snap(raw, R.stops) - at));
      d.target = { kind: "size", minutes: Math.round(len / 5) * 5 };
      len = d.target.minutes;
      KN.util.setVar(R.up, "--h", Math.max(BLOCK_MIN, len - 2));
      if (R.len !== len) {
        R.len = len;
        R.flagH = 0;   // 「1時間30分」は二行になる
        R.flag.innerHTML = `${P.humanSpan(len).replace("間", "間<wbr>")}<small>${tlClock(P.toTime((at + len) % 1440))}まで</small>`;
      }
    } else if (inside) {
      at = L.snap(raw - R.grab, R.stops);
      d.target = { kind: "time", at };
      KN.util.setVar(R.up, "--at", at);
      R.flag.textContent = tlClock(P.toTime(at));
    } else KN.util.setVar(R.up, "--at", d.start == null ? -999 : d.start);   // 物差しの外では、もとの所に
    R.up.classList.toggle("is-off", !inside && !d.size);
    const key = d.size ? at + len : at;
    if (inside && R.said !== key) {
      if (R.said != null && (key % 15 === 0 || R.stops.includes(key))) KN.motion.fire("turn");   // 15分の目と、用事の端をまたぐたび
      R.said = key;
    }
    /* 札は線の上（指に隠れない所）。物差しの頭では下へ返す。札の裏の「時」の字は消す（切れ端を残さない）。 */
    const fh = R.flagH || (R.flagH = R.flag.offsetHeight), line = d.size ? at + Math.max(BLOCK_MIN, len) : at, under = !d.size && line - R.t0 < fh;
    R.flag.classList.toggle("is-under", under);
    const a = under ? line : line - fh, z = under ? line + fh : line;
    const cut = (h, p, q) => h * 60 + 26 > p && h * 60 + 4 < q;
    R.hours.forEach((x, i) => x.classList.toggle("is-cut", (inside && cut(i, a, z)) || (R.now != null && cut(i, R.now - 22, R.now))));
  }

  /** 札（物差しの外で、いま何を運んでいるか）。指の上に、腹に隠れないように。 */
  function moveGhost(d, show) {
    const g = d.ghost;
    if (g.hidden === show) g.hidden = !show;
    if (!show) return;
    if (d.someday && !d.rule) { g.style.transform = `translateY(${(d.y - d.y0).toFixed(1)}px)`; return; }
    const w = d.ghostW || (d.ghostW = g.offsetWidth);
    Object.assign(g.style, { transform: "none", left: `${Math.max(8, Math.min(innerWidth - w - 8, d.x - w / 2)).toFixed(1)}px`, top: `${(d.y - 78).toFixed(1)}px` });
  }

  /** 画面の端まで運んだら、その向きへ送る（指は画面から出られない）。物差しなら物差しを、日付なしの欄の中・週の面なら紙を。
      端に近いほど速く——深く入るほど急いでいる、と読む。送ったあとは狙いを取り直す（中身が指の下で動いたので）。 */
  function edgeScroll(ts) {
    const d = tlDrag;
    if (!d) return;
    const dt = Math.min(3, (ts - (d.ts || ts)) / 16.7), R = d.rule, sc = d.scroller;
    d.ts = ts;
    if (R) {
      const y = d.y - R.top, on = d.x >= R.left && d.x <= R.right && y >= 0 && y <= R.h;
      const v = !on ? 0 : y < RULE_EDGE && d.y < R.y0 ? y - RULE_EDGE : y > R.h - RULE_EDGE && d.y > R.y0 ? y - R.h + RULE_EDGE : 0;
      const t0 = Math.max(R.min, Math.min(R.max, R.t0 + v / 8 * dt));
      if (v && t0 !== R.t0) { R.t0 = t0; ruleAim(d); }
    } else if (d.week && d.moved && sc) {
      /* 見えている帯の中だけ・動かした向きへだけ（上の暦と下のゴミ箱は置く所なので、そこに居るあいだは送らない）。端数は自分で持つ
         （iPhone は scrollTop を整数に切り捨て、ゆっくりの送りが止まる）。 */
      const { top, low } = openBand(sc), y = d.y - top, h = low - top;
      const v = y < 0 || y > h ? 0 : y < RULE_EDGE && d.y < d.y0 ? y - RULE_EDGE : y > h - RULE_EDGE && d.y > d.y0 ? y - h + RULE_EDGE : 0;
      if (v) {
        const was = sc.scrollTop;
        d.sy = Math.max(0, Math.min(sc.scrollHeight - sc.clientHeight, (d.sy == null ? was : d.sy) + v / 8 * dt));
        sc.scrollTop = d.sy;
        if (sc.scrollTop !== was) aim();
      } else d.sy = null;
    } else if (d.someday && d.moved && sc) {
      const b = sc.getBoundingClientRect();
      const v = d.y < b.top + EDGE_BAND ? -(b.top + EDGE_BAND - d.y) / EDGE_BAND : d.y > b.bottom - EDGE_BAND ? (d.y - (b.bottom - EDGE_BAND)) / EDGE_BAND : 0;
      if (v) {
        const was = sc.scrollTop;
        sc.scrollTop = was + Math.sign(v) * Math.max(2, Math.min(1, Math.abs(v)) * EDGE_MAX);
        if (sc.scrollTop !== was) aim();
      }
    }
    d.raf = requestAnimationFrame(edgeScroll);
  }

  /** いま指の下にあるのは、どの置き場か。 */
  function aim() {
    const d = tlDrag;
    if (!d || !d.moved) return;   // 持っただけでは何も指さない
    const { x, y } = d, over = (el, pad = 0) => {
      const b = el && el.getBoundingClientRect();
      return !!b && b.width > 0 && b.height > 0 && x >= b.left - pad && x <= b.right + pad && y >= b.top - pad && y <= b.bottom + pad;
    };
    if (d.size) { if (!d.rule) openRule(d); else ruleAim(d); return; }
    root.querySelectorAll(".is-aim").forEach((el) => el.classList.remove("is-aim", "is-aim-before"));
    if (els.cal) els.cal.querySelectorAll(".is-drop").forEach((el) => el.classList.remove("is-drop"));
    d.target = null;

    const someday = root.querySelector(".tl-someday-sec");
    /* 物差しを開くのは、升を動かしたとき。日付なしの欄からは、欄を出て日の板へ入ったとき（欄の中は並べ替え）。 */
    if (!d.rule && d.sec) {
      const c = d.sec.getBoundingClientRect(), s = someday ? someday.getBoundingClientRect() : null, own = s && s.left < c.right && s.right > c.left;
      if (!d.someday || (x >= c.left && x <= c.right && y >= d.scroller.getBoundingClientRect().top && (!own || y < s.top))) openRule(d);
    }
    const R = d.rule;

    /* ゴミ箱と週の帯の日を先に見る（物差しの外にあって、物差しより手前）。 */
    const trash = over(d.trash, 8);
    if (d.trash) d.trash.classList.toggle("is-armed", trash);
    const cell = !trash && els.cal && [...els.cal.querySelectorAll(".cal-day")].find((c) => over(c));
    if (trash) d.target = { kind: "trash" };
    else if (cell && cell.dataset.day) { cell.classList.add("is-drop"); d.target = { kind: "day", day: cell.dataset.day }; }

    const strip = R && R.el.querySelector(".tl-rule-any"), out = !d.target && R && over(strip);
    if (R) strip.classList.toggle("is-aim", !!out);
    if (out || (!d.target && R && !d.someday && over(someday) && !over(R.el))) {   // 欄が隣の段に見えていれば、欄そのものへも
      if (!out) someday.classList.add("is-aim");
      if (!d.someday) d.target = { kind: "someday" };
    } else if (!d.target && R && x >= R.left && x <= R.right && y >= R.top && y <= R.top + R.h) {
      ruleAim(d);
      moveGhost(d, false);
      return;
    } else if (!d.target && !R && d.someday) {
      /* 欄の中の並べ替え。 */
      const b = d.list.getBoundingClientRect();
      if (y >= b.top && y <= b.bottom) {
        const mine = [...d.list.querySelectorAll(".tl-row")].filter((r) => r !== d.row);
        const before = mine.find((r) => { const rb = r.getBoundingClientRect(); return y < rb.top + rb.height / 2; }) || null;
        const anchor = before || mine[mine.length - 1];
        if (anchor) {
          anchor.classList.add("is-aim");
          anchor.classList.toggle("is-aim-before", !!before);
          d.target = { kind: "someday-order", id: anchor.dataset.todoId, before: !!before };
        }
      }
    }
    if (d.week) { d.row.classList.add("is-off"); if (!d.target) weekAim(d, over); }
    if (R) ruleAim(d, false);
    moveGhost(d, true);
  }

  /** くり返しは紙と同じく範囲を訊いてから直す（store.editRepeating）。訊かずに書くと、「今日だけ」のつもりの一手が先の日まで
      動き、やる日ならあいだの回が消える。閉じれば何も変えない。on … 動かす回の日。all … 以降すべての直し（言えなければ null。
      そのときは訊かず、この回だけ）。 */
  function askScope(t, on, one, all, say) {
    const go = (scope) => {
      const undo = store.editRepeating(t.id, scope === "this" ? one : all, null, scope, on);
      KN.motion.fire("save");
      KN.ui.toast(`「${t.title}」を ${say}`, { action: { label: "元に戻す", onClick: undo } });
    };
    if (!all) { go("this"); return; }
    KN.ui.actionSheet([
      { label: "この回のみ", sub: formatDay(on), onPick: () => go("this") },
      { label: "この回以降すべて", onPick: () => go("future") },
    ], "変更する範囲");
  }
  const asksScope = (t) => t.repeat && t.due && !t.trace;

  /** つまんだ手を離したところ。
   *  @param {boolean} commit 置くかどうか。指を離したなら true。
   *    ブラウザに指の追跡を取り上げられた（pointercancel）ときは false
   *    ——**離していないのだから、まだどこへ置くとも言っていません。** */
  function drop(commit) {
    const d = tlDrag;
    tlDrag = null;
    if (!d) return;
    if (commit) KN.motion.fire("drop");
    clearTimeout(d.wait);
    if (d.raf) cancelAnimationFrame(d.raf);
    d.row.classList.remove("is-lifted", "is-corner", "is-off");
    d.list.classList.remove("is-dragging");
    root.querySelectorAll(".is-aim").forEach((el) => el.classList.remove("is-aim", "is-aim-before"));
    const gone = commit && d.moved && d.target && ["trash", "day"].includes(d.target.kind) && !d.target.row;
    /* 離したら升へ戻る：物差しに見えていた塊の所から、それぞれの升へ滑る（flipRows の __from）。 */
    if (d.rule) {
      const { el, pairs, up, top, h } = d.rule;
      [...pairs, [up, d.row]].forEach(([b, tileEl]) => {
        const r = b.getBoundingClientRect();
        if (r.bottom > top && r.top < top + h && !(tileEl === d.row && (gone || up.matches(".is-off")))) tileEl.__from = r;
      });
      el.remove();
    }
    const g = d.ghost;
    if (g.hidden) g.remove();
    else {
      const t = store.getTodo(d.id), lands = d.week && commit && d.target && d.target.row && t && !t.repeat;   // くり返しは範囲を訊いてから
      if ((d.someday || lands) && !gone) d.row.__from = g.getBoundingClientRect();
      if (lands && d.row.matches(".wk-ev")) d.row.dataset.flip = `${d.target.day}:${d.id}`;   // 升の札は日ごと。着く日の札にして、離した所から滑らせる
      g.classList.add("is-down");
      if (gone) g.classList.add("is-in");
      setTimeout(() => g.remove(), KN.motion.ms("--m-state"));
    }
    if (d.trash) d.trash.remove();
    if (d.dock) d.dock.classList.remove("is-trash");
    /* click は離した直後に来ます。来なかったぶんは、ここで片づけます
       ——置いたままだと、次にどこかを押したときに食べてしまいます。 */
    if (d.eatClick) setTimeout(() => d.list.removeEventListener("click", d.eatClick, true), 0);
    if (els.cal) els.cal.querySelectorAll(".is-drop").forEach((el) => el.classList.remove("is-drop"));
    const t = store.getTodo(d.id);
    /* X3：持ち上げて動かさずに離した＝その升の小窓（角を押さえていても）。 */
    if (commit && t && !d.moved) {
      if (d.menu) return;   // もう出ている
      render();
      const r = root.querySelector(d.week ? `.wk [data-flip="${d.row.dataset.flip}"]` : `.tl-row[data-todo-id="${d.id}"]`);
      if (r) KN.ui.openRowMenu(r);
      return;
    }
    if (!commit || !d.target || !t) { render(); return; }

    /* 週の帯の日・週の面の日の行へ落とした。**日付を変えます。**

       時刻は持ったままにします——「16時の病院を明日へ」は、明日の16時の
       ことです。 */
    if (d.target.kind === "day") {
      const to = d.target.day, on = asksScope(t) && store.fallsOn(t, d.day) ? d.day : t.due;
      if (to === on) { render(); return; }
      if (asksScope(t)) {
        render();
        askScope(t, on, { due: to }, KN.plan.moveRule(t, on, to), `${formatDay(to)} に移動しました`);
        return;
      }
      const was = { due: t.due };
      store.updateTodo(d.id, { due: d.target.day });
      KN.motion.fire("save");
      KN.ui.toast(`「${t.title}」を ${formatDay(d.target.day)} に移動しました`, {
        action: { label: "元に戻す", onClick: () => store.updateTodo(d.id, was) },
      });
      return;
    }

    /* ゴミ箱へ落とした。**消しますが、取り消せます。** やることは人の予定
       そのものなので、戻す手を必ず添えること。 */
    if (d.target.kind === "trash") {
      const undo = store.removeTodo(d.id);
      store.keepGone(undo);
      KN.motion.fire("save");
      haptic(14);
      KN.ui.toast(`「${t.title}」を削除しました`, {
        action: { label: "元に戻す", onClick: undo },
      });
      return;
    }

    if (d.target.kind === "size") {
      const m = d.target.minutes;
      if (m === t.minutes) { render(); return; }
      const was = { minutes: t.minutes };
      store.updateTodo(d.id, { minutes: m });
      KN.motion.fire("save");
      KN.ui.toast(`「${t.title}」を ${KN.plan.humanSpan(m)}に変更しました`, {
        action: { label: "元に戻す", onClick: () => store.updateTodo(d.id, was) },
      });
      return;
    }

    if (d.target.kind === "time") {
      const at = KN.plan.toTime(d.target.at);
      /* くり返しはやる日を動かさない（時間割で時刻を決めるときと同じ。先の日で動かすと、あいだの回が消える）。 */
      const moveDay = !t.repeat || !t.due;
      // もとと同じ時刻・同じ日に落ちたなら、書き換えも報せも要りません。
      if (at === t.time && (!moveDay || d.day === t.due)) { render(); return; }
      if (asksScope(t)) {
        render();
        askScope(t, store.fallsOn(t, d.day) ? d.day : t.due, { time: at }, { time: at }, `${at} に変更しました`);
        return;
      }
      const was = { time: t.time, due: t.due };   // 日付なしの欄から運んだものは、日も外して戻す
      store.updateTodo(d.id, moveDay ? { time: at, due: d.day } : { time: at });
      KN.motion.fire("save");
      KN.ui.toast(`「${t.title}」を ${at} に変更しました`, {
        action: { label: "元に戻す", onClick: () => store.updateTodo(d.id, was, { slip: false }) },
      });
      return;
    }

    /* 長期タスクの欄へ運んだ。**日付と時刻を外します。**

       「いつやるか決めていないもの」に戻す、ということです。時刻だけでなく
       日付も手放します——長期タスクの欄にいるのは `due` を持たない用事なので。 */
    if (d.target.kind === "someday") {
      if (!t.due && !t.time) { render(); return; }
      const was = { due: t.due, time: t.time };
      store.updateTodo(d.id, { due: null, time: null });
      KN.motion.fire("save");
      KN.ui.toast(`「${t.title}」を「日付なし」に移動しました`, {
        action: { label: "元に戻す", onClick: () => store.updateTodo(d.id, was) },
      });
      return;
    }

    /* 長期タスクの欄の中で、並べ替えるだけ。**時刻もやる日も動きません**
       ——この欄の行はどちらも持っていないので、動かしようがないので。
       控えるのは、この欄の並び順だけです。 */
    if (d.target.kind === "someday-order") {
      const ids = [...d.list.querySelectorAll(".tl-row")]
        .map((r) => r.dataset.todoId).filter((x) => x && x !== d.id);
      const was = new Map();
      store.get().todos.forEach((x) => {
        if (x.id === d.id || ids.includes(x.id)) was.set(x.id, x.order);
      });
      const at = ids.indexOf(d.target.id);
      ids.splice(d.target.before ? Math.max(0, at) : at + 1, 0, d.id);
      store.update((s) => {
        ids.forEach((tid, i) => {
          const row = s.todos.find((x) => x.id === tid);
          if (row) row.order = i;
        });
      });
      KN.motion.fire("save");
      KN.ui.toast(`「${t.title}」を移動しました`, {
        action: {
          label: "元に戻す",
          onClick: () => store.update((s) => {
            was.forEach((ord, tid) => {
              const row = s.todos.find((x) => x.id === tid);
              if (row) row.order = ord;
            });
          }),
        },
      });
      return;
    }

  }

  /* 時刻の見せかた。0時台から9時台は頭の0を落とします——「05:00」の0は
     読むための情報を持っていないのに、桁を一つ余分に使って、時刻の列を
     数字の壁にしていました。「5:00」でいい。

     **見せかただけ**です。持っている時刻（HH:MM）はそのままなので、
     並べ替えも比較も、これまでどおり動きます。 */
  function tlClock(hhmm) {
    return String(hhmm || "").replace(/^0(\d:)/, "$1");
  }

  /* 時間割の丸の色。**一覧の colorOf とは別の規則です。**

     一覧の色は「あとどれくらいで締切か」を言う坂で、済ませたものと
     繰り返すものはその坂に乗らないので灰色にしてあります。時間割は
     締切の話をしていません——その日をどう配ったか、の話です。だから
     ここでは全部その日の色で塗ります。

     済ませたものも色のまま残します（参考にした画面と同じ）。やった
     ことが灰色になって沈むと、朝からの半日が空白に見えるので。 */
  function tlColorOf(t) {
    /* 一日ずつのときは、棚がありません。坂（締切までの遠さ）も、比べる
       相手が画面に無いので何も言えません。基調の塗りひとつで揃えます。 */
    if (oneDay()) return `var(--kind-${t.kind === "event" ? "event" : "task"})`;   // 一日ずつは種類の色
    const g = groups.find((x) => x.id === groupIdOf(t, groups));
    return (g && g.color) || NONE_COLOR;
  }

  /** 空きの升：いまから先でいちばん手前の空き。頭の時刻（いまからなら無し）・長さ・「自動配置」。 */
  function freeTile(gap, now, fill) {
    const P = KN.plan, from = gap && gap.at !== now;
    const li = node(html`
      <li class="tl-free" data-flip=":free">
        ${gap ? html`${from ? html`<span class="tl-time">${tlClock(P.toTime(gap.at))}</span>` : ""}<span class="tl-gap-say">空き</span>
          <b class="tl-gap-len" ${from ? "" : KN.util.raw(`data-say="" data-left="${gap.until}"`)}>${P.humanSpan(gap.until - gap.at)}</b>` : ""}
      </li>`);
    if (fill) li.append(fill);
    return li;
  }
  /** 空きを押さえると、その頭の時刻で足せる（純正のカレンダーと同じ。小窓は升の長押しと同じ部品）。いまからの空き（at が無い）は、
      次の5分から。先の日で空きを言っていなければ、時刻は決めずに。 */
  function freeRow(li, day, at) {
    if (KN.store.replica()) return li;
    KN.ui.rowMenu(li, () => {
      const P = KN.plan, soon = () => Math.min(1435, Math.ceil(P.toMin(KN.util.nowTime()) / 5) * 5);
      const time = at != null ? P.toTime(at) : day === todayKey() ? P.toTime(soon()) : null;
      return [{ icon: "plus", label: time ? `${tlClock(time)} に追加` : "追加", onPick: () => openSheet(null, null, { due: day, time, focus: true }) }];
    });
    KN.ui.holdMenu(li);
    return KN.keep.row(li, day, at);
  }
  /** 残りの言い方（過ぎたら言わない）。 */
  const leftOf = (say, min) => (min > 0 ? `${say} ${KN.plan.humanSpan(min)}`.trim() : "");
  /** 最中の一件の、過ぎた長さ（0〜1）。 */
  const runOf = (it, min) => Math.min(1, Math.max(0, (min - it.atMin) / Math.max(1, it.untilMin - it.atMin))).toFixed(4);

  /* ---------------- 今日の用事をみな済ませた ----------------

     板の幅の一枚（板を空にしない）。中は時間帯の絵とひとこと。数・割合・続いた日は出さない（評価しない）。
     いま最後の一件を済ませたときだけ絵が咲いて輪が一度広がる（開いたときは arrive の咲き）。 */
  let restLeft = 0;     // 前に描いた今日の、まだのものの数（あって 0 になったら咲く）

  /** 時間帯の絵とひとこと。夜は21時から、または17時を過ぎて一日の終わりまで1時間を切ったら。 */
  function restOf(nowMin, endMin) {
    if (nowMin >= 21 * 60 || nowMin < 4 * 60 || (nowMin >= 17 * 60 && nowMin >= endMin - 60)) return { art: "moon", say: "おやすみなさい" };
    if (nowMin >= 17 * 60) return { art: "sunrise", say: "おつかれさまでした" };
    return { art: "sun", say: "あとはごゆっくり" };
  }

  function restRow(rest) {
    const li = node(html`
      <li class="tl-rest${rest.fresh ? " is-fresh" : ""}">
        <span class="tl-rest-art" aria-hidden="true">${icon(rest.art)}</span>
        <div>
          <p class="tl-rest-title">すべて<wbr>完了しました</p>
          <p class="tl-rest-say">${rest.say}</p>
        </div>
      </li>
    `);
    /* 輪は済ませた丸と同じもの（ui.js の burst）を、絵が跳ねるところで。組み直しで作って捨てた札では出さない。 */
    if (rest.fresh && !KN.motion.still()) {
      setTimeout(() => { if (li.isConnected) KN.ui.burst(li.querySelector(".tl-rest-art")); }, KN.motion.ms("--m-fill") * 0.4);
    }
    return li;
  }

  /** social の予定の始まりと終わり（分）。長さを決めていなければ同じ。 */
  const spanOf = (x) => { const at = KN.plan.toMin(x.time); return { atMin: at, untilMin: at + (x.minutes || 0) }; };
  const planArt = (x) => (silOf({ title: x.title }) ? tlMark({ title: x.title }) : icon(x.icon));
  /** social の時刻のある予定の升（押すとその予定の紙。丸は x.done があるときだけ）。 */
  function planRow(x, o = {}) {
    const { atMin: at, untilMin: until } = spanOf(x), live = o.role === "live";
    const timed = live && !!x.minutes;
    const li = tile({ ...o, flip: `:s${x.id}`, cls: `is-social is-ev ${o.past ? "is-past" : ""}`, attrs: html`data-plan="${x.kind}" data-at="${at}" data-until="${until}" ${live ? KN.util.raw('aria-current="time"') : ""}`,
      art: planArt(x), time: timed ? `${tlClock(KN.plan.toTime(until))}まで` : live ? `${tlClock(x.time)}から` : tlClock(x.time), at, title: x.title,
      left: timed ? html`<span class="tl-left" data-say="あと" data-left="${until}">${leftOf("あと", until - o.now)}</span>` : "",
      tail: x.sub ? [html`<span class="tl-by">${x.sub}</span>`] : [] });
    if (timed) li.querySelector(".tl-item").append(node(html`<i class="tl-run" style="--run:${runOf({ atMin: at, untilMin: until }, o.now)}" aria-hidden="true"></i>`));
    li.querySelector(".tl-open").addEventListener("click", x.open);
    if (x.done) KN.socialFace.dot(li.querySelector(".tl-item"), x.title, x.done);
    KN.ui.rowMenu(li, x.menu);
    KN.ui.holdMenu(li);
    return KN.keep.copy(li, x);
  }

  /** 済ませた時刻。`doneAt` は UTC の ISO なので、**読むのは地元の時刻**
      です（`getHours` が直します——文字を切り出すと9時間ずれます）。
      昔の記録は日付だけのことがあるので、時刻を持たないものは出しません。 */
  function doneClock(iso) {
    if (!iso || !/\d{1,2}:\d{2}/.test(String(iso))) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  /* 今日の済ませたもの：板の頭に、終わった順に絵の印が並ぶだけ——増えたことが量（件数・割合・空の枠は置かない）。
     押すと、すぐ下に一行ずつ開く（時刻を直す・元に戻す・紙を開く）。席を離れたら畳む。 */
  let doneOpen = false;
  function doneMarks(items) {
    const at = (it) => {
      const d = doneClock(it.todo.doneAt) ? new Date(it.todo.doneAt) : null;
      return d ? d.getHours() * 60 + d.getMinutes() : it.atMin;
    };
    const list = items.slice().sort((a, b) => at(a) - at(b));
    const b = node(html`<button type="button" class="tl-marks" aria-expanded="${String(doneOpen)}" aria-label="完了済み：${list.map((it) => it.todo.title).join("、")}">
      ${list.map((it) => html`<span class="tl-mark" data-flip="${it.social ? `:s${it.social.id}` : it.todo.id}">${it.social ? planArt(it.social) : tileArt(it.todo)}</span>`)}</button>`);
    KN.keep.row(b).addEventListener("click", () => { haptic(); doneOpen = !doneOpen; sheetSig = null; render(); });
    if (!doneOpen) return [b];
    const ol = node(html`<ol class="tl-done" aria-label="完了したやること"></ol>`);
    list.forEach((it) => ol.append(it.social ? metRow(it.social) : doneRow(it)));
    KN.ui.holdMenu(ol);   // 運ばない一覧なので、行の小窓はここで受ける
    return [b, KN.keep.box(ol)];
  }

  /** 済ませた social の会の一行：済ませた時刻・題（押すとその紙）・✓（押すと元に戻す）。 */
  function metRow(x) {
    const li = node(html`
      <li class="tl-done-row is-social" data-flip=":ds${x.id}">
        <span class="tl-doneat">${doneClock(x.doneAt)}</span>
        <button class="tl-open" type="button"><span class="item-name">${x.title}</span></button>
        <button class="check" role="checkbox" aria-checked="true" aria-label="${x.title} を未完了に戻す">${icon("check")}</button>
      </li>
    `);
    li.querySelector(".tl-open").addEventListener("click", x.open);
    KN.ui.rowMenu(li, x.menu);
    li.querySelector(".check").addEventListener("click", (e) => { e.stopPropagation(); KN.motion.fire("uncheck"); x.undo(); });
    return KN.keep.copy(li, x);
  }

  /** 済ませたものの一行：済ませた時刻（押すと直す）・題（押すと詳細）・✓（押すと元に戻す）。升と同じ口を使う。
      済ませた時刻を持たない古い記録は、予定の時刻を薄く。 */
  function doneRow(it) {
    const t = it.todo;
    const c = doneClock(t.doneAt);
    const li = node(html`
      <li class="tl-done-row" data-todo-id="${t.id}" data-flip=":d${t.id}" style="--cat:${tlColorOf(t)}">
        ${c
          ? html`<button type="button" class="tl-doneat" aria-label="${t.title} の完了時刻 ${c} を変更"><i>${c}</i></button>`
          : html`<span class="tl-doneat">${it.at ? tlClock(it.at) : ""}</span>`}
        <button class="tl-open" type="button"><span class="item-name">${t.title}</span></button>
        ${t.trace
          ? html`<button class="check is-trace" role="checkbox" aria-checked="true"
                  aria-label="${t.title} を未完了に戻す">${icon(t.skipped ? "minus" : "check")}</button>`
          : html`<button class="check" role="checkbox" aria-checked="${String(!!t.done)}"
                  aria-label="${t.title} を完了にする">${icon(t.done && t.skipped ? "minus" : "check")}</button>`}
      </li>
    `);
    li.querySelector(".tl-open").addEventListener("click", () => openSheet(t.id, null));
    KN.ui.rowMenu(li, () => rowMenuOf(t.id, li));
    const at = li.querySelector("button.tl-doneat");
    if (at) at.addEventListener("click", (e) => { e.stopPropagation(); editDoneAt(t.id, at); });
    li.querySelector("button.check").addEventListener("click", (e) => {
      e.stopPropagation();
      if (t.trace) { untrace(t); return; }
      tick(t.id, e.currentTarget);
    });
    if (!t.trace && !t.done) holdSkip(li.querySelector("button.check"), t.id);
    return KN.keep.row(li, t);
  }

  /* 定まる（構7①・docs/motion.md の辞書）：済ませた升（その要素）が頭の印へ縮み薄れ、印が濃くなる。
     測るのは組み直す直前（landFrom）と、組んだあと settle の前（landTo）。減らす設定では何もしない。
     続けて済ませた升は、まとめて定まる。 */
  function landFrom({ id, row, res }) {
    const list = row.closest(".tl-list");
    if (KN.motion.still() || !list || !KN.ui.inWindow(row)) return null;
    /* くり返しの記録は別の id（doneId）。前の絵に居ない新顔なので、flipRows は滑らせない。 */
    return { id: res.doneId || id, fresh: res.repeated, card: row, at: lineOf(row).getBoundingClientRect(), top: list.getBoundingClientRect().top };
  }
  function landTo() {
    const gone = landing.filter((l) => !l.card.isConnected);
    landing = [];
    if (!gone.length) return null;
    const marks = [...els.body.querySelectorAll(".tl-mark")];
    const went = gone.map((l) => {
      const row = marks.find((r) => r.dataset.flip === l.id);
      const slide = row && row.closest(".day-slide"), list = slide && slide.querySelector(".tl-list");
      return list && { ...l, row, list, to: row.getBoundingClientRect(), dy: l.top - list.getBoundingClientRect().top };
    }).filter(Boolean);
    return went.length ? () => went.forEach(land) : null;
  }
  /** dy … 新しい板が上下したぶん、押した拍の場所へ戻す。写しは板の外（.tl）に浮かせる（並びに入れると下の升が動く）。 */
  function land({ card: g, at: a, top, fresh, row, list, to, dy }) {
    g.querySelectorAll(".is-pop").forEach((x) => x.classList.remove("is-pop"));
    g.querySelectorAll(".tl-subs, .tl-frame").forEach((x) => x.remove());   // 縮むのは題の段だけ
    g.removeAttribute("data-flip");
    g.removeAttribute("data-todo-id");
    g.setAttribute("aria-hidden", "true");
    g.inert = true;
    const sec = list.closest(".tl");
    Object.assign(g.style, { pointerEvents: "none", animation: "none", transition: "none", transformOrigin: "0 0", position: "absolute", margin: "0",
      left: `${a.left - list.getBoundingClientRect().left}px`, top: `${list.offsetTop + a.top - top}px`, width: `${a.width}px`, height: `${a.height}px` });
    sec.append(g);
    const k = { duration: KN.motion.ms("--m-settle"), easing: KN.motion.ease("--ease-settle") };
    const fade = { duration: k.duration, easing: KN.motion.ease("--ease-out") };
    const run = g.animate([{ transform: `translate(0px, ${dy}px)` }, { transform:
      `translate(${to.left - a.left}px, ${to.top - a.top + dy}px) scale(${to.width / a.width}, ${to.height / a.height})` }],
    { ...k, fill: "forwards" });
    g.animate([{ opacity: 1 }, { opacity: 0 }], { ...fade, fill: "forwards" });
    row.animate([{ opacity: 0 }, { opacity: 1 }], fade);
    if (fresh) {   // flipRows が滑らせないので、ここで升の場所から
      row.classList.remove("is-arriving");
      row.animate([{ transform: `translate(${a.left - to.left}px, ${a.top - to.top}px)` }, { transform: "none" }], k);
    }
    let over = false;
    const end = () => { if (!over) { over = true; g.remove(); } };
    run.onfinish = end;
    run.oncancel = end;
    setTimeout(end, k.duration + 200);
  }

  /** 用事の丸。「やった記録」も押せる（押すと記録を消して、元を今日へ戻す）。くり返しの印は丸に入れないが、
      写しの端末（replica.js）が見分けるので名は残す。 */
  const checkOf = (t) => (t.trace
    ? html`<button class="check is-trace" role="checkbox" aria-checked="true"
            aria-label="${t.title} を未完了に戻す">${icon(t.skipped ? "minus" : "check")}</button>`
    : html`<button class="check ${t.repeat ? "is-repeat" : ""}" role="checkbox" aria-checked="${String(!!t.done)}"
            aria-label="${t.title} を完了にする">${icon(t.done && t.skipped ? "minus" : "check")}</button>`);
  /** 右の一言：呼ぶ側の say（期限・もとの日）・ほかの日に済ませた時刻（押すと直せる）・買うものの数・またがる終わり。
      長さ・メモ・仕事・くり返し・「ごろ」は出さない（押した紙にある）。 */
  function tailOf(it, say) {
    const t = it.todo, did = t.done || t.archived ? doneClock(t.doneAt) : "", goods = t.shop ? store.tripCount() : 0;   // 数は写しておくと、★をひとつ足した瞬間に古くなる
    return [...(say || []),
      did ? html`<button type="button" class="tl-doneat" aria-label="${t.title} の完了時刻 ${did} を変更">${did}</button>` : "",
      goods ? html`<span class="tl-shop">${goods}品</span>` : ""].filter(Boolean);
  }
  /* 繰り返す用事は、今日の行と翌日以降の行が**同じ t.id**を指すので、手順の済み方は日ごとに読む。 */
  const subsChip = (t, sc) => (sc.total && !t.trace
    ? html`<button type="button" class="tl-subs-chip" aria-label="${t.title} の手順"><span>${sc.done}/${sc.total}</span>${icon("chevron")}</button>` : "");

  /** 行と升の口：どこを押しても紙・長押しの候補・丸（長押し＝できなかった）・済ませた時刻・手順。 */
  function wireRow(li, t, day, live) {
    const open = li.querySelector(".tl-open"), at = li.querySelector(".tl-doneat"), box = li.querySelector("button.check");
    open.addEventListener("click", () => openSheet(t.id, open));
    KN.ui.rowMenu(li, () => rowMenuOf(t.id, li));
    if (at) at.addEventListener("click", (e) => { e.stopPropagation(); editDoneAt(t.id, at); });
    if (box && !t.trace && !t.done) holdSkip(box, t.id);
    if (box) box.addEventListener("click", (e) => {
      e.stopPropagation();
      if (t.trace) { untrace(t); return; }
      tick(t.id, e.currentTarget);
    });
    const subs = li.querySelector(".tl-subs-chip") && hangSubs(li, t, day, live);
    return KN.keep.live(li, () => [t, day, live, subs && subs()]);
  }

  /** 日付なしの欄の一行：絵｜題｜小さな一言｜丸。 */
  function itemRow(t, say) {
    const tail = tailOf({ todo: t }, say);
    return wireRow(node(html`
      <li class="tl-row" data-todo-id="${t.id}" data-flip="${t.id}" style="--cat:${tlColorOf(t)}">
        <div class="item todo tl-item ${t.done ? "is-checked" : ""}">
          <span class="tl-ico" aria-hidden="true">${tlMark(t)}</span>
          <button class="tl-open" type="button"><span class="item-name">${t.title}</span></button>
          ${tail.length ? html`<span class="tl-tail">${tail}</span>` : ""}
          ${subsChip(t, store.subCount(t, null))}
          ${checkOf(t)}
        </div>
      </li>
    `), t, null, false);
  }

  /** 升の絵。引けない題は、頭の一字を絵の所に。 */
  function tileArt(t) {
    const ch = silOf(t) || t.icon ? "" : (String(t.title || "").match(/[\p{L}\p{N}]/u) || [""])[0];
    return ch ? html`<span class="tl-ch">${ch}</span>` : tlMark(t);
  }

  /** 題の横に並ぶ絵（終日の一行・週の帯）。頭の一字は題の続きに読めるので、引けない題は予定の絵。 */
  function lineArt(t) { return silOf(t) || t.icon ? tlMark(t) : icon("calendar"); }

  /* 狭い升の題は文節で折る（「保険の書類を出／す」と一字だけ落とさない）。折り目は「を」のあとと、かなから漢字・カナ・英数へ移る所（「お風呂」「りんご狩り」の中では折らない）。 */
  const { foldTitle } = KN.util;

  /** 読み上げの名に足す一言（画面では色と形だけが言うこと）。 */
  const spoken = (cls, role) => html`<span class="sr-only">、${[/(^| )is-ev( |$)/.test(cls) ? "予定" : "やること", role === "star" && "大事", role === "next" && "次"].filter(Boolean).join("、")}</span>`;

  /** 升の骨（用事も social の予定も）。role … live（最中）・next・star・""。大きさはどれも同じ。left … 題の下の「あと」（最中だけ）。 */
  function tile(o) {
    const over = /(^| )is-past( |$)/.test(o.cls || "") && !/(^| )is-done( |$)/.test(o.cls || "");   // 過ぎてまだ
    return node(html`
      <li class="tl-row tl-tile ${o.role ? `is-${o.role}` : ""} ${o.cls || ""}" data-flip="${o.flip}" ${o.attrs || ""} style="${o.style || ""}">
        <div class="item todo tl-item ${o.checked ? "is-checked" : ""}">
          <span class="tl-ico" aria-hidden="true">${o.art}</span>
          <button class="tl-open" type="button">
            ${o.time ? html`<span class="tl-time is-fixed">${o.time}${over ? " 過ぎ" : ""}</span>` : ""}
            <span class="item-name">${foldTitle(o.title)}</span>
            ${o.left || ""}
            ${spoken(o.cls || "", o.fav ? "star" : o.role)}
          </button>
          ${o.tail && o.tail.length ? html`<span class="tl-tail">${o.tail}</span>` : ""}
          ${o.fav ? html`<span class="tl-fav" aria-hidden="true">${icon("star")}</span>` : ""}
          ${o.more || ""}
        </div>
      </li>
    `);
  }

  /** 一つの用事の升：絵｜時刻・題・小さな一言｜丸。it … buildDay の一件（前日までは { todo }）。
      o … role・now（いま（分））・past（終わりを過ぎてまだ）・say。 */
  function tileRow(it, day, o = {}) {
    const t = it.todo, closed = t.done || t.archived, live = o.role === "live", sc = store.subCount(t, day);
    const limit = !closed && t.deadline ? [html`<span class="tl-due">${formatDay(t.deadline)}まで</span>`] : [];
    const li = tile({ role: o.role, now: o.now, at: it.fixed ? it.atMin : null, flip: t.id, checked: t.done, title: t.title, art: tileArt(t),
      cls: [t.kind === "event" ? "is-ev" : "", closed ? "is-done" : "", o.past ? "is-past" : ""].filter(Boolean).join(" "),
      attrs: html`data-todo-id="${t.id}" ${live ? KN.util.raw('aria-current="time"') : ""} ${it.fixed ? html`data-at="${it.atMin}" data-until="${it.untilMin}"` : ""}`,
      style: `--cat:${tlColorOf(t)}`,
      /* 最中は、終わりの時刻と残り。長さを決めていなければ、始まりだけ。 */
      time: live ? (t.minutes ? `${tlClock(it.until)}まで` : `${tlClock(it.at)}から`) : it.fixed ? tlClock(it.at) : "",
      left: live && t.minutes ? html`<span class="tl-left" data-say="あと" data-left="${it.untilMin}">${leftOf("あと", it.untilMin - o.now)}</span>` : "",
      fav: t.flagged && o.role && o.role !== "star", tail: tailOf(it, [...(o.say || []), ...limit]),
      more: html`${subsChip(t, sc)}${checkOf(t)}` });
    /* social に切り替えた用事は、右下に相手の顔（行事だけなら種類の絵）。 */
    const by = t.social && KN.socialTodo && KN.socialTodo.faceOf(t.social);
    if (by) { by.classList.add("tl-who"); li.classList.add("has-who"); li.querySelector(".tl-item").append(by); }
    if (live && t.minutes) li.querySelector(".tl-item").append(node(html`<i class="tl-run" style="--run:${runOf(it, o.now)}" aria-hidden="true"></i>`));
    return wireRow(li, t, day, live);
  }

  /* ---------------- 手順 ----------------

     行の下に、そのまま開く。丸はどの行とも同じ右の柱、段の背は 48px で、段のどこを押しても済む（丸の長押し＝できなかった）。
     開いているのは最中の一件と、右の数（4/9）を押したもの。開いたときに済んでいた手順は「完了 n」に畳み、そのあと済ませた
     ものはその場に残す——続けて押す指の下で段をずらさない。畳みなおすのは、開きなおしたときと席へ戻ったとき。 */
  /* 開くのは一度に一つ。この窓のあいだだけ（設定に入れない）。 */
  let subsPick = "";            // 数を押して開いた一つ（日:id）
  const subsShut = new Set();   // 閉じた・ほかを開いたので、自動では開かないもの（日:id）
  let subsAuto = "";            // いま自動で開いている一つ（最中か、手順を押しているもの）
  const subsFold = new Map();   // 日:id → 「完了 n」に畳んだ手順の id（開いた拍に決める）
  let subsTicked = "";          // 手順を押している用事（日:id）。席を離れる・戻るまで、時間が過ぎても開いたまま
  function refoldSubs() {
    if (!subsTicked) return;
    subsTicked = "";
    subsFold.clear();
    sheetSig = null;
  }

  function hangSubs(li, t, day, live) {
    const key = `${day || ""}:${t.id}`, chip = li.querySelector(".tl-subs-chip");
    /* 数を押して開いたものがその日にまだ立っていれば、それだけ。無ければ、手順を押している用事か、最中の一件。 */
    const picked = subsPick.startsWith(`${day || ""}:`) && store.openTodos().some((x) => `${day || ""}:${x.id}` === subsPick && (!day || store.fallsOn(x, day)));
    const on = picked ? key === subsPick : !subsShut.has(key) && (subsTicked ? key === subsTicked : live);
    if (on && !picked) subsAuto = key;
    const again = (fold) => { if (fold) subsFold.set(key, fold); else subsFold.delete(key); sheetSig = null; render(); };
    chip.setAttribute("aria-expanded", String(on));
    chip.addEventListener("click", (e) => {
      e.stopPropagation();
      KN.motion.fire("select", chip);
      if (on) {
        if (subsPick === key) subsPick = "";
        subsShut.add(key);
      } else {
        if (subsAuto && subsAuto !== key) subsShut.add(subsAuto);
        subsPick = key;
        subsShut.delete(key);
      }
      again();
    });
    if (!on) return;
    li.classList.add("is-open");
    /* 済み方は日ごと（くり返しの用事は、手順そのものを書き換えない。store.subStatus）。 */
    const read = (s) => {
      const cur = store.getTodo(t.id) || t;
      return store.subStatus(cur, (cur.subs || []).find((x) => x.id === s.id) || s, day);
    };
    const shut = (x) => !!(x.st.done || x.st.skipped);
    const all = t.subs.map((s) => ({ s, st: read(s) })), gone = all.filter(shut);
    if (!subsFold.has(key)) subsFold.set(key, new Set(gone.length < all.length ? gone.map((x) => x.s.id) : []));
    const fold = subsFold.get(key), hid = gone.filter((x) => fold.has(x.s.id));
    const ol = node(html`<ol class="tl-subs" aria-label="${t.title} の手順"></ol>`);
    /** この手順の升。升の下の枠（put）に居れば、すぐ上の升——升だけが新しい物に替わっていることがある。 */
    const tileNow = () => { const u = ol.closest(".tl-under"); return (u && u.previousElementSibling) || li; };
    const paint = (x) => {
      x.el.classList.toggle("is-done", !!x.st.done);
      x.el.classList.toggle("is-skipped", !!x.st.skipped);
      x.btn.setAttribute("aria-checked", x.st.done ? "true" : x.st.skipped ? "mixed" : "false");
      x.btn.setAttribute("aria-label", `${x.s.title}${x.st.skipped ? "（できなかった）" : ""} を完了にする（長押しで「できなかった」にする）`);
      x.btn.querySelector("svg").outerHTML = KN.icons.svg(x.st.skipped ? "minus" : "check");
      tileNow().querySelector(".tl-subs-chip").firstElementChild.textContent = `${all.filter(shut).length}/${all.length}`;
    };
    /* 書くのは押した拍、組み直すのは最後の✓から一拍おいて（app.js の holdTick）。最後の一つなら親も済む
       （親の丸を押したときと同じ finish。直後にもう一度押せば、親ごと戻る）。 */
    const put = (x, skip) => {
      const row = tileNow(), box = row.querySelector(".tl-item > button.check");
      const held = KN.app.heldTick(row), mine = KN.app.heldTick(x.el);
      if (!skip && ((held && held.twice) || (mine && mine.twice))) return;
      if (held) {
        takeBack(held, box);
        all.forEach((y) => { y.st = read(y.s); if (y.el) paint(y); });
        if (held.sub === x.s.id) return;
      }
      const cur = x.st, fresh = !shut(x), sc = store.subCount(store.getTodo(t.id), day);
      const write = () => (skip || cur.skipped ? store.toggleSubSkip : store.toggleSub)(t.id, x.s.id, day);
      KN.motion.fire(skip ? "warn" : fresh ? "check" : "uncheck", x.btn);
      if (fresh && !skip) KN.ui.burst(x.btn);
      if (fresh && box && sc.total - sc.done === 1 && !store.getTodo(t.id).done) {
        KN.app.pokeTab("todo");
        row.classList.add("is-flash");
        subsTicked = ""; if (subsPick === key) subsPick = "";
        finish(row, box, write, { id: t.id, sub: x.s.id, down: skip }, (res) => { if (res) sayDone(t, res); });
      } else {
        KN.app.holdTick(x.el, write, { away: putAway, down: skip });
        sheetSig = null;
        subsTicked = key;
      }
      x.st = skip ? { skipped: !cur.skipped } : { done: fresh };
      paint(x);
    };
    all.forEach((x) => {
      if (hid.includes(x)) return;
      x.el = node(html`<li class="tl-sub"><span class="tl-sub-name">${x.s.title}</span><button type="button" class="check is-sub" role="checkbox">${icon("check")}</button></li>`);
      x.btn = x.el.querySelector("button");
      const gk = `${key}:${x.s.id}`;
      paint(x);
      onHold(x.btn, gk, () => put(x, true));
      x.el.addEventListener("pointerdown", () => holdAt.delete(gk));   // 新しい指。前の指の印を消す
      x.el.addEventListener("click", (e) => { e.stopPropagation(); if (!heldNow(gk)) put(x, false); });
      ol.append(x.el);
    });
    if (hid.length) {
      const more = node(html`<li><button type="button" class="tl-subs-more">完了 ${hid.length}</button></li>`);
      more.firstElementChild.addEventListener("click", (e) => { e.stopPropagation(); haptic(); again(new Set()); });
      ol.append(more);
    }
    li.append(ol);
    return () => JSON.stringify(all.map((x) => [x.s.id, x.s.title, !!x.st.done, !!x.st.skipped]));
  }

  /* ---------------- picking one up ----------------
     群の中で運ぶと並べ替え、仕切りを越すと日を替える（群が日）。運ぶあいだ指の下の群を灯す（日の変わる先を見せる）。 */
  function wireReorder(box, g) {
    KN.reorder.attach(box, {
      item: ".item-wrap",
      onStill: KN.ui.openRowMenu,   // X3：持ち上げて、その場で離すと行の小窓
      onDrop: (from, to) => {
        const ids = Array.prototype.map.call(box.children, (w) => w.dataset.todoId).filter(Boolean);
        const [moved] = ids.splice(from, 1);
        ids.splice(to, 0, moved);
        store.reorderTodos(ids);
        haptic(12);
      },

      onCross: (clientY) => {
        const over = groupUnder(clientY);
        paintDropTarget(over && over.id !== g.id ? over.id : null);
        return over && over.id !== g.id && over.drop ? over : null;
      },
      onDropCross: (target) => {
        paintDropTarget(null);
        const todoId = dragging;
        if (!todoId) return;
        const t = store.getTodo(todoId);
        const to = target.drop();
        const patch = { due: to.due };
        // A day-shelf says nothing about which part of the day, so it leaves
        // that and any clock time alone; 朝 and 午後 and 夜 set the part and
        // drop the time, and 「いつか」 clears both.
        if ("part" in to) patch.part = to.part;
        else if (to.due === null) patch.part = null;
        if ("time" in to) patch.time = to.time;
        store.updateTodo(todoId, patch);
        haptic(14);
        if (t) {
          KN.ui.toast(target.none
            ? `「${t.title}」の日付を削除しました`
            : `「${t.title}」を${target.label}に移動しました`);
        }
      },
    });

    // reorder.js hands the drop nothing but the target, so the row being
    // carried is remembered here, at the one moment it is unambiguous.
    box.addEventListener("pointerdown", (e) => {
      const wrap = e.target.closest(".item-wrap");
      dragging = wrap ? wrap.dataset.todoId : null;
    });
  }

  let dragging = null;

  /** Which shelf is under this point, if any. */
  function groupUnder(clientY) {
    const sections = els.body.querySelectorAll(".todo-group");
    for (const sec of sections) {
      const r = sec.getBoundingClientRect();
      if (clientY >= r.top && clientY <= r.bottom) {
        return groups.find((x) => x.id === sec.dataset.group) || null;
      }
    }
    return null;
  }

  function paintDropTarget(id) {
    els.body.querySelectorAll(".todo-group").forEach((sec) => {
      sec.classList.toggle("is-drop-target", !!id && sec.dataset.group === id);
    });
  }

  /* Finished and put-away todos, dated, newest first — the same drawer, in the
     same words, as the shopping list's and the price screen's. */
  function archiveSection(closed) {
    const open = store.get().settings.showTodoArchive === true;

    const section = node(html`
      <section class="cat-group">
        <button class="done-head" aria-expanded="${String(open)}">
          ${icon("chevron")} アーカイブ <span class="cat-head-count">${closed.length}</span>
        </button>
        <div class="item-list js-done" ${open ? "" : KN.util.raw("hidden")}></div>
      </section>
    `);

    if (open) {
      const box = section.querySelector(".js-done");
      closed.slice()
        .sort((a, b) => String(store.todoClosedAt(b) || "").localeCompare(String(store.todoClosedAt(a) || "")))
        .forEach((t) => box.append(todoRow(t, groups)));
    }

    KN.keep.row(section.querySelector(".done-head")).addEventListener("click", () => {
      store.update((s) => { s.settings.showTodoArchive = !open; });
    });

    return KN.keep.boxes(section, ".js-done");
  }

  /** The ＋ the shell floats over this screen. */
  function dockButton() {
    const fab = node(html`
      <div class="quick-add">
        <button class="add-fab js-open-add" aria-label="やることを追加">${icon("plus")}</button>
      </div>
    `);
    /* どの面でも紙（一行の小窓は一手増えるだけ）。 */
    /* 今日の面は押した拍のうちに題へ（iOS の鍵盤。ui.js の focusNow）。週の面は入らない。 */
    fab.querySelector(".js-open-add").addEventListener("click", () => openSheet(null, null, { focus: oneDay() && !weekFace() }));
    return fab;
  }

  /* 開いたときは紙の頭から。升は時刻の順なので、最中の升が画面の外にあるときだけ、そこへ寄せる（週・月・一覧は動かさない）。 */
  function toNow(glide) {
    if (!root) return;
    keepAim++;
    if (!oneDay() || face !== "today") return;
    const sc = KN.app.scrollerOf(root), line = hours && root.querySelector(".day-slide:not(.is-peek) .tl-hour-now");
    /* スケジュールは、いまの線が見える所まで（紙の上の4割に入っていれば頭のまま）。 */
    let y = line ? Math.max(0, Math.round(line.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - sc.clientHeight * 0.4)) : 0;
    /* 過ぎてまだが、いまの線と一画面に入るなら、上の帯の裏へ送らない。 */
    const past = y && root.querySelector(".day-slide:not(.is-peek) .tl-tile.is-at.is-past:not(.is-ev):not(.is-done)");
    if (past) {
      const r = past.getBoundingClientRect(), b = openBand(sc);
      if (line.getBoundingClientRect().bottom - r.top <= b.low - b.top - 8) y = Math.min(y, Math.max(0, Math.round(r.top + sc.scrollTop - b.top - 8)));
    }
    const live = !line && root.querySelector(".day-slide:not(.is-peek) .tl-tile.is-live");
    if (live) {
      const r = live.getBoundingClientRect(), b = openBand(sc), head = r.top + sc.scrollTop;   // head … 送り0のときの位置
      if (head + r.height > b.low) y = Math.max(0, Math.round(head - b.top - (b.low - b.top) * 0.35));
    }
    if (Math.abs(sc.scrollTop - y) < 1) return;
    if (glide === true) KN.app.glideTo(sc, y); else sc.scrollTop = y;   // 席の二度押しだけ滑らせる（rAF の時刻は true でない）
  }

  /* daily（席3）の席をもう一度押したら「いま」へ：今日の面の今日でなければそこへ、居れば「いま」へ滑らせる。
     週・月は 今日｜週｜月 の帯から。一覧で見ているときは断ります。 */
  function again() {
    if (!oneDay()) return false;
    if (faceFixed) return true;   // 試験の台本：面は替えず、組み直しもしない
    if (face !== "today" || shownDay() !== todayKey()) setFace("today", todayKey());
    else toNow(true);
    return true;
  }

  /* 開いた一拍のうちに。組み終わってから測るので、一枚あとの絵で。
     道の人は、開いた瞬間に四歩あるいて止まります（day-road.js の「歩く」）。 */
  /* 自分で送ってから席を離れ、すぐ（3分以内）戻ったら、その場所のまま（ほかの席と同じ）。離れた所が「いま」なら、
     戻るたび「いま」へ。「いま」へ帰る口は、席の二度押し（again）。 */
  const STAY_MS = 3 * 60 * 1000;
  let left = null;
  const spot = () => `${face}|${shownDay()}|${todayKey()}`;
  function onLeave() {
    refoldSubs();
    const sc = root && oneDay() && face === "today" && !doneOpen ? KN.app.scrollerOf(root) : null;
    doneOpen = false;   // 開いた完了の一覧は、離れたら畳む（送りの場所も変わるので、戻りは紙の頭から）
    left = sc && sc.scrollTop > 24 ? { at: Date.now(), spot: spot(), top: sc.scrollTop } : null;
  }

  function onEnter() {
    const was = left && Date.now() - left.at < STAY_MS && left.spot === spot() ? left : null;
    left = null;
    if (!was) { requestAnimationFrame(toNow); return; }
    const sc = KN.app.scrollerOf(root);
    if (sc && Math.abs(sc.scrollTop - was.top) > 1) sc.scrollTop = was.top;
  }

  KN.screens = KN.screens || {};
  /* open … 用事の紙を外から開く（通知から来た紙の「用事の紙を開く」、js/due-sheet.js）。 */
  KN.screens.todo = { mount, render, weekAdd, dockButton, onEnter, onLeave, again, day: () => titleDay(), open: (id) => openSheet(id), openNew: (o) => openSheet(null, null, { focus: true, ...o }), artOf: (title, key) => silOf({ title, icon: key }), sayDone, editDoneAt,
    /** 今日・週・月の面へ（帯の席の近道・js/quick.js）。時間割を出していなければ、一覧の頭へ。 */
    toFace: (to) => { if (!oneDay()) { again(); return; } if (face === to) return; if (to === "month") openMonth(); else setFace(to, todayKey()); }, tick,   // tick：daily の線の下の札の丸（構3）
    /* social に出した用事の行（js/social-todo.js）も、丸の長押しと小窓は同じ道で。 */
    holdSkip, onHold, held: heldNow, rowMenu: rowMenuOf,
    /* ほかから「その日を見せて」（これからの二週間・js/upcoming.js）。暦の月も
       その日へ合わせます——一日ずつの紙でなければ、その日の棚まで運びます
       （「今日へ戻る」と同じ二通り）。 */
    goDay: (day, turn) => {
      const d = KN.util.dayDate(day);
      if (!d) return;
      setCalMonth(d.getFullYear(), d.getMonth(), true);
      if (oneDay()) { if (turn) goDay(day); else if (day !== shownDay()) setDay(day); return; }   // turn … いま見えている紙をめくって
      markDay(day, true);
      jumpToDay(day);
    } };
})();
