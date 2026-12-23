/* 年の本。docs/daily.md の「年の本」。

   一年ぶんを、**事実だけ**の一冊にします——初めて買ったもの・
   よく買ったもの・その年の日記（本人の字）。置き場は daily ではなく書き出し
   （設定 → daily → 書き出し）。印刷（PDF に保存）と Markdown の二つ。

   - 記録の形は変えません。新しい入れ物も持ちません。store にあるものを、
     書き出すそのときに引いて組むだけ（Daily Log の「写さず引く」と同じ）。
   - 比べない・率を出さない・目標を言わない。数を言うのは「よく買ったもの」の
     回数だけ（その年に買った回数そのもの。前の年とは並べない）。
     日記の日の数は言いません（daily は数えない）。
   - 積み上げの章は無い（積み上げは一冊のノートへ。docs/thinking.md）。
   - 空の章は章ごと出しません（「ありません」と書くと、無いことの一覧になる）。 */
(() => {
  const KN = window.KN;
  const store = KN.store;
  const U = KN.util;

  const WEEK = ["日", "月", "火", "水", "木", "金", "土"];

  /** 時刻つきの値（checkedAt は UTC の ISO）を、端末の日付に。 */
  function localDay(v) {
    const s = String(v || "");
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const d = new Date(s);
    return isNaN(d) ? "" : U.dayKey(d);
  }

  function md(day) {
    const [, m, d] = day.split("-").map(Number);
    return `${m}月${d}日`;
  }
  function mdw(day) {
    const [y, m, d] = day.split("-").map(Number);
    return `${m}月${d}日（${WEEK[new Date(y, m - 1, d).getDay()]}）`;
  }

  /** 買った記録：[{ productId, name, day }]（買った順）。 */
  function boughtAll() {
    const s = store.get();
    const names = new Map((s.products || []).map((p) => [p.id, p.name]));
    return (s.items || [])
      .filter((i) => i.checked && i.checkedAt)
      .map((i) => ({ productId: i.productId, name: names.get(i.productId) || "", day: localDay(i.checkedAt) }))
      .filter((b) => b.name && b.day)
      .sort((a, b) => a.day.localeCompare(b.day));
  }

  const hasMemo = (d) => !!String((d && d.memo) || "").trim();

  /** 何か一つでも記録のある年（新しい順）。 */
  function years() {
    const s = store.get();
    const arc = s.archive || {};
    const set = new Set();
    (arc.days || []).forEach((d) => { if (d.date && (hasMemo(d) || store.memoOut(d))) set.add(String(d.date).slice(0, 4)); });
    boughtAll().forEach((b) => set.add(b.day.slice(0, 4)));
    return [...set].filter((y) => /^\d{4}$/.test(y)).sort().reverse();
  }

  /** その年の一冊の中身。数えるのは「よく買ったもの」の回数だけ。 */
  function build(year) {
    const y = String(year);
    const s = store.get();
    const arc = s.archive || {};
    const inYear = (day) => String(day || "").slice(0, 4) === y;

    const bought = boughtAll();
    const firstOf = new Map();
    bought.forEach((b) => { if (!firstOf.has(b.productId)) firstOf.set(b.productId, b); });
    const firsts = [...firstOf.values()].filter((b) => inYear(b.day));

    const times = new Map();
    bought.filter((b) => inYear(b.day)).forEach((b) => {
      const t = times.get(b.productId) || { name: b.name, times: 0 };
      t.times += 1;
      times.set(b.productId, t);
    });
    const often = [...times.values()].filter((t) => t.times >= 2)
      .sort((a, b) => b.times - a.times || a.name.localeCompare(b.name, "ja"))
      .slice(0, 10);

    const diary = (arc.days || [])
      .filter((d) => inYear(d.date) && (hasMemo(d) || store.memoOut(d)))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .map((d) => ({ day: d.date, text: hasMemo(d) ? KN.diaryPosts.outText(String(d.memo).replace(/\s+$/, "")) : null }));

    return { year: y, madeOn: U.todayKey(), firsts, often, diary };
  }

  const MISSING = "（本文を読み込めませんでした）";

  /* ---------------- Markdown ---------------- */

  function markdown(year) {
    const b = build(year);
    const out = [`# くらしノート ${b.year}年`, "", `書き出した日：${fullDay(b.madeOn)}`];

    if (b.firsts.length) {
      out.push("", "## 初めて買ったもの", "");
      b.firsts.forEach((f) => out.push(`- ${md(f.day)}　${f.name}`));
    }
    if (b.often.length) {
      out.push("", "## よく買ったもの", "");
      b.often.forEach((o) => out.push(`- ${o.name}（${o.times}回）`));
    }
    if (b.diary.length) {
      out.push("", "## 日記");
      b.diary.forEach((d) => out.push("", `### ${mdw(d.day)}`, "", d.text == null ? MISSING : d.text));
    }
    return out.join("\n") + "\n";
  }

  function fullDay(day) {
    const [y, m, d] = day.split("-").map(Number);
    return `${y}年${m}月${d}日`;
  }

  /* ---------------- 印刷（PDF に保存） ----------------

     別の窓は開きません（ホーム画面のアプリでは Safari へ飛ぶ）。本の一枚を
     body の直下に置き、印刷のあいだだけそれ以外を隠します（components.css の
     「年の本」）。画面には出ません。 */

  /** 表紙の一年：月の行に日の数字。書いた日はその日の刷り色で太く、ほかは細い灰（数は言わない）。 */
  function yearHtml(year, wrote) {
    let out = "";
    for (let m = 1; m <= 12; m++) {
      out += `<tr><th>${m}</th>`;
      const n = new Date(+year, m, 0).getDate();
      for (let d = 1; d <= n; d++) {
        const day = `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        out += wrote.has(day) ? `<td data-ink="${U.inkOf(day)}"><b>${d}</b></td>` : `<td>${d}</td>`;
      }
      out += `${n < 31 ? `<td colspan="${31 - n}"></td>` : ""}</tr>`;
    }
    return `<table class="yb-year" aria-hidden="true">${out}</table>`;
  }

  /** 表紙（大きな年と一年の暦）→ 買ったもの → 日記。日記は月の数字を頭に、左の列へ日と時刻、右に本文（頁と同じ組み）。 */
  function printHtml(year) {
    const b = build(year);
    const e = U.escapeHtml;
    const parts = [`<header class="yb-cover"><h1>くらしノート</h1><p class="yb-made">書き出した日：${e(fullDay(b.madeOn))}</p>`,
      `<svg class="yb-y" viewBox="3 -1 180 76" role="img" aria-label="${e(b.year)}年"><text y="72.5" textLength="186" lengthAdjust="spacingAndGlyphs">${e(b.year)}</text></svg>`,
      `${yearHtml(b.year, new Set(b.diary.map((d) => d.day)))}</header>`];
    const list = (title, rows) => rows.length && parts.push(`<h2>${title}</h2><ul>${rows.join("")}</ul>`);
    list("初めて買ったもの", b.firsts.map((f) => `<li><time>${e(f.day.slice(5).split("-").map(Number).join("/"))}</time>${e(f.name)}</li>`));
    list("よく買ったもの", b.often.map((o) => `<li><time>${o.times}<small>回</small></time>${e(o.name)}</li>`));
    let month = 0;
    b.diary.forEach((d) => {
      const [y, m, n] = d.day.split("-").map(Number);
      if (m !== month) parts.push(`<h2 class="yb-month${month ? "" : " is-first"}"><b>${m}</b>月</h2>`);
      month = m;
      const posts = d.text == null ? [{ text: MISSING }] : KN.diaryPosts.parse(d.text);
      parts.push(`<section class="yb-entry"><h3 data-ink="${U.inkOf(d.day)}"><b>${n}</b>${WEEK[new Date(y, m - 1, n).getDay()]}</h3>`
        + `<div>${posts.map((p) => `<p class="yb-text">${p.at ? `<time>${e(p.at)}</time>` : ""}${e(p.text)}</p>`).join("")}</div></section>`);
    });
    return parts.join("");
  }

  function print(year) {
    let el = document.getElementById("yearbook-print");
    if (!el) {
      el = document.createElement("div");
      el.id = "yearbook-print";
      el.setAttribute("aria-hidden", "true");
      document.body.append(el);
    }
    el.innerHTML = printHtml(year);
    const root = document.documentElement;
    root.classList.add("is-printing-book");
    const done = () => {
      root.classList.remove("is-printing-book");
      el.remove();
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  }

  KN.yearbook = { years, build, markdown, printHtml, print };
})();
