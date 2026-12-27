/* 下の帯とキーボード（2026年9月27日）。
   - 帯は塗った面（2026年11月10日、docs/redesign.md 2節）。紙の足もとの主色のボタンが帯の上に来ても、帯の後ろへ
     暗いものが来ても、帯は替わらない（前は後ろの明るさを読んで夜のガラスへ替えていた）。
   - 席の印（.tab-lens。帯の上の線に重ねた太い一本）は席のあとに居る（縁の屈折 .tab-edge・押した光 .tab-hold は無い）。
   - キーボード：fixed の床が画面の底に残る端末（iOS 26 のホーム画面アプリ。
     innerHeight と可視は縮むのに床は動かない）でも、紙の底はキーボードの上端に来る。
     床も一緒に上がる端末・innerHeight が縮まない端末（Android）も前と同じ。
   - 紙は鍵盤に連れて滑る（ui.js の ride）：寸法が一度に変わっても、紙は前の姿から着く所へ送る（跳ばない）。背丈の
     同じ紙は translate だけ・縮む背の高い紙は top と height（毎コマ kn-ride）・下がるときも前の上端から。小さな言い直しと
     「動きを減らす」では送らない。
   - さがす欄：当たりを送り始めたら鍵盤をしまう（純正の「さがす」と同じ）。打つ紙の欄は上へ送っても残る。
   visualViewport は偽物に差し替えて、キーボードの高さを外から決める。 */
const { open, checker, toShop } = require("./lib");

const H = 844;

