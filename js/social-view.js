/* =========================================================
   くらしノート — social のホーム・暦・daily 連携の計算（画面なし・記録に書かない。docs/social/PLAN.md §2.2・§2.5・§2.11）
   提案（js/social-rules.js）と人・やりとりから、並べ替えて見せるだけ。写さず毎回引く。
   日はみな 'YYYY-MM-DD'（UTC の暦で数える。js/social.js と同じ）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const V = () => KN.social;
  const add = (key, n) => V().addDays(key, n);
  const pad = (n) => String(n).padStart(2, "0");
  const parts = (key) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || "")); return m ? { y: +m[1], m: +m[2], d: +m[3] } : null; };
  const days = (a, b) => { const x = parts(a), y = parts(b); return Math.round((Date.UTC(y.y, y.m - 1, y.d) - Date.UTC(x.y, x.m - 1, x.d)) / 864e5); };
  /* 月曜はじまりの週の頭（daily の週と同じ）。 */
  const weekFrom = (key) => { const p = parts(key), w = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay(); return add(key, -((w + 6) % 7)); };

  const KEEP = "interval.keep-in-touch";
  /* 反応で外れたもの（暦・見通しには出さない）。済は出す（行事の日そのものは来る）。 */
  const OFF = ["skipThisYear", "fromNextYear", "never"];

  /** いまに出す提案：贈答のあと（お礼・お返し）と「そういえば」は、それぞれの段へ回す。 */
  const nowOf = (list) => list.filter((s) => !s.giftId && s.cardId !== KEEP);

  /** お礼・お返し待ち：贈答のあとの提案（閉じていないもの）。並びはエンジンのまま（過ぎたお礼→期限の近い順）。 */
  const waitingOf = (list) => list.filter((s) => s.giftId && !s.hidden);

  /** 暦に出す印：行事の日（kind due）と準備開始日（kind prep）。閉じた提案は出さない（済・あとでは出す）。
      range は 'YYYY-MM-DD' の [from, to]（両端を含む）。 */
  function marks(all, from, to) {
    const out = [];
    for (const s of all) {
      if (OFF.includes(s.status) || s.giftId || s.cardId === KEEP) continue;
      const done = s.status === "done";
      if (s.date && s.date >= from && s.date <= to) out.push({ date: s.date, kind: "due", s, done });
      if (s.startDate && s.startDate < s.date && s.startDate >= from && s.startDate <= to) out.push({ date: s.startDate, kind: "prep", s, done });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date) || (a.kind === b.kind ? 0 : a.kind === "due" ? -1 : 1)
      || String(a.s.title).localeCompare(String(b.s.title), "ja") || String(a.s.key).localeCompare(String(b.s.key)));
  }

  /** 4週間の見通し：今日から 28 日を週ごとに（週は月曜はじまり）。{ from, to, items } の並び。items のある週だけ。 */
  function outlook(all, today, weeks) {
    const n = weeks || 4, end = add(today, n * 7 - 1);
    const list = marks(all, today, end), byWeek = new Map();
    for (const m of list) {
      const w = weekFrom(m.date);
      if (!byWeek.has(w)) byWeek.set(w, []);
      byWeek.get(w).push(m);
    }
    return [...byWeek.keys()].sort().map((from) => ({ from, to: add(from, 6), items: byWeek.get(from) }));
  }

  /** 今日の人：誕生日・命日（死亡日の月日）・結婚記念日・年忌の日にあたる人と、「そういえば」の人。
      人は { person, kind: 'birthday'|'death'|'keep'|'anniv', text }。亡くなった人の誕生日は出さない。 */
  function peopleToday(people, all, today) {
    const md = today.slice(5), out = [];
    const live = (people || []).filter((p) => p && !p.deletedAt && !(p.roles || []).includes("self"));
    for (const p of live) {
      const name = p.displayName || "";
      if (!p.deathDate && V().monthDay(p) === md) {
        const age = p.birthDate ? V().ageOn(p.birthDate, today) : null;
        out.push({ person: p, kind: "birthday", text: `${name}の誕生日${age != null ? `（${age}歳）` : ""}` });
      }
      if (p.deathDate && String(p.deathDate).slice(5) === md && p.deathDate.slice(0, 4) < today.slice(0, 4)) {
        out.push({ person: p, kind: "death", text: `${name}の命日（${+today.slice(0, 4) - +p.deathDate.slice(0, 4)}年）` });
      }
    }
    for (const s of all) {
      if (OFF.includes(s.status)) continue;
      if (s.cardId === "anniv.wedding" && s.date === today) out.push({ person: null, kind: "anniv", text: s.title, s });
      if (s.cardId === KEEP && !s.hidden && s.startDate <= today) out.push({ person: live.find((p) => p.id === s.personId) || null, kind: "keep", text: `${s.name}にそういえば`, s });
    }
    return out;
  }

  /** 次に会う人：これから（今日以後）のやりとりに出てくる人の「次に会ったら」。日の近い順。 */
  function nextMeet(people, interactions, today) {
    const byId = new Map((people || []).filter((p) => p && !p.deletedAt).map((p) => [p.id, p]));
    const out = [], seen = new Set();
    for (const i of (interactions || []).filter((x) => x && !x.deletedAt && x.date >= today).sort((a, b) => a.date.localeCompare(b.date))) {
      for (const id of i.personIds || []) {
        const p = byId.get(id);
        if (!p || seen.has(id)) continue;
        const asks = (p.askNext || []).filter(Boolean);
        if (!asks.length) continue;
        seen.add(id);
        out.push({ person: p, date: i.date, asks });
      }
    }
    return out;
  }

  /** 月のしるし：その月の日ごとに [{ kind, title, name, done, s }]（暦の月ビュー・daily の月の重ね表示）。
      all は、その月の頭を「今日」にして引いた提案（js/social-rules.js の suggestionsOf(ctx, 月の頭, { all: true })）。 */
  function monthMarks(all, ym) {
    const m = new Map();
    for (const x of marks(all, `${ym}-01`, `${ym}-31`)) {
      if (x.date.slice(0, 7) !== ym) continue;
      if (!m.has(x.date)) m.set(x.date, []);
      m.get(x.date).push({ kind: x.kind, title: x.s.title, name: x.s.name || "", done: x.done, s: x.s });
    }
    return m;
  }

  KN.socialView = { nowOf, waitingOf, marks, outlook, peopleToday, nextMeet, monthMarks, weekFrom, KEEP };
})();
