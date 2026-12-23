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
  /* from … 押した行の丸薬（`.tl-node`）か、一覧の行（`.item-wrap`）。紙はその行から広がり、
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
    let time = editing ? t.time : null;
    let repeat = editing ? t.repeat : null;
    let repeatDays = editing ? (t.repeatDays || []).slice() : [];
    let repeatNth = editing ? (t.repeatNth ? { ...t.repeatNth } : null) : null;
    // 「済ませてから◯日」の◯。ほかの種類のあいだも覚えておく（選び直したとき用）。
    let repeatEvery = editing && t.repeatEvery ? t.repeatEvery : 7;
    // 毎週の◯週ごと（1＝毎週）。予定かやることか・仕事かくらし（store.planField。無ければやること・くらし）。
    let repeatWeeks = editing && t.repeatWeeks > 1 ? t.repeatWeeks : 1;
    let kind = editing && t.kind === "event" ? "event" : "task";
    let side = editing && t.side === "work" ? "work" : "life";
    /* 打った字に時刻があれば予定（決めごと3）。札を自分で押したら、もう替えない。 */
    let kindHand = editing, sideHand = editing;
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
    let deadline = editing ? (t.deadline || null) : null;
    /* この紙で題に手が入ったか。**打った字から日付や時刻を読むのは、
       手が入ったときだけ**です（下の「打った字から『いつ』を読む」）。
       ここに置くのは、組み立ての途中（paintRows → paintHeroFacts）から
       読まれるから——下に let で書くと、そこで TDZ で落ちます。 */
    let titleTouched = !editing, readBare = null;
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
          <textarea class="hero-title grow-field js-title" rows="1" placeholder="やること"
                 autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" data-yomi
                 aria-label="やること">${editing ? t.title : (opts && opts.title) || ""}</textarea>
          <span class="hero-side">
            <button type="button" class="dest-chip js-dest" hidden></button>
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
    const footRow = hopDay ? node(html`<div class="btn-row is-hop"><button type="button" class="btn btn-soft js-hop">${hopDay === todayKey() ? "今日" : "明日"}に変更</button></div>`) : null;
    if (footRow) {
      footRow.append(foot);
      footRow.firstElementChild.addEventListener("click", () => { hop = hopDay; foot.click(); hop = null; });
    }

    /* 紙の頭は、時間割の行の**続き**：押した行の絵・色・題をそのまま大きくして敷く。
       押したものと開いたものが同じだと
       目で分かるので、ふつうの題の行は要らない。
       新しく足すときは出さない（まだ何の絵でも題でもない）。 */
    /* ---- ⋯ の中の二つ ----

       ★を付けるのと、消すの。どちらも「たまに、一度だけ」使うもので、
       決めごとの札のあいだに置くと、毎回目を通す列に混ざります。 */
    const heroMenu = [
      {
        id: "flag",
        label: () => (flagged ? "スターを外す" : "スターを付ける"),
        icon: "star",
        onPick: () => { flagged = !flagged; paintHeroFacts(); },
      },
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
            kind: src.kind, side: src.side, endDay: src.endDay, repeatWeeks: src.repeatWeeks, act: src.act,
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
    /* 頭へ飛ぶのは、行に見えている絵。絵を出していない札（横に並ぶ細い札）からは飛ばさない。 */
    const icoOf = (row) => { const e = row && row.querySelector(".tl-ico"); return e && e.getClientRects().length ? e : null; };
    const pill = from && from.classList.contains("tl-node") ? icoOf(from.closest(".tl-row")) : null;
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
        deadline, kind, side, flagged, lead, iconKey]),
      /* iOS に閉じられたら、書きかけを戻す（ui.js の keepDraft・N8）。 */
      draft: { kind: "todo", id: [todoId || null, !!(opts && opts.noDue)],
        more: () => ({ due, endDay, time, part, minutes, minsPicked, repeat, repeatDays, repeatNth, repeatEvery, repeatWeeks,
          deadline, kind, kindHand, side, sideHand, flagged, lead, iconKey, subs, doneAt }),
        put: (m) => {
          ({ due, endDay, time, part, minutes, minsPicked, repeat, repeatDays, repeatNth, repeatEvery, repeatWeeks,
            deadline, kind, kindHand, side, sideHand, flagged, lead, iconKey, subs, doneAt } = m);
          repaintWhen(); paintPlan(); paintIcon(); paintSubs(); paintDone();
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

       上は「いつのことか」（日付と時刻）、下は印（★・くりかえし・手順の数）。
       参考にした画面と同じ並びです。 */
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
      if (flagged) facts.append(node(html`<span class="hero-fact is-fav">${icon("star")}</span>`));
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
      const row = (sel, label, value) => {
        body.querySelector(sel + " .d-label").textContent = label;
        body.querySelector(sel + " .d-value").textContent = value;
      };
      /* 左は**日付そのもの**、右は「今日」「明日」のような呼び名。
         両方に formatDay を使うと、今日の行が「今日／今日」になります。 */
      if (due) {
        const d = KN.util.dayDate(due);
        const n = daysUntil(due);
        const near = n === 0 ? "今日" : n === 1 ? "明日" : n === 2 ? "明後日"
          : n === -1 ? "昨日" : (n < 0 ? `${-n}日前` : `${n}日後`);
        const full = `${d.getFullYear() === new Date().getFullYear() || (n > 0 && n < 300) ? "" : d.getFullYear() + "年"}${d.getMonth() + 1}月${d.getDate()}日(${WD[d.getDay()]})`;   // 年は formatDay と同じ決まり
        row(".js-row-due", full, near);
      } else {
        row(".js-row-due", "日付なし", "");
      }
      /* 終わりの日：終日の予定だけ（時刻のある予定ではまず要らない。もう持っていれば出す）。 */
      body.querySelector(".js-row-end").hidden = !(due && kind === "event" && (endDay || !(time || repeat)));
      const end = endDay && KN.util.dayDate(endDay);
      row(".js-row-end", end ? `${end.getMonth() + 1}月${end.getDate()}日(${WD[end.getDay()]})まで` : "終了日", end ? `${daysUntil(endDay) - daysUntil(due) + 1}日間` : "なし");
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
                    aria-checked="${subOn(s) ? "true" : subSkip(s) ? "mixed" : "false"}" aria-label="${i + 1}つ目の手順を完了にする${subSkip(s) ? "（できなかった）" : ""}">${subSkip(s) && !subOn(s) ? icon("minus") : icon("check")}</button>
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
        line.querySelector(".js-sub-check").addEventListener("click", () => {
          /* 詳細の紙の中でも済ませられる。保存してある
             手順は時間割の行と同じ道（toggleSub。くり返しはその日だけ）ですぐに。まだ
             保存していない手順は、紙の中の控えに印を付けて、保存で一緒に入る。 */
          const saved = editing && store.getTodo(todoId);
          if (saved && (saved.subs || []).some((x) => x.id === s.id)) {
            const res = store.toggleSub(todoId, s.id, subDay);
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
          } else {
            s.done = !s.done;
          }
          haptic();
          paintSubs();
        });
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
      const el = KN.ui.drum(node(html`<div class="note-wheel" role="listbox" aria-label="${label}" tabindex="0"></div>`), WHEEL_ROW);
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

    /* ★は ⋯ の中へ移りました（上の heroMenu）。付いているかどうかは、
       頭の題の下に小さな星として出ます。 */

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
          if (!got.item) { KN.ui.toast(`「${got.product.name}」はすでにリストにあります`); return; }
          KN.ui.toast(`買うものに「${got.product.name}」を追加しました`, {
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
          lead: at ? lead : null, icon: iconKey, ...planPick(repeat) };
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
          lead: at ? lead : null, subs, icon: iconKey, ...planPick(repeat) });
        const undoDone = doneNow(rec);
        if (undoDone) KN.ui.toast(`「${title}」を完了しました ${tlClock(doneAt)}`, { action: { label: "元に戻す", onClick: undoDone } });
        /* 「までに」は締切の言い方で、10時の予定や「明日やる」に合わなかった（点検28）。日と時刻は「に」で。 */
        else KN.ui.toast(fixed
          ? `「${title}」を${when}に追加しました`
          : `「${title}」を追加しました`,
          rec ? { action: { label: "元に戻す", onClick: () => store.removeTodo(rec.id) } } : undefined);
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
          repeatEvery: v.repeatEvery, memo, flagged, minutes: v.minutes || (v.repeat ? null : KN.plan.NEW_MINUTES),
          ...planPick(v.repeat, v.repeatWeeks, v.kind), ...(v.endDay ? { endDay: v.endDay } : {}) });
        if (rec) { doneNow(rec); made.push(rec.id); }
      });
      haptic(12);
      handle.close();
      if (!made.length) return;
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
              memo, flagged, minutes: newMins(repeat), icon: iconKey, ...planPick(repeat) }));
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
    // 過ぎた予定は過ぎるだけ（X25）。どの棚にも置かない（期限切れにしない）。
    // 買い物の一件も、その日のもの（一日に一つ）。過ぎたら過ぎるだけ。
    if (n < 0 && (t.kind === "event" || t.shop)) return "past";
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

  /** 自分で選んだ絵（あれば）、無ければ題から推した絵。無ければ丸だけ。
   *  シート内の「いまの見え方」プレビューと、行そのものの両方が使います。 */
  function iconMarkHtml(titleText, key) {
    /* 保存済みの絵の名前は、どちらの辞書のものかを持っていない。両方に聞いて、答えたほうを使う。 */
    const svg = cachedArt("mark", key, titleText, () =>
      (key && (KN.iconsTodo.byKey(key) || productArt(key)))
      || KN.iconsTodo.find(titleText || "")
      || productArt(KN.productIcons.findKey(titleText || "")));
    return svg
      ? html`<span class="todo-mark">${KN.util.raw(svg)}</span>`
      : html`<span class="todo-mark is-plain"><i class="todo-dot"></i></span>`;
  }

  function todoMark(t) {
    return iconMarkHtml(t.title, t.icon);
  }

  /* ---------------- 丸薬の中の絵 ----------------

     絵は丸薬と同じところで色が変わる（過ぎたぶんは白抜き、まだのぶんはテーマ色）。
     だから `<svg>` ではなく**マスク**で置き、
     塗りは丸薬の背景と同じ式（`--pass` と高さ）の一枚——**境目を二か所で計算すると、
     伸びた丸薬や重なった行で必ずずれる**。

     品物の絵のシルエットもここへ通す。通さないと、品物の絵で当たった行（燃えるゴミ）
     だけ丸の中で黒いまま残る。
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

  /** 単色シルエットの絵（無ければ ""）。丸薬の中と、一日の道の連れの丸が使う。 */
  function silOf(t) {
    const key = t.icon;
    /* 引きかたが `iconMarkHtml` と違う（色つきへ落ちる前に、シルエットだけを
       三つ聞く）ので、覚えも別の棚に置きます。 */
    return cachedArt("sil", key, t.title, () =>
      (key && (KN.iconsTodo.byKey(key) || KN.iconsGoods.byKey(key)
        || KN.iconsFood.byKey(key)))
      || KN.iconsTodo.find(t.title || "")
      || productArt(KN.productIcons.findKey(t.title || "")));
  }

  /** 時間割の丸薬の中に置く絵。シルエットなら二色に割れる形で、
   *  色つきの絵ならそのまま。 */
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
    /* 紙の作りは買うものと一つ（KN.ui.iconPicker）。ここでの自動の推測は、
       行の絵と同じ引き方（こと辞書 → 品物辞書、iconMarkHtml と同じ順）です。 */
    const guess = (text) => KN.iconsTodo.findKey(text || "") || KN.productIcons.findKey(text || "") || "";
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
              と同じ揃え。時間割の丸薬（.tl-node）はここには来ません、
              あちらは時刻を持っている絵なので詳細の紙のままです。 */""}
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
    return wrap;
  }

  /* いま動いている行。二度押しで二重に走らせないための札。landing は済ませた札の並び（landFrom）。 */
  const finishing = new Set();
  let landing = [];

  /* 完了ボタンの長押し＝「できなかった」（−）で終わらせる（手順の長押しと同じ 500ms）。確定したあとの同じ指の
     click は、描き直しで新しいボタンに届くので、todo の id で見張って tick の頭で弾く（新しい pointerdown で消す）。 */
  const todoHoldAt = new Map();
  function holdSkip(btn, id) {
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
      todoHoldAt.delete(id);
      clear();
      x0 = e.clientX; y0 = e.clientY; pid = e.pointerId;
      document.addEventListener("pointermove", moved);
      timer = setTimeout(() => {
        clear();   // 決まったら揺れはもう見ない（丸が描き直しで消えると pointerup が届かず、document の見張りが残った）
        const t = store.getTodo(id);
        const row = rowOfCheck(btn);
        if (!t || t.done || finishing.has(id) || KN.app.heldTick(row)) return;
        todoHoldAt.set(id, Date.now());
        KN.motion.fire("warn", btn);
        const say = (res) => KN.ui.toast(`「${t.title}」${res.repeated ? `の次回は ${formatDay(res.due)} です` : "を「できなかった」にしました"}`, {
          actions: [{ label: "元に戻す", onClick: res.undo }], say: `「${t.title}」を「できなかった」にしました` });
        if (!row) { say(store.skipTodo(id)); return; }
        btn.querySelector("svg").outerHTML = KN.icons.svg("minus");
        finish(row, btn, () => store.skipTodo(id), { id, down: true }, say);
      }, 500);
    });
    btn.addEventListener("pointerup", clear);
    btn.addEventListener("pointercancel", clear);
    btn.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") clear(); });
    btn.addEventListener("touchmove", (e) => {
      const q = e.touches[0] || e.changedTouches[0];
      if (q && (Math.abs(q.clientX - x0) > KN.gesture.HOLD_SLOP || Math.abs(q.clientY - y0) > KN.gesture.HOLD_SLOP)) clear();
    }, { passive: true });   // 指は丸の外へ少しはみ出しても続ける
  }

  /** ✓の行：時間割の札・週の面の行・一覧の行。題に線を引く所（字を持つ箱）は、札なら中の .tl-item。 */
  const rowOfCheck = (btn) => btn.closest(".tl-row") || btn.closest(".wk-row, .item");
  const lineOf = (row) => row.querySelector(".tl-item") || row;

  function tick(id, checkEl) {
    if (finishing.has(id)) return;
    const heldAt = todoHoldAt.get(id);
    if (heldAt && Date.now() - heldAt < 2000) return;   // 長押しを決めた同じ指の click
    const row = checkEl && rowOfCheck(checkEl), held = row && KN.app.heldTick(row);
    if (held) { if (!held.twice) takeBack(held, checkEl); return; }
    const t = store.getTodo(id);

    /* 外すとき：札は線を引き戻してから、ほかの行はその場で。 */
    if (t.done) {
      const item = row && lineOf(row), ico = row && row.querySelector(".tl-ico");
      const back = () => { finishing.delete(id); store.toggleTodo(id); };
      if (!ico) { haptic(12); back(); return; }
      finishing.add(id);
      checkEl.setAttribute("aria-checked", "false");
      KN.motion.fire("uncheck");
      KN.ui.strike(item, true);
      ico.classList.add("is-unpop");
      setTimeout(back, KN.motion.ms("--m-check"));
      return;
    }

    if (!row) { sayDone(t, store.toggleTodo(id)); return; }

    /* 済ませるとき：丸がひと回りして、下の帯のチェックリストも跳ねる（片づいたことを、席が受け止める）。 */
    KN.motion.fire("check");
    KN.app.pokeTab("todo");
    KN.ui.burst(checkEl);
    const ico = row.querySelector(".tl-ico");
    if (ico) ico.classList.add("is-pop");
    row.classList.add(ico ? "is-flash" : "is-glow");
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
      if (row.querySelector(".tl-ico")) row.classList.add("is-done");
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
  function sayDone(t, res) {
    const d = res.doneId && store.getTodo(res.doneId);
    const at = d ? doneClock(d.doneAt) : "";
    const msg = res.repeated
      ? `「${t.title}」の次回は ${formatDay(res.due)} です`
      : `「${t.title}」${at ? ` ${at}` : ""}`;
    const acts = [];
    if (at) acts.push({ label: "時刻", onClick: (b) => editDoneAt(res.doneId, b) });
    acts.push({ label: "元に戻す", onClick: res.undo });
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
      day, todayKey(), face, weekMore, workOnly, laterOpen, pastOpen, TWO_COL.matches,
      TWO_COL.matches ? [facingPick, !!(KN.lock && KN.lock.hides("diary")), !!(KN.lock && KN.lock.hides("notes"))] : "",   // 見開き（構6）
      glanceCopyData && glanceCopyData.at, copyLaterOpen, [...copySent.keys()],   // PC の写し
      day === todayKey() ? planNow() : "",
      day === todayKey() && KN.screens.archive ? KN.screens.archive.midSig(day) : "",   // 頭の頁（構4a）
      KN.socialDaily ? KN.socialDaily.sig(face, day) : "",   // social の札・重ね（js/social-daily.js）
      /* 暦の段（calAll。題を押して 暦なし／週／月）は紙の中身を変えない——入れると、暦を伸ばすたびに紙を丸ごと組み直す。 */
      { ...st.settings, calAll: 0 },
      (store.dayLog(day) || {}).wake || "", (store.dayLog(day) || {}).sleep || "",
      [...openSubs].sort(),
      [...shelfOpen].sort(),   // 待つ・いつかの畳み（B1）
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
    /* 「いま」より上の頁を帯の裏へ送ってあった（物差しを見ていた）なら、頁が伸び縮みしたぶんだけ送りも合わせる
       ——物差しは動かず、頁は帯の裏のまま（doneRest）。頁を見ていた（上へ戻していた）ときは合わせない。
       組み直す前に測る（書く前に、まとめて）。 */
    const restWas = root ? doneRest(KN.app.scrollerOf(root)) : 0;

    /* 組む前に行の居場所を測り、組んだあと settle() で、もといた場所から滑らせる（ui.js の flipRows。
       日を丸ごと替えたときは向こうが見送る）。 */
    const at = face + shownDay(), settle = sheetNode && sheetNode.__at !== at ? () => {}   // 日・面を替えた一拍では滑らせない（日付なしの行だけが遠くから飛んでくる）
      : KN.ui.flipRows(els.body, ".tl-row, .tl-done-row, .tl-now, .wk [data-flip], .item-wrap, .todo-head");   // 済ませた札は下の済ませたものの行へ滑る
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

    [...els.body.childNodes].forEach((n) => {
      if (n !== keepSheet) n.remove();
    });

    /* 紙がそのままならおしまい（払う・引く・運ぶ・30秒の拍は紙に付いたまま）。 */
    if (keepSheet) {
      // 広い幅の月の面：暦は紙の左のカードに。盤が組み直されていたら差し替える。
      const slot = deskMonth() && keepSheet.querySelector(".mo-cal");
      if (slot && slot.firstChild !== els.cal) { slot.replaceChildren(els.cal); fitTall(els.cal); }
      restoreTop(keepTop); settle(); return;
    }
    sheetNode = null;

    /* 一日ぶんは白い紙の上に（暦と別の層）。探しているあいだは出さない（絞った結果は「一日」ではない）。 */
    const sheet = query ? els.body : node(html`
      <div class="tl-sheet"></div>
    `);
    if (sheet !== els.body) els.body.append(sheet);

    /* 空の画面は紙の中に（外に出すと、白い紙が空のまま上に残る）。一日ずつ見ているときは、用事が一件も無くても
       「今日｜週｜月」と一日の帯を出す（出さないと、初めての人が週・月へ行けない）——空は日の中で出す。 */
    if (!all.length && !oneDay()) {
      /* 用事が一件も無くても、今日の面の頭には「いま」より上の頁（構4a。送らない——下は空の一枚だけ）。 */
      const box = sheet !== els.body && oneDay() && face === "today" && shownDay() === todayKey() && headPage(todayKey(), true);
      if (box) sheet.append(box);
      sheet.append(node(html`
        <div class="empty">
          <div class="empty-art">${KN.util.raw(KN.emptyArt.donePad)}</div>
          <h2 class="empty-title">やることはありません</h2>
        </div>
      `));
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
      const car = node(html`<div class="day-car"><div class="day-track"></div></div>`);
      const track = car.querySelector(".day-track");
      track.append(faceSlide(shownDay(), open));
      const cols = deskMonth() ? node(html`<div class="mo-cols"><div class="card mo-cal"></div></div>`) : null;
      if (cols) { cols.firstChild.append(els.cal); cols.append(car); sheet.append(cols); } else sheet.append(car);
      // 月の面は、送ると暦の輪と題がついてくる（紙は組み直すたびに新しいので、ここで結ぶ）。
      if (monthFace()) sheet.addEventListener("scroll", followMonth, { passive: true });
      /* 指を受けるのは紙ぜんぶ——長期タスクの下の空白からも払えるように
         （day-swipe.js の「受け口は紙ぜんぶ」）。 */
      wireDaySwipe(car, track, open, cols ? car : sheet);
      if (cols) fitTall(els.cal);

      /* 次の組み直しで使い回せるように、いまの姿を控えます。 */
      sheetNode = sheet;
      sheet.__at = at;
      sheetSig = sheetDigest(shownDay());
      const rest = doneRest(KN.app.scrollerOf(root));
      restoreTop(keepTop >= restWas - 2 ? Math.max(0, keepTop + rest - restWas) : keepTop);
      if (settle.still) settle.still();
      const land = landTo(), ax = track.querySelector(".tl-axis");   // 測るのは settle の前に
      if (ax && ax.__paint) ax.__paint();   // 旗も行と一緒に滑るよう、先に立てる
      settle();
      if (land) land();
      return;
    }

    const rowsOf = (id) => open.filter((t) => groupIdOf(t, groups) === id);

    /* 棚は紙の中の一枚（.tl-shelves）に入れます。紙は送る器なので、横払いで指につかせる相手（transform）は
       紙そのものではなく中身。探しているあいだは紙が無いので、直に並べます。 */
    const shelves = sheet === els.body ? sheet : node(html`<div class="tl-shelves"></div>`);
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
    if (shelves !== sheet) wireShelfSwipe(sheet, shelves);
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
  let pastOpen = false;   // 今週の「過ぎた日」を開いているか（保存しない。週の面へ入るたびに畳む）
  // PC の写し（copyBlock）。読んだ写し・その「これから」を開いているか・命令を置いた行（"kind:id" → { at, due }）。
  let glanceCopyData = null, glanceAsked = false, copyLaterOpen = false;
  const copySent = new Map();
  /* 週の面の頭の右の「仕事だけ」。端末ごと（記録にもバックアップにも入れない）。 */
  const WORK_KEY = "kaimono-note-todo-work";
  let workOnly = (() => { try { return localStorage.getItem(WORK_KEY) === "1"; } catch (_) { return false; } })();
  /** 仕事だけで絞っているなら、仕事の用事だけ（今日・週・月の面で同じ一つ）。 */
  const mineT = (t) => !workOnly || t.side === "work";
  const doneOn = (t, d) => (t.done || t.archived) && (t.due || KN.util.dayKey(new Date(t.doneAt || 0))) === d;   // 日付なしは押した日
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

  /** 一日ぶんの時間割。頭も見出しも持ちません——日付は画面の題が言います。 */
  /** 今日の頁の頭（無ければ null）：「いま」より上の頁（screen-archive の midPage。日記は「時刻 日記」の一行だけ）。
      今日の問い・日記に書く・コピーは席1 の候の札の下。時間割に「いま」の札が立たない日は、終わりに「いま」と筆の一行。 */
  function headPage(day, pen) {
    const A = KN.screens.archive;
    if (!A) return null;
    const parts = [A.midPage(day)].filter(Boolean);
    if (pen && A.pen) {
      const row = node(html`<p class="tk-now"><b>現在</b><button type="button" class="tl-now-pen" aria-label="今のことを書く">${icon("edit")}</button></p>`);
      row.querySelector(".tl-now-pen").addEventListener("click", (e) => { e.stopPropagation(); A.pen(day); });
      parts.push(row);
    }
    if (!parts.length) return null;
    const box = node(html`<div class="tk-page"></div>`);
    box.append(...parts);
    return box;
  }

  /** その日ぶんの紙まるごと（時間割＋長期タスク）。横に払うと、この一枚が
      隣の日のものと入れ替わります。 */
  function daySlide(day, open) {
    /* R3（docs/redesign.md 6節）：一日の帯（畳んだ道）→ 時間割 → 時刻なし（前の日から・今週・これからを一枚に）→ 済ませたもの。
       中身 768px からは左に帯と時間割（と済ませたもの）、右に時刻なしと今週（css の .tk-day）。
       済ませたものは下の一枚なので送らない。 */
    open = open.filter(mineT);
    const el = node(html`<div class="day-slide tk-day"></div>`);
    /* 今日は頭に「いま」より上の頁（構4a。行は daily の頁と同じ——screen-archive の midPage。日記は一行だけ）。 */
    const sec = daySection(day, open);
    const tl = sec.querySelector(".js-tl");
    const box = day === todayKey() && headPage(day, !(tl && tl.__in && tl.__in.length));
    if (box && !TWO_COL.matches) el.append(box);
    el.append(sec);
    const side = node(html`<div class="tk-side"></div>`);
    /* 見開き（構6）：二列の幅では時刻なしを左の頁（時間割の下）へ、右の段は相手を選ぶ頁（年々・いまごろ・あした・ノート）。 */
    if (TWO_COL.matches) {
      sec.append(somedaySection(open));
      side.classList.add("sb");
      side.append(facingPage(day, open));
      /* 右の縁に小口（その日の年。なぞると席1 のその日へ）。 */
      if (KN.seasonBook && KN.seasonBook.edgeOf) side.append(KN.seasonBook.edgeOf(day.slice(0, 4)));
    } else side.append(somedaySection(open));
    /* social の今日の札（js/social-daily.js）。右の段（電話では時刻なしの上）の頭に。見開きでは頁の中へ——
       段は頁と小口を横に並べるので、外に置くと三つ目の列になって頁が潰れる。 */
    const soc = day === todayKey() && KN.socialDaily ? KN.socialDaily.card() : null;
    const lead = side.querySelector(".tk-facing") || side;
    if (soc) lead.prepend(soc);
    /* 二列の幅では、頁は右の頁の頭（左に置くと、書いた日ほど「いま」が窓の下へ落ちる。左はこれから・右は記録）。 */
    if (box && TWO_COL.matches) lead.prepend(box);
    el.append(side);
    if (sec.__done) el.append(doneSection(sec.__done));
    return el;
  }

  /** 済ませたもの（今日）。一行ずつ、済ませた順（doneList）。 */
  function doneSection(list) {
    const sec = node(html`<section class="todo-group tl-done-sec" data-group="done"><h2 class="tk-h">完了済み</h2></section>`);
    list.classList.add("card");
    sec.append(list);
    return sec;
  }

  /** 右の段の「今週」（中身 768px から。電話では組まない）。七日の行は週の面と同じ組み（weekDays）、日を押せばその日。 */
  /* ---- 見開きの右の頁（shots/vision/README.md 10・docs/desk.md「見開き」） ----
     相手は 年々・いまごろ（screen-archive の facing）・あした（次の日の予定とやること・今週）・ノート（最近直した）。
     中身の無い相手は札ごと出さない（無い過去は言わない）。選んだ相手はこの窓のあいだだけ（sessionStorage・記録に入れない）。 */
  const FACING = [["years", "過去の今日"], ["ima", "過去の同じ時期"], ["next", "明日"], ["notes", "ノート"]];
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
    box.append(list, weekCard(day, open));
    return box;
  }
  function facingNotes() {
    const NS = KN.screens.notes, list = NS && NS.recent ? NS.recent(6) : [];
    if (!list.length) return null;
    const sec = node(html`<section class="card fc-notes">
      ${list.map((n) => html`<button type="button" class="fc-row" data-note="${n.id}"><time>${KN.util.dayKey(n.updatedAt).slice(5).split("-").map(Number).join("/")}</time><span>${NS.headOf(n) || "ノート"}</span></button>`)}
    </section>`);
    sec.addEventListener("click", (e) => { const b = e.target.closest("[data-note]"); if (b) { haptic(); NS.open(b.dataset.note); } });
    return sec;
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
    el.querySelector(".seg").addEventListener("click", (e) => {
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
    el.querySelectorAll(".js-open[data-id]").forEach((b) => KN.ui.rowMenu(b, () => rowMenuOf(b.dataset.id, b)));
    KN.ui.holdMenu(el);
    return el;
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
      if (to === "week") pastOpen = false;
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
        <button type="button" class="wk-work" aria-pressed="${String(workOnly)}" aria-label="仕事のみ表示">仕事</button>
      </div>
    `);
    /* 今日｜週｜月 の右に 買うもの｜価格（daily の続きの面。app.js の shopSeg） */
    if (KN.app.shopSeg) el.firstElementChild.after(KN.app.shopSeg("todo"));
    el.addEventListener("click", (e) => {
      if (e.target.closest(".shop-seg")) return;
      if (e.target.closest(".wk-work")) {
        haptic();
        workOnly = !workOnly;
        try { if (workOnly) localStorage.setItem(WORK_KEY, "1"); else localStorage.removeItem(WORK_KEY); } catch (_) {}
        render();
        return;
      }
      const b = e.target.closest(".seg-btn");
      if (!b || b.dataset.face === face) return;
      if (b.dataset.face === "month") { openMonth(); return; }
      setFace(b.dataset.face, b.dataset.face === "today" ? todayKey() : shownDay());
    });
    return el;
  }

  /* 色は種類で分ける（予定・時間を取ったやること・締切）。仕事とくらしは「仕事だけ」で絞る。 */
  const KIND = (t) => (t.kind === "event" ? "var(--kind-event)" : "var(--kind-task)");
  const wkDot = (t, c) => html`<span class="chip-dot" style="--cat:${c || KIND(t)}"></span>`;
  const md = (k) => `${+k.slice(5, 7)}/${+k.slice(8)}`;
  const wkClock = (hm) => (KN.util.isTime(hm) ? hm.replace(/^0/, "") : "");
  /** 終わりの時刻（「10:00」）。時刻と長さのあるものだけ。 */
  const wkEndOf = (t) => {
    if (!wkClock(t.time) || !(t.minutes > 0)) return "";
    const [h, m] = t.time.split(":").map(Number);
    const e = (h * 60 + m + t.minutes) % 1440;
    return `${Math.floor(e / 60)}:${String(e % 60).padStart(2, "0")}`;
  };
  /* 週の面と月の面の一行は同じもの：時刻（そろえた列）→ 点 → 名前（細字）→ 終わりの時刻（薄く）→ くり返しの印。
     時刻を名前の後ろに置くと、時刻の左端が名前の長さで散り、上から時刻で追えない。
     点は名前の隣に——時刻の前に置くと、時刻の無い行で点だけが名前から3字ぶん離れて浮く。時刻の列には「締切」
     「〜10/28」も入る。 */
  const wkLine = (t, time, c, cls, end) => html`
    <button type="button" class="wk-ev js-open ${cls || ""}" data-id="${t.id}"><span class="wk-t">${time}</span>${wkDot(t, c)}<span class="wk-n">${t.title}</span>${end ? html`<span class="wk-end">〜${end}</span>` : ""}${t.repeat ? html`<span class="wk-rep">${icon("repeat")}</span>` : ""}</button>`;
  const wkHours = (min) => (min >= 60 ? `${Math.floor(min / 60)}時間${min % 60 ? `${min % 60}分` : ""}` : `${min}分`);

  /** 週の見出し：今週・来週・先週（ほかの週は日付の幅が題）と日付の幅。› で次の週（払うのと同じ）。 */
  function wkHead(w, next) {
    const U = KN.util, a = U.dayDate(w.from), z = U.dayDate(w.to), now = U.weekOf(todayKey()).from;
    const span = `${mdJa(w.from)}〜${a.getMonth() === z.getMonth() ? `${z.getDate()}日` : mdJa(w.to)}`;
    const name = { [now]: "今週", [U.shiftDay(now, 7)]: "来週", [U.shiftDay(now, -7)]: "先週" }[w.from];
    return node(html`<h2 class="wk-h">${name || span}${name ? html`<span class="wk-range">${span}</span>` : ""}${next
      ? html`<button type="button" class="wk-next" data-day="${U.shiftDay(w.from, 7)}" aria-label="次の週">${icon("chevron")}</button>` : ""}</h2>`);
  }
  /** まとめの一行（予定の数・作業時間・締切の数）。見出しのすぐ下で、色の見方も兼ねる。
      済まなかった数は出さない（決めごと4）。何も無ければ出さない。 */
  function wkSum(tally) {
    const parts = [tally.ev ? ["event", `予定 ${tally.ev}件`] : null, tally.min ? ["task", `作業時間 ${wkHours(tally.min)}`] : null,
      tally.due ? ["due", `期限 ${tally.due}件`] : null].filter(Boolean);
    if (!parts.length) return null;
    return node(html`<div class="wk-sum">${parts.map(([k, s]) => html`<span>${wkDot(null, `var(--kind-${k})`)}${s}</span>`)}</div>`);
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

    const row = (t, fact, c) => {
      const r = node(html`
        <div class="wk-row" data-id="${t.id}">
          ${wkDot(t, c)}<button type="button" class="wk-name js-open">${t.title}</button>
          ${fact ? html`<span class="wk-fact">${fact}</span>` : ""}
          <button class="check ${t.repeat ? "is-repeat" : ""}" role="checkbox" aria-checked="false"
                  aria-label="${t.title} を完了にする">${icon("check")}</button>
        </div>
      `);
      r.querySelector(".check").addEventListener("click", (e) => { e.stopPropagation(); tick(t.id, e.currentTarget); });
      holdSkip(r.querySelector(".check"), t.id);
      KN.ui.rowMenu(r, () => rowMenuOf(t.id, r));
      return r;
    };
    const list = (rows) => { const box = node(html`<div class="wk-list"></div>`); rows.forEach((r) => box.append(r)); return box; };

    // 過ぎた買い物の一件は、予定と同じく過ぎるだけ（その日に一つのもの）。
    const tasks = open.filter((t) => t.kind !== "event" && !t.trace && !(t.shop && t.due && t.due < today));
    let dues = [], marked = [];
    if (now) {
      const cp = copyBlock();
      if (cp) side.append(cp);
    }
    /* 今週（幅・›）→ まとめの一行 → 過ぎた日（畳む）→ 今日からの行 → 期限 → やること → 来週 → これから。
       大きな見出しは 今週・来週・これから の三つだけ（期限・やることは今週の中の小見出し）。過ぎた日を送って上へ
       隠すと、開いたとき見出しの無い今日の行から始まり、日曜は来週の行が今週の続きに見える。 */
    const tally = { ev: 0, min: 0, due: tasks.filter((t) => t.deadline && t.deadline >= w.from && t.deadline <= w.to).length };
    const fold = now && today > w.from;   // 過ぎた日のある今週
    const grid = weekDays(w, open, all, today, tally, fold && !pastOpen ? today : null);
    main.append(wkHead(w, true));
    const sum = wkSum(tally);
    if (sum) main.append(sum);
    if (fold) {
      const zk = U.shiftDay(today, -1), a = U.dayDate(w.from), z = U.dayDate(zk);
      const span = w.from === zk ? `${a.getDate()}日`
        : a.getMonth() === z.getMonth() ? `${a.getDate()}日〜${z.getDate()}日` : `${mdJa(w.from)}〜${mdJa(zk)}`;
      main.append(node(html`<button type="button" class="wk-past" aria-expanded="${String(pastOpen)}">過去の日<span class="wk-range">${span}</span><span class="wk-twist">${icon("chevron")}</span></button>`));
    }
    main.append(ruled(grid.__axis, grid));
    if (now) {
      dues = tasks.filter((t) => t.deadline && t.deadline <= w.to)
        .sort((a, b) => (a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : 0));
      if (dues.length) {
        side.append(node(html`<h3 class="wk-h is-sub">期限</h3>`));
        side.append(list(dues.map((t) => row(t, `${dWeek(t.deadline)}まで`, "var(--kind-due)"))));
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
        side.append(h);
      }
      if (marked.length) {
        const box = list((weekMore ? marked : marked.slice(0, 5))
          .map((t) => row(t, t.due === today ? "今日" : "")));
        if (marked.length > 5) {
          const more = node(html`<button type="button" class="wk-more">${weekMore ? "閉じる" : `ほか${marked.length - 5}件`}</button>`);
          more.addEventListener("click", () => { haptic(); weekMore = !weekMore; render(); });
          box.append(more);
        }
        side.append(box);
      }
    }

    if (now) {
      // 来週の七日。見出しは今週と同じ形（題と日付の幅）。
      const nx = U.weekOf(U.shiftDay(w.from, 7));
      main.append(wkHead(nx, false));
      const after = weekDays(nx, open, all, today);
      wkLanes(grid, after);
      main.append(ruled(after.__axis, after));
      side.append(laterBlock(tasks, dues, marked, w.from, nx.to));
    }
    /* 行が減ったぶん、下の行・見出し・物差しも一緒に滑って上がる（flipRows。: で始まるのは、行でない印）。 */
    el.querySelectorAll(".wk-row[data-id]").forEach((r) => { r.dataset.flip = r.dataset.id; });
    el.querySelectorAll(".wk-h, .wk-more, .wk-past, .wk-sum").forEach((h) => { h.dataset.flip = `:${h.textContent}`; });
    el.querySelectorAll(".wk-ruled").forEach((r) => { r.querySelector(".wk-ax").dataset.flip = `:x${r.querySelector("[data-day]").dataset.day}`; });
    el.addEventListener("click", (e) => {
      const sc = e.target.closest(".js-social");
      if (sc) { haptic(); KN.socialDaily.open(sc.dataset.sid); return; }
      const n = e.target.closest(".js-open");
      if (n) { haptic(); openSheet(n.closest("[data-id]").dataset.id, null); return; }
      const nx = e.target.closest(".wk-next");
      if (nx) { haptic(); goDay(nx.dataset.day); return; }
      if (e.target.closest(".wk-past")) { haptic(); pastOpen = !pastOpen; render(); return; }
      // 日の行は、どこを押してもその日の面へ。
      const d = e.target.closest(".js-day, .wk-evs, .wk-card");
      if (d) setFace("today", d.dataset.day);
    });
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
        <div class="wk-row ${sent ? "is-sent" : ""}">${wkDot({ kind: kind === "event" ? "event" : null })}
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
      to.append(r);
    };
    d.events.forEach((e) => line(lst, "event", e, e.time ? wkClock(e.time) : ""));
    todo.forEach((t) => line(lst, "todo", t, t.due === d.day ? "今日" : ""));
    if (later.length) {
      const head = node(html`<button type="button" class="wk-h wk-later-h" aria-expanded="${String(copyLaterOpen)}">今後のやること<span class="wk-twist">${icon("chevron")}</span></button>`);
      head.addEventListener("click", () => { haptic(); copyLaterOpen = !copyLaterOpen; render(); });
      box.append(head);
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
    box.append(head);
    if (!laterOpen) return box;
    const rest = tasks.filter((t) => !dues.includes(t) && !marked.includes(t)
      && !(t.due && t.due >= from && t.due <= to) && !(t.repeat && t.due));
    const fact = (t) => (t.shelf === "wait" ? (t.waitFor || "")
      : t.deadline ? `${mdJa(t.deadline)}まで` : t.due ? mdJa(t.due) : "");
    const rowOf = (t) => {
      const r = node(html`
        <div class="wk-row" data-id="${t.id}">
          ${wkDot(t)}<button type="button" class="wk-name js-open">${t.title}</button>
          ${fact(t) ? html`<span class="wk-fact">${fact(t)}</span>` : ""}
          <button class="check" role="checkbox" aria-checked="false" aria-label="${t.title} を完了にする">${icon("check")}</button>
        </div>
      `);
      r.querySelector(".check").addEventListener("click", (e) => { e.stopPropagation(); tick(t.id, e.currentTarget); });
      holdSkip(r.querySelector(".check"), t.id);
      KN.ui.rowMenu(r, () => rowMenuOf(t.id, r));
      return r;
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
  /* 今日から先はくり返しも立てる（store.fallsOn）。過ぎた日は、その日の予定（済の印に関わらず）だけ。
     まだのやることは今週・これからへ戻る（決めごと1）。週の札・月の面・暦の名前で分け合う。 */
  function itemsOn(k, open, all, today) {
    return (k >= today
      ? open.filter((t) => !t.endDay && t.repeat !== "daily" && store.fallsOn(t, k))
      : all.filter((t) => !t.endDay && t.due === k && !t.archived && t.kind === "event"))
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
    // 見出しとまとめの一行は週の面と同じ形。
    el.append(node(html`<h2 class="wk-h">${m + 1}月の予定<button type="button" class="wk-next" data-day="${monthStep(from, 1)}" aria-label="次の月">${icon("chevron")}</button></h2>`));
    const live = (t) => !t.archived && (!t.done || t.kind === "event");
    const bands = all.filter((t) => t.endDay && t.due && live(t) && t.due <= to && t.endDay >= from);
    const tally = { ev: bands.length, min: 0, due: 0 };
    const list = node(html`<div class="mo-list"></div>`);
    const days = new Map();
    for (let k = from; k <= to; k = U.shiftDay(k, 1)) days.set(k, itemsOn(k, open, all, today));
    const A = KN.tlLayout.strip(timed([...days.values()].flat()));
    const soc = KN.socialDaily ? KN.socialDaily.marks(from, to) : new Map();   // social の行事・準備開始日（重ね）
    for (let k = from; k <= to; k = U.shiftDay(k, 1)) {
      const rows = days.get(k), dues = duesAt(k, open, today);
      const starts = bands.filter((t) => (t.due < from ? from : t.due) === k);
      if (!rows.length && !dues.length && !starts.length && !(soc.get(k) || []).length) continue;
      tally.ev += rows.filter((t) => t.kind === "event").length;
      tally.min += rows.reduce((n, t) => n + (t.kind !== "event" && t.minutes > 0 ? t.minutes : 0), 0);
      tally.due += dues.length;
      const dd = U.dayDate(k);
      list.append(node(html`
        <div class="mo-day ${k === today ? "is-today" : ""}" data-day="${k}" data-ink="${U.inkOf(k)}" style="${ruleBars(rows, A)}">
          <button type="button" class="mo-date js-day ${KN.holiday && KN.holiday.of(k) ? "is-holiday" : ""}" data-day="${k}" data-wd="${dd.getDay()}" data-load="${KN.plan.loadOf(k)}" aria-label="${mdJa(k)}">
            <span class="mo-dn">${dd.getDate()}</span><span class="mo-wd">${"日月火水木金土"[dd.getDay()]}</span></button>
          <div class="wk-evs mo-evs ${k < today ? "is-past" : ""}" data-day="${k}">
            ${starts.map((t) => wkLine(t, wkClock(t.time), null, "is-event", md(t.endDay)))}
            ${rows.map((t) => wkLine(t, wkClock(t.time), null, t.kind === "event" ? "is-event" : "", wkEndOf(t)))}
            ${dues.map((t) => wkLine(t, "期限", "var(--kind-due)", "is-due"))}
            ${KN.socialDaily ? KN.socialDaily.lines(soc, k) : ""}
          </div>
        </div>`));
    }
    const sum = wkSum(tally);
    if (sum) el.append(sum);
    el.append(ruled(A, list));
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
  const wkCols = (n) => `calc(var(--gut) + var(--col)) ${n ? `repeat(${n}, 26px) ` : ""}minmax(0, 1fr)`;
  /** 今週と来週の七日の行で、帯の筋の数をそろえる（片方にだけ帯があると、時刻・点・名前の列が週の境で26pxずれた）。 */
  function wkLanes(...grids) {
    const n = Math.max(...grids.map((g) => +g.dataset.lanes || 0));
    grids.forEach((g) => { if (+g.dataset.lanes !== n) { g.style.gridTemplateColumns = wkCols(n); g.dataset.lanes = n; } });
  }

  /* ---- 罫が物差し（docs/redesign.md） ---- 日の行の上の罫が、その日の 5時→23時。時刻のある用事のところだけ太る
     （予定は塗り・やることは淡く。その日の刷り色で）。端は今日の面の物差しと同じ位置なので、日どうしも縦に比べられる。 */
  const timed = (rows) => rows.filter((t) => t.time).map((t) => {
    const a = KN.plan.toMin(t.time);
    return { atMin: a, untilMin: a + Math.max(15, Number(t.minutes) || 0), known: true, ev: t.kind === "event" };
  }).sort((p, q) => p.atMin - q.atMin);
  function ruleBars(rows, A) {
    let at = 0;
    const cut = timed(rows).flatMap((t) => {
      const l = Math.max(at, A.x(t.atMin) * 100).toFixed(2), r = (A.x(t.untilMin) * 100).toFixed(2);
      if (+r <= +l) return [];
      const g = `#0000 ${at}% ${l}%,var(--c-${t.ev ? "primary-fill" : "ink-2"}) ${l}% ${r}%`;
      at = r;
      return [g];
    });
    return cut.length ? `--bars:linear-gradient(90deg,${cut.join(",")},#0000 ${at}%)` : "";
  }
  /** 目盛りと行の一組（目盛りは送っても頭に貼りつき、その週・その月のあいだだけ居る）。 */
  const ruled = (A, list) => {
    const box = node(html`<div class="wk-ruled"><div class="wk-ax" aria-hidden="true"><span class="strip-tk">${A.ticks.map((m) => html`<span style="left:${(A.x(m) * 100).toFixed(2)}%">${Math.floor(m / 60) % 24}</span>`)}</span></div></div>`);
    box.append(list);
    return box;
  };

  /** from を渡すと、その日より前の行は作らない（今週の過ぎた日を畳んでいるとき）。数える（tally）のは七日ぶん。 */
  function weekDays(w, open, all, today, tally = {}, from = null) {
    const U = KN.util;
    const week = [...Array(7)].map((_, i) => U.shiftDay(w.from, i));
    const ks = from ? week.filter((k) => k >= from) : week;
    const live = (t) => !t.archived && (!t.done || t.kind === "event");
    const bands = all.filter((t) => t.endDay && t.due && live(t) && t.due <= w.to && t.endDay >= w.from)
      .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
    // 帯の筋（重ならない帯は同じ筋に）。畳んだ日だけにかかる帯は置かない。
    const ends = [];
    const placed = bands.filter((t) => t.endDay >= ks[0]).map((t) => {
      let l = ends.findIndex((e) => e < t.due);
      if (l < 0) { l = ends.length; ends.push(t.endDay); } else ends[l] = t.endDay;
      const a = ks.indexOf(t.due), z = ks.indexOf(t.endDay);   // 週の外（畳んだ日）から来る・外へ出る帯は端まで
      return { t, l, a: a < 0 ? 0 : a, z: z < 0 ? ks.length - 1 : z };
    });
    const n = ends.length;
    const each = week.map((k) => itemsOn(k, open, all, today));
    const rows = ks.map((k) => each[week.indexOf(k)]);
    const duesOn = (k) => duesAt(k, open, today);
    const soc = KN.socialDaily ? KN.socialDaily.marks(week[0], week[6]) : new Map();   // social の行事・準備開始日（重ね）
    tally.ev = (tally.ev || 0) + bands.length + each.flat().filter((t) => t.kind === "event").length;
    tally.min = (tally.min || 0) + each.flat().reduce((m, t) => m + (t.kind !== "event" && t.minutes > 0 ? t.minutes : 0), 0);
    const covered = (l, i) => placed.some((p) => p.l === l && p.a <= i && i <= p.z);
    // 何も無い日は日付を薄く・行を低く（字の太い日付が七つ並ぶと、中身より日付が目に入った）。
    const empty = (k, i) => !rows[i].length && !duesOn(k).length && !(soc.get(k) || []).length && !placed.some((p) => p.a <= i && i <= p.z);
    const wd = (k) => "日月火水木金土"[U.dayDate(k).getDay()];
    /* 一日を一行に（月の面と同じ罫線の行）。行の線は全部の列にまたがる .wk-card が引き、帯は行をまたいで通る。
       日付は数字と曜日を横に一行、行の頭にそろえる（月は見出しの幅にあるので書かない。今日は暦と同じ塗りの丸）。
       名前の列はいつも最後の列（-2）——帯の筋の数を今週と来週でそろえても（wkLanes）、置き直さずに済む。 */
    const A = KN.tlLayout.strip(timed(each.flat()));
    const grid = node(html`
      <div class="wk-week" data-lanes="${n}" style="grid-template-columns: ${wkCols(n)}">
        ${ks.map((k, i) => html`<i class="wk-card ${i === ks.length - 1 ? "is-last" : ""}" style="grid-row:${i + 1};${ruleBars(rows[i], A)}" data-day="${k}" data-flip=":c${k}" data-ink="${U.inkOf(k)}"></i>`)}
        ${ks.map((k, i) => html`
          <button type="button" class="wk-day js-day ${k === today ? "is-today" : ""} ${empty(k, i) ? "is-empty" : ""} ${KN.holiday && KN.holiday.of(k) ? "is-holiday" : ""}" style="grid-row:${i + 1}" data-flip="${k}" data-day="${k}" data-wd="${U.dayDate(k).getDay()}" data-load="${KN.plan.loadOf(k)}"
                  aria-label="${mdJa(k)}"><span class="wk-dn">${U.dayDate(k).getDate()}</span><span class="wk-wd">${wd(k)}</span></button>
          ${[...Array(n)].map((_, l) => (covered(l, i) ? "" : html`<i class="wk-gap" style="grid-row:${i + 1};grid-column:${2 + l}"></i>`))}
          <div class="wk-evs ${k < today ? "is-past" : ""}" style="grid-row:${i + 1};grid-column:-2" data-day="${k}" data-flip=":e${k}" data-ink="${U.inkOf(k)}">
            ${rows[i].map((t) => wkLine(t, wkClock(t.time), null, t.kind === "event" ? "is-event" : "", wkEndOf(t)))}
            ${duesOn(k).map((t) => wkLine(t, "期限", "var(--kind-due)", "is-due"))}
            ${KN.socialDaily ? KN.socialDaily.lines(soc, k) : ""}
          </div>`)}
        ${placed.map((p) => html`
          <button type="button" class="wk-band js-open ${p.t.endDay < today ? "is-past" : ""}" data-id="${p.t.id}" data-flip=":b${p.t.id}" data-ink="${U.inkOf(p.t.due)}" aria-label="${p.t.title}"
                  style="grid-column:${2 + p.l};grid-row:${p.a + 1} / ${p.z + 2}"><b>${[...p.t.title].map((c) => html`<span>${TATE[c] || c}</span>`)}</b></button>`)}
      </div>
    `);
    grid.__axis = A;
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
    const all = open.filter((t) => (t.endDay ? t.due <= day && day <= t.endDay : ahead ? store.fallsOn(t, day) : t.due === day));
    const closed = store.get().todos.filter((t) => doneOn(t, day));
    /* 終日の予定は物差しの上に一行ずつ（今日済ませたものは「済ませたもの」へ）。 */
    const isWhole = (t) => KN.plan.wholeDay(t, day);
    const whole = (day === todayKey() ? all : all.concat(closed)).filter(isWhole);
    const rows = all.filter((t) => !isWhole(t)), done = closed.filter((t) => !whole.includes(t));
    /* 一日の道は、何も無い日にも出します。空いた一日が、道の長さそのままで
       見えることにも意味があるので（今日なら、そこに人が立っています）。 */
    // 道は時間割の上か下（設定）。
    const below = store.get().settings.todoRoadAt === "below";
    const road = roadOn() && !(day < todayKey() && !rows.length && !done.length) ? dayStrip(day, rows, done, open) : null;   // 何も無かった過ぎた日に、空の物差しは置かない
    if (road && !below) sec.append(road);
    /* 前の日から（今日だけ）は時間割の上に独立した一枚。下の「日付なし」の中では見落とした（12月15日、利用者）。 */
    const prev = day === todayKey() ? prevCard(open) : null;
    if (prev) sec.append(prev);
    if (whole.length) sec.append(wholeRows(whole));
    if (!rows.length && !done.length) {
      /* 空の日も、全く無いときと同じ形（絵と題。一段ぶんの大きさ）。 */
      sec.append(node(html`
        <div class="empty is-quiet">
          <div class="empty-art">${KN.util.raw(KN.emptyArt.donePad)}</div>
          <h2 class="empty-title">やることはありません</h2>
        </div>
      `));
    } else {
      const tl = timeline(rows, { id: "day", day });
      sec.__done = tl.__done;   // 済ませたものの一覧は daySlide が紙の下の一枚へ
      sec.append(tl);
    }
    if (road && below) sec.append(road);
    return sec;
  }

  /* ---------------- 一日の道（js/day-road.js） ----------------

     時間割の上に、その日を一本の道にした地図を置きます。
     組み立ては時間割と同じ `buildDay`——二つが別々に数えると、
     地図と時間割が食い違うので。設定の「一日の道」で 上・下・出さない を選べます。 */
  const roadOn = () => store.get().settings.todoRoad !== false;
  /** 詰めるの口を出す日か（今日と先の日に動かせるやることが一つでもあれば、いつも）。 */
  const fillableDay = (day, rows) => day >= todayKey() && rows.some((t) => KN.plan.canFill(t, day));
  /** 詰めるの口が、畳んだ帯のカードに乗る（磨4）。乗らないときは時間割の頭。 */
  const fillInStrip = (day, rows) => roadOn() && fillableDay(day, rows);

  /** 一日の帯（docs/redesign.md 6節）：道を畳んだ一本（5〜23時）。予定は藍・やることは若竹・活動は藤の枠・いまの印・
      「次は◯◯／あと◯」・合計と空き（事実だけ）。
      位置は道と同じ物差しから引く（KN.tlLayout.strip——組み立ては時間割・道と同じ buildDay）。 */
  function dayStrip(day, rows, done, open) {
    const todos = rows.concat(done);
    const box = node(html`<section class="card day-strip" data-day="${day}"></section>`);
    {
      const s = store.get().settings, isToday = day === todayKey(), act = KN.activity, P = KN.plan;
      const plan = P.buildDay(day, act ? act.forRoad(day, todos) : todos, { start: s.dayStart, end: s.dayEnd, now: isToday ? planNow() : null });
      const nowMin = isToday ? P.toMin(KN.util.nowTime()) : null;
      const S = KN.tlLayout.strip(plan.items.map((it, k) => ({ id: k, atMin: it.atMin, untilMin: it.untilMin, known: !!Number(it.todo.minutes) })), { now: nowMin });
      const kind = (t) => (t.act ? "activity" : t.kind === "event" ? "event" : "task");
      const pct = (f) => `${(f * 100).toFixed(2)}%`;
      const shut = (t) => t.done || t.archived;
      /* 次の一行（道の「次の一行」と同じ読み方：進んでいる一件 → 次の決まった予定）。今日だけ。 */
      const live = plan.items.filter((it) => !shut(it.todo));
      const cur = nowMin == null ? null : live.find((it) => Number(it.todo.minutes) && nowMin >= it.atMin && nowMin < it.untilMin);
      const next = nowMin == null ? null : live.find((it) => it.fixed && it.atMin > nowMin);
      const left = next ? next.atMin - nowMin : 0;
      const wait = left > 0 ? `あと${P.humanSpan(left)}` : "今から";
      const sum = [S.planned ? `予定 ${P.humanSpan(S.planned)}` : "", day < todayKey() ? "" : `空き ${P.humanSpan(Math.max(0, S.free))}`].filter(Boolean).join("・");   // 過ぎた日の空きは言わない
      /* 読み上げは名だけを読むので、見えている「次は◯◯・予定と空き」も名に入れる。 */
      const said = cur ? `現在は ${cur.todo.title}、${tlClock(cur.until)}まで。` : next ? `次は ${tlClock(next.at)} ${next.todo.title}${left > 0 ? `、あと${P.humanSpan(left)}` : ""}。` : "";
      box.append(node(html`
        <div class="strip-open" role="img" aria-label="${said}${sum}">
          ${cur || next ? html`<span class="strip-top">
            <span class="strip-k">${cur ? "現在" : html`<b>${tlClock(next.at)}</b>`}</span>
            <span class="strip-next" style="--n:${ems((cur || next).todo.title).toFixed(1)};--r:${cur ? 5.2 : ems(wait).toFixed(1)}">${(cur || next).todo.title}</span>
            <span class="strip-left">${cur ? html`<b>${tlClock(cur.until)}</b>まで` : wait}</span>
          </span>` : ""}
          <span class="strip-wrap" style="--tick:${pct(60 / (S.to - S.from))};--at:${nowMin != null ? S.x(nowMin).toFixed(4) : 0}">
            <span class="strip-bar">
              ${nowMin != null ? html`<i class="strip-past" style="--w:${S.x(nowMin).toFixed(4)}"></i>` : ""}
              ${S.bars.map((b) => html`<i class="strip-b is-${kind(plan.items[b.id].todo)} ${shut(plan.items[b.id].todo) ? "is-done" : ""}" style="left:${pct(b.left)};width:${pct(b.width)}"></i>`)}
            </span>
            ${nowMin != null ? html`<i class="strip-pin"></i>` : ""}
          </span>
          <span class="strip-tk">${S.ticks.map((m) => html`<span style="left:${pct(S.x(m))}">${Math.floor(m / 60) % 24}</span>`)}</span>
          ${sum ? html`<span class="strip-sum">${sum}</span>` : ""}
        </div>`));
      /* 詰めるの口は「予定・空き」の行の右。ボタンの中にボタンは置けないので、
         カードの右下へ重ねる。帯が無い・道をひらいているときは、前のまま時間割の頭（.tl-sum）。 */
      if (fillInStrip(day, rows)) {
        box.classList.add("has-fill");
        const fb = node(html`<button type="button" class="tl-fill strip-fill js-fill">自動配置</button>`);
        fb.addEventListener("click", () => { haptic(); fillSheet(day); });
        box.append(fb);
      }
    }
    return box;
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
  /* 待つ・いつかの畳みを開いているか（3.0 の B1。保存しない——開くたびに畳んだまま）。 */
  const shelfOpen = new Set();

  /* 「これから」（3.0 の B1。前の「長期タスク」）。日の無い用事の欄で、下に「待つ n」「いつか n」を
     畳んで置く（docs/todo-items.md の「五つの状態」）。状態は due と shelf から読むだけ。 */
  /** 終日の予定の行（KN.plan.wholeDay）。何日にもまたがるものは終わりの日を右に。 */
  function wholeRows(list) {
    const el = node(html`<div class="tl-whole">${list.map((t) => wkLine(t, "終日", null, "is-event", t.endDay && md(t.endDay)))}</div>`);
    el.addEventListener("click", (e) => { const b = e.target.closest(".js-open"); if (b) { haptic(); openSheet(b.dataset.id, null); } });
    return el;
  }

  /** 日付なし（docs/redesign.md 6節）：今週の印・これから を一枚のカードに。前の日からは時間割の上（prevCard）。 */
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
    if (!all.length) return sec;
    sec.append(card);
    /* 並びは**手で決めたもの**（order）です。期限は文字で見えているので、
       並び順まで期限に決めさせると、二つのやり方で同じことを言うことに
       なります——並べ替えられるようにした以上、並びの持ち主は order の
       ほうにします。急ぐものを上に置きたければ、運べば済みます。 */
    const byOrder = (a, b) => (a.order || 0) - (b.order || 0);
    const week = (t) => (store.inWeek(t, today) ? 0 : 1);
    const list = node(html`<ul class="tl tl-someday"></ul>`);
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
      fold.querySelector(".tl-shelf-head").addEventListener("click", () => {
        haptic(10);
        if (shelfOpen.has(key)) shelfOpen.delete(key); else shelfOpen.add(key);
        render();
      });
      if (on) {
        const ul = node(html`<ul class="tl tl-someday is-shelf"></ul>`);
        items.slice().sort(byOrder).forEach((t) => ul.append(somedayRow(t)));
        fold.append(ul);
        wireDrag(ul, null);
      }
      card.append(fold);
    });
    return sec;
  }

  /* 「前の日から」（昨日を見に行かないと気付かないので）。日の過ぎたまだのやることを、
     今日の面の頭に七日前まで。記録は書き換えない（決めごと1）——済ませる・道へ運ぶ・紙で直す・行き先の札は手で。
     数は出さない・赤くしない。予定・買い物の一件・くり返し・待つ／いつかは除く。
     行き先の札（置いてあるだけでは何もしづらい）：行の右にもとの日。押すとその場で
     今日・明日・日を選ぶ・今週・これから・やめる（`prevMenu`）。一件ずつ・まとめて動かさない・開いたときに割り込まない。 */
  function prevSection(open) {
    const today = todayKey(), from = KN.util.shiftDay(today, -7);
    const rows = open.filter((t) => t.due && t.due < today && t.due >= from && !t.trace
      && !t.repeat && t.kind !== "event" && !t.shop && !t.shelf);
    if (!rows.length) return null;
    // 時刻なしのカードの中の一かたまり（見出しは持たない——行の右の札がもとの日を言う）。
    const sec = node(html`<div class="tl-prev-sec" data-group="prev"></div>`);
    sec.__n = rows.length;
    // 道へ運べば今日のその時刻に決まる（tl-someday の手つきのまま）。
    const list = node(html`<ul class="tl tl-someday tl-prev"></ul>`);
    rows.slice().sort((a, b) => (a.due === b.due ? (a.order || 0) - (b.order || 0) : a.due < b.due ? 1 : -1))
      .forEach((t) => {
        const li = somedayRow(t);
        const item = li.querySelector(".tl-item");
        const move = node(html`<button type="button" class="tl-move" aria-haspopup="menu"
          aria-label="${formatDay(t.due)}・移動先を選択">${formatDay(t.due)}${icon("chevron")}</button>`);
        move.addEventListener("click", (e) => { e.stopPropagation(); haptic(); prevMenu(t, move); });
        /* 札は丸の左に（丸は時間割のカードと同じく右端）。 */
        const chk = item && item.querySelector(":scope > .check");
        if (chk) chk.before(move); else if (item) item.append(move);
        list.append(li);
      });
    sec.append(list);
    wireDrag(list, null);
    return sec;
  }

  /** 前の日からの一枚（見出し「前の日から」＋カード）。数は出さない・赤くしない。 */
  function prevCard(open) {
    const prev = prevSection(open);
    if (!prev) return null;
    const box = node(html`<section class="tl-prev-top" data-group="prev-top"><h2 class="tk-h">前日までのやること</h2></section>`);
    const card = node(html`<div class="card tl-any"></div>`);
    card.append(prev);
    box.append(card);
    return box;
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
    if (KN.util.weekOf(today).to > today) items.push({ label: "今週", onPick: () => go("week") });
    items.push({ label: "日付なし", onPick: () => go("later") }, { label: "アーカイブ", onPick: () => go("stop") });
    KN.ui.popMenu(anchor, items);
  }

  /** 行の右クリック（docs/desk.md「右クリック」）：紙の ⋯ のうち開かずに済むもの（しまう・消す）。言葉と戻し方は紙と同じ。 */
  function rowMenuOf(id, el) {
    const t = store.getTodo(id);
    if (!t || store.replica()) return [];   // 写しの端末は直さない（docs/desk.md「段15」。押しても戻るだけ）
    /* X3：明日へ・日を選ぶ・写す（くり返しと済んだものは日を動かさない——くり返しの「この回だけ」は紙で）。 */
    const tomorrow = shiftDay(todayKey(), 1);
    const movable = !t.done && !t.repeat;
    const moveTo = (day) => {
      const was = store.getTodo(id);
      if (!was || was.due === day) return;
      const back = was.due || null;
      store.updateTodo(id, { due: day });
      haptic(14);
      KN.ui.toast(`「${was.title}」を${day === tomorrow ? "明日" : KN.util.formatDate(`${day}T00:00`)}に変更しました`, { action: { label: "元に戻す", onClick: () => store.updateTodo(id, { due: back }, { slip: false }) } });
    };
    return [
      movable && t.due !== tomorrow ? { icon: "chevron", label: "明日に変更", onPick: () => moveTo(tomorrow) } : null,
      movable ? { icon: "calendar", label: "日付を選択", onPick: () => KN.ui.popCalendar(el && el.isConnected ? el : document.querySelector(`#screen-todo [data-todo-id="${id}"]`) || document.body, { value: t.due, onPick: (d) => moveTo(d) }) } : null,
      /* くり返しには出さない：長押しで開くと指のすぐ下が「写す」になり、決まりごと二件目ができていた。紙の ⋯ のコピーは残る。 */
      t.repeat ? null : { icon: "copy", label: "複製", onPick: () => {
        const cur = store.getTodo(id);
        if (!cur) return;
        // 紙の「このやることをコピー」と同じ欄（くり返しの決まり・◯週ごと・またがる終わりも）。
        const n = store.addTodo({ title: cur.title, due: cur.due, deadline: cur.deadline, part: cur.part, time: cur.time, memo: cur.memo,
          repeat: cur.repeat, repeatDays: cur.repeatDays, repeatNth: cur.repeatNth, repeatEvery: cur.repeatEvery,
          repeatWeeks: cur.repeatWeeks, endDay: cur.endDay, shop: cur.shop,
          flagged: cur.flagged, minutes: cur.minutes, lead: cur.lead, icon: cur.icon, act: cur.act, kind: cur.kind, side: cur.side,
          subs: (cur.subs || []).map((x) => ({ title: x.title })) });
        if (!n) return;
        haptic(14);
        KN.ui.toast("複製しました", { action: { label: "元に戻す", onClick: () => store.removeTodo(n.id) } });
      } },
      { icon: "download", label: t.archived ? "アーカイブを解除" : "アーカイブ", onPick: () => {
        const cur = store.getTodo(id);
        if (!cur) return;
        const back = !!cur.archived;
        const undo = store.archiveTodo(id, !back);
        if (back && cur.done) store.toggleTodo(id);
        haptic(14);
        KN.ui.toast(`「${cur.title}」${back ? "のアーカイブを解除しました" : "をアーカイブしました"}`, { action: { label: "元に戻す", onClick: undo } });
      } },
      { icon: "trash", label: "削除", danger: true, onPick: () => {
        const undo = store.removeTodo(id);
        store.keepGone(undo);
        haptic(14);
        KN.ui.toast("削除しました", { action: { label: "元に戻す", onClick: undo } });
      } },
    ].filter(Boolean);
  }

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

  /** 長期タスクの一行。時間割の行と同じ組みで、時刻の列だけが空。 */
  function somedayRow(t) {
    const it = {
      todo: t,
      at: null, atMin: NaN, untilMin: NaN,
      fixed: false, clash: false,
      minutes: t.minutes || KN.plan.DEFAULT_MINUTES,
    };
    const li = itemRow(it, null, null, false, []);
    li.classList.add("is-someday");
    /* 期限は、題のすぐ近くに。事実の行（長さと同じところ）に置きます
       ——ここでいちばん効いてくる数なので、先頭に差し込みます。 */
    if (t.deadline) {
      const body = li.querySelector(".tl-body");
      let facts = li.querySelector(".tl-facts");
      if (!facts) {
        facts = node(html`<span class="tl-facts"></span>`);
        if (body) body.append(facts);
      }
      const over = t.deadline < todayKey();
      facts.prepend(node(html`
        <span class="tl-due ${over ? "is-over" : ""}">${formatDay(t.deadline)}まで</span>
      `));
    }
    /* 今週の印（決めた日の無いもの）は「今週」と（時刻なしのカード）。 */
    if (store.inWeek(t, todayKey()) && !t.due) {
      const body = li.querySelector(".tl-body");
      let facts = li.querySelector(".tl-facts");
      if (!facts) { facts = node(html`<span class="tl-facts"></span>`); if (body) body.append(facts); }
      facts.prepend(node(html`<span class="tl-week">今週</span>`));
    }
    /* 待つものは、何を待つかを小さく（B1）。 */
    if (t.shelf === "wait" && t.waitFor) {
      const body = li.querySelector(".tl-body");
      let facts = li.querySelector(".tl-facts");
      if (!facts) { facts = node(html`<span class="tl-facts"></span>`); if (body) body.append(facts); }
      facts.prepend(node(html`<span class="tl-wait">${t.waitFor}</span>`));
    }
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
    store.get().todos.forEach((t) => {
      if (!t.due || t.due >= today || t.repeat || t.trace || !(t.done || t.archived)) return;
      parts.push("d", t.id, t.due, t.icon || "", t.title);
    });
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
  function calMarkOf(load, done, edge, names) {
    return (key, out) => {
      const n = out ? 0 : (load.get(key) || 0);
      const e = edge.get(key) || { spans: [], dues: [] };
      const nodes = [];
      // またがる予定の帯（日のマスの下の細い筋）と期限の縁。名前は入れない（読み上げにだけ）。
      e.spans.forEach((p) => nodes.push(node(html`
        <i class="cal-span ${p.t.due === key ? "is-s" : ""} ${p.t.endDay === key ? "is-e" : ""}"
           data-ink="${KN.util.inkOf(p.t.due)}" style="--lane:${p.l}"></i>`)));
      if (e.dues.length) nodes.push(node(html`<i class="cal-due"></i>`));
      /* 印は名前だけ（絵の丸は何か分からない）。
         並びは 予定（またがる予定の始まりも）→ やること → 締切。週の段と月の段（ふつう）は先頭の二つ（札は CSS）、
         月の面の背の高い暦は入るだけ（入りきらない分は fitTall が「+n」に）。過ぎた日は済んだものも灰色で。
         毎日のくり返しは出さない（全部のマスに並ぶだけ）。「仕事だけ」は暦に効かせない。 */
      const today = todayKey();
      const rows = itemsOn(key, names.open, names.all, today), dues = duesAt(key, names.open, today);
      const starts = e.spans.filter((p) => p.t.due === key).map((p) => p.t);
      const ev = rows.filter((t) => t.kind === "event");
      const list = starts.concat(ev, rows.filter((t) => t.kind !== "event"), dues, key < today ? (done.get(key) || []) : []);
      const past = key < today ? "is-past" : "";
      /* 週の段・月の段（ふつう）で入りきらないときは、最後の札を「+n」に（月の面の fitTall と同じ形。電話は二つ・
         640px から三つ——is-o2・is-o3 がその幅で隠れる名前。黙って切らない）。 */
      const n2 = list.length > 2, n3 = list.length > 3;
      list.forEach((t, i) => nodes.push(node(html`<i class="cal-name ${t.kind === "event" ? "is-ev" : ""} ${past} ${n2 && i >= 1 ? "is-o2" : ""} ${n3 && i >= 2 ? "is-o3" : ""}" style="--cat:${i < starts.length + rows.length ? KIND(t) : "var(--kind-due)"}"><b>${t.title}</b></i>`)));
      if (n2) nodes.push(node(html`<i class="cal-more" aria-hidden="true" data-a="+${list.length - 1}" data-b="${n3 ? `+${list.length - 2}` : ""}"></i>`));
      return {
        cat: dayColor(key),
        label: (n ? ` やること${n}件` : "") + e.spans.map((p) => ` ${p.t.title}`).join("")
          + e.dues.map((t) => ` ${t.title}の期限`).join(""),
        nodes,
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
    sec.querySelectorAll(".cal-rest").forEach((e) => e.remove());
    sec.querySelectorAll(".cal-name.is-over").forEach((e) => e.classList.remove("is-over"));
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
    const line = name.offsetHeight + 2;   // 名前と名前のあいだ 2px
    const cap = Math.max(1, Math.floor((row - dots - 1) / line));
    grid.querySelectorAll(".cal-dots").forEach((d) => {
      const ns = d.querySelectorAll(".cal-name");
      if (ns.length <= cap) return;
      for (let i = cap - 1; i < ns.length; i++) ns[i].classList.add("is-over");
      d.append(node(html`<i class="cal-rest">+${ns.length - cap + 1}</i>`));
    });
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

    /* 過ぎた日の済んだやること（単発だけ）。過去のマスは記録なので、片づけても名前は残す
       （`open` は「まだ」だけ）。くり返しと控え（`trace`）は出さない——済ませるたびに過去の日へ並ぶので。
       予定は itemsOn が済の印に関わらず引くので、ここはやることだけ。 */
    const done = new Map();
    store.get().todos.forEach((t) => {
      if (!(t.done || t.archived) || t.repeat || t.trace || !t.due || t.due >= today || t.kind === "event") return;
      if (!done.has(t.due)) done.set(t.due, []);
      done.get(t.due).push(t);
    });

    /* 押した日はその日の棚へ。押した日には、その場で輪を移します。棚まで運んでから followScroll に
       数え直させると、その日に棚が無ければ（やることの無い日は棚が出ない）
       輪はどこにも移らず、押しても何も起きないように見えます。
       押した日を見ている——それがいちばん確かなことなので、先に言います。 */
    // 隣の月のマスにも出すので、前後一週ぶん広く引く。
    const edge = calEdges(KN.util.dayKey(new Date(year, month, -6)), KN.util.dayKey(new Date(year, month + 1, 7)));
    KN.calGrid.fill(sec, {
      year, month, outFocus: true,
      mark: calMarkOf(load, done, edge, { open: open || [], all: store.get().todos }),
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

  /* 今日の空き（いまの次の15分きざみから、この用事の長さが入る最初の空き）。道と同じ組み立て
     （活動・時刻の決まった予定・時刻なしの「ごろ」）を見る。入らなければ null（時刻なしで今日へ）。 */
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

  /* ---------------- 組み直し（docs/todo-timeline.md の「組み直し」） ----------------

     今日の残りに入るもの・入らないものを分けて見せ、入らないものに一件ずつ行き先の札。既定は明日、
     3回以上置き直したものは「これから」。「この形にする」で全部を一度に書き、元に戻す一回で全部戻る。
     紙を閉じれば何も変わらない。時刻の決まったもの・くり返しは動かさない（plan.refit）。 */
  function refitSheet() {
    const day = todayKey();
    const s = store.get().settings;
    const rows = store.openTodos().filter((t) => store.fallsOn(t, day));
    const r = KN.plan.refit(day, rows, { start: s.dayStart, end: s.dayEnd, now: KN.util.nowTime() });
    const span = (m) => KN.plan.humanSpan(m);
    const choice = new Map();   // id → { to, day }
    r.out.forEach((f) => choice.set(f.todo.id, { to: (f.todo.slips || []).length >= 3 ? "next" : "tomorrow" }));
    const box = node(html`
      <div class="refit">
        <p class="refit-left"><span>残り時間</span> <b>${span(r.avail) || "0分"}</b></p>
        <h3 class="refit-h">間に合うもの <span class="cat-head-count">${r.fit.length}</span></h3>
        <ul class="refit-fit">
          ${r.fit.map((f) => html`<li><span class="refit-t">${f.todo.title}</span><span class="refit-m">${span(f.minutes)}</span></li>`)}
        </ul>
        ${r.out.length ? html`<h3 class="refit-h">間に合わないもの <span class="cat-head-count">${r.out.length}</span></h3>
          <div class="refit-out"></div>` : html`<p class="refit-ok">すべて今日中に収まります</p>`}
      </div>
    `);
    const outHost = box.querySelector(".refit-out");
    let handle = null;
    r.out.forEach((f) => {
      const row = outRow(f.todo, f.minutes);
      outPicks(row, f.todo, f.minutes, choice, day, { half: true, split: true, close: () => { if (handle) handle.close(); } });
      outHost.append(row);
    });
    const foot = r.out.length ? node(html`<button type="button" class="btn btn-primary btn-block js-apply">この内容で変更</button>`) : null;
    handle = KN.ui.sheet({ title: "予定を組み直す", content: box, footer: foot, onClose: () => { handle = null; } });
    if (foot) foot.addEventListener("click", () => {
      const moves = [...choice.entries()].map(([id, c]) => ({ id, to: c.to, day: c.day }));
      const undo = store.applyRefit(moves);
      haptic([16, 40, 16]);
      KN.motion.fire("save");
      if (handle) handle.close();
      KN.ui.toast(`${moves.length}件の予定を変更しました`, { action: { label: "元に戻す", onClick: undo } });
    });
  }

  /** 入らないものの一行（組み直し・詰めるの紙）。行き先の札は outPicks が `.js-to` に置く。 */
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
  /** 入らないものの行き先の札。choice は id → { to, day }。o.half・o.split で「今日は半分」「分ける」を足す
      （o.close は「分ける」が紙を閉じる手）。 */
  function outPicks(row, t, minutes, choice, day, o) {
    const paint = () => {
      const c = choice.get(t.id);
      const opts = [
        { id: "tomorrow", label: "明日" },
        { id: "day", label: c.to === "day" && c.day ? formatDay(c.day) : "別の日" },
        { id: "next", label: "日付なし" },
        { id: "someday", label: "いつか" },
        o.half && !t.repeat && minutes >= 45 ? { id: "half", label: "今日は半分だけ" } : null,
        o.split && KN.unfold ? { id: "split", label: "手順に分ける" } : null,
      ].filter(Boolean);
      KN.ui.chipRow(row.querySelector(".js-to"), opts, {
        activeId: c.to,
        onPick: (id) => {
          if (id === "split") { if (o.close) o.close(); setTimeout(() => KN.unfold.open(t.id), 40); return; }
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
     ものには行き先の札（組み直しと同じ）。「この時刻にする」で全部を一度に書き、元に戻す一回で全部戻る。閉じれば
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
        isToday ? { id: "now", label: `現在 ${wkClock(now)}` } : null,
        ...later.map((x) => ({ id: x, label: wkClock(x) })),
        { id: "pick", label: fromId === "pick" ? wkClock(picked) : "その他" },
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
      r = P.fill(day, rows, { from: fromOf(), gap, guess, keep: [...keep, ...toEvent], order,
                              start: st.dayStart, end: st.dayEnd, now });
      chips();
      const seq = r.placed.map((p) => ({ todo: p.todo, at: p.at, minutes: p.minutes, guess: p.guess }))
        .concat(r.out.map((f) => ({ todo: f.todo, at: null, minutes: f.minutes, guess: !(Number(f.todo.minutes) > 0), out: true })));
      list.replaceChildren(...seq.map((x) => node(html`
        <li class="fill-row ${x.out ? "is-out" : ""}" data-id="${x.todo.id}" role="button" tabindex="0">
          <span class="fill-at">${x.at ? wkClock(x.at) : ""}</span>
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
              <span class="fill-at">${wkClock(f.at)}</span>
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

      /* 入らないもの。行き先は組み直しと同じ札（既定は明日、3回以上置き直したものは「これから」）。 */
      const oh = box.querySelector(".js-out");
      oh.replaceChildren();
      if (r.out.length) {
        oh.append(node(html`<h3 class="refit-h">収まらない <span class="cat-head-count">${r.out.length}</span></h3>`));
        r.out.forEach((f) => {
          const t = f.todo;
          if (!choice.has(t.id)) choice.set(t.id, { to: (t.slips || []).length >= 3 ? "next" : "tomorrow" });
          const row = outRow(t, f.minutes);
          outPicks(row, t, f.minutes, choice, day, {});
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
      section.append(box);
      wireReorder(box, g);
    }
    return section;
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
    const ax = edge && root.querySelector(".day-slide:not(.is-peek) .wk-ax");   // 週・月は、貼りつく時刻の目盛りの下
    return (parseFloat(getComputedStyle(bar).top) || 0) + bar.offsetHeight + (ax ? ax.offsetHeight : edge ? 16 : 0);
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
    // 今週の過ぎた日なら、畳んだ「過ぎた日」を開いてから（行が無いと送れない）。
    const today = todayKey(), unfold = !pastOpen && day < today && KN.util.weekOf(day).from === KN.util.weekOf(today).from;
    if (unfold) pastOpen = true;
    KN.calPeek.glide(peekOpts, () => {
      store.setCalPref("todo", { open: false });
      if (day !== shownDay()) setDay(day);
      else { markDay(day, true); if (unfold) render(); }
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

  function wireDaySwipe(viewport, track, open, surface) {
    KN.daySwipe.wire({
      viewport,
      track,
      surface,
      day: shownDay,
      /* 先の日へも行けます。ここは「これから何をするか」を組む画面なので、
         明日・あさっての時間割にも用があります。 */
      step: (d, dir) => (monthFace() ? monthStep(d, dir) : shiftDay(d, weekFace() ? dir * 7 : dir)),   // 週の面は週ずつ・月の面は月ずつ
      /* 隣の日も、いまの組み直しで拾った同じ一覧から組みます（`open` は
         日で絞る前のもの）。掴んでいるあいだ組み直しは止まっているので、
         この控えが古くなることはありません。 */
      slide: (d) => faceSlide(d, open),
      /* 隣の紙は、着いたときに据える送り位置（homeOf）に見せる。今日は頭の頁を送って開き、ほかの日は頭から
         （goDay と同じ）——送り位置を持ち越すと、今日→明日で紙が 146px 跳んでいた。週・月の面は今までどおり。 */
      lift: (el) => (dayFaceNow() ? swipeTop - homeOf(KN.app.scrollerOf(root), el) : 0),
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
          const sc = KN.app.scrollerOf(root);
          sc.scrollTop = Math.min(homeOf(sc, kept), Math.max(0, sc.scrollHeight - sc.clientHeight));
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
      top.append(box);
      wireReorder(box, plain);
    } else {
      top.append(node(html`<p class="todo-today-empty">今日のやることはありません</p>`));
    }
    panel.append(top);
    return panel;
  }

  /* ---------------- 今日の時間割 ----------------

     一本の線に沿って、今日が上から下へ流れます。左に時刻、線の上に丸い
     アイコン、右に用事。用事と用事のあいだが空いていれば、空いていると
     書きます——埋めません。**空きが見えること**が、配り直すための材料です。

     評価はしません。遅れていても赤くしませんし、「予定通り」も「達成率」も
     出しません。出すのは「いま何時か」と「何が残っているか」だけ。現実の
     生活は崩れるものだ、というのがこの画面の前提なので。

     組み立てそのものは js/plan.js が持ちます。ここは描くだけです。 */

  const timelineOn = () => store.get().settings.todoTimeline !== false;

  function timeline(rows, shelf) {
    const P = KN.plan;
    const s = store.get().settings;
    const isToday = !shelf || !shelf.day || shelf.day === todayKey();
    /* 今日を見ているときだけ「いま」を渡します。渡すと、まだ済んでいない
       時刻なしのものが**いまから先**に並びます——15時に開いて残りの用事が
       7時に並んでいても、配り直す役には立たないので。 */
    /* 済ませたものも出します。**今日それをした**ことが見えるのは、残りが何かと同じくらい大事なので。
       今日は紙の下の一覧へ、ほかの日は線の上に（下の doneItems）。組み立て側は、済んだものが
       「これからの時間」を食べないようにしています（plan.js の doneOf）。 */
    const day = shelf && shelf.day ? shelf.day : todayKey();
    const done = store.get().todos.filter((t) => doneOn(t, day));
    const plan = P.buildDay(day, rows.concat(done), {
      start: s.dayStart, end: s.dayEnd, now: isToday ? planNow() : null,
    });
    /* **今日の面では、済ませたものは物差しから外す**（終わったことが視界を邪魔しない・一日が一目で分かる）。
       下の一覧（doneList）に一行ずつ、済ませた順。物差しに残るのはまだのものだけで、
       過ぎた時間は空きとして畳まれる。ほかの日は今までどおり物差しの上に（その日の記録として）。 */
    const closedIt = (it) => it.todo.done || it.todo.archived;
    const doneItems = isToday ? plan.items.filter(closedIt) : [];
    if (isToday) plan.items = plan.items.filter((it) => !closedIt(it));
    /* 今日の用事をみな済ませたら、物差しは消さずに、いまの時から一日の終わりまでを一枚の札に（restRow）。
       物差しを空にすると、「いま」も出ない。 */
    const nowMin = KN.plan.toMin(KN.util.nowTime());
    const rest = isToday && !plan.items.length && doneItems.some((it) => it.todo.done || it.todo.trace)
      ? restOf(nowMin, plan.endMin) : null;
    if (rest && restLeft > 0) rest.fresh = true;   // いま最後の一件を済ませた（開いただけなら咲くのは arrive）
    if (isToday) restLeft = plan.items.length;
    /* 組み直しの口。入りきらない（over）ときだけ。
       詰めるの口は、今日と先の日に動かせるやることが一つでもあれば、いつも。畳んだ帯があればそちら。 */
    const fillable = fillableDay(day, rows) && !fillInStrip(day, rows);
    const sec = node(html`
      <div class="tl${rest ? " is-rest" : ""}">
        ${/* 「このあと空き◯分」は出しません。時間割そのものが、時刻の
              並びと帯の隙間で同じことを言っています。文で重ねて言うのは
              説明のしすぎです。

              超過（はみ出し）だけは残します——これは「読めば分かる」では
              なく、**詰め込みすぎている**という注意なので、他の事実とは
              性格が違います。 */""}
        ${plan.over || fillable
          ? html`<div class="tl-sum">
              ${/* 押せば組み直しの紙（3.0 の B3）。今日だけ。 */""}
              ${plan.over ? (isToday
                ? html`<button type="button" class="tl-over js-refit">1日の終わりを ${P.humanSpan(plan.over)} 過ぎます${icon("chevron")}</button>`
                : html`<span class="tl-over">1日の終わりを ${P.humanSpan(plan.over)} 過ぎます</span>`)
                : ""}
              ${fillable ? html`<button type="button" class="tl-fill js-fill">自動配置</button>` : ""}
            </div>` : ""}
        <ol class="tl-list js-tl"></ol>
      </div>
    `);
    const list = sec.querySelector(".js-tl");
    /* 一覧は物差しの中に置かず、daySlide が紙の下の一枚へ（送らない）。 */
    sec.__done = doneItems.length ? doneList(doneItems) : null;
    const rf = sec.querySelector(".js-refit");
    if (rf) rf.addEventListener("click", () => { haptic(); refitSheet(); });
    const fb = sec.querySelector(".js-fill");
    if (fb) fb.addEventListener("click", () => { haptic(); fillSheet(day); });

    /* 縦軸は時間（docs/timeline-scale-design.md）。位置・高さ・列は tl-layout が決め、
       ここは札に CSS 変数（--top・--h・--lane・--lanes。px）を置くだけ。重なりは列が言う。
       済んだ札もいつも出す。 */
    const B = clockBox();
    list.__in = plan.items.map((it, k) => ({
      id: k, atMin: it.atMin, untilMin: it.untilMin, known: !!Number(it.todo.minutes), least: leastOf(it, day),
      clock: 11 + B.h + (aboutOf(it) ? B.about : 0),
    }));
    /* 今日の物差しは、いまの時（正時に切り捨て）から——過ぎた時間は下の済ませたものが受け持つ。過ぎても
       まだの用事があれば、layout がその札の頭まで広げる。正時にそろえるのは、組み直すたびに頭が分ごとにずれないため。 */
    const nowHour = Math.floor(nowMin / 60) * 60;
    list.__opt = { start: isToday ? Math.min(nowHour, plan.endMin) : plan.startMin, end: plan.endMin, minH: cardH(SHORT_CARD), minUnknownH: cardH(SHORT_CARD) };
    /* みな済ませた日は、いまの時から一日の終わりまでを一つの空きとして畳む（高さは札の REST_H。畳んだ空きと同じく
       区間へ比例で割るので、「いま」はその中を下り、長期タスクを運んで落とせばその時刻に入る）。一日の終わりを
       過ぎていれば、いままで（棒は塗りきって、「いま」は札の下のきわ）。 */
    if (rest) Object.assign(list.__opt, { end: Math.max(plan.endMin, nowMin + 1), foldMin: 0, foldH: REST_H });
    list.__today = isToday && !rest;
    list.__day = day;
    list.__keys = plan.items.map((it) => subsKeyOf(it.todo, day));
    list.__items = plan.items;
    list.__rest = rest;
    const L = tlRelayout(list);
    tlScale(L, plan.items, rest).forEach((el) => list.append(el));
    const heads = [];
    L.cards.forEach((c) => {
      /* 時刻の字が先の札の字（「ごろ」も）にかかるなら、あとの札は字を出さない（列の隣どうし）。
         かかるのが自分の「ごろ」だけなら、時刻だけ出す。 */
      const it = plan.items[c.id];
      let about = aboutOf(it);
      let span = clockSpan(c, about, B);
      if (about && heads.some((s) => spansMeet(s, span))) { about = false; span = clockSpan(c, false, B); }
      const quiet = heads.some((s) => spansMeet(s, span));
      if (!quiet) heads.push(span);
      const li = itemRow(it, day, c, quiet, c.more.map((k) => plan.items[k]), about);
      li.__k = c.id;
      list.append(li);
    });

    /* 「いま」は、行の流れの中には置かない。**一枚の層**に乗せて、行の上に重ねる。行にすると、
       いまの時刻がある用事の**あと**にしか置けない——14時から18時の用事を15時に見ると、
       線が18時のあたりに出る。層にすれば、その行の中の正しい高さに置けて、しかも常に前に出る。 */
    const axis = node(html`<div class="tl-axis"></div>`);
    sec.append(axis);
    watchNow(sec, isToday);

    wireDrag(list, day);
    return sec;
  }

  /* ---------------- 手順をひらいた札は、下の札を押し下げる（§6-3 の (a)） ----------------

     ひらいた札の下端に、時間を持たない継ぎ目（手順の段の高さぶん）を入れて組み直す
     （tl-layout の open）。足す高さは測った値を鍵（subsKeyOf）で覚えておき、組み直しの
     たびに最初から使う——次の描きで跳ねない。中身が変わったら paint の fitOpen が測り直す。 */
  const subsPush = new Map();
  function subsKeyOf(t, day) { return day ? `${t.id}@${day}` : t.id; }

  /** 物差しを組み直して、札・目盛り・背骨・畳みの CSS 変数を書き直す（要素は作り直さない
      ——押し下げの滑りは CSS の top／height の移り変わり）。返すのは新しい物差し。 */
  function tlRelayout(list, peek) {
    const open = {};
    (list.__keys || []).forEach((key, k) => {
      if (openSubs.has(key) && subsPush.get(key) > 0) open[k] = subsPush.get(key);
    });
    const L = KN.tlLayout.layout(list.__in || [], { ...list.__opt, open, now: list.__today ? { min: KN.plan.toMin(KN.util.nowTime()), h: NOW_H } : null });
    const was = list.__tl;
    if (peek && was && was.now && was.now.key === L.now.key) { list.__tl = L; return L; }   // 居る所は同じ：置き場は変わらない
    list.__tl = L;
    KN.util.setVar(list, "--tl-total", L.height.toFixed(1));
    if (!was) return L;
    const byK = new Map(L.cards.map((c) => [c.id, c]));
    const scale = tlScale(L, list.__items, list.__rest);
    const old = [...list.children].filter((el) => !el.classList.contains("tl-row") && !el.classList.contains("tl-late-line"));
    const same = old.length === scale.length && old.every((el, i) => el.className === scale[i].className);
    for (const li of list.children) {
      if (li.classList.contains("tl-row")) {
        const c = byK.get(li.__k);
        if (!c) continue;
        KN.util.setVar(li, "--top", c.top.toFixed(1));
        KN.util.setVar(li, "--h", c.height.toFixed(1));
        li.dataset.top = c.top.toFixed(1);
        li.dataset.h = c.height.toFixed(1);
        sizeOf(c, list.__items[c.id], list.__day).forEach((on, i) => li.classList.toggle(i ? "is-low" : "is-short", on));
      } else if (same && old.includes(li)) {
        const n = scale[old.indexOf(li)];
        KN.util.setVar(li, "--top", n.style.getPropertyValue("--top"));
        if (n.style.getPropertyValue("--h")) KN.util.setVar(li, "--h", n.style.getPropertyValue("--h"));
      }
    }
    if (!same) { old.forEach((el) => el.remove()); list.prepend(...scale); }
    return L;
  }

  /** ひらいた札の中身（題の段＋手順の段）を測り、覚えた高さと違えば組み直す。滑っている
      あいだは測らない（動いている途中の高さを掴むので。終わりに一度呼ばれる）。 */
  function fitOpen(list) {
    if (list.classList.contains("is-push-open") || list.classList.contains("is-push-shut")) return;
    let changed = false;
    for (const li of list.children) {
      const wrap = li.__subWrap;
      if (!wrap || !li.classList.contains("tl-row")) continue;
      const key = list.__keys && list.__keys[li.__k];
      if (!key) continue;
      const item = li.querySelector(":scope > .item.tl-item");
      const base = (list.__tl.cards.find((c) => c.id === li.__k) || {}).height - (subsPush.get(key) || 0);
      const extra = wrap.classList.contains("is-open") && item
        ? Math.max(0, Math.ceil(item.getBoundingClientRect().height + 2 + wrap.getBoundingClientRect().height - base)) : 0;
      if (Math.abs(extra - (subsPush.get(key) || 0)) < 1) continue;
      subsPush.set(key, extra);
      changed = true;
    }
    if (changed) tlRelayout(list);
  }

  /* ---------------- いま、どこにいるか ----------------

     縦軸が時間なので、「いま」の高さは式で出ます：y(いま)（tl-layout。畳んだ区間の
     補正も込み）＋ 一覧の上の余白。行の中は測りません。 */

  function watchNow(sec, isToday) {
    const list = sec.querySelector(".js-tl");
    const axis = sec.querySelector(".tl-axis");
    if (!list || !axis) return;
    const paint = () => paintNow(sec, list, axis, isToday);
    axis.__paint = paint;
    /* 色だけ置き直す（開いたときの流れ。測らない）。 */
    axis.__pass = () => {
      const nowMin = isToday ? KN.plan.toMin(KN.util.nowTime()) : null;
      markPass(list, passAt(list, nowMin), nowMin);
    };
    /* 返した時点では、まだ親に付いていません（高さが0です）。付いた瞬間
       にも、手順をひらいて伸びたときにも呼ばれるので、測り直す口はこれ
       一つで足ります。 */
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(paint).observe(list);
    } else {
      requestAnimationFrame(paint);
    }
  }

  /** いまの時刻が、時間割の層（.tl）のどの高さに当たるか。無ければ null。
      一日の範囲の外なら端に寄せる。 */
  function nowY(sec, list, nowMin) {
    const L = list.__tl;
    if (!L || (!L.cards.length && !L.folds.length)) return null;
    const m = Math.min(L.to, Math.max(L.from, nowMin));
    return list.offsetTop + list.clientTop + listPad(list) + (L.now ? L.now.top : L.y(m));
  }
  function listPad(list) {
    if (list.__pad == null) list.__pad = parseFloat(getComputedStyle(list).paddingTop) || 0;
    return list.__pad;
  }

  /* **先に測って、あとから書く。** 測るのは時刻の字の箱（clearOfClocks）だけ。 */
  function paintNow(sec, list, axis, isToday) {
    /* いまの時刻は、描くたびに時計から読み直します。組み立てたときの値を
       持ち回ると、線が置かれた時刻のまま固まるので。 */
    const nowMin = isToday ? KN.plan.toMin(KN.util.nowTime()) : null;

    // ⓪ ひらいた札の高さを合わせる（測って、違えば組み直す）。「いま」が次の空き・用事へ移った分には、札の居場所も。
    fitOpen(list);
    if (list.__today && !list.classList.contains("is-dragging")) {
      const was = list.__tl, L = tlRelayout(list, true);
      if (L.now.key !== was.now.key && !KN.motion.still()) {
        list.classList.add("is-push-open");
        setTimeout(() => list.classList.remove("is-push-open"), KN.motion.ms("--m-sheet-open"));
      }
    }

    // ① 測る（まだ何も書かない）
    let at = null, y = null;
    if (nowMin != null) {
      y = nowY(sec, list, nowMin);
      if (y != null) at = list.__tl.now && list.__tl.now.key ? y : clearOfClocks(sec, list, y);
    }

    // ② 書く
    markPass(list, passAt(list, nowMin), nowMin);
    growLate(list, nowMin, at == null ? null : at - (y - (list.__tl.now ? list.__tl.now.top : list.__tl.y(Math.min(list.__tl.to, nowMin)))));
    const had = axis.firstElementChild;   // 旗は使い回す（滑っている途中の旗を捨てない）
    if (at == null) axis.textContent = "";
    else if (!had) axis.append(nowMark(nowMin, at));
    else {
      had.style.top = `${at.toFixed(1)}px`;
      had.firstElementChild.textContent = tlClock(KN.plan.toTime(nowMin));
    }
  }

  /** 過ぎてもまだの用事（長さを決めた・まだ・決めた終わりを過ぎた、今日だけ。道の `is-late` と同じ条件）。
      いちばん上の一件の頭から「いま」の札まで、頁の左の端に一本だけ（`.tl-late-line`）——一件ずつ引くと何本も並び、
      終わりの時刻から引くと、畳んだ空きでは札の上に短い切れ端が残る。色は変えない（橙は道だけ）。
      押すとその用事、二件以上なら一覧の紙。「いま」に近い時刻の目盛りの字は引っこめる。 */
  function growLate(list, nowMin, ny) {   // ny … 旗の頭（一覧の中の高さ）
    if (!list.__tl) return;
    const late = [];
    for (const li of list.children) {
      if (li.classList.contains("tl-tick")) {
        const ty = Number(li.dataset.y);   // 目盛りの字は線の高さに真ん中（上下 9px）
        li.classList.toggle("is-near-now", ny != null && ty + 11 > ny && ty - 11 < ny + NOW_H);
        continue;
      }
      if (!li.classList.contains("tl-row")) continue;
      const on = ny != null && li.dataset.len === "1" && !li.classList.contains("is-about")
        && !li.classList.contains("is-done") && nowMin > Number(li.dataset.until);
      li.classList.toggle("is-late", on);
      if (on) late.push(li);
    }
    let line = list.querySelector(":scope > .tl-late-line");
    const head = (li) => Number(li.dataset.top);
    const first = late.sort((a, b) => head(a) - head(b))[0];
    const top = first ? head(first) : 0;
    if (!first || ny - top < 0.5) { if (line) line.remove(); return; }
    if (!line) {
      line = node(html`<li class="tl-late-line"></li>`);
      line.addEventListener("click", () => {
        const ids = line.__ids || [];
        const items = (list.__items || []).filter((it) => ids.includes(it.todo.id));
        if (items.length > 1) moreSheet(items);
        else if (ids[0]) openSheet(ids[0], null);
      });
      list.append(line);
    }
    line.__ids = late.map((li) => li.dataset.todoId);
    const it = (list.__items || [])[first.__k];
    if (it) KN.util.setVar(line, "--cat", tlColorOf(it.todo, it.atMin));
    KN.util.setVar(line, "--top", top.toFixed(1));
    KN.util.setVar(line, "--h", (ny - top).toFixed(1));
  }

  /** いまの時刻を、用事の時刻とぶつからない高さへ逃がします。

      いまの時刻は塗りの境目に置く。境目が丸薬の頭のすぐ近くに来ると、その用事の時刻と字が重なって
      どちらも読めない（「14:45」と「15:11」）。**動かすのは、いまの時刻のほう**——用事の時刻は丸薬の頭を
      離れると何を指すのか言えなくなるが、いまは境目そのものが色で見えている。

      札は「いま」の高さから下へ下げる（上の端＝いま）。もう始まっている用事なら時刻の字の下へ、まだなら上へ逃がす。 */
  const NOW_H = 22;                         // .tl-now の札の高さ
  const ONE_CARD = 48;                      // 題と長さが一行に収まる札の高さ（tl-layout の least）
  const SHORT_CARD = 60;                    // これより低い札は一行（.is-short。左の時刻も札の縦中央）
  const LOW_CARD = 76;                      // これより低い札はメモを外す（.is-low。題が折れるなら LINE を足す）
  const LINE = 24;                          // 題の一行

  /** 札の最低の高さ：題と右の事実（長さ・手順の数ほか）が一行に並べば低く、題が折れて下に事実が付くなら高く（60px だと長さの字が
      半分に切れた）。測らず字の数で（全角 1・半角 .56）。電話の幅で見て、広い器でも同じ高さに。
      「ごろ」が付く用事は左の列が二段なので並べない（続くと「いま」の札の入るすき間が無くなる）。 */
  /** [一行にする, メモを外す]。 */
  const sizeOf = (c, it, day) => [c.height < cardH(SHORT_CARD), c.height < cardH(LOW_CARD + (leastOf(it, day) > cardH(SHORT_CARD) ? LINE : 0))];
  const ems = (s) => [...String(s || "")].reduce((n, c) => n + (c > "\u02ff" ? 1 : .56), 0);
  function leastOf(it, day) {
    const t = it.todo, k = clockBox().h / 20;
    const room = (Math.min((els.body && els.body.clientWidth) || 393, 430) - 170) / k;
    const facts = (t.minutes ? ems(KN.plan.humanSpan(it.minutes)) * 14 : 0) + (t.side === "work" ? 34 : 0)
      + (store.subCount(t, day).total ? 62 : 0) + (t.shop ? 36 : 0) + ((t.done || t.archived) && t.doneAt ? 58 : 0);
    const title = ems(t.title) * 17;
    return cardH(title + facts <= room && !aboutOf(it) ? ONE_CARD : title > room && facts ? SHORT_CARD + LINE : SHORT_CARD);
  }

  /* 左の時刻の字が列の中で占める縦の幅（CSS の .tl-time と同じ置き方）。「ごろ」（.tl-about）は時刻の下に
     浮くので、札の高さや隣の時刻を見るときはそのぶんも数える——数えないと、30分の札の「ごろ」が次の札の
     時刻と1時間ごとの時刻にかかる。箱は字の大きさ（--fs-k）で伸びる。 */
  const fsK = () => parseFloat(document.documentElement.style.getPropertyValue("--fs-k")) || 1;
  /** 札の高さの倍率。大きい字では札も伸ばす（60px のままだと、特大で二行の題の下半分が切れた）。小さい字でも指の的は縮めない。 */
  const cardH = (px) => Math.round(px * Math.max(1, fsK()));
  function clockBox() {
    const k = fsK();
    return { h: 20 * k, about: 11 * k };
  }
  /** 時刻の下に「ごろ」が付く用事か（itemRow と同じ条件）。 */
  function aboutOf(it) {
    const t = it && it.todo;
    return !!(t && !it.fixed && it.at && !t.done && !t.archived);
  }
  /** [上, 下]。低い札は縦中央（「ごろ」が付けば時刻とひとかたまりで）、ほかは頭から 11px（題の一行目の高さ。css の .tl-time）。 */
  function clockSpan(c, about, B) {
    const h = B.h + (about ? B.about : 0);
    const top = c.height < cardH(SHORT_CARD) ? c.top + c.height / 2 - h / 2 : c.top + 11;
    return [top, top + h];
  }
  const spansMeet = (a, b) => a[0] < b[1] - 1 && b[0] < a[1] - 1;

  /* 用事の時刻の箱は**測らずに**、組んだ高さ（行の data-top・data-h と clockSpan）から出す。開いた一拍は行が
     上から浮かぶ動きの途中で、測ると動く前の位置をよけて、着いた時刻の字に札が乗る。 */
  function clearOfClocks(sec, list, y) {
    const B = clockBox();
    const base = list.offsetTop + list.clientTop + listPad(list);
    let out = y;
    for (const li of list.children) {
      if (!li.classList.contains("tl-row")) continue;
      const el = li.querySelector(":scope > .tl-time");
      if (!el || !el.textContent.trim()) continue;
      const c = { top: Number(li.dataset.top), height: Number(li.dataset.h) };
      if (!isFinite(c.top) || !isFinite(c.height)) continue;
      const about = !!el.querySelector(".tl-about");
      const [t0, t1] = clockSpan(c, about, B), a = base + t0 - 2, b = base + t1 + 2;
      if (out + NOW_H <= a || out >= b) continue;
      out = y >= base + c.top - 0.5 ? b : a - NOW_H;
    }
    return out;
  }

  /* ---- 開いたとき、過ぎたぶんが上から流れて「いま」に着く（roadmap-unify の U16） ----

     時計を一日の頭（いちばん上の行の始まり）から本当のいままで、`--m-fill`・
     `--ease-out` で早回しするだけ。塗りの式（markPass）は同じなので、丸薬・背骨・
     破線が一つの数のまま上から染まる。「いま」の札と `is-live` は本当の時刻のまま
     （色が札へ着く）。流れているあいだに組み直されても、同じ時計から続く（paintNow も
     passAt を通る）。動きを減らす設定では arrive が来ない。 */
  let sweep = null;
  function passAt(list, nowMin) {
    if (!sweep || nowMin == null) return nowMin;
    const x = (performance.now() - sweep.t0) / sweep.dur;
    if (x >= 1) { sweep = null; return nowMin; }
    let from = null;
    for (const li of list.children) {
      // みな済ませた日は、いまから一日の終わりまでの札（.tl-rest）の頭から。
      if (!li.classList || !(li.classList.contains("tl-row") || li.classList.contains("tl-rest"))) continue;
      const a = Number(li.dataset.at);
      if (isFinite(a)) { from = a; break; }
    }
    if (from == null || from >= nowMin) return nowMin;
    return from + (nowMin - from) * sweep.ease(Math.max(0, x));
  }
  KN.motion.onArrive((el) => {
    if (el.id !== "screen-todo" || !root) return;
    const M = KN.motion;
    sweep = { t0: performance.now(), dur: M.ms("--m-fill"), ease: M.curve("--ease-out") };
    const run = sweep;
    const frame = () => {
      if (sweep !== run) return;                    // 次の arrive が引き継いだ
      if (performance.now() - run.t0 >= run.dur) sweep = null;   // 最後の拍は本当のいまで塗る
      root.querySelectorAll(".tl-axis").forEach((ax) => { if (ax.__pass) ax.__pass(); });
      if (sweep === run) requestAnimationFrame(frame);
    };
    frame();   // 描かれる前に頭の色へ
  });

  /* ---------------- 過ぎたぶんは、色。まだのぶんは、灰色 ----------------

     どこまで来たかは**丸薬の中**で言う（上から色が下りてきて、下はまだ灰色）。数はひとつ（--pass：0＝まだ、
     1＝過ぎた）で、行ごとに「始まり〜終わり」を時計がどこまで通ったか。丸薬・背骨・破線の色がすべてこれから出る。

     **今日を見ているときだけ**（明日が一日ぶん灰色だと、これから組む画面として読めない）。済ませたものは
     いつでも色のまま（1 に留める）。30秒ごとに置き直す（組み直しはしない）。 */
  /** liveMin は「いま進んでいる一件」を決める本当の時刻（流れているあいだも動かさない）。 */
  function markPass(list, nowMin, liveMin = nowMin) {
    /* 背骨の区間（.tl-seg）と畳んだ空き（.tl-fold）、みな済ませた日の札（.tl-rest）も同じ数で塗る——札と線で境目が割れない。 */
    for (const li of list.children) {
      if (!li.classList) continue;
      const row = li.classList.contains("tl-row");
      if (!row && !li.classList.contains("tl-seg") && !li.classList.contains("tl-fold") && !li.classList.contains("tl-rest")) continue;
      const a = Number(li.dataset.at), end = Number(li.dataset.until);
      const known = isFinite(a) && isFinite(end) && end > a;
      /* 時刻を決めていない用事（is-about）の時刻は、組み立てがいまから先へ詰めた目安。開いて見ているあいだに
         時計が追いついても、始めたことにしない（塗らない・is-live にしない・過ぎてもまだにしない）。組み直せば、
         いまから先へ置き直る。 */
      const about = row && li.classList.contains("is-about");
      let pass;
      if (about) pass = 0;
      else if (nowMin == null || !known || li.classList.contains("is-done")) pass = 1;
      else if (nowMin >= end) pass = 1;
      else if (nowMin <= a) pass = 0;
      else pass = (nowMin - a) / (end - a);
      KN.util.setVar(li, "--pass", pass.toFixed(3));
      if (!row) continue;
      /* いま進んでいる一件。うすい地は残します——「いま目を向けるのは
         ここ」という合図で、塗りの境目とは別のことを言っているので。
         済ませたものには出しません。 */
      const live = !about && liveMin != null && known && liveMin > a && liveMin < end
        && !li.classList.contains("is-done");
      li.classList.toggle("is-live", live);
      /* 柱の色は、いまの札の頭まで（札は時刻の字の下へ下がるので、割合のままだと手前で切れる）。札の下に残りが少しなら柱も札まで。 */
      if (live) {
        const n = list.__tl.now, h = Number(li.dataset.h), d = n && n.key === "c" + li.__k ? n.top - li.dataset.top : 0;
        KN.util.setVar(li, "--live", (d ? d * pass * (end - a) / (liveMin - a) : pass * h).toFixed(1));
        KN.util.setVar(li, "--bar", d && h - d < NOW_H + 14 ? `${(d + NOW_H).toFixed(1)}px` : "100%");
      }
      if (live) li.setAttribute("aria-current", "time");
      else li.removeAttribute("aria-current");
    }
  }

  /* 「いま」は、黙っていると止まります。

     画面を組み直すのは、その日が変わったときと、やることの数が変わった
     ときだけです（app.js の onMinute）。つまり15時に開いたまま16時になっても、
     線は15時のところに居ます。**いまを指す線が、いまを指していない**のは、
     ただ無いより悪い——見た人はそれを信じるので。

     組み直しはしません。線だけ置き直せば足ります（行の高さは変わらない
     ので、置き場所は同じ折れ線から読めます）。組み直すと、読んでいる
     途中で行が動いたり、つまんでいるものが落ちたりします。 */
  /* 拍は**分の変わり目**にそろえます。30秒ごとだと、時計が変わってから最大30秒、道の人と「いま」
     が前の分のまま残り、歩く人（day-road.js の paint）も遅れて歩く。 */
  const nowTick = () => setTimeout(() => {
    nowTick();
    if (!root || document.hidden) return;
    /* 別のタブを見ているときは、測っても 0 しか返りません（消えている
       ので）。戻ってきたときは ResizeObserver が呼んでくれます。 */
    if (!root.offsetParent && root.offsetHeight === 0) return;
    if (tlDrag) return;   // 運んでいる最中は触りません
    paintNowAll();
  }, 60000 - (Date.now() % 60000) + 250);
  nowTick();

  function paintNowAll() {
    root.querySelectorAll(".tl-axis").forEach((el) => {
      if (typeof el.__paint === "function") el.__paint();
    });
  }

  /* **戻ってきたら、すぐ一度。** 30秒の見回りだけでは、最初の拍まで「いま」が閉じた時刻のまま残る。
     組み直しも頼む：分が変わっていれば、時刻を決めていないものが**いまから先へ**置き直される（頼まないと、
     朝に組んだ「7:00ごろ」が昼に開いても過ぎた場所に残る）。開いて見ているあいだは組み直さない（読む途中で行が動く）。
     道の人も歩く。読み込みの pageshow（persisted でない）は数えない——onEnter が歩かせていて、組み直しが
     挟まると歩きの途中から頭へ跳ぶ。 */
  function wakeNow(e) {
    if (!root || document.visibilityState !== "visible") return;
    if (!root.offsetParent && root.offsetHeight === 0) return;
    if (tlDrag) return;
    render();
    paintNowAll();
  }
  document.addEventListener("visibilitychange", wakeNow);
  window.addEventListener("pageshow", wakeNow);

  /* ---------------- つまんで、置きなおす ----------------

     長押しで一件が持ち上がり、指について動きます（行は動かさない。下の lift）。落とせる先：

       ① **時間割の中** … どこでも、指の高さがそのまま5分きざみの時刻（下の「縦の座標が、そのまま時刻」）。
          札の上でも空きでも同じ。並び順は時刻が決める（順番だけ変える置き場は無い）。
       ② **週の帯の日** … 日付を変える（時刻は持ったまま）。
       ③ **日付なしの欄** … 日付と時刻を手放す。欄の中では並べ替え。
       ④ **ゴミ箱**（運ぶあいだ＋が変わる）… 消す（取り消せる）。

     札の下の端から持ち上げたら、運ぶかわりに長さを引く（下の「長さを引く」）。 */

  /* これだけ押さえたら持ち上がる・その前にこれ以上動いたら、ただのスクロール（KN.gesture）。 */
  const { HOLD: DRAG_HOLD, HOLD_SLOP: DRAG_SLOP } = KN.gesture;
  const SLOT_MIN = 5;      // 指の高さ → 時刻は5分きざみ
  /* 札の下の端。ここを長押しすると、運ぶかわりに長さを引く（T1。docs/todo-timeline.md「長さを引く」）。 */
  const SIZE_EDGE = 16;
  /* 運んでいる最中に、画面の端で自動的に送る帯の厚みと、ひと呼吸あたりの
     送り幅。**端に近いほど速く**——深く入るほど急いでいる、と読みます。
     これが無いと、画面の外にあるもの（長期タスクの欄や、朝の時間帯）へは
     運べません。指は画面から出られないので。 */
  const EDGE_BAND = 84;
  const EDGE_MAX = 17;
  /* 狙っている時刻の札を、線からどれだけ上へ逃がすか。指の腹はおよそ 22px
     ぶん線にかかるので、そのぶんを越えて空けます（css の余白と合わせて、
     札の下端が線から 18px 上に来ます）。この数より上に線が来たときだけ、
     札を下側へ返します。 */
  const AIM_LABEL_GAP = 56;

  /* ---------------- 縦の座標が、そのまま時刻 ----------------

     **「空いている場所だけ置ける」は捨てました。** 縦軸は時間なので、指の高さ → 時刻は
     tl-layout の minAt（y の逆。畳みは区間へ比例、手順をひらいた継ぎ目はその分）で
     そのまま引けます。掴んだときの物差しを**一度だけ**控えます（途中で組み直されても、
     指の下で速さが変わらない）。 */
  function axisOf(dayList) {
    const L = dayList.__tl;
    if (!L || L.to <= L.from) return null;
    return { L, pad: dayList.clientTop + listPad(dayList) };
  }

  /* 一覧のドラッグ（下の reorder まわり）にも同じ名前の札があるので、
     こちらは時間割のものだと分かる名前にします。 */
  let tlDrag = null;

  /* どの用事の手順を、いま開いて見ているか。組み直しをまたいで覚えて
     おきます——手順を一つ押すたびに畳まれては、続けて押せません。 */
  const openSubs = new Set();

  /* 手順のボタンを押した拍を、要素ではなく id で覚える（値は時刻。指を置き直すと消える）。長押しで store を
     書き換えると画面ぜんぶが描き直され、押したボタンも新しい要素に替わる。タッチではそのあと「代替の」click が
     **新しい**要素を叩く（preventDefault は touchstart 側でないと間に合わない）。id なら同じ手順だと気づける。 */
  const subGestureAt = new Map();

  function wireDrag(list, day) {
    list.addEventListener("pointerdown", (e) => {
      if (tlDrag) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      /* 掴めないのは**印だけ**。行の本文（題や事実の乗っているところ）自体が button なので、
         button 全部を外すと行を掴む道がどこにも無くなる。掴んで欲しくないのは、
         押したら別のことが起きる小さな丸——それだけ。 */
      if (e.target.closest(".check, .fav, .tl-subs-chip, .tl-doneat, .tl-more, .tl-move")) return;
      const row = e.target.closest(".tl-row");
      /* 済ませたあとでも持てます——開始時刻がわかってから、事後的に
         リスケすることがあるので。止めていたのはここ一行だけでした。 */
      if (!row) return;

      const id = row.dataset.todoId;
      const x0 = e.clientX, y0 = e.clientY, pid = e.pointerId;
      const edge = !list.classList.contains("tl-someday") && y0 >= row.getBoundingClientRect().bottom - SIZE_EDGE;
      /* 持ち上がるのは長押しの途中。iPhone は触れる前の音を出さないので、音の口は今開ける。 */
      KN.motion.wakeSound();
      let timer = setTimeout(() => { timer = null; lift(row, id, list, day, y0, edge); }, DRAG_HOLD);

      /* 待つあいだの見張りは document で。横に払うと day-swipe.js が外枠でポインタを捕まえ、一覧まで降りて
         こない（長押しの時計が止まらず、払い終わったあとに行が持ち上がる）。 */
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

  /** 持ち上げる。左の列が、一本の時間軸になります。下の端から持ち上げたら、長さを引く（sizeLift）。 */
  function lift(row, id, list, day, y0, edge) {
    const t = store.getTodo(id);
    if (!t) return;
    const len = KN.plan.minutesOf(t);
    if (edge && sizeLift(row, t, list, day, y0, len)) return;

    /* 落とし先の一覧。ふつうは掴んだ一覧、日付なしの欄から運ぶときだけその日の時間割（日付もその日になる）。
       探すのは `.tl-list`——`.tl` は囲いと欄の二つに付いていて、囲いを拾うと行が 0 件になる。 */
    const someday = list.classList.contains("tl-someday");
    const dayList = someday
      ? (root && root.querySelector(".todo-day .tl-list")) || list
      : list;
    const dayKey = someday ? shownDay() : day;

    tlDrag = { id, row, list, dayList, someday, day: dayKey, len,
               target: null, y0, moved: false, axis: axisOf(dayList) };
    KN.motion.fire("lift");
    row.classList.add("is-lifted");
    list.classList.add("is-dragging");
    // 落とし先が別の一覧なら、そちらにも印を付けます（軸を伏せる CSS のため）。
    if (dayList !== list) dayList.classList.add("is-dragging");
    /* 持ち上がるまでの0.38秒で、もう選ばれていることがあります。 */
    try { const s = window.getSelection(); if (s) s.removeAllRanges(); } catch (_) { }

    /* 運び終えた指は、離したところで click も起こします。本文は押すと
       詳細が開くので、そのままだと**置きなおすたびに詳細が開いて**
       いました。この一回だけ、止めます。 */
    const eatClick = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
    list.addEventListener("click", eatClick, { capture: true, once: true });
    tlDrag.eatClick = eatClick;

    /* 行はいっさい動かさない（狙っていた先が逃げる）。狙いの線は行の中ではなく一枚の層に乗せる
       ——行に仕込むと、必ず行の境目に吸い寄せられる。 */
    const aimLayer = node(html`
      <div class="tl-aim" aria-hidden="true">
        <span class="tl-aim-line"><span class="tl-band-time"></span></span>
      </div>
    `);
    (dayList.closest(".tl") || dayList).append(aimLayer);
    tlDrag.aimLayer = aimLayer;

    /* 写しを一枚浮かせ、指に合わせて縦だけ運ぶ（時間軸は縦）。もとの行は薄いまま残す（どこから来たか）。 */
    const gb = row.getBoundingClientRect();
    // 原寸だと指の下が広く塞がる。絵と題と長さだけの小さな札に。
    const mark0 = row.querySelector(".todo-mark");
    const title0 = (row.querySelector(".item-name") || row).textContent.trim();
    const span0 = t.minutes ? KN.plan.humanSpan(t.minutes) : "";
    const ghost = node(html`
      <div class="tl-ghost" style="--cat:${tlColorOf(t, NaN)}">
        <span class="tl-ghost-mark"></span>
        <span class="tl-ghost-body">
          ${span0 ? html`<span class="tl-ghost-when">${span0}</span>` : ""}
          <span class="tl-ghost-title">${title0}</span>
        </span>
      </div>
    `);
    if (mark0) ghost.querySelector(".tl-ghost-mark").append(mark0.cloneNode(true));
    const mb = (mark0 || row).getBoundingClientRect();
    /* 札は行の絵に重ねて浮かす（持ち上げた拍に横へ跳ばない）。札の頭が、狙いの線＝始まりの時刻。
       指は行の途中を掴んでいるので、そのぶん（grab）を引く——引かないと、持ち上げただけで時刻が進む。 */
    const top0 = someday ? mb.top + mb.height / 2 - 22 : gb.top;
    ghost.style.left = Math.round(mb.left + mb.width / 2 - 22) + "px";
    ghost.style.top = top0 + "px";
    document.body.append(ghost);
    Object.assign(tlDrag, { ghost, grab: top0 - y0, home: someday || !t.time ? null : KN.plan.toMin(t.time) });
    aimLayer.style.setProperty("--grab", `${Math.round(top0 - y0)}px`);
    /* **＋ が、赤いゴミ箱に変わります。** 運んでいるあいだだけ。落とせば
       消えますが、**必ず取り消せます**（store.removeTodo が戻す手を返す）。 */
    const dock = document.getElementById("dock");
    if (dock && !dock.hidden) {
      const trash = node(html`<span class="tl-trash" aria-hidden="true">${icon("trash")}</span>`);
      (dock.querySelector(".quick-add") || dock).append(trash);
      dock.classList.add("is-trash");
      tlDrag.trash = trash;
      tlDrag.dock = dock;
    }

    const scroller = KN.app.scrollerOf(list.closest(".screen")) || document.scrollingElement;
    tlDrag.scroller = scroller;
    tlDrag.x = row.getBoundingClientRect().left + 20;
    tlDrag.y = y0;
    tlDrag.raf = requestAnimationFrame(edgeScroll);

    const move = (ev) => {
      if (!tlDrag) return;
      /* 「動かした」と言えるのは、狙いが変わるだけ動いてから。指は置いた
         ままでも数px揺れるので、その揺れで時刻が書き換わっては困ります。 */
      if (Math.abs(ev.clientY - tlDrag.y0) > DRAG_SLOP) tlDrag.moved = true;
      if (tlDrag.moved && tlDrag.menu) { tlDrag.menu.close(); tlDrag.menu = null; }   // 動かしたら、運ぶほう
      tlDrag.x = ev.clientX; tlDrag.y = ev.clientY;
      moveGhost();
      aim(ev.clientX, ev.clientY);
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
    aim(row.getBoundingClientRect().left + 20, y0);
    /* 持ち上げたまま止まっていれば、行の小窓（並べ替えと同じ。reorder.js の lift）。 */
    const me = tlDrag;
    me.wait = setTimeout(() => { if (tlDrag === me && !me.moved) me.menu = KN.ui.openRowMenu(row, true); }, KN.gesture.PEEK);
  }

  /* ---------------- 長さを引く ----------------
     時刻のある札の下の端を長押しすると、運ぶかわりに札の下の端が指についてくる。指の高さ → 終わりの時刻は
     運ぶのと同じ `L.minAt`（y の逆）。札の下端より上（縮める）は、札の背に比例して割る——短い札は時間を持たない
     継ぎ目（60px）で伸びているので、そのまま minAt を引くと継ぎ目のぶん指が空回りする。5分きざみ・5分から。
     ほかの札は動かさない。狙いの線は札の下端に乗り、札の字は長さ。 */
  function sizeLift(row, t, list, day, y0, len) {
    const axis = axisOf(list);
    const top = parseFloat(row.style.getPropertyValue("--top"));
    const h = parseFloat(row.style.getPropertyValue("--h"));
    if (!axis || !t.time || !(h > 0) || !Number.isFinite(top)) return false;
    const L = axis.L, start = L.minAt(top);
    const box = list.getBoundingClientRect();
    tlDrag = { id: t.id, row, list, dayList: list, someday: false, day, len, target: null, y0, moved: false, axis,
               size: { top, bottom: top + h, start, end: start + len, grab: top + h - (y0 - box.top - axis.pad) } };
    KN.motion.fire("lift");
    row.classList.add("is-sizing");
    list.classList.add("is-dragging");
    try { const s = window.getSelection(); if (s) s.removeAllRanges(); } catch (_) { }
    const eatClick = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
    list.addEventListener("click", eatClick, { capture: true, once: true });
    tlDrag.eatClick = eatClick;
    const aimLayer = node(html`<div class="tl-aim is-size" aria-hidden="true"><span class="tl-aim-line"><span class="tl-band-time"></span></span></div>`);
    (list.closest(".tl") || list).append(aimLayer);
    tlDrag.aimLayer = aimLayer;
    tlDrag.scroller = KN.app.scrollerOf(list.closest(".screen")) || document.scrollingElement;
    tlDrag.x = 0; tlDrag.y = y0;
    tlDrag.raf = requestAnimationFrame(edgeScroll);
    const move = (ev) => {
      if (!tlDrag) return;
      if (Math.abs(ev.clientY - tlDrag.y0) > DRAG_SLOP) tlDrag.moved = true;
      tlDrag.y = ev.clientY;
      sizeAim(tlDrag, ev.clientY);
    };
    const hold = (ev) => { if (tlDrag) ev.preventDefault(); };
    const off = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("touchmove", hold);
      document.removeEventListener("pointerup", done);
      document.removeEventListener("pointercancel", give);
    };
    const done = () => { off(); drop(true); };
    const give = () => { off(); drop(false); };
    document.addEventListener("pointermove", move);
    document.addEventListener("touchmove", hold, { passive: false });
    document.addEventListener("pointerup", done);
    document.addEventListener("pointercancel", give);
    sizeAim(tlDrag, y0);
    return true;
  }

  function sizeAim(d, y) {
    const s = d.size, L = d.axis.L;
    const box = d.dayList.getBoundingClientRect();
    const p = Math.max(s.top + 1, Math.min(L.height + 600, y - box.top - d.axis.pad + s.grab));
    const end = p >= s.bottom ? L.minAt(p) : s.start + (p - s.top) / (s.bottom - s.top) * (s.end - s.start);
    const m = Math.max(SLOT_MIN, Math.min(24 * 60 - s.start, Math.round((end - s.start) / SLOT_MIN) * SLOT_MIN));
    const line = d.aimLayer.querySelector(".tl-aim-line");
    const lineY = box.top + d.axis.pad + p - d.aimLayer.getBoundingClientRect().top;   // 測るのは書く前に
    KN.util.setVar(d.row, "--h", (p - s.top).toFixed(1));
    line.style.top = lineY.toFixed(1) + "px";
    line.style.width = box.width.toFixed(1) + "px";
    line.firstChild.innerHTML = KN.plan.humanSpan(m).replace("間", "間<wbr>");   // 時刻の列に収まるよう、時間と分で折る
    d.aimLayer.classList.add("is-on");
    d.target = { kind: "size", minutes: m };
  }

  /** 影を、指の高さへ。縦だけ動かします。 */
  function moveGhost() {
    const d = tlDrag;
    if (!d || !d.ghost) return;
    d.ghost.style.transform = `translateY(${(d.y - d.y0).toFixed(1)}px)`;
  }

  /** 画面の端まで運んだら、その向きへ送ります。

      指は画面から出られないので、これが無いと**画面の外にあるものへは
      運べません**——長期タスクの欄が下に隠れていたら、そこへは置けない。
      端に近いほど速くします（深く入るほど急いでいる、と読む）。
      送ったあとは狙いを取り直します——中身が指の下で動いたので。 */
  function edgeScroll() {
    const d = tlDrag;
    if (!d) return;
    const sc = !d.menu && d.scroller;   // 行の小窓が出ているあいだは送らない
    if (sc) {
      const b = sc.getBoundingClientRect();
      let v = 0;
      if (d.y < b.top + EDGE_BAND) v = -(b.top + EDGE_BAND - d.y) / EDGE_BAND;
      else if (d.y > b.bottom - EDGE_BAND) v = (d.y - (b.bottom - EDGE_BAND)) / EDGE_BAND;
      if (v) {
        const step = Math.sign(v) * Math.max(2, Math.min(1, Math.abs(v)) * EDGE_MAX);
        const was = sc.scrollTop;
        sc.scrollTop = was + step;
        if (sc.scrollTop !== was) { moveGhost(); aim(d.x, d.y); }
      }
    }
    d.raf = requestAnimationFrame(edgeScroll);
  }

  /** その高さが何時か（5分きざみ）。

      **縦の座標 → 時刻。それだけです。** そこに何が置いてあっても、置ける
      かどうかは問いません——札の上でも、札と札のあいだでも、畳んだ空きでも、
      同じ一本の軸の上の一点として読みます。**横は見ません**（列の入れ替えも考えない）。

      狙いの線は一枚の層に置き、選んだ時刻の高さ（y(時刻)）へ吸わせます——線が指す
      ところと札の字が言う時刻が、いつも同じ一点になるので。 */
  function railTime(d, x, y) {
    const a = d.axis;
    if (!a) return null;
    const box = d.dayList.getBoundingClientRect();
    if (box.height <= 0) return null;
    const L = a.L;
    const raw = y + d.grab - box.top - a.pad;
    if (raw > L.height + 40) return null;   // 時間割より下（social の一覧など）は、どの時刻でもない。離せば元へ戻る
    const yy = Math.min(L.height, Math.max(0, raw));
    const m = Math.min(L.to, Math.max(L.from, L.minAt(yy)));
    /* 畳んだ空き（18px に何時間も入る）では、1px で十数分とび半端な時刻になる。指の 4px に足りる刻みへ。 */
    const per = (L.minAt(Math.min(L.height, yy + 1)) - L.minAt(Math.max(0, yy - 1))) / 2;
    const step = [SLOT_MIN, 15, 30].find((s) => s >= per * 4) || 60;
    const t = d.home != null && Math.abs(yy - L.y(d.home)) < 3 ? d.home   // もとの所なら、もとの時刻（畳みの隣は刻みが粗く、丸めると動く）
      : Math.min(L.to, Math.max(L.from, Math.round(m / step) * step));

    const layer = d.aimLayer;
    const line = layer && layer.querySelector(".tl-aim-line");
    if (line) {
      const lb = layer.getBoundingClientRect();
      /* 線は**層の中の位置**で置きます。層はその日の時間割ぜんぶを覆っているので、
         選んだ時刻の高さ（一覧の頭＋余白＋y）をそのまま渡せます。 */
      const lineY = box.top + a.pad + Math.min(L.height, Math.max(0, L.y(t))) - lb.top;
      line.style.top = lineY.toFixed(1) + "px";
      /* 線は列いっぱい。左右で言うことが違わなくなったので、時刻の側だけを
         指す理由がありません（下の aim() の但し書き）。 */
      line.style.width = (box.width).toFixed(1) + "px";
      layer.classList.add("is-on");
      const label = line.querySelector(".tl-band-time");
      if (label) label.textContent = KN.plan.toTime(t);
      /* **札は、指の上に逃がします。**

         線の高さにそのまま置くと、そこは指が乗っているところなので、
         いちばん読みたい数字が指の腹で隠れます。線の少し上（CSS の
         `bottom: 100%` ＋ 余白）へ出しておけば、同じ高さのことを言い
         ながら、指には隠れません。

         ただし列のいちばん上では、上に出す場所がありません。そこだけ
         下へ返します（`is-under`）——指のすぐ上に画面の端が来ている
         ときは、指も上からは触れないので下側が空いています。 */
      line.classList.toggle("is-under", lineY < AIM_LABEL_GAP);
    }
    return { at: t };
  }

  /** いま指の下にあるのは、どの置き場か。 */
  function aim(x, y) {
    const d = tlDrag;
    if (!d) return;
    if (d.size) { sizeAim(d, y); return; }
    [d.list, d.dayList, root].forEach((L) => {
      if (!L) return;
      L.querySelectorAll(".is-aim").forEach((el) => el.classList.remove("is-aim"));
    });
    if (d.aimLayer) d.aimLayer.classList.remove("is-on");
    if (d.trash) d.trash.classList.remove("is-armed");
    if (els.cal) els.cal.querySelectorAll(".is-drop").forEach((el) => el.classList.remove("is-drop"));

    /* ---- ゴミ箱 ----

       **いちばん先に見ます。** 下の帯の上に浮いているので、あとに回すと
       「長期タスクの欄」のほうが先に当たります。 */
    if (d.trash) {
      const b = d.trash.getBoundingClientRect();
      const over = b.width > 0 && x >= b.left - 8 && x <= b.right + 8
                              && y >= b.top - 8 && y <= b.bottom + 8;
      d.trash.classList.toggle("is-armed", over);
      if (over) { d.target = { kind: "trash" }; return; }
    }

    /* ---- 週の帯の日 ----

       ここが**日付を変える**道です。一日ずつなので日の棚は無く、
       上の帯の日へ持っていきます。

       上のほうを先に見ます。帯は行の上に重なっているので、あとに回すと
       「行と行のあいだ」が先に当たってしまいます。 */
    const cell = els.cal && [...els.cal.querySelectorAll(".cal-day")].find((c) => {
      const b = c.getBoundingClientRect();
      return b.width > 0 && x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
    });
    if (cell && cell.dataset.day) {
      cell.classList.add("is-drop");
      d.target = { kind: "day", day: cell.dataset.day };
      return;
    }

    /* ---- 長期タスクの欄 ----

       **探すのは節のほう**（.tl-someday-sec）です。中の `ul.tl-someday` は
       一件も無いと組まれないので、いちばん要る「空っぽの長期タスクへ
       最初の一件を運ぶ」がちょうど落とせませんでした。 */
    const sec = root && root.querySelector(".tl-someday-sec");
    if (!d.someday && sec) {
      const b = sec.getBoundingClientRect();
      if (b.height > 0 && y >= b.top && y <= b.bottom) {
        sec.classList.add("is-aim");
        d.target = { kind: "someday" };
        return;
      }
    }

    /* ---- 長期タスクの欄の中で並べ替える ---- */
    if (d.someday) {
      const b = d.list.getBoundingClientRect();
      if (y >= b.top && y <= b.bottom) {
        const mine = [...d.list.querySelectorAll(".tl-row")].filter((r) => r !== d.row);
        let before = null;
        for (const r of mine) {
          const rb = r.getBoundingClientRect();
          if (y < rb.top + rb.height / 2) { before = r; break; }
        }
        const anchor = before || mine[mine.length - 1] || null;
        if (!anchor) { d.target = null; return; }
        anchor.classList.add("is-aim");
        anchor.classList.toggle("is-aim-before", !!before);
        d.target = { kind: "someday-order", id: anchor.dataset.todoId, before: !!before };
        return;
      }
    }

    /* ---- 時間割の中は、どこでも時刻 ----

       **横は見ない。** 左右で分ける（列の切れ目より左なら時刻、右なら「順番で置きなおす」）と、
       題は行のいちばん広い的なので、**ふつうに掴むと必ず並び順のほう**に落ちる。

       時間割の中はどこでも同じ一本の時間軸で、縦の座標がそのまま5分きざみの時刻。並び順は、
       時刻が決める（時間割で「並び順だけ変える」は無い）。長期タスクの欄（時刻を持たない行）
       の中の並べ替えは、上のとおり残っている。 */
    const timeAt = railTime(d, x, y);
    d.target = timeAt ? { kind: "time", at: timeAt.at } : null;
  }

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
    d.row.classList.remove("is-lifted", "is-sizing");
    d.list.classList.remove("is-dragging");
    d.dayList.classList.remove("is-dragging");
    [d.list, d.dayList, root].forEach((L) => {
      if (!L) return;
      L.querySelectorAll(".is-aim").forEach((el) => {
        el.classList.remove("is-aim", "is-aim-before");
      });
    });
    /* 狙いの層を片づけます。行には何も仕込んでいないので、畳むものはこれだけ。 */
    if (d.aimLayer) d.aimLayer.remove();
    /* 離した札は手の中から収まる：行は札のあった高さから滑り（flipRows の __from）、札はその場で薄れる。 */
    if (d.ghost) {
      const g = d.ghost;
      d.row.__from = g.getBoundingClientRect().top;
      g.classList.add("is-down");
      if (commit && d.moved && d.target && ["trash", "day"].includes(d.target.kind)) g.classList.add("is-in");
      setTimeout(() => g.remove(), KN.motion.ms("--m-state"));
    }
    if (d.trash) d.trash.remove();
    if (d.dock) d.dock.classList.remove("is-trash");
    /* click は離した直後に来ます。来なかったぶんは、ここで片づけます
       ——置いたままだと、次にどこかを押したときに食べてしまいます。 */
    if (d.eatClick) setTimeout(() => d.list.removeEventListener("click", d.eatClick, true), 0);
    if (els.cal) els.cal.querySelectorAll(".is-drop").forEach((el) => el.classList.remove("is-drop"));
    const t = store.getTodo(d.id);
    /* X3：持ち上げて動かさずに離した（長さを引いたときは除く）＝その行の小窓。 */
    if (commit && t && !d.moved && !d.size) {
      if (d.menu) return;   // もう出ている
      render();
      const r = root.querySelector(`.tl-row[data-todo-id="${d.id}"]`);
      if (r) KN.ui.openRowMenu(r);
      return;
    }
    if (!commit || !d.target || !t) { render(); return; }

    /* **持ち上げて、そのまま離した。** 何も言っていないので、何もしません（長さを引いたときもここ）。

       動かしていなくても aim() は「指の高さの時刻」を返します——札の頭と指の高さは違うので、
       そのまま置くと時刻がずれる。置き場が見えていることと、そこへ置くと言ったことは別です。 */
    if (!d.moved) { render(); return; }

    /* 週の帯の日へ落とした。**日付を変えます。**

       時刻は持ったままにします——「16時の病院を明日へ」は、明日の16時の
       ことです。 */
    if (d.target.kind === "day") {
      if (d.target.day === t.due) { render(); return; }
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
      /* くり返しは紙と同じく範囲を訊く（store.editRepeating）。訊かずに書くと以後すべての時刻が変わり、
         「今日だけ」のつもりの一手が先の日まで動いていた。閉じれば何も変えない。 */
      if (t.repeat && t.due && !t.trace) {
        render();
        const onDay = store.fallsOn(t, d.day) ? d.day : t.due;
        const go = (scope) => {
          const undo = store.editRepeating(d.id, { time: at }, null, scope, onDay);
          KN.motion.fire("save");
          KN.ui.toast(`「${t.title}」を ${at} に変更しました`, { action: { label: "元に戻す", onClick: undo } });
        };
        KN.ui.actionSheet([
          { label: "この回のみ", sub: formatDay(onDay), onPick: () => go("this") },
          { label: "この回以降すべて", onPick: () => go("future") },
        ], "変更する範囲");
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

    /* **時間割の「順番で置きなおす」は、ここへ来ない。**
       aim() が時間割の中で返すのは `time` だけ。並び順は時刻が決める。 */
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
  function tlColorOf(t, atMin) {
    /* 一日ずつのときは、棚がありません。坂（締切までの遠さ）も、比べる
       相手が画面に無いので何も言えません。基調の塗りひとつで揃えます。 */
    if (oneDay()) return KIND(t);   // 一日ずつは種類の色（予定・やること）
    const g = groups.find((x) => x.id === groupIdOf(t, groups));
    return (g && g.color) || NONE_COLOR;
  }

  /** いま何時か。**時刻の字だけ**を、軸のいちばん前に置きます。

      点と、右へ流れる線がありました。外しました——色が過ぎたぶんと
      これからを分けるようになったので、「いま」は塗りの境目としてもう
      画面に出ています。そこへ点と線を重ねると、同じことを三度言うことに
      なります。残すのは、境目が**何時なのか**だけ（それは色では言えない）。
      参考にした画面も、ここは太字の時刻ひとつです。
      札のすぐ右に日記の筆（構4c・README 6.5「筆＝いまのことを書く」）。daily の線の筆と同じ紙。線の右端は
      進んでいる用事の札と丸に重なるので、時刻の列と背骨のあいだに。 */
  function nowMark(nowMin, y) {
    const el = node(html`
      <span class="tl-now" data-flip=":now" style="top:${y.toFixed(1)}px">
        <span class="tl-time is-now" aria-hidden="true">${tlClock(KN.plan.toTime(nowMin))}</span>
        ${KN.screens.archive && KN.screens.archive.pen ? html`<button type="button" class="tl-now-pen" aria-label="今のことを書く">${icon("edit")}</button>` : ""}
      </span>
    `);
    const pen = el.querySelector(".tl-now-pen");
    if (pen) pen.addEventListener("click", (e) => { e.stopPropagation(); KN.screens.archive.pen(todayKey()); });
    return el;
  }

  /* ---------------- 物差し（目盛り・背骨・畳んだ空き） ----------------

     1時間ごとの薄い目盛り、札の裏を通る背骨（区間ごと。畳んだところで切れる）、
     長い空きを畳んだ一行。どれも tl-layout の y から置くだけで、測りません。
     背骨と畳みは札と同じ --pass で塗ります（markPass）。 */
  function tlScale(L, items, rest) {
    const out = [];
    const inFold = (m) => L.folds.some((f) => m > f.fromMin && m < f.untilMin);
    const B = clockBox();
    const spans = L.cards.map((c) => clockSpan(c, aboutOf(items && items[c.id]), B));
    const said = new Set();   // 字の出る目盛り（ここから始まる畳みは点を出さない——字と重なる）
    // 時刻は1時間ごとに振る。用事の時刻（その下の「ごろ」も）にかかるなら、用事のほうを残す。
    for (let h = Math.ceil(L.from / 60) * 60; h <= L.to; h += 60) {
      if (inFold(h) || (h === L.to && !rest && L.folds.some((f) => f.untilMin === h))) continue;   // 畳んだ先の一日の終わりは言わない（点と重なる）。みな済んだ日は切り取り線の上に言う
      const y = L.y(h);
      const tick = [y - B.h / 2, y + B.h / 2];   // .tl-hour は目盛りの線の高さに真ん中
      const quiet = spans.some((s) => spansMeet(s, tick)) || L.cards.some((c) => Math.abs(c.top - y) < B.h);   // 用事の頭のそばの時刻は、用事が言う
      if (!quiet) said.add(h);
      out.push(node(html`<li class="tl-tick${quiet ? " is-quiet" : ""}" aria-hidden="true" data-y="${y.toFixed(1)}"
        style="--top:${y.toFixed(1)}"><span class="tl-hour">${tlClock(KN.plan.toTime(h))}</span></li>`));
    }
    // 背骨は最初の札の頭から最後の札の下端まで（その先に線があると「まだ続く」と読める）。
    // 札が無い（今日の用事をみな済ませた）ときは、畳んだ空きだけ——今日なら、いまから一日の終わりまでの札（restRow）。
    if (!L.cards.length) { L.folds.forEach((f) => out.push(rest ? restRow(f, rest) : foldRow(f, said.has(f.fromMin)))); return out; }
    const top = Math.min(...L.cards.map((c) => c.top));
    const bot = Math.max(...L.cards.map((c) => c.top + c.height));
    const minAt = L.minAt;
    const cuts = [{ y: top, min: minAt(top) }];
    L.folds.forEach((f) => {
      if (f.top >= top && f.top + f.height <= bot) cuts.push({ y: f.top, min: f.fromMin, fold: f }, { y: f.top + f.height, min: f.untilMin });
    });
    cuts.push({ y: bot, min: minAt(bot) });
    for (let k = 0; k < cuts.length - 1; k++) {
      const p = cuts[k], q = cuts[k + 1];
      if (p.fold || q.y - p.y < 0.5) continue;
      out.push(node(html`<li class="tl-seg" aria-hidden="true" data-at="${String(Math.round(p.min))}"
        data-until="${String(Math.round(q.min))}" style="--top:${p.y.toFixed(1)};--h:${(q.y - p.y).toFixed(1)}"></li>`));
    }
    L.folds.forEach((f) => out.push(foldRow(f, said.has(f.fromMin))));
    return out;
  }

  /** 畳んだ長い空き（90分以上の予定なし）。一定の高さ。字は無く、長さは寝かせた目盛り（--n＝時間の数）が言う。 */
  function foldRow(f, said) {
    return node(html`
      <li class="tl-fold ${said || f.now ? "is-said" : ""}" aria-hidden="true" data-at="${String(f.fromMin)}" data-until="${String(f.untilMin)}"
          style="--top:${f.top.toFixed(1)};--h:${f.height.toFixed(1)};--n:${((f.untilMin - f.fromMin) / 60).toFixed(1)}">
        <span class="tl-fold-rail"></span>
      </li>
    `);
  }

  /* ---------------- 今日の用事をみな済ませた ----------------

     いまの時から一日の終わりまでを一枚の札にする（物差しを空にしない）。棒は札と同じ --pass で塗るので、時計と
     ともに上から色が下りる。中は時間帯の絵とひとこと。数・割合・続いた日は出さない（評価しない）。いま最後の
     一件を済ませたときだけ絵が咲いて輪が一度広がる（開いたときは arrive の咲き）。 */
  const REST_H = 176;   // 札の高さ（時間ではない。題・ひとこと・上下の余白）
  let restLeft = 0;     // 前に描いた今日の、まだのものの数（あって 0 になったら咲く）

  /** 時間帯の絵とひとこと。夜は21時から、または17時を過ぎて一日の終わりまで1時間を切ったら。 */
  function restOf(nowMin, endMin) {
    if (nowMin >= 21 * 60 || nowMin < 4 * 60 || (nowMin >= 17 * 60 && nowMin >= endMin - 60)) return { art: "moon", say: "おやすみなさい" };
    if (nowMin >= 17 * 60) return { art: "sunrise", say: "おつかれさまでした" };
    return { art: "sun", say: "あとはごゆっくり" };
  }

  function restRow(f, rest) {
    const li = node(html`
      <li class="tl-rest${rest.fresh ? " is-fresh" : ""}" data-at="${String(f.fromMin)}" data-until="${String(f.untilMin)}"
          style="--top:${f.top.toFixed(1)};--h:${f.height.toFixed(1)}">
        <span class="tl-rest-bar" aria-hidden="true"></span>
        <div class="tl-rest-card">
          <span class="tl-rest-art" aria-hidden="true">${icon(rest.art)}</span>
          <p class="tl-rest-title">すべて完了しました</p>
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

  /** ＋n（列の上限を超えた札）。押すと一覧の紙。 */
  function moreSheet(items) {
    const box = node(html`<div class="rows"></div>`);
    const h = KN.ui.sheet({ title: "同じ時刻のやること", content: box, as: "dialog" });
    items.forEach((it) => {
      const b = node(html`<button type="button" class="row tl-more-row">
        <span class="row-t">${tlClock(it.at)}</span><span class="row-main"><span class="row-title item-name">${it.todo.title}</span></span></button>`);
      b.addEventListener("click", () => { h.close(); openSheet(it.todo.id, null); });
      box.append(b);
    });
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

  /** 今日の済ませたもの（紙の下の一覧）。一行ずつ、済ませた順。札にはしない——
      まだのもの（物差しの札）と、置き場所と形で分かれる。 */
  function doneList(items) {
    const at = (it) => {
      const d = doneClock(it.todo.doneAt) ? new Date(it.todo.doneAt) : null;
      return d ? d.getHours() * 60 + d.getMinutes() : it.atMin;
    };
    const ol = node(html`<ol class="tl-done" aria-label="完了したやること"></ol>`);
    items.slice().sort((a, b) => at(a) - at(b)).forEach((it) => ol.append(doneRow(it)));
    return ol;
  }

  /** 済ませたものの一行：済ませた時刻（押すと直す）・✓（押すと元に戻す）・題（押すと詳細）。札と同じ口を使う。
      済ませた時刻を持たない古い記録は、予定の時刻を薄く。 */
  function doneRow(it) {
    const t = it.todo;
    const c = doneClock(t.doneAt);
    const li = node(html`
      <li class="tl-done-row" data-todo-id="${t.id}" data-flip="${t.id}" style="--cat:${tlColorOf(t, it.atMin)}">
        ${c
          ? html`<button type="button" class="tl-doneat" aria-label="${t.title} の完了時刻 ${c} を変更"><i>${c}</i></button>`
          : html`<span class="tl-doneat">${it.at ? tlClock(it.at) : ""}</span>`}
        ${t.trace
          ? html`<button class="check is-trace" role="checkbox" aria-checked="true"
                  aria-label="${t.title} を未完了に戻す">${icon(t.skipped ? "minus" : "check")}</button>`
          : html`<button class="check" role="checkbox" aria-checked="${String(!!t.done)}"
                  aria-label="${t.title} を完了にする">${icon(t.done && t.skipped ? "minus" : "check")}</button>`}
        <button class="tl-open" type="button"><span class="item-name">${t.title}</span></button>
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
    return li;
  }

  /* 定まる（構7①・docs/motion.md の辞書）：済ませた札（その要素）が一覧の行の題へ縮み薄れ、行が濃くなる。
     測るのは組み直す直前（landFrom）と、組んだあと settle の前（landTo）。減らす設定では何もしない。
     続けて済ませた札は、まとめて定まる。 */
  function landFrom({ id, row, res }) {
    const list = row.parentNode;
    if (KN.motion.still() || !list || !list.classList.contains("tl-list") || !KN.ui.inWindow(row)) return null;
    /* くり返しの記録は別の id（doneId）。前の絵に居ない新顔なので、flipRows は滑らせない。 */
    return { id: res.doneId || id, fresh: res.repeated, card: row, at: row.getBoundingClientRect(), top: list.getBoundingClientRect().top };
  }
  function landTo() {
    const gone = landing.filter((l) => !l.card.isConnected);
    landing = [];
    if (!gone.length) return null;
    const rows = [...els.body.querySelectorAll(".tl-done-row")];
    const went = gone.map((l) => {
      const row = rows.find((r) => r.dataset.flip === l.id);
      const slide = row && row.closest(".day-slide"), list = slide && slide.querySelector(".tl-list");
      return list && { ...l, row, list, to: (row.querySelector(".tl-open") || row).getBoundingClientRect(), dy: l.top - list.getBoundingClientRect().top };
    }).filter(Boolean);
    return went.length ? () => went.forEach(land) : null;
  }
  /** dy … 新しい物差しが上下したぶん、押した拍の場所へ戻す。 */
  function land({ card: g, at: a, fresh, row, list, to, dy }) {
    g.querySelectorAll(".is-pop").forEach((x) => x.classList.remove("is-pop"));
    g.removeAttribute("data-flip");
    g.removeAttribute("data-todo-id");
    g.setAttribute("aria-hidden", "true");
    g.inert = true;
    Object.assign(g.style, { pointerEvents: "none", animation: "none", transition: "none", transformOrigin: "0 0" });
    list.append(g);
    const k = { duration: KN.motion.ms("--m-settle"), easing: KN.motion.ease("--ease-settle") };
    const fade = { duration: k.duration, easing: KN.motion.ease("--ease-out") };
    const run = g.animate([{ transform: `translate(0px, ${dy}px)` }, { transform:
      `translate(${to.left - a.left}px, ${to.top - a.top + dy}px) scale(${to.width / a.width}, ${to.height / a.height})` }],
    { ...k, fill: "forwards" });
    g.animate([{ opacity: 1 }, { opacity: 0 }], { ...fade, fill: "forwards" });
    row.animate([{ opacity: 0 }, { opacity: 1 }], fade);
    if (fresh) {   // flipRows が滑らせないので、ここで札の場所から
      row.classList.remove("is-arriving");
      row.animate([{ transform: `translateY(${a.top - to.top}px)` }, { transform: "none" }], k);
    }
    let over = false;
    const end = () => { if (!over) { over = true; g.remove(); } };
    run.onfinish = end;
    run.oncancel = end;
    setTimeout(end, k.duration + 200);
  }

  /** 一つの用事の札。c は tl-layout の札（top・height・lane・lanes。px）、quiet は時刻の字を
      出さない（隣の列が同じ高さに出している）、more は列に入りきらなかった用事。 */
  function itemRow(it, day, c, quiet, more, about) {
    const t = it.todo;
    /* 書くのは「決めたこと」だけ。決めていない長さは出しません。 */
    const facts = [];
    /* 時刻あり・毎日・残り手順は、ここには出しません。行の左側（時刻の
       太さ）と、押す丸の繰り返しアイコンがすでに言っています。手順の残数は、
       行の下をひらけば見えます。

       **済ませた時刻は出します。** ここには「左の時刻の列がすでに書いて
       いる」と書いてありましたが、あれは**予定の時刻**です。7時に置いた
       用事を9時に済ませたなら、その二つは別のこと——記録として残るのは
       後者のほうです。 */
    if ((t.done || t.archived) && t.doneAt) {
      const c = doneClock(t.doneAt);
      if (c) facts.push(html`<button type="button" class="tl-doneat"
        aria-label="${t.title} の完了時刻 ${c} を変更">${icon("check")}<i>${c}</i></button>`);
    }
    /* 買い物の一件だけは、**いま何個ぶんか**をその場で数えます。置いた
       ときの数を写しておくと、★をひとつ足した瞬間に古くなるので。 */
    const sc = store.subCount(t, day);
    /* 繰り返す用事は、今日の行と翌日以降の行が**同じ t.id**を指します
       （fallsOn の但し書き——記録は増やしません）。だから開閉も day を
       混ぜた鍵で見張ります。混ぜないと、今日ひらいた手順が翌日の同じ
       行にもひらいたまま出ました。 */
    const subsKey = subsKeyOf(t, day);
    const subsOpen = openSubs.has(subsKey);
    /* 手順は、事実の行に**丸薬**で出す（`☑ 2/5 ⌄` の一粒）。数（いくつ済んだか）
       と入口が一粒で同時に言えるので、「手順をひらく」の文のボタンより一段ぶん浮く。 */
    if (sc.total && !t.trace) {
      facts.push(html`
        <button type="button" class="tl-subs-chip" aria-expanded="${String(subsOpen)}"
                aria-label="${t.title} の手順 ${sc.done}/${sc.total}、${subsOpen ? "閉じる" : "開く"}">
          <span class="tl-subs-box">${icon("check")}</span>
          <span class="tl-subs-n">${sc.done}/${sc.total}</span>
          <span class="tl-subs-arrow">${icon("chevron")}</span>
        </button>
      `);
    }
    if (t.shop) {
      const n = store.tripCount();
      if (n) facts.push(html`<span class="tl-shop">買うもの${n}品</span>`);
    }
    if (t.minutes) facts.push(html`<span class="tl-len">${KN.plan.humanSpan(it.minutes)}</span>`);
    if (t.side === "work") facts.push(html`<span class="tl-side">仕事</span>`);
    const closed = t.done || t.archived;
    /* 時刻を決めていない（組み立てが詰めた目安の）用事。「ごろ」と、紙に沈めた札（is-about）の両方がこれを見る。 */
    const rough = !it.fixed && !closed && !!it.at;
    /* 札の大きさで中身を削る：低い札は題だけ、三列では絵も外す（幅が約90px）。 */
    const size = c ? sizeOf(c, it, day).map((on, i) => (on ? (i ? "is-low" : "is-short") : "")).join(" ") : "";
    const li = node(html`
      <li class="tl-row ${t.kind === "event" ? "is-ev" : ""} ${closed ? "is-done" : ""} ${rough ? "is-about" : ""} ${size} ${c && c.lanes > 1 ? "is-lane" : ""} ${c && c.lanes > 2 ? "is-narrow" : ""}"
          data-todo-id="${t.id}" data-flip="${t.id}"
          data-at="${String(it.atMin)}" data-until="${String(it.untilMin)}"
          ${c ? KN.util.raw(`data-top="${c.top.toFixed(1)}" data-h="${c.height.toFixed(1)}"`) : ""}
          ${t.minutes ? KN.util.raw('data-len="1"') : ""}
          style="--cat:${tlColorOf(t, it.atMin)}${c
            ? `;--top:${c.top.toFixed(1)};--h:${c.height.toFixed(1)};--lane:${c.lane};--lanes:${c.lanes}` : ""}">
        ${/* 時刻を決めていない用事の時刻は、その場で詰めた**目安**なので「ごろ」
              を添える（字の太さだけだと「17:03」を決めた時刻と読み違える）。「ごろ」
              は時刻の**下**に浮かせる——列は 44px で横に並べる幅が無く、
              行の中に積むと時刻の字が丸の中心からずれるので。済ませたもの（押した時刻）
              には付けない。 */""}
        <span class="tl-time ${it.fixed ? "is-fixed" : ""}">${quiet ? "" : html`${tlClock(it.at)}${
          (about == null ? rough : about) ? html`<span class="tl-about">ごろ</span>` : ""}`}</span>
        <span class="tl-rail" data-grow><span class="tl-node"></span></span>
        ${more.length ? html`<button type="button" class="tl-more"
            aria-label="同じ時刻のやることをあと${more.length}件見る">＋${more.length}</button>` : ""}
        ${/* 上から、前置き・題・事実。参考にした画面と同じ順です。

              前置き（メモ）が上にあるのは、それが**題を読むための文脈**
              だからです（「忘れたくないことだから ／ 「あとで」を使ってみよう」）。
              事実（長さ・時刻あり・繰り返し）は下——題を読んだあとで十分なので（いちばん大きく読ませ
              たいものの上に数字を乗せない）。 */""}
        <div class="item todo tl-item ${t.done ? "is-checked" : ""}">
          ${/* 事実の行を、題を押す button の**外**へ出しました。手順の丸薬が
                押せるものになったからです——button の中に button は置けず、
                置いても browser が黙って捨てます。入れものは block のまま
                （下の CSS の但し書き：行数を絞る要素を抱える入れものを
                flex にすると、-webkit-line-clamp が高さ0に畳みます）。 */""}
          <div class="tl-body">
            ${/* 札の時間割：左上に用事の絵、題 → メモ → 事実の順。 */""}
            <span class="tl-ico" aria-hidden="true">${tlMark(t)}</span>
            <button class="tl-open" type="button">
              <span class="item-name">${t.title}</span>
              ${t.memo ? html`<span class="tl-cap">${t.memo}</span>` : ""}
            </button>
            ${/* 決めていない長さは**書かない**。組み立てには30分として使うが、画面に「30分」
                  と出すとそれが決めた数のように読めるし、決めていない行にまで一段増えて、
                  丸と題が中心線からずれる。
                  facts が空になる行では、この帯ごと出さない。 */""}
            ${facts.length ? html`<span class="tl-facts">${facts}</span>` : ""}
          </div>
          ${/* 「やった記録」も押せる。**押し間違いは取り消せなければいけない**——毎朝のものをうっか
                り済ませたとき、その日から外す道が要る（元は翌日へ行っていて、
                今日には印だけが残る）。
                押すと記録を消して、元を今日へ戻す。 */""}
          ${t.trace
            ? html`<button class="check is-trace" role="checkbox" aria-checked="true"
                    aria-label="${t.title} を未完了に戻す">${icon(t.skipped ? "minus" : "check")}</button>`
            : html`<button class="check ${t.repeat ? "is-repeat" : ""}" role="checkbox"
                    aria-checked="${String(!!t.done)}"
                    aria-label="${t.title} を完了にする">
                ${t.repeat
                  ? html`${icon("check")}<span class="check-repeat">${icon("repeat")}</span>`
                  : icon(t.done && t.skipped ? "minus" : "check")}
              </button>`}
        </div>
      </li>
    `);
    li.querySelector(".tl-open").addEventListener("click",
      () => openSheet(t.id, li.querySelector(".tl-node")));
    KN.ui.rowMenu(li, () => rowMenuOf(t.id, li));
    /* 絵（レールの丸）も、押せば詳細が開きます。行の中で絵だけが「押しても
       何も起きないところ」でした——見た目には題と同じ一つの行なので、
       どちらを押しても同じ場所へ行くのが素直です。

       運んだ指が離れぎわに起こす click は、lift() の eatClick が食べるので、
       ここには来ません（置きなおすたびに詳細が開くことはありません）。 */
    const rail = li.querySelector(".tl-rail");
    if (rail) rail.addEventListener("click",
      () => openSheet(t.id, li.querySelector(".tl-node")));
    const mo = li.querySelector(".tl-more");
    if (mo) mo.addEventListener("click", (e) => { e.stopPropagation(); moreSheet(more); });
    const at = li.querySelector(".tl-doneat");
    if (at) at.addEventListener("click", (e) => {
      e.stopPropagation();
      editDoneAt(t.id, at);
    });
    const box = li.querySelector("button.check");
    if (box && !t.trace && !t.done) holdSkip(box, t.id);
    if (box) {
      box.addEventListener("click", (e) => {
        e.stopPropagation();
        if (t.trace) { untrace(t); return; }
        tick(t.id, e.currentTarget);
      });
    }

    /* 手順は、行の下にたたんで置きます。

       **やるところで押せる**ようにするのが肝です。手順を一つ済ませる
       たびにシートを開かせると、朝のしたくのような細かい流れでは、開いて
       閉じるだけで手数が増えます。ここなら、時間割を見たまま押せます。

       たたんであるのは、手順を持つ用事が二つ三つあると、時間割が手順で
       埋まって「今日は何があるか」が読めなくなるからです。 */
    if (sc.total && !t.trace) {
      const wrap = node(html`
        <div class="tl-sub-wrap ${subsOpen ? "is-open" : ""}">
          <ul class="tl-sub-list" ${subsOpen ? "" : KN.util.raw("hidden")}></ul>
        </div>
      `);
      const list = wrap.querySelector(".tl-sub-list");
      /* 長押し＝スキップ。500msは「押し間違いでは届かないが、待たされた
         とは感じない」長さ（iOSのcontext menuの既定と同じ帯）。キーボードの
         Enter/Spaceは pointerdown を起こさないので、長押し扱いにはなりません
         （下の click だけが走ります）。 */
      const HOLD_MS = 500;
      (t.subs || []).forEach((s0) => {
        /* s0 は「手順そのもの」（題・並び）。済み方は繰り返す用事だと
           day 基準の上書きから読みます（subStatus の但し書き参照）——
           s0.done / s0.skipped をそのまま出すと、今日チェックした手順が
           翌日の同じ行にもチェック済みで出ます。 */
        const st0 = store.subStatus(t, s0, day);
        const s = { ...s0, done: st0.done, skipped: st0.skipped };
        const gestureKey = day ? `${day}:${s.id}` : s.id;
        const line = node(html`
          <li class="tl-sub ${s.done ? "is-done" : ""} ${s.skipped ? "is-skipped" : ""}">
            <button type="button" class="check is-sub" role="checkbox"
                    aria-checked="${s.done ? "true" : s.skipped ? "mixed" : "false"}"
                    aria-label="${s.title}${s.skipped ? "（できなかった）" : ""} を完了にする（長押しで「できなかった」にする）">${s.skipped ? icon("minus") : icon("check")}</button>
            <span class="tl-sub-name">${s.title}</span>
          </li>
        `);
        const btn = line.querySelector("button");

        /* 見た目を、いま store にある値に合わせて描き直します。s は
           このループの外で捕まえたスナップショットなので、toggle のあとは
           必ず store から読み直します。 */
        function paint() {
          const fresh = store.getTodo(t.id);
          const raw = (fresh && (fresh.subs || []).find((x) => x.id === s.id)) || s;
          const cur = fresh ? store.subStatus(fresh, raw, day) : { done: s.done, skipped: s.skipped };
          line.classList.toggle("is-done", !!cur.done);
          line.classList.toggle("is-skipped", !!cur.skipped);
          btn.setAttribute("aria-checked", cur.done ? "true" : cur.skipped ? "mixed" : "false");
          btn.setAttribute("aria-label",
            `${raw.title}${cur.skipped ? "（できなかった）" : ""} を完了にする（長押しで「できなかった」にする）`);
          btn.innerHTML = KN.icons.svg(cur.skipped ? "minus" : "check");
        }

        /* store を書き換えるとこのボタンも新しい要素になる。古いボタンは pointercancel を受け取るだけ
           （下の holdFired の早期 return）。「扱った」の印はボタンにもこの描画のクロージャにも持たせず、
           手順の id で見張る（subGestureAt。描き直しをまたいで生きる）——でないと「スキップの直後に完了」が走る。 */
        let holdTimer = 0, holdFired = false;
        const clearHold = () => { clearTimeout(holdTimer); holdTimer = 0; };
        /* 長押し確定。指を離すのを待たず、ここで「できなかった」を立てます
           ——離したときにしか反応しないと、0.5秒経っても何も起きていないように
           見えて、指を離すまで長押しと認められません。 */
        function commitHold() {
          holdFired = true;
          holdTimer = 0;
          subGestureAt.set(gestureKey, Date.now());
          KN.motion.fire("warn", btn);
          const res = store.toggleSubSkip(t.id, s.id, day);
          paint();
          if (res) sayDone(t, res);
        }
        function release(commit, e) {
          clearHold();
          // 長押しはもう確定済み。離す・キャンセルのどちらでも、ここでは
          // 何もしません（二重に切り替えてしまうので）。
          if (holdFired) { holdFired = false; return; }
          if (!commit) return;
          /* 500ms で store を書き換えると、その一拍で行が丸ごと差し替わる。それでもブラウザは、
             直後の pointerup を同じ場所の
             **新しい**ボタンへ渡すことがある（holdFired は false の生まれたて）。
             ここで防がないと長押しの直後に完了/選択なしが
             もう一度走り、立てた「できなかった」が一拍でまた消えます。

             **見分けるのは「指を置き直したか」。** 新しいタップは必ず pointerdown（キーボードなら
             keydown）から始まり、そこで印を消す（下）。
             印が残っているうちに来たものは同じ指の続き。時間で切ると、
             すぐ同じ手順をもう一度押した手まで弾く。
             pointerId でも見分けない——iPhone の震えるつまみ（motion.js の FEEL）
             が出す click は pointerId を持たないことがある。 */
          const at = subGestureAt.get(gestureKey);
          if (at && Date.now() - at < 2000) return;
          subGestureAt.set(gestureKey, Date.now());
          const fresh = store.getTodo(t.id);
          const raw = (fresh && (fresh.subs || []).find((x) => x.id === s.id)) || s;
          const cur = fresh ? store.subStatus(fresh, raw, day) : { done: s.done, skipped: s.skipped };
          if (cur.skipped) {
            /* 「できなかった」のところへの短いタップは、選択なしへ戻します。
               toggleSub を呼ぶと done が立ってしまう（できなかった→できた、
               という順に進んでしまう）ので、ここは toggleSubSkip で外すだけ。 */
            KN.motion.fire("uncheck", btn);
            store.toggleSubSkip(t.id, s.id, day);
          } else {
            KN.motion.fire(cur.done ? "uncheck" : "check", btn);
            if (!cur.done) KN.ui.burst(btn);
            /* 手順がぜんぶ片づいて親が済んだら、親を押したときと同じく言って元に戻せるように。 */
            const res = store.toggleSub(t.id, s.id, day);
            if (res) sayDone(t, res);
          }
          paint();
        }
        btn.addEventListener("pointerdown", (e) => {
          if (e.pointerType === "mouse" && e.button !== 0) return;
          subGestureAt.delete(gestureKey);   // 新しい指。前の指の印を消す
          holdFired = false;
          holdTimer = setTimeout(commitHold, HOLD_MS);
        });
        btn.addEventListener("keydown", (e) => {
          if (KN.util.isEnter(e) || e.key === " ") subGestureAt.delete(gestureKey);
        });
        /* 短いタップを決めるのは click だけ。pointerup では決めません。
           pointerup で store を書き換えると、その場で行ごと描き直され、
           iPhone の震えるつまみ（motion.js の FEEL）が、震える前に DOM から
           外れていました——手順の丸だけ震えなかったのはこれ。click まで
           待てば、つまみは震えてから click を出し、それがここへ上がって
           きます。送った指の click は、つまみが button へ渡しません。 */
        btn.addEventListener("pointerup", (e) => release(false, e));
        btn.addEventListener("pointercancel", (e) => release(false, e));
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          // 長押しを決めたあとの同じ指の click は、release の中の見張りが
          // 黙って弾きます。
          release(true, e);
        });
        list.append(line);
      });
      /* ひらく・たたむは、**その場で**やる。

         render() で画面ぜんぶを組み直すと一瞬で入れ替わるので、手順が「出てきた」
         のか「もとからあった」のかが分からず、読んでいた位置も開閉のたびに測り直しになる。
         高さを動かすだけなら、行はその場に残る。 */
      /* 手順は札の下に広げず、その場にポッと出る小窓で見せる。
         札の下に広げると、隣の列と幅を分け合って題が折り返し、物差しも下へずれる。
         行（とその押し方）はそのまま小窓へ移し、閉じたら札へ戻す。 */
      const chip = li.querySelector(".tl-subs-chip");
      chip.addEventListener("click", (e) => {
        e.stopPropagation();
        KN.motion.fire("select", chip);
        popSubs(li, chip, wrap, list, t);
      });
      li.__subWrap = wrap;
      li.append(wrap);
    }
    return li;
  }

  /** 手順を、押した札のそばの小窓に出す。残りを上、済み（できなかったも）を下に畳む
      （「済み n」で開く）。中で押しても並びも小窓の位置も動かさない。閉じたら行を元の順で札へ戻す。 */
  function popSubs(li, chip, wrap, list, t) {
    const lines = [...list.children];
    const doneOf = (l) => l.classList.contains("is-done") || l.classList.contains("is-skipped");
    const rest = lines.filter((l) => !doneOf(l)), done = lines.filter(doneOf);
    let more = null;
    const watchers = [];
    let pressing = false, closing = 0, changed = false;   // onClose が読むので popOver より先に（TDZ）
    const pop = KN.ui.popOver(chip, { side: "left", cls: "is-subs", follow: true, label: `${t.title} の手順`,
      onClose: () => {
        watchers.forEach((w) => w.disconnect());
        clearTimeout(closing);
        chip.setAttribute("aria-expanded", "false");
        if (more) more.remove();
        lines.forEach((l) => { l.hidden = false; list.append(l); });
        list.hidden = true;
        wrap.append(list);
        wrap.hidden = false;
      } });
    const cat = getComputedStyle(li).getPropertyValue("--cat");
    if (cat) pop.el.style.setProperty("--cat", cat);
    chip.setAttribute("aria-expanded", "true");
    wrap.hidden = true;
    rest.concat(done).forEach((l) => list.append(l));
    list.hidden = false;
    pop.el.append(list);
    /* 済みの畳み。開いたときに済んでいたものだけ。 */
    const showMore = () => {
      if (!more) {
        more = node(html`<button type="button" class="tl-subs-more"></button>`);
        more.addEventListener("click", (e) => {
          e.stopPropagation();
          done.forEach((l) => { l.hidden = false; });
          more.remove(); more = null;
          pop.place();
        });
        pop.el.append(more);
      }
      more.textContent = `完了 ${done.length}`;
    };
    if (rest.length && done.length) {
      done.forEach((l) => { l.hidden = true; });
      showMore();
    }
    /* 中で済ませても、行はその場に残す。畳むのは次に開いたとき。沈めて席を詰めると、続けて押す指の下で行がずれ、
       小窓も縮んで上下に動く。
       手順がぜんぶ済んだら、小窓は少し置いて自分で閉じる。指が触れているあいだは閉じない。 */
    const allDone = () => lines.every(doneOf);
    const closeSoon = () => {
      clearTimeout(closing);
      if (!changed || !allDone() || pressing) return;
      closing = setTimeout(() => { if (allDone() && !pressing) pop.close(); },
        KN.motion.ms("--m-check") * 2 + KN.motion.ms("--m-delete"));
    };
    pop.el.addEventListener("pointerdown", () => {
      pressing = true;
      clearTimeout(closing);
      const up = () => {
        document.removeEventListener("pointerup", up, true);
        document.removeEventListener("pointercancel", up, true);
        pressing = false;
        closeSoon();
      };
      document.addEventListener("pointerup", up, true);
      document.addEventListener("pointercancel", up, true);
    });
    lines.forEach((l) => {
      const w = new MutationObserver(() => { changed = true; closeSoon(); });
      w.observe(l, { attributes: true, attributeFilter: ["class"] });
      watchers.push(w);
    });
    pop.place();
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
        store.update((s) => {
          const inGroup = new Set(ids);
          const slots = [];
          s.todos.forEach((t, i) => { if (inGroup.has(t.id)) slots.push(i); });
          const byId = new Map(s.todos.map((t) => [t.id, t]));
          /* 持っているあいだに用事が消えていたら書かない（screen-list の並べ替えと同じ。数が食い違うと
             用事が一つ消えて空が入り、下の order を書く所で落ちて、消えたまま次の保存に乗る）。 */
          const want = ids.filter((id) => byId.has(id));
          if (want.length !== slots.length) return;
          want.forEach((id, k) => { s.todos[slots[k]] = byId.get(id); });
          // The hand-order is what sorts within a day, so it has to be written
          // down rather than left to the order of the array alone.
          // 過去のやることはずらさない（store.addTodo と同じ。docs/storage.md の罠d）。
          const cut = store.pastCutoff();
          s.todos.forEach((t, i) => { if (!store.isPastTodo(t, cut)) t.order = i; });
        });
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

    section.querySelector(".done-head").addEventListener("click", () => {
      store.update((s) => { s.settings.showTodoArchive = !open; });
    });

    return section;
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

  /* ---------------- 開いたときに、いまのところへ ----------------

     一日ぶんは画面より長いので、いちばん上から始めると、開くたびに朝の
     済んだ列を下へたどることになります。読みたいのは**いま**です。

     寄せる先は「いまの線」。無ければ（今日でない日を見ているときなど）
     まだ済んでいない最初の一件。どちらも無ければ、動かしません。
     **今日の面は寄せない**——まだのものの頭から（下の toNow。物差しは いまの時 から始まる）。

     まん中より**少し上**に置きます。まん中ちょうどだと、これからやること
     ——下側——に使える高さが半分しか残りません。少し上げれば、過ぎたぶんは
     すぐ上に見えたまま、先のほうが広く見えます。 */
  const AIM = 0.38;   // 画面の高さの、どのあたりに置くか（0＝上、0.5＝まん中）

  /** 出ている一枚の「いま」より上の頁（.tk-page）を帯の裏へ送った送り位置——頁の下のきわ（下の余白を除く）が
      「今日｜週｜月」の帯の下のきわに来る。頁が無ければ 0。畳まない——上へ戻せば出る（月の面の過ぎた日と同じ。hidePastDays）。 */
  function doneRest(sc) {
    return homeOf(sc, root && root.querySelector(".day-slide:not(.is-peek)"));
  }
  /** その日の一枚を据える送り位置（doneRest をどの一枚にも。頁の無い日は 0＝紙の頭。goDay と同じ据え方）。
      払う隣の紙もこれで測る——今日だけ頭の頁を送って開くので、送り位置を持ち越すと着いた瞬間に中身が跳んだ。 */
  function homeOf(sc, slide) {
    /* 「いま」より上の頁（.tk-page）を同じ形で送る（済ませたものの一覧は下の一枚で、送らない）。 */
    const page = slide && slide.querySelector(":scope > .tk-page");
    if (!page || !sc) return 0;
    const side = slide.querySelector(":scope > .tk-side");
    if (side && side.offsetLeft > page.offsetLeft) return 0;   // 二つの柱では送らない（右の柱の頭まで隠れる）
    /* 測るのは箱の組みの位置（下の余白を引く）。箱は開いた一拍に下から滑ってくる（.m-in-i の translate）ので、
       箱の rect は使わず、紙（滑らない）の頭からの offset で。 */
    const pad = parseFloat(getComputedStyle(page).paddingBottom) || 0;
    const at = page.offsetParent === slide ? page.offsetTop : page.offsetTop - slide.offsetTop;
    return Math.max(0, Math.round(sc.scrollTop + slide.getBoundingClientRect().top + at + page.offsetHeight - pad
      - sc.getBoundingClientRect().top - sc.clientTop - faceFloor()));
  }

  function toNow(glide) {
    if (!root) return;
    keepAim++;
    const put = (sc, to) => { if (glide === true) KN.app.glideTo(sc, to); else sc.scrollTop = to; };   // 席の二度押しだけ滑らせる（rAF の時刻は true でない）
    /* **今日の面は、まだのものの頭から**——前の日から・道（上のとき）・はみ出しの一行・物差しが帯のすぐ下。「いま」
       より上の頁があれば、それを帯の裏へ送ったところ（doneRest。無ければ紙の頭）。物差しは いまの時 から始まり、
       その上に居るのはどれも これからのこと（過ぎてもまだの用事も）なので、「いま」を画面の4割（AIM）へ寄せると
       前の日からの頭まで帯の裏へ送ってしまう。ほかの日は、道が上なら頭、でなければ AIM。 */
    const sc = KN.app.scrollerOf(root);
    const today = oneDay() && face === "today" && shownDay() === todayKey();
    const roadUp = store.get().settings.todoRoadAt !== "below" && root.querySelector(".day-slide:not(.is-peek) .day-strip");
    if (today || roadUp) {
      const to = Math.min(doneRest(sc), Math.max(0, sc.scrollHeight - sc.clientHeight));
      if (Math.abs(to - sc.scrollTop) >= 1) put(sc, to);
      return;
    }
    const mark = root.querySelector(".tl-now")
      || root.querySelector(".tl-row:not(.is-done)");
    if (!mark) return;
    /* 測るのも動かすのも、**実際に送っている器**（紙）。
       画面のほうは動かない——そこを測ると box.height が画面ぜんぶになって、狙いの高さ（AIM）
       が紙の中のどこでもない場所を指す。 */
    const root2 = KN.app.scrollerOf(root);
    const box = root2.getBoundingClientRect();
    const at = mark.getBoundingClientRect();
    const want = root2.scrollTop + (at.top - box.top) - box.height * AIM;
    const max = Math.max(0, root2.scrollHeight - root2.clientHeight);
    const to = Math.round(Math.min(max, Math.max(0, want)));
    if (Math.abs(to - root2.scrollTop) < 4) return;
    put(root2, to);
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
  /** 買うもの・価格の頭の 今日｜週｜月 から帰るとき、入る前に面を決める（組むのは show）。 */
  let hideOnEnter = false;
  function toFace(to) {
    if (to !== "today" && to !== "week" && to !== "month") return;
    if (to === "month") { hereDay = shownDay(); hideOnEnter = !DESK.matches; }
    if (to === "week") pastOpen = false;
    if (face === "month" && to !== "month" && store.calPrefs("todo").open) store.setCalPref("todo", { open: false });
    face = to;
  }

  /* 自分で送ってから席を離れ、すぐ（3分以内）戻ったら、その場所のまま（ほかの席と同じ）。離れた所が「いま」なら、
     戻るたび「いま」へ。「いま」へ帰る口は、席の二度押し（again）。 */
  const STAY_MS = 3 * 60 * 1000;
  let left = null;
  const spot = () => `${face}|${shownDay()}|${todayKey()}`;
  function onLeave() {
    const sc = root && oneDay() && face === "today" ? KN.app.scrollerOf(root) : null;
    left = sc && Math.abs(sc.scrollTop - doneRest(sc)) > 24 ? { at: Date.now(), spot: spot(), top: sc.scrollTop } : null;
  }

  function onEnter() {
    const was = left && Date.now() - left.at < STAY_MS && left.spot === spot() ? left : null;
    left = null;
    if (hideOnEnter) { hideOnEnter = false; hidePastDays(); }
    if (!was) { requestAnimationFrame(toNow); return; }
    const sc = KN.app.scrollerOf(root);
    if (sc && Math.abs(sc.scrollTop - was.top) > 1) sc.scrollTop = was.top;
  }

  KN.screens = KN.screens || {};
  /* open … 用事の紙を外から開く（通知から来た紙の「用事の紙を開く」、js/due-sheet.js）。 */
  KN.screens.todo = { mount, render, weekAdd, dockButton, onEnter, onLeave, again, toFace, day: () => titleDay(), open: (id) => openSheet(id), openNew: () => openSheet(null, null, { focus: true }), sayDone, tick,   // tick：daily の線の下の札の丸（構3）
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
