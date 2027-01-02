/* =========================================================
   くらしノート — products & prices screen
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon, yen, perItemPrice, formatSize } = KN.util;
  const store = KN.store;

  let root = null;
  let els = {};
  let query = "";
  let categoryFilter = null;

  function mount(el) {
    root = el;
    root.innerHTML = "";

    const chrome = node(html`
      <div class="stack">
        ${/* 上の帯と暦は、この画面の外——全タブで一つの帯（js/head.js）
              に居る（docs/shared-header.md の段3）。買うものと同じ日付の題と、
              同じ一枚の暦（印なし）。買うものへ戻る道は、紙の頭（留まった掴み手）と、
              下の帯の「買うもの」。 */""}
        ${/* Folded away until asked for. It used to sit open under the title on
              every visit, spending a row of the screen on a question asked
              once in a while. */""}
        <div class="search-wrap js-search-wrap">
          <div class="search-bar">
            ${icon("search")}
            <input class="search-input js-search" placeholder="商品名で検索" aria-label="商品名で検索"
                   autocomplete="off" spellcheck="false" enterkeyhint="search">
            <button class="icon-btn js-search-clear is-sm" aria-label="検索をクリア" hidden>${icon("close")}</button>
          </div>
        </div>

        ${/* 「68商品・10店舗」の一行は外しました。**この画面はもう数を
              言っています**——値札の並びそのものが、いくつあるかを見せて
              います。数えた結果だけを別に一行足すのは、同じことを二度
              言うことです。知りたいときは、設定の「買うもの」に。 */""}
        <div class="js-filter"></div>
        ${/* **ここに紙はありません。**

              価格は買うものの**後ろに敷いてある地**。買うものと同じ `.tl-sheet` と掴み手を組むと、
              めくっている最中に丸角の白い紙と掴み手が二組そろって出る（本当に二枚ある）。
              後ろにいるものは紙に乗らない——札も一覧も、地の上に普通に並ぶだけ。丸角も掴み手も、
              前に居る一枚（買うもの）だけが持つ。 */""}
        <div class="prices-ground js-body"></div>
      </div>
    `);

    root.append(chrome);

    els = {
      searchBtn: KN.head.els.searchBtn,
      mine:    () => KN.head.mine("prices"),
      screen:     root,
      searchWrap: chrome.querySelector(".js-search-wrap"),
      search:  chrome.querySelector(".js-search"),
      searchClear: chrome.querySelector(".js-search-clear"),
      filter:  chrome.querySelector(".js-filter"),
      body:    chrome.querySelector(".js-body"),
    };
    els.row = KN.screens.list.rowOf("prices");
    els.filter.before(els.row);

    /* 歯車は帯（head.js）が結びます。虫めがねは共通の一つで、応えるのは
       持ち主のときだけ（`els.mine`）。 */
    KN.ui.wireSearch(els, () => renderBody(), (q) => { query = q; });
    KN.ui.pressMenus(els.filter, ".chip", (chip) => shelfMenu(store.getCategory(chip.dataset.id)));
  }

  /** カテゴリの札・棚の見出しの長押し。 */
  const shelfMenu = (cat) => KN.shopMenus.prices(cat, store.get().products.filter((p) => !p.archived && (!cat || p.categoryId === cat.id)), () => createProduct(cat && cat.id));

  async function createProduct(categoryId) {
    const typed = await KN.ui.prompt({
      title: "商品を追加",
      label: "商品名",
      placeholder: "例：牛乳",
      okLabel: "追加",
    });
    if (!typed) return;

    /* 「牛乳 238円」は、品名と、値段の欄の 238 に。 */
    const { name, price } = KN.splitItems.tail(typed, store.findProductByName);
    const existing = store.findProductByName(name);
    if (existing) {
      if (!price) KN.ui.toast("すでに登録されています");
      KN.productSheet.open(existing.id, { price });
      return;
    }
    const p = store.addProduct({ name, categoryId: (typeof categoryId === "string" && categoryId) || store.guessCategory(name) });
    KN.motion.fire("save");
    KN.productSheet.open(p.id, { price });
  }

  function render() {
    /* 買うものと同じ一枚の暦（印なし）。同じ要素なので、紙を下げて
       ここへ移っても差し替わりません（head.js の putCal）。 */
    KN.head.putCal("prices", KN.head.shopCal());
    renderFilter();
    renderBody();
    KN.screens.list.paintCart(els.row.querySelector(".wk-cart"));
  }

  function renderFilter() {
    const counts = new Map();
    // Archived products are out of the way, so they are out of the counts too:
    // a chip saying 「調味料 8」 over a list of three is just wrong.
    store.get().products.filter((p) => !p.archived).forEach((p) => {
      counts.set(p.categoryId, (counts.get(p.categoryId) || 0) + 1);
    });
    if (counts.size < 2) { categoryFilter = null; els.filter.innerHTML = ""; return; }
    if (categoryFilter && !counts.has(categoryFilter)) categoryFilter = null;

    const chips = [{ id: "", label: "すべて" }].concat(
      store.sortedCategories().filter((c) => counts.has(c.id)).map((c) => ({
        id: c.id, label: c.name, color: store.catInk(c.color), count: counts.get(c.id),
      })));

    KN.ui.chipRow(els.filter, chips, {
      activeId: categoryFilter || "",
      onPick: (id) => {
        categoryFilter = id && id !== categoryFilter ? id : null;
        KN.motion.fire("select");
        renderFilter();
        renderBody();
      },
    });
  }

  function renderBody() {
    /* 外で組み、いまの一覧の違う物だけを差し替える（js/keep.js）。 */
    const put = (...xs) => KN.keep.kids(els.body, xs);
    const all = store.get().products;

    if (!all.length) {
      put(node(html`
        <div class="empty">
          <div class="empty-art">${KN.util.raw(KN.emptyArt.priceTag)}</div>
          <h2 class="empty-title">商品はありません</h2>
        </div>
      `));
      return;
    }

    /* Same order as the aisles: categories in the order they are set to, and
       within one, 五十音順. Folded first so かな and カナ and ｶﾅ sort as the
       same letters — 「ｷｭｳﾘ」 belongs next to 「きゅうり」, not off in a
       corner of the code chart. Names that start with a kanji land after the
       kana together, in a stable order: nothing here knows how 「牛乳」 is
       read, and guessing would be worse than being consistent. */
    const order = new Map(store.sortedCategories().map((c, i) => [c.id, i]));
    /* カテゴリの中は、手で並べていればその順、まだなら五十音——ただし
       同じ絵のものは束ねます（「牛乳」と「低脂肪牛乳」が棚の端と端に
       離れない）。束ね方はカテゴリ単位なので、まずカテゴリで割ってから
       それぞれを並べ、あとで繋ぎ直します。 */
    const picked = all
      .filter((p) => !categoryFilter || p.categoryId === categoryFilter)
      .filter((p) => !query || KN.yomi.has(p.name, query));

    const byCat = new Map();
    picked.forEach((p) => {
      const k = order.has(p.categoryId) ? p.categoryId : "\u0000other";
      if (!byCat.has(k)) byCat.set(k, []);
      byCat.get(k).push(p);
    });
    const shown = [...byCat.keys()]
      .sort((a, b) => (order.has(a) ? order.get(a) : order.size)
                    - (order.has(b) ? order.get(b) : order.size))
      .flatMap((k) => store.sortProductsInCategory(byCat.get(k)));

    const matched = shown.filter((p) => !p.archived);
    const archived = shown.filter((p) => p.archived);

    if (!matched.length && !archived.length) {
      put(node(html`
        <p class="empty is-quiet">
          見つかりませんでした
        </p>
      `));
      return;
    }

    const parts = [];
    if (matched.length) {
      /* カテゴリごとに、別々の入れ物に分けます。見出しは付けません——
         買うものの画面と同じで、どの仲間かはカードの左端の色が言います。
         分ける理由は見た目ではなく、**持ち上げて動かせる範囲** をここで
         区切るためです。別のカテゴリへ運べてしまうと、運んだだけで
         商品の仲間分けが黙って変わることになります。 */
      const groups = new Map();
      matched.forEach((p) => {
        const key = order.has(p.categoryId) ? p.categoryId : "__other";
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(p);
      });
      /* 買うものと同じ棚のカードと棚の名前・品数（docs/redesign.md R5）。 */
      groups.forEach((rows, key) => {
        const cat = store.getCategory(key);
        const group = KN.keep.boxes(node(html`
          <section class="cat-group is-run" data-key="${key}" style="--cat:${store.catInk(cat && cat.color)}">
            ${cat ? html`<h3 class="shelf-head">${cat.name}</h3>` : ""}
            <div class="product-list"></div>
          </section>
        `), ".product-list");
        const listEl = group.querySelector(".product-list");
        if (cat) KN.ui.pressMenu(KN.keep.row(group.querySelector(".shelf-head"), cat), () => shelfMenu(cat));
        rows.forEach((p) => listEl.append(productCard(p)));
        wireReorder(listEl, key);
        parts.push(group);
      });
    }

    if (archived.length) parts.push(archiveSection(archived));
    put(...parts);
  }

  /* 長押しで持ち上げて、同じカテゴリの中で場所を入れ替えます。

     並べ替えられるのは **同じカテゴリの中だけ** です。カテゴリをまたいで
     運べてしまうと、運んだこと自体が「この商品は野菜ではなく飲みものだ」
     という宣言になってしまう——それは持ち上げる動きが意味していることでは
     ありません（仲間分けは商品の画面で変えます）。 */
  function wireReorder(listEl, key) {
    KN.reorder.attach(listEl, {
      item: ".product-wrap",
      onDrop: (from, to) => {
        const ids = Array.prototype.map.call(listEl.children, (w) => w.dataset.productId);
        const [moved] = ids.splice(from, 1);
        ids.splice(to, 0, moved);
        /* 検索で絞っていても、見えている商品を棚の中で元いた席へ書き戻す——隠れた商品の席は動かない
           （見えている分だけに 0,1,… を振ると、隠れた商品と番号が重なって棚が崩れた）。 */
        const cats = new Set(store.sortedCategories().map((c) => c.id));
        const shelf = store.sortProductsInCategory(store.get().products.filter((p) =>
          !p.archived && (cats.has(p.categoryId) ? p.categoryId : "__other") === key)).map((p) => p.id);
        const inShelf = new Set(shelf);
        const seen = new Set(ids);
        const want = ids.filter((id) => inShelf.has(id));
        let k = 0;
        const first = store.reorderProducts(shelf.map((id) => (seen.has(id) ? want[k++] : id)));
        KN.motion.fire("save");
        // 初めてその棚に手を入れたときだけ、これから何が起きるかを言います。
        if (first) KN.ui.toast("並び順を保存しました");
      },
      onStill: KN.ui.openRowMenu,
    });
  }

  /* ---------------- archive ---------------- */

  /* Things bought once a year still have prices worth keeping, and they still
     get in the way of the ten things bought every week. Archived is neither
     deleted nor listed: the records stay, the card moves to the bottom, and
     the same swipe brings it back.

     Left open or shut as it was last time, except while searching — a name
     typed into the box is a question, and answering it with a closed drawer
     that happens to contain the answer would be a poor joke. */
  function archiveSection(list) {
    const open = query ? true : store.get().settings.showArchived === true;

    const section = node(html`
      <section class="archive ${open ? "is-open" : ""}">
        <button class="archive-head js-toggle" aria-expanded="${String(open)}">
          ${icon("chevron")}
          <span>アーカイブ</span>
          <span class="cat-head-count">${String(list.length)}</span>
        </button>
        <div class="archive-body js-body" ${open ? "" : KN.util.raw("hidden")}></div>
      </section>
    `);

    if (open) {
      const box = node(html`<div class="product-list"></div>`);
      // Newest first, and each card says when — the same as the list screen's
      // archive. Products archived before there was a date to record keep
      // their place at the end and simply say nothing.
      list.slice()
        .sort((a, b) => String(b.archivedAt || "").localeCompare(String(a.archivedAt || "")))
        .forEach((p) => box.append(productCard(p)));
      section.querySelector(".js-body").append(box);
    }

    KN.keep.row(section.querySelector(".js-toggle")).addEventListener("click", () => {
      KN.motion.fire("select");
      store.update((s) => { s.settings.showArchived = !open; });
    });

    return KN.keep.boxes(section, ".js-body, .product-list");
  }

  /** The item on the shopping list for this product, if it is on it. */
  const listedItem = (productId) => {
    const mine = store.get().items.filter((i) => i.productId === productId);
    return mine.find((i) => !i.checked) || mine[0] || null;
  };

  /* …and only while it is still something to buy. A row that has been ticked
     off is done: it stays on the list screen under 「購入済み」 until it is
     cleared, but it is no longer a thing to pick up, and the painted edge over
     here means exactly that. Leaving it painted told you to buy what was
     already in the basket. (The list screen has always read it this way —
     「今回買うもの」 counts only the unticked.) */
  const buying = (productId) => {
    const item = listedItem(productId);
    return item && !item.checked ? item : null;
  };

  function productCard(product) {
    const prices = store.currentPrices(product);
    const best = prices[0] || null;
    const bestStore = best ? store.getStore(best.storeId) : null;
    const size = formatSize(product.amount, product.unit);
    const up = best ? perItemPrice(best.price, product.amount, product.unit) : null;
    const listed = buying(product.id);

    /* Two layers, like the rows on the list screen: the panels underneath are
       what a swipe uncovers, the card on top is what moves. Right is the
       shopping list, left is the archive — opposite directions for opposite
       kinds of "put this somewhere else". */
    const wrap = node(html`
      <article class="product-wrap ${listed ? "is-there" : ""}"
               data-product-id="${product.id}"
               style="--cat:${store.productInk(product)}">
        <div class="swipe-yes">
          ${listed ? icon("minus") : icon("plus")}<span>${listed ? "買うものから外す" : "買うものに追加"}</span>
        </div>
        <div class="swipe-arch">
          <span>${product.archived ? "解除" : "アーカイブ"}</span>${icon(product.archived ? "undo" : "download")}
        </div>
      </article>
    `);

    /* Being on the shopping list is shown by painting the card's left edge,
       not by a control. A checkbox here looked exactly like the list screen's
       「買った」 checkbox one tab over, and the two mean opposite things —
       so this one stopped being a button and became a mark. Putting it on
       or taking it off is the swipe's job. */
    const card = node(html`
      <div class="product ${listed ? "is-listed" : ""}">
        <span class="product-emoji" aria-hidden="true">${store.productMark(product)}</span>
        <button class="product-main js-open">
          <span class="product-name">${product.name}</span>
          ${listed ? html`<span class="sr-only">買うものに追加済み</span>` : ""}
          ${/* Only facts about the product itself. 「3店舗で比較中」 counted the
                app's own records rather than saying anything about the thing on
                the shelf, and 「値段は未登録」 repeated the — already sitting in
                the price column. What is left is the name, in the size of the
                thing the row is for. */""}
          ${/* 買うものの行と同じ「店・いつ」（いちばん安い店の、その値段を見た日）に、内容量と単価。 */""}
          ${best || size || up || (product.archived && product.archivedAt) ? html`
            <span class="product-meta">
              ${product.archived && product.archivedAt
                ? html`<span class="item-when">${KN.util.formatStamp(product.archivedAt)}</span>` : ""}
              ${best && bestStore ? html`<span class="item-where">${bestStore.name}・${KN.util.relativeDate(best.date)}</span>` : ""}
              ${size ? html`<span>${size}</span>` : ""}
              ${up ? html`<span>${up.text}</span>` : ""}
            </span>
          ` : ""}
        </button>
        <span class="item-price">
          ${best && bestStore
            ? html`
                <span class="item-price-amount">${yen(best.price)}</span>
                ${prices.length > 1 ? html`<span class="item-price-store"><span class="crown">最安</span></span>` : ""}
              `
            : ""}
        </span>
      </div>
    `);
    /* 二つ以上の店に値段があれば、店ごとの値段を棒で比べる（最安は刷り色）。 */
    if (prices.length > 1) card.append(KN.productSheet.bars(product));
    wrap.append(card);

    card.querySelector(".js-open").addEventListener("click", () => KN.productSheet.open(product.id, {
      from: card.querySelector(".product-emoji"),
      back: () => document.querySelector(
        `.screen.is-active .product-wrap[data-product-id="${CSS.escape(product.id)}"] .product-emoji`),
    }));
    KN.ui.swipeActions(wrap, card, {
      onRight: () => toggleListed(product),
      onLeft: () => toggleArchived(product),
    });
    /* 右クリックと、持ち上げて動かさない指（onStill）。 */
    KN.ui.rowMenu(wrap, () => menuOf(product));
    return KN.keep.row(wrap, product);
  }

  /** Put this product on the shopping list, or take it off. */
  function toggleListed(product) {
    const got = listedItem(product.id);
    /* 前の日に買った記録は、その日の「買ったもの」。外さずに、新しく足す。 */
    const item = got && got.checked && !(got.checkedAt && KN.util.dayKey(new Date(got.checkedAt)) === KN.util.todayKey()) ? null : got;
    KN.motion.fire("delete");
    if (!item) {
      store.addItem(product.id);
      KN.ui.toast(`「${product.name}」を買うものに追加しました`);
      return;
    }
    /* Already bought this trip. The swipe says 「リストへ」 because that is
       what the card looks like — unpainted — so it has to mean it: the tick
       comes off and the row goes back to being something to buy, rather than
       deleting a row the eye says is not there. */
    if (item.checked) {
      store.update((s) => {
        const rec = s.items.find((i) => i.id === item.id);
        if (rec) rec.checked = false;
      });
      KN.ui.toast(`「${product.name}」を買うものに戻しました`, {
        action: {
          label: "元に戻す",
          onClick: () => store.update((s) => {
            const rec = s.items.find((i) => i.id === item.id);
            if (rec) rec.checked = true;
          }),
        },
      });
      return;
    }
    const at = store.get().items.indexOf(item);
    store.update((s) => { s.items = s.items.filter((i) => i.id !== item.id); });
    KN.ui.toast(`「${product.name}」を買うものから外しました`, {
      action: {
        label: "元に戻す",
        onClick: () => store.update((s) => {
          const next = s.items.slice();
          next.splice(Math.max(0, Math.min(at, next.length)), 0, item);
          s.items = next;
        }),
      },
    });
  }

  /** Put this product out of the way, or bring it back. */
  function toggleArchived(product) {
    const to = !product.archived;
    // Said out loud when it happens, because the row on the other tab
    // disappearing without a word would look like a bug.
    const wasListed = to && !!listedItem(product.id);
    KN.motion.fire("delete");
    const undo = store.setArchived(product.id, to);
    const said = to
      ? (wasListed ? `「${product.name}」をアーカイブし、買うものから外しました`
                   : `「${product.name}」をアーカイブしました`)
      : `「${product.name}」のアーカイブを解除しました`;
    KN.ui.toast(said, { action: { label: "元に戻す", onClick: undo } });
  }

  /** 行の小窓（js/shop-menus.js）。払う二つ（右：リスト・左：アーカイブ）も入る。 */
  const menuOf = (product) => KN.shopMenus.product(store.getProduct(product.id) || product);

  /** The ＋ the shell floats over this screen — the list screen's, in kind. */
  function dockButton() {
    const fab = node(html`
      <div class="quick-add">
        <button class="add-fab js-new" aria-label="商品を追加">${icon("plus")}</button>
      </div>
    `);
    fab.querySelector(".js-new").addEventListener("click", createProduct);
    return fab;
  }

  KN.screens = KN.screens || {};
  /** 設定の「カテゴリ」から：その棚だけにして価格へ。 */
  function toCat(id) { categoryFilter = id; KN.app.showScreen("prices"); }

  KN.screens.prices = { mount, render, dockButton, add: createProduct, toCat, toggleListed, toggleArchived };
})();
