/* やることの紙は、窓の底と左右の端に着く一枚（角は 0）。既にある用事は、その行から広がって出て、その行へ縮んで戻る
   （2026年10月9日・利用者の希望。ui.js の growCard / shrinkCard / cardShift、sheet の card）。
   - 行から開いても、＋なしで開いても（KN.screens.todo.open）、同じ形（is-fab-card）
   - 開きはじめの紙の箱は行の箱（寄せて縮めた transform。clip-path は使わない＝docs/redesign.md 7節）、開ききると紙ぜんぶ
   - 行が紙より上にあっても（紙は中身ぶんの高さで下に浮く）、窓は行から出る（紙ごと寄せる）
   - 閉じると窓は行の箱へ縮み、片づく。行の中に隠したもの（行・丸薬）は残らない
   - 閉じてすぐ別の行を押せる（縮んで帰るあいだ、覆いが指を食べない）
   - 動きを減らす設定では窓を動かさない（カードのまま）
   - 貼った帯（保存）の地は紙の地と同じ（＋のカード・.is-card）。暗い面の頭の点は丸の中の絵と同じ色
   - 足もとの「保存」は、変えるまで「閉じる」。中身が一番上なら、紙のどこを下へ引いても閉じる（指）
   - 手順を足しても消しても、紙と段は跳ばずに寄せる（ui.js の flow）
   - 席1 に線の下の札は無い（構4b の二つめ。構3 の札は外した）
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/task-card.js */
const { open, checker } = require("./lib");

