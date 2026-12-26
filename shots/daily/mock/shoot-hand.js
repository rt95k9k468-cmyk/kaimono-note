/* 升の手つきの見本を組んで撮る（hand.js・hand.css）。本物の頁から頭と下の帯・色・字・絵を写し、一枚の頁（/tmp/kn-hand/hand.html）にして、
   実際に押して動かした途中を撮る。NODE_PATH=/opt/node22/lib/node_modules node shots/daily/mock/shoot-hand.js */
const path = require("path"), fs = require("fs"), R = path.join(__dirname, "../../.."), { open } = require(R + "/tests/lib"), seed = require("./seed.js");
const OUT = "/tmp/kn-hand", V = { width: 428, height: 879 }, read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8"); fs.mkdirSync(OUT, { recursive: true });
const b64 = (f, t) => `data:${t};base64,${fs.readFileSync(f).toString("base64")}`;

/* 頁の中：偽の用事を、見本の形へ。 */
const model = () => {
  const U = KN.util, today = U.todayKey(), M = (t) => t.split(":").reduce((h, m) => h * 60 + +m), P = KN.productIcons;
  const art = (k) => (k && (KN.iconsTodo.byKey(k) || KN.iconsGoods.byKey(k) || KN.iconsFood.byKey(k) || P.byKey(k))) || "";
  const i = (t) => "url('data:image/svg+xml," + encodeURIComponent(art(KN.iconsTodo.findKey(t.title) || P.findKey(t.title)).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ').replace('fill="currentColor"', 'fill="#000"')) + "')";
  const on = KN.store.get().todos.filter((t) => t.due === today);
  return { now: 630, done: on.filter((t) => t.done).sort((a, b) => a.doneAt.localeCompare(b.doneAt)).map(i),
    items: on.filter((t) => !t.done).map((t) => ({ title: t.title, i: i(t), a: t.time ? M(t.time) : null, z: t.time ? M(t.time) + (t.minutes || 30) : null, ev: t.kind === "event", star: !!t.flagged, note: t.deadline ? "明日まで" : "" })) };
};

(async () => {
  const { browser, page, errors } = await open({ touch: true, deviceScaleFactor: 2, viewport: V, before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 11, 23, 10, 30)); } });
  await page.evaluate(`(${seed.toString()})("mid")`);
  await page.evaluate(() => { sessionStorage.setItem("kn-todo-face", "today"); KN.app.showScreen("archive"); }); await page.waitForTimeout(250);
  await page.evaluate(() => KN.app.showScreen("todo")); await page.waitForTimeout(500);
  await page.locator('#screen-todo .wk-faces [data-face="today"]').first().tap(); await page.waitForTimeout(700);
  const css = read("mock.css").replace(/\/\* ---- A [\s\S]*?(?=\/\* ---- B )/, "").replace(/\/\* ---- C [\s\S]*$/, "") + read("hand.css");
  await page.addStyleTag({ content: css }); await page.evaluate(read("hand.js"));
  const m = await page.evaluate(`(${model.toString()})()`);
  const at = await page.evaluate(([m]) => {
    const car = document.querySelector("#screen-todo .day-car"), box = document.createElement("div"); box.className = "k-mock B h-box"; car.style.display = "none"; car.after(box); KNHand(box, m, 1);
    const st = getComputedStyle(box), names = [...document.querySelectorAll("style")].pop().textContent.match(/--[a-z][\w-]*/g);
    return { top: box.getBoundingClientRect().top, dock: document.getElementById("dock").getBoundingClientRect().top, vars: [...new Set(names)].map((n) => [n, st.getPropertyValue(n).trim()]).filter((v) => v[1]) };
  }, [m]);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/head.jpg`, type: "jpeg", quality: 84, clip: { x: 0, y: 0, width: V.width, height: at.top } });
  await page.screenshot({ path: `${OUT}/dock.jpg`, type: "jpeg", quality: 84, clip: { x: 0, y: at.dock, width: V.width, height: V.height - at.dock } });
  await page.screenshot({ path: `${OUT}/real.png` });
  if (errors.length) console.log("エラー", errors.slice(0, 3));

  const font = b64(R + "/fonts/kn-num.woff2", "font/woff2");
  const html = `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1"><title>升の手つきの見本</title><style>
