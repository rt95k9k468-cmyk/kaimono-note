# コードの精読（2026年12月）

利用者の「コードを改善して。全てのコードを確認して」を受けて、全行を順に読む。数セッションに分かれる。
続きは、下で最初の `[ ]` から。読んだら `[x]`、直したものは一言（詳しくは commit の本文）。
見るもの：本物の誤り（不具合・TDZ・UTC/ローカル・エスケープ漏れ・後片づけ漏れ・競り合い）と、
要らないコード。好みの書き換えはしない。保存の層（backup・live-idb・復元）は直さず、ここに書いて報告。
配らない見本（`tools/*-proto*.html`・`shots/`）と試験の台本は読まない（触った台本だけ）。

## js（index.html の読み込み順）

- [x] `js/frame-guard.js` (12)
- [x] `js/errlog.js` (223) — 意味の無い三項を畳んだ
- [x] `js/util.js` (920) — 迷子の JSDoc を関数の前へ
- [x] `js/icons.js` (103)
- [x] `js/icons-phosphor.js` (280) — 呼ばれない絵6つ（shop・store・drop・chart・target・calendar-off）を外した
- [x] `js/motion.js` (748)
- [x] `js/plan.js` (470) — buildDay の JSDoc（古い枠 7:00–22:00）を一つに
- [x] `js/tl-layout.js` (183)
- [x] `js/day-road.js` (2423) — 早起きの日、過ぎた日・先の日の道の頭に「歩いたぶん」が出ていた（null と負の d0 の比較）
- [x] `js/activity.js` (283)
- [x] `js/unfold.js` (330)
- [x] `js/when-parse.js` (535)
- [x] `js/yomi.js` (101)
- [x] `js/split-items.js` (109)
- [x] `js/capture.js` (241) — やることへ送ると「隔週」が落ちて毎週になっていた（repeatWeeks。Siri の受け箱も）
- [x] `js/season.js` (231)
- [x] `js/holiday.js` (114)
- [x] `js/season-art.js` (382)
- [x] `js/season-book.js` (237)
- [x] `js/icons-v2-keys.js` (202)
- [x] `js/product-icons.js` (1124) — 常に空の ICONS と呼ばれない find() を外した
- [x] `js/shun.js` (92)
- [x] `js/icons-todo.js` (608)
- [x] `js/icons-food.js` (2383) — 表の突き合わせだけ（OF→TYPES 欠けなし）
- [x] `js/icons-goods.js` (1884) — 絵の無い言葉4つ（食材・日用品・健康診断・支払い）を型の表どおりに。traps.js が見張る
- [x] `js/empty-art.js` (41)
- [x] `js/diary-crypto.js` (113)
- [x] `js/idb.js` (146)
- [x] `js/drinks.js` (437) — 数を書かない「ストロングゼロ」「糖質ゼロビール」が飲んでいない日になっていた
- [x] `js/store.js` (5535) — 前に書いた題の札が日を UTC で数えていた（todoTitles）。使われない「あの日」（archiveThen・archiveYears）を外した。直さない二つは下へ
- [x] `js/live-idb.js` (269) — 直さない二つは下へ（開いた記録の取りこぼし・隠れたあとの次の一拍）
- [x] `js/diary-idb.js` (662)
- [x] `js/todo-past.js` (475) — 直さない一つは下へ（settleWrites が読み直しの最中に止まる）
- [x] `js/note-format.js` (708) — 何も選ばずに B を二度押すと「********」が残っていた（空の「****」を外す・B を光らせる）
- [x] `js/note-live.js` (894)
- [x] `js/diary-posts.js` (162)
- [x] `js/day-page.js` (180)
- [x] `js/notes-idb.js` (1122)
- [x] `js/entries-note.js` (80)
- [x] `js/note-img.js` (478)
- [x] `js/note-file.js` (398)
- [x] `js/ui.js` (3063) — 価格の行を払いきらずに戻すと、次の一押しが食べられて紙が開かなかった（swipeActions。指は払ったあと click を出さない）
- [x] `js/reorder.js` (314) — 二本の指で別の行を押さえると、後の指が持ち上げを奪い、先の行と影が残った
- [x] `js/note-drag.js` (551) — 本棚の冊も reorder と同じ二本指の取り合い（後の指が奪い、先の冊が浮いたまま・並びが変わった）
- [x] `js/keypad.js` (418)
- [x] `js/backup.js` (922) — 保存の層なので直さず（下の「見つけたもの」）
- [x] `js/dropbox.js` (875) — 受け箱の一行を当てたあと消せないと、開き直したときにもう一度足した
- [x] `js/notes-sync.js` (819) — 止まる回と longpoll が重なると、合わせ直しても longpoll が戻らなかった（印の下ろし忘れ）。無題のファイル名が UTC の日付だった。合わせる道の一つは下へ
- [x] `js/audit.js` (102)
- [x] `js/insights.js` (350)
- [x] `js/pull-refresh.js` (309)
- [x] `js/cal-peek.js` (235)
- [x] `js/edge-back.js` (281)
- [x] `js/day-swipe.js` (730)
- [x] `js/cal-swipe.js` (308)
- [x] `js/cal-grid.js` (122)
- [x] `js/head.js` (701)
- [x] `js/sky.js` (178)
- [x] `js/moment.js` (105)
- [x] `js/upcoming.js` (136)
- [x] `js/search-all.js` (426)
- [x] `js/notify.js` (163)
- [x] `js/ics.js` (289)
- [x] `js/food-data.js` (444)
- [x] `js/diet.js` (1661)
- [x] `js/sleep-stages.js` (238)
- [x] `js/health-sync.js` (840)
- [x] `js/relay-code.js` (6) — relay/worker.js から作る写し（worker.js の番で読む）
- [x] `js/health-relay.js` (696)
- [x] `js/bell.js` (471)
- [x] `js/replica.js` (317)
- [x] `js/desk-inbox.js` (643)
- [x] `js/sync.js` (1047)
- [x] `js/due-sheet.js` (201)
- [x] `js/product-sheet.js` (1040)
- [x] `js/weather.js` (141)
- [x] `js/day-photo.js` (100)
- [x] `js/screen-archive.js` (2391)
- [x] `js/screen-todo.js` (7270) — 写す二つが欄を落とす・先の日でくり返しを時刻へ運ぶとやる日が飛ぶ・第◯◯曜が古いまま・一覧の面の送り先ほか
- [x] `js/screen-diet.js` (4869) — 一行二種類のお酒を直すと増える・全角の体脂肪/目標/ワークアウト・AI の「夜食」が夕食・見本の日が固まる
- [x] `js/screen-list.js` (1295) — 店で絞ったまま日を払うと札が前の日に残り、戻ると札は店のまま一覧は全部（dayMoved が紙だけ組む）。改行キーで分けたあとの「ひとつにする」が★と手で選んだ棚を落とした
- [x] `js/screen-prices.js` (464) — 検索で絞ったまま並べ替えると隠れた商品の席が崩れる→元いた席へ書き戻す
- [x] `js/screen-notes.js` (3155) — 最近削除した項目の日付がいつも空（whenOf に時刻の字）。三面でない広さで★の札から来た一覧は、木の「すべてのノート」で外れなかった。問いのカードの日記の道（もう引かない）を外した
- [x] `js/yearbook.js` (168)
- [x] `js/screen-settings.js` (938) — 二面で読み直して右の一枚へ戻ると、左の入口に印が無かった（goTo が mark を呼ばない）。二面の根っこの「もどる」は下へ
- [x] `js/settings-look.js` (540) — エラーの記録で、まだ写していないものまで「コピーした」に二度出ていた（list と unseen は別の物）
- [x] `js/settings-todo.js` (424)
- [x] `js/settings-list.js` (334)
- [x] `js/settings-daily.js` (351)
- [x] `js/note-notion.js` (317)
- [x] `js/note-organize.js` (721)
- [x] `js/note-import.js` (717)
- [x] `js/google-import.js` (585) — 回が3000を超えると古いほうから3000で止まり、8年より前からの毎日に先の例外・終わりがあると先の回が出なかった（古い過去から省く向きに）
- [x] `js/settings-notes.js` (775)
- [x] `js/settings-diet.js` (294)
- [x] `js/settings-relay.js` (250) — 「確かめる」のあいだに待っていた便を取り込むと紙が組み直され、結果が外れた札に描かれて「確かめています…」のままだった
- [x] `js/settings-sync.js` (176)
- [x] `js/settings-backup.js` (1392)
- [x] `js/lock.js` (440)
- [x] `js/tab-lens.js` (187)
- [x] `js/app.js` (2046) — ＋の行き先の札を開いたまま外を押さずに席を移ると（キーボード・通知）、`.dock.is-menu` が残って帯の上の一帯が次の一押しを食べた
- [x] `js/keys.js` (274)
- [x] `js/desk-split.js` (144)

