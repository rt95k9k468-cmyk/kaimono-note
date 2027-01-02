/* =========================================================
   くらしノート — ノート（下の帯の五つめの席）

   決めごとは docs/notes.md。**紙を持たない**地のまま——画面そのものが送ります。暦も持ちません。

   中身は `KN.notes`（js/notes-idb.js）が記憶に持っています。一覧・検索は
   その上でするだけで、ここからは store にも localStorage にも書きません。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const U = KN.util;
  const { html, node, icon } = U;

  let root = null;
  let els = {};
  /* 上のチップで選んだ絞り込み。null は「すべて」。一度に一つだけ。
     記憶だけに持ちます（localStorage には書きません）。
     { k: "fav" } ／ { k: "nb", v: 名前 } ／ { k: "tag", v: 名前 } */
  let pick = null;
  /* 面の重なり（docs/notes-unify.md「画面」）。いちばん下はホーム。記憶だけに持ちます。
     { k: "home" } ／ { k: "list", pick? }（すべてのノート＝今の一覧）／ { k: "ask" }（問い）／ { k: "nb", v }（本棚の一冊＝その冊の木。
     docs/redesign.md 6節）。y は降りる前の送り。 */
  let pages = [{ k: "home" }];
  const page = () => pages[pages.length - 1];
  /* 開いている書く紙（重ねた順）。道すじの親へ戻るとき、重ねた紙にあればそこまで閉じる。 */
  const papers = [];
  /* 左の木を出す幅。幅の広い画面（desk。iPad の横・パソコン）と同じ境目——base.css・screens.css の
     「幅の広い画面」の @media と同じ数（docs/desk.md）。 */
  const WIDE = "(min-width: 840px)";
  /* 右の段（P3b。docs/desk.md）：ノートの席で開いたノートは、紙ではなく右の段に据える。覆いが無いので一覧も木も押せる
     ——ほかのノートを押せば入れ替わり、席を移れば閉じる（onLeave）。決めるのは窓でなく席の器（中身）の幅。紙と器そのものは
     器の中に居ないので @container が届かず、器を測って :root に印を付ける（seatMarks）：notes-dock＝据える（中身 600px〜）、
     notes-three＝一覧（380px）を本文の段（480px 以上）と並べる（中身 860px〜）。 */
  const DOCK_W = 600, THREE_W = 860;
  function seatMarks() {
    const wide = window.matchMedia(WIDE).matches;
    const w = wide && root ? root.clientWidth : 0;
    if (wide && !w) return;           // 隠れている席（display: none）は測れない——前の印のまま、出たときに測り直す
    const r = document.documentElement.classList;
    if (r.contains("notes-dock") !== w >= DOCK_W) r.toggle("notes-dock", w >= DOCK_W);
    if (r.contains("notes-three") !== w >= THREE_W) { r.toggle("notes-three", w >= THREE_W); asides(); }
  }
  /** 一覧と並んだ紙（三面）は覆いではない：一覧・木・席の列も Tab と読み上げに出す。一覧に重なる紙・画面いっぱいの紙は覆いのまま。 */
  function asides() {
    const beside = document.documentElement.classList.contains("notes-three");
    papers.forEach(({ h }) => h.el.setAttribute("aria-modal", String(!(beside && h.el.matches(".is-docked:not(.is-wide)")))));
  }
  const docked = () => { seatMarks(); return document.documentElement.classList.contains("notes-dock") && document.documentElement.dataset.screen === "notes"; };
  /* 意5：三面（木｜一覧｜読む面）のときはホームを挟まない——いちばん下の面は「すべてのノート」、席に入ると
     いちばん新しいノートが右の段に開く（読めていなければ読めたときに）。三面でなく（列を畳む）なればホームを下へ戻す。 */
  const three = () => document.documentElement.classList.contains("notes-three");
  /* ホームを挟まないのは木が見えているときだけ（畳んだ列には木が無い——本棚が冊への道）。 */
  const skipHome = () => three() && !document.documentElement.classList.contains("rail-fold");
  let owedNewest = false;
  function reseat() {
    seatMarks();
    if (!root || !root.clientWidth) return false;     // 隠れている席は、出たときに
    const base = pages[0].k;
    if (skipHome() && base === "home" && pages.length === 1) pages = [{ k: "list" }];
    else if (!skipHome() && base === "list") pages.unshift({ k: "home" });
    else return false;
    pick = page().pick || null;
    return true;
  }
  function openNewest() {
    if (!owedNewest || N().state() !== "on") return;
    owedNewest = false;
    if (!three() || papers.length || searching() || (KN.lock && KN.lock.hides("notes"))) return;
    const n = recentOf(N().list(), 1)[0];
    if (n) openNote(n.id, null, { calm: true });
  }
  /* 「縦に」の案内が覆っている（base.css の「portrait only」と同じ式。横にした 375 幅の機種だけ）。840px からの横は使える。 */
  const covered = window.matchMedia("(max-width: 839.98px) and (orientation: landscape) and (max-height: 520px) and (min-aspect-ratio: 3/2) and (pointer: coarse)");
  /* 向きが変わった（回した直後の blur を離れた拍と読むため。書く紙の turnAt）。 */
  const turning = window.matchMedia("(orientation: landscape)");
  const treeOpen = new Set();      // 開いた枝（"nb:名前" かノートの id）。ホームの木と左の木で一つ。記憶だけに持ちます
  let treeEl = null;
  let treeCur = null;              // 木が枝を開いてみせたノート（paintTree）
  let seeking = false;             // さがす窓に指が入っている
  const searching = () => !!(els && els.search.value);   // 字が入っている（結果の一枚は js/search-all.js）
  /* ホームの木の印：木から開いて閉じたノート（homeCur）か、道すじから戻ったノートブック（homeNb）。 */
  let homeCur = null;
  let homeNb = null;

  const N = () => KN.notes;
  /* 紙を画面いっぱいにするか（端末ごと。記録には入れない）。 */
  const FULL = "kn-note-wide";
  /* 見たまま（js/note-live.js）でなく印で書く端末（「⋯」から。記録・控えに入れない）。 */
  const MARKS = "kn-note-marks";
  const marksPref = () => { try { return !!localStorage.getItem(MARKS); } catch (_) { return false; } };

  /* 種と問いは、独り立ちの入力にしないでタグ（思考のホーム。docs/thinking.md）。タグの小窓には、まだ
     どのノートにも無くてもこの二つを並べる（押せば付く）。問いの一覧は「問い」のノートも引く。 */
  const SEED_TAG = "種";
  const ASK_TAG = "問い";

  /* タグの色。名前から決まった一色を引きます（色を選ばせない＝どこにも
     しまわない）。色は買うもののカテゴリと同じ並び（灰の「その他」は外す
     ——丸が見えなくなるので）。 */
  const TAG_COLORS = ["#5ea55a", "#d4695f", "#d79a4a", "#5b9bd5", "#4fb3c4", "#9b7ede", "#48b39a", "#e07fa8"];
  /* 描くときは年の背表紙と同じ深さの八色へ読み替える（意4b。記録の色＝上の八色はそのまま・知らない色もそのまま）。 */
  const DEEP = ["#55704a", "#8f3b3b", "#a2582a", "#2f5d86", "#387682", "#5f4b8b", "#3f7565", "#a8626f"];
  const COLOR_NAMES = ["松葉", "臙脂", "柿", "藍", "浅葱", "江戸紫", "千歳緑", "薄紅"];
  const ink = (c) => DEEP[TAG_COLORS.indexOf(c)] || c;
  function hashOf(name) {
    let h = 0;
    for (const c of String(name)) h = (h * 31 + c.codePointAt(0)) >>> 0;
    return h;
  }
  const hashColor = (name) => TAG_COLORS[hashOf(name) % TAG_COLORS.length];
  /* 設定（notes →「ノートブック」「タグ」）で選んだ色があればそれ。無ければ
     名前から決まった一色。置き場は `KN.notes.colors()`（ノートの入れ物。読めない日は前の
     `settings.noteColors`）——無い・知らない色は名前の色へ戻る。kind は "nb"・"tag"。 */
  function colorOf(kind, name) {
    const all = KN.notes ? KN.notes.colors() : (KN.store.get().settings || {}).noteColors;
    const m = all && typeof all === "object" ? all[kind] : null;
    const c = m && typeof m === "object" && Object.prototype.hasOwnProperty.call(m, name) ? m[name] : null;
    return TAG_COLORS.includes(c) ? c : hashColor(name);
  }
  const inkOf = (kind, name) => ink(colorOf(kind, name));
  const dot = (t) => html`<span class="chip-dot" style="--cat:${inkOf("tag", t)}"></span>`;
  /* ノートブックの本の絵にも色（それぞれに色）。 */
  /* 6つの棚は棚の絵と色。 */
  const book = (b) => (SHELF[b] ? html`<span class="nb-ico" data-shelf="${b}">${shelfIcon(SHELF[b].ico)}</span>`
    : html`<span class="nb-ico" style="--cat:${inkOf("nb", b)}">${icon("book")}</span>`);
  /* 表紙（docs/redesign.md 4節）：ノートブックの色＋和柄（css の gradient）＋題箋。記録に欄を足さず、名前から引く。
     6つの棚は棚の色と決まった柄、ほかは名前から。冊の無いノートは無地。 */
  const PATTERNS = ["asa", "shima", "nami", "ichi", "ten"];
  const SHELF_PT = { thinking: "asa", reading: "nami", teaching: "shima", learning: "ichi", living: "ten", archive: "shima" };
  const cover = (nb) => (!nb ? html`data-pt="none"`
    : SHELF[nb] ? html`data-shelf="${nb}" data-pt="${SHELF_PT[nb]}"`
      : html`style="--cat:${inkOf("nb", nb)}" data-pt="${PATTERNS[(hashOf(nb) >>> 3) % PATTERNS.length]}"`);

  /* 画像のあるノートは一枚目が表紙。画像は IndexedDB から非同期——読めるまで冊の色と柄、
     読めたら敷く。記録には何も足さない（本文の参照の一行から引く）。 */
  const picOf = (n) => { const id = KN.noteImg && KN.noteImg.idsIn(n.body)[0]; return id ? html`data-pic="${id}"` : ""; };
  function paintPics(box) {
    const I = KN.noteImg;
    if (I) box.querySelectorAll(".nt-cv[data-pic]").forEach((el) => {
      const put = (v) => { if (v && v.url) { U.setVar(el, "--pic", `url("${v.url}")`); el.classList.add("is-pic"); } };
      const k = I.known(el.dataset.pic);
      if (k) put(k); else I.look(el.dataset.pic).then(put);
    });
    return box;
  }

  function mount(el) {
    root = el;
    root.innerHTML = "";
    wirePick();
    /* 上の帯は画面の外（js/head.js）。 */
    root.append(node(html`
      <div class="stack">
        <div class="search-wrap js-search-wrap">
          <div class="search-bar">
            ${icon("search")}
            <input class="search-input js-search" placeholder="ノートを検索" aria-label="ノートを検索"
                   autocomplete="off" spellcheck="false" enterkeyhint="search">
            <button class="icon-btn js-search-clear is-sm" aria-label="検索をクリア" hidden>${icon("close")}</button>
          </div>
        </div>
        <div class="notes-ground js-body"></div>
      </div>
    `));

    els = {
      searchBtn: KN.head.els.searchBtn,
      mine: () => KN.head.mine("notes"),
      screen: root,
      searchWrap: root.querySelector(".js-search-wrap"),
      search: root.querySelector(".js-search"),
      searchClear: root.querySelector(".js-search-clear"),
      body: root.querySelector(".js-body"),
    };

    /* 三列の真ん中は探すあいだも出す（docs/desk.md）。虫めがね・⌘K は窓に指を入れるので、その前に出しておく。 */
    const unseek = () => { if (!els.search.value && document.activeElement !== els.search) { seeking = false; paintMid(); } };
    els.searchBtn.addEventListener("click", () => {
      if (!els.mine()) return;
      seeking = true;
      paintMid();
      setTimeout(unseek);              // 押して閉じたとき
    });
    /* 一覧を押して窓を離れたときは、押し終えてから（先に畳むと押した行が消える）。 */
    els.search.addEventListener("blur", () => {
      if (root.matches(":active")) window.addEventListener("pointerup", () => setTimeout(unseek), { once: true });
      else unseek();
    });
    els.search.addEventListener("input", () => paintTree());   // 結果が出ているあいだ、左の木の面の名に印を付けない
    KN.ui.wireSearch(els);

    /* 読み終えた・★・消した・戻した。打つたびには来ません（紙を閉じたときに
       組み直します）。 */
    N().onChange(() => { if (root) { renderBody(); if (document.documentElement.dataset.screen === "notes") openNewest(); } });

    /* 降りた面は、右へ払って戻る。左端でなくても、面のどこからでも。引くあいだ一つ上の面を後ろに組んで見せ、
       戻ると決めたら写しを外して
       その場で組み直す（空いた後ろへ滑り出てから組み直した面を滑り込ませると、ぎこちない）。 */
    if (KN.edgeBack) {
      KN.edgeBack.wire({
        el: root,
        edge: Infinity,
        busy: () => pages.length < 2 || searching() || !!document.querySelector(".sheet"),
        begin: () => {
          const under = underPage();
          const off = () => { if (under) under.remove(); KN.edgeBack.clear(els.body); };
          return { top: els.body, under, clip: !!under, commit: () => { off(); back(true); }, cancel: off };
        },
      });
    }
    /* ホームの中身は幅で変わる（電話は一列・広い幅は二段）。組み直せば木も塗る。 */
    window.matchMedia(WIDE).addEventListener("change", () => { reseat(); renderBody(); });
    /* 右の段の印は器の幅で（窓の幅・左の列を畳むで変わる）。三面に入る・出るときは下の面を替えて組み直す。 */
    if (window.ResizeObserver) new ResizeObserver(() => { if (reseat()) renderBody(0); }).observe(root);
    /* 何も開いていない右の段には、額に入れた広重（意5。地に敷いた絵と同じもの——季節の絵が読めたら写す）。
       画面は動くので、木と同じく body の子。出す・隠すは CSS（三面のノートの席だけ）。 */
    const frame = node(html`<div class="notes-frame" aria-hidden="true"><span class="notes-frame-art"></span></div>`);
    document.body.append(frame);
    const hang = () => {
      const art = frame.firstElementChild;
      const img = root.style.getPropertyValue("--season-img");
      art.style.backgroundImage = img;
      frame.classList.toggle("is-blank", !img);
      KN.util.setVar(art, "--season-ar", root.style.getPropertyValue("--season-ar") || "0.67");
    };
    new MutationObserver(hang).observe(root, { attributes: true, attributeFilter: ["data-season-img"] });
    hang();
  }

  /** 引くあいだ後ろに見せる、一つ上の面の写し（押せない）。戻ったときの送りの位置に合わせ、
      見えている高さだけに切る（送る器の中身を伸ばさない）。 */
  function underPage() {
    const sc = KN.app.scrollerOf(root);
    const below = pages[pages.length - 2];
    if (!sc || !below || N().state() !== "on") return null;
    /* 測るのは書く前に、まとめて（docs/traps.md） */
    const sr = sc.getBoundingClientRect(), br = els.body.getBoundingClientRect();
    const top = sc.scrollTop, ch = sc.clientHeight, sh = sc.scrollHeight, hc = els.body.offsetHeight;
    const wrap = node(html`<div class="notes-under" aria-hidden="true"><div class="notes-ground"></div></div>`);
    const box = wrap.firstElementChild;
    fill(box, N().tree(), below, 0);
    wrap.style.clipPath = "inset(0 100% 0 0)";
    sc.append(wrap);
    /* 組み直すと送りは below.y へ。中身が短ければブラウザが詰めるので、同じだけ詰めておく。 */
    const y = Math.min(below.y || 0, Math.max(0, sh - hc + box.offsetHeight - ch));
    const at = br.top - sr.top;            // いまの面の頭（見えている枠の中で）
    const cut = Math.max(0, at);           // それより上（さがす窓）には写さない
    wrap.style.top = `${top + cut}px`;
    wrap.style.height = `${ch - cut}px`;
    wrap.style.left = `${br.left - sr.left}px`;
    wrap.style.width = `${br.width}px`;
    box.style.marginTop = `${at + top - y - cut}px`;
    KN.edgeBack.rest(wrap);
    return wrap;
  }

  function render() {
    if (!root) return;
    /* ノートの席は暦を持ちません（docs/notes.md「五つめの席」）。帯は題「Notes」・さがす・設定だけ。 */
    KN.head.putCal("notes", null);
    /* 季節の絵（3.0 の E1）。今日の候の色と広重を地の後ろに（daily は写真。docs/season-art.md）。 */
    if (KN.seasonArt) KN.seasonArt.apply(root, U.todayKey(), "notes");
    renderBody();
  }

  /* ---------------- 一覧 ---------------- */

  /** 題。無ければ本文の一行目（notes-idb.js。ぜんぶをさがすも同じものを使う）。 */
  const headOf = (n) => N().headOf(n);

  /** 本文の冒頭。題を本文の一行目から借りたときは、その次から。
      行頭の印（# - 1. - [ ] > ---）は外して見せます。 */
  function leadOf(n) {
    let lines = n.body.split("\n").map((l) => KN.noteFormat.plain(l)).filter(Boolean);
    /* 頭の行が題と同じ（題を借りた・見出しに題を書いた）なら飛ばす（意4a）。 */
    if (!n.title.trim() || lines[0] === n.title.trim()) lines = lines.slice(1);
    return lines.join(" ").slice(0, 120);
  }

  const hm = (d) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;

  /** 一覧の短い日付（意4a。作った日のまま）：今日は時刻、昨日、近い日は「12/24」、半年より前の別の年は年から。左の列に収まる形で。noTime なら時刻なし。 */
  function shortOf(n) {
    const d = new Date(n.createdAt);
    if (isNaN(d.getTime())) return "";
    const k = U.dayKey(d);
    if (k === U.todayKey()) return n.noTime ? "今日" : `今日 ${hm(d)}`;
    const y = new Date();
    y.setDate(y.getDate() - 1);
    if (k === U.dayKey(y)) return "昨日";
    const md = `${d.getMonth() + 1}/${d.getDate()}`;
    return U.nearYear(d) ? md : `${d.getFullYear()} ${md}`;
  }

  /** 書く紙と前の版の日時（年月日・曜日・時刻）。noTime なら時刻なし。 */
  function stampOf(iso, noTime) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const wd = "日月火水木金土"[d.getDay()];
    const day = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日(${wd})`;
    return noTime ? day : `${day} ${hm(d)}`;
  }

  /** 一覧の並び。設定（notes → 並び）で作った日の順にもできる。 */
  const byCreated = () => (KN.store.get().settings || {}).notesOrder === "created";

  const picked = (n) => !pick
    || (pick.k === "fav" ? n.fav
      : pick.k === "nb" ? n.notebook === pick.v
        : n.tags.includes(pick.v));

  function renderBody(jump) {
    if (!els.body) return;
    if (carrying()) { owedPaint = true; return; }
    const box = els.body;
    paintTitle();
    /* チップの列は組み直しても横の位置を保ちます（右のほうのチップを押した
       とたんに、列が頭へ戻らないように）。 */
    const was = box.querySelector(".notes-chips");
    const keepX = was ? was.scrollLeft : 0;
    /* 縦の送りも保ちます。空にした瞬間に器が縮んで 0 へ詰められ、読んで
       戻ると一覧の頭へ飛ばされるので。 */
    const sc = root ? KN.app.scrollerOf(root) : null;
    const keepY = sc ? sc.scrollTop : 0;
    /* 問いの面を同じ面のまま組み直すとき（答えた・考えない・戻す）は、カードがもといた場所から滑る（FLIP）。 */
    const settle = jump == null && page().k === "ask" ? KN.ui.flipRows(box, ".notes-asks .note-row[data-flip]") : null;
    const st = N().state();
    if (st !== "on") {
      box.replaceChildren(...(st === "off" ? [node(html`<p class="notes-off">ノートを開けませんでした</p>`)] : []));
      return;
    }

    /* 面は外で組み、同じ面の組み直しなら、いまの面の違う物だけを差し替える（js/keep.js）。面を移るとき（jump）は丸ごと。 */
    const made = document.createElement("div");
    fill(made, N().tree(), page(), 0);
    ["is-home", "nt-home-two"].forEach((k) => box.classList.toggle(k, made.classList.contains(k)));
    if (jump == null) KN.keep.kids(box, [...made.childNodes]); else box.replaceChildren(...made.childNodes);
    const chips = box.querySelector(".notes-chips");
    if (chips && chips.scrollLeft !== keepX) chips.scrollLeft = keepX;
    const y = jump == null ? keepY : jump;
    if (sc && sc.scrollTop !== y) sc.scrollTop = y;
    if (settle) settle();
    paintTree();
  }

  /** 面 p の中身を box へ。 */
  function fill(box, t, p, keepX) {
    box.classList.remove("nt-home-two");
    box.classList.toggle("is-home", !["list", "ask", "sage", "nb"].includes(p.k));
    if (p.k === "list") listBody(box, t, keepX);
    else if (p.k === "ask") askBody(box);
    else if (p.k === "sage") sageBody(box);
    else if (p.k === "nb") bookBody(box, t, p.v);
    else homeBody(box, t);
  }

  /** 開いた面に一つも無いとき（★など）。真っ白にしない。 */
  const noNotes = () => node(html`<div class="empty"><div class="empty-art">${KN.util.raw(KN.emptyArt.notebook)}</div><h2 class="empty-title">ノートはありません</h2></div>`);

  /** 今の一覧そのまま（すべてのノート）：絞り込みのチップ・カード・最近削除した項目。 */
  function listBody(box, t, keepX) {
    let all = N().list();
    if (byCreated()) all = all.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const chips = chipRow(all);
    if (chips) { box.append(chips); chips.scrollLeft = keepX; }

    const rows = all.filter(picked);
    if (rows.length) months(box, rows, t);
    else box.append(noNotes());

    /* 最近削除した項目は、いちばん下に一行。 */
    if (N().trash().length) {
      const b = node(html`<button class="notes-trash-row js-trash">最近削除した項目</button>`);
      b.addEventListener("click", () => { KN.motion.fire("select"); openTrash(); });
      box.append(KN.keep.row(b));
    }
  }

  /* ---------------- 面 ---------------- */

  const secTitle = (text) => node(html`<div class="notes-sec"><div class="section-title" role="heading" aria-level="2">${text}</div></div>`);

  /** ホーム（docs/redesign.md 6節）：面の名の列（すべて・★・問い・先哲）→ さがす → 最近（一覧の行を三つ）→ 本棚（冊の行）→ タグ。
      広い幅は二段：本棚とタグ｜札と最近直したの一覧。数は出しません（冊数も）。ノートブックの木は本棚の一冊の中
      （{ k: "nb" } の面）と、広い幅の左の列。ノートブックを足すのは設定、新しいノートは右下の＋（docs/notes.md「6つの棚」）。 */
  function homeBody(box, t) {
    const all = N().list();
    const two = window.matchMedia(WIDE).matches;
    const gates = KN.keep.box(node(html`<div class="notes-books nt-gates"></div>`));
    /* hide：名前は読み上げだけ（★の札は絵の★が名前。字の「★」も並べると同じ印が二つになる）。 */
    const gate = (id, label, mark, to, cls, hide) => {
      const b = node(html`<button type="button" class="nt-gate notes-book ${cls}">${mark}<span class="nt-name${hide ? " sr-only" : ""}">${label}</span></button>`);
      b.addEventListener("click", () => { KN.motion.fire("select"); go(to); });
      KN.ui.pressMenu(b, () => menus().gate(id));
      gates.append(KN.keep.row(b));
    };
    gate("all", "すべて", "", { k: "list" }, "js-all");
    gate("fav", "スター付きのノート", icon("star"), { k: "list", pick: { k: "fav" } }, "js-favs", true);
    gate("ask", "問い", "", { k: "ask" }, "js-asks");
    if (KN.cards) gate("sage", "先哲の言葉", "", { k: "sage" }, "js-sages");
    const books = shelfBooks(t);
    const shelf = books.childElementCount ? [secTitle("ノートブック"), books] : [];
    const tags = N().tagNames();
    if (tags.length) {
      const row = KN.keep.box(node(html`<div class="chip-row nt-tags"></div>`));
      tags.forEach((v) => {
        const c = node(html`<button type="button" class="chip">${dot(v)}<span>${v}</span></button>`);
        c.addEventListener("click", () => { KN.motion.fire("select"); go({ k: "list", pick: { k: "tag", v } }); });
        KN.ui.pressMenu(c, () => menus().tag(v));
        row.append(KN.keep.row(c));
      });
      shelf.push(secTitle("タグ"), row);
    }
    /* 取り込んだまま触っていないノートは出さない（Notion は取り込んだ時刻が直した日になる）。 */
    const recent = recentOf(all, 3);
    const met = chance(all, recent);
    const meet = met ? [secTitle(met.label), cards([met.n], t, null, "", "meet")] : [];
    /* ノートが一つも無いときは、ほかの席と同じ額の絵（言葉は足さない。docs/redesign.md 6節「空の画面」）。 */
    const none = all.length ? [] : [node(html`<div class="empty nt-empty"><div class="empty-art">${KN.util.raw(KN.emptyArt.notebook)}</div></div>`)];
    /* 広い幅も同じ一列を全幅に（W6）：さがすは左の列にあるので出さず、最近は横へ送らず四列に折る。 */
    box.append(gates);
    if (two) box.classList.add("nt-home-two");
    else {
      const find = node(html`<button type="button" class="nt-find">${icon("search")}<span>ノートを検索</span></button>`);
      find.addEventListener("click", () => els.searchBtn.click());
      KN.ui.pressMenu(find, () => KN.quick.find("notes", els.searchBtn));
      box.append(KN.keep.row(find));
    }
    box.append(...meet);
    if (recent.length) box.append(secTitle("最近"), cards(recent, t, null, "nt-recent"));
    box.append(...none, ...shelf);
  }

  /** 本棚：ノートブックを背表紙で（archive の年の棚と同じ部品。意4b）。6つの棚が先、冊の無いノートがあれば終わりに無地の一冊。押すと、頭のある冊は
      頭の紙、無ければその冊の面（中は木）。 */
  function shelfBooks(t) {
    const box = node(html`<div class="nt-bks m-in" role="group" aria-label="ノートブック"></div>`);
    const all = N().notebooks();
    const order = all.filter((nb) => SHELF[nb]).concat(all.filter((nb) => !SHELF[nb]));
    if (t.tops("").length) order.push("");
    order.forEach((nb) => {
      const h = nb ? t.head(nb) : null;
      const b = node(html`
        <button type="button" class="nt-bk" data-nb="${nb}" data-grp="${SHELF[nb] ? "s" : "b"}" ${h ? html`data-id="${h.id}"` : ""} ${cover(nb)}><b>${nb || "未分類"}</b></button>`);
      b.addEventListener("click", () => {
        KN.motion.fire("select");
        if (h) openNote(h.id, b, { back: ".nt-bks .nt-bk" });
        else go({ k: "nb", v: nb });
      });
      box.append(KN.keep.row(b));
    });
    KN.ui.rowMenus(box, ".nt-bk", (b) => menus().book(b.dataset.nb));
    /* 長押しで冊を運ぶ（電話にも並べ替えの口。左の木・設定と同じ並び）。動かさなければ冊の小窓。 */
    if (KN.noteDrag) KN.noteDrag.shelf(box);
    return KN.keep.box(box);
  }

  /** 本棚の一冊の面：その冊の木（行・運ぶ・前のものは左の木と同じ）。名前は帯の題が言うので、冊の行は出さない
      （頭の紙のある冊だけ、紙への入口に残す）。書くのは右下の＋。 */
  function bookBody(box, t, nb) {
    const tree = node(html`<div class="notes-books is-one" role="tree" aria-label="${nb || "未分類"}"></div>`);
    const c = homeCur ? N().get(homeCur) : null;
    const o = {
      open: treeOpen, stick: true, only: nb,
      cur: c && !t.isHead(c.id) ? c.id : null,
      curNb: homeNb,
      onNote: (n, el) => openNote(n.id, el, { tree: true, back: TREE_ROW }),
      redraw: () => renderBody(),
    };
    if (nb) bookRows(tree, t, o);
    else treeRows(tree, t.tops(""), 1, { ...o, kids: (n) => t.branch(n.id) });
    if (!tree.querySelector(".nt-row")) { box.append(noNotes()); return; }
    box.append(KN.keep.box(tree));
    carry(tree, { scope: "books", one: nb, open: treeOpen, scroller: () => KN.app.scrollerOf(root),
      root: () => root && root.querySelector(TREE_ROW.replace(" .nt-row", "")) });
  }

  /** 空のノートブックを作る（名前を訊いて、終わりに。docs/notes-unify.md「並び」）。作った名前を返す。 */
  function newBook() {
    return KN.ui.prompt({ title: "ノートブックを追加", label: "名前", okLabel: "追加" }).then((v) => {
      const nb = String(v || "").trim();
      if (!nb || N().state() !== "on" || !N().addBook(nb)) return null;
      U.haptic();
      return nb;
    });
  }

  /* 問いの答えのノート（頭の行が「？問い」）は最近直したに出さない（答えるたびに積もる。入口は「問い」）。 */
  const isAnswer = (n) => { const a = KN.noteFormat && KN.noteFormat.asks(n.body)[0]; return !!a && a.line === 0; };
  /* 先哲のノート（タグ「先哲」。docs/cards-spec.md）も同じく棚・最近に出さない。入口は上の「先哲」。 */
  const isSage = (n) => !!KN.cards && KN.cards.isSage(n);
  const offShelf = (n) => isAnswer(n) || isSage(n);
  const recentOf = (all, k) => all.filter((n) => (!n.src || !n.src.batch || n.src.from === "inbox" || String(n.updatedAt) > String(n.src.batch)) && !offShelf(n)).slice(0, k || 3);

  /* ふと出会う一枚（notes.md「F7 後半」）：去年の今ごろ（±7日）直したノート、無ければ長く（90日）開いていない★。
     日ごとに一つ（組み直すたびに替えない）。数も促しも出さない。★を開いた時刻は端末だけ（SEEN。記録に欄を足さない）。 */
  const SEEN = "kn-note-seen";
  const DAY = 864e5;
  const seenMap = () => { try { return JSON.parse(localStorage.getItem(SEEN) || "{}") || {}; } catch (_) { return {}; } };
  function seenNow(id) {
    const m = seenMap();
    const favs = new Set(N().list().filter((n) => n.fav).map((n) => n.id));
    Object.keys(m).forEach((k) => { if (!favs.has(k)) delete m[k]; });
    m[id] = Date.now();
    try { localStorage.setItem(SEEN, JSON.stringify(m)); } catch (_) { /* 書けなければ直した日で見る */ }
  }
  function chance(all, recent) {
    const now = Date.now();
    const ago = new Date(now);
    ago.setFullYear(ago.getFullYear() - 1);
    const near = new Set(recent.map((n) => n.id));
    const live = all.filter((n) => !near.has(n.id) && !offShelf(n) && (n.title || n.body));
    const day = [...U.todayKey()].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
    const one = (list) => list[day % list.length];
    const year = live.filter((n) => Math.abs(Date.parse(n.updatedAt) - ago) <= 7 * DAY);
    if (year.length) return { n: one(year), label: "去年の今ごろ" };
    const m = seenMap();
    const old = live.filter((n) => n.fav && now - Math.max(Date.parse(n.updatedAt) || 0, m[n.id] || 0) >= 90 * DAY);
    return old.length ? { n: one(old), label: "しばらく開いていないノート" } : null;
  }



  /* ---------------- 木の行（③。ホーム・左の木・紙の中のノートで同じ。docs/notes-unify.md「画面」） ----------------
     ▸ でその場に開き、名前で開く（ノートは紙。ノートブックは、頭のある冊なら頭の紙、無ければその場で開く）。
     段ごとに縦の線（先祖の ▸ の真ん中）。開いた枝の三段までは、その枝を送るあいだ上に留まる（.is-stick。
     留まるのは自分の群の中だけ）。5段目から先は字下げを半分ずつ（深くても題が読める幅を残す）。 */
  const TREE_ROW = '.notes-books[role="tree"] .nt-row';
  const unit = (d) => (d <= 4 ? d : 4 + (d - 4) / 2);
  function rowLook(d, open, stick, one) {
    const at = [], n = one ? 1 : 0;   // 一冊の面は冊の行が無いので、一段目から数える
    for (let k = n; k < d; k++) at.push(`calc(var(--nt-base) + ${unit(k)} * var(--nt-step) + var(--nt-mid)) 0`);
    const lines = at.length ? `background-image:${at.map(() => "var(--nt-line)").join(",")};background-position:${at.join(",")};` : "";
    return { cls: stick && open && d - n < 3 ? "is-stick" : "", style: `--d:${d - n};--u:${unit(d)};${lines}` };
  }
  const twistOf = (has, open) => (has
    ? html`<span class="nt-twist" role="button" aria-label="${open ? "閉じる" : "開く"}">${icon("chevron")}</span>`
    : html`<span class="nt-twist is-leaf" aria-hidden="true"></span>`);
  const flip = (set, key) => { if (set.has(key)) set.delete(key); else set.add(key); };

  /** 枝の群（頭の行と、開いた中身）。名は組み直しの見分け（js/keep.js）——頭の行だけが新しい物に替わることがあるので、手は群を
      持たず r.parentElement で引く。 */
  const grp = (key, more) => KN.keep.box(node(html`<div class="nt-grp ${more ? "nt-shelf" : ""}" role="none" data-key="${key}" ${more ? html`data-shelf="${more}"` : ""}></div>`));

  /** ノートの行を box へ。開いた枝は、その行と同じ群の中に続けて。
      o … { open: Set, kids(n), cur（印の id）, stick, onNote(n, 行), redraw() } */
  function treeRows(box, list, d, o) {
    list.forEach((n) => {
      const kids = o.kids(n);
      const open = kids.length > 0 && o.open.has(n.id);
      const look = rowLook(d, open, o.stick, o.only != null);
      const g = grp(n.id);
      const r = node(html`
        <button type="button" class="nt-row js-tree-note ${look.cls}" role="treeitem" data-id="${n.id}" data-d="${d}" style="${look.style}"
                ${N().isTable(n) ? html`data-table="1"` : ""}
                ${n.id === o.cur ? html`aria-current="true"` : ""} ${kids.length ? html`aria-expanded="${String(open)}"` : ""}>
          ${twistOf(kids.length, open)}${N().isTable(n) ? html`<span class="nt-ico">${icon("rows")}</span>` : ""}<span class="nt-name">${headOf(n) || "ノート"}</span>
        </button>`);
      r.addEventListener("click", (e) => {
        KN.motion.fire("select");
        if (kids.length && e.target.closest(".nt-twist")) { slide(r, () => { flip(o.open, n.id); o.redraw(); }); return; }
        o.onNote(n, r);
      });
      g.append(KN.keep.row(r, n, ...kids));
      if (open) treeRows(g, kids, d + 1, o);
      else if (kids.length) springs.set(r, () => { o.open.add(n.id); opened(r); treeRows(r.parentElement, kids, d + 1, o); });
      box.append(g);
    });
  }

  /* ▸ の開け閉めは、枝が下へ伸び縮みする（--m-grow。docs/motion.md の JS の表「枝」）。決めごとと組み直しは
     その場で（run）、動きは組み直したあとの群の高さだけ。畳むときは前の中身を一時借りて縮め、終わったら外す。
     動いている途中に押されたら、先に片づけて、いまの高さから折り返す。借りた行は鍵を外しておく——開き直しの
     組み直しが同じ物として使い回すと（js/keep.js）、畳む動きの終わりに、使い回した行ごと消える。 */
  const sliding = new WeakMap();
  function slide(r, run) {
    const was = r.getAttribute("aria-expanded") === "true";
    const turn = (x) => x.querySelector(".nt-twist svg"), mid = sliding.get(r.parentElement);
    const from = mid && [r.parentElement.getBoundingClientRect().height, turn(r) ? getComputedStyle(turn(r)).rotate : "none"];
    if (mid) mid();
    const kept = was ? [...r.parentElement.children].filter((x) => x !== r) : [];
    const sel = r.dataset.nb != null ? `.js-book[data-nb="${CSS.escape(r.dataset.nb)}"]`
      : r.dataset.fold != null ? `[data-fold="${CSS.escape(r.dataset.fold)}"]` : `.js-tree-note[data-id="${CSS.escape(r.dataset.id || "")}"]`;
    const ups = [];
    for (let a = r.parentElement; a; a = a.parentElement) ups.push(a);
    run();
    if (KN.motion.still()) return;
    const at = ups.find((a) => a.isConnected);
    const r1 = at && at.querySelector(sel);
    if (!r1 || r1 === r) return;
    const g = r1.parentElement;
    if (was) { kept.forEach((x) => { x.inert = true; x.dataset.key = ""; }); g.append(...kept); }
    if (g.lastElementChild === r1) return;
    const full = g.getBoundingClientRect().height;
    const shut = full - (g.lastElementChild.getBoundingClientRect().bottom - r1.getBoundingClientRect().bottom);
    const opt = { duration: KN.motion.ms("--m-grow"), easing: KN.motion.ease("--ease") };
    g.style.overflow = "clip";
    const anim = g.animate([{ height: `${from ? from[0] : was ? full : shut}px` }, { height: `${was ? shut : full}px` }], opt);
    if (turn(r1)) turn(r1).animate([{ rotate: from ? from[1] : was ? "90deg" : "0deg" }, { rotate: was ? "0deg" : "90deg" }], opt);
    const end = () => { anim.onfinish = anim.oncancel = null; anim.cancel(); sliding.delete(g); g.style.overflow = ""; kept.forEach((x) => x.remove()); };
    anim.onfinish = anim.oncancel = end;
    sliding.set(g, end);
  }

  /* 運んでいるあいだ、閉じた枝をその場で開く口（js/note-drag.js の expand。組み直すと運んでいる行が外れる）。 */
  const springs = new WeakMap();
  const opened = (r) => {
    r.setAttribute("aria-expanded", "true");
    const tw = r.querySelector(".nt-twist");
    if (tw) tw.setAttribute("aria-label", "閉じる");
  };
  /** 木の器に、つまんで運ぶ・キーで動かすを付ける（docs/notes-unify.md「並び」）。 */
  function carry(box, o) {
    KN.ui.rowMenus(box, ".nt-row[data-id], .nt-row[data-nb]", (r) => (r.dataset.nb != null ? menus().book(r.dataset.nb) : menus().row(r.dataset.id)));
    if (!KN.noteDrag) return;
    KN.noteDrag.attach(box, {
      ...o,
      expand: (r) => { const f = springs.get(r); if (f) { springs.delete(r); f(); } },
      done: () => { if (owedPaint) { owedPaint = false; renderBody(); } },
    });
  }
  /* 運んでいるあいだに来た組み直し（store の変わり目など）は、離してから一度。 */
  let owedPaint = false;
  const carrying = () => !!(KN.noteDrag && KN.noteDrag.isActive());

  /** ノートブックの行と、その中の木（表の行は並べない）。名前は、頭のある冊なら頭の紙、無ければその場で開く。
      ＋でその冊に書く（頭のある冊は頭の中に）。終わりにノートブックの無いノートの木。
      o … treeRows と同じ（kids は要らない）＋ curNb（印を付けるノートブック）＋ only（本棚の一冊の面：その冊だけ、
      開いたまま。冊の行は頭の見出しで、閉じない）。 */
  function bookRows(box, t, o) {
    const sub = { ...o, kids: (n) => t.branch(n.id) };
    const one = o.only != null;
    /* 本棚の一冊の面では、6つの棚は棚の色のごく薄いカード（docs/notes.md「6つの棚」）。 */
    (one ? [o.only] : N().notebooks()).forEach((nb) => {
      const key = `nb:${nb}`;
      const shelf = one ? SHELF[nb] : null;
      const tops = t.tops(nb);
      const h = t.head(nb);
      const open = tops.length > 0 && (one || o.open.has(key));
      const look = rowLook(0, open, o.stick && !one);
      const g = grp(key, shelf && nb);
      const r = node(html`
        <button type="button" class="nt-row is-book js-book ${look.cls}" role="treeitem" data-nb="${nb}" ${h ? html`data-id="${h.id}"` : ""} data-d="0" style="${look.style}"
                ${o.curNb === nb ? html`aria-current="true"` : ""} ${tops.length && !one ? html`aria-expanded="${String(open)}"` : ""}>
          ${one ? "" : twistOf(tops.length, open)}${book(nb)}<span class="nt-name">${nb}</span><span class="nt-add" role="button" aria-label="${nb} にノートを追加">${icon("plus")}</span>
        </button>`);
      r.addEventListener("click", (e) => {
        KN.motion.fire("select");
        if (e.target.closest(".nt-add")) { openNote(null, r, { ...(h ? { parent: h.id } : { nb }), tree: true, back: TREE_ROW }); return; }
        if (h && !e.target.closest(".nt-twist")) { o.onNote(h, r); return; }
        if (tops.length && !one) slide(r, () => { flip(o.open, key); o.redraw(); });
      });
      if (!one || h) g.append(KN.keep.row(r, h, ...tops));
      /* thinking の問いの答え（★でも枝のあるものでもない）は棚に並べない。入口は上の「問い」（まだの問いも答えも
         そこに一つ）。見せ方だけ——冊・本文は変えない。 */
      const ans = nb === THINK ? tops.filter((n) => !n.fav && !t.kids(n.id).length && offShelf(n)) : [];
      const own = ans.length ? tops.filter((n) => !ans.includes(n)) : tops;
      const fold = shelf && FOLD[nb] ? splitOld(own, t, FOLD[nb]) : null;
      const shown = fold ? fold.keep : own;
      const fill = (to) => { treeRows(to, shown, 1, sub); if (fold && fold.old.length) foldRows(to, nb, fold.old, o); };
      if (open) fill(g);
      else if (tops.length) springs.set(r, () => { o.open.add(key); opened(r); fill(r.parentElement); });
      box.append(g);
    });
    if (!one) treeRows(box, t.tops(""), 0, sub);
  }

  /* 前のもの（docs/notes-structure.md の段1）：棚の一段目で、★でも束でもなく、決めた日数触っていないノートを、
     棚の終わりの一行に畳む。開けば月ごと（新しい月から、月の中は並びの順）。見せ方だけ——並び・データは動かさず、
     直せば元の位置へ戻る。取り込んだまま触っていないものも畳む（「最近直した」と同じ見方）。数は出さない。
     畳んだ行は運ばない（.js-tree-note を付けない＝note-drag の的にも隣にもならない）。 */
  const FOLD = { thinking: 30 };
  const DAY_MS = 86400000;
  function splitOld(tops, t, days) {
    const edge = new Date(Date.now() - days * DAY_MS).toISOString();
    const keep = [], old = [];
    tops.forEach((n) => {
      const idle = (n.src && n.src.batch && String(n.updatedAt) <= String(n.src.batch)) || String(n.updatedAt || "") < edge;
      (!n.fav && !t.kids(n.id).length && idle ? old : keep).push(n);
    });
    return { keep, old };
  }
  function monthOf(n) {
    const d = new Date(n.updatedAt);
    if (Number.isNaN(d.getTime())) return { key: "", label: "日付なし" };
    const y = d.getFullYear(), m = d.getMonth() + 1;
    return { key: `${y}-${String(m).padStart(2, "0")}`, label: y === new Date().getFullYear() ? `${m}月` : `${y}年${m}月` };
  }
  function foldRows(box, nb, old, o) {
    const key = `old:${nb}`;
    if (old.some((n) => n.id === o.cur)) o.open.add(key);
    const months = new Map();
    old.forEach((n) => {
      const m = monthOf(n);
      if (!months.has(m.key)) months.set(m.key, { ...m, list: [] });
      months.get(m.key).list.push(n);
      if (n.id === o.cur) o.open.add(`${key}:${m.key}`);
    });
    const fold = (into, k, d, label, cls, fill) => {
      const open = o.open.has(k);
      const look = rowLook(d, open, o.stick, o.only != null);
      const g = grp(k);
      const r = node(html`
        <button type="button" class="nt-row ${cls} ${look.cls}" role="treeitem" data-fold="${k}" data-d="${d}" style="${look.style}" aria-expanded="${String(open)}">
          ${twistOf(true, open)}<span class="nt-name">${label}</span>
        </button>`);
      r.addEventListener("click", () => {
        KN.motion.fire("select");
        slide(r, () => { flip(o.open, k); o.redraw(); });
      });
      g.append(KN.keep.row(r));
      if (open) fill(g);
      into.append(g);
    };
    fold(box, key, 1, "以前のノート", "is-fold", (g) => {
      [...months.values()].sort((a, b) => (a.key < b.key ? 1 : -1)).forEach((m) => {
        fold(g, `${key}:${m.key}`, 2, m.label, "is-month", (mg) => m.list.forEach((n) => mg.append(oldRow(n, o))));
      });
    });
  }
  function oldRow(n, o) {
    const look = rowLook(3, false, false, o.only != null);
    const r = node(html`
      <button type="button" class="nt-row js-old-note" role="treeitem" data-id="${n.id}" data-d="3" style="${look.style}"
              ${n.id === o.cur ? html`aria-current="true"` : ""}>
        ${twistOf(0, false)}<span class="nt-name">${headOf(n) || "ノート"}</span>
      </button>`);
    r.addEventListener("click", () => { KN.motion.fire("select"); o.onNote(n, r); });
    const g = grp(n.id);
    g.append(KN.keep.row(r, n));
    return g;
  }

  /* 6つの棚（docs/notes.md「6つの棚」）：本棚の先頭・棚の絵と色・決まった柄。設定 notesShelfOpen（前の木の開け閉め）は
     読まない（値は消さない）。 */
  const SHELF = {
    thinking: { ico: "bulb" },
    reading: { ico: "study" },
    teaching: { ico: "chalkboard" },
    learning: { ico: "gradCap" },
    living: { ico: "home" },
    archive: { ico: "tidyBox" },
  };
  /* 考えたことの置き場（docs/thinking.md）。daily の「思考」の札・答える紙・＋問いをつくるの新しいノートはここへ。 */
  const THINK = "thinking";
  const shelfIcon =(k) => { const s = KN.iconsTodo && KN.iconsTodo.byKey(`do-${k}`); return s ? U.raw(s) : icon(k); };
  /** 木から開いた紙を閉じたら、ホームの木のその行に印（枝を開く。表の行なら表のノート、頭なら冊の行）。 */
  function reveal(id) {
    const t = N().tree();
    let n = N().get(id);
    homeNb = null;
    if (!n || n.deletedAt) { homeCur = null; return; }
    const up = t.parentOf(n.id);
    if (up && !t.branch(up.id).includes(n)) n = up;
    homeCur = n.id;
    if (n.notebook && !t.isHead(n.id)) treeOpen.add(`nb:${n.notebook}`);
    t.path(n.id).forEach((p) => { if (!t.isHead(p.id)) treeOpen.add(p.id); });
  }

  /** 印の行が見えていなければ、送る器の真ん中へ。印は戻った場所を一度見せるだけ——--m-flash のあと外す
      （残すと押した色が戻らないように見える）。左の木の印（開いている紙）は別で、残す。 */
  let curTimer = 0;
  function showCur() {
    clearTimeout(curTimer);
    curTimer = setTimeout(() => {
      homeCur = null;
      homeNb = null;
      if (els.body) els.body.querySelectorAll(`${TREE_ROW}[aria-current="true"]`).forEach((x) => x.removeAttribute("aria-current"));
    }, KN.motion.ms("--m-flash"));
    const sc = root ? KN.app.scrollerOf(root) : null;
    const r = els.body ? els.body.querySelector(`${TREE_ROW}[aria-current="true"]`) : null;
    if (!sc || !r) return;
    const a = sc.getBoundingClientRect();
    const b = r.getBoundingClientRect();
    if (b.top >= a.top && b.bottom <= a.bottom - 96) return;
    sc.scrollTop += b.top - a.top - (a.height - b.height) / 2;
  }

  /**
   * 問い（思考のホーム。docs/thinking.md「問いの面」）：ノートの「？」で始まる行・タグ「問い」のノート。日記からは引かない
   *（問いは自分でつくる）。どこにもしまわず、開くたびに引く（写さず引く）。数は出さない。
   * 答えのノート（頭の行が「？問い」）は答える紙で続きを書く。中身があれば「続きから考える」（最後に書いた順）、
   * 頭の行だけ（＋でつくった問い）は「まだの問い」の頭。ほかの「？」の行は元のノート・その日の daily へ。
   * 一区切り（設定 askRest。問いの字の鍵 → 時刻）は畳んだ段へ。
   */
  function askRows() {
    const F = KN.noteFormat;
    const rows = [];
    N().list().forEach((n) => {
      if (n.tags.includes(ASK_TAG)) rows.push({ n, text: headOf(n) || "", at: n.updatedAt });
      F.asks(n.body).forEach((a) => {
        const r = { n, line: a.line, text: a.text, at: n.updatedAt };
        if (a.line === 0) r.go = n.body.split("\n").slice(1).join("\n").trim() ? "go" : "new";
        rows.push(r);
      });
    });
    return rows.sort((x, y) => String(y.at).localeCompare(String(x.at)));
  }
  const askRest = () => { const m = (KN.store.get().settings || {}).askRest; return m && typeof m === "object" && !Array.isArray(m) ? m : {}; };
  /* 考えない：問いの元の問いを引かない。設定 askNo（問いの字の鍵 → { t, q, g }。reconcile に足さず
     読むところで既定）。字と系統も持つ——問いの元を作り直すとき、この系統を避けるため（設定 → バックアップで写す）。 */
  const askNo = () => { const m = (KN.store.get().settings || {}).askNo; return m && typeof m === "object" && !Array.isArray(m) ? m : {}; };
  function setNo(a, on) {
    KN.store.update((s) => {
      const m = { ...askNo() };
      if (on) m[askKey(a.q)] = { t: new Date().toISOString(), q: a.q, g: a.g || "" }; else delete m[askKey(a.q)];
      s.settings.askNo = m;
    });
  }
  function setRest(q, on) {
    KN.store.update((s) => {
      const m = { ...askRest() };
      if (on) m[askKey(q)] = new Date().toISOString(); else delete m[askKey(q)];
      s.settings.askRest = m;
    });
  }

  /** 畳んだ段は、組み直しても開いたまま（答えて閉じるたびに畳まれていた）。 */
  const foldOpen = new Set();
  function keepFold(k, d) {
    KN.keep.box(d).dataset.key = k;
    d.open = foldOpen.has(k);
    d.addEventListener("toggle", () => { if (d.open) foldOpen.add(k); else foldOpen.delete(k); });
    return d;
  }

  function askBody(box) {
    const rows = askRows();
    const rest = askRest();
    /* 同じ問いは一度だけ（答えのノートが先）。一区切りは畳んだ段へ。 */
    const seen = new Set(), go = [], made = [], left = [], resting = [];
    rows.filter((r) => r.go).concat(rows.filter((r) => !r.go)).forEach((r) => {
      const k = askKey(r.text);
      if (seen.has(k)) return;
      seen.add(k);
      if (rest[k]) resting.push(r);
      else (r.go === "go" ? go : r.go === "new" ? made : left).push(r);
    });
    made.sort((x, y) => String(y.n.createdAt).localeCompare(String(x.n.createdAt)));
    const no = askNo();
    const yet = askItems().filter((a) => !seen.has(askKey(a.q)) && !rest[askKey(a.q)] && !no[askKey(a.q)]);
    const restYet = askItems().filter((a) => !seen.has(askKey(a.q)) && rest[askKey(a.q)] && !no[askKey(a.q)]);
    const noYet = Object.values(no).filter((x) => x && x.q).sort((x, y) => String(y.t).localeCompare(String(x.t)));

    const add = node(html`<div class="notes-list notes-asks is-new"><div class="note-row is-card is-ask"><button class="note-open notes-ask-new js-ask-new">${icon("plus")}<span class="note-t">問いを追加</span></button></div></div>`);
    add.querySelector(".js-ask-new").addEventListener("click", () => { KN.motion.fire("select"); makeAsk(add.firstElementChild); });
    box.append(KN.keep.row(add));
    if (!rows.length && !yet.length && !restYet.length && !noYet.length) { box.append(node(html`<div class="empty"><h2 class="empty-title">問いはありません</h2></div>`)); return; }

    const card = (r) => {
      const el = node(html`
        <div class="note-row is-card is-ask" data-ask="${askKey(r.text)}" data-flip="${askKey(r.text)}">
          <button class="note-open js-open">
            <span class="note-t">${r.text}</span>
            <span class="note-foot">
              <span class="note-d">${shortOf(r.n)}</span>
              ${r.go ? "" : html`<span class="note-nb">${icon("notes")}<span>${headOf(r.n) || "ノート"}</span></span>`}
            </span>
          </button>
        </div>
      `);
      el.querySelector(".js-open").addEventListener("click", () => {
        KN.motion.fire("select");
        if (r.go) answer(r.text, { from: el });
        else openNote(r.n.id, el, r.line != null ? { line: r.line } : null);
      });
      KN.ui.pressMenu(el, () => menus().ask(r));
      return KN.keep.row(el, r.n, r.line, r.go, r.at);
    };
    const yetCard = (a) => {
      const el = node(html`
        <div class="note-row is-card is-ask is-yet" data-ask="${askKey(a.q)}" data-flip="${askKey(a.q)}">
          <button class="note-open js-answer"><span class="note-t">${a.q}</span>${a.from ? html`<span class="note-foot"><span class="note-nb">${a.from}</span></span>` : ""}</button>
          <button type="button" class="note-side js-ask-no" aria-label="この問いを非表示にする">${icon("close")}</button>
        </div>
      `);
      el.querySelector(".js-answer").addEventListener("click", () => { KN.motion.fire("select"); answer(a.q, { from: el }); });
      KN.ui.pressMenu(el, () => menus().ask({ text: a.q, item: a }));
      el.querySelector(".js-ask-no").addEventListener("click", () => {
        KN.motion.fire("select");
        /* その場で縮んで薄れてから書く（書けば app の subscribe が組み直し、残りが FLIP で詰まる。
           自分でも組み直すと二度組みになり、滑りかけた行が跳ぶ）。 */
        const put = () => {
          setNo(a, true);
          KN.ui.toast("この問いを非表示にしました", { action: { label: "元に戻す", onClick: () => setNo(a, false) } });
        };
        if (KN.motion.still()) { put(); return; }
        el.classList.add("is-m-delete");
        setTimeout(put, KN.motion.ms("--m-delete"));
      });
      return KN.keep.copy(el, a);
    };
    /* 考えない問い：畳んだ段に、押せば戻す（字だけ。答えの紙は開かない）。 */
    const noCard = (x) => {
      const el = node(html`
        <div class="note-row is-card is-ask is-no" data-flip="no:${askKey(x.q)}">
          <span class="note-open"><span class="note-t">${x.q}</span></span>
          <button type="button" class="note-side js-ask-back" aria-label="この問いを再表示">${icon("undo")}</button>
        </div>
      `);
      el.querySelector(".js-ask-back").addEventListener("click", () => { KN.motion.fire("select"); setNo(x, false); });
      return KN.keep.copy(el, x);
    };
    const listOf = (cls, items, fn) => { const l = KN.keep.box(node(html`<div class="notes-list notes-asks ${cls}" data-key="${cls}"></div>`)); items.forEach((x) => l.append(fn(x))); return l; };

    if (go.length) box.append(secTitle("続きから考える"), listOf("is-go", go, card));
    if (made.length || yet.length) {
      box.append(secTitle("これから考える"));
      if (made.length) box.append(listOf("is-yet is-made", made, card));
      /* 分け（g）ごとに小さな見出し。出典（from）があれば足に。 */
      let more = null, g = null;
      yet.forEach((a) => {
        if (!more || a.g !== g) {
          g = a.g;
          if (g) box.append(node(html`<div class="notes-sec is-sub"><div class="section-title">${g}</div></div>`));
          more = KN.keep.box(node(html`<div class="notes-list notes-asks is-yet" data-key="g:${g || ""}"></div>`));
          box.append(more);
        }
        more.append(yetCard(a));
      });
    }
    if (left.length) box.append(secTitle("ノート内の問い"), listOf("is-left", left, card));
    if (resting.length || restYet.length) {
      const d = keepFold("rest", node(html`<details class="notes-rest"><summary class="notes-sec"><span class="section-title">区切りをつけた問い</span>${icon("chevron")}</summary></details>`));
      d.append(listOf("is-rest", resting, card));
      restYet.forEach((a) => d.lastElementChild.append(yetCard(a)));
      box.append(d);
    }
    if (noYet.length) {
      const d = keepFold("no", node(html`<details class="notes-rest is-no"><summary class="notes-sec"><span class="section-title">非表示の問い</span>${icon("chevron")}</summary></details>`));
      d.append(listOf("is-no", noYet, noCard));
      box.append(d);
    }
  }

  /** ＋問いをつくる：頭の行が「？問い」だけのノート（答えのノートと同じ形。同期・控え・書き出しはノートのまま）。
      同じ問いがあればつくらず、その問いを開く。 */
  function makeAsk(from) {
    if (N().state() !== "on") return;
    const box = node(html`<label class="field is-page"><textarea class="textarea is-ruled js-q" rows="3" aria-label="問い" placeholder="問い" enterkeyhint="done"></textarea></label>`);
    const ta = box.querySelector(".js-q");
    let dup = null;
    const close = async () => {
      const q = ta.value.replace(/\s+/g, " ").trim().replace(/^[？?]\s*/, "");
      if (!q) return;
      const k = askKey(q);
      const hit = askRows().find((r) => askKey(r.text) === k);
      const item = askItems().find((a) => askKey(a.q) === k);
      if (hit || item) { dup = hit || { text: item.q, go: "yet" }; }
      else {
        const n = N().draft();
        n.notebook = THINK;
        n.body = `？${q}`;
        if (!N().put(n)) { KN.ui.toast("ノートに保存できませんでした"); return; }
        await N().flush();
        if (N().pending(n.id)) { KN.ui.toast("ノートに保存できませんでした"); return; }
      }
      if (dup) {
        const d = dup;
        KN.ui.toast("同じ問いがあります", { action: { label: "開く", onClick: () => {
          if (d.go) answer(d.text);
          else openNote(d.n.id, null, d.line != null ? { line: d.line } : null);
        } } });
      }
      if (root && page().k === "ask") renderBody();
    };
    onEnter(ta, () => h.close());
    /* ＋問いをつくるのカードから膨らみ、閉じたら、できた問いのカード（無ければ＋）へ縮む。 */
    const own = (k) => root && root.querySelector(`.notes-asks .note-row[data-ask="${CSS.escape(k)}"]`);
    /* 中身は一つの欄なので、背いっぱいのカード（is-card）にしない（画面いっぱいに空きが出る）。 */
    const h = KN.ui.sheet({
      title: "問いを追加",
      content: box,
      clear: true,
      guard: false,
      grow: from && from.isConnected ? {
        from,
        back: () => {
          const q = ta.value.replace(/\s+/g, " ").trim().replace(/^[？?]\s*/, "");
          return (q && own(askKey(q))) || (root && root.querySelector(".notes-asks.is-new .note-row")) || null;
        },
      } : null,
      footer: node(html`<button class="btn btn-primary btn-block js-ok">追加</button>`),
      onClose: close,
    });
    h.el.querySelector(".js-ok").addEventListener("click", () => { KN.motion.fire("select"); h.close(); });
    KN.ui.focusNow(ta);
  }

  /** 先哲（docs/cards-spec.md）：頭に「一枚ひく」、下へ考えたいのノート——自分の行を足したもの（最後に書いた順）と、まだのもの。
      数は出さない。ノートは冊 thinking・タグ「先哲」のまま（棚に並べないのは見せ方だけ）。 */
  function sageBody(box) {
    const add = node(html`<div class="notes-list notes-asks is-new"><div class="note-row is-card is-ask"><button class="note-open notes-ask-new js-card-draw">${icon("quote")}<span class="note-t">カードを引く</span></button></div></div>`);
    add.querySelector(".js-card-draw").addEventListener("click", () => {
      KN.motion.fire("select");
      KN.cards.open({ from: add.firstElementChild, onTake: () => { if (root && page().k === "sage") renderBody(); } });
    });
    box.append(KN.keep.row(add));
    const list = N().list().filter(isSage);
    const by = (k) => (x, y) => String(y[k]).localeCompare(String(x[k]));
    const go = list.filter(KN.cards.own).sort(by("updatedAt"));
    const yet = list.filter((n) => !KN.cards.own(n)).sort(by("createdAt"));
    const card = (n) => {
      const el = node(html`
        <div class="note-row is-card is-ask is-sage">
          <button class="note-open js-open"><span class="note-t">${headOf(n) || "ノート"}</span><span class="note-foot"><span class="note-d">${shortOf(n)}</span></span></button>
        </div>`);
      el.querySelector(".js-open").addEventListener("click", () => { KN.motion.fire("select"); openNote(n.id, el); });
      KN.ui.pressMenu(el, () => menus().row(n.id, true));
      return KN.keep.row(el, n);
    };
    const listOf = (cls, items) => { const l = KN.keep.box(node(html`<div class="notes-list notes-asks ${cls}" data-key="${cls}"></div>`)); items.forEach((n) => l.append(card(n))); return l; };
    if (go.length) box.append(secTitle("続きから考える"), listOf("is-go", go));
    if (yet.length) box.append(secTitle("これから考える"), listOf("is-yet", yet));
    if (!list.length) box.append(node(html`<div class="empty"><h2 class="empty-title">引いたカードはありません</h2></div>`));
  }

  /** 問い・先哲の面へ（archive の考える・帯の席の近道から）。 */
  function toFace(k) {
    if (page().k === k) { renderBody(0); return; }
    go({ k });
  }
  const asks = () => toFace("ask"), sages = () => toFace("sage");

  /** 面を降りる・戻る。降りる前の送りを持っておき、戻ったらそこへ。 */
  /** fly … 本棚の表紙が飛んでくる（面は寄せずに、行が上から順に入る）。 */
  function go(p) {
    KN.searchAll.close();
    const sc = root ? KN.app.scrollerOf(root) : null;
    page().y = sc ? sc.scrollTop : 0;
    pages.push(p);
    pick = p.pick || null;
    renderBody(0);
    faceIn(1);
  }
  /** slid … 払って戻ったとき（面はもう指で動かした。重ねて流さない）。 */
  function back(slid, i = pages.length - 2) {
    if (i < 0 || i >= pages.length - 1) return;
    pages.length = i + 1;
    renderBody(page().y || 0);
    if (slid !== true) faceIn(-1);
  }
  /** ‹ を押さえた一覧：いまの面より手前の面を、近い順に。paper … 紙の ‹ なら、下に重なる紙と、いまの面から。 */
  const nameOf = (p) => ({ home: "Notes", list: "すべてのノート", ask: "問い", sage: "先哲の言葉" })[p.k] || p.v || "未分類";
  function way(paper) {
    const under = paper ? papers.slice(0, papers.indexOf(paper)).reverse() : [], on = KN.app.activeScreen() === "notes";
    return under.map((x) => ({ label: N().headOf(N().get(x.id) || {}) || "ノート", onPick: () => toNote(x.id) }))
      .concat(paper && !on ? { label: KN.app.nameOf(KN.app.activeScreen()), onPick: () => closePapers() }
        : pages.slice(0, paper ? pages.length : -1).map((p, i) => ({ label: nameOf(p), onPick: () => { closePapers(); back(false, i); } })).reverse());
  }
  /** 面が移る一拍：降りるときは右から、戻るときは左から（帯の題はそのまま）。 */
  const faceIn = (dir) => KN.motion.turn(els.body, dir);
  /** 帯の題：ホームは「Notes」、降りた面はその名前と ‹。 */
  function paintTitle() {
    if (!KN.head.notesTitle) return;
    const p = page();
    KN.head.notesTitle(p.k === "list" ? html`<span>すべてのノート</span>` : p.k === "ask" ? html`<span>問い</span>`
      : p.k === "sage" ? html`<span>先哲の言葉</span>`
      : p.k === "nb" ? html`<span>${p.v || "未分類"}</span>` : "",
      pages.length > 1 ? back : null, again, () => way());
    paintMid();
  }
  /** 真ん中の一覧を出すか：すべてのノート・問い・探しているときだけ。ホームは木｜本文の二列
      （ホームの中身は左の木と同じなので。docs/desk.md）。効くのは css の notes-dock の中だけ。 */
  function paintMid() {
    document.documentElement.classList.toggle("notes-mid", page().k !== "home" || searching() || seeking);
  }
  /** 席をもう一度押したら、ホームへ。ホームに居れば断る（今までどおり）。 */
  function again() {
    KN.searchAll.close();
    if (pages.length < 2) return false;
    pages = [pages[0]];
    renderBody(pages[0].y || 0);
    faceIn(-1);
    return true;
  }

  /** カードの並び。o … { open(n, el) } 押したとき（無ければ書く紙を重ねる）。 */
  function cards(list, t, o, cls, key) {
    const box = KN.keep.box(node(html`<div class="notes-list ${cls || ""}" ${key ? html`data-key="${key}"` : ""}></div>`));
    list.forEach((n) => box.append(row(n, t, o)));
    return box;
  }

  /** 一覧を月の見出しで区切る（月ごとに一つの箱。見出しは、その中だけで上に留まる）。月は並びの日（直した日・作った日）から。 */
  function months(box, list, t) {
    const key = byCreated() ? "createdAt" : "updatedAt";
    let at = null, part = [];
    const flush = () => {
      if (!part.length) return;
      const mon = KN.keep.box(node(html`<section class="nt-mon" data-key="m:${at || "none"}">${at ? html`<div class="nt-month" role="heading" aria-level="3">${at}</div>` : ""}</section>`));
      mon.append(cards(part, t, null, "", at || "none"));
      box.append(mon);
      part = [];
    };
    list.forEach((n) => {
      const d = new Date(n[key]);
      const m = isNaN(d.getTime()) ? "" : `${d.getFullYear()}年${d.getMonth() + 1}月`;
      if (m !== at) { flush(); at = m; }
      part.push(n);
    });
    flush();
  }

  /* ---------------- 絞り込みのチップ ----------------

     すべて・★・ノートブック ⌄・タグ ⌄。ノートブックとタグは名前を列に並べず、
     押すとそのすぐ下の小窓に（折り返して）並べます——一列に並べて横へ
     流すと、タグが増えたとき探せない。選んだら、その札に
     名前が出ます。件数は出しません（daily の席なので）。「すべて」のほかに選べる
     ものが無ければ、列ごと出しません。 */
  function chipRow(all) {
    const onFav = !!pick && pick.k === "fav", hasFav = onFav || all.some((n) => n.fav);   // ★を押して一つも無ければ、無いと言う（すべてを出すと、★が全部に見える）
    const books = N().notebooks({ used: true });
    const tags = N().tagNames();
    /* 選んでいた名前が無くなっていたら（消した・付け替えた）、すべてへ。 */
    if (pick && !(onFav || (pick.k === "nb" ? books.includes(pick.v) : tags.includes(pick.v)))) pick = null;
    if (!hasFav && !books.length && !tags.length) return null;

    const chip = (k, inner, on, label) => html`
      <button class="chip js-pick" data-k="${k}" aria-pressed="${String(on)}"
              ${label ? html`aria-label="${label}"` : ""}>${inner}</button>`;
    /* ノートブック・タグの札：選んでいればその名前、いなければ種類の名前と ⌄。 */
    const menu = (k, word, mark) => {
      const mine = !!pick && pick.k === k;
      return chip(k, mine ? html`${mark(pick.v)}<span>${pick.v}</span>`
        : html`<span>${word}</span>${icon("chevron-down")}`, mine);
    };
    const el = node(html`
      <div class="chip-row notes-chips" role="group" aria-label="絞り込み">
        ${chip("all", "すべて", !pick)}
        ${hasFav ? chip("fav", icon("star"), !!pick && pick.k === "fav", "スター付き") : ""}
        ${books.length ? menu("nb", "ノートブック", book) : ""}
        ${tags.length ? menu("tag", "タグ", dot) : ""}
      </div>
    `);
    el.addEventListener("click", (e) => {
      const b = e.target.closest(".js-pick");
      if (!b) return;
      const k = b.dataset.k;
      KN.motion.fire("select");
      if (k === "nb" || k === "tag") { pickFilter(b, k, KN.keep.now(el)[k]); return; }
      /* ★をもう一度押したら、すべてへ戻ります。 */
      pick = k === "fav" && !(pick && pick.k === "fav") ? { k } : null;
      renderBody();
    });
    KN.ui.pressMenus(el, ".js-pick", (b) => { const k = b.dataset.k; return pick && pick.k === k && (k === "nb" || k === "tag") ? menus()[k === "nb" ? "book" : "tag"](pick.v) : menus().gate(k); });
    return KN.keep.boxes(KN.keep.box(el, { nb: books, tag: tags }), ".chip");
  }

  /* 絞り込みの小窓：名前を折り返して並べ、押すとその名前で絞って閉じる。選んでいる
     名前をもう一度押したら、すべてへ。 */
  function pickFilter(anchor, k, names) {
    const box = node(html`<div class="note-pick"><div class="chip-row js-chips"></div></div>`);
    const chipsEl = box.querySelector(".js-chips");
    let p = null;
    names.forEach((v) => {
      const on = !!pick && pick.k === k && pick.v === v;
      const b = node(html`
        <button class="chip js-filter-pick" aria-pressed="${String(on)}">
          ${k === "nb" ? book(v) : dot(v)}<span>${v}</span>
        </button>`);
      b.addEventListener("click", () => {
        U.haptic();
        pick = on ? null : { k, v };
        if (p) p.close();
        renderBody();
      });
      chipsEl.append(b);
    });
    p = popOver(anchor, { side: "left", label: k === "nb" ? "ノートブック" : "タグ" });
    p.el.classList.add("is-pick");
    p.el.append(box);
    p.place();
  }

  /* 一覧の行：題（★は付いたものだけ）／抜粋一行／添え書き一行（冊の色の印・冊・短い日付・タグ。溢れたタグは切れる）。
     右の四角は画像のあるノートだけ。★の付け外しは行の小窓（右クリック・長押し）と紙の「⋯」（shopping と同じ）。 */
  function row(n, t, o) {
    const head = headOf(n);
    const lead = leadOf(n);
    /* 中のノートには、親の題を小さく添えます。 */
    const up = t ? t.parentOf(n.id) : null;
    const where = [n.notebook, up && !t.isHead(up.id) ? headOf(up) : ""].filter(Boolean).join(" › ");
    const pic = picOf(n);
    const el = node(html`
      <div class="note-row is-card" data-id="${n.id}">
        <button class="note-open js-open">
          <span class="note-hd"><span class="note-t">${head}</span>${n.fav ? html`<span class="note-star" aria-label="スター付き">${icon("star")}</span>` : ""}</span>
          ${lead ? html`<span class="note-x">${lead}</span>` : ""}
          <span class="note-foot">
            ${where ? html`<span class="note-nb"><span class="note-mk" ${cover(n.notebook)}></span><span>${where}</span></span>` : ""}
            <span class="note-d">${shortOf(n)}</span>
            ${n.tags.map((g) => html`<span class="note-tag">${dot(g)}<span>${g}</span></span>`)}
          </span>
        </button>
        ${pic ? html`<span class="nt-cv is-mini" ${cover(n.notebook)} ${pic} aria-hidden="true"></span>` : ""}
      </div>
    `);
    el.querySelector(".js-open").addEventListener("click", () => (o && o.open ? o.open(n, el) : openNote(n.id, el)));
    KN.ui.pressMenu(el, () => menus().row(n.id));
    const cv = el.querySelector(".nt-cv");
    if (cv) KN.keep.loose(cv, "is-pic", "style");   // 写真はあとから入る
    return KN.keep.row(paintPics(el), n, n.notebook, o);
  }


  /** 移したと言う。元に戻すは、移す前の親・冊・並びへ（was … move の返す控え）。 */
  const sayMoved = (was, then) => was && KN.ui.toast("移動しました", { action: { label: "元に戻す", onClick: () => { N().unplace(was); if (then) then(); } } });

  /** まとめて選ぶ（js/pick-many.js）。行から選べるのは、平らな一覧（すべて・絞り込み）だけ。返すのは選びはじめる手。 */
  let startPick = null;
  const flat = () => page().k === "list";
  const wirePick = () => { startPick = KN.pickMany.wire(root, {
    rows: ".notes-list:not(.notes-asks) .note-row.is-card[data-id]", id: (el) => el.dataset.id,
    can: () => flat() && !KN.store.replica(), start: () => closePapers(), tools: (ids, end) => menus().many(ids, end),
  }); };
  const pickFrom = (id) => ((id == null || flat()) && !KN.store.replica() ? () => { KN.searchAll.close(); if (!flat()) go({ k: "list" }); startPick(id); } : null);

  /** 長押し・右クリックの候補（js/note-menus.js）。 */
  let menuKit = null;
  const menus = () => menuKit || (menuKit = KN.noteMenus({
    open: (id, el, o) => openNote(id, el, o), headOf, pickTags, pickNotebook, pickPlace, sayMoved, pickFrom, makeAsk, openTrash, setNo, setRest, isSage,
    isRest: (q) => !!askRest()[askKey(q)],
    repaint: () => { if (root) renderBody(); },
    at: (id) => (root && [...root.querySelectorAll(`[data-id="${CSS.escape(id)}"]`)].find((e) => e.getClientRects().length)) || els.body,
    shelved: () => N().list().filter((n) => !offShelf(n)),
    thinking: () => { const off = askRest(); return askRows().filter((r) => r.go && !off[askKey(r.text)]).map((r) => r.n); },
  }));

  /* ---------------- 書く紙 ----------------

     ＋も一覧の行も、同じ紙を開きます（読む画面と編集ボタンは作りません）。
     保存は黙って：記憶は打つたびに直し、入れ物へは打ち終わりの少しあと
     （notes-idb.js）。閉じても払っても、閉じた拍に書き切ります。 */
  /* from … 押した一覧のカード。紙はそのカードから膨らむ。
     o … { parent: 親の id（中に足す）, nb: ノートブック（その面の＋）, within: 戻り先のカードを探す場所,
           after: 閉じたあとに, made: 新しいノートを作った拍に（帯の＋が id を控える）, calm: 焦点を奪わない } */
  function openNote(id, from, o) {
    o = o || {};
    const st = N().state();
    if (st !== "on") {
      KN.ui.toast(st === "off" ? "ノートを開けませんでした" : "ノートを読み込み中です");
      return;
    }
    const F = KN.noteFormat;
    const fresh = !id;
    const note = fresh ? N().draft() : N().get(id);
    if (!note) return;
    /* 右の段は一枚（中のノートから開いたものだけ重ねる）。同じノートならそのまま。 */
    const dock = docked() && !o.within;
    if (dock && papers.length) {
      if (!fresh && papers[papers.length - 1].id === id) return;
      /* 閉じた拍に一覧が組み直され、押した行からカーソルが外れる——組み直した同じ行の同じ口へ戻す（閉じたら帰る先）。 */
      const was = document.activeElement, row = was && was.closest && was.closest("[data-id]");
      closePapers(true);
      if (row && !was.isConnected && root) {
        const r2 = root.querySelector(`[data-id="${CSS.escape(row.dataset.id)}"]`);
        const to = r2 && (was.classList[0] ? r2.querySelector(`.${CSS.escape(was.classList[0])}`) : r2);
        if (to) to.focus({ preventScroll: true });
      }
    }
    if (fresh) {
      const up = o.parent ? N().get(o.parent) : null;
      if (up) { note.parent = up.id; note.notebook = up.notebook; }
      else if (o.nb) note.notebook = o.nb;
      if (o.made) o.made(note);
    }
    let stored = !fresh;
    /* 閉じたときの「更新しました」は、開いたときと比べて決めます。 */
    const look = (n) => JSON.stringify(n ? [n.title, n.body, n.notebook, n.tags, !!n.fav, n.createdAt, !!n.noTime] : null);
    const opened = fresh ? null : look(note);
    let h = null;
    let closed = false;
    let fold = null;
    N().begin(note.id);
    if (!fresh && note.fav) seenNow(note.id);

    /* 全画面の一枚（記事を書くときは全画面が使いやすい）。ノートブックは頭の行（‹ の隣）、
       タグは日時と同じ行。題のまわりで一行ぶん浮く（キーボードが出ると、書く場所が狭い）。 */
    const body = node(html`
      <div class="note-edit">
        <nav class="note-path js-path" aria-label="階層" hidden></nav>
        <div class="note-cover js-cover" aria-hidden="true"></div>
        <textarea class="note-title-in grow-field js-title" placeholder="タイトル" aria-label="タイトル"
                  rows="1" autocomplete="off" enterkeyhint="next"></textarea>
        <div class="note-sub">
          <button type="button" class="note-when js-when" aria-label="作成日 ${stampOf(note.createdAt, note.noTime)}">${stampOf(note.createdAt, note.noTime)}</button>
          <div class="note-labels js-labels"></div>
        </div>
        <div class="note-view js-view" hidden></div>
        <div class="note-view note-live js-live" aria-label="本文" data-own-scroll hidden></div>
        <div class="note-ink js-ink">
          <textarea class="note-body-in grow-field js-text" aria-label="本文" rows="6" data-own-scroll></textarea>
          <div class="note-hl js-hl" aria-hidden="true"></div>
        </div>
        <section class="note-kids js-kids"></section>
        <section class="note-kids js-back"></section>
      </div>
    `);
    /* 頭の行のまん中：ノートブック。下へ送って大きな題が隠れたら、その
       上に題を小さく出す（Notion の形。情報が上にまとまる）。 */
    const mid = node(html`
      <div class="note-head-mid">
        <span class="note-head-t js-head-t" aria-hidden="true"></span>
        <button class="note-nb-btn js-nb"><span class="nb-ico">${icon("book")}</span><span class="js-nb-name"></span></button>
      </div>
    `);
    const headT = mid.querySelector(".js-head-t");
    const titleIn = body.querySelector(".js-title");
    const textIn = body.querySelector(".js-text");
    const viewEl = body.querySelector(".js-view");
    const ink = body.querySelector(".js-ink");
    const hl = body.querySelector(".js-hl");
    const liveEl = body.querySelector(".js-live");
    /* 値は欄へ直に入れます（テンプレートに書くと、textarea は頭の改行を
       一つ落とします——本文は打ったままの形で持つので。docs/notes.md）。 */
    titleIn.value = note.title;
    textIn.value = note.body;
    const paintHeadT = () => { headT.textContent = titleIn.value.trim(); };
    paintHeadT();
    /* 送る器（紙の本体）。欄の高さを測り直すあいだ、送った位置を持っておく
       ——測るために欄を一瞬 0 にすると、器の中身が縮んで送りが頭へ戻される
       （打つたび・道具を押すたびに一番上へ飛び、iOS がカーソルを
       見えるぎりぎり＝キーボードの際へ送り直す）。 */
    const scroller = () => (h ? h.el.querySelector(".sheet-body") : null);
    /* 「一番下へ」を出すか見直す（紙を組んだあとで中身が入る）。 */
    let paintEnd = () => {};
    const keepScroll = (fn) => {
      const sc = scroller();
      const top = sc ? sc.scrollTop : 0;
      fn();
      if (sc && sc.scrollTop !== top) sc.scrollTop = top;
    };
    /* 題は折り返して全部見せます（長い本の題が右で切れないように）。改行は持たない一行なので、
       貼った改行は空白に。 */
    const growTitle = () => U.fitFields || keepScroll(() => {
      titleIn.style.height = "0";
      titleIn.style.height = `${titleIn.scrollHeight}px`;
    });

    /* ---- 書いているあいだの色付け（編集中も太字を見せる） ----

       欄（textarea）は字に色も太さも付けられない。欄の字は透かし、同じ字を同じ位置に
       並べた写し（.note-hl、KN.noteFormat.ink）を重ねる。打つ・変換・選ぶ・取り消すは
       欄のまま。写しの字の位置が欄とずれるとカーソルが字から外れるので、
       ・字の形は欄から写す（COPY）。
       ・欄の中の左右の空き（iOS の textarea は消せない空きを左右に持つ）は実測する
         （inkInset）。
       ・写しの高さが欄の字の高さと違ったら（折り返しがずれた）、その紙では色付けを
         やめて素の字に戻す（.is-plain）。 */
    const COPY = ["boxSizing", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
      "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "borderStyle",
      "fontFamily", "fontSize", "fontStyle", "fontWeight", "fontStretch", "fontVariant", "fontFeatureSettings",
      "lineHeight", "letterSpacing", "wordSpacing", "textAlign", "textIndent", "textTransform",
      "tabSize", "wordBreak", "overflowWrap", "lineBreak"];
    /* 写しに欄の字の形と幅を着せる。gap は欄の中の左右の空き。 */
    const dress = (el, w, gap) => {
      const cs = getComputedStyle(textIn);
      COPY.forEach((k) => { el.style[k] = cs[k]; });
      el.style.width = `${w}px`;
      el.style.textJustify = cs.textJustify || "";
      if (gap) {
        el.style.paddingLeft = `${(parseFloat(cs.paddingLeft) || 0) + gap}px`;
        el.style.paddingRight = `${(parseFloat(cs.paddingRight) || 0) + gap}px`;
      }
    };
    /* 欄の中の左右の空き。折り返す境目のまわりの長さの点の行を並べ、欄と写しで折り返しの
       数が揃う空きを探す（点は字の間で折れないので、幅の違いがそのまま折り返しの数に出る）。
       揃わなければ null。 */
    const inkInset = (w) => {
      const base = "position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;overflow:hidden;";
      const pd = document.createElement("div");
      pd.style.cssText = `${base}white-space:pre`;
      dress(pd, w, 0);
      pd.style.width = "auto";
      pd.textContent = ".".repeat(200);
      ink.append(pd);
      const dotW = pd.getBoundingClientRect().width / 200 || 5;
      const n0 = Math.max(1, Math.floor((w - 14) / dotW) - 2);
      const dots = Array.from({ length: Math.ceil(14 / dotW) + 6 }, (_, i) => ".".repeat(n0 + i)).join("\n");
      const pt = document.createElement("textarea");
      pt.className = "note-body-in";
      pt.style.cssText = `${base}width:${w}px;height:0;min-height:0`;
      pt.value = dots;
      ink.append(pt);
      const want = pt.scrollHeight;
      pt.remove();
      pd.style.whiteSpace = "pre-wrap";
      pd.textContent = dots;
      let found = null;
      for (const gap of [0, 3, 2, 4, 1, 5, 6]) {
        dress(pd, w, gap);
        pd.style.height = "0";
        pd.style.minHeight = "0";
        if (Math.abs(pd.scrollHeight - want) < 1) { found = gap; break; }
      }
      pd.remove();
      return found;
    };
    let inkW = -1;
    let inkGap = 0;
    const inkOn = () => !ink.classList.contains("is-plain") && !textIn.hidden;
    const paintInk = () => {
      if (!inkOn()) return;
      const w = textIn.getBoundingClientRect().width;
      if (!w) return;
      if (w !== inkW) {
        inkW = w;
        const gap = inkInset(w);
        if (gap == null) { ink.classList.add("is-plain"); return; }
        inkGap = gap;
        dress(hl, w, gap);
      }
      F.ink(textIn.value, hl);
    };

    /* 本文の欄は高さが伸びます（中で送らない。送るのは紙）。
       CSS が伸ばす端末では測らず、写しと高さが揃うかだけ見る。欄が下の限り（38vh）に
       居るあいだは中身の高さが見えないので、写しがはみ出さないかだけ。 */
    const fitGrow = () => {
      paintInk();
      if (!inkOn()) return;
      const th = textIn.offsetHeight;
      const hh = hl.offsetHeight;
      const atMin = th <= (parseFloat(getComputedStyle(textIn).minHeight) || 0) + 1;
      if (atMin ? hh > th + 1 : Math.abs(hh - th) > 1) ink.classList.add("is-plain");
    };
    const grow = () => (U.fitFields ? fitGrow() : keepScroll(() => {
      paintInk();
      const s = textIn.style;
      s.minHeight = "0";
      s.height = "0";
      const textH = textIn.scrollHeight;
      s.minHeight = "";
      s.height = `${textH}px`;
      if (inkOn() && Math.abs(hl.offsetHeight - textH) > 1) ink.classList.add("is-plain");
    }));

    /* カーソルの行の上下（欄の上端から）。欄は中で送らないので、同じ字と
       幅の写しを画面の外に流して測ります。 */
    let mirror = null;
    let mirrorW = -1;
    let lineBox = { lh: 28, pad: 0 };
    const caretBox = (at) => {
      if (!mirror) {
        mirror = document.createElement("div");
        mirror.setAttribute("aria-hidden", "true");
        mirror.append(document.createTextNode(""), document.createElement("span"));
        document.body.append(mirror);
      }
      /* 字の形を写すのは、幅が変わったときだけ（打つたびに写すと重い）。 */
      const w = textIn.getBoundingClientRect().width;
      if (w !== mirrorW) {
        mirrorW = w;
        const cs = getComputedStyle(textIn);
        mirror.style.cssText = "position:fixed;left:-10000px;top:0;visibility:hidden;pointer-events:none;"
          + "white-space:pre-wrap;height:auto;overflow:hidden;contain:layout style";
        dress(mirror, w, inkGap);
        lineBox = { lh: parseFloat(cs.lineHeight) || 28, pad: parseFloat(cs.paddingTop) || 0 };
      }
      const v = textIn.value;
      const end = v.indexOf("\n", at);
      const mark = mirror.lastChild;
      mirror.firstChild.nodeValue = v.slice(0, at);
      /* 行の残りも流す（折り返しは、カーソルのあとの字でも変わる）。 */
      mark.textContent = v.slice(at, end < 0 ? v.length : end) || "\u200b";
      /* 行の高さはどの行も同じ。印の箱の上端は字の上端（行の上端より行間の半分
         下）なので、行の上端へそろえる。 */
      const { lh, pad } = lineBox;
      const top = pad + Math.floor((mark.offsetTop - pad) / lh) * lh;
      return { top, bottom: top + lh, lh };
    };

    const blank = () => !titleIn.value.trim() && !textIn.value.trim();
    /* 一つ前の本文（「[[」を打った拍を見分ける。N1 の brackets）。 */
    let prevV = textIn.value;
    const sync = () => {
      if (!stored) {
        if (blank()) return;          // 何か書くまでは置きません
        if (!N().put(note)) return;
        stored = true;
      }
      N().edit(note.id, { title: titleIn.value, body: textIn.value });
    };

    /* ---- 読むときは整え、書くときは印 ----

       本文の欄に居ないあいだは、整えた姿（.note-view）を出します。押すと、
       押した行の終わりにカーソルを入れて素の文字へ。**押した流れの中で
       同期に focus します**（iOS はそうしないとキーボードを出さない）。
       欄から出たら（キーボードを閉じた・題へ移った）、また整えた姿へ。 */
    let writing = false;
    /* 見たまま（js/note-live.js。docs/notes-unify.md「書き方：見たまま」）。本文の正は書く欄（textIn）のまま、
       書くあいだの画面だけ行の並び。開いて戻して一字でも違うノートと、印で書く端末は今の書く欄。 */
    let lv = false;
    const ed = () => (lv ? liveEl : textIn);
    /* 見たままの表のマスは欄の中の別の打つ欄（note-live.js の table）。 */
    const inEd = () => document.activeElement === ed() || (lv && liveEl.contains(document.activeElement));
    /** いまの本文（見たままで書いているあいだは並びから写した字が新しい）。 */
    const val = () => (lv && writing ? live.md() : textIn.value);
    /** 選んでいる範囲（本文の位置）。 */
    const selNow = () => (lv ? (live.sel() || lastSel) : [textIn.selectionStart, textIn.selectionEnd]);
    const setSel = (s, e) => { if (lv) live.place(s, e); else textIn.setSelectionRange(s, e); };
    let finder = null;   // ノート内を検索（js/note-find.js）
    const paintView = () => { F.render(textIn.value, viewEl); paintPics(); paintCover(); paintToc(); if (finder) finder.again(); };
    /* 口絵（意3 ④）：一枚目の画像を題の上に。一覧の表紙（picOf）と同じ出どころ・同じ塗り。鍵のあいだは組まない。
       読めるまで枠だけ取る（is-wait）——開いてから絵が出ると、題と本文が一コマで約190px 下へ跳んだ。読めない画像なら枠を畳む。 */
    const coverEl = body.querySelector(".js-cover");
    const paintCover = () => {
      const I = KN.noteImg;
      const id = (!(KN.lock && KN.lock.hides("notes")) && I && I.idsIn(textIn.value)[0]) || "";
      if ((coverEl.dataset.pic || "") === id) return;
      coverEl.classList.remove("is-pic");
      coverEl.classList.toggle("is-wait", !!id);
      coverEl.dataset.pic = id;
      if (!id) return;
      const put = (v) => {
        if (coverEl.dataset.pic !== id) return;
        coverEl.classList.remove("is-wait");
        if (v && v.url) { U.setVar(coverEl, "--pic", `url("${v.url}")`); coverEl.classList.add("is-pic"); }
      };
      if (I.known(id)) put(I.known(id)); else I.look(id).then(put);
    };
    /* 画像の行（docs/image-design.md）：幅いっぱいの画像。見つからない・入れ物が開かない日は、
       灰色の枠に絵だけ（行は残る）。読むのは開いたノートが参照するものだけ。 */
    const showPic = (el, v) => {
      el.classList.remove("is-gone");
      el.textContent = "";
      if (v.w && v.h) el.style.aspectRatio = `${v.w} / ${v.h}`;
      const im = document.createElement("img");
      im.alt = "";
      im.src = v.url;
      el.append(im);
      el.classList.add("is-on");
      el.setAttribute("role", "button");
      el.setAttribute("aria-label", "画像");
    };
    /* ファイルの行（PDF）。手元に無ければ薄くして Dropbox から取る（開いたときに取っておく）。 */
    const paintFiles = () => {
      const D = KN.noteFile;
      viewEl.querySelectorAll(".nv-file").forEach((el) => {
        const id = el.dataset.file;
        if (D && D.known(id)) return;
        el.classList.add("is-away");
        if (!D) return;
        const name = el.textContent;
        D.look(id).then((url) => url || D.pull(id, name).then((ok) => (ok ? D.look(id) : null))).then((url) => {
          if (url && el.isConnected) el.classList.remove("is-away");
        });
      });
    };
    const paintPic = (el) => {
      const I = KN.noteImg;
      const id = el.dataset.img;
      const v = I && I.known(id);
      if (v) { showPic(el, v); return; }
      (I ? I.look(id) : Promise.resolve(null)).then((got) => {
        if (!el.isConnected) return;
        if (got) showPic(el, got);
        else { el.classList.add("is-gone"); el.innerHTML = icon("image"); }
      });
    };
    const paintPics = () => {
      paintFiles();
      viewEl.querySelectorAll(".nv-img").forEach(paintPic);
    };
    /* 整えた姿と書く欄は、見出しの大きさや印のぶん行の高さが違う。入れ替わる
       ときは、カーソルの行が画面の同じ高さに留まるよう送り直す（でないと、
       キーボードを閉じたとたんに読んでいたところがずれる）。 */
    const lineOfView = (at) => [...viewEl.children].find((el) => at <= Number(el.dataset.end)) || null;
    const toView = () => {
      const sc = scroller();
      let at = selNow()[1];
      let was = null;
      if (writing && sc && lv) {
        /* 見たままは読む姿と同じ形なので、カーソルの行の頭を同じ高さに。 */
        const el = live.lineEl(at);
        if (el) { was = el.getBoundingClientRect().top; at = live.startOf(el); }
      } else if (writing && sc && !textIn.hidden) was = textIn.getBoundingClientRect().top + caretBox(at).top;
      writing = false;
      paintView();
      viewEl.hidden = false;
      textIn.hidden = true;
      liveEl.hidden = true;
      if (h) h.el.classList.remove("is-writing");
      const ln = was != null ? lineOfView(at) : null;
      if (ln) sc.scrollTop += ln.getBoundingClientRect().top - was;
    };
    /** 見たままで書くか（端末の決まりと、開いて戻して一字も違わないこと）。並べるのもここ。 */
    const goLive = () => {
      if (!live || marksPref()) return false;
      if (live.load(textIn.value)) return true;
      liveEl.textContent = "";
      return false;
    };
    const toWrite = (caret) => {
      if (finder) finder.close();
      writing = true;
      viewEl.hidden = true;
      lv = goLive();
      liveEl.hidden = !lv;
      ink.hidden = lv;
      textIn.hidden = lv;
      if (lv) {
        try { liveEl.focus({ preventScroll: true }); } catch (_) { liveEl.focus(); }
        const c = caret != null ? caret : Math.min(lastSel[1], textIn.value.length);
        live.place(c, c);
      } else {
        grow();
        try { textIn.focus({ preventScroll: true }); } catch (_) { textIn.focus(); }
        if (caret != null) textIn.setSelectionRange(caret, caret);
      }
      if (h) h.el.classList.add("is-writing");
      paintTools();
    };
    /** 押した点の字が、行の中身（.nv-t）の何字めか。と、その字の高さの真ん中。 */
    const caretAt = (x, y) => {
      if (document.caretRangeFromPoint) {
        const c = document.caretRangeFromPoint(x, y);
        if (c) return [c.startContainer, c.startOffset];
      } else if (document.caretPositionFromPoint) {
        const c = document.caretPositionFromPoint(x, y);
        if (c) return [c.offsetNode, c.offset];
      }
      return [null, 0];
    };
    /** 押した字が、字のまま書いた URL・メールなら、その先（純正のメモと同じ。押せば開く。書く姿ではただの字）。 */
    const bareAt = (x, y) => {
      const [node, off] = caretAt(x, y);
      const hit = node && node.nodeType === 3 && viewEl.contains(node) && F.bares(node.data).find((u) => u.a <= off && off <= u.b);
      if (!hit) return "";
      const rg = document.createRange();
      rg.setStart(node, hit.a);
      rg.setEnd(node, hit.b);
      return [...rg.getClientRects()].some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) ? hit.href : "";
    };
    const pointIn = (ln, x, y) => {
      const t = ln.querySelector(".nv-t");
      if (!t) return null;
      const [node, off] = caretAt(x, y);
      if (!node || !t.contains(node)) return null;
      const rg = document.createRange();
      rg.setStart(t, 0);
      rg.setEnd(node, off);
      const k = rg.toString().length;
      rg.setStart(node, off);
      const box = rg.getClientRects()[0] || rg.getBoundingClientRect();
      return { k, mid: box && box.height ? (box.top + box.bottom) / 2 : y };
    };
    /* 鍵盤：読む姿の本文にも Tab で止まり、Enter で書く（中のリンクとチェックへは Tab で続けて行ける）。 */
    if (!("ontouchstart" in window)) {
      viewEl.tabIndex = 0;
      viewEl.setAttribute("role", "group");
      viewEl.setAttribute("aria-label", "本文");
      viewEl.addEventListener("keydown", (e) => {
        if (e.target !== viewEl || !U.isEnter(e)) return;
        e.preventDefault();
        toWrite(null);
      });
    }
    viewEl.addEventListener("click", (e) => {
      /* 画像は、写真の画面で全体（書く欄へは入らない）。 */
      const pic = e.target.closest(".nv-img.is-on");
      if (pic) {
        e.stopPropagation();
        KN.motion.fire("select");
        openPicture(pic);
        return;
      }
      /* リンク：中のノートは紙を重ねる（重ねた紙にあればそこまで戻る）、外は新しい窓（a の既定の動き）。
         どちらも書く欄へは入らない。 */
      const link = e.target.closest(".nv-link");
      if (link) {
        e.stopPropagation();
        if (!link.dataset.note) return;
        e.preventDefault();
        KN.motion.fire("select");
        const to = N().get(link.dataset.note);
        if (!to || to.deletedAt) { KN.ui.toast("ノートが見つかりませんでした"); return; }
        sync();
        toNote(to.id);
        return;
      }
      /* ファイルは、端末の見る口で開く（書く欄へは入らない）。 */
      const doc = e.target.closest(".nv-file");
      if (doc) {
        e.stopPropagation();
        if (!openFile(doc.dataset.file, doc.textContent)) KN.ui.toast("まだ同期されていません");
        return;
      }
      /* チェックの四角は、整えた姿のまま付け外し（書く欄へは入らない）。 */
      const box = e.target.closest(".js-tick");
      if (box) {
        e.stopPropagation();
        U.haptic();
        hist.note("tick", true);
        const at = Number(box.closest("[data-at]").dataset.at);
        textIn.value = F.toggleTask(textIn.value, at);
        changed();
        return;
      }
      const bare = bareAt(e.clientX, e.clientY);
      if (bare) {
        e.stopPropagation();
        KN.motion.fire("select");
        if (/^http/.test(bare)) window.open(bare, "_blank", "noopener"); else location.href = bare;
        return;
      }
      const ln = e.target.closest("[data-at]");
      /* カーソルは押した字に（行の終わりにすると、長い段落では何行も下へ
         飛ぶ）。字が取れなければ行の終わり。 */
      const hit = ln ? pointIn(ln, e.clientX, e.clientY) : null;
      const start = ln ? Number(ln.dataset.at) : 0;
      const at = hit ? start + F.sourceAt(textIn.value.slice(start, Number(ln.dataset.end)), hit.k)
        : ln ? Number(ln.dataset.end) : textIn.value.length;
      /* 押した字（取れなければ行の頭）の高さを、入れ替わる前に測っておき、書く欄
         でも同じ高さに来るよう送る（見出しは整えた姿のほうが大きいので、そのまま
         だと行がずれる）。高さは行の真ん中で比べる（字の箱と行の箱は上端が違う）。 */
      const r = ln ? ln.getBoundingClientRect() : null;
      const was = hit ? hit.mid : r ? r.top : null;
      toWrite(at);
      const sc = scroller();
      if (was != null && sc && lv) {
        const c = hit ? live.caretRect() : null;
        const el = hit ? null : live.lineEl(start);
        const now = c ? (c.top + c.bottom) / 2 : el ? el.getBoundingClientRect().top : null;
        if (now != null) sc.scrollTop += now - was;
      } else if (was != null && sc) {
        const c = caretBox(hit ? at : start);
        sc.scrollTop += textIn.getBoundingClientRect().top + (hit ? (c.top + c.bottom) / 2 : c.top) - was;
      }
      afterKeyboard(showCaret);
    });

    /* ---- カーソルの行を見せる ----

       紙の送りを ui.js の「欄を真ん中へ」に任せない（data-own-scroll）。
       本文の欄は中身ぶん伸びるので、いつも「見えきっていない」と読まれ、
       欄の真ん中が画面の真ん中へ来る——打ち始めると題ごと上へ飛ぶ。動かすのは、隠れたぶんだけ。
       底は道具の帯の上端（帯は中身の上に浮いている）。どの行で打っていても、
       カーソルの行の下に一行ぶんの余白を残す——iOS に任せると、
       帯を知らないので行はキーボードの際（帯の裏）に寄り、読めない。
       カーソルは欄の中で測る（caretBox）ので、欄の底を見せようとして題ごと送ることはない。 */
    const showCaret = () => {
      const sc = scroller();
      if (!sc || !writing || !inEd()) return;
      let c;
      if (lv) c = live.caretRect();
      else {
        const b = caretBox(textIn.selectionEnd);
        const t = textIn.getBoundingClientRect();
        c = { top: t.top + b.top, bottom: t.top + b.bottom, lh: b.lh };
      }
      if (!c) return;
      const s = sc.getBoundingClientRect();
      const bar = tools.getBoundingClientRect();
      const floor = (bar.height ? Math.min(s.bottom, bar.top) : s.bottom) - c.lh - 8;
      const ceil = s.top + 12;
      if (c.bottom > floor) sc.scrollTop += c.bottom - floor;
      else if (c.top < ceil) sc.scrollTop -= ceil - c.top;
      paintEnd();
    };
    /* キーボードが出きるまで紙は縮み続けるので、何度か見直す（ui.js と同じ拍）。 */
    const afterKeyboard = (fn) => {
      [140, 340, 620].forEach((ms) => setTimeout(() => {
        if (!closed && inEd()) fn();
      }, ms));
    };
    [textIn, liveEl].forEach((x) => x.addEventListener("focusin", () => {
      if (!writing) toWrite(null);
    }));
    /* キーボードの高さが変わったら（出きる・絵文字や予測の棚が出入りする）、
       カーソルの行をもう一度帯の上へ。--vvh を書く app.js のあとで測る。 */
    const vv = window.visualViewport;
    const onViewport = () => requestAnimationFrame(() => {
      if (closed || !writing) return;
      if (!lv) grow();
      showCaret();
    });
    if (vv) vv.addEventListener("resize", onViewport);
    /* ほかのアプリへ移った拍の blur は、キーボードを閉じたのではない。書く姿・カーソル・送りを
       そのまま持っておき、戻ったら欄へ戻す（読む姿へ替えると、隠した欄から焦点が消えて画面も動く）。 */
    let away = null;
    /* 横にして案内が覆っているあいだ（covered）と、回した直後（turnAt）も離れた拍——回した拍に WebKit が blur を
       送ることがあり、縦へ戻した直後にも横のあいだの blur が遅れて届く（重い拍）。 */
    let turnAt = -1e9;
    const leaving = () => document.hidden || !document.hasFocus() || covered.matches || performance.now() - turnAt < 800;
    const hold = () => {
      const sc = scroller();
      away = { sel: selNow(), top: sc ? sc.scrollTop : null };
      /* もう前に居る（戻った直後の遅れた blur）なら、すぐ欄へ。 */
      if (!document.hidden && !covered.matches) requestAnimationFrame(onBack);
    };
    [textIn, liveEl].forEach((x) => x.addEventListener("focusout", () => {
      if (writing && !closed && leaving()) { hold(); return; }
      /* 道具の帯を押した拍の blur は、帯が自分で欄へ戻します。 */
      setTimeout(() => {
        if (away || closed || !writing || inEd()) return;
        if (leaving()) { hold(); return; }
        toView();
      }, 0);
    }));
    const onTurn = () => { turnAt = performance.now(); onBack(); };
    const onBack = () => {
      if (!away || document.hidden || covered.matches || !document.hasFocus()) return;
      const a = away;
      away = null;
      if (closed || !writing || inEd()) return;
      const sc = scroller();
      try { ed().focus({ preventScroll: true }); } catch (_) { ed().focus(); }
      if (inEd()) setSel(a.sel[0], a.sel[1]);
      if (sc && a.top != null) sc.scrollTop = a.top;
    };
    document.addEventListener("visibilitychange", onBack);
    window.addEventListener("pageshow", onBack);
    window.addEventListener("focus", onBack);
    turning.addEventListener("change", onTurn);

    /* ---- やり直し（道具の帯の ↶ ↷）。前の版とは別で、紙を開いているあいだだけ ---- */
    const hist = F.history(
      () => { const [s, e] = selNow(); return { v: val(), s, e }; },
      (st2) => {
        textIn.value = st2.v;
        if (writing && lv) live.set(st2.v, [st2.s, st2.e]);
        else if (writing) textIn.setSelectionRange(st2.s, st2.e);
        changed();
      },
    );
    /* 中身が変わったあとに、いつも通る道。 */
    const changed = () => {
      prevV = val();
      if (writing && lv) { if (live.md() !== textIn.value) live.set(textIn.value); showCaret(); }
      else if (writing) { grow(); showCaret(); } else paintView();
      sync();
      paintTools();
    };
    /* 置き換えを一つ当てる（道具の帯・改行の続き）。 */
    const apply = (r, kind) => {
      if (!r) return;
      hist.note(kind, true);
      if (lv && writing) {
        const v = live.md();
        textIn.value = v.slice(0, r.from) + r.text + v.slice(r.to);
        live.set(textIn.value, [r.s, r.e]);
      } else {
        textIn.setRangeText(r.text, r.from, r.to, "end");
        textIn.setSelectionRange(r.s, r.e);
      }
      changed();
    };

    /* 見たままの欄の手（js/note-live.js の create）。行をまたぐ差し替えは apply、打った字は input で書く欄へ写す。 */
    const live = KN.noteLive ? KN.noteLive.create(liveEl, {
      apply: (r, kind) => apply(r, kind),
      note: (kind) => hist.note(kind),
      input: () => {
        textIn.value = live.md();
        showCaret();
        sync();
        paintTools();
        brackets(live.composing());
      },
      files: (d) => pasteFiles(d),
      undo: () => hist.undo(),
      redo: () => hist.redo(),
      bold: () => TOOLS.find((x) => x.k === "bold").run(),
      tick: (at) => {
        U.haptic();
        hist.note("tick", true);
        const s = selNow();
        textIn.value = F.toggleTask(live.md(), at);
        live.set(textIn.value, s);
        changed();
      },
      /* 終わりより下を押した：終わりが画像・線なら空の行を足してそこへ。 */
      tail: () => {
        const v = live.md();
        const last = v.slice(v.lastIndexOf("\n") + 1);
        if (["rule", "img", "file"].includes(F.parse(last).kind)) apply({ from: v.length, to: v.length, text: "\n", s: v.length + 1, e: v.length + 1 }, "br");
        else live.place(v.length);
      },
      paint: paintPic,
      pic: (el) => { KN.motion.fire("select"); openPicture(el); },
      file: (el) => { if (!openFile(el.dataset.file, el.textContent)) KN.ui.toast("まだ同期されていません"); },
      /* パソコンで ⌘／Ctrl を押しながら：中のノートは紙を重ねる、外は新しい窓。 */
      link: (a) => {
        const href = a.dataset.href || "";
        if (!href.startsWith("note:")) { window.open(href, "_blank", "noopener,noreferrer"); return; }
        const to = N().get(href.slice(5));
        if (!to || to.deletedAt) { KN.ui.toast("ノートが見つかりませんでした"); return; }
        sync();
        toNote(to.id);
      },
    }) : null;

    textIn.addEventListener("beforeinput", (e) => {
      const t = e.inputType || "";
      if (t === "insertLineBreak" || t === "insertParagraph") {
        if (e.isComposing) return;
        const r = F.onEnter(textIn.value, textIn.selectionStart, textIn.selectionEnd);
        if (r) { e.preventDefault(); apply(r, "br"); return; }
        hist.note("br", true);
        return;
      }
      if (t === "historyUndo" || t === "historyRedo") return;
      hist.note(t.startsWith("delete") ? "del" : "type");
    });
    titleIn.addEventListener("input", () => {
      if (titleIn.value.includes("\n")) {
        const at = titleIn.selectionStart;
        titleIn.value = titleIn.value.replace(/\r?\n/g, " ");
        titleIn.setSelectionRange(at, at);
      }
      growTitle();
      paintHeadT();
      sync();
    });
    textIn.addEventListener("input", (e) => { grow(); showCaret(); sync(); paintTools(); brackets(e.isComposing); });
    textIn.addEventListener("compositionend", () => setTimeout(() => { if (!closed) brackets(false); }, 0));

    /* ---- ノートへのリンク。「[[」と打つか道具の帯の鎖から、題で選ぶ → `[題](note:id)`。
       選んでいるあいだ紙は読む姿に戻るので、決めたら書く欄の字（textIn）へ当てて、選んだ指の流れで書く姿へ。
       mode "br" は打った「[[」を置き換える、"sel" は選んでいた一行の字を見せる字にする。 ---- */
    const linkAt = (s, e, mode) => {
      const v0 = val();
      const label0 = mode === "sel" && e > s && !v0.slice(s, e).includes("\n") ? v0.slice(s, e) : "";
      if (mode !== "br" && !label0) s = e;
      pickNote((id) => {
        const to = id && N().get(id);
        if (!to || closed) return;
        const v = val();
        /* 選んでいるあいだに字が変わっていたら、置き換えずに元の位置へ足す。 */
        if (v !== v0) { s = Math.min(e, v.length); e = s; }
        const label = (label0 || headOf(to) || "ノート").replace(/\[/g, "［").replace(/\]/g, "］").replace(/\s*\n\s*/g, " ");
        const text = `[${label}](note:${to.id})`;
        const c = s + text.length;
        apply({ from: s, to: e, text, s: c, e: c }, "tool");
        if (!writing) toWrite(c);
      }, { title: "リンク先を選択", skip: note.id });
    };
    /* 帯の＋：親を入れ物へ置き、中に新しいノートを開く。題を付けて閉じたら、押した場所へリンクを貼る
       （何も書かずに閉じたら貼らない。選んでいるあいだ親の字は動かない）。 */
    const addChild = ([s, e]) => {
      if (!settle()) return;
      let kid = null;
      openNote(null, null, {
        parent: note.id, within: kidsEl, back: ".nt-row",
        made: (n) => { kid = n; },
        after: () => {
          paintKids();
          const to = kid && N().get(kid.id);
          if (closed || !to || to.deletedAt) return;
          const v = val();
          const at = Math.min(s, v.length), end = Math.min(Math.max(e, at), v.length);
          const label = (headOf(to) || "ノート").replace(/\[/g, "［").replace(/\]/g, "］").replace(/\s*\n\s*/g, " ");
          const text = `[${label}](note:${to.id})`;
          apply({ from: at, to: end, text, s: at + text.length, e: at + text.length }, "tool");
        },
      });
    };
    /** 打って「[[」（全角も）になったら選ぶ紙。変換のあいだは見ない（決まってから）。 */
    const brackets = (composing) => {
      if (composing) return;
      const v = val();
      const grew = v.length > prevV.length;
      prevV = v;
      const [s, c] = selNow();
      if (!grew || !writing || s !== c || !/^(\[\[|［［)$/.test(v.slice(c - 2, c)) || /[[［]/.test(v[c - 3] || "")) return;
      linkAt(c - 2, c, "br");
    };
    /* 題で改行を押したら、本文へ。 */
    titleIn.addEventListener("keydown", (e) => {
      if (!KN.util.isEnter(e)) return;
      e.preventDefault();
      toWrite(0);
    });

    /* ---- 道具の帯（キーボードの上） ----

       本文に居るあいだだけ出ます。押しても欄からカーソルを奪わないよう、
       押し始めの既定を止めます（キーボードが下がらない）。的は 40px 以上で、
       入らなければ横へ送る（順は同じ）。キーボードを閉じる口は置かない（iOS の
       キーボードの上の ✓ が閉じる）。 */
    const TOOLS = [
      { k: "undo", ico: "undo", label: "取り消す", run: () => hist.undo() },
      { k: "redo", ico: "redo", label: "やり直す", run: () => hist.redo() },
      { k: "bold", ico: "bold", label: "太字",
        run: () => {
          /* 見たままで太字の終わりに居れば、太字の外へ出る（続けて打つ字は細い）。 */
          if (lv && writing && live.leave()) { paintTools(); return; }
          const [s, e] = selNow();
          apply(F.bold(val(), s, e), "tool");
        } },
      { k: "head", ico: "heading", label: "見出し" },
      { k: "bullet", ico: "list", label: "箇条書き" },
      { k: "num", ico: "numbers", label: "番号付きリスト" },
      { k: "task", ico: "checkbox", label: "チェックリスト" },
      { k: "quote", ico: "quote", label: "引用" },
      { k: "rule", ico: "minus", label: "区切り線",
        run: () => apply(F.rule(val(), selNow()[0]), "tool") },
      { k: "outdent", ico: "outdent", label: "インデントを減らす",
        run: () => apply(F.shift(val(), ...selNow(), -1), "tool") },
      { k: "indent", ico: "indent", label: "インデントを増やす",
        run: () => apply(F.shift(val(), ...selNow(), 1), "tool") },
      { k: "image", ico: "image", label: "画像", run: () => pickImage() },
      { k: "link", ico: "link", label: "リンク", run: () => linkAt(...selNow(), "sel") },
      /* 右端の＋（縦線で分ける）：中に新しいノートを足し、書いて閉じたらカーソルの場所へ `[題](note:id)` を貼る。 */
      { k: "child", ico: "plus", label: "子ノートを追加", run: () => addChild(selNow()) },
    ];
    const tools = node(html`
      <div class="note-tools" role="toolbar" aria-label="書式">
        ${TOOLS.map((t) => html`<button type="button" class="note-tool js-tool${t.k === "child" ? " note-tool-add" : ""}" data-k="${t.k}" aria-label="${t.label}">${icon(t.ico)}</button>`)}
      </div>
    `);
    const keep = (e) => e.preventDefault();
    tools.addEventListener("pointerdown", keep);
    tools.addEventListener("mousedown", keep);
    tools.addEventListener("click", (e) => {
      const b = e.target.closest(".js-tool");
      if (!b) return;
      const k = b.dataset.k;
      if (b.getAttribute("aria-disabled") === "true") return;
      U.haptic();
      /* 押した拍にカーソルが外れていたら（端末によっては帯を押すと欄から
         出る）、最後に居た場所へ戻してから当てます。 */
      if (!inEd()) {
        const [s0, s1] = lastSel;
        toWrite(null);
        setSel(s0, s1);
      }
      const t = TOOLS.find((x) => x.k === k);
      if (t.run) t.run();
      else apply(F.setKind(val(), ...selNow(), k), "tool");
    });
    /* ---- 画像。押した流れで選ぶ口を開く（iOS はカメラ・写真を選ばせる）。縮めて書けたと
       分かってから、カーソルの行の下に参照の一行。書いているあいだは帯の絵を薄くするだけ。 ---- */
    const fileIn = node(html`<input type="file" accept="image/*,application/pdf" multiple hidden class="js-pic-in">`);
    body.append(fileIn);
    let picking = false;
    let pickAt = 0;
    const pickImage = () => {
      if (picking || !KN.noteImg || KN.noteImg.state() !== "on") return;
      pickAt = selNow()[1];
      fileIn.value = "";
      fileIn.click();
    };
    fileIn.addEventListener("change", () => {
      const files = [...(fileIn.files || [])];
      fileIn.value = "";
      takeFiles(files, pickAt);
    });
    /** 画像・PDF を、at の行の下へ順に入れる（選んだもの・貼ったもの・落としたもの）。 */
    const takeFiles = async (files, from) => {
      if (!files.length || picking) return;
      picking = true;
      paintTools();
      let at = Math.min(from, textIn.value.length);
      for (const f of files) {
        /* PDF はそのまま（note-file.js）、ほかは縮めた画像に。 */
        const D = KN.noteFile && KN.noteFile.takes(f) ? KN.noteFile : null;
        let line = null;
        try {
          if (D) { const got = await D.add(f); line = D.refLine(got.id, got.name); }
          else line = KN.noteImg.refLine(await KN.noteImg.add(f));
        } catch (_) { line = null; }
        if (closed) break;
        if (!line) { KN.ui.toast(D ? "ファイルを保存できませんでした" : "画像を保存できませんでした"); break; }
        const v = val();
        let r = F.putLine(v, Math.min(at, v.length), line);
        /* 見たままでは、終わりの画像の下に空の行（触れない塊の後ろにもカーソルを置けるように）。 */
        if (lv && writing && r.to === v.length) r = { ...r, text: `${r.text}\n`, s: r.s + 1, e: r.s + 1 };
        apply(r, "tool");
        at = r.s;
      }
      picking = false;
      if (!closed) paintTools();
    };
    /* 写真アプリで写した画像を貼る・iPad やパソコンで引きずって落とす。字も一緒に来たら、貼るのは字のほう。
       落としたら、その行の下へ（読む姿のままでも入る）。 */
    const canPic = () => !!KN.noteImg && KN.noteImg.state() === "on";
    const filesIn = (d) => (canPic() ? [...((d && d.files) || [])].filter((f) => /^image\//.test(f.type) || (KN.noteFile && KN.noteFile.takes(f))) : []);
    const pasteFiles = (d) => { const fs = filesIn(d); if (fs.length) takeFiles(fs, selNow()[1]); return !!fs.length; };
    textIn.addEventListener("paste", (e) => {
      const d = e.clipboardData;
      if (!d) return;
      const md = KN.noteClip.read(d);
      if (!md) { if (pasteFiles(d)) e.preventDefault(); return; }
      if (!KN.noteClip.rich(md)) return;   // 素の字はブラウザのまま
      e.preventDefault();
      apply(KN.noteClip.place(textIn.value, textIn.selectionStart, textIn.selectionEnd, md), "paste");
    });
    /* 読む姿から写す：箇条の印・見出し・太字を落とさない（js/note-clip.js）。 */
    viewEl.addEventListener("copy", (e) => {
      const ws = window.getSelection();
      if (ws && ws.rangeCount && !ws.isCollapsed) KN.noteClip.write(e, KN.noteClip.picked(viewEl, textIn.value, ws.getRangeAt(0)));
    });
    const dragsFile = (e) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files") && canPic();
    const dropAt = (e) => {
      const ln = !writing && e.target.closest("[data-at]");
      if (ln) return Number(ln.dataset.end);
      const c = writing && lv && document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
      if (c && liveEl.contains(c.startContainer)) window.getSelection().setBaseAndExtent(c.startContainer, c.startOffset, c.startContainer, c.startOffset);
      return writing ? selNow()[1] : textIn.value.length;
    };
    body.addEventListener("dragover", (e) => { if (!dragsFile(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; body.classList.add("is-drop"); });
    body.addEventListener("dragleave", (e) => { if (!body.contains(e.relatedTarget)) body.classList.remove("is-drop"); });
    body.addEventListener("drop", (e) => { if (!dragsFile(e)) return; e.preventDefault(); body.classList.remove("is-drop"); takeFiles(filesIn(e.dataTransfer), dropAt(e)); });
    let lastSel = [textIn.value.length, textIn.value.length];
    const paintTools = () => {
      if (inEd()) lastSel = selNow();
      const can = hist.can();
      const v = val();
      const at = (inEd() ? selNow() : lastSel)[0];
      const kind = F.kindAt(v, Math.min(at, v.length));
      /* 表のマスの中では、行の形を変える道具は効かない（表が崩れる）。 */
      const cell = lv && writing && live.inCell();
      tools.querySelectorAll(".js-tool").forEach((b) => {
        const k = b.dataset.k;
        if (k === "undo" || k === "redo") b.setAttribute("aria-disabled", String(!can[k]));
        else if (cell && k !== "bold") b.setAttribute("aria-disabled", "true");
        else if (k === "image") {
          b.hidden = !KN.noteImg || KN.noteImg.state() !== "on";
          b.setAttribute("aria-disabled", String(picking));
        }
        else if (k === "bold") b.setAttribute("aria-pressed", String(F.boldAt(v, Math.min(at, v.length))));
        else {
          b.removeAttribute("aria-disabled");
          if (["head", "bullet", "num", "task", "quote"].includes(k)) b.setAttribute("aria-pressed", String(kind === k));
        }
      });
    };
    /* カーソルが動いたら、押されている印を合わせます。 */
    const onSel = () => { if (writing && inEd()) paintTools(); };
    document.addEventListener("selectionchange", onSel);

    /* ---- ノートブック（左上）とタグ（右上）。段3の口を、頭の行へ ---- */
    const labelsEl = body.querySelector(".js-labels");
    const nbBtn = mid.querySelector(".js-nb");
    const setLabels = (patch) => {
      if (stored) N().setLabels(note.id, patch);
      else {
        if ("notebook" in patch) {
          const nb = String(patch.notebook || "").trim();
          if (nb !== note.notebook) delete note.parent;
          note.notebook = nb;
        }
        if ("tags" in patch) note.tags = N().cleanTags(patch.tags);
      }
      paintLabels();
      paintPath();
    };
    const paintLabels = () => {
      nbBtn.querySelector(".js-nb-name").textContent = note.notebook || "ノートブック";
      if (note.notebook) nbBtn.style.setProperty("--cat", inkOf("nb", note.notebook));
      else nbBtn.style.removeProperty("--cat");
      nbBtn.classList.toggle("is-empty", !note.notebook);
      nbBtn.querySelector(".nb-ico").replaceWith(note.notebook ? node(book(note.notebook)) : node(html`<span class="nb-ico">${icon("book")}</span>`));
      labelsEl.innerHTML = "";
      labelsEl.append(node(html`
        <div class="note-labels-in">
          ${note.tags.map((t) => html`<button class="chip js-tags">${dot(t)}<span>${t}</span></button>`)}
          <button class="chip note-tag-add js-tags" aria-label="タグ">${icon("plus")}${note.tags.length ? "" : html`<span>タグ</span>`}</button>
        </div>
      `));
      labelsEl.querySelectorAll(".js-tags").forEach((b) => b.addEventListener("click", () => {
        KN.motion.fire("select");
        pickTags(b, note, (tags) => setLabels({ tags }));
      }));
    };
    nbBtn.addEventListener("click", () => {
      KN.motion.fire("select");
      pickNotebook(nbBtn, note, (name) => setLabels({ notebook: name }));
    });
    paintLabels();

    /* ---- 作った日（Evernote から移した過去のノートを、その日へ） ----
       日時を押すと、年・月・日の回る列。日を変えたら「時刻なし」（noTime）に
       します——移した日の時刻は、そのノートの時刻ではないので。 */
    const whenBtn = body.querySelector(".js-when");
    whenBtn.addEventListener("click", () => {
      KN.motion.fire("select");
      pickDate(whenBtn, note.createdAt, (iso) => {
        if (stored) N().setCreated(note.id, iso, true);
        else { note.createdAt = iso; note.noTime = true; }
        whenBtn.textContent = stampOf(note.createdAt, note.noTime);
        whenBtn.setAttribute("aria-label", `作成日 ${whenBtn.textContent}`);
      });
    });

    /* ---- 道すじと中のノート（docs/notes-unify.md「画面」） ----
       道すじは親があるときだけ、題の上に（ノートブック › 親 › …）。三つより深ければ真ん中を「…」に畳み、
       押すと全部出す。本文の下に中のノートのカード（作った順）。 */
    const me = { id: note.id, h: null };
    const pathEl = body.querySelector(".js-path");
    const kidsEl = body.querySelector(".js-kids");
    let pathOpen = false;
    const paintPath = () => {
      const up = note.parent ? N().get(note.parent) : null;
      const tr = N().tree();
      const ups = (!up || up.deletedAt ? [] : stored ? tr.path(note.id) : tr.path(up.id).concat(up)).filter((n) => !tr.isHead(n.id));
      pathEl.innerHTML = "";
      pathEl.hidden = !ups.length;
      if (!ups.length) return;
      let parts = (note.notebook ? [{ nb: note.notebook }] : []).concat(ups.map((n) => ({ n })));
      if (!pathOpen && parts.length > 3) parts = [parts[0], { more: true }, parts[parts.length - 1]];
      parts.forEach((x, i) => {
        if (i) pathEl.append(node(html`<span class="note-path-sep" aria-hidden="true">›</span>`));
        const b = x.more ? node(html`<button type="button" aria-label="階層をすべて表示"><span>…</span></button>`)
          : x.nb ? node(html`<button type="button">${book(x.nb)}<span>${x.nb}</span></button>`)
            : node(html`<button type="button"><span>${headOf(x.n) || "ノート"}</span></button>`);
        b.addEventListener("click", () => {
          KN.motion.fire("select");
          if (x.more) { pathOpen = true; paintPath(); }
          else if (x.nb) toBook(x.nb);
          else toNote(x.n.id);
        });
        pathEl.append(b);
      });
    };
    /* 中のノートも木の行（答えの11「ノートの中の子も行」）。▸ でその場に開く。表の行は、この紙では並べる
       （表の中から開けるようになるまで）。 */
    const kidsOpen = new Set();
    const paintKids = () => {
      if (closed) return;
      kidsEl.innerHTML = "";
      const t = stored ? N().tree() : null;
      const kids = t ? t.kids(note.id) : [];
      if (!kids.length) return;
      kidsEl.append(node(html`<div class="section-title">子ノート</div>`));
      const box = node(html`<div class="nt-tree" role="tree" aria-label="子ノート"></div>`);
      treeRows(box, kids, 0, {
        open: kidsOpen, kids: (n) => t.branch(n.id), cur: null, stick: true, redraw: paintKids,
        onNote: (n, el) => { sync(); openNote(n.id, el, { within: kidsEl, after: paintKids, back: ".nt-row" }); },
      });
      kidsEl.append(box);
      carry(box, { scope: note.id, open: kidsOpen, scroller: () => box.closest(".sheet-body"), root: () => kidsEl.querySelector(".nt-tree") });
    };
    /* ここへのリンク（F7 の N1）：ほかのノートの本文に `](note:この id)` があれば、足もとに一覧で（本文から引く。欄は足さない）。 */
    const backEl = body.querySelector(".js-back");
    const paintBack = () => {
      if (closed) return;
      backEl.innerHTML = "";
      const key = `](note:${note.id})`;
      const from = stored ? N().list().filter((n) => n.id !== note.id && String(n.body || "").includes(key)) : [];
      if (!from.length) return;
      backEl.append(node(html`<div class="section-title">このノートへのリンク</div>`), cards(from, N().tree(), { open: (n) => { sync(); toNote(n.id); } }));
    };
    /* ★・消した・戻した・移したら（打つたびには来ません）。 */
    const offKids = N().onChange(() => { if (!closed) { paintKids(); paintPath(); paintBack(); } });
    /* 中に足す・移すは、まだ置いていない新しいノートなら先に置きます（空なら閉じたときに消える）。 */
    const settle = () => {
      if (!stored) {
        if (!N().put(note)) return false;
        stored = true;
      }
      sync();
      return true;
    };
    paintPath();
    paintKids();
    paintBack();

    const finish = () => {
      closed = true;
      finder.close();
      if (fold) fold.disconnect();
      if (mirror) mirror.remove();
      if (live) live.destroy();
      if (vv) vv.removeEventListener("resize", onViewport);
      document.removeEventListener("visibilitychange", onBack);
      window.removeEventListener("pageshow", onBack);
      window.removeEventListener("focus", onBack);
      turning.removeEventListener("change", onTurn);
      document.removeEventListener("selectionchange", onSel);
      sync();
      offKids();
      const at = papers.indexOf(me);
      if (at >= 0) papers.splice(at, 1);
      /* 何も書かずに閉じた新しいノートは残しません。 */
      if (fresh && stored && blank()) N().drop(note.id);
      N().flush();
      N().end(note.id);
      /* 木から開いた紙を全部閉じたら、一冊の面の木のその行に印を付けて見せる（ほかの冊へ移していたら、その冊の面へ）。 */
      const mark = !!o.tree && !papers.length && page().k === "nb" && !searching();
      if (mark) {
        reveal(note.id);
        const n = N().get(note.id);
        if (n && !n.deletedAt && (n.notebook || "") !== page().v) pages[pages.length - 1] = { k: "nb", v: n.notebook || "" };
      }
      renderBody();
      if (mark) showCur();
      if (o.after) o.after();
      /* 消したとき（最近削除へ移した）は、そちらの知らせ（元に戻す）を残します。 */
      const now = stored ? N().get(note.id) : null;
      if (now && !now.deletedAt && look(now) !== opened) KN.ui.toast(fresh ? "保存しました" : "更新しました");
    };

    /* 「⋯」はその場の小窓（紙をもう一枚重ねると、目が画面の下まで
       行って戻る）。★・前の版・削除。ノートブックは頭の行に出ている。 */
    const menu = [
      { icon: "star",
        label: () => (note.fav ? "スターを外す" : "スターを付ける"),
        onPick: () => {
          if (stored) N().setFav(note.id, !note.fav);
          else note.fav = !note.fav;
        } },
      { icon: "clock", label: "以前のバージョン",
        onPick: () => {
          if (!stored) { KN.ui.toast("以前のバージョンはありません"); return; }
          sync();
          openVersions(note.id, (v) => {
            hist.note("revert", true);
            titleIn.value = v.title;
            textIn.value = v.body;
            paintHeadT();
            changed();
          });
        } },
      { icon: "plus", label: "子ノートを追加",
        onPick: () => {
          if (!settle()) return;
          openNote(null, null, { parent: note.id, within: kidsEl, after: paintKids, back: ".nt-row" });
        } },
      { icon: "indent", label: "移動",
        onPick: () => {
          if (!settle()) return;
          pickPlace(note, (to, nb) => {
            const was = N().move(note.id, to, nb), show = () => { paintLabels(); paintPath(); };
            if (!was) return;
            show();
            sayMoved(was, show);
          });
        } },
      { icon: "trash", label: "削除", danger: true,
        onPick: () => {
          if (stored && !blank()) {
            sync();
            N().remove(note.id);
            KN.ui.toast("「最近削除した項目」に移動しました", {
              action: { label: "元に戻す", onClick: () => N().restore(note.id) },
            });
          }
          h.close();
        } },
    ];

    /* リンク先を中へ（docs/notes-unify.md「並び」）：目次の行（リンクだけの行）が指すノートを、このノートの中へ
       行の順に。まだ中に無いものがあるときだけ出す。控えを取ってから・「元に戻す」で戻る。 */
    const gatherItem = () => (!stored || !N().linked(note.id).some((k) => k.parent !== note.id) ? [] : [{
      icon: "indent", label: "リンク先を子ノートにする",
      onPick: async () => {
        sync();
        const snap = KN.backup && KN.backup.take ? await KN.backup.take("リンク先を中へ移す前", { force: true }).catch(() => "failed") : "failed";
        if (snap === "failed") { KN.ui.toast("バックアップを作成できなかったため、変更を中止しました", { long: true }); return; }
        const r = N().gather(note.id);
        if (!r) return;
        KN.motion.fire("drop");
        KN.ui.toast(`${r.moved}件を子ノートにしました`, { action: { label: "元に戻す", onClick: () => N().ungather(r.was) } });
      } }]);

    /* 束ねる（docs/notes-structure.md の段2）：同じ段のノートを選び、新しい話題の下へ。控えを取ってから・「元に戻す」で戻る。 */
    const bundleItem = () => (!stored || blank() ? [] : [{
      icon: "rows", label: "親ノートにまとめる",
      onPick: () => {
        if (!settle()) return;
        pickBundle(note, async (ids, title) => {
          const snap = KN.backup && KN.backup.take ? await KN.backup.take("束ねる前", { force: true }).catch(() => "failed") : "failed";
          if (snap === "failed") { KN.ui.toast("バックアップを作成できなかったため、変更を中止しました", { long: true }); return; }
          const r = N().bundle(ids, title);
          if (!r) return;
          KN.motion.fire("drop");
          paintPath();
          KN.ui.toast("親ノートにまとめました", { action: { label: "元に戻す", onClick: () => { N().unbundle(r); paintPath(); } } });
        });
      } }]);

    /* 写して新しく（F7 の N5。ひな形はこれで）：題・本文・冊・タグ・親を写した新しいノートを置いて、上に重ねて開く。★と日付は写さない。 */
    const copyItem = () => (!stored || blank() ? [] : [{
      icon: "copy", label: "複製",
      onPick: () => {
        if (!settle()) return;
        const c = N().draft();
        Object.assign(c, { title: titleIn.value, body: val(), notebook: note.notebook || "", tags: note.tags.slice() });
        if (note.parent) c.parent = note.parent;
        if (!N().put(c)) return;
        N().flush();
        KN.ui.toast("複製しました");
        openNote(c.id, null, { within: kidsEl });
      } }]);

    /* 端末の共有の窓へ（題と、印を外した本文）。押した拍のまま呼ぶ（待つと窓が開かない）。 */
    const shareItem = () => (!navigator.share || blank() ? [] : [{
      icon: "upload", label: "共有",
      onPick: () => {
        const text = [titleIn.value.trim(), F.shared(val())].filter(Boolean).join("\n");
        navigator.share({ text }).catch(() => {});
      } }]);

    /* 見出しが三つ以上あるノートだけ、「⋯」の小窓に見出しの並びを足す。押すと整えた
       姿に戻し、送る器（紙の本体 .sheet-body）をその見出しまで送る。本文は読むだけ。 */
    /* 広い画面だけ：紙を画面いっぱいに。端末ごとに覚える。 */
    /* 見たまま ⇄ 印（端末ごと）。見たままに戻すのは、開いて戻して一字も違わないノートでだけ出す。 */
    const markItem = () => {
      if (!live) return [];
      const marks = marksPref();
      if (!KN.noteLive.fits(textIn.value)) return [];
      return [{ icon: "edit", label: marks ? "見たままで編集" : "Markdown で編集",
        onPick: () => {
          try { localStorage.setItem(MARKS, marks ? "" : "1"); } catch (_) {}
          if (!writing) return;
          const [s, e] = selNow();
          toWrite(null);
          setSel(s, e);
        } }];
    };
    const findItem = () => (blank() ? [] : [{
      icon: "search", label: "ノート内を検索",
      onPick: () => {
        if (writing) { ed().blur(); if (writing) toView(); }
        finder.open();
      } }]);
    const wideItem = () => (!matchMedia("(min-width: 640px)").matches ? [] : [{
      icon: "tiles", label: () => (h.el.classList.contains("is-wide") ? "元のサイズに戻す" : "全画面で表示"),
      onPick: () => {
        const on = h.el.classList.toggle("is-wide");
        asides();
        try { localStorage.setItem(FULL, on ? "1" : ""); } catch (_) {}
      } }]);
    const headingItems = () => {
      const hs = F.headings(textIn.value);
      if (hs.length < 3) return [];
      return hs.map((x) => ({
        label: "\u3000".repeat(x.level - 1) + x.text,
        onPick: () => {
          if (writing) { ed().blur(); if (writing) toView(); }
          else paintView();
          const el = viewEl.querySelector(`[data-line="${x.line}"]`);
          const sc = h.el.querySelector(".sheet-body");
          if (!el || !sc) return;
          sc.scrollTop += el.getBoundingClientRect().top - sc.getBoundingClientRect().top;
        },
      }));
    };
    /* 右の余白の見出し（意3 ⑥）。「⋯」の目次と同じ headingItems。出すのは広い幅の据えた紙だけ（screens.css の .note-toc）。 */
    const tocEl = node(html`<nav class="note-toc" aria-label="目次"><div class="note-toc-in"></div></nav>`);
    const paintToc = () => {
      const items = KN.lock && KN.lock.hides("notes") ? [] : headingItems();
      tocEl.firstElementChild.replaceChildren(...items.map((x) => {
        const b = node(html`<button type="button" class="note-toc-a">${x.label}</button>`);
        b.addEventListener("click", x.onPick);
        return b;
      }));
    };

    /* 電話の幅では、帯のすぐ下から始まるカード。一覧のカードから
       膨らみ、閉じると一覧のカードへ縮んで戻る（直したノートは先頭へ移る
       ので、戻り先は毎フレーム探し直す）。＋からは＋から育ち、閉じたら
       先頭にできたカードへ。後ろは幕（screens.css の is-note-cover）。 */
    h = KN.ui.sheet({
      title: "",
      content: body,
      guard: false,
      /* 据えた紙の印（席の印が替わっても、閉じ終わるまで段の形のまま。screens.css の右の段）。 */
      cls: docked() ? "is-note is-docked" : "is-note",
      rec: [],   // ノートは部屋に無い：ほかの記録は、書いているあいだも当ててよい
      clear: true,
      calm: !!o.calm,
      /* 右の段は一覧のカードから膨らまない（据える場所が決まっている）。 */
      grow: dock ? null : {
        from: from || null,
        back: () => {
          /* 中のノートは、親の紙の「中のノート」のカードへ戻る。 */
          const at = o.within && o.within.isConnected ? o.within : root;
          /* 下にまだ紙があれば、席の一覧はその下（リンクから重ねたノート）。隠れた行へ縮むと、下の紙の本文の真ん中にカードの影が浮いた。 */
          if (at === root && papers.some((x) => x !== me)) return null;
          return (at && at.querySelector(`${o.back || ".notes-list .note-row"}[data-id="${CSS.escape(note.id)}"]`)) || null;
        },
      },
      /* 一番上まで送ってあれば、中身を下へ引いても閉じる。
         書いているあいだは取らない（キーボードを出して打っている途中に、
         上へ戻そうと引いた指で紙ごと閉じるので）。 */
      pull: () => !writing,
      onClose: finish,
    });
    /* 鍵盤に連れて紙の底が上がるあいだ、カーソルの行は押されたぶんだけ付いてくる（ui.js の ride）。 */
    h.el.addEventListener("kn-ride", () => { if (!closed && writing) showCaret(); });
    /* V19：右へ払って戻る（edge-back.js）。左端でなくても、紙のどこからでも（V26）。
       紙は払った場所からカードへ縮む（here）。字を選んでいる指は取らない。 */
    if (KN.edgeBack) {
      KN.edgeBack.wire({
        el: h.el,
        edge: Infinity,
        busy: () => closed || !window.matchMedia("(max-width: 639px)").matches
          || (inEd() && (lv ? !window.getSelection().isCollapsed : textIn.selectionStart !== textIn.selectionEnd)),
        begin: () => ({
          top: h.el, under: null, here: true,
          commit: () => {
            if (KN.motion.still()) h.el.style.transform = "";
            h.tryClose();
          },
          cancel: () => { h.el.style.transform = ""; },
        }),
      });
    }
    me.h = h;
    finder = KN.noteFind({ sheet: h.el, view: viewEl, first: o.hit });
    papers.push(me);
    paintTree();
    /* 右の段のときに覆いを外すための印（screens.css の「幅の広い画面」）。 */
    if (h.backdrop) h.backdrop.classList.add("is-note-cover");
    h.el.setAttribute("aria-label", "ノート");
    h.el.classList.add("is-note");
    try { if (localStorage.getItem(FULL)) h.el.classList.add("is-wide"); } catch (_) {}
    asides();
    /* 頭：左に戻る ‹、右に ⋯（Evernote の並び）。閉じ方は紙のまま
       （×と同じ tryClose。払っても閉じる）。 */
    const closeBtn = h.el.querySelector(".js-close");
    closeBtn.innerHTML = icon("chevron-left");
    closeBtn.setAttribute("aria-label", "戻る");
    KN.ui.wayBack(closeBtn, () => way(me));
    const moreBtn = node(html`<button class="icon-btn js-note-more" aria-label="その他の操作" aria-haspopup="menu">${icon("more")}</button>`);
    moreBtn.addEventListener("click", () => { U.haptic(); /* 消すは動作の最後、目次は線の下（P2-8）。 */
      const toc = headingItems();
      if (toc.length) toc[0].line = true;
      popMenu(moreBtn, menu.slice(0, 1).concat(findItem(), menu.slice(1, 4), shareItem(), copyItem(), gatherItem(), bundleItem(), wideItem(), markItem(), menu.slice(4), toc));
    });
    h.el.querySelector(".sheet-head").append(moreBtn);
    closeBtn.after(mid);
    h.el.append(tools, tocEl);
    /* 右下の薄い「一番下へ」。下にまだ半画面より多く残っているときだけ。
       押しても欄から出ない（帯と同じ keep）。着き方は上へと同じ緩め（app.js の glideToTop）。 */
    const toEnd = node(html`<button type="button" class="note-to-end" aria-label="一番下へ移動" tabindex="-1">${icon("chevron-down")}</button>`);
    toEnd.addEventListener("pointerdown", keep);
    toEnd.addEventListener("mousedown", keep);
    toEnd.addEventListener("click", () => {
      const sc = scroller();
      if (!sc) return;
      U.haptic();
      const to = sc.scrollHeight - sc.clientHeight;
      if (!KN.app.glideTo || (KN.motion && KN.motion.still())) { sc.scrollTop = to; return; }
      const screens = (to - sc.scrollTop) / Math.max(1, sc.clientHeight);
      const k = Math.min(1.6, Math.max(0.7, 0.7 + 0.35 * Math.log2(1 + screens)));
      KN.app.glideTo(sc, to, { ms: (KN.motion ? KN.motion.ms("--m-to-top") : 750) * k, pow: 6 });
    });
    h.el.append(toEnd);
    let endQ = false;
    paintEnd = () => {
      if (endQ) return;
      endQ = true;
      requestAnimationFrame(() => {
        endQ = false;
        const sc = scroller();
        if (closed || !sc) return;
        toEnd.classList.toggle("is-on", sc.scrollHeight - sc.scrollTop - sc.clientHeight > sc.clientHeight / 2);
      });
    };
    h.el.querySelector(".sheet-body").addEventListener("scroll", paintEnd, { passive: true });
    paintEnd();
    growTitle();
    requestAnimationFrame(() => { if (!closed) growTitle(); });
    /* 大きな題が上へ隠れたら、頭の行に題を小さく（.is-folded）。 */
    if ("IntersectionObserver" in window) {
      fold = new IntersectionObserver(([e]) => {
        h.el.classList.toggle("is-folded", !e.isIntersecting);
      }, { root: h.el.querySelector(".sheet-body") });
      fold.observe(titleIn);
    }

    /* ＋から来たときは、**押した流れのまま**本文へカーソルを入れます（iOS は
       ここで同期に focus しないとキーボードを出しません。ui.js の focusNow）。
       開いたノートは整えた姿で開き、カーソルを入れません——読みに来ただけの
       ときにキーボードが画面の半分を取るので。 */
    if (fresh) {
      writing = true;
      viewEl.hidden = true;
      lv = goLive();
      liveEl.hidden = !lv;
      ink.hidden = lv;
      textIn.hidden = lv;
      h.el.classList.add("is-writing");
      if (!lv) grow();
      paintTools();
      /* ＋からは先にノートブックを選ぶ。選んだ押しのまま本文へ。 */
      /* 試験の台本は sessionStorage の kn-book-first=off で今までどおり本文から（tests/lib.js）。 */
      let skip = false;
      try { skip = sessionStorage.getItem("kn-book-first") === "off"; } catch (_) {}
      if (note.notebook || skip) KN.ui.focusNow(ed());
      else {
        setTimeout(() => {
          if (!closed) pickNotebook(nbBtn, note, (name) => setLabels({ notebook: name }), () => KN.ui.focusNow(ed()));
        }, KN.motion.ms("--m-sheet-grow"));
      }
    } else {
      toView();
      /* さがすから：当たった字へ送り、みなに印（紙が育ちきってからもう一度。光らせるのはそのとき）。 */
      if (o.hit) {
        const sc = () => h.el.querySelector(".sheet-body");
        const xs = KN.hits.ranges(viewEl, o.hit);
        if (xs.length) {
          KN.hits.paint(xs, xs[0]);
          requestAnimationFrame(() => { if (!closed) KN.hits.bring(xs[0], sc()); });
          setTimeout(() => {
            if (closed || writing) return;
            KN.hits.bring(xs[0], sc());
            requestAnimationFrame(() => KN.hits.pop(xs[0]));
          }, KN.motion.ms("--m-sheet-grow") + 40);
        }
      }
      /* 問いの一覧から：その行へ送る（紙が育ちきってからもう一度。育つあいだは測りがずれる）。 */
      if (o.line != null) {
        const jump = () => {
          const el = viewEl.querySelector(`[data-line="${o.line}"]`);
          const sc = h.el.querySelector(".sheet-body");
          if (!el || !sc || closed) return;
          sc.scrollTop += el.getBoundingClientRect().top - sc.getBoundingClientRect().top - sc.clientHeight / 4;
        };
        requestAnimationFrame(jump);
        setTimeout(jump, KN.motion.ms("--m-sheet-grow") + 40);
      }
    }
    return h;
  }

  /** ファイル（PDF）を端末の見る口で開く。押した流れのまま（await しない。iOS が窓を止める）。
      ホーム画面のアプリ（iOS）は新しい窓を持てないので、保存の口（見る画面と共有が出る）へ。
      手元にまだ無ければ false。 */
  function openFile(id, name) {
    const url = KN.noteFile && KN.noteFile.known(id);
    if (!url) return false;
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener";
    if (navigator.standalone === true) a.download = String(name || "").trim() || id;
    document.body.append(a);
    a.click();
    a.remove();
    return true;
  }

  /** いちばん上のノートの紙に見えている画像の額（並び順）。 */
  const frames = () => {
    const paper = [...document.querySelectorAll(".sheet.is-note.is-open")].pop();
    return paper ? [...paper.querySelectorAll(".nv-img.is-on[data-img]")].filter((x) => x.getClientRects().length) : [];
  };
  /** 額 el の一件（js/pic-zoom.js の形）。原本（取り込んだもの。files/）があれば、手元か Dropbox から取れしだい差しかえる
      （ブラウザが描けない種類なら縮めたもののまま）。 */
  function pictureOf(el) {
    const { img: id, orig, origName } = el.dataset, v = KN.noteImg && KN.noteImg.known(id), D = KN.noteFile;
    const now = () => (el.isConnected ? el : frames().find((x) => x.dataset.img === id));
    return v && { url: v.url, label: "画像", from: el, back: now,
      fine: orig && D ? () => D.look(orig).then((url) => url || D.pull(orig, origName).then((ok) => (ok ? D.look(orig) : null))) : null,
      next: (step) => { const all = frames(), i = all.indexOf(now()), to = i < 0 ? null : all[i + step]; return to ? pictureOf(to) : null; } };
  }
  /** 画像を写真の画面で全体に。el … 押した額。 */
  function openPicture(el) {
    const o = pictureOf(el);
    if (o) KN.pic.open(o);
  }

  /* 「⋯」とタグ・ノートブック・作った日の小窓は KN.ui.popMenu /
     popOver（やることの詳細の紙と共用）。 */
  const popMenu = (anchor, items) => KN.ui.popMenu(anchor, items);
  const popOver = (anchor, o) => KN.ui.popOver(anchor, o);

  /* ---------------- タグ・ノートブックを選ぶ小窓 ----------------

     どちらも、いま使われている名前をチップで並べ、下の欄で新しい名前を
     足します。欄に打ったまま閉じても、その名前は付きます（打った字が
     消えたように見せないため）。出るのは押した口のすぐ下（「⋯」と同じ。シートにしない）。 */
  function nameField(placeholder) {
    return node(html`
      <input class="input note-name-in js-new" placeholder="${placeholder}" aria-label="${placeholder}"
             autocomplete="off" spellcheck="false" enterkeyhint="done">
    `);
  }
  const onEnter = (input, fn) => input.addEventListener("keydown", (e) => {
    if (!KN.util.isEnter(e)) return;
    e.preventDefault();
    fn();
  });

  /** then … 閉じたあと（まとめて選んだとき）。 */
  function pickTags(anchor, note, done, then) {
    let mine = note.tags.slice();
    const box = node(html`<div class="note-pick"><div class="chip-row js-chips"></div></div>`);
    const chipsEl = box.querySelector(".js-chips");
    const input = nameField("新しいタグ");
    box.append(input);
    const paint = () => {
      const names = [...new Set(N().tagNames().concat(mine, [SEED_TAG, ASK_TAG]))].sort((a, b) => a.localeCompare(b, "ja"));
      chipsEl.innerHTML = "";
      chipsEl.hidden = !names.length;
      names.forEach((t) => {
        const b = node(html`<button class="chip" aria-pressed="${String(mine.includes(t))}">${dot(t)}<span>${t}</span></button>`);
        b.addEventListener("click", () => {
          U.haptic();
          mine = mine.includes(t) ? mine.filter((x) => x !== t) : mine.concat(t);
          done(mine);
          paint();
        });
        chipsEl.append(b);
      });
    };
    const addTyped = () => {
      const t = input.value.trim();
      input.value = "";
      if (!t || mine.includes(t)) return;
      mine = mine.concat(t);
      done(mine);
      paint();
    };
    onEnter(input, () => { U.haptic(); addTyped(); });
    paint();
    const p = popOver(anchor, { side: "right", label: "タグ", onClose: () => { addTyped(); if (then) then(); } });
    p.el.classList.add("is-pick");
    p.el.append(box);
    p.place();
  }

  /** then … 選んで閉じたあと（＋から開いた紙で本文へ）。棚・ほかの冊・なしの順に、二列で一目に。 */
  function pickNotebook(anchor, note, done, then) {
    const box = node(html`<div class="note-pick"><div class="note-pick-books js-chips"></div></div>`);
    const chipsEl = box.querySelector(".js-chips");
    const input = nameField("新しいノートブック");
    box.append(input);
    let p = null;
    let settled = false;
    const choose = (name) => {
      settled = true;
      done(name);
      if (p) p.close();
      if (then) then();
    };
    const all = N().notebooks();
    if (note.notebook && !all.includes(note.notebook)) all.push(note.notebook);
    const names = all.filter((nb) => SHELF[nb]).concat(all.filter((nb) => !SHELF[nb]));
    names.concat([""]).forEach((nb) => {
      const b = node(html`
        <button class="chip" aria-pressed="${String(note.notebook === nb && !(then && !nb))}">
          ${nb ? html`${book(nb)}<span>${nb}</span>` : "未分類"}
        </button>`);
      b.addEventListener("click", () => { U.haptic(); choose(nb); });
      chipsEl.append(b);
    });
    onEnter(input, () => { if (input.value.trim()) { U.haptic(); choose(input.value.trim()); } });
    p = popOver(anchor, {
      side: "left",
      label: "ノートブック",
      onClose: () => { if (!settled && input.value.trim()) done(input.value.trim()); },
    });
    p.el.classList.add("is-pick");
    p.el.append(box);
    p.place();
  }

  /* ---------------- 作った日を選ぶ回る列 ----------------

     年・月・日の三列。指で回して、止まった真ん中の行が選ばれます。決めるのは
     小窓を閉じたとき（外を押す・Escape）。時・分は元のまま持ち越します。 */
  function pickDate(anchor, iso, done) {
    const was = new Date(iso);
    const base = isNaN(was.getTime()) ? new Date() : was;
    const dd = KN.ui.dateDrums(base, { label: "作成日" });
    const p = popOver(anchor, {
      side: "left",
      label: "作成日",
      onClose: () => {
        const at = dd.value();
        const next = new Date(at.y, at.m - 1, at.d, base.getHours(), base.getMinutes(), base.getSeconds());
        if (U.dayKey(next) !== U.dayKey(base)) done(next.toISOString());
      },
    });
    p.el.classList.add("is-pick", "is-wheel");
    p.el.append(dd.el);
    p.place();
    /* 中身が入って高さが決まってから、いまの日へ回しておく。 */
    dd.go();
  }

  /* ---------------- 前の版 ----------------

     直す前の中身は、書く紙を開いて最初に直したときに残っています
     （notes-idb.js）。並べて、押したら中身を読めて、戻せる。戻すと、
     いまの中身も前の版に入るので、戻したことも戻せます。 */
  async function openVersions(id, onRevert) {
    let list = [];
    try { list = await N().versions(id); } catch (err) { list = []; }
    if (!list.length) { KN.ui.toast("以前のバージョンはありません"); return; }
    const box = node(html`<div class="notes-versions"></div>`);
    let h = null;
    list.forEach((v) => {
      const r = node(html`
        <button class="note-open note-ver is-old">
          <span class="note-ver-at" aria-hidden="true"><b>${new Date(v.at).getMonth() + 1}/${new Date(v.at).getDate()}</b><span>${hm(new Date(v.at))}</span></span>
          <span class="note-d">${stampOf(v.at)}</span>
          <span class="note-t">${headOf(v) || " "}</span>
          ${leadOf(v) ? html`<span class="note-x">${leadOf(v)}</span>` : ""}
          ${v.two ? html`<span class="note-x">競合</span>` : ""}
        </button>
      `);
      r.addEventListener("click", () => { KN.motion.fire("select"); openVersion(id, v, () => { if (h) h.close(); onRevert(v); }); });
      box.append(r);
    });
    h = KN.ui.sheet({ title: "以前のバージョン", content: box });
  }

  function openVersion(id, v, done) {
    const box = node(html`
      <div class="note-edit is-read">
        ${v.title.trim() ? html`<div class="note-title-in">${v.title}</div>` : ""}
        <time class="note-when">${stampOf(v.at)}</time>
        <div class="note-body-in note-read"></div>
      </div>
    `);
    box.querySelector(".note-read").textContent = v.body;
    const foot = node(html`<button class="btn btn-primary btn-block js-revert">このバージョンに戻す</button>`);
    const h = KN.ui.sheet({ title: "", content: box, footer: foot });
    foot.addEventListener("click", () => {
      U.haptic();
      if (!N().revert(id, v)) return;
      h.close();
      done();
      KN.ui.toast("このバージョンに戻しました");
    });
  }

  /* ---------------- 最近削除した項目 ---------------- */

  /* ---------------- 道すじから・移す先 ---------------- */

  /** 道すじの親へ：重ねた紙にあれば、その上の紙を閉じて戻る。無ければ上に重ねる。 */
  function toNote(id) {
    const at = papers.findIndex((x) => x.id === id);
    if (at < 0) { openNote(id); return; }
    papers.slice(at + 1).reverse().forEach((x) => x.h.close());
  }

  /** 道すじのノートブックへ：頭のある冊は頭の紙へ（重ねた紙にあればそこまで戻る）。無ければ紙を全部閉じて
      その冊の面（本棚の一冊）へ移り、冊の行に印を付ける。 */
  function toBook(nb) {
    const h = N().tree().head(nb);
    if (h) { toNote(h.id); return; }
    closePapers();
    homeCur = null;
    homeNb = nb;
    if (!(page().k === "nb" && page().v === nb)) { pages = [pages[0]]; go({ k: "nb", v: nb }); } else renderBody();
    showCur();
  }

  /* ---------------- 左の木（幅のある画面だけ。docs/notes-unify.md「画面」） ----------------
     Notes（ホーム）・すべてのノート・ノートブック（中に一番上のノート、その中…）・ノートブックの無いノート。
     行はホームの木と同じ（bookRows。開いた枝もホームと一つ。ここは行を上に留めない）。開いている紙のノート、
     紙が無ければ今の面に印。そこまでの枝は開く。数は出さない。
     画面は transform で動くので、木は body の子（fixed がアプリの列でなく画面に効くように）。
     出す・隠すは CSS（幅とノートの席が出ているか）。 */
  function paintTree() {
    if (!window.matchMedia(WIDE).matches) return;
    if (carrying()) { owedPaint = true; return; }
    if (!treeEl) {
      treeEl = node(html`<nav class="notes-tree" aria-label="ノートの一覧"><div role="tree"></div></nav>`);
      document.body.append(treeEl);
      carry(treeEl.firstElementChild, { scope: "books", open: treeOpen, scroller: () => treeEl, root: () => treeEl.firstElementChild });
    }
    const keep = treeEl.scrollTop;
    if (N().state() !== "on") { treeEl.firstElementChild.replaceChildren(); return; }
    const box = document.createElement("div");   // 外で組み、違う物だけを差し替える（js/keep.js）
    const t = N().tree();
    const cur = papers.length ? papers[papers.length - 1].id : null;
    const curNote = cur ? N().get(cur) : null;
    /* 開いたノートまでの枝を開くのは、ノートが替わったときだけ（据えたままの木を畳めるように。意5）。 */
    if (curNote && cur !== treeCur) {
      if (curNote.notebook && !t.isHead(cur)) treeOpen.add(`nb:${curNote.notebook}`);
      t.path(cur).forEach((n) => { if (!t.isHead(n.id)) treeOpen.add(n.id); });
    }
    treeCur = cur;
    const p = page();
    const line = (inner, on, act, cls) => {
      const b = node(html`
        <button type="button" class="nt-row ${cls}" role="treeitem" ${on ? html`aria-current="true"` : ""}><span class="nt-twist is-leaf" aria-hidden="true"></span>${inner}</button>`);
      b.addEventListener("click", () => { KN.motion.fire("select"); KN.searchAll.close(); act(); });
      box.append(KN.keep.row(b));
    };
    const at = (k) => !cur && !searching() && p.k === k;
    line(html`<span class="nt-name">Notes</span>`, at("home"), () => { closePapers(); again(); }, "is-head js-tree-home");
    line(html`${icon("notes")}<span class="nt-name">すべてのノート</span>`, at("list"), () => {
      closePapers();
      if (pages[0].k === "list") { pages = [{ k: "list" }]; pick = null; renderBody(0); }   // 三面（意5）：いちばん下の面へ
      else if (page().k !== "list") go({ k: "list" });
      else if (pick) { pages[pages.length - 1] = { k: "list" }; pick = null; renderBody(0); }   // ★の札から来た一覧も、全部へ
    }, "is-all js-tree-all");
    line(html`${icon("thought")}<span class="nt-name">問い</span>`, at("ask"), () => {
      closePapers();
      if (page().k !== "ask") go({ k: "ask" });
    }, "is-all js-tree-asks");
    if (KN.cards) line(html`${icon("quote")}<span class="nt-name">先哲の言葉</span>`, at("sage"), () => {
      closePapers();
      if (page().k !== "sage") go({ k: "sage" });
    }, "is-all js-tree-sages");
    /* ★は木の上へ（desk のホームは最近直したの札なので、木には出さない＝二度出さない。docs/desk.md 段7）。 */
    const all = N().list();
    [["スター付き", all.filter((n) => n.fav)]].forEach(([title, list]) => {
      if (!list.length) return;
      const sec = node(html`<div class="nt-quick" role="group" aria-label="${title}"><div class="section-title">${title}</div></div>`);
      list.forEach((n) => {
        const r = node(html`
          <button type="button" class="nt-row is-flat" data-id="${n.id}">${n.notebook ? book(n.notebook) : html`<span class="nb-ico is-blank">${icon("book")}</span>`}<span class="nt-name">${headOf(n) || "ノート"}</span></button>`);
        r.addEventListener("click", () => { KN.motion.fire("select"); fromTree(n.id); });
        sec.append(KN.keep.row(r));
      });
      box.append(KN.keep.box(sec));
    });
    bookRows(box, t, {
      open: treeOpen, stick: false, cur,
      curNb: curNote && t.isHead(cur) ? curNote.notebook : null,
      onNote: (n) => fromTree(n.id),
      redraw: () => renderBody(),
    });
    KN.keep.kids(treeEl.firstElementChild, [...box.childNodes]);
    treeEl.scrollTop = keep;
  }

  function closePapers(under) {
    const list = papers.slice().reverse();
    /* 右の段の紙は、閉じるあいだ段の形のまま留める。閉じた直後に一覧が出る・席を移ると段の規則が変わり、閉じる紙が
       跳んだり、真ん中の大きな紙の姿で一瞬出たりする（席の印は onLeave より先に替わるので、段の形は開いたときの印 is-docked でも効く）。
       測ってから書く（docs/traps.md）。 */
    if (document.documentElement.classList.contains("notes-dock")) {
      const at = list.map((x) => (x.h.el.classList.contains("is-docked") && !x.h.el.classList.contains("is-wide") ? x.h.el.getBoundingClientRect() : null));
      list.forEach((x, i) => {
        const r = at[i];
        if (!r) return;
        Object.assign(x.h.el.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, right: "auto", bottom: "auto" });
        if (x.h.backdrop) x.h.backdrop.style.display = "none";
        /* 入れ替え（under：すぐ次の紙が同じ段に開く）は、地を残して中身だけ薄れ、上に来る紙が濃くなりきってから外れる。
           二枚が一緒に薄れると、その一拍に後ろの額の広重と帯が透ける。 */
        if (!under) return;
        Object.assign(x.h.el.style, { transition: "none", opacity: "1", transform: "none" });
        if (!KN.motion.still()) [...x.h.el.children].forEach((c) => c.animate([{ opacity: 1 }, { opacity: 0 }],
          { duration: KN.motion.ms("--m-state"), easing: KN.motion.ease("--ease"), fill: "forwards" }));
      });
    }
    list.forEach((x) => x.h.close());
  }

  /** 木のノートへ：重ねた紙にあればそこまで戻る。無ければ紙を閉じて、そのノートを開く。 */
  function fromTree(id) {
    if (papers.some((x) => x.id === id)) { toNote(id); return; }
    closePapers(true);
    openNote(id);
  }

  /** 移す先を選ぶ紙：ノートブックの行と、その中の木。自分と自分の中のノートは選べない。
      done(親の id か null, ノートブック)。 */
  function pickPlace(note, done) {
    const t = N().tree();
    const box = node(html`<div class="notes-place" role="tree"></div>`);
    let h = null;
    const pick = (to, nb) => { KN.motion.fire("select"); if (h) h.close(); done(to, nb); };
    const line = (n, d, off) => {
      const here = n.id === note.parent;
      const b = node(html`
        <button class="notes-place-row" role="treeitem" style="--d:${d}" data-id="${n.id}"
                ${off ? html`aria-disabled="true"` : ""} ${here ? html`aria-current="true"` : ""}>
          <span>${headOf(n) || "ノート"}</span>
        </button>`);
      if (!off) b.addEventListener("click", () => pick(n.id));
      box.append(b);
      t.branch(n.id).forEach((k) => line(k, d + 1, off || k.id === note.id));
    };
    const books = N().notebooks();
    if (!books.includes(note.notebook) && note.notebook) books.push(note.notebook);
    if (t.tops("").length || !note.notebook) books.unshift("");
    books.forEach((nb) => {
      /* 頭のある冊（取り込んだ Notion の一番上のページ）の一番上へ＝頭の中へ。頭そのものは選べない。 */
      const h = nb ? t.head(nb) : null;
      const top = h ? note.parent === h.id : !note.parent && note.notebook === nb;
      const self = !!h && h.id === note.id;
      const b = node(html`
        <button class="notes-place-row is-book" role="treeitem" ${top ? html`aria-current="true"` : ""} ${self ? html`aria-disabled="true"` : ""}>
          ${nb ? book(nb) : icon("notes")}<span>${nb || "未分類"}</span>
        </button>`);
      if (!self) b.addEventListener("click", () => pick(h ? h.id : null, nb));
      box.append(b);
      t.tops(nb).forEach((n) => line(n, 1, n.id === note.id));
    });
    h = KN.ui.sheet({ title: "移動先", content: box });
    return h;
  }

  /** 束ねる紙（docs/notes-structure.md の段2）。同じ段（同じ親・同じ冊の一番上）のノートを並びの順に、このノートは
      選んだまま始まる。話題の題と一つ以上で「束ねる」→ done(ids, title)。 */
  function pickBundle(note, done) {
    const t = N().tree();
    const group = note.parent && !t.isHead(note.parent) ? t.kids(note.parent) : t.tops(note.notebook);
    const on = new Set([note.id]);
    const box = node(html`
      <div class="stack">
        <label class="field"><span class="field-label">親ノートのタイトル</span>
          <input class="input js-topic" autocomplete="off" enterkeyhint="done"></label>
        <div class="search-bar">
          ${icon("search")}
          <input class="search-input js-q" placeholder="ノートを検索" aria-label="ノートを検索"
                 autocomplete="off" spellcheck="false" enterkeyhint="search">
        </div>
        <div class="notes-versions js-rows"></div>
      </div>
    `);
    const topic = box.querySelector(".js-topic");
    const q = box.querySelector(".js-q");
    const rows = box.querySelector(".js-rows");
    const ok = node(html`<button class="btn btn-primary btn-block js-ok" disabled>まとめる</button>`);
    const ready = () => { ok.disabled = !topic.value.trim() || !on.size; };
    const paint = () => {
      rows.innerHTML = "";
      const w = U.foldKana(q.value.trim());
      group.filter((n) => on.has(n.id) || !w || U.foldKana(`${n.title}\n${KN.noteFormat.searchable(n.body)}`).includes(w)).forEach((n) => {
        const r = node(html`
          <button class="note-open note-bundle-row" data-id="${n.id}" aria-pressed="${String(on.has(n.id))}">
            <span class="note-check">${icon("check")}</span>
            <span class="note-t">${headOf(n) || "ノート"}</span>
          </button>
        `);
        r.addEventListener("click", () => {
          KN.motion.fire("select");
          if (on.has(n.id)) on.delete(n.id); else on.add(n.id);
          r.setAttribute("aria-pressed", String(on.has(n.id)));
          ready();
        });
        rows.append(r);
      });
    };
    topic.addEventListener("input", ready);
    onEnter(topic, () => topic.blur());
    q.addEventListener("input", paint);
    paint();
    const h = KN.ui.sheet({ title: "親ノートにまとめる", content: box, footer: ok });
    ok.addEventListener("click", () => {
      if (ok.disabled) return;
      KN.motion.fire("select");
      const ids = group.filter((n) => on.has(n.id)).map((n) => n.id);
      h.close();
      done(ids, topic.value.trim());
    });
    KN.ui.focusNow(topic);
    return h;
  }

  function openTrash() {
    const box = node(html`<div class="notes-trash"></div>`);
    let h = null;
    const paint = () => {
      box.innerHTML = "";
      const rows = N().trash();
      if (!rows.length) { if (h) h.close(); return; }
      rows.forEach((n) => {
        const r = node(html`
          <div class="note-row is-gone">
            <div class="note-open">
              <span class="note-t">${headOf(n)}</span>
              <span class="note-d">${stampOf(n.deletedAt)}</span>
            </div>
            <button class="btn btn-soft btn-sm js-back">復元</button>
          </div>
        `);
        r.querySelector(".js-back").addEventListener("click", () => {
          KN.motion.fire("select");
          N().restore(n.id);
          paint();
        });
        box.append(r);
      });
    };
    paint();
    h = KN.ui.sheet({ title: "最近削除した項目", content: box });
  }

  /* ---------------- 問いに答える紙（docs/thinking.md） ---------------- */

  const askKey = (s) => String(s || "").normalize("NFKC").replace(/\s+/g, "").replace(/\?+$/, "");
  /** その問いの答えのノート：頭の行が「？問い」のノート（新しく直した順の一冊め）。 */
  /** 問いの元（この端末の記録 store.asks。配る器には無い）。 */
  function askItems() { return KN.store.get().asks || []; }

  function answerNote(q) {
    const k = askKey(q);
    return N().list().filter((n) => { const a = KN.noteFormat.asks(n.body)[0]; return a && a.line === 0 && askKey(a.text) === k; })
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0] || null;
  }

  /**
   * 問いに答える紙。問いは欄の外に出す（答えの字に混ざらない・消せない）。保存は閉じたとき（裏へ回る瞬間も）：
   * 頭の行を「？問い」にした新しいノート。同じ問いのノートがあれば、その終わりに日付と時刻の行をはさんで足す。
   * ノートが開けないときは null（呼ぶ側が日記の紙で代わる）。
   */
  function answer(q, o) {
    if (N().state() !== "on") return null;
    const hidden = !!(KN.lock && KN.lock.hides("notes"));
    /* 問いの下に出典と文脈（畳まない）。 */
    const it = askItems().find((a) => askKey(a.q) === askKey(q)) || {};
    /* 前に書いた答え（読むだけ。答えのノートの頭の行のあと）。続きは下の欄から、終わりに足す。 */
    const was = hidden ? null : answerNote(q);
    const past = was ? was.body.split("\n").slice(1).join("\n").trim() : "";
    const resting = !!askRest()[askKey(q)];
    const box = node(html`
      <div class="stack gap-3">
        <p class="ask-sheet-q">${q}</p>
        ${it.from || it.hint ? html`<div class="ask-ctx">${it.from ? html`<p class="ask-ctx-from">${it.from}</p>` : ""}${it.hint ? html`<p class="ask-ctx-t">${it.hint}</p>` : ""}</div>` : ""}
        ${past ? html`<div class="ask-past js-past"></div>` : ""}
        <label class="field is-page"><textarea class="textarea is-ruled js-a" rows="8" aria-label="答え" placeholder="思いついたことから"></textarea></label>
      </div>
    `);
    const ta = box.querySelector(".js-a");
    if (past) box.querySelector(".js-past").textContent = past;
    const at = new Date();
    const pad = (v) => String(v).padStart(2, "0");
    const stamp = `${at.getMonth() + 1}月${at.getDate()}日(${U.weekdayJa(U.dayKey(at))}) ${pad(at.getHours())}:${pad(at.getMinutes())}`;
    const compose = (prev, text) => (prev == null ? `？${q}\n${text}` : `${prev.replace(/\s+$/, "")}\n\n${stamp}\n${text}`);
    /* wrote … 書いたノートと、書く前の本文（新しいノートは null）・書いた本文。 */
    let wrote = null;
    let flip = null;
    const write = () => {
      const text = ta.value.replace(/^\s*\n/, "").replace(/\s+$/, "");
      if (!text.trim()) return;
      if (wrote) {
        const n = N().get(wrote.id);
        if (n && !n.deletedAt && n.body === wrote.body) {
          const b = compose(wrote.prev, text);
          if (b !== n.body && N().edit(n.id, { body: b })) wrote.body = b;
          return;
        }
        wrote = null;                         // ほかで直した：上書きせず、もう一度足す
      }
      const home = hidden ? null : answerNote(q);
      if (home) {
        const b = compose(home.body, text);
        if (N().edit(home.id, { body: b })) wrote = { id: home.id, prev: home.body, body: b };
        return;
      }
      const n = N().draft();
      n.notebook = THINK;
      n.body = compose(null, text);
      if (N().put(n)) wrote = { id: n.id, prev: null, body: n.body };
    };
    const hide = () => { write(); N().flush(); };
    const onVis = () => { if (document.visibilityState === "hidden") hide(); };
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", onVis);
    const close = async () => {
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", onVis);
      write();
      /* 一区切り・再開は押したとき。続きを書いたら再開（一区切りを押して閉じたときは別）。 */
      if (wrote && resting && !flip) setRest(q, false);
      if (!wrote) {
        if (flip) KN.ui.toast(flip === "rest" ? "区切りをつけました" : "再開しました", { action: { label: "元に戻す", onClick: () => setRest(q, flip !== "rest") } });
        if (root && page().k === "ask") renderBody();
        return;
      }
      const id = wrote.id;
      await N().flush();
      if (N().pending(id)) { KN.ui.toast("ノートに保存できませんでした"); return; }
      KN.ui.toast("保存しました", { action: { label: "開く", onClick: () => openNote(id) } });
      /* ノートの onChange は書いたときには来ない：問いの面が出ていれば組み直す（答えた問いを「書いた問い」へ）。 */
      if (root && page().k === "ask") renderBody();
    };
    /* 押したカード（問いの面・daily の今日の問い）から膨らみ、閉じるとその問いのカードへ縮んで戻る
       （答えると「続きから考える」へ移るので、帰り先は毎フレーム探し直す。ノートの紙と同じ growCard）。 */
    const from = o && o.from && o.from.isConnected ? o.from : null;
    const h = KN.ui.sheet({
      title: "問い",
      content: box,
      cls: "is-card",
      clear: true,
      guard: false,
      grow: from ? {
        from,
        back: (o && o.back) || (() => (root && root.querySelector(`.notes-asks .note-row[data-ask="${CSS.escape(askKey(q))}"]`)) || null),
      } : null,
      footer: node(html`<div class="ask-foot"><button class="btn btn-ghost js-rest">${resting ? "再開する" : "区切りをつける"}</button><button class="btn btn-primary js-ok">保存</button></div>`),
      onClose: close,
    });
    h.el.querySelector(".js-ok").addEventListener("click", () => { KN.motion.fire("select"); h.close(); });
    h.el.querySelector(".js-rest").addEventListener("click", () => {
      KN.motion.fire("select");
      flip = resting ? "back" : "rest";
      setRest(q, !resting);
      h.close();
    });
    KN.ui.focusNow(ta);
    return h;
  }

  /* ---------------- ノートを選ぶ紙 ---------------- */

  /** 話題（docs/notes-structure.md の段2）：冊 nb の束（子のあるノート）と、問いの形の話題（答えのノート＝頭の行が
      「？問い」で中身のあるもの。問いの面の「続きから考える」）。最近足した順（中のノートも含めて一番新しく直した日）。 */
  function topicsOf(nb) {
    const t = N().tree();
    const last = (n) => t.kids(n.id).reduce((m, k) => { const x = last(k); return x > m ? x : m; }, String(n.updatedAt || ""));
    return N().list().filter((n) => {
      if (n.notebook === nb && t.kids(n.id).length) return true;
      const a = KN.noteFormat.asks(n.body)[0];
      return !!a && a.line === 0 && !!n.body.split("\n").slice(1).join("\n").trim();
    }).map((n) => ({ n, at: last(n) })).sort((a, b) => b.at.localeCompare(a.at));
  }

  /** つなぐ先を選ぶ紙。消していないノートを新しく直した順、上にさがす欄。押せば決まって閉じる。
      o … { title, skip: 並べない id（リンクを書く紙の自分）, fresh: 頭に足す「新しいノート」の字（押すと onPick(null)）, topics: 冊の名（さがす前は、その冊の
      話題を先に。topicsOf）}（日記の一件をノートへ移す。
      docs/thinking.md）。鍵でノートを伏せているあいだは、題を並べない（新しいノートだけ）。 */
  function pickNote(onPick, o) {
    o = o || {};
    if (N().state() !== "on") return null;
    const hidden = !!(KN.lock && KN.lock.hides("notes"));
    const box = node(html`
      <div class="stack gap-2">
        ${o.fresh ? html`<button class="note-open note-ver note-fresh js-fresh">${icon("plus")}<span class="note-t">${o.fresh}</span></button>` : ""}
        ${hidden ? "" : html`
        <div class="search-bar">
          ${icon("search")}
          <input class="search-input js-q" placeholder="ノートを検索" aria-label="ノートを検索"
                 autocomplete="off" spellcheck="false" enterkeyhint="search">
        </div>`}
        <div class="notes-versions js-rows"></div>
      </div>
    `);
    const q = box.querySelector(".js-q");
    const rows = box.querySelector(".js-rows");
    let h = null;
    const fresh = box.querySelector(".js-fresh");
    if (fresh) fresh.addEventListener("click", () => { KN.motion.fire("select"); if (h) h.close(); onPick(null); });
    const row = (n, at) => {
      const r = node(html`
        <button class="note-open note-ver" data-id="${n.id}">
          <span class="note-d">${stampOf(at || n.updatedAt)}</span>
          <span class="note-t">${headOf(n) || " "}</span>
        </button>
      `);
      r.addEventListener("click", () => { KN.motion.fire("select"); if (h) h.close(); onPick(n.id); });
      rows.append(r);
    };
    const paint = () => {
      rows.innerHTML = "";
      if (hidden) return;
      const w = U.foldKana(q.value.trim());
      const all = N().list().filter((n) => n.id !== o.skip && (!w || U.foldKana(`${n.title}\n${KN.noteFormat.searchable(n.body)}`).includes(w)));
      const tops = o.topics && !w ? topicsOf(o.topics) : [];
      if (tops.length) {
        const mine = new Set(tops.map((x) => x.n.id));
        rows.append(secTitle("トピック"));
        tops.forEach((x) => row(x.n, x.at));
        rows.append(secTitle("すべて"));
        all.filter((n) => !mine.has(n.id)).forEach((n) => row(n));
      } else all.forEach((n) => row(n));
    };
    if (q) q.addEventListener("input", paint);
    paint();
    h = KN.ui.sheet({ title: o.title || "リンクするノートを選択", content: box });
    return h;
  }

  /* ---------------- ＋ ---------------- */

  /* ＋は一つ：押すと 問いをつくる・考える・ノート（＋に近いほど多い順）。 */
  function dockButton() {
    if (N().state() === "off") return null;
    /* 広い幅は左の列の「新しいノート」（意5。名と近道 N は列が畳まれていないときだけ見せる）。 */
    const fab = node(html`<div class="quick-add"><button class="add-fab js-open-add" aria-label="新しいノート">${icon("plus")}<span class="fab-name" aria-hidden="true">新しいノート</span><kbd class="fab-key" aria-hidden="true">N</kbd></button></div>`);
    fab.querySelector(".js-open-add").addEventListener("click", (e) => {
      e.stopPropagation();
      KN.app.fabMenu(e.currentTarget, [
        { k: "ask", label: "問いを追加", icon: "thought", onPick: () => makeAsk(null) },
        { k: "think", label: "考える", icon: "sparkles", onPick: think },
        /* 一冊の面ではその冊に（頭の紙のある冊は、その中に）。左の木からは、冊の行の＋。 */
        { k: "note", label: "ノートを追加", icon: "edit", onPick: () => openNote(null, null, hereBook()) },
      ]);
    });
    return fab;
  }

  KN.screens = KN.screens || {};
  /** ほかの席・設定へ移る。右の段に据えたノートは、その画面の上に残さず閉じる（保存は閉じる道のまま）。 */
  function onLeave() { if (document.documentElement.classList.contains("notes-dock")) closePapers(); }

  /** いま開いている一冊（＋の行き先）。ほかの面・探しているあいだは、決めない。 */
  function hereBook() {
    const p = page(), nb = p.k === "nb" && !searching() ? p.v : "";
    if (!nb) return null;
    const h = N().tree().head(nb);
    return { ...(h ? { parent: h.id } : { nb }), tree: true, back: TREE_ROW };
  }

  /** ＋の上の「思考」：thinking に新しいノート。冊は決まっているので小窓を出さずに本文へ。 */
  /* o.after：閉じたあとに（ほかの席から来たら、その席へ帰す。点検3）。 */
  const think = (o) => openNote(null, null, { nb: THINK, after: o && o.after });

  /** 席に入る前に下の面を決め（三面はホームを挟まない）、入ったらいちばん新しいノートを開く（意5）。 */
  function prepare() { reseat(); }
  function entered() { owedNewest = true; openNewest(); }

  KN.screens.notes = { mount, render, prepare, onEnter: entered, dockButton, again, onLeave, open: openNote, makeAsk, colorOf, inkOf, ink, COLORS: TAG_COLORS, COLOR_NAMES,
    pick: pickNote, asks, sages, answer, newBook, think,
    rowMenu: (id) => { KN.app.ready("notes"); return menus().row(id); },   // 探した結果の行
    /** ノートブック（"nb"）・タグの長押しの候補（設定の一覧の行）。 */
    labelMenu: (kind, name) => { KN.app.ready("notes"); return kind === "nb" ? menus().book(name) : menus().tag(name); },
    /** 最近直したノート（見開きの右の頁）。鍵のあいだ・読めないあいだは空。 */
    recent: (k) => (N().state() === "on" && !(KN.lock && KN.lock.hides("notes")) ? recentOf(N().list(), k) : []), headOf };
})();
