/* daily・ノートの鍵（js/lock.js、docs/daily.md の「鍵」）。

   既定は鍵なし・覆いなし。設定（daily の歯車 → ロック ›）でパスコードを決めると、
   開き直したとき daily に覆いが出る・全体の検索は daily を探さない・ノートは既定で鍵なし・
   違う数字では開かない・正しい数字で開く・tasks へ移れば覆いは消える・裏へ回ると
   閉じる・ノートも鍵を入れれば覆いが出る・設定で daily の鍵を外して戻せる・Face ID（仮の認証器）で開く・外すときはパスコード・
   記録は一つも変わらない・絵文字なし。
   V27：新しい番号は4桁か6桁だけ・Face ID があれば「開ける」が主で鍵盤は「番号」で
   開く・下の帯は覆いの上で押せる・窓が手を離れたら（blur）覆いだけ被せて戻れば外す。
   猶予（lockGrace）：設定で選べる・猶予のうちに戻れば開いたまま・過ぎて戻れば閉じる。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/lock.js */
const { open, checker } = require("./lib");

const t = checker("lock");
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

(async () => {
  let cdp, authId;
  const { browser, page, errors } = await open({
    before: async (ctx, pg) => {
      cdp = await ctx.newCDPSession(pg);
      await cdp.send("WebAuthn.enable");
      ({ authenticatorId: authId } = await cdp.send("WebAuthn.addVirtualAuthenticator", { options: {
        protocol: "ctap2", transport: "internal",
        hasResidentKey: true, hasUserVerification: true, isUserVerified: true,
      } }));
    },
  });

  const top = ".set-layer:last-child";
  const veilOn = () => page.evaluate(() => {
    const v = document.querySelector(".lock-veil");
    return !!v && !v.hidden && getComputedStyle(v).display !== "none";
  });
  const show = async (id) => {
    await page.evaluate((i) => KN.app.showScreen(i), id);
    await page.waitForTimeout(400);
  };
  const answer = async (code) => {
    await page.waitForSelector(".sheet.is-open .js-input");
    await page.fill(".sheet.is-open .js-input", code);
    await page.click(".sheet.is-open .js-ok");
    await page.waitForTimeout(350);
  };
  const type = async (code) => {
    for (const k of code) await page.click(`.lock-key[data-k="${k}"]`);
    await page.waitForTimeout(400);
  };
  const plain = () => page.evaluate(() => {
    const s = JSON.parse(JSON.stringify(KN.store.get()));
    delete s.settings.lock; delete s.settings.lockDaily; delete s.settings.lockNotes;
    return JSON.stringify(s);
  });

  /* ---- 既定は鍵なし ---- */
  await show("archive");
  t.check("既定では覆いが出ない", !(await veilOn()));

  /* 試験用の無難な字 */
  await page.evaluate(() => KN.store.setDayLog(KN.util.todayKey(), { memo: "しおかぜ" }));
  const before = await plain();

  /* ---- 設定でパスコードを決める ---- */
  await show("settings");
  await page.waitForFunction(() => document.querySelector(".set-layer .set-row"));
  /* ロックは根っこの入口「通知・プライバシー」の先（2026年11月5日まで daily と notes の二か所）。 */
  const lockRow = page.locator(`${top} .set-row`, { hasText: "通知とロック" }).first();
  t.check("根っこに「通知・ロック」が出る", (await lockRow.count()) === 1);
  t.check("入口の値にロックは出ない（切ってある）", !/ロック/.test(await lockRow.locator(".set-val").innerText()));
  await lockRow.click();
  await page.waitForTimeout(400);
  await page.locator(`${top} .set-row.is-sw`, { hasText: "ロック" }).click();
  await answer("12345");
  t.check("新しい番号は4桁か6桁だけ（5桁は断る）", !(await page.evaluate(() => KN.lock.enabled())));
  await page.waitForTimeout(300);
  await page.locator(`${top} .set-row.is-sw`, { hasText: "ロック" }).click();
  await answer("1234");
  await answer("1234");
  t.check("決めると鍵がかかる設定になる", await page.evaluate(() => KN.lock.enabled()));
  const conf = await page.evaluate(() => KN.store.get().settings.lock);
  t.check("パスコードそのものは保存しない", !JSON.stringify(conf).includes("1234") && conf.len === 4);
  t.check("決めた直後は覆わない", !(await veilOn()));

  /* ---- Face ID を登録 ---- */
  const bioRow = page.locator(`${top} .set-row.is-sw`, { hasText: "Face ID" });
  await page.waitForTimeout(300);
  t.check("Face ID の行が出る", await bioRow.isVisible());
  await bioRow.click();
  await page.waitForFunction(() => KN.lock.hasBio(), null, { timeout: 5000 }).catch(() => {});
  t.check("Face ID を登録できる", await page.evaluate(() => KN.lock.hasBio()));

  /* 開くたびに Face ID を自分から試すので、ここからは顔が合わないことにする */
  await cdp.send("WebAuthn.setUserVerified", { authenticatorId: authId, isUserVerified: false });

  /* ---- 開き直す ---- */
  await page.evaluate(() => history.replaceState(null, "", location.pathname + "#archive"));
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.store && KN.app);
  await page.waitForTimeout(500);
  t.check("開き直すと daily に覆いが出る", await veilOn());
  t.check("覆いは画面ぜんぶ", await page.evaluate(() => {
    const r = document.querySelector(".lock-veil").getBoundingClientRect();
    return r.top <= 0 && r.left <= 0 && r.width >= innerWidth && r.height >= innerHeight;
  }));
  const groups = await page.evaluate(() => KN.searchAll.find("しおかぜ", "todo").groups.map((g) => g.id));
  t.check("閉じているあいだ検索は daily を探さない", !groups.includes("daily"), groups.join(","));
  t.check("ノートは既定で鍵なし（検索も探す）", await page.evaluate(() => !KN.lock.covers("notes") && !KN.lock.hides("notes")));

  const vis = (sel) => page.evaluate((s) => {
    const e = document.querySelector(s);
    return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
  }, sel);
  t.check("Face ID があれば「開ける」が主", await vis(".lock-open"));
  t.check("番号の鍵盤は畳んである", !(await vis(".lock-pad")));
  t.check("下の帯は覆いの上に見える", await page.evaluate(() => {
    const b = document.querySelector("#tabbar .tab-todo") || document.querySelector("#tabbar .tab");
    const r = b.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && !!hit.closest("#tabbar");
  }));
  await page.click(".lock-num");
  t.check("「番号」で鍵盤が出る", await vis(".lock-pad"));

  await type("0000");
  t.check("違う数字では開かない", await veilOn());
  /* 両手の親指が重なる速い打ち方（前の指を離す前に、次の指が載る）でも、載せた順に入る（motion.js の keys）。 */
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  const spots = await page.evaluate(() => [..."1234"].map((k) => { const r = document.querySelector(`.lock-key[data-k="${k}"]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
  for (let i = 0, on = []; i <= spots.length; i++) {
    if (i < spots.length) { on = [...on, { ...spots[i], id: i % 2 }]; await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: on }); await page.waitForTimeout(25); }
    if (on.length > 1 || i === spots.length) { await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: i === spots.length ? [] : [on[0]] }); on = on.slice(1); await page.waitForTimeout(25); }
  }
  await page.waitForTimeout(500);
  t.check("両手で重ねて打っても、載せた順に入って開く", !(await veilOn()));
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  if (await vis(".lock-num")) await page.click(".lock-num");
  await type("1234");
  t.check("正しい数字で開く", !(await veilOn()));
  const groups2 = await page.evaluate(() => KN.searchAll.find("しおかぜ", "todo").groups.map((g) => g.id));
  t.check("開いたあとは検索に daily が出る", groups2.includes("daily"), groups2.join(","));

  /* ---- 裏へ回ると閉じる ---- */
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  t.check("裏へ回ると閉じる", await veilOn());
  await page.click("#tabbar .tab-todo");
  await page.waitForTimeout(500);
  t.check("下の帯で tasks へ・覆いは消える",
    (await page.evaluate(() => KN.app.activeScreen())) === "todo" && !(await veilOn()));
  await show("notes");
  t.check("ノートは既定で覆わない", !(await veilOn()));
  await page.evaluate(() => KN.lock.setPlace("notes", true));
  t.check("ノートにも鍵をかけると覆いが出る", await veilOn());

  /* ---- Face ID で開く ---- */
  await cdp.send("WebAuthn.setUserVerified", { authenticatorId: authId, isUserVerified: true });
  await page.click(".lock-open");
  await page.waitForFunction(() => !KN.lock.isLocked(), null, { timeout: 5000 }).catch(() => {});
  t.check("Face ID で開く", !(await veilOn()));
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  t.check("裏へ回ると閉じる（ノート）", await veilOn());
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(() => !KN.lock.isLocked(), null, { timeout: 5000 }).catch(() => {});
  t.check("表へ戻ると、押さなくても Face ID が出て開く", !(await veilOn()));

  /* ---- 猶予 ---- */
  t.check("猶予は既定ですぐ", await page.evaluate(() => KN.lock.grace() === 0));
  await show("archive");
  await show("settings");
  await page.locator(`${top} .set-row`, { hasText: "通知とロック" }).first().click();
  await page.waitForTimeout(400);
  await page.locator(`${top} .set-row`, { hasText: "ロックまでの時間" }).click();
  await page.waitForTimeout(400);
  await page.locator(".note-pop.set-menu.is-open").getByRole("menuitemradio", { name: "5分", exact: true }).click();
  await page.waitForTimeout(400);
  t.check("設定で 5分 を選べる", await page.evaluate(() => KN.store.get().settings.lockGrace === 300));
  const placeSw = (name) => page.locator(`${top} .set-row.is-sw`, { hasText: name }).filter({ hasNotText: "ロック" });
  await placeSw("daily").click();
  await page.waitForTimeout(300);
  t.check("設定で daily の鍵を外せる", await page.evaluate(() => KN.store.get().settings.lockDaily === false && !KN.lock.covers("daily")));
  await placeSw("daily").click();
  await page.waitForTimeout(300);
  t.check("設定で daily の鍵を戻せる", await page.evaluate(() => KN.lock.covers("daily") && KN.lock.covers("notes")));
  await show("notes");
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  t.check("猶予のうちに戻れば開いたまま", !(await veilOn()));
  /* 戻れば Face ID が自分から出て開くので、閉じたかはその場で見ます。 */
  t.check("猶予を過ぎて戻れば閉じる", await page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
    const now = Date.now;
    Date.now = () => now() + 301000;
    window.dispatchEvent(new Event("pageshow"));
    Date.now = now;
    return KN.lock.isLocked();
  }));
  await page.evaluate(() => KN.store.update((s) => { delete s.settings.lockGrace; }));
  await page.waitForFunction(() => !KN.lock.isLocked(), null, { timeout: 5000 }).catch(() => {});

  /* ---- アプリ切り替えの絵（blur）では覆いだけ被せる ---- */
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  t.check("手を離れたら覆いが被さる", await veilOn());
  t.check("被せただけ・鍵は閉じない", await page.evaluate(() =>
    !KN.lock.isLocked() && document.querySelector(".lock-veil").classList.contains("is-shield")));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  t.check("戻れば外れる", !(await veilOn()));
  await show("todo");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  t.check("ほかのタブでは被せない", !(await veilOn()));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await show("notes");

  t.check("覆いに絵文字なし", !EMOJI.test(await page.evaluate(() => document.querySelector(".lock-veil").textContent)));

  /* ---- 外す ---- */
  await show("archive");
  await show("settings");
  await page.locator(`${top} .set-row`, { hasText: "通知とロック" }).first().click();
  await page.waitForTimeout(400);
  await page.locator(`${top} .set-row.is-sw`, { hasText: "ロック" }).click();
  await answer("9999");
  t.check("違うパスコードでは外れない", await page.evaluate(() => KN.lock.enabled()));
  await page.locator(`${top} .set-row.is-sw`, { hasText: "ロック" }).click();
  await answer("1234");
  t.check("パスコードで外れる", !(await page.evaluate(() => KN.lock.enabled())));
  t.check("外すと Face ID の鍵も忘れる", !(await page.evaluate(() => KN.lock.hasBio())));

  t.check("記録は一つも変わらない", (await plain()) === before);
  t.check("エラーなし", errors.length === 0, errors.join("\n"));
  await browser.close();
  t.done();
})();
