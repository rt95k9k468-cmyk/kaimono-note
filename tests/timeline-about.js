/* 今日の面は絵の升の板（docs/todo-timeline.md の「升」）。
   - 並び：最中（無ければ次の一件が いまの所 に）→ 次 → 星の付いた一件 → 時刻の順の残り → 前日まで・時刻なし → 空き。終日は板の外（面の札のすぐ下の細い一行）
   - 大きさは二つ：いっぱいの低い帯（いま）・3分の1（ほか。次もここで、地が一段濃いだけ）
   - 地の濃さ＝役：いまは塗り、予定は薄い刷り色、やることは沈んだ面、星の一件は墨、過ぎてまだは紙に縁と灰の字
   - どの升にも絵（引けない題は頭の一字）。「ごろ」・長さ・くり返しの印は升に出さない
   - 済ませたものは板の頭に印。空きは30分以上でいちばん手前の一つ
   - 開いたまま時計が進んで始まり・終わりをまたいだら、並び直す
   - 一日の帯は、設定で選んだときだけ。立つのは時刻の決まった用事だけ、字は 6・12・18
   `SHOTS=<置き場>` で撮る。 */
const { open, checker } = require("./lib");

const DAY = "2026-10-29";
const at = (h, m) => new Date(2026, 9, 29, h, m);

/* 板を頭から読む：いまの一行は「―」、空きは「空」、開いた手順は「手」、ほかは題。 */
const read = (page) => page.evaluate(() => {
  const slide = document.querySelector("#screen-todo .day-slide:not(.is-peek)"), list = slide.querySelector(".tl-list"), W = list.getBoundingClientRect().width;
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, h: r.height }; };
  /* 字のかたまりごとに空けて読む（「11:30まで あと 50分」）。 */
  const words = (e) => { if (!e) return ""; const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), out = []; while (w.nextNode()) { const t = w.currentNode.data.trim(); if (t) out.push(t); } return out.join(" "); };
  const say = (sel, el) => words((el || list).querySelector(sel));
  const rows = [...list.querySelectorAll(":scope > .tl-tile")].map((li) => {
    const name = li.querySelector(".item-name"), s = getComputedStyle(name), face = getComputedStyle(li.querySelector(".tl-item"));
    return { title: name.textContent.trim(), cls: li.className, ...box(li), third: Math.round(li.getBoundingClientRect().width / W * 3), text: li.textContent.replace(/\s+/g, " "), bg: face.backgroundColor, size: parseFloat(s.fontSize), color: s.color,
      time: say(".tl-time:not(.is-now)", li), art: !!li.querySelector(".tl-ico svg, .tl-ico .tl-ch, .tl-ico .todo-mark"), chip: say(".tl-chip", li), till: say(".tl-till", li),
      tail: say(".tl-tail", li), subs: say(".tl-subs-chip", li), check: !!li.querySelector(".check"), fav: !!li.querySelector(".tl-fav") };
  });
  const free = list.querySelector(":scope > .tl-free"), strip = slide.querySelector(".day-strip"), run = list.querySelector(".tl-run");
  return { rows, bar: say(":scope > .tl-now"), free: words(free), run: run ? +getComputedStyle(run).getPropertyValue("--run") : null,
    whole: [...slide.querySelectorAll(".tl-whole .tl-row")].map((e) => ({ title: say(".tl-open", e), art: !!say(".tl-ico", e) || !!e.querySelector(".tl-ico svg, .todo-mark"), check: !!e.querySelector(".check"), ...box(e) })),
    tabs: box(document.querySelector("#screen-todo .wk-faces")).b, top: box(list).y,
    marks: [...slide.querySelectorAll(".tl-marks > .tl-mark")].length, markTop: slide.querySelector(".tl-marks") ? box(slide.querySelector(".tl-marks")).b <= box(list).y + 0.5 : null,
    order: [...list.children].map((e) => (e.matches(".tl-now") ? "―" : e.matches(".tl-free") ? "空" : e.matches(".tl-rest") ? "済" : e.matches(".tl-under") ? "手" : e.querySelector(".item-name").textContent.trim())).join(" "),
    bars: strip ? [...strip.querySelectorAll(".strip-b")].map((b) => b.className.replace(/strip-b|\s/g, "")).join() : null,
    stripText: strip ? [...strip.querySelectorAll(".strip-tk span")].map((e) => e.textContent).join() + strip.querySelector(".strip-wrap").textContent.trim() : "",
    stripSay: strip ? strip.querySelector("[aria-label]").getAttribute("aria-label") : "" };
});

