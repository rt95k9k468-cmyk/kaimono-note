/* =========================================================
   くらしノート — shopping list screen
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, frag, icon, yen } = KN.util;
  const store = KN.store;

  let root = null;
  let startPick = null;   // まとめて選ぶ（js/pick-many.js）
  let els = {};
  let query = "";              // folded, from the search bar
  /* 店で絞る（S1。docs/shopping.md「S1〜S4」）：選んだ店の id、null＝すべて。覚えない（開き直せば すべて）。 */
  let shopAt = null;
  let askAt = null;   // 次の一回の丸で値段を訊く店（丸の長押しから）
  /* 値段を訊いている最中の品（店で絞っているとき）。二度目の✓は聞かない。 */
  const finishing = new Set();

  /* ---------------- mount (static chrome) ---------------- */

  function mount(el) {
    root = el;
    root.innerHTML = "";

    const chrome = node(html`
      <div class="stack">
        ${/* 上の帯（題・今日へ戻る・さがす・設定）は、この画面の外——全タブで一つの帯（js/head.js）に居る。 */""}
        <div class="search-wrap js-search-wrap">
          <div class="search-bar">
            ${icon("search")}
            <input class="search-input js-search" placeholder="買うものを検索" aria-label="買うものを検索"
                   autocomplete="off" spellcheck="false" enterkeyhint="search">
            <button class="icon-btn js-search-clear is-sm" aria-label="検索をクリア" hidden>${icon("close")}</button>
          </div>
        </div>

        ${/* 進み具合の帯も、カテゴリで絞る札の帯も置かない（見るのは「あと何を買うか」。価格の札は残す）。
              頭の行（買うもの｜価格とかご）は紙の頭、daily の「今日｜週｜月」と同じ所。 */""}
        <div class="tl-sheet js-sheet">
          <div class="js-body"></div>
        </div>
      </div>
    `);

    root.append(chrome);

    els = {
      searchBtn:  KN.head.els.searchBtn,
      mine:       () => KN.head.mine("list"),
      screen:     root,
      searchWrap: chrome.querySelector(".js-search-wrap"),
      search:     chrome.querySelector(".js-search"),
      searchClear: chrome.querySelector(".js-search-clear"),
      body:       chrome.querySelector(".js-body"),
    };

    els.row = rowOf("list");
    chrome.querySelector(".js-sheet").prepend(els.row);
    els.stores = node(html`<div class="shop-stores"></div>`);
    els.body.before(els.stores);
    KN.ui.pressMenus(els.stores, ".chip", (chip) => {
      const st = store.getStore(chip.dataset.id);
      return KN.shopMenus.shop(st, drawable().filter((i) => !i.checked && (!st || atShop(i, st.id))), () => { if (chip.getAttribute("aria-pressed") !== "true") chip.click(); startPick(); });
    });
    /* まとめて選ぶ（js/pick-many.js）：まだの行だけ。 */
    startPick = KN.pickMany.wire(root, { rows: ".item-wrap[data-item-id]:not(:has(> .is-checked))", id: (el) => el.dataset.itemId, can: () => !store.replica(), tools: KN.shopMenus.many });

    /* 紙を横に払うと、日が動きます（ほかのタブと同じ手つき・同じ一つの
       仕掛け js/day-swipe.js）。買うものの紙は日で中身が変わらないので、
       隣の紙は組みません——紙は指に少しついて戻り、動くのは題と暦の日
       だけです（docs/shared-header.md の「決めたこと」の2）。掴み手は暦を引くものなので、そこから始まった指は
       取りません。行の上からも払えます——行ごとの払い（右で★・左で
       アーカイブ）は、日を払うのと取り合うので置かない。 */
    const sheet = chrome.querySelector(".js-sheet");
    KN.daySwipe.wire({
      viewport: sheet,
      surface: sheet,
      track: els.body,
      ignore: ".shop-stores, .shop-faces",
      day: () => KN.head.shopDay(),
      step: (d, dir) => KN.util.shiftDay(d, dir),
      commit: (key) => KN.head.shopGo(key),
      busy: () => !KN.head.mine("list") || KN.reorder.isActive(),
    });

    /* 歯車は帯（head.js）が結びます。虫めがねは共通の一つで、応えるのは
       持ち主のときだけ（`els.mine`）。境目の線（is-stuck）は、ほかのタブと
       同じく出しません——帯は送られないので「貼りついた」がありません。 */
    KN.ui.wireSearch(els, () => render(), (q) => { query = q; });
  }

  /* ---------------- 頭の行（docs/shopping.md「daily のかご」） ---------------- */

  /** かごの右肩に残りの品数。押していないかご（daily）は読み上げにも言う。 */
  function paintCart(b) {
    const n = store.get().items.filter((i) => !i.checked && store.getProduct(i.productId)).length;
    b.dataset.n = n || "";
    if (b.getAttribute("aria-pressed") !== "true") b.setAttribute("aria-label", n ? `買うもの ${n}品` : "買うもの");
  }

  /** 買うもの・価格の頭の行。daily の行と同じ作りで、かごは同じ右の端。 */
  function rowOf(on) {
    const el = node(html`
      <div class="wk-faces shop-faces">
        <div class="seg" role="group" aria-label="表示の切り替え">
          <button type="button" class="seg-btn" data-face="list" aria-pressed="${String(on === "list")}">買うもの</button>
          <button type="button" class="seg-btn" data-face="prices" aria-pressed="${String(on === "prices")}">価格</button>
        </div>
        <button type="button" class="wk-cart" aria-pressed="true" aria-label="やることに戻る">${icon("cart")}</button>
      </div>
    `);
    el.addEventListener("click", (e) => {
      if (e.target.closest(".wk-cart")) { KN.app.showScreen("todo"); return; }
      const b = e.target.closest(".seg-btn");
      if (b && b.dataset.face !== on) KN.app.showScreen(b.dataset.face);
    });
    KN.ui.pressMenus(el, ".seg-btn, .wk-cart", (b) => KN.socialMenus.tab(b.dataset.face === "prices" ? "prices" : "shop"));
    return el;
  }

  /* ---------------- the add sheet ---------------- */

  /* One form for everything a new line on the list needs: what it is, how
     many, and which aisle it belongs to. The name field still suggests as you
     type — tapping a suggestion is what turns 「ぎゅうにゅう」 into the 牛乳
     already on file, with its prices and its category, instead of a second
     product with the same name.

     It closes after each add. Staying open saved a tap, and cost the sight of
     the row that had just appeared — the sheet sat over the list it had
     changed. One add, one close; the ＋ is under the thumb for the next. */
  /* iOS に閉じられたら、書きかけを戻す（ui.js の keepDraft・N8）。 */
  KN.ui.reopen("shop-add", () => openAddSheet());
  function openAddSheet() {
    KN.motion.fire("save");

    let picked = null;        // an existing product chosen from the suggestions
    let catTouched = false;   // the category was set by hand, so stop guessing
    let fav = false;          // ★ — part of the trip being shopped now

    /* No 個数 here. It was a stepper that said 1 nearly every time, in a form
       whose whole job is to be over quickly; the quantity is a detail about a
       line that already exists, and the row's own sheet is where it belongs.
       The ★ took its place, because *that* is a decision made while writing
       the list — this trip or sometime — and going back to set it afterwards
       is the trip through the list the button was meant to save. */
    /* 直す紙と同じ形（product-sheet.js の frame、roadmap-2.0 の V23）。下の配線は
       その口（名前・★・メモ・候補・最安・行き先・カテゴリ）を使います。 */
    const f = KN.productSheet.frame({ fav: false, chips: true });
    const body = f.body;
    const nameEl = f.name;
    nameEl.setAttribute("data-yomi", "");   // 変換を覚える欄（KN.yomi）
    const memoEl = f.memo;
    const acHost = f.ac;
    const known  = f.known;
    const favBtn = f.fav;

    const foot = node(html`<button class="btn btn-primary btn-block js-add" disabled>追加</button>`);
    const addBtn = foot;

    const handle = KN.ui.sheet({ title: "買うものを追加", hero: f.hero, content: body, footer: foot, guard: true,
      rec: [], draft: { kind: "shop-add" } });
    /* ＋を押した一拍のうちに名前の欄へ（iOS は操作のうちの focus でしかキーボードを出さない。
       ui.js の focusNow）。 */
    KN.ui.focusNow(nameEl);

    const cat = f.cat;
    cat.onSelect(() => { catTouched = true; paintMark(); });
    /* 頭の絵。押すと選べる。icon は undefined＝触っていない（品物の絵か、名前から推す絵）・null＝自動・鍵。 */
    let icon;
    function draftOf() {
      const name = nameEl.value.trim();
      const base = picked || store.findProductByName(name);
      return { name: base ? base.name : name, categoryId: picked ? picked.categoryId : cat.current,
        icon: icon !== undefined ? icon : base && base.icon };
    }
    function paintMark() { f.mark.innerHTML = store.productMark(draftOf()); }
    paintMark();
    f.mark.addEventListener("click", () => {
      const d = draftOf();
      KN.productSheet.openIconPicker(d, () => { icon = d.icon; paintMark(); });
    });
    function saveIcon(productId) {
      if (icon === undefined) return;
      store.update((s) => {
        const rec = s.products.find((x) => x.id === productId);
        if (rec) rec.icon = icon;
      });
    }

    favBtn.addEventListener("click", () => {
      /* ★の印は frame が先に付け替えている。 */
      fav = favBtn.classList.contains("is-on");
      KN.motion.fire("save");
    });

    /* Everything the name field drives: the button, the suggestions, and —
       until the category is touched by hand — the guess underneath it. */
    function onName() {
      const typed = nameEl.value.trim();
      addBtn.disabled = !typed;
      // Typing on past a chosen suggestion means it is no longer that product.
      if (picked && KN.util.foldKana(picked.name) !== KN.util.foldKana(typed)) {
        picked = null;
        icon = undefined;   // 前の品物に選んだ絵は持ち越さない
        known.hidden = true;
      }
      if (!picked && !catTouched) cat.set(typed ? store.guessCategory(typed) : store.OTHER_CATEGORY);
      /* 分けて入れるときは、押す前にボタンがそう言う。 */
      const n = pieces().length;
      addBtn.textContent = n >= 2 ? `${n}件に分けて追加` : "追加";
      renderSuggestions(nameEl, acHost, typed, choose, addOften);
      paintMark();
    }

    /* 「牛乳、卵、パン」は三つ（docs/roadmap.md の R1）。候補から選んだ品物は、
       名前に読点があっても一つ。登録済みの名前に入っている読点でも分けない。 */
    function pieces() {
      if (picked) return [picked.name];
      const S = KN.splitItems;
      const typed = nameEl.value.trim();
      if (!S || !typed) return typed ? [typed] : [];
      return S.shop(typed, store.get().products.map((p) => p.name));
    }

    /* 一行の欄は改行を持てないので、貼りつけた改行は読点にして見せます
       ——黙って消すと「牛乳卵パン」という一つの名前になります。 */
    nameEl.addEventListener("paste", (e) => {
      const txt = e.clipboardData && e.clipboardData.getData("text");
      if (!txt || !/[\r\n]/.test(txt.trim())) return;
      e.preventDefault();
      const flat = txt.trim().split(/\s*(?:\r?\n|\r)+\s*/).filter(Boolean).join("、");
      const a = nameEl.selectionStart ?? nameEl.value.length;
      const b = nameEl.selectionEnd ?? a;
      nameEl.setRangeText(flat, a, b, "end");
      onName();
    });

    /* A suggestion tapped: from here the form is about that product, so its
       category comes along and the sheet says which one it landed on. */
    function choose(product) {
      picked = product;
      icon = undefined;
      KN.util.putText(nameEl, product.name, null, chosen);   // 変換中に押されても打てなくならないように（後始末は置いたあと）
    }
    function chosen() {
      const product = picked;
      if (!product) return;
      addBtn.disabled = false;
      catTouched = false;
      cat.set(product.categoryId);
      const best = store.bestPrice(product);
      const st = best ? store.getStore(best.storeId) : null;
      known.hidden = !(best && st);
      known.textContent = best && st ? `${store.currentPrices(product).length > 1 ? "最安 " : ""}${st.name} ${yen(best.price)}` : "";
      acHost.innerHTML = "";
      paintMark();
      nameEl.focus();
    }

    nameEl.addEventListener("input", onName);
    nameEl.setAttribute("enterkeyhint", "enter");
    memoEl.setAttribute("enterkeyhint", "enter");
    /* 改行キーは、足して紙を開いたまま空にし、続けて次を打てる。
       「追加」を押したら、足して閉じ、紙の頭が一覧のその行へ飛んで入る。 */
    nameEl.addEventListener("keydown", (e) => {
      if (!KN.util.isEnter(e)) return;
      e.preventDefault();
      submit({ keep: true });
    });
    memoEl.addEventListener("keydown", (e) => {
      if (KN.util.isEnter(e)) { e.preventDefault(); submit({ keep: true }); }
    });
    addBtn.addEventListener("click", () => submit());

    /* 続けて打つために、紙を開いたときの姿へ戻す（キーボードは出したまま）。 */
    function again() {
      picked = null;
      icon = undefined;
      catTouched = false;
      fav = false;
      nameEl.value = "";
      f.resetMemo();
      known.hidden = true;
      favBtn.classList.remove("is-on");
      favBtn.setAttribute("aria-pressed", "false");
      cat.set(store.OTHER_CATEGORY);
      onName();
      nameEl.focus();
    }

    /* 打つ前は、よく買う物（いまリストに無いもの）の札。押せばそのまま足し、紙は開いたまま。 */
    function addOften(product) {
      if (store.get().items.some((i) => i.productId === product.id && !i.checked)) return;
      const rec = store.addItem(product.id);
      KN.motion.fire("save");
      flashRow(rec.id);
      KN.ui.toast(`「${product.name}」を追加しました`, {
        action: { label: "元に戻す", onClick: () => store.update((s) => { s.items = s.items.filter((i) => i.id !== rec.id); }) },
      });
      onName();
    }

    function submit({ keep = false } = {}) {
      const typed = nameEl.value.trim();
      if (!typed) { nameEl.focus(); return; }

      const many = pieces();
      if (many.length >= 2) { submitMany(typed, many, keep); return; }
      /* 名前の後ろの「3個」「298円」は品名に入れない。数はメモへ、値段は一言の「◯円を記録」から品物の紙の値段の欄へ
         （店は紙で選ぶ——店の無い値段はどこにも出ないので、黙って記録しない。点検4）。 */
      const cut = picked ? { name: typed, qty: "", price: null } : KN.splitItems.tail(typed, store.findProductByName);
      const name = cut.name;

      const product = picked || store.findProductByName(name)
        || store.addProduct({ name, categoryId: cat.current });

      /* A category chosen by hand outranks the guess, and is remembered — the
         next 「コンソメ」 lands where this one did without being told again.
         Applied even when the product was just created with that category:
         the guess and the choice agreeing does not make it a guess. */
      if (catTouched) {
        store.update((s) => {
          const rec = s.products.find((x) => x.id === product.id);
          if (rec) { rec.categoryId = cat.current; rec.catManual = true; }
        });
        store.learnCategory(product.name, cat.current);
      }

      saveIcon(product.id);

      const memo = [cut.qty, memoEl.value.trim()].filter(Boolean).join(" ");
      const already = store.get().items.find((i) => i.productId === product.id && !i.checked);
      let itemId, said;
      if (already) {
        // Already on the list: nothing to add, but the ★ and the memo are
        // still what was just said about it.
        store.update((s) => {
          const rec = s.items.find((i) => i.id === already.id);
          if (!rec) return;
          if (memo) rec.memo = memo;
          if (fav) rec.fav = true;
        });
        itemId = already.id;
        said = `「${product.name}」はすでに買うものにあります`;
      } else {
        const rec = store.addItem(product.id, { memo });
        if (fav) store.update((s) => {
          const it = s.items.find((i) => i.id === rec.id);
          if (it) it.fav = true;
        });
        const c = store.getCategory(product.categoryId);
        itemId = rec.id;
        // 絵文字は出しません（最優先の約束事）。棚の名前だけで足ります。
        said = `「${product.name}」を${c.name}に追加しました`;
      }
      KN.motion.fire("save");
      const priced = cut.price ? { action: { label: `${cut.price.toLocaleString()}円を記録`,
        onClick: () => KN.productSheet.open(product.id, { itemId, price: cut.price }) } } : undefined;
      /* 改行キー：紙は開いたまま空にして、次を打つ（後ろの一覧で行が光る）。 */
      if (keep) {
        KN.ui.toast(said, priced);
        flashRow(itemId);
        again();
        return;
      }
      /* 「追加」：閉じて、紙の頭がその行へ飛んで入る（トーストは出さない——
         行そのものが、どこに入ったかを言う）。行が見つからなければ、前のとおりトースト。 */
      const from = f.hero.getBoundingClientRect();
      const ghost = { mark: store.productMark(product), name: product.name,
        cat: store.productInk(product), z: Number(handle.el.style.zIndex) + 1 };
      /* 紙そのものは、やめたときと同じく＋へ縮んで帰る。
         行へ入るのは頭の絵と名前（landOnRow）。 */
      f.hero.style.visibility = "hidden";
      handle.close();
      landOnRow(itemId, from, ghost, said);
      if (priced) KN.ui.toast(said, priced);
    }

    /* 紙の頭（絵と名前）が、一覧のその行の場所・大きさへ飛んで入り、着いたら行が光る。 */
    function landOnRow(itemId, from, g, said) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const wrap = els.body.querySelector(`.item-wrap[data-item-id="${itemId}"]`);
        const target = wrap && (wrap.querySelector(".item") || wrap);
        if (!target) { KN.ui.toast(said); return; }
        const scroller = KN.app.scrollerOf(document.querySelector('.screen[data-screen="list"]'));
        let to = target.getBoundingClientRect();
        const vh = window.innerHeight;
        if (scroller && (to.top < 80 || to.bottom > vh - 120)) {
          scroller.scrollTop += to.top - vh / 3;
          to = target.getBoundingClientRect();
        }
        if (KN.motion.still() || !from.width) { flashRow(itemId); return; }
        const el = node(html`
          <div class="land-ghost" aria-hidden="true" style="--cat:${g.cat}">
            <span class="land-mark">${g.mark}</span><span class="land-name">${g.name}</span>
          </div>`);
        el.style.zIndex = String(g.z);
        document.body.append(el);
        target.style.visibility = "hidden";
        const box = (r) => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
        const a = el.animate([
          { ...box(from), borderRadius: "28px" },
          { ...box(to), borderRadius: getComputedStyle(target).borderRadius || "16px" },
        ], { duration: KN.motion.ms("--m-land"), easing: KN.motion.ease("--push-e"), fill: "forwards" });
        const done = () => {
          el.remove();
          target.style.visibility = "";
          flashRow(itemId);
        };
        a.finished.then(done, done);
      }));
    }

    /* 分けて入れる。棚は一つずつ推し直します——「牛乳、洗剤」を同じ棚に
       入れる理由はないので。手で選んだ棚だけは、新しく作る品物みんなへ。
       ★とメモは、打った人が一度に言ったことなので、どの行にも付けます
       （消すより、余ったものを直すほうが安い）。 */
    function submitMany(whole, names, keep) {
      const memo = memoEl.value.trim();
      /* ★と手で選んだ棚は今の値を取っておく（改行キーなら again() が紙を空に戻し、次の品を打ちはじめる）。 */
      const kept = { fav, catId: catTouched ? cat.current : null };
      const made = [];      // この一押しで作った品物（ひとつにするとき片づける）
      const added = [];     // この一押しで足した行
      let dup = 0;
      names.forEach((one) => {
        const cut = KN.splitItems.tail(one, store.findProductByName), name = cut.name;
        let product = store.findProductByName(name);
        if (!product) {
          product = store.addProduct({ name,
            categoryId: catTouched ? cat.current : store.guessCategory(name) });
          if (!product) return;
          made.push(product.id);
        }
        if (store.get().items.some((i) => i.productId === product.id && !i.checked)) { dup++; return; }
        const rec = store.addItem(product.id, { memo: [cut.memo, memo].filter(Boolean).join(" ") });
        if (fav) store.update((s) => {
          const it = s.items.find((i) => i.id === rec.id);
          if (it) it.fav = true;
        });
        added.push(rec.id);
      });
      KN.motion.fire("save");
      if (keep) again(); else handle.close();

      if (!added.length) {
        KN.ui.toast("すべて買うものに追加済みです");
        return;
      }
      KN.ui.toast(`${added.length}件に分けて追加しました${dup ? `（${dup}件は追加済み）` : ""}`, {
        action: { label: "1つにまとめる", onClick: () => joinBack(whole, added, made, memo, kept) },
      });
    }

    /* 「ひとつにする」：分けて足した行と、そのとき作った品物を片づけて、打った
       とおりの一つの名前で入れ直します。作った品物は、そのあと値段が付いて
       いたら残します（もう別の用で使われているので）。 */
    function joinBack(whole, added, made, memo, kept) {
      const drop = new Set(added);
      store.update((s) => {
        s.items = s.items.filter((i) => !drop.has(i.id));
        const used = new Set(s.items.map((i) => i.productId));
        s.products = s.products.filter((p) =>
          !made.includes(p.id) || used.has(p.id) || (p.prices && p.prices.length));
      });
      const product = store.findProductByName(whole)
        || store.addProduct({ name: whole, categoryId: kept.catId || store.guessCategory(whole) });
      if (!product) return;
      if (store.get().items.some((i) => i.productId === product.id && !i.checked)) return;
      const rec = store.addItem(product.id, { memo });
      if (kept.fav) store.update((s) => {
        const it = s.items.find((i) => i.id === rec.id);
        if (it) it.fav = true;
      });
      KN.ui.toast(`「${product.name}」を1つにまとめました`);
    }

    renderSuggestions(nameEl, acHost, "", choose, addOften);
    return handle;
  }

  /* 行が一度だけ光る（足した行の居場所。--m-flash）。 */
  function flashRow(itemId) {
    requestAnimationFrame(() => {
      const w = els.body && els.body.querySelector(`.item-wrap[data-item-id="${itemId}"]`);
      if (!w) return;
      w.classList.remove("is-flash");
      void w.offsetWidth;
      w.classList.add("is-flash");
      setTimeout(() => w.classList.remove("is-flash"), KN.motion.ms("--m-flash") + 100);
    });
  }

  /* ---------------- suggestions ---------------- */

  /* Matched on the folded name, so a single 「え」 already surfaces
     「エマール」 — nobody switches to katakana to search their own list. */
  function renderSuggestions(input, host, typed, onPick, onOften) {
    const q = KN.util.foldKana(typed);
    const onList = new Set(store.get().items.filter((i) => !i.checked).map((i) => i.productId));
    /* 打つ前は、よく買う物。押せばそのまま足す（onOften）。 */
    const often = !q && onOften && KN.insights && KN.insights.oftenBought ? KN.insights.oftenBought() : [];
    /* 変換前の平仮名でも引く（KN.yomi。「ぎゅう」で「牛乳」）。 */
    const found = q ? store.get().products
      .map((p) => ({ p, h: KN.yomi.hit(p.name, typed) }))
      .filter((r) => r.h >= 0)
      .sort((a, b) => a.h - b.h || a.p.name.localeCompare(b.p.name, "ja"))
      .slice(0, 8)
      .map((r) => r.p) : often;

    if (!found.length) { host.innerHTML = ""; return; }

    /* 候補は、名前の下に横一列の札（場所を取らない）。
       リストにあるものは薄く。入れものは打つたびに使い回す（組み直すと開く動きが毎字
       走って、瞬いて見えた）。 */
    let box = host.querySelector(".ac-chips");
    if (!box) {
      box = node(html`<div class="ac-chips" role="listbox"></div>`);
      host.innerHTML = "";
      host.append(box);
    } else {
      box.innerHTML = "";
    }
    box.classList.toggle("is-often", !q);
    box.scrollLeft = 0;

    found.forEach((p) => {
      const chip = node(html`
        <button type="button" class="chip ac-chip ${onList.has(p.id) ? "is-listed" : ""}" role="option"
                style="--cat:${store.productInk(p)}">
          <span class="ac-mark" aria-hidden="true">${store.productMark(p)}</span><span>${p.name}</span>
        </button>
      `);
      // Keep the caret where it is; a suggestion is not somewhere to move to.
      chip.addEventListener("mousedown", (e) => e.preventDefault());
      chip.addEventListener("click", () => (q ? onPick(p) : onOften(p)));
      box.append(chip);
    });
  }

  /* ---------------- render ---------------- */

  /* 描けるものだけ。`products` に無い `productId` の品物が一つでもあると、リストは「空ではない」
     のに描ける行が無く、空の案内も出ずに真っ白になる。読み込みでは reconcile() が外すが、
     動いている最中の食い違い（品物を消す途中で落ちた・戻した控えが崩れていた）
     はここまで来る。**消さない**——飛ばして描くだけ。 */
  const drawable = () => store.get().items.filter((i) => store.getProduct(i.productId));

  function render() {
    /* 暦は帯（全タブで一つ）に置きます。印の無い一枚で、価格と分け合う
       ——紙を下げて価格へ移っても、暦は差し替わりません（head.js）。
       題に「いま見ている日」を塗るのも、あちらが持ちます。 */
    KN.head.putCal("list", KN.head.shopCal());
    paint();
  }

  /** 暦より下（店の札・紙・品数）。日を払ったとき（dayMoved）もここ——紙だけ組むと、店の札が前の日に残り、
      今日へ戻ると札は店のまま一覧は全部になる。 */
  let paintedDay = "";
  function paint() {
    const items = drawable();
    paintedDay = KN.head.shopDay() || "";

    /* Searching narrows the rows, not the header: the counts above still
       describe the whole trip, because a search is a way of looking at the
       list rather than a change to it. 店で絞るのも同じ（数は旅ぜんぶ）。 */
    const today = !(KN.head.shopDay() < KN.util.todayKey());   // 先の日もリストのまま
    paintStores(today && !query && !restock && items.some((i) => !i.checked));   // よく買う物を足しているあいだは出さない（札が下へ逃げる）
    const at = today && shopAt;
    renderBody((query ? items.filter(matchesQuery) : items).filter((i) => !at || i.checked || atShop(i, at)));
    paintCart(els.row.querySelector(".wk-cart"));
    awake.recheck();
  }

  /* ---------------- 店で絞る（S1） ----------------
     紙の頭に すべて｜店… の札。店を押すと「その店が最安の品＋値段の無い品」だけ。もう一度押すか すべて で戻る。 */
  function atShop(item, storeId) {
    const best = store.bestPrice(store.getProduct(item.productId));
    return !best || best.storeId === storeId;
  }
  function paintStores(show) {
    const stores = show ? store.sortedStores() : [];
    if (shopAt && !stores.some((x) => x.id === shopAt)) shopAt = null;
    if (!stores.length) { els.stores.replaceChildren(); return; }
    KN.ui.chipRow(els.stores, [{ id: "", label: "すべて" }].concat(stores.map((x) => ({ id: x.id, label: x.name, color: x.color }))), {
      activeId: shopAt || "",
      onPick: (id) => {
        shopAt = id && id !== shopAt ? id : null;
        KN.motion.fire("select");
        render();
      },
    });
  }

  /** Name, memo, or category — whichever the query happens to be. */
  function matchesQuery(item) {
    const p = store.getProduct(item.productId);
    if (!p) return false;
    const cat = store.getCategory(p.categoryId);
    return KN.yomi.has(p.name, query)
      || KN.yomi.has(item.memo, query)
      || (!!cat && KN.yomi.has(cat.name, query));
  }

  function renderBody(items) {
    /* 組み直す前に、いまどの行がどこに居るかを測ります。組み終わってから
       settle() を呼ぶと、動いた行が「もといた場所」から滑ってきます
       （ui.js の flipRows）。丸ごと入れ替わるとき（検索）
       は、向こうが自分で見送ります。 */
    const settle = KN.ui.flipRows(els.body, ".item-wrap, .shelf-head, .trip-head, .day-bought-head");   // 頭も行と一緒に
    /* 一覧は外で組み、いまの一覧の違う物だけを差し替える（js/keep.js）。変わらない行は前の行のまま。 */
    const put = (...xs) => { const f = document.createDocumentFragment(); f.append(...xs); KN.keep.kids(els.body, [...f.childNodes]); };

    /* 暦で今日でない日に合わせていたら、紙は**その日に買ったもの**だけ。何も買っていない日は「◯月◯日に買ったもの 0」だけ。探しているあいだは、日に
       関係なくリストを探します（探した結果によその日を混ぜないので）。 */
    const day = KN.head.shopDay();
    if (!query && day && day < KN.util.todayKey()) {
      put(dayBought(items.filter((i) => i.checked), day));
      settle();
      return;
    }

    if (!items.length) {
      // An empty search is not an empty list.
      put(query || shopAt
        ? node(html`
            <p class="empty is-quiet">
              見つかりませんでした
            </p>`)
        : emptyState(true));
      return;
    }

    const active = items.filter((i) => !i.checked);
    const checked = items.filter((i) => i.checked);
    const trip = active.filter((i) => i.fav);
    /* 左にリスト、右に選んだ品の値段と「そろそろ」（docs/redesign.md R5。二列は中身 768px から、狭い幅は右が下へ）。
       並べ替えは左の一列の中だけ。 */
    const main = KN.keep.box(node(html`<div class="sh-main"></div>`));
    const done = () => { put(main, sideCol(main)); settle(); };
    if (!query && (!active.length || restock)) main.append(emptyState(!active.length));

    if (!trip.length) {
      /* Nothing starred: just the list. A total and a 「今回は◯◯だけで足ります」
         underneath would be answering a question nobody asked — the whole list
         is a standing note of things to buy sometime, not a shopping trip, and
         adding up a year of sometime gives a number with no occasion. Both come
         back the moment something is starred, where they mean this trip. */
      appendGroups(active, main);
      main.append(shareRow(active, "買うもの"));
      if (!query) main.append(dayBought(checked, KN.util.todayKey()));
      done();
      return;
    }

    const rest = active.filter((i) => !i.fav);

    /* 今回買うもの gets a box of its own rather than a heading of its own. A
       heading is a line above a list, and a line above a list is easy to lose
       track of once you are three rows down; a panel the rows sit *inside*
       is unmistakable at any scroll position.

       No total at the foot of it. It could only ever be the total of the
       items whose price happens to be on file, which is not the total of the
       basket — and a number sitting under a list looks like the sum of that
       list. 「4品は値段が未登録」 next to it was an admission that the figure
       above was answering a different question. Each row still says what that
       one costs, which is a fact rather than an estimate. */
    const box = KN.keep.box(node(html`<section class="trip"></section>`));
    box.append(sectionHead("今回買うもの", trip.length, "trip"));
    const inner = KN.keep.box(node(html`<div class="trip-body"></div>`));
    appendGroups(trip, inner);
    box.append(inner);
    box.append(tripPlanRow());
    box.append(shareRow(trip, "今回買うもの"));
    main.append(box);
    main.append(insightsCard(trip));

    if (rest.length) {
      main.append(sectionHead("その他", rest.length, "rest"));
      appendGroups(rest, main);
    }
    if (!query) main.append(dayBought(checked, KN.util.todayKey()));
    done();
  }

  /* ---------------- 右の段：選んだ品の値段（docs/redesign.md R5） ----------------
     選んだ品＝最後に押した行の品。まだなら、画面の並びで比べられる（二つの店に値段がある）最初の品、無ければ値段のある最初の品。
     店ごとの値段を棒で比べ、最安を刷り色に（棒は productSheet.bars。価格・品物の紙と同じ一つ）。押せば品物の紙。
     狭い幅（中身 768px まで）では値段のカードは出さず、そろそろ（設定で出したときだけ）がリストの下に。 */
  let picked = null;
  function pickedProduct(main) {
    const p = picked && store.getProduct(picked);
    if (p) return p;
    const byId = new Map(store.get().items.map((i) => [i.id, i]));
    const ps = [...main.querySelectorAll(".item-wrap[data-item-id]")].filter((w) => !w.closest(".day-bought"))
      .map((w) => byId.get(w.dataset.itemId)).filter(Boolean).map((i) => store.getProduct(i.productId)).filter(Boolean);
    return ps.find((x) => store.currentPrices(x).length > 1) || ps.find((x) => store.currentPrices(x).length) || null;
  }
  function sideCol(main) {
    const side = KN.keep.box(node(html`<aside class="sh-side m-in"></aside>`));
    const p = query ? null : pickedProduct(main);
    if (p && store.currentPrices(p).length) {
      const sec = node(html`
        <section class="sh-cmp" data-product-id="${p.id}">
          <h2 class="tk-h">${p.name}<span class="tk-h-n">お店ごとの価格</span></h2>
          <button type="button" class="card sh-cmp-card" aria-label="${p.name} を開く"></button>
        </section>
      `);
      const card = sec.querySelector(".sh-cmp-card");
      card.append(KN.productSheet.bars(p));
      KN.keep.row(card).addEventListener("click", () => KN.productSheet.open(p.id));
      side.append(sec);
    }
    side.append(lowSection());
    return side;
  }
  /** 行を押した＝その品を選んだ。右の段だけ描き直す（組み直すと一覧の FLIP が走る）。 */
  function pick(id) {
    if (picked === id) return;
    picked = id;
    const old = els.body.querySelector(":scope > .sh-side"), main = els.body.querySelector(":scope > .sh-main");
    /* 入れ替わった中身は上から順に浮かぶ（.m-in。RM） */
    if (old && main) { const nu = sideCol(main); old.replaceWith(nu); KN.motion.arrive(nu); }
  }

  /* ---------------- そろそろ切れそう（D6） ----------------

     いつもの間隔で、そろそろ買うころのもの（js/insights.js の runningLow）。
     置き場所は買うものの終わり、アーカイブの手前——数えている相手が
     アーカイブの「買った」なので、その上に。押せば買うものへ入って、
     ここからは消えます（入ったものは数えない）。

     「要らない」を押す欄は置きません。覚えておく入れ物が要るので。
     かわりに、いつもの 2.5 倍を過ぎたら黙ります（insights.js）。
     探しているあいだは出しません——探した結果は「リストの見方」で、
     そこに外のものを混ぜると見方が崩れるので。 */
  function lowSection() {
    /* 既定で畳む（roadmap-3.1 の S4。設定の買うものから戻せる）。 */
    if (query || store.get().settings.showLow !== true) return document.createDocumentFragment();
    const low = KN.insights.runningLow();
    if (!low.length) return document.createDocumentFragment();
    const section = node(html`
      <section class="low" aria-label="そろそろ切れそう">
        <h2 class="trip-head trip-head-rest">${icon("clock")}<span>そろそろ切れそう</span></h2>
        <div class="low-list"></div>
      </section>
    `);
    const listEl = section.querySelector(".low-list");
    low.forEach(({ product, every, since }) => {
      const cat = store.getCategory(product.categoryId);
      const row = node(html`
        <div class="low-row" style="--cat:${store.catInk(cat && cat.color)}">
          <span class="low-mark" aria-hidden="true">${store.productMark(product)}</span>
          <span class="low-main">
            <span class="low-name">${product.name}</span>
            <span class="low-meta">約${every}日ごと・前回は${since}日前</span>
          </span>
          <button type="button" class="low-add" aria-label="${product.name} を買うものに追加">
            ${icon("plus")}<span>追加</span>
          </button>
        </div>
      `);
      row.querySelector(".low-add").addEventListener("click", (e) => {
        KN.motion.fire("add", e.currentTarget);
        const rec = store.addItem(product.id);
        KN.ui.toast(`「${product.name}」を買うものに追加しました`, {
          action: {
            label: "元に戻す",
            onClick: () => store.update((s) => { s.items = s.items.filter((i) => i.id !== rec.id); }),
          },
        });
      });
      listEl.append(KN.keep.row(row, product));
    });
    return KN.keep.boxes(section, ".low-list");
  }

  /* ---------------- 「いつ行くか」を、予定のほうへ ----------------

     ★は「今回買うもの」を決めますが、**いつ行くか**は言いません。それは
     一日の組み立ての話なので、やること側に一件置いて、そちらで時間を
     決められるようにします（時間割の上でつまんで動かせます）。

     置くのは「買い物へ行く」の一件だけです。何を買うかはこの画面が持ち
     つづけます——予定側に品名まで写すと、★をひとつ足した瞬間に古くなる
     ので。 */
  function tripPlanRow() {
    const day = KN.util.todayKey();
    const planned = store.tripTodo(day);
    const row = node(html`
      <div class="trip-plan">
        <button type="button" class="trip-plan-btn ${planned ? "is-on" : ""}">
          ${icon(planned ? "check" : "plus")}
          <span>${planned ? "今日の予定に追加済み" : "今日の予定に追加"}</span>
        </button>
      </div>
    `);
    row.querySelector("button").addEventListener("click", (e) => {
      const btn = e.currentTarget;
      if (store.tripTodo(day)) {
        store.unplanTrip(day);
        KN.motion.fire("delete", btn);
        KN.ui.toast("今日の予定から外しました");
      } else {
        store.planTrip(day);
        KN.motion.fire("add", btn);
        KN.ui.toast("今日の予定に追加しました", {
          action: { label: "表示", onClick: () => KN.app.showScreen("todo") },
        });
      }
      render();
    });
    return KN.keep.row(row, day);
  }

  /** 画面に出る組：カテゴリごと。並べるのは
      `store.sortedCategories()` の順（appendGroups と、送る文の両方が使う）。 */
  function groupsOf(list) {
    const groups = new Map();
    list.forEach((item) => {
      const p = store.getProduct(item.productId);
      if (!p) return;
      if (!groups.has(p.categoryId)) groups.set(p.categoryId, []);
      groups.get(p.categoryId).push({ item, product: p });
    });
    return groups;
  }

  /* 一覧を端末の共有の窓へ：いま見えている未購入を、棚の順で。窓の無い端末には行を出さない。 */
  function shareRow(list, title) {
    if (!navigator.share || query || !list.length) return document.createDocumentFragment();
    const row = node(html`
      <div class="trip-plan is-share">
        <button type="button" class="trip-plan-btn">${icon("upload")}<span>買うものを共有</span></button>
      </div>
    `);
    row.querySelector("button").addEventListener("click", () => {
      const groups = groupsOf(list);
      const lines = store.sortedCategories().flatMap((cat) => groups.get(cat.id) || []).map(({ item, product }) =>
        `・${product.name}${item.qty > 1 ? ` ×${item.qty}` : ""}${item.memo ? `　${item.memo}` : ""}`);
      navigator.share({ text: [title, ...lines].join("\n") }).catch(() => {});
    });
    return KN.keep.row(row, title, ...list);
  }

  function appendGroups(list, host) {
    const into = host || els.body;
    const groups = groupsOf(list);

    store.sortedCategories().forEach((cat) => {
      const entries = groups.get(cat.id);
      if (!entries || !entries.length) return;

      /* 棚ごとに一枚のカード、頭に棚の名前（Apple リマインダーの組。docs/shopping.md）。
         組は色の続く塊であり、掴んで並べ替える範囲でもある。 */
      const group = node(html`
        <section class="cat-group is-run" data-key="${cat.id}" style="--cat:${store.catInk(cat.color)}">
          <h3 class="shelf-head" data-flip=":${into === els.body ? "" : into.className}${cat.id}">${cat.name}</h3>
          <div class="item-list"></div>
        </section>
      `);
      const listEl = KN.keep.box(KN.keep.box(group, entries.map((e) => e.item)).querySelector(".item-list"));
      entries.forEach(({ item, product }) => listEl.append(itemRow(item, product)));
      wireReorder(listEl);
      const head = KN.keep.row(group.querySelector(".shelf-head"), cat);
      KN.ui.pressMenu(head, () => KN.shopMenus.shelf(cat, KN.keep.now(head.closest(".cat-group"))));
      into.append(group);
      /* 名前から棚が分かる品が「その他」に居るあいだだけ、頭の右に口（前の推しで入った品を一押しで。記録を勝手に書きかえない）。 */
      if (!entries.some((e) => store.isStray(e.product))) return;
      const sort = node(html`<button type="button" class="shelf-sort">カテゴリに分類</button>`);
      sort.addEventListener("click", () => {
        const did = store.sortStrays();
        KN.motion.fire("save");
        KN.ui.toast(`${did.n}品をカテゴリに分類しました`, { action: { label: "元に戻す", onClick: did.undo } });
      });
      head.append(sort);
    });
  }

  /* Reordering is within a group, because a group is exactly the set of rows
     that are interchangeable: same category, same side of the「今回買うもの」
     line. Dragging a row into another category's group would have to silently
     recategorise it, which is not what picking it up looks like it means. */
  function wireReorder(listEl) {
    KN.reorder.attach(listEl, {
      item: ".item-wrap",
      onDrop: (from, to) => {
        const ids = Array.prototype.map.call(listEl.children, (w) => w.dataset.itemId);
        const [moved] = ids.splice(from, 1);
        ids.splice(to, 0, moved);

        // The group's order is its members' order within the whole list, so
        // the move writes them back into the same slots they already occupy —
        // everything not in this group stays exactly where it was.
        store.update((s) => {
          const inGroup = new Set(ids);
          const slots = [];
          s.items.forEach((it, i) => { if (inGroup.has(it.id)) slots.push(i); });
          const byId = new Map(s.items.map((it) => [it.id, it]));
          /* 持っているあいだに一覧が変わった（ほかの窓が書いた・消えた行）なら書かない。数が食い違うと、
             行が一つ消えて空（undefined）が入り、次の描き直しと読み込みで落ちる。 */
          const want = ids.filter((id) => byId.has(id));
          if (want.length !== slots.length) return;
          want.forEach((id, k) => { s.items[slots[k]] = byId.get(id); });
        });
        KN.motion.fire("save");
      },
      /* 長押しで持ち上げて、その場で離すと行の小窓（☆の付け外しは小窓の一行目）。 */
      onStill: (row, held, from) => KN.ui.openRowMenu(from || row, held),   // 丸の上なら丸の小窓
    });
  }

  function sectionHead(label, count, kind) {
    return node(html`
      <h2 class="trip-head tk-h trip-head-${kind}" data-flip=":${kind}">
        <span>${label}</span>
        <span class="cat-head-count tk-h-n">${count}</span>
      </h2>
    `);
  }

  function itemRow(item, product) {
    const best = store.bestPrice(product);
    const bestStore = best ? store.getStore(best.storeId) : null;
    /* 「最安」は比べる相手があるときだけ（二つ以上の店の値段。design-review の Y8）。一つなら店の名前だけ。 */
    const vs = store.currentPrices(product).length > 1;

    /* 行を横に払う手つき（右で★・左でアーカイブ）は置かない。紙を横に払うと日が動くので、行の上で指が二つの
       意味を取り合う。
       ★は行の★を押す。アーカイブは価格の画面で（そちらの払いは残す）。 */
    const wrap = node(html`
      ${/* data-flip は「組み直しの前後で、同じ行かどうか」の目印です
            （ui.js の flipRows）。data-item-id とは役目が別なので、
            まとめずに二つ持たせています——片方を消しても、もう片方の
            意味が変わらないように。 */""}
      <article class="item-wrap"
               data-item-id="${item.id}" data-flip="${item.id}"
               style="--cat:${store.productInk(product)}">
      </article>
    `);

    /* 行は 絵の台・品名と「店・いつ」・値段・丸 の四つ（docs/redesign.md R5）。☆は付いた品の名前の横に小さく、
       付け外しは品物の紙と長押し（持ち上げて、その場で離す。wireReorder の onStill）。丸はやることと同じ右。 */
    const row = node(html`
      <div class="item ${item.checked ? "is-checked" : ""}">
        ${/* 絵の台そのものが押せます（絵を選ぶ紙へ）——題の連れ（.item-body）の外に居るので、独立した的が作れます。 */""}
        <button type="button" class="item-emoji js-emoji"
                aria-label="${product.name} のアイコンを選択">${store.productMark(product)}</button>
        <button class="item-body">
          <span class="item-name-row">
            <span class="item-name">${product.name}</span>
            ${item.fav ? html`<span class="item-fav" role="img" aria-label="今回買う">${icon("star")}</span>` : ""}
            ${item.qty > 1 ? html`<span class="item-qty">×${item.qty}</span>` : ""}
          </span>
          <span class="item-meta">
            ${item.outAt && !item.checked ? html`<span class="item-out">売り切れ・${KN.util.relativeDate(item.outAt)}</span>` : ""}
            ${/* When it was bought, on the rows that have been. An archive
                 of undated lines says only 「いつか買った」, which is not a
                 record of anything — and on a day of several trips the clock
                 time is what separates them. */""}
            ${item.checked && item.checkedAt
              ? html`<span class="item-when">${KN.util.formatStamp(item.checkedAt)}</span>` : ""}
            ${/* 自分で書いた数とメモが先（店で要るのはこちら）。墨で。 */""}
            ${item.memo ? html`<span class="item-memo">${item.memo}</span>` : ""}
            ${best && bestStore ? html`<span class="item-where">${bestStore.name}・${KN.util.relativeDate(best.date)}</span>` : ""}
          </span>
        </button>
        <div class="item-price"></div>
        <button class="check" role="checkbox" aria-checked="${String(item.checked)}"
                aria-label="${product.name} を購入済みにする">${icon("check")}</button>
      </div>
    `);
    wrap.append(row);

    const priceBox = row.querySelector(".item-price");
    if (priceBox && best && bestStore) {
      priceBox.append(frag(html`
        <span class="item-price-amount">${yen(best.price * item.qty)}</span>
        ${vs ? html`<span class="item-price-store"><span class="crown">最安</span></span>` : ""}
      `));
    }
    /* 値段が無い行は、空のまま（「値段は未登録」「値段はまだ」は出さない）。器は残るので、
       列は他の行と揃う。 */

    row.querySelector(".check").addEventListener("click", (e) => {
      const wasChecked = item.checked;
      /* 店で絞っているあいだ（今日の紙）は、買った一拍に値段を訊く（S2・askPrice）。値段は買った印と同じ一回で書く。 */
      const want = askAt;   // 丸の長押しの「価格を記録して購入」（js/shop-menus.js）：訊く店を決めて押した
      askAt = null;
      const at = want || (!wasChecked && !store.replica() && shopAt && KN.head.shopDay() === KN.util.todayKey() ? shopAt : null);
      /* 値段の日は買った時刻と同じ一つの値（store.setBoughtAt が二つを一緒に動かす目印）。 */
      const now = KN.util.today();
      const pid = KN.util.uid("pr");
      const commit = (price) => store.update((s) => {
        const rec = s.items.find((i) => i.id === item.id);
        if (rec) {
          rec.checked = !rec.checked;
          rec.checkedAt = rec.checked ? now : null;
          if (rec.checked) delete rec.outAt;
        }
        const p = price != null && s.products.find((x) => x.id === product.id);
        if (p) p.prices.push({ id: pid, storeId: at, price, amount: null, date: now });
      });

      /* 待っている行をもう一度押した＝取り消し。行はその場で元の姿へ。 */
      const box = e.currentTarget, held = KN.app.heldTick(wrap), mark = row.querySelector(".item-emoji");
      if (held) {
        if (held.twice) return;
        clearTimeout(held.say);
        KN.motion.fire("uncheck");
        box.setAttribute("aria-checked", "false");
        row.classList.remove("is-checked", "is-flash");
        if (mark) mark.classList.remove("is-pop");
        const ms = KN.ui.strike(row, true);
        setTimeout(() => KN.ui.unstrike(row), ms);
        KN.app.holdTick(wrap, commit, { ms, off: true });
        return;
      }
      // チェックを外すときは、いつもの軽いハプティックですぐ戻します
      // （取り消しは出来事ではないので、見せ場を作りません。todo と同じ約束）。
      if (wasChecked) { KN.motion.fire("save"); commit(); return; }

      /* 買った瞬間はやることと同じ三段——光る → 線が引かれ丸がひと回り → 「今日買ったもの」の束へしまう（tuck。下向き。
         screens.css の「済ませたときの動き」）。書くのは押した拍、しまうのは最後の✓から一拍おいて（app.js の holdTick）。 */
      if (finishing.has(item.id)) return;
      KN.motion.fire("check");
      /* 丸はすぐ満ち、✓が左から描かれる（やることと同じ「指にはすぐ応える」。
         screens.css の「✓は描かれる」）。線を引き終えたら、本物の買った姿に。 */
      box.setAttribute("aria-checked", "true");
      KN.ui.burst(box);
      const draw = KN.ui.strike(row);
      row.classList.add("is-flash");
      if (mark) mark.classList.add("is-pop");

      /* 押し間違いは、その場で戻せること。行は「買ったもの」へ落ちて
         視界から消えるので、戻す道が見えていないと、下まで探しに行く
         ことになります。やること側と同じ約束です。 */
      const say = (price) => {
        const name = (store.getProduct(item.productId) || {}).name || "";
        /* 今日買ったとは限らない——［日時］で買った日と時刻を直す（やることの［時刻］と同じ形）。
           元に戻すは、その拍に打った値段も一緒に。 */
        KN.ui.toast((name ? `「${name}」を購入済みにしました` : "購入済みにしました") + (price != null ? `　${yen(price)}` : ""), {
          actions: [
            { label: "日時", onClick: (b) => KN.productSheet.editBoughtAt(item.id, b) },
            { label: "元に戻す", onClick: () => store.update((s) => {
              const rec = s.items.find((i) => i.id === item.id);
              if (rec) { rec.checked = false; rec.checkedAt = null; }
              const p = price != null && s.products.find((x) => x.id === product.id);
              if (p) p.prices = p.prices.filter((x) => x.id !== pid);
            }) },
          ],
        });
      };
      if (at) {   // 値段を訊く店：答えを待って、買った印と同じ一回で書く
        finishing.add(item.id);
        setTimeout(() => askPrice(row, product, at, (price, rate) => tuck([wrap], () => {
          finishing.delete(item.id);
          commit(price);
          if (price != null) store.setTaxRate(product.id, rate);
          say(price);
        }), !!want), draw);
        return;
      }
      const h = KN.app.holdTick(wrap, commit, { ms: draw, away: (rows, paint) => tuck(rows.map((x) => x.row), paint) });
      h.say = setTimeout(() => {
        KN.ui.unstrike(row);
        row.classList.remove("is-flash");
        row.classList.add("is-checked");
        say();
      }, draw);
    });

    row.querySelector(".item-body").addEventListener("click", () => {
      pick(product.id);
      KN.productSheet.open(product.id, {
        itemId: item.id, from: row.querySelector(".item-emoji"),
        back: () => document.querySelector(
          `.screen.is-active .item-wrap[data-item-id="${CSS.escape(item.id)}"] .item-emoji`),
      });
    });

    // 一覧だけ：丸そのものを押すと、品目の紙を経由せずアイコン選びへ直行します。
    const emojiBtn = row.querySelector(".js-emoji");
    if (emojiBtn) emojiBtn.addEventListener("click", () => {
      KN.productSheet.openIconPicker(product.id, () => {});
    });

    /* 押さえて動かさない指・右クリック（js/shop-menus.js）：行＝品物にできること、丸＝どう買ったか。 */
    const box = row.querySelector(".check"), rec = () => store.get().items.find((i) => i.id === item.id) || item;
    const tick = () => { const b = row.isConnected ? box : document.querySelector(`.screen.is-active .item-wrap[data-item-id="${CSS.escape(item.id)}"] .check`); if (b) b.click(); };
    const at = () => (row.isConnected ? row : document.querySelector(`.screen.is-active .item-wrap[data-item-id="${CSS.escape(item.id)}"]`) || els.body);
    KN.ui.rowMenu(wrap, () => KN.shopMenus.row(rec(), product, { fav: () => toggleFav(item.id), tick, at, some: () => startPick(item.id) }));
    KN.ui.rowMenu(box, () => KN.shopMenus.check(rec(), product, { shop: shopAt, ask: (st) => { askAt = st; tick(); }, at }));

    return KN.keep.row(wrap, item, product);
  }

  /* ---------------- 済ませたその場で値段（S2） ----------------
     値段の所に欄が一拍だけ出る。押せば鍵盤（税抜も効く）、確定か外を押せばその店・今日の値段に。打たなければ消えて、
     いつもどおり束へしまう。鍵盤を開いているあいだは待つ。 */
  const ASK_MS = 2400;
  function askPrice(row, product, at, go, now) {
    const box = row.querySelector(".item-price");
    const st = store.getStore(at);
    if (!box || !st) { go(null); return; }
    const input = node(html`<input class="input item-price-in" type="text" placeholder="¥" aria-label="${st.name}での価格">`);
    input.dataset.rate = String(store.taxRate(product));
    box.replaceChildren(input);
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      clearTimeout(t);
      const n = KN.keypad.price(input);
      go(n != null && isFinite(n) && n >= 0 ? n : null, parseFloat(input.dataset.rate));
    };
    const t = setTimeout(end, ASK_MS);
    /* 行は鍵盤の上へ送る。自前の鍵盤は端末が知らないので、送らないと下の方の行は欄ごと鍵盤の下に
       隠れる。送るのは scrollTop で（scrollIntoView は文書ごと送る。app.js の watchTopTap）。 */
    const reveal = () => {
      const sc = KN.app.scrollerOf(document.getElementById("screen-list"));
      const pad = document.querySelector(".keypad");
      if (!sc || !pad || !row.isConnected) return;
      const over = row.getBoundingClientRect().bottom - (window.innerHeight - pad.offsetHeight);
      if (over > 0) sc.scrollTo({ top: sc.scrollTop + over, behavior: KN.motion.smooth() });
    };
    KN.keypad.bind(input, { onOpen: () => { clearTimeout(t); reveal(); }, onCommit: end });
    input.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== input) end(); }, 150));
    if (now) input.focus({ preventScroll: true });   // 値段を打つと決めて来た：待たずに鍵盤
  }

  /* ---------------- ★ ---------------- */

  /** ★ marks an item as part of the trip being shopped right now. */
  function toggleFav(itemId) {
    store.update((s) => {
      const rec = s.items.find((i) => i.id === itemId);
      if (rec) rec.fav = !rec.fav;
    });
    KN.motion.fire("save");
  }

  /* ---------------- その日に買ったもの ----------------

     暦で合わせた日に買ったもの（過去と分かるように薄字）。

     - 数えるのは暦の丸と同じ相手——買った印（`checkedAt` をローカルの日で）。
       **写さず引く**：記録の入れ物は増やしません。
     - 行は買ったものの姿（`itemRow` の is-checked：線が引かれて薄い）。丸を
       押せば買うものへ戻せます。
     - **今日でない日は、紙はこれだけ**。何も買っていない日も「◯月◯日に買ったもの 0」を出します。
     - **アーカイブの段は置かない**。
       前の日に買ったものは、暦でその日へ行けば見えます。今日買ったものは、
       リストの終わりに「今日買ったもの」として出ます（0 なら出さない——
       今日の紙の主役はリストのほう）。買った印（checked / checkedAt）は
       一つも消していません。描かないだけです。 */
  function dayBought(checked, day) {
    const isToday = day === KN.util.todayKey();
    const bought = checked
      .filter((i) => i.checkedAt && KN.util.dayKey(new Date(i.checkedAt)) === day)
      .sort((a, b) => String(a.checkedAt).localeCompare(String(b.checkedAt)));
    if (isToday && !bought.length) return document.createDocumentFragment();

    const d = KN.util.dayDate(day);
    const label = isToday ? "今日買ったもの"
      : d ? `${d.getMonth() + 1}月${d.getDate()}日に買ったもの` : "この日に買ったもの";
    /* 今日の「今日買ったもの」は、見出しの ＞ で閉じられます。開け閉めは使っていなかった `settings.showChecked`（既定 true）
       に覚えさせます——新しい入れ物は増やしません。今日でない日は紙がこれ
       だけなので、閉じる口は置きません。 */
    const open = !isToday || store.get().settings.showChecked !== false;
    const section = node(html`
      <section class="day-bought ${isToday ? "is-today" : ""}" aria-label="${label}">
        ${/* 今日は地の文の小見出し（題・品数・＞。行のカードにしない：ほかの品の枠と紛らわしい）。押すと下に開く。 */""}
        ${isToday
          ? html`<h2 class="day-bought-head tk-h" data-flip=":got"><button type="button" class="day-bought-toggle" aria-expanded="${String(open)}"><span class="got-t">${label}</span><span class="got-n"><span class="cat-head-count">${bought.length}</span>品</span>${icon("chevron")}</button></h2>`
          : html`<h2 class="day-bought-head tk-h">${label} <span class="cat-head-count tk-h-n">${bought.length}</span></h2>`}
        <div class="item-list" ${open ? "" : KN.util.raw("hidden")}></div>
      </section>
    `);
    const list = KN.keep.box(KN.keep.box(section).querySelector(".item-list"));
    if (isToday) {
      KN.keep.row(section.querySelector(".day-bought-toggle")).addEventListener("click", () => {
        store.update((s) => { s.settings.showChecked = !open; });
      });
    }
    if (!open) return section;
    /* 買ったものの行に★は要りません（今回買うかどうかは、もう済んだ話）。
       丸も要らない——ただし今日の行だけは残します。押しまちがえたとき、
       その場で買うものへ戻せるように。
       **消さずに、場所だけ残します**（`.is-void`：見えない・押せない・
       読み上げない）。抜くと絵と名前が左へ、値段が右の端へ寄って、リストの
       行とも、日を払った隣の日とも列がずれる。 */
    KN.ui.holdMenu(list);   // 並べ替えの無い一覧なので、行の小窓はここで受ける
    bought.forEach((item) => {
      const p = store.getProduct(item.productId);
      if (!p) return;
      const row = itemRow(item, p);
      if (!isToday) row.querySelectorAll(".check").forEach((b) => {
        b.classList.add("is-void");
        b.tabIndex = -1;
      });
      list.append(row);
    });
    return section;
  }

  /* 買った行を「今日買ったもの」の束へしまう（docs/roadmap-2.0.md の V17）。
     束が開いていれば、何もせずに組み直す——行は束の中の新しい席へ、前の場所から
     滑っていく（flipRows。data-flip が同じなので同じ行として運ばれる。一度薄れてから滑らせると、
     消えて別の所に湧いたように見える）。
     閉じていれば、行が束の頭（＞）へ縮んで入り、数が一つ跳ねる。頭がまだ
     無い（今日はじめて買って、閉じてある）ときだけ、下へ落ちる。
     動きを減らす設定では、その場で組み直す。 */
  function tuck(gone, done) {
    const wraps = KN.motion.still() || store.get().settings.showChecked !== false ? [] : gone.filter(KN.ui.inWindow);
    if (!wraps.length) { done(); return; }
    const head = els.body.querySelector(".day-bought.is-today .day-bought-toggle");
    if (!head) {
      wraps.forEach((w) => w.querySelector(".item").classList.add("is-dropping"));
      setTimeout(done, KN.motion.ms("--m-delete") + 40);
      return;
    }
    const b = head.getBoundingClientRect();
    const from = wraps.map((w) => w.getBoundingClientRect());   // 測るのは動かす前にまとめて
    const [run] = wraps.map((w, i) => w.animate([
      { transform: "none", opacity: 1 },
      { transform: `translate(${b.left + b.height / 2 - (from[i].left + from[i].width / 2)}px, ${
        b.top + b.height / 2 - (from[i].top + from[i].height / 2)}px) scale(.2)`, opacity: 0 },
    ], { duration: KN.motion.ms("--m-settle"), easing: KN.motion.ease("--ease-settle"), fill: "forwards" }));
    let over = false;
    const finish = () => {
      if (over) return;
      over = true;
      done();
      wraps.forEach((w) => { if (w.isConnected) w.getAnimations().forEach((a) => a.cancel()); });   // 取り消されて残った行は、元の姿へ
      const count = els.body.querySelector(".day-bought.is-today .day-bought-toggle .cat-head-count");
      if (count) {
        count.animate([{ transform: "none" }, { transform: "scale(1.35)" }, { transform: "none" }],
          { duration: KN.motion.ms("--m-number"), easing: KN.motion.ease("--ease-out") });
      }
    };
    run.onfinish = finish;
    run.oncancel = finish;
    setTimeout(finish, KN.motion.ms("--m-settle") + 200);
  }

  /* Whatever the numbers happen to be worth saying out loud. Renders nothing
     at all when there is nothing to say, which is most of the time early on. */
  function insightsCard(items) {
    const found = KN.insights.forItems(items);
    if (!found.length) return document.createDocumentFragment();

    const card = node(html`
      <section class="insights" aria-label="気づいたこと"></section>
    `);
    const listEl = card;
    found.forEach((f) => {
      listEl.append(node(html`
        <div class="insight">
          <span class="insight-ico is-${f.tone || "mute"}">${icon(f.icon)}</span>
          <span class="insight-main">
            <span class="insight-title">${f.title}</span>
            <span class="insight-body">${f.body}</span>
          </span>
        </div>
      `));
    });
    return card;
  }

  /* 買い終えて何も残っていないとき（none）：よく買う物の札。押せば足し、もう一度で外す。一枚押したら、その並びのまま
     出しておく（次の札が逃げない）。席を離れたら片づける（onLeave）。 */
  let restock = null;                    // 押しはじめた札の並び（品の id）
  function emptyState(none) {
    const ids = restock || KN.insights.oftenBought().map((p) => p.id);
    const on = new Map(store.get().items.filter((i) => !i.checked).map((i) => [i.productId, i.id]));
    const wrap = node(html`
      <div class="empty ${none ? "" : "is-stock"}">
        <div class="empty-art">${KN.util.raw(KN.emptyArt.basket)}</div>
        <h2 class="empty-title">${none ? "買うものはありません" : "よく買うもの"}</h2>
        <div class="empty-chips"></div>
      </div>
    `);
    ids.map(store.getProduct).filter(Boolean).forEach((p) => {
      const had = on.get(p.id);
      const chip = node(html`
        <button type="button" class="chip ac-chip" aria-pressed="${String(!!had)}" aria-label="${p.name} を追加">
          <span class="ac-mark" aria-hidden="true">${store.productMark(p)}</span><span>${p.name}</span>${icon(had ? "check" : "plus")}
        </button>
      `);
      chip.addEventListener("click", () => {
        restock = ids;
        KN.motion.fire(had ? "select" : "save");
        if (had) store.update((s) => { s.items = s.items.filter((i) => i.id !== had); });
        else flashRow(store.addItem(p.id).id);
      });
      wrap.querySelector(".empty-chips").append(KN.keep.row(chip, had, String(ids)));
    });
    return KN.keep.boxes(wrap, ".empty-chips");
  }

  /* The ＋ the shell floats over this screen. Adding something is the one
     thing done one-handed in a shop aisle, so it belongs at the bottom, in the
     middle, where a thumb already is.

     It used to be a text field at the top, with the suggestions opening upward
     over the list. That got you a name and nothing else: category and memo had
     to be fixed afterwards in the product sheet. One button and one form is
     fewer steps for anything beyond a bare name, and the same suggestions
     still turn a name into an existing product. */
  function dockButton() {
    const fab = node(html`
      <div class="quick-add">
        <button class="add-fab js-open-add" aria-label="買うものを追加">${icon("plus")}</button>
      </div>
    `);
    fab.querySelector(".js-open-add").addEventListener("click", openAddSheet);
    return fab;
  }

  /* ---------------- 買い物中は、画面を消さない ----------------

     買うものが残っているあいだは画面を暗くしない（Screen Wake Lock。docs/improvements.md の D5）。
     設定は置かない
     ——この画面を見ているあいだだけで、放っておけば消えるので。

     - 最後に触ってから5分で手放す（机に置いたままの電池）。触れば、また持つ。
     - 持つのは触ったとき・画面に入ったとき・戻ってきたとき。組み直しでは延ばさず、
       要らなくなっていたら手放すだけ
       ——延ばすのは人の手だけにしないと、5分が数えられない。
     - 隠れるとブラウザが手放すので、戻ったら持ち直す。使えない端末では何もしない。 */
  const awake = (() => {
    const IDLE_MS = 5 * 60 * 1000;
    let lock = null, asking = false, idleT = 0, pend = 0;
    const wanted = () => document.visibilityState === "visible"
      && ["list", "prices"].indexOf(KN.app.activeScreen && KN.app.activeScreen()) >= 0
      && store.get().items.some((i) => !i.checked);
    function release() {
      clearTimeout(idleT);
      const l = lock;
      lock = null;
      if (l) l.release().catch(() => {});
    }
    function hold() {
      if (!wanted()) { release(); return; }
      clearTimeout(idleT);
      idleT = setTimeout(release, IDLE_MS);
      if (lock || asking || !navigator.wakeLock) return;
      asking = true;
      navigator.wakeLock.request("screen").then((l) => {
        asking = false;
        if (!wanted()) { l.release().catch(() => {}); return; }
        lock = l;
        l.addEventListener("release", () => { if (lock === l) lock = null; });
      }, () => { asking = false; });
    }
    /** 人の手（触った・入った・戻った）。一拍おくのは、タブを押した手なら
        画面が切り替わってから確かめるため。 */
    function touched() {
      if (!pend) pend = setTimeout(() => { pend = 0; hold(); }, 0);
    }
    /** 組み直し。要らなくなっていたら手放すだけ。 */
    function recheck() { if (lock && !wanted()) release(); }
    return { touched, recheck };
  })();
  ["pointerup", "click", "keydown"].forEach((t) => document.addEventListener(t, awake.touched, true));
  document.addEventListener("visibilitychange", awake.touched);

  KN.screens = KN.screens || {};
  /* `day()` は共通の日を答えます（席を移るとき、app.js の show() が置いて
     いく——買うものの暦で押した日を、ほかのタブへ持っていくため）。 */
  /* 暦で日が動いた（head.js の dayMoved）。組み直すのは紙の中身だけ——
     `render()` だと暦まで組み直して、いま動いている輪が跳ぶので。 */
  function dayMoved() {
    if (!root) return;
    const was = paintedDay;
    paint();
    if ([was, paintedDay].some((d) => d < KN.util.todayKey())) KN.motion.turn(els.body, paintedDay.localeCompare(was));   // 先の日はリストのまま（動くものが無い）
  }

  KN.screens.list = { rowOf, paintCart, mount, render, dockButton, openAdd: openAddSheet, dayMoved, onEnter: awake.touched, onLeave: () => { restock = null; } };
})();
