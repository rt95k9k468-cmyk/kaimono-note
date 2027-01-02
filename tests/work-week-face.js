/* 仕事の予定とやること・段3（docs/todo-items.md「仕事の予定とやること」）と、週の面の升（docs/todo-timeline.md「週と月」）。

   やることの紙の頭に「今日｜週」。開いたときは週。週の面は上の暦が見ている週の中身で、今週（題の右にまとめ）→ 七日の行 →
   期限（今週と過ぎたもの・赤くしない）→ やること（今週の印・5行まで・ほかは畳む）→ 来週の七日 → これから（畳む・開くと
   待つ・いつか も）。頭の右に「仕事だけ」（端末ごと＝localStorage・記録に書かない）。日を押せばその日の面。払えば次の週。
   日の行は小さい升：絵・右肩の一言・題。終日 → 時刻の順 → 時刻なし（星が先）→ 期限。地の濃さが役（今日の升と同じ色）。
   またがる予定は帯・毎日のくり返しは出さない。過ぎた日も畳まず低い升で（いつも七行）、今日は日付の列を塗り、終わった用事は灰に。
   日の過ぎたまだのやることは、書き換えずに今週へ（七日の行の過ぎた日には出さない・決めごと1）。
   右下の＋は紙。一行の読み（weekAdd）は受け箱の取り込みが使う（時刻があれば予定、日が今週なら今週の印、無ければこれから）。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/work-week-face.js */
const { open, checker } = require("./lib");

