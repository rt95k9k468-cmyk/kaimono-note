# 横断の罠（どの画面でも踏む。詳しくは括弧の docs）

画面（CSS/JS）を触る前に読む。ここに足してよいのは、どの画面を触っても踏むものだけ。

- **送る器は紙**（やること・daily・買うもの・ダイエット。設定は `.set-scroll`）。
  `root.scrollTop` や `activeScreen()` を送る相手にせず、`KN.app.scrollerOf()` を
  通す。（sheet-scroll）
- **毎フレーム書くカスタムプロパティは `:root` に書かない。** 継承で文書の
  全要素の style 再計算を呼ぶ。読む相手そのものへ書く。同じ値の書き直しも
  しない（`KN.util.setVar`）。（calendar-swipe・glass）受け継ぐ（`@property` の `inherits: true`）値を
  大きな入れ物で `transition`／`animation` するのも同じ——動くあいだ毎フレーム子の全部が再計算になる。
  動かすのは受け継がない名前にして、使う要素だけで（`--season-k`。docs/log/inspection.md の 1）。
- **`var()` は、それを書いた要素の上で解決される。** `:root` で組んだ一枚は
  `:root` の値を焼きつけて配られる——三枚重ねや `--face-cut` は、使う側で組む。
  （glass・shopping）
- **同じ詳細度の二つの規則で、同じプロパティを取り合わない**（特に
  `transform`）。あとに書いたほうだけが効く。倍率は `scale:` で。（tabbar・todo-timeline）
- **速さ・曲線を数字で書かない**（`--m-*` / `KN.motion.ms()`）。**重なりの順も
  名前で**（`--z-*`）。（motion・look）
- **主色は字も塗りも同じ一色**（`--c-primary`＝`-fill`）。塗りの上の字は `--c-text-on`（`#fff` を直に書かない——暗い面の
  主色は明るい）、薄い主色・沈んだ面の上の字は `-ink`。字の太さは 400 と 700 だけ。（look）
- **設定の画面が出ているあいだ、`KN.ui.sheet` は紙ではなく一枚を押しのける**
  （`as: "dialog"` などは紙のまま）。（settings）
- **iPhone では、釦の中に震えのつまみ（`feel-pad`）が居ることがある。** 子の数・末尾・`innerHTML` で比べない
  （`KN.feel.bare`・`own`・`host`）。（motion）
- **`.tl` は二つの別物。** 長期タスクから時間割への落とし先は `.tl-list`。（todo-timeline）
- **紙の欄・行の上だけ空けるときは `margin-top`。** 罫は右の余白を負にして紙の端まで延ばしてあるので、`margin: … 0 0` と一括で書くと、その行だけ罫が右端の 20px 手前で止まる。
- **選んでいる指は送らない。** 払う・引く・送るの身ぶりは、置いたときと動くたび・離すときに
  `KN.util.selecting(e)` を見て、true なら始めない・送りかけたものは元へ戻す（字の選択・取っ手・
  カーソルを持った打つ欄）。新しい身ぶりも同じ判定を通す。（calendar-swipe）
- **払う・引くの隣の紙は DOM に居ない**（控えは `document` の外）。`.cal-day` /
  `.tl-sheet` / `.js-now` のように複数の画面にあるものは、出ている画面に絞って
  掴む。（calendar-swipe・todo-timeline）
- **伸びる欄を測るために縮めない**（`height = 0`/`auto` → `scrollHeight`）。送る器の中身が
  一瞬縮み、送りが頭へ戻される（打つたびに頭へ飛ぶ）。縮めるなら器の `scrollTop` を
  持っておいて戻す。（notes の「打つあいだ」）新しい伸びる欄は `.grow-field` を付け、`KN.util.fitFields` が
  真なら測らない（CSS の `field-sizing: content` が伸ばす。roadmap-3.1 の S2）。
- **store を書いたあとに自分で `render()` を呼ばない。** 出ている画面は app.js の subscribe が組み直すので、
  呼ぶと二度組む（daily で 約100ms）。出ていない画面だけ自分で。（motion の「押した一拍を軽く」）
  探すのは `SWEEP=1 node tests/heavy-pace.js`——押せるもの全部を押して、二度組んだ手と遅い手を並べる。
- **描き直しで、変わらない物は前の物のまま残る**（`js/keep.js`）。行に手を付けたら `KN.keep.row`（写しは `copy`）で、手が持つ記録を
  全部名乗る。並ぶ器には `data-key`。組んだ要素を変数に取っておかない（捨てられた側を指す）。
  動きのあいだだけ借りて残す古い行は、鍵を外す（`dataset.key = ""`。使い回されて、動きの終わりに一緒に消える）。（motion の「変わらない物は残す」）
