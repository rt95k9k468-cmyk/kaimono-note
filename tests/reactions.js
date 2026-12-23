/* 反応を足す（docs/motion.md の「反応を足す」・2026年10月8日）。
   - 引くと、空が近づく：いちばん上で紙を下へ引くと（本物のタッチ）、帯に --sky-pull と
     is-sky-pull が付き、空（.head::before）が 1 より大きくなる。離して戻れば、どちらも外れる。
     下の端で上へ引いたときは付かない
   - 送ると、紙の頭がやわらかく：いちばん上では縁が出ない（最初の行を薄めない）。送ると出る。
     health の紙（is-bare）には置かない
   - 済ませた輪に、波を一つ：burst の中に波（m-success）がある。行ごと渡されても丸の大きさに収まる
   - スイッチのつまみは --spring で収まる・考えている字は光が渡り続ける
   - 動きを減らす設定：考えている字は渡らない */
const { open, checker, toShop } = require("./lib");

const t = checker("reactions");

const touch = async (cdp, type, x, y) => cdp.send("Input.dispatchTouchEvent",
  { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, radiusX: 12, radiusY: 12, force: 1 }] });

(async () => {
  {
    const { browser, ctx, page, errors } = await open({ touch: true });
    await page.evaluate(() => {
      const S = KN.store;
      for (let i = 0; i < 24; i++) { const p = S.addProduct({ name: `品物${i}` }); S.addItem(p.id); }
    });
    await toShop(page);
    await page.waitForFunction(() => !document.querySelector(".is-m-arrive"), null, { timeout: 5000 });
    const sc = '#screen-list .tl-sheet';
    await page.waitForSelector(sc);

    /* ---- 引くと、空が近づく ---- */
    const cdp = await ctx.newCDPSession(page);
    const box = await page.$eval(sc, (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 120 }; });
    let y = box.y;
    await touch(cdp, "touchStart", box.x, y);
    for (let i = 0; i < 16; i++) { y += 12; await touch(cdp, "touchMove", box.x, y); await page.waitForTimeout(16); }
    await page.waitForTimeout(200);
    const mid = await page.evaluate(() => {
      const h = document.getElementById("head");
      return { p: parseFloat(h.style.getPropertyValue("--sky-pull")) || 0, on: h.classList.contains("is-sky-pull"),
        scale: getComputedStyle(h, "::before").scale };
    });
    t.check("引いているあいだ、帯に --sky-pull が付く", mid.p > 0.3 && mid.p <= 1, JSON.stringify(mid));
    t.check("引いているあいだ、空を一枚にする（is-sky-pull）", mid.on);
    t.check("空が 1 より大きい", parseFloat(mid.scale) > 1.02 && parseFloat(mid.scale) <= 1.1, String(mid.scale));
    await touch(cdp, "touchEnd");
    await page.waitForFunction(() => !document.getElementById("head").classList.contains("is-sky-pull"), null, { timeout: 4000 })
      .catch(() => {});
    const after = await page.evaluate(() => {
      const h = document.getElementById("head");
      return { v: h.style.getPropertyValue("--sky-pull"), on: h.classList.contains("is-sky-pull") };
    });
    t.check("離して戻れば、--sky-pull も is-sky-pull も外れる", after.v === "" && !after.on, JSON.stringify(after));

    /* ---- 送ると、紙の頭に貼りついた札の帯（リスト｜価格）の下のきわがやわらかく（掴み手は無くなった。docs/redesign.md 5節） ---- */
    const edge = () => page.$eval(sc, (el) => getComputedStyle(el.querySelector(":scope > .wk-faces"), "::after").opacity);
    t.check("いちばん上では縁が出ない", parseFloat(await edge()) === 0, await edge());
    await page.$eval(sc, (el) => { el.scrollTop = 60; });
    await page.waitForTimeout(120);
    t.check("送ると縁が出る", parseFloat(await edge()) > 0.9, await edge());

    /* 下の端で上へ引いても、空は動かない */
    await page.$eval(sc, (el) => { el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(150);
    y = box.y + 200;
    await touch(cdp, "touchStart", box.x, y);
    for (let i = 0; i < 12; i++) { y -= 12; await touch(cdp, "touchMove", box.x, y); await page.waitForTimeout(16); }
    await page.waitForTimeout(150);
    const bottom = await page.evaluate(() => ({
      moved: !!(KN.app.scrollerOf(document.querySelector(".screen.is-active")) || {}).style?.transform,
      v: document.getElementById("head").style.getPropertyValue("--sky-pull"),
    }));
    t.check("下の端の give では空は動かない", bottom.v === "", JSON.stringify(bottom));
    await touch(cdp, "touchEnd");

    /* health の紙には置かない */
    await page.click('.tab[data-tab="diet"]');
    await page.waitForFunction(() => !document.querySelector(".is-m-arrive"), null, { timeout: 5000 });
    const bare = await page.evaluate(() => {
      const g = document.querySelector("#screen-diet .tl-sheet.is-bare > .wk-faces");
      return g ? getComputedStyle(g, "::after").animationName : "none";
    });
    t.check("health の紙（is-bare）には縁を付けない", bare === "none", bare);

    /* ---- 済ませた丸のまわりに、時計の目盛りが十二 ---- */
    const tick = await page.evaluate(() => {
      const row = document.createElement("div");
      row.style.cssText = "position:fixed;left:0;top:300px;width:360px;height:56px";
      row.innerHTML = '<span class="item-name" style="display:block;width:300px">短い題</span>';
      document.body.append(row);
      KN.ui.burst(row);
      const all = [...document.querySelectorAll(".kn-burst i")], cs = all[0] && getComputedStyle(all[0]);
      const ms = KN.ui.strike(row), s = row.querySelector(".item-name > s");
      const out = { n: all.length, name: cs && cs.animationName, long: all.filter((i) => parseFloat(getComputedStyle(i).height) > 7).length,
        line: s && s.getBoundingClientRect().width, box: row.firstElementChild.getBoundingClientRect().width, ms, text: row.textContent };
      row.remove();
      return out;
    });
    t.check("済ませた丸のまわりに目盛りが十二、三時間ごとに長い", tick.n === 12 && tick.long === 4 && tick.name === "kn-spark", JSON.stringify(tick));
    t.check("取り消し線は題の字の幅だけ（箱の幅ではない）", tick.line > 20 && tick.line < tick.box / 2 && tick.text === "短い題", JSON.stringify(tick));

    /* ---- スイッチ・考えている字 ---- */
    const look = await page.evaluate(() => {
      const box = document.createElement("div");
      box.innerHTML = '<span class="toggle"><span class="toggle-knob"></span></span><p class="diet-note is-thinking">考えています…</p>';
      document.body.append(box);
      const k = getComputedStyle(box.querySelector(".toggle-knob"));
      const p = getComputedStyle(box.querySelector(".is-thinking"));
      const spring = getComputedStyle(document.documentElement).getPropertyValue("--spring").trim();
      /* 動きは transform（収まる）と width（押すあいだ伸びる。2026年10月24日）の二つ。見るのは transform の曲線。 */
      const props = k.transitionProperty.split(/,\s*/);
      const fns = k.transitionTimingFunction.match(/cubic-bezier\([^)]*\)|steps\([^)]*\)|[a-z-]+/g) || [];
      const ease = fns[props.indexOf("transform")] || fns[0] || "";
      const out = { ease, spring, name: p.animationName, n: p.animationIterationCount, clip: p.backgroundClip || p.webkitBackgroundClip };
      box.remove();
      return out;
    });
    const nums = (s) => (s.match(/-?[\d.]+/g) || []).map(Number).join(",");
    t.check("スイッチのつまみは --spring で収まる", !!look.spring && nums(look.ease) === nums(look.spring), JSON.stringify(look));
    t.check("考えている字は光が渡り続ける", look.name === "think-sweep" && look.n === "infinite", JSON.stringify(look));
    t.check("エラーなし", errors.length === 0, errors.join(" | "));
    await browser.close();
  }
  {
    /* 送るほど中身の無い紙（scroll() が働かない）でも、縁は最初の行に掛からない */
    const { browser, page, errors } = await open({ before: async (cx, p) => { await p.emulateMedia({ reducedMotion: "reduce" }); } });
    await page.evaluate(() => { const p = KN.store.addProduct({ name: "牛乳" }); KN.store.addItem(p.id); });
    await toShop(page);
    await page.waitForTimeout(400);
    const short = await page.$eval("#screen-list .tl-sheet", (el) => ({ fits: el.scrollHeight <= el.clientHeight,
      op: getComputedStyle(el.querySelector(":scope > .wk-faces"), "::after").opacity }));
    t.check("送れない紙では縁が出ない", short.fits && parseFloat(short.op) === 0, JSON.stringify(short));
    const n = await page.evaluate(() => {
      const p = document.createElement("p");
      p.className = "is-thinking";
      p.textContent = "考えています…";
      document.body.append(p);
      const cs = getComputedStyle(p);
      const out = { n: cs.animationIterationCount, d: cs.animationDuration };
      p.remove();
      return out;
    });
    t.check("減らす設定：考えている字は渡らない", n.n === "1" && parseFloat(n.d) < 0.01, JSON.stringify(n));
    t.check("減らす設定：エラーなし", errors.length === 0, errors.join(" | "));
    await browser.close();
  }
  t.done();
})();
