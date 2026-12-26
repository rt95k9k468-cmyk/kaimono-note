/* どの＋からでも、行き先を言い直せる（R4）・Siri の受け箱を「なんでも」に（R5）・
   daily の＋は種類を選ばずに書く紙（docs/thinking.md。前は記録の紙から）。

   前半は表：言葉と行き先（js/capture.js の guess。絵の辞書を使うので画面の中で
   測る。icon-eval.json と同じく、外れてほしい言葉＝null の列が本体）と、声の
   「と」切り（voiceSplit）。後半は画面：買うものの＋で「明日 19:00 歯医者」に札が
   出て、押すとやることへ・やることの＋で「牛乳」に札が出て買うものへ・用事の形には
   出さない・覚えた言葉・reconcile（鍵の無い保存）・受け箱の @ 印（@@ はやること）・daily の＋（書く紙）。
   絵の当たり外れ（icon-eval.json）も、画面の中の本物の辞書でここで数える。

   中継所には繋がない（relay.invalid を page.route で受ける）。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/capture.js */
const fs = require("fs");
const path = require("path");
const { open, checker, pen } = require("./lib");

global.window = global;
require(path.join(__dirname, "..", "js", "capture.js"));
const C = global.KN.capture;

const t = checker("capture");
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---- 表：声の「と」（純粋） ---- */
const ITEMS = new Set(["牛乳", "卵", "洗剤", "とうもろこし", "さといも", "トマト", "パン"]);
const isItem = (n) => ITEMS.has(n);
[
  ["牛乳と卵と洗剤", ["牛乳", "卵", "洗剤"]],
  ["とうもろこし", ["とうもろこし"]],
  ["さといもと卵", ["さといも", "卵"]],
  ["とうもろこしとパン", ["とうもろこし", "パン"]],
  ["トマト", ["トマト"]],
  ["田中さんと電話", ["田中さんと電話"]],   // 片が品物でない → 切らない
  ["牛乳と田中", ["牛乳と田中"]],
].forEach(([s, want]) => {
  const got = C.voiceSplit(s, isItem);
  t.check(`と切り「${s}」`, same(got, want), JSON.stringify(got));
});

const FAKE = "https://relay.invalid/kn-testonlypath0000";
const SEP = "\u001E";

