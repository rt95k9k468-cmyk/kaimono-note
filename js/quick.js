/* =========================================================
   長押しの近道（docs/screens-nav.md「長押しの候補」）

   どの席にもある物——下の帯の席・頭の日付・暦の日・虫めがね・歯車——を押さえたときに出すもの。席の中の物（行・枠・札）の
   候補は、それぞれの画面が持つ（KN.ui.rowMenu・pressMenu）。どれも、押して進めば同じ所に着く（ここにしか無いものは置かない）。
   数は決めごと：席の近道は四つまで、ほかも七つまで。使えないものは出さない（薄くしない）。
   ========================================================= */
(function () {
  "use strict";

  const KN = (window.KN = window.KN || {});
  const U = KN.util;

  const today = () => U.todayKey();
  const shift = (day, n) => U.shiftDay(day, n);
  const shut = (what) => !!(KN.lock && KN.lock.hides(what));
  const scr = (id) => KN.screens[id];
  /** 書くもの：写しの端末（職場の PC）では出さない。 */
  const pen = (o) => (KN.store.replica && KN.store.replica() ? null : o);
  const pad = (n) => String(n).padStart(2, "0");

  /** 月・年だけ動かした同じ日（31日の無い月は、その月の終わりの日）。 */
  function hop(day, months) {
    const y = +day.slice(0, 4), m = +day.slice(5, 7) - 1 + months, d = +day.slice(8);
    const last = new Date(y, m + 1, 0);
    return `${last.getFullYear()}-${pad(last.getMonth() + 1)}-${pad(Math.min(d, last.getDate()))}`;
  }
  /** 次のその曜日（0＝日）。今日は数えない。 */
  function next(wd) {
    let d = shift(today(), 1);
    while (U.dayDate(d).getDay() !== wd) d = shift(d, 1);
    return d;
  }
  const say = (day) => `${day.slice(0, 4) === today().slice(0, 4) ? "" : `${+day.slice(0, 4)}年`}${+day.slice(5, 7)}月${+day.slice(8)}日(${U.WEEKDAYS[U.dayDate(day).getDay()]})`;

  /** その席のその日へ。もう居る席なら、払ったのと同じにめくって。 */
  function there(id, day) {
    if (KN.app.activeScreen() !== id) { KN.searchAll.go({ screen: id, day }); return; }
    if (id === "list" || id === "prices") KN.head.shopGo(day);
    else scr(id).goDay(day, true);
  }
  /** 席は移らずに、その席の紙だけ（閉じれば元の所）。 */
  const sheet = (id, run) => () => { KN.app.ready(id); run(scr(id)); };
  /** 席へ移ってから。 */
  const go = (id, run) => () => { if (KN.app.activeScreen() !== id) KN.app.showScreen(id); if (run) run(scr(id)); };

  /* ---------------- 下の帯の席 ----------------
     小窓は帯の上へ出るので、よく使うものほど下（指に近いほう）。 */
  const TABS = {
    archive() {
      const any = shut("diary") ? null : KN.store.archiveAny(today());
      return [
        any && { icon: "shuffle", label: "ランダムな1日", onPick: () => there("archive", any) },
        { icon: "calendar", label: "1年前の今日", onPick: () => there("archive", hop(today(), -12)) },
        { icon: "book", label: "昨日の日記", onPick: () => there("archive", shift(today(), -1)) },
        pen({ icon: "edit", label: "日記を書く", onPick: sheet("archive", (s) => s.pen(today())) }),
      ];
    },
    notes() {
      if (!KN.notes || KN.notes.state() !== "on" || shut("notes")) return [];
      return [
        { icon: "thought", label: "問い", onPick: go("notes", (s) => s.asks()) },
        ...scr("notes").recent(2).map((n) => ({ icon: "notes", label: scr("notes").headOf(n) || "（無題）", onPick: sheet("notes", (s) => s.open(n.id)) })),
        pen({ icon: "edit", label: "新しいノート", onPick: sheet("notes", (s) => s.open(null, null, null)) }),
      ];
    },
    todo() {
      return [
        { icon: "calendar", label: "今月の予定", onPick: go("todo", (s) => s.toFace("month")) },
        { icon: "rows", label: "今週の予定", onPick: go("todo", (s) => s.toFace("week")) },
        { icon: "chevron", label: "明日の予定", onPick: () => there("todo", shift(today(), 1)) },
        pen({ icon: "check", label: "やることを追加", onPick: sheet("todo", (s) => s.openNew()) }),
      ];
    },
    social() {
      return [
        pen({ icon: "gift", label: "贈り物・会った記録", onPick: sheet("social", () => KN.socialHome.addSheet({})) }),
        { icon: "users-three", label: "人物", onPick: () => scr("social").toTab("people") },
        { icon: "tag", label: "価格", onPick: () => scr("social").toTab("prices") },
        { icon: "cart", label: "買うもの", onPick: () => scr("social").toTab("shop") },
      ];
    },
    diet() {
      return [
        { icon: "calendar", label: "昨日の記録", onPick: () => there("diet", shift(today(), -1)) },
        pen({ icon: "drink", label: "お酒を記録", onPick: sheet("diet", (s) => s.openDrinkSheet(today())) }),
        pen({ icon: "scale", label: "体重を記録", onPick: sheet("diet", (s) => s.openWeightSheet(null, today())) }),
        pen({ icon: "meal", label: "食事を記録", onPick: sheet("diet", (s) => s.openMealMemoSheet(today(), null, "now")) }),
      ];
    },
  };

  /* ---------------- 頭の日付 ----------------
     先を見る席（daily）は先の日、振り返る席（archive・health）は前の日、買うものは買い物をした日へ。 */
  function title(owner) {
    const shop = owner === "list" || owner === "prices";
    const here = shop ? KN.head.shopDay() : scr(owner) && scr(owner).day ? scr(owner).day() : today();
    const to = (label, day, icon) => day && day !== here && { icon: icon || "calendar", label, sub: say(day), onPick: () => there(owner, day) };
    const home = to("今日", today(), "undo");
    if (owner === "todo") return [home, to("明日", shift(today(), 1)), to("次の土曜日", next(6)), to("次の月曜日", next(1)), to("1か月後", hop(today(), 1))];
    if (shop) {
      const days = [...new Set(KN.store.get().items.filter((i) => i.checked && i.checkedAt).map((i) => U.dayKey(new Date(i.checkedAt))))].filter((d) => d < here).sort().reverse();
      return [home, to("前回買い物をした日", days[0], "cart"), to("その前の買い物", days[1], "cart"), to("1か月前", hop(here, -1))];
    }
    return [home, here === today() && to("昨日", shift(today(), -1)), to("1週間前", shift(here, -7)), to("1か月前", hop(here, -1)), to("1年前", hop(here, -12))];
  }

  /* ---------------- 暦の日 ----------------
     その日に足す口と、同じ日を別の席で見る口（日はどの席でも一つ）。 */
  function cell(owner, day) {
    const past = day <= today(), add = (icon, label, run) => ({ icon, label, onPick: run });
    const mine = !pen(true) ? [] : owner === "todo" ? [add("check", "やることを追加", sheet("todo", (s) => s.openNew({ due: day })))]
      : owner === "diet" && past ? [add("meal", "食事を記録", sheet("diet", (s) => s.openMealMemoSheet(day))), add("scale", "体重を記録", sheet("diet", (s) => s.openWeightSheet(null, day))),
        add("drink", "お酒を記録", sheet("diet", (s) => s.openDrinkSheet(day)))] : [];
    const see = [
      owner !== "todo" && add("checklist", "この日の予定", () => there("todo", day)),
      past && owner !== "archive" && add("book", "この日の日記", () => there("archive", day)),
      past && owner !== "diet" && add("heart", "この日の健康", () => there("diet", day)),
      past && owner !== "list" && owner !== "prices" && add("cart", "この日の買い物", () => there("list", day)),
    ].filter(Boolean);
    if (mine.length && see.length) see[0].line = true;
    return [{ head: say(day) }, ...mine, ...see];
  }

  /* ---------------- 頭の釦 ---------------- */
  const PLACE = {
    archive: ["archive の設定", ["daily"]], notes: ["notes の設定", ["notes"]], todo: ["daily の設定", ["tasks"]], social: ["social の設定", ["social"]],
    diet: ["health の設定", ["health"]], list: ["お店", ["tasks", "stores"]], prices: ["カテゴリ", ["tasks", "cats"]],
  };
  function gear(owner) {
    const now = KN.store.get().settings.theme || "auto", mine = PLACE[owner];
    const set = (path) => () => KN.searchAll.go({ set: path });
    return [
      mine && { icon: "gear", label: mine[0], onPick: set(mine[1]) },
      { icon: "palette", label: "表示と操作", onPick: set(["look"]) },
      { icon: "download", label: "バックアップ", onPick: set(["keep"]) },
      { cells: [["auto", "自動"], ["light", "ライト"], ["dark", "ダーク"]].map(([id, label]) => ({ label, on: now === id,
        onPick: () => { if (now === id) return; KN.store.update((s) => { s.settings.theme = id; }); KN.app.applyTheme(id); } })) },
    ];
  }

  function find(owner, btn) {
    const paste = () => {
      const got = navigator.clipboard.readText();   // 押した流れのまま呼ぶ（待つと iPhone が断る）
      const box = document.querySelector(`#screen-${owner} .js-search`), wrap = box && box.closest(".js-search-wrap");
      if (!box) return;
      if (wrap.hidden) btn.click();
      got.then((s) => {
        const t = String(s || "").trim().split("\n")[0].slice(0, 80);
        if (!t) { KN.ui.toast("コピーした文字はありません"); return; }
        box.value = t;
        box.dispatchEvent(new Event("input"));
      }).catch(() => KN.ui.toast("ペーストできませんでした"));
    };
    const days = owner !== "notes" && owner !== "social";
    const here = owner === "list" || owner === "prices" ? KN.head.shopDay() : scr(owner) && scr(owner).day ? scr(owner).day() : today();
    return [
      days && { icon: "calendar", label: "日付を選択", onPick: () => KN.ui.popCalendar(btn, { value: here, onPick: (day) => { if (day) there(owner, day); } }) },
      navigator.clipboard && navigator.clipboard.readText && { icon: "copy", label: "ペーストして検索", onPick: paste },
    ];
  }

  const list = (f) => (...a) => { const xs = f(...a); return xs.filter(Boolean); };
  KN.quick = { tab: list((id) => (TABS[id] ? TABS[id]() : [])), title: list(title), cell, gear: list(gear), find: list(find), hop, next, say, there };
})();
