/* いまごろ・年々のつまみ（構2・shots/vision/README.md 6.1・8）と、出さない日（R9）・どこかの一日（F6 の D1）・章の扉と棚（構4b）。

   時計を 2026年9月29日に止める。同じ月日の頁は 2024・2025（日記）、2022 は済ませた用事と買ったものだけ（同じ候の 9/30）、
   2023 は積み上げだけ（出ない）、2021 は体重だけ（からだは出ない）。
   - 年々のつまみ：読む関数（KN.dayPage.yearTabs）だけ。席1 の今日は扉・棚・いまごろだけで、つまみは出さない（構4b の二つめ）。
   - いまごろ：同じ候の、ほかの年の頁を年ごとに。本文は八行まで・長い日は頭の四行と終わりの四行。日記の無い年は した／買った だけで出る。何も無い年・からだだけの年は出ない。
     同じ月日の頁に栞。数を言わない・禁止語に当たらない。空の升が無い。どの年の頁も押すと全文を読む紙（その日へ移らない）。
   - 読む紙の一件を押すと 直す・写す（直すは読む紙を閉じて直す紙・開いて閉じただけでは変えない）。
   - 過ぎた日（11月29日）：今日と同じ形で机の下に Daily Log。いまごろはその日が頭、後の年も今日まで。頭の一行は全文を読む紙。
   - 先の日（一年あと）にも前の年のいまごろ。日記の無い年の行は押すとその日へ。
   - 1月2日（2027年）：いまごろに前の年の12月31日が入る（年の札は続きが始まる年＝2025）。
   - 日記の鍵のあいだ：つまみもいまごろも組まない（DOM に本文が残らない）。
   - reconcile：鍵の無い保存は quiet が空（移行なし）。前に付いた印は効かない・データは残る。
   - 置き場（R6）と D1 偶然の一日。設定「いまごろ・年々」を切ると、どれも出ない。
   日記の本文は試験用の無難な字だけ。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/then-years.js */
const { open, checker } = require("./lib");

const FORBIDDEN = [
  "目標", "連続", "達成", "割合", "先月", "前月", "平均", "記録更新", "ストリーク",
  "サボ", "がんば", "頑張", "未記入", "書いていない", "空白", "できなかった",
];

