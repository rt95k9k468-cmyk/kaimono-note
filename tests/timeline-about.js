/* 今日の面は絵の升の板（docs/todo-timeline.md の「升」）。
   - 並び：時刻のあるものは始まりの順（最中・次・星は色だけ）→ 前日まで → 時刻なし（星が先）→ 毎晩。空きはその時刻の所。終わった予定は頭の印へ。終日は板の外
   - 大きさはどれも同じ3分の1（最中は塗りの地と、下の縁に過ぎた長さ）。いまの時刻は言わない。日記の筆は札の行の右の端
   - 地の濃さ＝役：最中は塗り、次は一段濃く、予定は薄い刷り色、やることは沈んだ面、星の一件は墨、過ぎてまだは紙に縁と灰の字
   - どの升にも絵（引けない題は頭の一字）。「ごろ」・長さ・くり返しの印は升に出さない
   - 済ませたものは板の頭に印。空きは30分以上でいちばん手前の一つ
   - 開いたまま時計が進んで始まり・終わりをまたいだら、並び直す
   - 一日の帯は、設定で選んだときだけ。立つのは時刻の決まった用事だけ、1時間ごとの区切りと3時間おきの字。これからの用事の絵は棒の真上に
   - スケジュール（帯の釦）：時刻のある用事だけが時刻の高さに立ち、ほかは下に升のまま。端末に残り、記録は変えない
   `SHOTS=<置き場>` で撮る。 */
const { open, checker } = require("./lib");

const DAY = "2026-10-29";
const at = (h, m) => new Date(2026, 9, 29, h, m);

/* 板を頭から読む：空きは「空」、開いた手順は「手」、ほかは題。 */
const read = (page) => page.evaluate(() => {
  const slide = document.querySelector("#screen-todo .day-slide:not(.is-peek)"), list = slide.querySelector(".tl-list"), W = list.getBoundingClientRect().width;
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, h: r.height }; };
  /* 字のかたまりごとに空けて読む（「空き 6時間40分」）。 */
  const words = (e) => { if (!e) return ""; const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), out = []; while (w.nextNode()) { const t = w.currentNode.data.trim(); if (t) out.push(t); } return out.join(" "); };
  const say = (sel, el) => words((el || list).querySelector(sel));
  const rows = [...list.querySelectorAll(":scope > .tl-tile")].map((li) => {
    const name = li.querySelector(".item-name"), s = getComputedStyle(name), face = getComputedStyle(li.querySelector(".tl-item"));
    return { title: name.textContent.trim(), cls: li.className, ...box(li), third: Math.round(li.getBoundingClientRect().width / W * 3), text: li.textContent.replace(/\s+/g, " "), bg: face.backgroundColor, size: parseFloat(s.fontSize), color: s.color,
      time: say(".tl-time", li), art: !!li.querySelector(".tl-ico svg, .tl-ico .tl-ch, .tl-ico .todo-mark"), left: say(".tl-left", li),
      tail: say(".tl-tail", li), subs: say(".tl-subs-chip", li), check: !!li.querySelector(".check"), fav: !!li.querySelector(".tl-fav") };
  });
  const free = list.querySelector(":scope > .tl-free"), strip = slide.querySelector(".day-strip"), run = list.querySelector(".tl-run");
  return { rows, free: words(free), run: run ? +getComputedStyle(run).getPropertyValue("--run") : null,
    whole: [...slide.querySelectorAll(".tl-whole .tl-row")].map((e) => ({ title: say(".tl-open", e), art: !!say(".tl-ico", e) || !!e.querySelector(".tl-ico svg, .todo-mark"), check: !!e.querySelector(".check"), ...box(e) })),
    tabs: box(document.querySelector("#screen-todo .wk-faces")).b, top: box(list).y,
    marks: [...slide.querySelectorAll(".tl-marks > .tl-mark")].length, markTop: slide.querySelector(".tl-marks") ? box(slide.querySelector(".tl-marks")).b <= box(list).y + 0.5 : null,
    order: [...list.children].map((e) => (e.matches(".tl-free") ? "空" : e.matches(".tl-rest") ? "済" : e.matches(".tl-under") ? "手" : e.querySelector(".item-name").textContent.trim())).join(" "),
    bars: strip ? [...strip.querySelectorAll(".strip-b")].map((b) => b.className.replace(/strip-b|\s/g, "")).join() : null,
    stripText: strip ? [...strip.querySelectorAll(".strip-tk span")].map((e) => e.textContent).join() + strip.querySelector(".strip-wrap").textContent.trim() : "",
    stripSay: strip ? strip.querySelector("[aria-label]").getAttribute("aria-label") : "" };
});

