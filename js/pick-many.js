/* =========================================================
   まとめて選ぶ（docs/screens-nav.md「まとめて選ぶ」）

   一覧の行を何件か選んで、一度に移す・済ませる・消す。入口は行の長押し（右クリック）の「複数を選択」と、
   ⌘（Ctrl）を押しながらの一押し。出ているあいだは左の列（日付・絵・時刻）が丸に替わり、行のどこを押しても選ぶ・外す。
   丸の列は、なぞって続けて選べる（戻れば外れる。端では送る）。道具は下の帯の場所に。一つ使えば終わる——
   「元に戻す」は一回で全部。選んだものはどこにも保存しない。
   行は画面の側が組み直してよい：見張って印を付け直し、見えなくなった行は選んだ数から外す。
   ========================================================= */
(function () {
  "use strict";

  const KN = (window.KN = window.KN || {});
  const { html, node, icon } = KN.util;
  const doc = document.documentElement;
  const SLOP = 6, ZONE = 72, EDGE = 64;   // なぞりと認める動き・行の左の余白（--gut＋--col）・端の送りが始まる近さ
  /* 選ぶあいだも効かせるもの：絞り込みの札・探す欄。 */
  const PASS = ".chip-row, .shop-stores, .search-wrap, input";

  let cur = null;   // { root, o, ids, bar, screen, last, drag, skip, … }

  const seen = (el) => el.getClientRects().length > 0;
  const rowsOf = (c) => [...c.root.querySelectorAll(c.o.rows)].filter(seen);
  /** その点の行。行の箱の左の余白を押しても拾う（行の上でなければ高さで探す）。 */
  function rowAt(c, el, x, y) {
    const r = el && el.closest && el.closest(c.o.rows);
    if (r) return c.root.contains(r) ? r : null;
    return rowsOf(c).find((e) => { const b = e.getBoundingClientRect(); return y >= b.top && y < b.bottom && x >= b.left - ZONE && x < b.right; }) || null;
  }
  const onDot = (row, x) => { const at = row.getBoundingClientRect().left + parseFloat(getComputedStyle(row, "::after").left); return x >= at - 20 && x <= at + 46; };
  const mainOf = (row) => row.querySelector(".js-open, .item-body, .tl-open") || row.querySelector("button");
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  const covered = () => !!document.querySelector(".note-pop, #sheet-root > .sheet.is-open");

  /* ---------------- 印と道具 ---------------- */

  function paint() {
    const c = cur;
    if (!c) return;
    const live = [];
    rowsOf(c).forEach((el) => {
      const id = c.o.id(el), on = c.ids.has(id), b = mainOf(el);
      live.push(id);
      /* 変わった行だけ（千件の一覧で、押すたびにぜんぶの見た目を計算し直させない）。 */
      if (!el.classList.contains("pick-row")) el.classList.add("pick-row");
      if (el.classList.contains("is-picked") !== on) el.classList.toggle("is-picked", on);
      if (b && b.getAttribute("aria-pressed") !== String(on)) b.setAttribute("aria-pressed", String(on));
    });
    if (!live.length) { close(); return; }
    c.ids = new Set(live.filter((id) => c.ids.has(id)));   // 並びは見えている順
    const n = c.ids.size, all = n === new Set(live).size;
    c.bar.querySelector(".pickbar-n").textContent = n ? `${n}件を選択中` : "項目を選択";
    const b = c.bar.querySelector(".js-all");
    if (b) b.textContent = all ? "すべて解除" : "すべて選択";
    c.bar.querySelector(".pickbar-t").replaceChildren(...c.o.tools([...c.ids], close).map((t) => {
      const el = node(html`<button type="button" class="pickbar-do ${t.danger ? "is-danger" : ""}">${icon(t.icon)}<span>${t.label}</span></button>`);
      el.disabled = !n || !!t.off;
      el.addEventListener("click", () => { KN.motion.fire("select"); t.onPick(el); });
      return el;
    }));
  }

  function toggle(row, range) {
    const c = cur, id = c.o.id(row), on = !c.ids.has(id);
    const list = range && c.last != null ? rowsOf(c).map(c.o.id) : [], a = list.indexOf(c.last), b = list.indexOf(id);
    if (a >= 0 && b >= 0) list.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => c.ids.add(x));   // Shift：前に押した行から
    else if (on) c.ids.add(id);
    else c.ids.delete(id);
    c.last = id;
    KN.motion.fire("select");
    paint();
  }

  /* ---------------- 丸の列をなぞる ---------------- */

  function sweep() {
    const c = cur, d = c && c.drag;
    if (!d) return;
    const row = rowAt(c, document.elementFromPoint(d.x, d.y), d.x, d.y), i = row ? d.list.indexOf(c.o.id(row)) : -1;
    if (i < 0 || i === d.at) return;
    d.at = i;
    const span = d.list.slice(Math.min(d.from, i), Math.max(d.from, i) + 1);
    c.ids = new Set(d.base);
    span.forEach((id) => { if (d.on) c.ids.add(id); else c.ids.delete(id); });
    KN.motion.fire("select");
    paint();
  }
  function roll() {
    const c = cur, d = c && c.drag;
    if (!d || !d.live) return;
    const sc = KN.app.scrollerOf(c.root), top = sc.getBoundingClientRect().top + EDGE, foot = c.bar.getBoundingClientRect().top - EDGE;
    const v = d.y < top ? d.y - top : d.y > foot ? d.y - foot : 0;
    if (v) { sc.scrollTop += Math.max(-14, Math.min(14, v / 4)); sweep(); }
    requestAnimationFrame(roll);
  }
  const letGo = (e) => { const d = cur && cur.drag; if (d && e.pointerId === d.pid) { if (d.live) cur.skip = true; cur.drag = null; } };

  /* 出ているあいだ、画面の中の指はこちらが先に受ける（長押し・運ぶ・日を払う・戻る手つきは起きない。縦の送りはブラウザのまま）。 */
  const TAKE = {
    pointerdown(e) {
      const c = cur;
      if (!c.root.contains(e.target) || e.target.closest(PASS)) return;
      e.stopPropagation();
      c.skip = false;
      const row = rowAt(c, e.target, e.clientX, e.clientY);
      if (!row || !e.isPrimary || e.button || !onDot(row, e.clientX)) return;
      c.drag = { pid: e.pointerId, id: c.o.id(row), x: e.clientX, y: e.clientY, y0: e.clientY };
    },
    pointermove(e) {
      const c = cur, d = c.drag;
      if (!d || e.pointerId !== d.pid) return;
      d.y = e.clientY;
      if (!d.live) {
        if (Math.abs(d.y - d.y0) < SLOP) return;
        const list = rowsOf(c).map(c.o.id);
        Object.assign(d, { live: true, list, from: list.indexOf(d.id), base: [...c.ids], on: !c.ids.has(d.id), at: -1 });
        requestAnimationFrame(roll);
      }
      sweep();
    },
    pointerup: letGo,
    pointercancel: letGo,
    touchstart(e) { if (cur.root.contains(e.target) && !e.target.closest(PASS)) e.stopPropagation(); },
    touchmove(e) { if (cur.drag && e.cancelable) e.preventDefault(); },   // 丸の列から始まった指は、送りに渡さない
    click(e) {
      const c = cur;
      if (!c.root.contains(e.target)) {
        if (e.target.closest("#app") && !c.bar.contains(e.target)) close();   // 上の帯・ほかの席：やめて、そのまま通す
        return;
      }
      if (e.target.closest(PASS)) return;
      stop(e);
      if (c.skip) { c.skip = false; return; }
      const row = rowAt(c, e.target, e.clientX, e.clientY);
      if (row) toggle(row, e.shiftKey);
    },
    contextmenu(e) { if (cur.root.contains(e.target)) stop(e); },
    keydown(e) {
      if (covered()) return;
      if (e.key === "Escape") { stop(e); close(); }
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a" && cur.o.all !== false && !e.target.closest("input, textarea, [contenteditable]")) { stop(e); all(true); }
    },
  };

  function all(on) {
    KN.motion.fire("select");
    cur.ids = new Set(on ? rowsOf(cur).map(cur.o.id) : []);
    paint();
  }

  /* ---------------- 出す・しまう ---------------- */

  /** 広い幅では、一覧の段の下に（右の段に掛けない）。 */
  function fit() {
    const c = cur, row = c && rowsOf(c)[0];
    if (row) c.bar.style.setProperty("--pick-r", `${Math.round(row.getBoundingClientRect().right)}px`);
  }

  function open(root, o, first) {
    close();
    if (o.start) o.start();
    const bar = node(html`
      <div class="pickbar" role="toolbar" aria-label="選択中の操作">
        <div class="pickbar-h">
          ${o.all === false ? html`<span></span>` : html`<button type="button" class="js-all">すべて選択</button>`}
          <span class="pickbar-n" role="status"></span>
          <button type="button" class="js-end">キャンセル</button>
        </div>
        <div class="pickbar-t"></div>
      </div>`);
    cur = { root, o, bar, ids: new Set(first == null ? [] : [first]), last: first, screen: doc.dataset.screen, drag: null, skip: false };
    bar.querySelector(".js-end").addEventListener("click", () => { KN.motion.fire("select"); close(); });
    if (o.all !== false) bar.querySelector(".js-all").addEventListener("click", (e) => all(e.currentTarget.textContent === "すべて選択"));
    document.getElementById("app").append(bar);
    doc.classList.add("is-picking");
    root.classList.add("pick-root");
    /* 電話では、下の帯と＋は帯の下に隠れる。読み上げと Tab にも渡さない。 */
    cur.under = window.matchMedia("(max-width: 839.98px)").matches ? [...document.querySelectorAll("#app > .tabbar, #app > .dock")].filter((x) => !x.inert) : [];
    cur.under.forEach((x) => { x.inert = true; });
    Object.keys(TAKE).forEach((t) => window.addEventListener(t, TAKE[t], { capture: true, passive: false }));
    cur.size = new ResizeObserver(fit);   // 窓の幅だけでなく、左の列をたたんだときも
    cur.size.observe(root);
    cur.rows = new MutationObserver((ms) => { if (!KN.feel.own(ms)) paint(); });
    cur.rows.observe(root, { childList: true, subtree: true });
    cur.seat = new MutationObserver(() => { if (cur && doc.dataset.screen !== cur.screen) close(); });
    cur.seat.observe(doc, { attributes: true, attributeFilter: ["data-screen"] });
    fit();
    paint();
  }

  function close() {
    const c = cur;
    if (!c) return;
    cur = null;
    [c.rows, c.seat, c.size].forEach((x) => x.disconnect());
    Object.keys(TAKE).forEach((t) => window.removeEventListener(t, TAKE[t], { capture: true }));
    doc.classList.remove("is-picking");
    c.root.classList.remove("pick-root");
    c.under.forEach((x) => { x.inert = false; });
    const back = c.bar.contains(document.activeElement) && rowsOf(c).find((el) => c.o.id(el) === c.last);
    if (back && mainOf(back)) mainOf(back).focus({ preventScroll: true });
    c.root.querySelectorAll(".pick-row").forEach((el) => {
      el.classList.remove("pick-row", "is-picked");
      const b = mainOf(el);
      if (b) b.removeAttribute("aria-pressed");
    });
    c.bar.inert = true;
    c.bar.classList.add("is-off");
    setTimeout(() => c.bar.remove(), KN.motion.still() ? 0 : KN.motion.ms("--m-nav"));
  }

  /**
   * 一覧に持たせる。返すのは「この行から選びはじめる」口（id を渡さなければ、何も選ばずに）。
   * o … { rows: 行の選択子, id: 行 → id, can: いま選べるか, tools: (ids, 終える) → [{ icon, label, danger, off, onPick(釦) }],
   *       start: 始める前に, all: false なら「すべて選択」を置かない }
   */
  function wire(root, o) {
    root.addEventListener("click", (e) => {
      if (cur || !(e.metaKey || e.ctrlKey) || !o.can()) return;
      const row = e.target.closest(o.rows);
      if (!row) return;
      stop(e);
      open(root, o, o.id(row));
    }, true);
    return (id) => { if (o.can()) open(root, o, id); };
  }

  KN.pickMany = { wire, close, isOn: () => !!cur };
})();
