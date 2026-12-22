/* social のホーム・暦・daily の計算（画面なし・記録に書かない・写さず毎回引く）。日は UTC の暦の 'YYYY-MM-DD'。 */
(function () {
  "use strict";

  const KN = window.KN;
  const V = () => KN.social;
  const KEEP = "interval.keep-in-touch";
  /* 反応で外れたもの（暦・見通しには出さない）。済は出す（行事の日そのものは来る）。 */
  const OFF = ["skipThisYear", "fromNextYear", "never"];

  /* 季節・手続き：暦や制度から来るだけで、だれとの約束でもないもの。これから では畳んだ一段に、daily には出さない。 */
  const QUIET = new Set(("setsubun hinamatsuri tango higan-haru higan-aki nendomatsu shinnendo shochu zansho kisei-bon kisei-nenmatsu hoikusho tanaoroshi "
    + "hatachi-nenkin parent-65 parent-70 parent-75 daredemo kodomo-nisa randoseru shugakuji").split(" "));
  /* 期限までにする用事（ほかは「その日が来る」もの：誕生日・クリスマス・法事）。始まったら やること、まだなら 予定 に。 */
  const TASK = new Set(("kanchu nyugaku-iwai ochugen mochu oseibo nengajo furusato vaccine-1y kenshin-18m kenshin-3y kenshin-5y juken hakama "
    + "gift-received birth marriage death hospital moving enrollment stay pregnancy-bunben pregnancy-rsv pregnancy-leave keep-in-touch").split(" "));
  const tail = (s) => String(s.cardId || "").split(".").pop();
  const quiet = (s) => QUIET.has(tail(s)) && !s.booked;
  const isTask = (s) => !!s.giftId || s.source === "manual" || s.source === "ai" || TASK.has(tail(s));

  /** いまに出す提案：贈答のあと（お礼・お返し）と「そういえば」は、それぞれの段へ回す。 */
  const nowOf = (list) => list.filter((s) => !s.giftId && s.cardId !== KEEP && !quiet(s));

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

  /** 束（AUDIT A3。記録に書かない）：同じ日・同じ種類の印のうち、同じ人の二件以上は一つ（by "person"。誕生日・古希・知らせ）、
      子ども・家ごとのカード（こどもNISA・ひな祭り）は人をまたいで一つ（by "card"）。贈答のあとは束ねない。
      xs は { date, kind, s, done } の並び。返すのは { date, kind, s（頭の一件）, done（全部済）, items, by } で、並びは最初の一件の位置。
      束の中は誕生日を頭、知らせ（「（情報）」）を後ろへ（どの入口でも同じ字に）。 */
  const FAMILY = ["child", "household"];
  const info = (s) => /（情報）$/.test(String(s.title || ""));
  function bundle(xs) {
    const to = (s) => (KN.socialSeed.cards.find((c) => c.id === s.cardId) || {}).appliesTo;
    const pk = (x) => `${x.kind}|${x.date}|${x.s.personId}`, n = new Map();
    for (const x of xs) if (x.s.personId && !x.s.giftId) n.set(pk(x), (n.get(pk(x)) || 0) + 1);
    const out = [], by = new Map();
    for (const x of xs) {
      const s = x.s, k = s.giftId ? "" : s.personId && n.get(pk(x)) > 1 ? `p|${pk(x)}` : FAMILY.includes(to(s)) ? `c|${x.kind}|${x.date}|${s.cardId}` : "";
      if (k && by.has(k)) { by.get(k).items.push(x); continue; }
      const b = { ...x, items: [x], by: k[0] === "p" ? "person" : k ? "card" : "" };
      if (k) by.set(k, b);
      out.push(b);
    }
    for (const b of out) {
      b.items.sort((a, c) => info(a.s) - info(c.s) || (c.s.cardId === "age.birthday") - (a.s.cardId === "age.birthday") || String(a.s.title).localeCompare(String(c.s.title), "ja"));
      b.s = b.items[0].s;
      b.done = b.items.every((x) => x.done);
      if (b.items.length < 2) b.by = "";
    }
    return out;
  }

  KN.socialView = { quiet, isTask, nowOf, waitingOf, marks, peopleToday, nextMeet, monthMarks, bundle, KEEP };
})();