## css・配る殻・外の口

- [x] `css/base.css` (1838)：左の列の さがす・小さな暦の頭が無い札 `--fs-base` を読み、暦の頭は明朝・太字にならなかった（`--fs-md` に）
- [x] `css/components.css` (2093)：紙・小窓の札の列が送る器のまま（曜日が横へ送れた）・カード紙の貼った帯の地が紙と違う・暗い面の頭の点が #fff
- [x] `css/screens.css` (7579)：暦の「+n」が、もう無い切り替えボタンの規則（灰の丸い地）を拾っていた・塗りの上の字が #fff / --c-bg（ノートの済んだ四角・運ぶ写しの絵・週の今日の丸・日の小窓）・値段の行の押した縮みが transition されない・使われない `.cal-mark` `.arc-row` `.hl-sec` ほか
- [x] `index.html` (180)：誤りなし（読み込む .js 103本と sw.js・build-standalone.js の登録・CSP と使う口が合う）
- [x] `sw.js` (439)：誤りなし
- [x] `manifest.webmanifest` (69)：ショートカットの名前が構4c の前のまま（「daily」が archive を開いた）→ 帯と同じに
- [x] `build-standalone.js` (293)：二つ置きの版の sw が 404・5xx・ほかの頁も入口として控えた・埋めこみの manifest と head が古い（かいもの・#f4f6f3）→ 配る版から写す
- [x] `relay/worker.js` (539)：名乗った棚 `slots` が控え（`box:slots`）と同じ鍵——便は控えに上書きされて消え、GET は控えを便として渡した → 断る
- [x] `relay/embed.js` (32)：誤りなし
- [x] `sync/room.mjs` (412)：誤りなし
- [x] `sync/worker.mjs` (49)：誤りなし
- [x] `tools/calendar.html` (124)：誤りなし（使われない `.btn-soft`・`.bad`・`--soft` を外した）
- [x] `tools/diary-import.html` (664)：包む途中で書式を替えると差し替わった days を読み、日付と本文がずれた控えになった・読み直しても前の切り分けを包めた・正規表現の誤りの一言が残った
- [x] `tools/season-art.js` (121)：誤りなし（頭の「72枚で2MB」を定数の3MBに）
- [x] `tools/css-unused.js` (135)：誤りなし
- [x] `tools/slim.js` (385)：誤りなし
- [x] `tools/shots.js` (243)：誤りなし（使われない束ね `name` を外した）
- [x] `.claude/ship.js` (91)：誤りなし
- [x] `.claude/hooks/push-gate.js` (27)：誤りなし

