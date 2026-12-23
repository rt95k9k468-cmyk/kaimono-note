/* ＋から出た紙は、＋へ縮んで帰る（docs/roadmap-2.0.md の V16、ui.js の aimHome）。
   - やること：＋で開いた紙を閉じると、縮みながら＋の真ん中へ向かう。前半は薄れきらない
   - ダイエット：＋の上に立ち上がる札から開いた紙も、閉じると札のあった所ではなく＋へ向かう
   - 閉じ終えたら紙は片づく・＋は残る
   - V26：帰りは --m-sheet-close より長く（一瞬で閉じない）、＋の大きさ近くまで縮む
   - ＋の紙は窓の底と左右の端に着く（is-fab-card）
   - U17：打っているあいだ（＋が下へ引っ込んでいる）に閉じても、開いたときの＋へ縮んで帰る
   - ＋は画面の右下の角（docs/tabbar.md。帯と同じ背で、帯はそのぶん右を空ける）。一覧の底とトーストは帯と＋より上
   - 下へ送っても＋は引っ込まない（行の右端にかぶらないので。前の Y4 を外した）
   - C1：指の端末で、今日の面の＋は押した拍に題へ・＋→「体重」は kg へ（週の面の＋は入らない）
   - ＋→「今日の食事」は、いまの時刻の枠が空ならそこへ
   - ＋を押したまま上へ：全部の席の「足す」が立ち、なぞって離した行の紙が開く（席は移らない）
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/fab-home.js */
const { open, checker } = require("./lib");