(async () => {
  const t = checker("task-card");
  /* ---- 中身が一番上なら、紙のどこを下へ引いても閉じる（iPhone の紙と同じ。ui.js の freeAt）。本物の指で。
     別の窓なので、下の確かめと同時に流して最後に待つ ---- */
  const finger = (async () => {
    const p = await open({ touch: true }), pg = p.page, cdp = await pg.context().newCDPSession(pg);
    const T = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, radiusX: 12, radiusY: 12, force: 1 }] });
    const pull = async (x, y, d) => { await T("touchStart", x, y); for (let i = 1; i <= 8; i++) { await T("touchMove", x, y + d * i / 8); await pg.waitForTimeout(12); } await T("touchEnd"); await pg.waitForTimeout(800); };
    const id = await pg.evaluate(() => { KN.app.showScreen("todo"); return KN.store.addTodo({ title: "引く用事", due: KN.util.todayKey(), time: "10:00", minutes: 30, memo: "一行\n".repeat(40) }).id; });
    const openT = async () => { await pg.evaluate((i) => KN.screens.todo.open(i), id); await pg.waitForTimeout(900); };
    const n = () => pg.locator(".sheet.is-open").count();
    const at = (sel) => pg.evaluate((s) => { const r = document.querySelector(`.sheet.is-open ${s}`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
    await openT();
    let q = await at(".js-row-time");
    await T("touchStart", q[0], q[1]); await T("touchMove", q[0], q[1] + 4); await T("touchEnd");
    await pg.waitForTimeout(500);
    t.check("押すつもりの指が少しふるえても、押したことになる", await pg.locator(".note-pop.is-open").count() === 1 && await n() === 1);
    await pg.keyboard.press("Escape");
    await pg.waitForTimeout(400);
    await pg.evaluate(() => { document.querySelector(".sheet.is-open .sheet-body").scrollTop = 120; });
    await pull(q[0], 500, 220);
    t.check("送ってある中身を下へ引いても、閉じずに送る", await n() === 1);
    await pg.evaluate(() => { document.querySelector(".sheet.is-open .sheet-body").scrollTop = 0; });
    q = await at(".js-row-time");
    await pull(q[0], q[1], -160);
    t.check("上へ送る指では閉じない", await n() === 1);
    await pg.evaluate(() => { document.querySelector(".sheet.is-open .sheet-body").scrollTop = 0; });
    q = await at(".js-row-time");
    await pull(q[0], q[1], 220);
    t.check("一番上で中身を下へ引くと閉じる", await n() === 0);
    await openT();
    await pg.evaluate(() => { const e = document.querySelector(".sheet.is-open .js-title"); e.value = "引いた用事"; e.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector(".sheet.is-open .sheet-body").scrollTop = 0; });
    await pg.waitForTimeout(900);
    q = await at(".js-row-time");
    await pull(q[0], q[1], 220);
    t.check("書きかけは、引いて閉じても残る", await n() === 0 && await pg.evaluate((i) => KN.store.getTodo(i).title, id) === "引いた用事");
    await openT();
    await pg.evaluate(() => { document.querySelector(".sheet.is-open .js-title").focus(); visualViewport.dispatchEvent(new Event("resize")); });
    await pg.waitForTimeout(400);
    const kb = () => pg.evaluate(() => document.documentElement.classList.contains("kb-open"));
    const was = await kb();
    q = await at(".js-row-time");
    await pull(q[0], q[1], 200);
    const one = [was, await n(), await kb()].join();
    q = await at(".js-row-time");
    await pull(q[0], q[1], 220);
    t.check("打っているあいだの一払いはキーボードを下げるだけ、次の一払いで閉じる", one === "true,1,false" && await n() === 0, one);
    t.check("エラーなし（指）", p.errors.length === 0, p.errors.join("\n"));
    await p.browser.close();
  })();

  const { browser, page, errors } = await open();

  await page.evaluate(() => {
    KN.store.addTodo({ title: "試験の用事", due: KN.util.todayKey(), time: "09:00", minutes: 60 });
    KN.store.addTodo({ title: "間の用事", due: KN.util.todayKey(), time: "11:00", minutes: 30 });
    /* 「これから」を長くして、時間割の行を紙の上端より上まで送れるように。 */
    for (let i = 0; i < 8; i++) KN.store.addTodo({ title: `先のこと${i}`, due: null });
    KN.app.showScreen("todo");
  });
  await page.waitForTimeout(700);

  const rowOf = (title) => page.locator(".screen.is-active .tl-row", { hasText: title }).first();
  const boxOf = (loc) => loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  });
  const isCard = () => page.evaluate(() => {
    const el = document.querySelector(".sheet.is-open"), r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return el.classList.contains("is-fab-card") && Math.abs(r.left) < 1 && Math.abs(innerWidth - r.right) < 1 && Math.abs(innerHeight - r.bottom) < 1
      && parseFloat(cs.borderBottomLeftRadius) === 0 && parseFloat(cs.borderTopLeftRadius) === 0;
  });
  /* 紙の見えている箱（transform のかかったあとの箱）を毎フレーム控える。紙が片づくまで、
     上限 3 秒。コマはページの中に溜めてあとで読む（fab-home と同じ）。clip … 紙を動かす動き（transform）が掛かっているか。 */
  const record = () => page.evaluate(() => {
    const out = window.__rec = [];
    const t0 = performance.now();
    let el = null;
    const tick = () => {
      el = el || document.querySelector(".sheet");
      if (el && el.isConnected) {
        const r = el.getBoundingClientRect();
        const m = el.getAnimations().some((a) => a.effect.getKeyframes().some((k) => k.transform));
        const v = { l: r.left, t: r.top, r: r.right, b: r.bottom };
        out.push({ t: performance.now() - t0, x: (v.l + v.r) / 2, y: (v.t + v.b) / 2, w: v.r - v.l, h: v.b - v.t,
          clip: m, path: getComputedStyle(el).clipPath, ghosts: document.querySelectorAll(".sheet-morph").length });
      }
      if ((!el || el.isConnected) && performance.now() - t0 < 3000) requestAnimationFrame(tick);
      else out.done = true;
    };
    requestAnimationFrame(tick);
  });
  const stopRec = async (ms) => {
    if (ms) await page.waitForTimeout(ms);
    else await page.waitForFunction(() => window.__rec && window.__rec.done, null, { timeout: 5000 });
    return page.evaluate(() => { const r = window.__rec.slice(); window.__rec.done = true; return r; });
  };
  const near = (f, b, tol) => !!f && Math.abs(f.x - b.x) < tol && Math.abs(f.y - b.y) < tol
    && Math.abs(f.h - b.h) < tol && f.w <= b.w + 1 && f.w > b.w - 40;
  const fmt = (f) => f && `${f.x.toFixed(0)},${f.y.toFixed(0)} ${f.w.toFixed(0)}×${f.h.toFixed(0)}`;
  const nothingHidden = () => page.evaluate(() =>
    [...document.querySelectorAll(".screen.is-active .tl-row, .screen.is-active .tl-row *")]
      .every((n) => n.style.visibility === ""));

  async function roundTrip(label, title, block) {
    const row = rowOf(title);
    /* "above"：頭に 今日｜週 が載って紙の上端が下がったので（da9bc12）、行の頭をそこへ揃えただけでは
       紙より上にならない。帯が盆のぶん高くなった（R2）ので、行の高さの一つと四分の一ぶん、さらに送る。 */
    await row.evaluate((el, b) => {
      el.scrollIntoView({ block: b === "above" ? "start" : b });
      if (b === "above") KN.app.scrollerOf(el.closest(".screen")).scrollTop += el.offsetHeight * 1.25;
    }, block);
    await page.waitForTimeout(400);
    const from = await boxOf(row);
    await record();
    /* 頭に隠れた行は、Playwright の click だと見える所まで送り直されるので、じかに押す。 */
    if (block === "above") await row.locator(".tl-open").evaluate((el) => el.click());
    else await row.locator(".tl-open").click();
    const opened = await stopRec(900);
    t.check(`${label}：窓の底と左右の端に着く`, await isCard());
    const rest = await page.evaluate(() => {
      const r = document.querySelector(".sheet.is-open").getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    });
    /* 最初に控えられるのは動き出して一コマ目。--push-e は出だしが速いので、道のりの1割までを
       「出たところ」と見る（pill-morph と同じ）。 */
    const first = opened[0];
    const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.w - b.w, a.h - b.h);
    t.check(`${label}：窓は行の箱から出る`, first && first.clip && d(first, from) < d(from, rest) * 0.1,
      `${fmt(first)} / ${fmt(from)}`);
    const last = opened[opened.length - 1];
    t.check(`${label}：開ききると窓は紙ぜんぶ`, last && !last.clip && Math.abs(last.y - rest.y) < 1, `${fmt(last)} / ${fmt(rest)}`);
    t.check(`${label}：途中は行と紙のあいだ`, opened.some((f) => f.h > from.h + 20 && f.h < rest.h - 20));
    t.check(`${label}：開いたら写しは残らない`, await page.evaluate(() => !document.querySelector(".sheet-morph")));
    t.check(`${label}：動かすのは transform と opacity（clip-path を使わない）`, opened.every((f) => f.path === "none"),
      String(opened.filter((f) => f.path !== "none").length));

    await record();
    await page.keyboard.press("Escape");
    const closed = await stopRec();
    const home = await boxOf(rowOf(title));
    const end = closed.filter((f) => f.clip).pop();
    t.check(`${label}：閉じると窓は行の箱へ縮む`, near(end, home, 6), `${fmt(end)} / ${fmt(home)}`);
    t.check(`${label}：紙は片づく`, await page.evaluate(() => !document.querySelector(".sheet, .sheet-backdrop, .sheet-morph")));
    t.check(`${label}：行の中に隠したものが残らない`, await nothingHidden());
    return { from, rest };
  }

  /* 行が紙の箱の中（ふつう）。 */
  await roundTrip("真ん中の行", "試験の用事", "center");
  /* 行が紙より上：紙ごと寄せて、窓は行から出る。 */
  const top = await roundTrip("上の行", "試験の用事", "above");
  t.check("上の行：行は紙の上端より上にいた", top.from.y < top.rest.y - top.rest.h / 2,
    `${top.from.y} / ${top.rest.y - top.rest.h / 2}`);

  /* 閉じてすぐ別の行を押せる。 */
  {
    const a = rowOf("試験の用事");
    await a.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(400);
    await a.locator(".tl-open").click();
    await page.waitForTimeout(800);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(120);
    const b = await rowOf("間の用事").locator(".tl-open").boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForTimeout(900);
    t.check("閉じてすぐ別の行を押せる", await page.evaluate(() => {
      const el = document.querySelector(".sheet.is-open .js-title, .sheet.is-open input");
      return !!el && el.value === "間の用事";
    }));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(1000);
  }

  /* 行を押さずに開く（通知から・コピーのあと）も、カード。 */
  {
    const id = await rowOf("試験の用事").getAttribute("data-todo-id");
    await page.evaluate((i) => KN.screens.todo.open(i), id);
    await page.waitForTimeout(900);
    t.check("行を押さずに開いても同じ形", await isCard());
    await page.keyboard.press("Escape");
    await page.waitForTimeout(800);
  }

  /* 動きを減らす設定：窓は動かさず、カードのまま。 */
  {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForTimeout(100);
    const row = rowOf("試験の用事");
    await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(300);
    await record();
    await row.locator(".tl-open").click();
    const f = await stopRec(500);
    t.check("動きを減らす設定：窓を動かさない", f.every((x) => !x.clip), String(f.filter((x) => x.clip).length));
    t.check("動きを減らす設定：同じ形", await isCard());
    await page.keyboard.press("Escape");
    await page.waitForTimeout(800);
    await page.emulateMedia({ reducedMotion: "no-preference" });
  }

  /* ---- RM：膨らむ途中で押したボタンは、そのボタンが押される（指の下から逃げない）／影武者は transform だけ ---- */
  {
    await page.evaluate(() => KN.store.addTodo({ title: "絵の用事", due: KN.util.todayKey() }));   // 影武者（丸薬）は、絵のある行＝時刻を決めていない用事から
    await page.waitForTimeout(700);
    await rowOf("絵の用事").locator(".tl-open").click({ noWaitAfter: true });
    await page.waitForTimeout(40);
    const mid = await page.evaluate(() => {
      document.getAnimations().forEach((a) => { const e = a.effect.getComputedTiming().endTime; if (isFinite(e) && e > 0) { a.pause(); a.currentTime = e * 0.3; } });
      const x = document.querySelector(".sheet.is-open .sheet-x, .sheet.is-open [aria-label='閉じる']");
      const g = document.querySelector(".sheet-morph.hero-node");
      const r = x && x.getBoundingClientRect();
      return { x: r && r.left + r.width / 2, y: r && r.top + r.height / 2,
        ghost: g ? document.getAnimations().filter((a) => a.effect.target === g).flatMap((a) => a.effect.getKeyframes().flatMap(Object.keys)) : null };
    });
    t.check("影武者は left・top・width・height を動かさない", mid.ghost && !mid.ghost.some((k) => /^(left|top|width|height|boxShadow)$/.test(k)), String(mid.ghost));
    await page.evaluate(() => document.getAnimations().forEach((a) => a.play()));
    await page.mouse.click(mid.x, mid.y);
    await page.waitForTimeout(900);
    t.check("膨らむ途中で押した × で閉じる", await page.evaluate(() => !document.querySelector(".sheet.is-open")));
  }

  /* ---- 膨らむ途中に触れた指が送りに取られた（pointercancel）ら、押し直しの構えは解く（2026年11月26日の点検）。
     前は次に離した指まで構えが残り、閉じたあとで同じ所を押すと、閉じた紙の × が押され、その押しは食べられた ---- */
  {
    await rowOf("試験の用事").locator(".tl-open").click({ noWaitAfter: true });
    await page.waitForTimeout(40);
    const at = await page.evaluate(() => {
      document.getAnimations().forEach((a) => { const e = a.effect.getComputedTiming().endTime; if (isFinite(e) && e > 0) { a.pause(); a.currentTime = e * 0.3; } });
      const x = document.querySelector(".sheet.is-open .sheet-x, .sheet.is-open [aria-label='閉じる']");
      const r = x.getBoundingClientRect(), p = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      window.__xHit = 0;
      x.addEventListener("click", () => { window.__xHit++; });
      const o = { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, pointerId: 7, pointerType: "touch", isPrimary: true };
      document.getAnimations().forEach((a) => a.play());
      const armed = document.getAnimations().some((a) => a.effect.target && a.effect.target.matches && a.effect.target.matches(".sheet.is-open") && a.playState === "running");
      x.dispatchEvent(new PointerEvent("pointerdown", o));
      x.dispatchEvent(new PointerEvent("pointercancel", o));
      return { ...p, armed };
    });
    await page.waitForTimeout(500);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(900);
    await page.evaluate(() => { window.__clicks = 0; document.addEventListener("click", () => { window.__clicks++; }); });
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(100);
    const hit = await page.evaluate(() => ({ x: window.__xHit, clicks: window.__clicks }));
    t.check("取られた指のあと：閉じた紙の × は押されず、次の押しは届く", at.armed && hit.x === 0 && hit.clicks === 1, JSON.stringify({ ...hit, armed: at.armed }));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
  }

  /* ---- RM：記録の紙の頭の絵は、押した所に絵があればそこから飛び、無ければその場で立つ ---- */
  {
    await page.evaluate(() => { KN.store.addWeight({ day: KN.util.todayKey(), kg: 64 }); KN.app.showScreen("diet"); });
    await page.waitForTimeout(900);
    await page.click("#screen-diet .diet-hero-value", { noWaitAfter: true });
    await page.waitForTimeout(60);
    const pop = await page.evaluate(() => ({ fly: !!document.querySelector(".sheet-morph.hero-node"), pop: !!document.querySelector(".rec-hero.is-pop"), ico: !!document.querySelector(".sheet.is-open .hero-node svg") }));
    t.check("記録の頭：押した所に絵が無い（体重は数だけ）ので、絵はその場で立つ", !pop.fly && pop.pop && pop.ico, JSON.stringify(pop));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
    /* 点検18：からだの記録の紙（歩数ほか）にも頭の絵の台・説明の文なし・本物に見える欄の字なし。 */
    await page.click("#screen-diet .js-cell");
    await page.waitForTimeout(800);
    const bs = await page.evaluate(() => { const sh = document.querySelector(".sheet.is-open");
      return { hero: !!sh.querySelector(".rec-hero"), notes: sh.querySelectorAll(".diet-note").length, ph: [...sh.querySelectorAll(".js-v")].map((i) => i.placeholder).filter((p) => /\d/.test(p)) }; });
    t.check("点検18：からだの記録の紙に頭の絵・説明の文なし・数の欄の字なし", bs.hero && bs.notes === 0 && !bs.ph.length, JSON.stringify(bs));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
  }

  /* ---- 点検13：手順やメモが長い用事の紙でも、打っていなければ「保存」は紙の下に見える。打っているあいだは中身の最後 ---- */
  {
    const foot = await page.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      KN.app.showScreen("todo"); await wait(400);
      const id = KN.store.addTodo({ title: "長い用事", due: KN.util.todayKey(), time: "16:00", minutes: 30,
        memo: Array.from({ length: 14 }, (_, i) => `メモ ${i}`).join("\n"), subs: Array.from({ length: 8 }, (_, i) => ({ title: `手順${i}` })) }).id;
      KN.screens.todo.open(id); await wait(900);
      if (document.activeElement) document.activeElement.blur();
      document.documentElement.classList.remove("kb-open"); await wait(200);
      const f = document.querySelector(".sheet.is-open .sheet-foot");
      const out = { seen: f.getBoundingClientRect().bottom <= innerHeight + 1, pos: getComputedStyle(f).position,
        bg: [getComputedStyle(f).backgroundColor, getComputedStyle(f.closest(".sheet")).backgroundColor] };
      document.documentElement.classList.add("kb-open"); await wait(100);
      out.typing = getComputedStyle(f).position;
      document.documentElement.classList.remove("kb-open");
      return out;
    });
    t.check("点検13：長い用事の紙でも「保存」は下に見える・打っているあいだは貼らない", foot.seen && foot.pos === "sticky" && foot.typing === "static", JSON.stringify(foot));
    /* 打っているあいだ足もとが隠れていれば、頭の右に同じ釦（鍵盤を閉じる一手を省く）。変えていない紙（閉じる）には出さない。
       送って足もとが見えたら引っこむ。押せば足もとを押したのと同じ。 */
    const ok = await page.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms)), root = document.documentElement;
      const sh = [...document.querySelectorAll(".sheet.is-open")].pop(), up = sh.querySelector(".sheet-ok"), body = sh.querySelector(".sheet-body");
      /* 台本では欄に触れていないと .kb-open がすぐ外れるので、見る拍ごとに付け直す。 */
      const seen = async () => { root.classList.add("kb-open"); await wait(90); return up.getClientRects().length ? up.textContent : ""; };
      const out = { rest: up.getClientRects().length ? up.textContent : "" };
      root.classList.add("kb-open"); body.scrollTop = 0; await wait(200);
      out.same = await seen();                                                    // 変えていない（足もとは「閉じる」）
      const t = sh.querySelector(".js-title"); t.value = "長い用事を直す"; t.dispatchEvent(new Event("input", { bubbles: true })); await wait(250);
      out.typing = await seen(); out.h = Math.round(up.getBoundingClientRect().height);
      body.scrollTop = body.scrollHeight; await wait(200);
      out.end = await seen(); body.scrollTop = 0; await wait(200);
      await seen(); up.click(); await wait(500);
      root.classList.remove("kb-open");
      out.saved = KN.store.get().todos.some((x) => x.title === "長い用事を直す");
      return out;
    });
    t.check("打っているあいだ、隠れた「保存」は頭の右に（変えていなければ出さない・足もとが見えたら引っこむ・押せば保存）",
      !ok.rest && !ok.same && ok.typing === "保存" && ok.h >= 44 && !ok.end && ok.saved, JSON.stringify(ok));
    /* 貼った帯の地は紙の地と同じ（四隅の丸いカードは --c-surface。帯だけ --c-sheet の四角が「保存」の後ろに出ていた。2026年12月の精読） */
    t.check("貼った帯の地は紙の地と同じ（＋のカード）", foot.bg[0] === foot.bg[1], JSON.stringify(foot.bg));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
    const cardBg = await page.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const foot = document.createElement("button");
      foot.className = "btn btn-primary btn-block";
      foot.textContent = "保存";
      KN.ui.sheet({ title: "試し", cls: "is-card", content: document.createElement("div"), footer: foot });
      await wait(700);
      const f = document.querySelector(".sheet.is-open .sheet-foot");
      return [getComputedStyle(f).backgroundColor, getComputedStyle(f.closest(".sheet")).backgroundColor];
    });
    t.check("貼った帯の地は紙の地と同じ（背いっぱいのカード .is-card）", cardBg[0] === cardBg[1], JSON.stringify(cardBg));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
    /* 鍵盤の上にはみ出すのが足もとの帯のぶんだけなら、帯は鍵盤のすぐ上に全部見える（白い空きも、切れた帯も残さない）。体重の数は大きい（38px）。 */
    const out = await page.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms)), root = document.documentElement;
      KN.screens.diet.openWeightSheet(null, KN.util.todayKey()); await wait(700);
      const sh = [...document.querySelectorAll(".sheet.is-open")].pop(), f = sh.querySelector(".sheet-foot"), b = sh.querySelector(".sheet-body");
      const big = parseFloat(getComputedStyle(b.querySelector(".field > .input")).fontSize), h = sh.offsetHeight - parseFloat(getComputedStyle(f.querySelector(".btn")).paddingBottom);
      const hold = setInterval(() => { root.classList.add("kb-open"); root.style.setProperty("--vvh", `${h - 34}px`); }, 16);
      await wait(500);
      b.querySelector(".js-memo").focus({ preventScroll: true }); await wait(1100);
      const F = f.getBoundingClientRect(), S = sh.getBoundingClientRect(), typing = { memo: Math.round(F.top - b.querySelector(".js-memo").getBoundingClientRect().bottom), gap: Math.round(S.bottom - F.bottom), h: Math.round(F.height),
        dim: getComputedStyle(f).opacity, up: sh.querySelector(".sheet-ok").getClientRects().length };
      clearInterval(hold); root.classList.remove("kb-open"); root.style.removeProperty("--vvh"); await wait(400);
      return { big, typing, back: f.getBoundingClientRect().height };
    });
    t.check("鍵盤の上に貼った帯の裏に、打っている欄を隠さない", out.typing.memo >= 0, JSON.stringify(out));
    t.check("はみ出すのが足もとの帯のぶんだけなら、鍵盤のすぐ上に全部見える", Math.abs(out.typing.gap) <= 1 && out.typing.h >= 44 && out.typing.dim === "1" && !out.typing.up && out.back >= 44, JSON.stringify(out));
    t.check("体重の紙の数は大きい", out.big >= 32, String(out.big));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
  }

  /* ---- 暗い面の紙の頭：絵の無い用事の印は、字の色の四角い枠（白の直書きにしない。暗い面では明るい枠） ---- */
  {
    await page.emulateMedia({ colorScheme: "dark" });
    const dot = await page.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      KN.app.showScreen("todo"); await wait(400);
      const id = KN.store.addTodo({ title: "ああ", due: KN.util.todayKey(), time: "17:00", minutes: 30 }).id;
      KN.screens.todo.open(id); await wait(900);
      const n = document.querySelector(".sheet.is-open .hero-node"), d = n && n.querySelector(".todo-dot");
      return d ? [getComputedStyle(d).boxShadow, getComputedStyle(n).color] : null;
    });
    t.check("暗い面：頭の印の枠は字と同じ色", dot && dot[0].includes(dot[1]), JSON.stringify(dot));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
    await page.emulateMedia({ colorScheme: "light" });
  }

  /* ---- 毎日の手数（docs/usability.md）：「明日へ」は紙の足もとで二手、時刻の小窓は開いたまま「保存」を押せる ---- */
  {
    await page.evaluate(() => KN.app.showScreen("todo"));
    await page.waitForTimeout(500);
    const dueOf = (title) => page.evaluate((x) => { const v = KN.store.get().todos.find((z) => z.title === x); return [v.due, v.minutes]; }, title);
    const [today, tomorrow] = await page.evaluate(() => [KN.util.todayKey(), KN.util.shiftDay(KN.util.todayKey(), 1)]);
    const openIt = async () => { await rowOf("間の用事").locator(".tl-open").click(); await page.waitForTimeout(800); };
    await openIt();
    const foot = await page.locator(".sheet.is-open .sheet-foot .btn").allTextContents();
    t.check("今日の用事の紙の足もとは「明日へ」と「閉じる」（変えるまで）", foot.map((x) => x.trim()).join() === "明日に変更,閉じる", foot.join());
    /* 変えるまでは「閉じる」（× と同じ・知らせも書きこみも無い）。変えた拍に「保存」、戻せばまた「閉じる」。 */
    const word = () => page.locator(".sheet.is-open .js-save").evaluate((b) => [b.textContent.trim(), b.classList.contains("is-rest")].join());
    await page.locator(".sheet.is-open .js-title").fill("間の用事と");
    await page.waitForTimeout(200);
    const typed = await word();
    await page.locator(".sheet.is-open .js-title").fill("間の用事");
    await page.waitForTimeout(200);
    const back = await word();
    await page.locator(".sheet.is-open .js-row-time").click();
    await page.waitForTimeout(400);
    await page.locator(".note-pop.is-open .chip", { hasText: "15分" }).first().click();
    await page.waitForTimeout(250);
    const picked = await word();
    await page.locator(".note-pop.is-open .chip", { hasText: "30分" }).first().click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    t.check("題を変えた拍・小窓で長さを選んだ拍に「保存」、戻せば「閉じる」", typed === "保存,false" && back === "閉じる,true" && picked === "保存,false", [typed, back, picked].join(" / "));
    if (await page.locator(".sheet.is-open").count() === 0) await openIt();
    await page.evaluate(() => document.querySelectorAll(".toast").forEach((x) => x.remove()));
    const at0 = await page.evaluate(() => JSON.stringify(KN.store.get().todos));
    await page.locator(".sheet.is-open .js-save").click();
    await page.waitForTimeout(700);
    t.check("何も変えずに「閉じる」：知らせも書きこみも無い", await page.evaluate((x) => !document.querySelector(".sheet.is-open") && !document.querySelector(".toast") && JSON.stringify(KN.store.get().todos) === x, at0));
    /* くり返しも、変えていなければ「どこまで直す」を訊かない。 */
    await page.evaluate(() => KN.screens.todo.open(KN.store.addTodo({ title: "毎週のこと", due: KN.util.todayKey(), repeat: "weekly" }).id));
    await page.waitForTimeout(800);
    await page.locator(".sheet.is-open .js-save").click();
    await page.waitForTimeout(700);
    t.check("くり返しを開いて閉じるだけなら、何も訊かない", !(await page.locator(".sheet.is-open").count()));
    await openIt();
    await page.locator(".sheet.is-open .js-hop").click();
    await page.waitForTimeout(900);
    t.check("「明日へ」は一押しで日が移って紙が閉じる", (await dueOf("間の用事"))[0] === tomorrow && !(await page.locator(".sheet.is-open").count()), (await dueOf("間の用事"))[0]);
    await page.locator(".toast button", { hasText: "元に戻す" }).click();
    await page.waitForTimeout(600);
    t.check("「元に戻す」で今日へ帰る", (await dueOf("間の用事"))[0] === today, (await dueOf("間の用事"))[0]);
    await openIt();
    await page.locator(".sheet.is-open .js-row-time").click();
    await page.waitForTimeout(500);
    await page.locator(".note-pop.is-open .chip", { hasText: "45分" }).first().click();
    const save = await page.locator(".sheet.is-open .js-save").boundingBox(), pop = await page.locator(".note-pop.is-open").boundingBox();
    t.check("時刻の小窓は「保存」を隠さない", pop.y + pop.height <= save.y + 1, JSON.stringify([pop, save]));
    await page.mouse.click(save.x + save.width / 2, save.y + 20);
    await page.waitForTimeout(900);
    t.check("小窓を開いたまま「保存」を一押しで、決めた長さで閉じる", (await dueOf("間の用事"))[1] === 45 && !(await page.locator(".sheet.is-open").count()), String(await dueOf("間の用事")));
    const quiet = await page.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {};
      const look = async (id) => { KN.screens.todo.open(id); await wait(700); const x = [...document.querySelectorAll(".sheet.is-open .sheet-foot .btn")].map((b) => b.textContent.trim()).join(); document.querySelector(".sheet.is-open .js-close, .sheet.is-open .sheet-x, .sheet.is-open [aria-label='閉じる']").click(); await wait(700); return x; };
      out.repeat = await look(KN.store.addTodo({ title: "毎日のこと", due: KN.util.todayKey(), repeat: "daily" }).id);
      out.event = await look(KN.store.addTodo({ title: "予定のこと", due: KN.util.todayKey(), time: "20:00", minutes: 30, kind: "event" }).id);
      out.later = await look(KN.store.addTodo({ title: "先のこと", due: null }).id);
      return out;
    });
    t.check("くり返し・予定には置かない。日の無いものは「今日へ」", quiet.repeat === "閉じる" && quiet.event === "閉じる" && quiet.later === "今日に変更,閉じる", JSON.stringify(quiet));
  }

  /* ---- 紙の中で段が増えても減っても、跳ばない（ui.js の flow）：動きの頭では押す前の所に居て、終わりには印が残らない ---- */
  {
    await page.evaluate(() => KN.screens.todo.open(KN.store.addTodo({ title: "段の用事", due: KN.util.todayKey() }).id));
    await page.waitForTimeout(900);
    const tap = (sel) => page.evaluate(async (q) => {
      const s = document.querySelector(".sheet.is-open"), add = s.querySelector(".js-sub-add"), frame = () => new Promise((r) => requestAnimationFrame(r));
      const at = () => [s, add].map((e) => Math.round(e.getBoundingClientRect().top));
      const from = at();
      s.querySelector(q).click();
      await frame(); await frame();
      const an = [s, ...s.querySelectorAll("*")].flatMap((e) => e.getAnimations()).filter((a) => a.constructor === Animation);
      an.forEach((a) => { a.pause(); a.currentTime = 0; });
      const head = at(), line = s.querySelector(".js-sub"), dim = line ? +getComputedStyle(line.closest(".js-subs > *, .d-card > *") || line).opacity : null;
      const foot = Math.abs(s.getBoundingClientRect().bottom - s.querySelector(".sheet-foot").getBoundingClientRect().bottom);
      an.forEach((a) => a.finish());
      await new Promise((r) => setTimeout(r, 120));
      return { n: an.length, from, head, end: at(), dim, foot, left: s.classList.contains("is-flow") };
    }, sel);
    const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 2);
    const more = await tap(".js-sub-add"), less = await tap(".js-sub-del");
    t.check("手順を足すと、紙も段も押す前の所から寄せる（跳ばない）", more.n > 1 && near(more.from, more.head) && !near(more.from, more.end) && !more.left, JSON.stringify(more));
    t.check("手順を消しても、押す前の所から寄せる。帯は紙の下の端のまま", less.n > 1 && near(less.from, less.head) && !near(less.from, less.end) && less.foot <= 2 && !less.left, JSON.stringify(less));
    /* 開いた拍に鍵盤が引っこんで紙ごと動いても、小窓は口に付いて行く（元の高さに取り残された）。 */
    const pops = [];
    for (const up of [0, 70]) {
      pops.push(await page.evaluate(async (d) => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms)), s = document.querySelector(".sheet.is-open");
        s.style.translate = `0 ${-d}px`; await wait(400);
        s.querySelector(".js-row-due").click(); await wait(80);
        s.style.translate = ""; await wait(700);
        return Math.round(document.querySelector(".note-pop.is-open").getBoundingClientRect().top);
      }, up));
      await page.keyboard.press("Escape"); await page.waitForTimeout(400);
    }
    t.check("小窓は、開いた拍に紙が動いても口に付いて行く", Math.abs(pops[0] - pops[1]) <= 1, JSON.stringify(pops));
    /* 打って Enter：打った字はその場に残り（薄れて入り直さない）、次の空の欄が下に現れる。 */
    await page.click(".sheet.is-open .js-sub-add"); await page.waitForTimeout(500);
    await page.keyboard.type("一つめ");
    const y0 = await page.evaluate(() => document.activeElement.getBoundingClientRect().top);
    await page.keyboard.press("Enter");
    const next = await page.evaluate(async (y) => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const L = [...document.querySelectorAll(".sheet.is-open .js-sub")], up = (e) => { let o = 1; for (let n = e; n && !n.matches(".sheet"); n = n.parentElement) o *= +getComputedStyle(n).opacity; return o; };
      return { n: L.length, typed: L[0].value, dim: up(L[0]), off: Math.round(L[0].getBoundingClientRect().top - y), next: up(L[L.length - 1]) };
    }, y0);
    t.check("打って Enter：打った字はその場に残り、次の欄が下に現れる", next.n === 2 && next.typed === "一つめ" && next.dim === 1 && next.off <= 2 && next.next < 1, JSON.stringify(next));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
  }

  /* ---- 構4b の二つめ：席1 の線の下の札は外した（今日の用事は席3 の時間割で済ませる） ---- */
  await page.evaluate(() => KN.app.showScreen("archive"));
  await page.waitForTimeout(500);
  t.check("席1 に線の下の札は無い", await page.evaluate(() => !document.querySelector("#screen-archive .pg-row.is-plan, #screen-archive .pg-now")));

  await finger;
  t.check("エラーなし", errors.length === 0, errors.join("\n"));
  await browser.close();
  t.done();
})();
