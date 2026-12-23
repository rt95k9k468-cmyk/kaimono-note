/* 2.0 の見た目を既定にした（docs/roadmap-2.0.md の V26。前は V1 の切り替えの試験）。
   - 設定 → 外観に「試す」も「2.0 の見た目」も無い。html に .is-v2 は付かない
   - 記録に v2: true が残っていても読み込めて、鍵は消えない（後方互換）
   - 四つのタブが開いてエラーが出ない
   - archive の頁は角を持たない・いまごろの頁の写しは二行（構2）・切った Daily Log は終わりの五行（10/6）
   - ノートの道具の帯は塗った面（2026年11月10日、docs/redesign.md 2節。前は白を少し透かしてぼかした面）
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/v2-switch.js */
const { open, checker, toShop } = require("./lib");

(async () => {
  const t = checker("v2-switch");
  const { browser, page, errors } = await open();

  const mark = () => page.evaluate(() => document.documentElement.classList.contains("is-v2"));
  /* 道具の帯・抜き出しは開かないと無いので、同じ名前の器を一つ置いて測る。 */
  const probe = (cls, tag) => page.evaluate(([c, g]) => {
    const e = document.createElement(g);
    e.className = c;
    document.body.appendChild(e);
    const s = getComputedStyle(e);
    const v = { blur: s.backdropFilter || s.webkitBackdropFilter || "", bg: s.backgroundColor, img: s.backgroundImage, clamp: s.webkitLineClamp, mh: s.maxHeight, lh: s.lineHeight, align: s.textAlign };
    e.remove();
    return v;
  }, [cls, tag]);

  t.check("印は付かない", !(await mark()));

  await page.evaluate(() => KN.app.showScreen("settings"));
  await page.waitForTimeout(500);
  await page.locator(".set-layer:last-child .set-row", { hasText: "表示・操作" }).first().click();
  await page.waitForTimeout(600);
  const look = await page.evaluate(() => document.querySelector(".set-layer:last-child").textContent);
  t.check("外観に「試す」も「2.0 の見た目」も無い", !/2\.0 の見た目/.test(look) && !/試す/.test(look));

  /* 前の版で切り替えをオンにしていた記録 */
  await page.evaluate(() => {
    KN.store.flush && KN.store.flush();
    const raw = JSON.parse(localStorage.getItem("kaimono-note-v2")) || JSON.parse(JSON.stringify(KN.store.get()));
    raw.settings.v2 = true;
    localStorage.setItem("kaimono-note-v2", JSON.stringify(raw));
  });
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.store && KN.app);
  await page.waitForTimeout(300);
  t.check("v2: true の記録も読み込め、鍵は残る", (await page.evaluate(() => KN.store.get().settings.v2)) === true);
  t.check("それでも印は付かない", !(await mark()));

  for (const id of ["archive", "todo", "list", "diet"]) {
    await (id === "list" ? toShop(page) : page.locator(`.tab[data-tab="${id}"]`).click());
    await page.waitForTimeout(400);
    const ok = await page.evaluate((i) => {
      const s = document.getElementById(`screen-${i}`);
      return !!s && s.classList.contains("is-active") && s.getBoundingClientRect().height > 0;
    }, id);
    t.check(`${id} が開く`, ok);
  }

  await page.locator('.tab[data-tab="archive"]').click();
  await page.waitForTimeout(400);
  const corner = await page.evaluate(() => {
    const e = document.querySelector("#screen-archive .tl-sheet.is-daily");
    return e ? parseFloat(getComputedStyle(e).borderBottomLeftRadius) : -1;
  });
  t.check("archive の頁は角を持たない", corner === 0, String(corner));
  t.check("いまごろの頁の写しは二行", (await probe("ima-text", "span")).clamp === "2");
  const clamped = await probe("arc-log-memo is-tail", "span");
  t.check("切った Daily Log は既定で終わりの五行・両端揃えにしない",
    Math.abs(parseFloat(clamped.mh) - 5 * parseFloat(clamped.lh)) < 1 && clamped.align === "start", JSON.stringify(clamped));
  const tools = await probe("note-tools", "div");
  t.check("道具の帯は塗った面（ぼかさない・透かさない・重ねの絵も無い）",
    !/blur/.test(tools.blur) && tools.img === "none" && /^rgb\(/.test(tools.bg), JSON.stringify(tools));

  t.check("エラーなし", errors.length === 0, errors.join("\n"));
  await browser.close();
  t.done();
})();
