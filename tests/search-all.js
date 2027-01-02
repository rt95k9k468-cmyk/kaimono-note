/* ぜんぶをさがす（docs/screens-nav.md「さがす」）。

   前半は表：過去の日付の言葉（pastWhen。9月28日に止めて読む。先の月は読まない）と、
   探し方（find：いまの席が先頭・やることは近い順で済んだものも・買うものと価格は別の組・日記の本文・
   食べたもの・本文が読めない日は本文を探さず一言・記録は増えない）。
   後半は画面：どの席でも同じ一枚（席の中身は伏せる・5行と「ほか◯件」・題は言葉の線から）・右の丸と＋は押した行が残り、
   もう一度で戻る・行を押せばその日・その一件・日付の言葉で archive のその月へ・消すと元の姿へ・絵文字なし。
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
      list: pick(fromList), todo: pick(fromTodo), first: fromList.groups.slice(0, 2).map((g) => g.id + (g.here ? "*" : "")).join(),
      order: fromTodo.groups.map((g) => g.id), set: KN.searchAll.find("バックアップ", "todo").settings.map((x) => x.path.join("/")), none: none.total, off: pick(off), offNote: off.bodyNote,
      done: (fromList.groups.find((g) => g.id === "todo") || { rows: [] }).rows.map((x) => [x.title, x.sub, !!x.day, x.check.on].join("|")).join("/"),
      dailyRow: daily && daily.rows[0].title,
      after: JSON.stringify(KN.store.get()).length, before,
    };
  });
  const has = (arr, id) => arr.some((x) => x[0] === id);
  t.check("買うものから：やること・daily・からだ（買うものは数えない）",
    has(r.list, "todo") && has(r.list, "daily") && has(r.list, "body") && !has(r.list, "shop"), JSON.stringify(r.list));
  t.check("いまの席（買うもの）が先頭に、次に価格", r.first === "shop*,price", r.first);
  t.check("並びは いまの席 → 帯の順", r.order.join() === "todo,daily,shop,price,body", r.order.join());
  t.check("設定の入口：バックアップ → 控え", r.set.join() === "keep", r.set.join());
  t.check("やることは済んだものも（日付の無いものが先、済んだものは後ろ）", r.done === "しおかぜ公園||false|false/しおかぜの手紙を出す|完了|true|true", r.done);
  t.check("やることから：やることは数えない・品は買うものに1つ、価格に1つ・かなの違いも拾う",
    !has(r.todo, "todo") && ["shop", "price"].every((k) => r.todo.some((x) => x[0] === k && x[1] === 1)), JSON.stringify(r.todo));
  t.check("日記の本文の当たった前後", typeof r.dailyRow === "string" && r.dailyRow.includes("しおかぜ"), r.dailyRow);
  t.check("無ければ0件", r.none === 0);
  t.check("本文が読めない日は本文を探さず、一言", !has(r.off, "daily") && r.offNote === "off", JSON.stringify([r.off, r.offNote]));
  t.check("探しても記録は変わらない", r.before === r.after);
  const near = await page.evaluate(() => {
    const S = KN.store, U = KN.util, at = (n) => (n == null ? null : U.shiftDay(U.todayKey(), n));
    [[9, "九日先"], [-3, "三日前"], [null, "日付なし"], [1, "明日の昼", "12:00"], [1, "明日の朝", "08:00"], [0, "今日"]].forEach(([n, title, time]) => S.addTodo({ title: `ちかみち ${title}`, due: at(n), time }));
    S.toggleTodo(S.addTodo({ title: "ちかみち 済み", due: at(0) }).id);
    for (let i = 0; i < 37; i++) S.addTodo({ title: `なみうちの用事 ${i + 1}`, due: at(i) });
    return KN.searchAll.find("ちかみち", "todo").groups[0].rows.map((x) => x.title.slice(5)).join();
  });
  t.check("daily は今日に近い順（過ぎたものも）→ 日付の無いもの → 済んだもの", near === "今日,明日の朝,明日の昼,三日前,九日先,日付なし,済み", near);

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
  /* どの席でも同じ一枚：いまの席が先頭、ほかの席は帯の順。席の中身（札・面の列・棚の札）は伏せ、題は言葉の線（x=72）から細い字で。 */
  const WANT = { todo: "daily2,archive1,買うもの1,価格1,health1", list: "買うもの1,価格1,archive1,daily2,health1", prices: "価格1,買うもの1,archive1,daily2,health1",
    archive: "archive1,daily2,買うもの1,価格1,health1", social: "archive1,daily2,買うもの1,価格1,health1", diet: "health1,archive1,daily2,買うもの1,価格1", notes: "archive1,daily2,買うもの1,価格1,health1" };
  const faces = {};
  for (const scr of Object.keys(WANT)) {
    await page.evaluate((x) => KN.app.showScreen(x), scr);
    await page.waitForTimeout(350);
    await typeIn(scr, "しおかぜ");
    faces[scr] = await page.evaluate((scr) => {
      const root = document.querySelector(`#screen-${scr}`), vis = (e) => e.getClientRects().length > 0, x0 = root.getBoundingClientRect().left;
      const stack = root.querySelector(".search-wrap").parentElement, rows = [...root.querySelectorAll(".sa-row")].filter(vis);
      return { heads: [...root.querySelectorAll(".sa-head")].filter(vis).map((e) => e.textContent.trim()).join(),
        else: [...stack.children].filter((e) => vis(e) && !e.matches(".search-wrap") && !e.querySelector(".sa-rows")).map((e) => e.className),
        x: [...new Set(rows.map((r) => Math.round(r.querySelector(".sa-title").getBoundingClientRect().left - x0)))].join(), w: [...new Set(rows.map((r) => getComputedStyle(r.querySelector(".sa-title")).fontWeight))].join(),
        lead: rows.every((r) => r.querySelector(".sa-lead").childElementCount === 1), wide: root.querySelector(".sa-in").scrollWidth <= root.clientWidth,
        end: ((sc, h) => { sc.scrollTop = 1e6; const d = document.querySelector("#tabbar").getBoundingClientRect().top - rows[rows.length - 1].getBoundingClientRect().bottom; return sc.scrollHeight > h && d >= 16; })(KN.app.scrollerOf(root), KN.app.scrollerOf(root).clientHeight) };
    }, scr);
    await page.click(`#screen-${scr} .js-search-clear`);
    await page.waitForTimeout(120);
    faces[scr].gone = await page.evaluate((scr) => !document.querySelector(`#screen-${scr} .sa-in, #screen-${scr} .is-found`), scr);
  }
  const odd = Object.keys(WANT).filter((k) => faces[k].heads !== WANT[k] || faces[k].else.length || faces[k].x !== "72" || faces[k].w !== "400" || !faces[k].lead || !faces[k].wide || !faces[k].end || !faces[k].gone);
  t.check("七つの面のどこでも同じ一枚（並び・伏せた中身・言葉の線・細い題・左の列に日か絵・終わりの行は帯の上・消すと元の姿）", !odd.length, JSON.stringify(odd.map((k) => [k, faces[k]])));
  await page.evaluate(() => KN.app.showScreen("todo"));
  await page.waitForTimeout(350);

  /* 5行ずつ。残りは紙で（30行ずつ足す）。 */
  await typeIn("todo", "なみうち");
  const five = await page.$eval("#screen-todo .sa-in", (e) => [e.querySelectorAll(".sa-row").length, e.querySelector(".sa-more").textContent.trim()].join());
  await page.click("#screen-todo .sa-in .sa-more");
  await page.waitForSelector(".sheet .sa", { state: "visible" });
  await page.waitForTimeout(350);
  const inSheet = () => page.$eval(".sheet .sa", (e) => [e.querySelectorAll(".sa-row").length, (e.querySelector(".sa-more") || { textContent: "" }).textContent.trim()].join());
  const s30 = await inSheet();
  await page.$eval(".sheet .sa-more", (b) => b.click());
  const s37 = await inSheet();
  t.check("その場に5行と「ほか◯件」、紙では30行ずつ", five === "5,ほか 32件" && s30 === "30,ほか 7件" && s37 === "37,", [five, s30, s37].join(" / "));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);

  /* 右の手：押した行は押した所に残り、もう一度で戻る。 */
  const hands = await page.evaluate(async () => {
    const S = KN.store, wait = (ms) => new Promise((r) => setTimeout(r, ms)), box = document.querySelector("#screen-todo .js-search"), out = {};
    const type = async (v) => { box.value = v; box.dispatchEvent(new Event("input", { bubbles: true })); await wait(400); };
    const press = async (place, css, read) => {
      const b = document.querySelector(`#screen-todo .sa-in [data-place="${place}"] ${css}`), row = b.closest(".sa-row"), at = () => [...document.querySelectorAll("#screen-todo .sa-in .sa-row")].indexOf(row);
      const was = at(), a = read(); b.click(); await wait(1900); const c = read(), stays = at() === was; b.click(); await wait(1900);
      return [a, c, read(), stays && at() === was].join();
    };
    await type("ちかみち 今日"); out.todo = await press("todo", ".check", () => S.get().todos.find((x) => x.title === "ちかみち 今日").done);
    await type("しおかぜ");
    const item = (n) => S.get().items.find((i) => S.getProduct(i.productId).name === n);
    out.shop = await press("shop", ".check", () => item("しおかぜ茶").checked);
    out.price = await press("price", ".sa-add", () => !!item("しおかぜ塩"));
    await type("");
    document.querySelectorAll(".toast").forEach((x) => x.remove());
    return out;
  });
  t.check("丸と＋：押した拍に書き、行はその場に残り、もう一度で戻る（やること・買うもの・価格）", Object.values(hands).every((x) => x === "false,true,false,true"), JSON.stringify(hands));

  /* 暦の日・いまの席をもう一度で、さがすを終える。 */
  const ends = {};
  for (const [k, css] of [["暦の日", "#head .cal-day:not([aria-current])"], ["席をもう一度", '.tab[data-tab="todo"]']]) {
    await typeIn("todo", "しおかぜ");
    await page.evaluate((c) => [...document.querySelectorAll(c)].find((x) => x.getClientRects().length).click(), css);
    await page.waitForTimeout(500);
    ends[k] = await page.evaluate(() => !document.querySelector("#screen-todo .sa-in") && document.querySelector("#screen-todo .search-wrap").hidden && !!document.querySelector("#screen-todo .tl-sheet").offsetHeight);
  }
  t.check("暦の日・いまの席をもう一度で、さがすを終える（席の中身が見える）", Object.values(ends).every(Boolean), JSON.stringify(ends));
  await page.evaluate(() => KN.screens.todo.goDay(KN.util.todayKey()));

  /* 紙も同じ並び。 */
  await page.evaluate(() => KN.searchAll.open("しおかぜ", "todo"));
  await page.waitForSelector(".sheet .sa", { state: "visible" });
  await page.waitForTimeout(350);
  const sh = await page.evaluate(() => {
    const s = [...document.querySelectorAll(".sheet")].pop();
    return { title: s.querySelector(".sheet-title").textContent.trim(),
      heads: [...s.querySelectorAll(".sa-head")].map((e) => e.textContent.trim()), text: s.textContent };
  });
  t.check("紙の題", sh.title === "「しおかぜ」の検索結果", sh.title);
  t.check("紙も同じ並び（いまの席が先頭）", sh.heads.join() === WANT.todo, sh.heads.join());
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
  const dayRows = await page.$$eval('#screen-todo .sa-in [data-place="when"] .sa-row', (bs) => bs.map((b) => [".sa-title", ".sa-sub"].map((q) => b.querySelector(q).textContent)));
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

  // 品の行は、どの席からでもその品の紙がその場で開く（席は移らない）。日付の無い用事も紙。
  await page.evaluate(() => KN.app.showScreen("archive"));
  await page.waitForTimeout(500);
  const opens = {};
  for (const [place, word] of [["shop", "しおかぜ茶"], ["todo", "しおかぜ公園"]]) {
    await page.evaluate(() => KN.app.showScreen("archive"));
    await page.waitForTimeout(350);
    await typeIn("archive", word);
    await page.click(`#screen-archive .sa-in .sa-group[data-place="${place}"] .sa-hit`);
    await page.waitForSelector(".sheet.is-open", { timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(400);
    opens[place] = await page.evaluate((w) => [KN.app.activeScreen(), !!document.querySelector(".sheet.is-open") && ([...document.querySelectorAll(".sheet.is-open input, .sheet.is-open textarea")].some((e) => e.value === w) || document.querySelector(".sheet.is-open").textContent.includes(w))].join(), word);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
  }
  t.check("品の行はその場で品の紙、日付の無い用事の行は用事の紙", opens.shop === "archive,true" && opens.todo === "todo,true", JSON.stringify(opens));

  // からだの行 → その日のダイエット
  await page.evaluate(() => KN.app.showScreen("list"));
  await page.waitForTimeout(400);
  await typeIn("list", "しおかぜ");
  await page.click('#screen-list .sa-in .sa-group[data-place="body"] .sa-row');
  await page.waitForTimeout(700);
  const g3 = await page.evaluate(() => ({ active: KN.app.activeScreen(), day: KN.screens.diet.day() }));
  t.check("からだの行でその日のダイエットへ", g3.active === "diet" && g3.day === setup.meal, JSON.stringify(g3));

  // 消すと元の姿へ（さがしたまま離れて戻っても、結果が出ている）
  await page.evaluate(() => KN.app.showScreen("list"));
  await page.waitForTimeout(400);
  const back0 = await page.$$eval("#screen-list .sa-in .sa-row", (x) => x.length);
  await page.click("#screen-list .js-search-clear");
  await page.waitForTimeout(300);
  t.check("離れて戻っても結果のまま、窓を消すと元の姿へ", back0 > 0 && await page.evaluate(() => !document.querySelector("#screen-list .sa-in") && !!document.querySelector("#screen-list .item-wrap").offsetHeight));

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
    await type("ぎゅう"); const rows = [...document.querySelectorAll('#screen-list .sa-in [data-place="shop"] .sa-title')].map((x) => x.textContent.trim()).join();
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
  t.check("ノートの行の抜粋も、当たった前後", await page.$eval('#screen-notes .sa-in [data-place="notes"] .sa-sub mark', (m) => m.textContent).catch(() => "") === W);
  t.check("ノートの結果は、題で当たったものが先。どちらも左の列の日の新しい順", await page.evaluate((w) => {
    const N = KN.notes, put = (id, title, body, d) => N.put({ ...N.draft(), id, title, body, createdAt: new Date(2026, 5, d, 9).toISOString() });
    put("ord1", `${w}の地図`, "", 1); put("ord2", "道順", w, 9); put("ord3", `${w}の宿`, "", 5); put("ord4", "荷物", w, 3);
    const r = KN.searchAll.find(w, "notes").groups[0].rows.map((x) => x.go.note).filter((x) => /^ord/.test(x));
    return r.join(" ");
  }, W) === "ord3 ord1 ord2 ord4");
  await page.click("#screen-notes .js-search-clear");
  await page.evaluate(() => KN.app.showScreen("diet"));
  await wait(500);
  await typeIn("diet", W);
  await page.click('#screen-diet .sa-in [data-place="body"] .sa-row');
  await wait(700);
  t.check("食事：その枠の字が見える所に（字は残る）", await seen('#screen-diet .diet-slot[data-slot="dinner"]') && await page.$eval("#screen-diet .js-search", (e) => e.value) === W);
  await page.click("#screen-diet .js-search");
  await wait(500);
  t.check("欄を押すと、結果へ戻る", await page.$$eval('#screen-diet .sa-in [data-place="body"] .sa-row', (b) => b.length) === 1);
  await page.click('#screen-diet .sa-in [data-place="todo"] .sa-hit');
  await wait(900);
  t.check("用事のメモ：その用事の紙が開く", await page.evaluate((w) => [...document.querySelectorAll(".sheet .js-memo, .sheet textarea")].some((x) => (x.value || x.textContent).includes(w)), W));

  t.check("ページのエラーなし", !errors.length, errors.join(" / "));
  await browser.close();
  t.done();
})();