(async () => {
  const { browser, page, errors } = await open();

  /* ---- 表：行き先（画面の中の本物の辞書で） ---- */
  const TABLE = [
    // 日付・時刻・くり返し・期限 → やること
    ["明日 19:00 歯医者", "todo"],
    ["10:00 病院", "todo"],
    ["毎週月曜 ゴミ出し", "todo"],
    ["9/15まで 書類", "todo"],
    ["明日 牛乳", "todo"],
    // 買う → 買うもの
    ["牛乳", "list"],
    ["卵", "list"],
    ["食器用洗剤", "list"],
    ["トイレットペーパー", "list"],
    ["電池を買う", "list"],
    ["卵も買っておく", "list"],
    ["ぶどう", "list"],
    // 用事の形・知らない字 → 出さない
    ["電球を替える", null],
    ["洗濯物を干す", null],
    ["皿洗い", null],
    ["冷蔵庫の掃除", null],
    ["保育園のお迎え", null],
    ["アリエール", "list"],
    ["ろうそく", "list"],
    ["らっきょう", "list"],
    ["部屋を掃除する", null],
    ["田中さんに電話", null],
    ["振込", null],
    ["病院", null],
    ["ゴミ出し", null],
    ["洗濯", null],
    ["郵便局", null],
    ["駅で待ち合わせ", null],
    ["洗濯洗剤", "list"],
    ["にんじん", "list"],
    ["電池", "list"],
    ["猫砂", "list"],
    ["明日", null],          // 題が空になるものは読まない（when-parse）
    ["", null],
  ];
  const got = await page.evaluate((rows) => rows.map(([s]) => {
    const g = KN.capture.guess(s, KN.capture.ctx());
    return g ? g.dest : null;
  }), TABLE);
  let hit = 0;
  TABLE.forEach(([s, want], i) => {
    if (got[i] === want) hit++;
    else t.check(`行き先「${s}」`, false, `want ${want} got ${got[i]}`);
  });
  t.check(`行き先の表 ${hit}/${TABLE.length}`, hit === TABLE.length);

  const buy = await page.evaluate(() => KN.capture.guess("電池を買う", KN.capture.ctx()).title);
  t.check("「電池を買う」の名前は「電池」", buy === "電池", buy);

  /* ---- 表：絵の当たり外れ（docs/icons-matching.md「当たり外れ」） ----
     当たり・絵なし・外れを分けて数える。間違った絵は、無いより悪い——外れは一つも許さない。
     絵がまだ無い題を足すときは gap: true（絵なしに数えるだけで、赤にしない）。 */
  const CASES = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "icon-eval.json"), "utf8")).cases;
  const keys = await page.evaluate((list) => list.map((c) => {
    if (c.screen === "todo") return KN.iconsTodo.findKey(c.text);
    const line = c.screen === "meal" ? KN.foodData.parseLine(c.text) : null;
    return KN.productIcons.findKey((line && line.name) || c.text);
  }), CASES);
  const tally = {}, bad = { 絵なし: [], 外れ: [] };
  CASES.forEach((c, i) => {
    const got = keys[i] || "";
    const kind = got ? (c.want.includes(got) ? "当たり" : "外れ") : (c.want.length ? "絵なし" : "当たり");
    const row = (tally[c.screen] = tally[c.screen] || { 当たり: 0, 絵なし: 0, 外れ: 0 });
    row[kind]++;
    if (kind !== "当たり" && !(kind === "絵なし" && c.gap)) bad[kind].push(`${c.screen}「${c.text}」→${got || "無し"}`);
  });
  console.log("絵（当たり/絵なし/外れ）：" + Object.entries(tally)
    .map(([k, v]) => `${k} ${v.当たり}/${v.絵なし}/${v.外れ}`).join("・"));
  Object.entries(bad).forEach(([kind, list]) =>
    t.check(`絵の${kind} ${list.length}件`, !list.length, list.slice(0, 6).join(" ")));

  /* ---- 画面：買うものの＋ → やること ---- */
  const plus = async (label, field) => {
    await page.evaluate((l) => document.querySelector(`button[aria-label="${l}"]`).click(), label);
    await page.waitForSelector(field);
    await page.waitForTimeout(300);
  };
  const tab = async (id) => {
    await page.evaluate((x) => KN.app.showScreen(x), id);
    await page.waitForTimeout(400);
  };
  await tab("list");
  await plus("買うものを追加", ".sheet .js-name");
  /* 買うものの紙の行き先の札は外した（2026年11月7日。やることの＋の札は残す）。 */
  await page.fill(".sheet .js-name", "明日 19:00 歯医者");
  await page.waitForTimeout(100);
  t.check("買うものの紙に行き先の札は無い", await page.evaluate(() => !document.querySelector(".sheet .js-dest")));
  await page.fill(".sheet .js-name", "");
  await page.evaluate(() => { const b = document.querySelector(".sheet .js-close"); if (b) b.click(); });
  await page.waitForTimeout(400);

  /* ---- 画面：やることの＋ → 買うもの ---- */
  await tab("todo");
  const addTodo = await page.evaluate(() => {
    const b = document.querySelector("#dock .add-fab");
    return b ? b.getAttribute("aria-label") : "";
  });
  await plus(addTodo, ".sheet .js-title");
  await page.fill(".sheet .js-title", "電球を替える");
  await page.waitForTimeout(100);
  t.check("やることで「電球を替える」には札が出ない",
    await page.evaluate(() => document.querySelector(".sheet .js-dest").hidden));
  await page.fill(".sheet .js-title", "牛乳");
  await page.waitForTimeout(100);
  const chip2 = await page.evaluate(() => {
    const c = document.querySelector(".sheet .js-dest");
    return { hidden: c.hidden, text: c.textContent };
  });
  t.check("やることで「牛乳」に札「→ 買うもの」", !chip2.hidden && /買うもの/.test(chip2.text), JSON.stringify(chip2));
  await page.click(".sheet .js-dest");
  await page.waitForTimeout(500);
  const shop = await page.evaluate(() => {
    const s = KN.store.get();
    return s.items.map((i) => (s.products.find((p) => p.id === i.productId) || {}).name);
  });
  t.check("押すと買うものへ", same(shop, ["牛乳"]), JSON.stringify(shop));
  t.check("やることには入らない",
    !(await page.evaluate(() => KN.store.get().todos.some((x) => x.title === "牛乳"))));
  // 戻す：トーストの押し口
  await page.evaluate(() => {
    const b = [...document.querySelectorAll(".toast button")].find((x) => /戻す/.test(x.textContent));
    if (b) b.click();
  });
  await page.waitForTimeout(200);
  const learned = await page.evaluate(() => KN.store.get().settings.captureDest);
  t.check("押した言葉を覚える", learned && Object.values(learned).includes("list"), JSON.stringify(learned));
  t.check("「戻す」で買うものから片づく（作った品物も）",
    await page.evaluate(() => KN.store.get().items.length === 0 && !KN.store.findProductByName("牛乳")));

  /* 同じ行き先の字には札を出さない */
  await plus(addTodo, ".sheet .js-title");
  await page.fill(".sheet .js-title", "10:00 病院");
  await page.waitForTimeout(100);
  t.check("やることで「10:00 病院」には札が出ない",
    await page.evaluate(() => document.querySelector(".sheet .js-dest").hidden));
  await page.evaluate(() => { const b = document.querySelector(".sheet .js-close"); if (b) b.click(); });
  await page.waitForTimeout(400);

  /* ---- 覚え：鍵の無い保存でも空の表から（reconcile） ---- */
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem("kaimono-note-v2"));
    delete raw.settings.captureDest;
    localStorage.setItem("kaimono-note-v2", JSON.stringify(raw));
  });
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.store && KN.app);
  await page.waitForTimeout(300);
  t.check("鍵の無い保存は空の表（reconcile）",
    same(await page.evaluate(() => KN.store.get().settings.captureDest), {}));
  await page.evaluate(() => KN.capture.learn("ナンプラー", "list"));
  t.check("覚えた言葉は、その行き先",
    await page.evaluate(() => KN.capture.guess("ナンプラー", KN.capture.ctx()).dest === "list"));

  /* ---- やることへ送ったくり返しは、◯週ごとまで持っていく（隔週が毎週にならない） ---- */
  const biweek = await page.evaluate(() => {
    const r = KN.capture.toTodo("隔週月曜 ゴミ出し");
    const out = r && { title: r.title, repeat: r.repeat, days: r.repeatDays, weeks: r.repeatWeeks };
    if (r) KN.store.removeTodo(r.id);
    return out;
  });
  t.check("「隔週月曜 ゴミ出し」は二週ごとの月曜", biweek && biweek.title === "ゴミ出し" && biweek.repeat === "weekly"
    && same(biweek.days, [1]) && biweek.weeks === 2, JSON.stringify(biweek));

  /* ---- 受け箱：@ 印は行き先を推す・印なしは買うもの・「と」 ---- */
  let box = [];
  let ver = 1;
  await page.route("https://relay.invalid/**", (route) => {
    const u = new URL(route.request().url());
    const head = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "X-Kn-Ver, X-Kn-Parts, X-Kn-Inbox",
      "X-Kn-Ver": String(ver), "X-Kn-Inbox": "1",
    };
    if (u.searchParams.get("since") === String(ver)) return route.fulfill({ status: 204, headers: head, body: "" });
    const parts = ["steps=1"];
    if (box.length) parts.push(["kn-inbox"].concat(box.map((b) => JSON.stringify(b))).join("\n"));
    return route.fulfill({ status: 200, headers: head, body: parts.join(SEP) });
  });
  box = [
    { at: 2000, text: "@明日10時 歯医者の予約" },
    { at: 2001, text: "@卵を買う" },
    { at: 2002, text: "牛乳と洗剤" },
    { at: 2003, text: "とうもろこし" },
    { at: 2004, text: "@田中さんに電話" },
    { at: 2005, text: "@@卵を買う" },
    { at: 2006, text: "＠＠明日9時 散髪" },
  ];
  ver = 2006;
  await page.evaluate((u) => KN.healthRelay.setUrl(u), FAKE);
  await page.waitForFunction(() => Number(KN.store.get().settings.relayInboxAt) === 2006, null, { timeout: 5000 })
    .catch(() => {});
  const after = await page.evaluate(() => {
    const s = KN.store.get();
    return {
      items: s.items.filter((i) => !i.checked).map((i) => (s.products.find((p) => p.id === i.productId) || {}).name),
      todos: s.todos.map((x) => ({ title: x.title, time: x.time, due: x.due })),
      today: KN.util.todayKey(),
    };
  });
  const names = after.items;
  t.check("印なし「牛乳と洗剤」は二つ、「とうもろこし」は一つ",
    ["牛乳", "洗剤", "とうもろこし"].every((n) => names.includes(n)) && !names.includes("牛乳と洗剤"), JSON.stringify(names));
  t.check("@「卵を買う」は買うものの「卵」", names.includes("卵"), JSON.stringify(names));
  const yoyaku = after.todos.find((x) => /歯医者/.test(x.title));
  t.check("@「明日10時 歯医者の予約」はやること 10:00", yoyaku && yoyaku.time === "10:00", JSON.stringify(after.todos));
  const tel = after.todos.find((x) => /田中/.test(x.title));
  t.check("@ で推せない字は、今日のやること", tel && tel.due === after.today, JSON.stringify(after.todos));
  t.check("@@「卵を買う」は推さずにやること", after.todos.some((x) => /卵/.test(x.title)), JSON.stringify(after.todos));
  const cut = after.todos.find((x) => /散髪/.test(x.title));
  t.check("＠＠「明日9時 散髪」はやること 9:00", cut && cut.time === "09:00", JSON.stringify(after.todos));

  /* ---- 今日の筆：種類を選ばずに書く紙（思考のホーム。docs/thinking.md）。席1 の＋は日記の紙（11月24日に戻した） ---- */
  await tab("archive");
  t.check("席1 に＋がある", await page.evaluate(() => !!document.querySelector("#dock .add-fab")));
  const memoBefore = await page.evaluate(() => JSON.stringify(KN.store.dayLog(KN.util.todayKey()) || null));
  await pen(page);
  await page.waitForTimeout(700);
  const d = await page.evaluate(() => {
    const s = [...document.querySelectorAll(".sheet.is-open")].pop();
    const r = s && s.getBoundingClientRect(), m = s && s.querySelector(".js-memo");
    return {
      menu: !!document.querySelector(".fab-menu"),
      n: document.querySelectorAll(".sheet.is-open").length,
      pick: !!(s && s.querySelector(".js-pick, .arc-pick-b, .arc-pick-diary")),
      rec: !!s && /記録を書く/.test(s.textContent),
      focused: !!m && (document.activeElement === m || document.activeElement.classList.contains("js-good")),
      // 透ける灰の地（rgba）ではなく、塗りきった地
      card: !!s && s.classList.contains("is-card") && /^rgb\(/.test(getComputedStyle(s).backgroundColor),
      bottomGap: r ? Math.round(innerHeight - r.bottom) : -1,
      memoTall: !!m && m.getBoundingClientRect().height > innerHeight / 2,
    };
  });
  t.check("筆で二択は出ない", !d.menu);
  t.check("筆で書く紙が開く（種類の札・記録の紙は出ない）", d.n === 1 && !d.pick && !d.rec, JSON.stringify(d));
  t.check("書く紙は欄にカーソル", d.focused);
  t.check("書く紙は塗りきった一枚（窓の底に着く）", d.card && d.bottomGap === 0, JSON.stringify({ card: d.card, gap: d.bottomGap }));
  t.check("書く欄は紙の半分より高い", d.memoTall);
  await page.evaluate(() => document.querySelectorAll(".sheet.is-open .js-close").forEach((b) => b.click()));
  await page.waitForTimeout(500);
  const shut = await page.evaluate(() => ({ log: JSON.stringify(KN.store.dayLog(KN.util.todayKey()) || null),
    entries: KN.store.get().archive.entries.length }));
  t.check("何も打たずに閉じれば、記録も日記も増えない", shut.entries === 0 && shut.log === memoBefore, JSON.stringify(shut));

  /* ---- ＋の行き先の札を開いたまま席を移る（キーボードの ←→・通知の道。外を押さない） ----
     札を閉じずに器を組み直すと `.dock.is-menu`（帯の上の全幅が指を受ける）が残り、次の一押しを食べていた。 */
  await tab("diet");
  await page.click("#dock .js-open-add");
  await page.waitForTimeout(100);
  const opened = await page.evaluate(() => !!document.querySelector("#dock .fab-menu"));
  await tab("todo");
  const left = await page.evaluate(() => ({ menu: document.getElementById("dock").classList.contains("is-menu"),
    stale: !!document.querySelector(".fab-menu") }));
  t.check("＋の札を開いたまま席を移ると、札も器の受けも残らない", opened && !left.menu && !left.stale, JSON.stringify({ opened, ...left }));

  t.check("ページのエラーなし", errors.length === 0, errors.join("\n"));
  await browser.close();
  t.done();
})();
