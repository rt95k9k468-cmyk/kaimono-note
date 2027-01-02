/* 3台を対等に（docs/sync.md「対等にする」・js/sync.js の「対等の道」）。

   iPhone・iPad・Surface の三つの窓を、偽の部屋（本物の sync/room.mjs を node:sqlite の上で。知らせの WebSocket も）でつなぐ。外へは出ない。
   - 既定は切る：つないだだけでは今までどおり。iPhone が入れていなければ、ほかの端末は始められない（記録にも控えにも触れない）
   - 始める：前からの記録は控え「同期を始める前」へ残し、部屋の中身で始める。設定はこの端末のまま。空の端末は空を送らない
   - 全操作：iPad・Surface で記録を変える操作を一つずつ。三台とも同じ中身・同じ並び。一件足して送るのは一件
   - 知らせ：両方開いていれば、つつかなくても2秒以内
   - 電波なしで三台が同時に書く：一つも消えない。同じ品・同じ名の品物・同じ回の済みは一つに寄り、両方なくなることはない
   - 送る途中で切れる・読み直し・作り直した部屋・巻き戻った部屋・消しすぎ（受ける側でも止める）・版の新しい端末の知らない棚・
     記録の一本だけが落ちて古い控えから戻した日
   - 照らす：三台ともずれ 0
   - 替える（対2）：写しの iPad を設定の「この端末でも編集」で。受け箱の残り・iPhone の控えとの違い・部屋に届かないなら始めず写しのまま、
     件数と控えの名を言って訊く、やめれば何も変わらない、日記を移動した iPhone の記録が iPad の枠（Safari の 5MB）に入らなければ iPad でも移して書く、中継所と控えの送りは iPhone だけ、一押しで閲覧専用へ、写しをやめただけの端末は送らない
   引数で絞れる：node tests/sync-peers.js 替える 操作 同時 切れる 作り直し（既定は全部） */
const path = require("path");
const { pathToFileURL } = require("url");
const { open, checker, fakeDropbox, ROOT } = require("./lib");

const HOST = "https://kurashi-sync.test.workers.dev";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const only = process.argv.slice(2);
/* 組：替える・操作・同時・切れる・書く・設定・作り直し（名前を並べると、その組だけ）。 */
const part = (name) => !only.length || only.includes(name);

/* 記録を変える操作：[席, 名前, 頁の中で走る関数(store, 下ごしらえの id)]。t1 は毎回ちがう単発、tr は毎回ちがうくり返し。 */
const OPS = [
  ["やること", "追加", (S, x) => S.addTodo({ title: "新しい用事", due: x.day })],
  ["やること", "追加（時刻まで）", (S, x) => S.addTodo({ title: "新しい用事", due: x.day, time: "10:00" })],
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
  ["やること", "並べ替える", (S, x) => { const l = S.sortedTodos().filter((t) => !t.done && t.due === x.day && !t.time).map((t) => t.id); S.reorderTodos([l[3], l[0], l[1], l[2], ...l.slice(4)]); }],
  ["やること", "削除（単発）", (S, x) => S.removeTodo(x.t1)],
  ["やること", "削除（くり返し）", (S, x) => S.removeTodo(x.tr)],
  ["やること", "アーカイブ", (S, x) => S.archiveTodo(x.t1, true)],
  ["やること", "済ませた時刻を直す", (S, x) => S.setDoneTime(x.td, 9, 30)],
  ["買うもの", "追加（前からある商品）", (S, x) => S.addItem(x.pfree)],
  ["買うもの", "追加（新しい商品を売り場つきで）", (S) => S.addItem(S.addProduct({ name: "新しい商品", categoryId: "c-food" }).id)],
  ["買うもの", "買った印", (S, x) => S.update((s) => { const i = s.items.find((y) => y.id === x.item); i.checked = true; i.checkedAt = new Date().toISOString(); })],
  ["買うもの", "数を変える", (S, x) => S.update((s) => { s.items.find((y) => y.id === x.item).qty = 3; })],
  ["買うもの", "メモを書く", (S, x) => S.update((s) => { s.items.find((y) => y.id === x.item).memo = "詰め替え"; })],
  ["買うもの", "リストから外す", (S, x) => S.update((s) => { s.items = s.items.filter((y) => y.id !== x.item); })],
  ["買うもの", "リストの行を動かす", (S) => S.update((s) => { const at = s.items.map((i, n) => (i.checked ? -1 : n)).filter((n) => n >= 0), [a, b] = [at[0], at[at.length - 1]]; [s.items[a], s.items[b]] = [s.items[b], s.items[a]]; })],
  ["買うもの", "売り場の中で並べ替える", (S, x) => S.reorderProducts([x.p2, x.p1])],
  ["買うもの", "商品の名前を直す", (S, x) => S.update((s) => { s.products.find((y) => y.id === x.p1).name = "直した名"; })],
  ["買うもの", "商品の量を直す", (S, x) => S.update((s) => { s.products.find((y) => y.id === x.p1).amount = 700; })],
  ["買うもの", "商品を消す", (S, x) => S.update((s) => { s.items = s.items.filter((i) => i.productId !== x.pgone); s.products = s.products.filter((p) => p.id !== x.pgone); })],
  ["価格", "値段を記録する", (S, x) => S.addPrice(x.p1, { storeId: x.store, price: 199, date: x.day })],
  ["価格", "値段の日付を直す", (S, x) => S.setPriceDate(x.p1, x.price, x.prev)],
  ["価格", "値段を消す", (S, x) => S.update((s) => { const p = s.products.find((y) => y.id === x.p1); p.prices = p.prices.slice(1); })],
  ["価格", "店を足す", (S) => S.addStore("新しい店")],
  ["日記・記録", "日記を書く", (S, x) => S.setDayLog(x.day, { memo: `${S.dayLog(x.day).memo}\n\n今日のこと` })],
  ["日記・記録", "積み上げを足す", (S, x) => S.addEntry({ date: x.day, type: "study", title: "語学", amount: 30, unit: "分" })],
  ["日記・記録", "積み上げの日を前の年へ", (S, x) => S.update((s) => { s.archive.entries.find((e) => e.id === x.entry2).date = "2024-12-31"; })],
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
  ["人と行事", "人を足す", (S) => S.social.add("people", { displayName: "見本 花子" })],
  ["人と行事", "人を直す", (S, x) => S.social.update("people", x.person, { memo: "直した" })],
  ["人と行事", "人を消す・戻す", (S, x) => { S.social.remove("people", x.person); S.social.restore("people", x.person); }],
  ["人と行事", "家を足す", (S) => S.social.add("households", { name: "見本家" })],
  ["人と行事", "贈り物を記録する", (S) => S.social.add("gifts", { item: "お菓子" })],
  ["人と行事", "予定・行事を足す", (S, x) => S.social.add("events", { title: "帰省", date: x.next })],
  ["人と行事", "行事を次の年へ動かす", (S, x) => S.social.update("events", x.event, { date: "2031-01-02" })],
  ["人と行事", "会った記録を足す", (S, x) => S.social.add("interactions", { date: x.day, summary: "会った" })],
  ["人と行事", "リストに足す", (S) => S.social.add("lists", { text: "行きたい所" })],
];

