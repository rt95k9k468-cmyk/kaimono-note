/* 架空の用事。few・mid・many の三通り。時計は 2026-12-23（水）10:30 に固定。 */
module.exports = function seed(level) {
  const S = KN.store, U = KN.util;
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return U.dayKey(d); };
  const add = (o) => S.addTodo(o);
  const ev = (title, n, time, minutes, x = {}) => add({ title, due: day(n), time, minutes, kind: "event", ...x });
  const td = (title, n, x = {}) => add({ title, due: n == null ? null : day(n), ...x });
  const done = [];
  const fin = (r, hm) => { if (r) done.push([r.id, hm]); };

  /* どの日にも：週と月の下地 */
  if (level === "few") {
    fin(td("ゴミを出す", 0), "07:40");
    ev("歯医者", 0, "15:00", 40);
    td("電球を替える", 0);
    ev("美容院", 3, "11:00", 60);
    td("年賀状を出す", 2);
  } else {
    fin(td("ゴミを出す", 0), "07:40");
    fin(td("洗濯物を干す", 0), "08:15");
    ev("打ち合わせ", 0, "10:00", 60, { side: "work" });
    ev("昼食の約束", 0, "12:30", 60);
    td("資料をまとめる", 0, { time: "14:00", minutes: 90, side: "work" });
    ev("歯医者", 0, "18:30", 40);
    td("電球を替える", 0);
    td("保険の書類を出す", 0, { deadline: day(1), flagged: true });
    td("本を返す", 0);
    ev("定例会議", 1, "10:00", 60, { side: "work" });
    td("見積もりを送る", 1, { time: "15:00", minutes: 30, side: "work" });
    ev("忘年会", 2, "19:00", 120);
    ev("美容院", 3, "11:00", 60);
    ev("帰省", 7, null, null, { endDay: day(11) });
    td("年賀状を出す", 2);
    td("大掃除の道具を買う", 3);
    ev("健康診断", -2, "09:00", 90);
    ev("面談", -1, "13:00", 60, { side: "work" });
  }
  if (level === "many") {
    fin(td("植木に水をやる", 0), "07:55");
    fin(td("メールの返事", 0), "09:10");
    fin(td("朝の体操", 0), "06:50");
    ev("電話会議", 0, "11:00", 30, { side: "work" });
    ev("来客", 0, "11:15", 45, { side: "work" });
    td("荷物を受け取る", 0, { time: "13:30", minutes: 15 });
    ev("面接の同席", 0, "16:00", 60, { side: "work" });
    td("子どもの迎え", 0, { time: "17:15", minutes: 30 });
    ev("夕食会", 0, "19:30", 90);
    td("部屋の掃除", 0); td("領収書の整理", 0); td("写真を印刷する", 0);
    td("贈り物を選ぶ", 0, { subs: [{ title: "候補を三つ" }, { title: "予算を決める" }, { title: "包装を頼む" }] });
    td("自転車の空気を入れる", 0);
    td("薬を取りに行く", -1); td("靴を直しに出す", -2);
    ev("研修", 1, "13:00", 180, { side: "work" }); ev("撮影の立ち会い", 1, "17:00", 60, { side: "work" });
    ev("納品", 2, "11:00", 30, { side: "work" }); td("議事録を書く", 2, { time: "14:00", minutes: 60, side: "work" });
    ev("友人と昼食", 4, "12:00", 90); td("車の点検", 5, { time: "10:00", minutes: 60 }); ev("仕事納め", 5, "15:00", 60, { side: "work" });
    td("おせちの受け取り", 8, { time: "10:00", minutes: 30 });
    for (const [t, n, h] of [["企画会議", -9, "10:00"], ["打ち合わせ", -8, "14:00"], ["歓送迎会", -6, "19:00"], ["授業参観", -5, "13:30"], ["定例会議", -13, "10:00"], ["出張", -15, "08:00"], ["展示会", -20, "11:00"]]) ev(t, n, h, 60);
  } else if (level === "mid") {
    for (const [t, n, h] of [["企画会議", -9, "10:00"], ["歓送迎会", -6, "19:00"], ["定例会議", -13, "10:00"]]) ev(t, n, h, 60);
  }
  for (const [id, hm] of done) { S.toggleTodo(id); const [h, m] = hm.split(":").map(Number); S.setDoneTime(id, h, m); }
  if (level !== "few") {
    const a = S.addStore("スーパー"); ["牛乳", "卵", "食パン"].forEach((n) => { const p = S.addProduct({ name: n }); if (p) S.addItem(p.id); });
  }
};
