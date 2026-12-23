/* =========================================================
   くらしノート — 控えを部品で持つ（案C。docs/storage.md「控えを部品で持つ」）

   自動の控え一件は記録まるごと（約1,000万字）で、6,000万字の頭打ちに6件しか入らなかった。
   日記の一日・ノート一件・やること一件・からだの一件・ほかの鍵まるごとを「部品」にし、
   中身の印（SHA-256）で引いて、同じ中身は大きな保存場所に一度だけ置く。

   部品の形（棚 `snapParts`、`{ h, v }`）：
     j  記録の一かけら（JSON の字）
     o  鍵の並び `[[鍵, 印], …]`（字にした順のまま）
     a  配列：かたまりの印の並び。c はそのかたまり（要素の印の並び）
   印は `種類 + 字数(36進) + "." + SHA-256(種類 ":" 中身)`。字数が印にあるので、中身を読まずに量れる。
   かたまりの切れ目は要素の印で決める（途中に一件足しても、ほかのかたまりは同じ印のまま）。

   **組み直した字は、JSON.stringify(記録) と一字違わず同じ**（restore-drill 5）。ここは読み書きしない——
   読むのは呼ぶ側（backup.js）が渡す `read`。
   ========================================================= */
(function () {
  "use strict";

  const KN = (window.KN = window.KN || {});
  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const NODE = { o: 1, a: 1, c: 1 };
  const CHUNK_MAX = 256;
  let enc = null;
  try { enc = new TextEncoder(); } catch (err) { enc = null; }

  function usable() {
    try { return !!(enc && window.crypto && crypto.subtle && crypto.subtle.digest); } catch (err) { return false; }
  }

  async function sha(s) {
    const b = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)));
    let out = "";
    for (let i = 0; i < b.length; i += 3) {
      const n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
      out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63]
        + (i + 1 < b.length ? B64[(n >> 6) & 63] : "") + (i + 2 < b.length ? B64[n & 63] : "");
    }
    return out;
  }
  const keyOf = async (t, v) => t + v.length.toString(36) + "." + (await sha(t + ":" + v));
  /** 印から、その部品の字数（読まずに）。 */
  const sizeOf = (h) => parseInt(h.slice(1, h.indexOf(".")), 36) || 0;
  const isNode = (h) => !!NODE[h[0]];
  const cut = (h) => B64.indexOf(h[h.indexOf(".") + 1]) % 32 === 0;

  /* 割り方。書いていない鍵は丸ごと一つ。 */
  const OBJ = (keys, any) => ({ obj: keys || {}, any: any || null });
  const ARR = (el) => ({ arr: true, el: el || null });
  const STATE = OBJ({ archive: OBJ({ days: ARR() }), todos: ARR(), diet: OBJ({}, ARR()) });
  const BOOK = OBJ({ notes: ARR() });
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  /* 前に取ったときの印（中身 → 印）。同じ中身は数え直さない。 */
  let memo = { j: new Map(), o: new Map(), a: new Map(), c: new Map() };

  /* ゆっくり割る（opts.gentle。起動4秒後の温めだけ）：見えている間は、配列の要素を SLICE_MS ごとに区切って主の糸をあける
     （押す・描くを先に。一息だと CPU 4倍で 0.27秒止まった）。隠れたら息をつかず全速——離れる前の控えは同じ鎖（backup.js の
     chain）の後ろで温めを待つので。息は MessageChannel（setTimeout は隠れると1秒に間引かれ、requestAnimationFrame は止まる）。
     区切るあいだに記録が書かれうるので、**ゆっくりの答えは一つの時点の記録ではない**——控えを取る道では使わない
     （温めは答えを捨て、覚え（中身 → 印。中身ごとに正しい）だけを残す）。 */
  const SLICE_MS = 8;
  /* 離れる（pagehide。読み直し・ほかの頁へ）のも、隠れるのと同じに全速——読み直しは見えたまま離れる。戻れば（pageshow）また。 */
  let leaving = false;
  window.addEventListener("pagehide", () => { leaving = true; });
  window.addEventListener("pageshow", () => { leaving = false; });
  const breathe = () => new Promise((resolve) => {
    if (typeof MessageChannel !== "function") { setTimeout(resolve, 0); return; }
    const ch = new MessageChannel();
    ch.port1.onmessage = () => { ch.port1.close(); ch.port2.close(); resolve(); };
    ch.port2.postMessage(0);
  });

  /**
   * 記録（とノート帳）を部品に割る（約束で）。
   * `{ root, nroot, text, notes, put }`——text は JSON.stringify(state) と同じ字、put は印 → 中身（全部品）。
   * opts.gentle：上の「ゆっくり割る」（答えは捨てる道だけ）。無ければ葉の字はみな呼んだ一続きの中で取る（一つの時点）。
   */
  async function split(state, book, opts) {
    const now = { j: new Map(), o: new Map(), a: new Map(), c: new Map() };
    const put = new Map();
    const gentle = !!(opts && opts.gentle);
    let until = gentle ? performance.now() + SLICE_MS : Infinity;
    /* 見えていて、区切りの時間を使い切ったか。一息つくのはそのときだけ（区切りの中に await を挟むと、
       仕事は同じ task のまま microtask で続き、主の糸はあかない）。 */
    const due = () => performance.now() >= until && !leaving && document.visibilityState !== "hidden";
    const key = async (t, v) => {
      let h = now[t].get(v) || memo[t].get(v);
      if (!h) h = await keyOf(t, v);
      now[t].set(v, h);
      put.set(h, v);
      return h;
    };
    const part = async (x, spec) => {
      if (spec && spec.obj && x && typeof x === "object" && !Array.isArray(x)) {
        const ks = Object.keys(x);
        const subs = await Promise.all(ks.map((k) => part(x[k], own(spec.obj, k) ? spec.obj[k] : spec.any)));
        const pairs = [];
        const texts = [];
        ks.forEach((k, i) => {
          if (!subs[i]) return;   // undefined・関数は JSON.stringify と同じく書かない
          pairs.push([k, subs[i].h]);
          texts.push(JSON.stringify(k) + ":" + subs[i].s);
        });
        return { h: await key("o", JSON.stringify(pairs)), s: "{" + texts.join(",") + "}" };
      }
      if (spec && spec.arr && Array.isArray(x)) {
        const jobs = [];
        for (let i = 0; i < x.length; i++) {
          /* 一息に割る道は await を挟まない（葉の字を呼んだ一続きの中で取る＝一つの時点）。 */
          if (gentle && due()) { await breathe(); until = performance.now() + SLICE_MS; }
          jobs.push(part(x[i], spec.el).then((r) => r || part(null, null)));
        }
        const subs = await Promise.all(jobs);
        const chunks = [];
        let cur = [];
        subs.forEach((r) => {
          cur.push(r.h);
          if (cur.length >= CHUNK_MAX || cut(r.h)) { chunks.push(cur); cur = []; }
        });
        if (cur.length) chunks.push(cur);
        const hs = await Promise.all(chunks.map((c) => key("c", JSON.stringify(c))));
        return { h: await key("a", JSON.stringify(hs)), s: "[" + subs.map((r) => r.s).join(",") + "]" };
      }
      const s = JSON.stringify(x);
      if (s === undefined) return null;
      return { h: await key("j", s), s };
    };
    const top = await part(state, STATE);
    const nb = book ? await part(book, BOOK) : null;
    memo = now;
    return { root: top.h, nroot: nb ? nb.h : null, text: top.s, notes: nb ? nb.s : null, put };
  }

  /** 部品の中の印（節だけ。j は無い）。読めない形なら例外。 */
  function kids(h, v) {
    const t = h[0];
    if (t === "o") return JSON.parse(v).map((p) => p[1]);
    if (t === "a" || t === "c") return JSON.parse(v);
    return [];
  }

  const fail = (code, msg, bad) => {
    const err = new Error(msg);
    err.code = code;
    if (bad) err.bad = bad;
    return err;
  };

  /**
   * 印から字を組み直す（約束で）。`read(印の並び)` は Map（印 → 中身。無ければ入れない）を返す約束。
   * 欠けた部品は code "part-missing"、印が合わない部品は code "part-bad"（err.bad に印の並び）。
   */
  async function build(root, read) {
    const got = new Map();
    let level = [root];
    while (level.length) {
      const want = [...new Set(level)].filter((h) => !got.has(h));
      if (!want.length) break;
      const m = await read(want);
      const missing = want.filter((h) => typeof m.get(h) !== "string");
      if (missing.length) throw fail("part-missing", `バックアップの分割データが${missing.length}件不足しています`);
      const keys = await Promise.all(want.map((h) => keyOf(h[0], m.get(h))));
      const bad = want.filter((h, i) => keys[i] !== h);
      if (bad.length) throw fail("part-bad", `バックアップの分割データが${bad.length}件、一致しません`, bad);
      const next = [];
      want.forEach((h) => {
        got.set(h, m.get(h));
        if (isNode(h)) kids(h, m.get(h)).forEach((k) => next.push(k));
      });
      level = next;
    }
    const text = (h) => {
      const v = got.get(h);
      const t = h[0];
      if (t === "o") return "{" + JSON.parse(v).map((p) => JSON.stringify(p[0]) + ":" + text(p[1])).join(",") + "}";
      if (t === "a") {
        const out = [];
        JSON.parse(v).forEach((c) => JSON.parse(got.get(c)).forEach((e) => out.push(text(e))));
        return "[" + out.join(",") + "]";
      }
      return v;
    };
    return text(root);
  }

  /** まだ一度も割っていない（印の覚えが空）。 */
  const cold = () => memo.j.size === 0;

  KN.snapParts = { usable, split, build, kids, sizeOf, isNode, cold };
})();
