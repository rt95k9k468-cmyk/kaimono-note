/* 月の面（2026年10月19日、利用者。docs/todo-items.md「仕事の予定とやること」の「見本に寄せた週」の続き）。

   面は 今日｜週｜月。「月」を押すと暦が月の段に開き、下はその月の予定・やること・締切を日ごとに（予定の無い日は出さない・
   週の面と同じ小さい升・またがる予定は始まりの日に「〜終わりの日」・見出しの右に今月のまとめ）。暦の日を押すとその日の行へ送り、題もその日。
   紙を送ると暦の輪と題がついてくる。暦を畳めば週の面、「今日」「週」へ移れば暦は週へ畳む。
   暦の印は先の日の名前（代表は予定 → やること → 締切。cal-done-repeat）。月の面は暦を画面の65%まで背高に、名前は入るだけ・あふれは「+n」。
   月の面の暦は全タブの暦の札に書かない（ほかのタブへ移っても暦は週）。

   しるし帳は外した（2026年12月、利用者）：月の面にも「しるし」の札は無い。済んだ日の写しと store.toggleMark は残す。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/work-month-face.js */
const { open, checker } = require("./lib");

(async () => {
  const c = checker("work-month-face");
  const { browser, page, errors } = await open({
    weekFirst: true,
    before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 9, 21, 10, 0)); },   // 水曜
  });
  const h0 = await page.evaluate(() => document.querySelector('#head .cal-day[data-day="2026-10-23"]').getBoundingClientRect().height);
  await page.evaluate(() => {
    const S = KN.store;
    S.addTodo({ title: "打ち合わせ", due: "2026-10-19", time: "15:00", kind: "event", side: "work" });
    S.addTodo({ title: "定例", due: "2026-10-22", time: "09:30", repeat: "weekly", kind: "event", side: "work" });
    S.addTodo({ title: "電球を替える", due: "2026-10-22" });
    S.addTodo({ title: "書類", due: "2026-10-22", time: "13:00", minutes: 90 });
    S.addTodo({ title: "出張", due: "2026-10-27", endDay: "2026-10-28", kind: "event", side: "work" });
    S.addTodo({ title: "経費の精算", deadline: "2026-10-23", side: "work" });
    S.addTodo({ title: "朝の体操", due: "2026-10-21", repeat: "daily" });
    for (let i = 0; i < 40; i++) S.addTodo({ title: "先の用事" + i, due: "2026-10-30" });
  });
  await page.waitForTimeout(300);
  await page.click('#screen-todo .wk-faces [data-face="month"]');
  await page.waitForTimeout(700);
  const mtop = await page.evaluate(() => {
    const scr = document.querySelector("#screen-todo"), sc = KN.app.scrollerOf(scr);
    const d = [...scr.querySelectorAll(".mo .mo-day")];
    return { top: sc.scrollTop, n: d.length, first: d[0] && d[0].dataset.day, hit: d.find((e) => e.dataset.day >= "2026-10-21").getBoundingClientRect().top - d[0].getBoundingClientRect().top };
  });
  c.check("月の面は今日以後が頭・過ぎた日は上へ隠れる", mtop.first < "2026-10-21" && mtop.top > 0, JSON.stringify(mtop));
  /* 升の背は 44px＝的（redesign 11節の W8）。過ぎた日の低い升は、上下へ的だけ延ばす。 */
  const evH = await page.$$eval("#screen-todo .mo .wk-ev", (x) => x.map((e) => Math.round(Math.max(e.offsetHeight, parseFloat(getComputedStyle(e, "::before").height) || 0))));
  c.check("月の面の升は 44px（指の的）", evH.length > 3 && evH.every((h) => h >= 44), JSON.stringify(evH));
  const look = () => page.evaluate(() => {
    const scr = document.querySelector("#screen-todo");
    const cal = document.querySelector("#head .cal");
    const cell = (k) => cal.querySelector(`.cal-day[data-day="${k}"]:not(.is-out)`);
    const name = (k) => { const n = [...cell(k).querySelectorAll(".cal-span b, .cal-name")].find((e) => getComputedStyle(e).display !== "none"); return n ? n.textContent : ""; };
    const day = (k) => { const d = scr.querySelector(`.mo-day[data-day="${k}"]`); return d ? [...d.querySelectorAll(".wk-ev")].map((e) => [".wk-t", ".wk-n"].map((q) => (e.querySelector(q) || {}).textContent || "").join("")) : null; };
    return {
      face: (scr.querySelector('.wk-faces .seg-btn[aria-pressed="true"]') || {}).textContent,
      open: KN.store.calPrefs("todo").open, week: cal.classList.contains("is-week"),
      days: [...scr.querySelectorAll(".mo-day")].map((d) => d.dataset.day),
      d22: day("2026-10-22"), d27: day("2026-10-27"), d23: day("2026-10-23"), d19: day("2026-10-19"),
      sum: (scr.querySelector(".mo .wk-sum") || {}).textContent || "",
      n22: name("2026-10-22"), n23: name("2026-10-23"), n27: name("2026-10-27"), n24: name("2026-10-24"),
      h: cell("2026-10-23").getBoundingClientRect().height,
      bottom: cal.getBoundingClientRect().bottom, vh: innerHeight, tall: cal.classList.contains("is-tall"),
      d30: [...cell("2026-10-30").querySelectorAll(".cal-name")].filter((n) => getComputedStyle(n).display !== "none").length,
      more30: ((e) => (e ? getComputedStyle(e.firstElementChild, "::before").content.replace(/"/g, "") : ""))([...cell("2026-10-30").querySelectorAll(".cal-name")].filter((n) => getComputedStyle(n).display !== "none").pop()),
      title: document.querySelector("#head .js-day-title")?.textContent || "",
      here: cal.querySelector(".cal-day.is-here")?.dataset.day || null,
    };
  });
  let a = await look();
  /* 月の面の暦は月の面のもの。全タブの暦の札（open）は書かない（2026年10月25日。書いていたので、ほかのタブへ移ると暦が月で出ていた）。 */
  c.check("月を押すと月の面・暦は月の段（全タブの札は書かない）", a.face === "月" && !a.open && !a.week, JSON.stringify([a.face, a.open, a.week]));
  c.check("予定のある日だけ（過ぎた日は予定だけ・毎日のくり返しは出さない）",
    JSON.stringify(a.days) === JSON.stringify(["2026-10-19", "2026-10-22", "2026-10-23", "2026-10-27", "2026-10-29", "2026-10-30"]), JSON.stringify(a.days));
  // 右肩の一言（始まりの時刻）→ 題。終わりの時刻・長さは押した紙に
  c.check("升は時刻の順・時刻の無いものはあと", JSON.stringify(a.d22) === JSON.stringify(["9:30定例", "13:00書類", "電球を替える"]), JSON.stringify(a.d22));
  c.check("期限とまたがる予定は、右肩に「期限」「〜終わりの日」", a.d23.join() === "期限経費の精算" && a.d27.join() === "〜10/28出張", JSON.stringify([a.d23, a.d27]));
  const sumFirst = await page.evaluate(() => { const s = document.querySelector("#screen-todo .mo .wk-sum"); return !!s && s.parentElement.matches(".wk-h.is-top") && s.parentElement.firstElementChild.textContent === "10月" && s.parentElement.nextElementSibling.matches(".mo-list"); });
  c.check("今月のまとめ（予定の数・作業時間・締切）は見出しと同じ一行、すぐ下から日の行", sumFirst && /予定 4件/.test(a.sum) && /作業時間 1時間30分/.test(a.sum) && /期限 1件/.test(a.sum), a.sum);
  c.check("暦の月の段に名前（代表は予定。またがる予定は帯の中に一度）", a.n22 === "定例" && a.n23 === "経費の精算" && a.n27 === "出張" && a.n24 === "", JSON.stringify([a.n22, a.n23, a.n27, a.n24]));
  const fold = await page.evaluate(() => {
    const t = [...document.querySelector('#head .cal-day[data-day="2026-10-23"]:not(.is-out) .cal-name b').childNodes].filter((n) => n.nodeType === 3);
    const tops = t.map((n) => { const r = document.createRange(); r.selectNodeContents(n); return [...new Set([...r.getClientRects()].map((x) => Math.round(x.top)))]; });
    return { parts: t.map((n) => n.data).join("／"), tops };
  });
  c.check("五・六字の札は文節で折る（一字だけ二行目に落ちない）", fold.parts === "経費の／精算" && fold.tops.every((x) => x.length === 1) && fold.tops[1][0] > fold.tops[0][0], JSON.stringify(fold));
  /* 週の升は数字 30px＋札二段で 70px（R2）。背の高い月の升は、65% に六週を収めるので約 87px。 */
  c.check("月の面は暦が画面の65%まで背高", a.tall && a.h > h0 + 10 && Math.abs(a.bottom - a.vh * 0.65) < 8, JSON.stringify([h0, a.h, a.bottom, a.vh]));
  c.check("入りきらない数は最後の札の右に「+n」", a.d30 >= 1 && a.more30 === `+${40 - a.d30}`, JSON.stringify([a.d30, a.more30]));

  // 月の面のままからだへ移っても、そちらの暦は週のまま。戻れば月の面（背の高い月）
  const calOf = () => page.evaluate(() => { const c = document.querySelector("#head .cal"); return { week: c.classList.contains("is-week"), tall: c.classList.contains("is-tall") }; });
  await page.click("#tabbar .tab-diet"); await page.waitForTimeout(700);
  const shop = await calOf();
  await page.click("#tabbar .tab-todo"); await page.waitForTimeout(700);
  const back = await calOf();
  a = await look();
  c.check("月の面からからだへ移っても暦は週・戻れば月の面", shop.week && !shop.tall && back.tall && a.face === "月", JSON.stringify([shop, back, a.face]));

  // 暦の日を押すと、その日の行へ送り、題と輪もその日
  await page.click('#head .cal-day[data-day="2026-10-30"]');
  await page.waitForTimeout(900);
  const pos = await page.evaluate(() => {
    const sc = KN.app.scrollerOf(document.querySelector("#screen-todo"));
    const r = document.querySelector('#screen-todo .mo-day[data-day="2026-10-30"]').getBoundingClientRect();
    const bar = document.querySelector("#screen-todo .wk-faces").getBoundingClientRect().bottom - sc.getBoundingClientRect().top + 16;   // 貼りつく「今日｜週｜月」の帯と、その下の溶かし
    return { top: r.top - sc.getBoundingClientRect().top, scroll: sc.scrollTop, bar };
  });
  a = await look();
  /* 帯の溶かしのすぐ下（帯の裏に隠れない）。 */
  c.check("暦の日を押すと、その日の行へ（面は月のまま・帯に隠れない）", a.face === "月" && pos.scroll > 0 && pos.bar > 0
    && Math.abs(pos.top - pos.bar) < 2, JSON.stringify(pos));
  c.check("輪と題もその日", a.here === "2026-10-30" && /30日/.test(a.title), JSON.stringify([a.here, a.title]));

  // 紙を頭へ送り戻すと、輪がついてくる
  await page.evaluate(() => {
    const sc = KN.app.scrollerOf(document.querySelector("#screen-todo"));
    const r = document.querySelector('#screen-todo .mo-day[data-day="2026-10-22"]').getBoundingClientRect();
    sc.scrollTop += r.top - sc.getBoundingClientRect().top - 10;
    sc.dispatchEvent(new Event("scroll"));
  });
  await page.waitForTimeout(400);
  a = await look();
  c.check("送ると暦の輪がついてくる", a.here === "2026-10-22", String(a.here));

  // 同じ日を続けて二度押すと、その日に足す紙（一度目は送るだけ）
  await page.click('#head .cal-day[data-day="2026-10-28"]'); await page.waitForTimeout(120);
  const once = await page.$(".sheet.is-open");
  await page.click('#head .cal-day[data-day="2026-10-28"]'); await page.waitForTimeout(600);
  const dbl = await page.evaluate(() => (document.querySelector(".sheet.is-open") || {}).textContent || "");
  c.check("月の面で日を二度押すと、その日に足す紙", !once && /10月28日/.test(dbl), dbl.replace(/\s+/g, " ").slice(0, 80));
  await page.keyboard.press("Escape"); await page.waitForTimeout(500);

  // 週へ移ると暦は週へ畳む
  await page.click('#screen-todo .wk-faces [data-face="week"]');
  await page.waitForTimeout(700);
  a = await look();
  c.check("週へ移ると暦は週の段・名前は週の段にも出す", a.face === "週" && !a.open && a.week && !a.tall && a.n22 === "定例", JSON.stringify([a.face, a.open, a.week, a.n22]));

  // 月 → 題を押して暦を畳むと週の面
  await page.click('#screen-todo .wk-faces [data-face="month"]');
  await page.waitForTimeout(700);
  await page.click("#head .js-day-title");
  await page.waitForTimeout(700);
  a = await look();
  c.check("題を押して暦を畳むと週の面", a.face === "週" && !a.open && a.week && !a.tall, JSON.stringify([a.face, a.open, a.week, a.tall]));

  // 札が月を開いていたら、月の面を出るとき週へ畳む（docs/todo-items.md「今日・週へは暦を週へ畳む」）
  await page.evaluate(() => KN.store.setCalPref("todo", { open: true }));
  await page.waitForTimeout(300);
  await page.click('#screen-todo .wk-faces [data-face="month"]');
  await page.waitForTimeout(700);
  const opened = await calOf();
  await page.click('#screen-todo .wk-faces [data-face="today"]');
  await page.waitForTimeout(700);
  a = await look();
  c.check("札が月でも、月の面は背の高い月・出れば週へ畳む", opened.tall && !opened.week && a.face === "今日" && !a.open && a.week, JSON.stringify([opened, a.face, a.open, a.week]));

  /* ---- しるし帳は外した ---- */
  await page.click('#screen-todo .wk-faces [data-face="month"]');
  await page.waitForTimeout(700);
  c.check("月の面に「しるし」の札は無い", !(await page.$("#screen-todo .wk-marks")) && !(await page.$("#screen-todo .mk-t")));
  c.check("写しの道は残る：先の日は押しても書かない", await page.evaluate(() => KN.store.toggleMark(
    KN.store.get().todos.find((t) => t.title === "朝の体操" && !t.trace).id, "2026-10-25") === null));

  /* 広い幅：帯の暦が左の大きな盤へ縮んで寄る。その途中で測っても、見ている日の四角は数字の上に居る（KN.calGrid.ring）。 */
  await page.click('#screen-todo .wk-faces [data-face="week"]');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(900);
  const ringOff = async (f) => { await page.click(`#screen-todo .wk-faces [data-face="${f}"]`); await page.waitForTimeout(1000);
    return page.evaluate(() => { const g = [...document.querySelectorAll(".cal-grid")].find((x) => x.getBoundingClientRect().width > 300 && x.querySelector(".cal-ring.is-on"));
      if (!g) return null; const r = g.querySelector(".cal-ring").getBoundingClientRect(), n = g.querySelector(".cal-day.is-here .cal-n").getBoundingClientRect();
      return Math.max(Math.abs(r.left - n.left), Math.abs(r.top - n.top)); }); };
  const offs = [await ringOff("month"), await ringOff("week"), await ringOff("month")];
  c.check("広い幅で週⇄月を行き来しても、見ている日の四角は数字の上", offs.every((v) => v != null && v <= 1), JSON.stringify(offs));

  c.check("エラーなし", !errors.length, errors.join(" / "));
  await browser.close();
  c.done();
})();
