/* =========================================================
   くらしノート — social の出し入れと知らせ（docs/social/PLAN.md Phase 10）
   書き出し：暦（.ics）・連絡先（.vcf）。読み込み：.vcf から人を追加（追加だけ・既存は書き換えない・元に戻せる）。
   知らせ：開いているあいだ／戻ったときに、期限の近い提案を1日1回・3件まで。静かな時間は鳴らさない。
   どこにも送らない。個人の配慮事項は書き出さない。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node } = KN.util;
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

  /* ---------------- 暦（.ics）：提案の期限・誕生日・結婚記念日。終日。 ---------------- */
  function icsText(ctx, today) {
    const E = KN.ics.esc, stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
    const out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//kurashi-note//ja", "CALSCALE:GREGORIAN"];
    const ev = (uid, day, title, rr, memo) => out.push("BEGIN:VEVENT", `UID:${E(uid)}@kurashi`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${day.replace(/-/g, "")}`, ...(rr ? ["RRULE:FREQ=YEARLY"] : []), `SUMMARY:${E(title)}`,
      ...(memo ? [`DESCRIPTION:${E(memo)}`] : []), "END:VEVENT");
    for (const s of KN.socialRules.suggestionsOf(ctx, today, { all: true })) {
      if (s.dueDate) ev(`s-${s.key}`, s.dueDate, s.title, false, s.startDate && s.startDate < s.dueDate ? `準備は ${s.startDate} から` : "");
    }
    for (const p of live("people")) {
      const md = p.deathDate ? null : mdOf(p);
      if (md) ev(`b-${p.id}`, `${(p.birthDate || today).slice(0, 4)}-${md}`, `${p.displayName}の誕生日`, true);
    }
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

  /** .vcf の字 → [{ displayName, kana, birth }]。名前の無い札は捨てる。 */
  function parseVcf(text) {
    const un = (s) => s.replace(/\\([nN,;\\])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));
    const out = [];
    for (const card of String(text).replace(/\r?\n[ \t]/g, "").split(/BEGIN:VCARD/i).slice(1)) {
      const f = {};
      for (const ln of card.split(/\r?\n/)) {
        const m = /^([A-Za-z-]+)((?:;[^:]*)?):(.*)$/.exec(ln);
        if (m && !f[m[1].toUpperCase()]) f[m[1].toUpperCase()] = { v: m[3], omit: /OMIT-YEAR/i.test(m[2]) };
      }
      const name = f.FN ? un(f.FN.v).trim() : "";
      if (!name) continue;
      let b = f.BDAY ? f.BDAY.v.replace(/^--/, "") : "";
      if (f.BDAY && (f.BDAY.omit || /^1604/.test(b))) b = b.replace(/^\d{4}-?/, "");
      if (/^\d{4}$/.test(b)) b = `${b.slice(0, 2)}/${b.slice(2)}`;
      const bd = b;
      out.push({ displayName: name, kana: f["SORT-STRING"] ? un(f["SORT-STRING"].v).trim() : "", birth: KN.social.parseBirth(bd) });
    }
    return out;
  }

  /** 読み込みの紙：選んだ .vcf のうち、まだ居ない名前だけを並べて追加（既存は触らない）。 */
  function importVcf() {
    const inp = node(html`<input type="file" accept=".vcf,text/vcard,text/x-vcard" hidden>`);
    document.body.append(inp);
    inp.addEventListener("change", async () => {
      const file = inp.files[0];
      inp.remove();
      if (!file) return;
      const have = new Set(live("people").flatMap((p) => [p.displayName, ...(p.aliases || [])]));
      const fresh = parseVcf(await file.text()).filter((c, i, a) => !have.has(c.displayName) && a.findIndex((x) => x.displayName === c.displayName) === i);
      if (!fresh.length) return KN.ui.toast("追加する人はいません");
      const body = node(html`<ul class="card sc-rows"></ul>`);
      fresh.forEach((c) => body.append(node(html`<li class="sc-row">${c.displayName}</li>`)));
      const foot = node(html`<div class="sheet-foot"><button type="button" class="btn btn-soft js-cancel">やめる</button><button type="button" class="btn btn-primary js-ok">${`${fresh.length}人を追加`}</button></div>`);
      const h = KN.ui.sheet({ title: "連絡先から", content: body, footer: foot, guard: true });
      foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
      foot.querySelector(".js-ok").addEventListener("click", () => {
        h.close();
        const ids = fresh.map((c) => L().add("people", { displayName: c.displayName, kana: c.kana || undefined, ...(c.birth || {}) }).id);
        KN.motion.fire("save");
        KN.ui.toast(`${ids.length}人を追加しました`, { action: { label: "元に戻す", onClick: () => ids.forEach((id) => L().remove("people", id)) } });
      });
    });
    inp.click();
  }

  /* ---------------- 知らせ：notify.js の tick から。1日1回・3件まで・静かな時間は鳴らさない ---------------- */
  const quiet = (q, now) => Array.isArray(q) && q.length === 2 && q[0] !== q[1]
    && (q[0] < q[1] ? now >= q[0] && now < q[1] : now >= q[0] || now < q[1]);

  function ring(show) {
    const st = L().settings(), today = KN.util.todayKey();
    if (st.socialNotify === false || st.lastRung === today || !live("people").length && !live("gifts").length) return;
    const d = new Date(), now = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    if (quiet(st.quietHours, now)) return;
    const R = KN.socialRules, list = R.alertsOf(R.suggestionsOf(KN.screens.social.ruleCtx(), today), today);
    if (!list.length) return;
    L().setSettings({ lastRung: today });
    const more = list.length > 3 ? `\nほか${list.length - 3}件` : "";
    show(`social ${list.length}件`, list.slice(0, 3).map((s) => s.title).join("\n") + more, "kn-social", [], "social");
  }

  KN.socialIo = { icsText, vcfText, parseVcf, importVcf, ring, quiet, put };
})();
