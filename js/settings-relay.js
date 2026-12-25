/* =========================================================
   くらしノート — settings screen：中継所
   土台（紙の重なり・行の部品・PAGES）は screen-settings.js。分け方は
   docs/settings.md の「ファイルの分け方」。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node } = KN.util;
  const S = KN.settingsParts;
  const { back, go, TINT, card, head, foot, more, navRow, dangerRow, render, copyText, fieldCard } = S;

  /* ---------------- 中継所 ----------------

     二枚：**中継所**（いま建っているか・確かめる・名前）と、「›」の先の**建てかた**（①〜③）
     ——建てた人が開くのは確かめる・
     名前を直すときで、手順書は要らない。名前は手順ではなく**設定**なので、状態の紙に置く。

     残す言葉は「押して何が起きるか分からないこと」と「つまずいたときの逃げ道」
     だけ（安心させる言い回しは置かない）。

     **中継所URLには触れません。** 読むのは `KN.healthRelay` だけで、
     ここは欄に出して預かるだけ（このファイルから fetch もしない）。 */

  /* 道（合言葉）は、作ってから②で貼り、③でつなぐまで持ち歩きます。紙が
     組み直されても消えないように、**紙の外**に置きます——中継所を覗く拍
     （1〜5分ごと）で store が動くと、紙はそのつど組み直されるので。 */
  let relayPath = "";
  /* 確かめた結果も同じ理由でここに。 */
  let relayTest = null;

  const relayBad = (v) => v && !/^https:\/\//.test(v);

  function relayRows() {
    const url = KN.healthRelay.url();
    const on = KN.healthRelay.configured();

    /* 確かめた結果。**紙の外に持っている**ので、覗く拍で組み直されても
       消えません。 */
    const result = node(html`<div class="js-relay-out"></div>`);
    /* late：確かめ終えたとき。そのあいだに紙が組み直されていれば（待っていた便を取り込むと store が動く）、
       この札はもう外れているので、いま見えている札へ（外れた札に描くと、画面は「確かめています…」のまま）。 */
    const paintResult = (late) => {
      const host = late && !result.isConnected ? document.querySelector(".js-relay-out") || result : result;
      host.innerHTML = "";
      if (!relayTest) return host;
      host.append(node(html`
        <div class="set-card is-pad">
          <div class="diet-read">
            ${KN.util.raw((relayTest.steps || []).map((st) => `
              <div class="diet-read-row">
                <span class="diet-read-name">${st.ok ? "✓" : "✗"} ${KN.util.escapeHtml(st.name)}</span>
                <span class="diet-read-day">${KN.util.escapeHtml(st.detail)}</span>
              </div>`).join(""))}
          </div>
          <p class="set-foot is-flush" style="margin-top:8px">${relayTest.message}</p>
        </div>
      `));
      return host;
    };
    paintResult();

    /* URL が無いあいだは薄く。押せば先にすることを知らせる。 */
    const verify = navRow({
      ico: "check", tint: TINT.sync, title: "接続を確認", off: !on, act: true,
      onTap: () => {
        const v = KN.healthRelay.url();
        if (!v) { KN.ui.toast("先に「設置方法」で URL を設定してください"); return; }
        relayTest = { message: "確認しています…", steps: [] };
        paintResult();
        KN.healthRelay.selfTest(v).then((r) => {
          relayTest = { message: r.message, steps: r.steps || [] };
          const shown = paintResult(true);
          /* 届いた、という出来事。**`success` はここまで一度も呼ばれて
             いませんでした**——用意してあるのに誰も鳴らさない名前でした。
             うまくいったと言うべき場所で、かつ絵の当たる相手（結果の札）が
             いるのは、ここです。 */
          if (r.ok) KN.motion.fire("success", shown.firstElementChild);
          if (r.ok && KN.screens.diet) KN.screens.diet.render();
        }).catch((err) => {
          relayTest = { message: "確認できませんでした（" + (err && err.message || err) + "）", steps: [] };
          paintResult(true);
        });
      },
    });

    return [
      fieldCard({
        label: html`中継<wbr>サーバー<wbr>の URL`, value: url,
        placeholder: "https://…workers.dev/kn-…",
        onSave: (v, f) => {
          if (relayBad(v)) { KN.ui.toast("https:// で始まる URL を入力してください"); return; }
          /* **空にしても外しません。** ここは合言葉を含んだURLで、消すと
             Cloudflare を見に行かないと戻せません。外すのは下の行から。 */
          if (!v) { f.value = KN.healthRelay.url(); return; }
          KN.healthRelay.setUrl(v);
          render();
          KN.ui.toast("中継サーバーを設定しました");
        },
      }),
      card(verify),
      result,
      fieldCard({
        label: html`ショート<wbr>カットの<wbr>名前`, value: KN.healthRelay.shortcutName(),
        placeholder: "くらしノート健康",
        onSave: (v) => { KN.healthRelay.setShortcutName(v); KN.ui.toast(v ? "保存しました" : "削除しました"); },
      }),
      foot("health の「◯:◯◯ 時点」をタップすると実行されます。ショートカットの名前は正確に入力してください。"),
      /* Siri から買うものへ。置き先は中継所のURLに ?slot=add を足した
         もので、組み立ては KN.healthRelay がします（ここは渡すだけ）。 */
      on ? card(navRow({
        ico: "copy", tint: TINT.sub, title: "Siri 用の URL をコピー", act: true,
        onTap: () => copyText(KN.healthRelay.inboxUrl(), "Siri 用の URL"),
      })) : null,
      on ? more("Siri 用ショートカットの作り方", "ショートカットに「入力を要求」「URLの内容を取得」の順でアクションを追加し、コピーした URL を設定します（方法：POST、本文を要求：ファイル、ファイル：入力）。名前を「買うものに追加」にすると、「Hey Siri、買うものに追加」と話しかけて追加できます。複数ある場合は「牛乳、卵」のように区切ってください。") : null,
      card(navRow({
        ico: "route", tint: TINT.relay, title: "設置方法",
        onTap: () => go("relayHow"),
      })),
      on ? card(dangerRow({
        ico: "close", title: "中継サーバーの設定を削除",
        onTap: async () => {
          const ok = await KN.ui.confirm({
            title: "中継サーバーの設定を削除しますか？",
            message: "削除したあとにこの URL を確認するには、Cloudflare の管理画面を開く必要があります。先に控えておいてください。",
            okLabel: "削除", danger: true,
          });
          if (!ok) return;
          KN.healthRelay.setUrl("");
          relayTest = null;
          render();
          KN.ui.toast("削除しました");
        },
      })) : null,
    ];
  }

  /* 「Cloudflareに置く」の行き先。リポジトリの relay/ を指します——
     Cloudflare がそこの wrangler.jsonc を読んで、置き場を作り、
     .dev.vars.example を見て合言葉を尋ねてきます。 */
  const DEPLOY_URL = "https://deploy.workers.cloudflare.com/?url="
    + "https://github.com/rt95k9k468-cmyk/kaimono-note/tree/main/relay";

  /* ---------------- 建てかた（三段目） ----------------

     iPhoneだけで建てるときの難所は二つ：90行のコードをクリップボードに載せる（だから「コードをコ
     ピー」の一つボタン）、
     当てられない合言葉を作る（openssl は無く、人の思いつく字は適当ではない。だからアプリが作る）。
     残りは貼るだけ。
     確かめると名前は設定なので、一つ手前の紙にある。 */
  function relayHowRows() {
    const pathCard = node(html`
      <div class="set-card is-pad">
        <div class="diet-relaykey">
          <code class="js-path">${relayPath || "（未作成）"}</code>
        </div>
        <div class="btn-row mt-2">
          <button type="button" class="btn btn-soft js-newpath grow">合言葉を作成</button>
          <button type="button" class="btn btn-soft js-copypath grow">合言葉をコピー</button>
        </div>
      </div>
    `);
    const label = pathCard.querySelector(".js-path");
    pathCard.querySelector(".js-newpath").addEventListener("click", () => {
      relayPath = KN.healthRelay.makePath();
      label.textContent = relayPath;
      copyText(relayPath, "合言葉");
    });
    pathCard.querySelector(".js-copypath").addEventListener("click", () => {
      if (!relayPath) { KN.ui.toast("先に「合言葉を作成」をタップしてください"); return; }
      copyText(relayPath, "合言葉");
    });

    const deployCard = node(html`
      <div class="set-card is-pad">
        <a class="btn btn-primary btn-block js-deploy"
           href="${DEPLOY_URL}" target="_blank" rel="noopener">Cloudflare に設置</a>
        <ol class="diet-steps mt-3">
          <li>Cloudflare に登録します（クレジットカード不要）</li>
          <li>GitHub との連携画面が表示されたら、許可します</li>
          <li><b>RELAY_PATH</b> の入力を求められたら、①でコピーした合言葉を<b>ペースト</b>します</li>
          <li><b>Deploy</b>（Create and deploy）をタップします</li>
        </ol>
      </div>
    `);

    const joinCard = node(html`
      <div class="set-card is-pad">
        <label class="field">
          <span class="field-label">Worker<wbr>の URL</span>
          <input class="input js-base" inputmode="url" enterkeyhint="done" autocapitalize="off" spellcheck="false"
                 placeholder="https://kurashi-relay.あなた.workers.dev">
        </label>
        <button type="button" class="btn btn-primary btn-block js-join mt-3">
          合言葉を付けて保存
        </button>
      </div>
    `);
    joinCard.querySelector(".js-join").addEventListener("click", () => {
      const base = joinCard.querySelector(".js-base").value.trim();
      if (!base) { KN.ui.toast("Worker の URL を貼り付けてください"); return; }
      if (relayBad(base)) { KN.ui.toast("https:// で始まる URL を入力してください"); return; }
      if (!relayPath && !/\/\S/.test(base.replace(/^https:\/\/[^/]+/, ""))) {
        KN.ui.toast("先に「合言葉を作成」をタップしてください"); return;
      }
      KN.healthRelay.setUrl(KN.healthRelay.joinUrl(base, relayPath));
      /* つないだら、ここで終わりです。**一つ手前へ返します**——次にすること
         （確かめる）はあちらにあるので、戻る道を探させません。 */
      back();
      KN.ui.toast("設定しました。「接続を確認」をタップしてください");
    });

    const codeCard = card(navRow({
      ico: "copy", tint: TINT.sub, title: "中継サーバーのコードをコピー", act: true,
      onTap: () => copyText(KN.relayCode, "コード"),
    }));

    return [
      foot("iPhone の Safari だけで設置できます（無料）。"),
      head("① 合言葉を作成"),
      pathCard,
      foot("合言葉は、ほかの人に見せないでください。"),
      head("② 中継サーバーを設置"),
      deployCard,
      /* 逃げ道は一段にまとめます。三つに割ると、どれも同じ重さの手順に
         見えて、**まっすぐ進める人にも三段ぶん読ませる**ことになります。 */
      more("うまくいかないとき", "RELAY_PATH の入力を求められなかった場合は、設置後に Settings → Variables and Secrets → Add を開き、Type を Secret、名前を RELAY_PATH にして Deploy をタップします。設置画面が表示されない場合は、Create → Import a repository で kaimono-note を選び、Root directory に relay と入力します。保存領域（KV）が作成されなかった場合のみ、Storage & Databases → KV で作成し、Settings → Bindings で MAIL に割り当てます。"),
      codeCard,
      foot("設置済みの場合も、コードを貼り直すと更新できます（URL は変わりません）。"),
      head("③ URL を設定"),
      joinCard,
      foot("「…workers.dev」を貼り付けると、末尾に①の合言葉が付きます。"),
      more("ショートカットを3つ以上使うとき", "URL の末尾に ?slot=名前 を付けます（例：?slot=weight）。付けないと、同じ形式のデータが上書きされます。"),
    ];
  }

  Object.assign(S, { relayRows, relayHowRows });
})();
