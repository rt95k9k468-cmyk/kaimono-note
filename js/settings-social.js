/* 設定の social の行（docs/settings.md・docs/social/PLAN.md §2.10）。値は KN.store.social.settings（端末だけ）。 */
(function () {
  "use strict";

  const KN = window.KN;
  const S = KN.settingsParts;
  const { card, head, navRow, switchRow, pickRow, timeRow, choose } = S;
  const L = () => KN.store.social;

  const PRIVACY = [
    { id: 1, label: "実名" },
    { id: 2, label: "呼び名" },
    { id: 3, label: "続柄のみ" },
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
      card(navRow({ ico: "house", title: "家族の基本情報", onTap: () => KN.screens.social.family() })),
      head("通知"),
      card(
        switchRow({ title: "期限を通知", on: s.socialNotify !== false, onTap: (on) => put({ socialNotify: on }) }),
        switchRow({ title: "通知しない時間帯", on: !!q, onTap: (on) => put({ quietHours: on ? QUIET.slice() : null }) }),
        q ? timeRow({ title: "開始", value: q[0], onPick: (v) => put({ quietHours: [v, q[1]] }) }) : null,
        q ? timeRow({ title: "終了", value: q[1], onPick: (v) => put({ quietHours: [q[0], v] }) }) : null
      ),
      head("AI に渡す内容"),
      card(
        pickRow({
          title: "名前の表記", value: pv.label,
          onTap: () => choose({ title: "名前の表記", value: pv.id, options: PRIVACY,
            onPick: (id) => put({ privacyDefault: id }) }),
        }),
        /* AI のプロジェクトに一度だけ貼る（毎回のブリーフの代わり。docs/social/screen.md「AI」）。 */
        navRow({ ico: "copy", title: "基本の指示文をコピー", onTap: async () => {
          const text = KN.socialAi.standing({ people: L().list("people"), households: L().list("households"), lists: KN.socialOps.listNames() }, { level: pv.id });
          const ok = await KN.util.copy(text, { show: true });
          KN.ui.toast(ok ? "コピーしました" : "文字を選択しました。コピーしてください");
        } })
      ),
      head("人物の表示"),
      card(switchRow({ title: "写真を表示しない", on: s.hidePhotos === true, onTap: (on) => put({ hidePhotos: on }) }),
        switchRow({ title: "名前を続柄で表示", on: s.maskNames === true, onTap: (on) => put({ maskNames: on }) })),
      head("スワイプ操作"),
      card(switchRow({ title: "右で完了、左で「あとで」", on: s.swipeAct !== false, onTap: (on) => put({ swipeAct: on }) })),
      head("daily"),
      card(
        pickRow({
          title: "「今日」に表示する件数", value: `${s.todayLimit}件`,
          onTap: () => choose({ title: "「今日」に表示する件数", value: s.todayLimit,
            options: [1, 2, 3, 4, 5].map((n) => ({ id: n, label: `${n}件` })), onPick: (id) => put({ todayLimit: id }) }),
        }),
        switchRow({ title: "週・月にも表示", on: s.dailyOverlay !== false, onTap: (on) => put({ dailyOverlay: on }) })
      ),
      head("書き出し"),
      card(
        ...OUT.map((o) => navRow({ ico: "download", title: o.title, sub: o.sub, onTap: o.run }))
      ),
      head("取り込み"),
      card(navRow({ ico: "upload", title: "連絡先から取り込む", sub: "VCF", onTap: () => IO().importVcf() })),
    ];
  }

  /* 書き出しの三つ（social のその他「書き出し」も同じ）。 */
  const OUT = KN.socialOut = [{ title: "social を書き出す", sub: "JSON", run: () => exportSocial() },
    { title: "カレンダー", sub: "ICS", run: () => IO().put(IO().icsText(KN.screens.social.ruleCtx(), KN.util.todayKey()), `kurashi-social-${KN.util.todayKey()}.ics`, "text/calendar") },
    { title: "連絡先", sub: "VCF", run: () => IO().put(IO().vcfText(KN.store.social.list("people"), KN.store.social.list("households")), `kurashi-social-${KN.util.todayKey()}.vcf`, "text/vcard") }];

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
