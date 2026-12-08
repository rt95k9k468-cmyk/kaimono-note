/* =========================================================
   くらしノート — settings screen：social の行（地域・今日の件数・静かな時間・見直し・段階・書き出し）
   土台（紙の重なり・行の部品・PAGES）は screen-settings.js。分け方は docs/settings.md の「ファイルの分け方」。
   値は KN.store.social.settings（端末だけ。docs/social/data.md）。計画は docs/social/PLAN.md §2.10。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const S = KN.settingsParts;
  const { card, head, navRow, switchRow, pickRow, timeRow, choose } = S;
  const L = () => KN.store.social;

  /* 地域は PLAN.md §4 の Region。知らない値（新しい版が書いた）はそのまま見せ、書き換えない。 */
  const REGIONS = ["北海道", "東北", "関東", "北陸", "東海", "関西", "中国", "四国", "九州", "沖縄"];
  const WEEK = ["日", "月", "火", "水", "木", "金", "土"];
  const PRIVACY = [
    { id: 1, label: "実名" },
    { id: 2, label: "呼び名" },
    { id: 3, label: "続柄だけ" },
  ];
  const IO = () => KN.socialIo;
  const QUIET = ["22:00", "07:00"];   // 静かな時間を入れたときの既定

  /* 書くだけ。出ている設定の紙は app.js の subscribe が組み直す（自分で render しない。docs/traps.md）。 */
  const put = (patch) => { L().setSettings(patch); KN.motion.fire("select"); };

  /** social の一枚（根っこの入口「social」の先）。 */
  function socialPageRows() {
    const s = L().settings();
    const q = Array.isArray(s.quietHours) && s.quietHours.length === 2 ? s.quietHours : null;
    const pv = PRIVACY.find((p) => p.id === s.privacyDefault) || PRIVACY[1];
    return [
      card(navRow({ ico: "house", title: "家族の基本", onTap: () => KN.screens.social.family() })),
      card(
        pickRow({
          title: "地域", value: s.region || "",
          onTap: () => choose({ title: "地域", value: s.region, options: REGIONS.map((r) => ({ id: r, label: r })),
            onPick: (id) => put({ region: id }) }),
        }),
        pickRow({
          title: "今日に出す件数", value: `${s.todayLimit}件`,
          onTap: () => choose({ title: "今日に出す件数", value: s.todayLimit,
            options: [1, 2, 3, 4, 5].map((n) => ({ id: n, label: `${n}件` })), onPick: (id) => put({ todayLimit: id }) }),
        })
      ),
      head("静かな時間"),
      card(
        switchRow({ title: "期限を知らせる", on: s.socialNotify !== false, onTap: (on) => put({ socialNotify: on }) }),
        switchRow({ title: "静かな時間", on: !!q, onTap: (on) => put({ quietHours: on ? QUIET.slice() : null }) }),
        q ? timeRow({ title: "始まり", value: q[0], onPick: (v) => put({ quietHours: [v, q[1]] }) }) : null,
        q ? timeRow({ title: "終わり", value: q[1], onPick: (v) => put({ quietHours: [q[0], v] }) }) : null
      ),
      head("見直し"),
      card(
        pickRow({
          title: "曜日", value: `${WEEK[s.weeklyReview.weekday] || "日"}曜`,
          onTap: () => choose({ title: "見直しの曜日", value: s.weeklyReview.weekday,
            options: WEEK.map((w, i) => ({ id: i, label: `${w}曜` })),
            onPick: (id) => put({ weeklyReview: { ...s.weeklyReview, weekday: id } }) }),
        }),
        timeRow({ title: "時刻", value: s.weeklyReview.time,
          onPick: (v) => put({ weeklyReview: { ...s.weeklyReview, time: v } }) })
      ),
      head("AI に渡すとき"),
      card(
        pickRow({
          title: "名前の出し方", value: pv.label,
          onTap: () => choose({ title: "名前の出し方", value: pv.id, options: PRIVACY,
            onPick: (id) => put({ privacyDefault: id }) }),
        }),
        switchRow({ title: "季節のひとこと", on: s.seasonalTips !== false, onTap: (on) => put({ seasonalTips: on }) })
      ),
      head("行を払う"),
      card(switchRow({ title: "右＝済・左＝あとで", on: s.swipeAct !== false, onTap: (on) => put({ swipeAct: on }) })),
      head("daily"),
      card(switchRow({ title: "週・月に重ねる", on: s.dailyOverlay !== false, onTap: (on) => put({ dailyOverlay: on }) })),
      head("書き出し"),
      card(
        navRow({ ico: "download", title: "social を書き出す", sub: "JSON", onTap: exportSocial }),
        navRow({ ico: "download", title: "暦", sub: "ICS", onTap: () => IO().put(IO().icsText(KN.screens.social.ruleCtx(), KN.util.todayKey()), `kurashi-social-${KN.util.todayKey()}.ics`, "text/calendar") }),
        navRow({ ico: "download", title: "連絡先", sub: "VCF", onTap: () => IO().put(IO().vcfText(KN.store.social.list("people"), KN.store.social.list("households")), `kurashi-social-${KN.util.todayKey()}.vcf`, "text/vcard") })
      ),
      head("読み込み"),
      card(navRow({ ico: "upload", title: "連絡先から読み込む", sub: "VCF", onTap: () => IO().importVcf() })),
    ];
  }

  /* social の入れ物を丸ごと一つの JSON に（消した印の一件も。戻すときに要る）。全体の控え・取り込みは「出し入れ」。 */
  function exportSocial() {
    const s = KN.store.get();
    const text = JSON.stringify({ app: "kurashi-note", kind: "social", exportedAt: new Date().toISOString(),
      social: s.social }, null, 2);
    const blob = new Blob([text], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kurashi-social-${KN.util.todayKey()}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    KN.ui.toast("書き出しました");
  }

  Object.assign(S, { socialPageRows, exportSocial });
})();
