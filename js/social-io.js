/* social の出し入れ（.ics・.vcf）と知らせ（docs/social/PLAN.md Phase 10）。どこにも送らない。配慮事項は書き出さない。 */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon } = KN.util;
  const L = () => KN.store.social;
  const live = (k) => L().list(k);
  const MD = /^\d{2}-\d{2}$/;

  function put(text, name, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
    a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const wrap = (lines) => lines.map(KN.ics.fold).join("\r\n") + "\r\n";
  const mdOf = (p) => (/^\d{4}-\d{2}-\d{2}$/.test(p.birthDate || "") ? p.birthDate.slice(5) : MD.test(p.birthMonthDay || "") ? p.birthMonthDay : null);

  /* ---------------- 暦（.ics）：提案の期限・誕生日・結婚記念日・自分で入れた予定。 ---------------- */
  function icsText(ctx, today) {
    const E = KN.ics.esc, stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
    const out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//kurashi-note//ja", "CALSCALE:GREGORIAN"];
    /* 時刻のある予定は時刻つき（時間帯は書かない＝見る端末の時刻のまま）、日をまたぐものは終わりの次の日まで（ICS の決まり）。 */
    const ymd = (d) => d.replace(/-/g, ""), ev = (uid, day, title, rr, memo, { time, end, minutes } = {}) => out.push("BEGIN:VEVENT", `UID:${E(uid)}@kurashi`, `DTSTAMP:${stamp}`,
      ...(/^\d\d:\d\d$/.test(time || "") ? [`DTSTART:${ymd(day)}T${time.replace(":", "")}00`, Number(minutes) > 0 ? `DURATION:PT${Math.round(Number(minutes))}M` : "DURATION:PT1H"] : [`DTSTART;VALUE=DATE:${ymd(day)}`, ...(end > day ? [`DTEND;VALUE=DATE:${ymd(KN.util.shiftDay(end, 1))}`] : [])]), ...(rr ? [`RRULE:FREQ=YEARLY${rr === "feb" ? ";BYMONTH=2;BYMONTHDAY=-1" : ""}`] : []), `SUMMARY:${E(title)}`,
      ...(memo ? [`DESCRIPTION:${E(memo)}`] : []), "END:VEVENT");
    for (const s of KN.socialRules.suggestionsOf(ctx, today, { all: true })) {
      if (s.dueDate) ev(`s-${s.key}`, s.dueDate, s.title, false, s.startDate && s.startDate < s.dueDate ? `準備は ${s.startDate} から` : "");
    }
    for (const p of live("people")) {
      const md = p.deathDate ? null : mdOf(p);
      /* 2/29 生まれは「2月の末日」で毎年に（平年は 2/28）。 */
      if (md) ev(`b-${p.id}`, KN.social.onYear(md, +(p.birthDate || today).slice(0, 4)), `${p.displayName}の誕生日`, md === "02-29" ? "feb" : true);
    }
    /* 自分で入れた予定（会う・帰省・記念日）も。渡す物は暦に出さない。 */
    for (const x of KN.socialLog.future(today)) if (x.date && ["meet", "trip", "anniv"].includes(x.kind)) ev(`o-${x.id}`, x.kind === "trip" ? x.rec.start : x.date, KN.socialLog.say(x, KN.socialLog.kit(), true).title, x.kind === "anniv", x.rec.place, { time: x.rec.time, end: x.rec.end, minutes: x.rec.minutes });
    const w = (ctx.settings || {}).weddingDate;
    if (/^\d{4}-\d{2}-\d{2}$/.test(w || "")) ev("wedding", w, "結婚記念日", true);
    out.push("END:VCALENDAR");
    return wrap(out);
  }

  /* ---------------- 連絡先（.vcf, 3.0）：名前・読み・誕生日・家の名前と住所 ---------------- */
  function vcfText(people, houses) {
    const E = KN.ics.esc, hs = new Map(houses.map((h) => [h.id, h]));
    return wrap(people.flatMap((p) => {
      const h = hs.get(p.householdId), md = mdOf(p);
      return ["BEGIN:VCARD", "VERSION:3.0", `FN:${E(p.displayName)}`, `N:${E(p.displayName)};;;;`,
        ...(p.kana ? [`SORT-STRING:${E(p.kana)}`] : []),
        ...(md ? [p.birthDate ? `BDAY:${p.birthDate}` : `BDAY;X-APPLE-OMIT-YEAR=1604:1604-${md}`] : []),
        ...(h ? [`ORG:${E(h.name)}`, ...(h.address ? [`ADR:;;${E(h.address)};;;;`] : [])] : []), "END:VCARD"];
    }));
  }

  /** ふりがな：X-PHONETIC-LAST/FIRST-NAME（姓＋名）、無ければ SORT-STRING。 */
  function kanaOf(f, un) {
    const ph = ["X-PHONETIC-LAST-NAME", "X-PHONETIC-FIRST-NAME"].map((k) => (f[k] ? un(f[k].v).trim() : "")).join("");
    return ph || (f["SORT-STRING"] ? un(f["SORT-STRING"].v).trim() : "");
  }

  /** .vcf の字 → [{ displayName, kana, birth }]。名前の無い札は捨てる。 */
  function parseVcf(text) {
    const un = (s) => s.replace(/\\([nN,;\\])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));
    const out = [];
    for (const card of String(text).replace(/\r?\n[ \t]/g, "").split(/BEGIN:VCARD/i).slice(1)) {
      const f = {}, tel = [];
      for (const ln of card.split(/\r?\n/)) {
        const m = /^(?:[\w-]+\.)?([A-Za-z-]+)((?:;[^:]*)?):(.*)$/.exec(ln);
        /* 電話は携帯を先に。 */
        if (m && m[1].toUpperCase() === "TEL") tel[/CELL|IPHONE/i.test(m[2]) ? "unshift" : "push"](m[3].replace(/^tel:/i, "").trim());
        if (m && !f[m[1].toUpperCase()]) f[m[1].toUpperCase()] = { v: m[3], omit: /OMIT-YEAR/i.test(m[2]) };
      }
      const name = f.FN ? un(f.FN.v).trim() : "";
      if (!name) continue;
      let b = f.BDAY ? f.BDAY.v.replace(/^--/, "") : "";
      if (f.BDAY && (f.BDAY.omit || /^1604/.test(b))) b = b.replace(/^\d{4}-?/, "");
      if (/^\d{4}$/.test(b)) b = `${b.slice(0, 2)}/${b.slice(2)}`;
      const bd = b;
      const contacts = [["tel", tel.find(Boolean)], ["mail", f.EMAIL && un(f.EMAIL.v).trim()]].filter((c) => c[1]).map(([kind, value]) => ({ kind, value }));
      out.push({ displayName: name, kana: kanaOf(f, un), birth: KN.social.parseBirth(bd), ...(contacts.length ? { contacts } : {}) });
    }
    return out;
  }

  /** 名前の字 → 名前の列。改行・「、」「,」で切る（空白では切らない）。 */
  const splitNames = (s) => String(s || "").split(/[\n\r、,，]/).map((x) => x.trim()).filter(Boolean);

  /** 人をまとめて入れる紙：名前を書く／貼る・連絡先（.vcf）から → 家・グループの札を一度 → 並びから外せる → 一括追加（元に戻す）。
      同じ名の人が居る行は「登録済み」で足さず、「別の人」を押した分だけ足す（黙って落とさない・二人にしない）。連絡先の無い人には、電話とメールだけ足せる
      （ほかの欄は書き換えない）。pick＝開いてすぐ連絡先を選ぶ。 */
  function bulkSheet({ pick } = {}) {
    const S = KN.screens.social, ui = KN.ui;
    const same = new Map(), P0 = live("people"), X0 = KN.socialSame.kit();
    /** 同じ名の、居る人たち（名前ごとに一度だけ照らす）。 */
    const twins = (c) => { const k = c.displayName; if (!same.has(k)) same.set(k, KN.social.sameAs(P0, c).map((x) => x.x)); return same.get(k); };
    /* 連絡先の無い、居る人（同じ名が一人だけ）。 */
    const lacks = (c) => { const ps = c.contacts ? twins(c) : []; return ps.length === 1 && !(ps[0].contacts || []).length ? ps[0] : null; };
    let typed = [], vcf = [], where = null, grp = null;
    const dropped = new Set(), other = new Set(), box = S.madeBox();
    /** 足す（new）・居る人へ連絡先だけ（reach）・居るので足さない（same）。 */
    const wayOf = (c) => (!twins(c).length || other.has(c.displayName) ? "new" : lacks(c) ? "reach" : "same");
    const gs = [...new Set(live("people").flatMap((p) => (Array.isArray(p.groups) ? p.groups : [])))].map((g) => ({ id: g, label: g }));
    const body = node(html`<div class="sc-bulk">
      <label class="field"><span class="field-label">名前</span><textarea class="textarea is-ruled js-names" rows="5" autocomplete="off"></textarea></label>
      <div class="field"><button type="button" class="btn btn-soft js-vcf">${icon("upload")}連絡先から追加</button></div>
      <div class="field js-house"><span class="field-label">どこの人</span><div class="js-hh"></div></div>
      <div class="field js-grp"><span class="field-label">グループ</span><div class="js-gg"></div></div>
      <ul class="rows js-list" hidden></ul>
    </div>`);
    const foot = node(html`<div class="sheet-foot"><button type="button" class="btn btn-soft js-cancel">キャンセル</button><button type="button" class="btn btn-primary js-ok">0人を追加</button></div>`);
    const $ = (q) => body.querySelector(q), okBtn = foot.querySelector(".js-ok");
    const rows = () => {
      const seen = new Set();
      return [...typed.map((n) => ({ displayName: n })), ...vcf].filter((c) => {
        const k = c.displayName;
        if (dropped.has(k) || seen.has(k)) return false;
        seen.add(k); return true;
      });
    };
    function paint() {
      const list = rows(), ul = $(".js-list");
      ul.hidden = !list.length;
      ul.replaceChildren(...list.map((c) => {
        const way = wayOf(c), tw = twins(c), sub = way === "reach" ? "連絡先を追加" : way === "same" ? `登録済み：${tw[0].displayName}（${KN.socialSame.sayOf("people", tw[0], X0)}）` : "";
        const li = node(html`<li class="row sc-row" data-way="${way}"><span class="row-main">${c.displayName}${sub ? html`<span class="row-sub">${sub}</span>` : ""}</span>${tw.length ? html`<button type="button" class="chip js-other" aria-pressed="${String(way === "new")}">別の人</button>` : ""}<button type="button" class="icon-btn js-x" aria-label="${c.displayName}を外す">${icon("close")}</button></li>`);
        if (tw.length) li.querySelector(".js-other").addEventListener("click", () => { if (!other.delete(c.displayName)) other.add(c.displayName); KN.motion.fire("select"); paint(); });
        li.querySelector(".js-x").addEventListener("click", () => { dropped.add(c.displayName); KN.motion.fire("select"); paint(); });
        return li;
      }));
      const n = list.filter((c) => wayOf(c) !== "same").length;
      okBtn.textContent = `${n}人を追加`;
      okBtn.disabled = !n;
    }
    KN.socialSame.placeChips($(".js-hh"), () => where, (v) => { where = v; });
    S.pickChips($(".js-gg"), gs, () => grp, (v) => { grp = v; }, true,
      { what: "グループ", make: (name) => ({ id: name, label: name }) });
    $(".js-names").addEventListener("input", (e) => { typed = splitNames(e.target.value); paint(); });
    const choose = () => {
      const inp = node(html`<input type="file" accept=".vcf,text/vcard,text/x-vcard" hidden>`);
      document.body.append(inp);
      inp.addEventListener("change", async () => {
        const file = inp.files[0];
        inp.remove();
        if (!file) return;
        const got = parseVcf(await file.text());
        vcf = [...vcf, ...got];
        got.forEach((c) => dropped.delete(c.displayName));
        if (!rows().some((c) => wayOf(c) !== "same")) ui.toast("追加する人はいません");
        paint();
      });
      inp.click();
    };
    $(".js-vcf").addEventListener("click", choose);
    let saved = false;
    const h = ui.sheet({ title: "複数人を追加", content: body, footer: foot, guard: true, onClose: () => box.end(saved) });
    foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
    okBtn.addEventListener("click", () => {
      const list = rows().map((c) => [wayOf(c), c]).filter((x) => x[0] !== "same");
      if (!list.length) return;
      saved = true;
      h.close();
      const old = list.filter((x) => x[0] === "reach").map(([, c]) => [lacks(c), c]);
      old.forEach(([p, c]) => L().update("people", p.id, { contacts: c.contacts }));
      const ids = list.filter((x) => x[0] === "new").map(([, c]) => L().add("people", { displayName: c.displayName, ...(c.kana ? { kana: c.kana } : {}), ...(c.birth || {}), ...(c.contacts ? { contacts: c.contacts } : {}),
        ...KN.socialSame.placeRec(where, true), ...(grp ? { groups: [grp] } : {}), ...(twins(c).length ? { notSame: twins(c).map((p) => p.id) } : {}) }).id);
      KN.motion.fire("save");
      ui.toast(ids.length ? `${ids.length}人を追加しました` : "連絡先を追加しました", { action: { label: "元に戻す", onClick: () => { ids.forEach((id) => L().remove("people", id)); box.drop(); old.forEach(([p]) => L().update("people", p.id, { contacts: [] })); } } });
    });
    paint();
    if (pick) choose();
    return h;
  }

  /** 設定「連絡先から取り込む」：同じ紙を開き、すぐ連絡先を選ぶ。 */
  const importVcf = () => bulkSheet({ pick: true });

  /* ---------------- 知らせ：notify.js の tick から。1日1回・3件まで・静かな時間は鳴らさない ---------------- */
  const quiet = (q, now) => Array.isArray(q) && q.length === 2 && q[0] !== q[1]
    && (q[0] < q[1] ? now >= q[0] && now < q[1] : now >= q[0] || now < q[1]);

  function ring(show) {
    const st = L().settings(), today = KN.util.todayKey();
    if (st.socialNotify === false || st.lastRung === today || !live("people").length && !live("gifts").length) return;
    const d = new Date(), now = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    if (quiet(st.quietHours, now)) return;
    if (KN.todoPast && !KN.todoPast.settled()) return;   // 前に済ませた用事（連絡の目安が数える）が棚から届くまで待つ。次の tick で
    /* 今日の自分の予定（時刻の来たものは、時刻の知らせが言う）→ 期限の近い用事。季節・手続きと、日時を決めて daily に入れたものは鳴らさない。 */
    const R = KN.socialRules, G = KN.socialLog, own = G.future(today).filter((x) => x.date === today && !(x.kind !== "trip" && KN.util.isTime(x.rec.time) && x.rec.time <= now)).map((x) => ({ title: G.say(x, G.kit(), true).title }));
    const list = [...own, ...R.alertsOf(R.suggestionsOf(KN.screens.social.ruleCtx(), today), today).filter((s) => !s.todoId && !KN.socialView.quiet(s))];
    if (!list.length) return;
    L().setSettings({ lastRung: today });
    const more = list.length > 3 ? `\nほか${list.length - 3}件` : "";
    show(`social ${list.length}件`, list.slice(0, 3).map((s) => s.title).join("\n") + more, "kn-social", [], "social");
  }

  KN.socialIo = { icsText, vcfText, parseVcf, importVcf, bulkSheet, splitNames, ring, quiet, put };
})();
