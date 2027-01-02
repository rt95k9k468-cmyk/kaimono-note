/* =========================================================
   買うもの・価格の長押しの候補（docs/screens-nav.md「長押しの候補」）

   リストの行・丸・棚の見出し・お店の札・買った行・価格の行を押さえたとき（マウスは右クリック）に出すもの。
   丸は「どう買ったか」：値段と一緒に・昨日・別の日時・売り切れ。数量・合計・特売は出さない（shopping.md「しないこと」）。
   売り切れは品の欄 outAt（日時）一つ。買えば消える。古い版は読まずにそのまま持つ。
   ========================================================= */
(function () {
  "use strict";

  const KN = (window.KN = window.KN || {});
  const U = KN.util, store = KN.store;

  const clean = (xs) => xs.filter(Boolean);
  const canWrite = () => !store.replica();
  const nameOf = (item) => (store.getProduct(item.productId) || {}).name || "";
  const rec = (s, id) => s.items.find((i) => i.id === id);
  const did = (say, undo, more) => KN.ui.toast(say, { actions: clean([more, { label: "元に戻す", onClick: undo }]) });
  /** 品の欄だけ書き替える（items … リストの品。元に戻す手を返す）。 */
  function patch(items, f) {
    const was = items.map((i) => ({ id: i.id, checked: i.checked, checkedAt: i.checkedAt, fav: i.fav, outAt: i.outAt }));
    store.update((s) => items.forEach((i) => { const r = rec(s, i.id); if (r) f(r); }));
    return () => store.update((s) => was.forEach((w) => {
      const r = rec(s, w.id);
      if (!r) return;
      Object.assign(r, { checked: w.checked, checkedAt: w.checkedAt, fav: w.fav });
      if (w.outAt) r.outAt = w.outAt; else delete r.outAt;
    }));
  }
  const bought = (when) => (r) => { r.checked = true; r.checkedAt = when.toISOString(); delete r.outAt; };
  function buy(items, when) {
    const back = patch(items, bought(when));
    KN.motion.fire("check");
    did(items.length > 1 ? `${items.length}品を購入済みにしました` : `「${nameOf(items[0])}」を購入済みにしました`, back);
    return back;
  }
  const P = () => KN.screens.prices;
  const list = (product) => { const on = store.get().items.some((i) => i.productId === product.id && !i.checked);
    return { label: on ? "買うものから外す" : "買うものに追加", icon: on ? "minus" : "plus", onPick: () => P().toggleListed(product) }; };
  const shelve = (product) => ({ label: product.archived ? "アーカイブを解除" : "アーカイブ", icon: product.archived ? "undo" : "download", onPick: () => P().toggleArchived(product) });
  const price = (product, itemId) => canWrite() && { icon: "tag", label: "価格を記録", onPick: () => KN.productSheet.open(product.id, { itemId, add: true }) };

  /** 丸：どう買ったか。k … { ask（値段の欄をその場に出す）, at（小窓の口） }。 */
  function check(item, product, k) {
    if (!canWrite()) return [];
    if (item.checked) return done(item, product, k.at);
    const st = k.shop || (store.lastPrice(product) || {}).storeId || (store.sortedStores()[0] || {}).id, s = st && store.getStore(st);
    const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return d; };
    return clean([
      s && { icon: "tag", label: "価格を記録して購入", sub: s.name, onPick: () => k.ask(st) },
      { icon: "clock", label: "昨日購入した", onPick: () => buy([item], yesterday()) },
      { icon: "calendar", label: "日時を指定して購入", onPick: () => KN.ui.popStamp(k.at(), { value: new Date().toISOString(), label: "購入日時", onPick: (d) => buy([item], new Date(d)) }) },
      { icon: "close", label: item.outAt ? "売り切れを解除" : "売り切れ", line: true, onPick: () => {
        const on = !item.outAt, back = patch([item], (r) => { if (on) { r.outAt = new Date().toISOString(); r.fav = false; } else delete r.outAt; });
        KN.motion.fire("save");
        did(on ? `「${product.name}」を売り切れにしました` : "売り切れを解除しました", back);
      } },
      list(product),
    ]);
  }

  /** リストの行。 */
  function row(item, product, k) {
    if (item.checked) return done(item, product, k.at);
    return clean([
      { label: item.fav ? "今回から外す" : "今回買う", icon: "star", onPick: k.fav },
      { label: "購入済みにする", icon: "check", onPick: k.tick },
      canWrite() && { ...price(product, item.id), line: true },
      canWrite() && { icon: "edit", label: item.memo ? "メモを編集" : "メモを追加", onPick: () => KN.ui.prompt({ title: product.name, label: "メモ", value: item.memo || "" }).then((v) => {
        if (v == null || v === (item.memo || "")) return;
        store.update((s) => { const r = rec(s, item.id); if (r) r.memo = v.trim(); });
        KN.ui.toast("保存しました");
      }) },
      { ...list(product), line: true },
      shelve(product),
      canWrite() && { icon: "checklist", label: "複数を選択", onPick: k.some },
    ]);
  }

  /** 何品か選んだとき（js/pick-many.js）。end … 選び終える。 */
  function many(ids, end) {
    const items = ids.map((id) => rec(store.get(), id)).filter(Boolean), n = items.length, all = n > 0 && items.every((i) => i.fav), out = share("買うもの", items, "共有");
    return clean([
      { icon: "star", label: all ? "今回から外す" : "今回買う", onPick: () => { const back = patch(items, (r) => { r.fav = !all; }); end(); did(all ? `${n}品を今回から外しました` : `${n}品を今回買うものにしました`, back); } },
      { icon: "check", label: "購入済み", onPick: () => { end(); buy(items, new Date()); } },
      { icon: "palette", label: "カテゴリ", onPick: (b) => shelfOf(b, items.map((i) => i.productId), end) },
      out && { ...out, onPick: () => { out.onPick(); end(); } },
      { icon: "minus", label: "買うものから外す", danger: true, onPick: () => {
        const was = store.get().items.slice(), gone = new Set(ids);
        store.update((s) => { s.items = s.items.filter((i) => !gone.has(i.id)); });
        end();
        did(`${n}品を買うものから外しました`, () => store.update((s) => {
          const next = s.items.slice();
          was.forEach((i, at) => { if (gone.has(i.id) && !next.some((x) => x.id === i.id)) next.splice(Math.min(at, next.length), 0, i); });
          s.items = next;
        }));
      } },
    ]);
  }
  /** 選んだ品の棚を一度に。同じ棚なら、その札が点いている。 */
  function shelfOf(b, pids, end) {
    const was = pids.map((id) => store.getProduct(id)).filter(Boolean).map((p) => [p.id, p.categoryId, p.catManual]), set = (f) => store.update((s) => was.forEach((w) => { const p = s.products.find((x) => x.id === w[0]); if (p) f(p, w); }));
    const box = U.node(U.html`<div></div>`), pop = KN.ui.popOver(b, { side: "left", label: "カテゴリ", cls: "is-form" });
    KN.ui.categoryPicker(box, { selectedId: was.every((w) => w[1] === was[0][1]) ? was[0][1] : "-", onSelect: (cat) => {
      setTimeout(() => {
        pop.close();
        set((p) => { p.categoryId = cat; p.catManual = true; });
        end();
        did(`${was.length}品を「${store.getCategory(cat).name}」に移動しました`, () => set((p, w) => { p.categoryId = w[1]; if (w[2] == null) delete p.catManual; else p.catManual = w[2]; }));
      }, KN.motion.ms("--m-state"));
    } });
    pop.el.append(box);
    pop.place();
  }

  /** 買った行（リストの「今日買ったもの」・暦の日・archive の買ったもの）。 */
  function done(item, product, at) {
    const w = canWrite(), on = store.get().items.some((i) => i.productId === product.id && !i.checked);
    return clean([
      w && !on && { icon: "plus", label: "もう一度買うものに追加", onPick: () => { const n = store.addItem(product.id); did(`「${product.name}」を買うものに追加しました`, () => store.update((s) => { s.items = s.items.filter((i) => i.id !== n.id); })); } },
      w && { icon: "clock", label: "購入日時を変更", onPick: () => KN.productSheet.editBoughtAt(item.id, at()) },
      price(product, item.id),
      w && { icon: "undo", label: "未購入に戻す", line: true, onPick: () => { const back = patch([item], (r) => { r.checked = false; r.checkedAt = null; }); did(`「${product.name}」を未購入に戻しました`, back); } },
      shelve(product),
    ]);
  }

  const share = (title, items, label) => navigator.share && { icon: "upload", label: label || "一覧を共有", onPick: () => {
    navigator.share({ text: [title, ...items.map((i) => `・${nameOf(i)}${i.memo ? `　${i.memo}` : ""}`)].join("\n") }).catch(() => {});
  } };
  const set = (label, path) => ({ icon: "gear", label, line: true, onPick: () => KN.searchAll.go({ set: path }) });

  /** 棚の見出し：その棚の、まだの品ぜんぶに。 */
  function shelf(cat, items) {
    const all = items.every((i) => i.fav);
    return clean([
      canWrite() && { icon: "star", label: all ? "すべて今回から外す" : "すべて今回買う", onPick: () => { const back = patch(items, (r) => { r.fav = !all; }); KN.motion.fire("save"); did("更新しました", back); } },
      canWrite() && { icon: "check", label: "すべて購入済みにする", onPick: () => buy(items, new Date()) },
      share(cat.name, items),
      set("カテゴリの設定", ["tasks", "cats"]),
    ]);
  }

  const map = (st) => ({ icon: "map-pin", label: "地図で開く", onPick: () => window.open(`https://maps.apple.com/?q=${encodeURIComponent(st.name)}`, "_blank", "noopener") });
  /** お店の札（st が無ければ「すべて」）。 */
  function shop(st, items, some) {
    return clean([
      st && map(st),
      items.length > 0 && share(st ? st.name : "買うもの", items),
      canWrite() && items.length > 0 && { icon: "checklist", label: "複数を選択", onPick: some },
      set("お店の設定", ["tasks", "stores"]),
    ]);
  }

  /** 価格のカテゴリ（絞り込みの札・棚の見出し。c が無ければ「すべて」）。add … その棚に足す。 */
  function prices(c, ps, add) {
    const line = (p) => { const b = store.currentPrices(p)[0], st = b && store.getStore(b.storeId); return `・${p.name}${b ? `　${U.yen(b.price)}${st ? `（${st.name}）` : ""}` : ""}`; };
    return clean([
      canWrite() && { icon: "plus", label: "商品を追加", sub: c && c.name, onPick: add },
      ps.length > 0 && navigator.share && { icon: "upload", label: "一覧を共有", onPick: () => { navigator.share({ text: [c ? c.name : "価格", ...ps.map(line)].join("\n") }).catch(() => {}); } },
      set("カテゴリの設定", ["tasks", "cats"]),
    ]);
  }

  /** 価格の行。 */
  function product(p) {
    const last = canWrite() && store.lastPrice(p), st = last && store.getStore(last.storeId);
    return clean([
      list(p),
      canWrite() && { ...price(p), line: true },
      st && { icon: "repeat", label: "前回と同じ価格で記録", sub: `${U.yen(last.price)}・${st.name}`, onPick: () => {
        const r = store.addPrice(p.id, { storeId: last.storeId, price: last.price, amount: last.amount });
        did("記録しました", () => store.update((s) => { const x = s.products.find((y) => y.id === p.id); if (x) x.prices = x.prices.filter((y) => y.id !== r.id); }));
      } },
      canWrite() && { icon: "palette", label: "アイコンを変更", onPick: () => KN.productSheet.openIconPicker(p.id, () => {}) },
      { ...shelve(p), line: true },
    ]);
  }

  KN.shopMenus = { check, row, many, done, shelf, shop, prices, product, map, buy };
})();
