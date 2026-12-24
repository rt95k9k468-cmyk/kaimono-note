/* 反応を足す（docs/motion.md の「反応を足す」・2026年10月8日）。
   - 端の跳ね返りは iPhone 本来のもの：どの席・設定の器も overscroll-behavior-y が contain で、中身が短くても
     1px 余る（指の端末だけ。余りが無いと iPhone は跳ね返さない）
   - 指の端末では、札・見出し・行の字を選ばせない（長押しで青い選択と虫めがねが出ない）。選べるのは欄と、読む文章だけ
   - 引くと、空が近づく：いちばん上で引くと（iPhone は scrollTop を負で知らせる。Chromium は跳ね返らないので、
     負の値を返す器のふりで）、帯に --sky-pull と is-sky-pull が付き、空（.head::before）が 1 より大きくなる。
     戻れば、どちらも外れる。下の端で上へ引いたときは付かない
   - 送ると、紙の頭がやわらかく：いちばん上では縁が出ない（最初の行を薄めない）。送ると出る。
     health の紙（is-bare）には置かない
   - 済ませた輪に、波を一つ：burst の中に波（m-success）がある。行ごと渡されても丸の大きさに収まる
   - スイッチのつまみは --spring で収まる・考えている字は光が渡り続ける
   - 動きを減らす設定：考えている字は渡らない */
const { open, checker, toShop } = require("./lib");

const t = checker("reactions");

(async () => {
  {
    const { browser, page, errors } = await open({ touch: true });
    await page.evaluate(() => {
      const S = KN.store;
      for (let i = 0; i < 24; i++) { const p = S.addProduct({ name: `品物${i}` }); S.addItem(p.id); }
    });
    await toShop(page);
    await page.waitForFunction(() => !document.querySelector(".is-m-arrive"), null, { timeout: 5000 });
    const sc = '#screen-list .tl-sheet';
    await page.waitForSelector(sc);

    /* ---- 引くと、空が近づく ---- */
    const over = (top) => page.$eval(sc, (el, v) => {
      if (v == null) delete el.scrollTop; else Object.defineProperty(el, "scrollTop", { configurable: true, get: () => v });
      el.dispatchEvent(new Event("scroll"));
    }, top);
    await over(-90);
    await page.waitForTimeout(80);
    const mid = await page.evaluate(() => {
      const h = document.getElementById("head");
      return { p: parseFloat(h.style.getPropertyValue("--sky-pull")) || 0, on: h.classList.contains("is-sky-pull"),
        scale: getComputedStyle(h, "::before").scale };
    });
    t.check("引いているあいだ、帯に --sky-pull が付く", mid.p > 0.3 && mid.p <= 1, JSON.stringify(mid));
    t.check("引いているあいだ、空を一枚にする（is-sky-pull）", mid.on);
    t.check("空が 1 より大きい", parseFloat(mid.scale) > 1.02 && parseFloat(mid.scale) <= 1.1, String(mid.scale));
    await over(0);
    const after = await page.evaluate(() => {
      const h = document.getElementById("head");
      return { v: h.style.getPropertyValue("--sky-pull"), on: h.classList.contains("is-sky-pull") };
    });
    await over(null);
    t.check("離して戻れば、--sky-pull も is-sky-pull も外れる", after.v === "" && !after.on, JSON.stringify(after));

    /* ---- 送ると、daily の紙の頭に貼りついた札の帯（今日｜週｜月）の下のきわがやわらかく ---- */
    await page.evaluate(() => { for (let i = 0; i < 24; i++) KN.store.addTodo({ title: `用事${i}`, due: KN.util.todayKey() }); KN.app.showScreen("todo"); });
    await page.waitForTimeout(600);
    const edge = () => page.$eval("#screen-todo .wk-faces", (el) => getComputedStyle(el, "::after").opacity), roll = (y) => page.evaluate((v) => { KN.app.scrollerOf(document.getElementById("screen-todo")).scrollTop = v; }, y);
    await roll(0);
    await page.waitForTimeout(120);
    t.check("いちばん上では縁が出ない", parseFloat(await edge()) === 0, await edge());
    await roll(60);
    await page.waitForTimeout(120);
    t.check("送ると縁が出る", parseFloat(await edge()) > 0.9, await edge());
    await page.evaluate(() => KN.app.showScreen("list"));
    await page.waitForTimeout(400);

    /* 下の端で上へ引いても、空は動かない */
    await over(await page.$eval(sc, (el) => el.scrollHeight - el.clientHeight + 90));
    const bottom = await page.evaluate(() => document.getElementById("head").style.getPropertyValue("--sky-pull"));
    await over(null);
    t.check("下の端の跳ね返りでは空は動かない", bottom === "", bottom);

    /* ---- 端の跳ね返りは iPhone 本来のもの ---- */
    const READ = "input, textarea, [contenteditable], pre, code, .arc-log-memo, .arc-log-stamp, .arc-post-text, .arc-post-tail, .arc-read-p, .note-view, .note-read, .ima-text, .ima-tail, .ask-past";
    const ends = [], picks = [];
    for (const id of ["todo", "archive", "social", "diet", "notes", "list", "settings"]) {
      await page.evaluate((i) => KN.app.showScreen(i), id);
      await page.waitForTimeout(60);
      ends.push(await page.evaluate((i) => {
        const el = KN.app.scrollerOf(document.querySelector(".screen.is-active"));
        const kids = [...el.children].filter((k) => getComputedStyle(k).position !== "absolute").map((k) => [k, k.style.display]);
        kids.forEach(([k]) => { k.style.display = "none"; });          // 中身が何も無い日のつもり
        const room = el.scrollHeight - el.clientHeight;
        kids.forEach(([k, d]) => { k.style.display = d; });
        return { id: i, over: getComputedStyle(el).overscrollBehaviorY, room };
      }, id));
      picks.push(...await page.evaluate((read) => {
        const out = [], w = document.createTreeWalker(document.getElementById("app"), NodeFilter.SHOW_TEXT);
        while (w.nextNode()) {
          const el = w.currentNode.parentElement;
          if (w.currentNode.data.trim() && el.getClientRects().length && !el.closest(read) && getComputedStyle(el).userSelect !== "none") out.push(el.className || el.tagName);
        }
        return out;
      }, READ));
    }
    t.check("画面の字は選べない（どの席でも）", picks.length === 0, picks.slice(0, 6).join(" / "));
    const prose = await page.evaluate(() => ["textarea", "input", "div.note-view", "p.arc-read-p", "span.arc-post-text"].map((q) => {
      const [tag, cls] = q.split("."), el = document.createElement(tag);
      if (cls) el.className = cls;
      document.body.append(el);
      const v = getComputedStyle(el).userSelect;
      el.remove();
      return v;
    }));
    t.check("欄と、読む文章は選べる", prose.every((v) => v === "text"), prose.join(" "));
    t.check("どの席・設定の器も、端は iPhone の跳ね返り（contain）", ends.every((e) => e.over === "contain"), JSON.stringify(ends));
    t.check("中身が短くても引ける（1px だけ余る）", ends.every((e) => e.room === 1), JSON.stringify(ends));
    await toShop(page);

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
    await page.waitForTimeout(400);
    const short = await page.evaluate(() => { const el = KN.app.scrollerOf(document.getElementById("screen-todo")); return { fits: el.scrollHeight <= el.clientHeight,
      op: getComputedStyle(document.querySelector("#screen-todo .wk-faces"), "::after").opacity }; });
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
