/* =========================================================
   ノートの書式の出し入れ（docs/notes.md「写す・貼る」）

   貼る：ほかのアプリの書式（text/html）を、本文の印に。見出し・箇条書き・番号・チェック・引用・表・太字・リンクだけで、
   色や大きさは持ちこまない。書式が一つも無ければ、素の字をそのまま（改行が書いたとおりなのはそちら）。
   写す：選んだ所の印を、ほかのアプリの書式に。素の字のほうは共有と同じ（「・」「1.」「□」）。
   ノートどうしは、本文の印のまま往復する（OWN）。
   ========================================================= */
(function () {
  "use strict";

  const KN = (window.KN = window.KN || {});
  const F = () => KN.noteFormat;
  const OWN = "application/x-kurashi-note";
  const LIST = ["bullet", "num", "task"];
  const kindOf = (line) => F().parse(line).kind;
  const plainKind = (line) => ["para", "blank"].includes(kindOf(line));

  /* ---------------- 貼る：HTML → 本文 ---------------- */

  const styleOf = (el) => String(el.getAttribute("style") || "").replace(/\s+/g, "").toLowerCase();
  const zero = (s) => /^0(\.0+)?(px|pt|em|rem|%)?$/.test(s);
  /** 段落の下に空きが無いか（純正メモ・Google ドキュメントは、一行が一つの <p> で空きは 0）。 */
  function tight(p) {
    const s = styleOf(p), all = /(?:^|;)margin:([^;]+)/.exec(s), m = (k) => (new RegExp(`margin-${k}:([^;]+)`).exec(s) || [])[1];
    if (m("top") || m("bottom")) return [m("top"), m("bottom")].every((x) => !x || zero(x));
    return !!all && /^(0(\.0+)?(px|pt|em)?)+$/.test(all[1]);
  }
  /** 貼りものの癖をならす（読み方は .enex と同じ `KN.noteImport.enml`）。 */
  function tidy(html) {
    const doc = new DOMParser().parseFromString(html, "text/html"), b = doc.body, cocoa = !!doc.querySelector('meta[content*="Cocoa"]');
    const each = (sel, f) => b.querySelectorAll(sel).forEach(f), open = (x) => x.replaceWith(...x.childNodes);
    each("script, style, title, noscript, template, button, svg, img, video, audio, iframe, [hidden]", (x) => x.remove());
    /* Google ドキュメントは全体を「太字でない <b>」で包む。見出しの中の太字は印を二重にしない。 */
    each("b, strong", (x) => { if (/font-weight:(normal|[1-5]00)/.test(styleOf(x)) || x.closest("h1, h2, h3, h4, h5, h6, th")) open(x); });
    each("input[type=checkbox], [role=checkbox]", (x) => { const t = doc.createElement("en-todo"); if (x.checked || x.hasAttribute("checked") || x.getAttribute("aria-checked") === "true") t.setAttribute("checked", "true"); x.replaceWith(t); });
    /* Word の箇条は <p> に印の字が付いているだけ。 */
    each('p[style*="mso-list"]', (p) => {
      const mark = [...p.querySelectorAll("span")].find((x) => /mso-list:ignore/.test(styleOf(x))), n = mark && /\d+/.exec(mark.textContent), deep = +(/level(\d)/.exec(styleOf(p)) || [0, 1])[1];
      if (mark) mark.remove();
      const li = doc.createElement("li"), wrap = doc.createElement(n ? "ol" : "ul");
      li.append(...p.childNodes);
      wrap.append(li);
      let top = wrap;
      for (let i = 1; i < deep; i++) { const o = doc.createElement("ul"); o.append(top); top = o; }
      p.replaceWith(top);
    });
    /* 箇条の中の一つ目の段落は、箇条の行そのもの（<li><p>…）。 */
    each("li", (li) => {
      const first = () => [...li.childNodes].find((n) => n.nodeType === 1 || (n.nodeType === 3 && n.data.trim()));
      for (let x = first(); x && x.nodeType === 1 && /^(p|div|label)$/.test(x.localName); x = first()) open(x);
    });
    /* 書いたままの行（<pre>）は、一行ずつ。字下げは控えの字で運ぶ（読む側が空白を詰めるので）。 */
    each("pre", (x) => x.replaceWith(...x.textContent.replace(/\n$/, "").split("\n").map((l) => { const d = doc.createElement("div"); d.textContent = l.replace(/^ +/, (s) => "\u0002".repeat(s.length)); if (!l.trim()) d.innerHTML = "<br>"; return d; })));
    /* 空きのある段落は、間に空の行（素の字のほうと同じ見え方）。 */
    if (!cocoa) each("p", (p) => { if (p.nextElementSibling && !p.closest("li, td, th, blockquote") && !tight(p)) p.after(Object.assign(doc.createElement("div"), { innerHTML: "<br>" })); });
    return b.innerHTML;
  }
  const rich = (md) => md.split("\n").some((l) => !plainKind(l) || /^\|.*\|$/.test(l) || F().marksOf(l).some((x) => x.kind !== "mark"));

  /** 貼る字。ノートから写したものは印のまま、書式のあるものは印に直し、ほかは素の字。 */
  function read(d) {
    const plain = (d.getData("text/plain") || "").replace(/\r\n?/g, "\n"), own = d.getData(OWN), html = d.getData("text/html") || "";
    if (own) return own;
    if (!html || rich(plain)) return plain;   // 素の字がもう印を持っている（Markdown を写した）なら、そちら
    let md = "";
    try { md = KN.noteImport.enml(tidy(html), { table: 0, crypt: 0 }).replace(/\u0001[^\u0001]*\u0001/g, "").replace(/\u0002/g, " "); } catch (_) { return plain; }
    return rich(md) ? md : plain;
  }

  /** v の from〜to に text を置く手（apply の形）。箇条や見出しは行の頭でしか効かないので、行の途中に貼るなら行を改める。
      一行だけなら、行の途中には中身だけを（文の中に「# 」が入らない）。 */
  function place(v, from, to, text) {
    const rows = text.split("\n"), head = v.slice(v.lastIndexOf("\n", from - 1) + 1, from), nl = v.indexOf("\n", to), tail = v.slice(to, nl < 0 ? v.length : nl);
    const first = F().parse(rows[0]), here = F().parse(head), empty = head.length > 0 && !here.text && LIST.includes(here.kind);   // 印だけの行
    if (rows.length === 1) { if (head && !plainKind(rows[0])) rows[0] = rows[0].slice(first.lead); }
    else if (empty && LIST.includes(first.kind)) from -= head.length;   // 空の箇条に箇条を貼る：貼ったほうの印で
    else if (head.trim() && !plainKind(rows[0])) rows.unshift("");
    let out = rows.join("\n");
    if (rows.length > 1 && tail.trim() && !plainKind(rows[rows.length - 1])) out += "\n";
    return { from, to, text: out, s: from + out.length, e: from + out.length };
  }

  /* ---------------- 写す：本文 → HTML ---------------- */

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  function inline(t) {
    let out = "", at = 0;
    const bare = (s) => { let o = "", i = 0; F().bares(s).forEach((u) => { o += `${esc(s.slice(i, u.a))}<a href="${esc(u.href)}">${esc(s.slice(u.a, u.b))}</a>`; i = u.b; }); return o + esc(s.slice(i)); };
    F().marksOf(t).forEach((x) => {
      const s = esc(t.slice(x.s, x.e));
      out += bare(t.slice(at, x.a)) + (x.kind === "bold" ? `<b>${s}</b>` : x.kind === "mark" ? `<mark>${s}</mark>` : /^note:/.test(x.href) ? s : `<a href="${esc(x.href)}">${s}</a>`);
      at = x.b;
    });
    return out + bare(t.slice(at));
  }
  function toHtml(md) {
    if (!md.includes("\n") && kindOf(md) === "para") return inline(md);   // 文の中の一言（貼った先で行を割らない）
    const lines = md.split("\n"), tabs = F().tablesOf(lines), out = [], stack = [];
    const shut = (n) => { while (stack.length > n) out.push(`</li></${stack.pop()}>`); };
    let quote = false;
    for (let i = 0; i < lines.length; i++) {
      const p = F().parse(lines[i]), tb = tabs.get(i);
      if (quote && p.kind !== "quote") { out.push("</blockquote>"); quote = false; }
      if (LIST.includes(p.kind)) {
        const tag = p.kind === "num" ? "ol" : "ul", n = Math.min(p.level, stack.length);
        shut(n + 1);
        if (stack.length === n + 1 && stack[n] !== tag) shut(n);
        if (stack.length === n + 1) out.push("</li>"); else { stack.push(tag); out.push(tag === "ol" && p.n > 1 ? `<ol start="${p.n}">` : `<${tag}>`); }
        out.push(`<li>${p.kind === "task" ? (p.done ? "✓ " : "□ ") : ""}${inline(p.text)}`);
        continue;
      }
      shut(0);
      if (tb) {
        out.push(`<table>${tb.rows.map((cells, r) => `<tr>${cells.map((c) => `<${r ? "td" : "th"}>${inline(F().cellText(c.text)).replace(/\n/g, "<br>")}</${r ? "td" : "th"}>`).join("")}</tr>`).join("")}</table>`);
        i = tb.end - 1;
      } else if (p.kind === "head") out.push(`<h${p.level}>${inline(p.text)}</h${p.level}>`);
      else if (p.kind === "quote") { if (!quote) { out.push("<blockquote>"); quote = true; } out.push(`<div>${inline(p.text) || "<br>"}</div>`); }
      else if (p.kind === "rule") out.push("<hr>");
      else if (p.kind === "file") out.push(`<div>${esc(p.text)}</div>`);
      else if (p.kind !== "img") out.push(`<div>${p.kind === "blank" ? "<br>" : inline(p.text)}</div>`);
    }
    shut(0);
    if (quote) out.push("</blockquote>");
    return out.join("");
  }

  /* ---------------- 選んだ所 → 本文の行 ---------------- */

  /** 見える字の from〜to だけの一行（飾りは切った所で付け直す）。行の頭からなら行の印も。 */
  function cut(line, from, to, lead) {
    const p = F().parse(line), t = p.text || "";
    let out = "", shown = 0, at = 0;
    const take = (s, a, b) => { const x = s.slice(Math.max(0, from - shown), Math.max(0, to - shown)); shown += s.length; if (x) out += a && /^\S(.*\S)?$/.test(x) ? a + x + b : x; };
    const wrap = { bold: () => ["**", "**"], mark: () => ["==", "=="], link: (x) => ["[", `](${x.href})`] };
    F().marksOf(t).forEach((x) => { take(t.slice(at, x.a)); take(t.slice(x.s, x.e), ...wrap[x.kind](x)); at = x.b; });
    take(t.slice(at));
    return (lead && from === 0 ? line.slice(0, p.lead) : "") + out;
  }
  /** 本文の行の k 字めは、見える字では何字めか（`sourceAt` の逆）。 */
  function shownAt(line, k) {
    const p = F().parse(line), t = p.text || "";
    let n = 0, at = 0;
    const src = Math.max(0, k - p.lead);
    for (const x of F().marksOf(t)) {
      if (src <= x.a) return n + src - at;
      n += x.a - at;
      if (src < x.b) return n + Math.min(Math.max(0, src - x.s), x.e - x.s);
      n += x.e - x.s;
      at = x.b;
    }
    return n + Math.max(0, Math.min(src, t.length) - at);
  }
  /** 書いている面の選んだ所（本文の a〜b）。一行の中なら、行の印は付けない。 */
  function part(v, a, b) {
    const rows = [];
    let at = 0;
    for (const line of v.split("\n")) {
      const end = at + line.length;
      if (end >= a && at <= b) rows.push([line, Math.max(0, a - at), Math.min(line.length, b - at)]);
      at = end + 1;
    }
    const many = rows.length > 1;
    return rows.map(([l, x, y]) => (x === 0 && y === l.length && many ? l : cut(l, shownAt(l, x), shownAt(l, y), many))).join("\n");
  }
  /** 読む姿（`render` の並び）の選んだ所。 */
  function picked(box, body, r) {
    const rows = [];
    for (const el of box.children) {
      if (!r.intersectsNode(el) || !el.dataset.at) continue;
      const line = body.slice(+el.dataset.at, +el.dataset.end), t = el.querySelector(".nv-t"), one = el.classList.contains("nv-table");
      if (one || !t) { rows.push([line, 0, Infinity, el]); continue; }
      const len = t.textContent.length, off = (n, k, none) => { if (!t.contains(n)) return none; const q = document.createRange(); q.setStart(t, 0); q.setEnd(n, k); return q.toString().length; };
      const before = r.comparePoint(t, 0) < 0, a = off(r.startContainer, r.startOffset, before ? len : 0), b = off(r.endContainer, r.endOffset, r.comparePoint(t, t.childNodes.length) > 0 ? 0 : len);
      if (b > a || !len) rows.push([line, a, b, el]);
    }
    const many = rows.length > 1;
    if (!many && rows[0] && rows[0][3].classList.contains("nv-table") && !(r.startContainer === box || r.endContainer === box)) return null;   // 表の中だけ：ブラウザに任せる
    return rows.map(([l, a, b]) => (many && a === 0 && b === Infinity ? l : cut(l, a, b, many))).join("\n");
  }

  /** 写す・切り取るの出来事に、書式・素の字・印のままの三つを置く。置いたら true。 */
  function write(e, md) {
    const d = e.clipboardData;
    if (!d || !md) return false;
    d.setData("text/plain", F().shared(md));
    d.setData("text/html", toHtml(md));
    d.setData(OWN, md);
    e.preventDefault();
    return true;
  }

  KN.noteClip = { read, rich, place, toHtml, part, picked, write };
})();