(async () => {
  const t = checker("fab-home");
  let { browser, page, errors } = await open();

  const center = (sel) => page.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, sel);
  /* 閉じてから片づくまで、紙の真ん中・幅・濃さ・置き場所を毎フレーム控える。コマはページの中に
     溜め、あとで読む——閉じるあいだ一つの evaluate で待ち続けると、まれに「文脈が壊れた」で
     切られた（読み直しは起きていない。timeOrigin も同じ）。 */
  const recordClose = async () => {
    await page.evaluate(() => {
      const el = document.querySelector(".sheet.is-open");
      const out = window.__rec = [];
      const t0 = performance.now();
      const tick = () => {
        if (el.isConnected) {
          const r = el.getBoundingClientRect();
          out.push({ t: performance.now() - t0, x: r.left + r.width / 2, y: r.top + r.height / 2,
            w: r.width, o: Number(getComputedStyle(el).opacity), top: el.offsetTop });
        }
        if (el.isConnected && performance.now() - t0 < 2000) requestAnimationFrame(tick);
        else out.done = true;
      };
      requestAnimationFrame(tick);
    });
    return async () => {
      await page.waitForFunction(() => window.__rec && window.__rec.done, null, { timeout: 4000 });
      return page.evaluate(() => window.__rec.slice());
    };
  };
  /* 帰りの終わり（片づく直前の姿）が＋に寄っているか。薄れきる前の姿で測ると、
     フレームが飛んだとき途中の姿になる（曲線が --ease-in で、終わりほど速い）。 */
  const judge = (label, rec, fab, w0) => {
    const last = rec[rec.length - 1];
    const mid = rec.find((f) => f.t > 60);
    t.check(`${label}：縮む`, !!last && last.w < w0 * 0.7, JSON.stringify(last));
    t.check(`${label}：＋へ向かう`, !!last && Math.hypot(last.x - fab.x, last.y - fab.y) < 140,
      JSON.stringify({ last, fab }));
    t.check(`${label}：前半は薄れきらない`, !!mid && mid.o > 0.5, JSON.stringify(mid));
    const long = rec.filter((f) => f.o > 0.05).pop();
    t.check(`${label}：帰りは一瞬で終わらない（見えているのが 0.25 秒より長い）`, !!long && long.t > 250, JSON.stringify(long));
    const small = rec.filter((f) => f.o > 0.05).reduce((m, f) => Math.min(m, f.w), Infinity);
    t.check(`${label}：見えたまま＋の近くの大きさまで縮む`, small < w0 * 0.35, String(small));
  };

  const isCard = () => page.evaluate(() => {
    const el = document.querySelector(".sheet.is-open"), r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return el.classList.contains("is-fab-card") && Math.abs(r.left) < 1 && Math.abs(innerWidth - r.right) < 1 && Math.abs(innerHeight - r.bottom) < 1
      && parseFloat(cs.borderBottomLeftRadius) === 0 && parseFloat(cs.borderTopLeftRadius) === 0;
  });

  /* ---- 置き場：＋は帯と同じ段の右。帯は＋のぶん右を空ける（docs/tabbar.md の頭・docs/redesign.md 5節） ---- */
  await page.evaluate(() => KN.app.showScreen("todo"));
  await page.waitForTimeout(700);
  const geo = await page.evaluate(() => {
    const bar = document.getElementById("tabbar"), b = bar.getBoundingClientRect();
    const last = [...bar.querySelectorAll(".tab")].filter((e) => e.getClientRects().length).pop().getBoundingClientRect();
    const f = document.querySelector("#dock .add-fab").getBoundingClientRect();
    const sc = KN.app.scrollerOf(document.querySelector(".screen.is-active"));
    KN.ui.toast("試験");
    const tEl = document.querySelector("#toast-root .toast");
    tEl.getAnimations().forEach((a) => a.finish());
    const toast = tEl.getBoundingClientRect();
    return { barTop: b.top, barB: b.bottom, seatR: last.right, padR: parseFloat(getComputedStyle(bar).paddingRight), f: { top: f.top, bottom: f.bottom, left: f.left, right: f.right },
      floor: innerHeight - parseFloat(getComputedStyle(sc).paddingBottom), toastBottom: toast.bottom, w: innerWidth, h: innerHeight };
  });
  t.check("置き場：帯は＋のぶん右を空ける（席は＋に重ならない）", geo.padR === geo.f.right - geo.f.left && geo.seatR <= geo.f.left + 0.5, JSON.stringify(geo));
  t.check("置き場：＋は画面の右下の角いっぱい", Math.abs(geo.f.right - geo.w) < 1 && Math.abs(geo.f.bottom - geo.h) < 1, JSON.stringify(geo));
  t.check("置き場：＋は帯と同じ背", Math.abs(geo.f.top - geo.barTop) < 1 && Math.abs(geo.f.bottom - geo.barB) < 1, JSON.stringify(geo));
  t.check("置き場：一覧の底は帯と＋より上", geo.floor <= Math.min(geo.f.top, geo.barTop), JSON.stringify(geo));
  t.check("置き場：トーストは帯と＋のすぐ上（かからない）",
    geo.toastBottom <= Math.min(geo.f.top, geo.barTop) + 1 && geo.toastBottom > geo.barTop - 40, JSON.stringify(geo));
  await page.evaluate(() => document.querySelectorAll("#toast-root .toast").forEach((e) => e.remove()));

  /* ---- やること：＋から ---- */
  const fab = await center("#dock .add-fab");
  await page.mouse.click(fab.x, fab.y);
  await page.waitForTimeout(900);
  t.check("やること：＋で紙が開く", await page.evaluate(() => !!document.querySelector(".sheet.is-open.is-from-origin")));
  t.check("やること：紙は窓の底と左右の端に着く", await isCard());
  const w0 = await page.evaluate(() => document.querySelector(".sheet.is-open").getBoundingClientRect().width);
  const rec = await recordClose();
  await page.keyboard.press("Escape");
  judge("やること", await rec(), fab, w0);
  await page.waitForTimeout(400);
  t.check("やること：紙は片づく", await page.evaluate(() => !document.querySelector(".sheet")));

  /* ---- ダイエット：＋の札から ---- */
  await page.evaluate(() => KN.app.showScreen("diet"));
  await page.waitForTimeout(800);
  const fab2 = await center("#dock .add-fab");
  await page.mouse.click(fab2.x, fab2.y);
  await page.waitForTimeout(500);
  const chip = await center("#dock .fab-menu-b");
  t.check("ダイエット：＋の上に札が立つ", !!chip);
  if (chip) {
    await page.mouse.click(chip.x, chip.y);
    await page.waitForTimeout(900);
    const opened = await page.evaluate(() => !!document.querySelector(".sheet.is-open.is-from-origin"));
    t.check("ダイエット：札から紙が育つ", opened);
    t.check("ダイエット：紙は窓の底と左右の端に着く", opened && await isCard());
    if (opened) {
      const w1 = await page.evaluate(() => document.querySelector(".sheet.is-open").getBoundingClientRect().width);
      const rec2 = await recordClose();
      await page.keyboard.press("Escape");
      const r2 = await rec2();
      judge("ダイエットの札", r2, fab2, w1);
      const last = r2[r2.length - 1];
      t.check("ダイエットの札：札のあった所より＋に近い", !!last
        && Math.hypot(last.x - fab2.x, last.y - fab2.y) < Math.hypot(last.x - chip.x, last.y - chip.y),
        JSON.stringify({ last, fab2, chip }));
    }
  }

  /* ---- 打っているあいだ（＋が下へ引っ込んでいる）に閉じても、開いたときの＋へ帰る（U17） ---- */
  /* 画面の大きさを途中で変えるので、別に開いたページで最後に（同じページで続けると、
     あとの段の evaluate がまれに「文脈が壊れた」で落ちた。読み直しは起きていない）。 */
  t.check("エラーなし", errors.length === 0, errors.join("\n"));
  await browser.close();
  ({ browser, page, errors } = await open());
  await page.evaluate(() => KN.app.showScreen("todo"));
  await page.waitForTimeout(700);
  const fabK = await center("#dock .add-fab");
  await page.mouse.click(fabK.x, fabK.y);
  await page.waitForTimeout(900);
  /* 欄に焦点があれば打っている（app.js の fit）。iOS はキーボードのぶん画面の高さごと
     縮めるので、465 に縮めて真似る（閉じたら 844 へ戻す）。 */
  await page.evaluate(() => {
    document.querySelector(".sheet.is-open input:not([type=hidden]), .sheet.is-open textarea").focus();
  });
  await page.setViewportSize({ width: 390, height: 465 });
  await page.evaluate(() => visualViewport.dispatchEvent(new Event("resize")));
  await page.waitForTimeout(500);
  t.check("打っているあいだ：kb-open", await page.evaluate(() =>
    document.documentElement.classList.contains("kb-open")));
  t.check("打っているあいだ：＋は引っ込む", await page.evaluate(() =>
    getComputedStyle(document.querySelector("#dock")).opacity === "0"));
  const w2 = await page.evaluate(() => document.querySelector(".sheet.is-open").getBoundingClientRect().width);
  const rec3 = await recordClose();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(60);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => visualViewport.dispatchEvent(new Event("resize")));
  const r3 = await rec3();
  judge("打っているあいだ", r3, fabK, w2);
  /* キーボードが下りて画面が伸びても、縮む途中で下へ跳ばない（利用者「ショッピングの戻り方がダメ」）。
     一コマの動きはコマの詰まりで揺れるので、動きを除いた置き場所（offsetTop）が動かないかで見る。 */
  const tops = r3.map((f) => f.top);
  const drift = Math.max(...tops) - Math.min(...tops);
  t.check("打っているあいだ：画面が伸びても紙の置き場所は動かない", drift < 2, String(drift));
  t.check("打っているあいだ：＋の真ん中に着く", Math.hypot(r3[r3.length - 1].x - fabK.x, r3[r3.length - 1].y - fabK.y) < 20,
    JSON.stringify(r3[r3.length - 1]));
  /* 引っ込んだ＋の箱へ向かうと、真ん中が画面の下の外（iPhone ではキーボードの裏）へ消える。 */
  const end3 = r3[r3.length - 1];
  t.check("打っているあいだ：画面の下の外へ縮まない", !!end3 && end3.y <= fabK.y + 12,
    JSON.stringify({ end3, fabK }));
  await page.waitForTimeout(500);
  t.check("打っているあいだ：紙は片づく", await page.evaluate(() => !document.querySelector(".sheet")));

  t.check("エラーなし（打っているあいだ）", errors.length === 0, errors.join("\n"));

  /* ---- 下へ送っても＋は引っ込まない（帯と同じ段なので行にかぶらない。前は送るあいだ引っ込めた＝Y4） ---- */
  await page.evaluate(() => {
    for (let i = 0; i < 30; i++) { const p = KN.store.addProduct({ name: `品${i}` }); if (p) KN.store.addItem(p.id); }
    KN.app.showScreen("list");
  });
  await page.waitForTimeout(700);
  const fabLook = () => page.evaluate(() => {
    const d = document.querySelector("#dock"), s = getComputedStyle(d), f = d.querySelector(".add-fab").getBoundingClientRect();
    const hit = document.elementFromPoint(f.left + f.width / 2, f.top + f.height / 2);
    return { o: s.opacity, away: d.classList.contains("is-away"), hit: !!hit && !!hit.closest("#dock"), top: Math.round(f.top) };
  });
  const sc = () => page.evaluate(() => KN.app.scrollerOf(document.querySelector(".screen.is-active")).scrollTop);
  const f0 = await fabLook();
  await page.mouse.move(195, 420);
  for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 60); await page.waitForTimeout(40); }
  await page.waitForTimeout(300);
  const f1 = await fabLook();
  t.check("送る：下へ送っても＋は同じ所に居て押せる", (await sc()) > 100 && f1.o === "1" && !f1.away && f1.hit && f1.top === f0.top, JSON.stringify({ f0, f1 }));
  /* ＋が隠すものが無い：行の右端の丸は、帯の上では＋に重ならない（＋は帯の段より上へ出ない）。 */
  const clear = await page.evaluate(() => {
    const f = document.querySelector("#dock .add-fab").getBoundingClientRect();
    const cap = document.getElementById("tabbar").getBoundingClientRect().top;
    return { fabTop: Math.round(f.top), capTop: Math.round(cap) };
  });
  t.check("送る：＋は帯の段より上へ出ない（行の右端にかぶらない）", clear.fabTop >= clear.capTop, JSON.stringify(clear));
  await page.evaluate(() => KN.app.showScreen("todo"));
  await page.waitForTimeout(400);

  t.check("エラーなし（送る）", errors.length === 0, errors.join("\n"));
  await browser.close();

  /* ---- C1：指の端末で、押した拍のうちに題へ（iOS は押した流れの focus でしか鍵盤を上げない。ui.js の focusNow）----
     今日の面の＋ → 題・health の＋ →「体重」→ kg。週の面の＋は一行に入らない（docs/todo-items.md「勝手に出さない」）。 */
  ({ browser, page, errors } = await open({ touch: true }));
  const pressNow = (sel, field) => page.evaluate(({ sel, field }) => {
    document.querySelector(sel).click();
    const a = document.activeElement;
    return !!a && a.matches(field);
  }, { sel, field });
  const closeAll = async () => {
    await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector(".sheet.is-open"), null, { timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(400);
  };
  await page.evaluate(() => KN.app.showScreen("todo"));
  await page.waitForTimeout(400);
  t.check("指：今日の面の＋は、押した拍のうちに題へ", await pressNow("#dock .js-open-add", ".sheet .js-title"));
  await page.waitForTimeout(500);
  t.check("指：今日の面の＋の題は、紙が置かれたあとも題のまま", await page.evaluate(() => document.activeElement.matches(".sheet.is-open .js-title")));
  await closeAll();
  await page.click('#screen-todo .wk-faces [data-face="week"]');
  await page.waitForTimeout(400);
  const wk = await pressNow("#dock .js-open-add", ".sheet .js-title");
  await page.waitForTimeout(500);
  t.check("指：週の面の＋は題へ入らない（鍵盤を勝手に出さない）", !wk && await page.evaluate(() => !document.activeElement.matches("input, textarea")));
  await closeAll();
  await page.evaluate(() => KN.app.showScreen("diet"));
  await page.waitForTimeout(400);
  await page.locator("#dock .js-open-add").click();
  await page.waitForSelector("#dock .fab-menu-b");
  const kg = await page.evaluate(() => {
    [...document.querySelectorAll("#dock .fab-menu-b")].find((b) => b.textContent.includes("体重")).click();
    const a = document.activeElement;
    return !!a && a.matches(".sheet .js-kg");
  });
  t.check("指：＋ →「体重」は、押した拍のうちに kg へ", kg);
  await page.waitForTimeout(500);
  t.check("指：体重の kg は、紙が置かれたあとも kg のまま", await page.evaluate(() => document.activeElement.matches(".sheet.is-open .js-kg")));
  await closeAll();
  /* 食事は、いまの時刻の枠が空なら押した拍に入る。書いてあれば入らない（どれを書くかは選ぶ）。 */
  const meal = async (wrote) => page.evaluate((w) => {
    const day = KN.util.todayKey(), m = KN.util.nowTime();
    const at = m < "04:00" ? "dinner" : m < "10:30" ? "breakfast" : m < "15:00" ? "lunch" : m < "17:00" ? "snack" : "dinner";
    KN.store.setSlotMemo(day, at, w ? "試しの一品" : "");
    document.querySelector("#dock .js-open-add").click();
    [...document.querySelectorAll("#dock .fab-menu-b")].find((b) => b.textContent.includes("食事")).click();
    const a = document.activeElement, box = a && a.closest(".diet-slot");
    return { at, in: box ? box.dataset.slot : "" };
  }, wrote);
  let m1 = await meal(false);
  t.check("指：＋ →「今日の食事」は、いまの時刻の枠が空ならそこへ", m1.in === m1.at, JSON.stringify(m1));
  await closeAll();
  m1 = await meal(true);
  t.check("指：書いてある枠には勝手に入らない", m1.in === "", JSON.stringify(m1));
  await closeAll();

  /* ---- ＋を押したまま上へ：どの席からでも足す（app.js の holdAdd）。本物の指で ---- */
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, radiusX: 12, radiusY: 12, force: 1 }] });
  const menuB = (word) => page.evaluate((w) => {
    const b = [...document.querySelectorAll("#dock .fab-menu.is-all .fab-menu-b")].find((e) => e.textContent.includes(w));
    const r = b && b.getBoundingClientRect();
    return r ? { x: r.right - 40, y: r.top + r.height / 2 } : null;
  }, word);
  const downOn = async (seat, wait) => {
    await page.evaluate((s) => KN.app.showScreen(s), seat);
    await page.waitForTimeout(400);
    const f = await center("#dock .add-fab");
    await touch("touchStart", f.x, f.y - 14);
    if (wait) await page.waitForTimeout(460);
    else for (let i = 1; i <= 3; i++) await touch("touchMove", f.x, f.y - 14 - i * 9);
    await page.waitForTimeout(300);
    return f;
  };
  const slide = async (f, to) => { for (let i = 1; i <= 5; i++) await touch("touchMove", f.x + (to.x - f.x) * i / 5, f.y - 40 + (to.y - f.y + 40) * i / 5); await page.waitForTimeout(60); };
  const seen = () => page.evaluate(() => ({ seat: KN.app.activeScreen(), menu: !!document.querySelector("#dock .fab-menu.is-on"),
    sheet: document.querySelectorAll(".sheet.is-open").length, at: (document.activeElement || {}).className || "", hot: (document.querySelector(".fab-menu-b.is-hot") || {}).textContent }));

  let f = await downOn("diet", true);
  const box = await page.evaluate(() => [...document.querySelectorAll("#dock .fab-menu.is-all .fab-menu-b")].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.height), Math.round(r.top), Math.round(r.bottom)]; }));
  t.check("押し続けると全部の席の「足す」が立つ・一つ 44px から・画面の中", box.length >= 7 && box.every((b) => b[0] >= 44 && b[1] >= 0 && b[2] <= 900), JSON.stringify(box));
  await slide(f, await menuB("買うもの"));
  t.check("なぞった行が濃くなる", /買うもの/.test((await seen()).hot || ""), JSON.stringify(await seen()));
  await touch("touchEnd");
  await page.waitForTimeout(700);
  let s = await seen();
  t.check("離すとその紙が開く・席は移らない・品名に入っている", s.seat === "diet" && !s.menu && s.sheet === 1 && /js-name/.test(s.at), JSON.stringify(s));
  await closeAll();

  f = await downOn("social", false);
  await slide(f, await menuB("やること"));
  await touch("touchEnd");
  await page.waitForTimeout(700);
  s = await seen();
  t.check("待たずに上へ滑らせても立つ（別の席から、やることの題へ）", s.seat === "social" && s.sheet === 1 && /js-title/.test(s.at), JSON.stringify(s));
  await closeAll();

  f = await downOn("todo", true);
  await touch("touchEnd");
  await page.waitForTimeout(500);
  s = await seen();
  t.check("なぞらずに離すと列は残る（その席の紙は開かない）", s.menu && s.sheet === 0, JSON.stringify(s));
  await page.evaluate(() => KN.app.closeFabMenu());
  await page.waitForTimeout(400);

  f = await downOn("archive", true);
  await slide(f, { x: 30, y: 300 });
  await touch("touchEnd");
  await page.waitForTimeout(500);
  s = await seen();
  t.check("外で離すと何も開かずに閉じる", !s.menu && s.sheet === 0 && s.seat === "archive", JSON.stringify(s));

  f = await downOn("archive", true);
  await slide(f, await menuB("さがす"));
  await touch("touchEnd");
  await page.waitForTimeout(300);
  t.check("「さがす」は頭の虫めがねと同じ（欄に入っている）", await page.evaluate(() => document.activeElement.matches(".js-search")));

  t.check("エラーなし（指）", errors.length === 0, errors.join("\n"));
  await browser.close();
  t.done();
})();
