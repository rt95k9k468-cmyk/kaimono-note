/* =========================================================
   くらしノート — settings screen
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon, haptic } = KN.util;
  const store = KN.store;

  /* 中身の行は settings-*.js に分けてあります（docs/settings.md の「ファイルの
     分け方」）。部品（紙の重なり・行・カード）はここから配り、中身はそれぞれの
     ファイルがここへ置きます。 */
  const S = (KN.settingsParts = {});

  let root = null;

  /* ---------------- 一段は、紙の重なり ----------------

     一段ごとに**本物の紙**（`.set-layer`）を重ねる。中身を入れ替えるだけだと、
     奥へ行く動きも戻る道も絵に出ず、
     読んでいた場所（scrollTop）も失う。奥へは右から一枚入り、下の一枚は -28% まで引いて控える。
     戻ると右へ抜ける。
     左端から指で引いても同じ（`js/edge-back.js`）。

     送るのは画面でなく紙のほう（`scrollerOf()` に教えてある）。 */

  /** いま重なっている紙。[0] が根っこで、最後が上に見えている一枚。 */
  let stack = [];

  const top = () => stack[stack.length - 1];

  /* 意7c：広い幅（iPad 横・パソコン）は二面——左に根っこ、右に重なりの上の一枚。重なり（stack）はそのまま、
     根っこだけを伏せない・控えへ引かない（`behind`）。電話は一枚ずつ。式は screens.css の「二面」と同じ。 */
  const TWO = window.matchMedia ? window.matchMedia("(min-width: 1024px)") : null;
  const two = () => !!(TWO && TWO.matches);
  /** 下の一枚として動かすもの。二面の根っこは動かさない（null）。 */
  const behind = (L) => (two() && L === stack[0] ? null : L.el);
  /** 根っこの行から押した一手か（二面では右の一枚を入れ替える）。click の捕まえで立て、その一手のあいだだけ。 */
  let fromRoot = false;
  /** 二面：右に出ている入口へ印（`is-on`。根っこの行は `data-page`）。 */
  function mark() {
    if (!stack.length) return;
    const on = two() && stack[1] ? stack[1].id : "";
    stack[0].body.querySelectorAll(".set-row[data-page]").forEach((r) => r.classList.toggle("is-on", r.dataset.page === on));
  }
  /** 幅をまたいだ：止まっている姿を置き直し、組み直す。 */
  function reflow() {
    if (root) root.classList.toggle("is-two", two());
    stack.forEach((L, i) => { if (i < stack.length - 1 && behind(L)) KN.edgeBack.rest(L.el); else KN.edgeBack.clear(L.el); });
    cover();
    stack.forEach(paintLayer);
  }

  /** 進む（マウスの「進む」ボタン・keys.js）：戻るでめくった「›」の先を、めくった逆の順に開き直す。
      覚えるのは PAGES の一枚だけ（押しのけた紙・noteLabel は中身が呼んだ側・選んだものなので開き直せない）。
      ほかへ進んだ・紙を押しのけた・設定に入り直したら忘れる。 */
  let ahead = [];
  const remember = (L, under) => {
    if (L.id && L.id !== "noteLabel" && !L.handle) ahead.push({ id: L.id, under });
    else ahead = [];
  };

  /** 動いている最中は、次の一手を取らない（重ねて押されると紙が迷子になる）。 */
  let entering = null;   // 入ってくる途中の一枚。そのあいだに続けて押した行は受けない（二度押しで二枚入らない）。戻るのは受ける

  /** 一枚を組む。`opts.title` を渡すと、`PAGES` に載っていない一枚
      （紙のかわりに押しのけるもの）になります。`opts.bar` は下の帯。 */
  function makeLayer(pageId, opts) {
    opts = opts || {};
    const page = pageId ? PAGES[pageId] : null;
    const root2 = !pageId && !opts.title;   // 根っこ（大きな題を持つ一枚）
    const el = node(html`
      <div class="set-layer">
        ${/* 帯は**紙ごと**に持ちます。押しのけられるときに帯も一緒に動くのが、
              あちらの動きなので——一枚だけ据え置くと、題だけが宙に残ります。
              送る箱の**外**に置くので、貼りつける仕掛けは要りません。 */""}
        <header class="set-nav js-nav">
          <button class="set-back js-back" aria-label="戻る">${icon("chevron")}</button>
          <span class="set-nav-title js-nav-title"></span>
          ${/* 題を**まん中**に置くための、戻るボタンと同じ幅の空き。 */""}
          <span class="set-nav-pad" aria-hidden="true"></span>
        </header>
        <div class="set-scroll js-scroll">
          ${root2 ? html`<h1 class="set-hero js-hero">Settings</h1>` : ""}
          <div class="js-body"></div>
        </div>
      </div>
    `);
    const L = {
      id: pageId,
      el,
      nav: el.querySelector(".js-nav"),
      navTitle: el.querySelector(".js-nav-title"),
      hero: el.querySelector(".js-hero"),
      scroll: el.querySelector(".js-scroll"),
      body: el.querySelector(".js-body"),
    };
    /* 帯の題。根っこは**席の名前**なので英語（daily / tasks / shopping /
       health と同じ系列）。「›」の先は**中身の名前**（外観・バックアップ…）
       なので日本語のまま——線は「席か、中身か」で引いています。 */
    L.navTitle.textContent = page ? titleOf(page) : (opts.title || "Settings");
    /* 押せば決まるもの（保存・外す）は、下に貼りつけた帯へ。紙のときは
       中身の最後に置いていましたが、一枚ぶんの高さがあると、短い欄の紙で
       ボタンが画面のまん中に浮きます。 */
    if (opts.bar) {
      const bar = node(html`<div class="set-bar"></div>`);
      bar.append(opts.bar);
      el.append(bar);
    }
    el.querySelector(".js-back").addEventListener("click", () => (root2 && two() ? leave() : back()));
    KN.ui.wayBack(el.querySelector(".js-back"), () => way(root2));
    L.scroll.addEventListener("scroll", () => paintNav(L), { passive: true });
    return L;
  }

  function mount(el) {
    root = el;
    root.innerHTML = "";
    stack = [makeLayer(null)];
    root.append(stack[0].el);
    root.classList.toggle("is-two", two());
    stack[0].el.addEventListener("click", () => { fromRoot = true; setTimeout(() => { fromRoot = false; }); }, true);
    root.addEventListener("click", (e) => { const r = e.target.closest(".set-row, .row"); hit = r ? { el: r, t: Date.now() } : null; }, true);
    if (DUO) DUO.addEventListener("change", () => stack.forEach(paintLayer));
    if (TWO) TWO.addEventListener("change", reflow);
    /* Dropbox へ送った・送れなかったは store の外で動くので、別に聞きます。 */
    if (KN.dropbox) KN.dropbox.onChange(render);
    /* ノート（js/notes-idb.js）も store の外。読み終えたらノートブック・タグの
       行が出るので、組み直します。 */
    if (KN.notes) KN.notes.onChange(() => { if (KN.app.activeScreen() === "settings") render(); });
    /* 写しの端末の困りごと（js/replica.js の trouble）も store の外。 */
    if (KN.replica) KN.replica.onChange(() => { if (KN.app.activeScreen() === "settings") render(); });

    /* 左端から引いて一段戻る。設定の中では紙の重なり、いちばん外では
       画面そのものが動きます——どちらも「上の一枚と、その下の一枚」なので、
       同じ仕掛けが両方を受け持てます。 */
    /* 設定の中では、紙ではなく一枚を押しのける、と名乗り出ます。決めるための
       もの（confirm・ほかの操作）は `as: "dialog"` で紙のまま来ます。 */
    KN.ui.setPageHost({
      wants: () => KN.app.activeScreen() === "settings" && !!root && stack.length > 0,
      open: openAsPage,
    });

    KN.edgeBack.wire({
      el: root,
      edge: Infinity, slant: 1,
      busy: () => !!document.querySelector(".sheet")
        || (KN.reorder && KN.reorder.isActive && KN.reorder.isActive()),
      begin: edgeBegin,
    });
  }

  /** 左端を引きはじめた。上の一枚と、その下に出すものを答えます。 */
  function edgeBegin() {
    /* 二面で右が一枚だけなら、左端は根っこの端——画面ごと戻る（下の枝）。 */
    if (stack.length > (two() ? 2 : 1)) {
      const leaving = top();
      const under = stack[stack.length - 2];
      return {
        top: leaving.el, under: under.el, hand: true,
        commit: () => {
          if (!leaving.handle) { remember(leaving, under); popLayer(leaving); return; }
          /* 書きかけがあれば、ここで保存されます（`tryClose`）。うまくいった一枚は自分で閉じる（`popLayer`）ので、
             指の置いたところから続きます。**検算で止まったときだけ、押し戻します**——直す欄が画面の外にあっては
             直しようがないので。 */
          leaving.handle.tryClose();
          if (stack.includes(leaving)) enter(leaving, under.el);
        },
        cancel: () => { KN.edgeBack.clear(leaving.el); KN.edgeBack.rest(under.el); },
      };
    }
    /* 根っこまで来ている。ここから先は**画面**が一段で、後ろに居るのは
       歯車を押した画面そのものです。出すのは app.js の役目——どこから
       潜ってきたかを知っているのはあちらなので。 */
    const under = KN.app.underScreen && KN.app.underScreen();
    if (!under) return null;
    root.classList.add("is-over");
    const done = () => { root.classList.remove("is-over"); KN.edgeBack.clear(root); };
    return {
      top: root, under,
      commit: () => { KN.edgeBack.clear(under); done(); KN.app.backScreen("settled"); },
      cancel: () => { KN.app.underScreenClear(); done(); },
    };
  }

  /* 下に敷かれた一枚は、Tab も読み上げも通さない（見えない行に止まる）。重なりを変えたら呼ぶ。 */
  function cover() { stack.forEach((L, i) => { L.el.inert = i < stack.length - 1 && !!behind(L); }); }
  const STOPS = "button, a[href], input, select, textarea, [tabindex]";
  /* 奥へ入った行は沈んだまま待ち、戻る動きに連れてすっと戻る（iPhone の設定と同じ。どこから入ったかが見える）。
     左端から引いているあいだも、下の一枚に見えている。二面では右が入れ替わるだけなので付けない。 */
  let hit = null;
  const rowsOf = (el) => [...el.querySelectorAll(".set-row, .row")];
  function sinkRow(L, under) {
    const el = hit && Date.now() - hit.t < 600 && !two() && under.el.contains(hit.el) ? hit.el : null;
    hit = null;
    if (!el) return;
    L.went = { el, at: rowsOf(under.el).indexOf(el) };
    el.classList.add("is-went");
  }
  function riseRow(L, under) {
    const w = L.went, el = w && (w.el.isConnected ? w.el : rowsOf(under.el)[w.at]);
    if (!el) return;
    el.classList.remove("is-went");
    if (KN.motion.still()) return;
    el.classList.add("is-came");
    el.addEventListener("animationend", () => el.classList.remove("is-came"), { once: true });
  }

  /** 奥へ入る：カーソルが下の一枚に居たら、新しい一枚へ移す（押した口は覚えておく）。 */
  function carry(L, under) {
    sinkRow(L, under);
    const a = document.activeElement;
    L.opener = a && under.el.contains(a) ? { el: a, at: [...under.el.querySelectorAll(STOPS)].indexOf(a) } : null;
    cover();
    if (L.opener) { L.el.tabIndex = -1; L.el.focus({ preventScroll: true }); }
  }
  /** 戻る：押した口へ返す（組み直しで入れ替わっていたら、同じ順番の口へ）。 */
  function giveRow(L, under) {
    riseRow(L, under);
    cover();
    const a = document.activeElement, o = L.opener;
    if (!o || !(!a || a === document.body || L.el.contains(a))) return;
    const el = o.el.isConnected ? o.el : under.el.querySelectorAll(STOPS)[o.at];
    if (el) el.focus({ preventScroll: true });
  }

  /** 一枚を右から入れる。 */
  function enter(L, under) {
    entering = L;
    KN.edgeBack.push(L.el, under, +1).then(() => { if (entering === L) entering = null; });
  }

  /** 一枚を抜く。重なりからはすぐ外れ（下の一枚はもう押せる）、絵は右へ流れてから消える。指で引いた一枚は、その場所から。 */
  function popLayer(L) {
    const i = stack.indexOf(L);
    if (i <= 0) return;
    stack.splice(i, 1);
    const under = top();
    giveRow(L, under);
    entering = null;
    L.el.style.pointerEvents = "none";
    mark();
    KN.edgeBack.push(L.el, behind(under), -1).then(() => L.el.remove());
  }

  /** 戻る。紙を一枚めくるだけ——根っこまで来ていれば、呼んだ画面へ帰る。 */
  function back() {
    const L = top();
    /* 紙のかわりに押しのけている一枚は、**閉じかたをその一枚が持っています**
       （書きかけがあれば保存する、という決めごと）。ここで勝手にめくると、
       下へ払ったときと違う結果になります。 */
    if (L && L.handle) { KN.motion.fire("nav"); L.handle.tryClose(); return; }
    KN.motion.fire("nav");
    if (stack.length <= 1) { ahead = []; KN.app.backScreen(); return; }
    remember(L, stack[stack.length - 2]);
    popLayer(L);
  }

  /** ‹ を押さえた一覧：来た道を近い順に、いちばん下は歯車を押した画面。押しのけた一枚（書きかけを持つ）が途中に居れば、
      その一枚まで——閉じかたは、その一枚のもの。二面は、左の根っこなら画面だけ、右なら右の中だけ。 */
  function way(root2) {
    const out = [], floor = two() ? 1 : 0;
    for (let i = root2 ? -1 : stack.length - 2; i >= floor; i--) {
      const L = stack[i];
      out.push({ label: L.navTitle.textContent, onPick: () => backTo(L) });
      if (L.handle) return out;
    }
    if (root2 || !two()) out.push({ label: KN.app.nameOf(), onPick: leave });
    return out;
  }
  /** その一枚まで戻る。あいだは上の一枚の下で黙って外し、動くのは上の一枚だけ。 */
  function backTo(L) {
    stack.splice(stack.indexOf(L) + 1, stack.length - stack.indexOf(L) - 2).forEach((x) => x.el.remove());
    back();
  }

  /** 二面の根っこの「もどる」：画面ごと戻る（右の一枚は右の「もどる」がめくる。左端から引いて右が一枚のときと同じ）。
      右に押しのけた紙が居れば、先にその閉じかた（書きかけは保存）を通し、閉じなければ出ない。 */
  function leave() {
    const L = top();
    KN.motion.fire("nav");
    if (L && L.handle) { L.handle.tryClose(); if (stack.includes(L)) return; }
    ahead = [];
    KN.app.backScreen();
  }

  function canForward() {
    const a = ahead[ahead.length - 1];
    return !!a && !!root && KN.app.activeScreen() === "settings" && a.under === top() && !!PAGES[a.id];
  }
  /** 進めたら真（動いている最中は覚えたまま、押したことだけ受ける）。 */
  function forward() {
    if (!canForward()) return false;
    if (entering) return true;
    go(ahead.pop().id, true);
    /* 開き直した一枚は新しく組んだもの。次の進む先は、その上に重ねる。 */
    if (ahead.length) ahead[ahead.length - 1].under = top();
    return true;
  }

  /** 「›」の先へ。右から一枚入ってきて、下の一枚は控えへ下がります。 */
  function go(id, keep) {
    if (entering || !PAGES[id]) return;
    if (!keep) ahead = [];
    /* 二面で根っこの行から：右の一枚を入れ替える（押しのけた紙が上に居れば、閉じかたはその紙のものなので重ねる）。 */
    if (two() && fromRoot && stack.length > 1 && !stack.some((x) => x.handle)) {
      if (stack.length === 2 && stack[1].id === id) return;
      while (stack.length > 1) stack.pop().el.remove();
    }
    const under = top();
    const L = makeLayer(id);
    stack.push(L);
    root.append(L.el);
    paintLayer(L);
    carry(L, under);
    mark();
    enter(L, behind(under));
  }

  /* ---------------- 紙のかわりに、一枚を押しのける ----------------

     設定の中の `KN.ui.sheet(...)` は、下からの紙でなく**全画面の一枚**が右から入る。
     呼ぶ側は同じ handle
     （`h.close()`）なので、呼び出しは書き換えない。

     **閉じかたは紙と同じ**（`KN.ui.makeGuard`。戻るでも左端から引いても保存）。二か所に書くと、
     片方だけ直した日に
     「下へ払うと消えるが、左端から引くと残る」が起きる。 */
  function openAsPage(opts) {
    ahead = [];
    const under = top();
    const L = makeLayer(null, { title: opts.title, bar: opts.footer });
    /* 中身は**紙のつもりで組まれたもの**（`.field` や `.diet-note` が、器の
       余白を当てにして並んでいる）。器が変わっても、その余白は器が持ち
       続けます——中身を書き換えて回るより、ここで一行ぶん受けるほうが、
       落としどころとして安い。 */
    L.el.classList.add("is-sheetish");
    stack.push(L);
    root.append(L.el);
    L.body.append(opts.content);
    carry(L, under);
    /* 帯の題を出します。組み直しは通らない一枚（`paintLayer` が `handle` を
       見て素通りする）ので、ここで一度だけ。 */
    paintNav(L);
    enter(L, behind(under));

    let closed = false;
    const handle = {
      /* 設定そのものから出ていくとき（下の帯を押した、など）に、この一枚は
         畳まれます。紙は覆いがあって出られませんが、押しのける一枚は下の帯が
         見えているので出られる——**そこは紙と違うところ**です。DOM はもう
         外れているので、ここでは「閉じた」ことだけを伝えます
         （待っている約束があれば、それを解くために）。 */
      abandon() {
        if (closed) return;
        closed = true;
        if (opts.onClose) opts.onClose();
      },
      close() {
        if (closed) return;
        closed = true;
        /* 欄を残したまま外すと、WebKit は blur を出しません——キーボードが
           出たままだとアプリが思い込みます（紙のほうと同じ手当て）。 */
        if (L.el.contains(document.activeElement)) document.activeElement.blur();
        KN.keypad && KN.keypad.close();
        popLayer(L);
        if (opts.onClose) opts.onClose();
        KN.app.remeasure && KN.app.remeasure();
      },
    };
    handle.tryClose = KN.ui.makeGuard({
      el: L.el, footer: opts.footer, guard: opts.guard,
      close: handle.close, isClosed: () => closed,
    });
    L.handle = handle;
    return handle;
  }

  /* 帯の題は、**大きな題が帯の下へ隠れてから**出します。二つ同時に
     「設定」と書いてあるのは、同じことを二度言うことなので。境目も同じ
     ところで引きます——大きな題が見えているあいだに線が横切ると、題が
     帯の中身に見えます。「›」の先には大きな題が無いので、いつも出します。 */
  function paintNav(L) {
    if (!L || !L.nav) return;
    /* 大きな題を持っていない一枚は、いつも帯の題を出します——「›」の先も、
       紙のかわりに押しのけている一枚も。出さないと、帯に戻るボタンだけが
       居て、**いま何を見ているのかを言うものが画面に無くなります**。 */
    let titled = !L.hero;
    if (!titled && L.hero) {
      titled = L.hero.getBoundingClientRect().bottom <= L.nav.getBoundingClientRect().bottom;
    }
    L.nav.classList.toggle("is-titled", titled);
    L.nav.classList.toggle("is-stuck", titled && L.scroll.scrollTop > 4);
  }

  /** 一枚ぶんを組み直す。**読んでいた場所は保つ**——store が動くたびに
      render() が走るので、ここを 0 に戻すと、スイッチを一つ押しただけで
      一覧の頭まで飛ばされます。 */
  function paintLayer(L) {
    /* **書いている最中の欄は、組み直さない。** 中継所は見えているあいだ
       1〜5分ごとに覗きにいき、届けば store が動きます——そのたびに紙を
       組み直すと、URLを打っている途中の字が消えます（買うものの枠が
       `saving` を見ているのと同じ心配りの列）。離れれば change が走って
       保存され、そこで組み直されるので、古いまま残ることはありません。 */
    /* 紙のかわりに押しのけている一枚は、中身が呼んだ側のものです
       （`KN.ui.sheet` に渡された content）。組み直す型を持っていないので、
       触りません——紙が store の動きで組み直されないのと同じです。 */
    if (L.handle) return;
    const a = document.activeElement;
    if (a && L.el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    const keep = L.scroll.scrollTop;
    L.body.innerHTML = "";
    const page = L.id ? PAGES[L.id] : null;
    if (page) {
      if (typeof page.title === "function") L.navTitle.textContent = titleOf(page);
      page.build().flat().filter(Boolean).forEach((n) => L.body.append(n));
    } else { renderRoot(L); mark(); }
    duo(L);
    L.scroll.scrollTop = keep;
    paintNav(L);
  }

  /* 横にした電話（840px〜の背の低い窓）は、見出しごとのまとまりを二段に組む（1024px〜は二面＝`TWO` なので組まない）。
     まとまりが一つなら一列のまま。縦の電話の DOM は今までどおり（幅をまたいだら組み直す）。式は screens.css の「見出しごとのまとまり」と同じ。 */
  const DUO = window.matchMedia ? window.matchMedia("(min-width: 840px) and (max-width: 1023px) and (orientation: landscape) and (max-height: 520px) and (pointer: coarse)") : null;
  function duo(L) {
    const groups = [];
    /* 根っこ（入口だけの一枚）も二段：左に 控え・見た目・記録を守る、右に 席
       （`.is-root`。置き場は screens.css。順は 上 → 左 → 右）。 */
    L.el.classList.toggle("is-root", L === stack[0]);
    if (DUO && DUO.matches) {
      for (const n of [...L.body.children]) {
        if (!groups.length || n.matches(".set-head, .settings-group")) groups.push([]);
        groups[groups.length - 1].push(n);
      }
    }
    const on = groups.length > 1;
    L.el.classList.toggle("is-duo", on);
    if (on) groups.forEach((g) => { const sec = node(html`<div class="set-sec"></div>`); g[0].before(sec); sec.append(...g); });
  }

  /* ---------------- 入口と中身 ----------------

     根っこは**入口だけの一枚**：Dropbox・バックアップ／表示・操作・通知・ロック／五つの席／連携・困ったとき（十）。
     どの歯車から開いても同じ並び（どこに何があるかを、開くたびに探し直させない）。**一つの一枚に道は一つ**
     （同じ一枚へ別の名前・別の場所から行けると、どれが本当の居場所か分からなくなった）。
     入口の下の一行は中身の名前（説明ではなく、何が入っているか）。中身は入口の先の一枚に**全部並べる**——一、
     二行だけの一枚は作らない。深さは 根っこ → 入口 → 詳細（お店の一覧・中継所…）まで。

     歯車を押した席の設定だけを出すと、ほかの席の設定はそのタブへ移らないと出ない。全部の席を一枚に並べると縦に長く、
     データ・同期・書き出し・取り込みが席ごとに散る。 */

  /* 絵の四角の色。**基調色とは別の軸**です（からだの四つの輪と同じ理由
     ——ここの色は「どの設定か」を言うもので、その人の好きな色の話では
     ありません）。どれも白い絵が 3:1 以上で乗る濃さにしてあります。 */
  const TINT = {
    look:   "#5f9152",
    data:   "#6a7d92",
    sub:    "#7f8fa3",
    icons:  "#8a7f74",
    danger: "#b8463c",
    warn:   "#c4692c",
    store:  "#5686bd",
    cat:    "#7f68ad",
    goal:   "#bd7a2e",
    sync:   "#4f8f8a",
    relay:  "#5686bd",
    ai:     "#9a6fae",
  };

  /* ---------------- 行の組 ----------------
     頁と同じ格子（docs/settings.md「見た目は頁と同じ格子」）。 */

  /** 行の一組。null は捨てるので、端末で出せない行をそのまま渡せます。 */
  function card(...rows) {
    const list = rows.flat().filter(Boolean);
    if (!list.length) return null;
    const el = node(html`<div class="set-card"></div>`);
    list.forEach((r) => el.append(r));
    return el;
  }

  const head = (text) => node(html`<h2 class="set-head">${text}</h2>`);

  /** 組の**下**に置く説明。行の中に入れると、行の高さを説明が決めて
      しまい、設定の一覧が読み物になります。 */
  const foot = (text) => (text ? node(html`<p class="set-foot">${text}</p>`) : null);

  /** めったに要らない説明（つまずいたとき・込み入った組み方）。畳んでおき、
      押した人にだけ開きます。 */
  const more = (title, text) => node(html`
    <details class="set-more"><summary>${title}</summary><p>${text}</p></details>`);

  /** 押す行。行の種類は**形と色**で言う：
      先へ進む行は「›」、その場で済む操作（`act`：保存・コピー・ファイルを選ぶ）は基調色の字、
      切り替えはスイッチ、選ぶ行は上下の山、戻せない操作は赤い字。
      絵は**根っこの入口だけ**（`lead`）。中の行に一つずつ色の四角を付けると、色が字より先に読まれ、
      どれが大事かが言えなくなる。
      `lead` … "icon"＝基調色の線の絵（根っこの入口・知らせ）／"tile"＝色の四角（ノートブック・タグの色など、
               色そのものが中身のとき。`tint` がその色）。
      `sub` … 題の下の一行（根っこの入口の中身の名前）。
      `off` … まだ押しても始まらない行（App key が無い、など）。薄く出し、押せば onTap が理由を言う。
      `alert` … 根っこの頭の知らせ。絵は知らせの色、二行になるときは釣り合いよく折る。 */
  function navRow({ ico, tint, title, value, onTap, act, off, alert, lead, sub, entry }) {
    if (alert && !lead) lead = "icon";
    const mark = lead === "tile"
      ? html`<span class="set-tile" style="background:${tint || TINT.data}">${icon(ico || "gear")}</span>`
      : lead ? html`<span class="set-lead"${alert || tint ? html` style="color:${alert ? TINT.warn : tint}"` : ""}>${icon(ico || "gear")}</span>` : "";
    const row = node(html`
      <button type="button" class="set-row is-nav ${lead ? "has-lead" : ""} ${entry ? "is-entry" : ""} ${sub ? "has-sub" : ""} ${act ? "is-do" : ""} ${off ? "is-off" : ""} ${alert ? "is-alert-row" : ""}"
              ${off ? html`aria-disabled="true"` : ""}>
        ${mark}
        <span class="set-title">${title}${sub ? html`<span class="set-sub">${sub}</span>` : ""}</span>
        <span class="set-val"></span>
        ${act ? "" : html`<span class="set-chev">${icon("chevron")}</span>`}
      </button>
    `);
    const slot = row.querySelector(".set-val");
    if (value && typeof value === "object") slot.append(value);
    else if (value) slot.textContent = value;
    row.addEventListener("click", () => { if (!off) KN.motion.fire("nav", row); onTap(); });
    return row;
  }

  /** 戻せない操作の行。**赤い字だけ**（iPhone の設定の「〜を消す」と同じ）。その場で済む操作が基調色の字
      なので、色だけで「押すと何かが起きる・戻せない」が言える。 */
  function dangerRow({ title, onTap }) {
    const row = node(html`
      <button type="button" class="set-row is-danger">
        <span class="set-title">${title}</span>
      </button>
    `);
    row.addEventListener("click", onTap);
    return row;
  }

  /** その場で切り替わる行。絵は付けません。 */
  function switchRow({ title, on, onTap }) {
    const row = node(html`
      <button type="button" class="set-row is-sw" role="switch" aria-checked="${String(!!on)}">
        <span class="set-title">${title}</span>
        <span class="toggle" aria-hidden="true">
          <span class="toggle-mark"></span>
          <span class="toggle-knob"></span>
        </span>
      </button>
    `);
    row.addEventListener("click", () => { haptic(); onTap(!on); });
    return row;
  }

  /** 二択だが「オン/オフ」ではない行（並べ方、出す範囲…）。右にいまの値、
      押すと**その場に小窓**（`choose`）。スイッチにすると、**どちらがオンなのかを字で言えません**。
      印は「›」ではなく上下の山（⌃⌄）——「›」は先の一枚がある印なので、その場で選ぶ行に付けると嘘になる。 */
  function pickRow({ title, value, onTap }) {
    const row = node(html`
      <button type="button" class="set-row is-pick" aria-haspopup="menu">
        <span class="set-title">${title}</span>
        <span class="set-pick"><span class="set-val">${value || ""}</span>${icon("updown")}</span>
      </button>
    `);
    KN.motion.holdable(row.querySelector(".set-pick"));
    row.addEventListener("click", () => {
      KN.motion.fire("select", row);
      /* 小窓の口は値と山のところ。choose はこの押しの中で呼ばれるので、そこへ渡す。 */
      pickFrom = row.querySelector(".set-pick");
      try { onTap(); } finally { pickFrom = null; }
    });
    return row;
  }
  let pickFrom = null;

  /** 時刻の行（一日の始まり・終わり）。値は灰の札で、押すと車輪の小窓（`KN.ui.popTime`）。
      決まったらその場で預かる——「保存」を押させるためだけの一枚を持たない。 */
  function timeRow({ title, value, onPick }) {
    const row = node(html`
      <div class="set-row is-time">
        <span class="set-title">${title}</span>
        <button type="button" class="set-time" aria-label="${title}">${String(value).replace(/^0/, "")}</button>
      </div>
    `);
    const b = row.querySelector(".set-time");
    b.addEventListener("click", () => {
      haptic();
      KN.ui.popTime(b, { value, label: title, onPick });
    });
    return row;
  }

  /** 選ぶ。押した行の値のところに小窓が出て、いまのものに ✓（アップルの指針の「短い選択肢は
      画面を移らずに選ばせる」）。口の分からない呼ばれ方のときだけ、前と同じく一枚を重ねる。 */
  function choose({ title, value, options, onPick }) {
    if (pickFrom && pickFrom.isConnected && KN.ui.popOver) {
      const p = KN.ui.popOver(pickFrom, { role: "menu", side: "right", label: title, cls: "set-menu", lift: true });
      options.forEach((o) => {
        const on = o.id === value;
        const b = node(html`
          <button type="button" class="note-pop-item set-menu-item" role="menuitemradio" aria-checked="${String(on)}">
            <span class="set-menu-check">${on ? icon("check") : ""}</span>
            <span class="note-pop-main"><span>${o.label}</span>${o.note ? html`<small class="note-pop-sub">${o.note}</small>` : ""}</span>
          </button>
        `);
        b.addEventListener("click", () => {
          p.close();
          if (!on) { haptic(); onPick(o.id); }
        });
        p.el.append(b);
      });
      p.place();
      return;
    }
    const body = node(html`<div class="set-choose"></div>`);
    let h = null;
    options.forEach((o) => {
      const on = o.id === value;
      const row = node(html`
        <button type="button" class="set-row is-choice ${on ? "is-on" : ""}">
          <span class="set-title">${o.label}${o.note
            ? html`<span class="set-note">${o.note}</span>` : ""}</span>
          <span class="set-check">${on ? icon("check") : ""}</span>
        </button>
      `);
      row.addEventListener("click", () => {
        if (h) h.close();
        if (!on) { haptic(); onPick(o.id); }
      });
      body.append(row);
    });
    h = KN.ui.sheet({ title, content: body });
  }

  /* iOSでは書き込みは通ります（読み取りと違って権限を通らない）。それでも
     黙って失敗させないように、通らなかったら欄に出して手で選べるように
     します。 */
  function copyText(text, what) {
    KN.util.copy(text, { show: true }).then((ok) => KN.ui.toast(ok
      ? "コピーしました" : "コピーできませんでした"));
  }

  /** 字を書く欄を一つだけ置くカード。 */
  function fieldCard({ label, value, placeholder, hint, onSave }) {
    const wrap = node(html`
      <div class="set-card is-pad">
        <label class="field">
          <span class="field-label">${label}</span>
          <input class="input js-f" inputmode="url" enterkeyhint="done" autocapitalize="off" spellcheck="false"
                 placeholder="${placeholder || ""}" value="${value || ""}">
        </label>
      </div>
    `);
    const f = wrap.querySelector(".js-f");
    if (hint) f.setAttribute("inputmode", hint);
    /* 離れたときに預かります。設定の他の行が押した瞬間に効くのと同じ拍で、
       「保存」を押させるためだけの帯を持ちません。 */
    f.addEventListener("change", () => onSave(f.value.trim(), f));
    return wrap;
  }

  /* ---------------- 入口と、その先の一枚 ----------------

     中身の関数は、このファイルより後に読まれる settings-*.js にあります。
     読み込んだ時点ではまだ居ないので、組むときに `S` から引きます。
     タブの入口の名前と絵は下の帯と同じ（app.js の FACES）——帯で毎日見ている字と絵で探せるように。 */
  const SEATS = [
    { id: "daily",    label: "archive",  icon: "book",      sub: "日記の表示・季節・天気" },
    { id: "notes",    label: "notes",    icon: "notes",     sub: "並び順・ノートブック・タグ" },
    /* 買うもの（お店・カテゴリ…）は daily の一枚の下（下の帯と同じ五つの席。docs/settings.md「一つの道」）。 */
    { id: "tasks",    label: "daily",    icon: "checklist", sub: "タイムライン・買うもの" },
    { id: "social",   label: "social",   icon: "users-three",     sub: "家族・通知・書き出し" },
    { id: "health",   label: "health",   icon: "heart",     sub: "目標・取り込み" },
  ];

  /** 「›」の先。入口の一枚と、その先の詳細。 */
  const PAGES = {
    look:     { title: "表示と操作",         build: () => S.lookRows() },
    privacy:  { title: "通知とロック", build: () => privacyRows() },
    daily:    { title: "archive",  build: () => S.dailyPageRows() },
    notes:    { title: "notes",    build: () => S.notesPageRows() },
    tasks:    { title: "daily",    build: () => S.tasksPageRows() },
    social:   { title: "social",   build: () => S.socialPageRows() },
    health:   { title: "health",   build: () => S.healthPageRows() },
    /* **どの一枚にも、行く道は一つだけ**（同じところへ二か所から行けると、かえって迷う）。
       Dropbox は根っこの頭の一行だけから、バックアップ・連携・困ったときも根っこから。docs/settings.md「一つの道」。 */
    dropbox: { title: "Dropbox",     build: () => S.dropboxRows() },
    keep:     { title: "バックアップ", build: () => S.keepRows() },
    device:   { title: "ストレージ", build: () => S.deviceRows() },
    links:    { title: "連携", build: () => linkRows() },
    help:     { title: "困ったときは", build: () => S.troubleRows() },
    cal:       { title: "カレンダー", build: () => S.calRows() },
    slips:     { title: "日時変更の記録", build: () => S.slipRows() },
    slipsFine: { title: "詳細",   build: () => S.slipFineRows() },
    stores: { title: "お店",                 build: () => [S.storesGroup()] },
    cats:   { title: "カテゴリ",              build: () => [S.categoriesGroup()] },
    learned: { title: "学習した分類",     build: () => S.learnedRows() },
    icons:  { title: "アイコンの報告",         build: () => [S.iconGapsGroup(), S.iconReportsGroup()] },
    calHow:   { title: "ショートカットの作り方", build: () => S.calHowRows() },
    glanceHow: { title: "ウィジェットの作り方", build: () => S.glanceHowRows() },
    birthHow: { title: "誕生日のショートカット", build: () => S.birthHowRows() },
    relay:    { title: "中継サーバー",   build: () => S.relayRows() },
    relayHow: { title: "設置方法", build: () => S.relayHowRows() },
    sync:     { title: "端末間の同期", build: () => S.syncRows() },
    notesBooks: { title: "ノートブック", build: () => S.notesLabelList("nb") },
    notesTags:  { title: "タグ",         build: () => S.notesLabelList("tag") },
    /* 一つのノートブック・タグ。題はその名前なので、付け替えたら追いかけます
       （`title` が関数なら、組み直すたびに引く）。 */
    noteLabel:  { title: () => S.noteLabelTitle(), build: () => S.noteLabelRows() },
  };
  const titleOf = (page) => (typeof page.title === "function" ? page.title() : page.title);

  function onEnter() {
    ahead = [];
    /* 重なりは畳んで、根っこ一枚に戻します——前に開いたときの「›」の先が
       残っていると、歯車を押した人が、押した覚えのない紙を見ることになる。 */
    while (stack.length > 1) {
      const L = stack.pop();
      L.el.remove();
      if (L.handle) L.handle.abandon();
    }
    if (root) root.classList.toggle("is-two", two());
    cover();
    KN.edgeBack.clear(stack[0].el);
    stack[0].scroll.scrollTop = 0;
    render();
  }

  /* ---- 読み直しのあと、同じ奥へ（app.js の keepPlace・roadmap-seamless の N4） ----
     置くのは「›」の先の名前と送り位置だけ。押しのけた紙（中身が呼んだ側のもの）と、選んだものに
     よる一枚（noteLabel）から先は戻せないので、その手前まで。 */
  function where() {
    const out = [];
    for (const L of stack) {
      if (L !== stack[0] && (!L.id || L.id === "noteLabel")) break;
      out.push({ id: L.id || "", top: Math.round(L.scroll.scrollTop) });
    }
    return out;
  }

  /** 動かさずに重ねます（onEnter が根っこ一枚にしたあと）。 */
  function goTo(list) {
    if (!root || !stack.length || !Array.isArray(list)) return;
    for (let i = 0; i < list.length; i++) {
      const w = list[i] || {};
      let L = stack[0];
      if (i > 0) {
        if (!PAGES[w.id] || w.id === "noteLabel") break;
        const under = top();
        L = makeLayer(w.id);
        stack.push(L);
        root.append(L.el);
        paintLayer(L);
        cover();
        if (behind(under)) KN.edgeBack.rest(under.el);
      }
      if (w.top > 0) L.scroll.scrollTop = w.top;
      paintNav(L);
    }
    mark();
  }

  /** store が動いた。**重なっている紙は、ぜんぶ**組み直します——上の一枚
      だけにすると、戻ったときに古い数字が出ます（お店を消した直後の件数など）。 */
  function render() {
    if (!stack.length) return;
    stack.forEach(paintLayer);
  }

  /** 根っこ。開いた画面の設定が先、一般があと。 */
  function renderRoot(L) {
    const put = (list) => list.flat().filter(Boolean).forEach((n) => L.body.append(n));
    /* 保存できていないことは、いちばん先に言います。中へ入る前に目に
       入らないと、直せる人が直す機会を失うので。 */
    if (store.saveError()) L.body.append(saveErrorBanner());
    if (S.notesSyncAlert) put([S.notesSyncAlert()]);
    if (S.syncAlert) put([S.syncAlert()]);
    if (S.senderAlert) put([S.senderAlert()]);
    /* 写しの端末が困ったとき（js/replica.js の trouble）。数は出さない。押すと Dropbox（最後の控えの時刻はそこ）。 */
    const rep = KN.replica && KN.replica.trouble && KN.replica.trouble();
    if (rep) L.body.append(card(navRow({
      ico: "download", tint: TINT.warn, alert: true, onTap: () => go("dropbox"),
      title: rep === "fail" ? "iPhone のデータを読み込めませんでした" : rep === "far" ? "iPhone のデータが届いていません" : "iPhone のデータが更新されていません",
    })));
    /* 開いたときの点検（B4、backup.js の doubt）：記録が写しや控えより大きく少ない。
       記録は「自動バックアップ」へ。ノートは、その控えから消さずに合わせる。 */
    const doubt = KN.backup.doubt && KN.backup.doubt();
    if (doubt) L.body.append(card(
      doubt.record ? navRow({
        ico: "undo", tint: TINT.warn, title: "記録がバックアップより少なくなっています", alert: true,
        value: stampOf(doubt.record.at), onTap: () => go("keep"),
      }) : null,
      doubt.notes ? navRow({
        ico: "undo", tint: TINT.warn, title: "ノートがバックアップより少なくなっています", alert: true,
        value: stampOf(doubt.notes.at), onTap: () => mergeNotesFrom(doubt.notes.at),
      }) : null
    ));
    /* 外した過去のやること（印）が、開いても棚から戻らない（棚を読めない・棚に無い）。
       戻すのはバックアップ（Dropbox の控え・ファイル）から。 */
    const P = KN.todoPast;
    if (P && P.settled() && store.todoOut().length) L.body.append(card(navRow({
      ico: "undo", tint: TINT.warn, alert: true, onTap: () => go("keep"),
      title: P.status().phase === "off" ? "過去のやることを読み込めません" : "過去のやることが見つかりませんでした",
    })));
    // 過去のからだの記録（保2 の 2b）も同じ。
    const Q = KN.dietPast;
    if (Q && Q.settled() && store.dietOut().length) L.body.append(card(navRow({
      ico: "undo", tint: TINT.warn, alert: true, onTap: () => go("keep"),
      title: Q.status().phase === "off" ? "過去のからだの記録を読み込めません" : "過去のからだの記録が見つかりませんでした",
    })));
    put(rootRows());
  }

  function stampOf(iso) {
    const d = new Date(iso);
    if (!isFinite(d)) return "";
    return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  async function mergeNotesFrom(at) {
    const ok = await KN.ui.confirm({
      title: "ノートを統合しますか？",
      message: `${stampOf(at)} のバックアップにあるノートを、現在のノートに追加します。現在のノートは削除されません。`,
      okLabel: "統合",
    });
    if (!ok) return;
    const r = await KN.backup.mergeNotes(at);
    KN.ui.toast(r === "merged" ? "ノートを統合しました" : "ノートを統合できませんでした", { long: r !== "merged" });
    render();
  }

  /* 頭の Dropbox の一行の値：最後に届いた日。知らせの色は、端末の外のバックアップが古い・送れない（歯車の点）ときだけ
     ——手の書き出しも外のバックアップに数える（backup.js の offDeviceStale）。写しの端末の困りごとは頭の別の知らせ。
     値は7字まで（二面の左の列で 130px。「未接続」は iPhone の設定と同じ言い方。何日かは Dropbox の一枚に）。 */
  function dropboxNow() {
    const B = KN.backup;
    const stale = B.offDeviceStale && B.offDeviceStale();
    const alert = !!stale;
    if (KN.replica && KN.replica.on()) return { value: "閲覧専用", alert: false };
    const s = KN.dropbox.status();
    if (!s.connected) return { value: s.needsAuth ? "接続切れ" : "未接続", alert };
    if (stale && stale.stuck) return { value: "送信エラー", alert: true };
    if (!s.sender) return { value: "別の端末で送信", alert };
    if (!s.lastAt) return { value: "未送信", alert };
    const d = -KN.util.daysUntil(KN.util.dayKey(s.lastAt));
    return { value: d <= 0 ? "今日" : d === 1 ? "昨日" : `${d}日前`, alert };
  }

  /** 根っこの入口。どの歯車から開いても同じ並び：記録を守る二つ／見た目と操作／席／連携・困ったとき。
      **一つの一枚に道は一つ**——入口の先を、ほかの一枚から指さない（docs/settings.md「一つの道」）。
      右の値は、入口を開かずに分かる「いま」だけ（Dropbox に届いた日・基調色の粒・オンのもの・エラーの数）。
      下の一行は電話の幅で一行に収まる長さ（16字まで）。 */
  function rootRows() {
    const s = store.get();
    const a = store.ACCENTS.find((x) => x.id === s.settings.ink);
    const entry = (o) => { const r = navRow({ lead: "icon", entry: true, ...o }); if (o.page) r.dataset.page = o.page; return r; };
    const dbx = KN.dropbox ? dropboxNow() : null;
    return [
      card(
        /* 下の一行は付けない：値（届いた日・送れていない日数）が長くなっても一行に収まるように。 */
        dbx ? entry({ ico: "cloud", title: "Dropbox", ...dbx, page: "dropbox", onTap: () => go("dropbox") }) : null,
        entry({ ico: "download", title: "バックアップ", sub: "保存・復元・ストレージ", page: "keep", onTap: () => go("keep") })
      ),
      head("一般"),
      card(
        entry({
          ico: "palette", title: "表示と操作", sub: "外観モード・色・文字サイズ",
          /* 参考画面と同じで、いまの色をひと粒で。 */
          value: a ? node(html`<span class="set-dot" style="background:${a.swatch}"></span>`) : null,
          page: "look", onTap: () => go("look"),
        }),
        entry({ ico: "bell", title: "通知とロック", value: privacyNow(), page: "privacy", onTap: () => go("privacy") })
      ),
      head("画面ごとの設定"),
      card(...SEATS.map((t) => entry({ ico: t.icon, title: t.label, sub: t.sub, page: t.id, onTap: () => go(t.id) }))),
      card(
        entry({ ico: "link", title: "連携", sub: "端末間の同期・ショートカット", page: "links", onTap: () => go("links") }),
        entry({
          ico: "flag", title: "困ったときは", sub: "診断情報・データのチェック",
          value: KN.errlog && S.errCount() ? `${S.errCount()}件` : "", page: "help", onTap: () => go("help"),
        })
      ),
    ];
  }

  /* ---- 通知・プライバシー ---- */
  const notifyCan = () => !!(KN.notify && KN.notify.supported()) && !(KN.replica && KN.replica.guest());
  const badgeCan = () => !!(KN.app.appBadge && KN.app.appBadge.supported());
  /** 入口の値：オンのものだけ名前で。どちらも切ってあれば「オフ」。 */
  function privacyNow() {
    const on = (notifyCan() && KN.notify.enabled()) || (badgeCan() && KN.app.appBadge.enabled());
    const lock = KN.lock && KN.lock.supported() && KN.lock.enabled();
    return [on && "通知", lock && "ロック"].filter(Boolean).join("・") || "オフ";
  }
  function privacyRows() {
    return [
      notifyCan() || badgeCan() ? head("通知") : null,
      ...S.notifyRows(),
      head("ロック"),
      ...S.lockRows(),
    ];
  }

  /* ---- 連携：外の道具（同期の部屋・中継所）と、ショートカットの組み方。Dropbox は根っこの頭（使いみちが多いので一枚に）、
     小窓の組み方は Dropbox の一枚（小窓へ写すの隣）——どれも道は一つ ---- */
  function linkRows() {
    const s = store.get();
    const apple = KN.ics && KN.ics.apple();
    /* 3台の同期の部屋（js/sync.js）。止めてある版（phase が off）では出さない——前の「同期」の一枚と同じ。 */
    const room = KN.sync && KN.sync.status().phase !== "off";
    return [
      card(
        room ? navRow({ title: "端末間の同期", value: S.syncValue(), onTap: () => go("sync") }) : null,
        KN.replica && KN.replica.guest() ? null : navRow({
          title: "中継サーバー", value: KN.healthRelay && KN.healthRelay.configured() ? KN.healthRelay.host() : "未設定",
          onTap: () => go("relay"),
        })
      ),
      ...shortcutRows(s, apple),
    ];
  }

  function shortcutRows(s, apple) {
    const cut = card(
      /* カレンダーはショートカット App のある端末だけ。畳んだ面（calShortcut）は、入れているあいだは出す。 */
      apple && !(KN.util.folded("calShortcut") && s.settings.calShortcut !== true) ? navRow({
        title: "カレンダー", value: s.settings.calShortcut === true ? "オン" : "オフ", onTap: () => go("cal"),
      }) : null,
      KN.util.folded("googleImport") ? null : navRow({ title: "誕生日のショートカット", onTap: () => go("birthHow") })
    );
    /* ショートカットの作り方集。「URLを開く」は Safari 側（記録が別）に入るので使わず「アプリを開く」
       （docs/health.md「Siri から買うものへ」）。席は選べない＝居た場所へ戻る。中継所のURLはここに出さない。 */
    const recipes = apple ? [
      more("お店に着いたら「買うもの」を開く", "「ショートカット」アプリの「オートメーション」で「＋」をタップし、「到着」でお店を選びます。「すぐに実行」を選び、「アプリを開く」で「くらしノート」を指定します。最後に表示していた画面が開くので、「買うもの」を表示した状態で閉じておいてください。"),
      more("寝る前に日記を開く", "「オートメーション」で「＋」をタップし、「睡眠」（集中モード）または「時刻」を選びます。「すぐに実行」を選び、「アプリを開く」で「くらしノート」を指定します。archive を表示した状態で閉じておいてください。"),
      more("Apple Watch から追加する", "中継サーバーの「Siri 用ショートカットの作り方」で作成した「買うものに追加」は、Apple Watch でも使えます。「Hey Siri、買うものに追加」と話しかけてください。"),
      /* 開く席は選べないので、ウィジェットは「足す」ボタン。@@ はやること（health-relay.js の TODO_MARK）。 */
      more("ホーム画面から追加する", "「買うものに追加」を複製し、名前を「やることに追加」に変更します。送信の前に「テキスト」アクションを追加し、「@@」に続けて入力の内容を入れます。2つを同じフォルダに入れ、ホーム画面を長押しして「編集」→「ウィジェットを追加」→「ショートカット」の中サイズを選び、そのフォルダを指定します。"),
    ] : [];
    return cut || recipes.length ? [head("ショートカット"), cut, ...recipes] : [];
  }

  /* 直近の保存が容量不足などで失敗したままのとき、直るまでずっと出す行。
     一度きりのトーストは読み飛ばされて忘れられるので、ここには「保存済み
     ではない」という事実を、直るまで居座らせます（store.js の saveError）。 */
  function saveErrorBanner() {
    return node(html`
      <section class="settings-group">
        <div class="set-card is-alert">
          <div class="set-row">
            <span class="set-title">データを保存できていません<span class="set-note">端末の空き容量を確認してください。</span></span>
          </div>
        </div>
      </section>
    `);
  }

  /* 目次のいちばん下に、アプリの名乗り（絵・名前・「データはこの端末の中だけに」・案内）
     は置かない。
     設定を開く人は直したいものを探している。保存先の話はバックアップの中で、要る文脈と一緒に出す。 */

  Object.assign(S, { back, go, TINT, card, head, foot, more, navRow, dangerRow, switchRow, pickRow, timeRow, choose, render, copyText, fieldCard, rootRows, privacyRows, linkRows, PAGES });

  KN.screens = KN.screens || {};
  KN.screens.settings = { mount, render, onEnter, where, goTo, canForward, forward };
})();
