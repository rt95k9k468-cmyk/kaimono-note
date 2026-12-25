/* =========================================================
   archive の長押しの候補（docs/screens-nav.md「長押しの候補」）

   日記の一件・事実の行（完了・購入・食事・体重・起床と就寝）・書く口・コピー・ランダムな1日・過去の同じ時期・扉の写真を
   押さえたとき（マウスは右クリック）に出すもの。日記の本文の字は、端末の字選びのまま（押さえるのは左の時刻）。
   字の中身には触らない：替えるのは時刻の行と、頭の「よかったこと」の印だけ。どれも「元に戻す」が付く。
   k … js/screen-archive.js が渡す口（鍵・読めない日・書く紙・日の移り）。
   ========================================================= */
(function () {
  "use strict";

  const KN = (window.KN = window.KN || {});
  const U = KN.util, store = KN.store, P = KN.diaryPosts;

  const line1 = (s) => (P.bare(s).split("\n").map((x) => x.trim()).find(Boolean) || "").slice(0, 80);
  const canWrite = () => !store.replica();
  const copied = (ok) => { KN.motion.fire("select"); KN.ui.toast(ok ? "コピーしました" : "コピーできませんでした"); };
  const copy = (text) => U.copy(text).then(copied);
  const share = (text) => navigator.share && { icon: "upload", label: "共有", onPick: () => { navigator.share({ text: text() }).catch(() => {}); } };
  const clean = (xs) => xs.filter(Boolean);

  KN.arcMenus = (k) => {
    /** 日記を触る前に：鍵・読めない日なら触らない。 */
    const open = () => { if (k.diaryShut()) { k.askDiary(); return false; } return !k.bodyBlocked(); };
    const put = (day, m, out, say) => {
      if (out == null || out === m) return;
      store.setDayLog(day, { memo: out });
      KN.ui.toast(say, { action: { label: "元に戻す", onClick: () => { if (k.memoOf(day) === out) store.setDayLog(day, { memo: m }); } } });
    };
    /** その一件の、いまの本文（ほかで直されていたら組み直して null）。 */
    const memoFor = (day, x) => {
      if (!open()) return null;
      const m = k.memoOf(day);
      if (P.still(m, x)) return m;
      KN.ui.toast("日記が更新されていました");
      k.render();
      return null;
    };
    const swap = (day, x, next, say) => { const m = memoFor(day, x); if (m != null) put(day, m, P.swap(m, P.chunkAt(x), P.chunkOf(m, x), next), say); };

    const editPost = (day, x) => k.openPost(day, x);
    const copyPost = (x) => { if (open()) copy(P.outText(x.text)); };
    const movePost = (day, x) => { const m = memoFor(day, x); if (m != null) k.moveToNote(day, { at: P.chunkAt(x), chunk: P.chunkOf(m, x), mark: x.mark, text: x.text }); };

    /** 日記の一件。all … 出ている道具（編集・コピー・ノートに移動）も並べる（左の時刻の長押し・右クリック）。 */
    function post(day, x, at, all) {
      const good = P.isGood(x.text), w = canWrite();
      return clean([
        all && { cells: clean([{ label: "編集", onPick: () => editPost(day, x) }, { label: "コピー", onPick: () => copyPost(x) }, w && { label: "ノートへ", onPick: () => movePost(day, x) }]) },
        w && x.mark && { icon: "clock", label: "時刻を変更", sub: x.at, line: !!all, onPick: () => KN.ui.popTime(at(), { value: x.at, label: "時刻",
          onPick: (v) => swap(day, x, `${x.date ? `${x.date} ` : ""}${v}${P.TAG}\n${P.clean(x.text)}`, `${v} に変更しました`) }) },
        w && x.mark && { icon: "sun", label: good ? "よかったことから外す" : "よかったことにする", onPick: () => swap(day, x, P.chunk(x, good ? P.bare(x.text) : P.GOOD + x.text), "更新しました") },
        w && { icon: "check", label: "やることに追加", onPick: () => { KN.app.ready("todo"); KN.screens.todo.openNew({ title: line1(x.text), due: U.todayKey() }); } },
        share(() => P.outText(x.text)),
        w && { icon: "trash", label: "削除", danger: true, line: true, onPick: () => { const m = memoFor(day, x); if (m != null) put(day, m, P.take(m, P.chunkAt(x), P.chunkOf(m, x)), "削除しました"); } },
      ]);
    }

    const goHealth = (day) => KN.quick.there("diet", day);
    const health = (day) => ({ icon: "heart", label: "この日の健康", onPick: () => goHealth(day) });
    const again = (title) => canWrite() && { icon: "plus", label: "今日のやることに追加", onPick: () => {
      const n = store.addTodo({ title, due: U.todayKey() });
      KN.ui.toast("追加しました", { action: { label: "元に戻す", onClick: () => store.removeTodo(n.id) } });
    } };

    /** 事実の行。x … js/day-page.js の一行（同じ時刻に重なれば items）。 */
    function fact(day, x, at) {
      const many = x.items && x.items.length > 1, one = x.items ? x.items[0] : x.item;
      if (x.kind === "done") {
        const todo = (id) => { KN.app.ready("todo"); KN.screens.todo.open(id); };
        if (many) return x.items.slice(0, 7).map((i) => ({ icon: "check", label: i.title, onPick: () => todo(i.id) }));
        const t = store.getTodo(one.id), own = t && t.done && !t.repeat && canWrite();   // くり返しの跡（trace）は、未完了に戻さない
        return clean([
          t && { icon: "edit", label: "開く", onPick: () => todo(one.id) },
          own && { icon: "clock", label: "完了時刻を変更", onPick: () => { KN.app.ready("todo"); KN.screens.todo.editDoneAt(one.id, at()); } },
          again(one.title),
          own && !t.trace && { icon: "undo", label: "未完了に戻す", line: true, onPick: () => { const r = store.toggleTodo(one.id); KN.ui.toast("未完了に戻しました", { action: { label: "元に戻す", onClick: r.undo } }); } },
        ]);
      }
      if (x.kind === "bought") {
        const itemOf = (id) => store.get().items.find((i) => i.id === id), prod = (id) => { const i = itemOf(id); if (i) KN.productSheet.open(i.productId); };
        if (many) return x.items.slice(0, 7).map((i) => ({ icon: "cart", label: i.title, onPick: () => prod(i.id) }));
        const it = itemOf(one.id), p = it && store.getProduct(it.productId);
        return p ? [{ icon: "tag", label: "価格を見る", onPick: () => prod(one.id) }, ...KN.shopMenus.done(it, p, at).filter((i) => !/^価格|アーカイブ/.test(i.label))] : [];
      }
      if (x.kind === "meal") {
        const now = U.todayKey(), free = day !== now && canWrite() && !String(store.slotMemo(now, x.slot) || "").trim();
        return clean([
          canWrite() && { icon: "edit", label: "食事を編集", onPick: () => { KN.app.ready("diet"); KN.screens.diet.openMealMemoSheet(day, null, x.slot); } },
          free && { icon: "repeat", label: "今日も同じ食事", onPick: () => {
            store.setSlotMemo(now, x.slot, x.text);
            KN.ui.toast("記録しました", { action: { label: "元に戻す", onClick: () => store.setSlotMemo(now, x.slot, "") } });
          } },
          { icon: "copy", label: "コピー", onPick: () => copy(x.text) },
          health(day),
        ]);
      }
      if (x.kind === "weight") return clean([
        canWrite() && { icon: "edit", label: "体重を編集", onPick: () => { KN.app.ready("diet"); KN.screens.diet.openWeightSheet(store.weightOfDay(day), day); } },
        health(day),
      ]);
      return clean([{ icon: "edit", label: "時刻を編集", onPick: () => k.openLogSheet(day) }, health(day)]);   // 起床・就寝
    }

    /** 書く口（今のことを書く）。 */
    function write(day, at) {
      if (!canWrite()) return [];
      const N = KN.notes, prev = U.shiftDay(U.todayKey(), -1);
      return clean([
        { icon: "clock", label: "時刻を指定して書く", onPick: () => KN.ui.popTime(at(), { label: "時刻", onPick: (v) => k.openPost(day, null, null, { at: v }) }) },
        { icon: "sun", label: "よかったことを書く", onPick: () => k.openPost(day, null, null, { good: true }) },
        day === U.todayKey() && { icon: "book", label: "昨日の日記を書く", onPick: () => k.openPost(prev, null) },
        k.logged(day) && { icon: "rows", label: "1日分をまとめて開く", onPick: () => k.openLogSheet(day) },
        N && N.state() === "on" && { icon: "notes", label: "ノートに書く", line: true, onPick: () => { KN.app.ready("notes"); KN.screens.notes.open(null, null, null); } },
      ]);
    }

    /** 考える：いま出ている問い（text。無ければ空）と、問いの面へ。 */
    function ask(text) {
      const N = KN.notes, on = N && N.state() === "on";
      return clean([
        text && { icon: "copy", label: "問いをコピー", onPick: () => copy(text) },
        on && canWrite() && { icon: "plus", label: "問いを追加", onPick: () => { KN.app.ready("notes"); KN.screens.notes.makeAsk(null); } },
        on && { icon: "rows", label: "問いの一覧", onPick: () => { KN.app.showScreen("notes"); KN.screens.notes.asks(); } },
      ]);
    }

    /** コピーの釦：押すと1日分。押さえると、範囲を選ぶ。 */
    function copies(day) {
      const week = () => Array.from({ length: 7 }, (_, i) => U.shiftDay(day, i - 6)).filter(k.logged).map(k.dailyCopyText).join("\n\n――――\n\n");
      const go = (f) => () => { if (open()) copy(f()); };
      return clean([
        { icon: "copy", label: "1日分をコピー", onPick: go(() => k.dailyCopyText(day)) },
        String(k.memoOf(day) || "").trim() && { icon: "edit", label: "日記だけをコピー", onPick: go(() => P.outText(k.memoOf(day))) },
        { icon: "calendar", label: "7日分をコピー", onPick: go(week) },
        navigator.share && { icon: "upload", label: "共有", onPick: () => { if (open()) navigator.share({ text: k.dailyCopyText(day) }).catch(() => {}); } },
      ]);
    }

    /** ランダムな1日：どこから引くか（引ける日のあるものだけ）。 */
    function any(day, go) {
      const m = day.slice(5, 7), y = String(+U.todayKey().slice(0, 4) - 1);
      const from = [
        ["calendar", `${+m}月の日記から`, (d) => d.date.slice(5, 7) === m],
        ["book", `${y}年の日記から`, (d) => d.date.slice(0, 4) === y],
        ["sun", "よかったことのある日から", (d) => /(^|\n)\u2063/.test(d.memo || "")],
        ["image", "写真のある日から", (d) => !!store.photoOf(d)],
      ];
      return from.filter((f) => store.archiveAny(day, f[2])).map(([icon, label, ok]) => ({ icon, label, onPick: () => go(store.archiveAny(day, ok)) }));
    }

    /** 年の背（棚。広い幅では daily の左の列にも）。押しても押さえても、これが出る（aria-haspopup="menu" の釦。ui.js）。 */
    function year(y) {
      const go = (d) => KN.quick.there("archive", d), now = U.todayKey(), same = KN.quick.hop(now, (+y - +now.slice(0, 4)) * 12), any = store.archiveAny(now, (d) => d.date.slice(0, 4) === y);
      return clean([
        { icon: "calendar", label: "月ごとに表示", onPick: () => KN.seasonBook.openMonth(y, KN.seasonBook.monthFor(y)) },
        { icon: "book", label: "1年をまとめて表示", onPick: () => KN.seasonBook.openBook(y) },
        same !== now && { icon: "clock", label: KN.quick.say(same), line: true, onPick: () => go(same) },
        any && { icon: "shuffle", label: `${y}年のランダムな1日`, onPick: () => go(any) },
      ]);
    }

    /** 過去の同じ時期の頁。 */
    function past(day, go) {
      const text = () => P.outText(k.memoOf(day));
      return clean([
        { icon: "calendar", label: "この日へ移動", onPick: () => go(day) },
        text().trim() && { icon: "copy", label: "コピー", onPick: () => { if (open()) copy(text()); } },
        text().trim() && share(text),
      ]);
    }

    /** 扉の写真。 */
    function door(day, el) {
      const s = KN.season.of(day), y = day.slice(0, 4);
      return clean([
        s && store.get().settings.seasonArt !== false && KN.pic && { icon: "image", label: "写真を全画面で表示", onPick: () => KN.pic.open({ url: KN.seasonArt.fileOf(s.k), label: s.kou, from: el, back: () => (el.isConnected ? el : null) }) },
        !k.diaryShut() && { icon: "calendar", label: `${+day.slice(5, 7)}月をまとめて表示`, onPick: () => KN.seasonBook.openMonth(y, +day.slice(5, 7)) },
        ...(KN.dayPhoto && canWrite() ? KN.dayPhoto.items(day).slice(0, 1).map((i) => ({ ...i, label: i.label.replace("写真", "この日の写真") })) : []),
        { icon: "gear", label: "季節の表示の設定", line: true, onPick: () => KN.searchAll.go({ set: ["daily"] }) },
      ]);
    }

    return { post, fact, write, ask, copies, any, year, past, door, goHealth };
  };
})();
