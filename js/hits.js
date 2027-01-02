/* =========================================================
   当たった字を、着いた先で見せる（docs/screens-nav.md「ぜんぶをさがす」）

   さがすの行を押して着いた所（日記・ノート・食事・用事）と、ノートの中をさがす（screen-notes.js）が使う。
   字の印は CSS の ::highlight で付け、中の要素には触れない（持たない端末では印が出ないだけで、送りと光は同じ）。
   ========================================================= */
(function () {
  "use strict";

  const KN = (window.KN = window.KN || {});
  const U = KN.util;

  const ALL = "kn-hit", NOW = "kn-hit-now";
  /* 字の行の器。ここが替われば別の行（行をまたいだ字は、ほかに当たりが無いときだけ拾う）。 */
  const LINE = "[data-line], p, li, td, div";
  const SKIP = '[aria-hidden="true"], svg';

  /* 畳みは空白を落とし、㍑→リットルのように増えもするので、一字ずつ畳んで元の場所を控える。 */
  const one = new Map();
  const foldOne = (c) => {
    let f = one.get(c);
    if (f === undefined) { f = U.foldKana(c); one.set(c, f); }
    return f;
  };

  /** el の字を畳んで一本に。at[i] は i 字目の元の所 [節, 頭, 終わり]。行の変わり目は "\n"（at は null）。 */
  function read(el) {
    const at = [];
    let s = "", was = null;
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement, skip = p.closest(SKIP);
      if (skip && skip !== el && el.contains(skip)) continue;
      const line = p.closest(LINE);
      if (was && line !== was) { s += "\n"; at.push(null); }
      was = line;
      const t = n.data;
      for (let i = 0; i < t.length;) {
        let j = i + (/[\ud800-\udbff]/.test(t[i]) ? 2 : 1);
        while (j < t.length && /[\u3099\u309a\uff9e\uff9f]/.test(t[j])) j++;   // 濁点が別の字（ｶﾞ）
        const f = t[i] === "\n" ? "\n" : foldOne(t.slice(i, j));
        for (let k = 0; k < f.length; k++) at.push(f === "\n" ? null : [n, i, j]);
        s += f;
        i = j;
      }
    }
    return { s, at };
  }

  function pick(s, at, qs) {
    const out = [];
    qs.forEach((q) => { for (let i = s.indexOf(q); i >= 0; i = s.indexOf(q, i + q.length)) out.push([i, i + q.length]); });
    out.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    let end = 0;
    return out.filter(([a, b]) => a >= end && (end = b)).map(([a, b]) => {
      const r = document.createRange();
      r.setStart(at[a][0], at[a][1]);
      r.setEnd(at[b - 1][0], at[b - 1][2]);
      return r;
    });
  }

  /** el の中の、raw に当たる所（Range の並び。当て方はさがすと同じ `KN.yomi.alts`）。 */
  function ranges(el, raw) {
    const qs = KN.yomi.alts(raw).filter(Boolean);
    if (!el || !qs.length) return [];
    const { s, at } = read(el), xs = pick(s, at, qs);
    return xs.length || !s.includes("\n") ? xs : pick(s.replace(/\n/g, ""), at.filter(Boolean), qs);
  }

  const can = () => !!(window.Highlight && window.CSS && CSS.highlights);
  /** みなに薄い印、now に濃い印。 */
  function paint(list, now) {
    if (!can()) return;
    const set = (name, xs) => { if (xs.length) CSS.highlights.set(name, new Highlight(...xs)); else CSS.highlights.delete(name); };
    set(ALL, list.filter((r) => r !== now));
    set(NOW, now ? [now] : []);
  }
  const clear = () => paint([], null);

  /** 送る器：いちばん近い、縦に送れる親。 */
  function scroller(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return n;
    }
    return null;
  }

  /** x（Range か要素）を読みやすい高さ（上から三割）へ。もう見えていれば動かさない。 */
  function bring(x, sc) {
    if (!sc) return;
    const q = x.getBoundingClientRect(), b = sc.getBoundingClientRect(), y = q.top - b.top, held = parseFloat(getComputedStyle(sc).scrollPaddingTop) || 0;   // 上に留まる見出しの丈
    if (y > Math.max(b.height * 0.18, held) && y + Math.min(q.height, 60) < b.height * 0.7) return;
    sc.scrollTop += y - Math.max(b.height * 0.3, held);
  }

  /** 一度だけ光る：字の上に箱を重ね、縮みながら消える（送れば、置いていかれる前に消す）。wide は行まるごと。 */
  function pop(x, wide) {
    if (KN.motion.still()) return;
    const boxes = [...x.getClientRects()].filter((q) => q.width > 1 && q.height > 1).slice(0, 3).map((q) => {
      const i = document.createElement("i");
      i.className = `kn-hit-pop${wide ? " is-wide" : ""}`;
      i.setAttribute("aria-hidden", "true");
      i.style.cssText = `left:${q.left - 2}px;top:${q.top - 1}px;width:${q.width + 4}px;height:${q.height + 2}px`;
      document.body.append(i);
      return i;
    });
    if (!boxes.length) return;
    const off = () => { boxes.forEach((i) => i.remove()); window.removeEventListener("scroll", off, true); };
    window.addEventListener("scroll", off, true);
    boxes[0].addEventListener("animationend", off);
  }

  /** el の中の当たりへ着く：一つ目まで送り、みなに印、一つ目を一度だけ光らせる。印は、次にどこかを押すと消える。返すのは当たりの数。 */
  function land(el, raw) {
    const xs = ranges(el, raw);
    if (!xs.length) return 0;
    const sc = scroller(el);
    bring(xs[0], sc);
    paint(xs, xs[0]);
    /* 送りの知らせ（scroll）は次のコマの頭に来るので、光らせるのはそのあと。iPhone は差しこんだばかりの器への送りを落とすことがあるので、もう一度見る。 */
    requestAnimationFrame(() => { bring(xs[0], sc); requestAnimationFrame(() => pop(xs[0])); });
    document.addEventListener("click", clear, { capture: true, once: true });
    return xs.length;
  }
  /** 字の無い当たり（用事の行・お酒の枠）：行まで送って、行ごと一度光らせる。 */
  function flash(el) {
    if (!el) return;
    const sc = scroller(el);
    bring(el, sc);
    requestAnimationFrame(() => { bring(el, sc); requestAnimationFrame(() => pop(el, true)); });
  }

  KN.hits = { ranges, paint, clear, bring, pop, land, flash, scroller };
})();
