/* 使い方: node tools/rig/slip.js … 送らない所の釦が、指の 24px の滑りと、画面に触れたままのもう一本の指に負けないか
   （docs/usability.md「純正との差」）。iPhone の振り（UA と vibrate）で、五つの席の釦を押す。押した先の動きは起こさない。約30秒。
   KN_PORT＝番号、N＝一席あたりの数（既定 10）。 */
const { open } = require("../../tests/lib");
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
(async () => {
  const { browser, page } = await open({ touch: true, viewport: { width: 428, height: 879 }, before: (ctx) => ctx.addInitScript((ua) => {
    Object.defineProperty(Navigator.prototype, "userAgent", { get: () => ua }); delete Navigator.prototype.vibrate;
  }, UA) });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), cdp = await page.context().newCDPSession(page);
  const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await page.evaluate(() => addEventListener("click", (e) => { window.__hit = e.target.closest("button"); e.preventDefault(); e.stopImmediatePropagation(); }, true));
  const sum = {}, miss = {};
  for (const s of ["todo", "archive", "notes", "social", "diet"]) {
    await page.evaluate((id) => KN.app.showScreen(id), s); await wait(700);
    const list = await page.evaluate((n) => {
      const still = (b) => { for (let q = b.parentElement; q && q !== document.body; q = q.parentElement) if (/auto|scroll/.test(getComputedStyle(q).overflow) && (q.scrollHeight > q.clientHeight + 1 || q.scrollWidth > q.clientWidth + 1)) return false; return true; };
      window.__b = [...document.querySelectorAll("button")].filter((b) => {
        const r = b.getBoundingClientRect(), at = r.width >= 24 && r.top >= 0 && r.bottom <= innerHeight && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return at && b.contains(at) && still(b);
      }).slice(-n);   // 後ろから：下の帯と頭の釦が入る
      return __b.map((b) => { const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, n: (b.getAttribute("aria-label") || b.textContent).trim().slice(0, 8) }; });
    }, Number(process.env.N) || 10);
    for (const [i, p] of list.entries()) for (const how of ["そのまま", "24px", "別の指"]) {
      await page.evaluate(() => { window.__hit = null; });
      const a = { x: p.x, y: p.y, id: 1 }, rest = { x: 214, y: 440, id: 9 };
      if (how === "別の指") { await touch("touchStart", rest); await touch("touchStart", rest, a); await wait(40); await touch("touchEnd", a); await wait(20); await touch("touchEnd"); }
      else { await touch("touchStart", a); for (let k = 1; how === "24px" && k <= 3; k++) { await touch("touchMove", { ...a, x: a.x + 8 * k }); await wait(12); } await wait(30); await touch("touchEnd"); }
      await wait(70);
      const ok = await page.evaluate((j) => window.__hit === __b[j], i);
      sum[how] = sum[how] || [0, 0]; sum[how][1]++; if (ok) sum[how][0]++; else (miss[how] = miss[how] || []).push(`${s}:${p.n}`);
    }
  }
  for (const k in sum) console.log(`${k} ${sum[k].join("/")}${miss[k] ? `　効かない：${miss[k].slice(0, 12).join(" ")}` : ""}`);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