(async () => {
  const c = checker("tabbar-kb");
  const { browser, page, errors } = await open({
    viewport: { width: 390, height: H },
    before: async (ctx) => {
      await ctx.addInitScript(() => {
        const real = window.visualViewport;
        let fake = null;          // { h, inner }：可視の高さ・innerHeight
        const vv = new Proxy(real, {
          get(t, k) {
            if (fake && k === "height") return fake.h;
            if (fake && k === "offsetTop") return 0;
            const v = Reflect.get(t, k);
            return typeof v === "function" ? v.bind(t) : v;
          },
        });
        Object.defineProperty(window, "visualViewport", { get: () => vv, configurable: true });
        const ih = window.innerHeight;
        Object.defineProperty(window, "innerHeight", {
          get: () => (fake ? fake.inner : ih), configurable: true,
        });
        window.__kb = (f) => { fake = f; real.dispatchEvent(new Event("resize")); };
      });
    },
  });

  const bar = () => page.evaluate(() => document.getElementById("tabbar").classList.contains("is-on-dark"));

  /* ---- 帯：後ろに何が来ても替わらない ---- */
  await toShop(page);
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const { node, html } = KN.util;
    const body = node(html`<div class="stack"><p>試験</p></div>`);
    const foot = node(html`<button class="btn btn-primary btn-block js-save">保存</button>`);
    window.__h = KN.ui.sheet({ title: "試験の紙", content: body, footer: foot });
  });
  await page.waitForTimeout(700);
  const footOverBar = await page.evaluate(() => {
    const r = document.getElementById("tabbar").getBoundingClientRect();
    const els = document.elementsFromPoint(r.left + r.width * .5, r.top + 14);
    return els.some((e) => e.classList.contains("js-save"));
  });
  c.check("紙の「保存」が帯の真上に来ている（試験の前提）", footOverBar);
  c.check("…それでも帯は替わらない", !(await bar()));
  await page.evaluate(() => window.__h.close());
  await page.waitForTimeout(600);

  const darkBehind = await page.evaluate(async () => {
    const el = document.getElementById("tabbar");
    const bg = () => getComputedStyle(el).backgroundColor;
    const was = bg();
    const d = document.createElement("div");
    d.id = "darkprobe";
    d.style.cssText = "position:fixed;left:0;right:0;bottom:0;height:140px;background:#123;z-index:5";
    document.getElementById("app").append(d);
    window.dispatchEvent(new Event("resize"));
    await new Promise((r) => setTimeout(r, 200));
    const out = { on: el.classList.contains("is-on-dark"), same: bg() === was, bg: bg(), api: typeof KN.app.paintGlass };
    d.remove();
    return out;
  });
  c.check("帯の後ろが暗くても、帯は同じ塗った面のまま（見張りは無い）", !darkBehind.on && darkBehind.same && /^rgb\(/.test(darkBehind.bg) && darkBehind.api === "undefined", JSON.stringify(darkBehind));

  /* ---- 帯：印は席のあと ---- */
  const order = await page.evaluate(() => {
    const kids = [...document.getElementById("tabbar").children];
    return { edge: kids.findIndex((k) => k.classList.contains("tab-edge")),
             tab: kids.map((k) => k.classList.contains("tab")).lastIndexOf(true),
             lens: kids.findIndex((k) => k.classList.contains("tab-lens")),
             hold: kids.findIndex((k) => k.classList.contains("tab-hold")) };
  });
  c.check("印（.tab-lens）は席のあと（縁の屈折も、押した光も無い）",
    order.edge < 0 && order.hold < 0 && order.lens > order.tab, JSON.stringify(order));
  const lensFitsSeat = await page.evaluate(() => {
    const l = document.querySelector(".tab-lens").getBoundingClientRect();
    const t = document.querySelector('.tab[data-tab="todo"]').getBoundingClientRect();
    return Math.abs((l.left + l.width / 2) - (t.left + t.width / 2)) < 2;
  });
  c.check("印は、いま居る席（買うものは daily のかご）の真ん中", lensFitsSeat);

  /* ---- キーボード ---- */
  async function sheetWithField() {
    await page.evaluate(() => {
      const { node, html } = KN.util;
      const body = node(html`<div class="stack"><textarea class="js-t" rows="3"></textarea>
        <div style="height:600px"></div></div>`);
      const foot = node(html`<button class="btn btn-primary btn-block">保存</button>`);
      window.__h = KN.ui.sheet({ title: "打つ紙", content: body, footer: foot });
    });
    await page.waitForTimeout(500);
    await page.focus(".sheet .js-t");
  }
  async function measure(f) {
    await page.evaluate((x) => window.__kb(x), f);
    await page.waitForTimeout(700);   // settle は 600ms まで読み直す
    return page.evaluate(() => {
      const s = document.querySelector(".sheet.is-open").getBoundingClientRect();
      const root = document.documentElement;
      return { bottom: Math.round(s.bottom), top: Math.round(s.top),
               kb: root.style.getPropertyValue("--kb"),
               open: root.classList.contains("kb-open"),
               barShown: getComputedStyle(document.getElementById("tabbar")).display !== "none" };
    });
  }
  async function closeSheet() {
    await page.evaluate(() => { document.activeElement && document.activeElement.blur(); window.__h.close(); });
    await page.evaluate(() => window.__kb(null));
    await page.waitForTimeout(800);
  }

  // iOS 26 のホーム画面アプリ：innerHeight も可視も縮む、fixed の床は底のまま。
  await sheetWithField();
  const ios26 = await measure({ h: 470, inner: 470 });
  c.check("iOS 26 型：紙の底がキーボードの上端（470px）に来る", Math.abs(ios26.bottom - 470) <= 1, JSON.stringify(ios26));
  c.check("iOS 26 型：紙の頭が画面の中", ios26.top >= 0, JSON.stringify(ios26));
  c.check("打っているあいだ帯は引っ込む", ios26.open && !ios26.barShown, JSON.stringify(ios26));
  await closeSheet();

  // Android 型：innerHeight は縮まない、可視だけ縮む（前と同じ答え）。
  await sheetWithField();
  const android = await measure({ h: 470, inner: H });
  c.check("Android 型：紙の底がキーボードの上端", Math.abs(android.bottom - 470) <= 1, JSON.stringify(android));
  await closeSheet();

  const after = await page.evaluate(() => ({
    kb: document.documentElement.style.getPropertyValue("--kb"),
    open: document.documentElement.classList.contains("kb-open"),
    barShown: getComputedStyle(document.getElementById("tabbar")).display !== "none",
  }));
  c.check("閉じたら --kb は 0・帯が戻る", after.kb === "0px" && !after.open && after.barShown, JSON.stringify(after));

  /* ---- 帯が退く拍・戻る拍 ----
     欄に入っただけでは残る（紙や鍵盤が覆うより先に消えると、下の一覧が一瞬のぞく）。鍵盤が窓を縮めた拍に退き、
     欄を離れても、窓が戻るまでは出ない（縮んだ窓の底＝画面のまん中に立つ）。 */
  await sheetWithField();
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(1000);
  const bar4 = await page.evaluate(() => {
    const shown = () => { const s = getComputedStyle(document.getElementById("tabbar")); return s.display !== "none" && s.visibility === "visible"; };
    const out = [shown()];
    document.querySelector(".sheet .js-t").focus(); KN.app.remeasure(); out.push(shown());
    window.__kb({ h: 470, inner: 470 }); out.push(shown());
    document.activeElement.blur(); KN.app.remeasure(); out.push(shown());
    window.__kb(null); out.push(shown());
    return out;
  });
  c.check("帯：欄に入った拍は残り、窓が縮んだ拍に退き、窓が戻るまで出ない", bar4.join() === "true,true,false,false,true", bar4.join());
  /* 窓が縮んだまま戻らない端末でも、隠れきりにはしない（欄を離れて1秒で出る）。 */
  await page.evaluate(() => { document.querySelector(".sheet .js-t").focus(); window.__kb({ h: 470, inner: 470 }); document.activeElement.blur(); });
  c.check("帯：窓が戻らないときも、1秒で出る", await page.waitForFunction(() => {
    const s = getComputedStyle(document.getElementById("tabbar"));
    return s.display !== "none" && s.visibility === "visible" && !document.documentElement.classList.contains("kb-up");
  }, null, { timeout: 2500 }).then(() => true, () => false));
  await closeSheet();

  /* ---- 紙は鍵盤に連れて滑る ---- */
  const open2 = async (tall) => {
    await page.evaluate((t) => {
      const { node, html } = KN.util;
      window.__h = KN.ui.sheet({ title: "打つ紙", content: node(html`<div class="stack"><input class="input js-t">${t ? html`<div style="height:600px"></div>` : ""}</div>`) });
      window.__ticks = 0;
      window.__h.el.addEventListener("kn-ride", () => { window.__ticks++; });
    }, tall);
    await page.waitForTimeout(600);
    await page.focus(".sheet .js-t");
    await page.waitForTimeout(80);
  };
  /** 寸法を変えた拍の、直前・直後の箱と、付いた動き。 */
  const kick = (f) => page.evaluate((x) => {
    const el = document.querySelector(".sheet.is-open"), box = () => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; };
    const was = box();
    window.__kb(x);
    const runs = el.getAnimations().filter((a) => !(a instanceof CSSTransition));
    return { was, now: box(), props: runs.flatMap((a) => Object.keys(a.effect.getKeyframes()[0]).filter((k) => !/offset|easing|composite/i.test(k))) };
  }, f);
  const near = (a, b) => Math.abs(a - b) <= 2;
  const rest = () => page.waitForTimeout(500).then(() => page.evaluate(() => { const r = document.querySelector(".sheet.is-open").getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), ticks: window.__ticks }; }));
  for (const tall of [false, true]) {
    const name = tall ? "背の高い紙" : "短い紙";
    await open2(tall);
    const up = await kick({ h: 470, inner: 470 });
    c.check(`${name}：鍵盤が出た拍、紙は前の所に居る（跳ばない）`, near(up.was.top, up.now.top) && near(up.was.bottom, up.now.bottom), JSON.stringify(up));
    c.check(`${name}：送るのは ${tall ? "top と height" : "translate だけ"}・下は紙の色で埋める`,
      (tall ? up.props.includes("top") && up.props.includes("height") : up.props.includes("translate") && !up.props.includes("height")) && up.props.includes("boxShadow"), up.props.join(" "));
    const at = await rest();
    c.check(`${name}：着けば底が鍵盤の上端（470px）`, near(at.bottom, 470) && at.top >= 0, JSON.stringify(at));
    c.check(`${name}：カーソルの行を追う合図は、縮む紙だけ`, tall ? at.ticks > 3 : at.ticks === 0, `${at.ticks}`);
    const small = await kick({ h: 455, inner: 455 });
    c.check(`${name}：小さな言い直し（15px）は送らず、そのまま着く`, small.props.length === 0 && near(small.now.bottom, 455), JSON.stringify(small));
    const down = await kick(null);
    c.check(`${name}：退くときも、前の上端から下がる`, near(down.was.top, down.now.top) && down.props.join() === "translate", JSON.stringify(down));
    const back = await rest();
    c.check(`${name}：退けば底は画面の底`, near(back.bottom, H), JSON.stringify(back));
    if (tall) {
      await page.emulateMedia({ reducedMotion: "reduce" });
      const off = await kick({ h: 470, inner: 470 });
      c.check("動きを減らす設定では送らない", off.props.length === 0 && near(off.now.bottom, 470), JSON.stringify(off));
      await page.emulateMedia({ reducedMotion: "no-preference" });
    }
    await closeSheet();
  }
  /* さがす欄：当たりを送り始めたら、どちら向きでも鍵盤をしまう（純正の「さがす」と同じ）。横・欄の中からは、そのまま。
     打つ紙の欄は、上へ送ってもしまわない（読み返しながら打てる）。 */
  const drag = (from, dx, dy) => page.evaluate(([sel, dx, dy]) => {
    const el = document.querySelector(sel), b = el.getBoundingClientRect(), x = b.left + 60, y = b.top + 10;
    const send = (type, x, y) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true,
      touches: type === "touchend" ? [] : [new Touch({ identifier: 1, target: el, clientX: x, clientY: y })] }));
    send("touchstart", x, y);
    for (let i = 1; i <= 4; i++) send("touchmove", x + dx * i / 4, y + dy * i / 4);
    send("touchend", x, y);
    return /INPUT|TEXTAREA/.test(document.activeElement.tagName);
  }, [from, dx, dy]);
  const seek = async () => {
    await page.evaluate(() => { const i = document.querySelector("#screen-list .js-search"); if (i.closest("[hidden]")) document.querySelector(".js-search-btn").click(); i.focus(); window.__kb({ h: 470, inner: 470 }); });
    await page.waitForTimeout(250);
  };
  await page.evaluate(() => { for (let i = 0; i < 12; i++) KN.store.addItem(KN.store.addProduct({ name: `さがす品${i}` }).id); KN.app.showScreen("list"); });
  await page.waitForTimeout(500);
  const kept = [], put = [];
  for (const [dx, dy] of [[30, 4], [0, 8]]) { await seek(); kept.push(await drag("#screen-list .item-wrap", dx, dy)); }
  await seek(); kept.push(await drag("#screen-list .js-search", 0, 30));
  for (const dy of [-30, 30]) { await seek(); put.push(await drag("#screen-list .item-wrap", 0, dy)); }
  c.check("さがす：当たりを上へ・下へ送り始めたら鍵盤をしまう（横・小さな揺れ・欄の中からは、そのまま）",
    kept.every(Boolean) && !put.some(Boolean), JSON.stringify({ kept, put }));
  await page.evaluate(() => window.__kb(null));
  await page.waitForTimeout(300);
  await open2(true);
  await page.evaluate(() => { document.querySelector(".sheet.is-open :is(input, textarea)").focus(); window.__kb({ h: 470, inner: 470 }); });
  await page.waitForTimeout(500);
  c.check("打つ紙の欄は、中身を上へ送っても鍵盤が残る", await drag(".sheet.is-open .sheet-body", 0, -30));
  await page.evaluate(() => window.__kb(null));
  await closeSheet();

  const log = await page.evaluate(() => KN.errlog.text().split("\n").find((l) => l.startsWith("キーボード |")) || "");
  c.check("困ったときの記録に、キーボードの寸法が届いた時が載る（数だけ）", /^キーボード \| 出 \d+ms \d+/.test(log), log);

  /* 途中で横になって縦へ戻る：iOS は回した拍に欄の焦点を外す。欄と送りを戻し、高さを測り直して、書いている行を帯の上に。 */
  await page.evaluate(() => {
    const { node, html } = KN.util;
    KN.util.fitFields = false;   // CSS で伸びない端末（古い iOS）の道
    document.documentElement.classList.remove("fit-fields");
    const body = node(html`<div class="stack"><textarea class="textarea grow-field js-t" rows="3"></textarea></div>`);
    const ta = body.querySelector(".js-t");
    ta.addEventListener("input", () => KN.ui.fit(ta));
    window.__h = KN.ui.sheet({ title: "試験の紙", content: body, cls: "is-card", clear: true, footer: node(html`<button class="btn btn-primary btn-block">完了</button>`) });
    ta.focus();
  });
  await page.waitForTimeout(700);
  await page.keyboard.type("長めに書いている途中の文章です。".repeat(60));
  await page.waitForTimeout(900);
  const state = () => page.evaluate(() => {
    const ta = document.querySelector(".sheet.is-open .js-t"), b = ta.closest(".sheet-body");
    return { focus: document.activeElement === ta, st: Math.round(b.scrollTop), over: ta.scrollHeight - ta.clientHeight,
      end: Math.round(ta.getBoundingClientRect().bottom), floor: Math.round(b.querySelector(".sheet-foot").getBoundingClientRect().top) };
  });
  const turn = async (width, height) => {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(1200);
  };
  const before = await state();
  await turn(H, 390);
  await page.evaluate(() => document.activeElement.blur());   // 回した拍に遅れて届く blur
  await page.waitForTimeout(200);
  await turn(390, H);
  const turned = await state();
  c.check("回して戻す：焦点が戻り、送りも縦のときの所", turned.focus && Math.abs(turned.st - before.st) <= 4, JSON.stringify({ before, turned }));
  await turn(H, 390);
  await page.keyboard.type("横で足す。".repeat(20));
  await page.waitForTimeout(500);
  await turn(390, H);
  const typed = await state();
  c.check("横で打って戻す：欄の高さを測り直し、書いている行が帯の上", typed.over <= 1 && typed.end <= typed.floor + 40, JSON.stringify(typed));
  await page.evaluate(() => window.__h.close());
  await page.waitForTimeout(500);

  c.check("エラーなし", !errors.length, errors.join("\n"));
  await browser.close();
  c.done();
})();
