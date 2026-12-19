/* social の AI 往復の計算（画面なし・外の AI は呼ばない。docs/social/PLAN.md §6・付録B・C）。brief＝渡す文、parse＝貼り戻しを読む（書かない）、apply＝棚へ（undo 可）。日は UTC の暦の 'YYYY-MM-DD'。 */
(function () {
  "use strict";

  const KN = window.KN;
  const pad = (n) => String(n).padStart(2, "0");
  const fk = (s) => KN.util.foldKana(String(s || ""));
  const WEEK = "日月火水木金土";
  const LIMIT = 2000;
  const KEEP = 30;

  /** 実在する日だけ 'YYYY-MM-DD' に（「2026/12/4」も可）。無ければ null。 */
  function realDay(s) {
    const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(String(s || "").normalize("NFKC").trim());
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3], t = new Date(Date.UTC(y, mo - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  /** 2026-12-24（木）。読めなければ元の字。 */
  function dayText(key) {
    const k = realDay(key);
    return k ? `${k}（${WEEK[new Date(Date.parse(k + "T00:00:00Z")).getUTCDay()]}）` : String(key || "");
  }
  const addDays = (key, n) => KN.social.addDays(key, n);

  /* ---------------- ブリーフ ---------------- */

  const PURPOSES = [
    { id: "today", label: "今日の段取り", params: [],
      body: "今日（{日付}）やることを最大3つに絞ってください。\n選んだ理由を一言ずつ添え、残りは「今週中」「来週以降」に振り分けてください。\n子どもの昼寝と食事の時間を避けて、時刻の目安も付けてください。" },
    { id: "weekly", label: "週のふり返り", params: [],
      body: "今週の記録と4週間先までの予定を見て、次の順に整理してください。\n1) お礼がまだのもの 2) 準備開始日が来たもの 3) 夫婦で決めること 4) 見送ってよいもの（理由つき）\n来週のやることは【取り込み】で出してください。" },
    { id: "gift", label: "贈り物を選ぶ", params: ["相手", "行事", "金額", "届く日"],
      body: "{相手}への{行事}の贈り物を3案出してください。\n条件：予算{金額}、{届く日}までに届くこと、過去に贈った物と重ならないこと。\n相手の好み・苦手・家族構成は上のメモのとおりです。のし・表書きも添えてください。\n決めた案は【取り込み】で「贈答（予定）」として出してください。" },
    { id: "thanks", label: "お礼の文面", params: ["相手", "品", "行事", "子どもの様子"],
      body: "{相手}から{品}をいただきました（{行事}）。\nLINE用（3〜4行）と、はがき用（10行程度）を1つずつ作ってください。\n{子どもの様子}を一文入れ、堅すぎない丁寧語にしてください。" },
    { id: "playbook", label: "行事の段取り", params: ["行事", "日付", "場所", "人数", "去年の段取り"],
      body: "{行事}（{日付}・{場所}・{人数}）の段取り表を作ってください。\n「◯日前に何をするか」の形で、持ち主（自分／妻）も入れてください。\n去年の記録は次のとおりです：{去年の段取り}。改善点も一つ提案してください。" },
    { id: "photo", label: "写真から記録", params: [],
      body: "添付の写真（のし紙・送り状・カード）から、贈り主・品・日付・行事を読み取り、\n【取り込み】の「贈答」で出してください。読めない部分は「要確認」にしてください。" },
    { id: "handover", label: "引き継ぎの聞き取り", params: [],
      body: "これから妻に聞き取りをして、私が把握していない贈答と家のならわしを整理します。\n家ごとに質問を5つまで作ってください（例：出産祝いをくれた人と内祝いの状況、甥姪への過去の贈り物）。\n答えを貼るので、【取り込み】で「贈答」「家メモ」にしてください。" },
    { id: "cards", label: "ならわしの見直し", params: ["来年"],
      body: "次の知識カードを{来年}用に見直してください。Webで確かめられたものにだけ根拠のURLを添え、\n制度や日程が変わったもの、この地域で注意が要るものに印を付けてください。不確かなものは「要確認」にしてください。" },
  ];
  const purposeOf = (id) => PURPOSES.find((p) => p.id === id) || PURPOSES[0];

  const FORMAT = [
    "【取り込み】",
    "+やること | 内容=… | 期限=YYYY-MM-DD | 持ち主=自分|妻|二人 | 家=… | 人=…",
    "~やること T-0123 | 期限=YYYY-MM-DD",
    "✓やること T-0098",
    "-やること T-0100",
    "+予定 | 日時=YYYY-MM-DD HH:MM | 内容=…",
    "+贈答 | 向き=もらった|あげた|予定|アイデア | 日付=… | 相手=… | 品=… | 金額=… | 行事=… | 名義=… | 財布=… | お礼=未|済",
    "+人メモ | 人=… | 内容=…",
    "+家メモ | 家=… | 内容=…",
    "+決定 | 内容=… | 理由=… | 見送り=…",
    "+保留 | 内容=… | 再浮上=YYYY-MM-DD",
    "?要確認 | 内容=…",
    "【取り込み終わり】",
  ].join("\n");
  const RULES = ["分からないことは推測せず「要確認」と書く", "日付は YYYY-MM-DD で書く",
    "回答の最後に【取り込み】〜【取り込み終わり】のブロックを付ける（形式は下記）"];

  const hasRole = (p, r) => Array.isArray(p.roles) && p.roles.includes(r);
  const live = (a) => (Array.isArray(a) ? a : []).filter((x) => x && !x.deletedAt);

  /** 呼び方の表。段階 1＝名前そのまま、2＝呼び名（別名の先頭、無ければ名前）、3＝続柄のみ。
      同じ呼び方が二人なら（2）を付ける。table は 呼び方 → { kind, id }（貼り戻しで名前を引くのに使う）。 */
  function namer(level, people, households) {
    const table = new Map(), used = new Map();
    const self = people.find((p) => hasRole(p, "self"));
    const unique = (base) => {
      const n = (used.get(base) || 0) + 1;
      used.set(base, n);
      return n === 1 ? base : `${base}（${n}）`;
    };
    const G = KN.social.graph(people);
    const labels = new Map();
    for (const p of people) {
      let base;
      if (level === 3) {
        base = hasRole(p, "self") ? "自分" : hasRole(p, "spouse") ? "妻" : (self && KN.social.kin(people, self.id, p.id, G)) || "知人";
      } else if (level === 2) {
        /* 呼び名：別名があればその先頭。無ければ実名でなく続柄（字が「名前は出ない」と読めるので。AUDIT B8） */
        base = p.aliases && p.aliases[0] ? p.aliases[0] : hasRole(p, "self") ? "自分" : hasRole(p, "spouse") ? "妻" : (self && KN.social.kin(people, self.id, p.id, G)) || "知人";
      } else base = p.displayName || "名無し";
      const label = unique(base);
      labels.set(p.id, label);
      table.set(label, { kind: "person", id: p.id });
    }
    const hlabels = new Map();
    for (const h of households) {
      let base = h.name || "家";
      if (level === 3) {
        const mem = people.filter((p) => p.householdId === h.id);
        base = mem.some((p) => hasRole(p, "self") || hasRole(p, "spouse")) ? "わが家" : mem.length ? `${labels.get(mem[0].id)}の家` : "家";
      }
      const label = unique(base);
      hlabels.set(h.id, label);
      table.set(label, { kind: "household", id: h.id });
    }
    /* 自由な字から名前を伏せる（段階2・3）。長い名前から。 */
    const pairs = [];
    if (level > 1) {
      for (const p of people) {
        for (const n of [p.displayName, p.kana, ...(p.aliases || [])]) {
          if (n && n.length >= 2 && n !== labels.get(p.id)) pairs.push([n, labels.get(p.id)]);
        }
      }
      for (const h of households) if (h.name && h.name.length >= 2 && level === 3) pairs.push([h.name, hlabels.get(h.id)]);
      pairs.sort((a, b) => b[0].length - a[0].length);
    }
    const scrub = (t) => pairs.reduce((s, [n, l]) => s.split(n).join(l), String(t == null ? "" : t));
    return { label: (id) => labels.get(id) || "", hlabel: (id) => hlabels.get(id) || "", table, scrub };
  }

  const fill = (body, vals) => body.replace(/\{([^}]+)\}/g, (_, k) => (vals[k] != null && String(vals[k]).trim() ? String(vals[k]) : "（未入力）"));

  /** ブリーフを作る。
      purpose：目的の id。ctx：{ today, now?, people, households, gifts, interactions, suggestions, customs, holds, trips, settings, ai }
      （ai は棚の全部＝番号の続きを数える）。o：{ level, considerations, amounts, personIds, householdIds, params, constraints, limit }。
      戻り { text, ids（T-番号→{key,recId,source}）, names（呼び方→{kind,id}）, trimmed（省いた行の数）, purpose }。 */
  function brief(purpose, ctx, o) {
    o = o || {};
    const P = purposeOf(purpose), today = ctx.today, set = ctx.settings || {};
    const level = [1, 2, 3].includes(o.level) ? o.level : [1, 2, 3].includes(set.privacyDefault) ? set.privacyDefault : 2;
    const limit = o.limit > 0 ? o.limit : LIMIT;
    const people = live(ctx.people), houses = live(ctx.households);
    const N = namer(level, people, houses);
    const end = addDays(today, 28);
    const R = KN.socialRules;
    const money = (n) => (o.amounts && typeof n === "number" ? `¥${n.toLocaleString("ja-JP")}` : "");
    const S = N.scrub;

    /* 番号は前のブリーフの続き（棚 ai の ids の最大から。消した分も数える）。 */
    let top = 0;
    for (const r of ctx.ai || []) for (const k of Object.keys(r.ids || {})) top = Math.max(top, +k.slice(2) || 0);
    const ids = {};
    const sugg = R.suggestionsOf(ctx, today).filter((s) => s.startDate <= end);

    const tasks = sugg.map((s) => {
      const id = `T-${String(++top).padStart(4, "0")}`;
      ids[id] = { key: s.key, recId: s.recId || null, source: s.source || "card" };
      const who = s.personId ? N.label(s.personId) : s.householdId ? N.hlabel(s.householdId) : "";
      const own = { self: "自分", spouse: "妻", both: "二人" }[s.owner] || "";
      return { text: `${id} ${S(s.title)}${s.label ? `（${S(s.label)}）` : ""}${s.dueDate ? ` | 期限=${s.dueDate}` : ""}${own ? ` | 持ち主=${own}` : ""}${who ? ` | 相手=${who}` : ""}`,
        key: s.dueDate || s.startDate || "" };
    });
    const plan = [];
    for (const s of sugg) if (s.date && s.date >= today && s.date <= end && !s.giftId) plan.push({ text: `${dayText(s.date)} ${S(s.title)}（行事）`, key: s.date });
    for (const x of live(ctx.interactions)) {
      if (x.date && x.date >= today && x.date <= end) {
        const who = (x.personIds || []).map((id) => N.label(id)).filter(Boolean).join("・");
        plan.push({ text: `${dayText(x.date)}${x.time ? " " + x.time : ""} ${S(x.summary || "会う")}${who ? `（${who}）` : ""}`, key: x.date });
      }
    }
    for (const t of live(ctx.trips)) {
      if (t.start && t.start >= today && t.start <= end) plan.push({ text: `${dayText(t.start)} 帰省 ${S(t.name)}`, key: t.start });
    }
    for (const h of live(ctx.holds)) {
      if (h.resurfaceOn && h.resurfaceOn >= today && h.resurfaceOn <= end) plan.push({ text: `${dayText(h.resurfaceOn)} 保留を見直す：${S(h.text)}`, key: h.resurfaceOn });
    }
    plan.sort((a, b) => a.key.localeCompare(b.key));

    /* 関係する人・家のメモ（選んだ人と家。引き継ぎは全部の家）。 */
    const pickP = new Set(o.personIds || []);
    const pickH = new Set(o.householdIds || (P.id === "handover" ? houses.map((h) => h.id) : []));
    const memo = [];
    const kinFrom = people.find((p) => hasRole(p, "self"));
    for (const p of people) {
      if (!pickP.has(p.id)) continue;
      const bits = [];
      const rel = kinFrom && kinFrom.id !== p.id ? KN.social.kin(people, kinFrom.id, p.id) : "";
      if (level < 3 && rel) bits.push(rel);
      const age = KN.social.ageText(p, today);
      if (age) bits.push(age);
      if ((p.likes || []).length) bits.push(`好み=${S(p.likes.join("・"))}`);
      if ((p.dislikes || []).length) bits.push(`苦手=${S(p.dislikes.join("・"))}`);
      if (o.considerations && (p.considerations || []).length) bits.push(`配慮=${S(p.considerations.join("・"))}`);
      const up = (p.updates || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
      if (up) bits.push(`近況=${S(up.text)}`);
      const gs = live(ctx.gifts).filter((g) => (g.personIds || []).includes(p.id)).sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).slice(0, 3);
      if (gs.length) bits.push("最近の贈答=" + gs.map((g) => `${g.date || "日なし"} ${g.direction === "received" ? "もらった" : g.direction === "given" ? "あげた" : g.direction === "planned" ? "予定" : "アイデア"} ${S(g.item)}${money(g.amount) ? " " + money(g.amount) : ""}`).join("、"));
      const last = live(ctx.interactions).filter((x) => (x.personIds || []).includes(p.id) && x.date && x.date <= today).sort((a, b) => b.date.localeCompare(a.date))[0];
      if (last) bits.push(`前に会った=${last.date}`);
      if ((p.askNext || []).length) bits.push(`次に会ったら=${S(p.askNext.join("・"))}`);
      memo.push({ text: `${N.label(p.id)}：${bits.join("、") || "（記録なし）"}`, key: (up && up.date) || (last && last.date) || "" });
    }
    for (const h of houses) {
      if (!pickH.has(h.id)) continue;
      const bits = [];
      const cs = live(ctx.customs).filter((c) => c.scope === "household" && c.householdId === h.id && c.key && !/^相場／/.test(c.key));
      if (cs.length) bits.push("ならわし=" + cs.map((c) => `${S(c.key)}：${S(c.value)}`).join("、"));
      if (h.hostingNote) bits.push(S(h.hostingNote));
      if (h.memo) bits.push(S(h.memo));
      const mem = people.filter((p) => p.householdId === h.id).map((p) => N.label(p.id));
      if (mem.length) bits.push(`家族=${mem.join("・")}`);
      memo.push({ text: `${N.hlabel(h.id)}：${bits.join("、") || "（記録なし）"}`, key: "" });
    }
    if (P.id === "cards") {
      for (const c of (KN.socialSeed && KN.socialSeed.cards) || []) memo.push({ text: `${c.title}（確認日 ${c.lastVerified || "なし"}）`, key: c.lastVerified || "" });
    }

    const kids = people.filter((p) => hasRole(p, "self") || hasRole(p, "spouse") || hasRole(p, "child"));
    const fam = kids.map((p) => {
      const rel = hasRole(p, "self") ? "自分" : hasRole(p, "spouse") ? "妻" : "子";
      const age = KN.social.ageText(p, today);
      return level === 3 ? `${rel}${age ? `（${age}）` : ""}` : `${N.label(p.id)}（${rel}${age ? "・" + age : ""}）`;
    }).join("、") || "（未登録）";

    const t = ctx.now instanceof Date ? ctx.now : new Date();
    const stamp = `${dayText(today)}${pad(t.getHours())}:${pad(t.getMinutes())}`;
    const quiet = Array.isArray(set.quietHours) && set.quietHours[0] ? `静かな時間 ${set.quietHours[0]}〜${set.quietHours[1]}` : "";
    const cons = [o.constraints, quiet].filter(Boolean).map(S).join("／") || "特になし";
    const vals = { 日付: dayText(today), 来年: `${+today.slice(0, 4) + 1}年`, ...(o.params || {}) };
    if (vals.相手 == null || vals.相手 === "") vals.相手 = [...pickP].map((id) => N.label(id)).filter(Boolean).join("・");
    for (const k of Object.keys(vals)) vals[k] = S(vals[k]);
    const body = fill(P.body, vals);

    const secs = [
      { title: "関係する人・家のメモ", lines: memo, drop: "old" },
      { title: "今日から4週間の予定", lines: plan, drop: "far" },
      { title: "未完了のやること", lines: tasks, drop: "far" },
    ];
    const build = (trimmed) => {
      const out = [`【くらしノート ブリーフ】作成：${stamp}`, `目的：${P.label}`, `家族：${fam}`];
      const bySec = [secs[1], secs[2], secs[0]];
      for (const s of bySec) {
        const lines = s.lines;
        out.push(`${s.title}：${lines.length ? "" : "なし"}`);
        for (const l of lines) out.push(`- ${l.text}`);
      }
      out.push(`制約：${cons}`, "ルール：", ...RULES.map((r) => `- ${r}`), FORMAT, "", body);
      if (trimmed) out.push("", `※長さの上限（${limit}字）のため、古い順に${trimmed}件を省きました。`);
      return out.join("\n");
    };
    /* 上限を超えたら、メモ（古い順）→ 予定（遠い順）→ やること（遠い順）の順に省く。 */
    for (const s of secs) s.lines = s.drop === "old" ? s.lines.slice().sort((a, b) => b.key.localeCompare(a.key)) : s.lines.slice();
    let trimmed = 0, text = build(0);
    const order = [0, 1, 2];
    while (text.length > limit) {
      const i = order.find((j) => secs[j].lines.length > 0);
      if (i == null) break;
      secs[i].lines.pop();
      trimmed++;
      text = build(trimmed);
    }
    const keepIds = {};
    for (const id of Object.keys(ids)) if (text.includes(id + " ")) keepIds[id] = ids[id];
    const names = {};
    for (const [k, v] of N.table) names[k] = v;
    return { text, ids: keepIds, names, trimmed, purpose: P.id, level };
  }

  /** いつもの指示（AI のプロジェクトに一度だけ貼る。毎回のブリーフの代わりに、話したことを【取り込み】で返させる）。
      古くならない字だけ（作成日・T-番号・予定は入れない）。呼び方は o.level（既定 2）の表から、「知人」は出さない。戻り 字。 */
  function standing(ctx, o = {}) {
    const N = namer(+o.level || 2, live(ctx.people), live(ctx.households));
    const who = [], homes = [];
    for (const [label, v] of N.table) if (!/^知人|^家$/.test(label.replace(/（\d+）$/, ""))) (v.kind === "person" ? who : homes).push(label);
    const rules = [
      "返事は短く。最後に【取り込み】〜【取り込み終わり】をコード枠に入れて付ける",
      "1行1件。先頭は記号（+ 追加・? 要確認）と種類、そのあと「 | 」で区切った 項目=値",
      "日付は YYYY-MM-DD、時刻は HH:MM。「昨日」「来週の土曜」は今日の日付から計算する",
      "言っていない項目は書かない。分からないことは推測せず「?要確認」の行にする",
      "金額は数字だけ（円）",
      "買った贈り物をまだ渡していなければ 向き=予定（日付は渡す日）",
      `行事は次から選ぶ（当てはまらなければ書かない）：${KN.social.OCCASIONS.filter((x) => x !== "その他").join("・")}`,
      "人・家は下の呼び方で書く。無い人は言ったまま"];
    return ["【くらしノート いつもの指示】",
      "私が話したこと（買った・もらった・あげた・会った・予定・やること・決めたこと・保留・人や家のメモ）を、くらしノートに貼れる形にしてください。",
      "ルール：", ...rules.map((r) => `- ${r}`),
      "形式：", ...FORMAT.split("\n").filter((l) => !/^[~✓-]/.test(l)),
      "例：「昨日、妹に出産祝いでスタイを3000円で渡した。来月10日に母と食事」",
      "【取り込み】", "+贈答 | 向き=あげた | 日付=（昨日の日付） | 相手=妹 | 品=スタイ | 金額=3000 | 行事=出産", "+予定 | 日時=（来月10日の日付） | 内容=食事 | 人=母", "【取り込み終わり】",
      `呼び方：${who.join("・") || "（まだいない）"}`, ...(homes.length ? [`家：${homes.join("・")}`] : [])].join("\n");
  }

  /* ---------------- 貼り戻しの解析 ---------------- */

  const MARK = { "+": "add", "＋": "add", "~": "change", "～": "change", "〜": "change", "✓": "done", "✔": "done", "-": "drop", "－": "drop", "?": "check", "？": "check" };
  const OWNER = { 自分: "self", 妻: "spouse", 二人: "both", 夫婦: "both", 夫: "self" };
  const DIR = { もらった: "received", あげた: "given", 予定: "planned", アイデア: "idea" };
  const NAME_ON = { 夫婦: "couple", 二人: "couple", 自分: "self", 妻: "spouse", 子: "child", 子ども: "child" };
  const WALLET = { 共通: "shared", 自分: "self", 妻: "spouse" };
  const KINDS = ["やること", "予定", "贈答", "人メモ", "家メモ", "決定", "保留", "要確認"];

  /* 一行の欄に貼られて改行が落ちたら、行の頭（記号＋種類）で切り直す。 */
  const HEAD = new RegExp(`\\s*([+＋~～〜✓✔\\-－?？])(?=(?:${KINDS.join("|")})(?:[\\s|｜]|$))`, "g");
  const relined = (body) => (/\n/.test(body.trim()) ? body : body.replace(HEAD, "\n$1"));
  const between = (text) => {
    const s = String(text || "").indexOf("【取り込み】");
    if (s < 0) return null;
    const from = s + "【取り込み】".length;
    const e = String(text).indexOf("【取り込み終わり】", from);
    return { body: relined(String(text).slice(from, e < 0 ? undefined : e)), open: e < 0 };
  };
  const yenOf = (s) => { const m = /^[¥￥]?\s*([\d,，]+)\s*円?$/.exec(String(s || "").normalize("NFKC").trim()); return m ? +m[1].replace(/[,，]/g, "") : null; };

  /** 続柄で引く表（「kind:呼び方」→ id の並び）。自分・妻・母・わが家…を、呼び方の表の無い貼り戻し（いつもの指示）でも結ぶ。
      同じ続柄が二人なら並びのまま（選ばせる）。「知人」「家」は引かない。 */
  function kinTable(people, households) {
    const t = {};
    for (const [label, v] of namer(3, live(people), live(households)).table) {
      const b = label.replace(/（\d+）$/, "");
      if (/^知人|^家$/.test(b)) continue;
      (t[`${v.kind}:${b}`] = t[`${v.kind}:${b}`] || []).push(v.id);
    }
    return t;
  }

  /** 名前を引く（呼び方の表 → 登録の名前・ふりがな・別名の完全一致 → 続柄）。{ name, kind, status: ok|missing|ambiguous, id, ids }。 */
  function look(name, ctx, want) {
    const raw = String(name || "").trim();
    const bare = raw.replace(/(さん|くん|君|ちゃん|様|さま)$/, "");
    const key = fk(bare) || fk(raw);
    const res = { name: raw, kind: want, status: "missing", id: null, ids: [] };
    const tbl = ctx.names || {}, kin = ctx.kin || {};
    const hit = (k, kind) => { const v = tbl[k]; return v && v.kind === kind ? v : null; };
    const tryKind = (kind) => {
      const t = hit(raw, kind);
      if (t) return [t.id];
      const reg = kind === "person"
        ? live(ctx.people).filter((p) => [p.displayName, p.kana, ...(p.aliases || [])].some((n) => n && (fk(n) === key || fk(n) === fk(raw)))).map((p) => p.id)
        : live(ctx.households).filter((h) => h.name && (fk(h.name) === fk(raw) || fk(h.name) === key)).map((h) => h.id);
      return reg.length ? reg : kin[`${kind}:${raw}`] || kin[`${kind}:${bare}`] || [];
    };
    for (const kind of want === "any" ? ["person", "household"] : [want]) {
      const ids = tryKind(kind);
      if (ids.length) { res.kind = kind; res.ids = ids; res.id = ids.length === 1 ? ids[0] : null; res.status = ids.length === 1 ? "ok" : "ambiguous"; return res; }
    }
    if (want === "any") res.kind = "person";
    return res;
  }

  /** 貼り戻しを読む。何も書かない。
      ctx：{ today, people, households, names（ブリーフの呼び方の表）, ids（T-番号の表）, suggestions（ruleCtx の材料） }。
      戻り { found, open（終わりの印が無い）, items, check, inbox, counts }。 */
  function parse(text, ctx) {
    const blk = between(text);
    if (blk && !ctx.kin) ctx = { ...ctx, kin: kinTable(ctx.people, ctx.households) };
    const out = { found: !!blk, open: !!(blk && blk.open), items: [], check: [], inbox: [], counts: { add: 0, change: 0, done: 0, drop: 0, check: 0, inbox: 0 } };
    if (!blk) return out;
    const today = ctx.today;
    const sugg = KN.socialRules.suggestionsOf(ctx, today, { all: true });
    const byKey = new Map(sugg.map((s) => [s.key, s]));
    let n = 0;
    const inbox = (line, why) => out.inbox.push({ text: line, why });
    const check = (text, why, line) => out.check.push({ text, why, line, on: true });

    for (const rawLine of blk.body.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const mk = MARK[line[0]];
      if (!mk) { inbox(line, "broken"); continue; }
      const segs = line.slice(1).split(/[|｜]/).map((s) => s.trim());
      const head = /^(\S+)(?:\s+(T-\d+))?\s*(.*)$/.exec(segs[0]) || [];
      const kind = head[1] || "", tid = head[2] || "", rest = head[3] || "";
      const kv = {}, extra = [];
      let hasKv = false;
      for (const s of segs.slice(1)) {
        const m = /^([^=＝]+)[=＝](.*)$/.exec(s);
        if (m && m[1].trim()) { hasKv = true; const k = m[1].trim(); if (kv[k] == null) kv[k] = m[2].trim(); }
        else if (s) extra.push(s);
      }
      if (mk === "check") { check(kv.内容 || rest || extra.join(" ") || kind, "AI が要確認とした行", line); continue; }
      if (!KINDS.includes(kind)) { inbox(line, "unknown"); continue; }
      if (kind === "要確認") { check(kv.内容 || rest, "AI が要確認とした行", line); continue; }

      const base = { id: `n${n++}`, line, kind, warn: [], on: true, show: [], choice: {}, refs: [] };
      const bad = (why) => { check(kv.内容 || kv.品 || rest || line, why, line); };
      const need = (k) => kv[k] != null && kv[k] !== "";
      const dayOf = (k) => { if (!need(k)) return { none: true }; const d = realDay(kv[k]); return d ? { date: d } : { bad: true }; };
      const past = (d, label) => { if (d < today) base.warn.push(`${label}が過去です`); };
      const ref = (key, want) => (need(key) ? kv[key].split(/[、,，]/).map((s) => s.trim()).filter(Boolean).map((nm) => look(nm, ctx, want)) : []);

      if (kind === "やること") {
        if (mk === "add") {
          if (!hasKv) { inbox(line, "broken"); continue; }
          if (!need("内容")) { bad("内容がありません"); continue; }
          const due = dayOf("期限");
          if (due.bad) { bad("期限の日付が存在しません"); continue; }
          if (due.date) past(due.date, "期限");
          const owner = need("持ち主") ? OWNER[kv.持ち主] : null;
          if (need("持ち主") && !owner) base.warn.push(`持ち主「${kv.持ち主}」は読めません（自分・妻・二人）`);
          const known = ["内容", "期限", "持ち主", "家", "人"];
          const ex = Object.keys(kv).filter((k) => !known.includes(k)).map((k) => `${k}=${kv[k]}`);
          const house = ref("家", "household"), who = ref("人", "person");
          out.items.push({ ...base, op: "add", fields: { title: kv.内容, dueDate: due.date || null, owner: owner || "both", extra: ex }, refs: [...house.map((r) => ({ ...r, as: "household" })), ...who.map((r) => ({ ...r, as: "person" }))],
            label: `やること：${kv.内容}`, show: [due.date ? `期限 ${dayText(due.date)}` : "", owner ? `持ち主 ${kv.持ち主}` : "", need("家") ? `家 ${kv.家}` : "", need("人") ? `人 ${kv.人}` : ""].filter(Boolean) });
          continue;
        }
        /* ~ ✓ - は番号で指す。 */
        const hit = tid && ctx.ids && ctx.ids[tid];
        if (!tid) { inbox(line, "broken"); continue; }
        const s = hit ? byKey.get(hit.key) || (hit.recId && sugg.find((x) => x.recId === hit.recId)) : null;
        if (!s) { check(`${tid} ${kv.内容 || ""}`.trim(), `${tid} が見つかりませんでした（別のブリーフの番号か、もう無い）`, line); continue; }
        const title = s.title + (s.label ? `（${s.label}）` : "");
        if (mk === "change") {
          const due = dayOf("期限");
          if (due.bad) { bad("期限の日付が存在しません"); continue; }
          const owner = need("持ち主") ? OWNER[kv.持ち主] : null;
          const patch = {};
          if (due.date) patch.dueDate = due.date;
          if (need("内容")) patch.title = kv.内容;
          if (owner) patch.owner = owner;
          if (!Object.keys(patch).length) { bad("変える項目がありません"); continue; }
          if (s.source !== "manual" && s.source !== "ai") { check(`${tid} ${title}`, "決まりの提案（カード）の期限・持ち主は、ここでは変えられません", line); continue; }
          if (patch.dueDate) past(patch.dueDate, "期限");
          out.items.push({ ...base, op: "change", tid, target: { key: s.key, recId: s.recId }, patch, label: `変更：${title}`,
            show: [patch.dueDate ? `期限 ${s.dueDate ? dayText(s.dueDate) : "なし"} → ${dayText(patch.dueDate)}` : "", patch.title ? `内容 → ${patch.title}` : "", patch.owner ? `持ち主 → ${kv.持ち主}` : ""].filter(Boolean) });
          continue;
        }
        out.items.push({ ...base, op: mk, tid, target: { key: s.key, recId: s.recId }, label: `${mk === "done" ? "完了" : "消す"}：${title}`, show: [] });
        continue;
      }
      if (mk !== "add") { inbox(line, "broken"); continue; }
      if (!hasKv) { inbox(line, "broken"); continue; }

      if (kind === "予定") {
        const m = /^(.+?)(?:\s+(\d{1,2}):(\d{2}))?$/.exec((kv.日時 || "").normalize("NFKC").trim());
        const d = m && realDay(m[1]);
        const tm = m && m[2] ? `${pad(+m[2])}:${m[3]}` : "";
        if (!need("日時") || !d || (m[2] && (+m[2] > 23 || +m[3] > 59))) { bad(need("日時") ? "日時が存在しません" : "日時がありません"); continue; }
        if (!need("内容")) { bad("内容がありません"); continue; }
        past(d, "日時");
        out.items.push({ ...base, op: "add", fields: { date: d, time: tm, summary: kv.内容 }, refs: ref("人", "person").map((r) => ({ ...r, as: "person" })),
          label: `予定：${kv.内容}`, show: [`日時 ${dayText(d)}${tm ? " " + tm : ""}`] });
      } else if (kind === "贈答") {
        const dir = DIR[kv.向き];
        if (!need("向き") || !dir) { bad(need("向き") ? `向き「${kv.向き}」は読めません` : "向きがありません"); continue; }
        if (!need("品")) { bad("品がありません"); continue; }
        const d = dayOf("日付");
        if (d.bad) { bad("日付が存在しません"); continue; }
        const amt = need("金額") ? yenOf(kv.金額) : null;
        if (need("金額") && amt == null) base.warn.push(`金額「${kv.金額}」は読めません`);
        const occ = need("行事") ? (KN.social.OCCASIONS.includes(kv.行事) ? kv.行事 : "その他") : "その他";
        const known = ["向き", "日付", "相手", "品", "金額", "行事", "名義", "財布", "お礼", "家"];
        const ex = Object.keys(kv).filter((k) => !known.includes(k)).map((k) => `${k}=${kv[k]}`);
        if (need("行事") && occ === "その他") ex.unshift(`行事=${kv.行事}`);
        const fields = { direction: dir, date: d.date || null, item: kv.品, amount: amt, occasion: occ, nameOn: NAME_ON[kv.名義] || "couple",
          wallet: WALLET[kv.財布] || "shared", thanks: kv.お礼 === "済" ? "done" : "none", memo: ex.join("\n") };
        out.items.push({ ...base, op: "add", fields, refs: [...ref("相手", "any").map((r) => ({ ...r, as: "any" })), ...ref("家", "household").map((r) => ({ ...r, as: "household" }))],
          label: `贈答：${kv.品}`, show: [`${kv.向き}`, d.date ? dayText(d.date) : "", need("相手") ? `相手 ${kv.相手}` : "", need("行事") ? kv.行事 : "", amt != null ? `¥${amt.toLocaleString("ja-JP")}` : ""].filter(Boolean) });
      } else if (kind === "人メモ" || kind === "家メモ") {
        const key = kind === "人メモ" ? "人" : "家";
        if (!need(key)) { bad(`${key}がありません`); continue; }
        if (!need("内容")) { bad("内容がありません"); continue; }
        out.items.push({ ...base, op: "add", fields: { text: kv.内容 }, refs: ref(key, kind === "人メモ" ? "person" : "household").map((r) => ({ ...r, as: kind === "人メモ" ? "person" : "household" })),
          label: `${kind}：${kv.内容}`, show: [`${key} ${kv[key]}`] });
      } else if (kind === "決定") {
        if (!need("内容")) { bad("内容がありません"); continue; }
        out.items.push({ ...base, op: "add", fields: { text: kv.内容, reason: kv.理由 || "", rejected: kv.見送り || "" }, label: `決定：${kv.内容}`, show: [kv.理由 ? `理由 ${kv.理由}` : "", kv.見送り ? `見送り ${kv.見送り}` : ""].filter(Boolean) });
      } else if (kind === "保留") {
        if (!need("内容")) { bad("内容がありません"); continue; }
        const d = dayOf("再浮上");
        if (!d.date) { bad(d.bad ? "再浮上の日付が存在しません" : "再浮上の日がありません"); continue; }
        past(d.date, "再浮上");
        out.items.push({ ...base, op: "add", fields: { text: kv.内容, resurfaceOn: d.date }, label: `保留：${kv.内容}`, show: [`再浮上 ${dayText(d.date)}`] });
      }
    }
    for (const it of out.items) {
      /* 名前が見つからない／複数あるものは、既定で受信箱へ（選ばせる）。 */
      for (const r of it.refs) if (r.status !== "ok") it.choice[r.name] = "inbox";
      out.counts[it.op]++;
    }
    out.counts.check = out.check.length;
    out.counts.inbox = out.inbox.length;
    return out;
  }

  /* ---------------- 反映と元に戻す ---------------- */

  const backOf = (before, patch) => { const b = {}; for (const k of Object.keys(patch)) b[k] = Object.prototype.hasOwnProperty.call(before, k) ? before[k] : null; return b; };

  /** 反映する。parsed.items のうち on の行、on の要確認（受信箱へ）、受信箱の行を棚に書く。
      ctx：parse と同じ（ruleCtx の材料）。L：KN.store.social。ex：この往復の棚 ai の id（occurrenceKey の頭）。
      戻り { diff: { adds, edits, removes }, counts }。undo(diff) で戻る。 */
  function apply(parsed, ctx, L, ex) {
    const today = ctx.today;
    const adds = [], edits = [], removes = [];
    const R = KN.socialRules;
    const sugg = new Map(R.suggestionsOf(ctx, today, { all: true }).map((s) => [s.key, s]));
    const made = new Map();
    const counts = { add: 0, change: 0, done: 0, drop: 0, check: 0, inbox: 0 };
    const put = (shelf, rec) => { const r = L.add(shelf, rec); adds.push({ shelf, id: r.id }); return r; };
    const edit = (shelf, id, patch) => { const was = L.get(shelf, id) || {}; L.update(shelf, id, patch); edits.push({ shelf, id, back: backOf(was, patch) }); };
    const toInbox = (text, tag) => { put("inbox", { text: tag ? `${tag}：${text}` : text }); counts.inbox++; };

    /* 名前 → id（作る選びなら作る。同じ名前は一度だけ）。受信箱へなら null。 */
    const resolve = (it, r) => {
      if (r.status === "ok") return r.id;
      const c = it.choice[r.name] || "inbox";
      if (c === "inbox") return null;
      if (c !== "create") return c;
      const kind = r.kind === "household" || r.as === "household" ? "household" : "person";
      const k = kind + "|" + r.name;
      if (!made.has(k)) made.set(k, kind === "household" ? put("households", { name: r.name }).id : put("people", { displayName: r.name.replace(/(さん|くん|君|ちゃん|様|さま)$/, "") || r.name }).id);
      return made.get(k);
    };

    for (const it of parsed.items) {
      if (!it.on) continue;
      const ids = it.refs.map((r) => ({ r, id: resolve(it, r) }));
      if (ids.some((x) => x.id == null)) { toInbox(it.line, ""); continue; }
      const kindIds = (as) => ids.filter((x) => x.r.as === as || (as === "person" && x.r.as === "any" && x.r.kind === "person")).map((x) => x.id);
      const houseIds = (as) => ids.filter((x) => x.r.as === as || (as === "household" && x.r.as === "any" && x.r.kind === "household")).map((x) => x.id);
      const f = it.fields || {};
      if (it.kind === "やること" && it.op === "add") {
        const due = f.dueDate;
        put("suggestions", { title: f.title, why: ["AIの提案", ...(f.extra || [])].join("・"), owner: f.owner, startDate: due && due < today ? due : today, dueDate: due || null,
          status: "open", source: "ai", targetPersonId: kindIds("person")[0] || null, targetHouseholdId: houseIds("household")[0] || null,
          occurrenceKey: `ai|${ex || "x"}|${it.id}` });
        counts.add++;
      } else if (it.kind === "やること") {
        const s = sugg.get(it.target.key);
        if (it.op === "change") {
          if (!it.target.recId) continue;
          const p = { ...it.patch };
          if (p.dueDate && s && p.dueDate < s.startDate) p.startDate = p.dueDate;
          edit("suggestions", it.target.recId, p);
          counts.change++;
        } else if (it.op === "done" || it.op === "drop") {
          if (!s) continue;
          if (s.source === "manual" || s.source === "ai") {
            if (it.op === "done") edit("suggestions", s.recId, { status: "done", snoozeUntil: null });
            else { L.remove("suggestions", s.recId); removes.push({ shelf: "suggestions", id: s.recId }); }
          } else {
            const r = R.reaction(s, it.op === "done" ? "done" : "skip", today);
            if (!r) continue;
            if (r.gift) edit("gifts", r.gift.id, r.gift.patch);
            else if (r.id) edit("suggestions", r.id, r.rec);
            else put("suggestions", r.rec);
          }
          counts[it.op]++;
        }
      } else if (it.kind === "予定") {
        put("interactions", { date: f.date, time: f.time || "", summary: f.summary, personIds: kindIds("person") });
        counts.add++;
      } else if (it.kind === "贈答") {
        const rec = { ...f, personIds: kindIds("person"), householdId: houseIds("household")[0] || null };
        if (!rec.householdId) {
          const hs = new Set(rec.personIds.map((id) => (live(ctx.people).find((p) => p.id === id) || {}).householdId).filter(Boolean));
          const hh = houseIds("household");
          rec.householdId = hh[0] || (hs.size === 1 ? [...hs][0] : null);
        }
        if (rec.direction === "received") {
          const fo = KN.social.followOf(rec, { people: live(ctx.people) });
          Object.assign(rec, { thanks: rec.thanks === "done" ? "done" : "none", thanksDue: fo.thanksDue, returnPolicy: fo.returnPolicy, returnDue: fo.returnDue });
        }
        put("gifts", rec);
        counts.add++;
      } else if (it.kind === "人メモ") {
        const id = kindIds("person")[0], p = L.get("people", id);
        if (!p) { toInbox(it.line, ""); continue; }
        edit("people", id, { updates: [...(p.updates || []), { date: today, text: f.text }] });
        counts.add++;
      } else if (it.kind === "家メモ") {
        const id = houseIds("household")[0], h = L.get("households", id);
        if (!h) { toInbox(it.line, ""); continue; }
        edit("households", id, { memo: [h.memo, f.text].filter(Boolean).join("\n") });
        counts.add++;
      } else if (it.kind === "決定") {
        put("decisions", { date: today, text: f.text, reason: f.reason, rejected: f.rejected });
        counts.add++;
      } else if (it.kind === "保留") {
        put("holds", { text: f.text, resurfaceOn: f.resurfaceOn });
        counts.add++;
      }
    }
    for (const c of parsed.check) if (c.on) { toInbox(c.text, "要確認"); counts.check++; counts.inbox--; }
    for (const x of parsed.inbox) { toInbox(x.text, x.why === "unknown" ? "メモ" : ""); }
    return { diff: { adds, edits, removes }, counts };
  }

  /** 反映を取り消す（足したものに消した印、直したものを前の値へ、消したものを戻す）。 */
  function undo(diff, L) {
    if (!diff) return;
    for (const a of diff.adds || []) L.remove(a.shelf, a.id);
    for (const e of (diff.edits || []).slice().reverse()) L.update(e.shelf, e.id, e.back);
    for (const r of diff.removes || []) L.restore(r.shelf, r.id);
  }

  /* ---------------- 履歴（棚 ai） ---------------- */

  const history = (L) => L.list("ai").sort((a, b) => (b.createdAt < a.createdAt ? -1 : b.createdAt > a.createdAt ? 1 : 0));
  /** 新しい往復を残す。古い往復は全文を空にして消す（KEEP 件まで）。 */
  function remember(L, b) {
    const r = L.add("ai", { purpose: b.purpose, brief: b.text, ids: b.ids, names: b.names, level: b.level });
    for (const old of history(L).slice(KEEP)) L.update("ai", old.id, { brief: "", response: "" }), L.remove("ai", old.id);
    return r;
  }
  /** 最近のブリーフの T-番号の表と呼び方の表（新しいほうが勝つ）。 */
  function tablesOf(L) {
    const ids = {}, names = {};
    for (const r of history(L).reverse()) { Object.assign(ids, r.ids || {}); Object.assign(names, r.names || {}); }
    return { ids, names };
  }

  KN.socialAi = { PURPOSES, purposeOf, FORMAT, LIMIT, KEEP, realDay, dayText, namer, brief, standing, kinTable, parse, apply, undo, history, remember, tablesOf };
})();
