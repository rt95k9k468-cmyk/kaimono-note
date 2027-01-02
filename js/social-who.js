/* social の人の並びと顔のタイル：まとまり（わが家 → 家ごと → グループ → 友人）と、顔の下に名を置くタイル。
   人物の面・家族の段と、紙で選ぶ欄（人 pick・家 place・きっかけ plates）が、同じ順と形で使う。順は KN.social.lineup（見せ方だけで、記録に書かない）。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon } = KN.util;
  const L = () => KN.store.social;
  const V = () => KN.social;
  const F = () => KN.socialFace;
  const S = () => KN.screens.social;
  const has = (p, r) => Array.isArray(p.roles) && p.roles.includes(r);

  /* いまの並び（棚が変わるまで一度だけ計算する）。 */
  let line = null;
  function now() {
    const v = KN.store.version(), t = KN.util.todayKey();
    if (!line || line.v !== v || line.t !== t) { const P = L().list("people"), H = L().list("households"), G = V().graph(P); line = { v, t, P, H, G, fo: { people: P, houses: H }, ...V().lineup(P, H, t, G) }; }
    return line;
  }
  /** 人を並べる比べ方：わが家 → 近い家から、家の中は親から子へ → つながりの無い人は名前の順。 */
  const byFamily = (a, b) => { const at = now().at, n = (p) => (at.has(p.id) ? at.get(p.id) : 1e6); return n(a) - n(b); };

  /** 誕生日に贈り合う相手か：わが家・親きょうだい・祖父母・孫・甥姪（義理も）と、誕生日に贈った・もらった（三年のうち）か、ほしい物を控えた人。
      ほかの人の誕生日は当日だけ知らせ、準備の見本を付けず、予定では低い一行に（人が増えても、用のある日が埋もれない）。 */
  const CLOSE = /^(?:(?:spouse\.)?(?:parent|sibling|parent\.parent|sibling\.child)|child|child\.(?:child|spouse))$/, FAR_NAME = /[叔伯]|いとこ/, KINS = ["father", "mother", "parent", "grandparent", "sibling", "nephewNiece"];   // KINS … 前の版の役
  function dear(id) {
    const X = now(), me = X.G.self;
    if (!X.dear) {
      const from = KN.util.shiftDay(X.t, -1100);
      X.dear = new Set(X.P.filter((p) => mineOf(p) || KINS.some((r) => has(p, r)) || (p.wishes || []).some((w) => w && !w.done) || (V().kinNamed(p) && !FAR_NAME.test(p.displayName)) || (me && CLOSE.test(V().relKey(X.P, me.id, p.id, X.G)))).map((p) => p.id));
      for (const g of L().list("gifts")) if (g.occasion === "誕生日" && String(g.date || "9") >= from) (g.personIds || []).forEach((i) => X.dear.add(i));
    }
    return X.dear.has(id);
  }

  /** 人のまとまり [{ id, title, kind: mine｜house｜kin｜pals（友人の家）｜group｜circle（子の園や学校の人）｜tie｜none, people, house }]。一人は一度だけ。家は人が居なくても出す。亡くなった人は keep（Set）に居る人だけ。 */
  function sections(keep) {
    const X = now(), me = X.G.self, seen = new Set(), out = [];
    const take = (list) => { list = list.filter((p) => !seen.has(p.id) && (!p.deathDate || (keep && keep.has(p.id)))).sort(byFamily); list.forEach((p) => seen.add(p.id)); return list; };
    const put = (id, title, kind, people, house) => { if (people.length || house) out.push({ id, title, kind, people, house }); };
    const ours = (h) => h.people.some((p) => has(p, "self") || has(p, "spouse")), mine = X.homes.find((h) => me && h.house.id === me.householdId);
    put("mine", "わが家", "mine", take(X.P.filter((p) => ["self", "spouse", "child"].some((r) => has(p, r)) || (mine && p.householdId === mine.house.id))), mine && mine.house);
    const homes = X.homes.filter((h) => !ours(h)), pals = homes.filter((h) => h.house.tie === "friend"), lay = (hs, kind) => hs.forEach((h) => put(h.house.id, h.house.name, kind, take(h.people), h.house));
    lay(homes.filter((h) => !pals.includes(h)), "house");
    put("kin", "その他の親戚", "kin", take(X.P.filter((p) => p.tie === "kin" || V().kinNamed(p) || (me && V().kin(X.P, me.id, p.id, X.G)))));
    lay(pals, "pals");
    const n = new Map();
    for (const p of X.P) for (const g of Array.isArray(p.groups) ? p.groups : []) n.set(g, (n.get(g) || 0) + 1);
    for (const [g] of [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja"))) put(`g:${g}`, g, "group", take(X.P.filter((p) => (p.groups || []).includes(g))));
    for (const k of X.P.filter((p) => has(p, "child") && !p.deathDate).sort(byFamily)) put(`c:${k.id}`, `${String(k.displayName).split(/\s+/).pop()}の友だち・先生`, "circle", take(X.P.filter((p) => (Array.isArray(p.circles) ? p.circles : []).some((c) => c && c.childId === k.id))));
    put("tie", n.size || pals.length || out.some((x) => x.kind === "circle") ? "その他" : "友人・知人", "tie", take(X.P.filter((p) => p.tie !== "none")));
    put("none", "未分類", "none", take(X.P));
    return out;
  }

  /** タイルの名：みな同じ名字なら名だけ（家の名が上にある所で）。続柄で出すとき（maskNames）は、差し替えに名の全部が要る。 */
  function shorten(ps) {
    const s = ps.map(V().surname), same = ps.length && s[0] && s.every((x) => x === s[0]) && L().settings().maskNames !== true;
    return (p) => (same ? p.displayName.slice(s[0].length).trim() : p.displayName);
  }
  /** 名の折り目：「の」の後ろと、さん・ちゃん・先生の前（「おばあち／ゃん」と割れない）。 */
  const words = (s) => html`${String(s).replace(/の(?=.)/g, "の\n").replace(/(..)(ちゃん|さん|くん|先生|ママ|パパ)$/, "$1\n$2").split("\n").map((x, i) => html`${i ? html`<wbr>` : ""}${x}`)}`;
  /** 顔のタイル一つ。on を渡せば選べる札（押すと ✓）。名の終わりの括弧（「◯◯さん（◯◯ちゃんの母）」）は、名の下に小さく。 */
  function tile({ id, lead, name, sub, on, go }) {
    const [, n, more] = /^(.+?)[（(]([^（(）)]+)[）)]$/.exec(name) || [0, name, ""], say = [more, sub].filter(Boolean).join("・");
    const li = node(html`<li><button type="button" data-id="${id}"><span>${words(n)}</span>${say ? html`<small>${words(say)}</small>` : ""}${on == null ? "" : html`<i class="sc-tick">${icon("check")}</i>`}</button></li>`), b = li.firstChild;
    b.prepend(lead);
    if (on != null) b.setAttribute("aria-pressed", String(on));
    b.addEventListener("click", () => go(b));
    return li;
  }
  const gridOf = (kids, cls) => { const ul = node(html`<ul class="sc-faces ${cls || ""}"></ul>`); ul.append(...kids); return ul; };
  /** 顔のタイルの格子。list は [人, 添え字]。label は名の出し方、go は押した先。 */
  const grid = (list, { fo, label = (p) => p.displayName, go, cls }) => gridOf(list.map(([p, sub]) => tile({ id: p.id, lead: F().face(p, cls ? 40 : 56, fo), name: label(p), sub, go: () => go(p) })), cls);

  /* ---- 人を選ぶ欄（どの紙でも同じ）：畳んだ姿は最近の相手と選んだ人（二段）、「すべて見る」で家ごとの一枚。 ---- */

  const NEAR = 8;
  const relOf = (p) => { const X = now(), me = X.G.self; X.rel = X.rel || new Map(); if (me && !X.rel.has(p.id)) X.rel.set(p.id, p.id === me.id ? "自分" : V().kin(X.P, me.id, p.id, X.G)); return X.rel.get(p.id) || ""; };
  /** よくやり取りする相手の id（多い順に NEAR まで）：会った・贈った・もらったを、新しいほど重く数える（三か月で半分）。いちばん新しい二人は必ず入れる。
      新しい順だけだと、正月にまとめて書いたお年玉の相手で八つとも埋まり、親が出てこない。of … 重く数える棚（無ければどちらも同じ）。家ぐるみの物は家の id。 */
  function often(ok, of) {
    const X = now(), t = Date.parse(X.t), n = new Map(), put = (i, w) => { if (i && ok(i)) n.set(i, (n.get(i) || 0) + w); }, whom = (x) => ((x.personIds || []).length ? x.personIds : [x.householdId]), got = [];
    for (const k of ["interactions", "gifts"]) for (const x of L().list(k)) if (x.date) {
      const w = .5 ** (Math.abs(t - Date.parse(x.date)) / 864e5 / 90) * (of && of !== k ? .4 : 1) * (x.occasion === "お年玉" ? .2 : 1);
      whom(x).forEach((i) => put(i, w));
      if ((!of || of === k) && x.date <= X.t && x.occasion !== "お年玉") got.push(x);
    }
    const fresh = [...new Set(got.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12).flatMap(whom).filter((i) => i && ok(i)))].slice(0, 2), top = [...n].sort((a, b) => b[1] - a[1]).map(([i]) => i);
    return [...new Set([...top.slice(0, NEAR - fresh.filter((i) => !top.slice(0, NEAR).includes(i)).length), ...fresh])];
  }
  const doBtn = (cls, label, ico, go) => { const b = node(html`<button type="button" class="sc-do ${cls}">${ico === "plus" ? icon(ico) : ""}${label}${ico === "plus" ? "" : icon(ico)}</button>`); b.addEventListener("click", go); return b; };
  const doRow = (...kids) => { const w = node(html`<div class="sc-dos"></div>`); w.append(...kids.filter(Boolean)); return w; };

  /** o … ids（何人でも。Set）か get/set（一人だけ）／home {get,set}（家ぐるみも選べる。人とは一緒に選ばない）／self 自分と家族から（だれのこと）／near はじめに出す id／of 最近の相手を引く棚／
      homes 家を何軒でも（Set。人とも一緒に選べる。home の代わり）／only 出してよい id（Set）／done 一枚を閉じたとき／add 足した人の受け手（渡せば「人を追加」が付く。skip＝その候補に出さない id）／title 開いた一枚の題／onChange。返すのは塗り直す手。 */
  function pick(host, o) {
    const keep = new Set(o.ids || [o.get()].filter(Boolean)), some = () => (o.ids ? o.ids.size > 0 : !!o.get());
    const many = o.homes, hs = !!(o.home || many), lets = (id) => !o.only || o.only.has(id);
    const on = (id) => (o.ids ? o.ids.has(id) : o.get() === id), homeOn = (id) => (many ? many.has(id) : !!o.home && o.home.get() === id && !some());
    const flip = (id) => { const was = on(id); if (o.home && !was && !some()) o.home.set(null); if (!o.ids) o.set(was ? null : id); else if (was) o.ids.delete(id); else o.ids.add(id); };
    const flipHome = (id) => { if (many) { if (!many.delete(id)) many.add(id); return; } const was = homeOn(id); if (o.ids) o.ids.clear(); else o.set(null); o.home.set(was ? null : id); };
    const secs = () => sections(keep).map((s) => ({ ...s, people: s.people.filter((p) => lets(p.id)) })).filter((s) => s.people.length || (hs && s.house && lets(s.house.id)));
    const homes = () => (hs ? secs().filter((s) => s.house && lets(s.house.id)).map((s) => s.house) : []);
    const person = (p, label, go) => tile({ id: p.id, lead: F().face(p, 56, now().fo), name: label(p), sub: relOf(p), on: on(p.id), go: () => { flip(p.id); go(); } });
    const house = (h, name, lead, go) => tile({ id: h.id, lead: lead || F().face(h, 56, now().fo), name, on: homeOn(h.id), go: () => { flipHome(h.id); go(); } });
    const sync = (root) => root.querySelectorAll("[data-id][aria-pressed]").forEach((b) => b.setAttribute("aria-pressed", String(on(b.dataset.id) || homeOn(b.dataset.id) || (!!b._all && b._all.every((p) => on(p.id))))));
    const tell = () => { KN.motion.fire("select"); if (o.onChange) o.onChange(); };
    const added = async (kind, then) => { const it = await KN.socialSame.addSheet(kind, { what: kind === "people" ? "人物" : "家", skip: o.skip }); if (!it) return; KN.motion.fire("save"); then(it); if (o.onChange) o.onChange(); };
    const addPerson = (after) => o.add && doBtn("js-new", "人を追加", "plus", () => added("people", (it) => { if (typeof o.add === "function") o.add(it); if (!on(it.id)) flip(it.id); after(); }));

    /** 家ごとの一枚。何人でも選べる紙は「決定」で閉じ、一人だけの紙は押せば閉じる。 */
    function all() {
      const body = node(html`<div class="sc-all"><div class="search-bar">${icon("search")}<input class="search-input js-q" placeholder="検索" aria-label="検索" autocomplete="off" spellcheck="false" enterkeyhint="search"></div><div class="sc-hhs"></div></div>`), inp = body.querySelector("input"), list = body.lastElementChild;
      const foot = o.ids ? node(html`<div class="btn-row"><button type="button" class="btn btn-primary js-ok grow">決定</button></div>`) : null;
      let h = null;
      const go = () => { tell(); if (o.ids) sync(body); else h.close(); };
      /* 左の列の名そのものが、家ぐるみの口（下に「みんな」）。選べない組は、ただの名。 */
      const headOf = (s) => {
        const whole = hs && s.house && lets(s.house.id), all = !hs && o.ids && s.people.length > 1;
        if (s.part || !(whole || all)) return node(html`<h3 class="sc-hh-h"><b>${words(s.title)}</b></h3>`);
        const sure = () => s.people.every((p) => on(p.id)), b = node(html`<button type="button" class="sc-hh-h" data-id="${whole ? s.house.id : `all:${s.id}`}" aria-pressed="${String(whole ? homeOn(s.house.id) : sure())}"><b>${words(s.title)}</b><small>${icon("check")}${!whole || (s.people.length && !many) ? "みんな" : many ? "家から" : "この家"}</small></button>`);
        if (all) b._all = s.people;
        b.addEventListener("click", () => { if (whole) flipHome(s.house.id); else { const was = sure(); s.people.forEach((p) => { if (on(p.id) === was) flip(p.id); }); } go(); });
        return b;
      };
      const paint = () => {
        const q = inp.value.trim(), hit = q && new Set(V().findPeople(now().P, q).map((x) => x.person.id));
        const xs = secs().map((s) => (hit && !(hs && s.house && V().nameKey(s.title).includes(V().nameKey(q))) ? { ...s, people: s.people.filter((p) => hit.has(p.id)), part: true } : s)).filter((s) => s.people.length || (s.house && !s.part));
        list.replaceChildren(...(xs.length ? xs.map((s) => { const w = node(html`<section class="sc-hh" aria-label="${s.title}"></section>`), label = s.house ? shorten(s.people) : (p) => p.displayName;
          w.append(headOf(s), ...(s.people.length ? [gridOf(s.people.map((p) => person(p, label, go)), "is-pick is-list")] : []));
          return w; }) : [node(html`<p class="sc-none">見つかりません</p>`)]));
      };
      inp.addEventListener("input", paint);
      paint();
      if (o.add) body.append(doRow(addPerson(paint), hs && doBtn("js-new-home", "家を追加", "plus", () => added("households", (it) => { flipHome(it.id); paint(); }))));
      h = KN.ui.sheet({ title: typeof o.title === "function" ? o.title() : o.title, content: body, footer: foot, guard: false, cls: "is-who", onClose: () => { paintNear(); if (o.done) o.done(); } });
      if (foot) foot.firstChild.addEventListener("click", () => h.close());
      return h;
    }

    const me = now().G.self, first = secs().flatMap((s) => s.people), living = new Set([...first.map((p) => p.id), ...homes().map((h) => h.id)]);
    const ours = o.self ? now().P.filter((p) => ["self", "spouse", "child"].some((r) => has(p, r)) && living.has(p.id)).map((p) => p.id) : [], ok = (i) => living.has(i) && (o.self || !me || i !== me.id);
    const near = new Set([...new Set([...(o.near || []), ...ours, ...often(ok, o.of), ...first.map((p) => p.id).filter(ok)])].slice(0, NEAR));
    function paintNear() {
      const X = now(), xs = secs(), ps = xs.flatMap((s) => { const label = s.house ? shorten(s.people) : (p) => p.displayName; return s.people.map((p) => [X.at.get(p.id), p, label]); }), hs = homes();
      const first = o.near ? [...near] : [], seat = (id, at) => (first.includes(id) ? first.indexOf(id) - 1e4 : at);   // near を渡した紙は、その順のまま
      const put = [...ps.filter(([, p]) => near.has(p.id) || on(p.id)).map(([at, p, label]) => [seat(p.id, at), person(p, label, () => { tell(); sync(host); })]), ...hs.filter((h) => near.has(h.id) || homeOn(h.id)).map((h) => [X.seat.get(h.id), house(h, h.name, null, () => { tell(); sync(host); })])].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      host.replaceChildren(...(put.length ? [gridOf(put, "is-pick")] : []), doRow(ps.length + hs.length > put.length && doBtn("js-all", "すべて見る", "chevron", all), addPerson(paintNear)));
    }
    paintNear();
    paintNear.all = all;   // 欄を出さず、家ごとの一枚だけを開く紙のために（done は閉じたとき）
    return paintNear;
  }

  /** 出ている人だけから選ぶ欄（家の紙の「親」）。people() の人を並べ、set（Set）へ入れる。max を越えたら、先に選んだ人を外す。返すのは塗り直す手。 */
  function choose(host, people, set, max) {
    const paint = () => { const ps = people(), label = shorten(ps);
      host.replaceChildren(gridOf(ps.map((p) => tile({ id: p.id, lead: F().face(p, 56, now().fo), name: label(p), on: set.has(p.id), go: () => { if (!set.delete(p.id)) { if (set.size >= max) set.delete([...set][0]); set.add(p.id); } KN.motion.fire("select"); paint(); } })), "is-pick")); };
    paint();
    return paint;
  }
  const offs = () => { const xs = L().settings().homesOff; return new Set(Array.isArray(xs) ? xs : []); };
  const mineOf = (p) => ["self", "spouse", "child"].some((r) => has(p, r));
  /** 家に入っていない人の組 [{ key, ps, house（入る家。無ければ null）, name（新しい家の名） }]。夫婦（同じ子の親も）と所帯を持たない子は関係から、あとの人は同じ名字で。わが家の人と、「別々の家」と決めた組（settings.homesOff）は除く。 */
  function strays() {
    const X = now(), me = X.G.self, mine = me && me.householdId, off = offs(), out = [], teams = new Map(), names = new Map();
    const link = (p, k) => (X.G.g.get(p.id) || []).filter((e) => e.kind === k).map((e) => X.G.byId.get(e.to)).filter((q) => q && !q.deathDate);
    const mates = (p) => [...new Set([p, ...link(p, "spouse"), ...link(p, "child").flatMap((c) => link(c, "parent"))])], root = (p) => (mates(p).length > 1 || link(p, "child").length ? p : link(p, "parent")[0] || p);
    const put = (m, k, p) => m.set(k, [...(m.get(k) || []), p]), free = (p) => !p.householdId && !mineOf(p);
    const nameFor = (ps) => {
      const s = X.sei.get(ps[0].id), [, t] = (me && ps.map((p) => [V().relKey(X.P, me.id, p.id, X.G).split(".").length, relOf(p)]).filter((x) => x[1]).sort((a, b) => a[0] - b[0])[0]) || [];
      if (/^(義理?の?)?[父母親]$/.test(t || "")) return `${s ? `${s}の` : ""}実家`;
      return /^祖[父母]$/.test(t || "") ? "祖父母の家" : /^(義?[兄姉弟妹]|[叔伯][父母]|いとこ|息子|娘)$/.test(t || "") ? `${t}の家` : s ? `${s}家` : "";   // 男女の分からない人（「きょうだい」）は名字で
    };
    const called = (n, s) => n.startsWith(s) && /^(家|の|宅|さん|$)/.test(n.slice(s.length));
    const give = (key, ps, hs) => {
      let h = hs.length === 1 ? X.H.find((x) => x.id === hs[0]) : null;
      if (h && (h.id === mine || off.has(`${key}>${h.id}`))) h = null;   // 「その家ではない」と決めたら、次は新しい家として
      ps.sort(byFamily);
      if (ps.length > (h ? 0 : 1) && !off.has(key) && !(h && ps.length === 1 && ps[0].tie === "friend")) out.push({ key: h ? `${key}>${h.id}` : key, ps, house: h, name: h ? h.name : nameFor(ps) });
    };
    for (const p of X.P) if (!p.deathDate) put(teams, mates(root(p)).map((q) => q.id).sort()[0], p);
    for (const [key, ps] of teams) {
      if (ps.length < 2) { if (free(ps[0]) && X.sei.get(ps[0].id)) put(names, X.sei.get(ps[0].id), ps[0]); continue; }
      const hs = [...new Set(ps.map((p) => p.householdId).filter(Boolean))];
      if (!ps.some(mineOf) && hs.length < 2) give(key, ps.filter(free), hs);
    }
    for (const [s, ps] of names) give(s, ps, X.homes.filter((h) => h.house.id !== mine && (h.people.some((p) => X.sei.get(p.id) === s) || called(h.house.name || "", s))).map((h) => h.house.id));
    return out.sort((a, b) => byFamily(a.ps[0], b.ps[0]));
  }
  /** 家に入っていない人の色：わが家の人はわが家の、「同じ家？」の組は組ごとに一つ（入りそうな家があればその家の）。ひとりの人は ""。 */
  function inkAt(id) {
    const X = now(), f = F();
    if (!X.inks) {
      let n = X.H.filter((h) => !X.G.self || h.id !== X.G.self.householdId).length;
      X.inks = new Map(X.P.filter(mineOf).map((p) => [p.id, f.MINE]));
      for (const { ps, house } of strays()) { const c = house ? f.colorOf(house.id, X.P, X.H) : f.nth(n++); ps.forEach((p) => X.inks.set(p.id, c)); }
    }
    return X.inks.get(id) || "";
  }
  /** 親子の順が分からない家：中の人どうしに関係が無く、続柄も（「父」「母」のような呼び名も）生まれた年も無い人が居る。 */
  function unlinked() {
    const X = now(), off = offs();
    return X.homes.map((h) => ({ house: h.house, ps: h.people.filter((p) => !p.deathDate) })).filter(({ house, ps }) => ps.length > 1 && !off.has(house.id) && !ps.some(mineOf) && !kinIn(X.G, ps) && ps.some((p) => !relOf(p) && !V().kinNamed(p) && !/^\d{4}/.test(p.birthDate || "")));
  }
  /** その人たちどうしに関係があるか。 */
  const kinIn = (G, ps) => { const on = new Set(ps.map((p) => p.id)); return ps.some((p) => (G.g.get(p.id) || []).some((e) => on.has(e.to))); };
  /** 親戚と分かる人が居ない組か（続柄・呼び名・自分と同じ名字のどれも無い）。 */
  const palsOf = (ps) => { const X = now(), s = X.sei.get(ps[0].id); return !ps.some((p) => p.tie === "kin" || relOf(p) || V().kinNamed(p)) && !(s && X.G.self && s === X.sei.get(X.G.self.id)); };
  /** 人物の面で訊くこと：「同じ家？」（押すと、その人たちを選んだ家の紙）。済めば「親は？」（家の紙の「親」）。どちらも無ければ null。面では件数だけの畳みに入る。 */
  function straysPart(fo) {
    if (KN.store.replica()) return null;
    const give = (title, rows) => { const sec = S().plainPart(title, S().rowsOf(rows)); sec.classList.add("sc-pairs"); return sec; }, xs = strays();
    const say = (ps) => { const s = V().surname(ps[0]); return s && ps.every((p) => V().surname(p) === s) ? `${s} ${ps.map((p) => p.displayName.slice(s.length).trim()).join("・")}` : ps.map((p) => p.displayName).join("・"); };
    if (xs.length) return give("同じ家？", xs.map(({ key, ps, house, name }) => F().row({ lead: F().faces(ps, 40, fo), title: say(ps), sub: house ? name : "", attrs: { stray: key }, go: () => S().houseSheet(house ? house.id : null, { ...(house ? {} : { name, tie: palsOf(ps) ? "friend" : null }), memberIds: ps.map((p) => p.id), ask: [key, "別々の家"] }) })));
    const hs = unlinked();
    return hs.length ? give("親は？", hs.map(({ house, ps }) => F().row({ lead: F().faces(ps, 40, fo), title: house.name, sub: ps.map(shorten(ps)).join("・"), attrs: { stray: house.id }, go: () => S().houseSheet(house.id, { ask: [house.id, "このまま"] }) }))) : null;
  }

  /** 家を一つ選ぶ欄（どこの人・行き先）。ties … 家でない答え [{ id, label }]。わが家は後ろ（自分たちは、もう入っている）。
      家が増えたら、よくやり取りする家と 近ごろ人か家を足した家の六軒まで（選んだ家は必ず）。残りは「すべて見る」の一枚（題は title）。 */
  function place(host, { get, set, ties = [], title = "家" }) {
    const ROOM = 6, paint = () => {
      const X = now(), mine = X.G.self && X.G.self.householdId, hs = X.homes.map((h) => h.house).sort((a, b) => (a.id === mine) - (b.id === mine));
      const put = (id, lead, name, then) => tile({ id, lead, name, on: get() === id, go: () => { set(get() === id ? null : id); KN.motion.fire("select"); if (then) then(); else host.querySelectorAll("[aria-pressed]").forEach((b) => b.setAttribute("aria-pressed", String(get() === b.dataset.id))); } });
      const homes = (xs, then) => xs.map((h) => put(h.id, F().face(h, 56, X.fo), h.name, then));
      const some = () => {
        const of = new Map(X.P.map((p) => [p.id, p.householdId])), made = new Map(hs.map((h) => [h.id, h.createdAt || ""]));
        for (const p of X.P) if (made.has(p.householdId) && (p.createdAt || "") > made.get(p.householdId)) made.set(p.householdId, p.createdAt);
        const best = new Set([get(), ...[...made].sort((a, b) => b[1].localeCompare(a[1])).slice(0, 2).map(([i]) => i), ...often((i) => of.get(i) ? of.get(i) !== mine : made.has(i) && i !== mine).map((i) => of.get(i) || i)].filter((i) => made.has(i)));
        return hs.filter((h) => [...best].slice(0, ROOM).includes(h.id));
      };
      const few = hs.length > ROOM + 2 ? some() : hs, all = () => { const h = KN.ui.sheet({ title, content: gridOf(homes(hs, () => h.close()), "is-pick"), guard: false, onClose: paint }); };
      host.replaceChildren(gridOf([...homes(few), ...ties.map((t) => put(t.id, node(html`<span class="sc-face" data-size="56" aria-hidden="true"><b>${t.label[0]}</b></span>`), t.label))], "is-pick"),
        doRow(few.length < hs.length && doBtn("js-all", "すべて見る", "chevron", all), doBtn("js-new", "家を追加", "plus", async () => { const it = await KN.socialSame.addSheet("households", { what: "家" }); if (it) { KN.motion.fire("save"); set(it.id); paint(); } })));
    };
    paint();
  }

  /* 札の絵：名のままでは当たらないもの・同じ絵になるものは、引き当ての言葉を替える（絵は todo の絵そのもの）。 */
  const ART = { 出産: "赤ちゃん", 入園入学: "ランドセル", 新築: "引っ越し", 快気: "退院", 法事: "お墓", お中元: "すいか", お歳暮: "みかん", お年賀: "鏡餅", 初誕生: "ケーキ", 七五三: "千歳飴", 節句: "団子", 長寿: "メダル", 敬老の日: "花束", 父の日: "ネクタイ", お土産: "旅行", お下がり: "シャツ", もてなし: "食事",
    妊娠: "母子手帳", 訃報: "お悔やみ", "入園・入学": "ランドセル", お世話になった: "感謝" };
  const draw = (label) => (label === "その他" || !KN.screens.todo.artOf(ART[label] || label) ? icon("more") : F().pic(ART[label] || label));
  /** 絵の札で一つ選ぶ欄（きっかけ・近況の種類）。items … [{ id, label, ico 絵の名（無ければ label から）}]。top（よく使う id。八つまで）を渡せば、残りは「すべて見る」の一枚（題は title）。must でなければ、もう一度押すと外れる。 */
  function plates(host, items, { get, set, top, must, title }) {
    const plate = (x, go) => { const b = node(html`<button type="button" class="sc-occ" data-id="${x.id}" aria-pressed="${String(get() === x.id)}">${x.ico ? F().pic(x.ico) : draw(x.label)}<span class="${/^[ァ-ー]{6,}$/.test(x.label) ? "is-long" : ""}">${x.label}</span></button>`); b.addEventListener("click", () => { set(!must && get() === x.id ? null : x.id); KN.motion.fire("select"); go(); }); return b; };
    const wall = (xs, go) => { const w = node(html`<div class="sc-occs"></div>`); w.append(...xs.map((x) => plate(x, go))); return w; };
    const paint = () => { const id = get(), best = top && new Set(top.includes(id) || !id ? top : [...top.slice(0, 7), id]);
      const all = !id || items.some((x) => x.id === id) ? items : [{ id, label: id }, ...items];   // 前に入れた、いまは無い名も出す
      host.replaceChildren(wall(best ? all.filter((x) => best.has(x.id)) : all, paint),
        ...(best && best.size < all.length ? [doRow(doBtn("js-all", "すべて見る", "chevron", () => { const h = KN.ui.sheet({ title, content: wall(all, () => h.close()), guard: false, onClose: paint }); }))] : [])); };
    paint();
    return paint;
  }

  /* ---- 前に書いた言葉（品物・内容・場所）：同じ欄に前に書いた字を、打つ欄の下に札で。 ---- */
  /** 棚 k の欄 f に書いた字 [{ w, c 回数 }]、よく・最近書いた順（半年で半分）。near(x) が真の記録（同じ相手・同じきっかけ）は四倍。ok(x) で数える物を選ぶ。 */
  function wrote(k, f, near, ok) {
    const t = Date.parse(now().t), by = new Map();
    for (const x of L().list(k)) {
      const w = String(x[f] || "").trim();
      if (!w || w.length > 20 || w.includes("\n") || (ok && !ok(x))) continue;
      if (!by.has(w)) by.set(w, { w, c: 0, n: 0 });
      const o = by.get(w), hot = near && near(x);
      o.c += hot ? 2 : 1; o.n += (hot ? 4 : 1) * .5 ** (Math.abs(t - (Date.parse(x.date || x.createdAt) || t)) / 864e5 / 180);
    }
    return [...by.values()].sort((a, b) => b.n - a.n);
  }
  /** 欄 el の下に札を添える。list() は wrote の形。空の欄には二度書いたか同じ相手に書いた字、打ちはじめたら合う字（六つまで）。欄に入るまで出さず、札を押したあとは動かさない（下の欄の位置が変わると押し間違える）。 */
  function recall(el, list, then) {
    const row = node(html`<div class="chip-row sc-wrote" hidden></div>`), key = (s) => V().nameKey(s);
    const field = el.closest(".field"), see = node(html`<div class="sc-see" data-see></div>`);   // 欄と札を一緒に見せる囲み（ui.js の scrollFieldIntoView）
    field.replaceWith(see);
    see.append(field, row);
    const paint = () => {
      const v = el.value.trim(), xs = list().filter((x) => (v ? x.w !== v && key(x.w).includes(key(v)) : x.c > 1)).slice(0, 6);
      row.hidden = !xs.length;
      row.replaceChildren(...xs.map(({ w }) => { const b = node(html`<button type="button" class="chip">${w}</button>`); b.addEventListener("click", () => { KN.motion.fire("select"); KN.util.putText(el, w, null, () => { el.dispatchEvent(new Event("change", { bubbles: true })); if (then) then(); }); }); return b; }));
    };
    el.addEventListener("focus", () => { if (!row.childElementCount) paint(); });
    el.addEventListener("input", paint);
  }

  KN.socialWho = { now, dear, often, wrote, recall, byFamily, sections, shorten, words, grid, pick, choose, place, plates, inkAt, strays, unlinked, kinIn, straysPart, relOf };
})();