(async () => {
  const t = checker("then-years");
  const { browser, page, errors } = await open({
    before: async (ctx, pg) => {
      await pg.clock.setFixedTime(new Date(2026, 8, 29, 10, 0));
      await ctx.addInitScript(() => {
        if (sessionStorage.getItem("__seeded")) return;
        sessionStorage.setItem("__seeded", "1");
        localStorage.setItem("kaimono-note-v2", JSON.stringify({
          schema: 2, settings: { theme: "auto" },
          archive: {
            entries: [{ id: "e2023", type: "reading", title: "試験の本", date: "2023-09-29" }],
            days: [
              { date: "2024-09-29", memo: "試験の一行（その一）", createdAt: "2024-09-29" },
              { date: "2025-09-29", memo: ["試験の一行（その二）", ...Array.from({ length: 12 }, (_, i) => `試験の続き${i + 1}`), "試験の終わりの一行"].join("\n"), createdAt: "2025-09-29" },
            ],
          },
          todos: [{ id: "t2022", title: "試験の用事", done: true, doneAt: "2022-09-29T03:00:00.000Z", createdAt: "2022-09-29T01:00:00.000Z" }],
          products: [{ id: "p1", name: "試験の品" }],
          items: [{ id: "i2022", productId: "p1", checked: true, checkedAt: "2022-09-29T04:00:00.000Z" }],
        }));
      });
    },
  });

  await page.evaluate(() => KN.store.addWeight({ day: "2021-09-29", time: "07:00", kg: 61.5 }));
  const base = await page.evaluate(() => ({
    quiet: KN.store.get().archive.quiet,
    tabs: KN.dayPage.yearTabs("2026-09-29", (d) => d === "2024-09-29" || d === "2025-09-29"),
  }));
  t.check("鍵の無い保存は quiet が空（reconcile・移行なし）",
    Array.isArray(base.quiet) && base.quiet.length === 0, JSON.stringify(base.quiet));
  t.check("yearTabs は古い順", JSON.stringify(base.tabs) === JSON.stringify(["2024-09-29", "2025-09-29"]), base.tabs.join(","));
  const leap = await page.evaluate(() => KN.dayPage.yearTabs("2028-02-29", () => true));
  t.check("2月29日のつまみは閏年だけ・三つまで", JSON.stringify(leap) === JSON.stringify(["2020-02-29", "2024-02-29"]), leap.join(","));

  await page.evaluate(() => KN.app.showScreen("archive"));
  await page.waitForTimeout(400);

  const card = () => page.evaluate(() => {
    const root = document.getElementById("screen-archive");
    const ima = root.querySelector(".arc-then.is-ima");
    return {
      ima: !!ima,
      years: ima ? [...ima.querySelectorAll(".ima-y")].map((e) => e.textContent) : [],
      pages: ima ? [...ima.querySelectorAll(".ima-page")].map((e) => e.dataset.day + (e.classList.contains("is-same") ? "*" : "")) : [],
      empty: ima ? [...ima.querySelectorAll(".ima-year")].filter((y) => !y.querySelector(".ima-page, .ima-line")).length : 0,
      text: ima ? ima.innerText : "",
      log: !!root.querySelector(".arc-log"),
      html: root.innerHTML,
    };
  });
  let c = await card();
  t.check("席1 の今日に Daily Log もつまみも無い（構4b の二つめ）", !c.log && !c.html.includes("arc-tab"));
  t.check("いまごろが出る", c.ima);
  t.check("年は新しい順に 2025・2024・2022・各年その一日だけ（積み上げだけの 2023・からだだけの 2021 は出ない）",
    JSON.stringify(c.years) === JSON.stringify(["2025", "2024", "2022"]), c.years.join(","));
  t.check("同じ月日の頁に栞", c.pages.includes("2024-09-29*") && c.pages.includes("2025-09-29*"), c.pages.join(","));
  const lens = await page.evaluate(() => [...document.querySelectorAll("#screen-archive .is-ima .ima-page")].map((b) => {
    const h = b.querySelector(".ima-text"), tl = b.querySelector(".ima-tail"), lh = parseFloat(getComputedStyle(h).lineHeight);
    return { day: b.dataset.day, long: b.classList.contains("is-long"), head: Math.round(h.clientHeight / lh),
      tail: tl && tl.offsetHeight ? Math.round(tl.clientHeight / lh) : 0, end: tl ? tl.innerText.trim().split("\n").pop() : "" };
  }));
  const lenOf = (d) => lens.find((x) => x.day === d) || {};
  t.check("いまごろの本文：短い日は全部（終わりの写しは出ない）", !lenOf("2024-09-29").long && lenOf("2024-09-29").tail === 0, JSON.stringify(lens));
  t.check("いまごろの本文：長い日は頭の四行と終わりの四行", lenOf("2025-09-29").long && lenOf("2025-09-29").head === 4
    && lenOf("2025-09-29").tail === 4 && lenOf("2025-09-29").end === "試験の終わりの一行", JSON.stringify(lens));
  t.check("日記の無い年は 完了／購入 だけで出る", /完了\s*試験の用事/.test(c.text) && /購入\s*試験の品/.test(c.text), c.text);
  t.check("空の升が無い", c.empty === 0);
  t.check("からだ・食事は出ない・積み上げも出ない", !/61\.5|体重|試験の本/.test(c.text), c.text);
  t.check("数を言わない（◯年分・◯件・◯回）", !/年分|件|回/.test(c.text), c.text);
  const hits = FORBIDDEN.filter((w) => c.text.includes(w));
  t.check("daily の禁止語に当たらない", !hits.length, hits.join(","));
  t.check("月のまとめは出ない", !c.html.includes("arc-counts") && !/月のまとめ/.test(c.html), (c.html.match(/.{0,80}(arc-counts|のまとめ).{0,30}/) || [""])[0]);

  /* いまごろの前の年の頁を押す → 今年と同じ全文を読む紙（その日へは移らない）。 */
  await page.click("#screen-archive .ima-page[data-day='2024-09-29']");
  await page.waitForTimeout(500);
  const read0 = await page.evaluate(() => ({ read: (document.querySelector(".sheet.is-open .arc-read") || {}).innerText || "",
    title: (document.querySelector(".sheet.is-open .sheet-title") || {}).textContent || "", log: !!document.querySelector("#screen-archive .arc-log") }));
  t.check("前の年の頁を押すと、その日の全文を読む紙（その日へは移らない）",
    read0.read.includes("試験の一行（その一）") && read0.title === "9月29日の日記" && !read0.log, JSON.stringify(read0));
  /* 一件を押すと 直す・写す。写すはトースト、直すは紙を閉じてその一件の直す紙。 */
  const toolsHid = await page.evaluate(() => getComputedStyle(document.querySelector(".sheet.is-open .arc-read-acts")).display);
  await page.click(".sheet.is-open .arc-read-t");
  await page.waitForTimeout(400);
  const toolsOn = await page.evaluate(() => getComputedStyle(document.querySelector(".sheet.is-open .arc-read-acts")).display);
  t.check("読む紙の一件を押すと 直す・写す が出る", toolsHid === "none" && toolsOn === "flex", `${toolsHid}→${toolsOn}`);
  await page.click(".sheet.is-open .js-read-copy");
  await page.waitForTimeout(300);
  const copied = await page.evaluate(() => [...document.querySelectorAll(".toast")].map((e) => e.textContent).join("|"));
  t.check("写すでトースト", /コピー/.test(copied), copied);
  await page.click(".sheet.is-open .js-read-edit");
  await page.waitForTimeout(600);
  const edit0 = await page.evaluate(() => ({ memo: (document.querySelector(".sheet.is-open .js-memo") || {}).value || "",
    read: !!document.querySelector(".sheet.is-open .arc-read") }));
  t.check("直すで読む紙を閉じ、その一件の直す紙", edit0.memo === "試験の一行（その一）" && !edit0.read, JSON.stringify(edit0));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  const keptMemo = await page.evaluate(() => KN.store.dayLog("2024-09-29").memo);
  t.check("開いて閉じただけでは日記は変わらない", keptMemo === "試験の一行（その一）", keptMemo);
  await page.evaluate(() => document.querySelectorAll(".sheet.is-open .js-ok").forEach((b) => b.click()));
  await page.waitForTimeout(400);
  /* 過ぎた日も今日と同じ形（扉 → 机 → Daily Log → 棚、いまごろ）。問いは今日だけ（11月29日）。 */
  await page.evaluate(() => KN.screens.archive.goDay("2024-09-29"));
  await page.waitForTimeout(500);
  const rowText = await page.evaluate(() => (document.querySelector("#screen-archive .arc-log") || {}).innerText || "");
  t.check("過ぎた日の頁に Daily Log", rowText.includes("試験の一行（その一）"), rowText.slice(0, 60));
  const past = await page.evaluate(() => {
    const s = document.querySelector("#screen-archive .day-slide");
    return { kids: [...s.children].map((e) => ["arc-door", "arc-desk", "day-main", "arc-shelf", "arc-then"].find((k) => e.classList.contains(k)) || e.className),
      ask: !!s.querySelector(".think-today"), anyIn: !!s.querySelector(".arc-shelf .arc-any") };
  });
  t.check("過ぎた日も 扉 → 机 → Daily Log → 棚 → いまごろ・問いは出さない・どこかの一日は棚の端",
    past.kids.join() === "arc-door,arc-desk,day-main,arc-shelf,arc-then" && !past.ask && past.anyIn, JSON.stringify(past));
  c = await card();
  t.check("過ぎた日のいまごろ：その日が頭、あとは新しい年から（後の年も今日まで）",
    JSON.stringify(c.years) === JSON.stringify(["2024", "2025", "2022"]), c.years.join(","));
  await page.click("#screen-archive .ima-page[data-day='2024-09-29']");
  await page.waitForTimeout(500);
  const read = await page.evaluate(() => ((document.querySelector(".sheet.is-open .arc-read") || {}).innerText || ""));
  t.check("頭の一行を押すと、その日の全文を読む紙", read.includes("試験の一行（その一）"), read.slice(0, 40));
  await page.evaluate(() => document.querySelectorAll(".sheet.is-open .js-ok").forEach((b) => b.click()));
  await page.waitForTimeout(400);
  /* 先の日（一年あと）にも、前の年の同じ日のいまごろ。 */
  await page.evaluate(() => KN.screens.archive.goDay("2027-09-29"));
  await page.waitForTimeout(500);
  c = await card();
  t.check("先の日の頁にも前の年のいまごろ（2025・2024）", c.years.includes("2025") && c.years.includes("2024"), c.years.join(","));
  const fut = await page.evaluate(() => { const s = document.querySelector("#screen-archive .day-slide.is-ahead"); return s && { log: !!(s.querySelector(".day-main") || {}).inert, ima: !(s.querySelector(".arc-then") || {}).inert }; });
  t.check("先の日は書く口が閉じたまま（いまごろだけ押せる）", !!fut && fut.log && fut.ima, JSON.stringify(fut));
  /* 日記の無い年（した・買ったの行だけ）は、押すとその日へ。 */
  await page.click("#screen-archive .is-ima .ima-year[data-go='2022-09-29']");
  await page.waitForTimeout(500);
  t.check("先の日でも、日記の無い年の行を押すとその日へ", await page.evaluate(() => (document.querySelector("#screen-archive .arc-log-row") || {}).dataset?.day) === "2022-09-29");
  await page.evaluate(() => { KN.store.setQuietDay("2023-09-29", true); KN.store.setQuietDay("2024-09-29", true); });
  await page.evaluate(() => { KN.util.dayShare.set("2026-09-28"); KN.util.dayShare.set(KN.util.todayKey()); KN.app.showScreen("archive"); });
  await page.waitForTimeout(400);
  c = await card();
  t.check("前に付いた印は効かない", c.years.length === 3, c.years.join(","));
  t.check("isQuietDay はいつも出す", await page.evaluate(() => KN.store.isQuietDay("2024-09-29")) === false);
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.store && KN.app);
  await page.waitForTimeout(300);
  const kept = await page.evaluate(() => KN.store.get().archive.quiet);
  t.check("印のデータは消さずに残る", JSON.stringify(kept) === JSON.stringify(["2023-09-29", "2024-09-29"]), JSON.stringify(kept));
  await page.evaluate(() => { KN.store.setQuietDay("2023-09-29", false); KN.store.setQuietDay("2024-09-29", false); });

  /* 日記の鍵のあいだ：組まない（覆うのではなく、DOM に無い）。 */
  await page.evaluate(() => { window.__hides = KN.lock.hides; KN.lock.hides = (w) => w === "diary"; KN.app.showScreen("archive"); });
  await page.waitForTimeout(400);
  c = await card();
  t.check("鍵のあいだ、いまごろを組まない", !c.ima && !c.html.includes("試験の一行"));
  await page.evaluate(() => { KN.lock.hides = window.__hides; KN.app.showScreen("archive"); });
  await page.waitForTimeout(400);

  /* 置き場（構4b）：電話は一列（扉 → 机 → 棚 → いまごろ）。iPad の縦（820px）と広い幅（1440px）は二段——左に扉・机・棚、右にいまごろ。 */
  const place = () => page.evaluate(() => {
    const root = document.getElementById("screen-archive");
    const r = (q) => { const e = root.querySelector(q); return e ? e.getBoundingClientRect() : null; };
    const log = r(".arc-log"), then = r(".arc-then"), kou = r(".arc-season"), main = r(".day-main"), shelf = r(".arc-shelf"), desk = r(".arc-desk");
    return { log, then, kou, main, shelf, desk, slide: r(".day-slide"), any: r(".arc-any"), spine: r(".arc-shelf .arc-spine:last-of-type"), anyIn: !!root.querySelector(".arc-shelf .arc-any") };
  });
  let at = await place();
  t.check("電話：いまごろは棚の下・同じ列", at.then && at.shelf && at.then.top > at.shelf.bottom && Math.abs(at.then.left - at.kou.left) < 2, JSON.stringify(at));
  t.check("構4b：今日は扉 → 棚 → いまごろ（Daily Log は無い）。どこかの一日は棚の右の端（年と並んで入らなければ次の段の頭）", at.shelf && at.shelf.top >= at.kou.bottom && !at.log
    && at.anyIn && (at.any.top < at.spine.bottom ? at.any.right > at.shelf.right - 40 : Math.abs(at.any.left - at.shelf.left - 20) < 2), JSON.stringify({ shelf: at.shelf, any: at.any }));
  for (const [w, h] of [[820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    at = await place();
    t.check(`${w}px：二段（左に扉と棚、右にいまごろ。上を揃える）`, at.kou && at.then && at.then.left > at.kou.right
      && Math.abs(at.kou.top - at.then.top) < 2, JSON.stringify(at));
    /* 扉のすぐ下に机（日記に書く・コピー・問い。11月16日）、その下に棚。 */
    const below = (a, b) => a && b && Math.abs(a.left - b.left) < 2 && a.top >= b.bottom && a.top - b.bottom < 20;
    t.check(`${w}px：扉 → 机 → 棚（左の段）`, below(at.desk, at.kou) && below(at.shelf, at.desk), JSON.stringify({ desk: at.desk, shelf: at.shelf }));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);

  /* 机は地も枠も無い行。問いの無い日は行に小さな「考える」・写すは絵だけ。いまごろの年は刷り色の数字（印も札の地も無い）・頁は箱でない。 */
  const desk6 = await page.evaluate(() => {
    const root = document.getElementById("screen-archive"), d = root.querySelector(".day-slide:not(.is-peek) .arc-desk");
    const y = root.querySelector(".is-ima .ima-y"), p = root.querySelector(".is-ima .ima-page"), cs = (e, w) => e && getComputedStyle(e, w);
    return { bg: cs(d).backgroundColor, prim: getComputedStyle(root).getPropertyValue("--c-primary").trim(), ask: !!d.querySelector(".think-today"),
      think: !!d.querySelector(".js-desk-think"), copyT: (d.querySelector(".js-desk-copy") || {}).textContent, mark: y && cs(y, "::before").backgroundColor,
      yInk: !!y && (() => { const i = document.createElement("i"); i.style.color = "var(--c-fig)"; const k = document.createElement("i"); k.style.color = "var(--c-ink)"; y.append(i, k); const c = [cs(i).color, cs(k).color]; i.remove(); k.remove(); return c.includes(cs(y).color); })(), yBg: y && cs(y).backgroundColor, pBg: p && cs(p).backgroundColor };
  });
  t.check("意6：机は地なし・考えるは問いの無い日だけ・写すは絵だけ", desk6.bg === "rgba(0, 0, 0, 0)" && desk6.ask !== desk6.think && desk6.copyT === "", JSON.stringify(desk6));
  t.check("意6：いまごろの年は刷り色の数字（印・札の地なし）・頁は箱でない", desk6.yInk && desk6.mark === "rgba(0, 0, 0, 0)"
    && desk6.yBg === "rgba(0, 0, 0, 0)" && desk6.pBg === "rgba(0, 0, 0, 0)", JSON.stringify(desk6));
  if (desk6.think) {
    await page.click("#screen-archive .day-slide:not(.is-peek) .js-desk-think");
    await page.waitForTimeout(700);
    const th = await page.evaluate(() => ({ screen: KN.app.activeScreen(), nb: KN.screens.notes.current && (KN.screens.notes.current() || {}).nb }));
    t.check("意6：机の「考える」で notes の思考（新しいノート）", th.screen === "notes", JSON.stringify(th));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
    const back = await page.evaluate(() => KN.app.activeScreen());
    t.check("点検3：思考の紙を閉じると archive へ帰る", back === "archive", back);
    await page.evaluate(() => { document.querySelectorAll(".sheet.is-open .js-close").forEach((b) => b.click()); KN.app.showScreen("archive"); });
    await page.waitForTimeout(500);
  }

  /* D1 偶然の一日：押すたびに書いてある過ぎた日のどれかへ（いまの日は除く）。数を言わない。行った先にも同じ札。 */
  const anyText = await page.evaluate(() => document.querySelector("#screen-archive .arc-any").innerText);
  t.check("D1：札は「ランダムな1日」だけ（数・禁止語なし）", anyText.trim() === "ランダムな1日"
    && !FORBIDDEN.some((w) => anyText.includes(w)), anyText);
  const shown = () => page.evaluate(() => document.querySelector("#screen-archive .day-slide").dataset.day
    || (document.querySelector("#screen-archive .arc-log-row") || {}).dataset.day);
  await page.click("#screen-archive .arc-any");
  await page.waitForTimeout(500);
  const first = await shown();
  t.check("D1：押すと書いてある過ぎた日へ", ["2024-09-29", "2025-09-29"].includes(first), first);
  await page.click("#screen-archive .arc-any");
  await page.waitForTimeout(500);
  const second = await shown();
  t.check("D1：行った先でもう一度押すと、別の書いてある日へ", ["2024-09-29", "2025-09-29"].includes(second) && second !== first, `${first} → ${second}`);
  await page.evaluate(() => { KN.util.dayShare.set(KN.util.todayKey()); KN.app.showScreen("archive"); });
  await page.waitForTimeout(400);

  /* 構4b 棚と扉：背表紙は記録のある年と今年（新しい年から）・どれも同じ大きさ・今年に栞。押すと月ぜんぶ・年の本。扉を押すと季節のひとこと。 */
  await page.evaluate(() => KN.screens.archive.goDay(KN.util.todayKey()));
  await page.waitForTimeout(700);
  const shelf = await page.evaluate(() => {
    const sp = [...document.querySelectorAll("#screen-archive .arc-shelf .arc-spine")];
    const sz = sp.map((b) => { const r = b.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; });
    return { years: sp.map((b) => b.dataset.year), now: sp.filter((b) => b.classList.contains("is-now")).map((b) => b.dataset.year),
      same: new Set(sz).size === 1, text: document.querySelector("#screen-archive .arc-shelf").innerText, want: KN.yearbook.years() };
  });
  t.check("構4b：棚は記録のある年と今年の背表紙（新しい年から）・今年に栞", shelf.years.join() === [...new Set([String(new Date().getFullYear())].concat(shelf.want))].sort().reverse().join()
    && shelf.years.includes("2024") && shelf.now.join() === String(new Date().getFullYear()), JSON.stringify(shelf));
  t.check("構4b：背表紙はどの年も同じ大きさ（年を比べない）・禁止語なし", shelf.same && !FORBIDDEN.some((w) => shelf.text.includes(w)), JSON.stringify(shelf));
  await page.click('#screen-archive .arc-spine[data-year="2025"]');
  await page.waitForTimeout(300);
  const items = await page.evaluate(() => [...document.querySelectorAll(".note-pop-item")].map((b) => b.innerText.trim()));
  t.check("構4b：背表紙を押すと「月ぜんぶ」「年の本」・その年の同じ日・その年のどれか一日", /^月ごとに表示\|1年をまとめて表示\|2025年\d+月\d+日\(.\)\|2025年のランダムな1日$/.test(items.join("|")), items.join("|"));
  /* 構5：月ぜんぶ＝月の頁（日記のあった最後の月）・年の本＝一年の一冊。何も無い日は並べない・「—」の行を作らない。 */
  await page.locator(".note-pop-item", { hasText: "月ごとに表示" }).click();
  await page.waitForTimeout(400);
  const mp = await page.evaluate(() => {
    const sh = document.querySelector(".sb-sheet");
    return { title: sh && sh.querySelector(".sheet-title").textContent, days: [...document.querySelectorAll(".sb-mpage .ima-page")].map((b) => b.dataset.day),
      kou: [...document.querySelectorAll(".sb-kh b")].map((b) => b.textContent), text: sh ? sh.innerText : "", dash: /(^|\n)—(\n|$)/.test(sh ? sh.innerText : "—") };
  });
  t.check("構5：月ぜんぶは月の頁（2025年9月・日記のある日だけ・候ごとの見出し）", mp.title === "2025年9月" && mp.days.join() === "2025-09-29"
    && mp.kou.length >= 2 && !mp.dash && !FORBIDDEN.some((w) => mp.text.includes(w)), JSON.stringify(mp));
  await page.locator(".sb-nav .js-next").click();
  await page.waitForTimeout(200);
  t.check("構5：月の頁を次の月へ送る（頁の無い月は見出しだけ・「—」なし）", await page.evaluate(() =>
    document.querySelector(".sb-sheet .sheet-title").textContent === "2025年10月" && !document.querySelector(".sb-mpage .ima-page")), "");
  await page.locator(".sb-nav .js-book").click();
  await page.waitForTimeout(500);
  const bk = await page.evaluate(() => {
    const m = [...document.querySelectorAll(".sb-masu")];
    const mon = [...document.querySelectorAll(".sb-month")].map((s) => s.querySelectorAll(".sb-masu").length);
    return { title: document.querySelector(".sb-sheet .sheet-title").textContent, n: m.length, mon,
      first: m[0].querySelector(".sb-name").innerText.replace(/\s+/g, " "), last: m[m.length - 1].querySelector(".sb-name").innerText.replace(/\s+/g, " "),
      lines: [...document.querySelectorAll(".sb-masu .ima-text")].map((x) => x.textContent), edge: document.querySelectorAll(".sb-edge > i").length,
      img: document.querySelector(".sb-masu .sb-pic").getAttribute("src") };
  });
  t.check("構5：年の本は一年の一冊（2025年は73升・頭は雪下出麦 1/1–1/4・終わりは雪下出麦 12/31・1月7／6月5／12月7）",
    bk.title === "2025年" && bk.n === 73 && bk.first === "雪下出麦 1/1–1/4" && bk.last === "雪下出麦 12/31"
    && bk.mon.join() === "7,6,6,6,6,5,6,6,6,6,6,7", JSON.stringify(bk));
  t.check("構5：升の一行は日記の最初の一行だけ（その候に書いた分）・小口は升と同じ数・写真は小さい写し", bk.lines.length === 1 && bk.edge === 73
    && /^img\/season-thumb\/k\d\d\.webp$/.test(bk.img), JSON.stringify([bk.lines.length, bk.edge, bk.img]));
  /* 小口をなぞって離すと、そこの日へ（書いた日があるときはその日） */
  const eg = await page.evaluate(() => { const r = document.querySelector(".sb-edge").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top, h: r.height }; });
  const dayOfSep29 = 271 / 365;   // 2025-09-29 は年の 272 日目
  await page.mouse.move(eg.x, eg.y + 5);
  await page.mouse.down();
  await page.mouse.move(eg.x, eg.y + eg.h * dayOfSep29, { steps: 6 });
  const tip = await page.evaluate(() => document.querySelector(".sb-tip").textContent);
  await page.mouse.up();
  await page.waitForTimeout(600);
  const went = await page.evaluate(() => ({ sheet: !!document.querySelector(".sb-sheet"), day: KN.screens.archive.day() }));
  t.check("構5：小口をなぞると候の名が出て、離すとその候の日へ（紙は閉じる）", !went.sheet && went.day.slice(0, 7) === "2025-09" && /　/.test(tip), JSON.stringify([tip, went]));
  await page.evaluate(() => KN.screens.archive.goDay(KN.util.todayKey()));   // 小口で飛んだ先から今日へ戻る
  await page.waitForTimeout(500);
  const door = await page.evaluate(() => {
    const d = document.querySelector("#screen-archive .arc-door"), m = d && d.querySelector(".arc-season-main");
    if (!m) return null;
    const before = m.offsetHeight > 0;
    d.querySelector(".arc-door-face").click();
    return { before, after: m.offsetHeight > 0, exp: d.querySelector(".arc-door-face").getAttribute("aria-expanded"), past: !!document.querySelector("#screen-archive .think-cards") };
  });
  t.check("構4b：扉を押すと季節のひとことが開く・閉じる（ノート・思考の札は無い）", door && door.after !== door.before && door.exp === String(door.after) && !door.past, JSON.stringify(door));

  /* 年をまたぐ候（雪下出麦）：2027年1月2日のいまごろに、前の年の12月31日が入る。年の札は続きが始まる年（2025）。 */
  await page.clock.setFixedTime(new Date(2027, 0, 2, 10, 0));
  await page.evaluate(() => {
    KN.store.update((s) => { s.archive.days.push(
      { date: "2025-12-31", memo: "試験の大晦日", createdAt: "2025-12-31" },
      { date: "2026-01-02", memo: "試験の正月", createdAt: "2026-01-02" }); });
    KN.util.dayShare.set("2027-01-01"); KN.util.dayShare.set(KN.util.todayKey()); KN.app.showScreen("archive");
  });
  await page.waitForTimeout(500);
  c = await card();
  t.check("1月2日：いまごろは前の年の同じ月日（1月2日）だけ・12月31日は入らない",
    JSON.stringify(c.years) === JSON.stringify(["2026"]) && JSON.stringify(c.pages) === JSON.stringify(["2026-01-02*"]),
    JSON.stringify([c.years, c.pages]));

  /* 設定「いまごろ・年々」を切ると、どれも出ない。 */
  await page.evaluate(() => { KN.store.update((s) => { s.settings.showThen = false; }); });
  await page.waitForTimeout(400);
  c = await card();
  t.check("切ると、いまごろは出ない", !c.ima);
  t.check("切ると、どこかの一日も出ない", await page.evaluate(() => !document.querySelector("#screen-archive .arc-any")));

  /* 点検23：まだ来ていない候の見出しも、絵と同じ大きさの空の額で字がそろう。 */
  const ahead = await page.evaluate(async () => {
    const t0 = KN.util.todayKey(); KN.seasonBook.openMonth(+t0.slice(0, 4) + 1, +t0.slice(5, 7));
    await new Promise((r) => setTimeout(r, 400));
    const hs = [...document.querySelectorAll(".sb-sheet .sb-kh")].slice(-3);
    const out = { n: document.querySelectorAll(".sb-sheet .sb-pic.is-ahead").length, x: hs.map((h) => Math.round(h.querySelector("b").getBoundingClientRect().left)) };
    return out;
  });
  t.check("点検23：まだ来ていない候も空の額で、候の名の左がそろう", ahead.n > 0 && new Set(ahead.x).size === 1, JSON.stringify(ahead));
  t.check("ページのエラーが無い", !errors.length, errors.join("\n"));
  await browser.close();
  t.done();
})().catch((e) => { console.error(e); process.exit(1); });
