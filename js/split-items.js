/* js/split-items.js — 一行に並べたものを、分けて入れる（docs/roadmap.md の R1）
 *
 * 「牛乳、卵、パン」と打ったら、三つの品物として入る。それだけの一枚です。
 *
 * **ここは純粋な部品です。** DOM も store も触らず、字を受け取って
 * 「いくつに分けるか」を返すだけ。画面の側（screen-list.js・screen-todo.js）が
 * 分けたものを入れ、トーストに「ひとつにする」を置きます——読むことと入れる
 * ことを分けておくと、分け違いを表で追い込めます（when-parse.js と同じ考えかた。
 * 表は tests/split-items.js）。
 *
 * ## 分けかたの決めごと
 *
 * - **買うもの**は、読点（、）・カンマ（, ，）・改行で分ける。
 * - **やること**は、**改行だけ**で分ける。「銀行、郵便局に寄る」は一件の用事。
 * - **「・」では分けない。** 「ハム・ソーセージ」は一つの品物の名前として
 *   打たれることが多い。
 * - **数字に挟まれたカンマは区切りではない**（「1,000円」）。
 * - **登録済みの品物の名前に読点が入っていれば、その名前は分けない**
 *   （`known` に名前を渡す）。いちばん長く合うものを先に取る。
 * - 分けても一つにしかならないなら、分けない（一つだけ返す。画面の側は二つ以上の
 *   ときだけ分けて入れる）。
 */
(function () {
  const KN = (window.KN = window.KN || {});

  // 区切りそのものも残す（登録済みの名前を、元の区切りで組み直して照らすため）。
  const SHOP_SEP = /(\s*(?:[、，,､]|\r?\n|\r)+\s*)/;
  const LINE_SEP = /\r?\n|\r/;
  const DIGIT_COMMA = /(\d)([,，])(?=\d)/g;
  // 私用の字（打たれることはない）。半角と全角で分けて、元の字へ戻す。
  const HOLD = { ",": "\uE000", "，": "\uE001" };

  /* 名前の照らし方は store.findProductByName と同じ（前後の空きを落として、
     小文字にそろえる）。ここで違う照らし方をすると、分けないはずの名前を分ける。 */
  const norm = (s) => String(s).trim().toLowerCase();

  /**
   * 買うもの。@param {string} text @param {Iterable<string>} [known] 登録済みの名前
   * @returns {string[]} 分けた名前（二つ以上のときだけ分けてある）
   */
  function shop(text, known) {
    const raw = String(text || "");
    const whole = raw.trim();
    if (!whole) return [];
    const names = new Set();
    for (const n of known || []) {
      const k = norm(n);
      if (k) names.add(k);
    }
    /* 登録済みの名前と丸ごと同じなら、そもそも分けない。 */
    if (names.has(norm(whole))) return [whole];

    const held = raw.replace(DIGIT_COMMA, (m, d, c) => d + HOLD[c]);
    const bits = held.split(SHOP_SEP);          // [字, 区切り, 字, 区切り, 字 …]
    const toks = [];
    const seps = [];
    bits.forEach((b, i) => (i % 2 ? seps : toks).push(b));

    const back = (s) => s.split(HOLD[","]).join(",").split(HOLD["，"]).join("，");
    const out = [];
    let i = 0;
    while (i < toks.length) {
      let take = i;
      /* いちばん長く合う登録済みの名前を先に取る（区切りも元のまま組み直す）。 */
      if (names.size) {
        for (let j = toks.length - 1; j > i; j--) {
          let cand = toks[i];
          for (let k = i + 1; k <= j; k++) cand += seps[k - 1] + toks[k];
          if (names.has(norm(back(cand)))) { take = j; break; }
        }
      }
      let piece = toks[i];
      for (let k = i + 1; k <= take; k++) piece += seps[k - 1] + toks[k];
      piece = back(piece).trim();
      if (piece) out.push(piece);
      i = take + 1;
    }
    return out.length ? out : [whole];
  }

  /**
   * やること。改行だけで分ける。@returns {string[]}
   */
  function todo(text) {
    const whole = String(text || "").trim();
    if (!whole) return [];
    const lines = whole.split(LINE_SEP).map((s) => s.trim()).filter(Boolean);
    return lines.length >= 2 ? lines : [lines.join(" ")];
  }

  /** 品名の後ろの数と値段を外す（買うものの足す紙・価格・ほかの席の＋）。「トマト 3個 298円」「にんじん3本 98円」→
      { name: "トマト", qty: "3個", price: 298 }。数は単位か「×」の付いたもの、値段は「円」か「¥」の付いたものだけ
      （「単3 4本」の「単3」・「食パン 6枚切り」は残る）。全角も読む。`known(名前)` が真なら、数の付いた登録済みの名前なので外さない。
      `memo` は数と、記録しなかった値段（行のメモへ。打った字を失わない）。 */
  const UNIT = "個|本|つ|袋|パック|枚|缶|箱|玉|束|株|切れ|尾|房|丁|斤|合|匹|杯|瓶|巻|冊|足|粒|錠|包|人分|人前|ロール|セット|ケース|ダース|g|kg|ml|cc|L|l";
  const NUM = "(?:[x×][0-9０-９]+|[0-9０-９]+(?:" + UNIT + ")(?:[x×][0-9０-９]+(?:" + UNIT + ")?)?|半分|半玉|1/[24](?:玉|個|本)?)";
  const QTY = new RegExp("^" + NUM + "(?:で[0-9０-９,]+円)?$");
  const STUCK = new RegExp("^(.*[^0-9０-９/.,．，・x×〜～-])(" + NUM + ")$");
  const YEN = /^(?:税込)?(?:[¥￥](\d[\d,]*)|(\d[\d,]*)円)(?:\(?税込\)?)?$/;
  function tail(text, known) {
    const words = String(text || "").trim().split(/[\s\u3000]+/);
    const is = (list) => !!(known && known(list.join(" ")));
    let qty = "", price = null;
    const yen = (w) => {
      const m = price == null && YEN.exec(w.normalize("NFKC"));
      if (m) price = Number((m[1] || m[2]).replace(/,/g, ""));
      return !!m;
    };
    while (words.length > 1 && !is(words)) {
      const w = words[words.length - 1];
      if (yen(w) || (price != null && w === "税込")) { words.pop(); continue; }
      if (!qty && QTY.test(w)) { qty = w.normalize("NFKC"); words.pop(); continue; }
      break;
    }
    if (words.length > 1 && yen(words[0])) words.shift();
    const m = !qty && !is(words) && STUCK.exec(words[words.length - 1]);
    if (m && m[1] !== "単") { words[words.length - 1] = m[1]; qty = m[2].normalize("NFKC"); }
    price = price > 0 ? price : null;
    return { name: words.join(" "), qty, price, memo: [qty, price ? `${price}円` : ""].filter(Boolean).join(" ") };
  }

  KN.splitItems = { shop, todo, tail };
})();
