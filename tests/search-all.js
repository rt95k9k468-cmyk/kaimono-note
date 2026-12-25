/* ぜんぶをさがす（docs/roadmap.md の R8）。

   前半は表：過去の日付の言葉（pastWhen。9月28日に止めて読む。先の月は読まない）と、
   探し方（find：いまのタブの場所は数えない・やることは済んだものも・品物・日記の本文・
   積み上げ・食べたもの・本文が読めない日は本文を探さず一言・記録は増えない）。
   後半は画面：タブの中の絞り込みはそのまま・窓の下に「ほかの場所に◯件」・押すと紙・
   daily の行でその日へ・品物の行で買うものの窓に同じ字・日付の言葉で archive のその月へ・
   消すと一行も消える・絵文字なし。
   日記の本文は試験用の無難な字だけ（「しおかぜ」）。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/search-all.js */
const { open, checker } = require("./lib");

const t = checker("search-all");
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

(async () => {
  const { browser, page, errors } = await open();

  /* ---- 過去の日付の言葉 ---- */
  const w = await page.evaluate(() => {
    const now = new Date(2026, 8, 28);
    const cases = ["2025年9月", "2025/9", "２０２５年９月", "去年の夏", "去年の9月", "先月", "9月", "10月",
      "今年の冬", "去年の冬", "おととし", "2024年", "2027年1月", "今年の12月", "明日", "来週", "牛乳", "夏"];
    const o = {};
    cases.forEach((c) => { const r = KN.searchAll.pastWhen(c, now); o[c] = r ? r.ym : null; });
    return o;
  });
  const want = {
    "2025年9月": "2025-09", "2025/9": "2025-09", "２０２５年９月": "2025-09", "去年の夏": "2025-06",
    "去年の9月": "2025-09", "先月": "2026-08", "9月": "2026-09", "10月": "2025-10", "今年の冬": "2026-01",
    "去年の冬": "2025-12", "おととし": "2024-01", "2024年": "2024-01", "2027年1月": null, "今年の12月": null,
    "明日": null, "来週": null, "牛乳": null, "夏": null,
  };
  Object.keys(want).forEach((k) => t.check(`日付の言葉「${k}」→ ${want[k]}`, w[k] === want[k], w[k]));

  /* ---- 日の言葉（daysWhen。2026年12月23日 水曜に止めて読む。前の日が先） ---- */
  const DAYS = {
    "2024年5月3日": "2024-05-03", "2024/5/3": "2024-05-03", "５月３日": "2026-05-03 2027-05-03", "12/25": "2025-12-25 2026-12-25", "12/23": "2026-12-23",
    "2/29": "2024-02-29 2028-02-29", "31日": "2026-10-31 2026-12-31", "去年の5/3": "2025-05-03", "来年の3月4日": "2027-03-04", "きのう": "2026-12-22", "明日": "2026-12-24",
    "3日前": "2026-12-20", "2週間前": "2026-12-09", "1年前の今日": "2025-12-23", "去年の今日": "2025-12-23", "先週の金曜": "2026-12-18", "今週の月曜": "2026-12-21",
    "来週の木曜": "2026-12-31", "金曜": "2026-12-18 2026-12-25", "来月10日": "2027-01-10", "2月30日": "", "13/40": "", "牛乳": "", "10時": "", "毎週金曜": "", "9月": "", "去年の夏": "",
  };
  const dw = await page.evaluate((ks) => ks.map((k) => KN.searchAll.daysWhen(k, new Date(2026, 11, 23)).join(" ")), Object.keys(DAYS));
  const miss = Object.keys(DAYS).filter((k, i) => dw[i] !== DAYS[k]).map((k) => `${k}→${dw[Object.keys(DAYS).indexOf(k)]}`);
  t.check(`日の言葉 ${Object.keys(DAYS).length}（年の無い日は前のと次の二つ・無い日は出さない）`, !miss.length, miss.join(" ／ "));

  /* ---- 探し方 ---- */
  const setup = await page.evaluate(() => {
    const S = KN.store, U = KN.util;
    const today = U.todayKey();
    const past = U.shiftDay(today, -40);
    const done = S.addTodo({ title: "しおかぜの手紙を出す", due: U.shiftDay(today, -3) });
    S.toggleTodo(done.id);
    S.addTodo({ title: "しおかぜ公園", due: null });
    S.addTodo({ title: "関係ない用事", due: today });
    const p = S.addProduct({ name: "しおかぜ茶" });
    S.addItem(p.id);
    S.addProduct({ name: "しおかぜ塩" });
    S.setDayLog(past, { memo: "テスト用の一行。しおかぜの道を歩いた。" });
    S.addMeal({ day: U.shiftDay(today, -2), slot: "lunch", items: [{ name: "しおかぜ定食", kcal: 500 }] });
    return { today, past, meal: U.shiftDay(today, -2) };
  });
  const r = await page.evaluate(() => {
    const before = JSON.stringify(KN.store.get()).length;
    const pick = (res) => res.groups.filter((g) => !g.here).map((g) => [g.id, g.rows.length]);
    const fromList = KN.searchAll.find("しおかぜ", "list");
    const fromTodo = KN.searchAll.find("シオカゼ", "todo");
    const none = KN.searchAll.find("ぜったいにない字", "todo");
    const real = KN.diaryIdb.body;
    KN.diaryIdb.body = () => "off";
    const off = KN.searchAll.find("しおかぜ", "todo");
    KN.diaryIdb.body = real;
    const daily = fromTodo.groups.find((g) => g.id === "daily");
    return {
      list: pick(fromList), todo: pick(fromTodo), first: fromList.groups[0] && [fromList.groups[0].id, fromList.groups[0].here],
      order: fromTodo.groups.map((g) => g.id), set: KN.searchAll.find("バックアップ", "todo").settings.map((x) => x.path.join("/")), none: none.total, off: pick(off), offNote: off.bodyNote,
      done: (fromList.groups.find((g) => g.id === "todo") || { rows: [] }).rows.map((x) => x.sub),
      dailyRow: daily && daily.rows[0].title,
      after: JSON.stringify(KN.store.get()).length, before,
    };
  });
  const has = (arr, id) => arr.some((x) => x[0] === id);
  t.check("買うものから：やること・daily・からだ（買うものは数えない）",
    has(r.list, "todo") && has(r.list, "daily") && has(r.list, "body") && !has(r.list, "shop"), JSON.stringify(r.list));
  t.check("いまの席（買うもの）が先頭に", JSON.stringify(r.first) === '["shop",true]', JSON.stringify(r.first));
  t.check("並びは いまの席 → 帯の順（daily・tasks・shopping・health）", r.order.join() === "todo,daily,shop,body", r.order.join());
  t.check("設定の入口：バックアップ → 控え", r.set.join() === "keep", r.set.join());
  t.check("やることは済んだものも（と日付の無いもの）", r.done.length === 2 && r.done.some((x) => x.includes("完了"))
    && r.done.some((x) => x.includes("日付なし")), JSON.stringify(r.done));
  t.check("やることから：やることは数えない・品物は2つ・かなの違いも拾う",
    !has(r.todo, "todo") && r.todo.some((x) => x[0] === "shop" && x[1] === 2), JSON.stringify(r.todo));
  t.check("日記の本文の当たった前後", typeof r.dailyRow === "string" && r.dailyRow.includes("しおかぜ"), r.dailyRow);
  t.check("無ければ0件", r.none === 0);
  t.check("本文が読めない日は本文を探さず、一言", !has(r.off, "daily") && r.offNote === "off", JSON.stringify([r.off, r.offNote]));
  t.check("探しても記録は変わらない", r.before === r.after);

  /* ---- 画面 ---- */
  await page.evaluate(() => KN.app.showScreen("todo"));
  await page.waitForTimeout(500);
  const typeIn = async (scr, text) => {
    const hidden = await page.$eval(`#screen-${scr} .js-search-wrap`, (e) => e.hidden);
    if (hidden) await page.click("#head .js-search-btn");
    await page.waitForTimeout(300);
    await page.fill(`#screen-${scr} .js-search`, text);
    await page.waitForTimeout(450);
  };
  await typeIn("todo", "しおかぜ");
  const h = await page.evaluate(() => [...document.querySelectorAll("#screen-todo .sa-hint .sa-link")]
    .filter((b) => b.offsetWidth).map((b) => b.textContent.trim() + (b.classList.contains("is-here") ? "*" : "")));
  t.check("窓の下の札：いまの席 → ほかの席（品物2・daily1・からだ1）", h.join() === "daily2*,archive1,買うもの2,health1", h.join());
  await page.click('#screen-todo .sa-seat[data-place="shop"]');
  await page.waitForSelector(".sheet .sa", { state: "visible" });
  await page.waitForTimeout(350);
  const sh = await page.evaluate(() => {
    const s = [...document.querySelectorAll(".sheet")].pop();
    return { title: s.querySelector(".sheet-title").textContent.trim(),
      heads: [...s.querySelectorAll(".sa-head")].map((e) => e.textContent.trim()), text: s.textContent };
  });
  t.check("紙の題", sh.title === "「しおかぜ」の検索結果", sh.title);
  t.check("紙も同じ並び（いまの席が先頭）", sh.heads.join() === "daily2,archive1,買うもの2,health1", sh.heads.join());
  t.check("絵文字なし", !EMOJI.test(sh.text));
  await page.click('.sheet .sa-group[data-place="daily"] .sa-row');
  await page.waitForTimeout(700);
  const g1 = await page.evaluate(() => ({ active: KN.app.activeScreen(), day: KN.screens.archive.day() }));
  t.check("daily の行でその日の daily へ", g1.active === "archive" && g1.day === setup.past, JSON.stringify(g1));

  // daily から日付の言葉
  await typeIn("archive", "2025年9月");
  const when = await page.$eval('#screen-archive .sa-in [data-place="when"] .sa-row', (b) => b.textContent.replace(/\s+/g, "")).catch(() => null);
  t.check("日付の言葉でその月への行（archive のその月へ）", when === "2025年9月archiveでこの月を開く", when);
  await page.click('#screen-archive .sa-in [data-place="when"] .sa-row');
  await page.waitForTimeout(600);
  t.check("daily のその月（1日）へ（窓は閉じて、その日が見える）", await page.evaluate(() => KN.screens.archive.day() === "2025-09-01"
    && !document.querySelector("#screen-archive .sa-in") && document.querySelector("#screen-archive .js-search-wrap").hidden));

  /* 日の言葉：daily では次の日が先で、その日の用事の名を添える（一度押せばその日）。過ぎた日は archive、からだの席ならからだ。 */
  const far = await page.evaluate(() => { const U = KN.util, d = U.shiftDay(U.todayKey(), 40); KN.store.addTodo({ title: "先の約束", due: d }); KN.store.addTodo({ title: "朝の用事", due: d, time: "09:30" }); KN.store.addTodo({ title: "済んだ用事", due: d, done: true, doneAt: new Date().toISOString() }); return { d, md: `${+d.slice(5, 7)}/${+d.slice(8)}` }; });
  await page.evaluate(() => KN.app.showScreen("todo"));
  await typeIn("todo", far.md);
  const dayRows = await page.$$eval('#screen-todo .sa-in [data-place="when"] .sa-row', (bs) => bs.map((b) => [...b.children].map((x) => x.textContent)));
  t.check("daily で日を打つと、次のその日（用事の名つき）→ 前のその日", dayRows.length === 2 && dayRows[0][1] === "9:30 朝の用事・先の約束" && dayRows[1][1] === "archive でこの日を開く", JSON.stringify(dayRows));
  await page.click('#screen-todo .sa-in [data-place="when"] .sa-row');
  await page.waitForTimeout(700);
  const landed = await page.evaluate(() => [KN.app.activeScreen(), KN.screens.todo.day(), !!document.querySelector("#screen-todo .sa-in")]);
  t.check("押すと daily のその日へ（窓は閉じる）", landed[0] === "todo" && landed[1] === far.d && !landed[2], JSON.stringify([landed, far]));
  await page.evaluate(() => KN.app.showScreen("diet"));
  await typeIn("diet", "3日前");
  await page.click('#screen-diet .sa-in [data-place="when"] .sa-row');
  await page.waitForTimeout(700);
  const body3 = await page.evaluate(() => [KN.app.activeScreen(), KN.util.dayShare.get(), KN.util.shiftDay(KN.util.todayKey(), -3)]);
  t.check("からだの席で「3日前」は、からだのその日", body3[0] === "diet" && body3[1] === body3[2], JSON.stringify(body3));

  // いまの席に無い字は、ほかの席の当たりをその場に（「見つかりませんでした」と言わない。一度押せば着く）
  await page.evaluate(() => KN.app.showScreen("todo"));
  await page.waitForTimeout(500);
  await typeIn("todo", "しおかぜ茶");
  const inl = await page.evaluate(() => {
    const vis = (e) => !!e && e.getClientRects().length > 0, scr = document.querySelector("#screen-todo");
    return { rows: [...scr.querySelectorAll(".sa-in .sa-row .sa-title")].filter(vis).map((e) => e.textContent.trim()),
      none: [...scr.querySelectorAll(".empty.is-quiet")].some(vis), seats: scr.querySelectorAll(".sa-seat").length };
  });
  t.check("いまの席に無ければ、ほかの席の当たりをその場に並べる", inl.rows.join() === "しおかぜ茶" && !inl.none && !inl.seats, JSON.stringify(inl));
  await page.click("#screen-todo .sa-in .sa-row");
  await page.waitForTimeout(600);
  t.check("その行を一度押せば着く", await page.evaluate(() => KN.app.activeScreen() === "list" && document.querySelector("#screen-list .js-search").value === "しおかぜ茶"));
  await page.click("#screen-list .js-search-clear");
  await page.evaluate(() => KN.app.showScreen("todo"));
  await page.waitForTimeout(400);
  await page.click("#screen-todo .js-search-clear");
  await page.waitForTimeout(300);
  t.check("消すと元の姿へ", await page.evaluate(() => !document.querySelector("#screen-todo .sa-in, #screen-todo .is-found")));

  // archive（画面を絞らない席）は、いつもその場に並べる → 品物の行で、買うものの窓に同じ字
  await page.evaluate(() => KN.app.showScreen("archive"));
  await page.waitForTimeout(500);
  await typeIn("archive", "しおかぜ");
  await page.click('#screen-archive .sa-in .sa-group[data-place="shop"] .sa-row');
  await page.waitForTimeout(700);
  const g2 = await page.evaluate(() => ({ active: KN.app.activeScreen(),
    q: document.querySelector("#screen-list .js-search").value,
    wrap: !document.querySelector("#screen-list .js-search-wrap").hidden }));
  t.check("品物の行で買うものへ、窓に同じ字", g2.active === "list" && g2.q === "しおかぜ" && g2.wrap, JSON.stringify(g2));

  // からだの行 → その日のダイエット
  await page.click('#screen-list .sa-seat[data-place="body"]');
  await page.waitForSelector(".sheet .sa", { state: "visible" });
  await page.waitForTimeout(350);
  await page.click('.sheet .sa-group[data-place="body"] .sa-row');
  await page.waitForTimeout(700);
  const g3 = await page.evaluate(() => ({ active: KN.app.activeScreen(), day: KN.screens.diet.day() }));
  t.check("からだの行でその日のダイエットへ", g3.active === "diet" && g3.day === setup.meal, JSON.stringify(g3));

  // 消すと一行も消える
  await page.evaluate(() => KN.app.showScreen("list"));
  await page.waitForTimeout(400);
  await page.click("#screen-list .js-search-clear");
  await page.waitForTimeout(300);
  t.check("窓を消すと一行も消える", !(await page.$("#screen-list .sa-hint")));

  /* 閉じる（2026年9月29日、実機で「消す方法がない」）。キーボードを下ろしたあと
     の空の窓も、虫めがね・×のどちらでも閉じる。 */
  const wrapHidden = () => page.$eval("#screen-list .js-search-wrap", (e) => e.hidden);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.waitForTimeout(200);
  t.check("キーボードを下ろした空の窓にも ×（閉じる）が出ている",
    !(await wrapHidden()) && await page.$eval("#screen-list .js-search-clear", (e) => !e.hidden && e.getAttribute("aria-label") === "検索を閉じる"));
  await page.click("#screen-list .js-search-clear");
  await page.waitForTimeout(300);
  t.check("空の窓で × を押すと閉じる", await wrapHidden());
  await page.click("#head .js-search-btn");
  await page.waitForTimeout(300);
  await page.fill("#screen-list .js-search", "しおかぜ");
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(200);
  await page.click("#head .js-search-btn");
  await page.waitForTimeout(300);
  t.check("字が入ったままキーボードを下ろしても、虫めがねで閉じる（字も消える）",
    await wrapHidden() && await page.$eval("#screen-list .js-search", (e) => e.value === ""));
  await page.click("#head .js-search-btn");
  await page.waitForTimeout(300);
  await page.evaluate(() => document.activeElement.blur());
  await page.click("#head .js-search-btn");
  await page.waitForTimeout(300);
  t.check("空の窓も、虫めがねをもう一度押すと閉じる", await wrapHidden());

  /* 設定の入口（X1）：札を押すと、その一枚まで重ねて開く。 */
  await page.click("#head .js-search-btn");
  await typeIn("list", "バックアップ");
  await page.click('#screen-list .sa-in [data-place="set"] .sa-row');
  await page.waitForTimeout(600);
  const st = await page.evaluate(() => ({ a: KN.app.activeScreen(), w: KN.screens.settings.where().map((x) => x.id).join("/") }));
  t.check("設定の行で控えの一枚へ", st.a === "settings" && st.w === "/keep", JSON.stringify(st));

  /* 設定だけに当たるときも「見つかりませんでした」と言わない。人の言い方でも当たる（道はどれも設定の木にある）。 */
  await page.evaluate(() => KN.app.showScreen("todo"));
  await page.waitForTimeout(500);
  await page.click("#head .js-search-btn");
  await typeIn("todo", "文字を大きくしたい");
  const only = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#screen-todo .sa-in [data-place="set"] .sa-title')].map((e) => e.textContent.trim()),
    none: [...document.querySelectorAll("#screen-todo .empty")].filter((e) => e.getClientRects().length).length }));
  t.check("「文字を大きくしたい」で 表示と操作 の行だけ（見つかりませんでした と言わない）", only.rows[0] === "表示と操作" && only.none === 0, JSON.stringify(only));
  const says = { "ダークモード": "表示と操作", "パスコード": "通知とロック", "機種変更": "バックアップ", "目標": "health の設定", "天気": "archive の設定", "一日の始まり": "daily の設定" };
  const got = await page.evaluate((w) => w.map((q) => (KN.searchAll.find(q, "todo").settings[0] || {}).label), Object.keys(says));
  t.check("人の言い方で設定に当たる", got.join() === Object.values(says).join(), got.join());

  /* 変換する前の仮名でも：この端末で打ったときに覚えた読み（KN.yomi）で当たる。さがす窓の変換も覚える。 */
  const y = await page.evaluate(async () => {
    const S = KN.store, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    S.addItem(S.addProduct({ name: "牛乳", categoryId: "c-cold" }).id); S.addTodo({ title: "歯医者の予約" });
    const at = (q) => KN.searchAll.find(q, "archive").groups.flatMap((g) => g.rows.map((x) => x.title)).join();
    const was = at("ぎゅう");
    KN.yomi.learn("牛乳", "ぎゅうにゅう"); KN.yomi.learn("歯医者", "はいしゃ");
    KN.app.showScreen("list"); await wait(400);
    const wrap = document.querySelector("#screen-list .js-search-wrap"), q = wrap.querySelector(".js-search"); wrap.hidden = false;
    const type = async (v) => { q.value = v; q.dispatchEvent(new Event("input")); await wait(400); };
    await type("ぎゅう"); const rows = [...document.querySelectorAll("#screen-list .item-wrap .item-name")].map((x) => x.textContent.trim()).join();
    await type("はいし"); const mark = [...document.querySelectorAll("#screen-list .sa-in mark")].map((x) => x.textContent).join();
    await type("");
    return { was, now: at("ぎゅう"), todo: at("はいし"), one: at("ぎ"), rows, mark, learns: q.hasAttribute("data-yomi") };
  });
  t.check("変換する前の仮名でも当たる（覚えた読み。二字から）", !y.was && y.now === "牛乳" && y.todo === "歯医者の予約" && !y.one && y.rows === "牛乳" && y.mark === "歯医者" && y.learns, JSON.stringify(y));

  /* ---- 着地：当たった字の所まで（js/hits.js） ---- */
  const W = "みさきのあかり";
  await page.evaluate((w) => {
    const S = KN.store, U = KN.util, at = (n) => U.shiftDay(U.todayKey(), n), pad = (n) => Array.from({ length: n }, (_, i) => `ふつうの一行 ${i + 1}`).join("\n");
    S.setDayLog(at(-20), { memo: `08:00\u2060 ${pad(50)}\n${w} を見た。\n${pad(6)}` });
    S.setDayLog(at(-21), { memo: `08:00\u2060 ${w}の話を聞いた。` });
    S.setSlotMemo(at(-20), "dinner", `ごはん ${w}定食`);
    KN.landTodo = S.addTodo({ title: "灯台の本を返す", due: at(3), memo: `${pad(3)}\n${w}の頁に付箋` }).id;
    KN.notes.put({ ...KN.notes.draft(), id: "land1", title: "岬の下調べ", body: `${pad(90)}\n${w}は夕方がよい\n${pad(30)}` });
  }, W);
  const wait = (ms) => page.waitForTimeout(ms);
  const seen = (sel) => page.evaluate(([q, w]) => {
    const el = [...document.querySelectorAll(q)].find((x) => KN.hits.ranges(x, w).length), r = el && KN.hits.ranges(el, w)[0].getBoundingClientRect();
    return !!r && r.height > 0 && r.top > 90 && r.bottom < innerHeight - 60;
  }, [sel, W]);
  const lit = () => page.evaluate(() => (CSS.highlights.get("kn-hit-now") || { size: 0 }).size);
  await page.evaluate(() => KN.app.showScreen("archive"));
  await wait(500);
  await typeIn("archive", W);
  const got2 = await page.$$eval("#screen-archive .sa-in .sa-row", (bs) => bs.map((b) => [b.closest(".sa-group").dataset.place, b.querySelector("mark") ? b.querySelector("mark").textContent : null]));
  t.check("どの席の行にも、当たった字が見える（行の数だけずれない）", got2.length === 5 && got2.every((x) => x[1] === W), JSON.stringify(got2));
  await page.click('#screen-archive .sa-in [data-place="daily"] .sa-row');
  await wait(700);
  t.check("長い日記：畳みが開いて、当たった字が見える所に", await seen("#screen-archive .arc-post-text") && await lit() === 1);
  t.check("同じ席の当たりから着いたら、字は残り結果は伏せる", await page.evaluate((w) => document.querySelector("#screen-archive .js-search").value === w && !document.querySelector("#screen-archive .sa-in"), W));
  await page.click("#head .js-search-btn");
  await wait(500);
  t.check("虫めがねで結果へ戻る（二件目を打ち直さない）", await page.$$eval('#screen-archive .sa-in [data-place="daily"] .sa-row', (b) => b.length) === 2);
  await page.click('#screen-archive .sa-in [data-place="notes"] .sa-row');
  await wait(900);
  t.check("ノート：120行の中の、当たった行が見える所に", await seen(".sheet .js-view") && await lit() === 1);
  await page.keyboard.press("Escape");
  await wait(600);
  await typeIn("notes", W);
  t.check("ノートの一覧の抜粋も、当たった前後", await page.$eval("#screen-notes .note-row .note-x mark", (m) => m.textContent).catch(() => "") === W);
  await page.click("#screen-notes .js-search-clear");
  await page.evaluate(() => KN.app.showScreen("diet"));
  await wait(500);
  await typeIn("diet", W);
  await page.click("#screen-diet .diet-found-row");
  await wait(700);
  t.check("食事：その枠の字が見える所に（字は残る）", await seen('#screen-diet .diet-slot[data-slot="dinner"]') && await page.$eval("#screen-diet .js-search", (e) => e.value) === W);
  await page.click("#screen-diet .js-search");
  await wait(500);
  t.check("欄を押すと、見つかった日の一覧へ戻る", await page.$$eval("#screen-diet .diet-found-row", (b) => b.length) === 1);
  await page.click('#screen-diet .sa-seat[data-place="todo"]');
  await page.waitForSelector(".sheet .sa", { state: "visible" });
  await wait(350);
  await page.click('.sheet .sa-group[data-place="todo"] .sa-row');
  await wait(900);
  t.check("用事のメモ：その用事の紙が開く", await page.evaluate((w) => [...document.querySelectorAll(".sheet .js-memo, .sheet textarea")].some((x) => (x.value || x.textContent).includes(w)), W));

  t.check("ページのエラーなし", !errors.length, errors.join(" / "));
  await browser.close();
  t.done();
})();