/* 升 ⇄ スケジュール。別の窓で同時に流し、最後に待つ。 */
async function schedule(c) {
  const { page, browser, errors } = await open({ before: async (ctx, p) => { await p.clock.setFixedTime(at(10, 20)); } });
  const rest = (ms = 500) => page.waitForTimeout(ms), store = () => page.evaluate(() => JSON.stringify([KN.store.get().todos, KN.store.get().settings]));
  await page.evaluate((day) => {
    const A = (o) => KN.store.addTodo({ due: day, ...o });
    A({ title: "朝の会議", time: "09:00", minutes: 30 }); A({ title: "資料をまとめる", time: "10:00", minutes: 60 });
    A({ title: "打ち合わせ", time: "13:00", kind: "event", minutes: 60 }); A({ title: "電話を折り返して日を決める", time: "13:30", minutes: 15 });
    A({ title: "洗濯" }); A({ title: "母に電話" });
    KN.app.showScreen("todo");
  }, DAY);
  await rest(700);
  const look = () => page.evaluate(() => {
    const S = document.querySelector("#screen-todo .day-slide:not(.is-peek)"), list = S.querySelector(".tl-list"), T = list.getBoundingClientRect().top, b = document.querySelector("#screen-todo .wk-view");
    const R = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top - T), w: Math.round(r.width), h: Math.round(r.height) }; };
    const tiles = [...list.querySelectorAll(":scope > .tl-tile")].map((li) => {
      const box = li.getBoundingClientRect(), name = li.querySelector(".item-name");
      /* 見えている字の行が、塊の縁で切れていないか。 */
      const cut = [...li.querySelectorAll(".tl-open > *")].filter((e) => { const r = e.getBoundingClientRect(); return e.textContent && r.width && r.left < box.right - 1 && r.bottom > box.bottom + 1; }).length;
      return { title: name.textContent.trim(), at: li.matches(".is-at"), cut, short: name.scrollWidth > name.clientWidth, dots: getComputedStyle(name).textOverflow, check: !!li.querySelector(".check"), ...R(li), over: Math.round(li.querySelector(".tl-item").getBoundingClientRect().right - box.right) };
    });
    const first = list.querySelector(".tl-hour"), now = list.querySelector(".tl-hour-now");
    return { say: b && b.getAttribute("aria-label"), tiles, head: first && first.textContent.trim(), now: now && { t: now.textContent, y: R(now).y }, free: /空き/.test(list.textContent),
      under: now ? now.compareDocumentPosition(list.querySelector(".is-at")) & 4 : 0, work: Math.round(document.querySelector("#screen-todo .wk-work").getBoundingClientRect().left) };
  });
  const T = (r, t) => r.tiles.find((x) => x.title.startsWith(t)) || {}, before = await store();
  const r0 = await look();
  await page.click(".wk-view"); await rest();
  const r1 = await look(), hour = (t) => T(r1, t).y - T(r1, "朝の会議").y;
  c.check("スケジュール：釦で替わり、時刻のある用事だけが時刻の高さに立つ（1分＝1px）", r0.say === "スケジュールで表示" && r1.say === "ブロックで表示" && !r0.tiles.some((x) => x.at)
    && r1.tiles.filter((x) => x.at).length === 4 && r1.head === "9" && hour("資料") === 60 && hour("打ち合わせ") === 240 && hour("電話を") === 270 && T(r1, "資料").h === 58, JSON.stringify([r0.say, r1]));
  const calm = await page.evaluate(() => {
    const li = document.querySelector("#screen-todo .day-slide:not(.is-peek) .tl-tile.is-at.is-live"); if (!li) return "無い";
    const i = document.createElement("i"), v = (n) => { i.style.color = `var(${n})`; return getComputedStyle(i).color; }; li.append(i);
    const s = getComputedStyle(li.querySelector(".tl-item")), ink = v("--c-primary-fill"), r = [s.backgroundColor === v("--c-sheet"), s.backgroundImage.includes(ink) && s.backgroundSize === "100% 78px", s.boxShadow === `${ink} 0px 0px 0px 2px inset`].join(); i.remove(); return r;
  });
  c.check("スケジュール：最中の塗りは升ひとつぶん（78px）まで、残りは紙に枠（片側だけの帯は付けない）", calm === "true,true,true", calm);
  c.check("スケジュール：時刻の無い用事は、その下に升のまま。空きは言わない", ["洗濯", "母に"].every((t) => !T(r1, t).at && T(r1, t).y >= 540 && T(r1, t).h > 80) && !r1.free && r0.free, JSON.stringify(r1.tiles));
  c.check("スケジュール：重なる用事は列に。字の行は途中で切れず、長い題は「…」。丸はどれにも", T(r1, "電話を").x >= T(r1, "打ち合わせ").x + T(r1, "打ち合わせ").w && T(r1, "電話を").short
    && r1.tiles.filter((x) => x.at).every((x) => !x.cut && x.over <= 0 && x.check && x.dots === "ellipsis"), JSON.stringify(r1.tiles));
  await page.clock.setFixedTime(at(10, 45)); await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await rest();
  const r2 = await look();
  c.check("スケジュール：いまの線は塊の後ろで、時計といっしょに下りる", r1.now.t === "10:20" && r1.now.y === 80 && r2.now.t === "10:45" && r2.now.y === 105 && !!r1.under, JSON.stringify([r1.now, r2.now, r1.under]));
  /* いまの札とかぶる時の数字は出さない（かぶらない分では出す）。 */
  const hush = await page.evaluate(() => {
    const tl = [...document.querySelectorAll("#screen-todo .day-slide:not(.is-peek) .tl")].find((e) => e.querySelector(".tl-hour-now")), at = (m) => KN.keep.now(tl)(tl, m), now = tl.querySelector(".tl-hour-now > b");
    const box = (b) => { const r = document.createRange(); r.selectNodeContents(b); return r.getBoundingClientRect(); };
    const out = [5, 9, 20, 30, 43, 48, 59].map((m) => { at(600 + m); const n = box(now), on = [...tl.querySelectorAll(".tl-hour > b")].filter((b) => getComputedStyle(b).visibility !== "hidden");
      return `${m}:${on.some((b) => b.textContent === "10") ? "出す" : "出さない"}${on.some((b) => { const r = box(b); return r.top < n.bottom - 1 && r.bottom > n.top + 1; }) ? "かぶる" : ""}`; });
    at(645);
    return out.join();
  });
  c.check("スケジュール：いまの札とかぶる時の数字は出さず、離れたら出す", hush === "5:出す,9:出さない,20:出さない,30:出さない,43:出さない,48:出す,59:出す", hush);
  c.check("スケジュール：見方を替えても、記録と設定は変わらない", (await store()) === before);
  /* 運ぶ：持ち上げて開いた物差しの上で、塊は同じ幅。60px 下で離すと1時間あと。 */
  const p = await page.evaluate(() => { const r = [...document.querySelectorAll("#screen-todo .tl-tile.is-at")].find((e) => e.textContent.includes("資料")).getBoundingClientRect(); return { x: r.left + 60, y: r.top + 20, l: r.left }; });
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await rest(600); await page.mouse.move(p.x, p.y + 30, { steps: 4 }); await rest(300);
  const block = await page.evaluate(() => { const e = document.querySelector(".tl-rule .tl-rb"); return e && e.getBoundingClientRect().left; });
  await page.mouse.move(p.x, p.y + 60, { steps: 4 }); await page.mouse.up(); await rest(700);
  const time = await page.evaluate(() => KN.store.get().todos.find((t) => t.title === "資料をまとめる").time), r3 = await look();
  c.check("スケジュール：長押しで運べて、離すとその時刻に立つ（塊の左は動かない）", time === "11:00" && Math.abs(block - p.l) < 1.5 && T(r3, "資料").y - T(r3, "朝の会議").y === 120, JSON.stringify([time, block, p.l, T(r3, "資料")]));
  await page.click('#screen-todo .tl-tile.is-at:has(.item-name) .check'); await rest(1600);
  const done = await page.evaluate(() => KN.store.get().todos.filter((t) => t.done).map((t) => t.title).join()), r4 = await look();
  c.check("スケジュール：丸で済ませると板から消える", done === "朝の会議" && !T(r4, "朝の会議").title, JSON.stringify([done, r4.tiles.map((x) => x.title)]));
  /* 高さの余る塊では、長い題を入るだけの行で出す（低い塊は一行のまま）。字は塊の中に収まる。 */
  await page.evaluate((day) => { for (const o of [{ title: "長い題は高さが余っていれば何行かに分けて出す", time: "15:00", minutes: 60 }, { title: "となりに並ぶ用事", time: "15:00", minutes: 60 }]) KN.store.addTodo({ due: day, ...o }); }, DAY); await rest(700);
  const deep = await page.evaluate(() => { const li = [...document.querySelectorAll("#screen-todo .day-slide:not(.is-peek) .tl-tile.is-at")], of = (t) => li.find((e) => e.textContent.includes(t)), n = of("長い題").querySelector(".item-name"), r = document.createRange(); r.selectNodeContents(n);
    return { rows: new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size, deep: of("長い題").matches(".is-deep"), low: of("電話を").matches(".is-deep"), in: n.getBoundingClientRect().bottom <= of("長い題").getBoundingClientRect().bottom }; });
  c.check("スケジュール：高さの余る塊では長い題を二行から、低い塊は一行", deep.rows >= 2 && deep.deep && !deep.low && deep.in, JSON.stringify(deep));
  /* 週・月には釦が無く、「仕事」は動かない。読み直しても見方は残る。もう一度押すと升へ。 */
  await page.click('#screen-todo [data-face="week"]'); await rest();
  const wk = await page.evaluate(() => [!!document.querySelector("#screen-todo .wk-view"), Math.round(document.querySelector("#screen-todo .wk-work").getBoundingClientRect().left)]);
  await page.click('#screen-todo [data-face="today"]'); await rest();
  await page.reload(); await page.waitForFunction(() => window.KN && KN.app && KN.store); await page.evaluate(() => KN.app.showScreen("todo")); await rest(700);
  const r5 = await look(); await page.click(".wk-view"); await rest(); const r6 = await look();
  c.check("スケジュール：週には釦が無く「仕事」は同じ所。読み直しても残り、もう一度で升へ", !wk[0] && wk[1] === r1.work && r5.say === "ブロックで表示" && r5.tiles.some((x) => x.at) && !r6.tiles.some((x) => x.at)
    && (await page.evaluate(() => localStorage.getItem("kaimono-note-todo-hours"))) === null, JSON.stringify([wk, r1.work, r5.say, r6.say]));
  /* 狭い幅と大きな字：帯は一段のまま、右へあふれない。 */
  await page.setViewportSize({ width: 320, height: 700 }); await page.evaluate(() => document.documentElement.style.setProperty("--fs-k", "1.3")); await rest();
  const tight = await page.evaluate(() => { const [s, v, k] = [".seg", ".wk-view", ".wk-work"].map((q) => document.querySelector(`#screen-todo .wk-faces ${q}`).getBoundingClientRect()); return [Math.round(v.left - s.right), Math.round(k.left - v.right), Math.round(innerWidth - k.right), Math.round(Math.abs((v.top + v.bottom) - (k.top + k.bottom)))]; });
  c.check("スケジュールの釦：320px・大きな字でも帯は一段", tight[0] >= 0 && tight[1] >= 0 && tight[2] >= 0 && tight[3] <= 4, JSON.stringify(tight));
  /* 午後に開く：過ぎてまだ（11:00 の資料）が、上の帯の裏に入らない。 */
  await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => document.documentElement.style.removeProperty("--fs-k"));
  await page.clock.setFixedTime(at(16, 30)); await page.evaluate(() => KN.app.showScreen("archive")); await rest();
  await page.evaluate(() => KN.app.showScreen("todo")); await rest(); await page.click(".wk-view"); await rest(900);
  const past = await page.evaluate(() => { const q = (s) => document.querySelector(`#screen-todo ${s}`).getBoundingClientRect(); return [Math.round(q(".day-slide:not(.is-peek) .tl-tile.is-at.is-past:not(.is-ev)").top), Math.round(q(".wk-faces").bottom), Math.round(q(".day-slide:not(.is-peek) .tl-hour-now").bottom), Math.round(document.getElementById("tabbar").getBoundingClientRect().top)]; });
  c.check("スケジュール：過ぎてまだは帯の下から見え、いまの線も一画面に", past[0] >= past[1] && past[2] <= past[3], JSON.stringify(past));
  /* 年を言うのは、半年より前と10か月より先だけ（年始に「12/27」は先週のこと）。 */
  await page.clock.setFixedTime(new Date(2027, 0, 2, 10, 0));
  const near = await page.evaluate(() => ["2026-12-27", "2026-07-06", "2026-07-01", "2027-10-01", "2028-01-05"].map((k) => KN.util.formatDay(k)).concat(KN.util.formatDate("2026-12-27T10:00:00")).join(" "));
  c.check("近い日は年を言わない（前へ半年・先へ10か月）", near === "12/27(日) 7/6(月) 2026/7/1(水) 10/1(金) 2028/1/5(水) 12/27", near);
  c.check("スケジュール：エラーなし", !errors.length, errors.join("\n"));
  await browser.close();
}

