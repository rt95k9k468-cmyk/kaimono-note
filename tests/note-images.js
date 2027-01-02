/* ノートの段5「画像」（docs/image-design.md の「試験」の13項目）。

   貼る（4000×3000 → 長辺1600・入れ物に一件・本文に参照の一行・読むときに画像）／順序（書き込みを
   落とすと参照が入らない・一言だけ）／同じ画像は一件・ノートの形と noteBook の v は変わらない／
   行を消して前の版に戻すと画像が出る／掃除（印 → 30日進めて開き直すと消える・参照が戻れば印が外れる）／
   掃除をしない日（ノートの入れ物が off・前の版が読めない・ノート0件・doubt）／見つからない画像は枠・
   本文は同じ／容量（estimate が小さいと断る・put が投げても本文は書ける）／画像の入れ物が開かない日は
   道具の絵が無い・ノートは書ける／書き出し（zip に images/<id>.jpg と相対の参照・まとめる md は打ったまま）／
   Dropbox（JSON に画像が入らない・画像は一度だけ・戻すと手元に無い画像を読む・名前とハッシュが違えば
   書かない）／plain・検索・カードの冒頭が参照を出さない・http の画像は画像にならず fetch もしない／
   段5より前のノートは読み込みの前後で同じ・入れ物の版は1のまま／口絵は読めるまで枠だけ（題が跳ばない）／展開の時点で縮める（守5：向き6・小さい写真・使えない端末）／
   social の顔（正方形480・photo:{id}・人と消した人の写真は30日過ぎても残る）／写真の画面（js/pic-zoom.js。本物のタッチで）。

   画像は台本の中で canvas から作る。本物の Dropbox には繋がない（page.route）。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/note-images.js */
const { open, checker, unzText } = require("./lib");

const IMG_DB = "kaimono-note-images";

