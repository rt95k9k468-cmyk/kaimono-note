/* =========================================================
   くらしノート — 出来事の返し方（Motion / Haptic を一つにまとめる）

   このファイルの言い分は一つだけです。

     **同じ出来事は、どこで起きても同じように返る。**

   各画面が自分で `haptic()` を呼び、自分で .16s だの .28s だのを書くと、「済ませた」
   の手ごたえが画面ごとに違ってしまう。押した人からすれば同じ「済ませた」なので、返り方が違えば、
   画面ごとに読み方を学び直すことになる。

   ここでは出来事に名前を付けて、その名前に対して

     ・目に見える変化（class を一時的に付ける／FLIP）
     ・指に返る震え（震え方の長さも出来事ごとに変える）

   の**両方**を一度に決めます。視覚と触覚は別々の演出ではなく、同じ一つの
   出来事の二つの面です。片方だけ鳴ると、鳴らないほうが壊れて見えます。

   使い方：

     KN.motion.fire("check", el);     // 印が付いた
     KN.motion.fire("delete", el);    // 消えていく（Promise が返ります）
     KN.motion.press(el);             // 押されている間だけ

   速さは css/base.css の --m-* を読みます。JS 側に数字を二重に持つと、
   いつか必ず片方だけ直されるので、**CSS を唯一の出どころ**にします。

   震えについて：iOS の Safari は navigator.vibrate を持ちません。それでも
   呼ぶ形を残すのは、ここが将来ネイティブへ移ったときに UIFeedbackGenerator
   へ差し替える一点になるからです。呼び出し側を書き換えずに済みます。
   iPhone では、主な押すものだけ別の手で震わせます（下の FEEL）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;

  /* 出来事の一覧。

     ms   … 震えの長さ。強さは指定できないので、長さで軽重を表します。
     cls  … その間だけ付ける class（css/components.css の .is-m-* ）。
     tok  … 長さを読む CSS 変数の名前。
     snd  … 鳴らす音（下の SOUNDS）。震えの届かない出来事だけ（docs/motion.md の「手ざわりの表」）。 */
  const EVENTS = {
    press:      { ms: 0,  cls: null,          tok: "--m-press" },
    check:      { ms: 12, cls: "is-m-check",  tok: "--m-check" },
    uncheck:    { ms: 6,  cls: null,          tok: "--m-check" },
    add:        { ms: 10, cls: "is-m-add",    tok: "--m-add" },
    delete:     { ms: 14, cls: "is-m-delete", tok: "--m-delete" },
    /* 回すドラムが行をまたぐ・行や丸が持ち上がる・置く。 */
    turn:       { ms: 4,  cls: null,          tok: "--m-press",   snd: "tick" },
    lift:       { ms: 6,  cls: null,          tok: "--m-reorder", snd: "lift" },
    drop:       { ms: 12, cls: null,          tok: "--m-reorder", snd: "drop" },
    select:     { ms: 5,  cls: null,          tok: "--m-press" },
    save:       { ms: 12, cls: null,          tok: "--m-check" },
    sheetOpen:  { ms: 0,  cls: null,          tok: "--m-sheet-open" },
    sheetClose: { ms: 0,  cls: null,          tok: "--m-sheet-close" },
    nav:        { ms: 4,  cls: null,          tok: "--m-nav" },
    number:     { ms: 0,  cls: "is-m-number", tok: "--m-number" },
    /* 押された絵が、一度だけその絵らしく応える（席の絵・歯車）。震えは
       席を移る nav が受け持つので、ここでは鳴らしません（二度鳴ると重い）。 */
    poke:       { ms: 0,  cls: "is-poke",     tok: "--m-poke" },
    /* うまくいった・気をつけて。ここだけ二拍にします——一拍だと
       「何か起きた」しか言えず、良し悪しが伝わらないので。 */
    success:    { ms: 0,  cls: "is-m-success", tok: "--m-success", pattern: [10, 40, 18] },
    warn:       { ms: 0,  cls: "is-m-warn",    tok: "--m-warn",    pattern: [22, 60, 22] },
  };

  /* 動きを減らす設定の人には、動かしません。class も付けません
     （付けても CSS 側で瞬時になりますが、無駄な組み直しが残るので）。 */
  const still = () => !!(window.matchMedia
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  /* 長さは CSS から読みます。読めなければ 240ms。
     一度読んだら覚えます——毎回 getComputedStyle を呼ぶと、
     押すたびにレイアウトを測り直すことになります。 */
  const cache = new Map();
  function ms(token) {
    if (cache.has(token)) return cache.get(token);
    let out = 240;
    try {
      const v = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
      if (/ms$/.test(v)) out = parseFloat(v);
      else if (/s$/.test(v)) out = parseFloat(v) * 1000;
    } catch (_) { /* 既定のまま */ }
    cache.set(token, out);
    return out;
  }
  /* 画面の設定が変わったら（テーマの切り替えなど）、測り直します。 */
  if (window.matchMedia) {
    try {
      window.matchMedia("(prefers-reduced-motion: reduce)")
        .addEventListener("change", () => { cache.clear(); easeCache.clear(); curveCache.clear(); setTimeout(warm, 0); });
    } catch (_) { /* 古い Safari。無くても困りません */ }
  }

  /* 曲線も、同じ理由で CSS から読む。`--push-e` と同じ数字を文字列でべた書きすると、
     片方だけ直した日に、押して戻るのと指で引いて戻るのとで動きが割れる（深さの数 `--push-p` /
     PARALLAX も同じ罠）。 */
  const easeCache = new Map();
  function ease(token, fallback) {
    if (easeCache.has(token)) return easeCache.get(token);
    let out = fallback || "ease";
    try {
      const v = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
      if (v) out = v;
    } catch (_) { /* 既定のまま */ }
    easeCache.set(token, out);
    return out;
  }

  /* 長さと曲線は、開いて落ち着いたところで一度に読んでおく（docs/motion.md
     の「押した一拍を軽く」）。はじめて呼ばれたときに読むと、
     そこはたいてい組み直しの直後（席を押した・紙を開いた）で、ブラウザに様式の計算を前倒しさせる。
     落ち着いたところなら、読むだけで済む。
     読むのは base.css の `:root` にある名前（`--m-*` と曲線）。見つからなければ何もせず、
     呼ばれたときに読む。 */
  const CURVE = /^--(ease(-[a-z]+)*|spring|push-e)$/;
  function warm() {
    try {
      const names = new Set();
      for (const sheet of document.styleSheets) {
        let rules;
        try { rules = sheet.cssRules; } catch (_) { continue; }
        for (const r of rules || []) {
          if (r.selectorText !== ":root" || !r.style) continue;
          for (let i = 0; i < r.style.length; i++) {
            const p = r.style[i];
            if (p.startsWith("--m-") || CURVE.test(p)) names.add(p);
          }
        }
      }
      names.forEach((p) => (p.startsWith("--m-") ? ms(p) : ease(p)));
    } catch (_) { /* 読めなければ、呼ばれたときに読む */ }
  }
  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("load", () => requestAnimationFrame(() => setTimeout(warm, 0)), { once: true });
  }

  /* ---------------------------------------------------------------
     指を離したあと、行き先まで滑る

     決まった時間で滑ると、少しだけ動かして離したときは弾かれたように、
     長く引いて離したときはもたついて見える（指の速さを「行くか戻るか」にしか使わないと、
     道のりに関係なく同じ時間）。

     いま決めるのは二つです。

     ■ どれだけの時間で行くか

       ・指に勢いがあるなら、**その速さで行けば着く時間**（dist / v）。
         速く払った人は、速く着く。
       ・勢いが無いなら、**残りの道のりに比例**（span に対する割合）。
         あと10pxなら短く、半分残っていれば `--m-swipe` ぶん。
       短いほうを採り、上下で頭打ちにします（速すぎても遅すぎても
       「滑った」に見えないので）。

     ■ どんな曲線で行くか

       **出だしの傾きを、離したときの指の速さに合わせます。** これが
       「勢いを引き継ぐ」の正体（一律の `--ease-out` では、ゆっくり離しても出だしだけ速く、
       指の動きと繋がらない）。

       ベジェ (0,0)→(p1)→(p2)→(1,1) の出だしの傾きは p1y/p1x です。
       道のり d を時間 t で行くとき、初速 v を正規化すると v·t/d。
       p1x を固定して p1y をそこに合わせれば、離した瞬間の速さのまま
       走り出して、静かに着きます。
     --------------------------------------------------------------- */
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  /**
   * @param {number} dist 残りの道のり。**符号つき**（右・下へ行くなら正）。
   * @param {number} v    指の速さ。**同じ軸の符号つき**（px/ms）。
   *                      向きが合っているかはこちらで見ます——呼ぶ側で
   *                      掛け算させると、いつか符号を落とす日が来るので。
   * @param {object} [o]
   * @param {number} [o.span] この手つきの全長（px）。既定は dist。
   * @param {number} [o.base] 基準の長さ（ms）。既定は --m-swipe。
   * @returns {{ms:number, ease:string}} 動きを減らす設定なら ms は 0。
   */
  function glide(dist, v, o) {
    const opt = o || {};
    const d = Math.abs(dist) || 0;
    const base = opt.base || ms("--m-swipe");
    if (still()) return { ms: 0, ease: "linear" };
    /* 行き先へ向かっている成分だけを見ます。逆向きに離した指は
       「助けていない」＝勢い無しとして扱います（負のまま使うと、
       出だしの傾きが後ろを向きます）。 */
    v = d ? Math.sign(dist) * (v || 0) : 0;

    const span = Math.max(1, Math.abs(opt.span || d || 1));
    const lo = base * 0.45, hi = base * 1.6;

    /* 道のりから（勢いが無いとき）。近いほど短いが、下限は置きます
       ——1pxでも「滑った」と読める最短は要るので。 */
    const byDist = base * clamp(d / span, 0.35, 1);
    /* 勢いから。ほとんど止まっている指（0.05px/ms 未満）は無いものとして
       扱います——割ると出てくるのは、ただの大きな数なので。 */
    const byVel = v > 0.05 ? d / v : Infinity;

    const t = clamp(Math.min(byDist, byVel), lo, hi);

    /* 出だしの傾き。p1x は 0.25 に固定（そこから先は減速に使う区間）。
       上を 1.4 で止めるのは、行き過ぎて戻る形になるのを防ぐため
       ——ここは弾みではなく、慣性の引き継ぎなので。 */
    const p1x = 0.25;
    const p1y = clamp((Math.max(0, v) * t / Math.max(1, d)) * p1x, 0, 1.4);
    return { ms: Math.round(t), ease: `cubic-bezier(${p1x}, ${p1y.toFixed(3)}, .2, 1)` };
  }

  /* 端をこえて引いたぶんは、だんだん重くする（ゴム）。

     いくら引いても 1:1 で付いてくると、そちらに道があるように見えます。
     指は動くのに行き先が近づかない、という手ざわりが「ここまで」を言う
     ——それを距離で言うと、どこまで引けるかを**数字で決める**ことになる
     ので、こちらは**行けない向きにも指はついてくる**まま、重さだけで
     伝えます。 */
  function rubber(over, limit) {
    const lim = limit || 120;
    const x = Math.abs(over);
    return Math.sign(over) * (lim * (1 - 1 / (x / lim + 1)));
  }

  function buzz(spec) {
    if (!navigator.vibrate) return;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;   // まだ触れていない頁（util の haptic と同じ）
    try {
      if (spec.pattern) navigator.vibrate(spec.pattern);
      else if (spec.ms) navigator.vibrate(spec.ms);
    } catch (_) { /* 震えないことは失敗ではありません */ }
  }

  /* ---------------------------------------------------------------
     音（docs/motion.md の「手ざわりの表」・N6）

     iPhone の Safari は震えを出せず、下の FEEL のつまみも押すものにしか重ねられません。
     回す・持ち上げる・置くには、震えの代わりに短い音を返します。鳴らすのは fire() だけ
     ——EVENTS の snd を持つ行からだけです（tests/feel-sound.js が見張る）。

     音の場は ambient——消音スイッチで黙り、流れている音楽も止めない。音は一度だけ作って
     使い回します。音の口（wakeSound）は指で触れたときに開けます——iPhone は触れる前の
     音を出しません。持ち上がるのは長押しの途中なので、指を置いたときに開けておきます。 */
  const SOUNDS = {
    /* カチッ（純正のドラムの手ざわり）。 */
    tick: { len: 0.012, gain: 0.25,
            at: (s) => (Math.sin(2 * Math.PI * 3200 * s) * 0.6 + (Math.random() * 2 - 1) * 0.4) * Math.exp(-s / 0.0015) },
    /* ぽっ（持ち上がる）。音程が少し上がる、丸い音。ドラムより小さく。 */
    lift: { len: 0.045, gain: 0.12,
            at: (s) => Math.sin(2 * Math.PI * (520 * s + 4000 * s * s)) * Math.exp(-s / 0.009) },
    /* ことっ（置く）。低い木の音に、触れた一瞬のざらつき。ドラムより小さく。 */
    drop: { len: 0.06, gain: 0.16,
            at: (s) => (Math.sin(2 * Math.PI * 190 * s) * 0.7
                        + Math.sin(2 * Math.PI * 470 * s) * 0.3 * Math.exp(-s / 0.004)
                        + (Math.random() * 2 - 1) * 0.25 * Math.exp(-s / 0.0008)) * Math.exp(-s / 0.012) },
  };
  let actx = null;
  const bufs = {};
  const playedAt = {};
  /* 字を打つ欄にカーソルがあるあいだは、音の口を持たない（音声入力がすぐ切れる）。
     iPhone の音声入力はマイクを使うので、ページの音の口が開いている・
     開け直すと、そちらに場を取られて入力が止まる。打つ欄に入ったら口を閉じ、次に触れたときに作り直す。 */
  function typing() {
    const a = typeof document !== "undefined" && document.activeElement;
    if (!a) return false;
    if (a.tagName === "TEXTAREA" || a.isContentEditable) return true;
    return a.tagName === "INPUT"
      && !["checkbox", "radio", "button", "submit", "reset", "file", "range", "color", "hidden"].includes(a.type);
  }
  function wakeSound() {
    if (typing()) return;
    try {
      if (!actx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (navigator.audioSession) navigator.audioSession.type = "ambient";
        actx = new AC();
        const rate = actx.sampleRate;
        Object.keys(SOUNDS).forEach((k) => {
          const S = SOUNDS[k];
          const n = Math.round(rate * S.len);
          const b = actx.createBuffer(1, n, rate);
          const d = b.getChannelData(0);
          for (let i = 0; i < n; i++) d[i] = S.at(i / rate);
          bufs[k] = b;
        });
      }
      if (actx.state !== "running") {
        const p = actx.resume();
        if (p && p.catch) p.catch(() => {});
      }
    } catch (_) {}
  }
  /* iPhone が音の口を開けさせるのは、指を**離した**とき（touchend）。置いたとき（touchstart・pointerdown）
     ではない（iOS 9 から）。持ち上げの三か所は置いたときに口を作るので、そのままでは閉じたまま——
     ドラムを回した日でなければ「ぽっ」「ことっ」が鳴らなかった。作った口は、次に指を離したところで
     開け直す。作っていなければ何もしない（音を使わない人に口を作らない）。 */
  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("touchend", () => {
      if (!actx || actx.state === "running" || typing()) return;
      try {
        const p = actx.resume();
        if (p && p.catch) p.catch(() => {});
      } catch (_) {}
    }, { capture: true, passive: true });
    document.addEventListener("focusin", () => {
      if (!actx || !typing()) return;
      const c = actx;
      actx = null;
      try {
        const p = c.close();
        if (p && p.catch) p.catch(() => {});
      } catch (_) {}
    }, true);
  }
  function sound(name) {
    const b = bufs[name];
    if (!b || !actx || actx.state !== "running") return;
    const now = performance.now();
    if (now - (playedAt[name] || 0) < 30) return;   // 速い払いで重ならない
    playedAt[name] = now;
    try {
      const src = actx.createBufferSource();
      const g = actx.createGain();
      g.gain.value = SOUNDS[name].gain;
      src.buffer = b;
      src.connect(g).connect(actx.destination);
      src.start();
    } catch (_) {}
  }

  /* ---------------------------------------------------------------
     iPhone で、主な押すものを震わせる（docs/motion.md の C1）

     iOS 18 から、Safari の `<input type="checkbox" switch>`（切り替えの
     つまみ）は、**指で押されて**切り替わるときに端末を軽く震わせます。

     **押したことにする（`label.click()`）では震えません。** WebKit は click が本物か
     （isTrusted）を見ていて、本物でない切り替えでは震わせない
     （CheckboxInputType.cpp の willDispatchClick → `state.trusted` のときだけ
     performSwitchVisuallyOnAnimation）。

     だから、**指が本当にそのつまみを押す**ようにします。押すもの（button）の
     中に、見えないつまみを同じ大きさで重ねる。指はつまみを押し（震える）、
     その click は button へ上がって、いつもの動きが走ります。

     **どれに重ねるかは、下の FEEL の一覧だけが決めます。** 画面に出てきた
     ものへ、見張り（MutationObserver）が付けて回ります——画面ごとに呼ぶと、
     組み直しのたびに付け忘れが生まれるので。

     一覧に入れないもの（入れると壊れるもの）：
     ・**送る面の上の広いもの**（行・カード・札の並び）。iPhone は、つまみの
       上で始まった指を「つまみを動かす」と受け取り、画面を送りません
       （WebKit は touchstart を自分で受け取る＝defaultHandled）。小さな丸や
       ★のように、送る指がめったに乗らないものだけ。
     ・**押したまま滑らせるもの**（下の帯の席・掴み手・並べ替え）。つまみは
       指を離した場所に関係なく「押した」と受け取るので、「席の外で離せば
       変わらない」が崩れる。
     ・**a 要素**（リンク）。中のつまみが押されると、リンクのほうは開かない
       （一度の click で動くのは、いちばん内側の一つだけ）。
     ・**form の送信ボタン**（type="submit" で form を持つもの）。同じ理由で、
       送信が起きなくなる（商品の紙の値段の「追加」がこれ）。一覧の書き方に
       かかわらず、付けるときに外します。

     ・重ねるのは Apple の指で触る端末で、navigator.vibrate が無いときだけ。
       ほかの端末の DOM は変えません（そちらは上の buzz が震わせる）。
     ・つまみは読み上げにも Tab にも出しません（button がそれを持つ）。
     ・見えない（opacity 0）が**描かれている**こと——WebKit は描かれていない
       つまみの指を受け取らないので、display:none や head の中では震えない。
     ・押せない button（disabled）は `pointer-events: none` を子へ継ぐので、
       つまみも押されない（震えない）。
     ・一度の指で click が二度来ても、button へは一度だけ渡します（指を
       置いた回数で数えるので、数字キーの速い連打は落としません）。
     ・持ち上げて「置いた」、払って「閉じた」は震わせられません。そこには
       指で押すつまみが無いので。
     --------------------------------------------------------------- */
  const FEEL = [
    "button.check",        // 済ませる（やること・手順・買うもの）
    "button.fav",          // ★ 今回買う
    "button.btn-primary",  // 保存・追加・記録する（紙の足もと・確かめの紙）
    "button.btn-danger",   // 消す・置き換える（確かめの紙）
    "button.add-fab",      // ＋
    "button.fab-menu-b",   // ＋ から出る行き先
    "button.key",          // 数字キー
    "button.low-add",      // そろそろ切れそう → 入れる
    '[role="switch"] .toggle', // スイッチのつまみ（行ぜんぶには重ねない——送る指が乗る）
  ].join(",");

  const appleTouch = (() => {
    try {
      const ua = navigator.userAgent || "";
      return /iP(hone|ad|od)/.test(ua)
        || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    } catch (_) { return false; }
  })();
  const feels = () => appleTouch && !navigator.vibrate;

  function makeSwitch() {
    const sw = document.createElement("input");
    sw.type = "checkbox";
    sw.setAttribute("switch", "");
    sw.className = "feel-switch";
    sw.tabIndex = -1;
    sw.setAttribute("aria-hidden", "true");
    sw.addEventListener("focus", () => sw.blur());   // 焦点は持たない（入力欄なので「打っている最中」に数えられ、描き直しが見送られる）
    /* 一度の指に、button へ渡す click は一つ。数えるのは指を置いた回数
       （pointerdown）——時間で切ると、数字キーの速い連打を落とします。 */
    let downs = 0, used = -1;
    /* 送った指は、押したことにしない。iPhone のつまみは、指が上下に動いて
       画面が送られても、離したところで click を出す（実機で踏んだ：★や丸の
       上から送ると、離した瞬間に押されていた）。ふつうの button なら
       ブラウザが「送ったから押していない」と決めるところを、ここで決める。
       見るのは三つ——指が TAP_SLOP より動いた・何かが送られた（紙の scroll は
       泡立たないので window の capture で聞く）・pointercancel。どれか一つ
       でも立てば、その指の click は button へ渡さない。 */
    let x0 = 0, y0 = 0, moved = false;
    const onScroll = () => { moved = true; };
    const stopWatch = () => window.removeEventListener("scroll", onScroll, true);
    const begin = (x, y) => {
      x0 = x; y0 = y; moved = false;
      window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    };
    sw.addEventListener("pointerdown", (e) => { downs++; begin(e.clientX, e.clientY); });
    sw.addEventListener("pointercancel", () => { moved = true; });
    sw.addEventListener("touchstart", (e) => {
      const p = e.touches[0];
      if (p) begin(p.clientX, p.clientY);
    }, { passive: true });
    sw.addEventListener("touchmove", (e) => {
      const p = e.touches[0];
      if (p && Math.hypot(p.clientX - x0, p.clientY - y0) > KN.gesture.TAP_SLOP) moved = true;
    }, { passive: true });
    sw.addEventListener("touchend", stopWatch, { passive: true });
    sw.addEventListener("touchcancel", () => { moved = true; stopWatch(); }, { passive: true });
    sw.addEventListener("click", (e) => {
      stopWatch();
      if (moved || used === downs) {
        e.stopPropagation();
        e.preventDefault();   // つまみの入/切も戻す（見えないが、次の指のため）
        return;
      }
      used = downs;
    });
    return sw;
  }

  /* 付けて回る。まず全部の要否と位置を**読んでから**、まとめて書く
     （一つずつ読み書きすると、そのたびに組み直しの計算が走るので）。 */
  function attach(buttons) {
    const need = buttons.filter((b) => b.isConnected
      && !(b.type === "submit" && b.form)
      && !b.querySelector(":scope > .feel-switch"));
    if (!need.length) return;
    const statics = need.filter((b) => getComputedStyle(b).position === "static");
    statics.forEach((b) => { b.style.position = "relative"; });
    need.forEach((b) => b.append(makeSwitch()));
  }

  function collect(node, into) {
    if (!node || node.nodeType !== 1) return;
    if (node.matches(FEEL)) into.push(node);
    node.querySelectorAll(FEEL).forEach((b) => into.push(b));
  }

  function watchFeel() {
    if (!feels() || !window.MutationObserver) return;
    const first = [];
    collect(document.body, first);
    attach(first);
    new MutationObserver((records) => {
      const found = [];
      records.forEach((r) => {
        r.addedNodes.forEach((n) => collect(n, found));
        /* 中身を書き直された button（textContent など）は、つまみを失う。 */
        if (r.target.nodeType === 1 && r.target.matches(FEEL)) found.push(r.target);
      });
      if (found.length) attach(found);
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) watchFeel();
  else document.addEventListener("DOMContentLoaded", watchFeel, { once: true });

  /** 一覧の外のものに、そのつど付けたいとき（いまは使っていない）。 */
  function feel(btn) {
    if (!btn || !feels()) return;
    attach([btn]);
  }

  /**
   * 出来事を返します。
   *
   * @param {string} name  EVENTS の名前
   * @param {Element} [el] 目に見える変化を起こす相手（省略可）
   * @returns {Promise} 動きが終わったら解決します。消えるものを
   *                    「消え終わってから」外したいときに使います。
   */
  function fire(name, el) {
    const spec = EVENTS[name];
    if (!spec) return Promise.resolve();
    buzz(spec);
    if (spec.snd) sound(spec.snd);
    const dur = ms(spec.tok);
    if (!el || !spec.cls || still()) {
      return new Promise((done) => setTimeout(done, still() ? 0 : dur));
    }
    /* 同じ class が残っていると二度目が効きません。一度外して、
       次のフレームで付け直します（アニメーションの作り直し）。 */
    /* 読むのは残っているときだけ——読むと画面まるごと並べ直す（席を押した拍は組んだばかりの席ぶん。総点検 速2）。 */
    if (el.classList.contains(spec.cls)) {
      el.classList.remove(spec.cls);
      // 読むことで、ブラウザにここまでを確定させます。
      void el.offsetWidth;
    }
    el.classList.add(spec.cls);
    return new Promise((done) => setTimeout(() => {
      el.classList.remove(spec.cls);
      done();
    }, dur));
  }

  /* ---------------------------------------------------------------
     開いたとき、満ちる（docs/motion.md の「開いたとき、満ちる」）

     画面を開いた一拍（と、アプリへ戻ってきたとき）に、その画面へ
     `is-m-arrive` をしばらく付けます。**何が動くかは CSS が決めます**
     （`.is-m-arrive .hl-wipe` など）——ここが持つのは時計だけ。画面ごとに
     「開いたら輪を満たす」を書くと、組み直しのたびに誰が何を動かしたかが
     散らばるので、入口を一つに。

     ・付けているあいだに組み直された中身も、同じく頭から動きます（新しい
       要素は、そのとき始まるので）。外したあとの組み直しは動きません
       ——保存のたびに輪が満ち直すと、動きが「開いた」ではなく「何か
       起きた」を言ってしまうので。
     ・**CSS だけでは揃わないものは、ここへ手を出す**（`onArrive`）。health の
       体重の数がそれ（screen-diet.js の countWeight。字は書き換えず、途中の数を重ねる）。
       iPhone の Safari は CSS の counter を途中で描き直さず、数だけ最後に「パン」と出る。
     ・動きを減らす設定では付けません。
     --------------------------------------------------------------- */
  const ARRIVE = "is-m-arrive";
  const arriveT = new WeakMap();
  const arriveHooks = [];
  function arrive(root, { restart = true } = {}) {
    if (!root || still() || window.KN_FACE === "whole") return;   // 顔（face.js）から溶けて出る回は、もう満ちている
    clearTimeout(arriveT.get(root));
    /* 入り（.m-in）の子へ札を配る。CSS が `.is-m-arrive .m-in > *` と書くと、`*` は絞れないので、札の付け外しが
       根の下ぜんぶの様式の計算し直しになる（docs/motion.md「札の下に `*` を書かない」）。 */
    root.querySelectorAll(".m-in > :not(.m-in-i)").forEach((c) => c.classList.add("m-in-i"));
    /* もう付いていたら、外して読んでから付け直す（頭からやり直す）。
       restart: false … やり直さなくてよい相手（上の帯。帯で動くのは「今日はじめて」の脈だけで、
       それは `is-day-first` が付いた瞬間に始まる——札を付け直さなくても）。読むのは、組み直した
       直後の画面ぜんぶを並べ直させることなので、要らないときは読まない。 */
    if (restart && root.classList.contains(ARRIVE)) {
      root.classList.remove(ARRIVE);
      void root.offsetWidth;
    }
    root.classList.add(ARRIVE);
    arriveHooks.forEach((fn) => { try { fn(root); } catch (_) { /* 開くことを妨げない */ } });
    /* いちばん遅く始まる輪（四つめ）と、いちばん長い線が終わるまで。 */
    const dur = Math.max(ms("--m-fill") * 1.4, ms("--m-draw")) + ms("--m-stagger") * 4 + 60;
    arriveT.set(root, setTimeout(() => root.classList.remove(ARRIVE), dur));
  }
  /** 開いたときに、JS で動かすものがある画面が名乗る。fn(root) は arrive のたびに呼ばれる。 */
  function onArrive(fn) { arriveHooks.push(fn); }
  /** 隠れた画面から札を外しておく（app.js の show）。札が残ったまま戻ってくると、
      頭からやり直すために arrive がその場で並べ直させる（offsetWidth）——組み直した
      直後の画面ぜんぶを、もう一度。隠れているあいだに外せば、戻ったときは付けるだけ。 */
  function depart(root) {
    if (!root) return;
    clearTimeout(arriveT.get(root));
    arriveT.delete(root);
    root.classList.remove(ARRIVE);
  }

  /* ---------------------------------------------------------------
     曲線を JS で引く（`--ease-out` などの cubic-bezier を、進み具合の関数に）

     CSS に任せられない動き（輪と数を一つの時計で進める、など）でも、曲線は
     CSS と同じ名前から読みます——JS に数字を二重に持たないため（上の ms /
     ease と同じ決めごと）。読めない曲線（`ease` などの名前）は ease-out 相当。
     --------------------------------------------------------------- */
  const curveCache = new Map();
  function curve(token) {
    if (curveCache.has(token)) return curveCache.get(token);
    const m = /cubic-bezier\(([^)]+)\)/.exec(ease(token, ""));
    const [x1, y1, x2, y2] = m ? m[1].split(",").map(Number) : [0.16, 1, 0.3, 1];
    const bx = (t) => 3 * x1 * t * (1 - t) * (1 - t) + 3 * x2 * t * t * (1 - t) + t * t * t;
    const by = (t) => 3 * y1 * t * (1 - t) * (1 - t) + 3 * y2 * t * t * (1 - t) + t * t * t;
    const dx = (t) => 3 * x1 * (1 - t) * (1 - t) + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t;
    const fn = (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      /* x から t を引く：ニュートン法、だめなら二分法。 */
      let t = x;
      for (let i = 0; i < 6; i++) {
        const d = dx(t), e = bx(t) - x;
        if (Math.abs(e) < 1e-5) return by(t);
        if (Math.abs(d) < 1e-6) break;
        t -= e / d;
      }
      let lo = 0, hi = 1;
      t = x;
      for (let i = 0; i < 30; i++) {
        const e = bx(t) - x;
        if (Math.abs(e) < 1e-5) break;
        if (e > 0) hi = t; else lo = t;
        t = (lo + hi) / 2;
      }
      return by(t);
    };
    curveCache.set(token, fn);
    return fn;
  }

  /* 押している間だけ縮むもの。CSS の :active で足りる場所には要りません
     ——これは「指を離しても少しだけ効いていてほしい」ところ用です。 */
  function press(el) {
    if (!el || still()) return;
    el.classList.add("is-m-press");
    const off = () => {
      el.classList.remove("is-m-press");
      el.removeEventListener("pointerup", off);
      el.removeEventListener("pointercancel", off);
      el.removeEventListener("pointerleave", off);
    };
    el.addEventListener("pointerup", off);
    el.addEventListener("pointercancel", off);
    el.addEventListener("pointerleave", off);
  }

  /* ---------------------------------------------------------------
     畳んだ段（`<details>`）は、器ごと伸び縮みする（--m-grow）

     素の details は一瞬で開き閉じし、下の行が跳ぶ。題（summary）を押したら、
     開く前と後の高さを測って器の高さを伸ばし、中身は
     m-add と同じ形で浮かぶ。閉じるときは開いたまま縮めてから閉じる。どの画面の details も、ここ一か所。
     ふだんの開け閉めはブラウザのまま（`open` を書いたのは誰でも同じ）——動かすのは指で題を押したときだけ。
     --------------------------------------------------------------- */
  const folding = new WeakMap();
  function fold(d) {
    /* 測るのは書く前に、まとめて（docs/traps.md）。動いている途中なら、いまの高さから折り返す。 */
    const h0 = d.getBoundingClientRect().height;
    const was = folding.get(d);
    if (was) { was.run.cancel(); d.open = was.opening; }
    const opening = !d.open;
    d.open = opening;
    const h1 = d.getBoundingClientRect().height;
    if (!opening) d.open = true;               // 縮み終わるまで中身を見せておく
    const timing = { duration: ms("--m-grow"), easing: ease(opening ? "--ease-out" : "--ease-in") };
    const run = d.animate([{ height: `${h0}px`, overflow: "clip" }, { height: `${h1}px`, overflow: "clip" }], timing);
    [...d.children].forEach((k) => {
      if (k.tagName === "SUMMARY") return;
      k.animate(opening
        ? [{ opacity: 0, translate: "0 -6px" }, { opacity: 1, translate: "0 0" }]
        : [{ opacity: 1 }, { opacity: 0 }], timing);
    });
    folding.set(d, { run, opening });
    run.onfinish = () => {
      folding.delete(d);
      if (!opening) d.open = false;
    };
  }
  /* 行の中の段（daily の一件の道具ほか）を出し入れするときも、器ごと伸び縮みする（上の fold と同じ形）。
     set(v) が姿を替える。閉じるときは縮み終わるまで中身を見せておく。part は浮かんで入る中身。 */
  const revealing = new WeakMap();
  function reveal(el, on, set, part) {
    const h0 = el.isConnected ? el.getBoundingClientRect().height : 0;
    const was = revealing.get(el);
    if (was) { was.cancel(); revealing.delete(el); }
    set(on);
    if (still() || !h0) return;
    const h1 = el.getBoundingClientRect().height;
    if (Math.abs(h1 - h0) < 1) return;
    if (!on) set(true);
    /* 出すのも畳むのも同じ曲線：隣の行へ移すと片方が伸び片方が縮む。曲線が違うと足し引きがずれて、
       カードごと一度伸びてから戻る。 */
    const timing = { duration: ms("--m-grow"), easing: ease("--ease-out") };
    const run = el.animate([{ height: `${h0}px`, overflow: "clip" }, { height: `${h1}px`, overflow: "clip" }], timing);
    if (part) part.animate(on ? [{ opacity: 0, translate: "0 -6px" }, { opacity: 1, translate: "0 0" }] : [{ opacity: 1 }, { opacity: 0 }], timing);
    revealing.set(el, run);
    run.onfinish = () => { revealing.delete(el); if (!on) set(false); };
  }
  document.addEventListener("click", (e) => {
    const s = e.target && e.target.closest && e.target.closest("summary");
    if (!s || still() || e.defaultPrevented) return;
    const d = s.parentElement;
    if (!d || d.tagName !== "DETAILS" || d.firstElementChild !== s) return;
    /* 題の中に置いた押せるもの（ボタンなど）は、そのものの出来事。 */
    const ctl = e.target.closest("a, button, input, select, textarea, label");
    if (ctl && s.contains(ctl)) return;
    e.preventDefault();
    fold(d);
  });

  /* ---------------------------------------------------------------
     セグメント（`.seg`）の選んだ地は、押したところへ滑る

     どの画面も押すと丸ごと組み直すので、選んだ地は一瞬で跳ぶ。押す前の地の箱を覚えておき、
     組み直したあと（面の移りで遅れることもあるので数フレーム待つ）新しく選ばれたボタンの地
     （`::before`）を、もといた箱から滑らせる。書くのはそのボタンの上だけ（--seg-dx / --seg-sx）。
     面の札（.wk-faces・.sc-nav）は組をまたいでも一本の下線で、札の下の中身も同じ向きから寄る（turn）。
     --------------------------------------------------------------- */
  /** 指の手つきで決めたあと、ブラウザが同じ指から出す本物の click を捨てる（二度は押さない。作りものの click は通す）。
      iPhone は、指を置いたあとで付けた見張りの preventDefault を聞かないことがあるので、いつもこれで受ける。
      次に触れたら（pointerdown）もう捨てない。 */
  function eatClick() { ate = performance.now(); eatNext(); }
  function eatNext() {
    const eat = (e) => { if (e.isTrusted) { off(); e.preventDefault(); e.stopPropagation(); } };
    const off = () => { clearTimeout(tm); window.removeEventListener("click", eat, true); window.removeEventListener("pointerdown", off, true); };
    const tm = setTimeout(off, 600);
    window.addEventListener("click", eat, true);
    window.addEventListener("pointerdown", off, true);
  }
  /** この中から始めた指は、あとから送りを止められる。iPhone は、触れる前から「止めるかもしれない」見張りの居る所の指しか
      待たない（WebKit 184250）——持ち上げてから足した見張りは聞かれず、後ろが送られて手つきが切れる。 */
  function holdable(el) { el.addEventListener("touchmove", () => {}, { passive: false }); }
  /** 面が替わった：中身が行く向きから少しだけ寄って入る。dir … 1＝右の札・奥へ、-1＝左の札・戻る。
      `translate` で動かす（指につく器が握る transform と取り合わない。docs/traps.md）。 */
  function turn(el, dir) {
    if (el && dir && !still()) el.animate([{ opacity: .3, translate: `${dir * 24}px 0` }, { opacity: 1, translate: "0 0" }], { duration: ms("--m-nav"), easing: ease("--ease-out") });
  }
  /** 選んだ地を、箱 a から now へ滑らせる。 */
  function slideSeg(now, a) {
    const r = now.getBoundingClientRect();
    if (!r.width || still()) return false;
    now.style.setProperty("--seg-dx", `${(a.left - r.left).toFixed(1)}px`);
    now.style.setProperty("--seg-sx", (a.width / r.width).toFixed(3));
    now.classList.remove("is-seg-slide");
    void now.offsetWidth;
    now.classList.add("is-seg-slide");
    now.addEventListener("animationend", () => now.classList.remove("is-seg-slide"), { once: true });
    return true;
  }
  document.addEventListener("click", (e) => {
    const b = e.target && e.target.closest && e.target.closest(".seg > .seg-btn, .sc-tabs > .sc-tab");
    if (!b || still() || b.getAttribute("aria-pressed") === "true") return;
    const FACES = ".wk-faces, .sc-nav", seg = b.closest(FACES) || b.parentElement;
    const was = seg.querySelector(':is(.seg-btn, .sc-tab)[aria-pressed="true"]');
    if (!was) return;
    const a = was.getBoundingClientRect(), at = b.getBoundingClientRect();
    const cx = at.left + at.width / 2, cy = at.top + at.height / 2;
    let tries = 0;
    const look = () => {
      /* 組み直されていれば、押した場所にいるのは新しいボタン。 */
      const hit = document.elementFromPoint(cx, cy);
      const now = hit && hit.closest && hit.closest(':is(.seg > .seg-btn, .sc-tabs > .sc-tab)[aria-pressed="true"]');
      if (!now) { if (++tries < 30) requestAnimationFrame(look); return; }
      if (!slideSeg(now, a)) return;
      for (let n = now.closest(FACES); n && (n = n.nextElementSibling);) turn(n, at.left > a.left ? 1 : -1);
    };
    requestAnimationFrame(look);
  }, true);

  /* 箱の札は、押したままなぞっても選べる（iPhone の区切り札と同じ）。横へ動き出したら、選んだ地が指の下の札へ滑って
     付いてくる。決まるのは離した札で、上下へ大きく外れたら元の札へ戻る。面の札（.wk-faces・.sc-tabs。下線の一本）は
     頁の題なので入れない——そこの横は、今までどおり日をめくる。 */
  const SEG = ".seg:not(.wk-faces .seg)", SCRUB = `${SEG}, [role="switch"] .toggle, [data-scrub]`, OFF = 56;
  const HAND = ["pointermove", "pointerup", "pointercancel"];
  let scrub = null;
  const light = (b, on) => b && b.setAttribute("aria-pressed", String(on));   // まだ何も選んでいない札もある（b が無い）
  const letGo = () => { scrub = null; HAND.forEach((t) => document.removeEventListener(t, follow, true)); };
  function follow(e) {
    const s = scrub;
    if (e.pointerId !== s.id) return;
    if (e.type === "pointermove") {
      if (!s.box) {
        const dx = Math.abs(e.clientX - s.x), dy = Math.abs(e.clientY - s.y);
        if (Math.max(dx, dy) < KN.gesture.AXIS) return;
        if (dy >= dx) { letGo(); return; }     // 縦は紙の送り
        s.box = s.all.map((b) => [b, b.getBoundingClientRect()]);
      }
      const near = ([, r]) => Math.max(r.left - e.clientX, e.clientX - r.right, 0) + Math.max(r.top - e.clientY, e.clientY - r.bottom, 0);
      const hit = s.box.reduce((a, b) => (near(b) < near(a) ? b : a)), r = hit[1];
      const to = e.clientY < r.top - OFF || e.clientY > r.bottom + OFF ? s.was : hit[0];
      if (to === s.at) return;
      const from = s.box.find(([b]) => b === s.at);
      light(s.at, false); light(to, true); s.at = to;
      if (from && to) slideSeg(to, from[1]);
      return;
    }
    letGo();
    if (!s.box) return;
    const go = e.type === "pointerup" && s.at && s.at !== s.was;
    light(s.at, false);
    if (go) s.at.click();                      // 決めるのは、押したときと同じ道
    if (!s.all.some((b) => b.getAttribute("aria-pressed") === "true")) light(s.was, true);
    eatClick();                                // 少しだけ滑らせて離した指には、ブラウザも click を出す
  }
  document.addEventListener("pointerdown", (e) => {
    const b = !scrub && e.isPrimary && !e.button && e.target.closest && e.target.closest(".seg > .seg-btn"), seg = b && b.closest(SEG);
    const all = seg ? [...seg.querySelectorAll(":scope > .seg-btn")] : [], was = all.find((x) => x.getAttribute("aria-pressed") === "true");
    if (!all.length) return;
    scrub = { id: e.pointerId, x: e.clientX, y: e.clientY, all, was, at: was, box: null };
    HAND.forEach((t) => document.addEventListener(t, follow, { capture: true, passive: true }));
  }, { capture: true, passive: true });

  /* スイッチも、払って切り替えられる（iPhone と同じ）：右へ払えば入、左へ払えば切、指を戻せば元へ。決まるのは離したとき。 */
  document.addEventListener("pointerdown", (e) => {
    const t = e.isPrimary && !e.button && e.target.closest && e.target.closest(".toggle"), b = t && t.closest('[role="switch"]');
    if (!b || b.disabled) return;
    const { AXIS } = KN.gesture, is = () => b.getAttribute("aria-checked") === "true", put = (v) => b.setAttribute("aria-checked", String(v)), was = is();
    let x = e.clientX, live = false;
    const off = () => HAND.forEach((n) => document.removeEventListener(n, hand, true));
    function hand(ev) {
      if (ev.pointerId !== e.pointerId) return;
      if (ev.type === "pointermove") {
        const dx = ev.clientX - x;
        if (!live && Math.abs(ev.clientY - e.clientY) > Math.max(AXIS, Math.abs(dx))) { off(); return; }   // 縦は紙の送り
        if (Math.abs(dx) < AXIS) return;
        live = true; x = ev.clientX;           // 戻すときは、いちばん遠い所から測る
        if (is() !== dx > 0) put(dx > 0);
        return;
      }
      off();
      if (!live) return;
      const go = ev.type === "pointerup" && is() !== was;
      put(was);
      if (go) b.click();                       // 決めるのは、押したときと同じ道
      eatClick();
    }
    HAND.forEach((n) => document.addEventListener(n, hand, { capture: true, passive: true }));
  }, { capture: true, passive: true });

  /* 設定の行は切り替えるたびに組み直されるので、そのままではつまみが跳ぶ。新しいつまみを、押した拍の姿から滑り出させる。
     その場で変わる行（やることの紙）は、css の移り変わりが動かす。 */
  document.addEventListener("click", (e) => {
    const b = e.target && e.target.closest && e.target.closest('[role="switch"]'), knob = b && b.querySelector(".toggle-knob");
    if (!knob || still()) return;
    const look = (el, ...ps) => { const c = getComputedStyle(el); return Object.fromEntries(ps.map((p) => [p, c[p]])); };
    const PAD = ["backgroundColor", "boxShadow"], KNOB = ["backgroundColor", "transform"];
    const top = (el) => el.getBoundingClientRect().top, y = top(b), pad0 = look(knob.parentElement, ...PAD), knob0 = look(knob, ...KNOB);
    let tries = 0;
    const find = () => {
      if (b.isConnected) { if (++tries < 30) requestAnimationFrame(find); return; }
      /* 同じ名の、いちばん近い行。文字の大きさのように、押すと行の場所がずれる物もある。 */
      const now = [...document.querySelectorAll('[role="switch"]')].filter((n) => n.textContent === b.textContent && n.getClientRects().length)
        .sort((p, q) => Math.abs(top(p) - y) - Math.abs(top(q) - y))[0], k = now && now.querySelector(".toggle-knob");
      if (!k) return;
      const pad1 = look(k.parentElement, ...PAD), knob1 = look(k, ...KNOB);
      k.parentElement.animate([pad0, pad1], { duration: ms("--m-state"), easing: ease("--ease") });
      k.animate([knob0, knob1], { duration: ms("--m-check"), easing: ease("--spring") });
    };
    requestAnimationFrame(find);
  }, true);

  /** 送りの behavior。JS で "smooth" と書いた送りはブラウザが「動きを減らす」でも止めないので、ここを通す（P7）。 */
  const smooth = () => (still() ? "auto" : "smooth");
  /* 速い一押しでも、行は必ず一度沈んで見える（iPhone の一覧と同じ）。行が沈むのは一拍（--m-press）おいてからで、
     :active は指が離れた瞬間に消える——ふだんの一押しでは何も返っていなかった。押したと決まった拍（click）に、同じ姿
     （css の .is-act）を一拍だけ。付けるのは次に描く拍：行から広がる紙（ui.js の growCard）は、押した瞬間の行を写す。
     **この名はほかの意味に使わない**：押した要素に付けて外すので、元からの印なら消えてしまう（tests/press-dict.js が見張る）。 */
  document.addEventListener("click", (e) => {
    if (e.isTrusted && e.detail && e.target instanceof Element && !e.target.isContentEditable) sink(e.target);      // 手で押したときだけ。書く面には付けない
  }, true);
  function sink(el) {
    const on = [];
    for (let n = el; n && on.length < 6 && !n.matches(".screen, .deck, .sheet, .set-layer, .note-pop, body"); n = n.parentElement) on.push(n);
    requestAnimationFrame(() => {
      on.forEach((n) => n.classList.add("is-act"));
      setTimeout(() => on.forEach((n) => n.classList.remove("is-act")), ms("--m-press"));
    });
  }

  /* ---------------------------------------------------------------
     釦は、指が少し滑っても、別の指が画面に触れていても効く（純正の釦と同じ）

     ブラウザは、指が 10〜15px 動くか、触れている指が二本になると、もう click を出さない。そのぶんだけ、離した拍にここで
     押す（ふつうの一押しは、いつもの click のまま。震えもそこから）。
     ・滑り … 箱から REACH 外れるまでは釦の上。送る面では、送る向きの滑りは送り。
     ・別の指 … 動かさずに離したぶん。休めていた指（REST より長い）・送っている面を止めた指は、押したのではない。
     ・面や紙を動かす指（take）・手つきで済んだ指（eatClick）・既定を止められた指は、そちらのもの。
     追うのは touch の知らせ：pointer は、送る物が無くても、滑った拍に取り上げられる（touch-action: manipulation）。
     --------------------------------------------------------------- */
  const REACH = 24, REST = 600, PRESS = "button, a[href], [role='button']";
  const downs = new Map();     // Touch.identifier → 押している釦
  const busy = new Set();      // 面や紙を動かしている指（pointerId）
  let ate = 0, rolled = null;  // 手つきが指を使った時刻・いま送られた器
  /** 指が、まだその釦の上に居るか。 */
  const near = (el, x, y, by = REACH) => { const r = el.getBoundingClientRect(); return x > r.left - by && x < r.right + by && y > r.top - by && y < r.bottom + by; };
  /** 面や紙を動かしはじめた指を取る（el … 以後の知らせを受ける器）。その器の釦も、動かしているあいだのほかの指も、押したことにしない。 */
  function take(el, id) {
    busy.add(id);
    downs.forEach((d) => { if (!el || el.contains(d.b)) drop(d); });
    try { if (el) el.setPointerCapture(id); } catch (_) { /* もう離れた指・Safari が投げることがある */ }
  }
  ["pointerup", "pointercancel"].forEach((n) => document.addEventListener(n, (e) => { if (busy.has(e.pointerId)) setTimeout(() => busy.delete(e.pointerId), 0); }, true));
  const lit = (d, on) => { if (d.lit !== on) { d.lit = on; d.b.classList.toggle("is-act", on); } };
  const drop = (d) => { d.dead = true; lit(d, false); };
  /** 送れる向き。縦に送る面は、いま短くても縦（純正の一覧は、短くても引ける）。 */
  const lanes = (el) => {
    const o = { x: false, y: false };
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const c = getComputedStyle(n);
      if (/auto|scroll/.test(c.overflowY)) o.y = true;
      if (/auto|scroll/.test(c.overflowX) && n.scrollWidth > n.clientWidth + 1) o.x = true;
    }
    return o;
  };
  const push = (d) => {
    const to = d.to.isConnected && !d.to.closest(".feel-switch") ? d.to : d.b;
    sink(to);
    to.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, clientX: d.x, clientY: d.y }));
    eatNext();                 // 端末が遅れて出す click で、二度押さない
  };
  const fingers = (e) => Array.from(e.changedTouches || []);
  const touch = (n, f) => window.addEventListener(n, (e) => { fingers(e).forEach((q) => f(q, e)); }, { passive: true });
  touch("touchstart", (q, e) => {
    if (e.touches.length === 1) downs.clear();   // 離した知らせの来なかった指を忘れる
    const b = !e.defaultPrevented && q.target.closest && q.target.closest(PRESS), now = performance.now();
    if (b && !b.disabled && !b.closest("[data-keys]") && ![...downs.values()].some((d) => d.b === b)) {
      downs.set(q.identifier, { b, to: q.target, x: q.clientX, y: q.clientY, at: e.timeStamp, t: now, lane: null, lit: false, many: false,
        dead: rolling(b) });
    }
    if (e.touches.length > 1) downs.forEach((d) => { d.many = true; });
  });
  touch("touchmove", (q, e) => {
    const d = downs.get(q.identifier), { TAP_SLOP } = KN.gesture;
    if (!d || d.dead) return;
    const ax = Math.abs(q.clientX - d.x), ay = Math.abs(q.clientY - d.y);
    if (!e.defaultPrevented && !d.lane && Math.max(ax, ay) <= TAP_SLOP) return;
    d.lane = d.lane || lanes(d.b);
    if (e.defaultPrevented || (d.lane.y && (ay > TAP_SLOP || ax > REACH)) || (d.lane.x && ax > TAP_SLOP)) drop(d);
    else lit(d, near(d.b, q.clientX, q.clientY));
  });
  touch("touchcancel", (q) => { const d = downs.get(q.identifier); if (d) drop(d); downs.delete(q.identifier); });
  touch("touchend", (q, e) => {
    const d = downs.get(q.identifier);
    if (!d) return;
    downs.delete(q.identifier);
    lit(d, false);
    if (d.dead || e.defaultPrevented || busy.size || ate >= d.t || !(d.lane || (d.many && e.timeStamp - d.at < REST))) return;
    if (!d.b.isConnected || !d.b.contains(document.elementFromPoint(d.x, d.y)) || !near(d.b, q.clientX, q.clientY)) return;
    if (d.lane || !d.to.closest(".feel-switch")) { push(d); return; }
    /* つまみは、指が二本でも自分で click を出す（震えはそこから）。来なければ押す。 */
    const got = (c) => { if (c.isTrusted && d.b.contains(c.target)) off(); }, off = () => { clearTimeout(tm); window.removeEventListener("click", got, true); };
    const tm = setTimeout(() => { off(); if (d.b.isConnected) push(d); }, 40);
    window.addEventListener("click", got, true);
  });
  window.addEventListener("scroll", (e) => {
    const el = e.target;
    if (el === document || !el.contains) return;
    rolled = { el, t: performance.now() };
    downs.forEach((d) => { if (el.contains(d.b)) drop(d); });
  }, { capture: true, passive: true });

  /** 流れている面を止めた指か。押したのでも、押さえたのでもない（休めて読む指に、小窓も持ち上げも始めない）。 */
  const rolling = (el) => !!rolled && performance.now() - rolled.t < 120 && rolled.el.contains(el);

  /* ---------------------------------------------------------------
     押したことにしない指（純正と同じ）

     ・面が替わったばかりの、同じ所への素早い二度目。人の行の二度押しが頁の「電話」に、× の二度押しが下の一覧の札に
       落ちていた。純正は、面が替わるあいだ押せない。別の所を急いで押した指と、‹ の続け押し（二つ戻る）は、そのまま効く。
     ・こちらが送っている面（席をもう一度押して頭へ、など）に触れた指。面はその場で止まる。
     --------------------------------------------------------------- */
  const TWICE = 300;           // 面が替わってから、これより早い二度目（ms。人の二度押しは 100〜250）
  const BY = 600;              // その一押しが替えた面か（押してから替わるまで。これより後は、別のことで替わった）
  const mute = new Set();      // 押したことにしない指（Touch.identifier）
  let one = null, face = { t: -1, out: false }, roll = null;   // 前の一押し・面が替わった時刻・こちらが送っている面
  const back = (b) => /戻る$/.test(b.getAttribute("aria-label") || "");
  /** 面が替わった（紙・頁・席・設定の一枚・写真。out … 閉じた・戻った）。 */
  function faced(out) { face = { t: performance.now(), out: !!out }; }
  /** 面が替わりきっていないか（まだ二度押しの二度目を捨てているあいだ）。 */
  const turning = () => performance.now() - face.t < TWICE;
  /** 面をこちらから送るとき。触れる・車輪を回すと quit を呼ぶ。着いたら quit なしで。 */
  function rolls(el, quit) {
    const was = roll && roll.el === el ? roll : null;
    if (was) roll = null;
    if (was && quit) was.quit();
    if (quit) roll = { el, quit };
  }
  const halt = (at) => {
    const r = roll;
    if (!r || !r.el.contains(at)) return false;
    roll = null;
    r.quit();
    return true;
  };
  const again = (e, at, x, y) => {
    const now = performance.now(), t = Math.abs(now - e.timeStamp) < 3000 ? e.timeStamp : now, b = at.closest && at.closest(PRESS);
    const hit = !!one && one.t < face.t && face.t - one.t < BY && t - face.t < TWICE && Math.hypot(x - one.x, y - one.y) < REACH
      && !(b && (b === one.b || (face.out && one.back && back(b))));
    if (!hit) one = { t, x, y, b, back: !!b && back(b) };
    return hit;
  };
  window.addEventListener("touchstart", (e) => {
    fingers(e).forEach((q) => { if (halt(q.target) || again(e, q.target, q.clientX, q.clientY)) mute.add(q.identifier); });
  }, { capture: true, passive: true });
  window.addEventListener("touchend", (e) => {
    fingers(e).forEach((q) => { if (mute.delete(q.identifier)) { if (e.cancelable) e.preventDefault(); eatClick(); } });
  }, { capture: true, passive: false });
  window.addEventListener("touchcancel", (e) => { fingers(e).forEach((q) => mute.delete(q.identifier)); }, { capture: true, passive: true });
  window.addEventListener("mousedown", (e) => { if (!e.button && again(e, e.target, e.clientX, e.clientY)) { e.preventDefault(); eatClick(); } }, true);
  window.addEventListener("wheel", (e) => { halt(e.target); }, { capture: true, passive: true });
  window.addEventListener("input", () => { one = null; }, true);   // あいだに字を打ったなら、二度押しではない

  /** 盤のキー（電卓・番号の画面）を、鍵盤と同じ打ち心地にする（速い打ちで数字を落とさない・順を替えない）。
      ・押した指が隣へずれたら、離した所のキーが入る。
      ・次の指が載ったら、前の指のキーはその拍に入る（両手の親指が重なっても、載せた順）。
      ひとつの指をずらさずに離したぶんは、いつもの click に任せる（iPhone の震えもそこから出る）。重なった指には click が来ない端末が
      あるので、少し待って来なければここで入れる。 */
  function keys(pad, sel) {
    pad.dataset.keys = "";                                  // 釦の滑り（上の downs）は、ここでは見ない
    const downs = new Map(), late = [], skip = new Map();   // late … click を待つ指 { k, tm }。skip … もうここで入れたキー → いつまで click を捨てるか
    const keyAt = (e) => { const at = document.elementFromPoint(e.clientX, e.clientY), k = at && at.closest(sel); return k && pad.contains(k) ? k : null; };
    const light = (d, k) => { if (d.lit !== k) { if (d.lit) d.lit.classList.remove("is-under"); if (k) k.classList.add("is-under"); d.lit = k; } };
    /* 続けて消していた指（下の REPEAT）は、もう効いている。 */
    const spent = (d, e) => d.k.matches(REPEAT) && e.timeStamp - d.t >= KN.gesture.REPEAT;
    const put = (d, k, e) => { d.done = true; skip.set(d.k, Infinity); if (k && !spent(d, e)) k.click(); };
    const give = (w) => { clearTimeout(w.tm); skip.set(w.k, performance.now() + 400); w.k.click(); };   // 待った click がこのあと来ても、二重に入れない
    pad.addEventListener("pointerdown", (e) => {
      const k = e.pointerType !== "mouse" && e.target.closest(sel);
      if (!k) return;
      late.splice(0).forEach(give);
      downs.forEach((d, id) => {
        if (e.isPrimary && e.timeStamp - d.t > 1000) { light(d, null); downs.delete(id); }   // もう居ない指（離した知らせが来なかった）は、あとから入れない
        else if (!d.done) put(d, d.slid ? d.lit : d.k, e);
      });
      skip.delete(k);
      downs.set(e.pointerId, { k, x: e.clientX, y: e.clientY, t: e.timeStamp, slid: false, lit: null, done: false, both: downs.size > 0 });
    });
    pad.addEventListener("pointermove", (e) => {
      const d = downs.get(e.pointerId);
      if (!d || d.done) return;
      d.slid = d.slid || Math.hypot(e.clientX - d.x, e.clientY - d.y) > KN.gesture.TAP_SLOP;
      if (d.slid) light(d, keyAt(e));
    });
    const end = (e) => {
      const d = downs.get(e.pointerId);
      if (!d) return;
      downs.delete(e.pointerId);
      light(d, null);
      if (e.type === "pointerup" && !d.done) {
        if (d.slid) put(d, keyAt(e), e);
        else if (d.both) { const w = { k: d.k, tm: setTimeout(() => { late.splice(late.indexOf(w), 1); give(w); }, 40) }; late.push(w); }
      }
      if (d.done) skip.set(d.k, performance.now() + 400);
    };
    pad.addEventListener("pointerup", end);
    pad.addEventListener("pointercancel", end);
    pad.addEventListener("click", (e) => {
      const k = e.isTrusted && e.target.closest(sel);
      if (!k) return;
      const i = late.findIndex((w) => w.k === k);
      if (i >= 0) { clearTimeout(late.splice(i, 1)[0].tm); return; }   // 待っていた指のぶん
      if (!(skip.get(k) > performance.now())) return;
      skip.delete(k);
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }

  /* ---------------------------------------------------------------
     押し続けると、続けて効くもの（⌫・−／＋）。鍵盤の削除や、数の増減と同じ

     押すたびに組み直す面があるので、続きは**いまその場所に居る、同じ名の釦**を押す。離した指の
     click は捨てる（一つ余計に効かない）。指が外れたら、そこで止まる。
     --------------------------------------------------------------- */
  const REPEAT = ".key-back, .lock-key.is-back, .stepper-btn";
  document.addEventListener("pointerdown", (e) => {
    const b = e.isPrimary && e.button === 0 && e.target.closest && e.target.closest(REPEAT);
    if (!b) return;
    const from = e.target, name = b.getAttribute("aria-label"), x = e.clientX, y = e.clientY;
    const here = () => {
      const at = document.elementFromPoint(x, y), t = at && at.closest(REPEAT);
      return t && !t.disabled && t.getAttribute("aria-label") === name ? t : null;
    };
    let on = null, ran = false, over = false;
    const again = () => {
      const t = here();
      if (!t) return;
      ran = true;
      t.click();
      if (on) on.classList.remove("is-act");
      if (over) return;
      on = here();
      if (on) on.classList.add("is-act");
      tm = setTimeout(again, t.matches(".stepper-btn") ? 160 : 90);
    };
    let tm = setTimeout(again, KN.gesture.REPEAT);
    const move = (ev) => { if (Math.hypot(ev.clientX - x, ev.clientY - y) > 24) end(); };
    const ends = ["pointerup", "pointercancel", "blur"];
    const end = (ev) => {
      if (ev && ev.type === "blur" && ev.target !== window) return;   // 押した釦が組み直しで消えると、その焦点が外れた知らせも来る
      over = true;
      clearTimeout(tm);
      if (on) on.classList.remove("is-act");
      ends.forEach((k) => window.removeEventListener(k, end, true));
      window.removeEventListener("pointermove", move, true);
      ["touchend", "touchcancel"].forEach((k) => from.removeEventListener(k, end));
      if (ran) eatClick();
      ran = false;
    };
    ends.forEach((k) => window.addEventListener(k, end, true));
    window.addEventListener("pointermove", move, true);
    ["touchend", "touchcancel"].forEach((k) => from.addEventListener(k, end));   // 押した釦が組み直しで消えたら、ここへだけ届く
  }, true);

  KN.motion = { fire, press, ms, ease, curve, glide, rubber, still, smooth, feel, arrive, onArrive, depart, warm, wakeSound, reveal, turn, EVENTS, SCRUB, eatClick, holdable, keys, take, near, faced, turning, rolls, rolling };

  /* 指の重さ（roadmap-unify の U4・docs/motion.md の「指の重さは一か所」）。同じ身ぶりは
     どこでも同じ重さ。払いだけ二つ——行き先へ送る（日・面・暦の段）と、閉じる・戻る（紙・
     左端から）。各ファイルはここから読む（tests/gesture-dict.js が見張る）。 */
  KN.gesture = Object.freeze({
    HOLD: 380,             // これだけ押さえたら持ち上がる（並べ替え・時間割・道）
    HOLD_SLOP: 8,          // その前にこれ以上動いたら、ただの送り
    TAP_SLOP: 10,          // これより動いたら、押したのではない（つまみ・電卓のキー）
    PEEK: 240,             // 押さえたまま止まっていたら、小窓が出る（持ち上げた行・⋯）
    REPEAT: 500,           // これだけ押し続けたら、続けて効きはじめる（⌫・−／＋）
    FLING_V: 0.35,         // 行き先へ送る払い：短くても、これだけ速ければ行く（px/ms）
    FLING_MIN: 8,          // ただし、まったく動いていないものは払いではない（px）
    BACK_FLING_V: 0.4,     // 閉じる・戻る払い（px/ms）
    BACK_FLING_MIN: 10,    // （px）
    AXIS: 6,               // これだけ動いたら、向きを決める（px）
    WHEEL_ROW: 40,         // 車輪の一行（.note-wheel-row の高さと同じ）
  });
})();
