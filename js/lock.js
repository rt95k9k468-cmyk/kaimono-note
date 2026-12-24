/* =========================================================
   くらしノート — daily とノートの鍵

   **表で弾くだけの鍵です。中身は暗号にしません。** 端末を手に取った人が
   daily とノートを開けないようにするもので、記録そのもの（localStorage・
   バックアップ・日記の写し）には一切触れません。だから鍵をなくしても、
   消えるものはありません。

   - 開けかたは二つ。この端末の **Face ID / Touch ID / Windows Hello**
     （WebAuthn。顔が合わなければ iPhone 純正のパスコードの画面が出る）が主で、
     アプリの**番号**（4桁か6桁。必ずある）は予備。Face ID を登録していれば、
     番号の鍵盤は「番号」を押すまで畳んでおきます。
   - 番号は PBKDF2 で崩した形だけを `settings.lock` に置きます。
     設定なので、バックアップに乗って別の端末へも行きます。
   - Face ID の鍵は**端末ごと**なので state に置かず、この端末の
     localStorage（`DEV_KEY`）にだけ置きます。バックアップには乗りません。
   - 裏へ回ったら閉じます（`visibilitychange` / `pagehide`）。猶予
     （`settings.lockGrace`、秒。無ければ 0＝すぐ）を決めていれば、裏へ回った時刻を
     覚えておき、表へ戻ったときに猶予を過ぎていたら閉じます。
     立ち上げたときは猶予にかかわらず閉じたところから。
   - 番号と Face ID は daily とノートで一つ。かけるかどうかは場所ごと
     （`settings.lockDaily`：無ければ入、`settings.lockNotes`：無ければ切、
     `settings.lockDiary`：無ければ切）。
   - **日記だけ**（`lockDiary`）は画面を覆いません。日記の本文を出すところ
     （Daily Log の行・「あの日」・問い・検索）は閉じているあいだ出さず、
     読む・写す・書き出す手前で `ask()` が覆いを出して開けます。本文を出した
     紙は `diarySheet()` で預かり、鍵が閉じたら閉じます（閉じれば紙が自分で残す）。
   - 覆いは鍵をかけた daily・ノートと、そこから潜った設定の上にだけ出します。
     下の帯は覆いの上に残すので、ほかのタブへはそこから（設定の上では
     帯が無いので左上の絵から）。
   - アプリ切り替えの絵に中身が写らないよう、窓が手を離れた瞬間（`blur`）にも
     覆いだけ被せます（閉じはしない。戻れば外す）。
   - 全体の検索は、閉じているあいだ daily とノートを探しません
     （search-all.js の `hides`）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon, haptic } = KN.util;

  /* 画面の id → 場所。daily の画面は "archive"。 */
  const PLACE_OF = { archive: "daily", notes: "notes" };
  const DEV_KEY = "kaimono-note-lock-dev";
  const ITER = 100000;

  let locked = true;
  let tried = false;
  let veil = null;
  let typed = "";
  let busy = false;
  let here = null;
  let shield = false;
  let padOpen = false;
  let asking = null;
  const diarySheets = new Set();

  /* ---------------- 鍵の形 ---------------- */

  const supported = () => !!(window.crypto && crypto.subtle && window.TextEncoder);
  function conf() {
    const l = KN.store.get().settings.lock;
    return l && typeof l === "object" && typeof l.hash === "string" && l.hash ? l : null;
  }
  /* 崩す道具（crypto.subtle）が無い所では確かめられないので、閉じません
     ——閉じたまま開けなくなるより、表の鍵が効かないほうを取ります。 */
  const enabled = () => supported() && !!conf();
  /** その場所（"daily" / "notes"）に鍵をかけるか。番号が無ければ false。 */
  function placeOn(place) {
    const st = KN.store.get().settings;
    if (place === "daily") return st.lockDaily !== false;
    if (place === "notes") return st.lockNotes === true;
    if (place === "diary") return st.lockDiary === true;
    return false;
  }
  const covers = (place) => enabled() && placeOn(place);
  function setPlace(place, on) {
    const key = { daily: "lockDaily", notes: "lockNotes", diary: "lockDiary" }[place];
    if (!key) return;
    KN.store.update((s) => { s.settings[key] = !!on; });
    paint();
  }

  const b64 = (u8) => btoa(String.fromCharCode(...u8));
  const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));

  async function derive(code, salt, iter) {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: b64d(salt), iterations: iter }, key, 256);
    return b64(new Uint8Array(bits));
  }

  async function check(code) {
    const c = conf();
    if (!c) return true;
    try { return (await derive(code, c.salt, c.iter || ITER)) === c.hash; }
    catch (err) { return false; }
  }

  async function setCode(code) {
    const salt = b64(rnd(16));
    const hash = await derive(code, salt, ITER);
    KN.store.update((s) => { s.settings.lock = { hash, salt, iter: ITER, len: code.length }; });
  }

  /* ---------------- Face ID（この端末だけ） ---------------- */

  function devId() {
    try { return localStorage.getItem(DEV_KEY) || ""; } catch (err) { return ""; }
  }

  async function bioAvailable() {
    try {
      return !!(window.PublicKeyCredential && navigator.credentials &&
        await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
    } catch (err) { return false; }
  }

  async function enroll() {
    const cred = await navigator.credentials.create({ publicKey: {
      challenge: rnd(32),
      rp: { name: "くらしノート" },
      user: { id: rnd(16), name: "くらしノート", displayName: "くらしノート" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required" },
      attestation: "none",
      timeout: 60000,
    } });
    if (!cred) return false;
    try { localStorage.setItem(DEV_KEY, b64(new Uint8Array(cred.rawId))); } catch (err) { return false; }
    return true;
  }

  function forget() {
    try { localStorage.removeItem(DEV_KEY); } catch (err) { /* 鍵を外すことを妨げない */ }
  }

  /* 本人の確かめ（UV、authenticatorData の 33 バイトめの 0x04）が立って
     いるときだけ通します。 */
  async function bio() {
    const id = devId();
    if (!id || busy) return false;
    busy = true;
    try {
      const a = await navigator.credentials.get({ publicKey: {
        challenge: rnd(32),
        allowCredentials: [{ type: "public-key", id: b64d(id) }],
        userVerification: "required",
        timeout: 60000,
      } });
      const data = a && a.response && new Uint8Array(a.response.authenticatorData);
      return !!(data && data.length > 32 && (data[32] & 0x04));
    } catch (err) { return false; }
    finally { busy = false; }
  }

  /* ---------------- 覆い ---------------- */

  function build() {
    veil = node(html`
      <div class="lock-veil" role="dialog" aria-modal="true" aria-label="ロック" hidden>
        <button type="button" class="lock-away" aria-label="daily を開く">${icon("checklist")}</button>
        <button type="button" class="lock-cancel" aria-label="キャンセル">${icon("close")}</button>
        <div class="lock-ico">${icon("lock")}</div>
        <div class="lock-face" aria-hidden="true"><b class="lock-day"></b><span class="lock-date"></span></div>
        <button type="button" class="lock-open">${icon("face-id")}<span>ロックを解除</span></button>
        <div class="lock-dots" aria-hidden="true"></div>
        <div class="lock-pad">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => html`<button type="button" class="lock-key" data-k="${n}">${n}</button>`)}
          <button type="button" class="lock-key is-bio" aria-label="Face ID">${icon("face-id")}</button>
          <button type="button" class="lock-key" data-k="0">0</button>
          <button type="button" class="lock-key is-back" aria-label="1文字削除">${icon("backspace")}</button>
        </div>
        <button type="button" class="lock-num">パスコードを入力</button>
      </div>
    `);
    KN.motion.keys(veil.querySelector(".lock-pad"), ".lock-key");
    veil.querySelectorAll("[data-k]").forEach((b) =>
      b.addEventListener("click", () => press(b.dataset.k)));
    veil.querySelector(".is-back").addEventListener("click", () => { typed = typed.slice(0, -1); dots(); });
    veil.querySelector(".is-bio").addEventListener("click", tryBio);
    veil.querySelector(".lock-open").addEventListener("click", tryBio);
    veil.querySelector(".lock-num").addEventListener("click", () => { padOpen = true; dots(); });
    veil.querySelector(".lock-away").addEventListener("click", () => KN.app.showScreen("todo"));
    veil.querySelector(".lock-cancel").addEventListener("click", () => settle(false));
    document.addEventListener("keydown", (e) => {
      if (!veil || veil.hidden || veil.classList.contains("is-shield")) return;
      if (/^[0-9]$/.test(e.key)) { press(e.key); e.preventDefault(); }
      else if (e.key === "Backspace") { typed = typed.slice(0, -1); dots(); e.preventDefault(); }
    });
    document.body.appendChild(veil);
  }

  function dots() {
    if (!veil) return;
    const c = conf();
    const n = Math.max(c && c.len ? c.len : 4, typed.length);
    veil.querySelector(".lock-dots").innerHTML =
      Array.from({ length: n }, (_, i) => `<span class="lock-dot${i < typed.length ? " is-on" : ""}"></span>`).join("");
    /* 一つ打つごとに、日の数字が下から満ちる（頭の数字と同じ --p）。 */
    veil.querySelector(".lock-day").style.setProperty("--p", `${(typed.length / n) * 100}%`);
    /* Face ID があれば、それを主に。番号の鍵盤は「番号」を押すまで畳みます。 */
    const bioFirst = !!devId() && !padOpen;
    veil.classList.toggle("is-bio-first", bioFirst);
    veil.querySelector(".lock-open").hidden = !bioFirst;
    veil.querySelector(".lock-num").hidden = !bioFirst;
    veil.querySelector(".is-bio").hidden = !devId();
  }

  async function press(k) {
    const c = conf();
    if (!c || typed.length >= 12) return;
    typed += k;
    dots();
    if (typed.length < (c.len || 4)) return;
    const ok = await check(typed);
    if (ok) { unlock(); return; }
    typed = "";
    haptic && haptic();
    const d = veil.querySelector(".lock-dots");
    d.classList.remove("is-wrong");
    void d.offsetWidth;
    d.classList.add("is-wrong");
    dots();
  }

  /* 一度出したら、閉じるまでは自分から出し直しません（顔の絵を押せば出る）。
     ただし一瞬で断られたとき（＝iOS が出さなかった）は、出したうちに数えません。 */
  async function tryBio() {
    if (busy) return;
    tried = true;
    const t0 = Date.now();
    if (await bio()) { unlock(); return; }
    if (Date.now() - t0 < 300) tried = false;
  }

  function unlock() {
    locked = false;
    typed = "";
    padOpen = false;
    settle(true);
    if (placeOn("diary")) redraw();
  }

  /** 日記を開けるために出した覆いを、しまって答えます。 */
  function settle(ok) {
    const r = asking;
    asking = null;
    paint();
    if (r) r(ok);
  }

  /* 日記の本文の出し入れは、出ている画面を組み直して。 */
  function redraw() {
    const id = KN.app.activeScreen ? KN.app.activeScreen() : here;
    const s = KN.screens && KN.screens[id];
    if (s && s.render) s.render();
  }

  function guards(id) {
    if (id === "settings" && KN.app.openedFrom) id = KN.app.openedFrom();
    return !!PLACE_OF[id] && placeOn(PLACE_OF[id]);
  }
  /* アプリ切り替えの絵に、開けた日記が写らないように。 */
  const diaryShown = (id) => placeOn("diary") && (PLACE_OF[id] === "daily" || diarySheets.size > 0);

  /** 覆いを出す・しまう。`id` はいま出ている画面（省けば app に聞く）。 */
  function paint(id) {
    here = id || (KN.app.activeScreen ? KN.app.activeScreen() : here);
    const shut = enabled() && locked && (guards(here) || !!asking);
    const on = shut || (enabled() && shield && (guards(here) || diaryShown(here)));
    if (on && !veil) build();
    if (!veil) return;
    if (on && veil.hidden) {
      typed = "";
      dots();
      const d = new Date();
      veil.querySelector(".lock-day").textContent = d.getDate();
      veil.querySelector(".lock-date").textContent = `${d.getMonth() + 1}月 ${KN.util.WEEKDAYS[d.getDay()]}曜日`;
    }
    veil.hidden = !on;
    /* 被せただけ（閉じてはいない）ときは、鍵盤も出しません。 */
    veil.classList.toggle("is-shield", on && !shut);
    veil.classList.toggle("on-settings", here === "settings");
    veil.classList.toggle("is-ask", shut && !!asking && !guards(here));
    document.documentElement.classList.toggle("is-locked", on);
  }

  /** タブを押して daily へ来たとき。押した一拍のうちなので、Face ID を
      そのまま呼べます（ブラウザの「操作のうちに」）。 */
  function enter(id) {
    if (asking) { const r = asking; asking = null; r(false); }
    paint(id);
    if (veil && !veil.hidden && devId()) tryBio();
  }

  function close() {
    if (!enabled()) return;
    locked = true;
    tried = false;
    padOpen = false;
    paint();
    if (placeOn("diary")) {
      diarySheets.forEach((f) => { try { f(); } catch (err) { /* 一枚が投げても、ほかは閉じる */ } });
      diarySheets.clear();
      redraw();
    }
  }

  /** 日記を読む・写す・書き出す手前で。開いていれば（鍵が無ければ）すぐ true。
      閉じていれば覆いを出し、開けたら true・やめたら false。押した一拍のうちに
      呼べば、Face ID をそのまま出します。 */
  function ask() {
    if (!enabled() || !locked) return Promise.resolve(true);
    return new Promise((res) => {
      if (asking) asking(false);
      asking = res;
      tried = false;
      padOpen = false;
      paint();
      if (devId()) tryBio();
    });
  }

  /** 日記の本文を出した紙の閉じ方を預かります。返す関数で外します（紙を閉じたとき）。 */
  function diarySheet(closeIt) {
    diarySheets.add(closeIt);
    return () => diarySheets.delete(closeIt);
  }

  /** 日記の本文を隠すか。daily ごと閉じているときも、日記だけのときも。 */
  function hides(place) {
    if (!locked) return false;
    if (place === "daily" || place === "diary") return covers("daily") || covers("diary");
    return covers(place);
  }

  /* 開いたとき・表へ戻ったときも、パスコードで待たずに Face ID を自分から
     出します。閉じるたびに一度だけ（顔が合わなければパスコードか顔の絵で）。
     iOS が操作のうちでないと出さない版なら、ここは黙って何もしません。 */
  function autoBio() {
    if (tried || !veil || veil.hidden || !devId() || document.visibilityState !== "visible") return;
    tryBio();
  }

  /* 猶予。覚えるのはメモリだけなので、開き直せば猶予は残りません。 */
  const GRACES = [0, 60, 300, 900];
  function grace() {
    const g = KN.store.get().settings.lockGrace;
    return GRACES.includes(g) ? g : 0;
  }
  let awayAt = 0;
  function away() {
    if (!enabled()) return;
    if (!grace()) { close(); return; }
    if (!awayAt) awayAt = Date.now();
  }
  /* 戻りの合図（visibilitychange・pageshow・focus）のどれが先でも、覆いを外す前に測ります。 */
  function expire() {
    if (awayAt && Date.now() - awayAt >= grace() * 1000) close();
    awayAt = 0;
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") away();
    else { expire(); autoBio(); }
  });
  window.addEventListener("pagehide", away);
  window.addEventListener("pageshow", () => { expire(); autoBio(); });
  /* アプリ切り替えの絵は、裏へ回る（hidden）より前の「手を離れた」瞬間に撮られる
     ことがあるので、そこで覆いだけ被せます。共有の紙・ファイルを選ぶ画面でも
     被さりますが、戻れば外れ、鍵は閉じません。 */
  window.addEventListener("blur", () => {
    if (!enabled() || shield) return;
    shield = true;
    paint();
  });
  window.addEventListener("focus", () => {
    expire();
    if (shield) { shield = false; paint(); }
    autoBio();
  });

  /* ---------------- 設定から ---------------- */

  /* 新しく決める番号は 4桁か6桁。前に決めた番号（4〜12桁）は、そのまま通します。 */
  async function askCode(title, fresh) {
    const v = await KN.ui.prompt({ title, label: fresh ? "4桁か\u200b6桁" : "パスコード", inputMode: "numeric", secret: true, okLabel: "OK" });
    if (v == null) return null;
    const code = String(v).replace(/\D/g, "");
    if (fresh ? !(code.length === 4 || code.length === 6) : (code.length < 4 || code.length > 12)) {
      KN.ui.toast(fresh ? "4桁か6桁の数字を入力してください" : "数字で入力してください");
      return null;
    }
    return code;
  }

  async function turnOn() {
    if (!supported()) return false;
    const a = await askCode("パスコードを設定", true);
    if (!a) return false;
    const b = await askCode("もう一度入力");
    if (b == null) return false;
    if (a !== b) { KN.ui.toast("パスコードが一致しません"); return false; }
    await setCode(a);
    locked = false;
    return true;
  }

  async function verify() {
    const v = await askCode("現在のパスコード");
    if (v == null) return false;
    if (await check(v)) return true;
    KN.ui.toast("パスコードが違います");
    return false;
  }

  async function turnOff() {
    if (!(await verify())) return false;
    KN.store.update((s) => { delete s.settings.lock; });
    forget();
    return true;
  }

  async function changeCode() {
    if (!(await verify())) return false;
    const a = await askCode("新しいパスコード", true);
    if (!a) return false;
    const b = await askCode("もう一度入力");
    if (a !== b) { if (b != null) KN.ui.toast("パスコードが一致しません"); return false; }
    await setCode(a);
    return true;
  }

  async function bioOn() {
    try { return await enroll(); }
    catch (err) { KN.ui.toast("登録できませんでした"); return false; }
  }

  KN.lock = {
    supported, enabled, covers, setPlace, bioAvailable, hasBio: () => !!devId(),
    turnOn, turnOff, changeCode, bioOn, bioOff: forget,
    paint, enter, close, GRACES, grace, ask, diarySheet,
    isLocked: () => enabled() && locked,
    /** その場所（"daily"・"diary" は日記の本文）を隠すか。全体の検索・問いも見ます。 */
    hides,
  };
})();
