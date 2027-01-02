/* =========================================================
   くらしノート — 描き直しても、変わらない物は残す（docs/motion.md「変わらない物は残す」）

   席は、毎回あたらしい紙を組む。ここが前の紙と見比べ、**まったく同じ姿の物は前の物のまま**、違う物だけを差し替える。
   送っている器・触っている行・動いている絵が、よその一件の書き込みで別の物にならない。

   残してよいのは、姿（字・札・欄の値）が同じで、しかも**手（click ほか）が古い記録を持っていない**物だけ。
     row(li, …材料)  … 一つの行。材料は、その行の手が持つ記録そのもの（同じ物かを見る）。手が何も持たなければ空でよい。
     copy(li, …材料) … 材料が写し（組むたびに新しい物）のとき。中身の字で見る。
     live(li, 引く)  … 手が自分で書き換える控えを持つとき（手順の✓）。材料の並びは、見比べる拍に引く。
     like(li, 行)    … 別の行と同じ材料（升と、その下に開く枠）。
     loose(li, …名) … 組んだあとに付く札（畳み・長さを測った印）。見比べるとき数えない。"*" は中身ごと（あとから入る写真）。
     box(el, now)    … 行を入れる器。器は残して、中だけ見比べる。**中の物どうしが、お互いを手に持たないこと**。
                       器の手が要る新しい材料は now に置き、手は KN.keep.now(el) で読む（組むたびに新しくなる）。
     boxes(el, css)  … el と、中の css に当たる物をみな器に。
   どれとも名乗らない物は、手が一つも付いていなければ残し、付いていれば丸ごと新しい物に替える——名乗り忘れは害にならない。
   記録が一つも動いていない拍（席へ戻った・時計）は、手の材料も同じなので、名乗っていなくても姿だけで見る。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const PAD = "FEEL-PAD";      // 震えの仕掛けが入れた物（js/feel.js）。姿に数えない
  const LOOK = 24;             // 抜けた行を、何件先まで探すか

  /* 手の付いた物。組んだあとから付く手もあるので、いつも控える。 */
  const heard = new WeakSet(), listen = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (...a) {
    if (this instanceof Element) heard.add(this);
    return listen.apply(this, a);
  };

  const rows = new WeakMap(), boxes = new WeakMap(), stamps = new WeakMap(), lax = new WeakMap();
  const row = (el, ...of) => { rows.set(el, of); return el; };
  const copy = (el, ...of) => row(el, JSON.stringify(of));
  const like = (el, of) => { rows.set(el, rows.get(of)); return el; };
  const live = (el, of) => { rows.set(el, of); return el; };
  const stuff = (el) => { const m = rows.get(el); return typeof m === "function" ? m() : m; };
  const box = (el, now) => { boxes.set(el, { now }); return el; };
  const now = (el) => (boxes.get(el) || {}).now;
  function wrap(el, css) { for (const x of [el, ...el.querySelectorAll(css)]) if (!boxes.has(x)) box(x); return el; }
  /** el の中で、組んだあとに付く札（測って付ける・押して開く）。名（class か属性）を言うと、姿に数えず、前の物の付き方のまま残す。 */
  const loose = (el, ...names) => { lax.set(el, new Set(names)); return el; };
  const alike = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  /* ---------------- 姿が同じか ---------------- */

  const split = (s) => String(s || "").split(/\s+/).filter(Boolean);
  /** 姿に数えない class：動きの札（m-◯◯・is-arriving。入ってくる動きは一度だけ）と、loose の名。 */
  const still = (k, L) => k.startsWith("m-") || k === "is-arriving" || !!(L && L.has(k));
  const words = (s, L) => split(s).filter((k) => !still(k, L)).sort().join(" ");
  /** style の字。動きが書く分（行の滑り・払い）は数えない——数えると、滑っている途中の行が跳ぶ。 */
  const MOVE = /^(transition|animation|transform)/;
  const drawn = (el) => { let t = ""; for (const k of el.style) if (!MOVE.test(k)) t += `${k}:${el.style.getPropertyValue(k)};`; return t; };
  const dressed = (o, n, L) => o.getAttribute("style") === n.getAttribute("style") || !!(L && L.has("style")) || drawn(o) === drawn(n);
  /** 数えない札（震えの印・loose の名）。class は words、style は dressed で見る。 */
  const blank = (a, L) => a.name === "class" || a.name === "style" || a.name === "feel" || !!(L && L.has(a.name));
  function sameFace(o, n, L) {
    const c = o.getAttribute("class"), d = n.getAttribute("class");
    if ((c !== d && words(c, L) !== words(d, L)) || !dressed(o, n, L)) return false;
    let k = 0;
    for (const a of o.attributes) if (!blank(a, L)) { if (n.getAttribute(a.name) !== a.value) return false; k++; }
    for (const a of n.attributes) if (!blank(a, L)) k--;
    return !k && !("value" in o && o.value !== n.value) && !("checked" in o && o.checked !== n.checked);
  }
  const past = (n) => { while (n && n.nodeName === PAD) n = n.nextSibling; return n; };

  /** o を、新しく組んだ n の代わりにそのまま残せるか。quiet … 記録が動いていない。mine … 手は、外の行が受け持つ。L … 数えない名。 */
  function same(o, n, quiet, mine, L) {
    if (o.nodeName !== n.nodeName) return false;
    if (o.nodeType !== 1) return o.data === n.data;
    if (o.nodeName === "CANVAS") return !!quiet;
    L = lax.get(n) || L;
    if (!quiet) {
      const a = stuff(o), b = stuff(n);
      if (a || b) { if (!a || !b || !alike(a, b)) return false; mine = true; }
      else if (!mine && (heard.has(o) || heard.has(n)) && !(boxes.has(o) && boxes.has(n))) return false;
    }
    if (!sameFace(o, n, L)) return false;
    if (lax.has(n) && lax.get(n).has("*")) return true;
    let p = past(o.firstChild), q = past(n.firstChild);
    while (p && q) { if (!same(p, q, quiet, mine, L)) return false; p = past(p.nextSibling); q = past(q.nextSibling); }
    if (p || q) return false;
    if (boxes.has(o) && boxes.has(n)) boxes.get(o).now = now(n);   // 姿が同じでも、器の材料は新しいほう
    return true;
  }

  /* ---------------- 違う物だけを差し替える ---------------- */

  /** 器の見分け：札の名・動きの印（is-・has-・m-）を除いた class・中身の名（data-id ほか）。並ぶ器には、どれか名を付けること。 */
  const NAMES = ["id", "key", "k", "date", "day", "ym", "group", "shelf", "flip"];
  const kind = (e) => [e.nodeName, split(e.getAttribute("class")).filter((k) => !/^(is|has|m)-/.test(k)).sort().join("."),
    e.dataset[NAMES.find((k) => e.dataset[k])] || e.id || e.getAttribute("aria-label") || ""].join("#");

  let hand = null;   // 打っている欄と、その代わり（下の swap）
  /** host の中を news に。同じ物は前の物のまま（動かさない）、違う物だけ入れ替える。news は並びごと渡す。 */
  function kids(host, news, quiet) {
    const olds = [...host.childNodes].filter((n) => n.nodeName !== PAD), kept = new Set(), plan = [];
    let p = 0;
    for (const n of news) {
      let hit = null;
      for (let k = p; k < Math.min(olds.length, p + LOOK) && !hit; k++) {
        const o = olds[k];
        if (o.nodeType !== n.nodeType) continue;
        if (same(o, n, quiet)) hit = o;
        else if (boxes.has(o) && boxes.has(n) && kind(o) === kind(n)) { into(o, n, quiet); hit = o; }
        if (hit) { kept.add(hit); p = k + 1; }
      }
      plan.push(hit || n);
    }
    let next = null;
    for (const x of plan.reverse()) { if (!kept.has(x)) host.insertBefore(x, next); next = x; }
    const gone = olds.filter((o) => !kept.has(o));
    /* 打っている欄ごと入れ替わるなら、前の欄を外す前に新しい欄へ移る（外してから移すと、iPhone は鍵盤を下げる）。 */
    if (hand && hand.to.isConnected && gone.some((g) => g.contains(hand.from))) {
      hand.to.focus({ preventScroll: true });
      try { hand.to.setSelectionRange(hand.s, hand.e); } catch (_) { /* 選べない種類の欄 */ }
      hand = null;
    }
    gone.forEach((g) => g.remove());
    return host;
  }
  function into(o, n, quiet) {
    const L = lax.get(n), c = o.getAttribute("class"), d = n.getAttribute("class");
    if (words(c, L) !== words(d, L)) o.className = [...split(d).filter((k) => !still(k, L)), ...split(c).filter((k) => still(k, L))].join(" ");
    if (!dressed(o, n, L)) { if (n.hasAttribute("style")) o.setAttribute("style", n.getAttribute("style")); else o.removeAttribute("style"); }
    for (const a of [...o.attributes]) if (!blank(a, L) && !n.hasAttribute(a.name)) o.removeAttribute(a.name);
    for (const a of n.attributes) if (!blank(a, L) && o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
    boxes.get(o).now = now(n);
    kids(o, [...n.childNodes], quiet);
  }

  /** いまの記録の版。記録・日が一つも動いていなければ同じ字（more … 記録の外の材料）。 */
  const stamp = (more) => [KN.store.version(), KN.store.replaced(), KN.util.todayKey(), more].join("|");

  /** 前の紙 old を、いま組んだ fresh の姿に。old をそのまま使えれば "still"（記録も動いていない）か "kept"（fresh は捨てる）、使えなければ
      false（呼んだ側が fresh を置く）。
      もう居る紙には mark を付けておく（記録が動いていないかを、次に見るため）。打っている欄は、字とカーソルごと持ち越す。 */
  function swap(old, fresh, more) {
    const at = stamp(more), quiet = !!old && stamps.get(old) === at;
    stamps.set(fresh, at);
    if (!old || !boxes.has(old) || !boxes.has(fresh) || kind(old) !== kind(fresh)) return false;
    const a = document.activeElement, js = a && old.contains(a) && a.matches("input, textarea") && [...a.classList].find((c) => c.startsWith("js-"));
    const to = js && fresh.querySelectorAll(`.${js}`)[[...old.querySelectorAll(`.${js}`)].indexOf(a)];
    if (to) { if (to.value !== a.value) to.value = a.value; hand = { from: a, to, s: a.selectionStart, e: a.selectionEnd }; }
    if (!same(old, fresh, quiet)) into(old, fresh, quiet);
    hand = null;
    stamps.set(old, at);
    return quiet ? "still" : "kept";
  }

  KN.keep = { row, copy, live, like, box, boxes: wrap, now, loose, kids, swap };
})();
