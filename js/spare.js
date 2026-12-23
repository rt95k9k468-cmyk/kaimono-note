/* =========================================================
   くらしノート — 予備（三つ目の置き場。保4、shots/ho4-plan-2026-12-19.md・docs/storage.md「予備」）

   記録まるごと（日記の本文・過去のやること・からだの過去・ノート）を、日に一度 Cache Storage へ。
   IndexedDB の入れ物が壊れた・消えた日の退路。サイトのデータごと消えた日は一緒に消える（そこは端末の外だけ）。

   - 中身は Dropbox と同じ（store.exportJSON の字下げなし。資格情報の URL は載らない）を gzip に。
   - 名前は kurashi-spare（sw.js の activate が消す kaimono-note-*・kurashi-season-* の外）。鍵はローカルの日。
   - 新しいほうから KEEP 件。書けて読み戻して大きさが合ってから古いのを外す。
   - localStorage・IndexedDB には一字も書かない。記録は読むだけ。戻すのは settings-backup の restoreText。
   - 書くのは見えているときだけ（WebKit は隠れた頁の書き込みを途中で止めうる）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const store = KN.store;
  const { dayKey } = KN.util;

  const NAME = "kurashi-spare";
  const KEEP = 3;
  const DELAY = 30e3;   // 開いて・前に出てきてから（起動の重い仕事と重ねない）
  const DAY_RE = /\/kurashi-spare\/(\d{4}-\d{2}-\d{2})\.json$/;

  let known = [];   // [{ day, url, at, bytes, raw }] 新しい順
  let readyP = null;
  let chain = Promise.resolve();
  let timer = null;

  const can = () => typeof caches !== "undefined" && !!caches && typeof caches.open === "function";
  const urlOf = (day) => new URL(`kurashi-spare/${day}.json`, document.baseURI).href;

  async function scan() {
    if (!can() || !(await caches.has(NAME))) { known = []; return known; }
    const box = await caches.open(NAME);
    const out = [];
    for (const req of await box.keys()) {
      const m = DAY_RE.exec(req.url);
      const res = m && (await box.match(req));
      if (!res) continue;
      out.push({ day: m[1], url: req.url, at: res.headers.get("x-kn-at") || "",
        bytes: Number(res.headers.get("x-kn-bytes")) || 0, raw: Number(res.headers.get("x-kn-raw")) || 0 });
    }
    known = out.sort((a, b) => b.day.localeCompare(a.day));
    return known;
  }

  function ready() {
    return readyP || (readyP = scan().catch(() => { known = []; return known; }));
  }

  async function gzip(text) {
    if (typeof CompressionStream !== "function") return new TextEncoder().encode(text);
    try {
      return new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
    } catch (err) { return new TextEncoder().encode(text); }
  }

  async function unpack(buf) {
    const b = new Uint8Array(buf);
    if (b[0] === 0x1f && b[1] === 0x8b) {
      return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
    }
    return new TextDecoder().decode(b);
  }

  /* 書かない日（よい控えを悪い中身で押し出さない。dropbox.js の run と同じ門）。書いてよければ null。 */
  async function stop() {
    if (store.replica && store.replica()) return "other";
    if (KN.backup && KN.backup.lost) {
      await KN.backup.checked();
      if (KN.backup.lost()) return "held";
    }
    if (KN.diaryIdb && KN.diaryIdb.ready) { try { await KN.diaryIdb.ready(); } catch (err) { /* 下で見る */ } }
    const days = (store.get().archive || {}).days || [];
    if (store.memoOut && days.some(store.memoOut)) return "held";
    const outs = [[KN.todoPast, () => (store.todoOut ? store.todoOut().length : 0)],
      [KN.dietPast, () => (store.dietOut ? store.dietOut().length : 0)]];
    for (const [mod, left] of outs) {
      if (!left()) continue;
      if (mod) { try { await mod.ready(); } catch (err) { /* 下で見る */ } }
      if (left()) return "held";
    }
    if (KN.notes) {
      try { await KN.notes.ready(); } catch (err) { return "held"; }   // ノートの無い中身で押し出さない
    }
    return null;
  }

  async function once(opt) {
    if (!can()) return "none";
    const day = opt.day || dayKey(new Date());
    await ready();
    if (known.some((x) => x.day === day)) return "same";
    const why = await stop();
    if (why) return why;
    const extra = KN.notes ? KN.notes.forExport() : {};
    const book = extra && extra.noteBook;
    if (store.isBlank(store.get()) && !(book && book.notes && book.notes.length)) return "empty";
    const at = new Date().toISOString();
    const text = store.exportJSON(at, extra, true);
    const bytes = await gzip(text);
    const url = urlOf(day);
    const res = () => new Response(new Blob([bytes]), { headers: {
      "content-type": "application/octet-stream", "x-kn-at": at, "x-kn-bytes": String(bytes.length), "x-kn-raw": String(text.length) } });
    const box = await caches.open(NAME);
    try {
      await box.put(url, res());
    } catch (err) {
      /* 容量で断られたら、いちばん古い一件を外して一度だけ。よい控えを一件は残す。 */
      if (known.length < 2) throw err;
      await box.delete(known[known.length - 1].url);
      await box.put(url, res());
    }
    const back = await box.match(url);
    const size = back ? (await back.blob()).size : -1;
    if (size !== bytes.length) {
      await box.delete(url);
      await scan();
      throw new Error(`保存後のサイズが一致しません（${size}/${bytes.length}）`);
    }
    await scan();
    for (const x of known.slice(KEEP)) await box.delete(x.url);
    await scan();
    return "kept";
  }

  /** 今日の分が無ければ書く。返り値は "kept"・"same"・"held"・"empty"・"other"・"none"。一つずつ。
      `day` は試験の口（その日として書く）。 */
  function run(opt) {
    const p = chain.then(() => once(opt || {}));
    chain = p.catch(() => {});
    return p;
  }

  function fail(err) {
    if (KN.errlog) KN.errlog.note("spare", `予備を保存できませんでした：${String((err && err.message) || err)}`, { file: "spare.js" });
  }

  /** 選んだ日の中身（字）。 */
  async function read(day) {
    await ready();
    const hit = known.find((x) => x.day === day);
    const box = can() && (await caches.open(NAME));
    const res = box && (await box.match(hit ? hit.url : urlOf(day)));
    if (!res) throw new Error("予備のバックアップが見つかりませんでした");
    return unpack(await res.arrayBuffer());
  }

  /** その場で返る（新しい順）。 */
  const list = () => known.map((x) => ({ day: x.day, at: x.at, bytes: x.bytes, raw: x.raw }));

  /** 困ったときの記録の一行（数と大きさだけ）。 */
  function text() {
    if (!can()) return "予備：Cache Storage を使用できません";
    const top = known[0];
    if (!top) return "予備：なし";
    const mb = (n) => `${(n / 1048576).toFixed(1)}MB`;
    return `予備：${known.length}件・最新 ${top.at || top.day}・${mb(top.bytes)}（元 ${Math.round(top.raw / 1e4)}万文字）`;
  }

  function later(ms) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (document.visibilityState === "visible") run().catch(fail);
    }, ms);
  }

  if (can()) {
    ready();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") { clearTimeout(timer); timer = null; return; }
      if (!known.some((x) => x.day === dayKey(new Date()))) later(DELAY);
    });
    later(DELAY);
  }

  KN.spare = { NAME, KEEP, run, read, list, ready, text };
})();
