/* =========================================================
   ノート内を検索（ノートの紙の ⋯ から。docs/notes.md「ノート内を検索」）

   読む姿の本文から当たりを拾い、みなに印・いまの一つに濃い印。紙の下、書く道具の帯と同じ所に一本：
   欄（いま何件目か）・前へ・次へ・完了。当て方と印は「ぜんぶをさがす」と同じ（js/hits.js）。
   本文を押して書きはじめたら引っこむ（書くと当たりの所が動く）。
   ========================================================= */
(function () {
  "use strict";

  const KN = (window.KN = window.KN || {});
  const { html, node, icon, isEnter } = KN.util;

  /** sheet … 紙、view … 読む姿の本文、first … はじめに入れておく字（さがすから来た字）。 */
  KN.noteFind = ({ sheet, view, first }) => {
    let bar = null, input = null, q = first || "", xs = [], i = -1, from = 0, due = 0;
    const sc = () => sheet.querySelector(".sheet-body");

    function paint() {
      bar.querySelector(".note-find-n").textContent = q.trim() ? (xs.length ? `${i + 1}/${xs.length}` : "0件") : "";
      bar.querySelectorAll(".js-prev, .js-next").forEach((b) => { b.disabled = !xs.length; });
      KN.hits.paint(xs, xs[i] || null);
    }
    /** n 件目へ。端まで来たら、反対の端へ。 */
    function to(n) {
      if (!xs.length) return;
      i = (n + xs.length) % xs.length;
      paint();
      KN.hits.bring(xs[i], sc());
      requestAnimationFrame(() => { if (bar && xs[i]) KN.hits.pop(xs[i]); });
    }
    /** 拾い直す。打っているあいだは、開いた所から下のいちばん近い一つへ（一字ごとに頭へ飛ばない）。 */
    function look() {
      const box = sc();
      xs = KN.hits.ranges(view, q);
      if (!xs.length) { i = -1; paint(); return; }
      const top = box.getBoundingClientRect().top - box.scrollTop, n = xs.findIndex((r) => r.getBoundingClientRect().top - top >= from);
      to(n < 0 ? 0 : n);
    }
    /** 本文が組み直された（チェックを押した・絵が入った）：同じ番のまま拾い直す。送らない。 */
    function again() {
      if (!bar) return;
      xs = KN.hits.ranges(view, q);
      i = xs.length ? Math.min(Math.max(i, 0), xs.length - 1) : -1;
      paint();
    }

    function close() {
      if (!bar) return;
      cancelAnimationFrame(due);
      window.removeEventListener("keydown", onKey, true);
      const b = bar;
      bar = null;
      sheet.classList.remove("is-finding");
      if (b.contains(document.activeElement)) document.activeElement.blur();
      b.remove();
      KN.hits.clear();
    }
    /* Escape は紙でなく、この帯だけを閉じる。⌘G・⇧⌘G（Ctrl も）は次・前。小窓が出ているあいだは、そちらの物。 */
    function onKey(e) {
      if (document.querySelector(".note-pop.is-open") || sheet !== [...document.querySelectorAll(".sheet.is-open")].pop()) return;
      const next = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "g";
      if (e.key !== "Escape" && !next) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (next) to(i + (e.shiftKey ? -1 : 1)); else close();
    }

    /** 押した流れのまま呼ぶ（iOS は同期に focus しないとキーボードを出さない）。 */
    function open() {
      if (bar) { input.focus(); input.select(); return; }
      from = sc().scrollTop;
      bar = node(html`
        <div class="note-find" role="search">
          <label class="note-find-in">${icon("search")}<input class="js-q" type="text" value="${q}" aria-label="ノート内を検索" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search"></label>
          <span class="note-find-n" role="status"></span>
          <button type="button" class="js-prev" aria-label="前の結果">${icon("chevron-down")}</button>
          <button type="button" class="js-next" aria-label="次の結果">${icon("chevron-down")}</button>
          <button type="button" class="note-find-x js-x">完了</button>
        </div>`);
      input = bar.querySelector(".js-q");
      input.addEventListener("input", () => { q = input.value; cancelAnimationFrame(due); due = requestAnimationFrame(look); });
      input.addEventListener("keydown", (e) => { if (isEnter(e)) { e.preventDefault(); to(i + (e.shiftKey ? -1 : 1)); } });
      const step = { ".js-prev": () => to(i - 1), ".js-next": () => to(i + 1), ".js-x": close };
      for (const [sel, run] of Object.entries(step)) {
        const b = bar.querySelector(sel);
        ["pointerdown", "mousedown"].forEach((t) => b.addEventListener(t, (e) => e.preventDefault()));   // 欄から出ない（キーボードを出したまま送る）
        b.addEventListener("click", () => { KN.util.haptic(); run(); });
      }
      sheet.append(bar);
      sheet.classList.add("is-finding");
      window.addEventListener("keydown", onKey, true);
      input.focus({ preventScroll: true });
      input.select();
      if (q.trim()) look(); else paint();
    }

    return { open, close, again };
  };
})();
