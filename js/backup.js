/* =========================================================
   くらしノート — automatic local snapshots

   A page cannot write files to the phone on its own, so "automatic
   backup" here means rolling copies kept in the app's own storage.
   They cover the accidents that actually happen — a stray「すべて削除」,
   a restore from the wrong file — but not a lost or wiped phone, so the
   manual export is still nudged once the data is worth protecting.
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { today } = KN.util;
  const store = KN.store;

  // Kept apart from the live data so「すべて削除」cannot take the snapshots with it.
  const SNAP_KEY = "kaimono-note-snapshots";

  /* ---- 置き場は、大きな保存場所（IndexedDB）へ（2026年9月26日） ----

     控えは前は SNAP_KEY（localStorage）にあって、本体と同じ枠（iPhone で
     およそ5MB）を分け合っていました。日記が伸びると、上限（BUDGET）の
     中に入る世代が黙って減っていく——いちばん先に苦しくなるのが控えでした
     （docs/improvements.md の A2）。いまは js/idb.js の `snaps`（見出し）と
     `snapBodies`（中身）に置きます。

     移し方は日記と同じ：①写す ②読み比べる（一件ずつ、中身が一字も違わ
     ないか）③**元（SNAP_KEY）は消さずに残す**。②で違えば、写したほうを
     捨てて前のまま localStorage に置きます。大きな保存場所が使えない端末・
     使えなかった日も、前のまま。その日に取った控えは、次に使えたときに
     写します（`copiedUpTo` より新しいものだけ）。

     残した元は、もう書き足しません。本体の保存が容量で落ちたときは、
     makeRoom がこれを手放します（写しは大きな保存場所にあるので、戻せる
     控えは減りません）。 */
  let where = "ls";          // "idb"（大きな保存場所）か "ls"（前のまま）
  let heads = read();        // 控えの一覧（古い順）。"idb" では見出しだけ
  let lastPayload = heads.length ? heads[heads.length - 1].payload : null;
  let lastNotes = null;      // いちばん新しい控えのノート（JSON の字。下の「ノートも控えへ」）
  let lastRoot = null;       // いちばん新しい控えが部品の形なら、その印（記録・ノート。下の「控えを部品で持つ」）
  let lastNRoot = null;
  let moved = { phase: "idle" };
  let loading = null;
  let chain = Promise.resolve();   // 控えの読み書きは、一つずつ
  /* 開いた時点で記録の一本が無かった印（下の「記録が見当たらない日」）。 */
  const bootAt = new Date().toISOString();
  let lost = null;           // { at: 戻せる控えの時刻, found } か null
  let checking = null;       // 見比べ終わったら果たされる約束

  /* ---- どれくらいの頻度で、どれだけ残すか ----

     一日一回でした。**朝7時に取った控えしか無くて、そこまでしか戻せない**、
     という目に遭ったので変えます。一日ぶんの書きものを失うのと、一時間ぶんを
     失うのとでは、痛みがまるで違います。

     ただ「毎時間ぜんぶ残す」は選べません。控えは live のデータと同じ
     localStorage（端末ぜんぶで 5MB ほど）に入るので、増やしすぎると
     **控えが本体を追い出します**。それでは元も子もない。

     なので、時間の粗さを段にします。

       ・直近 2日ぶんは、一時間に一つ（＝細かく戻せる）
       ・それより古いものは、一日一つだけ（＝遠くまで戻れる）
       ・14日より先は週に一つを3か月、月に一つを1年（保3。暦の週・月の、いちばん新しい一つ）
       ・いちばん新しいものは、いつでも必ず残す

     **取るのと、残すのを分けます。** 取るほうは遠慮しません——アプリを
     離れるたびに、中身が変わっていれば取ります（書き終えて閉じた直後に
     消えるのが、いちばん痛い失い方なので）。数が増えすぎないようにする
     のは、書き込むときに間引く prune の仕事です。取る側で我慢すると、
     「書いて、すぐ閉じた」ぶんが取れません。

     近いところは細かく、遠いところは粗く。写真の縮小版と同じ考え方です。
     容量にも上限を置いて、超えたら**14日より先（延ばしたぶん）を古いほうから**、
     次に**細かいほうから**間引きます——延ばしたぶんは空きのぶんだけで、14日の段を
     削ってまでは持たない。一日一つの背骨は最後まで残します。 */
  const EVERY_MS = 60 * 60 * 1000;     // 開いているあいだは、一時間おき
  const FINE_DAYS = 2;                 // ここまでは一時間おきで残す
  const KEEP_DAYS = 14;                // ここまでは日に一つ（PINNED を間引かないのも、ここまで）
  const WEEK_DAYS = 91;                // ここまでは週に一つ（約3か月）
  const MONTH_DAYS = 365;              // ここまでは月に一つ。これより古いものは捨てる
  const BUDGET = 1_500_000;            // 控え全部で、だいたいこのバイト数まで（localStorage に置くとき）
  /* 大きな保存場所に置くときの上限（字数）。本体と枠を分け合わなくなったので、
     ふつうの大きさなら上の段（直近2日は一時間おき・14日）がそのまま全部入り
     ます。日記が数年ぶん（数MB）になっても、数十世代は残ります。 */
  const BUDGET_IDB = 20_000_000;
  /* 記録が育つと、2,000万字では段（KEEP 件）が全部は入りません（1件が約32万字を
     越えると、一時間おきから黙って間引かれる）。上限を、控えのいちばん大きいもの ×
     KEEP まで広げます。2,000万字より下げない（いまより減らさない）。頭打ちは、
     写し（live）と同じ枠を控えが食いつぶさないため。物差しを「いちばん新しい」で
     なく「いちばん大きい」にするのは、記録がごっそり消えた直後の小さな控えで上限が
     縮み、消える前の控えが押し出されないように（大きいものが14日で外れるまで広いまま）。
     docs/log/data-check.md の案B。 */
  const BUDGET_IDB_MAX = 60_000_000;
  function budgetIdb(heads) {
    const big = heads.reduce((n, h) => Math.max(n, headSize(h)), 0);
    return Math.min(BUDGET_IDB_MAX, Math.max(BUDGET_IDB, big * KEEP));
  }
  // 昔の呼び名。設定画面などが見ているので残します。
  const KEEP = 24 * FINE_DAYS + KEEP_DAYS;
  /* 端末の外の控えの見張り（R25）。いちばん新しい外の控えがこれより古いか、
     Dropbox をつないでいて送れないまま STUCK_DAYS たったら、歯車に点。 */
  const REMIND_AFTER_DAYS = 14;
  const REMIND_STUCK_DAYS = 3;
  const REMIND_MIN_PRODUCTS = 5;
  const REMIND_MIN_TODOS = 5;
  const REMIND_MIN_DIET_RECORDS = 5;
  const REMIND_MIN_DAILY = 5;

  function read() {
    try {
      const list = JSON.parse(localStorage.getItem(SNAP_KEY) || "[]");
      return Array.isArray(list) ? list : [];
    } catch (err) {
      return [];
    }
  }

  /* 日と時の区切りは**ローカル**で。控えの時刻は today()（UTC の ISO）なので、
     先頭10文字で切ると UTC の日——日本時間では朝9時で日が替わっていて、
     「一日一つ」に残るのが、その日の終わりではなく翌朝9時前の状態でした
     （CLAUDE.md「日をまたぐ集計は必ず dayKey() 系で揃える」）。 */
  const dayOf = (iso) => KN.util.dayKey(new Date(iso));
  const hourOf = (iso) => {
    const d = new Date(iso);
    return `${KN.util.dayKey(d)}T${d.getHours()}`;
  };
  /* 週（月曜から）と月も、ローカルの暦で。 */
  const weekOf = (iso) => {
    const d = new Date(iso);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return KN.util.dayKey(d);
  };
  const monthOf = (iso) => dayOf(iso).slice(0, 7);

  /* 戻せない操作の直前に取った控え。確認の文が「直前の状態は自動
     バックアップに残る」と約束しているものです。**時・日の間引きに
     かけません**（14日たつまで残す）。前は「一時間に一つ」の間引きに
     そのままかけていたので、戻したあと・サンプルを入れたあとに同じ
     一時間のうちにアプリを離れると、その控えに押し出されていました。 */
  /* 「日記の突き合わせ前」は、日記の写し（js/diary-idb.js）が元と写しの
     食い違いを直す前に、置き換わる側の本文を残したもの。これも戻せない
     書き換えの直前なので、同じく間引きません。 */
  /* 「日記を外す前」は、日記の本文を元（localStorage）から外す直前（段2の2b）。
     「やることを外す前」は、過去のやることを元から外す直前（R26 の段2b）。
     「からだを外す前」は、過去のからだの記録を元から外す直前（保2 の 2b）。 */
  /* 「写しから戻す前」「写しを置き換える前」「大きく減る前」は、記録の写し
     （js/live-idb.js）と store の writeLive が、置き換わる側・減る前の中身を
     残したもの（docs/storage.md の「記録の写し」）。
     「ほかの窓を読む前」は、ほかの窓が先に書いていたので元へ書かずに譲った、この窓の記憶（守4）。 */
  /* 人が押して変える前（取り込む・ノートの整理・束ねる…）も。同じ一時間に「離れる前」が取れると、
     一時間に一つの間引きで消えていた——気づいてすぐ戻したいときに。数の多い「受け箱の取り込み前」は入れない。
     PINNED は記録の見当たらない日（lost）も見合わせず、見比べ（checking）も待たない（take・takeNow）。 */
  const PINNED = new Set(["削除前", "復元前", "サンプル読込前", "日記の突き合わせ前", "日記を外す前", "やることを外す前", "からだを外す前",
    "写しから戻す前", "写しを置き換える前", "大きく減る前", "育休の数え直し前", "ほかの窓を読む前",
    "取り込む前", "取り消す前", "束ねる前", "リンク先を中へ移す前", "ノートを合わせる前",
    "整理する前", "リンクのとおりに中へ移す前", "使っていない冊を消す前", "整理を戻す前", "thinking へ移したのを戻す前", "同期を始める前"]);
  const pinned = (s) => !!s && PINNED.has(s.reason);
  /* 日がたっても手放さない控え。「同期を始める前」は、部屋の中身で始める（js/sync.js の seed）端末の、それまでの記録——置き換えたあとは
     ここにしか無いので、14日・週・月の間引きに掛けない（容量が尽きたときだけ、いちばん最後に）。 */
  const KEPT = new Set(["同期を始める前"]);
  const forever = (s) => !!s && KEPT.has(s.reason);

  /* 本文の入った最後の控え（docs/storage.md の案B の6）。日記の本文を元から
     外したあと、日記の保存場所を読めない日の控えには、外した日の本文が
     入りません（`out` はその行の数。前の控えは持たない＝0）。読めない日が
     続くと、本文の入った控えが段と14日の決まりで押し出されるので、**本文の
     欠けがいちばん少ない控えのうち、いちばん新しい一つ**は、1年を過ぎても・
     容量で間引くときも残します。ふだんは、いちばん新しい控えがそれです。 */
  function fullest(list) {
    let best = null;
    list.forEach((s) => {
      if (s && (!best || (s.out || 0) <= (best.out || 0))) best = s;
    });
    return best;
  }

  /* 容量が足りないときに、次に手放す一つ。まず**14日より先（延ばした背骨）の
     古いものから**——延ばしたぶんは空きのぶんだけ（保3）。次に**細かいほう（直近の一時間おき）
     の古いものから**、それが無くなったら古い日から。戻せない操作の直前の
     控えは、そのあと。いちばん新しい一つは最後まで残します。prune の上限と、
     本体の保存を通すための makeRoom が、同じ順番で手放すように一つにして
     あります。 */
  function dropOne(list) {
    if (list.length <= 1) return [];
    const fineFrom = Date.now() - FINE_DAYS * 86400000;
    const last = list.length - 1;
    const full = fullest(list);
    const held = (s) => pinned(s) || s === full;
    /* その日の一件目（背骨の種）は、細かいほうの間引きでは残す。容量の狭い端末では一時間おきが2日もたずに
       落ち続け、背骨が育たず、戻れるのが数時間ぶんになっていた（12月16日・6件が約5時間ぶん）。 */
    const seed = new Set();
    const days = new Set();
    list.forEach((s) => { const d = dayOf(s.at); if (!days.has(d)) { days.add(d); seed.add(s); } });
    const dayFrom = Date.now() - KEEP_DAYS * 86400000;
    let cut = -1;
    for (let i = 0; i < last && cut < 0; i++) {
      const t = new Date(list[i].at).getTime();
      if (list[i] !== full && !forever(list[i]) && !(t >= dayFrom)) cut = i;
    }
    for (let i = 0; i < last && cut < 0; i++) {
      if (!held(list[i]) && !seed.has(list[i]) && new Date(list[i].at).getTime() >= fineFrom) cut = i;
    }
    for (let i = 0; i < last && cut < 0; i++) {
      if (!held(list[i])) cut = i;
    }
    for (let i = 0; i < last && cut < 0; i++) {
      if (list[i] !== full && !forever(list[i])) cut = i;
    }
    if (cut < 0) cut = 0;
    return list.slice(0, cut).concat(list.slice(cut + 1));
  }

  /** 残すものを選びます。近いところは一時間おき、14日までは日に一つ、3か月までは週に一つ、1年までは月に一つ。
      `budget` と `sizeOf` を渡さなければ localStorage の上限で、丸ごとの字数で量ります。 */
  function prune(list, budget, sizeOf) {
    if (list.length <= 1) return list.slice();
    const now = Date.now();
    const fineFrom = now - FINE_DAYS * 86400000;
    const dayFrom = now - KEEP_DAYS * 86400000;
    const weekFrom = now - WEEK_DAYS * 86400000;
    const oldest = now - MONTH_DAYS * 86400000;

    const newest = list[list.length - 1];
    const full = fullest(list);
    const keep = [];
    const dailyTaken = new Set();

    // 新しいほうから見て、細かい窓の中は全部、外は日に一つ。
    for (let i = list.length - 1; i >= 0; i--) {
      const s = list[i];
      const t = new Date(s.at).getTime();
      if (forever(s)) { keep.push(s); continue; }
      if (!isFinite(t) || t < oldest) {
        // 本文の入った最後の控えは、古くても残す（上の fullest）。
        if (s === full) keep.push(s);
        continue;
      }
      // 戻せない操作の直前の控えは、14日までは間引かない（上の PINNED）。過ぎたら週・月の一つとして。
      if (pinned(s) && t >= dayFrom) { keep.push(s); continue; }
      /* 細かい窓の中は、一時間に一つだけ（新しいほうから見ているので、
         その時間のいちばん新しいものが残ります）。ただし、いちばん新しい
         一つは無条件で残します——「たった今の状態」は必ず要るので。 */
      if (t >= fineFrom) {
        const h = hourOf(s.at);
        if (s === newest || s === full || !dailyTaken.has("h:" + h)) {
          dailyTaken.add("h:" + h);
          keep.push(s);
        }
        continue;
      }
      /* 鍵は段ごとに別（週の段は日の段の残したものを数えない）——段の境で間が7日・31日より広がらない。 */
      const d = t >= dayFrom ? dayOf(s.at) : t >= weekFrom ? "w:" + weekOf(s.at) : "m:" + monthOf(s.at);
      if (dailyTaken.has(d) && s !== full) continue;
      dailyTaken.add(d);
      keep.push(s);
    }
    keep.reverse();
    if (!keep.length) keep.push(newest);   // いちばん新しいものは必ず残す

    /* 容量。超えていたら、**細かいほうから**間引きます——一日一つの背骨は
       最後まで残したいので、細かい窓の中の古いものから落とします。
       いちばん新しいものには手を付けません。 */
    const cap = budget || BUDGET;
    const size = sizeOf
      ? (l) => l.reduce((n, s) => n + sizeOf(s), 0)
      : (l) => JSON.stringify(l).length;
    let out = keep;
    while (out.length > 1 && size(out) > cap) out = dropOne(out);
    return out;
  }

  /* 大きな保存場所の見出しの大きさ。中身の字数に、見出しのぶんを少し。 */
  const headSize = (h) => (h.size || 0) + 300;
  const byAt = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : (a.id || 0) - (b.id || 0));
  const headOf = (s) => ({ at: s.at, reason: s.reason, summary: s.summary, size: String(s.payload || "").length, out: s.out || 0 });

  function readHeads() {
    return KN.idb.run(["snaps"], "readonly", (t) => {
      const r = t.objectStore("snaps").getAll();
      return () => (r.result || []).sort(byAt);
    });
  }

  function readBodies(ids) {
    return KN.idb.run(["snapBodies"], "readonly", (t) => {
      const box = t.objectStore("snapBodies");
      const rs = ids.map((id) => box.get(id));
      return () => rs.map((r) => (r.result ? r.result.payload : null));
    });
  }

  /* ---- ノートも控えへ（B3、2026年10月6日） ----

     ノートは別の入れ物（kaimono-note-notes）にあり、その入れ物だけが消えた日の
     退路が、Dropbox とファイルしかありませんでした。大きな保存場所に置く控えの
     中身の隣（snapBodies の `notes`）に、書き出しと同じ noteBook を JSON で置きます。
     - 記録の控えの形（payload）は変えない。棚も足さない（版を上げない）。
     - 大きな保存場所に置くときだけ（localStorage へ退いた控えには入れない。枠が小さい）。
     - ノートを読み終えていない日・開けない日は入れない（空のノートを「0件」と残さない）。
     - 見出しの `size` にノートの字数も足す（上限 BUDGET_IDB で間引く物差し）。`nb` は
       消していないノートの数（開いたときの点検に使うだけ。画面には出さない）。最近削除は
       中身には入るが数えない——30日たって開いたときに本当に消えるのを、減ったと見ないため。
     - 戻すときは記録を置き換え、ノートは消さずに合わせる（notes.merge。ファイルの復元と同じ）。 */
  function notesNow() {
    if (!KN.notes || KN.notes.state() !== "on") return null;
    const book = KN.notes.forExport().noteBook;
    return book ? { json: JSON.stringify(book), n: book.notes.filter((x) => !x.deletedAt).length } : null;
  }

  /* 部品の形に割る元（ノート帳そのもの）。 */
  function notesBook() {
    if (!KN.notes || KN.notes.state() !== "on") return null;
    const book = KN.notes.forExport().noteBook;
    return book ? { book, n: book.notes.filter((x) => !x.deletedAt).length } : null;
  }

  function readNotes(id) {
    return KN.idb.run(["snapBodies"], "readonly", (t) => {
      const r = t.objectStore("snapBodies").get(id);
      return () => (r.result && typeof r.result.notes === "string" ? r.result.notes : null);
    });
  }

  /* ---- 控えを部品で持つ（案C、2026年12月16日。js/snap-parts.js・docs/storage.md「控えを部品で持つ」） ----

     見出しに印 `r`（記録）・`nr`（ノート）があれば部品の形。`w` が 1 のものだけ丸ごと（snapBodies）も持つ
     ——最新と前日の二つ。部品の入れ物が壊れた日の退路。印の無い控え（前からある形）は作り替えない。 */
  const errCode = (code, msg) => { const e = new Error(msg); e.code = code; return e; };
  function readParts(keys) {
    return KN.idb.run(["snapParts"], "readonly", (t) => {
      const box = t.objectStore("snapParts");
      const rs = keys.map((h) => box.get(h));
      return () => {
        const m = new Map();
        rs.forEach((r, i) => { if (r.result && typeof r.result.v === "string") m.set(keys[i], r.result.v); });
        return m;
      };
    });
  }
  /* 組み直す。印が合わない部品は外す（次に取るとき、同じ中身なら書き直される）。 */
  async function fromParts(root) {
    if (!root) throw errCode("no-parts", "このバックアップは分割形式ではありません");
    try {
      return await KN.snapParts.build(root, readParts);
    } catch (err) {
      if (err && err.code === "part-bad" && err.bad) {
        await KN.idb.run(["snapParts"], "readwrite", (t) => { err.bad.forEach((h) => t.objectStore("snapParts").delete(h)); })
          .catch((e) => console.warn("drop bad parts", e));
      }
      throw err;
    }
  }
  function readBody(id) {
    return KN.idb.run(["snapBodies"], "readonly", (t) => {
      const r = t.objectStore("snapBodies").get(id);
      return () => r.result || null;
    });
  }

  /** 一つの控えの中身（字列）。前の置き場のものは、そこから。部品の形は、丸ごとが無ければ組み直す
      （`o.from` が "parts" なら丸ごとがあっても部品から、"whole" なら丸ごとだけ）。 */
  async function bodyOf(h, o) {
    if (!h) return null;
    if (typeof h.payload === "string") return h.payload;
    if (h.ls || where !== "idb") {
      const found = read().find((s) => s.at === h.at);
      return found ? found.payload : null;
    }
    const from = (o && o.from) || "";
    if (from !== "parts") {
      const b = await readBody(h.id);
      if (b && typeof b.payload === "string") return b.payload;
      if (from === "whole" || !h.r) {
        if (from === "whole") throw errCode("no-whole", "このバックアップには完全なデータがありません");
        return null;
      }
    }
    return fromParts(h.r);
  }

  /** 一つの控えのノート（JSON の字）か null。部品の形は bodyOf と同じ。 */
  async function notesOf(h, o) {
    if (!h || h.nb == null || h.ls || where !== "idb") return null;
    const from = (o && o.from) || "";
    if (from !== "parts") {
      const b = await readBody(h.id);
      if (b && typeof b.notes === "string") return b.notes;
      if (from === "whole" || !h.nr) {
        if (from === "whole") throw errCode("no-whole", "このバックアップには完全なデータがありません");
        return null;
      }
    }
    return fromParts(h.nr);
  }

  /** 控えの中身の字（約束で）。`o.notes` でノート、`o.from` は bodyOf と同じ。欠けていれば例外（code）。 */
  async function text(at, o) {
    await ensure();
    const found = (where === "idb" ? heads : read()).find((s) => s.at === at);
    if (!found) throw errCode("not-found", "バックアップが見つかりませんでした");
    return o && o.notes ? notesOf(found, o) : bodyOf(found, o);
  }

  /* 大きな保存場所へ移す（はじめて使うとき）・写す（使えなかった日に
     localStorage へ取ったぶん）。**元は消しません。** 失敗したら例外で、
     呼ぶ側（ensure）が前のまま localStorage に置くと決めます。 */
  async function moveIn() {
    if (!KN.idb || !KN.idb.available()) throw new Error("この端末では、容量の大きい保存領域を使用できません");
    const got = await KN.idb.run(["meta"], "readonly", (t) => {
      const m = t.objectStore("meta").get("snaps");
      return () => (m.result ? m.result.v : null);
    });
    const meta = got || {};
    const upTo = String(meta.copiedUpTo || "");
    const legacy = read().filter((s) => s && s.at && typeof s.payload === "string" && String(s.at) > upTo);
    if (legacy.length) {
      // ① 写す（一つの取引で）
      const ids = await KN.idb.run(["snaps", "snapBodies"], "readwrite", (t) => {
        const S = t.objectStore("snaps");
        const B = t.objectStore("snapBodies");
        const out = [];
        legacy.forEach((s, i) => {
          const r = S.add(headOf(s));
          r.onsuccess = () => { out[i] = r.result; B.put({ id: r.result, payload: s.payload }); };
        });
        return () => out;
      });
      // ② 読み比べる
      const bodies = await readBodies(ids);
      const bad = legacy.filter((s, i) => bodies[i] !== s.payload).length;
      if (bad) {
        await KN.idb.run(["snaps", "snapBodies"], "readwrite", (t) => {
          ids.forEach((id) => { t.objectStore("snaps").delete(id); t.objectStore("snapBodies").delete(id); });
        }).catch(() => { /* 捨てられなくても、一覧には出しません */ });
        throw new Error(`コピーしたバックアップを確認したところ、${bad}件が一致しなかったため、コピーを破棄しました`);
      }
      // ③ 元は消さない。どこまで写したかだけを覚えます（同じものを二度写さない）。
      const newest = legacy.reduce((m, s) => (String(s.at) > m ? String(s.at) : m), upTo);
      meta.copiedUpTo = newest;
      meta.copied = (meta.copied || 0) + legacy.length;
    }
    if (legacy.length || meta.phase !== "verified") {
      const v = { ...meta, phase: "verified", at: meta.at || today() };
      await KN.idb.run(["meta"], "readwrite", (t) => { t.objectStore("meta").put({ k: "snaps", v }); });
    }
    const list = await readHeads();
    const last = list[list.length - 1];
    /* いちばん新しい控えが部品の形なら、印だけで「同じか」が分かる（中身の約1,000万字を読まない）。 */
    lastRoot = last && last.r ? last.r : null;
    lastNRoot = last && last.r ? last.nr || null : null;
    lastPayload = last && !last.r ? (await readBodies([last.id]))[0] : null;
    lastNotes = last && !last.r && last.nb != null ? await readNotes(last.id) : null;
    heads = list;
    where = "idb";
    moved = { phase: "on", copied: legacy.length };
  }

  /** 置き場が決まったら果たされる約束（何度呼んでも、読みに行くのは一度）。 */
  function ensure() {
    if (loading) return loading;
    loading = moveIn().catch((err) => {
      console.warn("snapshots stay in localStorage:", err);
      where = "ls";
      heads = read();
      moved = { phase: "off", reason: String((err && err.message) || err) };
    }).then(() => { if (KN.idb) KN.idb.changed(); });
    return loading;
  }

  /* 間引きの物差し。部品の形は、丸ごとを持つときだけその字数＋自分が初めて引く部品の字数（`add`）。 */
  const costOf = (h) => (h.r ? (h.w ? h.size || 0 : 0) + (h.add || 0) + 300 : headSize(h));

  /* 一つ足して、上限と段に合わせて古いものを手放す——一つの取引で（部品を使えない日の形）。 */
  async function addIdb(snap, payload, notes) {
    const inBox = heads.filter((h) => !h.ls);
    const all = inBox.concat([snap]);
    const next = prune(all, budgetIdb(all), costOf);
    const drop = inBox.filter((h) => next.indexOf(h) < 0);
    const id = await KN.idb.run(["snaps", "snapBodies"], "readwrite", (t) => {
      const S = t.objectStore("snaps");
      const B = t.objectStore("snapBodies");
      const r = S.add(snap);
      r.onsuccess = () => B.put(notes == null ? { id: r.result, payload } : { id: r.result, payload, notes });
      drop.forEach((h) => { S.delete(h.id); B.delete(h.id); });
      return () => r.result;
    });
    snap.id = id;
    heads = next.concat(heads.filter((h) => h.ls)).sort(byAt);
  }

  /* 部品の形で一つ足す——無い部品だけを書き、見出しと丸ごと（最新なので w:1）を一つの取引で。
     ある・無いは取引の中で棚を見て決める（ほかの窓が間に外したかもしれないので、覚えには頼らない）。 */
  async function addParts(snap, P) {
    const got = await KN.idb.run(["snaps", "snapBodies", "snapParts"], "readwrite", (t) => {
      const S = t.objectStore("snaps");
      const B = t.objectStore("snapBodies");
      const box = t.objectStore("snapParts");
      const out = { id: null, add: 0 };
      const k = box.getAllKeys();
      k.onsuccess = () => {
        const have = new Set(k.result || []);
        P.put.forEach((v, h) => { if (!have.has(h)) { box.put({ h, v }); out.add += v.length; } });
        const r = S.add({ ...snap, add: out.add });
        r.onsuccess = () => {
          out.id = r.result;
          B.put(P.notes == null ? { id: r.result, payload: P.text } : { id: r.result, payload: P.text, notes: P.notes });
        };
      };
      return () => out;
    });
    snap.id = got.id;
    snap.add = got.add;
    heads = heads.concat([snap]).sort(byAt);
  }

  /**
   * 段と上限に合わせて手放し、丸ごとを最新と前日の二つに絞り、どの控えからも引かれない部品を外す——
   * 大きな保存場所の見出しを読み直して、一つの取引で（ほかの窓が足した控えの部品を外さないため）。
   * 部品が欠けた控えは、引ける部品だけを数える（欠けた先の部品は、ほかから引かれていなければ外れる）。
   */
  async function settleNow() {
    if (where !== "idb" || !KN.snapParts) return;
    const kept = await KN.idb.run(["snaps", "snapBodies", "snapParts"], "readwrite", (t) => {
      const S = t.objectStore("snaps");
      const B = t.objectStore("snapBodies");
      const box = t.objectStore("snapParts");
      const kids = new Map();   // 節の印 → 中の印（読めなければ null）
      const out = { list: null };
      const walk = (keys, done) => {
        const want = [...new Set(keys)].filter((h) => KN.snapParts.isNode(h) && !kids.has(h));
        if (!want.length) { done(); return; }
        const next = [];
        let wait = want.length;
        want.forEach((h) => {
          kids.set(h, null);
          const g = box.get(h);
          g.onsuccess = () => {
            let c = null;
            try { c = g.result && typeof g.result.v === "string" ? KN.snapParts.kids(h, g.result.v) : null; } catch (err) { c = null; }
            kids.set(h, c);
            if (c) c.forEach((x) => next.push(x));
            if (--wait === 0) walk(next, done);
          };
        });
      };
      const g = S.getAll();
      g.onsuccess = () => {
        const all = (g.result || []).sort(byAt);
        const roots = [];
        all.forEach((h) => { if (h.r) roots.push(h.r); if (h.nr) roots.push(h.nr); });
        walk(roots, () => {
          let list = all;
          let seen, add, keepW;
          for (;;) {
            /* 古いほうから見て、初めて引く部品の字数をその控えのものに（字数は印から）。 */
            seen = new Set();
            add = new Map();
            list.forEach((h) => {
              if (!h.r) return;
              let n = 0;
              const stack = [h.r].concat(h.nr ? [h.nr] : []);
              while (stack.length) {
                const x = stack.pop();
                if (seen.has(x)) continue;
                seen.add(x);
                n += KN.snapParts.sizeOf(x);
                const c = kids.get(x);
                if (c) c.forEach((y) => stack.push(y));
              }
              add.set(h, n);
            });
            /* 丸ごと：部品の形のうち最新と、それより前の日で丸ごとを持ついちばん新しい一つ。 */
            const parts = list.filter((h) => h.r);
            keepW = new Set();
            const top = parts[parts.length - 1];
            if (top) {
              keepW.add(top);
              const prev = parts.filter((h) => h.w && dayOf(h.at) < dayOf(top.at)).pop();
              if (prev) keepW.add(prev);
            }
            /* いちばん新しい PINNED（削除前・復元前…）も、14日までは丸ごとを持つ（保3）——部品の棚が壊れた日にも
               戻せない操作の前へ戻れるように。前は次の控えが来ると外していた。 */
            const pin = list.filter(pinned).pop();
            if (pin && pin.r && pin.w && Date.parse(pin.at) >= Date.now() - KEEP_DAYS * 86400000) keepW.add(pin);
            const cost = (h) => (h.r ? (h.w && keepW.has(h) ? h.size || 0 : 0) + add.get(h) + 300 : headSize(h));
            const next = prune(list, budgetIdb(list), cost);
            if (next.length === list.length) break;
            list = next;
          }
          const keep = new Set(list);
          all.forEach((h) => { if (!keep.has(h)) { S.delete(h.id); B.delete(h.id); } });
          list.forEach((h) => {
            if (!h.r) return;   // 前からある形は、見出しも中身も変えない
            const w = h.w && keepW.has(h) ? 1 : 0;
            const a = add.get(h);
            if (w === (h.w ? 1 : 0) && a === h.add) return;
            if (!w && h.w) B.delete(h.id);
            h.w = w;
            h.add = a;
            S.put(h);
          });
          const ks = box.getAllKeys();
          ks.onsuccess = () => { (ks.result || []).forEach((x) => { if (!seen.has(x)) box.delete(x); }); };
          out.list = list;
        });
      };
      return () => out.list;
    });
    if (kept) heads = kept.concat(heads.filter((h) => h.ls)).sort(byAt);
  }
  /** 外から（試験・開いたとき）。控えの読み書きの列に並ぶ。 */
  function settle() {
    const p = chain.then(() => ensure()).then(settleNow);
    chain = p.catch(() => {});
    return p;
  }

  function write(list) {
    /* 控えが本体を押しのけてはいけないので、入りきらなければ古いものから
       落として書き直します。**一つも入らなかったときは、何も書かずに
       引き下がります。** 前はここで控えをまるごと消していました——
       「削除前」の控えが取れなかったうえに、それまでの控えまで失います。
       本体の保存が容量で落ちたときに場所を空けるのは、makeRoom の仕事です。 */
    let keep = prune(list);
    while (keep.length) {
      try {
        localStorage.setItem(SNAP_KEY, JSON.stringify(keep));
        return true;
      } catch (err) {
        keep = keep.slice(1);
      }
    }
    return false;
  }

  /* 数は store と同じ物差しで（countsOf）。前は買うものの三つだけで、
     やること・daily・ダイエットの変化が、どの控えに入っているのか
     一覧から見分けられませんでした。 */
  function summarize(state) {
    return store.countsOf(state);
  }

  // やること・ダイエットの記録も守る対象なので、買い物が空でも
  // どちらかに中身があれば「空ではない」とみなします。
  function dietRecordCount(state) {
    const d = (state && state.diet) || {};
    return (d.weights || []).length + (d.meals || []).length
      + (d.health || []).length + (d.drinks || []).length + (d.foods || []).length
      // 飲みたくなったときの記録も、失って痛いものなので数えます。ここに
      // 足さないと、それしか書いていない人の控えが「空」と判定されます。
      + (d.urges || []).length;
  }

  /* daily も数えます。前は買うもの・やること・ダイエットしか見ておらず、
     daily しか書いていない人の state は「空」とされて、控えを一つも取らず
     ——「削除前」「復元前」の控えも取らないまま、確認の文だけが「直前の
     状態は自動バックアップに残る」と言っていました（urges を足したときに
     塞いだのと同じ種類の穴）。 */
  function isEmpty(state) {
    const c = store.countsOf(state);
    return !(c.products || c.stores || c.items || c.todos || c.days || c.entries || c.diet || c.social);
  }

  /**
   * 控えを取って、どうなったかを返します。
   *   "taken"  取れた
   *   "same"   いまと同じ中身が、もういちばん新しい控えにある
   *   "empty"  守るものが無い
   *   "failed" 容量が足りず、書けなかった（それまでの控えはそのまま）
   *   "held"   記録が見当たらない日なので、時刻で取る控えを見合わせた
   * 戻せない操作の前は、これを見て「failed なら進む前に知らせる」こと。
   *
   * **約束（Promise）で返ります**（大きな保存場所は「あとで返事が来る」ので）。
   * 日記の写し（js/diary-idb.js）の突き合わせが済むのを待ってから取ります
   * ——済む前に取ると、写しから戻るはずの本文が抜けた控えになりうるので。
   * `opts.now` はその突き合わせ自身が使うもので、待ちません（待つと互いを
   * 待ちあって止まる）。`opts.state` を渡すと、いまの state の代わりにそれを。
   * `opts.force` は、いちばん新しい控えと同じ中身でも取ります（間引かない
   * 控えを、確かにその名前で残したいとき）。
   */
  function take(reason, opts) {
    const o = opts || {};
    const gates = [];
    if (!o.now && KN.diaryIdb) gates.push(KN.diaryIdb.ready());
    /* 元から外した過去のやること（印）が残っていれば、棚から戻るのを待つ（R26 の罠b）。 */
    if (!o.now && KN.todoPast && store.todoOut().length) gates.push(KN.todoPast.ready());
    /* からだの過去の印（保2）も同じ。 */
    if (!o.now && KN.dietPast && store.dietOut().length) gates.push(KN.dietPast.ready());
    /* 間引く控えは、見比べ（checking）を鎖の外で待つ。鎖の中で待つと、写しの立ち上がりが
       頼む控え（写しを置き換える前）が後ろに並び、互いを待ちあって止まる。 */
    const gate = Promise.all(gates)
      .then(() => (checking && !PINNED.has(reason) ? checking.catch(() => {}) : null));
    return gate.then(() => {
      const p = chain.then(() => takeNow(reason, o.state, o.force));
      chain = p.catch(() => {});
      return p;
    });
  }

  /* 本文を外した行（memoOut）の数。読めない日の控えには、外した日の本文が入らない。 */
  const outCount = (state) => ((state.archive && state.archive.days) || []).filter(store.memoOut).length;

  async function takeNow(reason, given, force) {
    try {
      await ensure();
      /* 記録が見当たらない日は、時刻で取る控え（自動・離れる前）を止めます。
         空に近い控えが一時間ごとに積もって、戻したい控えを押し出すので。 */
      if (!PINNED.has(reason)) {
        if (checking) await checking;
        if (lost) return "held";
      }
      const state = given || store.get();
      /* 部品の形（案C）。割れない・書けない日は、下の丸ごとの形へ。 */
      if (where === "idb" && KN.snapParts && KN.snapParts.usable()) {
        const book = !given ? notesBook() : null;
        if (isEmpty(state) && !(book && book.n)) return "empty";
        let P = null;
        try { P = await KN.snapParts.split(state, book && book.book); } catch (err) { console.warn("split snapshot", err); }
        if (P) {
          const same = lastRoot ? P.root === lastRoot && (!book || P.nroot === lastNRoot)
            : P.text === lastPayload && (!book || P.notes === lastNotes);
          if (same && !force) return "same";
          const snap = { at: today(), reason: reason || "自動", summary: summarize(state),
            size: P.text.length + (book ? P.notes.length : 0), out: outCount(state), r: P.root, w: 1 };
          if (book) { snap.nr = P.nroot; snap.nb = book.n; }
          let added = false;
          try {
            await addParts(snap, P);
            added = true;
            lastRoot = P.root;
            lastNRoot = book ? P.nroot : null;
            lastPayload = null;
            lastNotes = null;
            await settleNow();
          } catch (err) {
            console.error(added ? "settle snapshots" : "snapshot parts to IndexedDB failed", err);
          }
          if (added) { KN.idb.changed(); return "taken"; }
        }
      }
      /* ノートだけある端末（記録は空）も守るものがある。記録を渡された控えは記録だけなので除く。 */
      const nb = where === "idb" && !given ? notesNow() : null;
      if (isEmpty(state) && !(nb && nb.n)) return "empty";
      const payload = JSON.stringify(state);

      // Skip an identical repeat, otherwise simply opening the app on quiet days
      // would push the genuinely different older snapshots out of the window.
      if (where !== "idb") {
        const cur = read();
        const last = cur[cur.length - 1];
        lastPayload = last ? last.payload : null;
      }
      /* ノート（上の「ノートも控えへ」）。記録を渡された控え（減る前・戻す前）は記録だけ。 */
      if (payload === lastPayload && (!nb || nb.json === lastNotes) && !force) return "same";

      const snap = { at: today(), reason: reason || "自動", summary: summarize(state), size: payload.length, out: outCount(state) };
      if (where === "idb") {
        const box = nb ? { ...snap, size: payload.length + nb.json.length, nb: nb.n } : snap;
        try {
          await addIdb(box, payload, nb ? nb.json : null);
          lastPayload = payload;
          if (nb) lastNotes = nb.json;
          lastRoot = lastNRoot = null;
          KN.idb.changed();
          return "taken";
        } catch (err) {
          /* 大きな保存場所に書けなかった。前の置き場へ退きます（「削除前」の
             ような控えを、取れないまま進ませないため）。次に開いたとき、
             大きな保存場所へ写します。 */
          console.error("snapshot to IndexedDB failed", err);
        }
      }
      const list = read();
      list.push({ at: snap.at, reason: snap.reason, payload, summary: snap.summary, out: snap.out });
      if (!write(list)) return "failed";
      if (where === "idb") heads = heads.concat([{ ...snap, ls: true }]).sort(byAt);
      else heads = read();
      lastPayload = payload;
      lastRoot = lastNRoot = null;
      if (KN.idb) KN.idb.changed();
      return "taken";
    } catch (err) {
      console.error("snapshot failed", err);
      return "failed";
    }
  }

  /** Store the current state. 約束で、新しく取れたときだけ true。 */
  function snapshot(reason) {
    return take(reason).then((r) => r === "taken");
  }

  /**
   * 本体（kaimono-note-v2）の保存が容量で落ちたときに、store から呼ばれます。
   * 控えを dropOne の順で一つずつ手放し、そのたびに本体を書き直してみて、
   * **書けた時点で止めます。** 本体が書けたら true。手放したことは一度だけ
   * 知らせます——黙って減らすと、戻せるつもりの人が戻せなくなるので。
   *
   * 本体の保存の途中から呼ばれるので、**その場で終わる（同期の）まま**です。
   * 手放すのは localStorage に残した控えだけ。控えが大きな保存場所にある
   * ときは、ここにあるのは写し終えた元なので、戻せる控えは減りません
   * （だから知らせません）。
   */
  function makeRoom(tryWrite) {
    let list = read();
    let dropped = 0;
    while (list.length) {
      list = dropOne(list);
      dropped++;
      try {
        if (list.length) localStorage.setItem(SNAP_KEY, JSON.stringify(list));
        else localStorage.removeItem(SNAP_KEY);
      } catch (err) {
        continue;   // 縮めた控えすら書けないなら、もう一つ手放す
      }
      try { tryWrite(); } catch (err) { continue; }
      if (where !== "idb") {
        heads = read();
        if (KN.ui) KN.ui.toast(`空き容量が足りないため、自動バックアップを${dropped}件減らして保存しました`);
      }
      return true;
    }
    return false;
  }

  /**
   * 設定に出すための数。字数は保存している形（JSON）の文字数です。
   *
   * `where` が "ls" のときは、本体と控えが同じ localStorage の枠（iPhone で
   * およそ5MB）を分け合っています。"idb" のときは控えは大きな保存場所にあり、
   * `legacyChars` は localStorage に残した元の控えの大きさ。
   *
   * `fits` は、控えの上限に、いまの大きさの控えが何件入るか。一日一つの
   * 背骨（最大12件）といちばん新しい一つが入りきらなくなると、直近2日の
   * 一時間おきの控えは残せません（prune が細かいほうから落とす）。
   * `diary` は日記の写しの様子（js/diary-idb.js の status）。
   */
  function usage() {
    const idb = where === "idb";
    const list = idb ? heads : read();
    const live = store.get();
    // 元（localStorage）に書いている形の字数。日記の本文を外したあとは、外した形で。
    const liveChars = store.liveChars ? store.liveChars() : JSON.stringify(live).length;
    const last = list[list.length - 1];
    const per = last
      ? (idb ? headSize(last) : JSON.stringify(last).length)
      : Math.round(liveChars * 1.15);
    const diaryChars = ((live.archive && live.archive.days) || [])
      .reduce((n, d) => n + String((d && d.memo) || "").length, 0);
    const fineFrom = Date.now() - FINE_DAYS * 86400000;
    let legacyChars = 0;
    try { legacyChars = (localStorage.getItem(SNAP_KEY) || "").length; } catch (err) { /* 読めない端末 */ }
    const budget = idb ? budgetIdb(list.filter((h) => !h.ls)) : BUDGET;
    let fits = Math.floor(budget / Math.max(1, per));
    /* 部品の形（案C）：いま持っている分に、残りの枠を一件ぶんの増え（初めて引く部品の字数の平均）で割った数を足す。 */
    const inBox = idb ? list.filter((h) => !h.ls) : [];
    const used = inBox.reduce((n, h) => n + costOf(h), 0);
    if (idb && last && last.r) {
      const ds = inBox.filter((h) => h.r).slice(1).map((h) => h.add || 0);
      const step = Math.max(1000, ds.length ? ds.reduce((a, b) => a + b, 0) / ds.length : (last.size || 0) / 10);
      fits = list.length + Math.floor(Math.max(0, budget - used) / step);
    }
    return {
      where, liveChars, diaryChars,
      snapChars: idb ? used : legacyChars,
      legacyChars: idb ? legacyChars : 0,
      count: list.length,
      fine: list.filter((s) => new Date(s.at).getTime() >= fineFrom).length,
      fits: Math.max(1, fits),
      tight: fits < KEEP_DAYS - FINE_DAYS + 2,
      diary: KN.diaryIdb ? KN.diaryIdb.status() : null,
    };
  }

  /** 前の控えから `gap` ミリ秒あいていれば、一つ取ります（約束で true / false）。 */
  async function maybeEvery(gap, reason) {
    await ensure();
    const list = where === "idb" ? heads : read();
    const last = list[list.length - 1];
    if (last) {
      const t = new Date(last.at).getTime();
      if (isFinite(t) && Date.now() - t < gap) return false;
    }
    return snapshot(reason || "自動");
  }

  /** 一時間おき。開いているあいだと、開いた時。 */
  function maybeHourly() { return maybeEvery(EVERY_MS, "自動"); }

  /* 昔の名前。一日一回だったころの呼び出し元が残っていても動くように。 */
  function maybeDaily() { return maybeHourly(); }

  /** Newest first. **その場で返ります**（大きな保存場所の見出しは、覚えてあるものを）。 */
  function list() {
    return (where === "idb" ? heads : read()).slice().reverse();
  }

  /**
   * 控えへ戻します（約束で）。戻すこと自体をやり直せるように、先に一つ取ります
   * （中身は先に読んでおくので、この一つに prune で押し出されても戻せます）。
   * **取れなかったら戻しません**——`code: "keep-failed"` の Error で断るので、
   * 画面で知らせて、それでもと言われたら `{ force: true }` で呼び直すこと。
   */
  async function restore(at, opts) {
    await ensure();
    const found = (where === "idb" ? heads : read()).find((s) => s.at === at);
    if (!found) throw new Error("バックアップが見つかりませんでした");
    const payload = await bodyOf(found);
    if (typeof payload !== "string") throw new Error("バックアップの内容を読み込めませんでした");
    /* ノートも取る前に読む——「復元前」を足す間引きが戻す先を落とすと、あとでは読めない。 */
    let notes = null;
    if (found.nb != null && where === "idb" && !found.ls) {
      notes = await notesOf(found).catch((err) => { console.error("read notes from snapshot", err); return false; });
    }
    if ((await take("復元前")) === "failed" && !(opts && opts.force)) {
      const err = new Error("現在の状態をバックアップに保存できませんでした");
      err.code = "keep-failed";
      throw err;
    }
    await store.importBackup(payload);
    await settleLost();
    return found.nb != null ? { notes: notes === false ? "failed" : await mergeText(notes) } : {};
  }

  /**
   * 控えのノートを、いまのノートに合わせます（消さずに。notes.merge）。記録には
   * 触れません。約束で "merged"・"none"（その控えにノートが無い）・"failed"。
   */
  async function mergeNotes(at) {
    await ensure();
    const found = heads.find((s) => s.at === at && !s.ls);
    if (!found || found.nb == null || where !== "idb" || !KN.notes) return "none";
    let got;
    try { got = await notesOf(found); } catch (err) { console.error("read notes from snapshot", err); return "failed"; }
    return mergeText(got);
  }
  async function mergeText(text) {
    if (!KN.notes || typeof text !== "string") return "none";
    try {
      return (await KN.notes.merge(JSON.parse(text))) ? "merged" : "failed";
    } catch (err) {
      console.error("merge notes from snapshot", err);
      return "failed";
    }
  }

  /* ---------------- 記録が見当たらない日（2026年10月6日） ----------------

     iPhone が localStorage だけを丸ごと落とした日がありました（記録の一本も
     Dropbox の設定も消え、大きな保存場所の控えと日記の写しは無事）。アプリは
     それに気づかず空で立ち上がり、「離れる前」の控えを空に近い中身で取りつづけ、
     気づいた本人が控えから戻しました。

     開いた時点で記録の一本が無く（読めなかったのではなく、無い）、それより前の
     控えが大きな保存場所にあるなら、それは「初めて開いた」ではなく「消えた」です。
     そのときは
       - 印を meta（"lost"）に書く。戻すか「このまま始める」まで残す——閉じても
         次に開いたとき、また訊けるように（記録は日記の書き戻しなどで、もう
         「有る」ことになっているので、二度目は loadInfo では分からない）
       - 時刻で取る控え（自動・離れる前）を止める（takeNow）
       - Dropbox の上書きを止める（dropbox.js の run）
       - いちばん新しい控えへ戻すかを訊く（ask） */
  async function checkLost() {
    if (where !== "idb") return;
    try {
      const got = await KN.idb.run(["meta"], "readonly", (t) => {
        const r = t.objectStore("meta").get("lost");
        return () => r.result;
      });
      let mark = got && got.v;
      const info = store.loadInfo();
      if (!mark && !info.hadData && !store.loadError()) {
        const before = heads.filter((h) => h.at < bootAt);
        const last = before[before.length - 1];
        if (last) {
          mark = { at: last.at, found: bootAt };
          await KN.idb.run(["meta"], "readwrite", (t) => { t.objectStore("meta").put({ k: "lost", v: mark }); });
        }
      }
      lost = mark && heads.some((h) => h.at === mark.at) ? mark : null;
      if (lost) KN.idb.changed();
    } catch (err) {
      console.warn("lost check failed", err);
    }
  }

  async function settleLost() {
    if (checking) await checking;
    if (!lost) return;
    lost = null;
    try {
      await KN.idb.run(["meta"], "readwrite", (t) => { t.objectStore("meta").delete("lost"); });
    } catch (err) { /* 次に開いたとき、もう一度訊くだけ */ }
    KN.idb.changed();
  }

  function stampOf(iso) {
    const d = new Date(iso);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  async function ask() {
    if (!lost || !KN.ui || !KN.ui.confirm) return;
    const at = lost.at;
    const go = await KN.ui.confirm({
      title: "データが見つかりませんでした",
      message: `${stampOf(at)} のバックアップから復元できます。`,
      okLabel: "復元", cancelLabel: "あとで",
    });
    if (!go) {
      const fresh = await KN.ui.confirm({
        title: "復元せずに始めますか？",
        message: "バックアップは削除されません。",
        okLabel: "復元せずに始める", cancelLabel: "あとで",
      });
      if (fresh) await settleLost();
      return;
    }
    try {
      try {
        await restore(at);
      } catch (err) {
        if (err.code !== "keep-failed") throw err;
        const anyway = await KN.ui.confirm({
          title: "バックアップを作成できませんでした",
          message: "空き容量が足りないため、復元前の状態をバックアップに保存できませんでした。このまま復元すると、現在の状態には戻せません。",
          okLabel: "復元", cancelLabel: "キャンセル", danger: true,
        });
        if (!anyway) return;
        await restore(at, { force: true });
      }
      KN.ui.toast(`${stampOf(at)} の状態に復元しました`);
    } catch (err) {
      console.error(err);
      KN.ui.toast("復元できませんでした");
    }
  }

  /* ---------------- 開いたときの点検（B4、2026年10月6日） ----------------

     読むだけ。開いたときの記録の数（countsOf の合計）が、写し（開いたときに元と
     違っていたもの）か、開く前のいちばん新しい控えより大きく少なければ、設定の
     頭に一行。ノートも、開く前のいちばん新しい控えより大きく少なければ。
     - いちばん新しい控えが PINNED（削除前・大きく減る前など、決めて変える直前）
       なら、控えとは比べない——そのあとの減りは本人が選んだもの。
     - 戻したり書き足したりして食い違いが消えたら、行も消える（doubt がそのたび見る）。
     - 記録が見当たらない日（lost）は、そちらが訊くので見ない。 */
  let doubts = null;
  const sumOf = (c) => ["products", "stores", "items", "todos", "days", "entries", "diet"]
    .reduce((n, k) => n + (Number(c[k]) || 0), 0);
  const fewer = (was, now) => was > 0 && (now === 0 || store.shrinks(was, now));
  const notesCount = () => { const nb = notesNow(); return nb ? nb.n : null; };

  async function inspectOpen() {
    try {
      if (lost || store.loadError()) return;
      /* 日記の写しから戻る本文（daily の日の数）が入りきってから数える。 */
      if (KN.diaryIdb) await KN.diaryIdb.ready().catch(() => {});
      const before = heads.filter((h) => h.at < bootAt);
      const snap = before[before.length - 1];
      const now = store.totalOf(store.get());
      const cands = [];
      if (snap && !pinned(snap) && snap.summary && snap.summary.todos != null) cands.push({ at: snap.at, total: sumOf(snap.summary) });
      const copy = KN.liveIdb && KN.liveIdb.status().copy;
      if (copy) cands.push({ at: copy.at, total: copy.total });
      const out = {};
      out.record = cands.filter((x) => fewer(x.total, now)).sort((a, b) => b.total - a.total)[0] || null;
      const nsnap = before.filter((h) => h.nb != null).pop();
      if (nsnap && KN.notes) {
        await KN.notes.ready();
        const n = notesCount();
        if (n != null && fewer(nsnap.nb, n)) out.notes = { at: nsnap.at, total: nsnap.nb };
      }
      if (!out.record && !out.notes) return;
      doubts = out;
      if (KN.liveIdb) {
        KN.liveIdb.note({ kind: "doubt", now, rec: out.record && out.record.total, notes: out.notes && out.notes.total }, true);
      }
      if (KN.idb) KN.idb.changed();
    } catch (err) {
      console.warn("open check failed", err);
    }
  }

  /** 開いたときの点検で見つけた食い違いのうち、まだ残っているもの（その場で返る）。
      `{ record: { at, total } | null, notes: { at, total } | null }` か null。 */
  function doubt() {
    if (!doubts) return null;
    const record = doubts.record && fewer(doubts.record.total, store.totalOf(store.get())) ? doubts.record : null;
    const n = doubts.notes ? notesCount() : null;
    const notes = doubts.notes && n != null && fewer(doubts.notes.total, n) ? doubts.notes : null;
    return record || notes ? { record, notes } : null;
  }

  /* ---------------- off-device export nudge ---------------- */

  function lastExportAt() {
    const st = store.get();
    return (st.settings && st.settings.lastExportAt) || null;
  }

  /* **保存できたと分かったときだけ**呼ぶこと（押した瞬間ではなく）。
     `at` はそのファイルの書き出し日時。保存したファイルを確かめたときにも
     呼ぶので、前の記録より古い日時では巻き戻しません。 */
  function markExported(at) {
    const t = at || today();
    store.update((s) => {
      const cur = s.settings.lastExportAt;
      if (!cur || !(new Date(cur).getTime() >= new Date(t).getTime())) s.settings.lastExportAt = t;
    });
  }

  /** 端末の外にある、いちばん新しい控えの時刻（手の書き出しと、Dropbox に
      最後に届いた時刻の新しいほう）。無ければ null。 */
  function offDeviceAt() {
    const a = lastExportAt();
    const b = KN.dropbox ? KN.dropbox.status().lastAt : "";
    const t = (x) => (x ? new Date(x).getTime() : NaN);
    const best = [a, b].filter((x) => isFinite(t(x))).sort((x, y) => t(y) - t(x))[0];
    return best || null;
  }

  /** 端末の外の控えが古くなったか（R25）。読むだけ。古ければ
      `{ days, stuck }`（days は外の控えからの日数、無ければ null。stuck は
      Dropbox が送れないまま止まっている）、そうでなければ null。
      数える記録に日記・積み上げも入れます——いちばん失いたくないものなので。 */
  function offDeviceStale(now) {
    if (!worthKeeping()) return null;
    const at = now || Date.now();
    const last = offDeviceAt();
    const days = last ? Math.floor((at - new Date(last).getTime()) / 86400000) : null;
    const db = KN.dropbox ? KN.dropbox.status() : null;
    const stuck = !!(db && db.connected && db.error && days !== null && days >= REMIND_STUCK_DAYS);
    if (stuck || days === null || days >= REMIND_AFTER_DAYS) return { days, stuck };
    return null;
  }

  /** 守るほどの記録があるか（どれか5件から）。見張り（R25）と週に一度の控え
      （settings-backup.js）が同じ決まりで数えます。読むだけ。 */
  function worthKeeping() {
    const st = store.get();
    const arc = st.archive || {};
    return (st.products || []).length >= REMIND_MIN_PRODUCTS
      || (st.todos || []).length >= REMIND_MIN_TODOS
      || dietRecordCount(st) >= REMIND_MIN_DIET_RECORDS
      || (arc.days || []).length >= REMIND_MIN_DAILY
      || (arc.entries || []).length >= REMIND_MIN_DAILY;
  }

  /** 昔の呼び名（真偽だけ）。 */
  function exportDue() { return !!offDeviceStale(); }

  /* 自動の控えは取り続けますが、**催促はしません**。
     頼んでもいないのに出る知らせは、出るたびに読み飛ばす癖をつけます。
     そうなると、本当に伝えたいこと（取り込めた／取り込めなかった）まで
     一緒に読み飛ばされます。書き出しどきかどうかは exportDue() が
     答えるので、設定の画面に「前回いつ書き出したか」として静かに出ます。
     ただ一つの例外が R25（2026年9月29日、利用者が X4 で決めた）：端末の外の
     控えが古くなったら、**歯車に小さな点だけ**。点は押すまで何も言わない
     （トースト・通知・赤は使わない）。いちばん痛いのは「控えがあると思って
     いたのに、無かった」なので。 */
  function init() {
    /* 記録の写し（js/live-idb.js）が元を戻したなら、記録は「有る」——比べ終わって
       から見ます。写しが無い・使えない日だけ、ここで訊くことになります。 */
    checking = ensure()
      .then(() => (KN.liveIdb ? KN.liveIdb.ready() : null))
      .then(checkLost);
    checking.then(() => (lost ? ask() : null));
    checking.then(inspectOpen);
    checking.then(() => maybeHourly());
    /* 部品の印を開いたあとに一度数えておく（離れる前の控えで、約1,000万字ぶんを数え始めないため）。書かない。
       ゆっくり割る（gentle。見えている間は主の糸を区切ってあけ、隠れたら全速。js/snap-parts.js）——答えは捨てるので。 */
    checking.then(() => setTimeout(() => {
      if (where !== "idb" || !KN.snapParts || !KN.snapParts.usable() || !KN.snapParts.cold()) return;
      chain = chain.then(() => {
        const b = notesBook();
        return KN.snapParts.split(store.get(), b && b.book, { gentle: true });
      }).catch(() => {});
    }, 4000));

    /* **アプリを離れるとき**は、いちばん取りたい瞬間です。書き終えて
       閉じた直後に消えるのが、いちばん痛い失い方なので、ここは時間を
       置かずに取ります。中身が前と同じなら snapshot 側が見送るので、
       ただ行き来しているだけでは増えません。数が増えたぶんは、書き込む
       ときに prune が一時間に一つへ間引きます。

       大きな保存場所への書き込みは「あとで返事が来る」ので、隠れた直後に
       止められると、この一つが残らないことがあります。そのときも本体は
       store.flush がその場で書いているので、次に開いたときの控えが同じ
       中身を取ります（失うのは、控えの時刻の正確さだけ）。 */
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") snapshot("離れる前");
    });
    window.addEventListener("pagehide", () => snapshot("離れる前"));

    /* 開いたままの人のために。5分ごとに「一時間たったか」を見るだけで、
       たっていなければ何もしません（読むだけなので軽い）。 */
    setInterval(maybeHourly, 5 * 60 * 1000);
  }

  KN.backup = {
    SNAP_KEY, KEEP, EVERY_MS, FINE_DAYS, KEEP_DAYS, WEEK_DAYS, MONTH_DAYS, BUDGET, BUDGET_IDB, BUDGET_IDB_MAX, budgetIdb,
    snapshot, take, makeRoom, usage, text, settle,
    maybeDaily, maybeHourly, maybeEvery, prune, list, restore,
    lastExportAt, markExported, exportDue, offDeviceAt, offDeviceStale, worthKeeping,
    init,
    // 置き場が決まったら果たされる約束と、いまの置き場（"idb" / "ls"）。
    ready: ensure, where: () => where, moved: () => moved,
    // 記録が見当たらない日か（見比べ終わるまで待つなら checked()）。ファイルから戻したら settleLost。
    lost: () => lost, checked: () => checking || Promise.resolve(), settleLost,
    // ノートの控え（B3）と、開いたときの点検（B4）。
    mergeNotes, doubt,
  };
})();