## 見つけたもの（直さず報告）

- **store.js `num(null)` が 0**（`Number(null)`）。読みこみ（reconcileDiet）と取りこみの両方を通る。
  - `cleanHealth` の `kcal`：消費の無い運動が「・ 0kcal」と出る（screen-diet の運動の行・diet.js の AI へ渡す字）。
    直すなら `h.kcal == null || h.kcal === "" ? null : …`。もう 0 になった記録は見分けられない（移さない）。
  - `cleanMealAI` の `cost`：`usd` が null の推計は読みなおすと 0 になり、トークン数の代わりに「約$0.0000」と出る。窓口は外したので新しくは増えない。
- **store.js `setDayLog` は同じ日付の行を全部外す**（`filter((d) => d.date !== day)`）。二つ目に本文があれば、一つ目を書き直した拍に消える。
  今の足す道（setDayLog・ensureDayLog・取りこみ・受け箱・写し・同期の `date:` 鍵）はどれも先に探すので二つ目は生まれない。前の版・手で作った控え由来だけ。
  直すなら `filter((d) => d !== cur)` で一つ目だけ差し替える。
- **live-idb.js `note()` が、開いた記録を読み終える前に来ると取りこぼす**（記録の中身ではなく、困ったときの記録だけ）。
  - starting のあいだ：e を足しても boot の `journal = got.journal` が記憶から消し、IDB の `[e]` もあとの open の put（古い分＋open）が上書きする。
  - start より前（idle）：`[e]` の put が boot の読みより先に走り、それまでの40件が消える。
  - 来うるのは store の vanished・other・shrink・yield（backup の doubt は ready のあと）。どれも立ち上がりの数十ms では稀。
  - 直すなら：phase が on になるまで IDB へ書かず、boot で `journal = got.journal.concat(journal).slice(-JOURNAL_MAX)`。
