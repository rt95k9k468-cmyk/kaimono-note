/* 自動の控えの上限を、記録の大きさに合わせて広げる（docs/log/data-check.md の案B、2026年10月8日）。

   - 小さな記録では、これまでどおり 2,000万字（下げない）
   - 1件 50万字なら、段（直近2日の一時間おき＋日に一つ）が全部入る。2,000万字のままだと間引かれていた
   - 頭打ち（6,000万字）で止まる。それを越える大きさは、これまでどおり細かいほうから間引く
   - 物差しはいちばん大きい控え：記録がごっそり減った直後の小さな控えで上限が縮まない
   - 設定の「◯件まで」（usage の fits）も同じ上限で数える
   - 背骨（保3）：14日より先は週に一つを3か月・月に一つを1年。延ばしたぶんは空きのぶんだけ（段を先に削らない）
   画面は開くが、触らない（KN.backup の関数を呼ぶだけ）。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/backup-budget.js */
const { open, checker } = require("./lib");

(async () => {
  const t = checker("backup-budget");
  /* 時計は昼の半ばに止める：段は暦の日と時で数えるので、0:00 の前後や毎時0分台に作ると数がずれる（roadmap-seamless の N10）。 */
  const { browser, page, errors } = await open({
    before: async (c, p) => {
      await c.route(/dropbox(api)?\.com/, (r) => r.abort());
      await p.clock.setFixedTime(new Date(2026, 9, 1, 12, 30));
    },
  });
  await page.waitForFunction(() => window.KN && KN.backup && KN.backup.budgetIdb);

  const r = await page.evaluate(() => {
    const B = KN.backup;
    const now = Date.now();
    const H = 3600000, D = 86400000;
    /* 段いっぱいの見出し：直近2日の一時間おき（47件）と、3〜13日前の日に一つ（11件）。 */
    const ladder = (size) => {
      const l = [];
      for (let d = 13; d >= 3; d--) l.push({ at: new Date(now - d * D - H).toISOString(), reason: "自動", size });
      for (let i = 46; i >= 0; i--) l.push({ at: new Date(now - i * H - 60000).toISOString(), reason: "自動", size });
      return l;
    };
    const sizeOf = (h) => (h.size || 0) + 300;
    const keptWith = (l, cap) => B.prune(l, cap, sizeOf).length;
    const mid = ladder(500_000);
    const huge = ladder(2_000_000);
    /* 大きい控えのあとに、ごっそり減った小さな一つ。 */
    const shrunk = ladder(500_000);
    shrunk.push({ at: new Date(now).toISOString(), reason: "自動", size: 1000 });
    return {
      small: B.budgetIdb(ladder(100_000)),
      base: B.BUDGET_IDB,
      max: B.BUDGET_IDB_MAX,
      empty: B.budgetIdb([]),
      n: mid.length,
      midNew: keptWith(mid, B.budgetIdb(mid)),
      midOld: keptWith(mid, B.BUDGET_IDB),
      huge: B.budgetIdb(huge),
      hugeKept: keptWith(huge, B.budgetIdb(huge)),
      shrunk: B.budgetIdb(shrunk),
      mid: B.budgetIdb(mid),
      shrunkKept: keptWith(shrunk, B.budgetIdb(shrunk)),
    };
  });
  t.check("小さな記録は、これまでどおり 2,000万字", r.small === r.base && r.empty === r.base, JSON.stringify(r));
  t.check("1件50万字なら段が全部入る", r.midNew === r.n, `${r.midNew}/${r.n}`);
  t.check("2,000万字のままだと間引かれていた（比べ）", r.midOld < r.n, `${r.midOld}/${r.n}`);
  t.check("頭打ち 6,000万字で止まり、越えるぶんは細かいほうから間引く", r.huge === r.max && r.hugeKept < r.n && r.hugeKept >= 12, `${r.huge} ${r.hugeKept}`);
  // 足した一つと同じ時間の一つは、段の決まりで譲る（容量ではない）ので r.n 件。
  t.check("ごっそり減った直後の小さな控えで、上限が縮まない", r.shrunk === r.mid && r.shrunkKept === r.n, `${r.shrunk} ${r.shrunkKept}`);

  /* 頭打ちで6件しか入らない大きさ（1件950万字）で、8日のあいだ毎日8〜22時に一時間おきに取る——一件ずつ足して、
     そのたびに間引く（端末と同じ道）。細かいほうから落としても、その日の一件目は背骨の種として残る：6件で4日前まで
     戻れる（12月16日・端末の6件が約5時間ぶんだった。一時間おきが2日もたずに落ち続け、背骨が育たなかった）。 */
  const grow = await page.evaluate(() => {
    const B = KN.backup, H = 3600000, D = 86400000;
    const real = Date.now, end = real();   // 12:30
    const sizeOf = (h) => (h.size || 0) + 300;
    let list = [];
    try {
      for (let d = 8; d >= 0; d--) {
        for (let h = 8; h <= 22; h++) {
          const at = end - d * D + (h - 12) * H;
          if (at > end) continue;
          Date.now = () => at;
          const all = list.concat([{ at: new Date(at).toISOString(), reason: "自動", size: 9_500_000 }]);
          list = B.prune(all, B.budgetIdb(all), sizeOf);
        }
      }
    } finally { Date.now = real; }
    return { n: list.length, back: Math.round((Date.parse(list[list.length - 1].at) - Date.parse(list[0].at)) / D * 10) / 10,
      days: new Set(list.map((s) => KN.util.dayKey(new Date(s.at)))).size };
  });
  t.check("6件しか入らなくても、日に一つの背骨が育つ（4日前まで戻れる・一時間おきだけで埋まらない）",
    grow.n === 6 && grow.back >= 4 && grow.days === 5, JSON.stringify(grow));

  /* 人が押して変える前の控えは、同じ一時間にあとの控え（離れる前）が取れても間引かない。数の多い受け箱は間引く。 */
  const pin = await page.evaluate(() => {
    const at = (m) => new Date(Date.now() - 120 * 60000 + m * 60000).toISOString();
    const l = [["受け箱の取り込み前", 1], ["取り込む前", 5], ["整理を戻す前", 8], ["離れる前", 20], ["自動", 119]]
      .map(([reason, m]) => ({ at: at(m), reason, size: 10 }));
    return KN.backup.prune(l, 1e9, (h) => h.size).map((s) => s.reason);
  });
  t.check("人が押して変える前は、同じ時間の離れる前に間引かれない（受け箱は間引く）",
    pin.join() === "取り込む前,整理を戻す前,離れる前,自動", pin.join());

  /* 背骨を延ばす（保3）：14日より先は週に一つを3か月、月に一つを1年（週・月は暦。その中のいちばん新しい一つ）。
     400日ぶん毎日一つ（昼）を、上限に余裕のある大きさで間引く。 */
  const sp = await page.evaluate(() => {
    const D = 86400000, now = Date.now();
    const l = [];
    for (let d = 400; d >= 3; d--) l.push({ at: new Date(now - d * D).toISOString(), reason: "自動", size: 1000 });
    const ages = KN.backup.prune(l, 1e9, (h) => h.size).map((s) => (now - Date.parse(s.at)) / D).reverse();   // 新しい順
    const gap = (lo, hi) => { let g = 0; for (let i = 1; i < ages.length; i++) if (ages[i] > lo && ages[i] <= hi) g = Math.max(g, ages[i] - ages[i - 1]); return Math.round(g); };
    const cnt = (lo, hi) => ages.filter((a) => a > lo && a <= hi).length;
    return { far: Math.round(ages[ages.length - 1]), g14: gap(3, 14), gW: gap(14, 91), gM: gap(91, 400), nW: cnt(14, 91), nM: cnt(91, 400) };
  });
  t.check("背骨：14日までは日に一つ", sp.g14 === 1, JSON.stringify(sp));
  t.check("背骨：3か月までは週に一つ（間は7日まで・数は週の数）", sp.gW <= 7 && sp.nW >= 10 && sp.nW <= 13, JSON.stringify(sp));
  t.check("背骨：1年までは月に一つ（間は31日まで）・1年より古いものは持たない", sp.gM <= 31 && sp.nM >= 8 && sp.nM <= 11
    && sp.far >= 335 && sp.far <= 365, JSON.stringify(sp));

  /* 延ばしたぶんは空きのぶんだけ：上限が段（直近2日の一時間おき＋14日）ちょうどなら、14日より先を古いほうから手放し、
     段は一つも欠けない（一時間おきを先に削らない）。三つぶん空ければ、新しいほうの三つが残る。 */
  const pr = await page.evaluate(() => {
    const H = 3600000, D = 86400000, now = Date.now();
    const sizeOf = (h) => h.size;
    const ladder = [];
    for (let d = 13; d >= 3; d--) ladder.push({ at: new Date(now - d * D - H).toISOString(), reason: "自動", size: 100 });
    for (let i = 46; i >= 0; i--) ladder.push({ at: new Date(now - i * H - 60000).toISOString(), reason: "自動", size: 100 });
    const far = [];
    for (let w = 12; w >= 3; w--) far.push({ at: new Date(now - w * 7 * D).toISOString(), reason: "自動", size: 100 });
    const all = far.concat(ladder);
    const tight = KN.backup.prune(all, ladder.length * 100, sizeOf);
    const room = KN.backup.prune(all, ladder.length * 100 + 300, sizeOf);
    return { n: ladder.length, tight: tight.length, tightLadder: ladder.every((s) => tight.includes(s)),
      room: room.filter((s) => far.includes(s)).map((s) => Math.round((now - Date.parse(s.at)) / D)).join() };
  });
  t.check("背骨：上限が段ちょうどなら、延ばしたぶんから手放し、段は欠けない", pr.tight === pr.n && pr.tightLadder, JSON.stringify(pr));
  t.check("背骨：三つぶん空ければ、14日より先の新しい三つが残る", pr.room === "35,28,21", JSON.stringify(pr));

  /* 設定の「◯件まで」も同じ上限で数える（いまの控えの見出しから）。 */
  const u = await page.evaluate(async () => {
    KN.store.setAsks([]);   // 小さな記録で（問いの元も空に）
    await KN.backup.ready();
    await KN.backup.take("自動", { force: true });
    const x = KN.backup.usage();
    return { where: x.where, fits: x.fits };
  });
  t.check("控えは大きな保存場所に", u.where === "idb", u.where);
  t.check("fits は上限から数える（小さな記録で 2,000万字ぶん）", u.fits > 1000, String(u.fits));

  t.check("エラーなし", errors.length === 0, errors.join("\n"));
  await browser.close();
  t.done();
})();
