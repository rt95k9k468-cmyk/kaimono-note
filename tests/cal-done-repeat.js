/* 暦の札（KN.calGrid.names）：先の日の用事の名だけ、墨の字で。今日（下の表にある）と過ぎた日（日を押せば出る）には出さない。
   電話は先頭の一件を二行まで・640px からは一行ずつ三つ、入りきらない数は最後の札の終わりの行に「+n」。

   時計は木曜（2026年10月1日）に止める。前は本当の今日の2日前を見ていたので、日曜・月曜に回すと、その日が
   週の暦の外（前の週）になって落ちていた（R19）。 */
const { open, checker } = require("./lib");

(async () => {
  const t = checker("cal-done-repeat");
  const { browser, page, errors } = await open({
    before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 9, 1, 10, 0)); },
  });
  await page.evaluate(async () => {
    const S = KN.store, D = (n) => KN.util.shiftDay(KN.util.todayKey(), n);
    S.addTodo({ title: "過ぎてまだ", due: D(-2) });
    S.toggleTodo(S.addTodo({ title: "過ぎて済み", due: D(-1) }).id);
    S.addTodo({ title: "今日の用事", due: D(0), time: "11:00", minutes: 30 });
    S.addTodo({ title: "毎日の体操", due: D(0), repeat: "daily" });
    ["病院の予約を取りなおす", "資料をまとめる", "買い物へ行く", "電話する", "洗濯"].forEach((title, i) => S.addTodo({ title, due: D(1), time: `${11 + i}:00`, minutes: 30, ...(i ? {} : { kind: "event" }) }));
    S.addTodo({ title: "会議", due: D(2) });
    await new Promise((r) => setTimeout(r, 500));
    KN.app.showScreen("todo");
    await new Promise((r) => setTimeout(r, 700));
  });
  const look = () => page.evaluate(() => {
    const cell = (n) => document.querySelector(`#head .cal-day[data-day="${KN.util.shiftDay(KN.util.todayKey(), n)}"]`);
    const one = (n) => [...cell(n).querySelectorAll(".cal-name")].filter((e) => getComputedStyle(e).display !== "none").map((e) => {
      const b = e.firstElementChild, s = getComputedStyle(e), r = document.createRange(); r.selectNodeContents(b);
      const say = [getComputedStyle(b, "::before").content, getComputedStyle(e, "::after").content].find((c) => /\+/.test(c)) || "";
      return { t: b.textContent, say, dots: getComputedStyle(b).display !== "block", h: e.offsetHeight, w: e.offsetWidth, lines: new Set([...r.getClientRects()].filter((x) => x.width).map((x) => Math.round(x.top))).size, fs: parseFloat(s.fontSize), bg: s.backgroundColor, ink: s.color, fw: s.fontWeight };
    });
    const ink = (v) => { const i = document.createElement("i"); i.style.color = `var(${v})`; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; };
    const dots = cell(1).querySelector(".cal-dots").getBoundingClientRect();
    const ring = document.querySelector("#head .cal-ring");
    return { days: [-2, -1, 0, 1, 2].map((n) => one(n).map((x) => x.t)), a: one(1), b: one(2), dots: Math.round(dots.height), gray: ink("--c-text-2"),
      load: [-2, -1, 0, 1].map((n) => cell(n).dataset.load), ring: getComputedStyle(ring).backgroundColor, sel: ink("--c-sel") };
  });
  const p = await look();
  t.check("札は先の日だけ（過ぎた日と今日には出さない・毎日のくり返しも出さない）", JSON.stringify(p.days) === JSON.stringify([[], [], [], ["病院の予約を取りなおす"], ["会議"]]), JSON.stringify(p.days));
  const [a] = p.a;
  t.check("電話：先頭の一件を二行・残りは「+4」", p.a.length === 1 && a.say === '"+4"' && a.h === 30 && a.h <= p.dots && a.lines >= 2, JSON.stringify([p.a, p.dots]));
  t.check("一件だけの日に「+n」は無い", p.b.length === 1 && p.b[0].say === "", JSON.stringify(p.b));
  t.check("長い名の「…」は「+n」の無い札だけ（浮きの幅を知らずに重なる）", !a.dots && p.b[0].dots, JSON.stringify([a.dots, p.b[0].dots]));
  t.check("色は墨だけ（予定にも地の色を付けない）・字は 11px から", p.a.concat(p.b).every((x) => x.bg === "rgba(0, 0, 0, 0)" && x.ink === p.gray && x.fw === "400" && x.fs >= 11), JSON.stringify(p.a.concat(p.b)));
  t.check("過ぎた日の数字は細いまま（埋まりぐあいを言うのは今日から）", p.load[0] === "0" && p.load[1] === "0" && +p.load[3] > 0, JSON.stringify(p.load));
  t.check("見ている日の四角は墨", p.ring === p.sel, JSON.stringify([p.ring, p.sel]));
  await page.setViewportSize({ width: 744, height: 1000 });
  await page.waitForTimeout(500);
  const w = await look();
  t.check("640px から：一行ずつ三つ・残りは三つ目の右に「+2」", w.a.length === 3 && w.a.every((x) => x.h === 20) && w.a.map((x) => x.say).join() === ',,"+2"', JSON.stringify(w.a));
  t.check("ページのエラーなし", !errors.length, errors.join(" / "));
  await browser.close();
  t.done();
})();
