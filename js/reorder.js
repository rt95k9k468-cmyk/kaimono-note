/* =========================================================
   くらしノート — long-press to lift, drag to reorder

   Press and hold a row and it lifts off the list — a shadow under it, a
   fraction larger, following your finger. The rows it passes glide aside, and
   a faded copy of the row itself sits in the gap they open, showing exactly
   where it will land while you are still holding it. Let go and it settles
   onto its own ghost.

   Holding still is what starts it. Moving first means you meant to scroll the
   list or swipe the row away, and those keep working untouched: the lift is
   cancelled the moment the finger travels more than a few pixels before the
   timer is up.
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { haptic } = KN.util;

  /* press HOLD before the row lifts; travel further than CANCEL first and it was a scroll
     (KN.gesture, the same weight as the timeline and the road) */
  const { HOLD, HOLD_SLOP: CANCEL } = KN.gesture;
  const EDGE   = 64;    // how near the end of the list auto-scroll starts
  const SPEED  = 14;    // auto-scroll, px per frame at the very edge
  const DROP   = 190;   // how long the row takes to settle into its gap

  let drag = null;
  /* The notes tree carries its rows with its own lift (js/note-drag.js — a tree,
     not a flat list); while it holds one, everything that stands down for a
     lifted row here stands down for that too. */
  let held = false;

  /** True while a row is lifted — other gesture handlers stand down on this. */
  const isActive = () => !!drag || held;
  const hold = (on) => { held = !!on; };

  /**
   * @param {Element} container  the list; only its direct children move
   * @param {object} opts
   * @param {string} opts.item   selector for the rows
   * @param {Function} opts.onDrop  (fromIndex, toIndex) — commit the new order
   * @param {string} [opts.handle]  selector for a grab handle inside the row.
   *        A press that lands on one lifts the row **at once** — no hold. A
   *        handle is a thing whose only job is to be dragged, so waiting on a
   *        timer says nothing the handle has not already said. It also lets
   *        rows made of text fields be reordered at all: holding still on an
   *        input is how you place a caret, not how you pick a row up.
   * @param {string} [opts.ignore]  selector inside the row that has its own long press — never lifts the row
   * @param {Function} [opts.blocked]  return true to refuse to start
   * @param {Function} [opts.onCross]  (clientY) => target|null, asked every frame
   *        while dragging; a truthy target means the row is over somewhere
   *        else and the drop belongs to that instead of to this list
   * @param {Function} [opts.onDropCross]  (target) — commit that move
   * @param {Function} [opts.onStill]  (row, held, touched) — lifted and not travelling: asked while still held (held = true, returns the
   *        open menu so that moving on can close it), or on letting go if that came sooner.
   *        買うものの☆の付け外し（docs/redesign.md R5「付け外しは品物の紙と長押し」）。一行の組も持ち上がる。
   */
  function attach(container, opts) {
    container.addEventListener("pointerdown", (e) => arm(e, container, opts));
    KN.motion.holdable(container);
    KN.feel.grip(container, opts.item);
  }

  /* ---------------- the press ---------------- */

  function arm(e, container, opts) {
    if (drag) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (opts.blocked && opts.blocked()) return;
    if (e.pointerType !== "mouse" && KN.motion.rolling(e.target)) return;

    const el = e.target.closest(opts.item);
    if (!el || el.parentElement !== container) return;
    if (opts.ignore && e.target.closest(opts.ignore)) return;

    const startX = e.clientX, startY = e.clientY, pointerId = e.pointerId;
    // Lifting happens mid-press, and iPhone plays nothing a finger has not
    // touched yet — open the sound now (docs/motion.md の「手ざわりの表」).
    KN.motion.wakeSound();

    // A press on a handle is already the whole gesture — lift on the spot.
    if (opts.handle && e.target.closest(opts.handle)) {
      // Otherwise the press selects the text of the field beside it, and the
      // browser decides half way through that it is dragging that selection.
      e.preventDefault();
      lift({ container, opts, el, pointerId, startY, touched: e.target });
      return;
    }

    const moved = (ev) => {
      if (ev.pointerId !== pointerId) return;
      if (Math.abs(ev.clientX - startX) > CANCEL || Math.abs(ev.clientY - startY) > CANCEL) done();
    };
    const done = () => {
      clearTimeout(timer);
      document.removeEventListener("pointermove", moved);
      document.removeEventListener("pointerup", done);
      document.removeEventListener("pointercancel", done);
    };
    const timer = setTimeout(() => { done(); lift({ container, opts, el, pointerId, startY, touched: e.target }); }, HOLD);

    document.addEventListener("pointermove", moved);
    document.addEventListener("pointerup", done);
    document.addEventListener("pointercancel", done);
  }

  /* ---------------- the lift ---------------- */

  function lift({ container, opts, el, pointerId, startY, touched }) {
    // 二本目の指の時計が後から鳴っても、持ち上げているほうを奪わない（奪うと先の行と影が残る）。
    if (drag) return;
    const kids = Array.prototype.filter.call(container.children, (k) => k.matches(opts.item));
    const from = kids.indexOf(el);
    if (from < 0 || !el.isConnected) return;   // 待つあいだに組み直された
    /* One row on its own has nowhere to go *within* its list — but if the
       screen accepts drops elsewhere (the todo groups are days), picking it up
       is exactly how it gets there, so a group of one still lifts. */
    if (kids.length < 2 && !opts.onCross && !opts.onStill) return;

    // Measured once, before anything moves. Everything after this is arithmetic
    // on these numbers, so a row half way through its own transition cannot
    // feed a wrong position back in.
    const rects = kids.map((k) => k.getBoundingClientRect());
    const gap = rects.length > 1 ? Math.max(0, rects[1].top - rects[0].bottom) : 0;
    const scroller = findScroller(container);

    /* A faded stand-in for the row, parked in whichever gap it would drop into.
       Without it the gap is just a hole in the list and you have to picture
       what goes there; with it, the answer is on screen the whole time.

       Positioned rather than laid out, and sized from the measurement above, so
       adding it to the container cannot disturb the rows it is standing among.
       Inert too — aria-hidden, untabbable — because it is a picture of a row
       that already exists a couple of hundred pixels further up. */
    const contRect = container.getBoundingClientRect();
    const ghost = el.cloneNode(true);
    ghost.classList.add("reorder-ghost");
    ghost.removeAttribute("id");
    ghost.setAttribute("aria-hidden", "true");
    ghost.querySelectorAll("button, input, a, [tabindex]").forEach((c) => c.setAttribute("tabindex", "-1"));
    ghost.style.left = Math.round(rects[from].left - contRect.left) + "px";
    ghost.style.width = Math.round(rects[from].width) + "px";
    ghost.style.height = Math.round(rects[from].height) + "px";
    container.append(ghost);

    drag = {
      container, opts, el, kids, rects, from, to: from, touched,   // touched … 指を置いた所（行の中の丸は、行とは別の小窓を持てる）
      // What the rows in between move by is the lifted row's own height —
      // it is the space that opens where it was and closes where it lands,
      // whatever the rows around it happen to measure.
      step: rects[from].height + gap,
      scroller, startScroll: scroller ? scroller.scrollTop : 0,
      startY, clientY: startY, far: 0, pointerId, raf: 0,
      ghost, contTop: contRect.top,
    };

    container.classList.add("is-reordering");
    el.classList.add("reorder-lift");
    KN.motion.take(el, pointerId);

    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onUp);
    // The list must not scroll under a row being carried across it.
    document.addEventListener("touchmove", swallowTouch, { passive: false });

    KN.motion.fire("lift");
    paint();
    drag.raf = requestAnimationFrame(tick);
    /* 持ち上げたまま止まっていれば、行の小窓が出る。動かせば引っ込んで、そのまま運べる（iPhone の長押しと同じ）。 */
    if (opts.onStill) drag.wait = setTimeout(() => { if (drag && drag.el === el && drag.far <= CANCEL) drag.menu = opts.onStill(el, true, touched); }, KN.gesture.PEEK);
  }

  const swallowTouch = (e) => { if (drag) e.preventDefault(); };

  function onMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    drag.clientY = e.clientY;
    drag.far = Math.max(drag.far, Math.abs(e.clientY - drag.startY));
    if (drag.far > CANCEL && drag.menu) { drag.menu.close(); drag.menu = null; }   // 動かしたら、運ぶほう
  }

  /* Auto-scroll and painting share a frame loop rather than riding on pointer
     events: holding the finger still at the end of the list still has to keep
     scrolling, and no pointer events arrive while it is still. */
  function tick() {
    if (!drag) return;
    if (!drag.menu) { autoScroll(); paint(); }   // 小窓が出ているあいだ、後ろは止めておく
    drag.raf = requestAnimationFrame(tick);
  }

  function autoScroll() {
    const d = drag;
    if (!d.scroller) return;
    const r = d.scroller.getBoundingClientRect();
    let v = 0;
    if (d.clientY < r.top + EDGE) v = -SPEED * Math.min(1, (r.top + EDGE - d.clientY) / EDGE);
    else if (d.clientY > r.bottom - EDGE) v = SPEED * Math.min(1, (d.clientY - (r.bottom - EDGE)) / EDGE);
    if (v) d.scroller.scrollTop += v;
  }

  function paint() {
    const d = drag;
    /* Carried out of its own list and over another one. The todo screen uses
       this to reschedule by dragging: the groups are days, so dropping a row
       into 「明日」 is how a thing becomes tomorrow's. Asked every frame, so
       the target can light up while the finger is still over it. */
    if (d.opts.onCross) d.cross = d.opts.onCross(d.clientY) || null;
    // Scrolling moves the row's own layout position along with everything
    // else, so it has to be added back in for the row to stay under the finger.
    const delta = (d.clientY - d.startY) + (d.scroller ? d.scroller.scrollTop - d.startScroll : 0);
    d.el.style.transform = `translate3d(0, ${Math.round(delta)}px, 0)`;

    const mid = d.rects[d.from].top + d.rects[d.from].height / 2 + delta;
    let to = d.from;
    for (let i = d.from - 1; i >= 0; i--) {
      if (mid < d.rects[i].top + d.rects[i].height / 2) to = i; else break;
    }
    for (let i = d.from + 1; i < d.rects.length; i++) {
      if (mid > d.rects[i].top + d.rects[i].height / 2) to = i; else break;
    }
    if (to !== d.to) { d.to = to; haptic(8); }
    placeGhost();

    d.kids.forEach((k, i) => {
      if (i === d.from) return;
      let shift = 0;
      if (d.to > d.from && i > d.from && i <= d.to) shift = -d.step;
      else if (d.to < d.from && i >= d.to && i < d.from) shift = d.step;
      k.style.transform = shift ? `translate3d(0, ${shift}px, 0)` : "";
    });
  }

  /** Put the stand-in where the row would land — the same slot the gap opens. */
  function placeGhost() {
    const d = drag;
    if (!d.ghost) return;
    d.ghost.style.top = Math.round(slotTop(d) - d.contTop) + "px";
  }

  /** Viewport-space top of the gap for the current target, measured against the
   *  positions everything had when the lift started. */
  function slotTop(d) {
    const a = d.rects[d.from];
    if (d.to > d.from) return d.rects[d.to].bottom - a.height;
    if (d.to < d.from) return d.rects[d.to].top;
    return a.top;
  }

  /* ---------------- the drop ---------------- */

  function onUp(e) {
    if (!drag || (e && e.pointerId !== drag.pointerId)) return;
    const d = drag;
    drag = null;

    clearTimeout(d.wait);
    cancelAnimationFrame(d.raf);
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerup", onUp);
    document.removeEventListener("pointercancel", onUp);
    document.removeEventListener("touchmove", swallowTouch);

    const a = d.rects[d.from];
    const landing = slotTop(d);
    const scrolled = d.scroller ? d.scroller.scrollTop - d.startScroll : 0;

    d.el.classList.remove("reorder-lift");
    d.el.classList.add("reorder-drop");
    d.el.style.transform = `translate3d(0, ${Math.round(landing - a.top + scrolled)}px, 0)`;
    KN.motion.fire("drop");

    // The press that lifted the row would otherwise land as a tap on release
    // and open whatever the row opens.（次に触れたら解く——出たばかりの小窓をすぐ押しても効くように）
    KN.motion.eatClick();

    // The stand-in fades out from under the row settling onto it, so the two
    // are never both solid in the same place.
    if (d.ghost) d.ghost.classList.add("is-going");

    setTimeout(() => {
      d.container.classList.remove("is-reordering");
      if (d.ghost) d.ghost.remove();
      d.kids.forEach((k) => {
        k.style.transform = "";
        k.classList.remove("reorder-drop");
      });
      // Committing last means the re-render it triggers replaces rows that are
      // already sitting where they belong, so nothing jumps at the swap.
      if (d.cross) d.opts.onDropCross(d.cross);
      else if (d.to !== d.from) d.opts.onDrop(d.from, d.to);
      else if (d.opts.onStill && !d.menu && d.far <= CANCEL) d.opts.onStill(d.el, false, d.touched);
    }, DROP);
  }

  function findScroller(el) {
    let n = el.parentElement;
    while (n && n !== document.body) {
      const o = getComputedStyle(n).overflowY;
      if (o === "auto" || o === "scroll") return n;
      n = n.parentElement;
    }
    return null;
  }

  /** Move one entry of a list and write the result back as `order` fields. */
  function applyOrder(records, from, to, pick) {
    const ids = records.map((r) => r.id);
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    KN.store.update((s) => {
      ids.forEach((id, i) => {
        const rec = pick(s).find((r) => r.id === id);
        if (rec) rec.order = i;
      });
    });
  }

  KN.reorder = { attach, isActive, applyOrder, hold };
})();
