/* =========================================================
   くらしノート — UI primitives (sheet, toast, dialogs)
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon, haptic } = KN.util;

  const sheetRoot = () => document.getElementById("sheet-root");
  const toastRoot = () => document.getElementById("toast-root");

  const openSheets = [];

  /* 紙の段は CSS が持っています（base.css の「重なりの順」）。重なるたびに
     二段ずつ上げるので、**その足もとだけ**をここで読みます。 */
  /* 読むのは一度だけ（動かない数）。紙を開くたびに読むと、組んだばかりの紙の様式をその場で計算させる。 */
  let zSheet0 = 0;
  const zSheet = () => zSheet0 || (zSheet0 = parseInt(
    getComputedStyle(document.documentElement).getPropertyValue("--z-sheet"), 10) || 100);

  /* ---------------- 紙が生まれるところ ----------------

     紙は押した指のところから育つ（参考にした画面 Structured と同じ）——画面の下端からせり上がると、
     「＋がこれを出した」ことが動きの中に無い。

     ここで覚えるのは**最後に押された指の位置**だけです。呼び出し側は一つも
     書き換えません——押してから紙が開くまでのあいだ（0.8秒）に開いた紙は、
     その場所から育ちます。押していないのに開いた紙（プログラムから、
     キーボードから）は覚えがないので、下からせり上がります。

     ボタンの真ん中ではなく**指の位置**を覚えるのは、そのほうが正直だから
     でもありますが、何より**測らなくて済む**からです。ボタンの箱を測ると、
     アプリじゅうのどの pointerdown でもレイアウトを一度取り直すことに
     なります——一覧を送りはじめる指も、その一つです。

     capture で拾うのは、途中で止められる（stopPropagation する）ボタンが
     あるからです。押されたことだけは、どこで止まっても知りたい。 */
  let pressed = null;
  document.addEventListener("pointerdown", (e) => {
    const b = e.target && e.target.closest
      && e.target.closest("button, [role='button'], a[href], [data-grow]");
    pressed = b ? { x: e.clientX, y: e.clientY, t: Date.now(), el: b,
      fab: !!b.closest(".add-fab, .fab-menu-b") } : null;
  }, true);

  /** 押してから時間のたった手つき（＋を押したまま選ぶ）でも、紙はその指の所から育つ。 */
  function pressAt(x, y) { const el = document.querySelector("#dock .add-fab"); pressed = { x, y, t: Date.now(), el, fab: true }; }

  const still = () => !!(window.matchMedia
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  /* カーソルの行を見せる。中で送る欄は欄を、中身ぶん伸びる欄（.grow-field）は紙を、隠れたぶんだけ送る。
     行の高さは同じ幅・同じ字の写し（見えない div）で測る。 */
  function keepCaretInView(ta) {
    if (document.activeElement !== ta) return;
    const own = ta.scrollHeight > ta.clientHeight + 1, sc = own ? ta : ta.closest(".sheet-body");
    if (!sc || sc.scrollHeight <= sc.clientHeight) return;
    const cs = getComputedStyle(ta);
    const m = document.createElement("div");
    ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "textAlign",
      "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "wordBreak", "lineBreak",
      "overflowWrap", "textIndent", "fontFeatureSettings"].forEach((k) => { m.style[k] = cs[k]; });
    Object.assign(m.style, { position: "absolute", visibility: "hidden", top: "0", left: "-9999px",
      width: `${ta.clientWidth}px`, boxSizing: "border-box", whiteSpace: "pre-wrap", border: "0" });
    m.textContent = ta.value.slice(0, ta.selectionEnd);
    const at = document.createElement("span");
    at.textContent = "​";
    m.appendChild(at);
    document.body.appendChild(m);
    const top = at.offsetTop, bottom = top + at.offsetHeight;
    m.remove();
    if (own) {
      const pad = Math.min(parseFloat(cs.paddingBottom) || 0, 16);
      if (bottom + pad > ta.scrollTop + ta.clientHeight) ta.scrollTop = bottom + pad - ta.clientHeight;
      else if (top - pad < ta.scrollTop) ta.scrollTop = Math.max(0, top - pad);
      return;
    }
    /* 紙は開く途中で縮んで見える（scale）ので、縮みを戻した長さで比べる。底は、底に貼った帯の上端。 */
    const s = sc.getBoundingClientRect(), k = s.height / sc.offsetHeight || 1, foot = sc.querySelector(".sheet-foot");
    const y = (el) => (el.getBoundingClientRect().top - s.top) / k;
    const air = (bottom - top) / 2, at0 = y(ta), floor = Math.min(sc.clientHeight, foot ? y(foot) : 1e9) - air;
    if (at0 + bottom > floor) sc.scrollTop += at0 + bottom - floor;
    else if (at0 + top < air * 2) sc.scrollTop -= air * 2 - at0 - top;   // 頭の下の薄れる所にも入れない
  }

  /* ---- 紙を、鍵盤と一緒に送る（自前の電卓は keypad.js・本物の鍵盤は app.js の fit） ----

     write が鍵盤の寸法（--pad・--kb・--vvh）を書くと、紙は一拍で鍵盤の上の姿へ跳び、滑って上がる鍵盤とのあいだに地と
     下の帯が透ける。書く前の見えている姿を測り、そこから送る。transition は紙の開け閉め（is-from-origin ほか）と取り合うので、
     Web Animations で上に重ねる。続けて来たら（本物の鍵盤は寸法を何度か言い直す）、いま見えている所から継ぐ。
     - 背丈が同じ紙・下がるとき（down）… translate だけ。下がるときは背丈を先に仕上げる：紙の下は退いていく鍵盤が隠す
       （背丈も送ると鍵盤に一拍遅れ、あいだに後ろの頁が見えた）。
     - 縮みながら上がる背の高い紙 … top と height。中身は鍵盤が来るまで見えている。毎コマ `kn-ride` を出すので、
       カーソルの行を持つ側が、縮む底に押されるぶんだけ送れる（着いてから一度に送ると跳ぶ）。
     - fill … 上がるあいだ、紙の下を紙の色で埋める（本物の鍵盤は出だしが数コマずれる）。 */
  const rides = new WeakMap();
  function ride(write, { ms, ease, down = false, fill = false }) {
    const sheets = [...document.querySelectorAll(".sheet.is-open")];
    const look = (el) => {
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      const shift = parseFloat((cs.translate || "").split(" ")[1]) || 0;
      return { y: r.top, end: r.bottom, top: parseFloat(cs.top) + shift, h: parseFloat(cs.height), sh: cs.boxShadow, bg: cs.backgroundColor };
    };
    const from = sheets.map(look);
    sheets.forEach((el) => (rides.get(el) || []).forEach((x) => x.cancel()));
    write();
    const time = { duration: KN.motion.ms(ms), easing: KN.motion.ease(ease) };
    if (still() || time.duration < 1) return;
    sheets.forEach((el, i) => {
      const a = from[i], b = look(el), dy = a.y - b.y, runs = [];
      if (!down && Math.abs(a.h - b.h) >= 1) {
        const run = el.animate([{ top: `${a.top}px`, height: `${a.h}px`, maxHeight: "none" }, { top: `${b.top}px`, height: `${b.h}px`, maxHeight: "none" }], time);
        const step = () => {
          el.dispatchEvent(new Event("kn-ride"));
          if (run.playState === "running") requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        runs.push(run);
      } else if (Math.abs(dy) >= 1) runs.push(el.animate([{ translate: `0 ${dy}px` }, { translate: "0 0" }], time));
      if (fill && runs.length && a.end - b.end > 1 && b.h > 1) {
        const sh = b.sh && b.sh !== "none" ? [b.sh] : [];
        for (let y = a.end - b.end; y > 0; y -= b.h) sh.push(`${b.bg} 0 ${y}px 0 0`);
        runs.push(el.animate([{ boxShadow: sh.join(", ") }, { boxShadow: sh.join(", ") }], time.duration));
      }
      rides.set(el, runs);
    });
  }

  /** 紙の閉じた姿を、箱 b（押した物・帰り先）へ重ねる。cx・cy … 開いた紙の真ん中。 */
  function layOn(el, cx, cy, b) {
    const put = (k, v) => el.style.setProperty(k, v);
    put("--sx", `${(b.left + b.width / 2 - cx).toFixed(1)}px`);
    put("--sy", `${(b.top + b.height / 2 - cy).toFixed(1)}px`);
    put("--kx", (b.width / el.offsetWidth).toFixed(4));
    put("--ky", (b.height / el.offsetHeight).toFixed(4));
  }

  /** 押されたところから育てる支度。育てないなら null。 */
  function seedFrom(el) {
    if (!pressed || Date.now() - pressed.t > 800 || el.classList.contains("is-pic")) return null;   // 写真は絵が自分で飛ぶ（pic-zoom.js）
    /* 640px 以上では紙は画面の真ん中のダイアログで、別の transform を
       持っています。そちらは触りません。 */
    if (!window.matchMedia("(max-width: 639px)").matches) return null;
    if (still()) return null;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    /* いまの transform は translate(0, 100%)——**100% ＝ 自分の高さ**
       なので、開いたときの箱は、いま測った箱を高さぶん上へ戻したもの。 */
    const o = pressed.el && pressed.el.getBoundingClientRect();
    layOn(el, r.left + r.width / 2, r.top - r.height / 2, o && o.width ? o : { left: pressed.x - 22, top: pressed.y - 22, width: 44, height: 44 });
    el.classList.toggle("is-ink", pressed.fab);
    /* 畳んだ姿は、**動きを止めたまま**確定させます。三行とも要ります。

       ここを一行でも落とすと、これまでどおり下からせり上がるだけになります
       ——しかも黙って。実測でつまずいた順に書くと：

       ・class を足すだけ（読まない）… `.is-open` がすぐ次に付くので、
         そのあいだにスタイルが一度も解決されず、ブラウザが「動き出す前の
         姿」として覚えているのは上の getBoundingClientRect のときのまま。
       ・transition を止めずに読む … 今度は解決されますが、そこで
         「下に控えた紙 → 畳んだ姿」の動きが**その場で始まります**。次の
         rAF で開きを頼んだときには、まだ下に控えたところにいるので、
         そこから開くことになる（実測：scale は 1 のまま、ty だけ 666→0）。

       止めて、読んで、戻す。これで「畳んだ姿から開く」になります。 */
    el.style.transition = "none";
    el.classList.add("is-from-origin");
    void getComputedStyle(el).transform;
    el.style.transition = "";
    return { x: pressed.x, y: pressed.y, fab: pressed.fab, home: pressed.fab ? fabAt() : null };
  }

  /* ---- ＋から出た紙は、＋へ縮んで帰る（docs/roadmap-2.0.md） ----

     ＋の上に立ち上がる札から開いた紙は、閉じるころには札がもう無いので、
     押した点（札のあった所）へ帰ると何も無い所へ消えていきます。帰り先を、
     閉じる瞬間の＋の真ん中に置き直します。返すのは＋（着いたときに受け止めさせる）。

     打っているあいだは＋が下へ引っ込んでいて（base.css の `.has-fab.kb-open .dock`）、
     閉じる瞬間には測れません。保存で閉じるのはたいていこのときで、帰り先が無いと
     縮まずに速い閉じ方へ落ち、「ぱっと消える」に見える。
     そこで開いたときの＋の真ん中を覚えておき、見えなければそこへ帰します
     ——キーボードが下りれば＋はそこへ戻ってきます。
     ただし iOS はキーボードのぶん innerHeight ごと縮め（app.js の fit）、下りると
     一気に伸びます。下の端に付いた紙は縮む途中で下へ跳ぶ。
     なので帰る前に紙を**いまの上端と高さで
     留め**、行き先は開いたとき（キーボードの無い姿）の＋の座標にします。上から
     測った座標は、下の端が伸びても動きません。 */
  function fabAt() {
    /* 引っ込んだ＋は透けたまま上の端だけ画面に残るので、箱では見分けられない
       （真ん中は画面の下の外＝キーボードの裏へ縮んでいた）。 */
    if (document.documentElement.classList.contains("kb-open")) return null;
    const fab = document.querySelector("#dock .add-fab");
    const f = fab && fab.getBoundingClientRect();
    const y = f && f.top + f.height / 2;
    if (!f || !f.width || y >= window.innerHeight || y <= 0) return null;
    return { fab, box: f };
  }
  function aimHome(el, seen, homeOf) {
    let live = fabAt();
    let at = live || (seen && seen.fab && seen.fab.isConnected ? seen : null);
    /* ＋ではない帰り先（sheet の opts.home）。閉じる瞬間に測る。打っているあいだは
       下の留め方を使う（キーボードが下りても紙が跳ばない）。 */
    if (homeOf) {
      const t = homeOf();
      const b = t && t.isConnected && t.getBoundingClientRect();
      const y = b && b.top + b.height / 2;
      at = b && b.width && y > 0 && y < window.innerHeight ? { fab: t, box: b } : null;
      el.classList.remove("is-ink");   // ＋の四角ではない所へは、薄れて帰る
      live = at && !document.documentElement.classList.contains("kb-open") ? at : null;
    }
    if (!at) return null;
    let r = el.getBoundingClientRect();
    /* いまの姿は translate(0, 0)（開いた姿）。ずれていればそのぶんを引いて、
       --sx/--sy が測る相手（開いた箱の真ん中）を出します。 */
    const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    if (!live) {
      const h = el.offsetHeight;
      el.style.top = `${(r.top - m.f).toFixed(1)}px`;
      el.style.bottom = "auto";
      el.style.height = `${h}px`;
      el.style.maxHeight = "none";
      r = el.getBoundingClientRect();
    }
    layOn(el, r.left + r.width / 2 - m.e, r.top + r.height / 2 - m.f, at.box);
    return at.fab;
  }

  /* ---- 押した行の丸薬が、紙の頭の丸薬へ伸びていく ----

     紙は押した点から育ちますが、それだけだと「どの行の続きなのか」は
     題の位置でしか言えません。行の丸薬（from）そのものが、紙の頭の丸薬
     （to）の場所・大きさへ伸びていけば、頭の粒が**あの行の丸薬の続き**だと
     絵が言います。

     動くのは影武者の一枚（to の写し）で、飛んでいるあいだは本物の二つを
     隠します——紙そのものは押した点から縮んだ姿で育ってくる途中なので、
     頭の丸薬を紙に乗せたまま動かすと、行き先が毎フレーム動いて追えません。

     行き先は**開き終えたときの箱**です。紙に `.is-open` を付けた姿を、
     動きを止めたまま一度だけ測ります（seedFrom と同じ「止めて、読んで、
     戻す」）。rAF の中で測るのは、紙を開いたあとで頭の字（いつ・印）が
     埋まり、丸薬の縦の位置が変わるからです。

     速さと曲線は紙が育つのと同じ（--m-sheet-grow / --push-e）——同じ時に
     着くので、着いた瞬間に本物へ入れ替えても継ぎ目が出ません。

     返すのは、途中で紙が閉じたときの後始末。 */

  /* 写した要素に、元の見た目を焼きつけます。行の丸薬の塗り・絵のマスクは
     `.tl-row` の中でだけ効く規則と変数から出ているので、外へ出した写しには
     掛かりません。算出された値（変数は解決済み）を、子まで一つずつ移します。 */
  const FREEZE = ["width", "height", "background-color", "background-image",
    "border-radius", "color", "fill", "opacity", "mask-image", "mask-size",
    "mask-position", "mask-repeat", "-webkit-mask-image", "-webkit-mask-size",
    "-webkit-mask-position", "-webkit-mask-repeat"];
  function freeze(src, dst) {
    const cs = getComputedStyle(src);
    for (const p of FREEZE) {
      const v = cs.getPropertyValue(p);
      if (v) dst.style.setProperty(p, v);
    }
    const a = src.children, b = dst.children;
    for (let i = 0; i < a.length && i < b.length; i++) freeze(a[i], b[i]);
  }

  /* 影武者を一枚こしらえます。行き（行 → 頭）と帰り（頭 → 行）で同じもの。

     地は頭の丸薬の写し（hero）。その上に、行の丸薬の写し（row を freeze
     したもの）を重ねます——行の側では、上の写しが見えていて、頭の側では
     消えている。飛ぶあいだにその濃さを動かすので、色がパッと変わりません。

     `k` は絵の倍率（行の絵 ÷ 頭の絵）。大きさは変形の掛からない値（算出
     された width）で比べます。頭の絵は縮んだ紙の中にあるので、見えている
     箱で測ると何分の一にもなり、影武者の絵が膨らむ。 */
  function pillGhost(hero, row, z) {
    const cs = getComputedStyle(hero);
    const ghost = hero.cloneNode(true);
    ghost.className = "hero-node sheet-morph";
    ghost.setAttribute("aria-hidden", "true");
    ghost.inert = true;
    ghost.style.background = cs.backgroundColor;
    /* 字の色も写します。絵は currentColor で塗られていて、頭の白は
       `.sheet-hero` から継いでいたもの——紙の外に置いた写しは地の字の色
       （黒）を継ぎ、飛んでいるあいだだけ真っ黒なシルエットになっていました。 */
    ghost.style.color = cs.color;
    ghost.style.zIndex = String(z);
    const under = row.cloneNode(true);
    freeze(row, under);
    under.removeAttribute("class");
    Object.assign(under.style, {
      position: "absolute", inset: "0", left: "0", top: "0",
      width: "auto", height: "auto", transform: "none", margin: "0",
      display: "grid", placeItems: "center", borderRadius: "inherit",
      visibility: "visible",
    });
    ghost.append(under);
    const sizeOf = (x, d) => (x && parseFloat(getComputedStyle(x).width)) || d;
    const k = sizeOf(row.firstElementChild, 32) / sizeOf(hero.firstElementChild, 38);
    /* 角の丸み（px。% は短い辺から）。値はここで読んでおく——影武者を置いて丸薬を隠したあとに読むと、その場で様式を計算し直す。 */
    const vR = getComputedStyle(row).borderTopLeftRadius, vH = cs.borderTopLeftRadius;
    const rad = (v, r) => (/%/.test(v) ? parseFloat(v) / 100 * Math.min(r.width, r.height) : parseFloat(v) || 0);
    return { ghost, under, k, rad: (r) => rad(vR, r), radH: (r) => rad(vH, r) };
  }

  /* 影武者の拍（docs/redesign.md 7節の 1）。箱は頭の丸薬の大きさ・場所に置いたまま、**transform だけ**で行の箱へ
     寄せる（left・top・width・height・角・影を毎フレーム書かない）。縦横で倍率が違うと角と絵がゆがむので、各拍で
     角は倍率で割った楕円（見えるのは丸い角）、絵は倍率を打ち消す。曲線は拍の置き方で持つ（各区間は等速）。
     q0 → q1 は「行らしさ」（1 ＝ 行、0 ＝ 頭）。絵は行では 32px、頭では 38px。 */
  function pillFrames(g, R, H, q0, q1, cv) {
    const N = 24, F = [[], [], [], [], []];
    const rR = g.rad(R), rH = g.radH(H);
    /* 拍は道のりで等分し、時刻は曲線を逆に引く（倍率の逆数は線形に混ぜるとずれる——速い出だしで絵が膨らんだ）。 */
    const at = (e) => { let lo = 0, hi = 1; for (let j = 0; j < 20; j++) { const m = (lo + hi) / 2; if (cv(m) < e) lo = m; else hi = m; } return (lo + hi) / 2; };
    for (let i = 0; i <= N; i++) {
      const offset = i === 0 || i === N ? i / N : at(i / N), q = q0 + (q1 - q0) * (i / N);
      const w = H.width + (R.width - H.width) * q, h = H.height + (R.height - H.height) * q;
      const x = (R.left - H.left) * q, y = (R.top - H.top) * q;
      const sx = w / H.width, sy = h / H.height;
      const r = Math.min(rH + (rR - rH) * q, w / 2, h / 2);
      const f = 1 + (g.k - 1) * q, u = q + (1 - q) / g.k;
      F[0].push({ offset, transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})` });
      F[4].push({ offset, borderRadius: `${(r / sx).toFixed(2)}px / ${(r / sy).toFixed(2)}px` });
      F[1].push({ offset, transform: `scale(${(f / sx).toFixed(4)}, ${(f / sy).toFixed(4)})` });
      F[2].push({ offset, transform: `scale(${(u / sx).toFixed(4)}, ${(u / sy).toFixed(4)})` });
      F[3].push({ offset, opacity: q });
    }
    return F;
  }
  /** 影武者を走らせる。返す aim(R) は行き先（行の箱）を替える（帰りで行が FLIP で動くとき）。 */
  function pillRun(g, R, H, q0, q1, timing, cv) {
    const t = { ...timing, easing: "linear" };
    const mark = g.ghost.firstElementChild;
    /* 角は別の一本に（角を混ぜると箱の動きが合成から外れ、合成で動く絵と一コマずれて絵が膨らんだ）。 */
    const els = [g.ghost, mark !== g.under ? mark : null, g.under.firstElementChild, g.under, g.ghost];
    const F = pillFrames(g, R, H, q0, q1, cv);
    const runs = els.map((el, i) => (el ? el.animate(F[i], t) : null));
    return { run: runs[0], aim: (R2) => {
      const n = pillFrames(g, R2, H, q0, q1, cv);
      runs.forEach((a, i) => { if (a) a.effect.setKeyframes(n[i]); });
    } };
  }
  const pillAt = (g, r) => Object.assign(g.ghost.style, { left: `${r.left}px`, top: `${r.top}px`,
    width: `${r.width}px`, height: `${r.height}px`, transformOrigin: "0 0" });

  /* 行き（行 → 頭）。わけは上の「押した行の丸薬が、紙の頭の丸薬へ伸びていく」。
     返すのは、途中で紙が閉じたときの後始末（`.flying()` で、まだ飛んでいるか）。 */
  function morphPill(morph, el, z) {
    const from = morph && morph.from;
    const to = morph && morph.to;
    if (!from || !to || !from.isConnected || !el.contains(to)) return null;
    const a = from.getBoundingClientRect();
    if (!a.width || !a.height) return null;
    let b;
    if (el.classList.contains("is-open")) {
      /* 行から広がる紙（growCard）は、カードの箱へ重ねた transform のまっ最中。頭の丸薬の行き先は、開いた場所の紙の箱
         （growCard が控えた `_rest`）と、紙の中での置き場（組み上がりの箱。transform を見ない）から出す。 */
      const s = el._rest || restBox(el);
      let x = 0, y = 0, n = to;
      while (n && n !== el) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
      b = n === el ? { left: s.left + x, top: s.top + y, width: to.offsetWidth, height: to.offsetHeight } : to.getBoundingClientRect();
    } else {
      el.style.transition = "none";
      el.classList.add("is-open");
      b = to.getBoundingClientRect();
      el.classList.remove("is-open");
      void getComputedStyle(el).transform;
      el.style.transition = "";
    }
    if (!b.width || !b.height) return null;

    const g = pillGhost(to, from, z);
    sheetRoot().append(g.ghost);
    from.style.visibility = "hidden";
    to.style.visibility = "hidden";

    pillAt(g, b);
    const { run } = pillRun(g, a, b, 1, 0, { duration: KN.motion.ms("--m-sheet-grow"), fill: "both" }, KN.motion.curve("--push-e"));

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      from.style.visibility = "";
      to.style.visibility = "";
      g.ghost.remove();
    };
    finish.flying = () => !done;
    run.onfinish = finish;
    run.oncancel = finish;
    return finish;
  }

  /* ---- 閉じるときは、頭の丸薬が行の丸薬へ帰る ----

     行きの逆です。ただ、行き先が**じっとしていません**：保存すると時間割が
     組み直され、行は別の要素になったうえで、もといた場所から FLIP で
     滑ってきます（`flipRows`）。だから行き先は、動き出す前に一度決めるの
     ではなく、**毎フレーム探し直して**（morph.back() が id から引く）、
     動きの終わりの形を書き換えます（setKeyframes）。進み具合と曲線は
     ブラウザが持ったままなので、行き先が動いても速さは途切れません。

     速さと曲線は、行が収まる FLIP と同じ一族（--m-settle / --ease-settle）。
     「並びが変わった」結果を読ませる速さで、同じ場所へ一緒に収まります。

     帰らないとき：行が見つからない（別の日へ移した・消した）、画面の外、
     行きの影武者がまだ飛んでいる。途中で行を見失ったら、その場で薄れて消えます。 */
  function morphBack(morph, z) {
    const hero = morph && morph.to;
    const find = morph && morph.back;
    if (!hero || !find || !hero.isConnected) return;
    let row = find();
    if (!row) return;
    const a = hero.getBoundingClientRect();
    let b = row.getBoundingClientRect();
    const seen = (r) => r.width && r.height && r.bottom > 0 && r.top < window.innerHeight
      && r.right > 0 && r.left < window.innerWidth;
    if (!a.width || !a.height || !seen(b)) return;

    const g = pillGhost(hero, row, z);
    sheetRoot().append(g.ghost);
    hero.style.visibility = "hidden";
    row.style.visibility = "hidden";

    pillAt(g, a);
    const { run, aim } = pillRun(g, b, a, 0, 1, { duration: KN.motion.ms("--m-settle"), fill: "both" }, KN.motion.curve("--ease-settle"));

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      if (row) row.style.visibility = "";
      hero.style.visibility = "";
      g.ghost.remove();
    };
    const lose = () => {
      if (row) row.style.visibility = "";
      row = null;
      const fade = g.ghost.animate([{ opacity: 1 }, { opacity: 0 }],
        { duration: KN.motion.ms("--m-state"), easing: KN.motion.ease("--ease-in"),
          fill: "forwards" });
      fade.onfinish = () => { run.cancel(); finish(); };
    };
    const follow = () => {
      if (done || !row) return;
      const now = find();
      if (!now) { lose(); return; }
      if (now !== row) {
        row.style.visibility = "";
        row = now;
        row.style.visibility = "hidden";
      }
      const r = row.getBoundingClientRect();
      if (Math.abs(r.left - b.left) + Math.abs(r.top - b.top)
          + Math.abs(r.width - b.width) + Math.abs(r.height - b.height) > 0.5) {
        b = r;
        aim(b);
      }
      requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
    run.onfinish = finish;
    run.oncancel = () => { if (row) finish(); };
  }

  /* ---- 一覧のカードが膨らんで紙になり、閉じると縮んでカードへ戻る ----

     ノートの書く紙。行の丸薬（上）と違って、動くのは**紙そのもの**
     です：紙をカードの箱へ重ねたところ（寄せて縮めた transform）から、開いた場所へ
     広げる。動かすのは transform と opacity だけ（clip-path を広げると遅い端末でコマが落ちる。
     docs/redesign.md 7節の 1）。縮んだ字が
     つぶれて見えないよう、紙の中身は広がりきる手前から現れ、カードの字は写しが
     上へ滑りながら薄れます。

     帰りは紙をカードの箱へ戻します。行き先は**毎フレーム探し直す**
     （grow.back() が id から引く。直したノートは一覧の先頭へ移るので）——
     morphBack と同じ考え方。下へ払っていたら、その場所から戻ります。

     電話の幅だけ（広い画面は真ん中の一枚で、transform の形が違う）。動きを
     減らす設定なら使いません。 */
  const phone = () => window.matchMedia("(max-width: 639px)").matches;

  /** いまの transform を外した、開いたときの紙の箱。 */
  function restBox(el) {
    const r = el.getBoundingClientRect();
    const t = getComputedStyle(el).transform;
    const m = t && t !== "none" ? new DOMMatrixReadOnly(t) : null;
    const dy = m ? m.m42 : 0;
    const dx = m ? m.m41 : 0;   // 左端から払っていた紙（V19）
    return { left: r.left - dx, right: r.right - dx, top: r.top - dy, bottom: r.bottom - dy };
  }
  const REST = "translate(0, 0px)";
  /* カードの箱へ重ねる transform（紙の真ん中を軸に、寄せて縮める）。 */
  function cardShift(s, b) {
    const W = s.right - s.left, H = s.bottom - s.top;
    const dx = b.left + b.width / 2 - (s.left + W / 2), dy = b.top + b.height / 2 - (s.top + H / 2);
    return `${REST} translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${(b.width / W).toFixed(4)}, ${(b.height / H).toFixed(4)})`;
  }
  const seenBox = (r) => r.width && r.height && r.bottom > 0 && r.top < window.innerHeight
    && r.right > 0 && r.left < window.innerWidth;

  /* 写しに、元の見た目を焼きつける項目（grow.bake の紙だけ。やることの行・daily の候の絵）。やることの行は時刻・線・札の置き場・字の太さ・色・縁を
     `.tl-list >`・`#screen-todo` の規則と祖先の変数から得ていて、紙の層へ出した写しでは外れる——時刻が流れに入って札が
     右へ寄り、丸は赤く、閉じ終わる一コマで本物へ跳ぶ。全部を写すと重いので、
     外へ出すと食い違う項目だけ（行のふつう・いま・済みで洗い出した）。 */
  const BAKE = ["position", "left", "top", "right", "bottom", "display", "grid-template-columns", "grid-template-rows",
    "width", "height", "min-width", "min-height", "font-size", "line-height", "background-repeat", "font-weight", "letter-spacing",
    "padding-top", "padding-right", "padding-bottom", "padding-left", "margin-top", "margin-right", "margin-bottom", "margin-left",
    "border-top-left-radius", "border-top-right-radius", "border-bottom-left-radius", "border-bottom-right-radius",
    "overflow-x", "overflow-y", "z-index", "background-color", "background-image", "background-size", "background-position",
    "translate", "box-shadow",
    "border-top-color", "border-right-color", "border-bottom-color", "border-left-color", "color",
    "outline-color", "outline-offset", "outline-style", "outline-width", "list-style-type", "filter", "opacity",
    "align-items", "text-decoration-line"];
  function bake(src, dst) {
    const cs = getComputedStyle(src);
    for (const p of BAKE) dst.style.setProperty(p, cs.getPropertyValue(p));
    for (let i = 0; i < src.children.length && i < dst.children.length; i++) bake(src.children[i], dst.children[i]);
  }

  /** カードの写し（字が薄れて／現れて入れ替わるためのもの）。hide … 写しで隠すもの
      （やることの行の丸薬。丸薬は自分で頭へ飛ぶので、写しに残すと二つに見える）。baked … 元の見た目を焼きつける（BAKE）。 */
  function cardGhost(card, r, z, hide, baked) {
    const g = card.cloneNode(true);
    if (baked) bake(card, g);
    g.setAttribute("aria-hidden", "true");
    g.inert = true;
    g.classList.add("sheet-morph");
    if (hide) g.querySelectorAll(hide).forEach((n) => { n.style.visibility = "hidden"; });
    Object.assign(g.style, {
      position: "fixed", margin: "0", boxSizing: "border-box", pointerEvents: "none",
      left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
      zIndex: String(z), visibility: "visible",
    });
    sheetRoot().append(g);
    return g;
  }
  const kids = (el) => [...el.children];
  /** 押した先を覚えておき、指を離した所が別の物なら、ふつうの click を止めて覚えた物を押す（払ったら何もしない）。 */
  function keepAim(aim, e) {
    const block = (c) => { c.preventDefault(); c.stopPropagation(); };
    /* 指が送りに取られた（pointercancel）ら構えを解く。解かないと次に離した指まで残り、あとで同じ所を押すと
       閉じた紙のボタンが押され、その押しは食べられる。 */
    const off = () => { window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", off, true); };
    const up = (u) => {
      off();
      if (!aim.isConnected || Math.hypot(u.clientX - e.clientX, u.clientY - e.clientY) > 10) return;
      const now = document.elementFromPoint(u.clientX, u.clientY);
      if (now && aim.contains(now)) return;
      if (aim.matches("input, textarea, select, [contenteditable]")) aim.focus(); else aim.click();
      document.addEventListener("click", block, { capture: true, once: true });
      setTimeout(() => document.removeEventListener("click", block, { capture: true }), KN.motion.ms("--m-state"));
    };
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", off, true);
  }

  /** 行き。育てたら true。 */
  function growCard(grow, el, z) {
    const card = grow && grow.from;
    if (!card || !card.isConnected || still() || !phone()) return false;
    const a = card.getBoundingClientRect();
    if (!seenBox(a)) return false;
    el.style.transition = "none";
    el.classList.add("is-open");
    const s = restBox(el);
    const timing = { duration: KN.motion.ms("--m-sheet-grow"), easing: KN.motion.ease("--push-e") };
    const frames = (box) => [{ transform: cardShift(box, a), opacity: 0 }, { opacity: 1, offset: .3 }, { transform: REST, opacity: 1 }];
    const run = el.animate(frames(s), timing);
    /* 呼んだ側は、開いた直後に中身を足す（紙の背が変わる）。次の一拍に、組み上がりの箱（transform を見ない）から出どころを
       置き直す。頭の丸薬の行き先（morphPill）も、この箱から出す。 */
    el._rest = s;
    el._refit = () => {
      const l = el.offsetLeft, t = el.offsetTop;
      el._rest = { left: l, top: t, right: l + el.offsetWidth, bottom: t + el.offsetHeight };
      if (run.playState === "running") run.effect.setKeyframes(frames(el._rest));
    };
    kids(el).forEach((k) => k.animate([{ opacity: 0 }, { opacity: 0, offset: .3 }, { opacity: 1 }], timing));
    /* 育つ途中で指が触れたら、開ききった姿にして指に渡す（下へ払えば、その場所から帰る）。押したのが小さく見えていた
       ボタンなら、そのボタンを押したことにする（開ききると指の下から逃げる。docs/redesign.md 8節の R2）。 */
    el.addEventListener("pointerdown", (e) => {
      if (run.playState !== "running") return;
      const aim = e.target.closest && e.target.closest("button, a, input:not(.feel-switch), textarea, select, [role=button], [contenteditable]");
      run.finish();
      if (aim && el.contains(aim)) keepAim(aim, e);
    }, { once: true });
    const g = cardGhost(card, a, z + 1, grow.hide, grow.bake);
    /* 写しは窓の角と同じ速さで滑る（薄れるのは前半で）。先に紙の頭まで着くと、紙が行より上に
       開くとき（やること）、写しが窓の外へ出て上の行に重なる。 */
    g.animate([
      { opacity: 1, transform: "none" },
      { opacity: 0, offset: .45 },
      { opacity: 0, transform: `translate(${s.left - a.left}px, ${s.top - a.top}px)` },
    ], timing);
    card.style.visibility = "hidden";
    let over = false;
    const done = () => {
      if (over) return;
      over = true;
      g.remove();
      card.style.visibility = "";
      /* 膨らみきる前に閉じたときは、閉じる側が transition を握っている。 */
      if (el.classList.contains("is-open")) el.style.transition = "";
    };
    run.onfinish = done;
    run.oncancel = done;
    /* カードが隠れたまま残ると、ノートが消えたように見える。終わりの知らせが
       来なくても必ず戻す。 */
    setTimeout(done, timing.duration + 200);
    return true;
  }

  /** 帰り。紙を片づけてよくなるまでの ms（帰らないなら 0）。from は閉じる前の
      transform（下へ払っていたら、その場所）。 */
  function shrinkCard(grow, el, z, from) {
    const find = grow && grow.back;
    let card = find && find();
    const a = card && card.getBoundingClientRect();
    if (!card || !seenBox(a)) {
      /* 戻るカードが無い・画面の外：紙がふつうに帰るのと同じ形で。 */
      const to = getComputedStyle(el);
      const run = el.animate([
        { transform: from.transform, opacity: from.opacity },
        { transform: to.transform, opacity: to.opacity },
      ], { duration: KN.motion.ms("--m-sheet-close"), easing: KN.motion.ease("--ease-in"), fill: "forwards" });
      return run.effect.getComputedTiming().endTime;
    }
    /* ＋から育った紙も、帰りはカードへ（畳んだ姿＝透明には戻らない）。 */
    el.classList.remove("is-from-origin");
    const s = restBox(el);
    /* 打っていたなら、帰るあいだ紙を今の箱に留める（キーボードが下りると下の端が伸び、
       紙ごと跳んで窓が行からずれる。aimHome と同じ）。 */
    if (document.documentElement.classList.contains("kb-open")) {
      Object.assign(el.style, { top: `${s.top.toFixed(1)}px`, bottom: "auto",
        height: `${(s.bottom - s.top).toFixed(1)}px`, maxHeight: "none" });
    }
    let b = a;
    const frames = (r) => [{ transform: from.transform, opacity: 1 }, { opacity: 1, offset: .6 }, { transform: cardShift(s, r), opacity: 0 }];
    const timing = { duration: KN.motion.ms("--m-settle"), easing: KN.motion.ease("--ease-settle"), fill: "forwards" };
    const run = el.animate(frames(b), timing);
    kids(el).forEach((k) => k.animate([{ opacity: 1 }, { opacity: 0, offset: .16 }, { opacity: 0 }], timing));   // 縮む前に消える（字をつぶして見せない）
    const g = cardGhost(card, b, z + 1, grow.hide, grow.bake);
    const fade = g.animate([{ opacity: 0 }, { opacity: 0, offset: .4 }, { opacity: 1 }], timing);
    card.style.visibility = "hidden";

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      el.style.visibility = "hidden";
      if (card) card.style.visibility = "";
      g.remove();
    };
    const follow = () => {
      if (done) return;
      const now = find();
      if (!now) {
        /* 見失ったら、その場で薄れて消えます。 */
        if (card) card.style.visibility = "";
        card = null;
        fade.cancel();
        g.remove();
        el.animate([{ opacity: 1 }, { opacity: 0 }],
          { duration: KN.motion.ms("--m-state"), easing: KN.motion.ease("--ease-in"), fill: "forwards" })
          .onfinish = () => { run.cancel(); finish(); };
        return;
      }
      if (now !== card) {
        if (card) card.style.visibility = "";
        card = now;
        card.style.visibility = "hidden";
      }
      const r = card.getBoundingClientRect();
      if (Math.abs(r.left - b.left) + Math.abs(r.top - b.top)
          + Math.abs(r.width - b.width) + Math.abs(r.height - b.height) > 0.5) {
        b = r;
        run.effect.setKeyframes(frames(b));
        Object.assign(g.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
      }
      requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
    run.onfinish = finish;
    /* 見失って薄れるぶん（--m-state）まで待つ。知らせが来なくても、カードは必ず戻す。 */
    const ms = timing.duration + KN.motion.ms("--m-state");
    setTimeout(finish, ms + 40);
    return ms;
  }

  /* ---------------- bottom sheet ---------------- */

  /**
   * Open a modal sheet.
   * @param {object} opts
   * @param {string} opts.title
   * @param {Node|DocumentFragment} opts.content
   * @param {Node} [opts.footer]
   * @param {Function} [opts.onClose]
   * @returns {{close: Function, el: HTMLElement}}
   */
  /**
   * 下から出てくる紙。
   *
   * `guard: true` を渡した紙だけ、閉じようとしたときに見張ります。書きかけの
   * まま × を押したり下へ払ったりしたら、黙って捨てずに一度だけ聞きます。
   *
   * 既定で入れていないのは、**書いたそばから保存する紙**があるからです
   * （商品のメモは、欄から離れた時点でもう入っています）。そういう紙で
   * 聞くのは、済んだことをもう一度聞くだけになります。
   */
  /* hero … 紙の頭に敷く一枚。渡すと、題の行のかわりにこれが乗り、閉じる
     丸だけがその上に浮きます。時間割の行の絵を、そのまま大きくして続きを
     見せるためのものです（参考にした画面と同じ作り）。 */
  /* menu … 頭に置く「⋯」の中身。[{ id, label(), sub, icon, danger, onPick }]
     たまに、一度だけ使うもの（★を付ける・削除）の置き場です。決めごとの
     列に混ぜると、毎回そこを通ることになります。 */
  /* ---- 書きかけのまま閉じようとしたとき ----

     ×、下へ払う、外を押す、左端から引く——どれも「やめる」
     の合図だが、**書いたものを捨てる合図ではない**。開いたときの中身を
     覚えておき、変わっていれば**そのまま保存する**（聞かない）。
     聞くのは、**押しても保存が通らなかったとき**だけ（体重が空、のような
     検算で止まる紙）——「保存しない」を選ぶ道が無いと、直せない欄を抱えたまま出られなくなる。

     紙でも、設定の中の押しのける一枚でも同じものを借りる（二か所に書くと「下へ払うと消えるが、
     左端から引くと残る」が起きる）。

     見張る範囲は**入れものぜんぶ**。`.sheet-body` の中だけを数えると、
     やることの題の欄（hero にいる）を打ち替えただけだと
     「何も変わっていない」と判定され、黙って捨てられる。数えないのは帯（footer）の中だけ。 */
  /* watch … 欄に持たない値（小窓で決める日付・時刻・くりかえし）を字にして返す。見張りに足す（足さないと、
     用事の紙で日付だけ変えて閉じたとき黙って捨てる）。書きかけの控え（keepDraft）には draft.more で渡す。 */
  /** edit … いまある記録を直す紙。変えるまで足もとの「保存」は色の無い「閉じる」（× と同じ）。変えた拍に「保存」へ
      戻る——閉じる口が親指の所に来て、何も変えていないのに「直しました」と言わない（docs/usability.md）。 */
  function restFoot(el, footer, tryClose, close) {
    const b = footer && (footer.matches(".btn-primary") ? footer : footer.querySelector(".btn-primary"));
    if (!b) return;
    const word = b.textContent.trim(), lone = !footer.querySelector(".js-cancel");
    let rest = null;
    const paint = () => {
      if (!el.isConnected && rest !== null) { EV.forEach((t) => document.removeEventListener(t, later, true)); return; }
      const now = tryClose.rest(true);
      if (now === rest) return;
      rest = now;
      b.classList.toggle("is-rest", rest);
      if (lone) b.textContent = rest ? "閉じる" : word;
    };
    /* 小窓（紙の外）で決める値もあるので、画面ぜんぶの押し・打ちのあとに見る。 */
    const later = () => { setTimeout(paint, 0); setTimeout(paint, 90); };
    const EV = ["input", "change", "click", "keyup"];
    EV.forEach((t) => document.addEventListener(t, later, true));
    setTimeout(paint, 70);   // 見張りが落ち着いてから（makeGuard の settle）
    el.addEventListener("click", (e) => {
      if (!b.contains(e.target) || b.disabled || !tryClose.rest()) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      close();
    }, true);
    paint();
  }

  function makeGuard({ el, footer, guard, watch, close, isClosed }) {
    const inFoot = (n) => !!(footer && footer.contains && footer.contains(n));
    const fields = () => [...el.querySelectorAll("input:not(.feel-switch), textarea, select")]
      .filter((f) => !f.readOnly && !f.disabled && f.type !== "file" && !inFoot(f));
    /* 空のままの `data-blank-ok` の欄（足したばかりの手順など）は数えない。空の手順は保存で落ちるので、
       足して何も書かずに閉じただけで「直しました」と保存が走る。 */
    const snapshot = () =>
      fields().filter((f) => !(f.hasAttribute("data-blank-ok") && !String(f.value).trim()))
        .map((f) => (f.type === "checkbox" || f.type === "radio" ? String(f.checked) : String(f.value))).join("\u241F")
      + "\u241E"
      + [...el.querySelectorAll("[aria-pressed]")].filter((b) => !inFoot(b))
        .map((b) => b.getAttribute("aria-pressed")).join(",")
      + (watch ? "\u241D" + watch() : "");
    /* 「押せば済む」ボタン。帯そのものがボタンのこともあれば（やること）、
       中に並んでいることもあります（体重、お酒）。押せない状態のものは
       数えません——押しても何も起きないので、聞く意味がありません。 */
    const primary = () => {
      if (!footer || guard !== true) return null;
      const ok = (b) => b && !b.disabled;
      if (footer.matches && footer.matches(".js-save, .btn-primary") && ok(footer)) return footer;
      const inside = footer.querySelector
        ? footer.querySelector(".js-save, .btn-primary") : null;
      return ok(inside) ? inside : null;
    };
    let baseline = snapshot();
    /* 開いた直後に自分で埋める紙があります（前回と同じ条件、いまの時刻…）。
       それを「その人が書いた」と数えないよう、一拍おいて取り直す——60ms か、最初の指・キー（捕まえる段。
       押しが効く前）の早いほうで一度だけ。混むと時計は遅れ、指が先に通る：取り直す前の中身と比べると、何も
       変えずに閉じても「保存できませんでした」が出る（お酒の紙。よく飲むものの札は紙を作ったあとに描く）。
       遅れた取り直しが先の一押しを呑めば、閉じると黙って捨てうる。 */
    let settled = false;
    /* 取り直す前に欄や札が動いていたら、紙が自分で埋めたのか人が変えたのか判らない。「閉じる」（restFoot）には数えない
       ——判らないときは、いつも保存する側へ。 */
    const born = baseline;
    let early = false, unsure = false;
    ["input", "change", "click"].forEach((t) => el.addEventListener(t, () => { if (!settled) early = true; }, true));
    const settle = () => {
      if (settled) return;
      settled = true;
      unsure = early && snapshot() !== born;
      clearTimeout(settleT);
      window.removeEventListener("pointerdown", settle, true);
      window.removeEventListener("keydown", settle, true);
      if (!isClosed()) baseline = snapshot();
    };
    const settleT = setTimeout(settle, 60);
    window.addEventListener("pointerdown", settle, true);
    window.addEventListener("keydown", settle, true);

    /* 保存がまだ押せない（題の無い用事）のに字は書いてあるとき。黙って捨てず、下の問いへ。 */
    const OFF = ".js-save:disabled, .btn-primary:disabled";
    const stuck = () => guard === true && !!footer && ((footer.matches && footer.matches(OFF)) || (footer.querySelector && footer.querySelector(OFF)))
      && fields().some((f) => !isTick(f) && f.type !== "hidden" && f.tagName !== "SELECT" && f.value.trim() && f.value !== f.defaultValue);

    /* 同じ見張りを、隠れる瞬間の書きかけの控え（下の keepDraft）も借ります。 */
    tryClose.changed = () => !isClosed() && snapshot() !== baseline;
    tryClose.rest = (look) => (settled || look) && !unsure && !tryClose.changed();   // look … 見た目だけ（落ち着く前から「閉じる」で開く）
    tryClose.fields = fields;
    tryClose.settle = settle;   // 書きかけを埋め直す前に（reopen）
    return tryClose;

    function tryClose() {
      if (isClosed()) return;
      const btn = guard === false ? null : primary();
      if (snapshot() === baseline || (!btn && !stuck())) { close(); return; }
      /* 保存のボタンを、そのまま押します。うまくいった紙は自分で閉じるので
         （どの保存も最後に handle.close() を呼びます）、**閉じたかどうか**が
         そのまま「保存できたか」の返事になります。

         保存が非同期な紙のために、返事は一拍おいて聞きます。 */
      const before = new Set(toasts);
      if (btn) btn.click();
      setTimeout(() => {
        if (isClosed() || el.dataset.asking) return;   // 保存が問い（同じ人ですか）を出しているあいだは、重ねて訊かない
        const why = [...toasts].find((t) => !before.has(t) && !t.acts);   // 「お店を選んでください」などは、この問いの裏に隠れて読めなかった
        if (why) why.drop();
        /* 「捨てる」ほうを ok に：confirm は流された（外を押した・Escape）ときに false を返し、紙は開いたまま＝安全側。 */
        confirm({
          title: why ? why.text : "保存できませんでした",
          message: "入力した内容が残っています。",
          okLabel: "破棄",
          cancelLabel: "編集を続ける",
          danger: true,
        }).then((drop) => { if (drop) close(); });
      }, 80);
    }
  }

  /* ---- 書きかけを守る（docs/sheet-scroll.md の「iOS に閉じられても」） ----

     iOS は裏に回ったアプリをよく閉じます。閉じると紙ごと消え、書きかけの用事・品物・食事・体重が無い。
     隠れる瞬間に、`draft: { kind, id }` を持つ紙が上の見張りで「変わっている」なら、紙の種類・相手・欄の値を
     一つ控えます。15分以内に開き直したら（席が戻ったときだけ。app.js の boot）、同じ紙を開いて欄を埋め直す。
     **保存はしません**——決めるのは本人。埋め直したあとは書きかけなので、閉じれば今までどおり保存されます。
     戻すのは欄の値だけ（押して選ぶ丸・閉じこめた変数は開いたときのまま）。
     見えるところへ戻ってきたら（閉じられなかった）、控えは捨てます。**記録の外**（`kaimono-note-resume` と同じ置き方）。 */
  const DRAFT_KEY = "kaimono-note-draft";
  const DRAFT_MS = 15 * 60 * 1000;
  const reopeners = {};
  /** 紙ごとの「開き直し方」。id は控えた draft.id。 */
  function reopen(kind, fn) { reopeners[kind] = fn; }

  /* 欄の名札：組み直しても同じ欄を指すように、種類・js- の印・見本の字と、同じ名札の何番目か。
     増えたり消えたりする欄（やることの手順）は data-draft に自分の id を持ち、それで照らす——何番目かで照らすと、
     一つ消して打ち替えた字が消した欄へ入り、閉じるとその題が書き換わる。 */
  function fieldKeys(list) {
    const seen = {};
    return list.map((f) => {
      if (f.dataset.draft) return "id:" + f.dataset.draft;
      const sig = [f.tagName, f.type, [...f.classList].filter((c) => c.startsWith("js-")).join("."),
        f.getAttribute("placeholder") || ""].join(":");
      seen[sig] = (seen[sig] || 0) + 1;
      return sig + "#" + seen[sig];
    });
  }
  const isTick = (f) => f.type === "checkbox" || f.type === "radio";

  function keepDraft(seat) {
    try {
      /* 上に知らせや暦が重なっていても、その下の紙を見ます。 */
      const top = openSheets.slice().reverse().find((h) => h.draft);
      const g = top && top.tryClose;
      if (!g || !g.changed() || !reopeners[top.draft.kind]) { localStorage.removeItem(DRAFT_KEY); return; }
      const list = g.fields();
      const keys = fieldKeys(list);
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        at: Date.now(), seat, kind: top.draft.kind, id: (typeof top.draft.id === "function" ? top.draft.id() : top.draft.id) || null,
        more: top.draft.more && top.draft.more(),   // 欄に無い値（札や小窓で決めたこと）。戻すのは draft.put
        vals: list.map((f, i) => [keys[i], isTick(f) ? f.checked : String(f.value)]),
      }));
    } catch (_) { /* 置けなくても、隠れることは妨げない */ }
  }

  function dropDraft() {
    try { localStorage.removeItem(DRAFT_KEY); } catch (_) { /* 読めなければ黙って */ }
  }

  /** 控えを一度だけ読み（読んだら消す）、席が同じで15分以内なら紙を開いて埋め直す。開いたら true。 */
  function takeDraft(seat) {
    let d = null;
    try {
      d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      localStorage.removeItem(DRAFT_KEY);
    } catch (_) { return false; }
    if (!d || typeof d !== "object" || !seat || d.seat !== seat || !Array.isArray(d.vals)) return false;
    const age = Date.now() - d.at;
    if (!(age >= 0 && age < DRAFT_MS)) return false;
    if (!Object.prototype.hasOwnProperty.call(reopeners, d.kind)) return false;
    const before = openSheets.length;
    try { reopeners[d.kind](d.id); } catch (_) { return false; }
    const h = openSheets.length > before ? openSheets[openSheets.length - 1] : null;
    if (!h || !h.draft || h.draft.kind !== d.kind) return false;
    /* 開いた紙は、一拍あとに「開いたときの中身」を取り直します（makeGuard の settle）。埋めるのはそのあと
       ——埋めた字を「開いたときの中身」と数えると、閉じたときに保存されない。時計の順に頼らず先に済ませる。 */
    setTimeout(() => {
      if (!h.el.isConnected) return;
      if (h.tryClose.settle) h.tryClose.settle();
      if (d.more && h.draft.put) h.draft.put(d.more);
      d.vals.forEach((kv) => {
        if (!Array.isArray(kv)) return;
        const list = h.tryClose.fields();
        const f = list[fieldKeys(list).indexOf(kv[0])];
        if (!f) return;
        if (isTick(f)) {
          if (f.checked === !!kv[1]) return;
          f.checked = !!kv[1];
        } else {
          if (typeof kv[1] !== "string" || f.value === kv[1]) return;
          f.value = kv[1];
        }
        /* 打ったときと同じ道で、絵・保存のボタン・欄の高さが追う。 */
        f.dispatchEvent(new Event("input", { bubbles: true }));
        f.dispatchEvent(new Event("change", { bubbles: true }));
      });
    }, 120);
    return true;
  }

  /* ---- 設定の中では、紙ではなく一枚を押しのける ----

     `KN.ui.pageHost` が名乗り出ていて、いまがその画面なら、下から出る紙の
     かわりに**全画面の一枚**として開きます。呼ぶ側は同じ handle を受け取る
     ので、`h.close()` も `h.tryClose()` もそのまま効きます——十数か所の
     `KN.ui.sheet(...)` を一つも書き換えずに、設定の中だけが押しのけに
     なる、ということです。

     移さないものが三つ：
       - `as: "dialog"`（confirm・prompt・ほかの操作）。**あれは決めるための
         もので、行き先ではありません。**iOS でも設定の中に警告は警告として
         出ます。
       - 頭を敷いた紙（hero）と「⋯」を持つ紙（menu）。あの二つは紙の形に
         寄りかかった作りなので、移すと絵が壊れます。 */
  let pageHost = null;

  /* 閉じたら、開く前にカーソルが居たもの（押したもの）へ戻す（design-review 10節の P4。キーボードで巡る人が
     頭からやり直さない）。打つ欄へ戻すのはマウスの端末だけ（指の端末でキーボードを上げない）。閉じて組み直すと押したものが入れ替わるので、
     同じ印（data-…id）の入れ物の中で、同じ名前の口（無ければ同じ種類の口）を探し直す。 */
  function keepOpener() {
    const e = document.activeElement;
    if (!e || e === document.body || !(finePointer() || !typingField(e))) return null;
    return snap(e);
  }
  const finePointer = () => !!(window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches);
  const typingField = (e) => !!e && (e.isContentEditable || /^(TEXTAREA|SELECT)$/.test(e.tagName)
    || (e.tagName === "INPUT" && !/^(checkbox|radio|button|submit|reset|file|range|color)$/.test(e.type)));
  function snap(e) {
    let key = null;
    for (let a = e; a && a !== document.body && !key; a = a.parentElement) {
      for (const at of a.attributes) if (/^data-[\w-]*id$/.test(at.name) && at.value) { key = { name: at.name, value: at.value, self: a === e }; break; }
    }
    const h = { el: e, key, tag: e.tagName, cls: e.classList[0] || "", label: e.getAttribute("aria-label") || "" };
    /* 印の無い口は、同じ入れ物の同じ種類の口の中での順番で探し直す。 */
    h.scope = e.closest(HELD_IN);
    h.sel = e.tagName.toLowerCase() + (h.cls && window.CSS && CSS.escape ? "." + CSS.escape(h.cls) : "");
    h.at = peers(h).indexOf(e);
    return h;
  }
  const shownEl = (x) => !!x && x.isConnected && x.getClientRects().length > 0 && !x.closest("[inert], [hidden]");
  /** 覚えたもの（snap）を、組み直したあとの画面で探し直す。 */
  function findAgain(o) {
    if (shownEl(o.el)) return o.el;
    if (!o.key || !window.CSS || !CSS.escape) return (o.at >= 0 && peers(o)[o.at]) || null;
    const host = [...document.querySelectorAll(`[${o.key.name}="${CSS.escape(o.key.value)}"]`)].find(shownEl);
    if (!host) return null;
    if (o.key.self) return host;
    const same = [...host.getElementsByTagName(o.tag)].filter((x) => shownEl(x) && (!o.cls || x.classList.contains(o.cls)));
    return same.find((x) => (x.getAttribute("aria-label") || "") === o.label) || same[0] || null;
  }
  function giveBack(o, from) {
    if (!o) return;
    const free = () => { const now = document.activeElement; return !now || now === document.body || from.contains(now); };
    requestAnimationFrame(() => {
      if (!free()) return;   // ほかへ移った（次の紙・打つ欄）
      focusLanded(() => findAgain(o), free);
    });
  }
  /* 飛んでいるあいだ（行きも帰りも、行と紙の頭は visibility: hidden）は、カーソルを受け取れない。着いてからもう一度。 */
  function focusLanded(find, still) {
    const go = () => { const el = find(); if (el) el.focus({ preventScroll: true }); return !el || document.activeElement === el; };
    if (!go()) setTimeout(() => { if (still()) go(); }, KN.motion.ms("--m-settle") + 40);
  }

  /* 押したものが組み直しで入れ替わっても、カーソルはその場に（B3。Tab・↑↓・読み上げで巡る人が頭からやり直さない）。
     押した拍にカーソルの居たもの（打つ欄は除く）と、同じ種類の口の中での順番を覚える。押した次のコマと、記録が
     書かれた次のコマに、カーソルが宙に浮いていたら戻す。行が動いた・消えたら、その場所へ来た隣へ——済ませた用事は
     いちばん下へ行くので、付いて行くと続きの行から離れる。紙ごと閉じたときは giveBack に任せる。 */
  let held = null;
  const HELD_IN = ".sheet, .note-pop, .set-layer, .screen, .notes-tree, #head, #tabbar";
  const peers = (h) => (h.scope && h.scope.isConnected ? [...h.scope.querySelectorAll(h.sel)].filter(shownEl) : []);
  function hold(e) {
    held = null;
    if (!e || e === document.body || !e.closest || typingField(e) || !window.CSS || !CSS.escape) return;
    held = snap(e);
  }
  function rehold(follow) {
    const h = held, now = document.activeElement;
    if (!h || (h.el.isConnected && !h.el.closest("[inert]"))) return;   // まだ居る（定まる札は inert で残る。screen-todo の landTo）
    held = null;
    if ((now && now !== document.body) || !h.scope || !h.scope.isConnected) return;   // ほかへ移った・紙ごと閉じた
    const list = peers(h), same = h.key ? findAgain(h) : null;
    const el = same && (follow === true || list.indexOf(same) === h.at) ? same : (h.at >= 0 && list[Math.min(h.at, list.length - 1)]) || same;
    if (!el) return;
    el.focus({ preventScroll: true });
    hold(el);
  }
  /** 済ませた行（gone）をまとめて片づける組み直しのあいだも、カーソルを落とさない（app.js の settleTicks）。
      済ませた行に居たなら次のまだの行へ、ほかの行に居たならその行のまま。 */
  function keepCursor(gone, paint) {
    const a = document.activeElement, away = (x) => gone.some((r) => r.contains(x));
    hold(a);
    if (held && away(a)) {
      const list = peers(held), at = held.at, rest = list.filter((x) => !away(x));
      hold(rest.find((x) => list.indexOf(x) > at) || rest[rest.length - 1] || a);
    }
    leaving = gone;
    paint();
    leaving = null;
    /* 次の行が前の物のまま残っていれば（js/keep.js）、そこへ。入れ替わっていれば探し直す。 */
    if (held && shownEl(held.el) && document.activeElement === document.body) held.el.focus({ preventScroll: true });
    else rehold(true);
  }
  document.addEventListener("click", () => { hold(document.activeElement); if (held) requestAnimationFrame(rehold); }, true);
  document.addEventListener("focusin", (e) => { if (held && e.target !== held.el) held = null; });
  if (KN.store && KN.store.subscribe) KN.store.subscribe(() => { if (held) requestAnimationFrame(rehold); });

  /* 記録の紙の頭（recHero）は、押した所の絵から飛ぶ（RM）。絵が無い・＋からなら、その場で弾む（.is-pop）。 */
  function recMorph(hero) {
    const to = hero.querySelector(".hero-node");
    const b = pressed && Date.now() - pressed.t < 800 && !pressed.fab ? pressed.el : null;
    const from = b && b.isConnected && !b.closest(".sheet") && phone() ? [...b.querySelectorAll(".ui-ico")].find(shownEl) : null;
    if (from && to) return { from, to };
    hero.classList.add("is-pop");
    return null;
  }

  /** 打っているあいだ（.kb-open）、足もとの主の釦が鍵盤の下に隠れている紙は、頭の右に同じ釦を出す——鍵盤を閉じる一手を省く。
      見えているあいだと「閉じる」（変えていない直す紙。× がある）、値段の鍵盤（決める釦が盤の上に一つある）、まだ押せないうちは出さない。字は足もとの写し。 */
  function topOk(el, foot) {
    const main = foot.querySelector(".btn-primary");
    if (!main || typeof IntersectionObserver !== "function") return;
    const up = node(html`<button type="button" class="sheet-ok" hidden></button>`), box = el.querySelector(".sheet-body");
    let seen = true;
    const say = () => {
      const w = main.textContent.trim(), busy = el.classList.contains("is-flow");   // 伸び縮みの途中（flow）の背では決めない
      /* はみ出すのが帯のぶんだけなら、鍵盤のすぐ上に貼って全部見せる（隠すと白い空きが残る。消すと「続けて」が押せなくなる）。 */
      const near = box.scrollHeight - box.clientHeight <= foot.offsetHeight + 16, out = !seen && !busy && !near;
      if (busy) setTimeout(say, KN.motion.ms("--m-grow"));
      else foot.classList.toggle("is-dock", near);
      if (up.textContent !== w) up.textContent = w;
      up.hidden = !out || main.disabled || !w || w === "閉じる" || !!(KN.keypad && KN.keypad.isOpen());
      foot.classList.toggle("is-up", out);   // 隠れきらない帯の頭を、鍵盤の上にのぞかせない
    };
    el.addEventListener("focusin", () => setTimeout(say, 120));   // 盤から字の欄へ移ったとき（盤は一拍おいて閉じる）
    up.addEventListener("click", () => main.click());
    el.querySelector(".sheet-title").after(up);
    new IntersectionObserver((es) => { seen = es[es.length - 1].intersectionRatio > .6; say(); }, { root: box, threshold: [0, .6, 1] }).observe(main);
    /* 鍵盤は焦点の 0.3秒あとに出る。焦点の拍の（まだ鍵盤の無い）背だけで決めると「全部見せられる」となり、貼った帯が打つ欄の上に残った。 */
    let due = 0;
    if (window.ResizeObserver) new ResizeObserver(() => { clearTimeout(due); due = setTimeout(say, 60); }).observe(box);
    new MutationObserver(say).observe(main, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
  }

  /* 回した拍に iOS の WebKit は打っている欄の焦点を外す——鍵盤が閉じ、伸びた紙は送りが頭へ跳ぶ。欄とカーソルを戻し、
     欄の高さを測り直し、縦へ戻ったら縦で見ていた所へ（書いている行は必ず見せる）。ノートの紙は自分で持つ（screen-notes.js の turnAt）。返すのは片づけ。 */
  const TYPED = "textarea, input:not([type]), input[type=text], input[type=search], input[type=number], input[type=tel]";
  function keepOverTurn(el) {
    const body = el.querySelector(".sheet-body");
    const mq = window.matchMedia && window.matchMedia("(orientation: landscape)");
    if (!body || !mq || el.classList.contains("is-note")) return () => {};
    let turnAt = -1e9, side = mq.matches, tall = 0, away = null;
    const lately = (t, ms) => performance.now() - t < ms;
    const back = () => {
      if (!away || !away.turn || !el.isConnected || !el.classList.contains("is-open")) return;
      const a = away, on = document.activeElement;
      if (on && on !== a.field && on.matches("input, textarea, [contenteditable]")) { away = null; return; }
      try { a.field.focus({ preventScroll: true }); } catch (_) { a.field.focus(); }
      if (document.activeElement !== a.field) return;   // まだ隠れている（縦にの案内）。次に回ったときに
      try { a.field.setSelectionRange(a.s, a.e); } catch (_) { /* 数の欄は持たない */ }
      away = null;
    };
    /* focusin・focusout でなく focus・blur で（docs/traps.md の「欄の見張り」）。 */
    el.addEventListener("focus", () => { away = null; }, true);
    el.addEventListener("blur", (e) => {
      if (!e.target.matches(TYPED)) return;
      away = { field: e.target, s: e.target.selectionStart, e: e.target.selectionEnd, at: performance.now(), turn: lately(turnAt, 800) };
      if (away.turn) setTimeout(back, 0);
    }, true);
    /* 回した拍の送り（scroll）は向きの知らせより先に届く——向きが替わる前の値を残す。 */
    body.addEventListener("scroll", () => { if (!side && !mq.matches && !lately(turnAt, 1000)) tall = body.scrollTop; }, { passive: true });
    const onTurn = () => {
      turnAt = performance.now();
      side = mq.matches;
      if (away && lately(away.at, 500)) away.turn = true;
      back();
      const want = tall;
      [100, 700].forEach((ms) => setTimeout(() => {
        if (!el.classList.contains("is-open") || mq.matches !== side) return;
        back();
        /* 幅が替わると折り返しが替わる。中身ぶんの高さは打った時にしか測らないので、古い高さのまま書いている行が隠れる。 */
        el.querySelectorAll("textarea.grow-field").forEach((t) => fit(t));
        if (!side) body.scrollTop = want;
        const on = document.activeElement;
        if (el.contains(on) && on.tagName === "TEXTAREA") keepCaretInView(on);
      }, ms));
    };
    mq.addEventListener("change", onTurn);
    return () => mq.removeEventListener("change", onTurn);
  }

  function sheet(opts) {
    const { title, titleMark, hero, menu, content, footer, onClose, guard } = opts || {};
    if (pageHost && opts && opts.as !== "dialog" && !hero && !menu && pageHost.wants()) {
      return pageHost.open(opts);
    }
    const opener = keepOpener();
    const backdrop = node(html`<div class="sheet-backdrop"></div>`);
    /* cls … 紙に足す class（開く前の形を決めるもの。growCard が測るので）。
       clear … 電話の幅では後ろを暗くしない（ノートの書く紙）。
       grow … { from: 押したカード, back: () => 戻るカード }（上の growCard）。 */
    const grow = opts && opts.grow;
    if (opts && opts.clear) backdrop.classList.add("is-clear");
    const el = node(html`
      <div class="sheet ${hero ? "has-hero" : ""} ${(opts && opts.cls) || ""}" role="dialog" aria-modal="true"
           aria-label="${title || ""}">
        <div class="sheet-handle"></div>
        <header class="sheet-head">
          ${/* 頭を敷いたときは、閉じる丸が**左**、⋯ が右。参考にした画面と
                同じ並びです——色の面の上では、閉じるほうが先に目に入る側に
                あったほうが、迷わずに出られます。 */""}
          <button class="icon-btn js-close" aria-label="閉じる">${icon("close")}</button>
          <h2 class="sheet-title">${titleMark ? html`<span class="sheet-mark">${titleMark}</span>` : ""}${KN.util.figured(title || "")}</h2>
          ${menu && menu.length
            ? html`<button class="icon-btn js-menu" aria-label="その他の操作" aria-haspopup="menu">${icon("more")}</button>`
            : ""}
        </header>
        <div class="sheet-body"></div>
      </div>
    `);

    /* ＋（とその上に立つ札）から開いた紙は、下に付いた紙ではなく四隅の丸いカード
       （中身ぶんの高さ）。
       背いっぱいのカード（.is-card・.is-note）と確かめの紙はそのまま。形は CSS の
       .sheet.is-fab-card（電話の幅だけ）。seedFrom が開いた箱を測る前に付ける。 */
    /* home … ＋ではない帰り先（() => 要素。やることの「これから」の＋）。そこから開いた紙も同じカードに。 */
    /* card … どこから開いてもこのカード（やることの紙）。 */
    const homeOf = opts && typeof opts.home === "function" ? opts.home : null;
    if (((pressed && pressed.fab && Date.now() - pressed.t <= 800) || homeOf || (opts && opts.card))
      && !(opts && opts.as === "dialog") && !el.matches(".is-card, .is-note")) {
      el.classList.add("is-fab-card");
    }
    if (hero) el.querySelector(".sheet-head").before(hero);
    const menuBtn = el.querySelector(".js-menu");
    if (menuBtn) {
      menuBtn.addEventListener("click", () => {
        haptic();
        /* 紙の「⋯」も、押した ⋯ のすぐ下に出る小窓（シートにしない）。 */
        popMenu(menuBtn, menu);
      });
    }
    el.querySelector(".sheet-body").append(content);
    /* ボタンは**紙の中身の最後**に置きます（キーボードが出ていない時は CSS が紙の下に貼る。点検13）。キーボードの上に貼りつけて
       いましたが、指が届く代わりに、読めるところを一段ぶん食べていました。
       書き終えて下まで来た人はそこでボタンに会いますし、途中でやめる人には
       閉じるときに聞きます（下の tryClose）。 */
    if (footer) {
      const foot = node(html`<div class="sheet-foot"></div>`);
      foot.append(footer);
      el.querySelector(".sheet-body").append(foot);
      topOk(el, foot);
    }

    /* Each sheet opened over another gets its own storey. Without this every
       sheet sits at the same z-index and the new sheet's backdrop lands
       *under* the old sheet — so the one underneath stays sharp and bright and
       you end up reading two forms at once through the frosted glass. */
    /* いちばん下の段は **CSS の `--z-sheet`** から読みます。数を二か所に
       書くと、段の名前を直した日にここだけ置いていかれます
       （--push-p / PARALLAX と同じ罠）。 */
    const depth = openSheets.length;
    const floor = zSheet();
    backdrop.style.zIndex = String(floor + depth * 2);
    el.style.zIndex = String(floor + 1 + depth * 2);

    sheetRoot().append(backdrop, el);
    if (!KN.util.fitFields) el.querySelectorAll(".is-line").forEach((t) => fit(t));
    document.body.style.overflow = "hidden";
    /* 出来事の名前を鳴らす（いまは震えも絵も持たない。手ごたえを足すならここ一か所）。 */
    KN.motion.fire("sheetOpen");

    /* 押されたところから育てます（育てないなら null で、これまでどおり
       下からせり上がります）。 */
    const seed = grow && grow.from ? null : seedFrom(el);
    // Next frame so the transition runs.
    let unmorph = null;
    /* カードから膨らむときは、紙はカードの箱へ重ねたところから開いた場所へ広がります（growCard）。 */
    const grown = grow ? growCard(grow, el, floor + 1 + depth * 2) : false;
    const morph = (opts && opts.morph) || (hero && hero.classList.contains("rec-hero") ? recMorph(hero) : null);
    const begin = () => {
      if (grown && !closed && el._refit) el._refit();
      /* 行の丸薬から伸びるのは、押した点から育つときと、行から広がるとき（やること）。 */
      if ((seed || grown) && morph && !closed) unmorph = morphPill(morph, el, floor + 3 + depth * 2);   // 絵は行の写しより上
      backdrop.classList.add("is-open");
      el.classList.add("is-open");
      if (!closed) toastsAside();
    };
    /* 行から広がる紙は、growCard がもう並べて動かし始めている。次のコマを待たず、押した拍のうちに（呼んだ側が中身を
       足し終えたあと＝microtask）——次のコマで丸薬の影武者を組むと、動き出しの一コマが落ちる。 */
    if (grown) queueMicrotask(begin); else requestAnimationFrame(begin);

    let closed = false, thrown = false;
    const offTurn = keepOverTurn(el);
    function close() {
      if (closed) return;
      closed = true;
      offTurn();
      KN.motion.faced(true);
      /* 頭の丸薬は、行の丸薬へ帰ります（行きの影武者がまだ飛んでいる
         あいだに閉じたときは帰しません——出どころの箱が決まらないので）。 */
      const flying = unmorph && unmorph.flying();
      if (unmorph) unmorph();
      if ((seed || grown) && opts && opts.morph && opts.morph.back && !flying && !still()) {
        morphBack(opts.morph, floor + 3 + depth * 2);
      }
      /* カードへ縮んで帰る紙は、CSS の帰り道を走らせません（帰り道は
         onClose のあと、一覧を組み直してから決める。下の shrinkCard）。 */
      const shrinks = grow && grow.back && !still() && phone();
      let from = null;
      if (shrinks) {
        const cs = getComputedStyle(el);
        from = { transform: cs.transform, opacity: cs.opacity };
        el.getAnimations({ subtree: true }).forEach((a) => a.cancel());
        el.style.transition = "none";
      }
      /* カードへ縮む紙（ノート）は、＋ではなくカードへ帰る。 */
      /* × を指で押すと、頭を掴んだ後始末（release の戻す滑り）が style に残っている。外さないと CSS の帰り道が効かず、
         紙がその場で消える（指の端末だけ）。下へ払って閉じるときは、その滑りのまま。 */
      if (!thrown && !shrinks && el.style.transition.startsWith("transform")) el.style.transition = "";   // 自分で消え方を決めた紙（書き終えた日記）はそのまま
      const home = seed && (seed.fab || homeOf) && !shrinks && !still() && el.classList.contains("is-from-origin")
        ? aimHome(el, seed.home, homeOf) : null;
      if (home) el.classList.add("is-homing");
      /* 閉じた紙は、もう指を受けない。行やカードへ縮んで帰るあいだ（.7秒ほど）覆いと窓が
         残るので、閉じてすぐ次の行を押すと覆いが食べてしまう。 */
      backdrop.style.pointerEvents = "none";
      el.style.pointerEvents = "none";
      backdrop.classList.remove("is-open");
      el.classList.remove("is-open");
      KN.motion.fire("sheetClose");
      /* 着いたところで＋の印が一度だけ受け止める（四角は紙がそのまま化けたものなので動かさない）。 */
      if (home) {
        setTimeout(() => home.isConnected && (home.querySelector("svg") || home).animate(
          [{ transform: "none" }, { transform: "scale(1.1)" }, { transform: "none" }],
          { duration: KN.motion.ms("--m-number"), easing: KN.motion.ease("--ease-out"), composite: "add" },
        ), KN.motion.ms("--m-sheet-home"));
      }
      // The pad belongs to a field in this sheet; it has no business outliving it.
      KN.keypad && KN.keypad.close();
      /* Nor does the caret. A field removed while still focused is never
         blurred on WebKit, so the app goes on believing a keyboard is up —
         which is what left the tab bar hidden after a sheet was closed.
         Say goodbye while the field is still there to hear it. */
      if (el.contains(document.activeElement)) document.activeElement.blur();
      if (KN.app.hushTopTap) KN.app.hushTopTap();
      KN.app.remeasure && KN.app.remeasure();
      const idx = openSheets.indexOf(handle);
      if (idx >= 0) openSheets.splice(idx, 1);
      if (!openSheets.length) document.body.style.overflow = "";
      /* 育って出てきた紙は、同じ道を縮んで帰ります（.is-open を外すだけで
         逆再生になります）。そのぶん片づけるのを待ちます。

         **待つ長さは CSS から読む**（紙の速さを決めているのは CSS の `--m-sheet-*`）。
         二か所に持つと、片方だけ直した日に「まだ動いているのに
         消える」か「もう止まっているのに残る」のどちらかが起きます。 */
      const closeMs = KN.motion.ms(home ? "--m-sheet-home" : "--m-sheet-close");
      const tidy = (ms) => setTimeout(() => { backdrop.remove(); el.remove(); }, ms + 60);
      if (!shrinks) tidy(closeMs);
      onClose && onClose();
      if (shrinks) tidy(shrinkCard(grow, el, floor + 1 + depth * 2, from));
      giveBack(opener, el);
    }

    /* 書きかけのまま閉じようとしたとき：×・下へ払う・外を押すは「やめる」の合図で、**書いたものを捨てる合図ではない**。
       開いたときの中身から変わっていれば、聞かずに**そのまま保存する**。聞くのは**押しても保存が通らなかったとき**だけ
       （体重が空、のような検算で止まる紙。「保存しない」の道が無いと紙から出られない）。
       見張る範囲は紙ぜんぶ——やることの題の欄は頭（hero）にいる。`.sheet-body` だけだと黙って捨てる。帯の中は数えない。 */
    const tryClose = makeGuard({ el, footer, guard, watch: opts && opts.watch, close, isClosed: () => closed });
    if (opts && opts.edit) restFoot(el, footer, tryClose, close);

    backdrop.addEventListener("click", tryClose);
    el.querySelector(".js-close").addEventListener("click", tryClose);

    /* 紙を見えている高さに収めても、押した欄が紙の中の送りの下に隠れることがある（長い品の値段）。鍵盤が出きって
       紙が落ち着くまで数百ミリ秒かかるので、間を置いて何度か見て戻す。 */
    const scrollFieldIntoView = (field) => {
      const scroller = el.querySelector(".sheet-body");
      if (!scroller) return;
      const f = (field.closest("[data-see]") || field).getBoundingClientRect();   // data-see：欄の下に出す札ごと見せる囲み
      const s = scroller.getBoundingClientRect(), foot = scroller.querySelector(".sheet-foot");
      /* 底は、貼った帯の上端（鍵盤の上に貼った帯の裏で、打っている字が見えなかった）。 */
      const low = foot && getComputedStyle(foot).position === "sticky" ? Math.min(s.bottom, foot.getBoundingClientRect().top) : s.bottom;
      if (f.top >= s.top + 4 && f.bottom <= low - 4) return;   // already visible
      /* 伸びた長い欄は真ん中へ寄せない（書いている行が飛ぶ）。カーソルの行だけ見せる。 */
      if (field.tagName === "TEXTAREA" && (f.height > s.height * .6 || el.classList.contains("is-write"))) { keepCaretInView(field); return; }
      field.scrollIntoView({ block: "center", behavior: KN.motion.smooth() });
    };

    /* 紙が伸びている途中（flow）の背では送らない——中身が跳ね上がって戻った。もう伸びられない背なら送る。 */
    const settled = () => !el.classList.contains("is-flow") || el.offsetHeight >= parseFloat(getComputedStyle(el).maxHeight) - 1;
    const see = (field) => [140, 340, 620].forEach((ms) => setTimeout(() => {
      if (document.activeElement === field && settled()) scrollFieldIntoView(field);
    }, ms));

    const kept = new WeakSet();   // カーソルの行を見張っている欄
    el.addEventListener("focusin", (e) => {
      const field = e.target.closest("input, textarea, select");
      if (!field) return;
      /* 自分で送る欄（ノートの本文：中身ぶん伸びるので、真ん中へ寄せると
         題ごと飛ぶ。screen-notes.js の reveal）は任せてもらう。 */
      if (field.hasAttribute("data-own-scroll")) return;
      see(field);
      /* 長い本文の下のほうを押すと、カーソルは押した行に入るが、キーボードが上がって欄が
         縮むあいだ欄の送り位置は据え置き——押した行が欄の下へ隠れ、真ん中あたりが見える。縮むたび、
         カーソルの行を欄の中へ戻す。
         見張りは欄ごとに一つ、blur で外さない——アプリを一瞬離れて戻ると（スクショ・通知）、iPhone は blur と focus だけを出して
         focusin を出さず、外したきりになって書いている行が帯の裏へ入った。いま打っている欄かは keepCaretInView が見る。 */
      if (field.tagName === "TEXTAREA" && window.ResizeObserver && !kept.has(field)) {
        kept.add(field);
        const see = () => settled() && keepCaretInView(field);
        const ro = new ResizeObserver(see);
        ro.observe(field);
        ro.observe(el.querySelector(".sheet-body"));
        /* 紙が送る欄と日記の一枚の紙は、送って離れた所から打っても戻す（Safari は紙の底までしか見ず、貼った帯の裏で止まる）。 */
        let due = 0;
        if (field.matches(".grow-field, .arc-memo-field > .textarea")) field.addEventListener("input", () => { if (!due) due = requestAnimationFrame(() => { due = 0; see(); }); });
      }
    });

    /* ---- 下へ払って閉じる ----

       紙が画面の下に留まっているあいだだけ（640px より広いと真ん中の
       一枚になり、transform の形が違います）。

       ① **紙は指についてくる。** 掴んでいるあいだは transition を切る——`.sheet`
       の「--m-sheet-close かけて動く」を着たまま毎フレーム書くと、なめらか移動がやり直され、
       紙がねばるように遅れて追ってくる。

       ② **速さも見る。** 距離（`dy > 90`）だけだと、ぱっと弾くと戻り、
       のろのろ引くと閉じる——iPhone の紙と逆。

       ③ **上へも道がある。** 指は動くのに絵が動かないと、そこで指と絵が切れる。
       上へは**だんだん重く**して、ついてはくるが進まない、という形で「ここまで」を言う。 */
    const isBottomSheet = () => window.matchMedia("(max-width: 639px)").matches;
    /* 閉じる境目は**紙の丈に対する割合**です（iPhone の紙と同じ考えかた）
       ——ただし上下で止めます。短い紙で 44px、長い紙で 154px では、同じ
       「下へ払う」が紙によって別の手つきになってしまうので。 */
    const DISMISS   = 0.22;   // 紙の丈の、これだけ引けば閉じる
    const DISMISS_MIN = 56, DISMISS_MAX = 140;
    /* 短くても、これだけ速ければ閉じる（KN.gesture の閉じる・戻る払い。左端から戻るのと同じ）。 */
    const { BACK_FLING_V: FLING_V, BACK_FLING_MIN: FLING_MIN } = KN.gesture;
    let startY = null, dy = 0, lastT = 0, lastY = 0, vy = 0;
    const head = el.querySelector(".sheet-head");
    const handleBar = el.querySelector(".sheet-handle");

    const dragTo = (y) => { el.style.transform = `translate(0, ${y}px)`; };
    let calm = 0;                        // 戻りきったあとの片づけの時計
    /** つかんだ。戻る途中（開く途中）なら、いま見えている所から指に付く（iPhone の紙と同じ）。 */
    const seize = (y) => {
      const t = getComputedStyle(el).transform, m = t && t !== "none" ? new DOMMatrixReadOnly(t) : null;
      dy = m && m.a === 1 ? m.f : 0;
      clearTimeout(calm);
      startY = y - dy;
      lastT = performance.now(); lastY = y; vy = 0;
      el.style.transition = "none";      // ① 指につかせる
      if (dy) dragTo(dy);
    };
    /** 戻す／閉じきる、どちらも「残りの道のりと指の勢い」から。 */
    const slideTo = (y) => {
      const h = el.getBoundingClientRect().height || 1;
      const g = KN.motion.glide(y - dy, vy,
        { span: h, base: KN.motion.ms("--m-sheet-close") });
      el.style.transition = g.ms ? `transform ${g.ms}ms ${g.ease}` : "";
      if (y) dragTo(y); else el.style.transform = "";
      return g.ms;
    };

    const follow = (y) => {
      const now = performance.now();
      if (now > lastT) { vy = (y - lastY) / (now - lastT); lastT = now; lastY = y; }
      const raw = y - startY;
      dy = raw >= 0 ? raw : KN.motion.rubber(raw, 50);   // ③ 上はゴム
      dragTo(dy);
    };

    const release = (dismissable) => {
      if (startY == null) return;
      startY = null;
      if (Math.abs(dy) > KN.gesture.TAP_SLOP) KN.motion.eatClick();   // 紙を引いた指で、頭の釦は押さない
      const h = el.getBoundingClientRect().height || 1;
      const far = Math.min(DISMISS_MAX, Math.max(DISMISS_MIN, h * DISMISS));
      const fling = vy > FLING_V && dy >= FLING_MIN;     // ②
      if (!dismissable || !(dy > far || fling)) {
        const ms = slideTo(0);
        calm = setTimeout(() => { if (!closed) el.style.transition = ""; }, ms + 20);
        return;
      }
      /* 下へ払って閉じるときは、**下へ帰します**。指が下へ送ったものが
         ＋のほうへ飛んで戻るのは、いま自分がした動きと逆なので。
         そのまま下まで滑らせながら閉じにいきます。 */
      el.classList.remove("is-from-origin", "is-ink");
      thrown = true;
      /* カードへ縮んで帰る紙は、払った場所から縮みます（shrinkCard）。 */
      const ms = grow && grow.back && !still() ? 0 : slideTo(h);
      tryClose();
      /* 保存が通らなかった紙は**閉じません**（`tryClose` の但し書き）。
         そのときは、下げたぶんを戻してやらないと、開いたまま画面の外に
         居ることになります。 */
      setTimeout(() => {
        if (closed || !el.isConnected) return;
        thrown = false;
        dy = h; vy = 0;
        const back = slideTo(0);
        calm = setTimeout(() => { if (!closed) el.style.transition = ""; }, back + 20);
      }, ms + 20);
    };

    [head, handleBar].forEach((zone) => {
      if (!zone) return;
      zone.addEventListener("touchstart", (e) => {
        // 字を選んでいる指は払いではない（KN.util.selecting）。
        if (!isBottomSheet() || KN.util.selecting(e)) { startY = null; return; }
        seize(e.touches[0].clientY);
      }, { passive: true });

      zone.addEventListener("touchmove", (e) => {
        if (startY == null) return;
        if (KN.util.selecting(e)) { release(false); return; }   // 選びはじめたら戻す
        follow(e.touches[0].clientY);
      }, { passive: true });

      zone.addEventListener("touchend", () => release(true));
      zone.addEventListener("touchcancel", () => release(false));
    });

    /* 中身が一番上まで送ってあれば、中身のどこを下へ引いても閉じる（iPhone の紙と同じ。頭まで指を伸ばさせない）。
       一番上に居ない・上へ送る指は、ふつうの送りのまま。取ると決めたら紙の払いと同じ扱い
       （指につく・勢い・保存してから閉じる）。引いて更新ではない。
       退くのは、打っているあいだ（一度目の払いはキーボードを下げる。app.js）と、自分で縦に動く物（回し車・長い欄・
       切り抜きの枠）。pull … () => true で、紙ごとに決める（ノートの書く紙）。 */
    const body = el.querySelector(".sheet-body");
    const ownPull = opts && typeof opts.pull === "function" ? opts.pull : null;
    const freeAt = (t) => {
      if (document.documentElement.classList.contains("kb-open")) return false;
      for (let n = t; n && n !== body; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.touchAction === "none" || (/auto|scroll/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 1)) return false;
      }
      return true;
    };
    /* 押すつもりの指のふるえで取らない（取ると click が出ない）。iOS が送りを始める 10px より手前で決める。 */
    const TAKE = ownPull ? 2 : 7;
    if (body) {
      let p0 = null, px0 = 0;
      body.addEventListener("touchstart", (e) => {
        p0 = null;
        if (e.touches.length !== 1 || !isBottomSheet() || !(ownPull ? ownPull() : freeAt(e.target))) return;
        if (KN.util.selecting(e)) return;
        if (body.scrollTop > 0) return;
        p0 = e.touches[0].clientY; px0 = e.touches[0].clientX;
      }, { passive: true });
      body.addEventListener("touchmove", (e) => {
        if (p0 == null) return;
        if (KN.util.selecting(e)) { p0 = null; release(false); return; }
        /* 長押しで持ち上げた行（ノートの中のノート）を運ぶ指は、引いて閉じる指ではない。 */
        if (KN.reorder && KN.reorder.isActive()) { p0 = null; release(false); return; }
        const y = e.touches[0].clientY;
        if (startY == null) {
          const my = y - p0, mx = e.touches[0].clientX - px0;
          if (Math.abs(my) < TAKE && Math.abs(mx) < TAKE) return;
          /* 下向きの縦で、まだ一番上に居るときだけ取る。早く決める——iOS は
             送りが始まってからの preventDefault を聞かない。 */
          if (!(my > 0 && my > Math.abs(mx) && body.scrollTop <= 0)) { p0 = null; return; }
          seize(y);
        }
        /* 取ったあとは、中身の送り（と、一番上での跳ね返り）を止める。 */
        if (e.cancelable) e.preventDefault();
        follow(y);
      }, { passive: false });
      body.addEventListener("touchend", () => { p0 = null; release(true); });
      body.addEventListener("touchcancel", () => { p0 = null; release(false); });
    }

    /* tryClose も渡します。Escape で閉じる道（下の keydown）が close() を
       直接呼んでいて、そこだけ**書きかけを黙って捨てていました**。閉じ方が
       四つあるなら、四つとも同じ扱いにします。 */
    const handle = { close, tryClose, el, backdrop, see };   // see … 打っている欄の下に何か出たとき、もう一度見える所へ
    /* 隠れる瞬間に書きかけを控える紙（上の keepDraft）。 */
    if (opts && opts.draft) handle.draft = opts.draft;
    /* この紙が書いている一件（下の penned）。 */
    if (opts && opts.rec) handle.rec = opts.rec;
    openSheets.push(handle);
    KN.motion.faced();

    // Focus the first meaningful control.
    /* もう紙の中に居るカーソル（＋から本文へ入れたもの）は奪いません。
       待つあいだに閉じた紙も奪いません——帰る途中の紙はまだ在るので、すぐ開いた次の
       ノートの本文から、閉じた紙のボタンへカーソルを引き抜いていた（tests/notes.js）。 */
    setTimeout(() => {
      /* calm … 自分から開いた紙（ノートの席に入ると開く右の段。意5）は、居るところから奪わない。 */
      if (closed || (opts && opts.calm) || el.contains(document.activeElement)) return;
      const target = el.querySelector("input:not(.feel-switch), textarea, select, button:not(.js-close):not(.js-menu)");
      if (target && !("ontouchstart" in window)) focusLanded(() => target, () => !closed && !el.contains(document.activeElement));
      /* 指の端末は欄へ入れない（キーボードを上げない）。紙そのものへ——読み上げが後ろの画面に残らない（B3）。 */
      else if (!typingField(document.activeElement)) { el.tabIndex = -1; el.focus({ preventScroll: true }); }
    }, 320);

    return handle;
  }

  /** 開いている紙が書いている一件の [棚, id] の並び（js/sync.js が、ほかの端末の直しを当てるのを、そこだけ待つ）。名乗らない紙が一枚でも
      あれば null（全部を待つ）。名乗ってよいのは、保存が id で引いて書く紙だけ（開いた拍の物をそのまま書く紙は名乗らない）。 */
  function penned() {
    const l = [];
    for (const h of openSheets) { if (!h.rec) return null; l.push(...(typeof h.rec === "function" ? h.rec() : h.rec)); }
    return l.filter((x) => x && x[1]);
  }

  /* aria-modal="true" だけでは、キーボードのTabは紙の外へも出て行けます
     （それを止めるのはブラウザではなく、ここのJSの役目です）。いちばん
     上の紙の中だけを回すようにします——端まで来たら、もう一方の端へ。 */
  function focusableIn(el) {
    return [...el.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), ' +
      'textarea:not([disabled]), select:not([disabled]), [contenteditable="true"], [tabindex]'
    )].filter((f) => f.offsetParent !== null && f.getAttribute("tabindex") !== "-1");
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && openSheets.length) {
      const top = openSheets[openSheets.length - 1];
      (top.tryClose || top.close)();
      return;
    }
    if (e.key === "Tab" && (popEls.length || openSheets.length)) {
      const box = popEls.length ? popEls[popEls.length - 1] : openSheets[openSheets.length - 1].el;
      if (box.getAttribute("aria-modal") === "false") return;   // 横に並べた紙（パソコンのノート）は囲わない——一覧と席の列へ出られない
      const list = focusableIn(box);
      if (!list.length) return;
      const first = list[0], last = list[list.length - 1];
      const active = document.activeElement;
      const inside = box.contains(active) && active !== box;
      if (e.shiftKey) {
        if (!inside || active === first) { e.preventDefault(); last.focus(); }
      } else if (!inside || active === last) { e.preventDefault(); first.focus(); }
    }
  });

  /* ---------------- 別の日へ運ぶ（docs/roadmap-2.0.md の V15） ----------------

     やることを別の日へ移すと、その日の画面から行が消えます。どこへ行ったのかを
     言うものが無いので、行（か紙の頭の丸薬）の写しが、上の帯の暦のその日へ縮み
     ながら飛んでいき、着いた日の丸が一度ふくらみます。暦が出ていない・その日が
     いま出ている週や月に無いときは、頭の日付へ。動きを減らす設定では飛ばさない。

       KN.ui.sendToDay(el, "2026-10-05")   // el は消える前の行（測ってから写す）

     **写しを飛ばす**のは、元の行が組み直しで消えるからです（行き先で同じ行が
     待っているわけではない＝FLIP にはならない）。 */
  function dayTarget(day) {
    const head = document.getElementById("head");
    if (!head) return null;
    const vw = window.innerWidth;
    const cellOk = (e) => {
      const r = e.getBoundingClientRect();
      const x = r.left + r.width / 2;
      return r.width > 0 && r.height > 0 && x > 0 && x < vw && r.bottom > 0;
    };
    const cell = [...head.querySelectorAll(`.cal-day[data-day="${CSS.escape(day)}"]`)].find(cellOk);
    if (cell) return cell;
    const title = head.querySelector(".js-day-title");
    return title && cellOk(title) ? title : null;
  }

  function sendToDay(el, day) {
    if (!el || !day || still()) return false;
    const a = el.getBoundingClientRect();
    if (!a.width || !a.height) return false;
    const target = dayTarget(day);
    if (!target) return false;
    const b = target.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const g = el.cloneNode(true);
    g.setAttribute("aria-hidden", "true");
    g.inert = true;
    g.classList.add("day-send");
    /* 紙の外へ出すので、紙から継いでいた色・字・角を写します（pillGhost と同じ）。
       地が透けている行（紙の上の一行）は、紙の地を持たせて浮かせる。 */
    const clear = /rgba\(.*,\s*0\)|transparent/.test(cs.backgroundColor);
    Object.assign(g.style, {
      background: clear ? "var(--c-surface)" : cs.backgroundColor,
      color: cs.color, font: cs.font, borderRadius: clear ? "var(--r-md)" : cs.borderRadius,
      boxShadow: clear ? "var(--shadow-2)" : cs.boxShadow,
    });
    Object.assign(g.style, {
      position: "fixed", margin: "0", boxSizing: "border-box", pointerEvents: "none",
      left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px`,
      zIndex: "var(--z-toast)", visibility: "visible", transformOrigin: "50% 50%",
    });
    document.body.append(g);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2);
    const dy = b.top + b.height / 2 - (a.top + a.height / 2);
    const k = Math.max(.08, Math.min(1, b.height / a.height) * .6);
    const timing = { duration: KN.motion.ms("--m-settle"), easing: KN.motion.ease("--ease-settle"), fill: "forwards" };
    const run = g.animate([
      { transform: "none", opacity: 1 },
      { transform: `translate(${dx}px, ${dy}px) scale(${k.toFixed(3)})`, opacity: .9, offset: .8 },
      { transform: `translate(${dx}px, ${dy}px) scale(${(k * .6).toFixed(3)})`, opacity: 0 },
    ], timing);
    let over = false;
    const done = () => {
      if (over) return;
      over = true;
      g.remove();
      const t = dayTarget(day);
      if (t) t.animate([{ transform: "none" }, { transform: "scale(1.18)" }, { transform: "none" }],
        { duration: KN.motion.ms("--m-number"), easing: KN.motion.ease("--ease-out") });
    };
    run.onfinish = done;
    run.oncancel = done;
    setTimeout(done, timing.duration + 200);
    return true;
  }

  /* ---------------- 行が動くところを見せる（FLIP） ----------------

     画面は変わるたびに**丸ごと組み直す**ので、起きたことが全部「瞬間移動」として出る。
     組み直しの**前後**で同じ行の居場所を測り、
     もといた場所からいまの場所へ滑らせる（First / Last / Invert / Play）。

       const settle = KN.ui.flipRows(host, ".item-wrap");  // 組む前に測る
       ...組み直す...
       settle();                                          // 測って、滑らせる

     行は data-flip に自分の id を持つ（無い行は素通り）。**行き先が変わるときは動かさない**（月をめ
     くる・日を選ぶ・タブを移る）——
     全部の行がいっせいに現れて、ただのちらつきになる。新しい行が半分を超えたら黙って置き換える。
     長さと曲線は辞書の `--m-settle`・`--ease-settle`（docs/motion.md）。 */

  /* 済ませた行を片づける組み直し（keepCursor）のあいだだけ、その行たち。 */
  let leaving = null;
  /** 見えているか（送る器の窓の中）。片づける行のうち、見えていないものは動かして見せない。 */
  function inWindow(el) {
    const b = el.getBoundingClientRect(), scr = el.closest(".screen"), sc = scr && KN.app.scrollerOf(scr);
    const w = sc ? sc.getBoundingClientRect() : { top: 0, bottom: innerHeight };
    return b.bottom > w.top && b.top < w.bottom;
  }

  function flipRows(host, selector) {
    if (!host) return () => {};
    /* 動きを減らす設定なら、測りもしません（transition は base.css が
       瞬時にしますが、測って書いて消す往復そのものが無駄なので）。 */
    const calm = KN.motion.still();
    if (calm && !leaving) return () => {};
    /* 位置は**送る器の窓から**測る（画面の上からではなく）。暦が伸びると紙ごと下がり、それは #panes の動きが補う——
       画面の上から測ると、動いていない行まで動いたと読んで二重に補い、行だけが一日の帯の上へ跳んでから
       違う速さで戻る。入れ物（host）から測るのも違う：送り位置を合わせた
       ときに、画面では動いていない行を動いたと読む。 */
    const scroller = () => {
      const scr = host.closest && host.closest(".screen");
      const sc = scr && KN.app && KN.app.scrollerOf ? KN.app.scrollerOf(scr) : null;
      return sc && sc.isConnected ? sc : null;
    };
    const frame = () => (scroller() || host).getBoundingClientRect().top;
    const first = new Map();
    const top0 = frame();
    let eye = leaving ? "" : null;   // 見えているいちばん上の行（片づける行なら、合わせない）
    host.querySelectorAll(selector).forEach((el) => {
      const id = el.dataset.flip, held = el.__from;   // __from … 手で運んできた行は、離した所から（今日の面の drop）
      if (held) delete el.__from;
      if (!id) return;
      const b = el.getBoundingClientRect(), r = held || b;
      first.set(id, { y: r.top - top0, x: r.left });
      if (eye === "" && b.bottom > top0 + 1 && id[0] !== ":") eye = leaving.some((r) => r.contains(el) || el.contains(r)) ? null : id;
    });
    /* 見えている所より上だけで片づいたら、送りを合わせて、見ている行を動かさない（iPhone の表と同じ）。
       組み直したあと、測る前に一度（settle の頭。先に測る画面は still() を呼ぶ）。 */
    const still = () => {
      const id = eye, sc = id && scroller();
      eye = null;
      const el = sc && [...host.querySelectorAll(selector)].find((x) => x.dataset.flip === id);
      const by = el ? el.getBoundingClientRect().top - frame() - first.get(id).y : 0;
      if (Math.abs(by) >= 1) sc.scrollTop += by;
    };

    const settle = () => {
      const rows = [...host.querySelectorAll(selector)].filter((el) => el.dataset.flip);
      /* 前の絵に居た行は、入ってくる動き（.item-wrap の m-add）を見送る（組み直すたびに一覧ごと瞬き、FLIP の transform にも勝つ。
         測る前に——最初のコマは下へずれている）。 */
      rows.forEach((el) => { if (el.classList.contains("item-wrap") && first.has(el.dataset.flip)) el.style.animation = "none"; });
      still();
      if (calm) return;
      if (!rows.length || !first.size) return;
      // 半分より多くが新顔なら、これは編集ではなく行き先の変更です（数えるのは行だけ。頭と旗の印は : で始まる）。
      const own = rows.filter((el) => el.dataset.flip[0] !== ":");
      if (own.filter((el) => !first.has(el.dataset.flip)).length > own.length / 2) return;

      /* **測るのを先に、まとめて。** 一行ずつ「測って→ずらして」と交互にすると、ずらした
         行のせいで次の行を測るたびに並べ直しが入ります（四十行で四十回。docs/motion.md の
         「押した一拍を軽く」）。先に全部を測れば、並べ直しは最初の一回だけ。 */
      const now = new Map();
      const top1 = frame();
      rows.forEach((el) => {
        if (!first.has(el.dataset.flip)) return;
        const b = el.getBoundingClientRect();
        now.set(el, { y: b.top - top1, x: b.left });
      });
      let moved = false;
      rows.forEach((el) => {
        const was = first.get(el.dataset.flip);
        if (was == null) {
          // 新しく来た行だけが、名乗りを上げます。
          el.classList.add("is-arriving");
          /* **名乗り終わったら、札は外す。** `is-arriving`（`m-add`）
             は `animation-fill-mode: both` なので、終わったあとも `translate`・`scale`
             を押さえ続ける——アニメーションはインラインの style
             より強いので、**札を持ったままの行は二度と FLIP
             で滑れない**（行が毎回新しく組まれるなら札も一緒に消えるが、
             行を使い回す画面＝やることの時間割で出る）。 */
          el.addEventListener("animationend", () => el.classList.remove("is-arriving"),
            { once: true });
          return;
        }
        /* 横にも並ぶのは升と印だけ（行は縦に並ぶ。列の幅が変わったぶんは動きとみなさない）。 */
        const dy = was.y - now.get(el).y, dx = el.matches(".tl-tile, .tl-mark, .tl-free, .wk-ev") ? was.x - now.get(el).x : 0;
        if (Math.abs(dy) < 1 && Math.abs(dx) < 1) return;          // 動いていない行は触りません
        el.style.transition = "none";
        el.style.transform = dx ? `translate(${dx}px, ${dy}px)` : `translateY(${dy}px)`;
        moved = true;
      });
      if (!moved) return;

      /* 一拍おいてから戻します。同じフレームで書いて消すと、ブラウザは
         二つをまとめて「何も変わっていない」と見なし、動きが出ません。 */
      const ms = KN.motion.ms("--m-settle");
      requestAnimationFrame(() => {
        rows.forEach((el) => {
          if (!el.style.transform) return;
          el.style.transition = "transform var(--m-settle) var(--ease-settle)";
          el.style.transform = "";
        });
        setTimeout(() => {
          rows.forEach((el) => { el.style.transition = ""; el.style.transform = ""; });
        }, ms + 30);
      });
    };
    settle.still = still;
    return settle;
  }

  /* 紙の中で段が増える・減るとき、跳ばずに寄せる。押した拍の前後で居場所を測り、紙の背を伸び縮みさせ、動いた段は
     前の所から滑らせ、新しい段は薄れて入る。辿るのは背が変わった入れものの中だけ。作り直された行は、同じ字・同じ順の
     前の行とみなす（みなさないと、変わっていない行まで点滅する）。 */
  let flowing = [];
  function flow() {
    const s = [...document.querySelectorAll("#sheet-root > .sheet.is-open")].pop();
    if (!s || KN.motion.still() || s.matches(".is-write, .is-note") || s.getAnimations().some((a) => a.transitionProperty)) return;
    const seen = (e) => e.getClientRects().length > 0, was = new Map();
    const at = (e) => { const r = e.getBoundingClientRect(); return { y: r.top, h: r.height, p: e.parentElement, c: e.classList[0] }; };
    [s, ...s.querySelectorAll(":not(svg *)")].forEach((e) => { if (seen(e)) was.set(e, at(e)); });
    requestAnimationFrame(() => {
      if (!s.classList.contains("is-open")) return;
      flowing.forEach((a) => a.cancel());
      s.classList.remove("is-flow");
      const A = was.get(s), B = at(s), tall = Math.abs(A.h - B.h) >= 1, go = [], walk = (p, up) => {
        const kids = [...p.children].filter(seen), old = [...was].filter(([o, v]) => v.p === p && !o.isConnected);
        if (kids.length > 60) return;   // 長い一覧（絵を選ぶ紙）は、入れ替わりを追わない
        [1, 0].forEach((same) => kids.forEach((e) => {
          const i = was.has(e) ? -1 : old.findIndex(([o, v]) => v.c === e.classList[0] && (!same || o.textContent === e.textContent));
          if (i >= 0) was.set(e, old.splice(i, 1)[0][1]);
        }));
        /* 打っていた行が次の段へ下り、跡に打ち終えた行が座る（手順の Enter）：字はその場に残し、欄のほうを薄れて入れる。 */
        const pen = kids.find((e) => was.has(e) && e.contains(document.activeElement)), y0 = pen && at(p).y + was.get(pen).y - was.get(p).y;
        const left = pen && at(pen).y - y0 > 9 && kids.find((e) => !was.has(e) && Math.abs(at(e).y - y0) < 2);
        if (left) was.delete(pen);
        kids.forEach((e) => {
          if (e === left) return;
          const foot = e.matches(".sheet-foot");
          if (foot && (B.h < A.h || getComputedStyle(e).position === "sticky")) return;   // 帯は組みのほうで下の端に付いている
          const a = was.get(e), b = at(e), d = a && a.y - b.y;
          if (!a || Math.abs(d - up) >= 1) go.push([e, a ? [{ translate: `0 ${d - up}px` }, {}] : [{ opacity: 0 }, { opacity: 0, offset: .7 }, {}]]);
          if (a && !foot && (e.matches(".sheet-body, .sheet-body > *") || (Math.abs(a.h - b.h) >= 1 && !e.matches("button, .input, svg")))) walk(e, d);
        });
      };
      s.classList.toggle("is-flow", tall);   // 帯の貼り付き（広い画面）を決めてから測る
      walk(s, A.y - B.y);
      const o = { duration: KN.motion.ms("--m-settle"), easing: KN.motion.ease("--ease-settle") };
      flowing = go.map(([e, k]) => e.animate(k, o));
      if (!tall) return;
      const h = s.animate([{ height: `${A.h}px` }, { height: `${B.h}px` }], o);
      h.onfinish = () => s.classList.remove("is-flow");
      flowing.push(h);
    });
  }
  ["click", "change", "input"].forEach((n) => document.addEventListener(n, flow, true));

  /* ---------------- 済ませた瞬間（docs/motion.md「済ませる」） ---------------- */

  /** 押した丸のまわりに、時計の目盛りが十二、外へ伸びて消える。褒賞ではなく相槌——済ませたときだけ。 */
  function burst(el) {
    if (!el || typeof el.getBoundingClientRect !== "function") return;
    const r = el.getBoundingClientRect(), w = node(html`<div class="kn-burst" aria-hidden="true"></div>`);
    w.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px`;
    for (let i = 0; i < 12; i++) w.appendChild(document.createElement("i")).style.setProperty("--a", `${30 * i}deg`);
    document.body.appendChild(w);
    setTimeout(() => w.remove(), 700);
  }
  /** 題に線を引く（off … 線を消す）。線は字の幅ちょうどで、折れた題は行から行へ走る。返すのは長さ（ms。筆の速さは一定）。 */
  function strike(row, off) {
    const t = row.querySelector(".item-name, .wk-name"), s = document.createElement("s");
    if (!t) return KN.motion.ms("--m-check");
    unstrike(row);
    s.append(...t.childNodes);
    t.append(s);
    const w = [...s.getClientRects()].reduce((n, r) => n + r.width, 0);
    const ms = off ? KN.motion.ms("--m-check") : Math.round(Math.min(620, Math.max(220, w / .62)));
    row.style.setProperty("--strike-ms", `${ms}ms`);
    row.classList.add(off ? "is-unstriking" : "is-striking");
    return ms;
  }
  /** 引いた線を外して、題を元の字へ（行を組み直さずに使い続けるとき）。 */
  function unstrike(row) {
    row.classList.remove("is-striking", "is-unstriking");
    row.querySelectorAll(".item-name > s, .wk-name > s").forEach((s) => s.replaceWith(...s.childNodes));
  }

  /* ---------------- ほかの操作（⋯ の中身） ----------------

     たまに、一度だけ使うものの置き場です。★を付ける、削除する。決めごとの
     列に混ぜると、毎回そこを通ることになりますし、削除のような戻せない
     ものが指の通り道にあるのは、それだけで危ない。

     ふつうの紙（sheet）を借ります——専用の作りを増やすより、開き方・閉じ方・
     背景の作法が同じであるほうが、覚え直しがありません。 */
  function actionSheet(items, title) {
    const box = node(html`<div class="act-list"></div>`);
    const handle = sheet({ title: title || "その他の操作", content: box, as: "dialog" });
    (items || []).forEach((it) => {
      const row = node(html`
        <button type="button" class="act-row ${it.danger ? "is-danger" : ""}">
          <span class="act-ico">${it.icon ? icon(it.icon) : ""}</span>
          <span class="act-main">
            <span class="act-label">${it.label}</span>
            ${it.sub ? html`<span class="act-sub">${it.sub}</span>` : ""}
          </span>
        </button>
      `);
      row.addEventListener("click", () => {
        KN.motion.fire("select");
        handle.close();
        /* 閉じ終わってから動かします。紙が消えるのと画面が組み直るのが
           同じ拍だと、閉じる動きが飛んで見えます。 */
        setTimeout(() => { try { it.onPick(); } catch (_) { /* 閉じるのは済んでいます */ } }, 40);
      });
      box.append(row);
    });
    return handle;
  }

  /* ---------------- 押したところに出る小窓 ----------------

     押したもののすぐ下に出る小さな一枚（⋯・タグ・日付・時刻・くりかえし・暦）。押したものの中の最後の絵
     （無ければ真ん中）からふくらんで出て、同じ点へ縮んで帰る。side は揃える側。外を押す・Escape で閉じ、
     閉じたら onClose。重なりは開いている紙の一段上。下に入りきらなければ口の上（place() は中身を足したあとに）。 */
  const pops = [];   // 開いている小窓の close（上が後ろ）
  const popEls = []; // その小窓（Tab はいちばん上の小窓の中だけを回る）
  function popOver(anchor, { role = "dialog", side = "right", label = "", cls = "", lift = false, at = null, near = null, onClose } = {}) {
    /* 小窓・選ぶ帯の中から開く小窓は、その上に。知らせの釦（値段の「日付」など）からは、開いている紙の上に。 */
    const sheetEl = anchor.closest(".sheet, .note-pop, .pickbar")
      || (anchor.closest(".toast") && [...document.querySelectorAll(".sheet.is-open, .note-pop.is-open")].pop());
    /* lift … 画面から開く背の高い小窓（見直す）。下の帯（--z-bar）に潜らないよう紙の高さに。 */
    const z = (sheetEl && parseInt(getComputedStyle(sheetEl).zIndex, 10)) || (lift ? zSheet() : 0);
    /* at … 口の代わりの一点（右クリックした所。rowMenu）。 */
    let r = at ? { left: at.x, right: at.x, top: at.y, bottom: at.y, width: 0, height: 0 } : anchor.getBoundingClientRect();
    const cover = node(html`<div class="note-pop-cover"></div>`);
    const pop = node(html`<div class="note-pop is-${side} ${cls}" role="${role}" aria-label="${label}"></div>`);
    cover.style.zIndex = String(z + 1);
    pop.style.zIndex = String(z + 2);
    /* 鍵盤と読み上げ：小窓は紙の外（body）に出るので、覆いのある紙（aria-modal）の後ろに隠れ、Tab も紙の中だけを
       回ってしまう。開いているあいだは小窓が覆いを持ち、カーソルは小窓へ入って、閉じたら押した口へ戻る。 */
    const opener = keepOpener();
    const under = [...document.querySelectorAll('.sheet[aria-modal="true"], .note-pop[aria-modal="true"]')];
    under.forEach((x) => x.setAttribute("aria-modal", "false"));
    if (role === "dialog") pop.setAttribute("aria-modal", "true");
    let gone = false;
    const close = () => {
      if (gone) return;
      gone = true;
      pops.splice(pops.indexOf(close), 1);
      popEls.splice(popEls.indexOf(pop), 1);
      under.forEach((x) => { if (x.isConnected) x.setAttribute("aria-modal", "true"); });
      giveBack(opener, pop);
      /* 帰り先は閉じる瞬間に測り直す（開いてからキーボードが出て画面が動くと、
         開いたときの点は押したものから外れている）。 */
      const o = originOf();
      if (o) pop.style.transformOrigin = o;
      pop.classList.remove("is-open");
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onOutside, true);
      cover.remove();
      setTimeout(() => pop.remove(), KN.motion.ms("--m-pop-grow") + 40);
      if (onClose) onClose();
    };
    /* Escape は一番上の小窓だけが受ける（小窓の中から開いた暦で、下の小窓まで閉じていた）。 */
    const onKey = (e) => {
      if (e.key !== "Escape" || pops[pops.length - 1] !== close) return;
      e.stopImmediatePropagation();
      close();
    };
    /* 覆いより手前にある帯（上の帯・下の帯）を押しても閉じる。覆いや小窓（中から開いた小窓も）の
       上の指は、覆いの click・小窓の中の操作に任せる。 */
    const onOutside = (e) => {
      if (pops[pops.length - 1] !== close) return;
      if (e.target.closest && e.target.closest(".note-pop, .note-pop-cover")) return;
      close();
    };
    pops.push(close);
    popEls.push(pop);
    /* 縦に並べた行（⋯ の中身）は、行から行へ指を滑らせて選べる。長くて中で送る小窓は、送るほう。 */
    pop.addEventListener("pointerdown", (e) => {
      const b = e.pointerType === "touch" && e.isPrimary && e.target.closest(".note-pop-item");
      if (b && pop.scrollHeight <= pop.clientHeight + 1) slideMenu(pop, e.pointerId, b);
    }, { passive: true });
    KN.motion.holdable(pop);
    cover.addEventListener("click", (e) => {
      close();
      /* 紙の足もとのボタンの上を押したなら、小窓で決めた値のまま、そのボタンも押す（時刻を回して「保存」が一手）。 */
      const sheet = anchor.closest && anchor.closest(".sheet"), at2 = sheet && document.elementFromPoint(e.clientX, e.clientY);
      const b = at2 && at2.closest(".sheet-foot .btn");
      if (b && sheet.contains(b) && !b.disabled) b.click();
    });
    cover.addEventListener("contextmenu", (e) => { e.preventDefault(); close(); });
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onOutside, true);
    document.body.append(cover, pop);
    /* 横は left で決め、画面の中へ収めます。right で置くと、口が左寄りで
       小窓が幅広いとき（タグの「＋」）、左の外へはみ出す。
       縦は口の下、入りきらず上のほうが広ければ口の上（is-up）。 */
    const place = () => {
      const vw = document.documentElement.clientWidth || window.innerWidth;
      let vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
      /* 画面の行から開いた小窓は、下の帯の上で止めます（帯のほうが手前なので、かかると
         OK が帯の下に隠れた）。紙の中から開いたものは紙が帯を覆っているので、画面の下まで。 */
      const bar = document.getElementById("tabbar");
      if (bar && !anchor.closest("#sheet-root") && !document.documentElement.classList.contains("kb-open")) {
        const t = bar.getBoundingClientRect().top;
        if (t > 0 && t < vh) vh = t;
      }
      /* 紙の足もと（保存）は隠さない——決めたらそのまま押せる。入りきらない背の高いものだけ、かぶってよい。 */
      const foot = vw < 640 && !document.documentElement.classList.contains("kb-open") && anchor.closest(".sheet") && anchor.closest(".sheet").querySelector(".sheet-foot");
      if (foot) {
        const t = foot.getBoundingClientRect().top;
        if (t > 0 && t < vh && pop.scrollHeight <= t - 16) vh = t;
      }
      const w = Math.min(pop.offsetWidth, vw - 16);
      const want = (near != null ? near < vw / 2 : side === "left") ? r.left : r.right - w;   // near … 押さえた指の横の位置（指のある側へ）
      pop.style.left = `${Math.round(Math.max(8, Math.min(want, vw - 8 - w)))}px`;
      /* 口の上にも下にも入りきらない背の高いもの（時刻の小窓）は、口に重なってもいいので
         画面の中に全部出す（中で送らせると、下の行が隠れた）。 */
      const below = vh - r.bottom - 12, above = r.top - 12;
      pop.style.maxHeight = `${Math.round(vh - 16)}px`;
      const h = pop.offsetHeight;
      /* 電話の紙の中から開いて口の下に入りきらないものは、上へ逃がさず画面の下に寄せる（口に重なってよい）。
         片手の指が届く。 */
      const thumb = vw < 640 && !!anchor.closest("#sheet-root");
      const up = h > below && above > below && !thumb;
      let top = up ? Math.round(r.top - 4 - h) : Math.round(r.bottom + 4);
      top = Math.max(8, Math.min(top, Math.round(vh - 8 - h)));
      pop.classList.toggle("is-up", up);
      pop.style.top = `${top}px`;
      pop.style.setProperty("--pop-top", `${top}px`);
      pop.style.transformOrigin = originOf() || pop.style.transformOrigin;
    };
    /* 押した札の ＞（中の最後の絵、無ければ札のまん中）からふくらみ、閉じるときは同じ点へ
       縮んで帰る。 */
    function originOf() {
      if (at) return `${Math.round(at.x - parseFloat(pop.style.left))}px ${Math.round(at.y - parseFloat(pop.style.top))}px`;
      if (!anchor.isConnected) return "";
      if (near != null) return `${Math.round(near - parseFloat(pop.style.left))}px ${pop.classList.contains("is-up") ? "100%" : "0"}`;
      const marks = anchor.querySelectorAll("svg");
      const g = (marks.length ? marks[marks.length - 1] : anchor).getBoundingClientRect();
      if (!g.width && !g.height) return "";
      const ox = g.left + g.width / 2 - parseFloat(pop.style.left);
      const oy = g.top + g.height / 2 - parseFloat(pop.style.top);
      return `${Math.round(ox)}px ${Math.round(oy)}px`;
    }
    place();
    /* 開いた拍に鍵盤（値段の盤も）が引っこむと、口のある紙ごと下がる。着くまで口に付いて動く。見える高さは遅れて戻るので、それも見る。 */
    const till = performance.now() + 1200, seen = () => (window.visualViewport || {}).height;
    let vh0 = seen();
    const ride = () => {
      if (gone || at || !anchor.isConnected) return;
      const n = anchor.getBoundingClientRect(), v = seen();
      if (n.width && (Math.abs(n.top - r.top) >= 1 || v !== vh0)) { r = n; vh0 = v; place(); }
      if (performance.now() < till) requestAnimationFrame(ride);
    };
    if (sheetEl) requestAnimationFrame(ride);
    requestAnimationFrame(() => {
      if (gone) return;
      pop.classList.add("is-open");
      /* 打っている欄からは奪わない（候補の小窓）。指の端末は欄へ入れず、小窓そのものへ（紙と同じ）。 */
      const a = document.activeElement;
      if (pop.contains(a) || typingField(a)) return;
      const to = !("ontouchstart" in window) && (pop.querySelector('[aria-pressed="true"]:not(:disabled), [aria-checked="true"]:not(:disabled)') || focusableIn(pop)[0]);
      if (to) to.focus({ preventScroll: true });
      else { pop.tabIndex = -1; pop.focus({ preventScroll: true }); }
    });
    return { el: pop, close, place };
  }
  /** 開いている小窓を全部閉じる（画面を移るとき。帯は覆いより手前なので、覆いが受けない）。 */
  function closePops() { pops.slice().reverse().forEach((c) => c()); }

  /** 「⋯」の中身を、押した ⋯ のすぐ下に縦に並べる。選ぶか外を押すと閉じる。
      { head } は題の一行（何についてか、口から分からないときだけ）。{ cells } は横に並ぶ近い選択肢（日の送り先・三つから一つ。五つまで。
      字と小さな添え書きか、絵と字。on は、いまのもの）。 */
  function popMenu(anchor, items, at, row, near) {   // row … 行の小窓。出ているあいだ、その行を沈めておく
    const p = popOver(anchor, { role: "menu", side: at ? "left" : "right", at, near, onClose: row && (() => row.classList.remove("has-menu")) });
    if (row) row.classList.add("has-menu");
    const wire = (b, it) => b.addEventListener("click", () => {
      KN.motion.fire("select");
      p.close();
      it.onPick();
    });
    (items || []).forEach((it, i, all) => {
      if (it.head) { p.el.append(node(html`<p class="note-pop-head">${it.head}</p>`)); return; }
      if (it.cells) {
        const box = node(html`<div class="note-pop-cells ${i ? "has-line" : ""}" role="group"></div>`);
        it.cells.forEach((c) => {
          const b = node(html`<button class="note-pop-item is-cell" role="${c.on == null ? "menuitem" : "menuitemradio"}" ${c.on == null ? "" : KN.util.raw(`aria-checked="${!!c.on}"`)}>${c.icon ? icon(c.icon) : ""}<span>${c.label}</span>${c.sub ? html`<small>${c.sub}</small>` : ""}</button>`);
          wire(b, c);
          box.append(b);
        });
        p.el.append(box);
        return;
      }
      const label = typeof it.label === "function" ? it.label() : it.label, cut = i && (it.line || (it.danger && !all[i - 1].danger));   // 組の境（line）と、消す行の前に一本
      const b = node(html`
        <button class="note-pop-item ${it.danger ? "is-danger" : ""} ${cut ? "has-line" : ""}" role="menuitem">${it.icon ? icon(it.icon) : ""}<span class="note-pop-main"><span>${label}</span>${it.sub ? html`<small class="note-pop-sub">${it.sub}</small>` : ""}</span></button>`);
      wire(b, it);
      p.el.append(b);
    });
    p.place();
    return p;
  }

  /** 行の小窓（desk の段6）：右クリックと、長押しで持ち上げてその場で離したとき（openRowMenu）。items() は開くたびに
      組む（★の向きがいまの姿に合うように）。右クリックはマウス・トラックパッドだけ（iPad も）。指の長押しの
      contextmenu（Android）は持ち上げる側に任せる。 */
  const FINE = window.matchMedia ? window.matchMedia("(any-pointer: fine)") : null;
  const MENUS = new WeakMap();
  function rowMenu(el, items) {
    MENUS.set(el, items);
    KN.feel.grip(el, null, true);
    el.addEventListener("contextmenu", (e) => {
      if (e.defaultPrevented) return;   // 中の釦（丸・時刻）が自分の小窓を出した
      if (e.pointerType === "touch" || e.pointerType === "pen" || !FINE || !FINE.matches) return;
      const sel = window.getSelection && window.getSelection();
      if (sel && !sel.isCollapsed && el.contains(sel.anchorNode)) return;   // 選んだ字はブラウザの小窓で写す
      const list = items();
      if (!list.length) return;   // 出すものが無ければ（写しの端末ほか）ブラウザの小窓
      e.preventDefault();
      /* キーボードの「メニュー」キーは点を持たない（0,0）——そのときは行の下に。 */
      const at = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : null;
      popMenu(el, list, at, el);
    });
  }
  /* 指の載った所。幅いっぱいの行の小窓は、指のある側へ寄せて出す（左を押さえて右の端に出ると、手が渡れない）。 */
  let downX = null;
  window.addEventListener("pointerdown", (e) => { if (e.isPrimary) downX = e.pointerType === "mouse" ? null : e.clientX; }, { capture: true, passive: true });
  /** 長押しで持ち上げて、動かさずにいる行（reorder の onStill・時間割・ノートの行）：その行の小窓を行の下に。
      held … 指はまだ載っている。返すのは小窓（出すものが無ければ null）。 */
  function openRowMenu(el, held) {
    if (!el.isConnected) return null;   // 押さえているあいだに組み直された行
    for (let n = el; n; n = n.parentElement) {
      const f = MENUS.get(n);
      if (!f) continue;
      const list = f();
      if (!list.length) return null;
      /* 指を離したあとの click が、出たばかりの小窓の覆いに当たって閉じる。それを一度だけ食べる。 */
      const ENDS = ["pointerup", "pointercancel"], up = (e) => {   // 取り上げられた指（pointercancel）には click は来ない
        ENDS.forEach((t) => window.removeEventListener(t, up, true));
        if (e.type === "pointerup") KN.motion.eatClick();
      };
      if (held) ENDS.forEach((t) => window.addEventListener(t, up, true)); else KN.motion.eatClick();
      return popMenu(n, list, null, n, downX);
    }
    return null;
  }

  /** 運ばない一覧の長押し：box の中の、rowMenu を持つ行を指で押さえたままでいると小窓が出て、そのままなぞって選べる（運ぶ一覧は
      reorder.js・時間割が受ける）。早く離したぶんは、押した長さを入力の時刻（timeStamp）で測って開く——重い拍に普通の押しが
      長押しに化けない。動いたら送りに譲る。丸は自分の長押しを持つ。 */
  const HOLDS = new WeakSet();   // 自分で受ける器（中の器が受けた指は、外の器は受けない）
  /** 長押しをよそ（運ぶ手つき）が受ける行。外の器の holdMenu は、この行に時計を回さない。 */
  const ownHold = (el) => HOLDS.add(el);
  function holdMenu(box) {
    HOLDS.add(box);
    const { HOLD, HOLD_SLOP, PEEK } = KN.gesture, picking = (e) => KN.util.selecting(e);
    let d = null, tm = 0;
    const stop = () => { clearTimeout(tm); d = null; };
    KN.motion.holdable(box);
    box.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" || !e.isPrimary) return;
      stop();
      if (KN.motion.rolling(e.target)) return;
      for (let n = e.target; n !== box; n = n.parentElement) if (!n || HOLDS.has(n)) return;
      const tick = e.target.closest(".check");
      let row = tick && !MENUS.has(tick) ? null : e.target;   // 丸は、自分の小窓を持つときだけ
      while (row && row !== box && !MENUS.has(row)) row = row.parentElement;
      if (!row || !MENUS.has(row)) return;
      d = { row, x: e.clientX, y: e.clientY, t: e.timeStamp };
      tm = setTimeout(() => {
        if (!row.isConnected) { stop(); return; }   // 器ごと外れると、離した知らせはここへ来ない（短く押しただけの指で小窓が開く）
        haptic();
        tm = setTimeout(() => {
          const p = d && !picking(e) && openRowMenu(row, true);
          if (p) { stop(); slideMenu(p.el, e.pointerId); }
        }, PEEK);
      }, HOLD);
    });
    box.addEventListener("pointermove", (e) => { if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > HOLD_SLOP) stop(); });
    box.addEventListener("pointerup", (e) => {
      const row = d && e.timeStamp - d.t >= HOLD && d.row;
      stop();
      if (row && !picking(e)) openRowMenu(row);
    });
    ["pointercancel", "pointerleave"].forEach((k) => box.addEventListener(k, stop));
  }

  /** 一つの釦・札の長押し（マウスは右クリック）：その物にできることの小窓。押したときの働きは今のまま。 */
  function pressMenu(el, items) { rowMenu(el, items); holdMenu(el); }
  /** 升目（暦の日）の長押し：box の中の sel を押さえると items(升)。升ごとの見張りは、はじめて押さえたときに付ける（月は42升）。 */
  function pressMenus(box, sel, items) {
    rowMenus(box, sel, items);
    holdMenu(box);
  }
  /** 右クリックと、よそ（並べ替え・運ぶ）が受ける長押しのぶんだけ。 */
  function rowMenus(box, sel, items) {
    KN.feel.grip(box, sel, true);
    box.addEventListener("pointerdown", (e) => {
      const c = e.target.closest && e.target.closest(sel);
      if (c && box.contains(c) && !MENUS.has(c)) rowMenu(c, () => items(c));
    }, true);
  }
  /** ‹ を押さえると、来た道の一覧（近い順。純正の戻る釦と同じ）。選べば、そこまで一度に戻る。way() … [{ label, onPick }]。 */
  const wayBack = pressMenu;

  /** 開いた指を離さずに選ぶ（純正の小窓と同じ）：なぞれば下の行が濃くなり、離した行に決まる。どの行にも乗らずに離せば、
      開いたまま。id … その指の pointerId。from … 開いた小窓の中で触れた行（行から行へ滑らせられる）。 */
  function slideMenu(pop, id, from) {
    let on = null;
    const mark = (b) => {
      if (b === on) return;
      if (on) on.classList.remove("is-over");
      if (b) { b.classList.add("is-over"); if (b !== from) haptic(); }
      on = b;
    };
    /* この指はもう小窓のもの：後ろの物（紙を引く・日をめくる・送る）には動きを渡さない。 */
    const move = (e) => {
      if (e.pointerId !== id) return;
      e.stopPropagation();
      const q = document.elementFromPoint(e.clientX, e.clientY), b = q && q.closest(".note-pop-item");
      mark(b && pop.contains(b) ? b : null);
    };
    pop.classList.add("is-traced");
    mark(from);
    const still = (e) => { if (e.cancelable) e.preventDefault(); if (e.type === "touchmove") e.stopPropagation(); };   // touchend は、あとの click を出させないため
    /* 指は touchend で決める：写真を選ぶ・写すは、iPhone では touchend か click の中でしか動かない。 */
    const end = (e) => {
      if (e.pointerType === "touch" && e.type === "pointerup") return;
      if (e.type === "touchend") still(e);
      HAND.forEach(([t, f]) => document.removeEventListener(t, f, true));
      KN.motion.eatClick();
      const b = on;
      mark(null);
      pop.classList.remove("is-traced");
      if (b && !/cancel/.test(e.type)) b.click();
    };
    const HAND = [["pointermove", move], ["touchmove", still], ["pointerup", end], ["touchend", end], ["pointercancel", end], ["touchcancel", end]];
    HAND.forEach(([t, f]) => document.addEventListener(t, f, { capture: true, passive: false }));
  }
  /* 小窓の口（⋯・値の行。aria-haspopup="menu"）は、押さえたままでも開く。開き方は、どれも自分の click のまま。＋は自分の
     手つきを持つ（app.js の holdAdd）。 */
  document.addEventListener("pointerdown", (e) => {
    const b = e.isPrimary && !e.button && e.target.closest && e.target.closest('[aria-haspopup="menu"]:not(.add-fab)');
    if (!b || b.disabled || (b.matches(".set-row") && !e.target.closest(".set-pick"))) return;   // 設定の行は、値の所だけ（送る前に休めた指で開かない）
    const { PEEK, HOLD_SLOP } = KN.gesture, WATCH = ["pointermove", "pointerup", "pointercancel"];
    const off = () => { clearTimeout(tm); WATCH.forEach((t) => document.removeEventListener(t, watch, true)); };
    const watch = (ev) => {
      if (ev.pointerId === e.pointerId && (ev.type !== "pointermove" || Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > HOLD_SLOP)) off();
    };
    const tm = setTimeout(() => {
      off();
      const n = pops.length;
      b.click();
      if (pops.length > n) slideMenu(popEls[popEls.length - 1], e.pointerId);
    }, PEEK);
    WATCH.forEach((t) => document.addEventListener(t, watch, true));
  }, { capture: true, passive: true });

  /** 一件の記録を消す「⋯」の一行（roadmap-unify の U11）。確かめずに消し、「元に戻す」だけ付ける。
      remove() は store の remove* と同じく、戻す関数を返す。sheet() はその紙、after() は描き直し。
      確かめの紙を出すのは、まとめて消す・戻せない・設定の奥だけ（docs/look.md の「消すとき」）。 */
  function delMenu(remove, { sheet, after } = {}) {
    return [{ id: "delete", label: "削除", icon: "trash", danger: true, onPick: () => {
      const undo = remove();
      /* さっき消したもの（store の keepGone）。 */
      if (KN.store.keepGone) KN.store.keepGone(undo);
      if (sheet) sheet().close();
      if (after) after();
      toast("削除しました", { action: { label: "元に戻す", onClick: () => { undo(); if (after) after(); } } });
    } }];
  }

  /* ---------------- 日を選ぶ暦（小窓） ----------------

     押したところに出る、一か月の暦。端末の日付欄は iPhone で
     `showPicker()` に応えず、手で開くと画面が上へずれる。
     欄に focus しないので、キーボードの扱いも画面のずれも起きない。週は月曜はじまり
     （`WEEKDAY_COLS`）。日を押すと onPick(日付キー) で閉じる。 */
  /* 今日は色だけで言わない：頭に「今日は◯月◯日（曜）」、その日の升は輪と「今日」の字。
     min より前の日は押せない（見直しの紙が渡す）。 */
  /* chips … 暦の上の札（[{ id: 日付キー or "", label }]。用事の紙の 今日・明日・明後日・なし）。押せば一拍点いて閉じ、
     onPick(id)。札と暦を一つの小窓に（二手で済む）。 */
  function popCalendar(anchor, { value, month, label = "日付", min, chips, onPick, onClose } = {}) {
    const U = KN.util;
    const today = U.todayKey();
    const td = U.dayDate(today);
    const sel = value || "";
    const p = popOver(anchor, { side: "left", label, cls: "is-cal", onClose });
    const box = node(html`<div class="pop-cal">${chips ? html`<div class="pop-cal-chips"></div>` : ""}</div>`);
    const now = node(html`<button type="button" class="pop-cal-now js-now">今日は ${`${td.getMonth() + 1}月${td.getDate()}日（${U.WEEKDAYS[td.getDay()]}）`}</button>`);
    const board = calBoard({ ym: (sel || month || today).slice(0, 7), here: sel, min, mid: now, day: (key, n, wd) => {
      const isToday = key === today;
      const b = node(html`
        <button type="button" class="pop-cal-day ${isToday ? "is-today" : ""}" ${min && key < min ? "disabled" : ""}
                aria-pressed="${String(key === sel)}" data-day="${key}" data-load="${KN.plan.calLoad(key)}"
                data-wd="${U.inkOf(key) || wd > 5 ? (wd + 1) % 7 : 0}" ${isToday || key === sel ? html`data-ink="${U.inkOf(key)}"` : ""}
                ${isToday ? html`aria-label="今日 ${String(n)}日"` : ""}>${String(n)}${isToday ? html`<small>今日</small>` : ""}</button>`);
      b.addEventListener("click", () => { haptic(); p.close(); if (onPick) onPick(key); });
      return b;
    } });
    now.addEventListener("click", () => board.to(today.slice(0, 7)));   // 「今日は…」を押せば今日の月へ戻る
    if (chips) {
      const host = box.querySelector(".pop-cal-chips");
      const lay = (on) => chipRow(host, chips, { activeId: on, onPick: (id) => {
        lay(id);
        haptic();
        setTimeout(() => { p.close(); if (onPick) onPick(id); }, KN.motion.ms("--m-state"));
      } });
      lay(sel);
    }
    box.append(board.el);
    p.el.append(box);
    p.place();
    return p;
  }

  /** 月の盤（小窓の中身）：頭の題を押すと一段引き（月の一覧 → 年の一覧）、升を押すと一段寄る。隣へは、指で横に払うか ‹ › で
      面が滑ってくる（純正の日付の小窓と同じ）。面を替えても高さは変えない（css の `.mp-pane`）。popCalendar と daily の題の小窓が使う。
      ym … はじめの月、level … "day"｜"month"、here … いまの日付キー、min … これより前は押せない、day(key, n, 列) … 日の升、
      mid … 題の下に置く一枚。返すのは { el, to(ym) }。 */
  function calBoard({ ym, level = "day", here = "", min = "", day, mid }) {
    const U = KN.util, today = U.todayKey(), two = (n) => String(n).padStart(2, "0");
    const of = (key) => ({ y: +key.slice(0, 4), m: +key.slice(5, 7) }), dozen = (y) => Math.floor(y / 12) * 12;
    let at = { ...of(ym), level };
    const el = node(html`
      <div class="cal-board">
        <div class="mp-head">
          <button type="button" class="icon-btn js-prev">${icon("chevron-left")}</button>
          <button type="button" class="mp-year js-up"><span class="js-ym"></span>${icon("chevron", "mp-up-i")}</button>
          <button type="button" class="icon-btn js-next">${icon("chevron")}</button>
        </div>
        <div class="mp-pane js-pane"></div>
      </div>`);
    const pane = el.querySelector(".js-pane"), up = el.querySelector(".js-up"), arrows = [el.querySelector(".js-prev"), el.querySelector(".js-next")];
    if (mid) pane.before(mid);

    /* ---- 面 ---- */
    const cell = (label, key, off, to) => {   // key … その升が指す年か月（"2026"・"2026-12"）
      const c = node(html`<button type="button" class="mp-cell ${here.startsWith(key) ? "is-here" : ""} ${today.startsWith(key) ? "is-now" : ""}" ${off ? "disabled" : ""}>${label}</button>`);
      c.addEventListener("click", () => { KN.motion.fire("select"); zoom(to, 1); });
      return c;
    };
    function faceOf(a) {
      const grid = node(html`<div class="mp-grid"></div>`), from = a.level === "year" ? dozen(a.y) : 1;
      if (a.level !== "day") {
        for (let i = from; i < from + 12; i++) {
          const key = a.level === "year" ? `${i}` : `${a.y}-${two(i)}`;
          grid.append(cell(a.level === "year" ? `${i}` : `${i}月`, key, !!min && key < min.slice(0, key.length), a.level === "year" ? { ...a, y: i, level: "month" } : { ...a, m: i, level: "day" }));
        }
        return grid;
      }
      const lead = (new Date(a.y, a.m - 1, 1).getDay() + 6) % 7;
      grid.classList.add("is-day");
      for (let i = 0; i < lead; i++) grid.append(node(html`<span class="mp-blank"></span>`));
      for (let n = 1, last = new Date(a.y, a.m, 0).getDate(); n <= last; n++) grid.append(day(`${a.y}-${two(a.m)}-${two(n)}`, n, (lead + n - 1) % 7));
      return grid;
    }
    /* 曜日の行は、月をめくっても動かない（日の面のあいだだけ居る）。 */
    const wds = node(html`<div class="mp-grid is-day mp-wds" aria-hidden="true"></div>`);
    U.WEEKDAY_COLS.forEach((wd) => wds.append(node(html`<span class="mp-wd ${wd === 0 ? "is-sun" : wd === 6 ? "is-sat" : ""}">${U.WEEKDAYS[wd]}</span>`)));
    function head() {
      if (at.level === "day") pane.prepend(wds); else wds.remove();
      const { level: l, y, m } = at, from = dozen(y), unit = l === "day" ? "月" : l === "month" ? "年" : "12年";
      up.firstElementChild.replaceChildren(...(l === "day" ? [node(html`<small>${y}年</small>`), `${m}月`] : [l === "month" ? `${y}年` : `${from}–${from + 11}年`]));
      up.disabled = l === "year";
      up.setAttribute("aria-label", l === "day" ? `${y}年${m}月（月を選択）` : l === "month" ? `${y}年（年を選択）` : `${from}年から${from + 11}年`);
      arrows[0].setAttribute("aria-label", `前の${unit}`);
      arrows[1].setAttribute("aria-label", `次の${unit}`);
    }

    /* ---- 替える ---- */
    let cur = faceOf(at), next = null, side = 0, gone = null;
    pane.append(cur);
    head();
    /** 滑っている途中なら、着いたことにする。 */
    const land = () => { if (!gone) return; gone.remove(); gone = null; cur.getAnimations().forEach((x) => x.finish()); };
    /** 一段寄る（dir 1）・引く（-1）。 */
    function zoom(to, dir) {
      land();
      at = to;
      const f = faceOf(at);
      f.classList.add(dir > 0 ? "is-in" : "is-out");
      cur.replaceWith(f);
      cur = f;
      head();
    }
    const beside = (k) => { const n = at.level === "day" ? at.y * 12 + at.m - 1 + k : 0; return at.level === "day" ? { ...at, y: Math.floor(n / 12), m: (n % 12) + 1 } : { ...at, y: at.y + (at.level === "month" ? k : k * 12) }; };
    const drop = () => { if (next) next.remove(); next = null; side = 0; };
    /** 隣（k＝1 次・-1 前）の面を横に置く。 */
    const bring = (k, to) => { if (side === k) return; drop(); side = k; next = faceOf(to); next.style.translate = `${k * 100}% 0`; pane.append(next); };
    /** 隣へ替わる。from … 指がもう引いたぶん（px）、v … 離した速さ。中身は離した拍にもう隣の月で、前の面だけが滑って出る。 */
    function turn(k, to, from = 0, v = null) {
      land();
      bring(k, to);
      const old = cur, w = pane.clientWidth;
      cur = next; next = null; side = 0;
      at = to;
      head();
      cur.style.translate = "";
      if (KN.motion.still() || !w) { old.remove(); return; }
      const m = KN.motion.glide(-k * w - from, v || 0, { span: w, base: v == null ? KN.motion.ms("--m-nav") : 0 }), opt = { duration: m.ms, easing: m.ease };
      gone = old;
      old.inert = true;
      pane.append(old);   // 並びの先頭は、いつもいまの面
      cur.animate([{ translate: `${from + k * w}px 0` }, { translate: "0 0" }], opt);
      old.animate([{ translate: `${from}px 0` }, { translate: `${-k * w}px 0` }], { ...opt, fill: "forwards" }).onfinish = () => { if (gone === old) land(); };
    }
    const step = (k) => { KN.motion.fire("select"); turn(k, beside(k)); };
    arrows[0].addEventListener("click", () => step(-1));
    arrows[1].addEventListener("click", () => step(1));
    up.addEventListener("click", () => { KN.motion.fire("select"); zoom({ ...at, level: at.level === "day" ? "month" : "year" }, -1); });

    /* ---- 指 ---- */
    let g = null;
    const lay = (dx) => { cur.style.translate = `${dx}px 0`; next.style.translate = `calc(${side * 100}% + ${dx}px) 0`; };
    pane.addEventListener("pointerdown", (e) => {
      if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
      land();
      g = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, dx: 0, v: 0, lx: e.clientX, lt: e.timeStamp };
    });
    pane.addEventListener("pointermove", (e) => {
      if (!g || e.pointerId !== g.id) return;
      const mx = e.clientX - g.x, my = e.clientY - g.y, { AXIS } = KN.gesture;
      if (!g.on) {
        if (Math.abs(mx) < AXIS && Math.abs(my) < AXIS) return;
        if (Math.abs(my) >= Math.abs(mx)) { g = null; return; }
        g.on = true;
        KN.motion.take(pane, g.id);
      }
      if (e.timeStamp > g.lt) { g.v = (e.clientX - g.lx) / (e.timeStamp - g.lt); g.lx = e.clientX; g.lt = e.timeStamp; }
      g.dx = mx;
      const k = mx < 0 ? 1 : -1;
      bring(k, beside(k));
      lay(mx);
    });
    const up1 = (e) => {
      if (!g || e.pointerId !== g.id) return;
      const { on, dx, v } = g, w = pane.clientWidth, { FLING_V, FLING_MIN } = KN.gesture;
      g = null;
      if (!on) return;
      KN.motion.eatClick();
      const k = dx < 0 ? 1 : -1, fling = Math.abs(v) > FLING_V && Math.abs(dx) >= FLING_MIN && v * dx > 0;
      if (e.type === "pointerup" && (fling || Math.abs(dx) > w / 2)) { KN.motion.fire("select"); turn(k, beside(k), dx, v); return; }
      const m = KN.motion.glide(-dx, v, { span: w }), opt = { duration: m.ms, easing: m.ease }, n = next;
      cur.style.translate = "";
      cur.animate([{ translate: `${dx}px 0` }, { translate: "0 0" }], opt);
      next = null; side = 0;
      n.animate([{ translate: `${dx + k * w}px 0` }, { translate: `${k * w}px 0` }], { ...opt, fill: "forwards" }).onfinish = () => n.remove();
    };
    pane.addEventListener("pointerup", up1);
    pane.addEventListener("pointercancel", up1);

    /** その月へ（いま日の面に居ればその向きから滑り、月・年の一覧からは寄る）。 */
    const to = (key) => {
      const a = { ...of(key), level: "day" }, d = (a.y - at.y) * 12 + a.m - at.m;
      if (at.level !== "day") zoom(a, 1); else if (d) turn(d > 0 ? 1 : -1, a);
    };
    return { el, to };
  }

  /* ---------------- 回すドラム（年・月・日、時・分） ----------------

     手作りのドラムは、どれもこれで止める。指で回すぶんは自分で送る：離した勢いから止まる行を先に決め、
     そこへぴったり減速する（純正の車輪と同じ）。ブラウザの送りに任せると、行の途中で止まってから寄り直す
     二段になる。CSS の `scroll-snap-type: y mandatory` は使わない——iPhone では一払いの勢いが次の目で止まり、送りが少ない。
     送りは 1px きざみなので、端数と端の向こう（ゴム）は行の `translate`（--wheel-off）で。

     マウスの輪・トラックパッド・押した行へ回す送りはブラウザのまま：止まってから、いちばん近い行へ寄せる。
     寄せ（smooth）が scroll を一つも出さずに消えることがあるので、動きが絶えたら確かめ、まだ途中ならその場で行へ置く。 */
  /* 行をまたぐ音（「カチッ」）。iPhone の Safari は震えを出せないので、
     純正のドラムの手ざわりを音で。
     音の作りと場は motion.js の SOUNDS（出来事 turn）。
     音の口は指で触れたときに開ける（iPhone は触れる前の音を出さない）。 */

  /** onLand … 指で回した車輪が行に着いた拍（着く前にほかを押したら、その拍に行き先へ着く——「保存」が途中の値を拾わない）。 */
  function drum(el, rowH, onLand) {
    const THROW = 380, BEND = 3.5, STRETCH = 60;   // 勢いの届く長さ（ms）・減速の曲がり・端のゴム（px）
    let touching = false;
    let t = 0;
    let row = -1;
    let live = false;   // 指で回しているあいだ（開いたときの位置合わせでは鳴らさない）
    let hand = null, raf = 0, x = 0, aim = 0, lim = 0, last = 0;
    const put = (to) => {
      const top = Math.max(0, Math.min(lim, Math.round(to)));
      x = to;
      if (top !== last) el.scrollTop = last = top;
      el.style.setProperty("--wheel-off", `${(top - to).toFixed(2)}px`);
    };
    const done = () => {
      raf = 0; touching = live = false;
      el.style.removeProperty("--wheel-off");
      window.removeEventListener("pointerdown", other, true);
      if (onLand && el.isConnected) onLand();
    };
    const land = () => { if (!raf) return; cancelAnimationFrame(raf); put(aim); done(); };
    function other(e) { if (!el.contains(e.target)) land(); }
    const spin = (v) => {
      aim = Math.max(0, Math.min(lim, Math.round((x + v * THROW) / rowH) * rowH));
      const d = aim - x, on = v * d > 0, bend = on ? BEND : 3, T = on ? Math.max(220, Math.min(1500, (BEND * d) / v)) : 240, t0 = performance.now();
      if (Math.abs(d) < 0.5) { put(aim); done(); return; }
      window.addEventListener("pointerdown", other, true);
      const step = () => {
        if (Math.abs(el.scrollTop - last) > 1) { done(); return; }   // ほかの口（「なし」・日を替えた）が置き直した
        const k = Math.min(1, (performance.now() - t0) / T);
        put(aim - d * (1 - k) ** bend);
        if (k < 1) raf = requestAnimationFrame(step); else done();
      };
      raf = requestAnimationFrame(step);
    };
    const settle = (force) => {
      if (touching) return;
      const to = Math.round(el.scrollTop / rowH) * rowH;
      if (Math.abs(el.scrollTop - to) <= 0.5) { live = false; return; }
      if (force) { el.scrollTop = to; live = false; return; }
      el.scrollTo({ top: to, behavior: KN.motion.smooth() });
      t = setTimeout(() => settle(true), 400);
    };
    const later = () => { clearTimeout(t); t = setTimeout(settle, 90); };
    el.addEventListener("touchstart", (e) => {
      KN.motion.wakeSound();
      if (hand) return;
      clearTimeout(t);
      const y = e.touches[0].clientY, spun = !!raf;
      if (spun) cancelAnimationFrame(raf);           // 回っている車輪は、触れれば止まる
      else { x = last = Math.round(el.scrollTop); lim = el.scrollHeight - el.clientHeight; }
      raf = 0; touching = live = true;
      hand = { y, x, spun, far: false, log: [] };
    }, { passive: true });
    el.addEventListener("touchmove", (e) => {
      if (!hand) return;
      if (e.cancelable) e.preventDefault();
      const y = e.touches[0].clientY;
      if (!hand.far) { if (Math.abs(y - hand.y) < KN.gesture.AXIS) return; hand.far = true; hand.y = y; }
      const to = hand.x + hand.y - y, out = to < 0 ? to : Math.max(0, to - lim);
      put(out ? to - out + KN.motion.rubber(out, STRETCH) : to);
      hand.log.push([e.timeStamp, y]);
      if (hand.log.length > 6) hand.log.shift();
    }, { passive: false });
    const up = (e) => {
      if (!hand || e.touches.length) return;
      const { far, spun, log } = hand, z = log[log.length - 1], a = log.find(([at]) => z[0] - at < 100);
      hand = null;
      KN.motion.wakeSound();
      if (far || spun) KN.motion.eatClick();         // 止めただけ・回しただけの指で、押した行へ回さない
      spin(z && z[0] > a[0] && e.timeStamp - z[0] < 60 ? (a[1] - z[1]) / (z[0] - a[0]) : 0);
    };
    el.addEventListener("touchend", up, { passive: true });
    el.addEventListener("touchcancel", up, { passive: true });
    el.addEventListener("scroll", () => {
      /* 行をまたぐたびに、かちっと（音と、震えの出せる端末では震え）。 */
      const i = Math.round(el.scrollTop / rowH);
      if (i !== row) { if (live && row >= 0) KN.motion.fire("turn"); row = i; }
      later();
    }, { passive: true });
    return el;
  }

  /** ドラムの一列（年・月・日、時・分）。止まった行の値（数）を onSettle(v) へ渡す。 */
  function wheelCol(fmt, colLabel, onSettle) {
    const ROW = KN.gesture.WHEEL_ROW;
    const el = drum(node(html`<div class="note-wheel" role="listbox" aria-label="${colLabel}" tabindex="0"></div>`), ROW, () => settle());
    let idx = -1;
    let t = 0;
    const fill = (vals) => {
      el.innerHTML = "";
      idx = -1;
      vals.forEach((v) => el.append(node(html`<div class="note-wheel-row" role="option" data-v="${v}">${fmt(v)}</div>`)));
    };
    const mark = (i) => {
      if (i === idx) return;
      const rows = el.children;
      if (rows[idx]) rows[idx].removeAttribute("aria-selected");
      idx = i;
      if (rows[idx]) rows[idx].setAttribute("aria-selected", "true");
    };
    const read = () => Math.max(0, Math.min(el.children.length - 1, Math.round(el.scrollTop / ROW)));
    const settle = () => {
      const i = read();
      mark(i);
      onSettle(Number(el.children[i].dataset.v));
    };
    el.addEventListener("scroll", () => {
      mark(read());
      clearTimeout(t);
      t = setTimeout(settle, 120);
    }, { passive: true });
    /* 押した行へ回す（指で回さなくても選べる）。 */
    el.addEventListener("click", (e) => {
      const r = e.target.closest(".note-wheel-row");
      if (!r) return;
      el.scrollTo({ top: [...el.children].indexOf(r) * ROW, behavior: KN.motion.smooth() });
    });
    const go = (v) => {
      const i = Math.max(0, [...el.children].findIndex((r) => Number(r.dataset.v) === v));
      el.scrollTop = i * ROW;
      mark(i);
    };
    return { el, fill, go, settle: () => { clearTimeout(t); settle(); } };
  }

  /** 年・月・日の三列。`base` は Date。`years` は [最初, 最後]。値は `value()`（{y, m, d}）。
      ノートの「作った日」・daily の期間の書き出し・目標日が使う。 */
  function dateDrums(base, { years: span, label = "日付" } = {}) {
    const y0 = span ? span[0] : Math.min(1990, base.getFullYear());
    const y1 = span ? span[1] : Math.max(new Date().getFullYear(), base.getFullYear());
    const years = [];
    for (let y = y0; y <= y1; y++) years.push(y);
    const at = { y: base.getFullYear(), m: base.getMonth() + 1, d: base.getDate() };
    const daysIn = () => new Date(at.y, at.m, 0).getDate();
    const box = node(html`<div class="note-wheels" role="group" aria-label="${label}"></div>`);
    const set = (k) => (v) => { if (at[k] !== v) { at[k] = v; if (k !== "d") fitDays(); } };
    const yc = wheelCol((v) => KN.util.figure(v, "年"), "年", set("y"));
    const mc = wheelCol((v) => KN.util.figure(v, "月"), "月", set("m"));
    const dc = wheelCol((v) => KN.util.figure(v, "日"), "日", set("d"));
    yc.fill(years);
    mc.fill([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    let dn = 0;
    function fitDays() {
      const n = daysIn();
      if (n === dn) return;
      dn = n;
      at.d = Math.min(at.d, n);
      dc.fill(Array.from({ length: n }, (_, i) => i + 1));
      dc.go(at.d);
    }
    fitDays();
    box.append(yc.el, mc.el, dc.el);
    return {
      el: box,
      /** 中身が置かれて高さが決まってから、いまの日へ回す。 */
      go() { yc.go(at.y); mc.go(at.m); dc.go(at.d); },
      /** 回し終わりを待たずに閉じても、止まっている行で決める。 */
      value() { yc.settle(); mc.settle(); dc.settle(); return { ...at }; },
    };
  }

  /** ドラムの小窓の下の「OK」。閉じれば決まる（外を押すのと同じ）。「なし」は whenFields がこの左に足す。 */
  function okFoot(p) {
    const foot = node(html`<div class="when-foot"><button type="button" class="btn btn-primary when-ok">OK</button></div>`);
    foot.firstElementChild.addEventListener("click", () => { haptic(); p.close(); });
    return foot;
  }

  /** 日を選ぶドラムの小窓（日付キー）。決めるのは閉じたとき（外を押す・Escape）。
      期間の書き出しなどで使う。
      空の欄（value なし）は今日から回し、回さずに閉じても今日に決まる。 */
  function popDate(anchor, { value, label = "日付", years, onPick } = {}) {
    const U = KN.util;
    const key = value || U.todayKey();
    const [y, m, d] = key.split("-").map(Number);
    const dd = dateDrums(new Date(y, m - 1, d), { years, label });
    const p = popOver(anchor, {
      side: "left", label, cls: "is-pick is-wheel",
      onClose: () => {
        const v = dd.value();
        const next = `${v.y}-${String(v.m).padStart(2, "0")}-${String(v.d).padStart(2, "0")}`;
        if (next !== (value || "") && onPick) onPick(next);
      },
    });
    p.el.append(dd.el, okFoot(p));
    p.place();
    dd.go();
    return p;
  }

  /** 時刻を選ぶ車輪の小窓（"HH:MM"・時と1分きざみの分）。作りは popDate と同じで、決めるのは閉じたとき。
      空の欄はいまの時刻から回す。
      minutes（分か null）を渡すと、右に長さの輪が付く。値は onPick(時刻, 長さ)。「なし」は null。 */
  const SPANS = [0, 5, 10, 15, 20, 25, 30, 40, 45, 50, 60, 75, 90, 105, 120, 150, 180, 210, 240, 270, 300, 360, 420, 480, 540, 600, 660, 720];
  function popTime(anchor, { value, label = "時刻", cls = "", minutes, onPick } = {}) {
    const U = KN.util, long = minutes !== undefined, was = Number(minutes) || 0;
    const key = U.isTime(value) ? value : U.nowTime();
    const at = { h: Number(key.slice(0, 2)), m: Number(key.slice(3, 5)), len: was };
    const box = node(html`<div class="note-wheels ${long ? "is-long" : "is-time"}" role="group" aria-label="${label}"></div>`);
    const hc = wheelCol((v) => U.figure(v, "時"), "時", (v) => { at.h = v; });
    const mc = wheelCol((v) => U.figure(String(v).padStart(2, "0"), "分"), "分", (v) => { at.m = v; });
    const lc = long && wheelCol((v) => (v ? [v >= 60 ? U.figure(Math.floor(v / 60), "時間") : "", v % 60 ? U.figure(v % 60, "分") : ""] : "なし"), "長さ", (v) => { at.len = v; });
    hc.fill(Array.from({ length: 24 }, (_, i) => i));
    mc.fill(Array.from({ length: 60 }, (_, i) => i));
    if (lc) lc.fill([...new Set([...SPANS, was])].sort((a, b) => a - b));   // 輪に無い長さを持っていれば、それも一行
    box.append(...[hc, mc, lc].filter(Boolean).map((c) => c.el));
    if (lc) box.prepend(node(html`<span class="note-wheels-cap" aria-hidden="true">長さ</span>`));   // 「なし・5分」が分の続きに見えない
    const p = popOver(anchor, {
      side: "left", label, cls: `is-pick is-wheel ${cls}`,
      onClose: () => {
        hc.settle(); mc.settle(); if (lc) lc.settle();
        const next = `${String(at.h).padStart(2, "0")}:${String(at.m).padStart(2, "0")}`;
        if ((next !== (value || "") || at.len !== was) && onPick) onPick(next, at.len || null);
      },
    });
    p.el.append(box, okFoot(p));
    p.place();
    hc.go(at.h);
    mc.go(at.m);
    if (lc) lc.go(at.len);
    return p;
  }

  /** 今日・昨日・12/14(月)（年は書かない——車輪の幅に収める）。 */
  function dayWord(key) {
    const U = KN.util;
    const n = U.daysUntil(key);
    if (n === 0 || n === -1) return U.formatDay(key);
    const d = U.dayDate(key);
    return `${d.getMonth() + 1}/${d.getDate()}(${"日月火水木金土"[d.getDay()]})`;
  }
  /** 一言に添える日時（今日 18:30・昨日 9:05・12/14(月) 21:00）。 */
  function stampText(when) {
    const d = new Date(when);
    if (isNaN(d.getTime())) return "";
    return `${dayWord(KN.util.dayKey(d))} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  /** 日と時刻をいっしょに回す小窓（日・時・分の三列）。済んだことの日時を直す口——買った日時ほか。
      日は今日から `days` 日前まで（先の日は出さない）。値は Date か ISO、onPick は Date。決めるのは閉じたとき。 */
  function popStamp(anchor, { value, label = "日時", days = 60, cls = "", onPick } = {}) {
    const U = KN.util;
    const v0 = value ? new Date(value) : new Date();
    const base = isNaN(v0.getTime()) ? new Date() : v0;
    const today = U.todayKey();
    const back = Math.max(0, -(U.daysUntil(U.dayKey(base)) || 0));
    const span = Math.max(days, back);
    const at = { n: -back, h: base.getHours(), m: base.getMinutes() };
    const stamp = (key, h, m) => `${key} ${h}:${m}`;
    const box = node(html`<div class="note-wheels is-stamp" role="group" aria-label="${label}"></div>`);
    const dc = wheelCol((v) => dayWord(U.shiftDay(today, v)), "日", (v) => { at.n = v; });
    const hc = wheelCol((v) => KN.util.figure(v, "時"), "時", (v) => { at.h = v; });
    const mc = wheelCol((v) => KN.util.figure(String(v).padStart(2, "0"), "分"), "分", (v) => { at.m = v; });
    dc.fill(Array.from({ length: span + 1 }, (_, i) => i - span));
    hc.fill(Array.from({ length: 24 }, (_, i) => i));
    mc.fill(Array.from({ length: 60 }, (_, i) => i));
    box.append(dc.el, hc.el, mc.el);
    const p = popOver(anchor, {
      side: "left", label, cls: `is-pick is-wheel ${cls}`,
      onClose: () => {
        dc.settle(); hc.settle(); mc.settle();
        const key = U.shiftDay(today, at.n);
        if (stamp(key, at.h, at.m) === stamp(U.dayKey(base), base.getHours(), base.getMinutes())) return;
        const d = U.dayDate(key);
        d.setHours(at.h, at.m, 0, 0);
        if (onPick) onPick(d);
      },
    });
    p.el.append(box, okFoot(p));
    p.place();
    dc.go(at.n);
    hc.go(at.h);
    mc.go(at.m);
    return p;
  }

  /* ---------------- 日付と時刻の欄 ----------------

     端末の日付欄・時刻欄は使わない（iPhone で `showPicker()` に応えず、手で開くと画面が上へずれる）。
     書き方は `<input type="hidden" class="input js-…" data-when="day|far|time" value="…">` のまま置いて、
     組んだあとに `whenFields(root)` を呼ぶ。見えるのは `.input` の形のボタンで、押すと
       day … 暦の小窓（popCalendar）／far … 年月日のドラム（popDate。目標日のような遠い日）／time … 車輪（popTime）。
     **値は隠した <input> に持つ**：紙を閉じたときの書きかけの保存（makeGuard）は欄の value しか見ないので、
     JS の変数に持つと日や時刻だけ変えて閉じた分が黙って落ちる。選んだら value を書いて
     `input`・`change` を投げる——`addEventListener("change")` も `.value` もそのまま動く。
     `data-clear` があれば小窓に「なし」（空へ戻す口）。
    time の `data-len="js-…の選択子"` … 長さ（分）も同じ車輪で決め、その隠した欄へ（字は「14:00〜15:30」）。 */
  const WHEN_EMPTY = { day: "--/--/--", far: "--/--/--", time: "--:--" };
  function whenText(kind, v) {
    const U = KN.util;
    if (!v) return WHEN_EMPTY[kind];
    if (kind === "time") return U.isTime(v) ? `${Number(v.slice(0, 2))}:${v.slice(3, 5)}` : v;
    const d = U.dayDate(v);
    if (!d) return v;
    /* 「今日」「昨日」だけでは何日か分からないので、言葉のあとに日付も添える（今日 10/7(水)）。 */
    const say = U.formatDay(v);
    return say.includes("/") ? say : `${say} ${d.getMonth() + 1}/${d.getDate()}(${U.WEEKDAYS[d.getDay()]})`;
  }
  function whenFields(root) {
    const own = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    root.querySelectorAll("input[data-when]").forEach((inp) => {
      if (inp.nextElementSibling && inp.nextElementSibling.classList.contains("when-btn")) return;
      const kind = inp.dataset.when;
      const label = inp.getAttribute("aria-label") || (kind === "time" ? "時刻" : "日付");
      const btn = node(html`<button type="button" class="input when-btn" aria-label="${label}"></button>`);
      const len = kind === "time" && inp.dataset.len ? root.querySelector(inp.dataset.len) : null;
      const paint = () => {
        const v = own.get.call(inp), mins = len ? Number(len.value) || 0 : 0;
        const say = document.createElement("span");   // 「…」は中の span で切る（欄の当たりを 44px へ外に出すため。screens.css の .when-btn）
        say.textContent = whenText(kind, v) + (mins && KN.util.isTime(v) ? `〜${whenText(kind, KN.plan.toTime(KN.plan.toMin(v) + mins))}` : "");
        btn.replaceChildren(say);
        btn.setAttribute("aria-label", `${label} ${say.textContent}`.trim());   // 名だけだと読み上げが値を言わない
        btn.classList.toggle("is-empty", !v);
      };
      /* 呼ぶ側が `.value = …` と書いても（札で「明日」を選んだ、×で外した）、見える字が追う。 */
      Object.defineProperty(inp, "value", {
        configurable: true,
        get() { return own.get.call(this); },
        set(v) { own.set.call(this, v); paint(); },
      });
      const put = (v, moved) => {
        if (v === inp.value && !moved) return;
        inp.value = v;
        inp.dispatchEvent(new Event("input", { bubbles: true }));
        inp.dispatchEvent(new Event("change", { bubbles: true }));
      };
      btn.addEventListener("click", () => {
        let cleared = false;
        const onPick = (v, mins) => {
          if (cleared) return;
          const moved = !!len && String(mins || "") !== len.value;
          if (moved) len.value = mins || "";
          put(v, moved);
        };
        const opts = { value: inp.value || null, label, onPick, ...(len ? { minutes: Number(len.value) || null } : {}) };
        const y = new Date().getFullYear();
        const vy = inp.value ? Number(inp.value.slice(0, 4)) : y;
        /* data-chips … 暦の上の札（用事の紙の札と同じ形）。past＝記録の日（今日・昨日・おととい）、next＝これからの日（今日・明日・あさって）。 */
        const near = { past: [["今日", 0], ["昨日", -1], ["おととい", -2]], next: [["今日", 0], ["明日", 1], ["明後日", 2]] }[inp.dataset.chips];
        const chips = near ? near.map(([say, n]) => ({ id: KN.util.shiftDay(KN.util.todayKey(), n), label: say })) : null;
        const p = kind === "time" ? popTime(btn, opts)
          : kind === "far" ? popDate(btn, { ...opts, years: [Math.min(y - 1, vy), Math.max(y + 10, vy)] })
          : popCalendar(btn, { ...opts, chips });
        if (inp.hasAttribute("data-clear") && inp.value) {
          const foot = p.el.querySelector(".when-foot");
          const none = node(html`<button type="button" class="btn ${foot ? "" : "btn-block "}btn-soft when-none">なし</button>`);
          none.addEventListener("click", () => { cleared = true; if (len) len.value = ""; put(""); p.close(); });
          if (foot) foot.prepend(none); else p.el.append(none);
          p.place();
        }
      });
      inp.after(btn);
      if (len) len.addEventListener("change", paint);   // 書きかけを戻すときは、長さの欄にだけ書かれる
      paint();
    });
    return root;
  }

  /* 記録の紙の頭：用事・品物の紙と同じ形——種類の色 13%・絵の台 60px・題 23px、
     題の上の小さな字は「いつ」（紙の中の いつ を直すと追う）。ink は色の名（var(--c-kaki) など）。 */
  function recHero({ ico, ink, title, cap = "" }) {
    return node(html`
      <div class="sheet-hero rec-hero" style="--cat:${ink}">
        <span class="hero-mark"><span class="hero-node">${icon(ico)}</span></span>
        <span class="hero-text"><span class="hero-cap js-hero-cap">${cap}</span><b class="hero-title">${title}</b></span>
      </div>`);
  }

  /* ---------------- toast ---------------- */

  /* いま出ている一枚（押せるもの付きと、押せないものと、多くて二枚）。roadmap-seamless の N13：
     「元に戻す」は、ほかの知らせにも、裏へ回っているあいだの時計にも奪わせない。 */
  const toasts = new Set();
  document.addEventListener("visibilitychange", () => {
    toasts.forEach((t) => (document.hidden ? t.pause() : t.resume()));
    /* 消した知らせが出たまま隠れたら、その控えに印（閉じられたら戻ったときに出し直す。下の takeGone）。 */
    if (KN.store && KN.store.markGone) {
      KN.store.markGone(document.hidden ? [...toasts].filter((t) => t.acts).map((t) => t.at) : []);
    }
  });

  /** 消した知らせが出たまま iOS に閉じられた——15分以内に席が戻ったら、同じ知らせをもう一度（app.js の boot）。
      戻らなかったときは印だけ外す。 */
  function takeGone(back) {
    const g = KN.store.takeGoneUp();
    if (!g || !back) return;
    toast("削除しました", { action: { label: "元に戻す", onClick: () => KN.store.putBackGone(g) } });
  }

  /* 押せるもの（「元に戻す」ほか）が付くトーストは、次にほかを押すまで残す。上限だけ持つ——
     読んでから押す時間を本人に返す（roadmap-2.0 の V18・roadmap-seamless の N13 の X18 (b)）。 */
  const TOAST_MS = 3600, TOAST_ACT_MS = 30000;
  /* `long`＝読むのに時間がかかる文（何も変えていない理由など）。`until`＝答えを待つあいだの
     「…しています」——答えが来たら呼ぶ側が `dismiss()` する。来なかったときのための上限だけ持つ。
     長さを数で渡す口は持たない（場所ごとに違う長さが生えるので）。`stay`＝押すまで残る
     （週に一度の控え。docs/storage.md）。 */
  const TOAST_LONG_MS = 8000, TOAST_UNTIL_MS = 60000;

  /* 紙が開いた拍に、帯の上に残っている押せない短い一言は薄れて退く。一言は常に画面の下（上へは逃がさない）。 */
  function toastsAside() {
    if (!toasts.size || !window.matchMedia("(max-width: 639.98px)").matches) return;
    /* 一言は上へ逃がさず、下に置いたまま。押せない短い一言だけ薄れる。 */
    toasts.forEach((t) => { if (t.brief) t.fade(); });
  }

  function toast(message, { action, actions, long, until, stay, say } = {}) {
    const root = toastRoot();
    /* 押せるものは二つまで（済ませたときの「時刻」と「元に戻す」）。 */
    const acts = actions || (action ? [action] : []);
    /* 押せるもの付きは前の全部を、押せない知らせは前の押せない一枚だけを替える——
       「元に戻す」は残し、押せない知らせはその上に短く出て消える。 */
    toasts.forEach((t) => { if (acts.length || !t.acts) t.drop(); });
    const duration = until ? TOAST_UNTIL_MS : long ? TOAST_LONG_MS : acts.length ? TOAST_ACT_MS : TOAST_MS;
    root.classList.remove("is-top"); /* 紙が開いていても下に出す */

    /* 「…」を の助詞は、かぎ括弧から離さない（次の行の頭に「を」だけが立った）。 */
    const words = KN.util.raw(KN.util.escapeHtml(message).replace(/」[ぁ-ん]+/g, "<span class='toast-nb'>$&</span>"));
    const el = node(html`
      <div class="toast">
        <span class="toast-msg">${say ? html`<span aria-hidden="true">${words}</span><span class="sr-only">${say}</span>` : words}</span>
        ${acts.map((a) => html`<button class="toast-action">${a.label}</button>`)}
      </div>
    `);

    el.querySelectorAll(".toast-action").forEach((b, i) => {
      b.addEventListener("click", (e) => {
        // Stop it reaching the tap-to-dismiss below: the action closes the
        // toast itself, and running both would be doing the same work twice.
        e.stopPropagation();
        /* 一度きり。消えかけは CSS が押しを止めるが、キーボード（Enter の二度押し）は通るので、二度目の「元に戻す」で
           同じ一件が二重に戻る（品物の紙の「リストから外しました」ほか）。 */
        if (gone) return;
        haptic();
        const go = () => acts[i].onClick(b);
        /* 元に戻すのは自分の一手だけ（出してから届いた、ほかの端末の直しは残す。js/sync.js の undo）。 */
        if (acts[i].label === "元に戻す" && KN.sync && KN.sync.undo) KN.sync.undo(self.at, go); else go();
        dismiss();
      });
    });

    /* Tapped anywhere else: gone. It is an aside, not a question, and sitting
       out its 3.6 seconds to see the row underneath is a poor deal. */
    el.addEventListener("click", () => dismiss());

    let gone = false, timer = null, left = duration, since = 0;
    const self = {
      acts: acts.length > 0, text: message, at: Date.now(), brief: duration === TOAST_MS && !stay,
      /* 見えていないあいだは数えない。戻ったら残りから。 */
      pause() { if (timer) { clearTimeout(timer); timer = null; left -= Date.now() - since; } },
      resume() { if (!gone && !stay && !timer) { since = Date.now(); timer = setTimeout(dismiss, Math.max(left, 0)); } },
      drop() { gone = true; clearTimeout(timer); toasts.delete(self); off(); el.remove(); },
      fade: () => dismiss(),
    };
    /* 押せるもの付きは、ほかを押したら下がる（送るだけでは下がらない）。出した押し（指を離した所で
       出す消し方）に続く click は数えない。 */
    const born = performance.now();
    const elsewhere = (e) => { if (!el.contains(e.target) && e.timeStamp - born > 80) dismiss(); };
    const off = () => window.removeEventListener("click", elsewhere, true);
    if (self.acts) window.addEventListener("click", elsewhere, true);
    function dismiss() {
      if (gone) return;
      gone = true;
      clearTimeout(timer);
      toasts.delete(self);
      off();
      el.classList.add("is-out");
      setTimeout(() => el.remove(), 220);
    }

    /* 指で払えば下がる（下か横へ。iPhone の知らせと同じ）。言葉の上から払っても、押したことにはしない。 */
    const { AXIS, FLING_V } = KN.gesture, put = (axis, n) => (axis === "x" ? `${n}px 0` : `0 ${n}px`);
    let hand = null;
    el.dataset.sideways = "";                    // 戻る払い（edge-back.js）に取らせない
    el.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" && e.isPrimary && !gone) hand = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: "", at: 0, v: 0, t: e.timeStamp };
    });
    el.addEventListener("pointermove", (e) => {
      if (!hand || e.pointerId !== hand.id) return;
      const dx = e.clientX - hand.x, dy = e.clientY - hand.y;
      if (!hand.axis) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS) return;
        hand.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        KN.motion.take(el, e.pointerId);
        self.pause();
      }
      const raw = hand.axis === "x" ? dx : dy, at = hand.axis === "y" && raw < 0 ? KN.motion.rubber(raw, 24) : raw, dt = e.timeStamp - hand.t;
      if (dt > 0) { hand.v = ((at - hand.at) / dt) * 0.7 + hand.v * 0.3; hand.t = e.timeStamp; }
      hand.at = at;
      el.style.translate = put(hand.axis, at);
    });
    const release = (e) => {
      if (!hand || e.pointerId !== hand.id) return;
      const { axis, at, v, t } = hand, fast = e.timeStamp - t < 80 && Math.abs(v) > FLING_V && v * at > 0;
      hand = null;
      if (!axis || gone) return;
      KN.motion.eatClick();
      const go = e.type === "pointerup" && (axis === "x" || at > 0) && (Math.abs(at) > 48 || fast);
      const span = axis === "x" ? window.innerWidth : el.offsetHeight + 48, to = go ? Math.sign(at) * span : 0, g = KN.motion.glide(to - at, v, { span });
      const slid = el.animate([{ translate: put(axis, at), opacity: 1 }, { translate: put(axis, to), opacity: go ? 0 : 1 }], { duration: g.ms || 1, easing: g.ease, fill: "forwards" });
      if (go) { gone = true; clearTimeout(timer); toasts.delete(self); off(); slid.onfinish = () => el.remove(); }
      else { el.style.translate = ""; slid.onfinish = () => slid.cancel(); self.resume(); }
    };
    ["pointerup", "pointercancel"].forEach((n) => el.addEventListener(n, release));

    if (self.acts) root.append(el); else root.prepend(el);
    toasts.add(self);
    if (!document.hidden) self.resume();
    return { dismiss };
  }

  /* ---------------- confirm ---------------- */

  function confirm({ title, message, okLabel = "OK", cancelLabel = "キャンセル", danger = false }) {
    return new Promise((resolve) => {
      let settled = false;
      const body = node(html`<div class="stack gap-2"><p class="sheet-text">${message || ""}</p></div>`);
      const foot = node(html`
        <div class="btn-row">
          <button class="btn btn-soft js-cancel grow">${cancelLabel}</button>
          <button class="btn ${danger ? "btn-danger" : "btn-primary"} js-ok grow">${okLabel}</button>
        </div>
      `);

      const h = sheet({
        title, content: body, footer: foot, guard: false, as: "dialog",
        onClose: () => { if (!settled) { settled = true; resolve(false); } },
      });

      foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
      foot.querySelector(".js-ok").addEventListener("click", () => {
        settled = true;
        resolve(true);
        h.close();
      });
    });
  }

  /* ---------------- prompt ---------------- */

  /* secret … 合言葉のように、伏せて打つもの。前後の空白も**そのまま**返します
     （合言葉の空白を黙って削ると、合っているのに開かなくなります）。 */
  function prompt({ title, label, value = "", placeholder = "", okLabel = "保存", inputMode, secret = false }) {
    return new Promise((resolve) => {
      let settled = false;
      const body = node(html`
        <label class="field">
          ${label ? html`<span class="field-label">${label}</span>` : ""}
          <input class="input js-input" value="${value}" placeholder="${placeholder}" enterkeyhint="done"
                 ${inputMode ? KN.util.raw(`inputmode="${inputMode}"`) : ""}
                 ${secret ? KN.util.raw(`type="password" autocomplete="off" autocapitalize="none" spellcheck="false"`) : ""}>
        </label>
      `);
      const foot = node(html`
        <div class="btn-row">
          <button class="btn btn-soft js-cancel grow">キャンセル</button>
          <button class="btn btn-primary js-ok grow">${okLabel}</button>
        </div>
      `);

      const h = sheet({
        title, content: body, footer: foot, guard: false, as: "dialog",
        onClose: () => { if (!settled) { settled = true; resolve(null); } },
      });

      const input = body.querySelector(".js-input");
      function submit() {
        settled = true;
        resolve(secret ? input.value : input.value.trim());
        h.close();
      }
      input.addEventListener("keydown", (e) => { if (KN.util.isEnter(e)) { e.preventDefault(); submit(); } });
      foot.querySelector(".js-ok").addEventListener("click", submit);
      foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
    });
  }

  /* ---------------- store picker ---------------- */

  /** Chips of known stores + inline "new store" field. Resolves to a storeId. */
  /**
   * @param opts.selectedId  the shop to start on, or null
   * @param opts.autoPick    fall back to the first shop when nothing is given.
   *   Off where landing on a shop by default would be a decision made for the
   *   user — recording a price against whichever shop happens to sort first
   *   is not a thing anyone asked for.
   */
  function storePicker(container, { selectedId, onSelect, autoPick = true }) {
    const stores = KN.store.sortedStores();
    let current = selectedId || (autoPick ? (stores[0] && stores[0].id) : null) || null;

    function render() {
      container.innerHTML = "";
      const wrap = node(html`<div class="chip-wrap"></div>`);
      stores.forEach((s) => {
        const chip = node(html`
          <button type="button" class="chip" aria-pressed="${String(s.id === current)}">
            ${s.name}
          </button>
        `);
        chip.addEventListener("click", () => {
          KN.motion.fire("select");
          current = s.id;
          wrap.querySelectorAll("[aria-pressed]").forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));   // 組み直すと送りが頭へ戻った
          onSelect(current);
        });
        wrap.append(chip);
      });

      const addChip = node(html`<button type="button" class="chip" aria-label="お店を追加">${icon("plus")}${stores.length ? "" : " お店を追加"}</button>`);
      addChip.addEventListener("click", async () => {
        const name = await prompt({ title: "お店を追加", label: "名前", placeholder: "店名" });
        if (!name) return;
        const rec = KN.store.addStore(name);
        stores.length = 0;
        KN.store.sortedStores().forEach((s) => stores.push(s));
        current = rec.id;
        onSelect(current);
        render();
        const mine = container.querySelector('[aria-pressed="true"]');
        if (mine) mine.parentNode.scrollLeft = mine.offsetLeft;
      });
      wrap.append(addChip);
      container.append(wrap);
    }

    render();
    if (current) onSelect(current);
    return { get current() { return current; } };
  }

  /* ---------------- horizontal chip filter ---------------- */

  /**
   * 横に送る絞り込みの札の列。札が同じなら `aria-pressed` だけ替え、送りの位置に触れない
   * （組み直すと頭へ戻り、押した札が画面の外へ出た）。中身が変わったら組み直して、送りを戻す。
   * @param {HTMLElement} host
   * @param {Array<{id:string,label:string,emoji?:string,color?:string,count?:number}>} chips
   * @param {{activeId:string, onPick:Function}} opts
   */
  function chipRow(host, chips, { activeId, onPick }) {
    const sig = chips.map((c) => `${c.id}\u0000${c.label}\u0000${c.count == null ? "" : c.count}`).join("|");
    let row = host.querySelector(".chip-row");

    if (row && row.dataset.sig === sig) {
      row.querySelectorAll(".chip").forEach((el) => {
        el.setAttribute("aria-pressed", String(el.dataset.id === String(activeId)));
      });
      return row;
    }

    const left = row ? row.scrollLeft : 0;
    host.innerHTML = "";
    row = node(html`<div class="chip-row"></div>`);
    row.dataset.sig = sig;

    chips.forEach((c) => {
      /* Only written when there is a colour: `--cat:` with nothing after it is
         an empty value, not an absent one, so `var(--cat, var(--c-primary))`
         would substitute nothing and the selected 「すべて」 chip would lose
         its green rather than fall back to it. */
      /* **絵文字は使わない**（「アプリ内UIに絵文字を使わない」——最優先の約束事）。
         かわりに置くのは**カテゴリ色の丸**。色はこの画面ですでに「どの棚か」
         を言っているもの（行の丸・暦の丸・丸薬と同じ）なので、同じ言葉を札でも一度使うだけで済む。
         保存済みの `emoji` 欄は**消さない**——描かないだけ。 */
      const el = node(html`
        <button type="button" class="chip" data-id="${c.id}"
                aria-pressed="${String(c.id === activeId)}"
                ${c.color ? html`style="--cat:${c.color}"` : ""}>
          ${c.color ? html`<span class="chip-dot" aria-hidden="true"></span>` : ""}${c.label}
          ${c.count != null ? html`<span class="chip-count">${String(c.count)}</span>` : ""}
        </button>
      `);
      el.addEventListener("click", () => { KN.motion.fire("select"); onPick(c.id); });
      row.append(el);
    });

    host.append(row);
    row.scrollLeft = left;
    return row;
  }

  /* ---------------- アイコンを選ぶ紙 ----------------

     買うもの（product-sheet.js）とやること（screen-todo.js）が分け合う一つ
     （roadmap-unify の U2）。並べるのは「探す欄」「この絵はちがう、と記録する」
     「おまかせにする」「もしかして」「ぜんぶ（見出しで束ねる）」。違うのは
     絵の出どころと、選んだあとに何をするかだけなので、そこを受け取ります。

     報告は「選ぶ」のついでに残します。押した瞬間には何が正しいかまだ
     分からない（分かっていれば選んでいる）ので、ここでは腕を組むだけ
     （armed）——次に choose() が呼ばれたとき（グリッドの絵、または
     「おまかせにする」）、その結果を chosen として一緒に書きます。
     「おまかせ」のまま報告すれば、chosen は空——「正しい絵はまだ無い」
     という記録そのものです。 */
  /**
   * @param {{
   *   screen: string,                       // 報告に書く画面（"shop" / "todo"）
   *   current: () => string,                // いま選んである鍵（無ければ ""）
   *   reportOf: () => {text: string, gotIcon: string},  // 腕を組んで選んだときの報告の中身
   *   guess: (text: string) => string,      // 探して当たらなかった言葉の、自動の推測
   *   autoMark: () => string|null,          // 「おまかせにする」に添える絵（null なら何も描かない）
   *   autoSub?: string,                     // 「おまかせにする」の下の一言
   *   search: (q: string) => Array,         // 探す欄の当たり（{key,label,svg}）
   *   maybe: () => Array,                   // 「もしかして」
   *   groups: () => Array<{label: string, items: Array}>,  // ぜんぶ（見出しで束ねる）
   *   onChoose: (key: string|null) => void, // 選んだ（null＝おまかせ）。このあと紙を閉じます
   * }} o
   */
  function iconPicker(o) {
    const store = KN.store;
    const body = node(html`
      <div class="stack">
        <label class="field">
          <span class="field-label" aria-hidden="true">${icon("search")}</span>
          <input class="input js-q" enterkeyhint="search" placeholder="アイコンを検索"
                 autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="アイコンを検索">
        </label>
        <button type="button" class="icon-line js-report-toggle" aria-pressed="false">
          <span class="icon-line-i">${icon("flag")}</span>
          <span class="icon-report-text">アイコンが違うと報告</span>
        </button>
        <div class="js-grids"></div>
      </div>
    `);
    const grids = body.querySelector(".js-grids");
    const q = body.querySelector(".js-q");
    const handle = sheet({ title: "アイコンを選択", content: body });

    let armed = false;
    const reportBtn = body.querySelector(".js-report-toggle");
    reportBtn.addEventListener("click", () => {
      KN.motion.fire("select");
      armed = !armed;
      reportBtn.classList.toggle("is-on", armed);
      reportBtn.setAttribute("aria-pressed", String(armed));
      reportBtn.querySelector(".icon-report-text").textContent = armed
        ? "正しいアイコンを選択してください"
        : "アイコンが違うと報告";
    });

    function choose(key) {
      if (armed) {
        const { text, gotIcon } = o.reportOf();
        store.addIconReport({
          text: text || "", screen: o.screen, gotIcon: gotIcon || "",
          kind: gotIcon ? "wrong" : "missing", chosen: key || "",
        });
        toast("報告を保存しました");
      }
      o.onChoose(key || null);
      handle.close();
    }

    /* 一画面に入るぶんより、少し多め。最初の一手で見えるところが埋まっていれば、
       残りが何フレームか遅れて届いても、めくるより先に間に合います。 */
    const CHUNK = 120;
    /* 開いているシートが閉じたら、まだ流し込んでいるぶんは止めます。 */
    let painting = 0;

    function cellOf({ key, label, svg }) {
      const current = o.current() || "";
      const cell = node(html`
        <button type="button" class="icon-cell ${key === current ? "is-on" : ""}"
                data-key="${key}" aria-pressed="${String(key === current)}">
          <span class="icon-cell-mark">${KN.util.raw(svg)}</span>
          <span class="icon-cell-label">${label}</span>
        </button>
      `);
      cell.addEventListener("click", () => choose(key));
      return cell;
    }

    function grid(items) {
      const g = node(html`<div class="icon-grid"></div>`);

      /* 絵が多い（857個・DOM 8,000 節点）と、
         全部いちどに組んで差し込むと実機ではシートが開く手が止まる。

         そこで最初の一掴みだけを同期で入れ、残りはフレームごとに継ぎ足します。
         総量は同じでも、一フレームに載る仕事が減るので、開く動作は止まりません。
         中身は変わらないので、探すことにも選ぶことにも影響しません。 */
      const head = items.slice(0, CHUNK);
      head.forEach((it) => g.append(cellOf(it)));

      if (items.length > CHUNK) {
        const mine = ++painting;
        let at = CHUNK;
        const more = () => {
          // 描き直しが始まっていたら、古い流し込みはここで降ります。
          if (mine !== painting || !g.isConnected) return;
          const stop = Math.min(at + CHUNK, items.length);
          const frag = document.createDocumentFragment();
          for (; at < stop; at++) frag.append(cellOf(items[at]));
          g.append(frag);
          if (at < items.length) requestAnimationFrame(more);
        };
        requestAnimationFrame(more);
      }
      return g;
    }

    /* 「ぜんぶ」は見出しで束ねる（探す欄で当たらなかった人の手がかり）。**`grid()` は使わない**：流し込みは `painting` の札で
       最後の一本だけが生きるので、見出しごとに呼ぶと前が死に、しかも707枚が同期で入って**実機でシートが開く手が止まる**。
       流し込みは一本のまま、切り口を見出しへ（やることの「こと」も先頭の見出しとして乗せる）。 */
    function paintGroups(gs, into) {
      const mine = ++painting;
      const put = (g) => {
        into.append(heading(g.label));
        const box = node(html`<div class="icon-grid"></div>`);
        g.items.forEach((it) => box.append(cellOf(it)));
        into.append(box);
      };
      /* 最初の一手で見えるぶんだけ同期で。残りはフレームごとに一見出しずつ
         ——いちばん大きい見出しでも76枚なので、一フレームの仕事は前より軽い。 */
      const HEAD = 2;
      gs.slice(0, HEAD).forEach(put);
      let at = HEAD;
      const more = () => {
        if (mine !== painting || !into.isConnected) return;
        put(gs[at++]);
        if (at < gs.length) requestAnimationFrame(more);
      };
      if (at < gs.length) requestAnimationFrame(more);
    }

    const heading = (text) => node(html`<h3 class="icon-h">${text}</h3>`);

    function paint() {
      const mark = o.autoMark();
      if (mark == null) return;
      grids.innerHTML = "";
      const query = q.value.trim();

      if (query) {
        const hits = o.search(query);
        if (!hits.length) {
          /* 「合う絵はありません」で行き止まりにしません。ここで探した
             言葉そのものに絵が無い、という発見そのものが**報告の材料**
             なので、その場で残せるようにします（腕組みボタンを押す手間を
             飛ばして、いま打った言葉を直接記録する一本道）。 */
          const empty = node(html`
            <div>
              <p class="icon-none">「${query}」に一致するアイコンはありません</p>
              <button type="button" class="icon-line js-report-empty">
                <span class="icon-line-i">${icon("flag")}</span>
                <span class="icon-report-text">「${query}」のアイコンがないと報告</span>
              </button>
            </div>
          `);
          empty.querySelector(".js-report-empty").addEventListener("click", () => {
            KN.motion.fire("save");
            const gotIcon = o.guess(query) || "";
            store.addIconReport({ text: query, screen: o.screen, gotIcon, kind: gotIcon ? "wrong" : "missing" });
            toast("報告を保存しました");
          });
          grids.append(empty);
          return;
        }
        grids.append(grid(hits));
        return;
      }

      /* Back to the guess. Shown with the picture it would land on, so it is
         a choice between two pictures rather than a choice with the lights
         off. */
      const cur = o.current();
      const auto = node(html`
        <button type="button" class="icon-line js-auto" aria-pressed="${String(!cur)}">
          <span class="icon-line-i">${mark}</span>
          <span class="icon-report-text">自動で選ぶ${o.autoSub ? html`<small>${o.autoSub}</small>` : ""}</span>
          ${cur ? "" : icon("check")}
        </button>
      `);
      auto.addEventListener("click", () => choose(null));
      grids.append(auto);

      const maybe = o.maybe();
      if (maybe.length) {
        grids.append(heading("もしかして"));
        grids.append(grid(maybe));
      }

      paintGroups(o.groups(), grids);
    }

    q.addEventListener("input", KN.util.debounce(paint, 160));
    paint();
    return handle;
  }

  /* ---------------- category picker ---------------- */

  function categoryPicker(container, { selectedId, onSelect }) {
    let current = selectedId || KN.store.OTHER_CATEGORY;

    function render() {
      container.innerHTML = "";
      const wrap = node(html`<div class="chip-wrap"></div>`);
      KN.store.sortedCategories().forEach((c) => {
        /* 色があるときだけ `--cat` を書きます。`--cat:` を空で書くと、
           それは「無い」ではなく「空の値」なので、`var(--cat, …)` が
           何にも落ちません（すぐ上の chipRow の但し書きと同じ罠——
           ここは書きっぱなしでした）。 */
        const chip = node(html`
          <button type="button" class="chip" aria-pressed="${String(c.id === current)}"
                  ${c.color ? html`style="--cat:${KN.store.catInk(c.color)}"` : ""}>
            ${c.color ? html`<span class="chip-dot" aria-hidden="true"></span>` : ""}${c.name}
          </button>
        `);
        chip.addEventListener("click", () => {
          current = c.id;
          haptic();
          onSelect(current);
          render();
        });
        wrap.append(chip);
      });
      container.append(wrap);
    }

    render();
    return {
      get current() { return current; },
      /** Move the selection without firing onSelect — for when something else
       *  changed the category, e.g. a rename that re-guessed it. */
      set(id) { if (id && id !== current) { current = id; render(); } },
    };
  }

  /* ---------------- swipe: right to take, left to archive ---------------- */

  /* 両方の画面で同じ一払い：右＝その面の前向きの操作（★・リストへ）、左＝しまう。開いたままにはならず、札は戻り、
     知らせの「元に戻す」が受ける。引き金を越えたら札はわずかしか進まない（指が端を感じる）。
     @param wrap 面を持つ箱  @param card 動くもの  @param opts {onRight, onLeft} */
  function swipeActions(wrap, card, { onRight, onLeft }) {
    const TRIGGER = 68;
    const MAX = 104;
    const SLOP = 14;
    const DOMINANCE = 1.6;

    let startX = 0, startY = 0, dx = 0, dir = 1;
    let dragging = false, decided = false, pointerId = null, swallowClick = false;
    let armed = false, pending = null, rafId = 0;

    // Pointer moves arrive faster than the screen refreshes; painting once per
    // frame is the difference between gliding and stuttering.
    const paint = () => {
      rafId = 0;
      if (pending === null) return;
      card.style.transform = `translate3d(${pending}px, 0, 0)`;
    };
    const schedule = (v) => {
      pending = v;
      if (!rafId) rafId = requestAnimationFrame(paint);
    };

    card.addEventListener("touchmove", (e) => { if (dragging) e.preventDefault(); }, { passive: false });

    card.addEventListener("pointerdown", (e) => {
      /* 食べるのは払った押しの click だけ。指は払ったあと click を出さないので、残すと次の一押しを食べる。 */
      swallowClick = false;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (KN.util.selecting(e)) return;      // 字を選んでいる指は払いではない
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      dx = 0;
      dragging = false;
      decided = false;
      armed = false;
    });

    card.addEventListener("pointermove", (e) => {
      if (e.pointerId !== pointerId) return;
      // Held still long enough to lift the row out of the list — from there the
      // gesture belongs to the reorder.
      if (KN.reorder && KN.reorder.isActive && KN.reorder.isActive()) return;
      // 字を選びはじめたら、何もせずに戻します。
      if (KN.util.selecting(e)) { armed = false; finish(e); return; }
      const mx = e.clientX - startX;
      const my = e.clientY - startY;

      if (!decided) {
        if (Math.abs(mx) < SLOP && Math.abs(my) < SLOP) return;
        decided = true;
        // Clearly sideways, not a drifting scroll: a diagonal belongs to the
        // list, which stays scrollable throughout.
        dragging = Math.abs(mx) >= SLOP && Math.abs(mx) > Math.abs(my) * DOMINANCE;
        if (!dragging) return;
        dir = mx > 0 ? 1 : -1;
        KN.motion.take(card, pointerId);
        card.style.transition = "none";
        wrap.classList.add("is-swiping", dir > 0 ? "is-right" : "is-left");
      }
      if (!dragging) return;

      const travel = mx * dir;
      dx = dir * Math.min(MAX, travel <= TRIGGER ? Math.max(0, travel)
        : TRIGGER + (travel - TRIGGER) * 0.32);
      const now = Math.abs(dx) >= TRIGGER;
      if (now !== armed) {
        armed = now;
        wrap.classList.toggle("is-armed", armed);
        if (armed) haptic(10);
      }
      schedule(dx);
    });

    const finish = (e) => {
      if (e.pointerId !== pointerId) return;
      if (KN.util.selecting(e)) armed = false;
      pointerId = null;
      if (!dragging) return;

      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      pending = null;
      card.style.transition = "";
      card.style.transform = "";
      const fired = armed;
      const way = dir;
      dragging = false;
      armed = false;
      swallowClick = true;
      // Let the card glide home before the store change rebuilds the list;
      // committing on the spot would swap it out mid-flight.
      setTimeout(() => {
        wrap.classList.remove("is-swiping", "is-armed", "is-left", "is-right");
        if (!fired) return;
        if (way > 0) { if (onRight) onRight(); }
        else if (onLeft) onLeft();
      }, 200);
    };
    card.addEventListener("pointerup", finish);
    card.addEventListener("pointercancel", finish);

    // A pointer sequence still fires a click afterwards; left alone it would
    // press whatever the finger lifted over at the end of every swipe.
    card.addEventListener("click", (e) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.stopPropagation();
      e.preventDefault();
    }, true);
  }

  /* ---------------- 文字でさがす：上に隠してあるバー ----------------

     バーは**いつもそこにある**が、いつもは見えない。題（.topbar）のすぐ下に置き、画面を開いた時点でその一段ぶん
     先へ送ってある——貼りついた題の裏に隠れ、少し下へ引けば出てくる（iOS のメールや写真と同じ）。虫めがねは
     一番速い道なので残す。引ける余地が無い画面（中身が一画面に収まる）では、送れないので出したまま。

     @param els  { screen, searchBtn, searchWrap, search, searchClear, mine? }
                 mine … 虫めがねを他の画面と分け合うとき、押されたのが自分の番か
     @param onChange  called after the query changes; repaint the list
     @param setQuery  hands the folded query back to the screen
  */
  function searchWrapOf(scroller) {
    return scroller ? scroller.querySelector(".search-wrap") : null;
  }

  /** 探す窓をふだんは畳みます（名前は前の「裏へ送る」の名残）。画面へ戻るたびにここを通ります。
      「探す窓をいつも出す」（settings.searchBar）は無い——欄は残し、読まない。 */
  function parkSearch(scroller) {
    const wrap = searchWrapOf(scroller);
    if (!wrap) return;
    const input = wrap.querySelector(".search-input");
    // 探している最中の人の手からは、画面を取り上げません。
    if (input && (input.value || document.activeElement === input)) return;
    wrap.hidden = true;
    wrap.style.opacity = "";
    const stack0 = wrap.parentElement;
    if (stack0) { stack0.style.flexShrink = ""; stack0.style.minHeight = ""; }
  }

  /** バーを出して、そのまま打てるようにします。 */
  function revealSearch(scroller, input) {
    // focus が先です。iOS は「指の動きからたどれる focus」にしか
    // キーボードを出しません（focusNow の説明と同じ理由）。
    if (input) focusNow(input);
    if (scroller) KN.app.glideTo(scroller, 0);
  }

  /** さがす窓の手（開け閉め・消す・休ませる）。結果の一枚は js/search-all.js が置く。onChange … 自分の紙に置く席（social）だけ。 */
  function wireSearch(els, onChange = () => {}) {
    const scroller = els.screen || (els.searchWrap && els.searchWrap.closest(".screen"));

    const paint = () => {
      // 光るのは、字が入っているときだけ。窓が出ているかどうかではなく。
      const on = !!els.search.value;
      els.searchBtn.classList.toggle("is-on", on);
      els.searchBtn.setAttribute("aria-expanded", String(on));
    };

    const clear = () => {
      els.search.value = "";
      els.searchClear.hidden = true;
      if (els.searchWrap) els.searchWrap.classList.remove("is-rest");
      onChange();
      paint();
      KN.searchAll.hint(els);
    };

    /* ふだんは畳んでおきます。虫めがねを押したときだけ開きます——探し終えたら、また畳みます。 */
    const tuck = () => {
      if (!els.searchWrap) return;
      if (els.search.value || document.activeElement === els.search) return;
      els.searchWrap.hidden = true;
      els.searchWrap.style.opacity = "";
      if (els.searchClear) els.searchClear.hidden = true;
      const stack = els.searchWrap.parentElement;
      if (stack) { stack.style.flexShrink = ""; stack.style.minHeight = ""; }
    };
    const untuck = () => {
      if (!els.searchWrap || !els.searchWrap.hidden) return;
      els.searchWrap.hidden = false;
      els.searchWrap.style.opacity = "";
      paintClear();
      shift(-els.searchWrap.offsetHeight);
    };
    /* 開け閉めの一段は跳ばさない：窓は帯の下から引き出され、中身がそのぶん滑る（器の頭に居るときだけ）。 */
    const shift = (h) => {
      if (!h || !scroller || scroller.scrollTop > Math.abs(h) || KN.motion.still()) return;
      [...scroller.children].forEach((c) => c.animate([{ translate: `0 ${h}px` }, { translate: "0" }],
        { duration: KN.motion.ms("--m-nav"), easing: KN.motion.ease("--ease-out") }));
    };
    tuck();

    /* 出ているか。 */
    const isOpen = () => !!els.searchWrap && !els.searchWrap.hidden;
    /* 閉じる：字を消し、キーボードを下ろし、畳む。 */
    const close = () => {
      const h = isOpen() && els.searchWrap.offsetHeight;
      if (els.search.value) clear();
      els.search.blur();
      tuck();
      if (h && !isOpen()) shift(h);
    };
    /* ×は、字があれば消す・空なら閉じる。だから開いているあいだは出しておく。 */
    const paintClear = () => {
      const open = !els.searchWrap || !els.searchWrap.hidden;
      els.searchClear.hidden = !(els.search.value || open);
      els.searchClear.setAttribute("aria-label", els.search.value ? "検索をクリア" : "検索を閉じる");
    };

    /* 当たりから同じ席の日へ着いたとき（search-all.js の go）：結果だけ外し、打った字は残す。
       欄か虫めがねを押すと結果へ戻る（紙で選んでいたなら、その紙の同じ所へ）。 */
    let back = null;
    const rest = (e) => {
      if (!isOpen()) return;
      back = e.detail || null;
      els.searchWrap.classList.add("is-rest");
      KN.searchAll.hint(els);
      els.search.blur();
    };
    const wake = () => {
      if (!els.searchWrap || !els.searchWrap.classList.contains("is-rest")) return false;
      if (scroller) scroller.scrollTop = 0;
      els.search.dispatchEvent(new Event("input"));
      if (back) {
        const h = KN.searchAll.open(els.search.value, els.searchWrap.closest(".screen").dataset.screen), top = back.top;
        requestAnimationFrame(() => { h.el.querySelector(".sheet-body").scrollTop = top; });
      }
      back = null;
      return true;
    };
    els.search.addEventListener("kn-rest", rest);
    els.search.addEventListener("pointerup", wake);

    els.searchBtn.addEventListener("click", () => {
      /* 虫めがねが全タブで一つの帯に居る画面（やること・daily・ダイエット、
         js/head.js）は、同じボタンに三つが結んでいます。応えるのは持ち主だけ。 */
      if (els.mine && !els.mine()) return;
      /* 出ているなら、押すと閉じる（消す方法を残す）。キーボードを下ろしたあとの空の窓も、
         押せば閉じる（開き直すだけにしない）。 */
      if (isOpen()) { if (!wake()) close(); }
      else {
        untuck();
        revealSearch(scroller, els.search);
      }
      KN.util.haptic();
    });

    els.search.addEventListener("kn-close", close);   // 当たりからこの席の日へ飛ぶとき（js/search-all.js の go）
    els.search.setAttribute("data-yomi", "");   // さがすときの変換も覚える（次からは変換の前に当たる）
    els.search.addEventListener("input", () => {
      if (els.searchWrap) els.searchWrap.classList.remove("is-rest");
      paintClear();
      onChange();
      paint();
      KN.searchAll.hint(els);
    });

    els.searchClear.addEventListener("click", () => {
      if (els.search.value) { clear(); paintClear(); els.search.focus(); }
      else close();
    });

    /* 打ち終えて改行を押したら、キーボードだけ下ろします（結果は
       残したまま——見に行くのはこれからなので）。 */
    els.search.addEventListener("keydown", (e) => {
      if (KN.util.isEnter(e)) { e.preventDefault(); if (!(finePointer() && KN.keys.pick())) els.search.blur(); }   // マウスの端末では、結果の一つ目へ
      /* Esc で閉じたら虫めがねへ（マウスの端末。キーボードで巡る人の居場所。P4）。広い幅では帯の虫めがねは隠れて
         左の列の「さがす」が同じ口（docs/redesign.md 5節）なので、見えているほうへ。 */
      if (e.key === "Escape") {
        close();
        if (finePointer()) {
          const back = [els.searchBtn, document.querySelector("#tabbar .rail-find")].find((b) => b && b.offsetWidth);
          if (back) back.focus({ preventScroll: true });
        }
      }
    });

    /* 送られていくあいだ薄くなる（題は少し透けているので、裏に回ったバーが影のように見える）。使っている最中
       （打った字が入っている・指が入っている）は薄くしない。 */
    if (scroller) {
      const fade = () => {
        if (els.search.value || document.activeElement === els.search) {
          els.searchWrap.style.opacity = "";
          return;
        }
        const h = els.searchWrap.offsetHeight || 1;
        const t = Math.min(1, Math.max(0, scroller.scrollTop / h));
        els.searchWrap.style.opacity = String(1 - t);
      };
      scroller.addEventListener("scroll", fade, { passive: true });
      els.search.addEventListener("focus", fade);
      els.search.addEventListener("blur", fade);
      fade();
    }

    paint();
  }

  /**
   * 欄にカーソルを置き、鍵盤も一緒に出す。**紙を開いた一押しの中で同期で呼ぶこと**——iOS は押した流れの中の focus でしか
   * 鍵盤を出さず、setTimeout を一つ挟むだけで出なくなる。二度目の呼び出し（紙が止まってから）はほかの端末のため。
   * 一度カーソルが離れた欄へは戻さない。
   */
  function focusNow(el) {
    if (!el) return;
    let left = false;
    el.addEventListener("blur", () => { left = true; }, { once: true });
    try { el.focus({ preventScroll: true }); } catch (_) { el.focus(); }
    setTimeout(() => {
      if (!left && document.activeElement !== el && el.isConnected) el.focus();
    }, 320);
  }

  /** 設定の画面が「紙のかわりに一枚を押しのける」と名乗り出るための口。 */
  function setPageHost(host) { pageHost = host; }

  /** 中身ぶん伸びる欄（.grow-field）。伸ばすのは css、効かない端末ではここで測る（紙の送りは動かさない）。
      紙に置かれるまでは測れない（0）ので、一度だけ次の拍に。 */
  function fit(ta, again) {
    if (KN.util.fitFields) return;
    if (!ta.scrollHeight) { if (!again) requestAnimationFrame(() => fit(ta, true)); return; }
    const sc = ta.closest(".sheet-body"), y = sc && sc.scrollTop;
    ta.style.height = "auto";
    ta.style.height = `${ta.scrollHeight}px`;
    if (sc) sc.scrollTop = y;
  }

  /** 一行のことばを、折り返して全部見せる欄（textarea.is-line）。改行は入れず、Enter は紙が受けなければ鍵盤をしまう。 */
  const line = (cls, v, hint, more) => html`<textarea class="input grow-field is-line ${cls}" rows="1" autocomplete="off" enterkeyhint="${hint || "done"}" ${KN.util.raw(more || "")}>${v || ""}</textarea>`;
  const isLine = (e) => e.target.matches && e.target.matches("textarea.is-line");
  /* 鍵盤の「完了」「検索」は、受ける所が無ければ鍵盤をしまう（純正の欄と同じ）。form の欄は、送るのに使う。 */
  const isDone = (e) => e.target.matches && e.target.matches('input[enterkeyhint="done"], input[enterkeyhint="search"]') && !e.target.form && !e.ctrlKey && !e.metaKey;
  document.addEventListener("keydown", (e) => {
    if (!e.defaultPrevented && (isLine(e) || isDone(e)) && KN.util.isEnter(e)) { e.preventDefault(); e.target.blur(); }
  });
  document.addEventListener("input", (e) => {
    if (!isLine(e)) return;
    if (/[\r\n]/.test(e.target.value)) e.target.value = e.target.value.replace(/\s*[\r\n]+\s*/g, " ");
    fit(e.target);
  }, true);

  KN.ui = {
    line, fit, sheet, actionSheet, popOver, closePops, popMenu, rowMenu, rowMenus, openRowMenu, holdMenu, ownHold, slideMenu, delMenu, popCalendar, calBoard, popDate, popTime, popStamp, stampText, whenFields, recHero, dateDrums, drum, toast, confirm, prompt, storePicker, categoryPicker, iconPicker, chipRow,
    setPageHost, makeGuard, reopen, sheetsOpen: () => openSheets.length, penned, keepDraft, dropDraft, takeDraft, takeGone,
    /* 開いている紙を上から閉じる（外を押したのと同じ：書きかけは保存を試す）。残った数を返す。 */
    closeSheets: () => { for (const h of openSheets.slice().reverse()) (h.tryClose || h.close)(); return openSheets.length; },
    swipeActions, wireSearch, focusNow, pressAt, wayBack, pressMenu, pressMenus,
    burst, strike, unstrike, flipRows, keepCursor, inWindow, sendToDay, parkSearch, revealSearch, ride,
  };
})();
