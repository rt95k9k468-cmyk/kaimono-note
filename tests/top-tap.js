/* 上のきわ（状態バー）を押すと上へ。iOS は文書を上へ送るので、1px 送って待ち、0 に
   なったら送る器を上へ戻す（app.js の watchTopTap）。紙が開いていれば紙の本体を送る
   （長いノート。2026年10月4日）。タッチの端末としてだけ働くので touch で開く。
   いる席をもう一度押したときも、はじめ（今日・いちばん上）へ。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/top-tap.js */
const { open, checker } = require("./lib");

(async () => {
  const t = checker("top-tap");
  const { browser, page, errors } = await open({ touch: true });
  /* 状態バーを押したときの iOS の動き：文書を 0 へ。 */
  const tapBar = () => page.evaluate(() => window.scrollTo(0, 0));
  /* 画面の移りが終わるまで待つ（決め打ちの ms で次を押さない。tests/note-typing.js と同じ）。
     移るあいだの押しは捨てられ、＋の紙が出ずに30秒待ちきれないことがあった（並べたとき。N10）。 */
  const settled = (id) => page.waitForFunction((i) =>
    document.querySelector(".screen.is-active").dataset.screen === i
    && !document.querySelector(".screen.is-face-front, .screen.is-face-settle"), id, { timeout: 4000 });

  t.check("タッチの端末では文書が 1px 送られて待つ",
    await page.evaluate(() => document.documentElement.classList.contains("has-top-tap") && window.scrollY >= 1));

  /* 画面：送る器を上へ。 */
  await page.evaluate(() => KN.app.showScreen("todo"));
  await settled("todo");
  const scr = await page.evaluate(() => {
    const el = KN.app.scrollerOf(document.querySelector(".screen.is-active"));
    const pad = document.createElement("div");
    pad.className = "js-test-pad";
    pad.style.height = "6000px";
    el.append(pad);
    el.scrollTop = 600;
    return el.scrollTop;
  });
  await tapBar();
  await page.waitForTimeout(1600);
  const scrAfter = await page.evaluate(() => KN.app.scrollerOf(document.querySelector(".screen.is-active")).scrollTop);
  t.check("画面：きわを押すと上へ", scr > 0 && scrAfter === 0, `${scr} → ${scrAfter}`);

  /* 着き方：出だしは速く、終わりはゆっくり（ふわっと止まる）。 */
  await page.evaluate(() => { const el = KN.app.scrollerOf(document.querySelector(".screen.is-active")); el.scrollTop = 2400; });
  await page.waitForTimeout(300);
  const trace = await page.evaluate(() => new Promise((res) => {
    const el = KN.app.scrollerOf(document.querySelector(".screen.is-active"));
    const from = el.scrollTop, t0 = performance.now(), pts = [];
    window.scrollTo(0, 0);
    const tick = () => {
      pts.push([performance.now() - t0, el.scrollTop]);
      if (el.scrollTop > 0 && pts.length < 300) requestAnimationFrame(tick);
      else res({ from, pts });
    };
    requestAnimationFrame(tick);
  }));
  const total = trace.pts[trace.pts.length - 1][0];
  const at = (ms) => (trace.pts.find((p) => p[0] >= ms) || trace.pts[trace.pts.length - 1])[1];
  const firstQuarter = trace.from - at(total * 0.25);
  /* 長さは**止まったコマを除いて**測る。毎朝の WebKit の列は、どの版でも空の頁でも、ときどき一コマだけ
     150〜700ms 止まる（2026年11月8日に同じランナーで今の版と前の版を並べて測った）。滑りは時刻で進むので、
     着く前に止まった分だけ壁時計の合計が延び、1400 を越えて落ちていた。50ms を越えた分を引く。 */
  const stall = trace.pts.reduce((s, p, i) => s + Math.max(0, p[0] - (i ? trace.pts[i - 1][0] : 0) - 50), 0);
  const paced = total - stall;
  t.check("上へ：ひと息かけて着く（ぱっと飛ばない）", paced >= 450 && paced <= 1400,
    `${Math.round(paced)}ms（止まったコマ ${Math.round(stall)}ms を除く）`);
  const lastQuarter = at(total * 0.75);
  t.check("上へ：出だしは速く、最後はうんと緩める", firstQuarter > trace.from * 0.6 && lastQuarter < trace.from * 0.01,
    `始めの1/4で ${Math.round(firstQuarter)}px、最後の1/4に ${Math.round(lastQuarter)}px（全 ${trace.from}px）`);
  /* 跳ね返らない（試して外した）：着いたあと中身は動かない。 */
  const rest = await page.evaluate(() => new Promise((res) => {
    const c = KN.app.scrollerOf(document.querySelector(".screen.is-active")).firstElementChild;
    const y0 = c.getBoundingClientRect().top;
    setTimeout(() => res({ moved: Math.abs(c.getBoundingClientRect().top - y0), anim: c.getAnimations().length }), 300);
  }));
  t.check("上へ：跳ね返らない", rest.moved < 0.5 && rest.anim === 0, JSON.stringify(rest));
  const mono = trace.pts.every((p, i) => !i || p[1] <= trace.pts[i - 1][1]);
  t.check("上へ：行きすぎて戻らない", mono, JSON.stringify(trace.pts.map((p) => [Math.round(p[0]), Math.round(p[1])])));

  /* ノートの紙：紙の本体を上へ（後ろの画面は動かさない）。 */
  await page.waitForTimeout(1200);
  await page.evaluate(() => KN.app.showScreen("notes"));
  await settled("notes");
  await page.evaluate(() => document.querySelector("#dock .add-fab").click());
  await page.evaluate(() => document.querySelector('.fab-menu [data-k="note"]').click());
  await page.waitForSelector(".sheet.is-note.is-open", { timeout: 5000 });
  await page.fill(".sheet.is-note .js-text", Array.from({ length: 120 }, (_, i) => `行${i}`).join("\n"));
  await page.evaluate(() => document.querySelector(".sheet.is-note .js-text").blur());
  await page.waitForFunction(() => !document.querySelector(".sheet.is-note .note-view").hidden);
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => {
    const b = document.querySelector(".sheet.is-note .sheet-body");
    b.scrollTop = 1500;
    return b.scrollTop;
  });
  await tapBar();
  await page.waitForTimeout(1600);
  const after = await page.evaluate(() => ({
    sheet: document.querySelector(".sheet.is-note .sheet-body").scrollTop,
    parked: window.scrollY >= 1,
  }));
  t.check("ノート：きわを押すと紙が上へ", before > 0 && after.sheet === 0, `${before} → ${JSON.stringify(after)}`);
  t.check("押したあとも、次の一押しのために 1px 待つ", after.parked);

  /* 横にする：iOS は文書を 0 へ戻すが、それは押したのではない。読んでいたところのまま。 */
  const vp = page.viewportSize();
  await page.evaluate(() => { document.querySelector(".sheet.is-note .sheet-body").scrollTop = 1500; });
  await page.waitForTimeout(100);
  const turnBefore = await page.$eval(".sheet.is-note .sheet-body", (b) => b.scrollTop);
  await page.setViewportSize({ width: vp.height, height: vp.width });
  await tapBar();
  await page.waitForTimeout(1600);
  const turnAfter = await page.$eval(".sheet.is-note .sheet-body", (b) => b.scrollTop);
  await page.setViewportSize(vp);
  await tapBar();
  await page.waitForTimeout(1600);
  const turnBack = await page.$eval(".sheet.is-note .sheet-body", (b) => b.scrollTop);
  t.check("ノート：横にしても（戻しても）頭へ送らない", turnBefore > 0 && turnAfter > 0 && turnBack > 0,
    `${turnBefore} → ${turnAfter} → ${turnBack}`);
  await tapBar();
  await page.waitForTimeout(1600);
  t.check("回したあとも、きわを押せば紙が上へ", (await page.$eval(".sheet.is-note .sheet-body", (b) => b.scrollTop)) === 0);

  /* 紙を閉じた拍に窓が 0 へ戻っても（iPhone はキーボードが下りるとき戻す）、後ろの一覧は送らない。 */
  const listY = await page.evaluate(() => {
    for (let i = 0; i < 40; i++) KN.notes.put({ ...KN.notes.draft(), id: `n-tt${i}`, title: `送り${i}`, body: "本文" });
    KN.screens.notes.render();
    document.querySelector("#screen-notes .js-all").click();   // 長い一覧は「すべて」の面（R7 のホームは短い）
    const el = KN.app.scrollerOf(document.querySelector(".screen.is-active"));
    el.scrollTop = 800;
    return el.scrollTop;
  });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  await tapBar();
  await page.waitForTimeout(1600);
  const listAfter = await page.evaluate(() => KN.app.scrollerOf(document.querySelector(".screen.is-active")).scrollTop);
  t.check("紙を閉じた拍に窓が 0 へ戻っても、一覧は頭へ送らない", listY > 0 && listAfter === listY, `${listY} → ${listAfter}`);

  /* いる席をもう一度押す＝はじめへ（親指の届く所から上へ。前は health・archive・notes・social で何も起きなかった）。ほかの日に居れば今日へ。 */
  for (const seat of ["archive", "notes", "social", "diet"]) {
    await page.evaluate((s) => KN.app.showScreen(s), seat);
    await settled(seat);
    await page.evaluate((s) => { if (s === "notes") document.querySelector('.tab[data-tab="notes"]').click(); }, seat);   // 「すべて」の面から、まずホームへ
    await page.waitForTimeout(400);
    const from = await page.evaluate(() => {
      const el = KN.app.scrollerOf(document.querySelector(".screen.is-active")), pad = document.createElement("div");
      pad.style.cssText = "flex:none;height:3000px"; el.append(pad); el.scrollTop = 900;
      return el.scrollTop;
    });
    await page.evaluate((s) => document.querySelector(`.tab[data-tab="${s}"]`).click(), seat);
    await page.waitForTimeout(1500);
    const to = await page.evaluate(() => KN.app.scrollerOf(document.querySelector(".screen.is-active")).scrollTop);
    t.check(`いる席をもう一度押すと、いちばん上へ（${seat}）`, from > 500 && to < 2, `${from} → ${to}`);
  }
  /* ほかの日に居れば今日へ（daily は自分の again が受ける。台本では面を固めてあるので、ここでは health で見る）。 */
  const day = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    KN.app.showScreen("diet"); await wait(700);
    const y = KN.util.shiftDay(KN.util.todayKey(), KN.util.dayOfWeek(KN.util.todayKey()) === 1 ? 1 : -1);
    document.querySelector(`#head .cal-day[data-day="${y}"]`).click(); await wait(600);
    const away = KN.screens.diet.day() === y;
    document.querySelector('.tab[data-tab="diet"]').click(); await wait(700);
    return [away, KN.screens.diet.day() === KN.util.todayKey()].join();
  });
  t.check("ほかの日に居れば、今日へ", day === "true,true", day);

  /* 画面に書いていない手つきは、設定 → 表示・操作 の「動きの一覧」で引ける（指の端末だけ）。 */
  const list = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    KN.app.showScreen("settings"); KN.screens.settings.goTo([{ id: "" }, { id: "look" }]); await wait(700);
    const row = [...document.querySelectorAll("#screen-settings .set-row")].find((b) => b.textContent.trim() === "操作方法の一覧");
    if (!row) return "行が無い";
    row.click(); await wait(700);
    const rows = [...document.querySelectorAll(".sheet.is-open .keys-row")];
    return `${rows.length} ${rows.every((r) => r.children[0].textContent && r.children[1].textContent && r.scrollWidth <= r.clientWidth)} ${rows[0] && rows[0].textContent.replace(/\u200b/g, "")}`;
  });
  t.check("指の動きの一覧：七つ・はみ出さない", list === "7 true ＋を長押しして上へ追加するものを選択", list);

  t.check("ページのエラーが無い", !errors.length, errors.join(" | "));
  await browser.close();
  t.done();
})().catch((e) => { console.error(e); process.exit(1); });
