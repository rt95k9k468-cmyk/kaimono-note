/* 案内：吹き出しで一つずつ（docs/social/screen.md「案内」）。手順 [{ at: () => 要素, say, go? }] は呼ぶ側。
   無い段は飛ばす。光った所を押すと働きはそのまま、紙・小窓が閉じてから次へ。指は輪の外の四枚が受ける。
   見たかは記録の外の鍵（kn-tour）。 */
(function () {
  "use strict";
  const KN = window.KN, KEY = "kn-tour";
  const list = () => { try { return (localStorage.getItem(KEY) || "").split(" "); } catch (_) { return []; } };
  const seen = (id) => list().includes(id);
  let T = null;

  function start(id, steps) {
    stop();
    try { if (!seen(id)) localStorage.setItem(KEY, [...list(), id].join(" ").trim()); } catch (_) {}
    const w = KN.util.node(KN.util.html`<div class="tour">${[0, 1, 2, 3].map(() => KN.util.html`<div class="tour-block"></div>`)}<div class="tour-ring"></div>
      <div class="tour-bub" role="dialog" aria-label="使い方"><p class="tour-say" aria-live="polite"></p><div class="tour-foot">
      <button type="button" class="btn btn-ghost js-stop">スキップ</button><button type="button" class="btn btn-primary js-next">次へ</button></div></div></div>`);
    const $ = (s) => w.querySelector(s);
    T = { steps, i: 0, w, ring: $(".tour-ring"), bub: $(".tour-bub"), say: $(".tour-say"), next: $(".js-next"), blocks: [...w.querySelectorAll(".tour-block")] };
    $(".js-stop").addEventListener("click", stop);
    T.next.addEventListener("click", () => step(T.i + 1));
    document.body.append(w);
    on(document.addEventListener.bind(document), window.addEventListener.bind(window));
    step(0);
  }
  const on = (d, win) => { d("click", onTap, true); d("keydown", onKey, true); d("scroll", queue, true); win("resize", queue); };

  function step(i) {
    const s = T && T.steps[i];
    if (!s) { stop(); return; }
    T.i = i;
    if (s.go) s.go();
    const el = s.at();
    if (!el || !el.getClientRects().length) { step(i + 1); return; }
    T.el = el;
    el.scrollIntoView({ block: "nearest" });
    T.say.textContent = s.say;
    T.next.textContent = i === T.steps.length - 1 ? "完了" : "次へ";
    T.w.hidden = false;
    place();
    T.next.focus({ preventScroll: true });
  }

  const put = (e, x, y, w, h) => { e.style.transform = `translate(${x}px,${y}px)`; e.style.width = `${Math.max(0, w)}px`; e.style.height = `${Math.max(0, h)}px`; };
  function place() {
    if (!T || T.w.hidden) return;
    if (!T.el.isConnected && !(T.el = T.steps[T.i].at())) { step(T.i + 1); return; }   // 組み直されたら引き直す
    /* 測るのは書く前に（docs/traps.md）。 */
    const r = T.el.getBoundingClientRect(), bw = T.bub.offsetWidth, bh = T.bub.offsetHeight, W = innerWidth, H = innerHeight, g = 12;
    const m = r.width > W - 24 || T.el.matches(".sc-tab") ? 0 : 6;   // 帯は縁まで自分の地。広げると、上の写真が窓の中に細くのぞく
    const x = Math.round(Math.max(0, r.left - m)), y = Math.round(Math.max(0, r.top - m));
    const w = Math.round(Math.min(W, r.right + m)) - x, h = Math.round(Math.min(H, r.bottom + m)) - y;
    const [a, b, c, d] = T.blocks;
    put(a, 0, 0, W, y); put(b, 0, y + h, W, H - y - h); put(c, 0, y, x, h); put(d, x + w, y, W - x - w, h); put(T.ring, x, y, w, h);
    const by = y + h + g + bh <= H - g ? y + h + g : Math.max(g, y - g - bh);
    T.bub.style.transform = `translate(${Math.round(Math.min(Math.max(g, r.left + r.width / 2 - bw / 2), W - bw - g))}px,${by}px)`;
  }
  function queue() { if (T && !T.raf) T.raf = requestAnimationFrame(() => { if (T) { T.raf = 0; place(); } }); }

  function onTap(e) {
    if (!T || T.w.hidden || !T.el.contains(e.target)) return;
    const next = T.i + 1, wait = () => {
      if (!T) return;
      if (KN.ui.sheetsOpen() || document.querySelector(".note-pop")) T.wait = setTimeout(wait, 200); else step(next);
    };
    T.w.hidden = true;
    T.wait = setTimeout(wait, 80);
  }
  /* Tab は吹き出しの釦と光った所だけを回る（ほかは四枚の地の下で、押せない）。 */
  const FOC = "button, a[href], input, select, textarea, [tabindex]";
  function onKey(e) {
    if (!T || T.w.hidden || (e.key !== "Escape" && e.key !== "Tab")) return;
    e.stopImmediatePropagation();
    if (e.key === "Escape") { stop(); return; }
    e.preventDefault();
    const lit = T.el.matches(FOC) ? T.el : T.el.querySelector(FOC), l = [...T.bub.querySelectorAll("button"), lit].filter(Boolean), i = l.indexOf(document.activeElement);
    l[(i + (e.shiftKey ? l.length - 1 : 1)) % l.length].focus({ preventScroll: true });
  }

  function stop() {
    if (!T) return;
    clearTimeout(T.wait);
    cancelAnimationFrame(T.raf);
    T.w.remove();
    on(document.removeEventListener.bind(document), window.removeEventListener.bind(window));
    T = null;
  }

  KN.tour = { start, stop, seen, on: () => !!T };
})();