@font-face { font-family: "KN Num"; src: url("${font}") format("woff2"); font-weight: 400 800; font-stretch: 74%; }
@font-face { font-family: "KN Digit"; src: url("${font}") format("woff2"); font-weight: 400 800; font-stretch: 62% 100%; size-adjust: 103%; unicode-range: U+30-39; }
:root { ${at.vars.map(([n, v]) => `${n}: ${v};`).join(" ")} }
html, body { margin: 0; height: 100%; overscroll-behavior: none; } body { display: flex; flex-direction: column; max-width: 480px; margin: 0 auto; background: var(--c-bg); font-family: var(--font); }
img { display: block; width: 100%; flex: none; pointer-events: none; } .h-box { flex: 1; min-height: 0; }
.w { display: flex; flex: none; } .w button { flex: 1; height: 44px; border: 0; background: #e9ebee; font: 700 15px var(--font); color: #15171a; } .w .on { background: #15171a; color: #fff; }
@media (max-height: 800px) { .head { height: 48px; object-fit: cover; object-position: bottom; } }
.say { position: fixed; left: 12px; right: 12px; bottom: 72px; max-width: 456px; margin: 0 auto; display: flex; align-items: center; gap: 12px; padding: 0 8px 0 16px; min-height: 52px; background: var(--c-text); color: var(--c-bg); font-size: 15px; z-index: 9; } .say span { flex: 1; } .say button { height: 44px; border: 0; background: none; color: inherit; font: 700 15px var(--font); }
${css}</style><body><div class="w"><button class="on">1　物差し</button><button>2　重ねる</button></div><img class="head" src="${b64(OUT + "/head.jpg", "image/jpeg")}" alt=""><div class="k-mock B h-box"></div><img class="dock" src="${b64(OUT + "/dock.jpg", "image/jpeg")}" alt="">
<script>${read("hand.js")}
window.KNHandSay = (t, undo) => { document.querySelectorAll(".say").forEach((e) => e.remove()); const s = document.createElement("div"); s.className = "say"; s.innerHTML = "<span></span><button>元に戻す</button>"; s.firstChild.textContent = t; s.lastChild.onclick = () => { s.remove(); undo(); }; document.body.append(s); setTimeout(() => s.remove(), 5000); };
window.hand = KNHand(document.querySelector(".h-box"), ${JSON.stringify(m)}, 1);
const ws = [...document.querySelectorAll(".w button")]; ws.forEach((b, i) => { b.onclick = () => { hand.way(i + 1); ws.forEach((x) => x.classList.toggle("on", x === b)); }; });
</script></body></html>`;
  fs.writeFileSync(`${OUT}/hand.html`, html); fs.copyFileSync(`${OUT}/hand.html`, path.join(R, "shots/daily/11-hand.html")); console.log("hand.html", Math.round(html.length / 1024) + "KB", "板の頭", at.top, "帯", at.dock);

  const TOP = 208, CLIP = { x: 0, y: TOP, width: V.width, height: V.height - TOP };
  /* 細かい時刻：いまある「時刻を変更」の小窓に、長さの輪を足した姿（本物の部品の上に）。 */
  const pop = async () => {
    await page.evaluate(() => {
      const t = [...document.querySelectorAll(".h-box .b-t")].find((e) => e.textContent.includes("資料"));
      KN.ui.popTime(t, { value: "14:00", label: "時刻", onPick() {} });
      const box = document.querySelector(".note-wheels.is-time"), w = box.lastElementChild.cloneNode(false);
      w.innerHTML = [15, 30, 45, 60, 75, 90, 105, 120, 150, 180].map((m) => `<div class="note-wheel-row" role="option" aria-selected="${m === 90}">${m >= 60 ? `${Math.floor(m / 60)}<small>時間</small>` : ""}${m % 60 ? `${m % 60}<small>分</small>` : ""}</div>`).join("");
      box.style.gridTemplateColumns = "1fr 1fr 1.5fr"; w.style.whiteSpace = "nowrap"; box.append(w);
      const r = w.children[5]; w.scrollTop = r.offsetTop - w.offsetTop - (w.clientHeight - r.offsetHeight) / 2;
    });
    await page.waitForTimeout(500); await page.screenshot({ path: `${OUT}/f-pop.png`, clip: CLIP });
  };
  /* 一こま：升を押さえて（corner なら右下の角）、dx・dy だけ動かした途中。up なら離したあと。指の印は撮るときだけ。 */
  const frame = async (name, way, title, { corner, dx = 0, dy = 0, up } = {}) => {
    const p = await browser.newPage({ viewport: V, deviceScaleFactor: 2 });
    p.on("pageerror", (e) => console.log("エラー", name, e.message));
    await p.goto(`file://${OUT}/hand.html`); await p.addStyleTag({ content: ".w { display: none !important; } .head { height: auto !important; }" }); await p.waitForTimeout(250);
    const r = await p.evaluate(([n, w]) => { hand.way(n); const b = [...document.querySelectorAll(".b-t")].find((e) => e.textContent.includes(w)).getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; }, [way, title]);
    const x = corner ? r.x + r.w - 14 : r.x + r.w * .56, y = corner ? r.y + r.h - 12 : r.y + r.h * .5;
    await p.mouse.move(x, y); await p.mouse.down(); await p.waitForTimeout(460);
    for (let i = 1; i <= 8 && (dx || dy); i++) await p.mouse.move(x + dx * i / 8, y + dy * i / 8);
    await p.waitForTimeout(350);
    if (up) { await p.mouse.up(); await p.waitForTimeout(400); }
    else await p.evaluate(([x, y, X, Y]) => {
      const far = Math.hypot(X - x, Y - y), u = far ? [(X - x) / far, (Y - y) / far] : [0, 0], s = document.createElement("div"); s.style.cssText = "position:fixed;inset:0;z-index:99;pointer-events:none";
      const a = [X - u[0] * 27, Y - u[1] * 27], side = [-u[1], u[0]], tip = (k) => `${a[0] - u[0] * 9 + side[0] * 6 * k} ${a[1] - u[1] * 9 + side[1] * 6 * k}`;
      const go = far > 40 ? `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${[["#fff", 6], ["#d3202f", 2.5]].map(([c, w]) => `<path stroke="${c}" stroke-width="${w}" d="M${x} ${y}L${a[0]} ${a[1]}M${tip(1)}L${a[0]} ${a[1]}L${tip(-1)}"/>`).join("")}<circle cx="${x}" cy="${y}" r="5" fill="#d3202f" stroke="#fff" stroke-width="2"/></g>` : "";
      s.innerHTML = `<svg width="100%" height="100%">${go}<circle cx="${X}" cy="${Y}" r="23" fill="#d3202f" fill-opacity=".3" stroke="#fff" stroke-width="5"/><circle cx="${X}" cy="${Y}" r="23" fill="none" stroke="#d3202f" stroke-width="2.5"/></svg>`;
      document.body.append(s);
    }, [x, y, x + dx, y + dy]);
    await p.screenshot({ path: `${OUT}/f-${name}.png`, clip: CLIP }); await p.close();
  };
  await Promise.all([pop(), frame("1a", 1, "歯医者"), frame("1b", 1, "歯医者", { dy: -90 }), frame("1c", 1, "歯医者", { dy: -90, up: true }), frame("1d", 1, "資料", { corner: true, dy: 60 }),
    frame("2a", 2, "歯医者", { dx: -140, dy: 6 }), frame("2b", 2, "本を返す", { dx: -196, dy: -132 }), frame("2c", 2, "資料", { corner: true, dy: 72 })]);
  const board = async (file, title, sub, cells) => {
    const p = await browser.newPage({ viewport: { width: 1281, height: 800 } });
    await p.setContent(`<style>body{margin:0;padding:34px 27px 30px;background:#d6d8d1;font-family:"Noto Sans JP";color:#15171a}h1{margin:0;font-size:46px;line-height:1.2}h1+p{margin:8px 0 20px;font-size:27px}main{display:grid;grid-template-columns:600px 600px;gap:24px 27px}img{display:block;width:600px}b{display:block;font-size:31px;line-height:1.25}span{display:block;margin:2px 0 10px;font-size:24px}</style><h1>${title}</h1><p>${sub}</p><main>${cells.map(([f, a, b]) => `<div><b>${a}</b><span>${b}</span><img src="data:image/png;base64,${fs.readFileSync(`${OUT}/f-${f}.png`).toString("base64")}"></div>`).join("")}</main>`);
    await p.waitForTimeout(300); await p.screenshot({ path: path.join(R, "shots/daily", file), type: "jpeg", quality: 82, fullPage: true }); await p.close();
  };
  await Promise.all([
    board("09-hand-1.jpg", "案1　物差し", "動かすあいだだけ、升が時刻の位置に並ぶ", [["1a", "① 押さえる", "いまと同じ長押し"], ["1b", "② 上下に動かす ＝ 時刻", "18:30 → 17:00。ほかの用事と空きが見える"], ["1c", "③ 離すと、升へ戻る", "時刻の順の所に収まる"], ["1d", "長さ", "升の右下の角を押さえて引く。1時間30分 → 2時間30分"]]),
    board("10-hand-2.jpg", "案2　重ねる", "升は動かない。用事の升に重ねると、そのあとに入る", [["2a", "時刻：用事に重ねる", "資料をまとめる（15:30まで）のあと → 15:30"], ["2b", "時刻の無い用事も同じ", "昼食の約束（13:30まで）のあと → 13:30"], ["2c", "長さ", "升の右下の角を押さえて引く。1時間30分 → 2時間30分"], ["pop", "細かい時刻は、長押しの小窓", "いまの「時刻を変更」に、長さの輪を足す"]]),
  ]);
  await browser.close();
})().catch((e) => { console.error(String(e).slice(0, 900)); process.exit(1); });
