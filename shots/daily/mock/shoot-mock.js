/* NODE_PATH=/opt/node22/lib/node_modules node shots/daily/mock/shoot-mock.js 案[,案] 量[,量] 面[,面] 明暗[,明暗] [倍率] … A,B,C・few,mid,many・today,week・light,dark */
const R = require("path").join(__dirname, "../../.."), fs = require("fs"), { open } = require(R + "/tests/lib"), seed = require("./seed.js"), mock = require("./mock.js"), boxes = require("./boxes.js"), found = {};
const [dirs, levels, faces, themes] = process.argv.slice(2, 6).map((s) => s.split(",")), dpr = +(process.argv[6] || 1), OUT = "/tmp/kn-daily"; fs.mkdirSync(OUT, { recursive: true });
(async () => {
  for (const level of levels) {
    const { browser, page, errors } = await open({ touch: true, deviceScaleFactor: dpr, viewport: { width: 428, height: 879 }, before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 11, 23, 10, 30)); } });
    await page.evaluate(`(${seed.toString()})(${JSON.stringify(level)})`);
    await page.evaluate(() => { sessionStorage.setItem("kn-todo-face", "today"); KN.app.showScreen("archive"); }); await page.waitForTimeout(250);
    await page.evaluate(() => KN.app.showScreen("todo")); await page.waitForTimeout(500);
    await page.locator('#screen-todo .wk-faces [data-face="today"]').first().tap(); await page.waitForTimeout(700);
    await page.addStyleTag({ content: fs.readFileSync(__dirname + "/mock.css", "utf8") });
    for (const face of faces) {
      if (face === "week") { await page.locator('#screen-todo .wk-faces [data-face="week"]').first().tap(); await page.waitForTimeout(700); }
      for (const dir of dirs) {
        await page.evaluate(`(${mock.toString()})(${JSON.stringify(dir)}, ${JSON.stringify(face)})`);
        if (face === "today") found[`${dir}-${level}`] = await page.evaluate(`(${boxes.toString()})(${JSON.stringify(dir)})`);
        for (const th of themes) { await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, th); await page.waitForTimeout(120); await page.screenshot({ path: `${OUT}/${dir}-${level}-${face}-${th}.png` }); }
      }
    }
    if (errors.length) console.log(level, "エラー", errors.slice(0, 3)); await browser.close();
  }
  fs.writeFileSync(`${OUT}/box-${levels.join("")}-${dirs.join("")}.json`, JSON.stringify(found));
})().catch((e) => { console.error(String(e).slice(0, 600)); process.exit(1); });