(async () => {
  const t = checker("3台を対等に");
  const { DatabaseSync } = require("node:sqlite");
  const { Room } = await import(pathToFileURL(path.join(ROOT, "sync", "room.mjs")).href);
  const devs = [], files = new Map(), uploads = [], errs = [];
  files.revs = new Map();
  let db, core;
  /* 部屋。知らせは、つないでいる端末の WebSocket へ（worker.mjs と同じく、書いた端末にも届く）。 */
  const build = () => {
    db = new DatabaseSync(":memory:");
    const mine = db;
    core = new Room({
      sql: (q, ...b) => mine.prepare(q).all(...b).map((r) => ({ ...r })),
      tx: (fn) => { mine.exec("BEGIN"); try { const r = fn(); mine.exec("COMMIT"); return r; } catch (e) { mine.exec("ROLLBACK"); throw e; } },
      io: { list: () => devs.filter((d) => d.sock && !d.off && d.sock !== d.dead).map((d) => d.sock) },
    });
  };
  build();
  const rows = (q, ...b) => db.prepare(q).all(...b).map((r) => ({ ...r }));
  const head = () => Number(rows("SELECT v FROM meta WHERE k = 'head'")[0].v);

  const mk = async (name, viewport, main) => {
    const d = { name, off: false, sock: null, socks: 0, cut: false, log: [], main };
    const o = await open({
      viewport,
      before: async (ctx) => {
        await fakeDropbox(ctx, files, uploads);
        await ctx.route(`${HOST}/**`, async (route) => {
          const req = route.request(), u = new URL(req.url());
          if (d.off) return route.abort("internetdisconnected");
          const headers = { ...req.headers() };
          delete headers["content-length"]; delete headers.host;
          const body = ["GET", "HEAD", "OPTIONS"].includes(req.method()) ? undefined : req.postData();
          if (req.method() !== "OPTIONS") d.log.push({ m: req.method(), p: u.pathname, since: u.searchParams.get("since"), n: u.pathname === "/push" ? JSON.parse(body).changes.length : 0 });
          await sleep(15);   // 往復ぶんの遅れ
          const res = await core.handle(new Request(req.url(), { method: req.method(), headers, body })), text = await res.text();
          if (d.cut && u.pathname === "/push") { d.cut = false; return route.abort("connectionreset"); }   // 部屋は受け取ったが、返事が届かない
          return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: text }).catch(() => {});
        });
        await ctx.routeWebSocket(/\/ws$/, (ws) => {
          if (d.off) { ws.close(); return; }
          d.sock = ws; d.socks++;
          ws.onMessage((m) => { if (m === "ping" && ws !== d.dead) ws.send("pong"); });
          ws.onClose(() => { if (d.sock === ws) d.sock = null; });
        });
        await ctx.addInitScript((m) => {
          if (sessionStorage.getItem("__seeded")) return;
          sessionStorage.setItem("__seeded", "1");
          localStorage.setItem("kaimono-note-dropbox", JSON.stringify({ appKey: "k", refresh: "r", access: "a", expires: Date.now() + 864e5, sender: m }));
        }, main);
      },
    });
    Object.assign(d, { page: o.page, browser: o.browser });
    o.page.on("pageerror", (e) => errs.push(`${name}: ${e.message}`));
    d.run = (fn, arg) => o.page.evaluate(fn, arg);
    await o.page.waitForFunction(() => KN.sync && KN.sync.status().phase === "on");
    devs.push(d);
    return d;
  };
  const st = (d) => d.run(() => KN.sync.status());
  const now = (d) => d.run(async () => { KN.store.saveNow(); await KN.sync.now(); });
  const drop = (d) => { d.off = true; if (d.sock) { d.sock.close(); d.sock = null; } };
  const wake = async (d) => { d.off = false; await d.run(() => window.dispatchEvent(new Event("online"))); };

  /* 三台の中身と、見える並び（やること・売り場・店・日の一覧）。 */
  const dig = (d) => d.run(() => {
    const c = (v) => (v === null || typeof v !== "object" ? JSON.stringify(v === undefined ? null : v) : Array.isArray(v) ? "[" + v.map(c).join(",") + "]"
      : "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + c(v[k])).join(",") + "}");
    const S = KN.store, s = S.get(), o = {};
    KN.sync.shelvesOf(s).forEach((m, shelf) => { o[shelf] = [...m].map(([k, v]) => k + "=" + c(v)).sort().join("\n"); });
    o["並び"] = JSON.stringify([S.sortedTodos().map((x) => x.id), S.sortedCategories().map((x) => x.id), S.sortedStores().map((x) => x.id),
      S.sortedCategories().map((g) => S.sortProductsInCategory(s.products.filter((p) => p.categoryId === g.id)).map((p) => p.id)), s.items.filter((x) => !x.checked).map((x) => x.id),
      S.dayLog("2025-12-30") && S.dayLog("2025-12-30").memo]);
    o["送り待ち"] = String(KN.sync.status().out);
    return o;
  });
  const settle = async (ms = 8000, list = devs) => {
    const t0 = Date.now();
    let left;
    do {
      const all = await Promise.all(list.map(dig));
      left = [...new Set(all.flatMap((o) => Object.keys(o)))].filter((k) => all.some((o) => o[k] !== all[0][k]) || (k === "送り待ち" && all[0][k] !== "0"));
      if (!left.length) return { ms: Date.now() - t0, left };
      await sleep(25);
    } while (Date.now() - t0 < ms);
    return { ms: -1, left };
  };

  /* ---- 三方（欄の中まで。頁の外と同じ関数） ---- */
  const A = await mk("iPhone", { width: 390, height: 844 }, true);
  const m3 = await A.run(() => {
    const m = (b, x, y, sh) => KN.sync.merge3(b, x, y, sh, true), j = JSON.stringify, T = "\u2060", p = (hm, s) => `${hm}${T}\n${s}`;
    const day = (memo, more) => ({ date: "2026-12-31", memo, ...more }), D = (b, x, y) => m(b && day(b), day(x), day(y), "archive.days").memo;
    const pr = (...ids) => ({ id: "p", prices: ids.map((i) => ({ id: i, price: 1 })) }), ids = (o) => o.prices.map((x) => x.id).join();
    return {
      "開いただけの空の行は、書いた日記に勝たない": m(null, day("今日のこと"), day(""), "archive.days").memo === "今日のこと",
      "日記：別の一件は時刻の順に両方": D(p("08:00", "朝"), `${p("08:00", "朝")}\n\n${p("12:00", "昼")}`, `${p("08:00", "朝")}\n\n${p("10:00", "十時")}`) === [p("08:00", "朝"), p("10:00", "十時"), p("12:00", "昼")].join("\n\n"),
      "日記：同じ一件を両方で直せば両方残る": D(p("08:00", "朝"), p("08:00", "朝の一"), p("08:00", "朝の二")) === [p("08:00", "朝の二"), p("08:00", "朝の一")].join("\n\n"),
      "日記：消すと直すは直す": D(p("08:00", "朝"), "", p("08:00", "朝を直した")) === p("08:00", "朝を直した"),
      "日記：地の文は行ごと": D("一\n二\n三", "一を直す\n二\n三", "一\n二\n三を直す") === "一を直す\n二\n三を直す",
      "日記：元を知らなくても同じ行は二つにならない": D(null, "一\n二\n三", "一\n三\n四") === "一\n二\n三\n四",
      "二度合わせても増えない": D("一", "一\n部屋\n自分", "一\n部屋") === "一\n部屋\n自分",
      "起きた時刻は手で打ったほう": j(m(day("", { wake: null, wakeSource: "manual" }), day("", { wake: "06:40", wakeSource: "manual" }), day("", { wake: "07:10", wakeSource: "health" }), "archive.days")).includes('"wake":"06:40","wakeSource":"manual"')
        || j(m(day("", { wake: null, wakeSource: "manual" }), day("", { wake: "06:40", wakeSource: "manual" }), day("", { wake: "07:10", wakeSource: "health" }), "archive.days")).includes('"wake":"06:40"'),
      "値段は一件ずつ（足す・消す）": ids(m(pr("a", "b"), pr("a", "b", "x"), pr("b", "y"), "products")) === "b,y,x",
      "手順の印は日と手順ごと": j(m({ id: "t", subState: {} }, { id: "t", subState: { d1: { a: "done" } } }, { id: "t", subState: { d1: { b: "done" } } }, "todos").subState) === '{"d1":{"b":"done","a":"done"}}',
      "札は足した分と外した分": j(m({ id: "e", tags: ["a", "b"] }, { id: "e", tags: ["b", "x"] }, { id: "e", tags: ["a", "b", "y"] }, "archive.entries").tags) === '["b","y","x"]',
      "曜日は一組の値（混ぜない）": j(m({ id: "t", repeatDays: [1] }, { id: "t", repeatDays: [1, 3] }, { id: "t", repeatDays: [2] }, "todos").repeatDays) === "[2]",
      "人を消すと直すは直す・統合で隠した人は除く": m({ id: "h", memo: "", deletedAt: null }, { id: "h", memo: "", deletedAt: "z" }, { id: "h", memo: "直した", deletedAt: null }, "social.people").deletedAt === null
        && m({ id: "h", memo: "", deletedAt: null }, { id: "h", memo: "", deletedAt: "z", mergedInto: "g" }, { id: "h", memo: "直した", deletedAt: null }, "social.people").deletedAt === "z"
        && m({ id: "h", memo: "", deletedAt: null, updatedAt: "1" }, { id: "h", memo: "", deletedAt: "z", updatedAt: "2" }, { id: "h", memo: "", deletedAt: null, updatedAt: "1" }, "social.people").deletedAt === "z",
    };
  });
  Object.keys(m3).forEach((k) => t.check(`三方（欄の中）：${k}`, m3[k]));

  /* ---- iPhone：記録を作って、今までの道で部屋へ ---- */
  const x = await A.run(() => {
    const S = KN.store, U = KN.util, day = U.todayKey(), o = { day, next: U.shiftDay(day, 1), prev: U.shiftDay(day, -1), many: [], rep: [] };
    S.loadSample();
    for (let i = 0; i < 110; i++) o.many.push(S.addTodo({ title: "用事" + i, due: day }).id);
    for (let i = 0; i < 6; i++) o.rep.push(S.addTodo({ title: "くり返し" + i, due: day, repeat: "weekly" }).id);
    o.ts = S.addTodo({ title: "手順のある用事", due: day }).id;
    S.setSubs(o.ts, [{ id: "sub1", title: "一つめ" }, { id: "sub2", title: "二つめ" }]);
    o.sub = "sub1";
    o.tw = S.addTodo({ title: "二台で済ませる用事", due: day, repeat: "daily" }).id;
    o.tr2 = S.addTodo({ title: "手順のある毎日", due: day, repeat: "daily" }).id;
    S.setSubs(o.tr2, [{ id: "sub1", title: "一つめ" }, { id: "sub2", title: "二つめ" }]);
    o.td = S.addTodo({ title: "済んだ用事", due: day }).id; S.toggleTodo(o.td);
    const s = S.get(), of = (n) => s.products.find((p) => p.name === n), soap = of("食器用洗剤");
    Object.assign(o, { p1: soap.id, p2: of("トイレットペーパー").id, pgone: of("お茶").id, price: soap.prices[0].id, store: s.stores[0].id, item: s.items.find((i) => i.productId === soap.id).id, milk: of("牛乳").id });
    o.pfree = S.addProduct({ name: "リストに無い商品", categoryId: "c-food" }).id;
    o.pfree2 = S.addProduct({ name: "リストに無い商品2", categoryId: "c-food" }).id;
    o.entry = S.addEntry({ date: day, type: "study", title: "読む", amount: 10, unit: "分" }).id;
    o.entry2 = S.addEntry({ date: day, type: "study", title: "年をまたぐ", amount: 10, unit: "分" }).id;
    o.person = S.social.add("people", { displayName: "見本 太郎" }).id;
    o.event = S.social.add("events", { title: "動かす行事", date: "2030-12-31" }).id;
    o.event2 = S.social.add("events", { title: "片方が動かし片方が直す行事", date: "2030-12-31" }).id;
    o.event3 = S.social.add("events", { title: "両方が動かす行事", date: "2030-12-31" }).id;
    S.setDayLog(day, { memo: "朝のこと" });
    S.update((st2) => { st2.archive.days.push({ date: "2025-12-30", memo: "同じ日の一つめ" }, { date: "2025-12-30", memo: "同じ日の二つめ" }); });
    S.saveNow();
    return o;
  });
  await A.page.reload();   // 欄の既定を埋めた形で
  await A.page.waitForFunction(() => window.KN && KN.sync && KN.sync.status().phase === "on");
  core.setup = await A.run(() => KN.sync.setupCode());
  await A.run(async (h) => { await KN.sync.join(h, await KN.sync.setupCode()); }, HOST);
  await A.page.waitForFunction(() => KN.sync.status().lock);
  await now(A);
  await A.run(() => KN.sync.go());
  await now(A);
  const s0 = await st(A);
  t.check("既定は切る：つないで送っても今までの道（知らせも受けない）", s0.firstDone && s0.out === 0 && !s0.peer && A.socks === 0, JSON.stringify([s0.out, s0.peer, A.socks]));

  /* ---- 始める ---- */
  const B = await mk("iPad", { width: 834, height: 1194 }, false), C = await mk("Surface", { width: 1368, height: 912 }, false);
  await B.run(() => {
    const S = KN.store;
    S.addTodo({ title: "iPad の前からの用事", due: KN.util.todayKey() });
    S.setDayLog("2024-05-05", { memo: "iPad の前からの日記" });
    S.update((s) => { s.settings.textSize = "xl"; });
    S.saveNow();
  });
  const pair = async (d) => { const code = await A.run(() => KN.sync.pair()); await d.run(([h, c]) => KN.sync.join(h, c), [HOST, code]); };
  await pair(B);
  const h0 = head(), was = await B.run(() => localStorage.getItem("kaimono-note-v2"));
  const no = await B.run(() => KN.sync.seed().then(() => "始まった", (e) => e.message));
  t.check("iPhone が入れていなければ始められない（記録・控え・部屋に触れない）", /先に iPhone で/.test(no) && head() === h0 && was === await B.run(() => localStorage.getItem("kaimono-note-v2"))
    && !await B.run(() => KN.backup.list().some((b) => b.reason === "同期を始める前")) && !(await st(B)).peer, no);
  await A.run(() => KN.sync.setPeer(true));
  await now(A);
  const h1 = head();
  const full = await B.run(async () => {
    const S = KN.store, keep = S.saveNow;
    let n = 0;
    S.saveNow = () => (n++ < 4 ? false : keep());   // 部屋の中身は、日記・過去のやること・からだを移した形でも入りきらない
    const say = await KN.sync.seed().then(() => "始まった", (e) => e.message);
    S.saveNow = keep;
    return [say, S.get().todos.some((q) => q.title === "iPad の前からの用事"), S.dayLog("2024-05-05").memo, KN.sync.status().peer];
  });
  t.check("端末に入りきらなければ、前からの記録へ戻して始めない", /保存領域/.test(full[0]) && full[1] && full[2] === "iPad の前からの日記" && !full[3], JSON.stringify(full));
  const got = await B.run(() => KN.sync.seed().then((r) => r.n, (e) => e.message));
  await pair(C);
  await C.run(() => { KN.store.importBackup = () => Promise.reject(new Error("ここで落ちた")); return KN.sync.seed().catch(() => {}); });
  await C.page.reload();
  const got2 = await C.page.waitForFunction(() => window.KN && KN.sync && KN.sync.status().peer, null, { timeout: 8000 }).then(() => true, () => false);
  await now(B); await now(C);
  const z0 = await settle();
  const live = await A.run(() => [...KN.sync.shelvesOf(KN.store.get()).values()].reduce((n, m) => n + m.size, 0));
  t.check("始めると部屋の中身になる（件数・中身・並びが iPhone と同じ）", !z0.left.length && got === live, JSON.stringify([z0.left, got, live]));
  t.check("始める途中で落ちても、開き直せば続きから（空の端末）", got2);
  t.check("始めただけでは部屋へ何も送らない（空の端末・前からの記録）", head() === h1, `${h1} → ${head()}`);
  const kept = await B.run(async () => {
    const h = KN.backup.list().find((b) => b.reason === "同期を始める前");
    return { h: !!h, text: h ? await KN.backup.text(h.at) : "", size: KN.store.get().settings.textSize, now: JSON.stringify(KN.store.get()) };
  });
  t.check("iPad の前からの記録は控えに残る（いまの記録には無い）・設定はこの端末のまま", kept.h && /iPad の前からの用事/.test(kept.text) && /iPad の前からの日記/.test(kept.text)
    && !/iPad の前から/.test(kept.now) && kept.size === "xl", JSON.stringify([kept.h, kept.size]));
  const pin = await B.run(() => {
    const D = 864e5, n = Date.now(), at = (d) => new Date(n - d * D).toISOString();
    const l = [{ at: at(500), reason: "同期を始める前", size: 10 }].concat(Array.from({ length: 420 }, (_, i) => ({ at: at(420 - i), reason: "自動", size: 10 })));
    const full = l.map((h) => ({ ...h, size: 1000 }));
    return [KN.backup.prune(l, 1e9, (h) => h.size)[0].reason, KN.backup.prune(full, 3000, (h) => h.size)[0].reason];
  });
  t.check("その控えは、1年を過ぎても・容量で間引いても残る", pin.every((r) => r === "同期を始める前"), pin.join());
  t.check("知らせはどの端末でも受ける", devs.every((d) => d.sock), devs.map((d) => d.socks).join());

  /* ---- 写しの iPad を替える（対2） ---- */
  if (part("替える")) {
    const D = await mk("写しの iPad", { width: 834, height: 1194 }, false);
    devs.pop();   // 三台の突き合わせには数えない（写しに戻したり電波を切ったりする）。知らせは要るので下で足す
    const three = devs.slice(), LIVE = "kaimono-note-v2", relay = [];
    await D.page.context().route("https://relay.test.example/**", (r) => { relay.push(r.request().url()); return r.abort(); });
    devs.push(D);
    /* 記録の枠（Safari の localStorage はサイトごとに約5MB）を小さく真似る。大きさは sessionStorage の __cap（字数。無ければ素のまま）。 */
    await D.page.context().addInitScript(() => {
      const put0 = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        const cap = this === window.localStorage ? Number(sessionStorage.getItem("__cap")) : 0;
        if (cap) {
          let n = String(k).length + String(v).length;
          for (let i = 0; i < this.length; i++) { const q = this.key(i); if (q !== String(k)) n += q.length + (this.getItem(q) || "").length; }
          if (n > cap) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
        }
        return put0.call(this, k, v);
      };
    });
    const cap = (n) => D.run((v) => sessionStorage.setItem("__cap", String(v)), n);
    const outOf = () => D.run(() => new Promise((ok) => { const q = indexedDB.open("kaimono-note"); q.onsuccess = () => { const g = q.result.transaction("meta").objectStore("meta").get("diaryOut"); g.onsuccess = () => { q.result.close(); ok(!!g.result); }; }; }));
    /* iPhone は「日記を移動」を済ませてある：枠には軽い形、記憶には全部。 */
    const BIG = 60, LONG = 10000;
    await A.run(async ([n, len]) => {
      const S = KN.store, U = KN.util;
      for (let i = 0; i < n; i++) S.setDayLog(U.shiftDay("2023-01-01", i), { memo: `長い日記${i} ` + "あ".repeat(len) });
      const at = "2023-02-01T03:00:00.000Z";
      S.update((s) => { for (let i = 0; i < 200; i++) s.todos.push({ ...S.buildTodo({ title: `昔の用事${i}`, due: "2023-02-01" }), id: `t-old${i}`, createdAt: "2023-02-01", order: 5000 + i, done: true, doneAt: new Date(Date.parse(at) + i * 60000).toISOString(), memo: "い".repeat(700) }); });
      S.saveNow();
      if (!(await KN.diaryIdb.prepare()) || !(await KN.diaryIdb.markOut(null))) throw new Error("移せない");
    }, [BIG, LONG]);
    await A.page.reload();
    await A.page.waitForFunction(() => window.KN && KN.sync && KN.sync.status().lock && KN.diaryIdb.body() === "ok");
    const small = await A.run((k) => localStorage.getItem(k).length, LIVE);
    const ready = () => D.page.waitForFunction(() => window.KN && KN.sync && KN.sync.status().phase === "on" && KN.app && KN.app.activeScreen, null, { timeout: 15000 });
    const own = () => D.run((k) => localStorage.getItem(k), LIVE);
    const text = () => D.run(() => { const l = [...document.querySelectorAll("#screen-settings .set-layer")].filter((e) => e.getClientRects().length); return l.length ? l[l.length - 1].textContent : ""; });
    const paper = async () => {
      await D.run(async () => { KN.app.showScreen("settings"); await new Promise((r) => setTimeout(r, 500)); KN.settingsParts.go("sync"); await new Promise((r) => setTimeout(r, 500)); });
      return text();
    };
    const press = (name) => D.page.locator("#screen-settings button.is-sw", { hasText: name }).last().click();
    const dialog = async () => { await D.page.waitForSelector(".js-ok", { timeout: 15000 }); await sleep(300); return D.run(() => [...document.querySelectorAll(".sheet")].pop().textContent); };
    const put = () => A.run(async () => { KN.store.saveNow(); await KN.sync.now(); await KN.dropbox.sync(); });
    const row = (v) => D.run((n) => { const b = [...document.querySelectorAll("#screen-settings button.is-sw")].filter((q) => q.textContent.includes(n)).pop(); return b ? b.getAttribute("aria-checked") || b.getAttribute("aria-pressed") : null; }, v);

    await D.run(() => {
      const S = KN.store;
      S.addTodo({ title: "写しの前からの用事", due: KN.util.todayKey() });
      S.setDayLog("2024-06-06", { memo: "写しの前からの日記" });
      S.update((s) => { s.settings.textSize = "xl"; s.settings.todoNotify = true; s.settings.glance = true; });
      KN.healthRelay.setUrl("https://relay.test.example/h/abcdefgh");
      S.saveNow();
    });
    await put();
    await D.run(() => { KN.replica.enable(); });
    await D.page.waitForFunction(() => window.KN && KN.replica && KN.replica.on() && KN.store.get().todos.length > 50, null, { timeout: 15000 });
    await ready();
    await pair(D);
    await D.run(() => KN.store.update((s) => { s.settings.textSize = "l"; }));
    const raw = await own(), h2 = head();
    relay.length = 0;

    /* 受け箱に残りがある */
    const held = await D.run(() => { KN.deskInbox.put("todo", { todo: { id: "t-held1", title: "写しで足した用事", due: null, time: null } }); return KN.deskInbox.waiting(); });
    const r1 = await D.run(() => KN.replica.ready().then(() => "", (e) => e.message));
    t.check("替える：iPhone に取り込まれていない変更があれば始めない", held > 0 && /取り込まれていません/.test(r1) && await own() === raw, JSON.stringify([held, r1]));
    const asks = await D.run(() => JSON.parse(localStorage.getItem("kn-desk-held")).map((h) => h.o));
    await A.run((l) => KN.store.update((s) => { s.inboxSeen = s.inboxSeen || {}; l.forEach((o) => { KN.deskInbox.applyTo(s, o, () => true); s.inboxSeen[o.id] = Date.now(); }); }), asks);
    await put();
    /* iPhone の控えがまだ古い */
    await A.run(() => { KN.store.addTodo({ title: "控えにまだ無い用事", due: KN.util.todayKey() }); KN.store.saveNow(); });
    await A.run(() => KN.sync.now());
    const r2 = await D.run(() => KN.replica.ready().then(() => null, (e) => [e.message, e.far]));
    t.check("替える：件数か中身が iPhone の控えと違えば始めない（どの記録が何件か）", !!r2 && /一致していません/.test(r2[0]) && r2[1].todos === 1 && Object.keys(r2[1]).length === 1, JSON.stringify(r2));
    /* 設定から：まだ始められない → もう一度 → 件数と控えの名 → やめる */
    const page0 = await paper();
    await press("この端末でも編集");
    const no1 = await dialog();
    await put();
    await D.page.locator(".js-ok").last().click();
    await D.page.waitForFunction(() => /入れ替えますか/.test(([...document.querySelectorAll(".sheet")].pop() || {}).textContent || ""), null, { timeout: 15000 }).catch(() => {});
    await sleep(300);
    const yes1 = await dialog(), many = await A.run(() => KN.store.countsOf(KN.store.get()));
    if (process.env.KN_SHOT) await D.page.screenshot({ path: `${process.env.KN_SHOT}/move.png` });
    t.check("設定：違えばわけを言い、合えば iPhone とこの端末の件数・控えの名を言って訊く", /この端末でも編集/.test(page0) && /やること1件/.test(no1)
      && yes1.includes(`やること${many.todos}件`) && yes1.includes(`日記${many.days}日`) && /日記1日・やること1件/.test(yes1) && /「同期を始める前」/.test(yes1), JSON.stringify([no1, yes1]));
    await D.page.locator(".js-cancel").last().click();
    await sleep(500);
    t.check("やめれば何も変わらない（写しのまま・前からの記録・部屋）", await own() === raw && await D.run(() => KN.replica.on()) && !await D.run(() => localStorage.getItem("kn-move") || localStorage.getItem("kn-guest")), "");

    /* 読み直したあと部屋に届かない：写しへ戻る */
    D.off = true; if (D.sock) D.sock.close();
    await D.run(() => { KN.replica.moveIn(); });
    await D.page.waitForFunction(() => window.KN && KN.replica && KN.replica.on() && !localStorage.getItem("kn-move") && KN.store.get().todos.length > 50, null, { timeout: 30000 }).catch(() => {});
    const f = await D.run(() => [KN.replica.on(), KN.replica.guest(), localStorage.getItem("kn-guest"), document.querySelector(".move-cover") ? 1 : 0, KN.store.get().settings.textSize]);
    t.check("替える途中で部屋に届かなければ、記録に触れずに写しへ戻る", f[0] && !f[1] && !f[2] && !f[3] && f[4] === "l" && await own() === raw, JSON.stringify(f));
    await ready();
    D.off = false;

    /* 枠に、移した形でも入らない：前からの記録へ戻し、写しのまま。わけは「端末の空き容量」と言わない */
    await cap(15000);
    await D.run(() => { KN.replica.moveIn(); });
    await D.page.waitForFunction(() => window.KN && KN.replica && KN.replica.on() && !localStorage.getItem("kn-move") && KN.store.get().todos.length > 50 && !sessionStorage.getItem("kn-move-why"), null, { timeout: 30000 }).catch(() => {});
    const why = await D.page.waitForFunction(() => { const q = document.querySelector("#toast-root .toast-msg"); return q && q.textContent; }, null, { timeout: 4000 }).then((h) => h.jsonValue(), () => "");
    const lean = (v) => JSON.stringify({ ...JSON.parse(v), lsSeq: 0, settings: 0 });
    t.check("記録の枠に入りきらなければ、前からの記録に戻して写しのまま（端末の空き容量とは言わない）", /アプリの保存領域/.test(why) && await D.run(() => KN.replica.on()) && lean(await own()) === lean(raw) && !await outOf(), JSON.stringify([why, lean(await own()) === lean(raw), await outOf()]));
    await ready();

    /* 替える（全文でも、日記だけ移した形でも枠に入らず、過去のやることも移せば入る） */
    await cap(120000);
    const up0 = uploads.length, h3 = head();
    await paper(); await press("この端末でも編集"); await dialog();
    await D.page.locator(".js-ok").last().click();
    await D.page.waitForFunction(() => window.KN && KN.replica && !KN.replica.on(), null, { timeout: 15000 });
    const cover = await D.page.waitForFunction(() => !!document.querySelector(".move-cover"), null, { timeout: 5000 }).then(() => true, () => false);
    if (cover && process.env.KN_SHOT) await D.page.screenshot({ path: `${process.env.KN_SHOT}/cover.png` }).catch(() => {});
    const done = await D.page.waitForFunction(() => KN.sync && KN.sync.status().peer && !localStorage.getItem("kn-move") && !document.querySelector(".move-cover"), null, { timeout: 30000 }).then(() => true, () => false);
    await now(D);
    const z = await settle(12000, [A, D]);
    const g = await D.run(async () => {
      const h = KN.backup.list().filter((b) => b.reason === "同期を始める前").pop();
      return { text: h ? await KN.backup.text(h.at) : "", now: JSON.stringify(KN.store.get()), size: KN.store.get().settings.textSize, guest: KN.replica.guest(), db: KN.dropbox.status(), st: KN.sync.status(), stale: KN.backup.offDeviceStale(), bell: KN.bell.active() };
    });
    t.check("替えると iPhone と同じ中身・並び（覆いの下で）。部屋へは何も送らない", cover && done && !z.left.length && head() === h3 && !g.st.ask, JSON.stringify([cover, done, z.left, h3, head(), g.st.ask]));
    const fits = await D.run((k) => [localStorage.getItem(k).length, KN.diaryIdb.isOut(), KN.store.get().archive.days.filter((d) => /^長い日記/.test(d.memo)).length, KN.store.saveError(), KN.todoPast.isOut(), KN.store.get().todos.filter((q) => /^t-old/.test(q.id)).length], LIVE);
    t.check("全文では枠に入らない iPhone の記録も、日記の本文と過去のやることを大きな保存場所へ移した形で始まる", small > 120000 && small < 400000 && fits[0] < 120000 && fits[4] && fits[5] === 200 && fits[1] && fits[2] === BIG && !fits[3], JSON.stringify([small, fits]));
    t.check("前からの記録は控え「同期を始める前」に丸ごと残る・設定は写しで使っていたもの", /写しの前からの用事/.test(g.text) && /写しの前からの日記/.test(g.text) && !/写しの前から/.test(g.now) && g.size === "l", JSON.stringify([!!g.text, g.size]));
    await D.run(async () => { await KN.dropbox.sync(); await KN.healthRelay.pullNow(); await KN.bell.sync(); await KN.dropbox.glance(true); });
    const p2 = await paper(), set = await D.run(() => KN.settingsParts.dropboxRows().filter(Boolean).map((n) => n.textContent).join("／"));
    t.check("中継所・鳴らす・控えとウィジェットの送りは iPhone だけ（この端末に URL が残っていても）", g.guest && !relay.length && !g.db.main && !g.db.sender && !g.stale && !g.bell
      && !uploads.slice(up0).some((q) => /kurashi-latest|glance/.test(q)) && !/この端末から送信|今すぐ送信|ウィジェット/.test(set), JSON.stringify([g.guest, relay.length, uploads.slice(up0), set.slice(0, 80)]));
    t.check("設定：オンのまま見え、棚ごとの行や「最初のデータを送信」は出さない", await row("この端末でも編集") === "true" && !/サーバーから取り込む|サーバーに書き込む|最初のデータ/.test(p2), p2.slice(0, 120));
    /* 全部の操作が通る（題と時刻を一緒に・人と行事・足す）。両方開いていれば2秒 */
    await D.run((id) => { const S = KN.store; S.updateTodo(id, { title: "iPad で直した題", time: "11:30" }); S.social.add("people", { displayName: "見本 次郎" }); S.addTodo({ title: "iPad で足した用事", due: KN.util.todayKey() }); }, x.many[60]);
    const got3 = await A.page.waitForFunction((id) => { const q = KN.store.getTodo(id); return q && q.title === "iPad で直した題" && q.time === "11:30" && KN.store.get().todos.some((w) => w.title === "iPad で足した用事") && JSON.stringify(KN.store.get().social.people).includes("見本 次郎"); }, x.many[60], { timeout: 5000 }).then(() => true, () => false);
    t.check("写しでは通らなかった操作が iPhone へ届く", got3);

    /* 移した形のまま開き直しても、日記が両方向に届き、消したと読まれない */
    await D.page.reload(); await ready();
    await D.page.waitForFunction(() => KN.sync.status().lock, null, { timeout: 15000 });
    await D.run(() => KN.store.setDayLog("2023-01-05", { memo: "iPad で書き直した日記" }));
    await A.run(() => KN.store.setDayLog("2023-01-06", { memo: "iPhone で書き直した日記" }));
    await now(D); await now(A); await now(D);
    const z6 = await settle(12000, [A, D]), days = await Promise.all([A, D].map((d) => d.run(() => [KN.store.dayLog("2023-01-05").memo, KN.store.dayLog("2023-01-06").memo, KN.store.get().archive.days.filter((q) => /^長い日記/.test(q.memo)).length, KN.store.get().todos.filter((q) => /^t-old/.test(q.id)).length])));
    t.check("移した形で開き直しても、日記は両方向に届き、一日も一件も消えない", !z6.left.length && days.every((q) => q[0] === "iPad で書き直した日記" && q[1] === "iPhone で書き直した日記" && q[2] === BIG - 2 && q[3] === 200), JSON.stringify([z6.left, days]));

    /* 閲覧専用へ：電波が無ければ訊く、あれば一押し */
    drop(D);
    await D.run((id) => { KN.store.updateTodo(id, { memo: "切れているあいだのメモ" }); }, x.many[61]);
    const out1 = await D.run(() => KN.replica.moveOut());
    t.check("送り切れていないうちは、黙って戻らない", out1 === false && await D.run(() => !KN.replica.on()));
    await wake(D);
    await paper(); await press("この端末でも編集");
    const back = await D.page.waitForFunction(() => window.KN && KN.replica && KN.replica.on() && KN.sync && KN.sync.status().phase === "on" && KN.replica.from().room
      && KN.store.get().todos.some((q) => q.title === "iPad で足した用事"), null, { timeout: 20000 }).then(() => true, () => false);
    const b1 = await D.run((id) => [KN.store.getTodo(id).memo, KN.sync.status(), localStorage.getItem("kn-guest"), KN.store.get().settings.textSize], x.many[61]);
    t.check("一押しで閲覧専用へ戻り、送った分も見える", back && b1[0] === "切れているあいだのメモ" && b1[1].reader && b1[1].copy && !b1[1].peer && !b1[1].out && !b1[2] && b1[3] === "l", JSON.stringify([back, b1[0], b1[1], b1[2]]));

    /* 写しをやめただけの端末：前に合わせた覚えで送らない・「最初のデータを送信」も出さない */
    const h4 = head();
    await D.run(() => { KN.replica.disable(); });
    await D.page.waitForFunction(() => window.KN && KN.replica && !KN.replica.on() && KN.sync && KN.sync.status().lock, null, { timeout: 15000 });
    await D.run(() => KN.store.addTodo({ title: "写しをやめた端末だけの用事", due: KN.util.todayKey() }));
    await now(D); await now(D);
    const c1 = await st(D), p3 = await paper();
    t.check("写しをやめただけの端末は何も送らず、「最初のデータを送信」も出さない", head() === h4 && !c1.ask && !c1.peer && /この端末でも編集/.test(p3) && !/最初のデータ/.test(p3), JSON.stringify([h4, head(), c1.ask, p3.slice(0, 80)]));
    /* もう一度替える：そのあいだの記録も控えに残る */
    await put();
    const again = await D.run(() => KN.replica.ready().then(() => { KN.replica.moveIn(); return ""; }, (e) => e.message + JSON.stringify(e.far || "")));
    const on2 = await D.page.waitForFunction(() => window.KN && KN.sync && KN.sync.status().peer && !document.querySelector(".move-cover"), null, { timeout: 30000 }).then(() => true, () => false);
    await now(D);
    const z5 = await settle(12000, [A, D]), l5 = await D.run(async () => Promise.all(KN.backup.list().filter((b) => b.reason === "同期を始める前").map((b) => KN.backup.text(b.at))));
    t.check("もう一度替えても iPhone と同じ・そのあいだの記録も控えに", !again && on2 && !z5.left.length && l5.length >= 2 && l5.some((q) => /写しをやめた端末だけの用事/.test(q)) && l5.some((q) => /写しの前からの日記/.test(q)), JSON.stringify([again, on2, z5.left, l5.length]));
    await D.browser.close();
    devs.length = 0; devs.push(...three);
    await settle();
  }

  /* ---- 全操作 ---- */
  if (part("操作")) {
    let ok = 0;
    const ng = [], ms = [];
    for (let i = 0; i < OPS.length; i++) {
      const [seat, name, fn] = OPS[i], d = i % 2 ? C : B, n0 = d.log.length;
      const mine = { ...x, t1: x.many[i], tr: x.rep[i % 6] };
      const r = await d.run(([f, y]) => {
        const S = KN.store, look = () => JSON.stringify(S.get()), a = look();
        try { eval(`(${f})`)(S, y); } catch (e) { return `落ちた ${e.message}`; }
        return look() === a ? "変わらない" : "";
      }, [fn.toString(), mine]);
      const t0 = Date.now();
      await now(d);
      const z = await settle(5000);
      if (name === "並べ替える") t.check("一つ運んで送るのは、動いた行だけ", d.log.slice(n0).reduce((a, l) => a + l.n, 0) === 4, JSON.stringify(d.log.slice(n0)));
      if (/^追加$/.test(name)) t.check("一件足して送るのは一件（並びの値をずらさない）", d.log.slice(n0).reduce((a, l) => a + l.n, 0) === 1, JSON.stringify(d.log.slice(n0)));
      if (!r && !z.left.length) { ok++; ms.push(Date.now() - t0); } else ng.push(`${seat}／${name}: ${r} ${z.left.join(",")}`);
    }
    ms.sort((a, b) => a - b);
    t.check(`iPad・Surface での操作が三台そろう（${ok}/${OPS.length}。送ってから 中央値${ms[ms.length >> 1]}ms）`, ok === OPS.length, ng.join("\n      "));
    /* つつかずに：保存 → 比べる → 送る → 知らせ → 取る → 当てる。 */
    const wait = [];
    for (const [d, e] of [[B, A], [A, C], [C, B]]) {
      const title = `知らせで届く用事 ${d.name}`, t0 = Date.now();
      await d.run((ti) => { KN.store.addTodo({ title: ti, due: KN.util.todayKey() }); }, title);
      const at = await e.page.waitForFunction((ti) => KN.store.get().todos.some((y) => y.title === ti), title, { timeout: 6000, polling: 20 }).then(() => Date.now() - t0, () => 9999);
      wait.push(at);
    }
    t.check(`両方開いていれば、つつかなくても2秒以内に届く（${wait.join("・")}ms）`, wait.every((w) => w < 2000), wait.join());
    const snaps = await Promise.all(devs.map((d) => d.run(() => KN.backup.list().filter((b) => b.reason === "部屋からの取りこみ前").length)));
    t.check("取りこむ前の控えは一日に一度（操作のたびに取らない）", snaps.every((n) => n <= 2), snaps.join());
  }

  /* ---- 電波なしで三台が同時に ---- */
  if (part("同時")) {
    const lost = [], odd = [];
    const has = async (words, k) => { const text = await Promise.all(devs.map((d) => d.run(() => JSON.stringify(KN.store.get())))); words.forEach((w) => text.forEach((s, i) => { if (!s.includes(w)) lost.push(`回${k} ${devs[i].name}：${w}`); })); };
    for (let k = 0; k < 6; k++) {
      devs.forEach(drop);
      const adds = await Promise.all(devs.map((d, i) => d.run(([i2, k2, y]) => {
        const S = KN.store, w = `${k2}-${i2}`, out = [], P = KN.diaryPosts;
        S.addTodo({ title: "足" + w, due: y.day }); out.push("足" + w);
        S.addItem(S.addProduct({ name: "品" + w, categoryId: "c-food" }).id); out.push("品" + w);
        S.social.add("people", { displayName: "人" + w }); out.push("人" + w);
        S.addMeal({ day: y.day, time: `1${i2}:0${k2}`, slot: "lunch", items: [{ name: "食" + w, kcal: 100 }] }); out.push("食" + w);
        /* 日記：時刻の一件を足す・同じ一件を三台で直す・地の文にも。 */
        const memo = (S.dayLog(y.day) || {}).memo || "", mark = `1${i2}:1${k2}${P.TAG}`;
        S.setDayLog(y.day, { memo: P.add(memo.replace("朝のこと", `朝のこと${w}`), "日記" + w, mark, "").memo }); out.push("日記" + w, "朝のこと" + w);
        /* 同じ一件の別の欄・同じ品物の値段・同じ用事の手順とメモの行。 */
        const same = y.many[70 + k2];
        if (i2 === 0) S.updateTodo(same, { memo: "メモ" + w }); if (i2 === 1) S.updateTodo(same, { due: y.next }); if (i2 === 2) S.updateTodo(same, { flagged: true });
        S.addPrice(y.p2, { storeId: y.store, price: 1000 + k2 * 10 + i2, date: y.day }); out.push(`"price":${1000 + k2 * 10 + i2}`);
        if (i2 < 2) S.toggleSub(y.tr2, i2 ? "sub2" : "sub1", `2027-0${k2 + 1}-01`);
        S.updateTodo(y.many[80 + k2], { memo: `${"共通の行"}\n行${w}` }); out.push("行" + w);
        /* 消すと直す：iPhone が消し、iPad が直す。 */
        if (i2 === 0) S.removeTodo(y.many[90 + k2]); if (i2 === 1) { S.updateTodo(y.many[90 + k2], { title: "消さない" + w }); out.push("消さない" + w); }
        /* 二つの一件にまたがるもの：同じ品を三台で・同じ名の新しい品物を三台で・同じ回の済みを二台で。 */
        if (k2 === 1) S.addItem(y.pfree2, { memo: i2 === 2 ? "三台で足した" : "" });
        if (k2 === 2) { const p = S.addProduct({ name: "同じ名の品" }); S.addItem(p.id, { qty: i2 + 1 }); S.addPrice(p.id, { storeId: y.store, price: 5000 + i2, date: y.day }); out.push(`"price":${5000 + i2}`); }
        if (k2 === 3 && i2 < 2) S.toggleTodo(y.tw);
        if (k2 === 4) S.setHealth("2026-06-01", "steps", 1000 + i2);
        if (k2 === 5 && i2 < 2) { S.social.update("events", y.event2, i2 ? { memo: "直した" } : { date: "2031-03-03" }); S.social.update("events", y.event3, { date: `203${1 + i2}-04-04` }); }
        S.saveNow();
        return out;
      }, [i, k, x])));
      for (const d of devs) await now(d);                                   // 送れない（送り待ちに積む）
      await Promise.all(devs.map(wake));
      const z = await settle(12000);
      if (z.left.length) odd.push(`回${k}: ${z.left.join(",")}`);
      await has(adds.flat(), k);
    }
    const r = await A.run((y) => {
      const s = KN.store.get(), un = (id) => s.items.filter((i) => i.productId === id && !i.checked), same = s.products.filter((p) => p.name === "同じ名の品");
      return {
        same: y.many.slice(70, 76).map((id) => { const o = s.todos.find((q) => q.id === id); return !!o.memo && o.due === y.next && o.flagged; }).every(Boolean),
        subs: Object.entries(s.todos.find((q) => q.id === y.tr2).subState).filter(([d]) => d.startsWith("2027-0")).map(([, v]) => Object.keys(v).length).join(),
        dup: un(y.pfree2).map((i) => i.memo).join("|"), prods: same.length, prices: same.map((p) => p.prices.map((q) => q.price).sort().join()).join("|"), its: same.map((p) => un(p.id).map((i) => i.qty).join()).join("|"),
        orphan: s.items.filter((i) => !s.products.some((p) => p.id === i.productId)).length,
        trace: s.todos.filter((q) => q.trace && q.title === "二台で済ませる用事").length, steps: s.diet.health.filter((h) => h.day === "2026-06-01").length,
        ev2: s.social.events.filter((e) => e.id === y.event2).map((e) => `${e.date} ${e.memo}`).join("|"), ev3: s.social.events.filter((e) => e.id === y.event3).length,
      };
    }, x);
    t.check("電波なしで三台が同時に書く 6回：三台とも同じ中身・並びにそろう", !odd.length, odd.join(" / "));
    t.check("足した・書いた・直したものが、三台のどれからも一つも消えない", !lost.length, `${lost.length}件 ${lost.slice(0, 8).join(" / ")}`);
    t.check("同じ一件の別の欄・別の手順の印は、みな残る", r.same && r.subs === "2,2,2,2,2,2", JSON.stringify([r.same, r.subs]));
    t.check("三台で足した同じ品は一つに寄る（両方なくならない。メモは残る）", r.dup === "三台で足した", r.dup);
    t.check("三台で足した同じ名の品物は一つに寄り、値段はみな残り、品も一つ", r.prods === 1 && r.prices === "5000,5001,5002" && r.its === "3" && r.orphan === 0, JSON.stringify(r));
    t.check("二台で済ませた同じ回の跡は一つ（両方なくならない）・手で直した同じ日の歩数も一つ", r.trace === 1 && r.steps === 1, JSON.stringify([r.trace, r.steps]));
    t.check("年をまたいで動かした行事は一つのまま（片方の直しも残る・両方が動かしても二つにならない）", r.ev2 === "2031-03-03 直した" && r.ev3 === 1, JSON.stringify([r.ev2, r.ev3]));
  }

  /* localStorage だけが落ちた（つなぎ先と、一度きりの案内の印は残す）。 */
  const wipe = async (d) => {
    await d.run(() => Object.keys(localStorage).filter((k) => !["kaimono-note-dropbox", "kn-export-nudge", "kn-moment-seen", "kn-tour"].includes(k)).forEach((k) => localStorage.removeItem(k)));
    await d.page.reload();
    await d.page.waitForFunction(() => window.KN && KN.sync && KN.sync.status().lock);
  };
  /* ---- 送る途中で切れる・読み直し ---- */
  if (part("切れる")) {
    B.cut = true;
    const l0 = rows("SELECT COUNT(*) AS n FROM log")[0].n;
    const id = await B.run(() => KN.store.addTodo({ title: "切れる用事", due: KN.util.todayKey() }).id);
    await now(B);
    const mid = await st(B);
    await B.run((i) => { KN.store.updateTodo(i, { memo: "切れたあとの直し" }); }, id);   // 返事を知らないまま直す
    await wake(B);
    const z = await settle(12000);
    t.check("返事の届かなかった送りは、同じ操作の番号で送り直す（二度当てない）・そのあとの直しも届く", mid.out === 1 && !z.left.length
      && rows("SELECT COUNT(*) AS n FROM log")[0].n === l0 + 2 && await A.run((i) => KN.store.getTodo(i).memo === "切れたあとの直し", id), JSON.stringify([mid.out, z.left, rows("SELECT COUNT(*) AS n FROM log")[0].n - l0]));
    const h2 = head();
    for (const d of devs) { await d.page.reload(); await d.page.waitForFunction(() => window.KN && KN.sync && KN.sync.status().lock); }
    for (const d of devs) await now(d);
    t.check("読み直しても、同じ中身を送り直さない・中身も並びも変わらない", !(await settle()).left.length && head() === h2, `${h2} → ${head()}`);
    /* 知らせの線が、閉じた知らせも無いまま切れていた（電波が替わった日の iPad）：画面に戻ったとき確かめて、つなぎ直す。 */
    C.dead = C.sock;
    await C.run(() => document.dispatchEvent(new Event("visibilitychange")));
    await sleep(700);   // 戻ったときに一度読む分は済んでいる
    const t9 = Date.now();
    await A.run(() => { KN.store.addTodo({ title: "切れた線の向こうの用事", due: KN.util.todayKey() }); });
    const heard = await C.page.waitForFunction(() => KN.store.get().todos.some((y) => y.title === "切れた線の向こうの用事"), null, { timeout: 15000 }).then(() => Date.now() - t9, () => -1);
    t.check(`知らせの線が黙って切れていても、確かめてつなぎ直す（${heard}ms）`, heard > 1500 && C.sock !== C.dead, String(heard));
    /* 紙を開いているあいだは当てず、閉じればすぐ。そのあいだの自分の直しは送る。 */
    await C.run(() => KN.ui.sheet({ title: "試験の紙", as: "dialog", content: document.createElement("div") }));
    await C.page.waitForFunction(() => KN.ui.sheetsOpen() > 0);
    await A.run(() => { KN.store.addTodo({ title: "紙のあいだの用事", due: KN.util.todayKey() }); });
    await now(A);
    await C.run(() => { KN.store.addTodo({ title: "紙の下で足した用事", due: KN.util.todayKey() }); });
    const sent = await A.page.waitForFunction(() => KN.store.get().todos.some((y) => y.title === "紙の下で足した用事"), null, { timeout: 5000 }).then(() => true, () => false);
    const during = await C.run(() => KN.store.get().todos.some((y) => y.title === "紙のあいだの用事"));
    await C.page.keyboard.press("Escape");
    await C.page.waitForFunction(() => !KN.ui.sheetsOpen(), null, { timeout: 3000 }).catch(() => {});
    const after = await C.page.waitForFunction(() => KN.store.get().todos.some((y) => y.title === "紙のあいだの用事"), null, { timeout: 4000 }).then(() => true, () => false);
    t.check("紙を開いているあいだは当てない（自分の直しは送る）・閉じればすぐ当てる", sent && !during && after, JSON.stringify([sent, during, after]));

    /* 押しているあいだ・流れているあいだも当てない（組み直しで、送りが止まり、指の下の行が替わる）。 */
    const seen = (title) => C.run((ti) => KN.store.get().todos.some((y) => y.title === ti), title);
    await C.page.mouse.move(700, 500); await C.page.mouse.down();
    await A.run(() => { KN.store.addTodo({ title: "指の下の用事", due: KN.util.todayKey() }); });
    await now(A);
    await sleep(900);
    const under = await seen("指の下の用事");
    await C.page.mouse.up();
    const up = await C.page.waitForFunction(() => KN.store.get().todos.some((y) => y.title === "指の下の用事"), null, { timeout: 4000 }).then(() => true, () => false);
    t.check("押しているあいだは当てない・離せばすぐ当てる", !under && up, JSON.stringify([under, up]));

    /* 消しすぎ：送る側で訊き、受ける側でも止めて訊く。 */
    await settle();
    const n12 = await B.run((ids) => { KN.store.update((s) => { s.items = s.items.concat(ids.map((p, i) => ({ id: `i-z${i}`, productId: p, qty: 1, memo: "", checked: true, checkedAt: "2026-12-01T00:00:00.000Z", fav: false, addedAt: "2026-12-01" }))); }); return KN.store.get().items.length; }, Array(12).fill(x.milk));
    await now(B);
    await settle();
    await B.run(() => { KN.store.update((s) => { s.items = s.items.filter((i) => !/^i-z/.test(i.id)); }); });
    await now(B);
    const askB = (await st(B)).ask;
    await B.run(() => KN.sync.go());
    await now(B);
    await sleep(300);
    await now(A);
    const askA = (await st(A)).ask, stay = await A.run(() => KN.store.get().items.filter((i) => /^i-z/.test(i.id)).length);
    await A.run(() => { KN.store.addTodo({ title: "訊いているあいだの用事", due: KN.util.todayKey() }); });
    await now(A);
    const flow = await B.page.waitForFunction(() => KN.store.get().todos.some((y) => y.title === "訊いているあいだの用事"), null, { timeout: 4000 }).then(() => true, () => false);
    await A.run(() => KN.sync.go()); await now(A);
    await C.run(() => KN.sync.go()); await now(C);
    const z3 = await settle();
    t.check("消しすぎは、送る側で訊く・受ける側でも当てずに訊く（そのあいだも自分の直しは送る）・答えれば当たる", flow && n12 > 12 && askB && askB.kind === "many" && askA && askA.kind === "gone" && askA.n === 12 && stay === 12 && !z3.left.length
      && await A.run(() => !KN.store.get().items.some((i) => /^i-z/.test(i.id))), JSON.stringify([askB, askA, stay, z3.left]));

    /* 電波の無いあいだに、送りかけの一件をさらに直し、記録の一本だけが落ちて、記録の写し（live-idb）から戻った：戻った記録のほうが新しい。覚えへ戻さない。 */
    drop(C);
    await C.run((y) => { KN.store.setDayLog(y.prev, { memo: "電波なしの一" }); KN.store.updateTodo(y.many[104], { memo: "電波なしの一" }); }, x);
    await now(C);
    await C.run((y) => { KN.store.setDayLog(y.prev, { memo: "電波なしの一\n電波なしの二" }); KN.store.updateTodo(y.many[104], { memo: "電波なしの一\n電波なしの二" }); KN.store.update((s) => { s.products.find((p) => p.id === y.p1).note = "電波なしの三"; }); }, x);
    await now(C);
    await C.run(() => KN.liveIdb.flush());
    await wipe(C);
    const did = await C.run(() => KN.liveIdb.status().did);
    await wake(C);
    const z6 = await settle();
    t.check("記録だけが落ちて写しから戻った日は、戻った新しいほうのまま（返事を待っていた一件への続きも残る）", did === "restored" && !z6.left.length
      && await A.run((y) => KN.store.dayLog(y.prev).memo === "電波なしの一\n電波なしの二" && KN.store.getTodo(y.many[104]).memo === "電波なしの一\n電波なしの二" && KN.store.getProduct(y.p1).note === "電波なしの三", x), JSON.stringify([did, z6.left]));

    /* 古い控えへ自分で戻し、答える前に開き直した：黙って送らず、もう一度訊く。もとの控えへ戻せば、問いは消える。 */
    const text = (d) => d.run(() => JSON.stringify(KN.store.get())), to = (d, w) => d.run(async (v) => { await KN.store.importBackup(v); KN.store.saveNow(); }, w);
    const old1 = await text(B);
    await B.run((y) => { KN.store.updateTodo(y.many[103], { title: "控え1のあとの題" }); KN.store.saveNow(); }, x);
    await now(B);
    await settle();
    const old2 = await text(B);
    await to(B, old1);
    await now(B);
    const q1 = (await st(B)).ask;
    await B.page.reload();
    await B.page.waitForFunction(() => window.KN && KN.sync && KN.sync.status().lock);
    await now(B);
    const q2 = (await st(B)).ask, held = await A.run((y) => KN.store.getTodo(y.many[103]).title, x);
    await to(B, old2);
    await now(B);
    const z7 = await settle();
    t.check("自分で古い控えへ戻したら、送る前に訊く（開き直しても）・戻し直せば問いは消える", q1 && q1.kind === "bulk" && q2 && q2.kind === "bulk" && held === "控え1のあとの題" && !(await st(B)).ask && !z7.left.length, JSON.stringify([q1, q2, held, (await st(B)).ask, z7.left]));

    /* 記録の一本（と写し）だけが落ち、古い控えから戻した iPhone：古い中身を「直した」と読んで、ほかの端末まで巻き戻さない。 */
    await A.run(() => KN.backup.take("試験の古い控え", { force: true }));
    await B.run((y) => { KN.store.updateTodo(y.many[105], { title: "控えのあとで直した" }); KN.store.addTodo({ title: "控えのあとの用事", due: y.day }); }, x);
    await now(B);
    await settle();
    await A.run(() => KN.idb.run(["meta"], "readwrite", (tx) => { tx.objectStore("meta").delete("live"); }));
    await wipe(A);
    const back = await A.run(async () => {
      await KN.backup.checked();
      const lost = !!KN.backup.lost(), h = KN.backup.list().find((b) => b.reason === "試験の古い控え");
      await KN.backup.restore(h.at);
      return [lost, KN.store.get().todos.some((q) => q.title === "控えのあとの用事")];
    });
    await now(A);
    const z5 = await settle();
    const ok5 = await Promise.all(devs.map((d) => d.run((y) => KN.store.getTodo(y.many[105]).title === "控えのあとで直した" && KN.store.get().todos.some((q) => q.title === "控えのあとの用事"), x)));
    t.check("記録だけが落ちて古い控えから戻しても、同期の覚えへ戻る（ほかの端末を巻き戻さない・訊かない）", back[0] && !back[1] && !z5.left.length && ok5.every(Boolean) && !(await st(A)).ask,
      JSON.stringify([back, z5.left, ok5, (await st(A)).ask]));

    /* 品物がまだ届かない品（持ち越す）を含む並び：持っている品が端末で違うあいだも、並びの印を送り合わない。 */
    const pid = "p-later";
    await A.run((p) => {
      KN.store.update((s) => {
        s.items.unshift({ id: "i-zlater", productId: p, qty: 1, memo: "", checked: false, checkedAt: null, fav: false, addedAt: "2026-12-31" });
        const at = s.items.map((i, n) => (i.checked ? -1 : n)).filter((n) => n >= 0), [a, b] = [at[0], at[at.length - 1]];
        [s.items[a], s.items[b]] = [s.items[b], s.items[a]];
      });
    }, pid);
    await now(A);
    await sleep(900);
    const h8 = head(), held8 = await Promise.all([B, C].map((d) => d.run((p) => [KN.sync.status().held, KN.store.get().items.some((i) => i.productId === p)], pid)));
    await sleep(1500);
    const h9 = head();
    await A.run((p) => { KN.store.update((s) => { s.products.push({ ...s.products[0], id: p, name: "あとから届く品物", prices: [] }); }); }, pid);
    await now(A);
    const z8 = await settle();
    t.check("品物の届いていない品は持ち越す・そのあいだ並びの印を送り合わない・届けば三台とも同じ並び", held8.every(([n, on]) => n === 1 && !on) && h8 === h9 && !z8.left.length
      && await B.run((p) => KN.store.get().items.some((i) => i.productId === p), pid), JSON.stringify([held8, h8, h9, z8.left]));

    /* 版の新しい端末が、この版の知らない棚を送った：飛ばす（ずれにも困りごとにも数えない）。 */
    await B.run(() => { KN.sync.SEND.add("archive.zzz"); KN.store.update((s) => { s.archive.zzz = [{ id: "z1", text: "新しい棚" }]; }); });
    await now(B);
    await sleep(200);
    await A.run(() => { KN.store.addTodo({ title: "そのあとの用事", due: KN.util.todayKey() }); });
    await now(A);
    const alien = await Promise.all([A, C].map((d) => d.run(() => [KN.sync.status().trouble, "zzz" in KN.store.get().archive])));
    t.check("この版の知らない棚は飛ばす（困りごとにしない）", alien.every(([tr, z]) => !tr && !z), JSON.stringify(alien));
    await B.run(() => { KN.store.update((s) => { delete s.archive.zzz; }); });
    await now(B);
    await B.run(() => KN.sync.SEND.delete("archive.zzz"));

    /* 照らす：日を戻してもう一度。 */
    await settle();
    const checks = [];
    for (const d of devs) {
      await d.run(() => new Promise((ok) => { const q = indexedDB.open("kaimono-note-sync"); q.onsuccess = () => { const tx = q.result.transaction("meta", "readwrite"); tx.objectStore("meta").put({ k: "checkDay", v: "2000-01-01" }); tx.oncomplete = () => { q.result.close(); ok(); }; }; }));
      await d.page.reload();
      await d.page.waitForFunction(() => window.KN && KN.sync && KN.sync.status().lock);
      await now(d);
      const s = await st(d);
      checks.push({ ...s.checks[s.checks.length - 1], trouble: s.trouble });
    }
    t.check("照らす：三台ともずれ 0・一件を開いて合う", checks.every((c) => c.n > 100 && !c.miss && !c.extra && c.body === true && !c.trouble), JSON.stringify(checks));
  }

  /* ---- 書いている最中（対3）：待つのは書いている一件だけ・字とカーソルは動かない・「元に戻す」は自分の一手だけ ---- */
  if (part("書く")) {
    await settle();
    const day = x.day, j = JSON.stringify;
    const comes = (d, title) => d.page.waitForFunction((ti) => KN.store.get().todos.some((y) => y.title === ti), title, { timeout: 6000 }).then(() => true, () => false);
    const add = (d, title) => d.run(([ti, dy]) => KN.store.addTodo({ title: ti, due: dy }).id, [title, day]);
    const todo = (d, id) => d.run((i) => { const l = KN.store.get().todos.filter((y) => y.id === i); return l.length === 1 ? [l[0].title, l[0].memo || "", !!l[0].done].join("|") : `${l.length}件`; }, id);
    const pulls = (d) => d.log.filter((l) => l.p === "/pull").length;
    const field = (d, sel) => d.run((q) => { const e = document.querySelector(q), b = e && e.closest(".sheet-body"); return j2(); function j2() { return e ? [e.value, e.selectionStart, document.activeElement === e, b ? b.scrollTop : 0, KN.ui.sheetsOpen()].join("|") : "無い"; } }, sel);

    /* やることの紙（iPad）。 */
    const one = await add(A, "書いている用事");
    await now(A); await settle();
    await B.run((id) => KN.screens.todo.open(id), one);
    await B.page.locator("#sheet-root .js-title").click();
    await B.page.keyboard.press("End");
    await B.page.keyboard.type("を直す");
    await B.run(() => document.querySelector("#sheet-root .js-title").setSelectionRange(2, 2));
    const f0 = await field(B, "#sheet-root .js-title");
    await A.run((id) => { KN.store.updateTodo(id, { memo: "iPhone のメモ" }); }, one);
    await add(A, "紙のあいだに届く用事");
    await now(A);
    const came = await comes(B, "紙のあいだに届く用事"), held = await todo(B, one), f1 = await field(B, "#sheet-root .js-title");
    t.check("紙で書いているあいだも、ほかの一件は届く・書いている一件だけ待つ", came && held === "書いている用事||false", j([came, held]));
    t.check("字・カーソル・紙の送りは動かない", f0 === f1 && /^書いている用事を直す\|2\|true/.test(f1), `${f0} → ${f1}`);
    const p1 = pulls(B);
    await sleep(4000);
    t.check("待っているあいだ、部屋へ取りに行き続けない", pulls(B) - p1 <= 1, String(pulls(B) - p1));
    await B.page.locator("#sheet-root .sheet-foot .btn-primary").first().click();
    await B.page.waitForFunction(() => !KN.ui.sheetsOpen());
    const z1 = await settle(), got = await todo(A, one);
    t.check("保存すれば、両方の直しが一件に合わさって三台に届く", !z1.left.length && got === "書いている用事を直す|iPhone のメモ|false", j([z1.left, got]));

    /* 日記を書く紙（Surface）と、人の紙（iPad）：書いているあいだに、同じ日・同じ人をほかの端末が直す。 */
    await C.run((dy) => KN.screens.archive.pen(dy), day);
    await C.page.locator("#sheet-root .js-memo").click();
    await C.page.keyboard.type("Surface の一言");
    await B.run((id) => KN.screens.social.personSheet(id), x.person);
    await B.page.locator("#sheet-root .js-name").fill("見本 次郎");
    await A.run(([dy, pid]) => {
      const S = KN.store;
      S.setDayLog(dy, { memo: `${(S.dayLog(dy) || {}).memo || ""}\n\n00:01\u2060\niPhone の一件`.trim() });
      S.social.update("people", pid, { kana: "みほん" });
    }, [day, x.person]);
    await add(A, "日記のあいだに届く用事");
    await now(A);
    const both = [await comes(C, "日記のあいだに届く用事"), await comes(B, "日記のあいだに届く用事")];
    const wait = [await C.run((dy) => /iPhone の一件/.test(KN.store.dayLog(dy).memo), day), await B.run((id) => KN.store.social.get("people", id).kana || "", x.person)];
    await C.page.locator("#sheet-root .js-ok").click();
    await B.page.locator("#sheet-root .js-ok").click();
    const z2 = await settle(), end2 = await A.run(([dy, pid]) => { const m = KN.store.dayLog(dy).memo, p = KN.store.social.get("people", pid); return [/iPhone の一件/.test(m) && /Surface の一言/.test(m) && /朝のこと/.test(m), p.displayName, p.kana]; }, [day, x.person]);
    t.check("日記・人の紙も同じ（書いている日・人だけ待つ。閉じれば両方の字が残る）", both.every(Boolean) && !wait[0] && wait[1] === "" && !z2.left.length && end2.join() === "true,見本 次郎,みほん", j([both, wait, z2.left, end2]));

    /* 検索の欄に入っていても届く（記録を書く欄ではない）。 */
    await C.page.keyboard.press("Control+k");
    await sleep(300);
    const inSearch = await C.run(() => document.activeElement.matches(".search-input"));
    await add(A, "検索のあいだに届く用事");
    await now(A);
    t.check("検索の欄に入っていても届く・欄から出されない", inSearch && await comes(C, "検索のあいだに届く用事") && await C.run(() => document.activeElement.matches(".search-input")), String(inSearch));
    await C.run(() => document.activeElement.blur());

    /* 元に戻す：知らせを出したあとに届いた、ほかの端末の直しは残す。 */
    const ids = { gone: await add(A, "消してから戻す用事"), done: await add(A, "済ませてから戻す用事") };
    await now(A); await settle();
    const press = (d) => d.page.locator(".toast:not(.is-out) .toast-action", { hasText: "元に戻す" }).click();
    const say = (d, fn, arg) => d.run(([f, a]) => { const back = eval(`(${f})`)(a); KN.ui.toast("試験", { action: { label: "元に戻す", onClick: back } }); }, [fn.toString(), arg]);
    await say(B, (id) => KN.store.removeTodo(id), ids.gone);
    await A.run((id) => { KN.store.updateTodo(id, { title: "iPhone が直した用事" }); }, ids.gone);
    await now(B); await now(A);
    const back1 = await comes(B, "iPhone が直した用事");
    await press(B);
    const u1 = await todo(B, ids.gone), z3 = await settle();
    t.check("消した用事をほかの端末が直していたら、元に戻しても一件のまま・直しが残る", back1 && u1 === "iPhone が直した用事||false" && !z3.left.length && (await todo(C, ids.gone)) === u1, j([back1, u1, z3.left]));
    /* 丸ごと前の姿へ戻す手（前の写しを書き戻す）でも、届いた題は残る。 */
    await say(B, (id) => {
      const S = KN.store, was = { ...S.getTodo(id) };
      S.updateTodo(id, { memo: "済ませたときのメモ", done: true });
      return () => S.update((s) => { const i = s.todos.findIndex((y) => y.id === id); s.todos[i] = was; });
    }, ids.done);
    await now(B);
    await A.page.waitForFunction((id) => (KN.store.getTodo(id).memo || "") === "済ませたときのメモ", ids.done, { timeout: 6000 }).catch(() => {});
    await A.run((id) => { KN.store.updateTodo(id, { title: "iPhone が題を直した" }); }, ids.done);
    await now(A);
    const back2 = await comes(B, "iPhone が題を直した");
    await press(B);
    const u2 = await todo(B, ids.done), z4 = await settle();
    t.check("前の姿へ戻す手でも、戻るのは自分の一手だけ（届いた題は残る）", back2 && u2 === "iPhone が題を直した||false" && !z4.left.length && (await todo(A, ids.done)) === u2, j([back2, u2, z4.left]));
    /* 買うものから外して戻す。 */
    const thing = await A.run(() => { const S = KN.store, p = S.addProduct({ name: "外して戻す品", categoryId: "c-food" }); S.addItem(p.id); return S.get().items.find((i) => i.productId === p.id).id; });
    await now(A); await settle();
    await say(B, (id) => {
      const S = KN.store, was = S.get().items.find((y) => y.id === id);
      S.update((s) => { s.items = s.items.filter((y) => y.id !== id); });
      return () => S.update((s) => { s.items.unshift(was); });
    }, thing);
    await A.run((id) => { KN.store.update((s) => { s.items.find((y) => y.id === id).qty = 7; }); }, thing);
    await now(B); await now(A);
    const back3 = await B.page.waitForFunction((id) => (KN.store.get().items.find((y) => y.id === id) || {}).qty === 7, thing, { timeout: 6000 }).then(() => true, () => false);
    await press(B);
    const u3 = await B.run((id) => KN.store.get().items.filter((y) => y.id === id).map((y) => y.qty).join(), thing), z5 = await settle();
    t.check("買うものから外して戻しても、同じ品が二つにならない", back3 && u3 === "7" && !z5.left.length, j([back3, u3, z5.left]));
  }

  /* ---- 設定（対4）：税の率と見え方の好みだけを共有。つなぎ先・鍵・字の大きさは端末ごと ---- */
  if (part("設定")) {
    await settle();
    const set = (d, o) => d.run((m) => { KN.store.update((s) => { Object.keys(m).forEach((k) => { if (m[k] === null) delete s.settings[k]; else s.settings[k] = m[k]; }); }); }, o);
    const look = (d, ...ks) => d.run((l) => l.map((k) => JSON.stringify(KN.store.get().settings[k])).join("|"), ks);
    const root = (d) => d.run(() => { const r = document.documentElement; return [r.getAttribute("data-accent"), r.getAttribute("data-paper"), r.getAttribute("data-font")].join("|"); });
    const size0 = await look(B, "textSize");
    await set(A, { ink: "sumi", leaf: "kinari", font: "mincho", dayEnd: "22:30", healthRelayUrl: "https://relay.example.test/hidden", healthRelayVer: 9, textSize: "l", lockGrace: 7 });
    await now(A);
    const z1 = await settle(), b1 = await look(B, "ink", "leaf", "font", "dayEnd", "healthRelayUrl", "healthRelayVer", "textSize", "lockGrace"), r1 = [await root(A), await root(B), await root(C)];
    t.check("iPhone で変えた色・紙・書体・一日の終わりが、ほかの端末にも届いて画面に当たる", !z1.left.length && b1.startsWith('"sumi"|"kinari"|"mincho"|"22:30"|') && /kinari\|mincho/.test(r1[1]) && r1[1] === r1[2], JSON.stringify([z1.left, b1, r1]));
    t.check("つなぎ先・字の大きさ・鍵の待ちは端末ごと（届かない）", b1.endsWith(`||${size0}|`) || b1.split("|").slice(4).join("|") === [undefined, undefined, size0, undefined].map((v) => (v === undefined ? "" : v)).join("|"), b1);
    await set(B, { ink: "day", leaf: "white", font: "gothic", todoRoadAt: "below" });
    await now(B);
    const z2 = await settle(), a2 = await look(A, "ink", "todoRoadAt", "textSize");
    await set(A, { todoRoadAt: null });   // 決めていない姿へ戻す
    await now(A);
    const z3 = await settle(), b3 = await look(B, "todoRoadAt");
    t.check("iPad で変えても iPhone に届く・元の「決めていない」へも戻る", !z2.left.length && a2 === '"day"|"below"|"l"' && !z3.left.length && b3 === "", JSON.stringify([z2.left, a2, z3.left, b3]));
    /* 税の率は品ごと：電波の無いあいだに二台が別の品を直しても、両方残る。 */
    drop(A); drop(B);
    await set(A, { taxPct: { ...JSON.parse(await look(A, "taxPct")), ["p-a"]: 8 } });
    await set(B, { taxPct: { ...JSON.parse(await look(B, "taxPct")), ["p-b"]: 10 } });
    await now(A); await now(B); await wake(A); await wake(B);
    const z4 = await settle(12000), c4 = JSON.parse(await look(C, "taxPct"));
    t.check("税の率は、二台が別の品を直しても両方残る", !z4.left.length && c4["p-a"] === 8 && c4["p-b"] === 10, JSON.stringify([z4.left, c4]));
    /* 新しい好みが増えた版：先に開いた iPad の既定で、iPhone の好みを塗りかえない。 */
    const h0 = head();
    await B.run(() => { KN.sync.PREFS.push("試し"); KN.store.update((s) => { s.settings["試し"] = "iPad の値"; }); });
    await now(B);
    const h1 = head();
    await A.run(() => { KN.sync.PREFS.push("試し"); KN.store.update((s) => { s.settings["試し"] = "iPhone の値"; }); });
    await now(A);
    const got = await B.page.waitForFunction(() => KN.store.get().settings["試し"] === "iPhone の値", null, { timeout: 5000 }).then(() => true, () => false);
    t.check("あとから始めた端末は、部屋にまだ無い好みを置かない（iPhone の好みになる）", h1 === h0 && got && (await look(A, "試し")) === '"iPhone の値"', JSON.stringify([h1 - h0, got]));
    for (const d of [A, B]) await d.run(() => { KN.sync.PREFS.pop(); KN.store.update((s) => { delete s.settings["試し"]; }); });
    for (const d of [A, B]) await now(d);
    const names = await A.run(() => [[...KN.sync.shelvesOf(KN.store.get()).get("settings").keys()].map((k) => k.slice(2)), KN.sync.PREFS]);
    t.check("送る設定は決めた好みだけ（つなぎ先・鍵・知らせ・大きさ・畳みの名は無い）", names[0].join() === names[1].join() && !names[1].some((k) => /relay|url|key|lock|shortcut|notify|bell|badge|export|size|folded|glance|inbox|sync|setup/i.test(k)), names[0].join());
    await set(A, { healthRelayUrl: null, healthRelayVer: null, lockGrace: null, textSize: "std" });
    t.check("終わりに三台がそろう", !(await settle()).left.length);
  }

  /* ---- 部屋が作り直された・巻き戻った ---- */
  if (part("作り直し")) {
    await settle();
    /* 巻き戻し：部屋だけが少し前の姿に戻る（端末の鍵はそのまま）。端末のほうが新しいので、端末の中身へ戻す。 */
    const TABLES = ["meta", "rec", "log", "ops"], keep = () => TABLES.map((n) => rows(`SELECT * FROM ${n}`));
    const rewind = (back) => TABLES.forEach((n, i) => {
      db.exec(`DELETE FROM ${n}`);
      back[i].forEach((r) => { const ks = Object.keys(r); db.prepare(`INSERT INTO ${n} (${ks.join()}) VALUES (${ks.map(() => "?").join()})`).run(...ks.map((k) => r[k])); });
    });
    const back = keep();
    await A.run(() => { KN.store.addTodo({ title: "巻き戻る前の用事", due: KN.util.todayKey() }); });
    for (let i = 5; i >= 0; i--) {   // 同じ一件を何度も：番号は進むが、送り直すのは一件
      await A.run(([y, n]) => { KN.store.update((s) => { s.products.find((p) => p.id === y.p2).note = "巻き戻る前の直し" + (n || ""); }); }, [x, i]);
      await now(A);
    }
    await settle();
    const top = head();   // 三台が読んだ番号
    rewind(back);
    /* iPad は電波なし。そのあいだに iPhone と Surface が送り直して、部屋の番号は iPad の読んだ番号を越える（続きに見えて、間を取りこぼす所）。 */
    drop(B);
    await C.run(() => { KN.store.addTodo({ title: "巻き戻ったあとの用事", due: KN.util.todayKey() }); });
    for (const d of [A, C]) await wake(d);
    await settle(12000, [A, C]);
    await A.run((y) => { for (let i = 20; i < 40; i++) KN.store.updateTodo(y.many[i], { memo: "番号を進める" + i }); KN.store.saveNow(); }, x);
    await now(A);
    const past = head();
    await wake(B);
    const z = await settle(12000);
    const w = await Promise.all(devs.map((d) => d.run((y) => KN.store.getProduct(y.p2).note === "巻き戻る前の直し" && ["巻き戻る前の用事", "巻き戻ったあとの用事"].every((n) => KN.store.get().todos.some((q) => q.title === n)), x)));
    t.check("部屋だけが巻き戻っても、端末の中身へ戻す（新しい直しが消えない・番号が追いついたあとに戻った端末も気づく）", past > top && !z.left.length && w.every(Boolean), JSON.stringify([top, past, z.left, w]));

    /* もう一度。今度は iPad が遅れていて、巻き戻る前に書かれた字を知らないまま、戻った部屋へ先に自分の直しを送る：知らないだけの字を「消した」と読まない。 */
    const back2 = keep(), line = (d, w) => d.run(([y, l]) => { const S = KN.store; S.setDayLog(y.prev, { memo: [(S.dayLog(y.prev) || {}).memo, l].filter(Boolean).join("\n") }); }, [x, w]);
    drop(B);
    await line(A, "巻き戻る前に書いた行"); await now(A);
    await settle(8000, [A, C]);
    await line(B, "遅れた iPad の行"); await now(B);
    rewind(back2);
    await wake(B); await now(B);
    for (const d of [A, C]) await wake(d);
    const z9 = await settle(12000), memo9 = await B.run((y) => KN.store.dayLog(y.prev).memo, x);
    t.check("巻き戻った部屋へ、遅れていた端末が先に送っても、ほかの端末の字は消えない", !z9.left.length && ["巻き戻る前に書いた行", "遅れた iPad の行"].every((w) => memo9.split("\n").filter((l) => l === w).length === 1), JSON.stringify([z9.left, memo9]));

    /* 三度め。iPad だけが送って離れ、部屋が巻き戻り、それを知らない二台が同じ一件を続けて直す：版も番号も iPad の覚えより先へ進んで、ふつうの続きに見える。 */
    drop(A); drop(C);
    const back3 = keep();
    B.cut = true;   // 返事が届かず、送り直した一件（部屋にあるのがどの回の暗号文かも、分かっていなければならない）
    await line(B, "iPad だけが送った行"); await now(B); await now(B);
    drop(B);
    rewind(back3);
    for (const [d, w] of [[A, "そのあとの iPhone の行"], [C, "そのあとの Surface の行"], [A, "もう一つの行"]]) { await wake(d); await settle(8000, d === A && w !== "もう一つの行" ? [A] : [A, C]); await line(d, w); await now(d); await settle(8000, d === A && w !== "もう一つの行" ? [A] : [A, C]); }
    await wake(B);
    const z10 = await settle(12000), memo10 = await A.run((y) => KN.store.dayLog(y.prev).memo, x);
    t.check("巻き戻ったのを誰も知らないまま直し続けても、離れていた端末だけが送った字は消えない", !z10.left.length
      && ["iPad だけが送った行", "そのあとの iPhone の行", "そのあとの Surface の行", "もう一つの行"].every((w) => memo10.split("\n").filter((l) => l === w).length === 1), JSON.stringify([z10.left, memo10]));

    /* 作り直し：空の部屋。端末は切られる（401）→ つなぎ直す。最初の一台は全部を送ってよいか訊き、ほかは三方で合わせる。 */
    const old = db;
    build();
    core.setup = "作り直した部屋の合言葉 0123456789";
    devs.forEach((d) => { if (d.sock) { d.sock.close(); d.sock = null; } });
    await A.run(() => { KN.store.addTodo({ title: "切れているあいだの iPhone", due: KN.util.todayKey() }); });
    await B.run((y) => { KN.store.addTodo({ title: "切れているあいだの iPad", due: KN.util.todayKey() }); KN.store.updateTodo(y.many[100], { title: "切れているあいだに直した" }); KN.store.removeTodo(y.many[101]); }, x);
    for (const d of devs) { await wake(d); await now(d); }
    const who = await Promise.all(devs.map(async (d) => (await st(d)).trouble));
    await A.run(() => KN.sync.leave());
    await A.run(async ([h, c]) => KN.sync.join(h, c), [HOST, core.setup]);
    await now(A);
    const ask1 = (await st(A)).ask, empty = rows("SELECT COUNT(*) AS n FROM rec")[0].n;
    await A.run(() => KN.sync.go());
    await now(A); await now(A);
    for (const d of [B, C]) { await d.run(() => KN.sync.leave()); await pair(d); }
    for (const d of devs) await now(d);
    const z2 = await settle(12000);
    const w2 = await Promise.all(devs.map((d) => d.run((y) => [KN.store.get().todos.filter((q) => /^切れているあいだ/.test(q.title)).length, !!KN.store.getTodo(y.many[101])], x)));
    t.check("作り直した部屋：切られたら点・最初の一台は訊いてから全部を送る", who.every((v) => v === "who") && ask1 && ask1.kind === "first" && empty === 0, JSON.stringify([who, ask1, empty]));
    t.check("つなぎ直せば三方で合う（切れているあいだの直しも、消したことも残る）", !z2.left.length && w2.every(([n, g]) => n === 3 && !g), JSON.stringify([z2.left, w2]));
    old.close();
  }

  /* ---- 今までの道へ戻す ---- */
  const paper = await A.run(async () => {
    KN.app.showScreen("settings"); await new Promise((r) => setTimeout(r, 500));
    KN.settingsParts.go("sync"); await new Promise((r) => setTimeout(r, 500));
    const l = [...document.querySelectorAll("#screen-settings .set-layer")].filter((e) => e.getClientRects().length);
    return l[l.length - 1].textContent;
  });
  t.check("設定の紙：対等のあいだ、棚ごとの「取り込む」は出さない", /接続を解除/.test(paper) && !/サーバーから取り込む/.test(paper), paper.slice(0, 120));
  const keepB = await B.run(() => KN.sync.setPeer(false).then(() => "切れた", (e) => e.message));
  t.check("部屋の中身で始めた端末は、今までの道では回さない（ほかの端末の版の上に送るので）", /解除/.test(keepB) && (await st(B)).peer, keepB);
  await A.run(() => KN.sync.setPeer(false));
  await sleep(100);
  const sa = await st(A);
  t.check("対等を切れば、今までの道へ（知らせも受けない・取りこむ棚も無い）", !sa.peer && !sa.take.length && !sa.linked, JSON.stringify([sa.peer, sa.take, sa.linked]));

  t.check("頁にエラーが無い", !errs.length, errs.slice(0, 3).join(" / "));
  for (const d of devs) await d.browser.close();
  t.done();
})().catch((e) => { console.log("  NG  台本が落ちた\n      " + (e && e.stack || e)); process.exitCode = 1; setTimeout(() => process.exit(1), 500); });   // 窓が残っても待たない
