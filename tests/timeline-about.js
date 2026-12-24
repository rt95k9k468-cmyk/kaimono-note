/* 今日の面は一本の表（docs/todo-timeline.md の「表」）。
   - 上から 終日 → 過ぎてまだ（灰）→ いまの線 → 60分以内に始まる用事 → 空き（前日まで → 時刻の無い用事）→ このあと
   - 見分け：いまは塗りの板、予定は刷り色の地、時刻を決めたやることは墨の帯、空きは一行（空き 2時間）。帯の丈は長さ
   - 左の列は時刻か絵（両方は置かない）。「ごろ」・長さ・くり返しの印は行に出さない
   - いまの線は行のあいだだけ（字を横切らない）。用事の最中は線をやめ、その行が塗りの板になって「◯◯まで あと◯分」
   - 帯に立つのは時刻の決まった用事だけ、字は 6・12・18
   - 開いたまま時計が進んで行をまたいだら、並び直す
   `SHOTS=<置き場>` で撮る。 */
const { open, checker } = require("./lib");

const DAY = "2026-10-29";
const at = (h, m) => new Date(2026, 9, 29, h, m);

/* 表を上から読む：いまの線は「―」、空きは「空」、見出しだけの行は「見」、ほかは題。 */
const read = (page) => page.evaluate(() => {
  const slide = document.querySelector("#screen-todo .day-slide:not(.is-peek)"), list = slide.querySelector(".tl-list");
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, h: r.height }; };
  const shown = (e) => !!e && getComputedStyle(e).opacity !== "0" && e.getClientRects().length > 0;
  const rows = [...list.querySelectorAll(".tl-row")].map((li) => {
    const name = li.querySelector(".item-name"), s = getComputedStyle(name), time = li.querySelector(".tl-item > .tl-time");
    const face = getComputedStyle(li.querySelector(".tl-item"));
    return { title: name.textContent.trim(), cls: li.className, ...box(li), text: li.textContent, bg: `${face.backgroundColor} ${face.backgroundImage}`, nameX: box(name).x, weight: s.fontWeight, size: parseFloat(s.fontSize), color: s.color,
      time: shown(time) ? time.textContent.trim() : "", ico: !!li.querySelector(".tl-ico"), chip: !!li.querySelector(".tl-chip"),
      till: (li.querySelector(".tl-till") || {}).textContent || "", tail: (li.querySelector(".tl-tail") || {}).textContent || "", subs: (li.querySelector(".tl-subs-chip") || {}).textContent || "", check: !!li.querySelector(".check") };
  });
  const now = list.querySelector(":scope > .tl-now"), chip = list.querySelector(".tl-chip"), fill = list.querySelector(".js-fill"), strip = slide.querySelector(".day-strip");
  return { rows, now: now && box(now), chip: chip && { ...box(chip), text: chip.textContent.trim() },
    fill: fill ? fill.parentElement.className : "",
    order: [...list.querySelectorAll(":scope > li, .tl-pack .tl-row")].filter((e) => !e.matches(".tl-pack"))
      .map((e) => (e.matches(".tl-now") ? "―" : e.matches(".is-bare") ? "見" : e.matches(".tl-gap") ? "空" : e.matches(".tl-rest") ? "済" : e.querySelector(".item-name").textContent.trim())).join(" "),
    bars: strip ? [...strip.querySelectorAll(".strip-b")].map((b) => b.className.replace(/strip-b|\s/g, "")).join() : null,
    stripText: strip ? [...strip.querySelectorAll(".strip-tk span")].map((e) => e.textContent).join() + strip.querySelector(".strip-wrap").textContent.trim() : "",
    stripSay: strip ? strip.querySelector("[aria-label]").getAttribute("aria-label") : "", gaps: [...list.querySelectorAll(".tl-now, .tl-gap")].map((e) => (e.querySelector(".tl-gap-say") || {}).textContent || "").join("／"),
    soft: [...list.querySelectorAll(".tl-now, .tl-gap")].map((e) => Math.round(e.getBoundingClientRect().height)).join() };
});

