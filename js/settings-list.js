/* =========================================================
   くらしノート — settings screen：shopping の行（お店・カテゴリ・おぼえた振り分け）
   土台（紙の重なり・行の部品・PAGES）は screen-settings.js。分け方は
   docs/settings.md の「ファイルの分け方」。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon } = KN.util;
  const store = KN.store;
  const S = KN.settingsParts;
  const { go, card, head, navRow, switchRow, dangerRow } = S;

  /* ---------------- 買うもの ----------------

     お店とカテゴリは、どちらも一画面ぶんあります（10行・9行）。数だけを
     行に出して、中身は「›」の先へ。価格の画面の上にあった「68商品・10店舗」も
     ここへ——あちらでは値札の並びそのものが数を見せていて、その上でもう一度
     数えた結果を書くのは、同じことを二度言うことでした。 */
  /** 買うものの束（daily の一枚のいちばん下）：お店・カテゴリ・
      おぼえた振り分けと、表示。 */
  function shoppingPageRows() {
    const s = store.get();
    const learned = store.learnedList().length;
    return [
      head("買うもの"),
      card(
        navRow({ title: "お店", value: `${(s.stores || []).length}件`, onTap: () => go("stores") }),
        navRow({ title: "カテゴリ", value: `${(s.categories || []).length}件`, onTap: () => go("cats") }),
        /* カテゴリの自動判定が覚えたもの。空でも開いて「ありません」と見せる。 */
        navRow({ title: "学習した分類", value: learned ? `${learned}件` : "なし", onTap: () => go("learned") })
      ),
      /* 既定で畳む（roadmap-3.1 の S4）。 */
      card(
        switchRow({
          title: "「そろそろ切れそう」を表示", on: s.settings.showLow === true,
          onTap: (v) => { store.update((x) => { x.settings.showLow = v; }); },
        })
      ),
    ];
  }

  function storesGroup() {
    const stores = store.sortedStores();
    const wrap = node(html`
      <section class="settings-group">
        <div class="set-card js-rows"></div>
        <div class="set-card">
          <button type="button" class="set-row is-add js-add">
            <span class="set-glyph">${icon("plus")}</span>
            <span class="set-title">お店を追加</span>
          </button>
        </div>
      </section>
    `);

    const rows = wrap.querySelector(".js-rows");
    if (!stores.length) {
      rows.append(node(html`
        <p class="set-empty">まだありません。</p>
      `));
    }

    stores.forEach((st) => {
      const usage = store.get().products.reduce(
        (n, p) => n + p.prices.filter((pr) => pr.storeId === st.id).length, 0
      );
      const row = node(html`
        <button type="button" class="manage-row">
          <span class="manage-swatch" style="background:${st.color}"></span>
          <span class="manage-name">${st.name}</span>
          <span class="set-val">価格 ${usage}件</span>
          <span class="set-chev">${icon("chevron")}</span>
        </button>
      `);
      row.addEventListener("click", () => editStore(st, usage));
      KN.ui.rowMenu(row, () => [KN.shopMenus.map(st), ...delMenu(...dropStore(st, usage))]);
      rows.append(row);
    });

    KN.reorder.attach(rows, {
      item: ".manage-row", onStill: KN.ui.openRowMenu,
      onDrop: (from, to) => KN.reorder.applyOrder(stores, from, to, (s) => s.stores),
    });

    wrap.querySelector(".js-add").addEventListener("click", () => editStore(null));

    return wrap;
  }

  /** お店・カテゴリを消す（紙の ⋯ と、行の長押し）。ほかの記録も動くので、確かめてから。change … 消して、戻す手を返す。 */
  function delMenu(ask, change, sheet) {
    return store.replica() ? [] : [{ id: "delete", label: "削除", icon: "trash", danger: true, line: !sheet, onPick: async () => {
      if (!await KN.ui.confirm({ okLabel: "削除", danger: true, ...ask })) return;
      const back = change();
      if (sheet) sheet().close();
      KN.ui.toast("削除しました", { action: { label: "元に戻す", onClick: back } });
    } }];
  }
  const putAt = (xs, at, x) => { if (!xs.some((y) => y === x || (x.id && y.id === x.id))) xs.splice(Math.min(at, xs.length), 0, x); };
  /** お店と、そのお店の価格。 */
  const dropStore = (st, usage) => [{ title: "お店を削除しますか？", message: `「${st.name}」と、このお店で登録した${usage}件の価格が削除されます。` }, () => {
    const all = store.get().stores, at = all.findIndex((x) => x.id === st.id), rec = all[at], mine = (pr) => pr.storeId === st.id;
    if (!rec) return () => {};   // 確かめているあいだに、もう無くなっていた
    const was = new Map(store.get().products.filter((p) => p.prices.some(mine)).map((p) => [p.id, p.prices]));
    store.update((s) => {
      s.stores = s.stores.filter((x) => x.id !== st.id);
      s.products.forEach((p) => { if (was.has(p.id)) p.prices = p.prices.filter((pr) => !mine(pr)); });
    });
    return () => store.update((s) => {
      putAt(s.stores, at, rec);
      s.products.forEach((p) => (was.get(p.id) || []).forEach((pr, i) => { if (mine(pr)) putAt(p.prices, i, pr); }));
    });
  }];
  /** カテゴリ。商品は「その他」へ（戻すときは、まだ「その他」に居るものだけ）。 */
  const dropCategory = (cat, used) => [{ title: "カテゴリを削除しますか？", message: used > 0 ? `${used}件の商品は「その他」に移動します。` : "このカテゴリを削除します。" }, () => {
    const all = store.get().categories, at = all.findIndex((x) => x.id === cat.id), rec = all[at];
    if (!rec) return () => {};
    const mine = new Set(store.get().products.filter((p) => p.categoryId === cat.id).map((p) => p.id)), move = (s, a, b) => s.products.forEach((p) => { if (mine.has(p.id) && p.categoryId === a) p.categoryId = b; });
    store.update((s) => { s.categories = s.categories.filter((x) => x.id !== cat.id); move(s, cat.id, store.OTHER_CATEGORY); });
    return () => store.update((s) => { putAt(s.categories, at, rec); move(s, store.OTHER_CATEGORY, cat.id); });
  }];

  /** お店の紙。`st` が null なら「足す」——**編集と同じ一枚**にします。
      名前だけ聞く小さな窓だと、色は足したあとでもう一度開いて選ぶことに
      なりますし、足すと編集で出てくるものの形が違います。消すのは頭の ⋯（価格も一緒に消えるので確かめる）。 */
  function editStore(st, usage) {
    const body = node(html`
      <div class="stack gap-4">
        <label class="field">
          <span class="field-label">店名</span>
          <input class="input js-name" enterkeyhint="done" value="${st ? st.name : ""}" placeholder="例：近所のスーパー">
        </label>
        <div class="field">
          <span class="field-label">色</span>
          <div class="swatches js-swatches"></div>
        </div>
      </div>
    `);

    let color = st ? st.color : store.STORE_COLORS[0];
    const sw = body.querySelector(".js-swatches");
    function paint() {
      sw.innerHTML = "";
      store.STORE_COLORS.forEach((c) => {
        const b = node(html`<button type="button" class="swatch" style="background:${c}" aria-pressed="${String(c === color)}" aria-label="色"></button>`);
        b.addEventListener("click", () => { color = c; paint(); });
        sw.append(b);
      });
    }
    paint();

    const foot = node(html`<button class="btn btn-primary btn-block js-save">${st ? "保存" : "追加"}</button>`);
    const h = KN.ui.sheet({
      title: st ? "お店を編集" : "お店を追加", content: body, footer: foot, guard: true, edit: !!st,
      menu: st ? delMenu(...dropStore(st, usage), () => h) : null,
    });

    foot.addEventListener("click", () => {
      const name = body.querySelector(".js-name").value.trim();
      if (!st) {
        if (!name) { KN.ui.toast("名前を入力してください"); return; }
        if (store.findStoreByName(name)) { KN.ui.toast("同じ名前のお店があります"); return; }
        store.addStore(name, color);
        h.close();
        KN.ui.toast("追加しました");
        return;
      }
      store.update((s) => {
        const rec = s.stores.find((x) => x.id === st.id);
        if (rec) { if (name) rec.name = name; rec.color = color; }
      });
      h.close();
      KN.ui.toast("保存しました");
    });
  }

  /* ---------------- categories ---------------- */

  function categoriesGroup() {
    const cats = store.sortedCategories();
    const wrap = node(html`
      <section class="settings-group">
        <div class="set-card js-rows"></div>
        <div class="set-card">
          <button type="button" class="set-row is-add js-add">
            <span class="set-glyph">${icon("plus")}</span>
            <span class="set-title">カテゴリを追加</span>
          </button>
        </div>
      </section>
    `);

    const rows = wrap.querySelector(".js-rows");
    cats.forEach((c) => {
      const used = store.get().products.filter((p) => p.categoryId === c.id).length;
      const row = node(html`
        <button type="button" class="manage-row">
          <span class="manage-swatch" style="background:${c.color || "transparent"}"></span>
          <span class="manage-name">${c.name}</span>
          <span class="set-val">${used}品</span>
          <span class="set-chev">${icon("chevron")}</span>
        </button>
      `);
      row.addEventListener("click", () => editCategory(c, used));
      KN.ui.rowMenu(row, () => (used ? [{ icon: "tag", label: "商品を表示", onPick: () => KN.screens.prices.toCat(c.id) }] : []).concat(c.id !== store.OTHER_CATEGORY ? delMenu(...dropCategory(c, used)) : []));
      rows.append(row);
    });

    KN.reorder.attach(rows, {
      item: ".manage-row", onStill: KN.ui.openRowMenu,
      onDrop: (from, to) => KN.reorder.applyOrder(cats, from, to, (s) => s.categories),
    });

    wrap.querySelector(".js-add").addEventListener("click", () => editCategory(null));
    return wrap;
  }

  function editCategory(cat, used) {
    const body = node(html`
      <div class="stack gap-4">
        <label class="field">
          <span class="field-label">名前</span>
          <input class="input js-name" enterkeyhint="done" value="${cat ? cat.name : ""}" placeholder="例：おやつ">
        </label>
        ${/* **絵文字の欄は出しません。** 「アプリ内UIに絵文字を使わない」と
              決めてあるのに、ここは打ちこませる口でした——打てるのに出ない、
              では打った人の字が消えたように見えます。棚を見分けるのは下の
              色です。**保存済みの `emoji` 欄は消していません**（消すと既存の
              値が戻せないので、そのまま持ったまま、描かないだけ）。 */""}
        <div class="field">
          <span class="field-label">色</span>
          <div class="swatches js-swatches"></div>
        </div>
      </div>
    `);

    let color = (cat && cat.color) || store.CATEGORY_COLORS[0];
    const sw = body.querySelector(".js-swatches");
    function paintSwatches() {
      sw.innerHTML = "";
      store.CATEGORY_COLORS.forEach((c) => {
        const b = node(html`<button type="button" class="swatch" style="background:${c}"
                              aria-pressed="${String(c === color)}" aria-label="色"></button>`);
        b.addEventListener("click", () => { color = c; paintSwatches(); });
        sw.append(b);
      });
    }
    paintSwatches();

    const foot = node(html`<button class="btn btn-primary btn-block">${cat ? "保存" : "追加"}</button>`);
    const h = KN.ui.sheet({ title: cat ? "カテゴリを編集" : "カテゴリを追加", content: body, footer: foot,
      menu: cat && cat.id !== store.OTHER_CATEGORY ? delMenu(...dropCategory(cat, used), () => h) : null });

    foot.addEventListener("click", () => {
      const name = body.querySelector(".js-name").value.trim();
      if (!name) { KN.ui.toast("名前を入力してください"); return; }

      store.update((s) => {
        if (cat) {
          const rec = s.categories.find((x) => x.id === cat.id);
          /* `emoji` には**触りません**。もう描いていませんが、欄は残して
             あるので、ここで書き替えると保存済みの値が黙って消えます。 */
          if (rec) { rec.name = name; rec.color = color; }
        } else {
          s.categories.push({
            /* `emoji` は**空で持たせます**。もう描きませんが、欄そのものは
               残す決めごとなので（保存済みの値を消さないため）、新しい棚も
               同じ形で持たせておきます——形が揃っていないと、あとで
               `reconcile()` や書き出しが棚ごとに違う顔を見ることになります。 */
            id: KN.util.uid("c"), name, emoji: "", color,
            order: Math.max(-1, ...s.categories.map((x) => x.order ?? 0)) + 1,
          });
        }
      });
      h.close();
      KN.ui.toast(cat ? "保存しました" : "追加しました");
    });
  }

  /* What the app has been taught, and a way to take it back. Guessing on the
     user's behalf is only reasonable if they can see what it decided.
     「›」の先の一枚（お店・カテゴリと同じ並び）。一行ずつ忘れる×と、いちばん下に赤い「すべて忘れる」。
     store が動けば設定ごと組み直されるので、ここで描き直しは持たない。 */
  function learnedRows() {
    const list = store.learnedList();
    if (!list.length) return [node(html`<div class="set-card"><p class="set-empty">学習した分類はありません。</p></div>`)];
    const rows = node(html`<div class="set-card"></div>`);
    list.forEach((r) => {
      const row = node(html`
        <div class="manage-row">
          <span class="manage-swatch" style="background:${(r.category && r.category.color) || "transparent"}"></span>
          <span class="manage-name">${r.label}</span>
          <span class="set-val">${r.category ? r.category.name : "（削除されたカテゴリ）"}</span>
          <button class="icon-btn js-forget" aria-label="「${r.label}」の学習内容を削除">${icon("close")}</button>
        </div>
      `);
      row.querySelector(".js-forget").addEventListener("click", () => {
        KN.motion.fire("delete");
        store.forgetCategory(r.key);
        KN.ui.toast(`「${r.label}」の学習内容を削除しました`);
      });
      rows.append(row);
    });
    return [
      rows,
      card(dangerRow({
        ico: "close", title: "すべてリセット",
        onTap: async () => {
          const ok = await KN.ui.confirm({
            title: "学習した分類をリセットしますか？",
            message: "商品は削除されません。カテゴリの自動分類が初期状態に戻ります。",
            okLabel: "リセット",
            danger: true,
          });
          if (!ok) return;
          store.forgetAllCategories();
          KN.ui.toast("リセットしました");
        },
      })),
    ];
  }

  Object.assign(S, { shoppingPageRows, storesGroup, categoriesGroup, learnedRows });
})();