(async () => {
  const t = checker("note-images");
  const { browser, ctx, page, errors } = await open();

  /* ---- Dropbox のふり（11） ---- */
  const files = new Map();
  const calls = [];
  let outside = 0;
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "POST, OPTIONS" };
  const json = (route, status, obj) =>
    route.fulfill({ status, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify(obj) });
  await page.route(/https:\/\/(api|content)\.dropboxapi\.com\/.*/, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors, body: "" });
    const u = new URL(req.url());
    const h = req.headers();
    if (u.pathname === "/oauth2/token") return json(route, 200, { access_token: "acc", refresh_token: "ref", expires_in: 14400 });
    const arg = h["dropbox-api-arg"] ? JSON.parse(h["dropbox-api-arg"]) : null;
    calls.push({ path: u.pathname, arg });
    if (u.pathname === "/2/files/upload") {
      if (arg.mode === "add" && files.has(arg.path)) return json(route, 409, { error_summary: "path/conflict/file/.." });
      files.set(arg.path, req.postDataBuffer());
      return json(route, 200, { name: arg.path.split("/").pop() });
    }
    if (u.pathname === "/2/files/list_folder") return json(route, 200, { entries: [], has_more: false, cursor: "c" });
    /* 送る役を決める（js/dropbox.js の role）。無ければ本物と同じく not_found——{} を返すと「二台め」と読む。 */
    if (u.pathname === "/2/files/get_metadata") {
      const { path } = JSON.parse(req.postData());
      if (!files.has(path)) return json(route, 409, { error_summary: "path/not_found/.." });
      return json(route, 200, { ".tag": "file", name: path.slice(1) });
    }
    if (u.pathname === "/2/files/download") {
      if (!files.has(arg.path)) return json(route, 409, { error_summary: "path/not_found/.." });
      return route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "application/octet-stream" }, body: files.get(arg.path) });
    }
    return json(route, 200, {});
  });
  /* 打った http の画像を読みに行かないこと（12）。 */
  await page.route("https://example.com/**", (route) => { outside++; route.fulfill({ status: 404, body: "" }); });

  /* ---- 道具 ---- */
  const settled = (id) => page.waitForFunction((i) =>
    document.querySelector(".screen.is-active").dataset.screen === i
    && !document.querySelector(".screen.is-face-front, .screen.is-face-settle"), id, { timeout: 4000 });
  const toNotes = async () => {
    if ((await page.evaluate(() => document.querySelector(".screen.is-active").dataset.screen)) === "notes") return;
    await page.click('.tab[data-tab="notes"]');
    await settled("notes");
  };
  const closeSheet = async () => {
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector(".sheet.is-note"), null, { timeout: 3000 });
  };
  const openNote = async (id) => {
    await toNotes();
    await page.evaluate((i) => KN.screens.notes.open(i), id);
    await page.waitForSelector(".sheet.is-note.is-open .js-view:not([hidden])");
  };
  /* 試験の画像（JPEG）。seed で中身を変える。中身は node へ base64 で。 */
  const picture = (w, h, seed) => page.evaluate(([w2, h2, s]) => {
    const cv = document.createElement("canvas");
    cv.width = w2; cv.height = h2;
    const g = cv.getContext("2d");
    const gr = g.createLinearGradient(0, 0, w2, h2);
    gr.addColorStop(0, `hsl(${s * 47 % 360} 70% 50%)`);
    gr.addColorStop(1, `hsl(${(s * 47 + 120) % 360} 70% 40%)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, w2, h2);
    g.fillStyle = "#fff";
    g.font = `${Math.round(h2 / 6)}px sans-serif`;
    g.fillText(`試験 ${s}`, w2 / 10, h2 / 2);
    return cv.toDataURL("image/jpeg", 0.9).split(",")[1];
  }, [w, h, seed]);
  const asFile = async (w, h, seed) => ({ name: `p${seed}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(await picture(w, h, seed), "base64") });
  /* 書く欄で、その行の終わりにカーソルを置いて画像を選ぶ。 */
  const paste = async (lineEnd, file) => {
    await page.evaluate((at) => {
      const ta = document.querySelector(".sheet.is-note.is-open .js-text");
      ta.focus();
      ta.setSelectionRange(at, at);
    }, lineEnd);
    await page.waitForSelector(".sheet.is-note.is-open .note-tool[data-k=image]:not([hidden])", { timeout: 3000 });
    const [fc] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.click(".sheet.is-note.is-open .note-tool[data-k=image]"),
    ]);
    await fc.setFiles(file);
    await page.waitForFunction(() => {
      const b = document.querySelector(".sheet.is-note.is-open .note-tool[data-k=image]");
      return b && b.getAttribute("aria-disabled") === "false";
    }, null, { timeout: 10000 });
  };
  const field = () => page.$eval(".sheet.is-note.is-open .js-text", (e) => e.value);
  const imgKeys = (pg = page) => pg.evaluate((name) => new Promise((res) => {
    const r = indexedDB.open(name);
    r.onsuccess = () => {
      const d = r.result;
      const q = d.transaction("img").objectStore("img").getAll();
      q.onsuccess = () => { res(q.result.map((x) => ({ id: x.id, w: x.w, h: x.h, n: x.bytes.byteLength, blob: x.bytes instanceof ArrayBuffer }))); d.close(); };
    };
  }), IMG_DB);
  const metaOf = (k, pg = page) => pg.evaluate(([name, key]) => new Promise((res) => {
    const r = indexedDB.open(name);
    r.onsuccess = () => {
      const d = r.result;
      const q = d.transaction("meta").objectStore("meta").get(key);
      q.onsuccess = () => { res(q.result || null); d.close(); };
    };
  }), [IMG_DB, k]);
  const setOrphan = (at) => page.evaluate(([name, a]) => new Promise((res) => {
    const r = indexedDB.open(name);
    r.onsuccess = () => {
      const d = r.result;
      const tx = d.transaction("meta", "readwrite");
      tx.objectStore("meta").put({ k: "orphan", at: a });
      tx.oncomplete = () => { d.close(); res(); };
    };
  }), [IMG_DB, at]);
  const dropImg = (id) => page.evaluate(([name, i]) => new Promise((res) => {
    const r = indexedDB.open(name);
    r.onsuccess = () => {
      const d = r.result;
      const tx = d.transaction("img", "readwrite");
      tx.objectStore("img").delete(i);
      tx.oncomplete = () => { d.close(); res(); };
    };
  }), [IMG_DB, id]);
  const addLoose = (b64) => page.evaluate((b) => {
    const bin = atob(b);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return KN.noteImg.add(new File([u], "x.jpg", { type: "image/jpeg" }));
  }, b64);
  /* 読み直し。ノートを書いた直後に捨てないよう、入れ物を一度読んでから（tests/README.md の罠）。 */
  const reload = async () => {
    await page.evaluate(() => KN.notes.flush());
    await page.evaluate(() => new Promise((res) => {
      const r = indexedDB.open("kaimono-note-notes");
      r.onsuccess = () => { const q = r.result.transaction("notes").objectStore("notes").getAll(); q.onsuccess = () => { r.result.close(); res(); }; };
    }));
    await page.reload();
    await page.waitForFunction(() => window.KN && KN.store && KN.app && KN.noteImg);
    await page.evaluate(() => Promise.all([KN.notes.ready(), KN.noteImg.ready()]));
    await page.waitForTimeout(300);
  };

  await page.evaluate(() => Promise.all([KN.notes.ready(), KN.noteImg.ready()]));
  t.check("画像の入れ物が開く", (await page.evaluate(() => KN.noteImg.state())) === "on");

  /* 段5より前のノート（13）と、試験のノート。 */
  const OLD = "# 古いノート\n- 箇条\n![](http://example.com/a.png)\n![](img:0123456789ABCDEF)\n  ![](img:0123456789abcdef)\n本文";
  const ids = await page.evaluate((old) => {
    const N = KN.notes;
    const a = { ...N.draft(), title: "画像の試験", body: "一行目\n二行目", notebook: "旅" };
    const b = { ...N.draft(), title: "古い", body: old };
    N.put(a); N.put(b);
    return N.flush().then(() => ({ a: a.id, b: b.id }));
  }, OLD);

  /* ---- 1. 貼る ---- */
  await openNote(ids.a);
  await page.click(".sheet.is-note.is-open .js-view [data-line='0']");
  await paste(3, await asFile(4000, 3000, 1));
  const v1 = await field();
  const m1 = /^一行目\n!\[\]\(img:([0-9a-f]{16})\)\n二行目$/.exec(v1);
  const A = m1 ? m1[1] : "";
  t.check("貼ると、カーソルの行の下に参照の一行", !!m1, JSON.stringify(v1));
  const k1 = await imgKeys();
  t.check("入れ物に一件・長辺1600・ArrayBuffer", k1.length === 1 && k1[0].id === A && k1[0].w === 1600 && k1[0].h === 1200 && k1[0].blob,
    JSON.stringify(k1));
  t.check("縮めた中身は 1MB より小さい", k1[0] && k1[0].n < 1e6, k1[0] && k1[0].n);

  /* ---- 1b. 展開の時点で縮める（守5・監-8）。左が赤・右が青の 4000×3000。向き6（右へ90°）は上が赤。 ---- */
  const halves = Buffer.from(await page.evaluate(() => {
    const cv = document.createElement("canvas"); cv.width = 4000; cv.height = 3000;
    const g = cv.getContext("2d"); g.fillStyle = "#f00"; g.fillRect(0, 0, 2000, 3000); g.fillStyle = "#00f"; g.fillRect(2000, 0, 2000, 3000);
    return cv.toDataURL("image/jpeg", 0.9).split(",")[1];
  }), "base64");
  const ifd = Buffer.from([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0, 0, 0]);
  const app1o = Buffer.concat([Buffer.from("Exif\0\0", "binary"), ifd]);
  const turned = Buffer.concat([halves.subarray(0, 2), Buffer.from([0xff, 0xe1, (app1o.length + 2) >> 8, (app1o.length + 2) & 255]), app1o, halves.subarray(2)]);
  const small1 = Buffer.from(await picture(800, 600, 7), "base64");
  const dec = await page.evaluate(async ([flat64, turned64, small64]) => {
    const fileOf = (b64, n) => new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], n, { type: "image/jpeg" });
    const real = window.createImageBitmap;
    const seen = [];
    let mode = "";
    window.createImageBitmap = function (src, o) {
      if (src instanceof Blob) seen.push(o && o.resizeWidth ? `${o.resizeWidth}x${o.resizeHeight}` : "full");
      if (o && o.resizeWidth && mode === "ignore") { const { resizeWidth, resizeHeight, ...rest } = o; return real.call(this, src, rest); }
      if (o && o.resizeWidth && mode === "swap") return real.call(this, src, { ...o, resizeWidth: o.resizeHeight, resizeHeight: o.resizeWidth });
      return real.apply(this, arguments);
    };
    const tops = async (bytes) => {
      const bm = await real(new Blob([bytes], { type: "image/jpeg" }));
      const cv = document.createElement("canvas"); cv.width = bm.width; cv.height = bm.height;
      const g = cv.getContext("2d"); g.drawImage(bm, 0, 0);
      const px = (x, y) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3).map((v) => v > 128 ? 1 : 0).join("");
      return { top: px(bm.width / 2, 2), bottom: px(bm.width / 2, bm.height - 3), left: px(2, bm.height / 2), right: px(bm.width - 3, bm.height / 2) };
    };
    const go = async (m, b64, sides) => {
      mode = m; seen.length = 0;
      const r = await KN.noteImg.shrink(fileOf(b64, "x.jpg"), sides);
      const one = Array.isArray(r) ? r : [r];
      return { seen: seen.join(","), sizes: one.map((x) => `${x.w}x${x.h}`).join(","), look: await tops(one[0].bytes) };
    };
    try {
      return {
        flat: await go("", flat64), turned: await go("", turned64), small: await go("", small64),
        pair: await go("", flat64, [1600, 320]), ignore: await go("ignore", flat64), swap: await go("swap", turned64),
      };
    } finally { window.createImageBitmap = real; }
  }, [halves.toString("base64"), turned.toString("base64"), small1.toString("base64")]);
  t.check("守5：4000×3000 は 1600×1200 で開く（原寸で開かない）", dec.flat.seen === "1600x1200" && dec.flat.sizes === "1600x1200"
    && dec.flat.look.left === "100" && dec.flat.look.right === "001", JSON.stringify(dec.flat));
  t.check("守5：向き6の写真は縦 1200×1600・上が赤", dec.turned.seen === "1200x1600" && dec.turned.sizes === "1200x1600"
    && dec.turned.look.top === "100" && dec.turned.look.bottom === "001", JSON.stringify(dec.turned));
  t.check("守5：小さい写真（800×600）は縮めずに開く", dec.small.seen === "full" && dec.small.sizes === "800x600", JSON.stringify(dec.small));
  t.check("守5：大小二つは大きい方で一度だけ開く", dec.pair.seen === "1600x1200" && dec.pair.sizes === "1600x1200,320x240", JSON.stringify(dec.pair));
  t.check("守5：縮めて開けない端末は原寸のまま同じ結果", dec.ignore.seen === "1600x1200" && dec.ignore.sizes === "1600x1200"
    && dec.ignore.look.left === "100", JSON.stringify(dec.ignore));
  t.check("守5：縦横が入れ替わって返る端末は原寸で開き直す", dec.swap.seen === "1200x1600,full" && dec.swap.sizes === "1200x1600"
    && dec.swap.look.top === "100" && dec.swap.look.bottom === "001", JSON.stringify(dec.swap));
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForFunction(() => {
    const im = document.querySelector(".sheet.is-note.is-open .js-view .nv-img.is-on img");
    return im && im.complete && im.naturalWidth > 0;
  }, null, { timeout: 4000 }).catch(() => {});
  const shown = await page.evaluate(() => {
    const el = document.querySelector(".sheet.is-note.is-open .js-view .nv-img.is-on");
    const im = el && el.querySelector("img");
    const r = el && el.getBoundingClientRect();
    const box = document.querySelector(".sheet.is-note.is-open .js-view").getBoundingClientRect();
    return { w: im ? im.naturalWidth : 0, full: r ? Math.abs(r.width - box.width) < 2 : false, ratio: r ? r.width / r.height : 0 };
  });
  t.check("読むときは幅いっぱいの画像（中身は1600幅）", shown.w === 1600 && shown.full && Math.abs(shown.ratio - 4 / 3) < 0.02, JSON.stringify(shown));
  t.check("本文は参照の一行のまま保存される", (await page.evaluate((i) => KN.notes.get(i).body, ids.a)) === v1);
  /* 画像のあるノートは一枚目が表紙（RI）：最近のカードと一覧の四角。記録には足さない（本文の参照から引く）。 */
  await page.evaluate(() => KN.screens.notes.render());
  const cv = await page.waitForFunction((id) => {
    const els = [...document.querySelectorAll(`#screen-notes .nt-cv[data-pic="${id}"]`)];
    return els.length && els.every((e) => e.classList.contains("is-pic") && /blob:/.test(getComputedStyle(e).backgroundImage)) && els.length;
  }, A, { timeout: 4000 }).then((h) => h.jsonValue()).catch(() => 0);
  t.check("画像のあるノートは一枚目が表紙（読めたら敷く）", cv > 0, String(cv));
  /* 意3 ④：読む紙でも一枚目が題の上の口絵（表紙と同じ出どころ）。 */
  const kuchi = await page.evaluate((id) => {
    const s = document.querySelector(".sheet.is-note.is-open");
    const c = s.querySelector(".js-cover"), r = c.getBoundingClientRect();
    return { id: c.dataset.pic === id, on: c.classList.contains("is-pic") && /blob:/.test(getComputedStyle(c).backgroundImage),
      above: r.height > 100 && r.bottom <= s.querySelector(".js-title").getBoundingClientRect().top };
  }, A);
  t.check("読む紙は一枚目が題の上の口絵", kuchi.id && kuchi.on && kuchi.above, JSON.stringify(kuchi));
  /* 押すと写真の画面で全体（指の手つきは下の「写真の画面」）。 */
  await page.click(".sheet.is-note.is-open .js-view .nv-img.is-on");
  await page.waitForSelector(".sheet.is-pic.is-open .pz.is-on .pz-img", { timeout: 3000 }).catch(() => {});
  t.check("画像を押すと写真の画面", await page.evaluate(() => !!document.querySelector(".sheet.is-pic.is-open .pz.is-on .pz-img")));
  t.check("画像を押しても書く欄へは入らない", await page.$eval(".sheet.is-note.is-open .js-text", (e) => e.hidden));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".sheet.is-pic"), null, { timeout: 3000 }).catch(() => {});

  /* ---- 2・8. 順序と容量：書けなければ参照を入れない・一言・本文は書ける ---- */
  await page.click(".sheet.is-note.is-open .js-view [data-line='2']");
  await page.evaluate((name) => {
    const put = IDBObjectStore.prototype.put;
    window.__realPut = put;
    IDBObjectStore.prototype.put = function (...a) {
      if (this.transaction.db.name === name && this.name === "img") throw new DOMException("試験", "QuotaExceededError");
      return put.apply(this, a);
    };
  }, IMG_DB);
  const before2 = await field();
  await paste(before2.length, await asFile(800, 600, 2));
  const toast2 = await page.evaluate(() => [...document.querySelectorAll(".toast")].map((x) => x.textContent).join("|"));
  t.check("画像の書き込みが落ちると、参照が入らない", (await field()) === before2);
  t.check("落ちたら「画像を保存できませんでした」", toast2.includes("画像を保存できませんでした"), toast2);
  t.check("落ちた画像は入れ物に無い", (await imgKeys()).length === 1);
  await page.keyboard.type("\n打てる");
  await page.evaluate(() => KN.notes.flush());
  const raw2 = await page.evaluate((i) => new Promise((res) => {
    const r = indexedDB.open("kaimono-note-notes");
    r.onsuccess = () => { const q = r.result.transaction("notes").objectStore("notes").get(i); q.onsuccess = () => { res(q.result); r.result.close(); }; };
  }), ids.a);
  t.check("画像の put が投げても、本文は入れ物に書ける", raw2 && raw2.body.endsWith("打てる"), raw2 && raw2.body);
  await page.evaluate(() => { IDBObjectStore.prototype.put = window.__realPut; });
  /* estimate が残りを小さく言う → 書く前に断る。 */
  await page.evaluate(() => {
    window.__est = navigator.storage.estimate;
    navigator.storage.estimate = () => Promise.resolve({ quota: 50e6, usage: 49e6 });
  });
  const before8 = await field();
  await paste(before8.length, await asFile(800, 600, 8));
  t.check("枠が残り少ないと断る（参照なし・入れ物は一件のまま）", (await field()) === before8 && (await imgKeys()).length === 1);
  await page.evaluate(() => { navigator.storage.estimate = window.__est; });

  /* ---- 3. 同じ画像を二度 → 一件・ノートの形と noteBook の v は同じ ---- */
  const before3 = await field();
  await paste(before3.length, await asFile(4000, 3000, 1));
  const v3 = await field();
  t.check("同じ画像を二度貼ると、参照は二つ・入れ物は一件",
    (v3.match(new RegExp(`!\\[\\]\\(img:${A}\\)`, "g")) || []).length === 2 && (await imgKeys()).length === 1, v3);
  await closeSheet();
  await page.evaluate(() => KN.notes.flush());
  const shape = await page.evaluate((i) => new Promise((res) => {
    const r = indexedDB.open("kaimono-note-notes");
    r.onsuccess = () => {
      const d = r.result;
      const q = d.transaction("notes").objectStore("notes").get(i);
      q.onsuccess = () => { res({ keys: Object.keys(q.result).sort().join(","), v: d.version, stores: [...d.objectStoreNames].join(","), bookV: KN.notes.forExport().noteBook.v }); d.close(); };
    };
  }), ids.a);
  t.check("ノートの形・入れ物の版・noteBook の v は変わらない",
    shape.keys === "body,createdAt,deletedAt,fav,id,notebook,tags,title,updatedAt" && shape.v === 1 && shape.stores === "meta,notes" && shape.bookV === 1,
    JSON.stringify(shape));

  /* ---- 4. 行を消す → 前の版に戻す → 画像が出る ---- */
  await page.evaluate((i) => {
    const N = KN.notes;
    N.begin(i);
    N.edit(i, { body: "一行目\n二行目" });
    return N.flush();
  }, ids.a);
  const swept4 = await page.evaluate(() => KN.noteImg.sweep());
  const orphan4 = await metaOf("orphan");
  t.check("本文から消しても、前の版が参照を持つあいだは印が付かない", swept4 && swept4.gone === 0 && !(orphan4 && orphan4.at && A in orphan4.at),
    JSON.stringify(orphan4));
  const back = await page.evaluate((i) => KN.notes.versions(i).then((vs) => {
    const v = vs.find((x) => x.body.includes("![](img:"));
    return v ? KN.notes.revert(i, v) : false;
  }), ids.a);
  await openNote(ids.a);
  await page.waitForSelector(".sheet.is-note.is-open .js-view .nv-img.is-on img", { timeout: 4000 }).catch(() => {});
  t.check("前の版に戻すと画像が出る", back && (await page.$$(".sheet.is-note.is-open .js-view .nv-img.is-on")).length === 2);
  await closeSheet();

  /* ---- 5. 掃除 ---- */
  const O = await addLoose(await picture(600, 400, 5));
  const P = await addLoose(await picture(600, 400, 6));
  await page.evaluate(() => KN.noteImg.sweep());
  const o5 = await metaOf("orphan");
  t.check("参照の無い画像に印", o5 && O in o5.at && P in o5.at && !(A in o5.at), JSON.stringify(o5));
  await page.evaluate(([i, p]) => { KN.notes.edit(i, { body: `${KN.notes.get(i).body}\n![](img:${p})` }); return KN.notes.flush(); }, [ids.a, P]);
  await page.evaluate(() => KN.noteImg.sweep());
  const o5b = await metaOf("orphan");
  t.check("参照が戻れば印が外れる", o5b && O in o5b.at && !(P in o5b.at), JSON.stringify(o5b));
  t.check("印を付けただけでは消えない", (await imgKeys()).some((x) => x.id === O));
  await page.clock.install({ time: Date.now() + 31 * 864e5 });
  await reload();
  await page.waitForFunction(() => KN.noteImg.swept(), null, { timeout: 15000 }).catch(() => {});
  const r5 = await page.evaluate(() => (KN.noteImg.swept() ? KN.noteImg.swept() : null));
  const k5 = (await imgKeys()).map((x) => x.id);
  t.check("30日たって開き直すと、参照の無い画像は消える（参照のあるものは残る）",
    r5 && r5.gone === 1 && !k5.includes(O) && k5.includes(P) && k5.includes(A), JSON.stringify([r5, k5]));

  /* ---- 6. 掃除をしない日 ---- */
  const Q = await addLoose(await picture(600, 400, 7));
  await setOrphan({ [Q]: 1 });
  const skipWhen = async (label, stub, undo) => {
    await page.evaluate(stub);
    const r = await page.evaluate(() => KN.noteImg.sweep());
    await page.evaluate(undo);
    t.check(`掃除をしない日：${label}`, r === "skip" && (await imgKeys()).some((x) => x.id === Q), JSON.stringify(r));
  };
  await skipWhen("ノートの入れ物が on でない",
    () => { window.__st = KN.notes.state; KN.notes.state = () => "off"; }, () => { KN.notes.state = window.__st; });
  await skipWhen("前の版を読めない",
    () => { window.__vb = KN.notes.versionBodies; KN.notes.versionBodies = () => Promise.reject(new Error("x")); },
    () => { KN.notes.versionBodies = window.__vb; });
  await skipWhen("ノートが0件",
    () => { window.__l = [KN.notes.list, KN.notes.trash]; KN.notes.list = () => []; KN.notes.trash = () => []; },
    () => { [KN.notes.list, KN.notes.trash] = window.__l; });
  await skipWhen("doubt がノートの減りを言っている",
    () => { window.__d = KN.backup.doubt; KN.backup.doubt = () => ({ record: null, notes: { at: "", total: 9 } }); },
    () => { KN.backup.doubt = window.__d; });
  const r6 = await page.evaluate(() => KN.noteImg.sweep());
  t.check("ふだんの日なら同じ画像は消える（止めていたのは条件）", r6 && r6.gone === 1 && !(await imgKeys()).some((x) => x.id === Q));

  /* 口絵は読めるまで枠だけ取る：一覧を通らず開くと（リンク・さがす・起動のすぐ後）絵の読み出しが遅れ、出た拍に題と本文が約190px 跳んだ。
     読み出しを止めて開き、放して比べる（箱は offset で。開く動きの縮尺に左右されない）。 */
  await page.click('.tab[data-tab="todo"]');
  await settled("todo");
  await reload();
  await page.evaluate(() => { const I = KN.noteImg, look = I.look; window.__hold = new Promise((r) => { window.__go = r; }); I.look = (id) => window.__hold.then(() => look(id)); });
  await page.evaluate((i) => KN.screens.notes.open(i), ids.a);
  await page.waitForSelector(".sheet.is-note.is-open .js-view:not([hidden])");
  const coverAt = () => page.evaluate(() => {
    const s = document.querySelector(".sheet.is-note.is-open"), c = s.querySelector(".js-cover");
    return { h: c.offsetHeight, wait: c.classList.contains("is-wait"), pic: c.classList.contains("is-pic"), ti: s.querySelector(".js-title").offsetTop };
  });
  const held = await coverAt();
  await page.evaluate(() => window.__go());
  await page.waitForSelector(".sheet.is-note.is-open .js-cover.is-pic", { timeout: 4000 }).catch(() => {});
  const got = await coverAt();
  t.check("口絵は読めるまで枠だけ取り、読めても題は動かない", held.wait && held.h > 100 && got.pic && !got.wait && got.h === held.h && got.ti === held.ti,
    JSON.stringify({ held, got }));
  await closeSheet();

  /* ---- 7. 見つからない ---- */
  const body7 = await page.evaluate((i) => KN.notes.get(i).body, ids.a);
  await dropImg(P);
  await reload();
  await openNote(ids.a);
  await page.waitForSelector(".sheet.is-note.is-open .js-view .nv-img.is-gone svg", { timeout: 4000 }).catch(() => {});
  t.check("口絵は枠のまま残らない（読めたら敷く・読めなければ畳む）", await page.evaluate(() => !document.querySelector(".sheet.is-note.is-open .js-cover.is-wait")));
  const gone7 = await page.evaluate(() => {
    const g = document.querySelector(".sheet.is-note.is-open .js-view .nv-img.is-gone");
    return g ? { text: g.textContent.trim(), svg: !!g.querySelector("svg") } : null;
  });
  t.check("見つからない画像は枠に絵だけ（字は出さない）", gone7 && gone7.svg && !gone7.text, JSON.stringify(gone7));
  t.check("見つからなくても本文の文字は同じ", (await page.evaluate((i) => KN.notes.get(i).body, ids.a)) === body7);
  await closeSheet();

  /* ---- 10. 書き出し ---- */
  const zipped = await page.evaluate(async (old) => {
    const N = KN.notes;
    const root = { ...N.draft(), title: "根のノート", body: `前\n![](img:${N.list().map((n) => KN.noteImg.idsIn(n.body)).flat()[0]})\n後` };
    N.put(root);
    const list = N.list().filter((n) => n.title !== "古い");
    const pics = await KN.noteImg.readMany(list.flatMap((n) => KN.noteImg.idsIn(n.body)));
    const blob = KN.notesExport.zipNotes(list, pics);
    const u = new Uint8Array(await blob.arrayBuffer());
    const dv = new DataView(u.buffer);
    const out = {};
    let p = 0;
    while (dv.getUint32(p, true) === 0x04034b50) {
      const size = dv.getUint32(p + 18, true);
      const nl = dv.getUint16(p + 26, true);
      const name = new TextDecoder().decode(u.subarray(p + 30, p + 30 + nl));
      const data = u.subarray(p + 30 + nl, p + 30 + nl + size);
      out[name] = name.endsWith(".md") ? new TextDecoder().decode(data) : data.length;
      p += 30 + nl + size;
    }
    const one = KN.notesExport.oneFile(list);
    N.drop(root.id);
    return { out, one };
  }, OLD);
  const zn = Object.keys(zipped.out);
  t.check("zip に images/<id>.jpg", typeof zipped.out[`images/${A}.jpg`] === "number" && zipped.out[`images/${A}.jpg`] > 1000, zn.join(" "));
  t.check("ノートブックのフォルダの md は ../images/ へ", (zipped.out["旅/画像の試験.md"] || "").includes(`![](../images/${A}.jpg)`)
    && !(zipped.out["旅/画像の試験.md"] || "").includes(`img:${A}`), zipped.out["旅/画像の試験.md"]);
  t.check("根の md は images/ へ", (zipped.out["根のノート.md"] || "").includes(`![](images/${A}.jpg)`), zipped.out["根のノート.md"]);
  t.check("手元に無い画像の行は打ったまま・zip にも入れない",
    (zipped.out["旅/画像の試験.md"] || "").includes(`![](img:${P})`) && !zn.includes(`images/${P}.jpg`));
  t.check("1つにまとめる md は参照の行のまま", zipped.one.includes(`![](img:${A})`) && !zipped.one.includes("images/"));

  /* ---- 10b. 印刷・PDF（複数のノートを一枚に。画像は描けてから print） ---- */
  const pr = await page.evaluate(async () => {
    window.__printed = 0;
    window.__print0 = window.print;
    window.print = () => { window.__printed++; };
    const extra = { ...KN.notes.draft(), title: "字だけのノート", body: "一行目\n- 二行目" };
    KN.notes.put(extra);
    window.__extra = extra.id;
    const list = KN.notes.list().filter((n) => n.title !== "古い");
    const pics = await KN.noteImg.readMany(list.flatMap((n) => KN.noteImg.idsIn(n.body)));
    KN.notesExport.printNotes(list, pics);
    const t0 = Date.now();
    while (!window.__printed && Date.now() - t0 < 6000) await new Promise((r) => setTimeout(r, 50));
    const el = document.getElementById("notes-print");
    const ims = [...el.querySelectorAll("img")];
    return {
      printed: window.__printed,
      notes: el.querySelectorAll(".np-note").length,
      count: list.length,
      drawn: ims.length > 0 && ims.every((i) => i.complete && i.naturalWidth > 0),
      gone: el.querySelectorAll(".nv-img.is-gone").length,
      screenHidden: getComputedStyle(el).display === "none",
      marked: document.documentElement.classList.contains("is-printing-notes"),
    };
  });
  t.check("印刷：print は一度・ノートは全部が一枚に", pr.printed === 1 && pr.notes === pr.count && pr.count > 1, JSON.stringify(pr));
  t.check("印刷：画像は描けてから", pr.drawn, JSON.stringify(pr));
  t.check("印刷：手元に無い画像は枠", pr.gone >= 1, JSON.stringify(pr));
  t.check("印刷：画面には出ない", pr.screenHidden && pr.marked);
  await page.emulateMedia({ media: "print" });
  const pm = await page.evaluate(() => ({
    book: getComputedStyle(document.getElementById("notes-print")).display,
    app: [...document.body.children].filter((c) => c.id !== "notes-print" && getComputedStyle(c).display !== "none").length,
  }));
  t.check("印刷のあいだは一枚だけ", pm.book === "block" && pm.app === 0, JSON.stringify(pm));
  await page.emulateMedia({ media: "screen" });
  const cleaned = await page.evaluate(() => {
    window.dispatchEvent(new Event("afterprint"));
    window.print = window.__print0;
    KN.notes.drop(window.__extra);
    return !document.getElementById("notes-print") && !document.documentElement.classList.contains("is-printing-notes");
  });
  t.check("印刷が済めば一枚は消える", cleaned);

  /* ---- 11. Dropbox ---- */
  await page.evaluate(() => KN.dropbox.setAppKey("testkey"));
  await page.waitForFunction(() => !!KN.dropbox.authUrl());
  await page.evaluate(() => KN.store.addTodo({ title: "画像の試験のやること" }));
  const r11 = await page.evaluate(() => KN.dropbox.finish("code"));
  const ups = () => calls.filter((c) => c.path === "/2/files/upload");
  const imgUps = () => ups().filter((c) => c.arg.path.startsWith("/images/"));
  const latestText = unzText(files.get("/kurashi-latest.json")) || "{}";   // 控えは gzip で届く（保1 ⑤）
  const latest = JSON.parse(latestText);
  const notesIn = (latest.noteBook && latest.noteBook.notes) || [];
  t.check("Dropbox：JSON はノートの本文に参照の文字だけ（画像の中身は入らない）",
    r11 === "sent" && notesIn.some((n) => n.body.includes(`![](img:${A})`)) && latestText.length < 60000,
    `${r11} ${latestText.length}`);
  const sent = await page.evaluate(() => KN.noteImg.unsent());
  const localA = await page.evaluate((i) => KN.noteImg.get(i).then((r) => r.bytes.byteLength), A);
  t.check("画像は images/<id>.jpg に add で一枚ずつ・中身はそのまま",
    imgUps().length === 1 && imgUps()[0].arg.path === `/images/${A}.jpg` && imgUps()[0].arg.mode === "add"
      && files.get(`/images/${A}.jpg`).length === localA && sent.length === 0, JSON.stringify(imgUps().map((c) => c.arg)));
  await page.evaluate(() => KN.store.addTodo({ title: "もう一つ" }));
  const r11b = await page.evaluate(() => KN.dropbox.sync());
  t.check("二回目は画像を送らない", r11b === "sent" && imgUps().length === 1, `${r11b} ${imgUps().length}`);
  /* 戻す：手元から消した画像を読み直す。名前とハッシュが違うものは書かない。 */
  const fake = "fedcba9876543210";
  files.set(`/images/${fake}.jpg`, files.get(`/images/${A}.jpg`));
  await page.evaluate(([i, f]) => { KN.notes.edit(i, { body: `${KN.notes.get(i).body}\n![](img:${f})` }); return KN.notes.flush(); }, [ids.a, fake]);
  await dropImg(A);
  const pulled = await page.evaluate(() => KN.noteImg.pullMissing());
  const k11 = (await imgKeys()).map((x) => x.id);
  t.check("Dropbox の控えから戻すと、手元に無い画像を読む", pulled === 1 && k11.includes(A), `${pulled} ${k11.join(",")}`);
  t.check("名前とハッシュが違う画像は書かない", !k11.includes(fake));
  const dl = calls.filter((c) => c.path === "/2/files/download").map((c) => c.arg.path);
  /* P は 7 で手元から消してあり、Dropbox にも無い（読みに行って無いと言われる）。 */
  t.check("読むのは手元に無いものだけ", dl.length === 3 && dl.includes(`/images/${A}.jpg`) && dl.includes(`/images/${fake}.jpg`)
    && dl.includes(`/images/${P}.jpg`), dl.join(" "));
  t.check("images/ でない名前は読まない（形の門）", (await page.evaluate(() => KN.dropbox.download("/images/../x.jpg").then(() => "ok", (e) => e.message))) !== "ok");

  /* ---- 12. plain・検索・カードの冒頭 ---- */
  const u12 = await page.evaluate((a) => {
    const F = KN.noteFormat;
    const N = KN.notes;
    const n = { ...N.draft(), body: `![](img:${a})\n本文の頭` };
    N.put(n);
    const res = {
      plain: F.plain(`![](img:${a})`),
      head: N.headOf(n),
      http: F.parse("![](http://example.com/a.png)").kind,
      search: KN.searchAll.find(`img:${a}`).groups.filter((g) => g.id === "notes").length,
      search2: KN.searchAll.find(a.slice(0, 8)).groups.filter((g) => g.id === "notes").length,
    };
    N.drop(n.id);
    return res;
  }, A);
  t.check("plain は画像の行を空にする・題の代わりは次の行", u12.plain === "" && u12.head === "本文の頭", JSON.stringify(u12));
  t.check("ぜんぶをさがすが参照の字を拾わない", u12.search === 0 && u12.search2 === 0, JSON.stringify(u12));
  t.check("http の画像は画像の行にならない", u12.http === "para");
  await toNotes();
  /* 「古い」は参照でない形の「img」を素の文字で持つ（効いた印）。「画像の試験」は参照の行だけ。 */
  await page.click(".js-search-btn");
  await page.fill("#screen-notes .js-search", "img");
  await page.waitForSelector("#screen-notes .sa-in", { timeout: 3000 }).catch(() => {});
  const cards = await page.$$eval('#screen-notes .sa-in [data-place="notes"] .sa-title', (x) => x.map((e) => e.textContent.trim()));
  t.check("ノートの検索が参照の字を拾わない", cards.length === 1 && cards[0] === await page.evaluate((id) => KN.notes.headOf(KN.notes.get(id)), ids.b), cards.join(" "));
  await page.fill("#screen-notes .js-search", "");
  /* カードは「すべてのノート」に（③）。探すのをやめるとホームへ戻る。 */
  await page.waitForSelector("#screen-notes .notes-books .js-all", { timeout: 3000 });
  await page.click("#screen-notes .notes-books .js-all");
  await page.waitForSelector(`#screen-notes .note-row[data-id="${ids.a}"]`, { timeout: 3000 }).catch(() => {});
  const cardA = await page.$eval(`#screen-notes .note-row[data-id="${ids.a}"]`, (r) => r.textContent).catch(() => "");
  t.check("カードの冒頭に参照の字が出ない", cardA.includes("一行目") && !cardA.includes("img:"), cardA);

  /* ---- 13. 古い形 ---- */
  await openNote(ids.b);
  const view13 = await page.evaluate(() => ({
    imgs: document.querySelectorAll(".sheet.is-note.is-open .js-view .nv-img, .sheet.is-note.is-open .js-view img").length,
  }));
  await closeSheet();
  await reload();
  const after13 = await page.evaluate((i) => KN.notes.get(i).body, ids.b);
  t.check("ほかの形の画像（http・大文字・字下げ）は画像にならない", view13.imgs === 0, JSON.stringify(view13));
  t.check("段5より前のノートは読み込みの前後で同じ文字列", after13 === OLD, JSON.stringify(after13));
  t.check("打った http の画像を読みに行かない", outside === 0, outside);
  const vers = await page.evaluate(() => Promise.all(["kaimono-note-notes", "kaimono-note-images"].map((n) => new Promise((res) => {
    const r = indexedDB.open(n);
    r.onsuccess = () => { res(r.result.version); r.result.close(); };
  }))));
  t.check("入れ物の版は1のまま", vers[0] === 1 && vers[1] === 1, vers.join(","));
  t.check("頁のエラーなし", errors.length === 0, errors.join(" / "));
  await browser.close();

  /* ---- 9. 画像の入れ物が開かない日 ---- */
  const o9 = await open({
    before: (c) => c.addInitScript(() => {
      const real = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, ...a) {
        if (name === "kaimono-note-images") throw new DOMException("試験", "UnknownError");
        return real.call(this, name, ...a);
      };
    }),
  });
  const p9 = o9.page;
  await p9.evaluate(() => Promise.all([KN.notes.ready(), KN.noteImg.ready()]));
  const id9 = await p9.evaluate(() => {
    const n = { ...KN.notes.draft(), title: "開かない日", body: "はじめ\n![](img:0123456789abcdef)" };
    KN.notes.put(n);
    return KN.notes.flush().then(() => n.id);
  });
  await p9.evaluate(() => KN.app.showScreen("archive"));
  await p9.waitForTimeout(500);
  await p9.evaluate((i) => KN.screens.notes.open(i), id9);
  await p9.waitForSelector(".sheet.is-note.is-open .js-view .nv-img.is-gone svg", { timeout: 4000 }).catch(() => {});
  t.check("入れ物が開かない日：state は off・参照の行は枠", (await p9.evaluate(() => KN.noteImg.state())) === "off"
    && (await p9.$$(".sheet.is-note.is-open .js-view .nv-img.is-gone")).length === 1);
  await p9.click(".sheet.is-note.is-open .js-view [data-line='0']");
  await p9.waitForSelector(".sheet.is-note.is-open .note-tools", { state: "visible" });
  t.check("入れ物が開かない日：道具の帯に画像の絵が無い",
    await p9.$eval(".sheet.is-note.is-open .note-tool[data-k=image]", (b) => b.hidden && getComputedStyle(b).display === "none"));
  await p9.keyboard.type("書ける");
  await p9.evaluate(() => KN.notes.flush());
  t.check("入れ物が開かない日：ノートは書ける", (await p9.evaluate((i) => KN.notes.get(i).body, id9)).startsWith("はじめ書ける"));
  t.check("頁のエラーなし（開かない日）", o9.errors.length === 0, o9.errors.join(" / "));
  await o9.browser.close();

  /* ---- 10. daily の今日の一枚（F6 の D2・docs/daily.md「F6 の働き」） ----
     同じ入れ物に大きい一枚（1600）と小さい写し（320）・EXIF は残らない・日の行は参照 {id, s} だけ・額の背は先に取る・
     月ぜんぶは小さい写しだけ読む・鍵で出ない・掃除は日の参照を数える・替えた古い絵に印・外す・起動では読まない。 */
  /* 一枚を付けるのは昨日の頁（席1 の今日は扉だけ・構4b）。月ぜんぶに昨日が入るよう、時計は月の半ば。 */
  const o10 = await open({ before: async (c, pg) => { await pg.clock.setFixedTime(new Date(2026, 10, 16, 12, 0)); await c.addInitScript(() => {
    window.__imgReads = [];
    const real = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (k) { if (this.name === "img") window.__imgReads.push(k); return real.call(this, k); };
  }); } });
  const p10 = o10.page;
  await p10.evaluate(() => Promise.all([KN.notes.ready(), KN.noteImg.ready()]));
  await p10.evaluate(() => { const n = { ...KN.notes.draft(), title: "掃除の相手", body: "画像なし" }; KN.notes.put(n); return KN.notes.flush(); });
  await p10.evaluate(() => KN.app.showScreen("archive"));
  await p10.waitForTimeout(400);
  const jpeg = async (seed) => {
    const buf = Buffer.from(await p10.evaluate((s) => { const cv = document.createElement("canvas"); cv.width = 4000; cv.height = 3000;
      const g = cv.getContext("2d"); g.fillStyle = `hsl(${s * 60} 60% 50%)`; g.fillRect(0, 0, 4000, 3000);
      return cv.toDataURL("image/jpeg", 0.9).split(",")[1]; }, seed), "base64");
    /* 撮った場所の代わりの EXIF（APP1）を SOI の直後に。 */
    const body = Buffer.concat([Buffer.from("Exif\0\0MM\0*\0\0\0\x08GPSTEST", "binary"), Buffer.alloc(16)]);
    const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
    return { name: `d${seed}.jpg`, mimeType: "image/jpeg", buffer: Buffer.concat([buf.subarray(0, 2), app1, buf.subarray(2)]) };
  };
  const day10 = await p10.evaluate(() => { const y = KN.util.shiftDay(KN.util.todayKey(), -1); KN.screens.archive.goDay(y); return y; });
  await p10.waitForTimeout(300);
  const choose10 = async (label, file) => {
    await p10.click("#screen-archive .js-log-more");
    const item = p10.locator(".note-pop.is-open .note-pop-item", { hasText: label });   // 閉じかけの小窓は数えない
    if (!file) { await item.click(); return; }
    const [fc] = await Promise.all([p10.waitForEvent("filechooser"), item.click()]);
    await fc.setFiles(file);
    await p10.waitForFunction((d) => { const p = KN.store.photoOf(KN.store.dayLog(d)); return p && p.id !== window.__lastId; }, day10, { timeout: 10000 });
  };
  await choose10("写真を選択", await jpeg(1));
  const ref1 = await p10.evaluate((d) => (window.__lastId = KN.store.photoOf(KN.store.dayLog(d)).id, KN.store.photoOf(KN.store.dayLog(d))), day10);
  const recs = (await imgKeys(p10)).filter((r) => r.id === ref1.id || r.id === ref1.s);
  const big = recs.find((r) => r.id === ref1.id), small = recs.find((r) => r.id === ref1.s);
  t.check("D2：同じ入れ物に大きい一枚（長辺1600）と小さい写し（長辺320）", big && small && Math.max(big.w, big.h) === 1600
    && Math.max(small.w, small.h) === 320 && big.blob && small.blob, JSON.stringify(recs));
  const exif = await p10.evaluate(([name, ids]) => new Promise((res) => {
    const r = indexedDB.open(name);
    r.onsuccess = () => { const q = r.result.transaction("img").objectStore("img").getAll();
      q.onsuccess = () => { res(q.result.filter((x) => ids.includes(x.id)).some((x) => new TextDecoder("latin1").decode(x.bytes).includes("GPSTEST"))); r.result.close(); }; };
  }), [IMG_DB, [ref1.id, ref1.s]]);
  t.check("D2：描き直すので EXIF（撮った場所など）は残らない", exif === false);
  const row10 = await p10.evaluate((d) => Object.keys(KN.store.dayLog(d)).filter((k) => !["date", "memo", "wake", "sleep", "wakeSource", "sleepSource", "createdAt", "updatedAt"].includes(k)), day10);
  t.check("D2：日の行に足したのは参照 photo だけ", JSON.stringify(row10) === '["photo"]', JSON.stringify(row10));
  await p10.waitForSelector("#screen-archive .arc-log-body > .arc-photo.is-on img", { timeout: 4000 }).catch(() => {});
  const frame10 = await p10.evaluate(() => { const e = document.querySelector("#screen-archive .arc-log-body > .arc-photo"); const r = e && e.getBoundingClientRect();
    return r ? { ratio: r.width / r.height, on: e.classList.contains("is-on"), first: e === e.parentNode.firstElementChild } : null; });
  t.check("D2：開いた日は本文の上に一枚（額 3:2 の背は先に取る）", frame10 && frame10.on && frame10.first && Math.abs(frame10.ratio - 1.5) < 0.02, JSON.stringify(frame10));
  t.check("D2：daily の禁止語・数を出さない（額は字を持たない）", await p10.evaluate(() => !document.querySelector("#screen-archive .arc-photo").innerText.trim()));
  /* 月ぜんぶ：日の行の右に 72px、読むのは小さい写しだけ。 */
  await p10.evaluate(() => { window.__imgReads = []; KN.screens.archive.goDay(KN.util.todayKey()); KN.store.update((s) => { s.settings.dailyScope = "month"; }); });
  await p10.waitForSelector("#screen-archive .arc-log-row .arc-photo.is-s.is-on", { timeout: 4000 }).catch(() => {});
  const month10 = await p10.evaluate(() => { const e = document.querySelector("#screen-archive .arc-log-row .arc-photo.is-s");
    /* 箱の大きさは組んだ寸法で（開いた一拍は行が浮かんで入る＝scale の途中。RM の .m-in）。 */
    return e ? { w: e.offsetWidth, h: e.offsetHeight, reads: window.__imgReads } : null; });
  t.check("D2：月ぜんぶは日の行の右に 72px、小さい写しだけ読む", month10 && month10.w === 72 && month10.h === 72
    && month10.reads.includes(ref1.s) && !month10.reads.includes(ref1.id), JSON.stringify(month10));
  await p10.evaluate((d) => { KN.store.update((s) => { s.settings.dailyScope = "day"; }); KN.screens.archive.goDay(d); }, day10);
  /* 日記の鍵が掛かっていれば出さない（⋯ も）。 */
  const shut10 = await p10.evaluate(() => { const real = KN.lock.hides; KN.lock.hides = (k) => k === "diary" || real(k); KN.screens.archive.render();
    const r = { pic: !!document.querySelector("#screen-archive .arc-photo"), more: !!document.querySelector("#screen-archive .js-log-more") };
    KN.lock.hides = real; KN.screens.archive.render(); return r; });
  t.check("D2：日記の鍵が掛かっていれば一枚も ⋯ も出さない", !shut10.pic && !shut10.more, JSON.stringify(shut10));
  /* 掃除は日の参照を数える。替えると古い二つに印（30日で消える道）・新しい二つは Dropbox の送り待ち。 */
  await p10.evaluate(() => KN.noteImg.sweep());
  let orphan = ((await metaOf("orphan", p10)) || {}).at || {};
  t.check("D2：掃除は日の行の一枚を数える（印が付かない）", !(ref1.id in orphan) && !(ref1.s in orphan), JSON.stringify(orphan));
  await choose10("写真を変更", await jpeg(2));
  const ref2 = await p10.evaluate((d) => KN.store.photoOf(KN.store.dayLog(d)), day10);
  await p10.evaluate(() => KN.noteImg.sweep());
  orphan = ((await metaOf("orphan", p10)) || {}).at || {};
  const unsent10 = await p10.evaluate(() => KN.noteImg.unsent());
  t.check("D2：替えると新しい一枚、古い二つに印", ref2.id !== ref1.id && ref1.id in orphan && ref1.s in orphan && !(ref2.id in orphan), JSON.stringify(orphan));
  t.check("D2：Dropbox へはノートの画像と同じ送り待ち（images/）", unsent10.includes(ref2.id) && unsent10.includes(ref2.s), unsent10.join(","));
  await choose10("写真を削除");
  await p10.waitForTimeout(300);
  t.check("D2：外すと参照も額も消える（行は残る）", await p10.evaluate((d) => !!KN.store.dayLog(d) && !KN.store.photoOf(KN.store.dayLog(d))
    && !document.querySelector("#screen-archive .arc-photo"), day10));
  /* 起動では読まない：過ぎた日に一枚を付けて開き直す。見ていない日の絵は読まない。 */
  await p10.evaluate((r) => KN.store.setDayPhoto("2026-11-01", r), ref2);
  await p10.evaluate(() => KN.store.flush && KN.store.flush());
  await p10.reload();
  await p10.waitForFunction(() => window.KN && KN.app && KN.app.activeScreen());
  await p10.waitForTimeout(1500);
  t.check("D2：起動では読まない（見ていない日の一枚）", await p10.evaluate(() => window.__imgReads.length === 0), await p10.evaluate(() => window.__imgReads.join(",")));
  t.check("頁のエラーなし（今日の一枚）", o10.errors.length === 0, o10.errors.join(" / "));
  await o10.browser.close();

  /* ---- 14. social の顔（docs/social/REDESIGN.md 6節）：正方形 480・記録は photo:{id} だけ・書けなければ記録に入れない・
     掃除と戻すは人と家の写真を数える（消した印の人も）。人の写真は30日過ぎても残り、参照の無い画像は消える。 ---- */
  const o14 = await open();
  const p14 = o14.page;
  await p14.evaluate(() => Promise.all([KN.notes.ready(), KN.noteImg.ready()]));
  await p14.evaluate(() => { KN.notes.put({ ...KN.notes.draft(), title: "掃除の相手", body: "画像なし" }); return KN.notes.flush(); });
  const sq = (w, h, hue) => p14.evaluate(async ([w2, h2, c]) => {
    const cv = document.createElement("canvas"); cv.width = w2; cv.height = h2;
    const g = cv.getContext("2d"); g.fillStyle = `hsl(${c} 60% 50%)`; g.fillRect(0, 0, w2, h2);
    g.fillStyle = "#fff"; g.fillRect(0, 0, w2 / 8, h2);               // 左の端（切って落ちる）
    const blob = await new Promise((r) => cv.toBlob(r, "image/jpeg", 0.9));
    window.__f = new File([blob], "f.jpg", { type: "image/jpeg" });
  }, [w, h, hue]);
  const who = await p14.evaluate(() => {
    const L = KN.store.social, h = L.add("households", { name: "試験家" }), h2 = L.add("households", { name: "隣家" });
    const me = L.add("people", { displayName: "試験花子", roles: ["self"], householdId: h.id });
    const gone = L.add("people", { displayName: "消す人", householdId: h2.id });
    return { h: h.id, me: me.id, gone: gone.id };
  });
  await sq(1200, 800, 10);
  const r14 = await p14.evaluate(async (w) => {
    const rec = await KN.socialFace.setPhoto("people", w.me, window.__f);
    const img = await KN.noteImg.get(rec.photo.id);
    const px = await createImageBitmap(new Blob([img.bytes])).then((b) => { const c = new OffscreenCanvas(1, 1).getContext("2d"); c.drawImage(b, 0, 0); return [...c.getImageData(0, 0, 1, 1).data]; });
    return { photo: KN.store.social.get("people", w.me).photo, w: img.w, h: img.h, n: img.bytes.byteLength, px };
  }, who);
  t.check("顔：真ん中の正方形・480px・記録は photo:{id} だけ", r14.w === 480 && r14.h === 480 && Object.keys(r14.photo).join() === "id"
    && /^[0-9a-f]{16}$/.test(r14.photo.id) && r14.px[1] < 200, JSON.stringify(r14));
  await sq(900, 1400, 200);
  const fail14 = await p14.evaluate(async (w) => {
    const real = KN.noteImg.addSquare;
    KN.noteImg.addSquare = () => Promise.reject(new Error("x"));
    const m = await KN.socialFace.setPhoto("people", w.gone, window.__f).then(() => "ok", (e) => e.message);
    KN.noteImg.addSquare = real;
    return { m, photo: KN.store.social.get("people", w.gone).photo || null };
  }, who);
  t.check("顔：画像が書けなければ記録に入れない", fail14.m === "x" && fail14.photo === null, JSON.stringify(fail14));
  const ids14 = await p14.evaluate(async (w) => {
    const g = await KN.socialFace.setPhoto("people", w.gone, window.__f);
    const h = await KN.socialFace.setPhoto("households", w.h, window.__f);   // 同じ画像は一件
    KN.store.social.remove("people", w.gone);
    return { me: KN.store.social.get("people", w.me).photo.id, gone: g.photo.id, h: h.photo.id };
  }, who);
  await sq(700, 900, 300);
  /* リストの写真：紙で選んで保存 → 元に戻す → もう一度 → 消した印のものも掃除で数える。 */
  await p14.evaluate(() => { KN.store.social.add("lists", { list: "候補", text: "甲" }); KN.app.showScreen("social"); KN.screens.social.toFace("lists"); KN.screens.social.openList("候補"); });
  const buf14 = Buffer.from(await p14.evaluate(async () => [...new Uint8Array(await window.__f.arrayBuffer())]));
  const item14 = () => p14.evaluate(() => { const x = KN.store.social.list("lists").find((y) => y.text === "甲"); return (x && x.photo && x.photo.id) || ""; });
  const face14l = () => p14.evaluate(() => { const r = document.querySelector("#screen-social .sc-list .sc-row"); return r.matches(".is-bare") ? "bare" : r.querySelector(".sc-face.has-photo img") ? "photo" : "other"; });
  const photo14 = async () => {
    await p14.click("#screen-social .sc-list .sc-row-hit");
    const [fc] = await Promise.all([p14.waitForEvent("filechooser"), p14.click(".sheet.is-open .sc-photo-dot")]);
    await fc.setFiles({ name: "f.jpg", mimeType: "image/jpeg", buffer: buf14 });
    await p14.waitForFunction(() => { const i = document.querySelector(".sc-place-box img"); return i && i.naturalWidth && i.style.width; });
    await p14.locator(".sheet.is-open:has(.sc-place) .js-ok").click();
    await p14.waitForSelector(".sheet.is-open .sc-photo-dot .has-photo");
    await p14.waitForFunction(() => !document.querySelector(".sc-place") && !KN.motion.turning());   // 「決定」と「保存」は同じ所：明けるまでは二度押しの二度目として捨てられる
    await p14.locator(".sheet.is-open:has(.sc-photo-dot) .js-ok").click();
    await p14.waitForSelector("#screen-social .sc-list .sc-face.has-photo img");
  };
  await photo14();
  const li14 = { on: await item14(), row: await face14l() };
  await p14.click(".toast .toast-action");
  await p14.waitForSelector("#screen-social .sc-list .sc-row.is-bare");
  li14.undo = await item14();
  await photo14();
  li14.again = await item14();
  li14.hide = await p14.evaluate(() => { const L = KN.store.social, x = L.list("lists")[0]; L.setSettings({ hidePhotos: true }); const v = KN.socialFace.hasLead(x); L.setSettings({ hidePhotos: false }); return v; });
  await p14.click("#screen-social .sc-list .sc-row-hit");
  await p14.click(".sheet.is-open .sc-photo-dot");
  await p14.getByText("写真を削除", { exact: true }).click();
  await p14.locator(".sheet.is-open:has(.sc-photo-dot) .js-ok").click();
  await p14.waitForSelector("#screen-social .sc-list .sc-row.is-bare");
  li14.cut = await item14();
  await p14.click(".toast .toast-action");
  await p14.waitForSelector("#screen-social .sc-list .sc-face.has-photo img");
  li14.back = await item14();
  li14.kept = await p14.evaluate(() => { const L = KN.store.social, x = L.list("lists")[0]; L.remove("lists", x.id); return KN.noteImg.socialIds().filter((i) => i === x.photo.id).length; });
  t.check("リストの写真：紙で選ぶと行の左に・元に戻す・削除と戻す・「写真を表示しない」では読まない・消した印のものも掃除で数える",
    /^[0-9a-f]{16}$/.test(li14.on) && li14.row === "photo" && li14.undo === "" && li14.again === li14.on && li14.hide === false && li14.cut === "" && li14.back === li14.on && li14.kept === 1, JSON.stringify(li14));
  /* 一件に何枚でも：一度に三枚 → はじめがサムネイル → ほかを選ぶ → 外すと残りの頭が代わる。前からの一枚（もとの写真が無い）も失くさない。 */
  const many14 = await p14.evaluate(async () => {
    const shot = async (w, h, c) => { const k = document.createElement("canvas"); k.width = w; k.height = h; const x = k.getContext("2d"); x.fillStyle = c; x.fillRect(0, 0, w, h); x.fillStyle = "#fff"; x.fillRect(w / 4, h / 4, w / 3, h / 5); return [...new Uint8Array(await (await new Promise((r) => k.toBlob(r, "image/jpeg", 0.9))).arrayBuffer())]; };
    const L = KN.store.social, old = await KN.noteImg.addSquare(window.__f);
    L.add("lists", { list: "候補", text: "乙" }); L.add("lists", { list: "候補", text: "丙", photo: { id: old } });
    return { old, files: [await shot(900, 600, "#a33"), await shot(600, 900, "#3a3"), await shot(700, 700, "#33a")] };
  });
  const rec14 = (n) => p14.evaluate((t) => { const x = KN.store.social.list("lists").find((y) => y.text === t), P = x.pics || []; return { n: P.length, pair: P.every((p) => /^[0-9a-f]{16}$/.test(p.id) && /^[0-9a-f]{16}$/.test(p.s)), at: x.photo ? P.findIndex((p) => p.id === (x.photo.of || x.photo.id)) : -1, all: P.flatMap((p) => [p.id, p.s]).concat(x.photo ? x.photo.id : []) }; }, n);
  const open14 = async (t) => { await p14.click(`#screen-social .sc-list .sc-row:has-text("${t}") .sc-row-hit`); await p14.waitForSelector(".sheet.is-open .sc-pics"); };
  const put14 = async (list) => { const [fc] = await Promise.all([p14.waitForEvent("filechooser"), p14.click(".sheet.is-open .sc-pics .js-more")]); const multi = fc.isMultiple();
    await fc.setFiles(list.map((b, i) => ({ name: `${i}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(b) }))); return multi; };
  const dots14 = (n) => p14.waitForFunction((k) => document.querySelectorAll(".sheet.is-open .sc-pics [data-pic] img").length === k && !document.querySelector(".sc-pic-wait"), n, { timeout: 8000 });
  const save14 = async () => { await p14.waitForFunction(() => !document.querySelector(".sc-place") && !KN.motion.turning()); await p14.locator(".sheet.is-open:has(.sc-pics) .js-ok").click(); await p14.waitForFunction(() => !document.querySelector(".sheet.is-open")); };
  const menu14 = async (i, label) => { await p14.click(`.sheet.is-open .sc-pics [data-pic] >> nth=${i}`); await p14.getByText(label, { exact: true }).click(); };
  await open14("乙"); const multi14 = await put14(many14.files); await dots14(3); await save14();
  const pics14m1 = await rec14("乙");
  await open14("乙"); await dots14(3); await menu14(2, "サムネイルにする");
  await p14.waitForFunction(() => { const i = document.querySelector(".sc-place-box img"); return i && i.naturalWidth && i.style.width; }); await p14.locator(".sheet.is-open:has(.sc-place) .js-ok").click();
  await p14.waitForFunction(() => { const x = [...document.querySelectorAll(".sheet.is-open .sc-pics [data-pic]")]; return x.length === 3 && x[2].classList.contains("is-top"); }); await save14();
  const pics14m2 = await rec14("乙");
  await open14("乙"); await dots14(3); await menu14(0, "大きく表示"); await p14.waitForSelector(".pz.is-on, .pz .pz-img[src]"); const big14 = await p14.evaluate(() => new Promise((ok) => { const i = document.querySelector(".pz-img"), go = () => ok([i.naturalWidth, i.naturalHeight].join("x")); if (i.complete && i.naturalWidth) go(); else i.onload = go; }));
  await p14.keyboard.press("Escape"); await p14.waitForFunction(() => !document.querySelector(".pz")); await menu14(2, "写真を削除");
  await p14.waitForFunction(() => { const x = [...document.querySelectorAll(".sheet.is-open .sc-pics [data-pic]")]; return x.length === 2 && x[0].classList.contains("is-top"); }); await save14();
  const pics14m3 = await rec14("乙");
  await p14.click(".toast .toast-action"); await p14.waitForTimeout(80); const pics14m4 = await rec14("乙");
  t.check("リストの写真を何枚でも：一度に選べて、はじめの一枚がサムネイル。選び替え・大きく表示・外す（残りの頭が代わる）・元に戻す",
    multi14 && pics14m1.n === 3 && pics14m1.pair && pics14m1.at === 0 && pics14m2.n === 3 && pics14m2.at === 2 && big14 === "900x600" && pics14m3.n === 2 && pics14m3.at === 0 && pics14m4.n === 3 && pics14m4.at === 2, JSON.stringify({ multi14, pics14m1, pics14m2, big14, pics14m3, pics14m4 }));
  await open14("丙"); await dots14(1); await put14([many14.files[0]]); await dots14(2); await save14();
  const pics14m5 = await rec14("丙");
  /* 書いている途中で保存しても、書けしだい記録に入る。 */
  await p14.evaluate(() => { const real = KN.noteImg.addPair; KN.noteImg.addPair = (f) => new Promise((r) => setTimeout(r, 500)).then(() => real(f)); });
  await open14("丙"); await put14([many14.files[1], many14.files[2]]); await p14.waitForSelector(".sc-pic-wait"); await save14(); const pics14m6 = (await rec14("丙")).n;
  await p14.waitForFunction(() => (KN.store.social.list("lists").find((y) => y.text === "丙").pics || []).length === 4, null, { timeout: 5000 }).catch(() => {}); const pics14m7 = await rec14("丙");
  /* 書いている途中に同じ紙を開き直して別の一枚を外しても、先の写真は失くならない。読めない一枚が混じっても、ほかは入る。 */
  await p14.evaluate(() => { const L = KN.store.social; L.add("lists", { list: "候補", text: "丁" }); });
  await open14("丁"); await put14([many14.files[0]]); await p14.waitForFunction(() => { const i = document.querySelector(".sc-place-box img"); return i && i.naturalWidth && i.style.width; }); await p14.locator(".sheet.is-open:has(.sc-place) .js-ok").click(); await dots14(1); await save14(); const pics14m0 = await rec14("丁");
  await open14("丁"); await put14([many14.files[1]]); await p14.waitForSelector(".sc-pic-wait"); await save14();
  await open14("丁"); await menu14(0, "写真を削除"); await p14.waitForTimeout(900); await save14();
  await p14.waitForFunction(() => KN.store.social.list("lists").find((y) => y.text === "丁").photo, null, { timeout: 5000 }).catch(() => {}); const pics14m8 = await rec14("丁");
  await open14("丁"); await put14([[1, 2, 3], many14.files[2]]); await p14.waitForFunction(() => !document.querySelector(".sc-pic-wait")); await save14(); const pics14m9 = await rec14("丁");
  t.check("途中で開き直して外しても先の写真は残る・読めない一枚が混じっても、ほかは入る", pics14m8.n === 1 && pics14m8.at === 0 && !pics14m8.all.includes(pics14m1.all[0]) && pics14m9.n === 2 && pics14m9.at === 0, JSON.stringify({ pics14m8, pics14m9 }));
  /* 行の長押しから：紙を開かずに足し、「元に戻す」で足す前へ。 */
  await p14.click('#screen-social .sc-list .sc-row:has-text("丁") .sc-row-hit', { button: "right" });
  const [fc14] = await Promise.all([p14.waitForEvent("filechooser"), p14.getByText("写真を追加", { exact: true }).click()]);
  await fc14.setFiles([0, 1].map((i) => ({ name: `${i}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(many14.files[i]) })));
  await p14.waitForSelector('.toast:has-text("写真を追加しました")'); const long14 = [await rec14("丁")];
  await p14.click(".toast .toast-action"); await p14.waitForTimeout(80); long14.push(await rec14("丁"));
  t.check("リストの行の長押しから写真を足す・元に戻す", long14[0].n === 3 && long14[0].at === 0 && JSON.stringify(long14[1]) === JSON.stringify(pics14m9), JSON.stringify(long14));
  const safe14 = await p14.evaluate((ids) => { const s = KN.noteImg.socialIds(); return ids.every((i) => s.includes(i)); }, [...pics14m4.all, ...pics14m7.all]);
  t.check("前からの一枚は失くさず並ぶ・保存を先に押しても写真は入る・どの写真も掃除で数える", pics14m5.n === 2 && pics14m5.at === 0 && pics14m5.all.includes(many14.old) && pics14m6 === 2 && pics14m7.n === 4 && safe14, JSON.stringify({ pics14m5, pics14m6, pics14m7, safe14 }));
  await sq(800, 800, 120);
  const loose14 = await p14.evaluate(() => KN.noteImg.addSquare(window.__f));
  const face14 = await p14.evaluate((w) => {
    const F = KN.socialFace, L = KN.store.social;
    const a = F.face(L.get("people", w.me), 56), b = F.face(L.get("people", w.gone), 40), c = F.face({ displayName: "名" }, 30);
    return [a.dataset.size, a.dataset.ink, a.dataset.photo, b.dataset.ink, b.textContent, c.dataset.size, c.dataset.ink || "", c.textContent];
  }, who);
  t.check("顔：大きさは近い段・わが家は縹・ほかの家は次の色・家なしは灰・頭文字",
    JSON.stringify(face14) === JSON.stringify(["56", "6", ids14.me, "0", "消", "24", "", "名"]), JSON.stringify(face14));
  t.check("掃除と戻すは人と家の写真を数える（消した印の人も）", await p14.evaluate((i) => {
    const s = KN.noteImg.socialIds(); return [i.me, i.gone, i.h].every((x) => s.includes(x));
  }, ids14));
  await p14.evaluate(() => KN.noteImg.sweep());
  const o14o = ((await metaOf("orphan", p14)) || {}).at || {};
  t.check("顔：参照のある写真に印は付かない・参照の無い画像には付く",
    !(ids14.me in o14o) && !(ids14.gone in o14o) && loose14 in o14o, JSON.stringify(o14o));
  await p14.evaluate(() => KN.store.flush && KN.store.flush());
  await p14.clock.install({ time: Date.now() + 31 * 864e5 });
  await p14.reload();
  await p14.waitForFunction(() => window.KN && KN.noteImg && KN.noteImg.swept(), null, { timeout: 15000 }).catch(() => {});
  const r14b = await p14.evaluate(() => (KN.noteImg.swept() ? KN.noteImg.swept() : null));
  const k14 = (await imgKeys(p14)).map((x) => x.id);
  const lost14 = [loose14, pics14m0.all.at(-1), pics14m1.all.at(-1), pics14m3.all.at(-1)];   // 選び替えて使わなくなった左の正方形は消えてよい
  t.check("人の写真・消した人の写真・消したリストの一件の写真は30日過ぎても残る（参照の無い画像は消える）",
    r14b && r14b.gone === lost14.length && lost14.length === 4 && lost14.every((i) => !k14.includes(i)) && k14.includes(ids14.me) && k14.includes(ids14.gone) && k14.includes(li14.on) && !k14.includes(loose14) && [...pics14m4.all, ...pics14m7.all, ...pics14m9.all].every((i) => k14.includes(i)), JSON.stringify([r14b, k14]));
  t.check("頁のエラーなし（social の顔）", o14.errors.length === 0, o14.errors.join(" / "));
  await o14.browser.close();
  /* ---- 写した画像を貼る・引きずって落とす（画像の道具と同じ道）。よそへ落としても頁は置き換わらない ---- */
  {
    const { browser: b3, page: p3, errors: e3 } = await open({ live: true, viewport: { width: 428, height: 879 } });
    const nid = await p3.evaluate(async () => {
      await Promise.all([KN.notes.ready(), KN.noteImg.ready()]);
      const n = { ...KN.notes.draft(), title: "貼る", body: "一行目\n二行目\n三行目" };
      KN.notes.put(n); await KN.notes.flush();
      KN.app.showScreen("notes");
      window.__dt = async (hue, text) => {
        const cv = document.createElement("canvas"); cv.width = 400; cv.height = 300;
        const g = cv.getContext("2d"); g.fillStyle = `hsl(${hue} 70% 50%)`; g.fillRect(0, 0, 400, 300);
        const d = new DataTransfer(); d.items.add(new File([await new Promise((ok) => cv.toBlob(ok, "image/png"))], "a.png", { type: "image/png" }));
        if (text) d.setData("text/plain", text);
        return d;
      };
      return n.id;
    });
    await p3.waitForTimeout(700);
    await p3.evaluate((i) => KN.screens.notes.open(i), nid);
    await p3.waitForSelector(".sheet.is-note.is-open .js-view:not([hidden])");
    const text3 = () => p3.$eval(".sheet.is-note.is-open .js-text", (e) => e.value.replace(/img:[0-9a-f]{16}/g, "絵"));
    const until = (want) => p3.waitForFunction((w) => document.querySelector(".sheet.is-note.is-open .js-text").value.replace(/img:[0-9a-f]{16}/g, "絵") === w, want, { timeout: 5000 }).then(() => true, () => false);
    /* 読む姿のまま、二行目へ落とす。 */
    const over = await p3.evaluate(async () => {
      const ln = document.querySelectorAll(".sheet.is-note.is-open .js-view [data-at]")[1], r = ln.getBoundingClientRect(), dt = await window.__dt(10);
      const ev = (k) => new DragEvent(k, { dataTransfer: dt, clientX: r.x + 20, clientY: r.y + r.height / 2, bubbles: true, cancelable: true });
      const took = !ln.dispatchEvent(ev("dragover")), lit = !!document.querySelector(".note-edit.is-drop");
      ln.dispatchEvent(ev("drop"));
      return { took, lit, off: !document.querySelector(".note-edit.is-drop") };
    });
    t.check("読む姿のノートへ画像を落とすと、落とした行の下に入る", over.took && over.lit && over.off && await until("一行目\n二行目\n![](絵)\n三行目"), JSON.stringify([over, await text3()]));
    /* 書く姿で、一行目に貼る。字も一緒なら字。 */
    await p3.click(".sheet.is-note.is-open .js-view [data-line='0']"); await p3.waitForTimeout(400);
    const put = (hue, text) => p3.evaluate(async ([h, x]) => {
      const d = await window.__dt(h, x), el = document.activeElement;
      return !el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
    }, [hue, text]);
    await p3.keyboard.press("End");
    const ate = await put(120);
    t.check("書く姿で画像を貼ると、カーソルの行の下に入る", ate && await until("一行目\n![](絵)\n二行目\n![](絵)\n三行目"), JSON.stringify([ate, await text3()]));
    await p3.keyboard.type("続き");
    await put(200, "字");
    await p3.waitForTimeout(500);
    t.check("貼ったあとに打った字は画像の行に混ざらず、字も一緒に写っていれば貼るのは字", /\n!\[\]\(絵\)\n/.test(await text3()) && (await text3()).split("絵").length === 3 && (await text3()).includes("続き字"), JSON.stringify(await text3()));
    /* よその場所：落としても受けず、頁は置き換わらない。 */
    const away = await p3.evaluate(async () => { const e = new DragEvent("drop", { dataTransfer: await window.__dt(300), bubbles: true, cancelable: true }); document.querySelector("#head").dispatchEvent(e); return e.defaultPrevented; });
    t.check("よそへ落としても、頁が画像に置き換わらない", away);
    t.check("頁のエラーなし（貼る・落とす）", e3.length === 0, e3.join(" / "));
    await b3.close();
  }
  /* ---- 写真の画面（js/pic-zoom.js。docs/motion.md）：指の端末で、本物のタッチで ---- */
  {
    const { browser: b2, ctx: c2, page: p2, errors: e2 } = await open({ touch: true, viewport: { width: 428, height: 879 } });
    p2.setDefaultTimeout(5000);
    const cdp = await c2.newCDPSession(p2);
    let clock = Date.now() / 1000;
    /** 本物の指。points … [[x, y], …]、ms … 前の事象からの間。 */
    const touch = (type, points, ms = 16) => cdp.send("Input.dispatchTouchEvent", { type, timestamp: (clock += ms / 1000),
      touchPoints: points.map(([x, y], id) => ({ x, y, id, radiusX: 12, radiusY: 12, force: 1 })) });
    const pic = () => p2.evaluate(() => {
      const z = document.querySelector(".pz"), im = z && z.querySelector(".pz-img");
      if (!im) return null;
      const r = im.getBoundingClientRect(), g = z.querySelector(".pz-bg"), x = document.querySelector(".sheet.is-pic .js-close");
      return { x: r.left, y: r.top, w: r.width, h: r.height, bg: getComputedStyle(g).backgroundColor, dim: +getComputedStyle(g).opacity,
        close: x ? +getComputedStyle(x.parentElement).opacity : 0 };
    });
    /** 動きが止まるまで待って、その姿。 */
    const rest = async () => {
      await p2.evaluate(() => { window.__pz = null; });
      await p2.waitForFunction(() => {
        const im = document.querySelector(".pz .pz-img"), g = document.querySelector(".pz-bg"), r = im && im.getBoundingClientRect();
        const now = im ? [r.left, r.top, r.width, getComputedStyle(g).backgroundColor, getComputedStyle(g).opacity].join() : "";
        const same = window.__pz && window.__pz.v === now ? window.__pz.n + 1 : 0;
        window.__pz = { v: now, n: same };
        return same >= 8;
      });
      return pic();
    };
    const near = (v, want, by = 1.5) => Math.abs(v - want) <= by;
    /** 送った指が絵に届いてから（動きはコマごとにまとめて届く）。 */
    const now = async () => { await p2.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))); return pic(); };
    const spread = async (from, to, [cx, cy]) => {      // 二本指を from から to まで開く・閉じる。離す前の姿を返す
      const at = (d) => [[cx - d / 2, cy], [cx + d / 2, cy]];
      await touch("touchStart", at(from), 400);
      for (let i = 1; i <= 8; i++) await touch("touchMove", at(from + ((to - from) * i) / 8));
      const was = await now();
      await touch("touchEnd", []);
      return was;
    };
    const slide = async (from, to, n = 8, hold = 0) => {  // 一本で引く
      await touch("touchStart", [from], 400);
      for (let i = 1; i <= n; i++) await touch("touchMove", [[from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n]]);
      const was = await now();
      if (hold) await touch("touchMove", [to], hold);
      return was;
    };
    const tap = async (x, y, gap = 400) => { await touch("touchStart", [[x, y]], gap); await touch("touchEnd", [], 40); };
    const id = await p2.evaluate(async () => {
      const cv = document.createElement("canvas");
      cv.width = 1600; cv.height = 1200;
      cv.getContext("2d").fillRect(200, 300, 800, 500);
      const pid = await KN.noteImg.add(new File([await new Promise((ok) => cv.toBlob(ok, "image/jpeg", .9))], "a.jpg", { type: "image/jpeg" }));
      const n = { ...KN.notes.draft(), title: "写真", body: `前の行\n![](img:${pid})\n後の行` };
      KN.notes.put(n);
      await KN.notes.flush();
      KN.app.showScreen("notes");
      return n.id;
    });
    await p2.waitForFunction(() => document.querySelector(".screen.is-active").dataset.screen === "notes"
      && !document.querySelector(".screen.is-face-front, .screen.is-face-settle"));
    await p2.evaluate((i) => KN.screens.notes.open(i), id);
    const frame = ".sheet.is-note.is-open .js-view .nv-img.is-on";
    await p2.waitForSelector(`${frame} img`);
    await p2.waitForFunction(() => !document.querySelector(".sheet.is-note").getAnimations().length);
    const inNote = () => p2.evaluate((q) => { const i = document.querySelector(`${q} img`), r = i.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, op: +getComputedStyle(i).opacity }; }, frame);
    const box = await inNote(), mid = [box.x + box.w / 2, box.y + box.h / 2];
    const show = async () => { await tap(...mid); await p2.waitForSelector(".pz.is-on"); };

    await show();
    const first = await pic();
    const full = await rest();
    t.check("写真：額の箱から飛び出し、幅いっぱいで真ん中に止まる", first.w < 428 && first.w >= box.w - 1 && near(full.x, 0) && near(full.w, 428) && near(full.h, 321) && near(full.y, 279),
      JSON.stringify([first, full]));
    t.check("写真：見ているあいだ元の額は空き、地は紙の色、× が見える", (await inNote()).op === 0 && full.bg === "rgb(255, 255, 255)" && full.dim === 1 && full.close > .9, JSON.stringify(full));
    await tap(214, 440);
    await p2.waitForFunction(() => document.querySelector(".pz.is-bare"));
    const bare = await rest();
    t.check("写真：一度押すと × が引いて黒", bare.bg === "rgb(0, 0, 0)" && bare.close < .1 && near(bare.w, 428), JSON.stringify(bare));
    await tap(214, 440);
    await p2.waitForFunction(() => !document.querySelector(".pz.is-bare"));

    /* 二度押し：画面を埋める大きさまで、押した点へ寄る。もう一度で戻る。 */
    await tap(100, 440);
    await tap(100, 440, 120);
    const closer = await rest();
    t.check("写真：二度押しで画面を埋めるまで寄り、押した点は動かない", near(closer.h, 879, 3) && near((100 - closer.x) / closer.w, 100 / 428, .01) && closer.bg === "rgb(255, 255, 255)", JSON.stringify(closer));
    /* 広げたら一本で動く。端の先は重くなり、離すと縁へ戻る。 */
    const past = await slide([60, 500], [410, 500], 8, 200);
    await touch("touchEnd", []);
    const edge = await rest();
    t.check("写真：広げたら一本で動き、端の先はゴム、離すと縁へ", past.x > 4 && past.x < closer.x + 350 - 20 && near(edge.x, 0) && near(edge.w, closer.w, 2), JSON.stringify([closer, past, edge]));
    await tap(214, 440);
    await tap(214, 440, 120);
    t.check("写真：もう一度の二度押しで元の大きさへ", near((await rest()).w, 428));

    /* 二本指：指のあいだの一点は動かない。限度の先はゴムで、離すと限度へ。寄った所から縮めても、閉じずに戻る。 */
    const wide = await spread(100, 260, [240, 420]);
    t.check("写真：二本指で広がり、指のあいだの一点は動かない", near(wide.w, 428 * 2.6, 6) && near((240 - wide.x) / wide.w, 240 / 428, .01) && near((420 - wide.y) / wide.h, (420 - 279) / 321, .01), JSON.stringify(wide));
    await rest();
    const over = await spread(100, 400, [214, 440]);
    const top = await rest();
    t.check("写真：限度の先は重く、離すと四倍へ", over.w > 1712 && over.w < 428 * 2.6 * 4 * .7 && near(top.w, 1712, 6), JSON.stringify([over, top]));
    await spread(400, 60, [214, 440]);
    t.check("写真：寄った所から縮めても閉じず、元の大きさへ", near((await rest()).w, 428));

    /* 下へ払う：指に付いて縮み、地が透ける。少しなら戻り、払えば額へ帰る。 */
    const bit = await slide([214, 420], [214, 480], 6, 200);
    await touch("touchEnd", []);
    const back = await rest();
    t.check("写真：下へ少し引くと付いてきて、離すと戻る", bit.w < 428 && bit.dim < 1 && near(back.w, 428) && back.dim === 1 && back.close > .9, JSON.stringify([bit, back]));
    await slide([214, 420], [230, 640]);
    await touch("touchEnd", []);
    await p2.waitForFunction(() => !document.querySelector(".pz") && !document.querySelector(".sheet.is-pic"));
    const home = await inNote();
    t.check("写真：下へ払うと額へ帰り、額の絵が戻る", home.op === 1 && near(home.x, box.x) && near(home.y, box.y), JSON.stringify([box, home]));
    await p2.evaluate((q) => document.querySelector(q).click(), frame);      // 速く払った直後の一押しは、Chromium では click にならない（どの面でも）
    await p2.waitForSelector(".pz.is-on");
    await rest();
    await spread(300, 150, [214, 440]);
    t.check("写真：元の大きさからつまんで縮めると帰る", await p2.waitForFunction(() => !document.querySelector(".pz") && !document.querySelector(".sheet.is-pic")).then(() => true, () => false));
    t.check("写真：見たあともノートの紙は読むまま・本文は同じ", await p2.evaluate((i) => !!document.querySelector(".sheet.is-note.is-open .js-view:not([hidden])")
      && /^前の行\n!\[\]\(img:[0-9a-f]{16}\)\n後の行$/.test(KN.notes.get(i).body), id));

    /* 左右に払うと隣の絵へ（ノートの並び順）。閉じると、移った先の額へ帰る。 */
    const trio = await p2.evaluate(async () => {
      document.querySelectorAll(".sheet.is-open .js-close").forEach((x) => x.click());
      const ids = [];
      for (const [w, h, c] of [[1200, 900, "#844"], [900, 1200, "#484"], [1200, 600, "#448"]]) {
        const cv = document.createElement("canvas"), g = cv.getContext("2d");
        cv.width = w; cv.height = h; g.fillStyle = c; g.fillRect(0, 0, w, h);
        ids.push(await KN.noteImg.add(new File([await new Promise((ok) => cv.toBlob(ok, "image/jpeg", .9))], "a.jpg", { type: "image/jpeg" })));
      }
      const n = { ...KN.notes.draft(), title: "三枚", body: ids.map((x) => `![](img:${x})\n${"行\n".repeat(14)}`).join("") };
      KN.notes.put(n);
      await KN.notes.flush();
      return { id: n.id, ids };
    });
    await p2.waitForFunction(() => !document.querySelector(".sheet"));
    await p2.evaluate((i) => KN.screens.notes.open(i), trio.id);
    await p2.waitForFunction((q) => document.querySelectorAll(q).length === 3 && !document.querySelector(".sheet.is-note").getAnimations().length, frame);
    /** いま見ている絵が何枚目か・置かれた所と、空いている額。 */
    const seen = () => p2.evaluate(([q, ids]) => {
      const all = [...document.querySelectorAll(".pz .pz-img")], r = all[0] && all[0].getBoundingClientRect(), fr = [...document.querySelectorAll(q)];
      return { n: all.length, at: all.map((x) => ids.findIndex((id) => KN.noteImg.known(id).url === x.src)), x: r && Math.round(r.left + r.width / 2), w: r && Math.round(r.width),
        空: fr.map((f, i) => (getComputedStyle(f.querySelector("img")).opacity === "0" ? i : -1)).filter((i) => i >= 0) };
    }, [frame, trio.ids]);
    await p2.evaluate((q) => document.querySelector(q).click(), frame);
    await p2.waitForSelector(".pz.is-on");
    await rest();
    await slide([330, 440], [230, 440], 8, 200);
    const peek = await seen();
    await touch("touchEnd", []);
    await rest();
    const stay = await seen();
    t.check("写真：横へ少し引くと隣がのぞき、離すと戻る", peek.n === 2 && peek.at.join() === "0,1" && peek.x < 214 - 80 && stay.n === 1 && stay.at.join() === "0" && stay.x === 214 && stay.空.join() === "0", JSON.stringify([peek, stay]));
    await slide([330, 440], [150, 440], 6);
    await touch("touchEnd", []);
    await rest();
    const two2 = await seen();
    t.check("写真：左へ払うと次の絵へ（空く額も移る）", two2.n === 1 && two2.at.join() === "1" && two2.x === 214 && two2.空.join() === "1", JSON.stringify(two2));
    await tap(214, 440);
    await tap(214, 440, 120);
    await rest();
    await slide([330, 440], [150, 440], 6, 200);
    await touch("touchEnd", []);
    await rest();
    const kept = await seen();
    t.check("写真：広げているあいだは隣へ移らない", kept.n === 1 && kept.at.join() === "1" && kept.w > 428, JSON.stringify(kept));
    await tap(214, 440);
    await tap(214, 440, 120);
    await rest();
    await slide([110, 440], [290, 440], 6);
    await touch("touchEnd", []);
    await rest();
    const one = await seen();
    await slide([110, 440], [290, 440], 6);
    const wall = await seen();
    await touch("touchEnd", []);
    await rest();
    t.check("写真：右へ払うと前の絵へ。端はゴム", one.at.join() === "0" && wall.n === 1 && wall.x > 214 && wall.x < 214 + 120 && (await seen()).at.join() === "0", JSON.stringify([one, wall]));
    /* 着く前に続けて払うと、二枚先まで。 */
    for (let i = 0; i < 2; i++) { await slide([330, 440], [150, 440], 6); await touch("touchEnd", []); }
    await rest();
    const third = await seen();
    t.check("写真：続けて払うと、そのぶん先へ", third.n === 1 && third.at.join() === "2" && third.空.join() === "2", JSON.stringify(third));
    await slide([214, 420], [230, 640]);
    await touch("touchEnd", []);
    await p2.waitForFunction(() => !document.querySelector(".pz") && !document.querySelector(".sheet.is-pic"));
    const last = await p2.evaluate((q) => { const f = [...document.querySelectorAll(q)][2], r = f.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, op: getComputedStyle(f.querySelector("img")).opacity }; }, frame);
    t.check("写真：閉じると、移った先の額が見える所にある", last.op === "1" && last.top >= 0 && last.bottom <= 879, JSON.stringify(last));
    t.check("写真：エラーは出ない", e2.length === 0, e2.join(" / "));
    await b2.close();
  }

  t.done();
})().catch((e) => { console.error(e); process.exit(1); });
