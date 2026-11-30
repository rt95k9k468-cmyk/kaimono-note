/* 紙を横に払って日を送る（js/day-swipe.js、2026年9月28日）。どれも本物のタッチ。

   時計を 2026年9月15日(火) 10:00 に止め、やることに時間つきの用事と長期
   タスクを置く。
   - 長期タスクの下の空白（紙の中・器の外）から払っても日が動く（やること・daily）
   - 着地で親指が少し縦に転がってから横へ払っても取る（前は 5px で縦に決めきっていた）
   - 斜め（水平から40°ほど）の払いも取る。縦の送りは取らない
   - 短く速く弾けば行く。引いてから逆へ弾き返すと戻る
   - 滑っている最中に続けてもう一度払うと、二日進む（前は一日だった）
   - 着いた紙は押せる（inert・is-peek が残らない）。DOM の紙は一枚に戻る
   - 題の字は転がって入れ替わる（変わった字だけ・転がっているあいだも
     textContent は新しい日・終われば素の字）。席を移っても転がらない
   - 動きを減らす設定では転がらない
   - 週をまたぐと、週の帯が送った向きから滑り込む（Web Animations が一つ走る）
   - 滑っている途中の覗き見の紙を押しても、押したことにならない
   払いのあとは決め打ちの ms ではなく `settled()`（止まった印）を待つ。払いの検査は `at()` で始めの日を
   置き直してから——一つ落ちても、あとの検査が前の日を引き継いで連鎖して落ちない。
   指の時刻は機械の重さに左右させない（P7。全部の回しで時々落ちた）：どの事象にも思い描いた時刻を CDP の
   timestamp で添え、頁はそれを e.timeStamp で読む（`open({ stamps })`）。置いてから 10px 動くまでは
   往復を待たずに続けて送る——一往復が 300ms かかる回しでは、向きが決まる前に長押し（500ms）が立った。 */
const { open, checker } = require("./lib");