(async () => {
  const c = checker("timeline-about");
  const { browser, page, errors } = await open({ before: async (cx, p) => { await p.clock.setFixedTime(at(10, 12)); } });
  await page.evaluate(({ day, was }) => {
    const s = KN.store;
    s.addTodo({ title: "本を返す", due: day });
    s.addTodo({ title: "予約の電話", due: day, minutes: 60 });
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
  const find = (w) => r.rows.find((x) => x.title.includes(w)) || { cls: "" };
  c.check("並び：終日 → 過ぎてまだ → いま → 間近 → 空き（前日まで → 時刻なし）→ このあと（済ませたものは下の一覧）",
    r.order === "町内の掃除 朝のしたく ― 児童センターの催し 空 はがきを出す 予約の電話 本を返す 夜のルーティン", r.order);
  c.check("空きの長さを言う（いまから次まで・用事のあと次まで）", r.gaps === "空き 18分／空き 7時間30分", r.gaps);
  c.check("左の列は時刻か絵のどちらか一つ", r.rows.every((x) => !!x.time !== x.ico), JSON.stringify(r.rows.map((x) => [x.title, x.time, x.ico])));
  c.check("題の頭は一列", new Set(r.rows.map((x) => Math.round(x.nameX))).size === 1, JSON.stringify(r.rows.map((x) => x.nameX)));
  /* 丈は長さに応じる（字が入る下限と、頁を食わない上限のあいだ）。時刻の無い用事はどれも同じ、過ぎた用事は低い。 */
  const h = (w) => Math.round(find(w).h);
  c.check("行の丈：時刻の無い用事は一定、時刻のある用事は長いほど高い、過ぎた用事は低い", h("はがき") === 54 && h("予約の電話") === 54 && h("本を返す") === 54
    && h("朝のしたく") < 54 && h("児童センター") > 54 && h("夜のルーティン") > h("児童センター") && h("夜のルーティン") <= 140, JSON.stringify(r.rows.map((x) => [x.title, x.h])));
  c.check("地：予定（終日も）は同じ薄い刷り色、やることは地が無い", find("町内の掃除").bg === find("児童センター").bg && find("予約の電話").bg !== find("児童センター").bg
    && find("夜のルーティン").bg !== find("児童センター").bg, JSON.stringify(r.rows.map((x) => [x.title, x.bg.slice(0, 120)])));
  c.check("「ごろ」・長さ・くり返しは行に出さない", !r.rows.some((x) => /ごろ|時間|分|毎日|くり返し/.test(x.text)), r.rows.map((x) => x.text.replace(/\s+/g, " ")).join("｜"));
  c.check("手順の数・もとの日は題の右", find("朝のしたく").subs.trim() === "0/2" && find("はがき").tail.trim() === "昨日", JSON.stringify([find("朝のしたく").subs, find("はがき").tail]));
  c.check("終日の予定に丸は無い", !find("町内の掃除").check && r.rows.filter((x) => !x.check).length === 1);
  c.check("題が太いのは予定だけ、字の大きさはどれも同じ（最中の用事が無いとき）", r.rows.every((x) => (x.weight === "700") === /町内の掃除|児童センター/.test(x.title) && x.size === r.rows[0].size && !x.till), JSON.stringify(r.rows.map((x) => [x.title, x.weight, x.size])));
  c.check("過ぎてまだの用事は灰の字だけ（ほかは墨）", / is-past/.test(find("朝のしたく").cls) && find("朝のしたく").color !== find("予約の電話").color
    && r.rows.filter((x) => x.color === find("朝のしたく").color).length === 1, JSON.stringify(r.rows.map((x) => [x.title, x.color])));
  const over = (a, b) => a && b && a.y < b.b - 0.5 && b.y < a.b - 0.5;
  c.check("いまの線は、どの行とも重ならない", r.now && r.rows.every((x) => !over(r.now, x)) && r.chip.text === "10:12", JSON.stringify([r.now, r.chip]));
  c.check("「自動配置」は、時刻なしのすぐ上の一行の右", r.fill === "tl-gap has-any", r.fill);
  c.check("帯は時刻の決まった用事だけ（過ぎた・これからの予定・これからのやること）", r.bars === "is-past,is-ev,", r.bars);
  c.check("帯の字は 6・12・18 だけ", r.stripText === "6,12,18", r.stripText);
  c.check("帯の読み上げに、次の用事と予定・空き", /^次は 10:30 児童センターの催し、あと18分。予定 .+・空き /.test(r.stripSay), r.stripSay);

  /* 当たりは 44×44：いまの筆（見た目は 16）と、空きの一行に載る「自動配置」（見た目は 31。となりの行の丸に取られない）。 */
  const hit = (sel) => page.evaluate((sel) => {
    const el = document.querySelector("#screen-todo .day-slide:not(.is-peek) " + sel), r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const on = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && (e === el || el.contains(e)); };
    const reach = (dx, dy) => { let n = 0; while (n < 60 && on(cx + dx * (n + 1), cy + dy * (n + 1))) n++; return n; };
    return { w: reach(-1, 0) + reach(1, 0) + 1, h: reach(0, -1) + reach(0, 1) + 1 };
  }, sel);
  const pen = await hit(".tl-now-pen"), fillHit = await hit(".tl-gap > .tl-fill");
  c.check("いまの筆の当たりは 44×44", pen.w >= 43 && pen.h >= 43, JSON.stringify(pen));
  c.check("「自動配置」の当たりも 44px", fillHit.w >= 43 && fillHit.h >= 43, JSON.stringify(fillHit));
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/table.png` });

  /* 開いたまま 10:40：催しが始まった。線をやめ、その行だけが いま を言う。 */
  const pass = async (h, m) => {
    await page.clock.setFixedTime(at(h, m));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForTimeout(500);
    r = await read(page);
  };
  await pass(10, 20);
  c.check("行をまたがなければ、駒と空きの字だけ直る", r.chip.text === "10:20" && r.now && r.gaps.startsWith("空き 10分／") && r.order.startsWith("町内の掃除 朝のしたく ―"), JSON.stringify([r.chip, r.gaps, r.order]));
  await pass(10, 40);
  const live = find("児童センター");
  c.check("用事の最中は線をやめ、その行の左の列が時刻の駒", !r.now && live.chip && r.chip.text === "10:40" && r.rows.filter((x) => x.chip).length === 1, JSON.stringify([r.now, r.chip]));
  c.check("最中の一件だけ大きい題、下に「11:30まで あと 50分」", r.rows.filter((x) => x.size === live.size).length === 1 && live.weight === "700" && live.size > 20 && /^11:30まで\s*あと 50分$/.test(live.till), JSON.stringify(live));
  c.check("最中の一件は塗りの板（刷り色の地に、地の上の字）", live.bg !== find("町内の掃除").bg && live.h >= 90 && live.x === 0 && live.color !== find("予約の電話").color, JSON.stringify([live.bg, live.h, live.x, live.color]));
  c.check("駒は題にかからない", r.chip.r <= live.nameX, JSON.stringify([r.chip, live.nameX]));
  c.check("最中も「自動配置」は、時刻なしのすぐ上の一行の右", r.fill === "tl-gap has-any" && r.order === "町内の掃除 朝のしたく 児童センターの催し 空 はがきを出す 予約の電話 本を返す 夜のルーティン", r.fill + " " + r.order);
  c.check("帯は最中の一件だけ濃い刷り色", r.bars === "is-past,is-liveis-ev,", r.bars);
  c.check("帯の読み上げは、いまの用事と終わり", r.stripSay.startsWith("現在は 児童センターの催し、11:30まで。"), r.stripSay);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/table-live.png` });
  await pass(12, 20);
  c.check("終わりを過ぎたら灰に、線が戻る。時刻の無い用事は始まったことにしない",
    r.order === "町内の掃除 朝のしたく 児童センターの催し ― はがきを出す 予約の電話 本を返す 夜のルーティン" && / is-past/.test(find("児童センター").cls)
      && r.rows.every((x) => x.weight === "400" || x.title === "町内の掃除") && !/is-(past|live)/.test(find("予約の電話").cls + find("本を返す").cls), r.order);
  const seat = await hit(".tl-now > .tl-fill");
  c.check("時刻なしが いま のすぐ下なら「自動配置」はいまの線の右（当たりは 44px）", r.fill === "tl-now has-any" && seat.w >= 43 && seat.h >= 43, r.fill + JSON.stringify(seat));

  /* ほかの日。先の日は時刻なしが頭（見出しの右に自動配置）、いまの駒は無い。過ぎた日は、時刻なしで済ませたものを済ませた時刻の所へ。 */
  const go = async (day) => { await page.evaluate((d) => KN.screens.todo.goDay(d, true), day); await page.waitForTimeout(500); r = await read(page); };
  await page.evaluate(() => KN.store.addTodo({ title: "あすの用意", due: "2026-10-30", minutes: 30 }));
  await go("2026-10-30");
  c.check("明日：時刻なしが先、いまは無い", r.order === "見 あすの用意 朝のしたく 空 夜のルーティン" && r.gaps === "時刻なし／空き 11時間" && !r.now && !r.chip && !/is-past/.test(r.rows.map((x) => x.cls).join()), r.order);
  await go("2026-10-28");
  c.check("昨日：済ませた時刻の所に並ぶ・自動配置も空きも無い", r.order === "見 はがきを出す きのうの面談 きのうの買い足し きのうの体操" && !r.fill, r.order);
  c.check("昨日：済んだ行は右に済ませた時刻、まだの行は灰にしない", find("買い足し").tail.trim() === "14:20" && find("買い足し").ico
    && find("面談").tail.trim() === "13:50" && !/is-(past|done)/.test(find("体操").cls), JSON.stringify([find("買い足し"), find("体操").cls]));

  c.check("エラーなし", !errors.length, errors.join("\n"));
  await browser.close();
  c.done();
})();