(async () => {
  const c = checker("timeline-about");
  const { browser, page, errors } = await open({ before: async (cx, p) => { await p.clock.setFixedTime(at(10, 12)); } });
  await page.evaluate(({ day, was }) => {
    const s = KN.store;
    s.addTodo({ title: "本を返す", due: day });
    s.addTodo({ title: "xyz", due: day, minutes: 60 });
    s.addTodo({ title: "はがきを出す", due: was, minutes: 30 });
    s.addTodo({ title: "町内の掃除", kind: "event", due: day });
    s.addTodo({ title: "朝のしたく", due: day, time: "07:00", minutes: 60, repeat: "daily", subs: [{ title: "着替え" }, { title: "鍵" }] });
    s.addTodo({ title: "児童センターの催し", kind: "event", due: day, time: "10:30", minutes: 60 });
    s.addTodo({ title: "夜のルーティン", due: day, part: "dusk", repeat: "daily", time: "19:00", minutes: 180 });
    const t = s.addTodo({ title: "洗濯", due: day });
    s.update((st) => { const x = st.todos.find((y) => y.id === t.id); x.done = true; x.doneAt = `${day}T10:05:00`; });
    /* 昨日の頁：時刻つきの済みとまだ、時刻なしで 14:20 に済ませたもの。 */
    const put = (o, hm) => { const d = s.addTodo(o); if (hm) s.update((st) => { const x = st.todos.find((y) => y.id === d.id); x.done = true; x.doneAt = new Date(`${was}T${hm}:00`).toISOString(); }); };
    put({ title: "きのうの面談", due: was, time: "13:00", minutes: 60, kind: "event" }, "13:50");
    put({ title: "きのうの買い足し", due: was }, "14:20");
    put({ title: "きのうの体操", due: was, time: "16:00", minutes: 30, kind: "event" });
  }, { day: DAY, was: "2026-10-28" });
  await page.click('.tab[data-tab="todo"]');
  await page.waitForFunction(() => !document.querySelector(".screen.is-m-arrive"), null, { timeout: 5000 });

  let r = await read(page);
  const find = (w) => r.rows.find((x) => x.title.includes(w)) || { cls: "", tail: "", subs: "" };
  c.check("並び：次の一件が いまの所 → 時刻の順 → 前日まで → 時刻なし → 空き",
    r.order === "児童センターの催し 朝のしたく 夜のルーティン はがきを出す xyz 本を返す 空", r.order);
  c.check("最中が無ければ、次の一件がいっぱいの升に立ち、いまの駒・時刻・「あと」を言う", / is-ahead/.test(find("児童").cls) && find("児童").third === 3 && find("児童").chip === "10:12" && find("児童").till === "10:30 あと 18分", JSON.stringify(find("児童")));
  c.check("ほかの升はどれも3分の1で、題は升の中におさまる", r.rows.slice(1).every((x) => x.third === 1), JSON.stringify(r.rows.map((x) => [x.title, x.third])));
  c.check("どの升にも絵。引けない題は頭の一字", r.rows.every((x) => x.art) && await page.evaluate(() => { const e = document.querySelector("#screen-todo .tl-list .tl-ch"); return e.textContent; }) === "x", JSON.stringify(r.rows.map((x) => [x.title, x.art])));
  c.check("時刻は決めたものだけ（時刻なしは空のまま）", r.rows.map((x) => x.time).join() === "10:30,7:00,19:00,,,", r.rows.map((x) => x.time).join());
  c.check("短い空き（30分未満）は言わず、いちばん手前の空きを頭の時刻と長さで。「自動配置」はその升に", r.free === "11:30 空き 7時間30分 自動配置", r.free);
  c.check("済ませたものは板の外、頭に絵の印だけ（数も割合も言わない）", r.marks === 1 && r.markTop && !/洗濯/.test(r.order), JSON.stringify([r.marks, r.markTop]));
  const bg = (w) => find(w).bg, evBg = bg("児童センター");
  c.check("地：予定は薄い刷り色、やることは別の地", bg("本を返す") !== evBg && bg("夜のルーティン") === bg("本を返す"), JSON.stringify(r.rows.map((x) => [x.title, x.bg])));
  c.check("過ぎてまだの升だけ、紙の地に灰の字", / is-past/.test(find("朝のしたく").cls) && find("朝のしたく").color !== find("本を返す").color && bg("朝のしたく") !== bg("本を返す")
    && r.rows.filter((x) => x.color === find("朝のしたく").color).length === 1, JSON.stringify(r.rows.map((x) => [x.title, x.color])));
  c.check("「ごろ」・長さ・くり返しは升に出さない", !r.rows.some((x) => /ごろ|\d時間|\d分|毎日|くり返し/.test(x.text.replace(/あと \S+/, ""))), r.rows.map((x) => x.text).join("｜"));
  c.check("手順の数・もとの日は小さく", find("朝のしたく").subs === "0/2" && find("はがき").tail === "昨日", JSON.stringify([find("朝のしたく").subs, find("はがき").tail]));
  const w0 = r.whole[0] || {};
  c.check("終日の予定は板の外：面の札のすぐ下の細い一行に、絵と題。丸は無い", r.whole.length === 1 && w0.title === "町内の掃除" && w0.art && !w0.check && w0.y >= r.tabs - 1 && w0.y - r.tabs < 4 && w0.b <= r.top + 1 && w0.h >= 44 && w0.h <= 48
    && r.rows.every((x) => x.check), JSON.stringify([r.whole, r.tabs, r.top]));
  await page.click("#screen-todo .day-slide:not(.is-peek) .tl-whole .tl-open", { button: "right" });
  c.check("終日の一行も、押さえると行の小窓", await page.waitForSelector(".note-pop.is-open", { timeout: 3000 }).then(() => true, () => false));
  await page.keyboard.press("Escape"); await page.waitForSelector(".note-pop", { state: "detached", timeout: 3000 }).catch(() => {});
  c.check("一日の帯は、選ばなければ出さない", r.bars === null, String(r.bars));

  /* 当たりは 44×44：いまの筆（見た目は 15）・空きの升の「自動配置」・升の丸（見た目は 22）。 */
  const hit = (sel) => page.evaluate((sel) => {
    const el = document.querySelector("#screen-todo .day-slide:not(.is-peek) " + sel); el.scrollIntoView({ block: "center" });
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const on = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && (e === el || el.contains(e)); };
    const reach = (dx, dy) => { let n = 0; while (n < 60 && on(cx + dx * (n + 1), cy + dy * (n + 1))) n++; return n; };
    return { w: reach(-1, 0) + reach(1, 0) + 1, h: reach(0, -1) + reach(0, 1) + 1 };
  }, sel);
  for (const [name, sel] of [["いまの筆", ".tl-now-pen"], ["「自動配置」", ".tl-free > .tl-fill"], ["升の丸", ".tl-tile:not(.is-ahead) .check"]]) {
    const h = await hit(sel);
    c.check(`${name}の当たりは 44×44`, h.w >= 43 && h.h >= 43, JSON.stringify(h));
  }
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tiles.png` });

  /* 開いたまま 10:40：催しが始まった。その升が塗りになり、次の一件が立つ。 */
  const pass = async (h, m) => {
    await page.clock.setFixedTime(at(h, m));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForTimeout(500);
    r = await read(page);
  };
  await pass(10, 20);
  c.check("始まり・終わりをまたがなければ、字だけ直る", find("児童").chip === "10:20" && find("児童").till === "10:30 あと 10分", JSON.stringify(find("児童")));
  await pass(10, 40);
  const live = find("児童センター"), next = find("夜のルーティン");
  c.check("最中の一件は塗りのいっぱいの升。いま・終わり・残りを言い、下の縁に過ぎた長さ", / is-live/.test(live.cls) && live.third === 3 && live.chip === "10:40" && live.till === "11:30まで あと 50分"
    && live.bg !== evBg && live.size > 20 && Math.abs(r.run - 10 / 60) < 0.01, JSON.stringify([live, r.run]));
  c.check("次の一件がそのすぐ下に、ほかと同じ大きさで。地だけ一段濃く、「あと」は言わない", r.order.startsWith("児童センターの催し 夜のルーティン 朝のしたく はがき") && / is-next/.test(next.cls) && next.third === 1 && next.time === "19:00" && next.till === ""
    && next.y === find("朝のしたく").y && ![live.bg, evBg, find("はがき").bg].includes(next.bg), JSON.stringify([r.order, next]));
  c.check("いまの帯は低い（ほかの升より背が低く、一画面の場所を取らない）", live.h < next.h && live.h <= 92, JSON.stringify([live.h, next.h]));
  await page.evaluate(() => { const s = KN.store, t = s.get().todos.find((x) => x.title === "本を返す"); s.updateTodo(t.id, { flagged: true }); });
  await page.waitForTimeout(500);
  r = await read(page);
  const star = find("本を返す"), two = find("夜のルーティン");
  c.check("星の付いた一件は墨の升で、次の右に並ぶ", / is-star/.test(star.cls) && star.third === 1 && two.third === 1 && Math.abs(star.y - two.y) < 1 && star.x > two.x && star.bg !== bg("xyz") && star.color !== find("xyz").color, JSON.stringify([star, two]));
  await page.evaluate(() => { const s = KN.store, t = s.get().todos.find((x) => x.title === "夜のルーティン"); s.updateTodo(t.id, { flagged: true }); });
  await page.waitForTimeout(500);
  r = await read(page);
  c.check("次に立った用事の星は、役の色のまま小さな星で", find("夜のルーティン").fav && / is-next/.test(find("夜のルーティン").cls) && find("夜のルーティン").bg === two.bg && !find("本を返す").fav, JSON.stringify(find("夜のルーティン")));
  await page.evaluate(() => KN.store.update((s) => s.todos.forEach((t) => { t.flagged = false; })));
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tiles-live.png` });
  await pass(12, 20);
  c.check("終わりを過ぎたら灰に。次の一件が いまの所 へ。時刻の無い用事は始まったことにしない",
    r.order === "夜のルーティン 朝のしたく 児童センターの催し はがきを出す xyz 本を返す 空" && / is-past/.test(find("児童センター").cls)
      && r.rows.filter((x) => / is-(live|next)/.test(x.cls)).length === 0 && !/is-(past|live)/.test(find("xyz").cls + find("本を返す").cls), r.order);
  c.check("いまからの空きは、頭の時刻を言わない", r.free === "空き 6時間40分 自動配置", r.free);
  await pass(22, 10);
  c.check("このあと用事が無ければ、いまの一行（一日の終わりまでの空きと「自動配置」）", r.order.startsWith("― 朝のしたく") && /^22:10 空き 50分 自動配置$/.test(r.bar) && !r.free, JSON.stringify([r.order, r.bar]));
  await pass(12, 20);

  /* 一日の帯（設定の「1日の概要」で選んだとき）。 */
  await page.evaluate(() => KN.store.update((s) => { s.settings.todoRoad = true; })); await pass(10, 12);
  c.check("帯は時刻の決まった用事だけ（過ぎた・これからの予定・これからのやること）、字は 6・12・18 だけ", r.bars === "is-past,is-ev," && r.stripText === "6,12,18", JSON.stringify([r.bars, r.stripText]));
  c.check("帯の読み上げに、次の用事と予定・空き", /^次は 10:30 児童センターの催し、あと18分。予定 .+・空き /.test(r.stripSay), r.stripSay);
  await pass(10, 40);
  c.check("帯は最中の一件だけ濃い刷り色。読み上げは いまの用事と終わり", r.bars === "is-past,is-liveis-ev," && r.stripSay.startsWith("現在は 児童センターの催し、11:30まで。"), JSON.stringify([r.bars, r.stripSay]));
  await page.evaluate(() => KN.store.update((s) => { delete s.settings.todoRoad; }));

  /* ほかの日。先の日も升（いま・次は無い）。過ぎた日は、済ませたものも灰の升で、済ませた時刻の所へ。 */
  const go = async (day) => { await page.evaluate((d) => KN.screens.todo.goDay(d, true), day); await page.waitForTimeout(500); r = await read(page); };
  await page.evaluate(() => KN.store.addTodo({ title: "あすの用意", due: "2026-10-30", minutes: 30 }));
  await go("2026-10-30");
  c.check("明日：時刻の順 → 時刻なし → 空き。いま・次の升は無い", r.order === "朝のしたく 夜のルーティン あすの用意 空" && r.free === "8:00 空き 11時間 自動配置" && r.rows.every((x) => x.third === 1 && !x.chip && !/is-(past|live|next|ahead)/.test(x.cls)), JSON.stringify([r.order, r.free]));
  await go("2026-10-28");
  c.check("昨日：済ませた時刻の所に並ぶ・自動配置も空きも印も無い", r.order === "きのうの面談 きのうの買い足し きのうの体操 はがきを出す" && !r.free && !r.marks, r.order);
  c.check("昨日：済んだ升は灰で済ませた時刻、まだの升は灰にしない", find("買い足し").tail === "14:20" && / is-done/.test(find("買い足し").cls) && find("面談").tail === "13:50" && !/is-(past|done)/.test(find("体操").cls), JSON.stringify([find("買い足し"), find("体操").cls]));

  c.check("エラーなし", !errors.length, errors.join("\n"));
  await browser.close();
  c.done();
})();
