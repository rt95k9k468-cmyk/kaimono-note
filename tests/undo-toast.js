/* 「戻す」を揃える（docs/roadmap-2.0.md の V18・docs/look.md の「元に戻す」）。
   - 押せるものが付くトーストは次にほかを押すまで残る・上限 30 秒（無いものは 3.6 秒のまま。N13 の X18 (b)）
   - 下がる途中の一枚は押しを受けない（下を押せる。css の .toast.is-out）
   - 裏へ回っているあいだは数えない・押せない知らせで「元に戻す」を上書きしない・押せるもの付きが
     続いたら新しいほう（docs/roadmap-seamless.md の N13）
   - 戻すボタンの言葉は「元に戻す」だけ（js の中に label: "戻す" が無い）
   - 消す言葉は「削除しました」（「消しました」のトーストが無い。docs/look.md「言葉の札」）
   - daily の記録・体重・食事・お酒・衝動・運動を消すと、同じものが同じ場所へ戻る関数が返る
     （二度押しても増えない）
   - daily の記録を画面から（紙の ⋯ の「消す」で、確かめずに）消す → 「消しました」と「元に戻す」→ 押すと戻る
   - 記録はもとどおり（試しに足して消したものだけ）
   - 一言は紙が開いていても閉じていても下（上へ逃がさない。ce0416f で点検7 の「上」をやめた）
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/undo-toast.js */
const fs = require("fs");
const path = require("path");
const { open, checker } = require("./lib");

