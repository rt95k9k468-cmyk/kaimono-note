/* =========================================================
   くらしノート — キーボードと横の送り（パソコン。docs/desk.md の段3）

   打っていないとき（欄・本文の外）だけ効きます：
     1〜4        席（archive・notes・daily・health。買うもの・価格は daily のかご）
     ← →         前・次の日（日を持つ画面）。日を持たない画面は暦を一つ送る。席の帯の上では席を移る（↑↓・Home・End も）
     Shift+← →   前・次の週（暦）
     t           今日へ
     /・⌘K       さがす（⌘K・Ctrl+K は打っている欄の中でも）
     n           ＋（その画面で足す）
     ,           設定
     ⌘\          左の列を畳む・ひらく
     ⌘Z          出ている「元に戻す」を押す（欄の中では、ブラウザの取り消し）
     ?           近道の一覧
     ↑ ↓         行を移る（広い幅だけ。やること・買うもの・価格の行、ノート、daily とからだの押せる行、さがした結果。さがす窓からは ↓・Enter で結果へ）
     Space       カーソルのある行を済ませる・買った（丸か ＋ のある行だけ）
     Enter       開く（行のボタン・押せる行がそのまま受ける）
   ⌘・Ctrl・Alt 付き（⌘K のほか）、変換中、覆いのある紙・小窓が開いているあいだは何もしません（右の段に据えたノートは覆いが無いので効く）。
   一文字の近道（矢印も）は 外観 → キーボード で切れる（WCAG 2.1.4。この端末だけ・記録の外）。⌘K・⌘\ は切らない。

   マウスの「戻る」ボタン：Esc と同じ一歩（ブラウザの戻るは止める）。「進む」は設定の中で戻った一枚を開き直す。

   トラックパッドの二本指の横払い（wheel の deltaX）：暦の上なら週、画面の上なら日を一つ送る（払う向きは指で
   払うのと同じ——左へ払えば次）。一回の払いで一度だけ（指を離したあとの慣性の続きは待つ）。横に送れる中身
   （表・チップの列）の上では取りません。送るのは指で払いきったのと同じ道（day-swipe・cal-swipe の flip）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const TABS = ["archive", "notes", "todo", "social", "diet"];
  const WIDE = window.matchMedia("(min-width: 840px)");
  const OFF = "kn-keys-off";
  const on = () => { try { return localStorage.getItem(OFF) !== "1"; } catch (_) { return true; } };
  const setOn = (v) => { try { if (v) localStorage.removeItem(OFF); else localStorage.setItem(OFF, "1"); } catch (_) { /* 置けなければ今のまま */ } };
  const MAC = /Mac|iP(hone|ad|od)/.test(navigator.platform || "");

  /** 近道の一覧（?）。決める紙ではないが、設定の中でも一枚を押しのけず紙のまま出す（as: "dialog"）。 */
  function help() {
    if (!KN.ui || !KN.ui.sheet) return false;
    const { html } = KN.util;
    const mod = MAC ? "⌘" : "Ctrl";
    /* 並びは使う順（X2）。畳まず、短く。 */
    const rows = [
      [[`1〜${TABS.length}`], "画面を切り替え"], [["n"], "新規作成"], [["↑", "↓"], "行を移動"], [["Space"], "完了にする"], [[mod, "Z"], "元に戻す"], [["Enter"], "開く"], [[mod, "クリック"], "複数を選択"],
      [["/"], "検索"], [[mod, "K"], "検索"], [["←", "→"], "前日・翌日"], [["k", "j"], "前・次のページ"], [["Shift", "←", "→"], "前週・翌週"], [["t"], "今日"],
      [["g"], "1年をまとめて表示"],
      [[","], "設定"], [[mod, "\\"], "サイドバーを開閉"], [["?"], "この一覧を表示"],
    ];
    list("キーボードショートカット", rows.map(([ks, what]) => [ks.map((k) => html`<kbd>${k}</kbd>`), what]));
    return true;
  }
  const list = (title, rows) => KN.ui.sheet({ title, as: "dialog", content: KN.util.node(KN.util.html`<dl class="keys-list">${rows.map(([dt, dd]) =>
    KN.util.html`<div class="keys-row"><dt>${dt}</dt><dd>${dd}</dd></div>`)}</dl>`) });
  /** 指の動きの一覧（設定 → 表示・操作。画面に書いていない手つきの、引ける所。docs/screens-nav.md「身ぶりと紙の表」）。 */
  const fingers = () => list("操作方法", [["＋を長押しして\u200b上へ", "追加するものを\u200b選択"], ["表示中のタブを\u200bタップ", "今日・先頭に\u200b戻る"], ["左右にスワイプ", "前日・翌日"], ["日付をタップ", "カレンダーを開く"],
    ["行を長押し", "移動・メニュー・\u200b複数を選択"], ["タブ・日付・\u200bボタンを長押し", "関連する操作"], ["開いた画面を\u200b下にスワイプ", "閉じる"], ["左端から\u200b右へスワイプ", "戻る"]]);

  /** 打っているところ（欄・本文・選ぶ欄）。util.js の TEXT_FIELD と同じ見分け（チェック・ボタンの input は欄ではない）。 */
  const FIELD = "textarea, select, [contenteditable]:not([contenteditable='false']), input:not([type=checkbox])"
    + ":not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=file])"
    + ":not([type=range]):not([type=color])";
  const typing = (el) => !!(el && el.closest && el.closest(FIELD));
  /** 覆いのある紙・小窓が出ている（決めるあいだは、後ろの画面を動かさない）。右の段に据えたノートの覆いは消してある。 */
  const covered = () => [...document.querySelectorAll(".sheet-backdrop, .note-pop-cover")].some((b) => b.getClientRects().length > 0);
  /** 鍵がかかっている（daily・ノート）。席は移れる（下の帯と同じ）が、中身は動かさない。 */
  const locked = () => document.documentElement.classList.contains("is-locked");
  const activeScreen = () => document.querySelector(`.screen[data-screen="${KN.app.activeScreen()}"]`);
  const shown = (el) => !!(el && el.getClientRects().length && !el.closest("[hidden]"));

  /** 日を一つ送る。日を持たない画面（ノート・価格・設定）では何もしない。 */
  function day(dir) {
    const scr = activeScreen();
    return !!(scr && KN.daySwipe && KN.daySwipe.flipIn(scr, dir));
  }
  /** 暦を一つ送る（週を出していれば週、月なら月）。 */
  function cal(dir) {
    const head = document.getElementById("head");
    return !!(head && !head.hidden && KN.calSwipe && KN.calSwipe.flipIn(head, dir));
  }
  /* ---- 行（X2）：↑↓ で移り、Space で済ませる。開くのは行のボタン・押せる行の Enter がそのまま ---- */
  const ROWS = ".item-body, .tl-open, .note-open, .fc-row, .fc-year, .sa-hit, .sa-more, [role=button][tabindex='0']";   // .fc-*：見開きの右の頁（構6）
  const rowsHere = () => {
    const scr = activeScreen();
    return scr ? [...scr.querySelectorAll(ROWS)].filter(shown) : [];
  };
  /** いまカーソルのある行（丸や星にあっても、その行）。 */
  const rowAt = (list, a) => {
    if (!a || !a.closest) return -1;
    const it = a.closest(".item, .sa-row");
    return list.findIndex((el) => el === a || el.contains(a) || (it && it.contains(el)));
  };
  function step(dir) {
    const list = rowsHere();
    if (!list.length) return false;
    const i = rowAt(list, document.activeElement);
    if (!i && dir < 0 && list[0].matches(".sa-hit")) { activeScreen().querySelector(".js-search").focus(); return true; }   // 結果の頭から、さがす窓へ
    const to = list[i < 0 ? (dir > 0 ? 0 : list.length - 1) : Math.max(0, Math.min(list.length - 1, i + dir))];
    to.focus({ preventScroll: true });
    to.scrollIntoView({ block: "nearest" });
    return true;
  }
  function tick() {
    const a = document.activeElement;
    const it = a && a.closest && a.closest(".item, .sa-row");
    const scr = activeScreen();
    return !!(it && scr && scr.contains(it) && press(it.querySelector(".check, .sa-add")));
  }
  /** さがす窓から結果の一つ目へ（打ち終わりを待たずに並べて。無ければ偽）。 */
  function pick() {
    KN.searchAll.again();
    return !!activeScreen().querySelector(".sa-in .sa-hit") && step(1);
  }

  /* 構6：daily の席（席1・席3）の N は書く（札の行の筆と同じ紙）。ほかの席は＋。 */
  function write() {
    const id = KN.app.activeScreen(), A = KN.screens && KN.screens.archive;
    if ((id !== "todo" && id !== "archive") || !A || !A.pen) return false;
    A.pen(KN.util.todayKey());
    return true;
  }
  /* 構6：G で今年の一冊（一年は一画面）。日記の鍵のあいだは開ける前に聞く（棚の背表紙と同じ）。 */
  function book() {
    if (!KN.seasonBook) return false;
    const y = KN.util.todayKey().slice(0, 4), go = () => KN.seasonBook.openBook(y);
    if (KN.lock && KN.lock.hides("diary")) KN.lock.ask().then((ok) => { if (ok) go(); });
    else go();
    return true;
  }
  const press = (el) => { if (shown(el) && !el.disabled) { el.click(); return true; } return false; };
  /** 席にカーソルを置いたのがマウス・指か（下の ←→ の分かれ目）。Tab キーで動けば偽に戻る。 */
  let seatByPointer = false;
  document.addEventListener("pointerdown", (e) => {
    seatByPointer = !!(e.target && e.target.closest && e.target.closest("#tabbar [role=tab]"));
  }, true);

  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
    /* ⌘K・Ctrl+K：さがす（Notion・Slack と同じ）。打っている欄の中でも効く——書いている途中から探しに行く道。 */
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === "k" || e.key === "K")) {
      if (!covered() && (press(document.querySelector("#head .js-search-btn")) || press(document.querySelector("#tabbar .rail-find")))) e.preventDefault();
      return;
    }
    /* ⌘Z・Ctrl+Z：下に出ている「元に戻す」。書く欄の中は、欄が自分で受ける。 */
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === "z" || e.key === "Z")) {
      if (!typing(e.target) && press([...document.querySelectorAll(".toast:not(.is-out) .toast-action")].filter((b) => b.textContent === "元に戻す").pop())) e.preventDefault();
      return;
    }
    /* ⌘\・Ctrl+\：左の列を畳む・ひらく（Notion・VS Code と同じ。JIS の ¥ キーも）。広い幅だけ。 */
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === "\\" || e.key === "¥" || e.code === "Backslash" || e.code === "IntlYen")) {
      if (WIDE.matches && KN.app.foldRail) { KN.app.foldRail(); e.preventDefault(); }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    /* Esc：設定の画面は ‹ と同じく一枚もどる（紙・小窓は自分で閉じる。P4）。一文字の近道ではないので切らない。 */
    if (e.key === "Escape") {
      if (KN.app.activeScreen() !== "settings" || covered() || typing(e.target)) return;
      const back = [...document.querySelectorAll("#screen-settings .js-back")].filter(shown).pop();
      if (press(back)) {
        e.preventDefault();
        /* 設定から出たら、カーソルは歯車へ（キーボードで巡る人の居場所）。 */
        const t0 = performance.now();
        const toGear = () => {
          const now = document.activeElement;
          if (now && now !== document.body && !now.closest("#screen-settings")) return;   // ほかへ移った
          if (KN.app.activeScreen() === "settings") { if (performance.now() - t0 < 1500) requestAnimationFrame(toGear); return; }
          const gear = document.querySelector("#head .js-settings");
          if (shown(gear)) gear.focus({ preventScroll: true });
        };
        requestAnimationFrame(toGear);
      }
      return;
    }
    /* キーボード（Tab）で席の帯へ来たとき：←→（左の列なら ↑↓ も）・Home・End は席を移る（タブの並びの決まった動き）。
       マウス・指で席を押したあとは、カーソルが席に残っても今までどおり ←→ は日を送る（押してから ← で前の日、の手つき）。
       一文字の近道ではないので、近道を切っていても効く。 */
    if (e.key === "Tab") seatByPointer = false;
    const seat = e.target && e.target.closest ? e.target.closest("#tabbar [role=tab]") : null;
    if (seat && !seatByPointer && !e.shiftKey && !covered()) {
      const seats = [...document.querySelectorAll("#tabbar [role=tab]")].filter(shown);
      const i = seats.indexOf(seat);
      const n = seats.length;
      const to = e.key === "Home" ? 0 : e.key === "End" ? n - 1
        : (e.key === "ArrowRight" || e.key === "ArrowDown") ? (i + 1) % n
        : (e.key === "ArrowLeft" || e.key === "ArrowUp") ? (i - 1 + n) % n : -1;
      if (i >= 0 && to >= 0) {
        e.preventDefault();
        seats[to].focus();
        if (seats[to].getAttribute("aria-selected") !== "true") seats[to].click();
        return;
      }
    }
    if (e.key === "ArrowDown" && !e.shiftKey && WIDE.matches && e.target.matches(".js-search") && !covered()) { if (pick()) e.preventDefault(); return; }
    if (!on()) return;
    if (typing(e.target) || typing(document.activeElement)) return;
    const k = e.key;
    const tab = "123456789".slice(0, TABS.length).indexOf(k);
    let done = false;
    if (covered()) return;
    if (tab >= 0 && k.length === 1) {
      done = press(document.querySelector(`#tabbar .tab-${TABS[tab]}`));
    } else if (locked()) {
      return;
    } else if (k === "ArrowLeft" || k === "ArrowRight") {
      const dir = k === "ArrowLeft" ? -1 : 1;
      done = e.shiftKey ? cal(dir) : (day(dir) || cal(dir));
    } else if ((k === "ArrowDown" || k === "ArrowUp") && !e.shiftKey && WIDE.matches) {
      done = step(k === "ArrowDown" ? 1 : -1);
    } else if (k === " " && !e.shiftKey && WIDE.matches) {
      done = tick();
    } else if (k === "?") {
      done = help();
    } else if (e.shiftKey) {
      return;
    } else if (k === "j" || k === "k") {
      // 構6：J K で頁をめくる（← → と同じ。日を持たない画面は暦）。
      const dir = k === "k" ? -1 : 1;
      done = day(dir) || cal(dir);
    } else if (k === "g") {
      done = book();
    } else if (k === "t") {
      done = press(document.querySelector("#head .js-go-today"));
    } else if (k === "/") {
      done = (press(document.querySelector("#head .js-search-btn")) || press(document.querySelector("#tabbar .rail-find")));
    } else if (k === "n") {
      done = write() || press(document.querySelector("#dock .add-fab"));
    } else if (k === ",") {
      done = press(document.querySelector("#head .js-settings"));
    }
    if (done) e.preventDefault();
  });

  /* ---- トラックパッドの横払い ---- */

  /** 指の下から上へ、その向きにまだ横へ送れる中身があるか（表・チップの列）。 */
  function sideScroll(t, dx) {
    for (let n = t; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
      if (n.scrollWidth <= n.clientWidth + 1) continue;
      if (!/auto|scroll/.test(getComputedStyle(n).overflowX)) continue;
      if (dx > 0 ? n.scrollLeft + n.clientWidth < n.scrollWidth - 1 : n.scrollLeft > 0) return true;
    }
    return false;
  }

  let acc = 0, lastT = -1e9, fired = false;
  /* 一続きの払いとみなす間（ms）。慣性の続きはこれより詰めて来る。 */
  const GAP = 220;
  /* 送る量（px）。指一本ぶんほど横へ払えば送る。 */
  const STEP = 60;

  document.addEventListener("wheel", (e) => {
    if (e.ctrlKey) return;                               // つまんで拡大
    const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const dx = e.deltaX * px, dy = e.deltaY * px;
    const now = e.timeStamp;
    const fresh = now - lastT > GAP;
    lastT = now;
    if (fresh) { acc = 0; fired = false; }
    if (Math.abs(dx) <= Math.abs(dy)) return;            // 縦の送り
    const t = e.target;
    const onCal = !!(t.closest && t.closest("#head .head-cal"));
    const onScreen = !!(t.closest && t.closest(".panes > .screen:is(.is-active, .is-duo-r)"));
    if (!onCal && !onScreen) return;
    if (typing(t) || sideScroll(t, dx) || covered() || locked()) return;
    e.preventDefault();                                  // ブラウザの「戻る・進む」の払いにしない
    if (fired) return;
    acc += dx;
    if (Math.abs(acc) < STEP) return;
    fired = true;
    const dir = acc > 0 ? 1 : -1;
    if (onCal) cal(dir);
    else if (!day(dir)) cal(dir);
  }, { passive: false });

  /* 置いたアプリでは、何もない所の右クリック（指なら長押し）でブラウザの小窓——戻る・更新・印刷——を出さない。純正の
     アプリには無い。写す・貼る・開くのために要る所（書く欄・選んだ字・読む文章・リンク・写真）だけ、そのまま。 */
  const KEEP = "input, textarea, select, a[href], img, pre, .is-prose, .note-view, .note-read, [contenteditable]:not([contenteditable='false'])";
  document.addEventListener("contextmenu", (e) => {
    const s = window.getSelection && window.getSelection();
    if (e.defaultPrevented || !matchMedia("(display-mode: standalone)").matches || (s && !s.isCollapsed) || (e.target.closest && e.target.closest(KEEP))) return;
    e.preventDefault();
  });

  /* マウスの「戻る」ボタン（button 3。Edge・Chrome）：Esc と同じ一歩——いちばん上の小窓・紙を閉じる、設定は一枚もどる。
     ブラウザの戻る（頁の外へ出る）はいつも止める（アプリは履歴を積まない）。
     「進む」（4）は設定の中だけ：戻るでめくった一枚を開き直す（screen-settings.js の forward）。進む先が無ければブラウザに任せる。 */
  const mouseBack = (e) => e.button === 3;
  const set = () => KN.screens && KN.screens.settings;
  const mouseFwd = (e) => e.button === 4 && !covered() && !!(set() && set().canForward && set().canForward());
  document.addEventListener("mousedown", (e) => { if (mouseBack(e) || mouseFwd(e)) e.preventDefault(); }, true);
  document.addEventListener("mouseup", (e) => {
    if (mouseFwd(e)) { e.preventDefault(); set().forward(); return; }
    if (!mouseBack(e)) return;
    e.preventDefault();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
  }, true);

  KN.keys = { TABS, on, setOn, help, fingers, pick };
})();