- **測るのは書く前に、まとめて。** class や style を書いたあとに `getBoundingClientRect`・`offsetWidth`・
  `getComputedStyle`・`scrollTop` を読むと、その場で並べ直してから答える。行ごとに測って書くと行の数だけ
  並べ直す。（motion の「押した一拍を軽く」）
- **改行キーは `KN.util.isEnter(e)` で見る。** `e.key === "Enter"` を直に比べると、日本語の変換を決める改行
  （`isComposing`、古い WebKit は `keyCode 229` だけ）で手順が増えたり題が閉じたりする。打つ欄には出来事で
  `enterkeyhint`（続けて書く `next`・決めて閉じる `done`・足して続ける `enter`・さがす `search`）。
  `tests/ime-enter.js`（門）が見張る。（roadmap-seamless の N5）
- **候補の札で打つ欄の字を替えるのは `KN.util.putText`。** `value` の代入・`setRangeText` を直に使うと、変換の途中
  （下線の字）に押されたとき iPhone のキーボードが迷子になり、一字も入らなくなる。同じ欄の blur→focus を一拍で
  しても iPhone には届かない（putText は見えない欄へ一度渡す）。値を読む後始末は putText の then へ。`tests/predict.js` が見張る。
- **大きな入れ物（`body`・`#screens`・`#head`）を主語に `:has()` を書かない。** 中で何かが出入りするたびに入れ物ごと
  見直しが掛かり、席を移る一拍が約2割重かった（2026年10月24日）。状態は js が印を付ける（`:root[data-screen]`・
  `.head.is-cal-moving`・`.head.has-tall-cal`）。行の中の小さな `:has()` はよい。（motion）
- **`position: sticky` の祖先に `overflow: hidden` を置かない。** hidden の箱は送る器になり、外の器を送っても
  留まらない。角を丸く切るだけなら `overflow: clip`（送る器にならない）。はみ出しを隠すだけの器も clip（`.screens` が hidden だと、滑りこむ面のボタンへのフォーカスで横へ送られた）。（notes-unify の「画面」）
- **押さえてから動かす手つきの口には `KN.motion.holdable(el)` を付ける。** iPhone は、触れる前から「止めるかもしれない」
  見張り（`passive: false` の touchmove）の居る所の指しか待たない（WebKit 184250）。持ち上げてから足した見張りは聞かれず、
  後ろが送られて手つきが切れる。日をめくる面・紙の中身には、はじめから居る。
- **送る器を一時に隠すのに `display: none` を使わない。** WebKit は送りを捨て、戻すと頭から（電話を横にした案内
  `base.css` の「portrait only」で起きた。`visibility: hidden` で隠す）。回した拍に文書が 0 へ戻るのも上のきわの
  一押しと読まない（app.js `watchTopTap` の `turned`）。（2026年10月26日）
- **入ってくる inline-block の `@keyframes` に `filter` を入れない。** WebKit 26.6（Linux）のコンポジタが null を
  読んで落ちる（題の字 `.roll-in`。去る `::before` のぼかしは落ちない）。（2026年11月3日）
- **組んだ同じ拍に位置を読まない**（`offsetHeight`・`getBoundingClientRect`・動きの付け直しの `void offsetWidth`）。席まるごとを
  描く前に並べ直し、あとの書きこみでもう一度。読むなら ResizeObserver の最初の知らせ（同じコマの描く前。`head.js` の `laidOut`）。
  rAF は rAF の中から来た移りでは次のコマへ回り、一コマ跳んで見える（総点検 速2・`tests/cal-press-glide.js`）。
- **`node()` で作った物へ、画面に入れる前に `.animate()` しない。** 部品はまだ `<template>` の書類のもので、動きはそちらの
  止まった時計に付き、入れたあとも始めの姿で固まる。入れてから（`queueMicrotask` なら同じコマのうち。`product-sheet.js` の `bars`）。
- **欄の見張りを `blur` で外さない・`focusin` だけで付け直さない。** アプリを一瞬離れて戻ると（スクショ・通知）、iPhone（WebKit）は欄に
  `blur` → `focus` だけを出し、`focusin`・`focusout` は出さない。カーソルは欄に居たまま、見張りだけ消える（`ui.js` の `kept`）。
