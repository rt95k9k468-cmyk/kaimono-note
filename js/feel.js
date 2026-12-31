/* =========================================================
   くらしノート — iPhone を震わせる（docs/motion.md の「iPhone で震わせる」）

   iPhone の Safari には、震えを頼む命令が無い（navigator.vibrate を持たない）。震えるのは、切り替えのつまみ
   `<input type="checkbox" switch>` が**本物の指で**切り替わった拍だけ。JS から押したことにしても震えない。

   頼む側は、どの端末でも同じ `haptic()`・`KN.motion.fire()` を呼ぶ。ここの pulse() が、いまの指に合う道を選ぶ：

     ・**押した拍**（click の途中）… 触れた拍に、透明な <label> を指の下へ置いておく（lay）。離すと click は label に
       当たり、いつもの道で押すものへ上がる。その途中で頼まれたら、label の中へつまみを入れる。label は click の終わりに
       中のつまみへ渡し、つまみが震える。頼まれなければ、つまみの無い label は何もしない。指を奪わないので、送り・滑り・
       取り消しは端末のまま。
     ・**押さえているあいだ**（長押し・持ち上げ・またぐたび）… 指がつまみの上から始まっていれば、指ではなく**つまみのほうを
       動かす**（beat）。次に指が揺れた拍に、指がつまみの真ん中をまたいだことになって震える。
     ・**離した拍**（pointerup・touchend）… すぐあとの click に乗せる。click の来ない指（払った・運んだ）は震えない。

   つまみは、触れる前から指の下に居ないと働かない。先に重ねておくのは二つだけ：

     FEEL … 離した拍にいつも震える、小さな釦（下の一覧）。出てきたらすぐ付ける。仕事より先に震える。
     grip … 押さえると何かが起きる物の中の釦。長押しを付ける所（ui.js の rowMenu・reorder.js ほか）が名乗る。つまみは触れて
            いるあいだだけ働き、押した拍は label に任せる（送りを奪わない）。見えている分だけ、手の空いた拍に付ける。

   入れないもの：a[href]・summary・form の送信ボタン（つまみが click を受け取ると、端末の仕事——開く・送る——が起きない）、
   書ける面の中（本文に混ざる）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;

  const FEEL = [
    "button.check",        // 済ませる（やること・手順・買うもの）
    "button.fav",          // ★ 今回買う
    "button.btn-primary",  // 保存・追加・記録する（紙の足もと・確かめの紙）
    "button.btn-danger",   // 消す・置き換える（確かめの紙）
    "button.add-fab",      // ＋
    "button.fab-menu-b",   // ＋ から出る行き先
    "button.key",          // 数字キー
    "button.low-add",      // そろそろ切れそう → 入れる
    '[role="switch"] .toggle', // スイッチのつまみ
  ].join(",");
  /* 名乗る口を通らない、押さえて動かす物：なぞって選ぶ札・回すドラム・掴み手・開いたまま選べる小窓の口・続けて効く −／＋。 */
  const GRIP = '.seg > .seg-btn, .note-wheel-row, .js-sub-grip, button[aria-haspopup="menu"], .stepper-btn';
  /* やることの詳細を開く的には、つまみも label も重ねない——指と click のあいだに物が入ると、実機で開かないことがある。 */
  const BARE = ".tl-open, .wk-ev, .wk-name";
  const PRESS = "button, [role='button'], [role='checkbox'], [role='radio'], [role='tab'], [role='option'], [role='menuitem'], [role='switch']";
  const LEAVE = "a[href], summary, label, input, textarea, select";
  const WRITE = "[contenteditable]:not([contenteditable='false'])";
  const OWN = "feel-pad, .feel-tap";            // ここが入れた物

  /* 重ねる・置くのは iPhone だけ（iPad は震える部品を持たない。パソコン用の表示にした iPhone は、画面の小ささで見分ける）。ほかの端末の
     DOM は変えない。 */
  const on = (() => {
    try {
      const ua = navigator.userAgent || "";
      return !navigator.vibrate && (/iP(hone|od)/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 500));
    } catch (_) { return false; }
  })();

  const isSwitch = (t) => !!(t && t.classList && t.classList.contains("feel-switch"));
  const isGrip = (sw) => !!sw.parentElement && sw.parentElement.classList.contains("is-grip");
  /** 指の当たった物の、本当の相手（重ねたつまみ・label なら、それを入れた物）。 */
  const host = (t) => { const f = t && t.closest && t.closest(OWN); return f ? f.parentElement || t : t; };
  /** 中身の字（innerHTML）。ここが入れた物は数えない——中身が変わったかを字で比べる所のため。 */
  const bare = (el) => {
    if (!el.querySelector(OWN)) return el.innerHTML;
    const c = el.cloneNode(true);
    c.querySelectorAll(OWN).forEach((n) => n.remove());
    c.querySelectorAll("[feel]").forEach((n) => n.removeAttribute("feel"));
    return c.innerHTML;
  };

  KN.feel = {
    on, host, bare, isSwitch, FEEL,
    grip: () => {},                             // (el, sel?, menu?) … el の中（sel の付いた物）を押さえると、何かが起きる。menu … 小窓が出るだけ
    pulse: () => {},                            // 一度、震わせる
    own: () => false,                           // ここが入れた物だけの変化か（MutationObserver の知らせ）
    held: () => false, clicked: () => 0,        // 来なかった click を拾う motion.js のため
  };
  if (!on) return;

  const now = () => performance.now();
  const fingers = (e) => Array.from(e.changedTouches || []);
  const listen = (names, fn, opt) => [].concat(names).forEach((n) => window.addEventListener(n, fn, { capture: true, passive: true, ...opt }));

  function makeSwitch(cls) {
    const sw = document.createElement("input");
    sw.type = "checkbox";
    sw.className = cls;
    sw.tabIndex = -1;
    sw.setAttribute("aria-hidden", "true");      // 読み上げと Tab は、押すものが持つ
    return sw;
  }

  /* ---------------------------------------------------------------
     重ねておくつまみ

     入れ物（feel-pad）が押すものにぴったり重なり、中のつまみはずっと幅が広い。指はつまみの左寄りに乗るので、少しずれたくらいでは
     真ん中をまたがない。beat() が置き場を替えたときだけ、またぐ。
     見えない（opacity 0）が**描かれている**こと——WebKit は描かれていないつまみの指を受け取らない。
     --------------------------------------------------------------- */
  const LEFT = "-1000px", RIGHT = "-3000px";     // つまみの置き場（幅 4000px。css の feel-pad と揃える）

  /** 押し所（::after）を、自分ではなく外の入れ物いっぱいに広げた物か。置き場の基準にすると、押し所が字の幅まで縮む。 */
  const isWide = (b) => {
    if (getComputedStyle(b).position !== "static") return false;
    const c = getComputedStyle(b, "::after");
    return c.position === "absolute" && c.content !== "none";
  };
  function attach(els, grip) {
    const need = [];
    els.forEach((b) => {
      if (!b.isConnected || (b.type === "submit" && b.form)) return;
      const old = b.querySelector(":scope > feel-pad");
      if (!old || old.classList.contains("is-grip") !== grip) need.push([b, old, isWide(b)]);   // 先にぜんぶ読んでから書く
    });
    need.forEach(([b, old, wide]) => {
      if (old) old.remove();
      const sw = makeSwitch("feel-switch"), pad = document.createElement("feel-pad");
      if (grip) pad.className = "is-grip";        // こちらの switch は触れた拍に付ける（始めから付けると、端末がその所の指を自分のものにする）
      else sw.setAttribute("switch", "");
      pad.append(sw);
      b.setAttribute("feel", wide ? "wide" : ""); // 置き場の基準になる（css）。data- にしない：dataset を丸ごと比べる所がある（face.js）
      b.append(pad);
    });
  }

  const collect = (n, into) => {
    if (n.nodeType !== 1 || n.matches(OWN)) return;
    if (n.matches(FEEL)) into.add(n);
    n.querySelectorAll(FEEL).forEach((b) => into.add(b));
  };
  const own = (r) => r.type === "childList" && [...r.addedNodes, ...r.removedNodes].every((n) => n.nodeType === 1 && n.matches(OWN));

  function watch() {
    const first = new Set();
    collect(document.body, first);
    attach(first, false);
    later();
    new MutationObserver((records) => {
      const found = new Set();
      let grew = false;
      records.forEach((r) => {
        if (own(r) && !(r.removedNodes.length && r.target.matches(FEEL))) return;
        grew = grew || r.addedNodes.length > 0;
        r.addedNodes.forEach((n) => collect(n, found));
        if (r.target.matches(FEEL)) found.add(r.target);    // 中身を書き直された釦は、つまみを失う
      });
      /* 触れているあいだに中身を書き直された釦には、指の乗っているつまみを戻す。指の知らせは始まった物へ届き続けるので、外れたままだと
         その手つきが頁に届かなくなる（新しいつまみは、その指を知らない）。 */
      held.forEach((h) => { if (!h.sw.isConnected && h.host.isConnected) h.host.append(h.sw.parentElement); });
      if (found.size) attach(found, false);
      if (grew) later();
    }).observe(document.body, { childList: true, subtree: true });
  }

  /* 押さえて動かす物：見えている釦のうち、名乗った物の中に居るものへ。面が落ち着いてから、指の触れていない拍に少しずつ。 */
  const grips = new WeakMap();                   // 名乗った物 → true か、中の相手（選び方の配列）
  const calm = new WeakMap();                    // 同じ形。長押しの小窓だけの物
  let look = 0;
  let dry = 0, plain = false;                    // 続けて click の来なかった一押しの数・あきらめたか（下の lost）
  const later = (ms) => { clearTimeout(look); if (!plain) look = setTimeout(seek, ms || 300); };
  function grip(el, sel, menu) {
    const to = menu ? calm : grips;
    if (!sel) to.set(el, true);
    else if (to.get(el) !== true) to.set(el, [...new Set([...(to.get(el) || []), sel])]);
  }
  const named = (map, b) => {
    for (let n = b; n && n !== document.body; n = n.parentElement) {
      const g = map.get(n);
      if (g && (g === true || g.some((s) => { const m = b.closest(s); return m && n.contains(m); }))) return true;
    }
    return false;
  };
  /** 縦に送る面の中か。つまみは触れて 200ms で指を自分のものにするので、ゆっくり送りはじめた指が送れなくなる。小窓の一拍より、送れること。 */
  const rolls = (b) => {
    for (let n = b.parentElement; n && n !== document.body; n = n.parentElement) if (/auto|scroll/.test(getComputedStyle(n).overflowY)) return true;
    return false;
  };
  const wants = (b) => b.matches(GRIP) || named(grips, b) || (named(calm, b) && !rolls(b));
  function seek() {
    if (touching) { later(); return; }
    const W = window.innerWidth, H = window.innerHeight, need = [];
    for (const b of document.querySelectorAll(`${PRESS}, ${GRIP}`)) {
      if (b.querySelector("feel-pad") || b.disabled || b.matches(FEEL) || b.matches(BARE)) continue;
      const r = b.getBoundingClientRect();
      if (r.width < 1 || r.bottom < -H / 2 || r.top > H * 1.5 || r.right < 0 || r.left > W) continue;
      /* 中にほかの釦や欄を抱えた物には重ねない（中の物が押せなくなる）。 */
      if (wants(b) && !b.querySelector(`${PRESS}, ${LEAVE}`) && !b.closest(`a[href], summary, ${WRITE}`)) need.push(b);
    }
    attach(need.slice(0, 40), true);
    if (need.length > 40) later(30);
  }

  /* ---------------------------------------------------------------
     押さえているあいだの一拍
     --------------------------------------------------------------- */
  const HELD = 225;   // 触れてから、つまみが指を追いはじめるまで（WebKit は 200ms）
  const LATE = 150;   // これより待たせる一拍は、出さない（遅れた震えは、別のことに感じる）
  const GAP = 50;     // 続けて頼まれたとき、つまる間（ms）
  const held = new Map();       // Touch.identifier → つまみの上から始まって、まだ触れている指
  const last = new WeakMap();   // つまみ → 最後に乗った指（離したあとも。つまみの click が見る）
  let hand = null;              // 震わせる相手（先に触れた一本）
  let touching = 0;
  let t1 = 0, rolled = 0;       // 触れた時刻・最後に何かが送られた時刻
  let bold = true;              // 止められるはずの知らせを、震わせる一回だけ通してよいか

  const place = (h, right) => { h.sw.style.left = right ? RIGHT : LEFT; h.sw.getBoundingClientRect(); };   // 読んで、次の指の知らせまでに確かに動かす
  /** 動かしたあとの指の知らせが、つまみに届いたか（途中で止められなかったか）。届いていれば、もう震えた。 */
  function seen(h) {
    const e = h.sent;
    h.sent = null;
    if (e && h.due && !e.defaultPrevented) { h.due = false; h.right = !h.right; }
  }
  /** つまみを、指の反対側へ。震えるのは、次に指が揺れた拍（押さえた指は必ず少し揺れる）。まだ震えていない分とは一つに。 */
  function beat(h) {
    seen(h);
    if (h.due || h.tm) return;
    const wait = Math.max(HELD - (now() - h.t), GAP - (now() - h.last));
    const go = () => { h.tm = 0; if (hand === h && h.sw.isConnected) { h.due = true; place(h, !h.right); } };
    if (wait > LATE) return;
    if (wait > 0) h.tm = setTimeout(go, wait); else go();
  }

  /** つまみに、指を追うのを必ずやめさせる。離した知らせがどこかで止められる（小窓・＋は preventDefault する）と、WebKit は指がもう居ない
      ことを知らず、**次の一押しを、どこを押しても、このつまみのものにする**（EventHandler の capturing element）。checked を書き替えると
      追うのをやめる。追いはじめる前の時計（200ms）は止められないので、鳴り終わるまで switch を外しておく。 */
  function quit(sw) {
    sw.setAttribute("switch", "");
    sw.checked = true; sw.checked = false;
    sw.removeAttribute("switch");
    if (!isGrip(sw)) setTimeout(() => sw.setAttribute("switch", ""), HELD);
  }

  listen("touchstart", (e) => {
    want = 0;
    t1 = now();
    touching = e.touches.length;
    if (touching === 1) { held.forEach((h) => { letGo(h); quit(h.sw); }); held.clear(); hand = null; }   // 離した知らせの来なかった指（触れているあいだに外れた釦）
    for (const q of fingers(e)) {
      const sw = q.target;
      if (!isSwitch(sw)) continue;
      const grip = isGrip(sw), h = { sw, grip, host: host(sw), x: q.clientX, y: q.clientY, t: now(), last: 0, end: 0, right: false, due: false, tm: 0, moved: false, used: false, prev: null, sent: null, kept: false, lent: 0 };
      if (!sw.hasAttribute("switch")) sw.setAttribute("switch", "");
      if (sw.checked) sw.checked = false;        // いつも左から
      place(h, false);
      held.set(q.identifier, h);
      last.set(sw, h);
      hand = hand || h;
    }
    const q = fingers(e)[0];
    if (!q || touching > 1) return;
    from = q;
    under = q.target === tap;
    if (hand && !hand.grip) lift(); else lay(q.target, q.clientX, q.clientY);
  });

  listen("touchmove", (e) => {
    const f = e.touches[0];
    if (from && f && Math.hypot(f.clientX - from.clientX, f.clientY - from.clientY) > KN.gesture.TAP_SLOP) { from = null; lift(); }   // もう押さない指
    for (const q of fingers(e)) {
      const h = held.get(q.identifier);
      if (!h) continue;
      const far = Math.hypot(q.clientX - h.x, q.clientY - h.y);
      if (far > KN.gesture.TAP_SLOP) h.moved = true;
      seen(h);
      h.kept = h.kept || !!(h.prev && h.prev.defaultPrevented);
      h.prev = e;
      if (!h.due) continue;
      h.sent = e;
      h.last = now();
      /* 止められた（preventDefault）指の知らせは、つまみに届かない。運ぶ手つきは送りを止めるために毎回止めるので、震わせる一回だけ
         止めさせない。端末が送りを始めないと分かっているときだけ——もう一度止めてある（その指ではもう送らない）か、まだほとんど動いていない。 */
      if (bold && e.cancelable && (h.kept || far < KN.gesture.HOLD_SLOP)) { e.preventDefault = () => {}; h.lent = h.last; }
    }
  });

  /** 指が離れた。間に合わなかった一拍は、すぐあとの click に。 */
  function letGo(h) {
    if (hand === h) hand = null;
    seen(h);
    h.end = now();
    if (h.tm || h.due) want = h.end;
    clearTimeout(h.tm);
  }
  listen(["touchend", "touchcancel"], (e) => {
    touching = e.touches.length;
    for (const q of fingers(e)) {
      const h = held.get(q.identifier);
      if (!h) continue;
      if (e.type === "touchcancel") {
        h.moved = true;
        if (h.kept && now() - h.lent < 150) bold = false;          // 通した一回で、端末が送りはじめた。運ぶ手つきが切れるので、もうしない
      }
      held.delete(q.identifier);
      letGo(h);
      /* grip のつまみと、送った指の FEEL は、click を出さずに終わる。FEEL の一押しは、つまみが自分で click を出して終わる
         ——その知らせが止められたときだけ、こちらで。 */
      if (h.grip || h.moved) quit(h.sw); else setTimeout(() => { if (e.defaultPrevented) quit(h.sw); }, 0);
    }
    if (touching) return;
    under = false;
    clearTimeout(off);
    if (e.type === "touchcancel" || !from) { lift(); return; }
    const quick = now() - t1 < 400 && t1 - rolled > 300;       // すっと押した一押し（流れている面を止めた指には、click は来ない）
    off = setTimeout(() => { if (quick && tap.isConnected && !e.defaultPrevented) lost(); lift(); }, 700);    // click の来なかった指
  });
  /* 送られたのが、押した物を抱えた面のときだけ。よその面（まだ回っている車輪）が流れているあいだの一押しは効く。 */
  const sent = (box) => held.forEach((h) => { if (box.contains(h.host)) h.moved = true; });
  listen("scroll", (e) => { rolled = now(); sent(e.target); if (e.target === document || e.target.clientHeight > 200) later(); });
  listen("pointercancel", () => sent(document));
  listen("focus", (e) => { if (isSwitch(e.target)) e.target.blur(); });   // 焦点は持たない（入力欄なので「打っている最中」に数えられ、描き直しが見送られる）

  /** つまみが出した click を、押すものへ渡してよいか。一度の指に一つ。送った指（動いた・何かが送られた・取り上げられた）は、押した
      ことにしない——つまみは、どちらでも離した拍に自分で click を出す。 */
  function mine(sw) {
    const h = last.get(sw);
    if (!h || (h.end && now() - h.end > 700)) return true;    // 指ではない（読み上げ・マウス）
    if (h.moved || h.used) return false;
    return (h.used = true);
  }

  /* ---------------------------------------------------------------
     押した拍
     --------------------------------------------------------------- */
  const tap = document.createElement("label"), tick = makeSwitch("feel-tick");
  tap.className = "feel-tap";
  tap.setAttribute("aria-hidden", "true");
  tick.setAttribute("switch", "");
  /* label が渡す二度目の click は、ここで止める。押した拍に自分が消える釦（候補の札）では、window の受け口を通らずに
     外れた釦へ上がって、もう一度押される。 */
  tick.addEventListener("click", (e) => e.stopPropagation());
  const HALF = 16;    // label は、指の下の 32px 四方（iOS は押し所を決めるとき、指の中心から 13.5px 先まで見る）
  let state = "";     // click の途中か："tap" … label に当たった・"done" … もう震えた
  let want = 0;       // 離した拍に頼まれた時刻
  let off = 0, over = 0, at0 = 0;
  let from = null;    // 触れた所（押すつもりのあいだだけ）
  let under = false;  // いま触れている指の相手が、前の一押しで置いた label そのものか

  const based = [];   // 触れているあいだだけ、置き場の基準にした物
  function lift() {
    if (under) return;                           // 外すと、この指の知らせが頁へ届かなくなる（引く・払うが丸ごと失われる）
    clearTimeout(off);
    if (tap.isConnected) tap.remove();
    tick.remove();
    based.splice(0).forEach((n) => { if (!n.querySelector(":scope > feel-pad")) n.removeAttribute("feel"); });
  }

  /** 触れた物の中へ、透明な label を指の下に置く。触れた物の中に入れるので、click の道（target.closest・途中の受け口）は変わらない。 */
  function lay(t, x, y) {
    let at = t instanceof Element ? host(t.closest("svg") || t) : null;
    lift();
    if (plain) return;
    if (at && (!(at instanceof HTMLElement) || at.matches("img, canvas, video, br, hr"))) at = at.parentElement;
    const b = at && at.closest(`${PRESS}, ${LEAVE}`);
    if (!b || !b.matches(PRESS) || b.matches(BARE) || b.disabled || (b.type === "submit" && b.form) || at.closest(`a[href], summary, ${WRITE}`)) return;
    /* 基準は、触れた物そのもの。よその物だと、押した拍に釦が縮んだとき（scale は基準を替える）、label が指の下から飛ぶ。 */
    [b, at].forEach((n) => { if (!n.hasAttribute("feel") && !isWide(n)) { n.setAttribute("feel", ""); based.push(n); } });
    tap.style.left = tap.style.top = "0";
    if (!under) at.append(tap);
    let r = tap.getBoundingClientRect();
    if (!under && at !== b && Math.min(r.width, r.height) < HALF) { b.append(tap); r = tap.getBoundingClientRect(); }   // 縮めて描いている物（棒グラフの棒）の中
    tap.style.left = `${x - HALF - r.left}px`;
    tap.style.top = `${y - HALF - r.top}px`;
  }

  listen("click", (e) => {
    const t = e.target;
    if (t === tick) { e.stopImmediatePropagation(); return; }            // つまみ自身の click は、どこへも渡さない
    if (isSwitch(t) && !mine(t)) { e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (!e.isTrusted) return;                    // 途中で起こされた作りものの click は、もとの指のまま
    dry = 0;
    at0 = now();
    state = t === tap ? "tap" : isSwitch(t) && !isGrip(t) ? "done" : "";
    if (state === "tap" && want && at0 - want < 400) tap.append(tick);
    want = 0;
    clearTimeout(over);
    over = setTimeout(() => { state = ""; lift(); }, 0);                 // label が渡し終えてから片づける
    later();
  }, { passive: false });
  listen(["input", "change"], (e) => { if (e.target === tick || isSwitch(e.target)) e.stopImmediatePropagation(); });

  let up = false;     // 離した拍か
  listen("pointerdown", () => { up = false; });
  listen("pointerup", () => { up = true; });

  /** 一度、震わせる。道が無ければ何もしない（指が触れていない・もう離れて時間が経った）。 */
  function pulse() {
    if (state === "tap") tap.append(tick);
    else if (state === "done") return;
    else if (hand && !up) beat(hand);
    else want = now();
  }

  /** 安全弁：押した click が来なかった（置いた物が、端末の一押しを妨げている）。続けて三度なら、次に開くまで label も押さえるほうの
      つまみもやめて、釦をもとに戻す。 */
  function lost() {
    if (plain || ++dry < 3) return;
    plain = true;
    clearTimeout(look);
    document.querySelectorAll("feel-pad.is-grip").forEach((p) => { if (!held.size || ![...held.values()].some((h) => p.contains(h.sw))) p.remove(); });
  }

  Object.assign(KN.feel, { pulse, grip, own: (ms) => ms.every(own), held: (t) => isSwitch(t) && isGrip(t), clicked: () => at0 });

  if (document.body) watch();
  else document.addEventListener("DOMContentLoaded", watch, { once: true });
})();
