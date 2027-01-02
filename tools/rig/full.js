/* 使いこんだ量の架空の記録：用事15＋済んだもの30・品60（値段つき）・ノート64・人18・贈り物と会った記録60・体重とお酒90日・食事30日。
   rig.js の鍵の末に /full を付けると入る（phone/light/0/14:20/std/full）。頁の中で走るので、外の物は使わない。
   名前はどれも作りもの。日記の本文は入れない（CLAUDE.md）。 */
module.exports = async function full() {
  const S = KN.store, U = KN.util, L = S.social;
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return U.dayKey(d); };
  const at = (n, h = 12) => { const d = new Date(Date.now() + n * 864e5); d.setHours(h, 10, 0, 0); return d.toISOString(); };
  const cat = (n) => { const c = (S.get().categories || []).find((x) => x.name.includes(n)); return c && c.id; };

  /* ---- 用事 ---- */
  [["会議の資料を読む", 0, "09:00", 45, "work"], ["授業の準備と配る紙の印刷", 0, "10:30", 60, "work"], ["昼の打ち合わせ", 0, "12:15", 30, "work"],
    ["図書館に本を返す", 0, "16:00", 20], ["牛乳とパンを買って帰る", 0, null, null], ["床屋", 1, "11:00", 60], ["報告書の下書き", 1, "13:30", 90, "work"],
    ["牛乳の配達を止める電話", 2, "09:20", 10], ["自転車の空気を入れる", 2, null, null], ["定例の会議", 3, "10:00", 60, "work"], ["家具の下見", 4, "14:00", 90],
    ["防災の水を入れ替える", 6, null, null], ["車の点検", 9, "10:30", 60], ["牛乳パックを回収の箱へ", 12, null, null], ["確定申告の書類を集める", 20, null, null]]
    .forEach(([title, d, time, minutes, side]) => S.addTodo({ title, due: day(d), ...(time ? { time, minutes } : {}), ...(side ? { side } : {}) }));
  const done = ["牛乳を買う", "ごみ出し", "電球を替える", "本棚の整理", "銀行へ行く", "牛乳の賞味期限を確かめる", "掃除機をかける", "薬を受け取る", "荷物を送る", "靴を磨く"];
  for (let i = 0; i < 30; i++) {
    const t = S.addTodo({ title: done[i % done.length], due: day(-1 - i), time: i % 2 ? "18:00" : null, minutes: i % 2 ? 20 : null });
    if (t) S.update((s) => { const x = s.todos.find((y) => y.id === t.id); x.done = true; x.doneAt = at(-1 - i, 18); });
  }

  /* ---- 品と値段 ---- */
  const goods = { 野菜: ["キャベツ", "にんじん", "玉ねぎ", "じゃがいも", "長ねぎ", "小松菜", "ブロッコリー", "トマト", "きゅうり", "もやし", "りんご", "みかん"],
    肉: ["鶏もも肉", "合いびき肉", "ベーコン", "ソーセージ", "豚ロース"], 魚: ["さけの切り身", "さば", "しらす", "まぐろ"], 乳: ["低脂肪牛乳", "コーヒー牛乳", "牛乳プリン", "バター", "スライスチーズ", "生クリーム"],
    パン: ["ロールパン", "うどん", "スパゲッティ", "米 5kg"], 調味: ["みそ", "砂糖", "塩", "酢", "みりん", "牛乳だれ", "ごま油"], 冷凍: ["冷凍うどん", "枝豆", "アイス"], 菓子: ["せんべい", "チョコレート", "牛乳キャラメル"],
    飲み物: ["麦茶", "炭酸水", "缶コーヒー", "豆乳"], 日用: ["牛乳石鹸", "台所の洗剤", "トイレットペーパー", "ラップ", "ごみ袋 45L", "歯ブラシ", "シャンプー", "電池 単3"] };
  const shops = [...S.get().stores.map((x) => x.id), S.addStore("駅前の八百屋").id];
  let n = 0;
  for (const [c, names] of Object.entries(goods)) for (const name of names) {
    const p = S.addProduct({ name, categoryId: cat(c) });
    if (!p) continue;
    n++;
    for (let k = 0; k < 2 + (n % 2); k++) S.addPrice(p.id, { storeId: shops[(n + k) % shops.length], price: 88 + ((n * 37 + k * 23) % 520), amount: 1, date: day(-3 - k * 24 - (n % 9)) });
    if (n % 4 === 0) S.addItem(p.id);
  }

  /* ---- ノート ---- */
  const books = ["thinking", "reading", "teaching", "learning", "living", "private"], heads = ["朝の散歩で気づいたこと", "読みかけの本の控え", "次の授業の流れ", "統計の練習問題", "台所の道具の置き場", "旅の持ち物", "牛乳を使う献立", "机の上の片づけ方"];
  await KN.notes.addMany(Array.from({ length: 64 }, (_, i) => ({ id: `n-full${i}`, title: i % 7 === 3 ? "" : `${heads[i % heads.length]} ${i + 1}`,
    body: i % 7 === 3 ? `## ${heads[i % heads.length]}の見出し\n- 一つめ\n- 牛乳を足す` : `## はじめに\n短い文を二つ。次の行へ続く。\n### 牛乳の話\n**温める**と膜が張る。\n- [ ] 確かめる`,
    notebook: books[i % books.length], tags: i % 5 ? [] : ["台所"], fav: i % 11 === 0, createdAt: at(-i * 7 - 3), updatedAt: at(-i * 7), deletedAt: null })));

  /* ---- 人と家・記録 ---- */
  const home = L.add("households", { name: "見本谷家" }), far = L.add("households", { name: "例田原家" }), P = [];
  [["見本谷 源一郎", "father", "male", "1955-03-08", home], ["見本谷 さくら子", "sister", "female", "1991-01-06", home], ["例田原 由紀恵", "mother-in-law", "female", "1959-01-04", far], ["例田原 勝之進", "father-in-law", "male", "1957-10-21", far],
    ["仮名山 健", "friend", "male", "1988-06-30"], ["仮名山 みどり", "friend", "female", "1988-09-02"], ["試野 あき", "friend", "female", "1987-01-15"], ["架空橋 誠", "friend", "male", null], ["架空橋 結衣", "friend", "female", "2021-04-04"],
    ["例田原 陽", "nephew", "male", "2019-01-03", far], ["例田原 凛", "niece", "female", "2023-08-19", far], ["仮名山 蓮", "friend", "male", "2022-02-02"], ["試野 一", "friend", "male", "1985-12-11"]]
    .forEach(([displayName, role, sex, birthDate, h]) => P.push(L.add("people", { displayName, roles: [role], sex, ...(birthDate ? { birthDate } : {}), ...(h ? { householdId: h.id } : {}) })));
  const items = ["みかん", "牛乳プリン", "お茶", "焼き菓子", "絵本", "タオル", "花", "そうめん", "りんごのジャム", "商品券"], occ = ["お中元", "お歳暮", "誕生日", "その他", "手土産", "お年玉"];
  for (let i = 0; i < 34; i++) L.add("gifts", { direction: i % 3 ? "received" : "given", date: day(-2 - i * 11), item: items[i % items.length], occasion: occ[i % occ.length], amount: i % 4 ? 1000 + (i % 7) * 500 : null, personIds: [P[i % P.length].id] });
  for (let i = 0; i < 26; i++) L.add("interactions", { date: day(-4 - i * 13), type: "meet", personIds: i % 5 ? [P[(i * 3) % P.length].id] : [P[4].id, P[5].id], ...(i % 3 ? {} : { summary: "昼を食べた" }), ...(i % 4 ? {} : { place: "川沿いの店" }) });
  L.add("interactions", { date: day(5), type: "meet", personIds: [P[6].id], time: "12:00", place: "駅前", planned: true });
  L.add("lists", { list: "買う物", text: "牛乳を温める小鍋" });

  /* ---- からだ ---- */
  const had = new Set(S.get().diet.weights.map((w) => w.day));
  for (let i = 89; i >= 1; i--) {
    if (!had.has(day(-i)) && i % 9 !== 4) S.addWeight({ day: day(-i), time: "07:00", kg: 65.6 - (89 - i) * 0.02 + Math.sin(i / 3) * 0.5, fat: 21 + Math.sin(i / 5) });
    if (i > 20 && i % 7 < 3) S.addDrink({ day: day(-i), time: "20:00", kind: "beer", name: "ビール", volumeMl: 350, abv: 5 });
    if (i < 30) S.addMeal({ day: day(-i), time: "12:00", slot: "lunch", items: [{ name: i % 6 ? "そば" : "牛乳がゆ", kcal: 420, slot: "lunch" }] });
  }
};
