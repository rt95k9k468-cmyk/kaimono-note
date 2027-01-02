/* =========================================================
   social の長押しの候補（docs/screens-nav.md「長押しの候補」）

   人・家・記録・贈り物・予定・リストほかの行と、上の札を押さえたとき（マウスは右クリック）に出すもの。
   同じ「行」でも、物の性質で違う：人なら連絡と今日会ったこと、もらった物ならお礼とお返し、渡す物なら買うものへ、
   行きたい所なら地図と予定。daily の表・週・月に出る social の行も同じもの（plan・fact）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN, U = KN.util;
  const L = () => KN.store.social, S = () => KN.screens.social, G = () => KN.socialLog, O = () => KN.socialOps, T = () => KN.socialTies;
  const V = () => KN.social, R = () => KN.socialRules, K = () => KN.socialKids;
  const today = () => U.todayKey(), md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;

  /** 写しの端末では直さない。空の候補は落とす。 */
  const menu = (f) => (...a) => (KN.store.replica() ? [] : f(...a).flat(2).filter(Boolean));
  const item = (icon, label, onPick, more) => ({ icon, label, onPick, ...more });
  const at = (el) => (el && el.isConnected ? el : document.querySelector(".screen.is-active") || document.body);

  /* ---------------- 書く（どれも「元に戻す」つき） ---------------- */

  const said = (say, undo, edit) => {
    KN.motion.fire("save");
    KN.ui.toast(say, { actions: [{ label: "元に戻す", onClick: undo }, ...(edit ? [{ label: "編集", onClick: edit }] : [])] });
  };
  /** いまの記録に当てて、変えた欄だけ元に戻せるように。 */
  function put(kind, id, patch, say) {
    const back = S().undoPatch(L().get(kind, id) || {}, patch);
    L().update(kind, id, patch);
    said(say, () => L().update(kind, id, back));
  }
  /** 人の持つ並び（ほしい物・近況・話すこと）から一つ外す。 */
  const drop = (pid, key, i) => KN.ui.delMenu(() => {
    const was = L().get("people", pid)[key];
    L().update("people", pid, { [key]: was.filter((_, j) => j !== i) });
    return () => L().update("people", pid, { [key]: was });
  });
  const del = (kind, id) => KN.ui.delMenu(() => { L().remove(kind, id); return () => L().restore(kind, id); });

  /* ---------------- どの行にも使う候補 ---------------- */

  const edit = (go) => item("edit", "編集", go, { line: true });
  const copy = (text, label = "コピー") => !!text && item("copy", label, () => U.copy(text).then((ok) => KN.ui.toast(ok ? "コピーしました" : "コピーできませんでした")));
  const link = (url) => /^https?:\/\/\S+$/i.test(String(url || "").trim()) && item("link", "リンクを開く", () => window.open(String(url).trim(), "_blank", "noopener"));
  const map = (q) => !!q && item("map-pin", "地図で開く", () => window.open(`https://maps.apple.com/?q=${encodeURIComponent(q)}`, "_blank", "noopener"));
  /** 写真を選ぶ・替える・外す（js/social-setup.js の道）。 */
  const photo = (kind, x) => { const has = !!(x.photo && x.photo.id), set = KN.socialSetup;
    return [item("camera-plus", has ? "写真を変更" : "写真を追加", () => set.pickPhoto().then((b) => set.putPhoto(kind, x.id, b))), has && item("trash", "写真を削除", () => put(kind, x.id, { photo: null }, "写真を削除しました"))]; };
  /* daily の用事（はじめから social に切り替えてある。＋ の紙と同じ一件）。o … socialTodo.write の { limit, pre, about }。 */
  const task = (title, o) => !!title && item("check", "やることに追加", () => KN.socialTodo.write({ title, ...o }));
  const buy = (name) => !!name && item("cart", "買うものに追加", () => {
    const r = KN.capture.toList(name);
    if (!r || !r.item) { KN.ui.toast("すでに買うものにあります"); return; }
    said(`「${r.product.name}」を買うものに追加しました`, r.undo);
  });
  /** 準備の一件から：すること の字から品らしい所だけ（「新札とぽち袋を用意する」→ 新札とぽち袋）を欄に入れ、直してから足す。「、」で分ければ何品でも。 */
  const goodsOf = (text) => String(text || "").replace(/[（(].*$/, "").replace(/を[^を]*$/, "").replace(/の(予約|用意|準備|手配|注文|買い出し)$/, "").trim();
  function buyFrom(text) {
    return KN.ui.prompt({ title: "買うものに追加", value: goodsOf(text), okLabel: "追加" }).then((v) => {
      const got = KN.splitItems.shop(v || "", KN.store.get().products.map((p) => p.name)).map((n) => KN.capture.toList(n)).filter((r) => r && r.item);
      if (got.length) said(got.length > 1 ? `${got.length}件を買うものに追加しました` : `「${got[0].product.name}」を買うものに追加しました`, () => got.reverse().forEach((r) => r.undo()));
      else if (v) KN.ui.toast("すでに買うものにあります");
    });
  }
  /** 「日時を決める」：daily に入れる。もう入れてあれば、その用事の紙。xs … [{ s 発生, x 準備（あれば） }]。 */
  function when(xs, more) {
    const { s, x } = xs[0], id = (x ? S().prepTie(s, x) : KN.socialTodo.tieOf(s.key)).todoId;
    return item("calendar", id ? "日時を変更" : "日時を決める", () => (id ? KN.screens.todo.open(id) : KN.socialTodo.schedule(xs)), more);
  }
  /** 準備の一件（行事の紙の行と、daily の行・升）。xs は一件か、同じ日・同じ字の束。done … 完了（daily から。紙の行は丸があるので渡さない）。daily では行事の行の代わりなので、相手への連絡も。 */
  const prep = menu((xs, done) => { const { s, x } = xs[0], on = S().prepOn(s, x);
    return [done && xs.length === 1 && s.personId && ways(L().get("people", s.personId)), done && item("check", "完了", done), !on && when(xs), item("cart", "買うものに追加", () => buyFrom(x.text)), xs.length === 1 && edit(() => S().prepSheet(s, x, () => {})),
      KN.ui.delMenu(() => { const back = xs.map((o) => S().prepDrop(o.s, o.x)); return () => back.reverse().forEach((f) => f()); })]; });
  const give = (label, pre, more) => item("hand-gift", label, () => S().giftSheet(null, { direction: "given", ...pre }), more);
  const meetAt = (pre) => item("calendar", "会う予定を追加", () => G().meetSheet(null, { ...pre, planned: true }));
  /** 日だけを替える（暦の小窓）。write(日) は戻す関数を返す。 */
  const day = (el, now, write, label = "日付を変更") => item("calendar", label, () => KN.ui.popCalendar(at(el), { value: now || today(), onPick: (d) => {
    if (d && d !== now) said(`${U.formatDay(d)}に変更しました`, write(d));
  } }));
  const dayOf = (kind, id, key) => (d) => { const p = { [key]: d }, back = S().undoPatch(L().get(kind, id) || {}, p); L().update(kind, id, p); return () => L().update(kind, id, back); };
  /** 連絡の口を横一列に（電話・メッセージ・メール・LINE。四つまで）。一つなら、ふつうの行。 */
  function ways(p) {
    const xs = p ? S().wayItems(p).slice(0, 4) : [];
    return xs.length > 1 ? { cells: xs } : xs[0];
  }

  /* ---------------- 人・家 ---------------- */

  const has = (p, r) => (p.roles || []).includes(r);
  const twin = (kind, id) => { const to = KN.socialSame.twinOf(kind, id); return to && item("link", `同じ${kind === "people" ? "人" : "家"}を統合`, () => KN.socialSame.mergeSheet(kind, id, to, { hint: true })); };
  const selfOf = () => L().list("people").find((p) => has(p, "self"));
  /** 今日会った：日だけの一件をその場で。くわしくは「編集」から。 */
  const metToday = (id) => !L().list("interactions").some((x) => x.date === today() && (x.personIds || []).includes(id)) && item("users-three", "今日会った", () => {
    const r = L().add("interactions", { date: today(), personIds: [id], summary: "" });
    said("会った記録を追加しました", () => L().remove("interactions", r.id), () => G().meetSheet(r.id));
  });
  const talk = (p) => item("thought", "話すことを追加", () => KN.ui.prompt({ title: "次に会ったら話すこと", label: "内容", okLabel: "追加" }).then((v) => {
    if (v) put("people", p.id, { askNext: [...((L().get("people", p.id) || p).askNext || []), v] }, "追加しました");
  }));
  /** 人：一緒に暮らす人は、連絡や会ったことより、近況・ことば・ほしい物。亡くなった人は、お供え。 */
  const person = menu((id, go) => {
    const p = L().get("people", id), me = selfOf(), ids = { personIds: [id] };
    if (!p) return [];
    const last = edit(go || (() => S().personSheet(id)));
    if (p.deathDate) return [give("お供えを記録", { ...ids, occasion: "法事" }), last];
    const news = item("chat", "近況を記録", () => T().eventSheet(null, ids)), wish = item("heart", "ほしい物を追加", () => K().wishSheet(L().get("people", id), -1));
    if (me && (me.id === id || (me.householdId && me.householdId === p.householdId))) {
      return [ways(p), news, has(p, "child") && item("quote", "ことばを記録", () => K().wordSheet(L().get("people", id))), wish, last];
    }
    /* 同じ名の人が居るときだけ「統合」（七つまでなので、近況と入れ替え。いつもは紙の⋯に）。 */
    return [ways(p), metToday(id), meetAt(ids), give("贈り物を記録", ids), talk(p), twin("people", id) || news, last];
  });

  /* 年賀状・挨拶状の札は、出す・届く月だけ。 */
  const CARDS = { 11: ["nengajoSent", "mourning"], 12: ["nengajoSent", "mourning"], 1: ["nengajoSent", "nengajoReceived", "kanchuSent"], 2: ["kanchuSent"], 7: ["shochuSent"], 8: ["shochuSent"] };
  const house = menu((id) => {
    const h = L().get("households", id), me = selfOf(), t = today();
    if (!h) return [];
    const ours = !!me && me.householdId === id, y = V().greetYear(t), g = V().greetingOf(h, y), cards = ours ? null : CARDS[+t.slice(5, 7)];
    const flip = (c) => put("households", id, { greetings: V().withGreeting(L().get("households", id), y, { [c.id]: !g[c.id] }) }, "更新しました");
    return [
      cards && [{ head: "年賀状・挨拶状" }, { cells: V().GREETINGS.filter((c) => cards.includes(c.id)).map((c) => ({ label: c.label, on: !!g[c.id], onPick: () => flip(c) })) }],
      map(h.address), copy(h.address, "住所をコピー"),
      !ours && give("贈り物を記録", { personIds: [], householdId: id }),
      item("user-plus", "人物を追加", () => S().personSheet(null, { householdId: id })), twin("households", id),
      edit(() => S().houseSheet(id)),
    ];
  });

  /* ---------------- 記録・これからの一件 ---------------- */

  /* 出来事に応じて贈る物（[字, きっかけ]）。 */
  const FOR = { birth: ["出産祝いを記録", "出産"], marriage: ["結婚祝いを記録", "結婚"], enrollment: ["入園・入学祝いを記録", "入園入学"], death: ["香典を記録", "香典"],
    hospital: ["お見舞いを記録", "見舞い"], stay: ["お礼の品を記録", "その他"] };
  /** 贈り物：向きごとに次にすることが違う。もらった物＝お礼とお返し、渡す物＝買う・渡した、候補＝渡す予定に。 */
  function gift(g, el, p) {
    const turn = (to, more) => item(to === "given" ? "hand-gift" : "calendar", to === "given" ? "「あげた」に変更" : "「渡す予定」に変更", () => put("gifts", g.id, { direction: to, ...more }, "変更しました"));
    const again = item("copy", "同じ内容で追加", () => S().giftSheet(null, { direction: g.direction, personIds: g.personIds || [], householdId: g.householdId || null, item: g.item, amount: g.amount,
      occasion: g.occasion, nameOn: g.nameOn, wallet: g.wallet, url: g.url, date: today() }));
    const tail = [edit(() => S().giftSheet(g.id)), del("gifts", g.id)];
    if (g.direction === "received") return [ways(p),
      !["done", "skip"].includes(g.thanks) && item("chat", "お礼をした", () => put("gifts", g.id, { thanks: "done" }, "お礼を完了にしました")),
      g.returnPolicy === "required" && g.returnStage !== "done" && item("hand-gift", "お返しをした", () => put("gifts", g.id, { returnStage: "done" }, "お返しを完了にしました")), again, tail];
    if (g.direction === "given") return [ways(p), again, day(el, g.date, dayOf("gifts", g.id, "date")), tail];
    const idea = g.direction === "idea";
    return [idea && turn("planned"), turn("given", g.date ? {} : { date: today() }), buy(g.item), link(g.url), !idea && day(el, g.date, dayOf("gifts", g.id, "date"), g.date ? "日付を変更" : "日付を設定"), tail];
  }
  /** 記録の行・今後の予定の行（js/social-log.js の一件）。 */
  const fact = menu((x, el) => {
    const r = x.rec || {}, ps = G().say(x, G().kit(), true).ps, one = ps.length === 1 ? ps[0] : null, ids = { personIds: ps.map((p) => p.id) }, last = edit(() => G().openOf(x));
    switch (x.kind) {
      case "meet": {
        const soon = G().ahead(r, today()), move = day(el, r.date, (d) => G().moveMeet(x.id, d));
        return [ways(one), ...(soon ? [map(r.place), one && talk(one)] : [ps.length && meetAt(ids), ps.length && give("贈り物を記録", { ...ids, date: r.date })]), move, last, del("interactions", x.id)];
      }
      case "gift": return gift(r, el, one);
      case "event": { const [label, occasion] = FOR[r.kind] || ["贈り物を記録", "その他"]; return [ways(one), give(label, { ...ids, occasion }), last, del("events", x.id)]; }
      case "trip": { const h = r.householdId && L().get("households", r.householdId);
        return [map(h && h.address), item("copy", "同じ内容で追加", () => T().tripSheet(null, { ...r, id: undefined, start: null, end: null, bookOn: null, doneAt: null })), last, del("trips", x.id)]; }
      case "note": return [ways(one), copy(x.text), last, drop(x.id, "updates", x.i)];
      case "anniv": return [task(r.label, { limit: x.date >= today() ? x.date : null, pre: { personIds: ps.map((p) => p.id) } }), copy(`${r.label} ${U.formatDay(x.date)}`), last];
      case "death": return [give("お供えを記録", { personIds: [x.id], occasion: "法事" }), edit(() => S().personSheet(x.id))];
      case "todo": return KN.screens.todo.rowMenu(x.id, el);
      case "did": return [item("undo", "未完了に戻す", () => put("suggestions", x.id, { status: "open" }, "未完了に戻しました")), copy(r.memo), last];
      default: return [last];
    }
  });

  /** 予定・用事の行（b は { s, items }。一件でも束でも）：相手への連絡と、紙と同じ返事。自分で入れた用事は日付・編集・削除も。 */
  const plan = menu((b, el) => {
    const open = (b.items || [b]).filter((x) => !x.done).map((x) => x.s), s = open[0], p = b.by !== "card" && s && s.personId && L().get("people", s.personId);
    if (!s) return [];
    if (open.length > 1) return [ways(p), item("check", `${open.length}件を完了`, () => S().reactAll(open)), when(open.map((x) => ({ s: x })))];
    const own = s.source === "manual" || s.source === "ai", keep = s.cardId === KN.socialView.KEEP, occ = R().OCCASION[s.cardId], write = S().writeOf(s);
    const more = s.giftId ? "もらった物を編集" : occ === "法事" ? "お供えを記録" : occ ? "贈り物を記録" : "帰省を追加", rec = own && L().get("suggestions", s.recId);
    return [ways(p),
      keep && s.personId ? metToday(s.personId) : null,
      /* 近い三つは横一列（七つまでに収める）。 */
      { cells: [item("check", "完了", () => S().react(s, "done")), item("clock", "あとで", () => S().react(s, "later"), { sub: `${md(R().snoozeTo(s, today()))}に表示` }), when([{ s }], { label: "日時" })] },
      !keep && write && item(s.giftId ? "edit" : "hand-gift", more, write),
      own ? [] : S().moreOf(s).map((k) => item(k.id === "nextYear" ? "calendar" : "minus", k.label, () => S().react(s, k.id))),
      rec ? [day(el, s.dueDate, (d) => { const w = { dueDate: d, ...(rec.startDate > d ? { startDate: today() } : {}) }, back = S().undoPatch(rec, w); L().update("suggestions", s.recId, w); return () => L().update("suggestions", s.recId, back); },
        s.dueDate ? "期限を変更" : "期限を設定"), edit(() => KN.socialHome.todoSheet(s.recId)), del("suggestions", s.recId)] : null];
  });

  /** あとで にした物：もう一度出す日を、近いところから。 */
  const hold = menu((x) => {
    const to = (d) => put("holds", x.id, { resurfaceOn: d }, `${U.formatDay(d)}に表示します`);
    return [{ cells: [["明日", 1], ["1週間後", 7], ["1か月後", 0]].map(([label, n]) => { const d = n ? U.shiftDay(today(), n) : KN.quick.hop(today(), 1);
      return { label, sub: `${+d.slice(5, 7)}/${+d.slice(8)}`, on: x.resurfaceOn === d, onPick: () => to(d) }; }) }, task(x.text, { pre: { personIds: x.personId ? [x.personId] : [] } }), copy(x.text), edit(() => T().holdSheet(x.id)), del("holds", x.id)];
  });

  /* ---------------- 日付のない物（リストの席） ---------------- */

  const listItem = menu((x, el) => {
    const names = O().listNames().filter((n) => n !== (x.list || "リスト")), to = (n) => put("lists", x.id, { list: n }, `「${n}」に移動しました`);
    const pick = () => KN.ui.popMenu(at(el), [...names.map((n) => item("list", n, () => to(n))),
      item("plus", "新しいリスト", () => KN.ui.prompt({ title: "新しいリスト", label: "名前", okLabel: "移動" }).then((v) => { if (v) to(v); }), { line: names.length > 0 })]);
    const area = (v) => put("lists", x.id, { area: v }, v ? `地域を「${v}」に変更しました` : "地域を外しました");
    /* 一段に、決まった地域は五つ・足した名は三つまで（一列だと右が切れる）。 */
    const rows = (ns, n) => Array.from({ length: Math.ceil(ns.length / n) }, (_, i) => ({ cells: ns.slice(i * n, i * n + n).map((v) => ({ label: v, on: v === x.area, onPick: () => area(v === x.area ? "" : v) })) }));
    const R = KN.social.REGIONS, areas = () => KN.ui.popMenu(at(el), [...rows(R, 5), ...rows(O().areasOf().filter((v) => !R.includes(v)), 3),
      item("plus", "地域を追加", () => KN.ui.prompt({ title: "地域を追加", label: "名前" }).then((v) => { if (v) area(v); }), { line: true })]);
    return [!x.doneOn && [task(x.text), buy(x.text)], copy([x.text, x.memo].filter(Boolean).join("\n")), photo("lists", x), O().byArea(x.list) && item("map-pin", "地域", areas), item("list", "別のリストへ移動", pick), edit(() => O().listSheet(x.id)), del("lists", x.id)];
  });
  const listName = menu((name) => {
    const xs = L().list("lists").filter((x) => (x.list || "リスト") === name && !x.doneOn);
    return [item("plus", "項目を追加", () => O().listSheet(null, name)), copy(xs.map((x) => x.text).join("\n"), "項目をコピー"), edit(() => O().listNameSheet(name, () => {}))];
  });
  /** 行きたい所：泊まる所は旅行、ほかは予定に。 */
  const spot = menu((x) => [map([x.name, x.area].filter(Boolean).join(" ")), link(x.url),
    !O().wentDays()(x) && item(x.kind === "stay" ? "suitcase" : "calendar", x.kind === "stay" ? "旅行を追加" : "予定を追加", () => O().planFrom(x)),
    copy([x.name, x.area, x.url].filter(Boolean).join("\n")), edit(() => O().spotSheet(x.id)), del("spots", x.id)]);
  /** 相談したいこと：決まったら、決めたことへ（保存した時に相談から外れる）。 */
  const agenda = menu((x) => [item("check", "決めたことに移動", () => S().carrying({ save: () => L().remove("agenda", x.id), undo: () => L().restore("agenda", x.id) }, () => O().decideSheet(null, { text: x.text, ...O().linksOf(x) }))),
    task(x.text, { pre: O().linksOf(x) }), copy(x.text), edit(() => O().agendaSheet(x.id)), del("agenda", x.id)]);
  const decision = menu((x) => [item("thought", "もう一度相談する", () => O().agendaSheet(null, { text: x.text, ...O().linksOf(x) })), copy([x.text, x.reason].filter(Boolean).join("\n")), edit(() => O().decideSheet(x.id)), del("decisions", x.id)]);
  const info = menu((x) => { const v = String(x.value || "").trim(), tel = v.replace(/[^\d+]/g, "");
    return [/^[\d+()\-\s‐－ー]+$/.test(v) && tel.length >= 9 && item("phone", "電話", () => { location.href = `tel:${tel}`; }), link(v), copy(v, "内容をコピー"), edit(() => O().infoSheet(x.id)), del("info", x.id)]; });
  /** ほしい物（人の持つ並びの一つ）。 */
  const wish = menu((pid, w) => {
    const p = L().get("people", pid), i = ((p && p.wishes) || []).findIndex((x) => x && !x.done && x.text === w.text);
    return i < 0 ? [] : [buy(w.text), link(w.url), copy(w.text), edit(() => K().wishSheet(L().get("people", pid), i)), drop(pid, "wishes", i)];
  });
  const word = menu((k, w) => [copy(w.text), edit(() => K().wordSheet(k, w)), del("words", w.id)]);
  /** メモ：行き先を選ぶ紙を開かずに。 */
  const memo = menu((x) => { const out = { save: () => L().remove("inbox", x.id), undo: () => L().restore("inbox", x.id) };
    return [item("check", "やることに追加", () => KN.socialTodo.write({ title: x.text, read: true }, out)), item("list", "リストに追加", () => S().carrying(out, () => O().listSheet(null, null, { text: x.text }))),
      copy(x.text), edit(() => KN.socialHome.addSheet({ memo: x })), del("inbox", x.id)]; });

  /** 金額の目安の一行（きっかけ×関係）と、季節の行事の一枚。 */
  const rate = menu((r) => [give("贈り物を記録", { occasion: r.occ, amount: r.rate ? r.rate.amount : null }),
    edit(() => S().rateSheet(r.rate && r.rate.id, { occasion: r.occ, rel: r.rel, amount: r.rate ? r.rate.amount : r.amounts[0] || null })), r.rate && del("customs", r.rate.id)]);
  const card = menu((title, off, set) => [task(title), item(off ? "plus" : "minus", off ? "表示する" : "表示しない", () => set(!off))]);

  /* ---------------- 上の札 ---------------- */

  /** 札：その面に足す物と、面の中の行き先。買うもの・価格の画面に居ても同じ。 */
  function tab(id) {
    const add = (icon, label, run) => !KN.store.replica() && item(icon, label, () => { KN.app.ready("social"); run(); }), see = (icon, label, f, line) => item(icon, label, () => S().toTab(f), { line });
    const H = KN.socialHome, of = (icon, label, kind) => add(icon, label, () => H.openAdd(kind, "", {}));
    const list = {
      home: () => [of("calendar", "予定を追加", "plan"), of("check", "やることを追加", "todo"), of("suitcase", "帰省・旅行を追加", "trip"), item("calendar", "カレンダー", () => H.calendar(), { line: true })],
      log: () => [of("gift", "もらった物を記録", "received"), of("hand-gift", "あげた物を記録", "given"), of("users-three", "会ったことを記録", "meet"), of("chat", "近況を記録", "news")],
      people: () => [add("user-plus", "人物を追加", () => S().personSheet(null, {})), add("house", "家を追加", () => S().houseSheet(null)), see("tree-structure", "関係図", "tree", true), see("envelope-simple", "年賀状・挨拶状", "greet")],
      lists: () => [...O().listNames().slice(0, 4).map((n) => item("list", n, () => { S().toTab("lists"); S().openList(n); })), add("plus", "リストを追加", () => O().listSheet(null, null))],
      shop: () => { const last = [...KN.store.get().items].filter((i) => i.checked && i.checkedAt).map((i) => U.dayKey(new Date(i.checkedAt))).sort().pop();
        return [!KN.store.replica() && item("plus", "買うものを追加", () => { KN.app.ready("list"); KN.screens.list.openAdd(); }), last && item("cart", "前回買い物をした日", () => KN.quick.there("list", last), { sub: U.formatDay(last) })]; },
      /* 価格：近ごろ値段を付けた品を、そのまま開く。 */
      prices: () => [!KN.store.replica() && item("plus", "商品を追加", () => { KN.app.ready("prices"); KN.screens.prices.add(); }),
        ...KN.store.get().products.filter((x) => !x.archived && (x.prices || []).length).map((x) => [x.prices.map((c) => c.date || "").sort().pop(), x]).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 3)
          .map(([, x], i) => item("tag", x.name, () => KN.productSheet.open(x.id), { line: !i }))],
      more: () => [see("envelope-simple", "年賀状・挨拶状", "greet"), see("book", "季節の行事", "know"), see("trend", "交際費", "expense"), see("numbers", "金額の目安", "rates"), see("steps", "家族年表", "chart")],
    }[id];
    return list ? list().filter(Boolean) : [];
  }

  KN.socialMenus = { person, house, fact, plan, hold, listItem, listName, spot, agenda, decision, info, wish, word, memo, rate, card, tab, prep, buyFrom };
})();
