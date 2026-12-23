/* =========================================================
   くらしノート — 起動の顔（docs/screens-nav.md「起動の一瞬」）

   iPhone の純正のアプリは、閉じられたあとの起動でも、前の画面の絵が先に出て、組み上がった画面へ溶ける。
   ウェブのアプリは js が組み終わるまで白い。そこで隠れるたびに `#app` の写しを、見せる手順ごと一本の
   script（`js/_face.js`）にして、Service Worker に置いてもらう（記録とは別の置き場）。入口を出す Service Worker がそれを
   body の頭で読ませ（sw.js の dressed）、組む前に写しが画面いっぱいに出る。組み終えたら溶かして外す。

   ・見せるのは、居た場所へ戻れるとき（app.js の takePlace と同じ条件・同じ控え）だけ、画面まるごと。
     そうでなければ、やることの上の帯と下の帯だけ。日が替わっていたら、日付の字は伏せる。
   ・鍵のかかる席（archive・ノート）と、紙が開いている・打っている・覆いの出ている画面は写さない。字の入った欄がある画面
     （さがすの答えには日記の行も並ぶ）と、広い画面で鍵を開けているあいだ（見開きに日記が出る）も。
   ・出ているあいだの一押しは控えておき、組み終えたら、見えていた物と同じ物がそこに在るときだけ押し直す（again）。
   ・組み終わらなかった回の次は出さない（TRY の印）。写しが悪さをしても、続けて二度は起きない。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const TRY = "kurashi-face-try";
  const HOME = "todo";
  const SEATS = ["todo", "list", "prices", "diet", "social", "settings"];

  /** やることの骨組み（上の帯と下の帯）。ほかの席から離れたときにも使うので、やることに居るあいだに覚える。 */
  let home = null;

  const rootHas = (c) => document.documentElement.classList.contains(c);
  /** 写してよい静かな画面か。 */
  const quiet = () => !rootHas("kb-open") && !rootHas("is-locked") && !rootHas("is-replica")
    && !document.querySelector(".sheet, .set-layer.is-sheetish, .screen.is-under");

  /** 席の中身まで写してよいか。 */
  const plain = () => ![...document.querySelectorAll("#app input, #app textarea")].some((n) => n.type !== "checkbox" && n.type !== "radio" && n.value !== n.defaultValue)
    && !(window.innerWidth >= 768 && KN.lock && KN.lock.enabled() && !KN.lock.isLocked());

  /** `#app` の写し。whole でなければ、席の中身を抜いた骨組み。 */
  function copy(whole) {
    const app = document.getElementById("app");
    const el = app.cloneNode(true);
    const to = el.querySelectorAll("*");
    app.querySelectorAll("*").forEach((n, i) => {
      /* 写しに乗らないもの：送り位置と、押して変わった印。 */
      if (n.scrollTop > 0) to[i].setAttribute("data-face-y", n.scrollTop);
      if (n.scrollLeft > 0) to[i].setAttribute("data-face-x", n.scrollLeft);
      if (n.type === "checkbox" || n.type === "radio") to[i].toggleAttribute("checked", n.checked);
    });
    el.querySelectorAll(whole ? ".screen:not(.is-active), .fab-menu" : ".screen, .fab-menu").forEach((n) => n.remove());
    /* この起動の中だけの絵の URL は、次の起動では読めない。 */
    el.querySelectorAll('[src^="blob:"]').forEach((n) => n.removeAttribute("src"));
    el.querySelectorAll('[style*="blob:"]').forEach((n) => { n.style.backgroundImage = "none"; });
    const root = document.documentElement;
    const data = {};
    [...root.attributes].forEach((a) => { if (a.name.startsWith("data-")) data[a.name] = a.value; });
    return { html: el.outerHTML, data, css: root.style.cssText, y: app.getBoundingClientRect().top,
      cls: ["fit-fields", "has-fab", "rail-fold"].filter(rootHas), day: KN.util.todayKey() };
  }

  /** 隠れるとき（app.js の keepPlace）。place は、いま置いた居た場所の控え。 */
  function keep(place) {
    const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
    if (!sw) return;
    try {
      const ok = quiet();
      const seat = place.seat;
      const tab = seat === "settings" ? place.from[place.from.length - 1] : seat;
      if (ok && seat === HOME) home = copy(false);
      const d = { at: place.at, w: window.innerWidth, seat, home,
        whole: ok && SEATS.includes(seat) && SEATS.includes(tab) && plain() ? copy(true) : null };
      /* 自分では置かない：閉じる頁が Cache へ置きかけて消えると、Chromium は置き場がどれも返事をしなくなり、入口も開けない。 */
      sw.postMessage({ type: "kn-face", text: `(${paint})(${JSON.stringify(d)});` });
    } catch (_) { /* 離れることを妨げない */ }
  }

  /** 起動の最初の一手。**この中だけで完結させること**——文字にして置き、次の起動（版が違うこともある）で
      ほかの js より先に走る。 */
  function paint(d) {
    try {
      const TRY = "kurashi-face-try";
      if (localStorage.getItem(TRY)) { localStorage.removeItem(TRY); return; }
      if (window.innerWidth !== d.w) return;
      const t = new Date();
      const day = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
      const p = JSON.parse(localStorage.getItem("kaimono-note-resume") || "null");
      const hash = location.hash.slice(1);
      const whole = d.whole && p && p.at === d.at && t >= d.at && t - d.at < 30 * 60 * 1000 && d.whole.day === day
        && (!hash || hash === d.seat);
      const f = whole ? d.whole : /^(|todo|cal-back|due=.*)$/.test(hash) ? d.home : null;
      if (!f) return;
      localStorage.setItem(TRY, "1");
      const root = document.documentElement;
      const old = f.day !== day;
      Object.keys(f.data).forEach((k) => root.setAttribute(k, old && k === "data-accent" && /^d\d$/.test(f.data[k]) ? `d${t.getDay()}` : f.data[k]));
      f.cls.forEach((c) => root.classList.add(c));
      root.style.cssText += `;${f.css}`;
      const el = document.createElement("div");
      el.id = "kn-face";
      el.className = old ? "is-old" : "";
      el.inert = true;
      el.setAttribute("aria-hidden", "true");
      el.style.top = `${f.y}px`;
      el.innerHTML = f.html;
      document.body.append(el);
      el.querySelectorAll("[data-face-y], [data-face-x]").forEach((n) => {
        n.scrollTop = +n.getAttribute("data-face-y") || 0;
        n.scrollLeft = +n.getAttribute("data-face-x") || 0;
      });
      window.KN_FACE = whole ? "whole" : "home";
      /* まだ組まれていないあいだの一押しは、どこを押したかだけ控える（組み終えたら again が押し直す）。click は待たない
         ——iPhone は、受け手の無い所の一押しを click にしない。 */
      const tap = window.KN_FACE_TAP = {}, stop = new AbortController();
      const at = (e) => {
        if (e.type === "pointerdown") { tap.down = [e.clientX, e.clientY, e.timeStamp]; return; }
        const a = tap.down;
        if (a && e.timeStamp - a[2] < 500 && Math.hypot(e.clientX - a[0], e.clientY - a[1]) < 10) Object.assign(tap, { x: e.clientX, y: e.clientY, t: e.timeStamp });
      };
      ["pointerdown", "pointerup"].forEach((n) => addEventListener(n, at, { capture: true, signal: stop.signal }));
      tap.end = () => stop.abort();
      setTimeout(() => el.remove(), 5000);   // 組み終わらなかったら、自分から退く
      /* 描く番を一度回してから次の束へ：束は控えから続けて届き、隙間なく走るので、そのままだと顔が描かれるのは
         組み終わる頃になる。描けたと知らせるまで、sw.js が次の一本（_paint.js）を持っている。 */
      const k = new URL(document.currentScript.src).searchParams.get("k");
      const told = () => navigator.serviceWorker.controller.postMessage({ type: "kn-painted", k });
      requestAnimationFrame(() => setTimeout(told));
      document.write(`<script src="js/_paint.js?k=${k}"></${"script"}>`);
    } catch (_) { /* 出せなければ、白いまま組む */ }
  }

  /** 組みはじめる（boot の頭）。組むあいだは写しを DOM から外す：同じ名の要素が二つあると、組む側の問い合わせが、まだ無い
      本物のかわりに写しを拾う。外してから戻すまで一続き（描く番が来ない）なので、画面には出たまま。 */
  let el = null;
  function off() {
    const tap = window.KN_FACE_TAP;
    if (tap) {
      tap.end();   // ここから先の一押しは、組み終えた本物に届く。届いたら、控えのほうは捨てる
      addEventListener("pointerdown", () => { tap.x = null; }, { capture: true, once: true });
    }
    el = document.getElementById("kn-face");
    if (el) el.remove();
  }

  /** 顔が出ているあいだに押した物を、組み上がった画面で押し直す。見えていた物と同じ口・同じ行・同じ字が、同じ所に在るときだけ。 */
  function again() {
    const p = window.KN_FACE_TAP;
    window.KN_FACE_TAP = null;
    if (!p || p.x == null || performance.now() - p.t > 2500 || document.querySelector(".sheet")) return;
    const sign = (n) => {
      const b = n && n.closest("button, a[href], [role='button']"), row = b && b.closest("[data-id]");
      return b && !b.disabled ? { b, is: JSON.stringify([b.tagName, row && row.dataset.id, Object.entries(b.dataset).sort(),
        ["aria-label", "aria-checked", "aria-pressed", "aria-expanded"].map((a) => b.getAttribute(a)), b.dataset.tab ? "" : b.textContent.trim()]) } : null;
    };
    el.inert = false;
    el.style.pointerEvents = "auto";
    const saw = sign(document.elementFromPoint(p.x, p.y));
    el.inert = true;
    el.style.pointerEvents = "";
    const now = sign(document.elementFromPoint(p.x, p.y));
    if (!saw || !now || !el.contains(saw.b) || el.contains(now.b) || saw.is !== now.is) return;
    if (now.b.matches(".add-fab")) KN.ui.pressAt(p.x, p.y);
    now.b.click();
  }

  /** 組み終えた（boot の終わり）。送り位置は二枚あとに決まる（putPlace）ので、その次の一枚から溶かす。 */
  function lift() {
    try { localStorage.removeItem(TRY); } catch (_) { /* 読めない端末 */ }
    if (el) {
      document.body.append(el);
      el.querySelectorAll("[data-face-y], [data-face-x]").forEach((n) => {   // 外すと送り位置は頭へ戻る
        n.scrollTop = +n.getAttribute("data-face-y") || 0;
        n.scrollLeft = +n.getAttribute("data-face-x") || 0;
      });
    }
    const later = (n, fn) => requestAnimationFrame(() => (n ? later(n - 1, fn) : fn()));
    const gone = () => {
      if (el) el.remove();
      window.KN_FACE = "";
      if (KN.app.activeScreen() === HOME && quiet()) try { home = copy(false); } catch (_) { /* 次に隠れるときに */ }
    };
    later(3, () => {
      if (el) try { again(); } catch (_) { /* 押し直せなければ、もう一度押してもらう */ }
      if (!el || KN.motion.still()) return gone();
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: KN.motion.ms("--m-boot"), easing: "linear" }).finished.then(gone, gone);
    });
  }

  KN.face = { keep, off, lift };
})();
