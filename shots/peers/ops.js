/* iPad（写しの端末）で、記録を変える操作がどれだけ通るかを数える。題材は見本データだけ。外へは出ない。 */
const path = require("path");
const ROOT = path.resolve(__dirname, "../..");
const { open, URL } = require(path.join(ROOT, "tests/lib.js"));

/* 操作の一覧：[席, 名前, 実行する関数]。関数は頁の中で走る。x は下ごしらえした id。 */
const OPS = [
  ["やること", "追加（＋の一行の紙）", (S, x) => (S.replica() ? KN.deskInbox.put("todo", { todo: { id: "t-new1", title: "新しい用事", due: x.day } }) : S.addTodo({ title: "新しい用事", due: x.day }))],
  ["やること", "追加（時刻・手順まで入れる紙）", (S, x) => S.addTodo({ title: "新しい用事", due: x.day, time: "10:00" })],
  ["やること", "済みにする（単発）", (S, x) => S.toggleTodo(x.t1)],
  ["やること", "済みにする（くり返し）", (S, x) => S.toggleTodo(x.tr)],
  ["やること", "題を直す", (S, x) => S.updateTodo(x.t1, { title: "直した題" })],
  ["やること", "メモを書く", (S, x) => S.updateTodo(x.t1, { memo: "メモ" })],
  ["やること", "日を変える", (S, x) => S.updateTodo(x.t1, { due: x.next })],
  ["やること", "時刻を決める", (S, x) => S.updateTodo(x.t1, { time: "15:00" })],
  ["やること", "所要時間を決める", (S, x) => S.updateTodo(x.t1, { minutes: 45 })],
  ["やること", "期限を付ける", (S, x) => S.updateTodo(x.t1, { deadline: x.next })],
  ["やること", "くり返しにする", (S, x) => S.updateTodo(x.t1, { repeat: "weekly" })],
  ["やること", "くり返しの題を直す", (S, x) => S.updateTodo(x.tr, { title: "直した題" })],
  ["やること", "手順を足す", (S, x) => S.setSubs(x.t1, [{ id: "s1", title: "手順1" }])],
  ["やること", "手順を済みにする", (S, x) => S.toggleSub(x.ts, x.sub, x.day)],
  ["やること", "並べ替える", (S) => S.update((s) => { const a = s.todos.filter((t) => !t.done); const o = a[0].order; a[0].order = a[1].order + 10; a[1].order = o; })],
  ["やること", "削除（単発）", (S, x) => S.removeTodo(x.t1)],
  ["やること", "削除（くり返し）", (S, x) => S.removeTodo(x.tr)],
  ["やること", "アーカイブ", (S, x) => S.archiveTodo(x.t1, true)],
  ["やること", "済ませた時刻を直す", (S, x) => S.setDoneTime(x.td, 9, 30)],
  ["買うもの", "追加（前からある商品）", (S, x) => S.addItem(x.pfree)],
  ["買うもの", "追加（＋の一行の紙）", (S, x) => (S.replica() ? KN.deskInbox.put("item", { item: { id: "i-new1", name: "初めての商品" } }) : S.addItem(x.pfree))],
  ["買うもの", "追加（新しい商品を売り場つきで）", (S) => { const p = S.addProduct({ name: "新しい商品", categoryId: "c-food" }); S.addItem(p.id || p); }],
  ["買うもの", "買った印", (S, x) => S.update((s) => { const i = s.items.find((y) => y.id === x.item); i.checked = true; i.checkedAt = new Date().toISOString(); })],
  ["買うもの", "数を変える", (S, x) => S.update((s) => { s.items.find((y) => y.id === x.item).qty = 3; })],
  ["買うもの", "メモを書く", (S, x) => S.update((s) => { s.items.find((y) => y.id === x.item).memo = "詰め替え"; })],
  ["買うもの", "リストから外す", (S, x) => S.update((s) => { s.items = s.items.filter((y) => y.id !== x.item); })],
  ["買うもの", "売り場の中で並べ替える", (S, x) => S.reorderProducts([x.p2, x.p1])],
  ["買うもの", "商品の名前を直す", (S, x) => S.update((s) => { s.products.find((y) => y.id === x.p1).name = "直した名"; })],
  ["買うもの", "商品の量を直す", (S, x) => S.update((s) => { s.products.find((y) => y.id === x.p1).amount = 700; })],
  ["価格", "値段を記録する", (S, x) => S.addPrice(x.p1, { storeId: x.store, price: 199, date: x.day })],
  ["価格", "値段の日付を直す", (S, x) => S.setPriceDate(x.p1, x.price, x.prev)],
  ["価格", "値段を消す", (S, x) => S.update((s) => { const p = s.products.find((y) => y.id === x.p1); p.prices = p.prices.slice(1); })],
  ["価格", "店を足す", (S) => S.addStore("新しい店")],
  ["価格", "税率を変える（設定に入る＝端末ごと）", (S, x) => S.setTaxRate(x.p1, 0.08)],
  ["日記・記録", "日記を書く", (S, x) => (S.replica() ? KN.deskInbox.put("diary", { day: x.day, mark: KN.diaryPosts.mark(new Date(), x.day), text: "今日のこと" }) : S.setDayLog(x.day, { memo: "今日のこと" }))],
  ["日記・記録", "積み上げを足す（読書・学びなど）", (S, x) => S.addEntry({ date: x.day, type: "study", title: "語学", amount: 30, unit: "分" })],
  ["日記・記録", "積み上げを消す", (S, x) => S.removeEntry(x.entry)],
  ["日記・記録", "起きた・寝た時刻", (S, x) => S.setDayLog(x.day, { wake: "06:40" })],
  ["日記・記録", "その日の写真を選ぶ", (S, x) => S.setDayPhoto(x.day, { id: "0123456789abcdef", s: "0123456789abcdef" })],
  ["日記・記録", "静かな日の印", (S, x) => S.setQuietDay(x.prev, true)],
  ["からだ", "体重を記録する", (S, x) => S.addWeight({ day: x.day, time: "07:00", kg: 60.2 })],
  ["からだ", "食事を記録する", (S, x) => S.addMeal({ day: x.day, time: "12:00", slot: "lunch", items: [{ name: "そば", kcal: 400 }] })],
  ["からだ", "お酒を記録する", (S, x) => S.addDrink({ day: x.day, time: "19:00", kind: "beer", volumeMl: 350, abv: 5 })],
  ["からだ", "飲みたくなったを記録する", (S, x) => S.addUrge({ day: x.day, time: "20:00", before: 3 })],
  ["からだ", "目標を変える", (S) => S.setGoal({ kg: 58 })],
  ["からだ", "食品を登録する", (S) => S.addUserFood({ name: "自家製スープ", kcal: 120 })],
  ["からだ", "健康の値を手で直す", (S, x) => S.setHealth(x.day, "steps", 5000)],
  ["人と行事", "人を足す", (S) => S.social.add("people", { name: "見本 花子" })],
  ["人と行事", "人を直す", (S, x) => S.social.update("people", x.person, { memo: "直した" })],
  ["人と行事", "家を足す", (S) => S.social.add("households", { name: "見本家" })],
  ["人と行事", "贈り物を記録する", (S) => S.social.add("gifts", { title: "お菓子" })],
  ["人と行事", "予定・行事を足す", (S, x) => S.social.add("events", { title: "帰省", date: x.next })],
  ["人と行事", "会った記録を足す", (S, x) => S.social.add("interactions", { date: x.day, memo: "会った" })],
  ["人と行事", "リストに足す", (S) => S.social.add("lists", { title: "行きたい所" })],
];

