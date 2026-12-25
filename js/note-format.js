/* =========================================================
   くらしノート — ノートの装飾

   本文は素の文字のまま持ちます（docs/notes.md の「本文は素の文字」）。
   装飾は行頭の印「# 」「- 」「1. 」「- [ ] 」「- [x] 」「> 」「---」と、行の中の
   太字「**…**」とマーカー「==…==」。
   ここにあるのは、その印を**読むときに整える**ことと、**書くときに印を
   打つ**手伝い（道具の帯・改行の続き・やり直し）だけで、保存の形には
   何も足しません。

   画面（screen-notes.js）からは KN.noteFormat として借ります。DOM に
   触るのは render() だけで、ほかは文字列を受けて文字列を返します
   ——試験が中身を直に確かめられるように。
   ========================================================= */
(function () {
  "use strict";

  const KN = (window.KN = window.KN || {});

  /* 行の形。印の判定は上から順に（区切りは箇条書きより先に見る——「---」は
     「- 」で始まらないが、「* * *」のような形を箇条書きに取られないため）。 */
  const RULE = /^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/;
  const HEAD = /^(#{1,3}) (.*)$/;
  const TASK = /^(\s*)([-*]) \[( |x|X)\](?: (.*))?$/;
  const BULLET = /^(\s*)([-*]) (.*)$/;
  const NUM = /^(\s*)(\d{1,9})\. (.*)$/;
  const QUOTE = /^> ?(.*)$/;
  /* 画像の参照（docs/image-design.md）。一行に一つだけ、ほかの字なし。それ以外の
     「![...](...)」は素の文字（打った http の画像を画像にしない＝外へ読みに行かない）。 */
  const IMG = /^!\[\]\(img:([0-9a-f]{16})\)$/;
  /* ファイルの参照（PDF。note-file.js）。同じく一行に一つだけ。名前は見せるためだけ。 */
  const FILE = /^\[([^\[\]\n]*)\]\(file:([0-9a-f]{64}\.[a-z0-9]{1,8})\)$/;
  /* 画像の原本（取り込んだもの。note-file.js の isPic と同じ）。画像の行のすぐ下なら畳み、画像を押すと原本。 */
  const PIC = /\.(jpg|png|gif|webp|heic|heif|bmp|avif|tif)$/;
  /* 太字。「**」のすぐ内側は空白でない（「2 ** 3 ** 4」を拾わない）。行をまたがない。 */
  const BOLD = /\*\*(\S(?:[^\n]*?\S)?)\*\*/g;

  /** 行の中の太字の場所（a〜b は「**」込み）。 */
  function boldSpans(line) {
    const out = [];
    let m;
    BOLD.lastIndex = 0;
    while ((m = BOLD.exec(line))) out.push({ a: m.index, b: m.index + m[0].length });
    return out;
  }
  /** 太字の印を外した字。 */
  const unbold = (t) => String(t).replace(BOLD, "$1");

  /* リンク（`[字](先)`。先は note:・http(s)://・mailto: だけ。画像の `![` は字のまま。先の中のかっこは一段だけ）。
     読む姿では字だけを見せ、押すと開く（中のノートは紙を重ねる・外は新しい窓。fetch しない）。notes-unify.md 段4。 */
  const LINK = /(!?)\[([^\[\]\n]*)\]\(((?:note:|https?:\/\/|mailto:)(?:[^()\s]|\([^()\s]*\))+)\)/g;
  /* マーカー（`==字==`。F7 の N3）。「==」のすぐ内側は空白でも「=」でもない（「a == b」「======」を拾わない）。行をまたがない。 */
  const MARK = /==([^\s=](?:[^\n]*?[^\s=])?)==/g;
  /** 字のまま書いた URL とメールの場所（[{ a, b, href }]）。読む姿で押すと開く。終わりの句読点と、開きの無い閉じかっこは外。
      印は付けない——marksOf に足すと、見たままの面が `[字](先)` に書き直す。 */
  const BARE = /https?:\/\/[\w\-.~:/?#[\]@!$&'()*+,;=%]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
  function bares(t) {
    return [...String(t).matchAll(BARE)].map((m) => {
      let s = m[0], was;
      do { was = s; s = s.replace(/[.,;:!?'*]+$/, ""); if (/\)$/.test(s) && s.split(")").length > s.split("(").length) s = s.slice(0, -1); } while (s !== was);
      return { a: m.index, b: m.index + s.length, href: /^https?:/.test(s) ? s : `mailto:${s}` };
    });
  }
  /* 字のまま書いた電話番号（0 始まりの 10〜11 桁か +81）。読む姿だけで下線を付けて押せる。日付・郵便番号・URL の中は拾わない。
     前の一字は手で見る（後読みは古い iOS が読めず、このファイルごと落ちる）。 */
  const TEL = /(?:\+81[- ]?\d{1,4}[- ]?\d{1,4}[- ]?\d{4}|0\d{1,4}-\d{1,4}-\d{3,4}|0\d{9,10})(?![\w-])/g;
  function tels(t) {
    const s = String(t), urls = bares(s);
    return [...s.matchAll(TEL)].map((m) => ({ a: m.index, b: m.index + m[0].length, to: m[0].replace(/[- ]/g, "") }))
      .filter(({ a, b, to }) => !/[\w.\-\/#=+]/.test(s.charAt(a - 1)) && (to[0] === "+" ? to.length >= 12 && to.length <= 14 : to.length >= 10 && to.length <= 11)
        && !urls.some((u) => a < u.b && b > u.a))
      .map(({ a, b, to }) => ({ a, b, href: `tel:${to}` }));
  }
  /** 行の中の飾り（太字・リンク・マーカー）の並び。a〜b は印込み、s〜e は見せる字。重ならない（リンクが先、
      太字、マーカーの順。重なるほうは字のまま）。 */
  function marksOf(t) {
    const out = [];
    let m;
    LINK.lastIndex = 0;
    while ((m = LINK.exec(t))) {
      if (m[1] || !m[2]) continue;
      out.push({ a: m.index, b: m.index + m[0].length, s: m.index + 1, e: m.index + 1 + m[2].length, kind: "link", href: m[3] });
    }
    boldSpans(t).forEach(({ a, b }) => {
      if (!out.some((x) => x.kind === "link" && a < x.b && b > x.a)) out.push({ a, b, s: a + 2, e: b - 2, kind: "bold" });
    });
    MARK.lastIndex = 0;
    while ((m = MARK.exec(t))) {
      const a = m.index;
      const b = a + m[0].length;
      if (!out.some((x) => a < x.b && b > x.a)) out.push({ a, b, s: a + 2, e: b - 2, kind: "mark" });
    }
    return out.sort((x, y) => x.a - y.a);
  }
  /** 太字とリンクの印を外した字。 */
  function unmark(t) {
    const s = String(t);
    let out = "";
    let at = 0;
    marksOf(s).forEach((x) => { out += s.slice(at, x.a) + s.slice(x.s, x.e); at = x.b; });
    return out + s.slice(at);
  }

  /** 字下げの段（空白2つ、またはタブ1つで一段）。 */
  const levelOf = (sp) => Math.min(6, Math.floor(sp.replace(/\t/g, "  ").length / 2));

  /**
   * 一行を読む。返すのは
   * { kind, text, lead }：kind は head / task / bullet / num / quote / rule /
   * blank / para、text は印を除いた中身、lead は印までの長さ（字下げ込み）。
   */
  function parse(line) {
    let m;
    if (!line.trim()) return { kind: "blank", text: "", lead: line.length };
    if (RULE.test(line)) return { kind: "rule", text: "", lead: line.length };
    if ((m = IMG.exec(line))) return { kind: "img", id: m[1], text: "", lead: line.length };
    if ((m = FILE.exec(line))) return { kind: "file", id: m[2], text: m[1], lead: line.length };
    if ((m = HEAD.exec(line))) return { kind: "head", level: m[1].length, text: m[2], lead: m[1].length + 1 };
    if ((m = TASK.exec(line))) {
      const text = m[4] || "";
      return {
        kind: "task", indent: m[1], level: levelOf(m[1]), mark: m[2],
        done: m[3] !== " ", text, lead: line.length - text.length,
      };
    }
    if ((m = BULLET.exec(line))) return { kind: "bullet", indent: m[1], level: levelOf(m[1]), mark: m[2], text: m[3], lead: m[1].length + 2 };
    if ((m = NUM.exec(line))) return { kind: "num", indent: m[1], level: levelOf(m[1]), n: Number(m[2]), text: m[3], lead: m[1].length + m[2].length + 2 };
    if ((m = QUOTE.exec(line))) return { kind: "quote", text: m[1], lead: line.length - m[1].length };
    return { kind: "para", text: line, lead: 0 };
  }

  /** 印を除いた一行（一覧の冒頭・題の代わり）。区切り・空の行・画像の行は "" 。 */
  function plain(line) {
    const p = parse(String(line || ""));
    return p.kind === "rule" || p.kind === "blank" || p.kind === "img" || (p.kind === "file" && PIC.test(p.id)) ? "" : unmark(p.text).trim();
  }

  /** 共有の窓へ渡す字：印を外した本文。画像は落とし、ファイルは名前、外へのリンクは先を後ろに添える。 */
  const shared = (body) => String(body || "").split("\n").map((l) => {
    const p = parse(l), pad = "  ".repeat(p.level || 0);
    if (p.kind === "img" || (p.kind === "file" && PIC.test(p.id))) return null;
    if (p.kind === "rule" || p.kind === "blank") return "";
    if (p.kind === "file") return p.text;
    const text = unmark(p.text.replace(LINK, (m, bang, word, to) => (bang || to.startsWith("note:") || word === to ? m : `${word} ${to.replace(/^mailto:/, "")}`)));
    const mark = p.kind === "task" ? (p.done ? "✓ " : "□ ") : p.kind === "bullet" ? "・" : p.kind === "num" ? `${p.n}. ` : "";
    return pad + mark + text;
  }).filter((l) => l !== null).join("\n").trim();

  /** 画像の行を空に、ファイルの行を名前（と PDF の字）にした本文（検索が参照の字を拾わないように。保存の形は変えない）。 */
  const searchable = (body) => String(body || "").split("\n").map((l) => {
    if (IMG.test(l)) return "";
    const m = FILE.exec(l);
    /* 中のノートへのリンクは字だけ（id を拾わない）。外へのリンクは先も探せるまま。 */
    if (!m) return l.replace(/\[([^\[\]\n]*)\]\(note:[^()\s]+\)/g, "$1");
    const ft = KN.noteFile && KN.noteFile.textOf ? KN.noteFile.textOf(m[2]) : "";
    return ft ? `${m[1]}\n${ft}` : m[1];
  }).join("\n");

  /* 問い（思考のホーム。docs/thinking.md）：行の中身（行頭の印のあと）が「？」か「?」で始まる行。印は足さない
     ——打った「？」がそのまま印なので、どこへ持ち出しても読める。日記の本文も同じ決まりで引く。 */
  const ASK = /^[？?][\s\u3000]*(\S[\s\S]*)$/;
  /* 前の文の「？」が行頭に残っただけの段落（音声入力の日記など）は問いにしない：句読点で始まる・長すぎる。 */
  const ASK_NOT = /^[。、．，.,!！?？」』）)\]】…・]/, ASK_MAX = 100;
  /** 問いの行なら、その問い（「？」と太字の印を外した字）。違えば null。 */
  function askOf(line) {
    const p = parse(String(line || ""));
    if (p.kind === "rule" || p.kind === "blank" || p.kind === "img" || p.kind === "file") return null;
    const m = ASK.exec(unmark(p.text).trim());
    const t = m ? m[1].trim() : "";
    return t && !ASK_NOT.test(t) && t.length <= ASK_MAX ? t : null;
  }
  /** 本文の問いの並び（line は render の data-line と同じ数え方）。 */
  function asks(body) {
    const out = [];
    String(body || "").split("\n").forEach((l, i) => { const t = askOf(l); if (t) out.push({ line: i, text: t }); });
    return out;
  }

  /** 見出し（`# ` `## ` `### `）の並び。line は render の data-line と同じ数え方。保存の形は読むだけ。 */
  function headings(body) {
    const out = [];
    String(body || "").split("\n").forEach((l, line) => {
      const p = parse(l);
      if (p.kind === "head" && p.text.trim()) out.push({ line, level: p.level, text: unmark(p.text).trim() });
    });
    return out;
  }

  /* ---------------- 表（「| … |」） ----------------

     Notion から来た表は、マスの中の改行がそのまま行を切っていて読めない。本文は直さず、
     読むときだけ区切りの行（| --- |）の列の数まで行を
     つなぐ。つなげない行が来たら、表はそこまで（後ろは素の行のまま）。 */
  const ROW_MAX = 40;
  const isRow = (l) => /^\s*\|/.test(l);
  const isSep = (l) => isRow(l) && /-{3}/.test(l) && !/[^\s|:-]/.test(l);
  /** 「\|」でない「|」の位置。 */
  function bars(t) {
    const r = [];
    for (let i = 0; i < t.length; i++) {
      if (t[i] === "\\") i++;
      else if (t[i] === "|") r.push(i);
    }
    return r;
  }
  /** 本文の表：頭の行 → { end（表の次の行）, to（表の終わりの字の位置）, n（列の数）, rows（マスの a〜b は本文の位置） }。 */
  function tablesOf(lines) {
    const out = new Map();
    const starts = [];
    let at = 0;
    lines.forEach((l) => { starts.push(at); at += l.length + 1; });
    const cellsOf = (a, b) => {
      const text = lines.slice(a, b).join("\n");
      const p = bars(text);
      const cells = [];
      for (let j = 0; j + 1 < p.length; j++) {
        let x = p[j] + 1;
        let y = p[j + 1];
        while (x < y && /\s/.test(text[x])) x++;
        while (y > x && /\s/.test(text[y - 1])) y--;
        cells.push({ a: starts[a] + x, b: starts[a] + y, text: text.slice(x, y) });
      }
      return cells;
    };
    let from = 0;
    for (let s = 1; s < lines.length; s++) {
      if (!isSep(lines[s])) continue;
      const n = bars(lines[s].trim()).length - 1;
      if (n < 1) continue;
      let h = -1;
      for (let k = s - 1; k >= Math.max(from, s - ROW_MAX); k--) {
        if (!isRow(lines[k])) continue;
        const c = bars(lines.slice(k, s).join("\n")).length;
        if (c === n + 1) { h = k; break; }
        if (c > n + 1) break;
      }
      if (h < 0) continue;
      const rows = [cellsOf(h, s)];
      let k = s + 1;
      while (k < lines.length && isRow(lines[k])) {
        let e = k;
        let ok = false;
        for (let c = 0; e < lines.length && e - k < ROW_MAX; e++) {
          c += bars(lines[e]).length;
          if (c >= n + 1 && /\|\s*$/.test(lines[e])) { ok = true; break; }
        }
        if (!ok) break;
        rows.push(cellsOf(k, e + 1));
        k = e + 1;
      }
      out.set(h, { end: k, to: starts[k - 1] + lines[k - 1].length, n, rows });
      from = k;
      s = k - 1;
    }
    return out;
  }
  /** マスの字：行ごとに前後の空白を外し、「\|」は「|」。 */
  const cellText = (t) => t.split("\n").map((l) => l.trim()).join("\n").replace(/\\\|/g, "|");
  function tableEl(tb) {
    const el = document.createElement("div");
    el.className = "nv-table";
    const table = document.createElement("table");
    /* 列の細さの下限：字の多い列は7字ぶんまで広げ、画面に押し込まずに表だけ横へ送る（数の列は詰まったまま）。 */
    const body = tb.rows.length > 1 ? tb.rows.slice(1) : tb.rows;
    const wide = [];
    for (let j = 0; j < tb.n; j++) {
      const len = Math.max(0, ...body.map((cells) => (cells[j] ? Math.max(...cellText(cells[j].text).split("\n").map((l) => [...l].reduce((k, ch) => k + (ch.charCodeAt(0) < 0x2e80 ? 0.6 : 1), 0))) : 0)));
      wide.push(Math.min(7, Math.max(4.5, Math.ceil(len))));
    }
    tb.rows.forEach((cells, r) => {
      const tr = document.createElement("tr");
      for (let j = 0; j < Math.max(tb.n, cells.length); j++) {
        const c = cells[j];
        const td = document.createElement(r ? "td" : "th");
        if (wide[j] > 4.5) td.style.setProperty("--cw", `${wide[j]}em`);
        const t = document.createElement("span");
        t.className = "nv-t";
        if (c) {
          fill(t, cellText(c.text));
          td.dataset.at = String(c.a);
          td.dataset.end = String(c.b);
        }
        td.append(t);
        tr.append(td);
      }
      table.append(tr);
    });
    el.append(table);
    return el;
  }

  /* ---------------- 読むときに整える ---------------- */

  /**
   * 本文を、整えた要素の並びにします。一行が一つの塊で、それぞれ
   * data-at（本文の中で行が始まる位置）と data-end（行の終わり）を持ちます
   * ——押した行にカーソルを入れるため。字は textContent で入れます
   * （本文に何が書いてあっても、要素にはならない）。
   */
  function render(body, box) {
    box.textContent = "";
    const lines = String(body || "").split("\n");
    let at = 0;
    let prev = null;
    const tabs = tablesOf(lines);
    let skip = 0;
    lines.forEach((line, i) => {
      if (i < skip) { at += line.length + 1; return; }
      const tb = tabs.get(i);
      if (tb) {
        /* 表は一つの塊（中のマスがそれぞれ本文の位置を持つ）。 */
        const el = tableEl(tb);
        el.dataset.at = String(at);
        el.dataset.end = String(tb.to);
        el.dataset.line = String(i);
        box.append(el);
        prev = el;
        skip = tb.end;
        at += line.length + 1;
        return;
      }
      const p = parse(line);
      let el;
      if (p.kind === "file" && PIC.test(p.id) && prev && prev.className === "nv-img") {
        /* 画像の原本：画像に預けて、行は出さない（位置の数えは残す）。 */
        el = document.createElement("div");
        el.className = "nv-orig";
        prev.dataset.orig = p.id;
        prev.dataset.origName = p.text;
      } else if (p.kind === "rule") {
        el = document.createElement("div");
        el.className = "nv-hr";
        el.append(document.createElement("hr"));
      } else if (p.kind === "blank") {
        el = document.createElement("div");
        el.className = "nv-blank";
      } else if (p.kind === "img") {
        /* 中身（画像か、見つからない枠）は画面の側が入れる（screen-notes.js）。 */
        el = document.createElement("div");
        el.className = "nv-img";
        el.dataset.img = p.id;
      } else if (p.kind === "file") {
        /* 押すと開く（screen-notes.js）。手元に無ければ薄く。 */
        el = document.createElement("div");
        el.className = "nv-file";
        el.dataset.file = p.id;
        const mark = document.createElement("span");
        mark.className = "nv-file-i";
        mark.innerHTML = KN.icons ? KN.icons.svg("paper") : "";
        const t = document.createElement("span");
        t.className = "nv-t";
        t.textContent = p.text || " ";
        el.append(mark, t);
      } else {
        el = document.createElement("div");
        const t = document.createElement("span");
        t.className = "nv-t";
        /* 中身の無い項目も、高さを持たせます（押せる行のまま）。 */
        fill(t, p.text || " ");
        if (p.kind === "head") el.className = `nv-h nv-h${p.level}`;
        else if (p.kind === "quote") el.className = "nv-q";
        else if (p.kind === "para") el.className = "nv-p";
        else {
          el.className = `nv-li is-${p.kind}${p.done ? " is-done" : ""}`;
          el.style.setProperty("--lv", String(p.level));
          let mark;
          if (p.kind === "task") {
            mark = document.createElement("button");
            mark.type = "button";
            mark.className = "nv-box js-tick";
            mark.setAttribute("role", "checkbox");
            mark.setAttribute("aria-checked", String(!!p.done));
            mark.setAttribute("aria-label", unbold(p.text) || "チェック");
            if (p.done) mark.innerHTML = KN.icons ? KN.icons.svg("check") : "";
          } else {
            mark = document.createElement("span");
            mark.className = p.kind === "num" ? "nv-n" : "nv-dot";
            if (p.kind === "num") mark.textContent = `${p.n}.`;
          }
          el.append(mark);
        }
        el.append(t);
      }
      if (askOf(line)) el.classList.add("is-ask");
      el.dataset.at = String(at);
      el.dataset.end = String(at + line.length);
      el.dataset.line = String(i);
      box.append(el);
      prev = el;
      at += line.length + 1;
    });
    return box;
  }

  /* ---------------- 書くときの色付け ----------------

     書く欄（textarea）は字に色も太さも付けられないので、欄の字は透かして、
     同じ字を同じ位置に並べた写しを重ねて見せます（screen-notes.js の ink）。
     写しは字を一つも足し引きしない——印も残して薄くするだけ。字の幅を変え
     ないことが決まり（変えると折り返しがずれ、カーソルが字から外れる）：
     太字は font-weight でなく字の縁取りで太らせる（CSS の .nh-b）。 */
  function ink(body, box) {
    box.textContent = "";
    const v = String(body || "");
    const put = (cls, t) => {
      if (!t) return;
      if (!cls) { box.append(t); return; }
      const s = document.createElement("span");
      s.className = cls;
      s.textContent = t;
      box.append(s);
    };
    const inline = (t, cls) => {
      let at = 0;
      /* 太字は前のまま（リンクと重なっても太らせる）。マーカーは面を敷くだけ（字の幅は変わらない）。 */
      const bs = boldSpans(t).map((x) => ({ ...x, o: "**", k: "nh-b" }));
      const ms = marksOf(t).filter((x) => x.kind === "mark" && !bs.some((y) => x.a < y.b && x.b > y.a)).map((x) => ({ ...x, o: "==", k: "nh-hl" }));
      bs.concat(ms).sort((x, y) => x.a - y.a).forEach(({ a, b, o, k }) => {
        put(cls, t.slice(at, a));
        put("nh-mark", o);
        put(`${k}${cls ? ` ${cls}` : ""}`, t.slice(a + 2, b - 2));
        put("nh-mark", o);
        at = b;
      });
      put(cls, t.slice(at));
    };
    v.split("\n").forEach((line, i) => {
      if (i) box.append("\n");
      const p = parse(line);
      if (p.kind === "rule" || p.kind === "img" || p.kind === "file") { put("nh-mark", line); return; }
      if (p.kind === "blank" || p.kind === "para") { inline(line, ""); return; }
      put("nh-mark", line.slice(0, p.lead));
      inline(line.slice(p.lead), p.kind === "head" ? "nh-head"
        : p.kind === "quote" ? "nh-quote" : p.kind === "task" && p.done ? "nh-done" : "");
    });
    /* 欄は終わりの改行のあとにも一行持つ（そこにカーソルが立つ）。写しも。 */
    if (!v || v.endsWith("\n")) box.append("\u200b");
    return box;
  }

  /** 整えた姿の行で k 字め（印・「**」・リンクの「[」「](先)」を外した字の数え方）が、本文の行では何字めか。
      押した字にカーソルを入れるため（ずれると違うところに飛ぶ）。 */
  function sourceAt(line, k) {
    const p = parse(String(line || ""));
    const t = p.text || "";
    let src = 0;
    let shown = 0;
    for (const x of marksOf(t)) {
      if (k <= shown + x.a - src) break;
      shown += x.a - src;
      src = x.s;
      if (k <= shown + x.e - x.s) break;
      shown += x.e - x.s;
      src = x.b;
    }
    return p.lead + Math.min(t.length, src + Math.max(0, k - shown));
  }

  /** 一行の中身を入れる。太字は <strong>、リンクは <a>（中のノートは data-note、外は href と新しい窓）。
      字はどれも textContent。 */
  function fill(el, text) {
    let at = 0;
    /* 地の字。電話番号だけ <a> に包む（字は足し引きしない）。 */
    const put = (to, s) => {
      let i = 0;
      tels(s).forEach((u) => {
        const a = document.createElement("a");
        a.className = "nv-link";
        a.href = u.href;
        a.textContent = s.slice(u.a, u.b);
        to.append(s.slice(i, u.a), a);
        i = u.b;
      });
      if (i < s.length) to.append(s.slice(i));
    };
    marksOf(text).forEach((x) => {
      if (x.a > at) put(el, text.slice(at, x.a));
      const shown = text.slice(x.s, x.e);
      let m;
      if (x.kind === "bold") {
        m = document.createElement("strong");
        m.className = "nv-b";
      } else if (x.kind === "mark") {
        m = document.createElement("mark");
        m.className = "nv-m";
      } else {
        m = document.createElement("a");
        m.className = "nv-link";
        if (x.href.startsWith("note:")) m.dataset.note = x.href.slice(5);
        else { m.href = x.href; m.target = "_blank"; m.rel = "noopener noreferrer"; }
      }
      if (x.kind === "link") m.textContent = shown;
      else put(m, shown);
      el.append(m);
      at = x.b;
    });
    put(el, text.slice(at));
  }

  /** at で始まる行のチェックを付け外しした本文。チェックの行でなければ同じもの。 */
  function toggleTask(body, at) {
    const end = body.indexOf("\n", at);
    const line = body.slice(at, end < 0 ? body.length : end);
    const p = parse(line);
    if (p.kind !== "task") return body;
    const i = line.indexOf("[");
    const next = `${line.slice(0, i)}[${p.done ? " " : "x"}]${line.slice(i + 3)}`;
    return body.slice(0, at) + next + body.slice(at + line.length);
  }

  /* ---------------- 書くときの手伝い ----------------

     どれも「本文と選んでいる範囲」を受けて、置き換えを一つ返します：
     { from, to, text, s, e }——本文の from〜to を text に差し替えて、
     選ぶ範囲を s〜e にする。差し替えは画面の側でします（やり直しの控えを
     取ってから）。 */

  /* 頭（i = 0）は 0（lastIndexOf の -1 は 0 から探すので、本文が改行で始まると 1 を返す）。 */
  const lineStart = (v, i) => (i > 0 ? v.lastIndexOf("\n", i - 1) + 1 : 0);
  const lineEnd = (v, i) => { const e = v.indexOf("\n", i); return e < 0 ? v.length : e; };

  /** 印を外した一行（字下げは残す。見出しと引用は字下げを持たない）。 */
  function bare(line) {
    const p = parse(line);
    if (p.kind === "head" || p.kind === "quote") return p.text;
    if (p.kind === "task" || p.kind === "bullet" || p.kind === "num") return p.indent + p.text;
    return line;
  }
  const indentOf = (line) => /^\s*/.exec(line)[0];
  const markFor = (kind, i) => ({
    head: "# ", bullet: "- ", num: `${i + 1}. `, task: "- [ ] ", quote: "> ",
  })[kind];

  /**
   * 道具の帯の「見出し・箇条書き・番号・チェック・引用」。選んでいる行
   * （カーソルの行）ぜんぶに、その印を付けます。ぜんぶがもうその印なら
   * 外します（押すたびに付け外し）。ほかの印が付いていたら、付け替えます。
   */
  function setKind(v, s, e, kind) {
    const from = lineStart(v, s);
    const to = lineEnd(v, Math.max(s, e - (e > s && v[e - 1] === "\n" ? 1 : 0)));
    const lines = v.slice(from, to).split("\n");
    const many = lines.length > 1;
    const has = (l) => parse(l).kind === kind;
    const off = lines.filter((l) => !many || l.trim()).every(has);
    let k = 0;
    const out = lines.map((l) => {
      if (many && !l.trim()) return l;
      const b = bare(l);
      if (off) return b;
      const ind = kind === "head" || kind === "quote" ? "" : indentOf(b);
      return ind + markFor(kind, k++) + b.slice(ind.length);
    });
    const text = out.join("\n");
    if (many) return { from, to, text, s: from, e: from + text.length };
    /* 一行なら、カーソルは中身の同じ場所に留めます（印のぶんだけ動かす）。 */
    const leadOf = (l) => { const p = parse(l); return p.kind === "para" ? 0 : p.lead; };
    const inText = Math.max(0, s - from - leadOf(lines[0]));
    const c = from + Math.min(text.length, leadOf(text) + inText);
    return { from, to, text, s: c, e: c };
  }

  /** 区切り（---）。空の行ならその行に、そうでなければ行の下に置きます。 */
  function rule(v, s) {
    const from = lineStart(v, s);
    const to = lineEnd(v, s);
    const empty = !v.slice(from, to).trim();
    const text = empty ? "---\n" : `${v.slice(from, to)}\n---\n`;
    const tail = v.slice(to);
    /* 下にもう行があるなら、その行の頭の改行を一つ借ります（空の行が増えないように）。 */
    const eat = tail.startsWith("\n") ? 1 : 0;
    const c = from + text.length;
    return { from, to: to + eat, text, s: c, e: c };
  }

  /** 一行を置く（画像の参照）。カーソルの行が空ならその行に、そうでなければ行の下に。
      カーソルは置いた行の終わり。 */
  function putLine(v, s, text) {
    const from = lineStart(v, s);
    const to = lineEnd(v, s);
    if (!v.slice(from, to).trim()) return { from, to, text, s: from + text.length, e: from + text.length };
    const c = to + 1 + text.length;
    return { from: to, to, text: `\n${text}`, s: c, e: c };
  }

  /** 一段下げる／上げる（選んでいる行ぜんぶ。空白2つで一段）。 */
  function shift(v, s, e, dir) {
    const from = lineStart(v, s);
    const to = lineEnd(v, Math.max(s, e - (e > s && v[e - 1] === "\n" ? 1 : 0)));
    const lines = v.slice(from, to).split("\n");
    let moved0 = 0;
    const out = lines.map((l, i) => {
      if (!l.trim()) return l;
      if (dir > 0) { if (i === 0) moved0 = 2; return `  ${l}`; }
      const cut = l.startsWith("\t") ? 1 : Math.min(2, indentOf(l).length);
      if (i === 0) moved0 = -cut;
      return l.slice(cut);
    });
    const text = out.join("\n");
    if (lines.length > 1) return { from, to, text, s: from, e: from + text.length };
    const c = Math.max(from, s + moved0);
    return { from, to, text, s: c, e: c };
  }

  /**
   * 太字（道具の帯の B）。選んでいる字を「**」で挟みます。もう太字なら外す。
   * 何も選んでいなければ、カーソルの居る太字を外すか、「****」を置いて
   * その間にカーソル。行をまたいで選んでいたら、行ごとに挟みます（太字は
   * 行をまたがない）。行頭の印と、端の空白は挟みません。
   */
  function bold(v, s, e) {
    const from = lineStart(v, s);
    if (s === e) {
      const line = v.slice(from, lineEnd(v, s));
      const at = s - from;
      const m = boldSpans(line).find((x) => at > x.a && at < x.b);
      /* 置いたばかりの空の「****」の間でもう一度押したら、外す（重ねて「********」にしない）。 */
      if (!m && at >= 2 && line.slice(at - 2, at + 2) === "****") return { from: s - 2, to: s + 2, text: "", s: s - 2, e: s - 2 };
      if (!m) return { from: s, to: s, text: "****", s: s + 2, e: s + 2 };
      const text = line.slice(0, m.a) + line.slice(m.a + 2, m.b - 2) + line.slice(m.b);
      const c = from + Math.min(Math.max(at - 2, m.a), m.b - 4);
      return { from, to: from + line.length, text, s: c, e: c };
    }
    const to = lineEnd(v, Math.max(s, e - (v[e - 1] === "\n" ? 1 : 0)));
    let ls = from;
    const segs = v.slice(from, to).split("\n").map((line) => {
      const p = parse(line);
      const lead = p.kind === "para" || p.kind === "blank" ? 0 : p.lead;
      let a = Math.max(s, ls + lead) - ls;
      let b = Math.min(e, ls + line.length) - ls;
      while (a < b && /\s/.test(line[a])) a++;
      while (b > a && /\s/.test(line[b - 1])) b--;
      ls += line.length + 1;
      return { line, a, b, live: b > a && p.kind !== "rule" };
    });
    if (!segs.some((g) => g.live)) return null;
    const wrapped = (g) => { const t = g.line.slice(g.a, g.b); return t.length >= 4 && /^\*\*[\s\S]*\*\*$/.test(t); };
    const hugged = (g) => g.a >= 2 && g.line.slice(g.a - 2, g.a) === "**" && g.line.slice(g.b, g.b + 2) === "**";
    const off = segs.filter((g) => g.live).every((g) => wrapped(g) || hugged(g));
    let pos = from;
    let s2 = null;
    let e2 = null;
    const out = segs.map((g) => {
      let line = g.line;
      if (g.live) {
        const t = line.slice(g.a, g.b);
        let a2;
        let b2;
        if (off && wrapped(g)) { line = line.slice(0, g.a) + t.slice(2, -2) + line.slice(g.b); a2 = g.a; b2 = g.b - 4; }
        else if (off) { line = line.slice(0, g.a - 2) + t + line.slice(g.b + 2); a2 = g.a - 2; b2 = g.b - 2; }
        else if (hugged(g) || wrapped(g)) { a2 = g.a; b2 = g.b; }
        else {
          const inner = unbold(t);
          line = `${line.slice(0, g.a)}**${inner}**${line.slice(g.b)}`;
          a2 = g.a + 2; b2 = g.a + 2 + inner.length;
        }
        if (s2 == null) s2 = pos + a2;
        e2 = pos + b2;
      }
      pos += line.length + 1;
      return line;
    });
    return { from, to, text: out.join("\n"), s: s2, e: e2 };
  }

  /** カーソルが太字の中に居るか（道具の帯の B を光らせるため）。 */
  function boldAt(v, s) {
    const from = lineStart(v, s);
    const at = s - from;
    const line = v.slice(from, lineEnd(v, s));
    return boldSpans(line).some((x) => at > x.a && at < x.b) || (at >= 2 && line.slice(at - 2, at + 2) === "****");
  }

  /**
   * 改行の続き。箇条書き・番号・チェック・引用の行で改行したら、次の行にも
   * 同じ印を付けます（番号は一つ進める）。中身の無い項目で改行したら、
   * 印を外して終わります（Apple のメモと同じ）。何もしないときは null
   * ——そのときは素の改行に任せます。
   */
  function onEnter(v, s, e) {
    if (s !== e) return null;
    const from = lineStart(v, s);
    const to = lineEnd(v, s);
    const line = v.slice(from, to);
    const p = parse(line);
    if (!["bullet", "num", "task", "quote"].includes(p.kind)) return null;
    /* 印の途中（字下げや「- 」の前）で押したときは、素の改行。 */
    if (s - from < p.lead) return null;
    if (!p.text.trim() && s === to) {
      /* 段のある空の項目は、まず一段上げます。いちばん上なら、印を外す。 */
      if (p.level > 0) {
        const r = shift(v, s, s, -1);
        return r;
      }
      return { from, to, text: "", s: from, e: from };
    }
    const ind = p.indent || "";
    const mark = p.kind === "quote" ? "> "
      : p.kind === "task" ? `${p.mark} [ ] `
        : p.kind === "num" ? `${p.n + 1}. ` : `${p.mark} `;
    const text = `\n${ind}${mark}`;
    const c = s + text.length;
    return { from: s, to: s, text, s: c, e: c };
  }

  /**
   * いまの行の形（道具の帯で、押されている印を光らせるため）。
   */
  function kindAt(v, s) {
    return parse(v.slice(lineStart(v, s), lineEnd(v, s))).kind;
  }

  /* ---------------- やり直し ----------------

     控えは書く紙を開いているあいだだけの記憶です（前の版とは別もの——
     あちらは端末に残る守り、こちらは打ち間違いを戻す手）。打つ字は
     1秒の切れ目でまとめ、改行・道具の帯・チェックは一手ずつ。 */
  function history(get, set, limit = 200) {
    const past = [];
    const future = [];
    let last = 0;
    let lastKind = "";
    return {
      /** 変える前に呼ぶ。kind が同じで間が空いていなければ、一手にまとめる。 */
      note(kind, force) {
        const now = Date.now();
        const cur = get();
        const top = past[past.length - 1];
        if (!force && kind === lastKind && now - last < 1000) { last = now; return; }
        last = now;
        lastKind = kind;
        future.length = 0;
        if (top && top.v === cur.v) return;
        past.push(cur);
        if (past.length > limit) past.shift();
      },
      undo() {
        if (!past.length) return false;
        future.push(get());
        set(past.pop());
        lastKind = "";
        return true;
      },
      redo() {
        if (!future.length) return false;
        past.push(get());
        set(future.pop());
        lastKind = "";
        return true;
      },
      can() { return { undo: past.length > 0, redo: future.length > 0 }; },
    };
  }

  KN.noteFormat = { parse, marksOf, bares, tels, plain, shared, searchable, unbold, unmark, askOf, asks, headings, tablesOf, tableEl, cellText, render, ink, sourceAt, toggleTask, setKind, bold, boldAt, rule, putLine, shift, onEnter, kindAt, history };
})();