- **live-idb.js：隠れたあと、書きかけの次の一拍が急がない**。隠れる瞬間に前の書き込みが走っていると `pump(true)` は素通りし、
  終わったあとの `pump()` は GAP_MS（約1秒）待つ——iPhone は隠れた窓の setTimeout を止めうるので、最後の一拍が写しへ届くのは戻ってから。
  元（localStorage）には入っているので、元と写しが同時に消えたときだけ効く。直すなら then の `pump(document.visibilityState === "hidden")`。
- **todo-past.js `settleWrites()` が、棚の読み直し（resync）の最中に呼ばれると頁ごと止まる**。
  `do { await idle(); } while (busy || batch || resyncing)`：resyncing だけが真なら idle() はすぐ果たされ、
  約束の中だけで回り続けて IDB の返事（次の拍）を受けられない＝resyncing が偽に戻らない。
  来うるのは、棚への書き足しが落ちた（known=null）直後の読み直しの数ms に「準備する」か外したあとの復元（deliver）が重なったとき。稀。
  直すなら resync の約束を持って待つ（`await resyncP`）か、resyncing のあいだは `setTimeout` で一拍おく。
- **backup.js `restore` は、ノートを「復元前」の控えを取ったあとに読む**（記録の中身は先に読む）。「復元前」を足す prune が
  戻す先を落とすと、`mergeNotes` は見つけられず `"none"`——ノートは黙って合わせず、画面は「戻しました」だけ。
  落ちるのは、前に足したあと段を越えた控え（2日を過ぎて同じ日に新しいものがある一時間おき・14日を過ぎた一番古い）。
  中身が変わらず控えを取っていない日は、一覧にそのまま出ている。直すなら take の前に `readNotes` して、字を渡して合わせる。
- **backup.js：人が押して変える前の控えのうち PINNED に無いもの**（取り込む前・取り消す前・束ねる前・リンク先を中へ移す前・
  note-organize の guard・ノートを合わせる前）は、同じ一時間に次の控え（離れる前）が取れると一時間に一つの間引きで消える。
  `force` は「同じ中身でも取る」だけ。受け箱・部屋の取りこみ前は数が多いので外すとして、ほかを PINNED に足すかは利用者が決める。
- **backup.js：理屈の上だけの止まり**。PINNED でない `now: true`（notes-sync「ノートを合わせる前」）が、開いた直後に
  live-idb の boot が `keepIfFuller` の控えを頼むより先に chain に入ると、takeNow は checking（＝liveIdb.ready）を待ち、
  boot はその後ろの控えを待つ——控えも写しも止まる。ノートの初回の同期は通信のあとなので、まず来ない。
- **backup.js の使われていない外への口**：`clear`（控えを全部捨てる。呼び元なし）・`maybeDaily`・`exportDue`・`moved`・`SNAP_KEY`・
  `KEEP`（「設定画面が見ている」はもう違う）・`EVERY_MS`・`BUDGET_IDB_MAX`・`maybeEvery`（`offDeviceAt` は設定の控えの一行が使う）。外すなら戻せない `clear` から。
- **notes-sync.js：同じ id の .md が二つあると、全部を見直すたびに元が二つの間を行き来し、古いほうの字で手元を戻す**。
  覚えたファイルは rev が同じなら取らないので、「同じ id は一つめだけ」に入らず、写しのほうが R になる。手元が元のままなら
  `b.x === lx` で写しの字を取り（前の版も残さない）、元を写しへ移す。次に全部を見直す回（開くたび）は逆へ。
  できるのは Dropbox の「競合コピー」・手で複製・元の無い二台がほぼ同時に足したとき（二つめが `<題> <id全部>.md`）。
  直すなら、元のファイル（`b.fid`）が無くなっていないあいだは、ほかの fid の同じ id を取らない（元も移さない）。
- **screen-settings.js：二面（1024px〜）で、左の根っこの「もどる」は右の一枚をめくる**（`back()` は上の一枚から）。左端から引くと、
  右が一枚なら画面ごと戻る（docs/settings.md の意7c）——押すのと引くのとで違う。直すなら根っこの「もどる」は二面で `backScreen`。
  ただ右に押しのけた紙（書きかけ）が居るときは、その閉じかた（`tryClose`）を先に通す。どちらにするかは利用者が決める。
- **screen-diet.js：`openAiSheet`（約190行）と `openMealSheet`（約240行）は画面のどこからも開かない**（外への口だけ。
  `openMealSheet` は tests/when-fields.js が呼ぶ）。`openMealSheet` の区分の札は二度目から効かない（組み直しで `onPick: () => {}`）。
  外すかは利用者が決める（size-cap の「やらない」）。ほか、保存のあと自分で `render()` を呼ぶ二度組み（docs/traps.md）が十数か所。
