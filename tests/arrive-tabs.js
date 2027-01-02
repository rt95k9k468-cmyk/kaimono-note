/* 開いたときの一拍を四つのタブへ（roadmap-unify の U16、docs/motion.md の「開いたとき、満ちる」）。
   時計を 14:00 に止めて：
   - やること：一日の帯（設定で選んだとき）の棒だけが下から伸びる。いまの針と、升のいまの駒は動かない
   - からだ：体重の大きな数が前の記録（63.0）から数えて 62.0 へ。途中の数がいくつも出て減る向きだけ、
     字（textContent）はずっと本当の数、終われば data-show は外れる。前の記録が無ければ data-from も無い
   - 帯：暦の今日の丸は、その日はじめて開いたときだけ脈打つ（席を移っても二度は打たない）。
     設定では帯を迎えない（見たことにしない）
   - 動きを減らす設定では、どれも動かない */
const { open, checker, toShop } = require("./lib");

const t = checker("arrive-tabs");
const AT = new Date(2026, 9, 7, 14, 0);

/* 押す前から rAF で記録し、ページの時計で ms ぶん集めて返す。read は毎フレーム呼ぶ関数の本文。 */
const record = async (page, read, click, ms = 2400) => {
  await page.evaluate((src) => {
    const fn = new Function(src);
    const rec = window.__rec = [];
    /* page.clock の performance.now は、混むと遅れたタイマーの時刻へ巻き戻る（本物は戻らない）。
       流れはその時計で進むので、巻き戻った拍に色が減って見えた（2026年10月20日、6本並べて4本）。 */
    if (!window.__pnMono) {
      window.__pnMono = true;
      const f = performance.now.bind(performance);
      let mx = 0;
      performance.now = () => (mx = Math.max(mx, f()));
    }
    const tick = () => { if (window.__rec !== rec) return; rec.push(fn()); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }, read);
  /* 記録するあいだはページの時計を止め、runFor で進める（rAF は 16ms ごとに必ず一コマ）。本物の時間で待つと、
     混んだ機械では拾えるコマが減り「途中の色がいくつも」が落ちた（2026年10月24日、全部回しの3本並べ）。 */
  await page.clock.pauseAt(AT);
  await page.click(click);
  await page.clock.runFor(ms);
  await page.clock.resume();
  return page.evaluate(() => { const r = window.__rec; window.__rec = null; return r; });
};
const away = async (page, tab) => {
  await (tab === "list" ? toShop(page) : page.click(`.tab[data-tab="${tab}"]`));
  await page.waitForFunction(() => !document.querySelector(".is-m-arrive"), null, { timeout: 5000 });
};

(async () => {
  {
    const { browser, page, errors } = await open({ before: async (cx, p) => { await p.clock.setFixedTime(AT); } });

    /* ---- 帯：起動で一度打って、今日の日付を覚える ---- */
    const key0 = await page.evaluate(() => [localStorage.getItem("kn-cal-beat"), KN.util.todayKey()]);
    t.check("起動の一拍で、今日を見たと覚える", key0[0] === key0[1], key0.join(" / "));

    /* ---- 下ごしらえ ---- */
    await page.evaluate(() => {
      const S = KN.store, d = KN.util.todayKey();
      S.update((s) => { s.settings.todoRoad = true; });
      S.addTodo({ title: "朝の用事", due: d, time: "08:00", minutes: 60 });
      S.addTodo({ title: "いまの用事", due: d, time: "13:00", minutes: 120 });
      S.addTodo({ title: "夕方の用事", due: d, time: "17:00", minutes: 30 });
      S.addWeight({ day: d, kg: 62 });
    });
    await away(page, "diet");
    t.check("前の記録が無ければ data-from は無い", await page.evaluate(() => {
      const b = document.querySelector("#screen-diet .js-day-card .diet-hero-value b");
      return !!b && b.dataset.from == null;
    }));
    await page.evaluate(() => KN.store.addWeight({ day: KN.util.shiftDay(KN.util.todayKey(), -1), kg: 63 }));
    await away(page, "todo");
    await away(page, "list");

    /* ---- やること ----
       帯の棒は CSS の動き＝本物の時間で進むので、止めた時計の record では測れない（速い機械では、始まる前に測り終えて 0 のまま。
       12月25日、毎日の全部）。頁の時計を止めたまま、紙の中の動きをぜんぶ止めて、時刻を自分で送って読む。 */
    await page.clock.pauseAt(AT);
    await page.click('.tab[data-tab="todo"]');
    await page.clock.runFor(60);
    const tlf = await page.evaluate(() => {
      const s = document.querySelector("#screen-todo.is-m-arrive .day-slide:not(.is-peek)");
      if (!s) return [];
      const x = (q) => Math.round(s.querySelector(q).getBoundingClientRect().left - s.getBoundingClientRect().left);   // 紙から（席を移る横の流れは入れない）
      const all = document.getAnimations().filter((a) => a.effect && s.contains(a.effect.target)), end = Math.max(0, ...all.map((a) => a.effect.getComputedTiming().endTime));
      all.forEach((a) => a.pause());
      const out = [];
      for (let k = 0; end && k <= 24; k++) {
        all.forEach((a) => { a.currentTime = end * k / 24; });
        out.push({ h: [...s.querySelectorAll(".strip-b")].map((b) => b.getBoundingClientRect().height), pin: x(".strip-pin"), time: x(".tl-row.is-live .tl-time") });
      }
      all.forEach((a) => a.finish());
      return out;
    });
    await page.clock.resume();
    const hs = tlf.map((f) => f.h[0]), full = hs[hs.length - 1];
    t.check("やること：記録できた", tlf.length > 20 && tlf[0].h.length === 3, String(tlf.length));
    t.check("帯の棒は下から伸びる（減らない・途中がいくつも出る・着いたら満ちる）", hs[0] < full / 2 && hs.every((h, i) => !i || h >= hs[i - 1] - 0.01)
      && new Set(hs.map((h) => h.toFixed(1))).size > 5 && full > 10, hs.map((h) => h.toFixed(1)).join(","));
    t.check("いまの針と、最中の升の時刻は動かない", new Set(tlf.map((f) => f.pin)).size === 1 && new Set(tlf.map((f) => f.time)).size === 1);

    /* ---- からだ ---- */
    const dt = await record(page, `
      const b = document.querySelector("#screen-diet .js-day-card .diet-hero-value b");
      return b ? { text: b.textContent, show: b.dataset.show, from: b.dataset.from } : null;
    `, '.tab[data-tab="diet"]');
    const df = dt.filter(Boolean);
    const shows = df.map((f) => f.show).filter((s) => s != null).map(Number);
    t.check("からだ：前の記録を覚えている（data-from 63）", df.length && df[0].from === "63", JSON.stringify(df[0]));
    t.check("数えはじめは前の記録の近く", shows.length && shows[0] >= 62.8, String(shows[0]));
    t.check("減る向きだけ・途中の数がいくつも", shows.every((s, i) => i === 0 || s <= shows[i - 1]) && new Set(shows).size >= 5, shows.join(","));
    t.check("字はずっと本当の数", df.every((f) => f.text === "62.0"));
    t.check("終われば data-show は外れる", df.length && df[df.length - 1].show == null);

    /* ---- 帯：その日のうちは二度打たない ---- */
    await away(page, "todo");
    const beat = () => page.evaluate(() => {
      const n = document.querySelector("#head .cal-day.is-today .cal-n");
      return { first: document.getElementById("head").classList.contains("is-day-first"),
        anim: n ? getComputedStyle(n).animationName : "(なし)" };
    });
    const again = await beat();
    t.check("席を移っても、今日の丸は二度打たない", !again.first && again.anim === "none", JSON.stringify(again));
    await page.evaluate(() => localStorage.removeItem("kn-cal-beat"));
    await page.click('.tab[data-tab="diet"]');
    const fresh = await beat();
    t.check("その日はじめての拍で、今日の丸が脈打つ", fresh.first && fresh.anim === "poke-beat", JSON.stringify(fresh));
    await away(page, "archive");
    await page.evaluate(() => localStorage.removeItem("kn-cal-beat"));
    await page.click("#head .js-settings");
    await page.waitForTimeout(300);
    t.check("設定では帯を迎えない（見たことにしない）",
      await page.evaluate(() => localStorage.getItem("kn-cal-beat") == null));

    t.check("エラーなし", errors.length === 0, errors.join(" | "));
    await browser.close();
  }

  /* ---- RM：棒は左の札から順に・日を替えたら描き直す・入りは上から順に（docs/motion.md「入りは」） ---- */
  {
    const { browser, page, errors } = await open({ before: async (cx, p) => { await p.clock.setFixedTime(AT); } });
    await page.evaluate(() => {
      const S = KN.store, d = KN.util.todayKey();
      for (let i = 0; i < 7; i++) S.setHealth(KN.util.shiftDay(d, -i), "steps", 3000 + i * 400);
      S.addWeight({ day: KN.util.shiftDay(d, -1), kg: 63 });
      S.addTodo({ title: "夕方の用事", due: d, time: "16:00", minutes: 60 });
    });
    await page.click('.tab[data-tab="diet"]');
    await page.waitForTimeout(80);
    const delay = (sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? parseFloat(getComputedStyle(e).animationDelay) : null; }, sel);
    const a = await delay("#screen-diet .hl-met:nth-child(1) .hl-bars i:nth-child(1)");
    const b = await delay("#screen-diet .hl-met:nth-child(1) .hl-bars i:nth-child(7)");
    const c = await delay("#screen-diet .hl-met:nth-child(2) .hl-bars i:nth-child(1)");
    t.check("棒：同じ札は左から順に", a === 0 && b > a, `${a} ${b}`);
    t.check("棒：次の札は遅れて始まる", c > a, `${a} ${c}`);
    await page.waitForTimeout(2600);
    const y = await page.evaluate(() => KN.util.shiftDay(KN.util.todayKey(), -1));
    await page.click(`#head .cal-day[data-day="${y}"]`);
    await page.waitForTimeout(60);
    t.check("日を替えたら棒が描き直される", await page.evaluate(() => {
      const s = document.querySelector("#screen-diet .js-track > .is-m-arrive");
      return !!s && document.getAnimations().some((x) => x.animationName === "bar-grow");
    }));
    await page.waitForTimeout(2600);
    await page.evaluate(() => KN.store.addWeight({ day: KN.util.shiftDay(KN.util.todayKey(), -1), kg: 62.5 }));
    await page.waitForTimeout(60);
    t.check("保存の組み直しでは描き直さない", await page.evaluate(() => !document.querySelector("#screen-diet .js-track > .is-m-arrive")));
    await page.click('.tab[data-tab="archive"]');
    await page.waitForTimeout(60);
    const d2 = await delay("#screen-archive .day-slide.m-in > :nth-child(2)");
    t.check("daily の入り：二つめは遅れて浮かぶ", d2 > 0, String(d2));
    /* 候の絵は扉（過ぎた日も・11月29日。額から膨らむ一枚は外した） */
    t.check("候の絵がある", await page.locator("#screen-archive .arc-door .arc-season-art").count() > 0);
    /* 本棚の冊（頭の無い冊）の面は、ほかの面と同じく右から */
    await page.evaluate(async () => { await KN.notes.addMany([{ id: "n-rm", title: "棚の一冊", body: "", notebook: "private", tags: [], fav: false,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), deletedAt: null }]); });
    await page.click('.tab[data-tab="notes"]');
    await page.waitForTimeout(600);
    const bk = page.locator('#screen-notes .nt-bk[data-nb="private"]:not([data-id])').first();
    if (await bk.count()) {
      await bk.click({ noWaitAfter: true });
      t.check("一冊の面は右から寄る", await page.evaluate(() => document.querySelector("#screen-notes .js-body").getAnimations().length > 0 && !!document.querySelector(".notes-books.is-one")));
    } else t.check("頭の無い冊がある", false);
    t.check("RM：エラーなし", errors.length === 0, errors.join(" | "));
    await browser.close();
  }

  /* ---- RM：広い幅で月の面へ——今週の段が帯から紙の左のカードへ伸び縮みして移る ---- */
  {
    const { browser, page, errors } = await open({ viewport: { width: 1440, height: 900 }, before: async (cx, p) => { await p.clock.setFixedTime(AT); } });
    await page.evaluate(() => { KN.store.addTodo({ title: "夕方の用事", due: KN.util.todayKey(), time: "16:00", minutes: 60 }); KN.app.showScreen("todo"); });
    await page.waitForTimeout(900);
    await page.locator('[data-face="month"]').first().click({ noWaitAfter: true });
    const hop = await page.evaluate(() => {
      const cal = document.querySelector("#screen-todo .mo-cal .cal");
      const a = cal && cal.getAnimations().find((x) => !x.animationName);
      const k = a && a.effect.getKeyframes()[0];
      return { inCard: !!cal, from: k ? k.transform : null, head: document.querySelector("#head .head-cal.is-cal-out") !== null };
    });
    t.check("月の面：暦は紙のカードへ、帯の前の段の箱から伸び縮みして移る", hop.inCard && /scale/.test(hop.from || ""), JSON.stringify(hop));
    t.check("月の面：帯の暦は出入りの一拍でしまわれる", hop.head);
    t.check("月の面：エラーなし", errors.length === 0, errors.join(" | "));
    await browser.close();
  }

  /* ---- 動きを減らす設定 ---- */
  {
    const { browser, page, errors } = await open({
      before: async (cx, p) => { await p.emulateMedia({ reducedMotion: "reduce" }); await p.clock.setFixedTime(AT); },
    });
    await page.evaluate(() => {
      const S = KN.store, d = KN.util.todayKey();
      S.update((s) => { s.settings.todoRoad = true; });
      S.addWeight({ day: KN.util.shiftDay(d, -1), kg: 63 });
      S.addWeight({ day: d, kg: 62 });
      S.addTodo({ title: "朝の用事", due: d, time: "08:00", minutes: 60 });
    });
    t.check("減らす設定：起動で今日の丸を打たない", await page.evaluate(() => !document.getElementById("head").classList.contains("is-day-first")));
    const tl = await record(page, `
      const b = document.querySelector("#screen-todo.is-active .strip-b");
      return b ? b.getBoundingClientRect().height : null;
    `, '.tab[data-tab="todo"]', 500);
    const hs = tl.filter((v) => v != null);
    t.check("減らす設定：棒は伸びない", hs.length > 0 && hs.every((v) => v === hs[hs.length - 1]), hs.join(","));
    const dt = await record(page, `
      const b = document.querySelector("#screen-diet .js-day-card .diet-hero-value b");
      return b ? b.dataset.show || null : null;
    `, '.tab[data-tab="diet"]', 500);
    t.check("減らす設定：体重は数えない", dt.every((v) => v == null), dt.join(","));
    t.check("減らす設定：エラーなし", errors.length === 0, errors.join(" | "));
    await browser.close();
  }
  t.done();
})();