(async () => {
  const { browser, ctx, page, errors } = await open({ viewport: { width: 390, height: 844 }, touch: true });
  /* 下ごしらえ（iPhone の記録にあたるもの） */
  const seed = await page.evaluate(() => {
    const S = KN.store, U = KN.util, day = U.todayKey(), next = U.shiftDay(day, 1), prev = U.shiftDay(day, -1);
    S.loadSample();
    const x = { day, next, prev };
    x.t1 = S.addTodo({ title: "単発の用事", due: day }).id;
    x.t2 = S.addTodo({ title: "もう一つの用事", due: day }).id;
    x.tr = S.addTodo({ title: "毎週の用事", due: day, repeat: "weekly" }).id;
    x.ts = S.addTodo({ title: "手順のある用事", due: day }).id;
    S.setSubs(x.ts, [{ id: "sub1", title: "一つめ" }, { id: "sub2", title: "二つめ" }]);
    x.sub = (S.getTodo(x.ts).subs || [])[0].id;
    x.td = S.addTodo({ title: "済んだ用事", due: day }).id; S.toggleTodo(x.td);
    const st = S.get();
    const soap = st.products.find((p) => p.name === "食器用洗剤"), paper = st.products.find((p) => p.name === "トイレットペーパー");
    x.p1 = soap.id; x.p2 = paper.id; x.price = soap.prices[0].id; x.store = st.stores[0].id;
    x.item = st.items.find((i) => i.productId === soap.id).id;
    const free = S.addProduct({ name: "リストに無い商品", categoryId: "c-food" }); x.pfree = free.id || free;
    x.entry = (S.addEntry({ date: day, type: "study", title: "読む", amount: 10, unit: "分" }) || {}).id || S.get().archive.entries.slice(-1)[0].id;
    x.person = S.social.add("people", { name: "見本 太郎" }).id;
    S.saveNow();
    return { x, json: S.exportJSON() };
  });
  const text = typeof seed.json === "string" ? seed.json : JSON.stringify(seed.json);

  const results = {};
  for (const mode of ["iphone", "ipad", "ipad-room"]) {
    const c = await browser.newContext({ serviceWorkers: "block", viewport: mode === "iphone" ? { width: 390, height: 844 } : { width: 834, height: 1194 }, hasTouch: true, isMobile: true });
    await c.addInitScript(() => { ["kn-export-nudge", "kn-moment-seen"].forEach((k) => localStorage.setItem(k, "9999-12-31")); localStorage.setItem("kn-tour", "social"); });
    await c.route(/dropboxapi\.com/, async (route) => {
      const u = new globalThis.URL(route.request().url());
      if (/get_metadata/.test(u.pathname)) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ rev: "r1", server_modified: new Date().toISOString() }) });
      if (/download/.test(u.pathname)) return route.fulfill({ status: 200, body: text });
      if (/list_folder/.test(u.pathname)) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ entries: [], cursor: "c", has_more: false }) });
      if (/upload/.test(u.pathname)) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ rev: "x" }) });
      return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error_summary: "path/not_found/" }) });
    });
    const p = await c.newPage();
    await p.goto(URL);
    await p.waitForFunction(() => window.KN && KN.store && KN.app);
    await p.evaluate((rep) => {
      localStorage.setItem("kaimono-note-dropbox", JSON.stringify({ appKey: "k", refresh: "r", access: "a", expires: Date.now() + 864e5, sender: false }));
      if (rep) localStorage.setItem("kn-replica", JSON.stringify({ on: true }));
    }, mode !== "iphone");
    await p.goto(URL + "?2");
    await p.waitForFunction(() => window.KN && KN.store && KN.app);
    await p.waitForTimeout(500);
    if (mode === "iphone") await p.evaluate(async (t) => { await KN.store.importBackup(t); }, text);
    else await p.waitForFunction((id) => !!KN.store.getTodo(id), seed.x.t1, { timeout: 15000 });
    results[mode] = [];
    for (const [seat, name, fn] of OPS) {
      const r = await p.evaluate(async ([src, x, mode, t]) => {
        const S = KN.store, f = eval("(" + src + ")");
        /* 毎回、同じ写しから始める */
        localStorage.removeItem("kn-desk-held");
        if (mode === "iphone") await S.importBackup(t);
        else S.showReplica(t, null);
        let taken = null;
        const I = KN.deskInbox, edit0 = I.edit, put0 = I.put;
        if (mode !== "iphone") {
          I.edit = (b, a) => (taken = edit0(b, a));
          I.put = (...a) => { const r = put0(...a); if (r) taken = true; return r; };
          if (mode === "ipad-room") { KN.sync.writes = (n) => n === "items" || n === "todos"; KN.sync.write = () => {}; }
        }
        const data = () => JSON.stringify({ ...S.get(), settings: undefined, inboxSeen: undefined });
        const was = data();
        let threw = "";
        try { f(S, x); } catch (e) { threw = String(e && e.message || e); }
        const now = data();
        I.edit = edit0; I.put = put0;
        return { changed: was !== now, taken, threw };
      }, [fn.toString(), seed.x, mode, text]);
      results[mode].push({ seat, name, ok: mode === "iphone" ? r.changed : r.taken === true, threw: r.threw, changed: r.changed });
    }
    await c.close();
  }
  const seats = [...new Set(OPS.map((o) => o[0]))];
  console.log("席／操作 | iPhone | iPad(今) | iPad(部屋・全部入れたとき)");
  results.iphone.forEach((r, i) => {
    const m = (k) => (results[k][i].threw ? "落 " + results[k][i].threw.slice(0, 60) : results[k][i].ok ? "○" : "×");
    console.log(`${r.seat}／${r.name} | ${m("iphone")} | ${m("ipad")} | ${m("ipad-room")}`);
  });
  for (const s of seats.concat("合計")) {
    const f = (k) => { const l = results[k].filter((r) => s === "合計" || r.seat === s); return `${l.filter((r) => r.ok).length}/${l.length}`; };
    console.log(`== ${s}: iPhone ${f("iphone")}  iPad今 ${f("ipad")}  iPad部屋 ${f("ipad-room")}`);
  }
  console.log("page errors:", errors.length, errors.slice(0, 3));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