(async () => {
  const c = checker("timeline-about"), hoursView = schedule(c).catch((e) => c.check("スケジュール：台本が最後まで走る", false, String(e && e.stack || e).slice(0, 400)));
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
  c.check("並び：時刻の順（空きはその時刻の所）→ 前日まで → 時刻なし",
    r.order === "朝のしたく 児童センターの催し 空 夜のルーティン きのうの体操 はがきを出す xyz 本を返す", r.order);
  c.check("次の一件は時刻の席のまま。地が一段濃いだけで、「あと」は言わない", / is-next/.test(find("児童").cls) && find("児童").time === "10:30" && !find("児童").left, JSON.stringify(find("児童")));
  const spoken = await page.evaluate(() => [...document.querySelectorAll("#screen-todo .day-slide:not(.is-peek) .tl-tile")].map((li) => `${li.querySelector(".item-name").textContent}${(li.querySelector(".tl-open .sr-only") || {}).textContent}`));
  c.check("読み上げの名は 予定・やること・次 も言う（色と形だけにしない）", spoken.some((x) => /児童.*、予定、次$/.test(x)) && spoken.some((x) => /本を返す、やること$/.test(x)), JSON.stringify(spoken));
  c.check("升はどれも3分の1", r.rows.every((x) => x.third === 1), JSON.stringify(r.rows.map((x) => [x.title, x.third])));
  c.check("どの升にも絵。引けない題は頭の一字", r.rows.every((x) => x.art) && await page.evaluate(() => { const e = document.querySelector("#screen-todo .tl-list .tl-ch"); return e.textContent; }) === "x", JSON.stringify(r.rows.map((x) => [x.title, x.art])));
  c.check("時刻は決めたものだけ（時刻なしは空のまま）", r.rows.map((x) => x.time).join() === "7:00 過ぎ,10:30,19:00,,,,", r.rows.map((x) => x.time).join());
  c.check("短い空き（30分未満）は言わず、いちばん手前の空きを頭の時刻と長さで。「自動配置」はその升に", r.free === "11:30 空き 7時間30分 自動配置", r.free);
  c.check("済ませたものは板の外、頭に絵の印だけ（数も割合も言わない）", r.marks === 1 && r.markTop && !/洗濯/.test(r.order), JSON.stringify([r.marks, r.markTop]));
  const bg = (w) => find(w).bg, nextBg = bg("児童センター");
  c.check("地：次は一段濃い刷り色、やることは別の地", bg("本を返す") !== nextBg && bg("夜のルーティン") === bg("本を返す"), JSON.stringify(r.rows.map((x) => [x.title, x.bg])));
  c.check("過ぎてまだの升だけ、紙の地に「過ぎ」。題はほかと同じ濃さ", / is-past/.test(find("朝のしたく").cls) && find("朝のしたく").color === find("本を返す").color && bg("朝のしたく") !== bg("本を返す")
    && r.rows.filter((x) => /過ぎ/.test(x.time)).length === 1, JSON.stringify(r.rows.map((x) => [x.title, x.color, x.time])));
  c.check("「ごろ」・長さ・くり返しは升に出さない", !r.rows.some((x) => /ごろ|\d時間|\d分|毎日|くり返し/.test(x.text.replace(/あと \S+/, ""))), r.rows.map((x) => x.text).join("｜"));
  c.check("手順の数・もとの日は小さく", find("朝のしたく").subs === "0/2" && find("はがき").tail === "昨日", JSON.stringify([find("朝のしたく").subs, find("はがき").tail]));
  const w0 = r.whole[0] || {};
  c.check("終日の予定は板の外：面の札のすぐ下の細い一行に、絵と題と丸", r.whole.length === 1 && w0.title === "町内の掃除" && w0.art && w0.check && w0.y >= r.tabs - 1 && w0.y - r.tabs < 4 && w0.b <= r.top + 1 && w0.h >= 44 && w0.h <= 48
    && r.rows.every((x) => x.check), JSON.stringify([r.whole, r.tabs, r.top]));
  const lone = await page.evaluate(async (day) => { const id = KN.store.addTodo({ title: "xyz", due: day, kind: "event" }).id; await new Promise((ok) => setTimeout(ok, 400));
    const li = document.querySelector(`#screen-todo .day-slide:not(.is-peek) .tl-whole [data-todo-id="${id}"]`), out = li && [!!li.querySelector(".tl-ch"), !!li.querySelector(".tl-ico svg")].join();
    KN.store.update((s) => { s.todos = s.todos.filter((t) => t.id !== id); }); await new Promise((ok) => setTimeout(ok, 400)); return out; }, DAY);
  c.check("終日の一行：引けない題は頭の一字でなく予定の絵", lone === "false,true", String(lone));
  await page.click("#screen-todo .day-slide:not(.is-peek) .tl-whole .tl-open", { button: "right" });
  c.check("終日の一行も、押さえると行の小窓", await page.waitForSelector(".note-pop.is-open", { timeout: 3000 }).then(() => true, () => false));
  await page.keyboard.press("Escape"); await page.waitForSelector(".note-pop", { state: "detached", timeout: 3000 }).catch(() => {});
  /* 今日は非表示：消えるのは今日の終日の行だけ。記録は変えず、次の日にはまた出る。 */
  const line = () => page.evaluate(() => [...document.querySelectorAll("#screen-todo .day-slide:not(.is-peek) .tl-whole .item-name")].map((e) => e.textContent).join());
  const kept = () => page.evaluate(() => JSON.stringify(KN.store.get().todos));
  const sheetHide = async (sel) => {
    await page.click(sel);
    const b = await page.waitForSelector(".sheet .js-hide", { timeout: 3000 });
    const label = (await b.textContent()).trim();
    await b.click();
    await page.waitForSelector(".sheet", { state: "detached", timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(400);
    return label;
  };
  const face = async (f) => { await page.click(`#screen-todo .wk-faces .seg-btn[data-face="${f}"]`); await page.waitForTimeout(600); };
  const before = await kept();
  const l1 = await sheetHide("#screen-todo .day-slide:not(.is-peek) .tl-whole .tl-open");
  c.check("終日の紙の「今日は非表示」で、紙が閉じて行が消える。記録は変えない", l1 === "今日は非表示" && await line() === "" && await kept() === before && !(await page.$(".sheet")), JSON.stringify([l1, await line()]));
  await face("week");
  const inWeek = '#screen-todo .wk-ev:has-text("町内の掃除")';
  c.check("週の面には残る", !!(await page.$(inWeek)));
  const l2 = await sheetHide(inWeek);
  await face("today");
  c.check("週から開いた紙の「今日も表示」で戻る", l2 === "今日も表示" && await line() === "町内の掃除", JSON.stringify([l2, await line()]));
  await page.evaluate(() => { const s = KN.store; s.addTodo({ title: "帰省の留守", kind: "event", due: "2026-10-29", endDay: "2026-10-31" }); });
  await page.waitForTimeout(500);
  await page.click('#screen-todo .day-slide:not(.is-peek) .tl-whole .tl-open:has-text("帰省の留守")', { button: "right" });
  await page.click('.note-pop button:has-text("今日は非表示")');
  await page.waitForTimeout(500);
  c.check("長押しの小窓からも隠せる（ほかの終日は残る）", await line() === "町内の掃除", await line());
  await page.click('#toast-root button:has-text("元に戻す")');
  await page.waitForTimeout(500);
  c.check("「元に戻す」で戻る", (await line()).includes("帰省の留守"), await line());
  await page.evaluate(() => { const t = KN.store.get().todos.find((x) => x.title === "帰省の留守");
    localStorage.setItem("kaimono-note-todo-hidden", JSON.stringify({ day: "2026-10-28", ids: [t.id] })); });
  await face("week"); await face("today");
  c.check("前の日の印は効かない（数日の予定は次の日にまた出る）", (await line()).includes("帰省の留守"), await line());
  await page.evaluate(() => { const s = KN.store; localStorage.removeItem("kaimono-note-todo-hidden"); s.removeTodo(s.get().todos.find((x) => x.title === "帰省の留守").id); });
  await page.waitForTimeout(500);
  r = await read(page);
  c.check("一日の帯は、選ばなければ出さない", r.bars === null, String(r.bars));

  /* 終日の丸：今日は押して済ませる。数日の予定は終わりの日まで丸が無い。 */
  await page.evaluate((day) => { KN.store.addTodo({ title: "出張の留守", kind: "event", due: day, endDay: "2099-01-01" }); }, DAY);
  await page.waitForTimeout(500);
  const ticks = (await read(page)).whole.map((w) => `${w.title.replace(/〜.*/, "").trim()}:${w.check}`).sort().join();
  c.check("終日の丸は、数日の予定には終わりの日まで出さない", ticks === "出張の留守:false,町内の掃除:true", ticks);
  const n0 = (await read(page)).marks;
  await page.click('#screen-todo .day-slide:not(.is-peek) .tl-whole .tl-row:has-text("町内の掃除") .check');
  await page.waitForFunction((n) => document.querySelectorAll("#screen-todo .day-slide:not(.is-peek) .tl-marks > .tl-mark").length > n, n0, { timeout: 8000 }).catch(() => {});
  r = await read(page);
  const done = await page.evaluate(() => KN.store.get().todos.find((x) => x.title === "町内の掃除").done);
  c.check("丸を押すと当日に完了し、終日の行を出て頭の印へ", done && r.marks === n0 + 1 && !r.whole.some((w) => w.title.startsWith("町内の掃除")), JSON.stringify([done, n0, r.marks, r.whole]));
  await page.evaluate(() => { const s = KN.store; const t = (n) => s.get().todos.find((x) => x.title === n); s.toggleTodo(t("町内の掃除").id); s.removeTodo(t("出張の留守").id); });
  await page.waitForTimeout(500);

  /* 当たりは 44×44：日記の筆（見た目は 20）・空きの升の「自動配置」・升の丸（見た目は 22）。 */
  const hit = (sel) => page.evaluate((sel) => {
    const el = document.querySelector("#screen-todo " + sel); el.scrollIntoView({ block: "center" });
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const on = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && (e === el || el.contains(e)); };
    const reach = (dx, dy) => { let n = 0; while (n < 60 && on(cx + dx * (n + 1), cy + dy * (n + 1))) n++; return n; };
    return { w: reach(-1, 0) + reach(1, 0) + 1, h: reach(0, -1) + reach(0, 1) + 1 };
  }, sel);
  for (const [name, sel] of [["「自動配置」", ".day-slide:not(.is-peek) .tl-free > .tl-fill"], ["升の丸", ".day-slide:not(.is-peek) .tl-tile .check"]]) {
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
  c.check("始まり・終わりをまたがなければ、並びはそのまま", / is-next/.test(find("児童").cls) && r.order.startsWith("朝のしたく 児童センターの催し"), r.order);
  await pass(10, 40);
  const live = find("児童センター"), next = find("夜のルーティン");
  c.check("最中の一件は塗りの升（大きさはほかと同じ）。終わり・残りを言い、下の縁に過ぎた長さ", / is-live/.test(live.cls) && live.third === 1 && live.time === "11:30まで" && live.left === "あと 50分"
    && live.bg !== nextBg && live.size === next.size && Math.abs(r.run - 10 / 60) < 0.01, JSON.stringify([live, r.run]));
  c.check("次の一件も席は時刻のまま。地だけ一段濃く、「あと」は言わない", r.order.startsWith("朝のしたく 児童センターの催し 空 夜のルーティン きのうの体操 はがき") && / is-next/.test(next.cls) && next.bg === nextBg && next.time === "19:00" && !next.left
    && ![live.bg, find("はがき").bg].includes(next.bg), JSON.stringify([r.order, next]));
  c.check("最中の升は、同じ段の升と同じ背", Math.abs(live.h - find("朝のしたく").h) < 1, JSON.stringify([live.h, find("朝のしたく").h]));
  await pass(10, 45);
  c.check("またがないうちは、残りの字と線だけ直る", find("児童").left === "あと 45分" && Math.abs(r.run - 15 / 60) < 0.01, JSON.stringify([find("児童"), r.run]));
  await page.evaluate(() => { const s = KN.store, t = s.get().todos.find((x) => x.title === "本を返す"); s.updateTodo(t.id, { flagged: true }); });
  await page.waitForTimeout(500);
  r = await read(page);
  const star = find("本を返す"), two = find("夜のルーティン");
  c.check("星の付いた一件は墨の升で、次より後ろに並ぶ", / is-star/.test(star.cls) && star.third === 1 && two.third === 1 && star.y >= two.y && star.bg !== bg("xyz") && star.color !== find("xyz").color, JSON.stringify([star, two]));
  await page.evaluate(() => { const s = KN.store, t = s.get().todos.find((x) => x.title === "夜のルーティン"); s.updateTodo(t.id, { flagged: true }); });
  await page.waitForTimeout(500);
  r = await read(page);
  c.check("次に立った用事の星は、役の色のまま小さな星で", find("夜のルーティン").fav && / is-next/.test(find("夜のルーティン").cls) && find("夜のルーティン").bg === two.bg && !find("本を返す").fav, JSON.stringify(find("夜のルーティン")));
  await page.evaluate(() => KN.store.update((s) => s.todos.forEach((t) => { t.flagged = false; })));
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tiles-live.png` });
  await pass(12, 20);
  c.check("時刻を過ぎた予定も、丸つきで板に残る（しまわない）。次の一件は時刻の席。時刻の無い用事は始まったことにしない",
    r.order === "朝のしたく 児童センターの催し 空 夜のルーティン きのうの体操 はがきを出す xyz 本を返す" && find("児童").check && / is-past/.test(find("児童").cls)
      && r.rows.filter((x) => / is-(live|next)/.test(x.cls)).length === 1 && / is-next/.test(find("夜のルーティン").cls) && / is-past/.test(find("朝のしたく").cls) && !/is-(past|live)/.test(find("xyz").cls + find("本を返す").cls), r.order);
  c.check("いまからの空きは、頭の時刻を言わない", r.free === "空き 6時間40分 自動配置", r.free);
  await pass(22, 10);
  c.check("このあと用事が無ければ、空きの升が一日の終わりまでを言う（いまの時刻は言わない）", r.order.startsWith("朝のしたく 児童センターの催し 夜のルーティン 空 きのうの体操") && r.free === "空き 50分 自動配置", JSON.stringify([r.order, r.free]));
  await pass(12, 20);

  /* 一日の帯（設定の「1日の概要」で選んだとき）。 */
  await page.evaluate(() => KN.store.update((s) => { s.settings.todoRoad = true; })); await pass(10, 12);
  const edge = await page.evaluate(() => { const S = document.querySelector("#screen-todo .day-slide:not(.is-peek) .day-strip"), r = (q) => Math.round(S.querySelector(q).getBoundingClientRect().right); return [r(".strip-wrap"), r(".strip-bar"), r(".strip-tk")]; });
  c.check("帯の下の罫は、棒と同じ右端で止まる", edge[0] === edge[1] && edge[1] === edge[2], edge.join());
  c.check("帯は時刻の決まった用事だけ（過ぎた・これからの予定・これからのやること）、字は3時間おき", r.bars === "is-past,is-ev," && r.stripText === "6,9,12,15,18,21", JSON.stringify([r.bars, r.stripText]));
  const ico = await page.evaluate(() => { const s = document.querySelector("#screen-todo .day-slide:not(.is-peek) .day-strip"), B = (e) => e.getBoundingClientRect(), bar = B(s.querySelector(".strip-bar"));
    const xs = [...s.querySelectorAll(".strip-ico")].map((e) => B(e)).sort((a, b) => a.left - b.left);
    return { n: xs.length, hours: s.querySelectorAll(".strip-h").length, above: xs.every((r) => r.bottom <= bar.top + 0.5 && r.width === 20), inside: xs.every((r) => r.left >= bar.left - 1 && r.right <= bar.right + 1), apart: xs.every((r, i) => !i || r.left >= xs[i - 1].right - 0.5) }; });
  c.check("帯の区切りは1時間ごと。これからの二件の絵が棒の真上に、重ならずに", ico.n === 2 && ico.hours === 17 && ico.above && ico.inside && ico.apart, JSON.stringify(ico));
  c.check("帯の読み上げに、次の用事と予定・空き", /^次は 10:30 児童センターの催し、あと18分。予定 .+・空き /.test(r.stripSay), r.stripSay);
  await pass(10, 40);
  c.check("帯は最中の一件だけ濃い刷り色。読み上げは いまの用事と終わり", r.bars === "is-past,is-liveis-ev," && r.stripSay.startsWith("現在は 児童センターの催し、11:30まで。"), JSON.stringify([r.bars, r.stripSay]));
  await page.evaluate(() => KN.store.update((s) => { delete s.settings.todoRoad; }));

  /* ほかの日。先の日も升（いま・次は無い）。過ぎた日は、済ませたものも灰の升で、済ませた時刻の所へ。 */
  const go = async (day) => { await page.evaluate((d) => KN.screens.todo.goDay(d, true), day); await page.waitForTimeout(500); r = await read(page); };
  await page.evaluate(() => KN.store.addTodo({ title: "あすの用意", due: "2026-10-30", minutes: 30 }));
  await go("2026-10-30");
  c.check("明日：時刻の順（空きはその時刻の所）→ 時刻なし。いま・次の升は無い", r.order === "朝のしたく 空 夜のルーティン あすの用意" && r.free === "8:00 空き 11時間 自動配置" && r.rows.every((x) => x.third === 1 && !/is-(past|live|next)/.test(x.cls)), JSON.stringify([r.order, r.free]));
  await go("2026-10-28");
  c.check("昨日：済ませた時刻の所に並ぶ・自動配置も空きも印も無い", r.order === "きのうの面談 きのうの買い足し きのうの体操 はがきを出す" && !r.free && !r.marks, r.order);
  c.check("昨日：済んだ升は灰で済ませた時刻、まだの升は灰にしない", find("買い足し").tail === "14:20" && / is-done/.test(find("買い足し").cls) && find("面談").tail === "13:50" && !/is-(past|done)/.test(find("体操").cls), JSON.stringify([find("買い足し"), find("体操").cls]));

  c.check("エラーなし", !errors.length, errors.join("\n"));
  await browser.close(); await hoursView;
  c.done();
})();
