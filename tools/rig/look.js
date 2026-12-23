/* look.js [比べる版] [明るさ] : 止まっている画面の見た目を、前の版と画素で突き合わせる（既定は origin/main・light）。
   共通の css・js を触ったら一度。試験は動きと中身を見るが、色や太さの巻き添えは通してしまう（押した印の名のぶつかりで
   設定の行がずっと灰色だったのを、212本が見逃した）。席・設定の奥・用事の紙・＋を、同じ中身と同じ時計で撮る。
   違う画面の名と画素数を出し、大きい順に左右に並べた一枚を /tmp/kn-look/diff.png に置く。約40秒。
   NODE_PATH=/opt/node22/lib/node_modules node tools/rig/look.js */
const fs = require("fs"), path = require("path"), { execFileSync, fork } = require("child_process");
const HERE = path.join(__dirname, "../.."), DIR = "/tmp/kn-look";
const [, , a, b, c] = process.argv;

async function shoot(root, out, theme) {
  const { open } = require(`${root}/tests/lib`);
  const { browser, page, errors } = await open({ touch: true, viewport: { width: 428, height: 879 },
    before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 11, 23, 15, 10)); await cx.addInitScript(() => { Math.random = () => 0.5; }); } });
  page.setDefaultTimeout(4000);
  const still = async () => {
    await page.waitForTimeout(260);
    await page.waitForFunction(() => !document.getAnimations().some((x) => x.playState === "running" && x.effect && x.effect.getTiming().iterations !== Infinity), null, { timeout: 2500 }).catch(() => {});
    await page.waitForTimeout(60);
  };
  const shot = async (name) => { await still(); await page.evaluate(() => document.activeElement.blur()); await page.screenshot({ path: `${out}/${name}.png` }); };
  const go = (s) => page.evaluate((x) => KN.app.showScreen(x), s);
  await page.evaluate((t) => { KN.store.loadSample(); document.documentElement.dataset.theme = t; }, theme);
  for (const s of ["archive", "notes", "todo", "list", "prices", "social", "diet"]) { await go(s); await shot(`席-${s}`); }
  await go("todo"); await still();
  await page.locator("#screen-todo .tl-row .tl-body").last().tap(); await page.waitForSelector(".sheet.is-open"); await shot("紙-用事");
  await page.keyboard.press("Escape"); await still();
  await page.evaluate(() => document.querySelector("#dock .add-fab").click()); await shot("足す");
  await page.keyboard.press("Escape"); await go("settings"); await shot("設定");
  const n = await page.evaluate(() => document.querySelectorAll("#screen-settings .set-layer .set-row.is-nav").length);
  for (let i = 0; i < n; i++) {
    await go("todo"); await go("settings"); await still();
    const name = await page.evaluate((k) => { const r = document.querySelectorAll("#screen-settings .set-layer .set-row.is-nav")[k]; r.click(); return r.querySelector(".set-title").firstChild.textContent.replace(/[^\p{L}\p{N}]/gu, ""); }, i);
    await shot(`設定-${name}`);
    const more = await page.evaluate(() => { const l = [...document.querySelectorAll(".set-layer")].pop(), s = l.querySelector(".set-scroll") || l, d = s.scrollHeight - s.clientHeight; s.scrollTop = 1e6; return d; });
    if (more > 60) await shot(`設定-${name}-下`);
  }
  if (errors.length) console.log(out, "エラー", errors.slice(0, 3));
  await browser.close();
}

async function main() {
  const base = execFileSync("git", ["-C", HERE, "rev-parse", "--short", a || "origin/main"], { encoding: "utf8" }).trim(), theme = b || "light", old = `${DIR}/${base}`;
  fs.mkdirSync(DIR, { recursive: true });
  if (!fs.existsSync(old)) execFileSync("git", ["-C", HERE, "worktree", "add", "-q", "--detach", old, base]);
  const side = (root, name, port) => new Promise((ok, ng) => {
    const out = `${DIR}/${name}`;
    fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
    fork(__filename, ["--shoot", root, `${out}|${theme}`], { env: { ...process.env, KN_PORT: String(port) } }).on("exit", (code) => (code ? ng(new Error(`${name} が撮れない`)) : ok(out)));
  });
  try {
    const [was, now] = await Promise.all([side(old, "was", 8861), side(HERE, "now", 8862)]);
    const br = await require("playwright").chromium.launch(), pg = await br.newPage(), bad = [];
    const url = (f) => (fs.existsSync(f) ? `data:image/png;base64,${fs.readFileSync(f, "base64")}` : "");
    const names = [...new Set([...fs.readdirSync(was), ...fs.readdirSync(now)])];
    for (const f of names) {
      const n = await pg.evaluate(async (two) => {
        if (!two[0] || !two[1]) return -1;
        const [p, q] = await Promise.all(two.map(async (u) => { const m = await createImageBitmap(await (await fetch(u)).blob()), g = new OffscreenCanvas(m.width, m.height).getContext("2d"); g.drawImage(m, 0, 0); return g.getImageData(0, 0, m.width, m.height).data; }));
        let k = 0;
        for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 18) k++;
        return k;
      }, [url(`${was}/${f}`), url(`${now}/${f}`)]);
      if (n) bad.push([n, f]);
    }
    bad.sort((x, y) => (y[0] < 0 ? 1e9 : y[0]) - (x[0] < 0 ? 1e9 : x[0]));
    console.log(`${base} と比べた ${names.length} 枚・違う ${bad.length} 枚`);
    bad.forEach(([n, f]) => console.log(n < 0 ? "片方だけ" : `${n} 画素`, f));
    if (bad.length) {
      await pg.setViewportSize({ width: 1720, height: 460 });
      await pg.setContent(`<body style="margin:0;display:flex;gap:14px;background:#c00">${bad.slice(0, 4).map(([, f]) => `<div style="display:flex;gap:2px">${[was, now].map((d) => `<img height="430" src="${url(`${d}/${f}`)}">`).join("")}</div>`).join("")}`);
      await pg.screenshot({ path: `${DIR}/diff.png` });
      console.log(`${DIR}/diff.png（左が前・右が今）`);
    }
    await br.close();
  } finally {
    execFileSync("git", ["-C", HERE, "worktree", "remove", "--force", old]);
    ["8861", "8862"].forEach((x) => { try { execFileSync("pkill", ["-f", `http.server ${x}`]); } catch (_) { /* もう居ない */ } });
  }
}

(a === "--shoot" ? shoot(b, ...c.split("|")) : main()).catch((e) => { console.error(e); process.exit(1); });