(async () => {
  const c = checker("day-swipe");
  const { browser, ctx, page, errors } = await open({ stamps: true,
    before: async (cx, pg) => { await pg.clock.setFixedTime(new Date(2026, 8, 15, 10, 0)); },
  });
  await page.evaluate(() => {
    const S = KN.store;
    ["2026-09-12", "2026-09-13", "2026-09-14", "2026-09-15", "2026-09-16"].forEach((d) => {
      S.addTodo({ title: `朝 ${d.slice(8)}`, due: d, time: "08:00", minutes: 30 });
      S.addTodo({ title: `昼 ${d.slice(8)}`, due: d, time: "12:00", minutes: 60 });
    });
    for (let i = 0; i < 3; i++) S.addTodo({ title: `長期 ${i}` });
    S.setCalPref(null, { shown: true, open: false });
  });
  /** 止まるまで待つ：その席が前に出ていて、紙が一枚・位置が素・指が離れている・題の字が転がっていない、
      そのうえで画面の位置と送りの位置が三度続けて同じ（惰性が残っていない）。上限は4秒。 */
  const settled = async (id = "todo") => {
    let last = null, same = 0;
    for (const t0 = Date.now(); Date.now() - t0 < 4000;) {
      const sig = await page.evaluate((sid) => {
        const sc = document.getElementById(`screen-${sid}`);
        const tr = sc && sc.querySelector(".day-track");
        const sh = sc && sc.querySelector(".tl-sheet");
        if (!tr || !sh || KN.app.activeScreen() !== sid) return null;
        if (tr.children.length !== 1 || tr.style.transform || tr.classList.contains("is-dragging")) return null;
        if (document.querySelector("#head .topbar-title .roll")) return null;
        return `${sc.getBoundingClientRect().left}|${sh.scrollTop}`;
      }, id);
      same = sig !== null && sig === last ? same + 1 : 0;
      if (same >= 2) return;
      last = sig;
      await page.waitForTimeout(50);
    }
  };
  const go = async (id) => {
    await page.evaluate((i) => KN.app.showScreen(i), id);
    await settled(id);
  };
  const title = () => page.evaluate(() =>
    document.querySelector("#head .js-day-title").textContent.replace(/\s+/g, ""));
  const cdp = await ctx.newCDPSession(page);
  const pts = (x, y) => [{ x, y, radiusX: 12, radiusY: 12, force: 1 }];
  /** 本物のタッチ。type と点、指を置いてからの ms（その時刻を事象に添える）。 */
  const touch = (t0, type, ms, x, y) => cdp.send("Input.dispatchTouchEvent",
    { type, touchPoints: type === "touchEnd" ? [] : pts(x, y), timestamp: t0 + ms / 1000 });
  /** 本物のタッチで、点の列を gap ms おきになぞる。 [[dx, dy], ...] は始点からの位置。 */
  const trace = async (p, path, gap = 16, settle = true) => {
    const t0 = Date.now() / 1000;
    const head = Math.max(0, path.findIndex(([dx, dy]) => Math.hypot(dx, dy) >= 10)) + 1;
    await Promise.all([touch(t0, "touchStart", 0, p.x, p.y),
      ...path.slice(0, head).map(([dx, dy], i) => touch(t0, "touchMove", (i + 1) * gap, p.x + dx, p.y + dy))]);
    for (let i = head; i < path.length; i++) {
      await page.waitForTimeout(gap);
      await touch(t0, "touchMove", (i + 1) * gap, p.x + path[i][0], p.y + path[i][1]);
    }
    await page.waitForTimeout(gap);
    await touch(t0, "touchEnd", (path.length + 1) * gap);
    if (settle === true) await settled();
    else if (settle) await page.waitForTimeout(settle);
  };
  const line = (dx, dy, n = 12) => Array.from({ length: n }, (_, i) => [dx * (i + 1) / n, dy * (i + 1) / n]);
  /** 紙の中で、器（.day-car）の外にある空白の一点。見つからなければ下まで送ってから探す。 */
  const blankIn = (id) => page.evaluate((sid) => {
    const sh = document.querySelector(`#screen-${sid} .tl-sheet`);
    sh.scrollTop = sh.scrollHeight;
    const r = sh.getBoundingClientRect();
    const bar = document.getElementById("tabbar");
    const floor = Math.min(r.bottom, bar.getBoundingClientRect().top) - 48;
    const x = r.left + r.width / 2;
    for (let y = floor; y > r.top + 40; y -= 6) {
      const el = document.elementFromPoint(x, y);
      if (el && sh.contains(el) && !el.closest(".day-car")) return { x, y };
    }
    return null;
  }, id);
  /** 器の中身の上（行のあるところ）の一点。 */
  const onCar = (id) => page.evaluate((sid) => {
    const sh = document.querySelector(`#screen-${sid} .tl-sheet`);
    sh.scrollTop = 0;
    const r = document.querySelector(`#screen-${sid} .day-car`).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: Math.max(r.top + 60, 0) + 60 };
  }, id).then(async (pt) => { await settled(id); return pt; });
  /** やることの日を置き直す（動きなし）。隣の二枚は暇な拍に一枚ずつ組まれる（day-swipe.js の warm）ので、
      暇な拍が三度来るまで待つ——組んでいない紙を払いの最中に組むと、その間が指の速さに入る。 */
  const at = async (day) => {
    await page.evaluate((d) => KN.screens.todo.goDay(d), day);
    await settled();
    await page.evaluate(() => new Promise((ok) => {
      let n = 0;
      const next = () => (++n > 3 ? ok() : requestIdleCallback(next, { timeout: 1000 }));
      next();
    }));
  };

  await go("todo");
  const b = await blankIn("todo");
  c.check("やること：長期タスクの下に空白がある", !!b);
  if (b) {
    await trace(b, line(200, 0));
    c.check("やること：長期タスクの下の空白を右へ払うと前の日", (await title()).includes("9月14日"), await title());
    await trace(b, line(-200, 0));
    c.check("やること：左へ払うと次の日（15日）", (await title()).includes("9月15日"), await title());
  }

  await at("2026-09-15");
  let p = await onCar("todo");
  /* 着地で親指が縦に 5px 転がってから、横へ。 */
  await trace(p, [[1, 3], [2, 5], ...line(180, 8).map(([x, y]) => [x + 2, y + 5])]);
  c.check("縦に少し転がってから横へ払っても取る", (await title()).includes("9月14日"), await title());
  /* 斜め（水平から40°ほど）。 */
  await at("2026-09-14");
  await trace(p, line(-170, -140));
  c.check("斜めの払いも取る（15日へ）", (await title()).includes("9月15日"), await title());
  /* 縦の送り。送ったぶんは戻しておく（惰性が残っていると、次の指がそれを止める
     だけの指になる）。 */
  await at("2026-09-15");
  await trace(p, line(30, -260));
  p = await onCar("todo");
  c.check("縦の送りは日を動かさない", (await title()).includes("9月15日"), await title());

  /* 短く速く弾く：置いて 40ms 留まってから、24px を 10ms で（時刻は添えるので、続けて送っても
     重い回しでも同じ速さに読まれる）。 */
  await at("2026-09-15");
  {
    const t0 = Date.now() / 1000;
    await Promise.all([touch(t0, "touchStart", 0, p.x, p.y), touch(t0, "touchMove", 40, p.x + 8, p.y),
      touch(t0, "touchMove", 50, p.x + 24, p.y), touch(t0, "touchEnd", 54)]);
  }
  await settled();
  c.check("短く速く弾けば行く", (await title()).includes("9月14日"), await title());
  /* 引いてから逆へ弾き返す：右へ 120px 引いて、最後に左へ速く戻す。 */
  await at("2026-09-14");
  await trace(p, [...line(120, 0, 8), [100, 0], [70, 0], [40, 0]], 16);
  c.check("引いてから逆へ弾き返すと戻る（14日のまま）", (await title()).includes("9月14日"), await title());

  /* 滑っている最中に、続けてもう一度払う → 二日。一度めのあとの 60ms は「滑っている最中」を作る間（待ちではない）。 */
  await at("2026-09-14");
  await trace(p, line(160, 0, 6), 16, 60);
  await trace(p, line(160, 0, 6));
  c.check("続けて二度払うと二日戻る（12日）", (await title()).includes("9月12日"), await title());
  const tidy = await page.evaluate(() => {
    const tr = document.querySelector("#screen-todo .day-track");
    const kids = [...tr.children];
    return { n: kids.length, inert: kids.some((k) => k.inert || k.classList.contains("is-peek")),
      tf: tr.style.transform, rows: tr.querySelectorAll(".tl-row").length };
  });
  c.check("着いた紙は一枚・押せる・位置は素", tidy.n === 1 && !tidy.inert && !tidy.tf && tidy.rows > 0,
    JSON.stringify(tidy));
  c.check("着いた紙は12日の中身", await page.evaluate(() =>
    document.querySelector("#screen-todo .day-track").textContent.includes("朝 12")));

  /* 題の字が転がる。 */
  await page.evaluate(() => document.querySelector("#head .js-go-today").click());
  await settled();
  await trace(p, line(200, 0), 16, 0);
  const mid = await page.evaluate(() => new Promise((ok) => {
    const t0 = performance.now();
    const look = () => {
      const d = document.querySelector("#head .day-d");
      const r = d.querySelector(".roll");
      if (r || performance.now() - t0 > 900) {
        ok({ roll: !!r, old: r && r.dataset.old, txt: d.textContent,
          post: document.querySelector("#head .day-w").textContent,
          postRoll: !!document.querySelector("#head .day-w .roll") });
      } else requestAnimationFrame(look);
    };
    look();
  }));
  c.check("題：変わった字だけが転がる（15→14 は「5」→「4」）",
    mid.roll && mid.old === "5" && mid.txt === "14", JSON.stringify(mid));
  c.check("題：曜日の字も転がり、textContent は新しい日のまま", mid.postRoll && mid.post === "月曜日",
    JSON.stringify(mid));
  await page.waitForFunction(() => !document.querySelector("#head .topbar-title .roll"), null, { timeout: 3000 }).catch(() => {});
  c.check("題：転がり終わると素の字に戻る", await page.evaluate(() =>
    !document.querySelector("#head .topbar-title .roll")
    && document.querySelector("#head .day-d").textContent === "14"));
  await go("archive");
  c.check("題：席を移っても（同じ日なので）転がらない", await page.evaluate(() =>
    !document.querySelector("#head .topbar-title .roll")));

  /* 週をまたぐ：14日(月) → 13日(日) は前の週（週は月曜はじまりでなければ
     日曜はじまり。どちらでも、またぐ二日を weekOf で選ぶ）。 */
  await go("todo");
  const pair = await page.evaluate(() => {
    const U = KN.util;
    let d = "2026-09-14";
    for (let i = 0; i < 7; i++) {
      const prev = U.shiftDay(d, -1);
      if (U.otherWeek(d, prev)) return [d, prev];
      d = prev;
    }
    return null;
  });
  await page.evaluate((d) => document.querySelector(`#head .cal-day[data-day="${d}"]`).click(), pair[0]);
  await settled();
  p = await onCar("todo");
  await page.evaluate(() => {
    window.__slid = 0;
    const g = document.querySelector("#head .cal .cal-grid");
    const orig = g.animate.bind(g);
    g.animate = (...a) => { window.__slid++; return orig(...a); };
  });
  await trace(p, line(200, 0));
  const wk = await page.evaluate(() => ({
    anims: window.__slid,
    here: (document.querySelector("#head .cal .cal-day.is-here") || {}).dataset,
  }));
  c.check("週をまたぐと、週の帯が滑り込む", wk.anims >= 1 && wk.here && wk.here.day === pair[1],
    JSON.stringify(wk));

  /* 滑っている途中の覗き見の紙を押しても、押したことにならない。 */
  const tapped = await page.evaluate(() => new Promise((ok) => {
    const track = document.querySelector("#screen-todo .day-track");
    const peek = document.createElement("section");
    peek.className = "day-slide is-peek";
    const btn = document.createElement("button");
    let hit = false;
    btn.addEventListener("click", () => { hit = true; });
    peek.append(btn);
    track.append(peek);
    btn.click();
    peek.remove();
    ok(hit);
  }));
  c.check("覗き見の紙の click は止まる", tapped === false);

  /* daily：中身の下の空白から払う。 */
  await go("archive");
  const day0 = await page.evaluate(() => KN.util.dayShare.get());
  const bd = await blankIn("archive");
  c.check("daily：中身の下に空白がある", !!bd, await page.evaluate(() => {
    const sh = document.querySelector("#screen-archive .tl-sheet"), r = sh.getBoundingClientRect();
    const car = sh.querySelector(".day-car").getBoundingClientRect();
    return JSON.stringify({ top: r.top, bottom: r.bottom, carBottom: car.bottom, st: sh.scrollTop, sh: sh.scrollHeight, ch: sh.clientHeight,
      bar: document.getElementById("tabbar").getBoundingClientRect().top });
  }));
  if (bd) {
    await trace(bd, line(200, 0), 16, false);
    await settled("archive");
    const want = await page.evaluate((d) => {
      const x = KN.util.dayDate(KN.util.shiftDay(d, -1));
      return `${x.getMonth() + 1}月${x.getDate()}日`;
    }, day0);
    c.check("daily：空白を右へ払うと前の日", (await title()).includes(want), `${await title()} / ${want}`);
  }

  /* 着いた紙が跳ばない：今日は頭の頁（.tk-page）を送って開き、ほかの日は頭から（goDay と同じ据え方）。前は送り位置を
     持ち越して、払っているあいだ隣の日の帯が 146px 上（帯の裏）に隠れ、着いた瞬間に下へ跳んだ。逆向きは今日の頭の頁が出たまま着いた。
     めくる（構7②）の縮みは外して測る（離れた量に一次で、着くまでに同じ滑りで 1 へ戻る）。 */
  const stripY = (peek) => page.evaluate((pk) => {
    const s = document.querySelector(`#screen-todo .day-slide${pk ? ".is-peek" : ":not(.is-peek)"} .day-strip`);
    if (!s) return null;
    const sl = s.closest(".day-slide"), was = sl.style.scale;
    sl.style.scale = "";
    const y = Math.round(s.getBoundingClientRect().top);
    sl.style.scale = was;
    return y;
  }, peek);
  await go("todo");
  await page.evaluate(() => KN.store.addWeight({ day: "2026-09-15", time: "07:00", kg: 60 }));   // 「いま」より上の頁に一行（朝の体重）
  const scTop = () => page.evaluate(() => KN.app.scrollerOf(document.getElementById("screen-todo")).scrollTop);
  let todayHome = null;
  for (const [from, dx, label] of [["2026-09-15", -170, "今日→明日"], ["2026-09-16", 170, "明日→今日"]]) {
    if (from === "2026-09-15") await at("2026-09-16");   // goDay は同じ日なら何もしない。一度離れて今日へ（toNow が頭の頁を送る）
    await at(from);
    const lifted = await scTop();
    if (from === "2026-09-15") todayHome = lifted;
    const q = await page.evaluate(() => { const r = document.querySelector("#screen-todo .day-car").getBoundingClientRect(); return { x: r.left + r.width / 2, y: Math.min(innerHeight - 160, r.top + 200) }; });
    const t0 = Date.now() / 1000;
    await touch(t0, "touchStart", 0, q.x, q.y);
    for (let i = 1; i <= 8; i++) { await touch(t0, "touchMove", i * 16, q.x + dx * i / 8, q.y); await page.waitForTimeout(16); }
    await page.waitForTimeout(60);
    const during = await stripY(true);
    await touch(t0, "touchEnd", 9 * 16);
    await settled();
    const after = await stripY(false);
    c.check(`${label}：払っているあいだの帯の位置のまま着く（跳ばない）`, during != null && after != null && Math.abs(during - after) <= 2,
      `送り ${lifted}px・払う途中 ${during}・着いた ${after}`);
    const landed = await scTop(), want = from === "2026-09-15" ? 0 : todayHome;
    c.check(`${label}：着いた日は暦で日を押したときと同じ送り位置（明日は頭から・今日は頭の頁を送る）`, Math.abs(landed - want) <= 2, `${landed} / ${want}`);
  }
  c.check("今日の面は頭の頁を送って開いている（上の確かめが空振りでない）", await page.evaluate(() =>
    !!document.querySelector("#screen-todo .day-slide:not(.is-peek) > .tk-page")
    && KN.app.scrollerOf(document.getElementById("screen-todo")).scrollTop > 20));

  /* 動きを減らす設定では転がらない。 */
  await page.emulateMedia({ reducedMotion: "reduce" });
  await go("todo");
  p = await onCar("todo");
  const before = await title();
  await trace(p, line(-200, 0), 16, 0);
  await page.waitForFunction((b) => document.querySelector("#head .js-day-title").textContent.replace(/\s+/g, "") !== b,
    before, { timeout: 3000 }).catch(() => {});
  c.check("動きを減らす設定では題が転がらない", await page.evaluate(() =>
    !document.querySelector("#head .topbar-title .roll")));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await settled();

  c.check("ページのエラーが無い", !errors.length, errors.join("\n"));
  c.done();
  await browser.close();
})();