(async () => {
  const t = checker("undo-toast");

  /* ---- 言葉（ソースを読む） ---- */
  const dir = path.join(__dirname, "..", "js");
  const src = fs.readdirSync(dir).filter((f) => f.endsWith(".js") && f !== "relay-code.js")
    .map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")]);
  const bare = src.filter(([, s]) => /label: "戻す"/.test(s)).map(([f]) => f);
  t.check("戻すボタンの言葉は「元に戻す」", !bare.length, bare.join(","));
  /toast\([^)]*削除しました/.test(s)).map(([f]) => f); => const del = src.filter(([, s]) => /toast\([^)]*(?<!取り)消しました/.test(s)).map(([f]) => f); => /toast\([^)]*削除しました/.test(s)).map(([f]) => f);
  t.check("消したトーストは「削除しました」", !del.length, del.join(","));

  const { browser, page, errors } = await open();

  /* ---- 長さ ---- */
  const life = (withAct) => page.evaluate(async (w) => {
    KN.ui.toast("試し", w ? { action: { label: "元に戻す", onClick() {} } } : {});
    const at = (ms) => new Promise((r) => setTimeout(() => r(!!document.querySelector(".toast:not(.is-out)")), ms));
    return [await at(3300), await at(1400), await at(1800)];   // 3.3 秒・4.7 秒・6.5 秒
  }, withAct);
  const plain = await life(false);
  const act = await life(true);
  t.check("押せるものが無いトーストは 3.6 秒", plain[0] && !plain[1], JSON.stringify(plain));
  t.check("「元に戻す」が付くトーストは 5 秒を過ぎても残る", act.every(Boolean), JSON.stringify(act));
  const tapped = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const live = () => !!document.querySelector(".toast:not(.is-out)");
    document.querySelector(".page-body, main, body").dispatchEvent(new Event("scroll"));
    const scrolled = live();
    document.body.click();
    const out = document.querySelector(".toast.is-out"), r = out && out.getBoundingClientRect();
    const through = !!r && !out.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    await wait(50);
    return { scrolled, gone: !live(), through };
  });
  t.check("「元に戻す」はほかを押すと下がる（送るだけでは下がらない）", tapped.scrolled && tapped.gone, JSON.stringify(tapped));
  t.check("下がる途中の一枚は押しを受けない（下を押せる）", tapped.through, JSON.stringify(tapped));
  const ui = src.find(([f]) => f === "ui.js")[1];
  t.check("押せるもの付きの上限は 30 秒", /TOAST_ACT_MS = 30000/.test(ui));
  await page.waitForTimeout(600);

  /* ---- 時間と割り込みで奪わない（roadmap-seamless の N13） ---- */
  const hidden = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const live = () => document.querySelector(".toast:not(.is-out) .toast-action");
    const setHidden = (v) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => v });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (v ? "hidden" : "visible") });
      document.dispatchEvent(new Event("visibilitychange"));
    };
    let undone = 0;
    KN.ui.toast("消しました", { action: { label: "元に戻す", onClick() { undone++; } } });
    await wait(1000);
    setHidden(true);
    await wait(10000);           // 裏へ回って10秒
    setHidden(false);
    const back = !!live();
    await wait(3000);            // 戻ってから3秒
    const still = !!live();
    if (still) live().click();
    await wait(300);
    return { back, still, undone };
  });
  t.check("裏へ回っているあいだは数えない（戻っても押せる・押すと戻る）",
    hidden.back && hidden.still && hidden.undone === 1, JSON.stringify(hidden));

  const over = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    let undone = 0;
    KN.ui.toast("消しました", { action: { label: "元に戻す", onClick() { undone++; } } });
    await wait(200);
    KN.ui.toast("別の知らせ");
    await wait(200);
    const both = document.querySelectorAll(".toast:not(.is-out)").length;
    const btn = document.querySelector(".toast:not(.is-out) .toast-action");
    if (btn) btn.click();
    await wait(300);
    return { both, has: !!btn, undone };
  });
  t.check("ほかの知らせが来ても「元に戻す」は押せる", over.has && over.both === 2 && over.undone === 1, JSON.stringify(over));

  const swap = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const a = { label: "元に戻す", onClick() {} };
    KN.ui.toast("一つ目", { action: a });
    KN.ui.toast("二つ目", { action: a });
    await wait(100);
    const live = [...document.querySelectorAll(".toast:not(.is-out)")].map((e) => e.textContent.replace(/\s+/g, ""));
    document.querySelectorAll(".toast").forEach((e) => e.click());
    await wait(300);
    return live;
  });
  t.check("押せるもの付きが続いたら新しいほうだけ", swap.length === 1 && /二つ目/.test(swap[0]), JSON.stringify(swap));

  /* ---- 消して戻す（store） ---- */
  const before = await page.evaluate(() => JSON.stringify(KN.store.get()));
  const back = await page.evaluate(() => {
    const S = KN.store;
    const day = KN.util.todayKey();
    const pick = {
      entries: (s) => s.archive.entries, weights: (s) => s.diet.weights, meals: (s) => s.diet.meals,
      drinks: (s) => s.diet.drinks, urges: (s) => s.diet.urges, health: (s) => s.diet.health,
    };
    S.addEntry({ type: "done", day, title: "V18 記録" });
    S.addWeight({ day, time: "07:00", kg: 60 });
    S.addMeal({ day, slot: "lunch", memo: "V18 食事" });
    S.addDrink({ day, time: "20:00", kind: "beer", volumeMl: 350 });
    S.addUrge({ day, time: "15:00", before: 3 });
    S.update((s) => { s.diet.health.push({ id: "v18-h", day, type: "workout", value: 30 }); });
    const rm = { entries: "removeEntry", weights: "removeWeight", meals: "removeMeal",
      drinks: "removeDrink", urges: "removeUrge", health: "removeHealth" };
    const out = {};
    for (const k of Object.keys(rm)) {
      const list = pick[k](S.get());
      if (!list.length) { out[k] = "空"; continue; }
      const at = list.length - 1;
      const was = JSON.stringify(list[at]);
      const id = list[at].id;
      const undo = S[rm[k]](id);
      const goneNow = !pick[k](S.get()).some((x) => x.id === id);
      undo(); undo();
      const now = pick[k](S.get());
      out[k] = goneNow && now.filter((x) => x.id === id).length === 1 && JSON.stringify(now[at]) === was;
      S[rm[k]](id);   // 後片づけ
    }
    return out;
  });
  t.check("消すと戻す関数が返り、同じものが同じ場所へ一つだけ戻る", Object.values(back).every((v) => v === true), JSON.stringify(back));

  /* daily の記録の行を画面から消す口は、積み上げをやめて無くなった（2026年10月12日）。 */

  const after = await page.evaluate(() => JSON.stringify(KN.store.get()));
  const strip = (x) => { const o = JSON.parse(x || "{}"); delete o.savedAt; return o; };
  const a = strip(before), b = strip(after);
  t.check("記録はもとどおり（足して消したものだけ）",
    ["entries"].every((k) => JSON.stringify(a.archive && a.archive[k]) === JSON.stringify(b.archive && b.archive[k]))
    && ["weights", "meals", "drinks", "urges", "health"].every((k) => JSON.stringify(a.diet && a.diet[k]) === JSON.stringify(b.diet && b.diet[k])));
  /* 一言は紙が開いていても下（上へ逃がさない。ce0416f）。閉じたあとも下（帯の上）。 */
  const where = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const pos = () => { const r = document.querySelector("#toast-root .toast:not(.is-out)").getBoundingClientRect(); return Math.round(r.top + r.height / 2); };
    const h = KN.ui.sheet({ title: "試し", body: KN.util.node(KN.util.html`<p>中身</p>`) });
    await wait(500);
    KN.ui.toast("試しの一言");
    const on = pos();
    (h && h.close ? h.close() : document.querySelector(".sheet.is-open .js-close").click());
    await wait(600);
    KN.ui.toast("閉じたあとの一言");
    return { on, off: pos(), H: innerHeight };
  });
  t.check("一言は紙が開いていても閉じていても下", where.on > where.H * 0.6 && where.off > where.H * 0.6, JSON.stringify(where));
  t.check("ページのエラーが無い", !errors.length, errors.join(" | "));
  await browser.close();
  t.done();
})().catch((e) => { console.error(e); process.exit(1); });