(async () => {
  const c = checker("work-week-face");
  const { browser, ctx, page, errors } = await open({
    weekFirst: true,
    before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 9, 21, 10, 0)); },   // 水曜
  });
  const W = await page.evaluate(() => {
    const U = KN.util, S = KN.store, w = U.weekOf("2026-10-21");
    const at = (k) => w.from <= k && k <= w.to;
    S.addTodo({ title: "打ち合わせ", due: "2026-10-19", time: "15:00", kind: "event", side: "work" });
    S.addTodo({ title: "定例", due: "2026-10-22", time: "09:30", repeat: "weekly", kind: "event", side: "work" });
    S.addTodo({ title: "出張", due: "2026-10-22", endDay: "2026-10-23", kind: "event", side: "work" });
    S.addTodo({ title: "電球を替える", due: "2026-10-22" });
    S.addTodo({ title: "朝の体操", due: "2026-10-21", repeat: "daily" });
    S.addTodo({ title: "経費の精算", deadline: "2026-10-23", side: "work" });
    S.addTodo({ title: "昨日の用事", due: "2026-10-20" });
    for (let i = 1; i <= 7; i++) S.addTodo({ title: "今週の" + i, weekMark: "2026-10-21" });
    S.addTodo({ title: "来週の歯医者", due: "2026-10-28", time: "11:00", kind: "event" });
    S.addTodo({ title: "棚の掃除" });
    S.addTodo({ title: "来月の用事", due: "2026-11-20" });
    S.addTodo({ title: "仕事の書類", side: "work" });
    S.setShelf(S.addTodo({ title: "返事を待つ件" }).id, "wait", "返事");
    S.setShelf(S.addTodo({ title: "いつか読む本" }).id, "someday");
    return { from: w.from, to: w.to, inWeek: at("2026-10-19") && at("2026-10-23") };
  });
  await page.waitForTimeout(400);
  const look = () => page.evaluate(() => {
    const scr = document.querySelector("#screen-todo");
    const wk = scr.querySelector(".wk");
    const txt = (s) => [...scr.querySelectorAll(s)].map((e) => e.textContent.trim());
    return {
      pressed: (scr.querySelector('.wk-faces .seg-btn[aria-pressed="true"]') || {}).textContent,
      week: wk ? wk.dataset.week : null,
      heads: [...scr.querySelectorAll(".wk-h")].map((e) => e.firstChild.textContent.trim()), range: txt(".wk-range"),
      rows: txt(".wk > .wk-list .wk-row .wk-name"),
      later: txt(".wk-later .wk-row .wk-name"),
      laterFacts: txt(".wk-later .wk-row .wk-fact"),
      work: (scr.querySelector(".wk-work") || {}).ariaPressed || null,
      facts: txt(".wk-row .wk-fact"),
      more: txt(".wk-more"),
      days: scr.querySelectorAll(".wk-day").length,
      allNames: [...scr.querySelectorAll(".wk .js-open")].map((e) => e.getAttribute("aria-label") || e.textContent.trim()),
      evs: [...scr.querySelectorAll(".wk-evs")].map((e) => ({ day: e.dataset.day, past: e.classList.contains("is-past"),
        names: [...e.querySelectorAll(".wk-n")].map((n) => n.textContent) })),
      bands: [...scr.querySelectorAll(".wk-band")].map((b) => ({ t: b.getAttribute("aria-label"), row: b.style.gridRow })),
      big: [...scr.querySelectorAll(".wk .wk-h:not(.is-sub)")].map((e) => e.firstChild.textContent.trim()),
      sum: txt(".wk-sum"), sumAt: !!scr.querySelector(".wk > .wk-h.is-top > .wk-sum"),
      dues: [...scr.querySelectorAll(".wk-ev.is-due")].map((e) => e.closest(".wk-evs").dataset.day + ":" + e.querySelector(".wk-n").textContent),
      road: !!scr.querySelector(".todo-day"),
      dayOf: (scr.querySelector(".todo-day") || {}).dataset ? scr.querySelector(".todo-day")?.dataset.day : null,
      late: scr.querySelectorAll(".tl-late").length,
      red: [...scr.querySelectorAll(".wk")].some((w) => w.querySelector(".is-late")),
    };
  });

  let a = await look();
  c.check("開いたときは週", a.pressed === "週" && !!a.week && !a.road, JSON.stringify(a));
  await page.waitForTimeout(1500);   // 行の置き直しの動きが終わってから
  const hit = await page.evaluate(() => {
    const b = document.querySelector("#screen-todo .day-slide:not(.is-peek) .wk-band"), r = b.getBoundingClientRect(), y = r.top + r.height / 2;
    const at = [r.left - 13, r.right + 1].map((x) => document.elementFromPoint(x, y));
    return { band: at.every((e) => !!e && b.contains(e)), at: at.map((e) => e && String(e.className)), rows: [...document.querySelectorAll("#screen-todo .day-slide:not(.is-peek) .wk-day")].map((e) => Math.round(e.getBoundingClientRect().height)) };
  });
  c.check("帯と過ぎた日の行の当たりは 44px 以上", hit.band && hit.rows.every((h) => h >= 44), JSON.stringify(hit));
  c.check("見出しは 今週 → 期限 → やること → 来週 → これから（日付の幅は来週だけ。今週はすぐ上の暦が言う）",
    a.heads.join() === "今週,期限,やること,来週,今後のやること" && a.range.join() === "10月26日〜11月1日", JSON.stringify([a.heads, a.range]));
  c.check("大きな見出しは 今週・来週・これから だけ（期限・やることは今週の中の小見出し）",
    JSON.stringify(a.big) === JSON.stringify(["今週", "来週", "今後のやること"]), JSON.stringify(a.big));
  c.check("期限は日まで（赤くしない）", a.rows[0] === "経費の精算" && /23日（金）まで/.test(a.facts[0]) && !a.red, JSON.stringify(a.facts));
  c.check("今週のやることは5行まで・ほかは畳む", a.rows.length === 6 && a.more[0] === "ほか3件", JSON.stringify([a.rows, a.more]));
  c.check("週はいつも七行（過ぎた日も畳まない。今週と来週）", a.days === 14 && a.evs[0].day === "2026-10-19", JSON.stringify([a.days, a.evs[0]]));
  c.check("まとめは見出しと同じ一行（予定の数・締切の数。長さが無ければ作業時間は出さない）",
    a.sumAt && a.sum.length === 1 && a.sum[0] === "予定 3件期限 1件", JSON.stringify(a.sum));
  const ev = (k) => (a.evs.find((e) => e.day === k) || { names: [] });
  c.check("予定とやることが日の行に（時刻の順）", JSON.stringify(ev("2026-10-22").names) === JSON.stringify(["定例", "電球を替える"]), JSON.stringify(ev("2026-10-22")));
  c.check("締切はその日の行にも（期限の欄にも残る）", a.dues.join() === "2026-10-23:経費の精算", JSON.stringify(a.dues));
  c.check("毎日のくり返しは出さない", !a.evs.some((e) => e.names.includes("朝の体操")));
  c.check("過ぎた日にまだのやることは出さない（今週へ戻る）", !a.evs.some((e) => e.names.includes("昨日の用事")), JSON.stringify(ev("2026-10-20")));
  c.check("過ぎた日の予定は残る（薄く）", W.inWeek ? ev("2026-10-19").past && ev("2026-10-19").names.includes("打ち合わせ") : true, JSON.stringify(ev("2026-10-19")));
  c.check("またがる予定は帯（二日ぶん）", a.bands.length === 1 && a.bands[0].t === "出張" && /\/\s*span 2|\d+ \/ \d+/.test(a.bands[0].row), JSON.stringify(a.bands));
  c.check("頭の札は週の面に出さない", a.late === 0, String(a.late));
  c.check("来週の行に来週の予定・くり返し", ev("2026-10-28").names.includes("来週の歯医者") && ev("2026-10-29").names.includes("定例"),
    JSON.stringify([ev("2026-10-28"), ev("2026-10-29")]));
  c.check("これからは畳んである", a.later.length === 0 && !a.allNames.includes("棚の掃除"), JSON.stringify(a.later));

  await page.click(".wk-later-h");
  await page.waitForTimeout(300);
  a = await look();
  c.check("これからを開くと 日の無いもの・先のもの → 待つ → いつか",
    a.later[0] === "来月の用事" && a.later.slice(1, 3).sort().join() === ["仕事の書類", "棚の掃除"].sort().join()
    && JSON.stringify(a.later.slice(3)) === JSON.stringify(["返事を待つ件", "いつか読む本"]), JSON.stringify(a.later));
  c.check("これからに今週・期限・二週の行のものは出さない",
    !a.later.some((n) => /今週の|経費|電球|昨日/.test(n)), JSON.stringify(a.later));
  c.check("見出しは 待つ・いつか", a.heads.includes("待ち") && a.heads.includes("いつか"), JSON.stringify(a.heads));
  c.check("先の日と待つものを小さく", a.laterFacts.includes("11月20日") && a.laterFacts.includes("返事"), JSON.stringify(a.laterFacts));

  await page.click(".wk-work");
  await page.waitForTimeout(400);
  a = await look();
  const keep = await page.evaluate(() => [localStorage.getItem("kaimono-note-todo-work"),
    JSON.stringify(KN.store.get()).includes("todo-work")]);
  c.check("仕事だけ：仕事のものだけ", a.work === "true" && a.rows.join() === "経費の精算"
    && JSON.stringify(a.later) === JSON.stringify(["仕事の書類"])
    && !a.allNames.some((n) => /電球|歯医者/.test(n)) && a.allNames.some((n) => n.includes("定例")) && a.allNames.includes("出張"), JSON.stringify(a));
  c.check("仕事だけは端末に（記録に書かない）", keep[0] === "1" && keep[1] === false, JSON.stringify(keep));
  await page.click(".wk-work");
  await page.waitForTimeout(400);
  a = await look();
  c.check("もう一度押すと全部", a.work === "false" && a.later.length === 5, JSON.stringify([a.work, a.later]));
  await page.click(".wk-later-h");
  await page.waitForTimeout(300);

  await page.click(".wk-more");
  await page.waitForTimeout(300);
  a = await look();
  c.check("ほかを開くと全部", a.rows.length === 9 && a.more[0] === "閉じる", JSON.stringify(a.rows));
  c.check("昨日のまだのやることは今週に（日は書き換えない）", a.rows.includes("昨日の用事")
    && await page.evaluate(() => KN.store.get().todos.find((x) => x.title === "昨日の用事").due === "2026-10-20"), JSON.stringify(a.rows));

  await page.click('.wk-faces .seg-btn[data-face="today"]');
  await page.waitForTimeout(500);
  a = await look();
  c.check("今日を押すと今日の面", a.pressed === "今日" && a.road && !a.week && a.dayOf === "2026-10-21", JSON.stringify(a));
  c.check("頭の札は今日の面にも出さない", a.late === 0, String(a.late));

  await page.click('.tab[data-tab="todo"]');
  await page.waitForTimeout(500);
  a = await look();
  c.check("席をもう一度押しても今日の面のまま（「いま」へ。構4c）", a.pressed === "今日" && !a.week, JSON.stringify(a.pressed));
  await page.click('.wk-faces .seg-btn[data-face="week"]');
  await page.waitForTimeout(500);
  a = await look();
  c.check("週は帯から", a.pressed === "週" && !!a.week, JSON.stringify(a.pressed));

  await page.click('.wk-day[data-day="2026-10-22"]');
  await page.waitForTimeout(500);
  a = await look();
  c.check("日を押すとその日の面", a.pressed === "今日" && a.dayOf === "2026-10-22", JSON.stringify([a.pressed, a.dayOf]));
  await page.click('.wk-faces .seg-btn[data-face="week"]');
  await page.waitForTimeout(500);

  // 払えば次の週（本物のタッチ。tests/day-swipe.js と同じ）
  const box = { y: 520 };
  const cdp = await ctx.newCDPSession(page);
  const pts = (x, y) => [{ x, y, radiusX: 12, radiusY: 12, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(330, box.y) });
  for (let i = 1; i <= 12; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(330 - 24 * i, box.y) });
    await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(900);
  a = await look();
  const next = await page.evaluate((f) => KN.util.shiftDay(f, 7), W.from);
  c.check("払えば次の週（見出しは来週だけ・期限・やることは今週だけ）", a.week === next
    && a.heads.join() === "来週" && a.days === 7, JSON.stringify([a.week, next, a.heads, a.days]));

  // 済ませる
  await page.click('.tab[data-tab="todo"]');   // 席の二度押しで今日の面の今日へ（構4c）、週は帯から
  await page.waitForTimeout(300);
  await page.click('.wk-faces .seg-btn[data-face="week"]');
  await page.waitForTimeout(500);
  await page.click('.wk-row[data-id] .check');
  await page.waitForTimeout(600);
  const done = await page.evaluate(() => KN.store.get().todos.find((t) => t.title === "経費の精算").done);
  c.check("期限の行から済ませられる", done === true);

  // 右下の＋は、どの面でも紙（一行の小窓は 2026年10月20日にやめた——利用者「無駄なステップ」）
  await page.click(".add-fab.js-open-add");
  await page.waitForTimeout(500);
  const pop = await page.evaluate(() => ({ quick: !!document.querySelector(".note-pop.is-quick"), sheet: !!document.querySelector(".sheet.is-open") }));
  c.check("＋：週の面でも紙（一行の小窓は出ない）", !pop.quick && pop.sheet, JSON.stringify(pop));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  // 一行の読み（weekAdd）は受け箱の取り込みが使う。時刻があれば予定、日が今週なら今週の印、日が無ければこれから
  await page.evaluate(() => ["資料を作る 金曜", "歯医者 明日 15時", "棚を拭く", "今日 書類を出す"].forEach((x) => KN.screens.todo.weekAdd(x, { quiet: true })));
  await page.waitForTimeout(300);
  const got = await page.evaluate(() => ["資料を作る", "歯医者", "棚を拭く", "書類を出す"].map((n) => {
    const t = KN.store.get().todos.find((x) => x.title === n);
    return t ? [t.due || "", t.weekMark || "", t.kind || "", t.time || ""].join("/") : null;
  }));
  c.check("一行の読み：日が今週なら今週の印・時刻があれば予定・日が無ければこれから・今日なら今日も",
    JSON.stringify(got) === JSON.stringify(["2026-10-23/2026-10-23//", "2026-10-22//event/15:00", "///", "2026-10-21/2026-10-21//"]),
    JSON.stringify(got));

  /* 今日の面から週へ移ると頭から：送ってあっても、今週の見出しと月曜からの行が見える。 */
  await page.evaluate(() => { KN.app.scrollerOf(document.querySelector("#screen-todo")).scrollTop = 400; });
  await page.click('#screen-todo .wk-faces [data-face="today"]'); await page.waitForTimeout(500);
  await page.click('#screen-todo .wk-faces [data-face="week"]'); await page.waitForTimeout(600);
  const hid = await page.evaluate(() => {
    const scr = document.querySelector("#screen-todo");
    const sc = KN.app.scrollerOf(scr), first = scr.querySelector(".wk .wk-week .wk-day");
    const now = scr.querySelector(".wk-day.is-today"), bar = scr.querySelector(".wk-faces").getBoundingClientRect().bottom;
    return { top: sc.scrollTop, first: first.dataset.day,
      head: Math.round(scr.querySelector(".wk > .wk-h").getBoundingClientRect().top - bar), seen: now.getBoundingClientRect().bottom <= sc.getBoundingClientRect().bottom };
  });
  c.check("週へ移ると頭から：今週の見出しが帯のすぐ下・月曜から・今日の行も見えている",
    hid.top === 0 && hid.first === "2026-10-19" && Math.abs(hid.head) <= 2 && hid.seen, JSON.stringify(hid));

  /* 点検9：何も無い日の日付と曜日は透かさない（透かして 3.2:1・2.3:1 だった）。数字は二番目の墨。 */
  const faint = await page.evaluate(() => {
    const days = [...document.querySelectorAll("#screen-todo .wk-day.is-empty:not(.is-today)")];
    const ink2 = getComputedStyle(document.documentElement).getPropertyValue("--c-text-2").trim();
    const probe = document.createElement("i"); probe.style.color = ink2; document.body.append(probe);
    const want = getComputedStyle(probe).color; probe.remove();
    return { n: days.length, see: days.filter((d) => [".wk-dn", ".wk-wd"].some((q) => getComputedStyle(d.querySelector(q)).opacity !== "1")).length,
      ink: days.filter((d) => !["0", "6"].includes(d.dataset.wd) && !d.classList.contains("is-holiday")).every((d) => getComputedStyle(d.querySelector(".wk-dn")).color === want) };
  });
  c.check("点検9：空き日の日付・曜日は透かさない・数字は二番目の墨", faint.n > 0 && faint.see === 0 && faint.ink, JSON.stringify(faint));

  /* 精読26：今日の日付の列（主色の塗り）の数字は塗りの上の字（--c-text-on）。 */
  const todayInk = await page.evaluate(() => {
    const probe = document.createElement("i"); probe.style.color = "var(--c-text-on)"; document.body.append(probe);
    const want = getComputedStyle(probe).color; probe.remove();
    const at = (k) => document.querySelector(`#screen-todo .wk-day[data-day="${k}"]`), bg = (e) => getComputedStyle(e).backgroundColor;
    probe.style.background = "var(--c-primary-fill)"; document.body.append(probe); const fill = bg(probe); probe.remove();
    return { wk: getComputedStyle(at("2026-10-21").querySelector(".wk-dn")).color, want, fill, today: bg(at("2026-10-21")), sun: bg(at("2026-10-25")) };
  });
  c.check("今日は日付の列を塗り、数字は塗りの上の字（日曜は塗らない）", todayInk.wk === todayInk.want && todayInk.today === todayInk.fill && /rgba\(0, 0, 0, 0\)|transparent/.test(todayInk.sun), JSON.stringify(todayInk));

  /* 升：並びは 終日 → 時刻 → 時刻なし（星が先）→ 期限。地の濃さが役で、色は今日の升と同じ札。 */
  const tiles = await page.evaluate(async () => {
    const S = KN.store, wait = (ms) => new Promise((r) => setTimeout(r, ms)), scr = document.querySelector("#screen-todo"), day = "2026-10-24";
    S.addTodo({ title: "申し込み", deadline: day, flagged: true });
    S.addTodo({ title: "本を返す", due: day });
    S.addTodo({ title: "書類を出す", due: day, flagged: true });
    S.addTodo({ title: "夕食会", due: day, time: "19:00", kind: "event" });
    S.addTodo({ title: "展示会", due: day, kind: "event" });
    S.addTodo({ title: "面談", due: "2026-10-21", time: "10:30", minutes: 30, kind: "event" });
    await wait(500);
    const row = (k) => scr.querySelector(`.day-slide:not(.is-peek) .wk-evs[data-day="${k}"]`), box = row(day);
    const probe = document.createElement("i"); box.append(probe);
    const ink = (v) => { probe.style.background = `var(${v})`; return getComputedStyle(probe).backgroundColor; };
    const want = { ev: ink("--c-ink-4"), task: ink("--c-surface-2"), star: ink("--c-sel"), sheet: ink("--c-sheet") }; probe.remove();
    const all = [...box.querySelectorAll(".wk-ev")], bg = (e) => getComputedStyle(e).backgroundColor, old = row("2026-10-19").querySelector(".wk-ev");
    const next = ["2026-10-22", "2026-10-23", "2026-10-24"].map((k) => { const i = document.createElement("i"); i.style.background = "var(--c-ink-3)"; row(k).append(i); const c = bg(i); i.remove(); return c; });
    return { next, names: all.map((e) => e.querySelector(".wk-n").textContent), says: all.map((e) => (e.querySelector(".wk-t") || {}).textContent || ""),
      art: [...scr.querySelectorAll(".wk-ev")].every((e) => e.querySelector(".tl-ico").childElementCount), bg: all.map(bg), want,
      size: all.map((e) => [e.offsetWidth, e.offsetHeight]), old: [bg(old), old.offsetHeight, parseFloat(getComputedStyle(old, "::before").height)],
      room: scr.querySelector(".wk-week").scrollWidth <= scr.clientWidth, at: [630, 665].map((m) => { const r = row("2026-10-21"); return KN.keep.now(r)(r, m); }) };   // 分の拍（paintNowAll と同じ呼び方）
  });
  c.check("升の並び：終日 → 時刻 → 時刻なし（星が先）→ 期限", tiles.names.join() === "展示会,夕食会,書類を出す,本を返す,申し込み" && tiles.says.join() === ",19:00,,,期限", JSON.stringify([tiles.names, tiles.says]));
  c.check("どの升にも絵", tiles.art);
  c.check("一段濃い刷り色（--c-ink-3。次の升の地）も、その日の色（日を払うあいだ、前の日の色で出ていた）", new Set(tiles.next).size === 3, JSON.stringify(tiles.next));
  c.check("地の濃さが役：予定は刷り色・やることは沈んだ面・星は墨（期限の日の升は、星でも塗らない）",
    JSON.stringify(tiles.bg) === JSON.stringify([tiles.want.ev, tiles.want.ev, tiles.want.star, tiles.want.task, tiles.want.task]), JSON.stringify([tiles.bg, tiles.want]));
  c.check("升は 44px 以上・横にはみ出さない。過ぎた日は低い紙の色の升で、押せる所は 44px", tiles.room && tiles.size.every(([w, h]) => w >= 64 && h >= 44)
    && tiles.old[0] === tiles.want.sheet && tiles.old[1] < 44 && tiles.old[2] >= 44, JSON.stringify([tiles.size, tiles.old, tiles.room]));
  c.check("今日の行は、用事が終わる拍で組み直す（途中の拍では動かさない）", tiles.at[0] === false && tiles.at[1] === true, JSON.stringify(tiles.at));
  await page.clock.setFixedTime(new Date(2026, 9, 21, 11, 30));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(500);
  const over = await page.evaluate(() => [...document.querySelectorAll('#screen-todo .day-slide:not(.is-peek) .wk-evs[data-day="2026-10-21"] .wk-ev')].map((e) => e.querySelector(".wk-n").textContent + (e.classList.contains("is-past") ? "＊" : "")));
  c.check("終わった用事は灰に（ほかはそのまま）", over.includes("面談＊") && over.filter((x) => x.endsWith("＊")).length === 1, JSON.stringify(over));
  await page.clock.setFixedTime(new Date(2026, 9, 21, 10, 0));
  /* 押すと紙、升の無い所を押すとその日。 */
  await page.click('#screen-todo .day-slide:not(.is-peek) .wk-evs[data-day="2026-10-24"] .wk-ev >> nth=1'); await page.waitForTimeout(600);
  const sheetOf = await page.evaluate(() => { const s = document.querySelector(".sheet.is-open .hero-title"); return s ? s.value || s.textContent : ""; });
  await page.keyboard.press("Escape"); await page.waitForTimeout(500);
  const gap = await page.evaluate(() => { const b = document.querySelector('#screen-todo .day-slide:not(.is-peek) .wk-evs[data-day="2026-10-19"]').getBoundingClientRect(), at = [b.right - 6, b.top + b.height / 2];
    return { at, hit: document.elementFromPoint(...at).className }; });
  await page.mouse.click(...gap.at); await page.waitForTimeout(600);
  a = await look();
  c.check("升を押すと紙・升の無い所を押すとその日の面", sheetOf === "夕食会" && /wk-evs/.test(gap.hit) && a.pressed === "今日" && a.dayOf === "2026-10-19", JSON.stringify([sheetOf, gap, a.pressed, a.dayOf]));
  await page.evaluate(() => KN.store.get().todos.filter((t) => ["申し込み", "本を返す", "書類を出す", "夕食会", "展示会", "面談"].includes(t.title)).forEach((t) => KN.store.removeTodo(t.id)));

  /* 今日の面：時刻の無い予定と、何日にもまたがる予定の二日目からは、板の上の「終日」の一行に。押せばその紙。 */
  const whole = await page.evaluate(async () => {
    const S = KN.store, wait = (ms) => new Promise((r) => setTimeout(r, ms)), scr = document.querySelector("#screen-todo");
    S.addTodo({ title: "展示会", due: "2026-10-23", kind: "event" });
    S.addTodo({ title: "研修", due: "2026-10-22", endDay: "2026-10-24", time: "09:00", kind: "event" });
    const rows = () => [...scr.querySelectorAll(".day-slide:not(.is-peek) .tl-row.is-whole")].map((e) => (e.querySelector(".tl-ico").remove(), e.textContent.replace(/\s+/g, "")));   // 絵（引けない題は頭の一字）は読まない
    const head = () => (scr.querySelector(".day-slide:not(.is-peek) .tl-whole-h") || {}).textContent;
    const scale = () => [...scr.querySelectorAll(".day-slide:not(.is-peek) .tl-row:not(.is-whole) .item-name")].map((e) => e.textContent.trim());
    scr.querySelector('.seg-btn[data-face="today"]').click(); await wait(700); KN.screens.todo.goDay("2026-10-22"); await wait(900);
    const first = [rows(), scale()];
    KN.screens.todo.goDay("2026-10-23"); await wait(900);
    const second = [rows(), scale(), head()];
    scr.querySelector(".day-slide:not(.is-peek) .tl-row.is-whole .tl-open").click(); await wait(800);
    const sheet = document.querySelector(".sheet.is-open"), txt = (s) => sheet.querySelector(s).textContent.replace(/\s+/g, " ").trim();
    return { first, second, end: txt(".js-row-end"), time: txt(".js-row-time") };
  });
  c.check("初日：出張は終日の一行・時刻のある研修は時刻の升に", whole.first[0].join() === "出張〜10/23" && whole.first[1].includes("研修"), JSON.stringify(whole.first));
  c.check("二日目：出張・研修・展示会とも「終日」の一行に（終わりの日つき）", whole.second[2] === "終日" && ["出張〜10/23", "展示会", "研修〜10/24"].every((x) => whole.second[0].includes(x)) && !whole.second[1].some((x) => ["出張", "展示会", "研修"].includes(x)), JSON.stringify(whole.second));
  c.check("押すと紙。終わりの日と「終日」", /10月23日\(金\)まで ?2日間/.test(whole.end) && whole.time === "終日", JSON.stringify([whole.end, whole.time]));

  c.check("エラーなし", !errors.length, errors.join(" / "));
  await browser.close();
  c.done();
})();
