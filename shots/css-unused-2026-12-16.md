# 使われていない CSS の候補表

`tools/css-unused.js` が作る（docs/roadmap-2.0.md の V3）。2026-12-16、全試験の `open()` 266回ぶんの当たりを足した。
**当たらない＝要らない、ではない**（試験が通らない状態・iOS だけの `@supports`・動きを減らす設定・
ぼかしの効かない受け皿など）。消すのは V25 で、一つずつ試験つき。手で書き足さない——作り直すと消える。

| ファイル | 規則 | 当たらない |
|---|---|---|
| base.css | 352 | 59 |
| components.css | 432 | 73 |
| screens.css | 2645 | 316 |

## base.css（59）

| 行 | 規則 | 中 |
|---|---|---|
| 523 | `:root:not([data-theme="light"])[data-attire="modern"]` | @media (prefers-color-scheme: dark) |
| 538 | `:root[data-theme="dark"][data-attire="modern"]` |  |
| 912 | `.moment-grain` |  |
| 913 | `.moment.is-snow .moment-grain` |  |
| 914 | `.moment.is-petal .moment-grain` |  |
| 915 | `.moment.is-leaf .moment-grain` |  |
| 916 | `.moment.is-maple .moment-grain` |  |
| 917 | `.moment.is-maple .moment-grain:nth-child(3n)` |  |
| 924 | `:root:not([data-theme="light"]) .moment-light` | @media (prefers-color-scheme: dark) |
| 926 | `:root[data-theme="dark"] .moment-light` |  |
| 1010 | `.screen.is-under` |  |
| 1015 | `.screen.is-over` |  |
| 1040 | `.screen::-webkit-scrollbar` |  |
| 1041 | `.screen::-webkit-scrollbar-thumb` |  |
| 1414 | `.tab-ico-face.is-poke[data-sig="cart"]` |  |
| 1680 | `:root[data-screen="notes"]:not(.rail-fold) .add-fab.is-open` | @media (min-width: 840px) |
| 1682 | `:root[data-screen="notes"]:not(.rail-fold) .add-fab.is-open svg` | @media (min-width: 840px) |
| 1689 | `.has-fab .fab-menu` | @media (min-width: 840px) |
| 1732 | `.has-fab .fab-menu` | @media (min-width: 840px) and (orientation: landscape) and (max-height: 520px) and (pointer: coarse) |
| 1788 | `:root[data-accent="blue"]` |  |
| 1789 | `:root[data-accent="green"]` |  |
| 1790 | `:root[data-accent="violet"]` |  |
| 1791 | `:root[data-accent="rose"]` |  |
| 1792 | `:root[data-accent="mustard"]` |  |
| 1793 | `:root[data-accent="sky"]` |  |
| 1794 | `:root[data-accent="apricot"]` |  |
| 1796 | `:root[data-accent="season"][data-sekki="0"]` |  |
| 1797 | `:root[data-accent="season"][data-sekki="1"]` |  |
| 1798 | `:root[data-accent="season"][data-sekki="2"]` |  |
| 1799 | `:root[data-accent="season"][data-sekki="3"]` |  |
| 1800 | `:root[data-accent="season"][data-sekki="4"]` |  |
| 1801 | `:root[data-accent="season"][data-sekki="5"]` |  |
| 1802 | `:root[data-accent="season"][data-sekki="6"]` |  |
| 1803 | `:root[data-accent="season"][data-sekki="7"]` |  |
| 1804 | `:root[data-accent="season"][data-sekki="8"]` |  |
| 1805 | `:root[data-accent="season"][data-sekki="9"]` |  |
| 1806 | `:root[data-accent="season"][data-sekki="10"]` |  |
| 1807 | `:root[data-accent="season"][data-sekki="11"]` |  |
| 1808 | `:root[data-accent="season"][data-sekki="12"]` |  |
| 1809 | `:root[data-accent="season"][data-sekki="13"]` |  |
| 1810 | `:root[data-accent="season"][data-sekki="14"]` |  |
| 1811 | `:root[data-accent="season"][data-sekki="15"]` |  |
| 1812 | `:root[data-accent="season"][data-sekki="16"]` |  |
| 1813 | `:root[data-accent="season"][data-sekki="17"]` |  |
| 1814 | `:root[data-accent="season"][data-sekki="18"]` |  |
| 1815 | `:root[data-accent="season"][data-sekki="19"]` |  |
| 1816 | `:root[data-accent="season"][data-sekki="20"]` |  |
| 1817 | `:root[data-accent="season"][data-sekki="21"]` |  |
| 1818 | `:root[data-accent="season"][data-sekki="22"]` |  |
| 1819 | `:root[data-accent="season"][data-sekki="23"]` |  |
| 1820 | `:root[data-accent]` |  |
| 1822 | `:root[data-accent="blue"]` |  |
| 1824 | `:root:not([data-theme="light"])[data-accent]` | @media (prefers-color-scheme: dark) |
| 1825 | `:root:not([data-theme="light"])[data-accent="blue"]` | @media (prefers-color-scheme: dark) |
| 1827 | `:root[data-theme="dark"][data-accent]` |  |
| 1828 | `:root[data-theme="dark"][data-accent="blue"]` |  |
| 1834 | `:root[data-attire="modern"]` | @media (prefers-contrast: more) |
| 1836 | `:root[data-theme="dark"][data-attire="modern"]` | @media (prefers-contrast: more) |
| 1840 | `:root:not([data-theme="light"])[data-attire="modern"]` | @media (prefers-contrast: more) and (prefers-color-scheme: dark) |

## components.css（73）

| 行 | 規則 | 中 |
|---|---|---|
| 73 | `.btn:disabled:not(.btn-primary)` |  |
| 98 | `[data-icons="phosphor"] .ui-ico[data-ico-mode="stroke"].is-sub` |  |
| 123 | `.is-there .swipe-yes .ui-ico .ico-line` |  |
| 124 | `.is-there .swipe-yes .ui-ico .ico-solid` |  |
| 170 | `.btn-ghost:hover` | @media (hover: hover) |
| 225 | `.icon-btn.is-danger:hover` | @media (hover: hover) |
| 260 | `.memo` |  |
| 271 | `.memo .icon-btn` |  |
| 322 | `.icon-pick-sub:empty` |  |
| 343 | `.icon-report-toggle.is-on` |  |
| 369 | `.icon-cell:active` |  |
| 370 | `.icon-cell.is-on` |  |
| 434 | `.input[type="date"], .input[type="time"]` |  |
| 447 | `.input[type="date"]` |  |
| 450 | `.input[type="time"]` |  |
| 455 | `.input[type="date"]::-webkit-date-and-time-value, .input[type="time"]::-webkit-date-and-t…` |  |
| 461 | `.input[type="date"]::-webkit-datetime-edit, .input[type="time"]::-webkit-datetime-edit` |  |
| 465 | `.input[type="date"]::-webkit-calendar-picker-indicator, .input[type="time"]::-webkit-cale…` |  |
| 474 | `.input[type="date"], .input[type="time"]` |  |
| 492 | `.chip-row::-webkit-scrollbar` |  |
| 612 | `.section-title.is-block-head` |  |
| 618 | `.section-title.is-block-head svg` |  |
| 693 | `.empty.is-quiet .empty-text` |  |
| 873 | `.sheet-bloom` | @media (prefers-reduced-motion: reduce) |
| 1047 | `.hero-fact.is-fav` |  |
| 1124 | `.d-row:disabled` |  |
| 1244 | `.price-add .chip-wrap::-webkit-scrollbar` |  |
| 1261 | `.act-row.is-danger .act-ico, .act-row.is-danger .act-label` |  |
| 1266 | `.due-list` |  |
| 1267 | `.due-row` |  |
| 1268 | `.due-row + .due-row` |  |
| 1269 | `.due-head` |  |
| 1270 | `.due-time` |  |
| 1271 | `.due-title` |  |
| 1272 | `.due-acts` |  |
| 1273 | `.due-acts > .btn:only-child` |  |
| 1274 | `.due-acts > .btn` |  |
| 1275 | `.due-later` |  |
| 1276 | `.due-later[hidden]` |  |
| 1277 | `.due-later > .btn` |  |
| 1278 | `.due-note` |  |
| 1279 | `.due-open` |  |
| 1290 | `.review-row .carry-head` |  |
| 1291 | `.review-row .carry-was` |  |
| 1310 | `.set-more > summary::-webkit-details-marker` |  |
| 1311 | `.set-more > summary:active` |  |
| 1318 | `.set-more > p, .set-more > ol, .set-more > pre` |  |
| 1561 | `.toast-root.is-top` | @media (max-width: 639.98px) |
| 1753 | `.keypad.no-tax .key-tax` |  |
| 1754 | `.keypad.no-tax .keypad-actions` |  |
| 1767 | `.key-ok.is-equals` |  |
| 1784 | `.is-m-press` |  |
| 1817 | `.is-m-add` |  |
| 1827 | `.is-m-delete` |  |
| 1882 | `.dest-chip:active` |  |
| 1917 | `#yearbook-print li .yb-text` | @media print |
| 1923 | `#notes-print` |  |
| 1925 | `html.is-printing-notes, html.is-printing-notes body` | @media print |
| 1930 | `html.is-printing-notes body > *:not(#notes-print)` | @media print |
| 1931 | `html.is-printing-notes #notes-print` | @media print |
| 1944 | `#notes-print .np-note + .np-note` | @media print |
| 1945 | `#notes-print h2` | @media print |
| 1946 | `#notes-print .np-meta` | @media print |
| 1947 | `#notes-print .np-body > *` | @media print |
| 1948 | `#notes-print .nv-img` | @media print |
| 1949 | `#notes-print .nv-img img` | @media print |
| 1950 | `#notes-print .nv-img.is-gone` | @media print |
| 1951 | `#notes-print .nv-m` | @media print |
| 2001 | `.lock-veil` | @media print |
| 2012 | `.lock-away svg` |  |
| 2067 | `.unf-prompt` |  |
| 2078 | `.unf-none` |  |
| 2093 | `.todo-cands::-webkit-scrollbar` |  |

## screens.css（316）

| 行 | 規則 | 中 |
|---|---|---|
| 76 | `.ac` |  |
| 98 | `.ac-chips::-webkit-scrollbar` |  |
| 218 | `.item-emoji:empty` |  |
| 243 | `.item-wrap.is-swiping .item` |  |
| 404 | `.cal-arrow` |  |
| 412 | `.cal-arrow svg` |  |
| 415 | `.cal-arrow.js-prev svg` |  |
| 416 | `.cal-arrow:active` |  |
| 418 | `.cal-arrow:hover` | @media (hover: hover) |
| 480 | `.cal-wk-page.is-void` |  |
| 496 | `.cal.is-peek.is-week .cal-pad.is-off-week` |  |
| 509 | `.cal.is-rows .cal-grid > :nth-child(n + 36 of .cal-day, .cal-pad)` |  |
| 725 | `.todo-today-empty` |  |
| 734 | `.todo-group.is-drop-target` |  |
| 799 | `.item.todo:not(.is-tile).is-checked .todo-lead` |  |
| 804 | `.item.todo:not(.is-tile).is-checked .todo-mark .p-icon` |  |
| 807 | `.item.todo:not(.is-tile).is-checked .todo-tag` |  |
| 808 | `.item.todo:not(.is-tile).is-checked .item-meta` |  |
| 847 | `.item.todo:not(.is-tile) .item-memo` |  |
| 862 | `.todo-at` |  |
| 903 | `.wear-tile:active` |  |
| 913 | `.wear-set` |  |
| 915 | `.wear-g:empty` |  |
| 922 | `.todo-tag` |  |
| 975 | `.is-armed .swipe-yes > *, .is-armed .swipe-arch > *` |  |
| 978 | `.is-swiping.is-left .swipe-arch` |  |
| 987 | `.is-swiping.is-left .item, .is-swiping.is-left .product` |  |
| 1098 | `.check[aria-checked="true"] .check-repeat` |  |
| 1123 | `.fav:active` |  |
| 1124 | `.fav.is-on` |  |
| 1125 | `.fav.is-on svg` |  |
| 1129 | `.insights` |  |
| 1137 | `.insights-head` |  |
| 1146 | `.insights-head svg` |  |
| 1148 | `.insights-list` |  |
| 1150 | `.insight` |  |
| 1154 | `.insight-ico` |  |
| 1155 | `.insight-ico.is-warn` |  |
| 1156 | `.insight-ico.is-good` |  |
| 1157 | `.insight-ico.is-note` |  |
| 1158 | `.insight-ico.is-mute` |  |
| 1159 | `.insight-main` |  |
| 1160 | `.insight-title` |  |
| 1161 | `.insight-body` |  |
| 1290 | `.done-head[aria-expanded="true"] svg` |  |
| 1291 | `.done-head:active` |  |
| 1348 | `.archive` |  |
| 1350 | `.archive-head` |  |
| 1352 | `.archive-head svg` |  |
| 1353 | `.archive.is-open .archive-head svg` |  |
| 1354 | `.archive-body` |  |
| 1358 | `.archive .product` |  |
| 1359 | `.archive .product-name` |  |
| 1360 | `.archive .product-emoji` |  |
| 1361 | `.archive .item-price-amount` |  |
| 1362 | `.archive .product-list` |  |
| 1435 | `.price-unit` |  |
| 1451 | `.cmp .cmp-good` |  |
| 1608 | `.set-layer.is-sheetish .set-choose` |  |
| 1767 | `.set-card.is-alert` |  |
| 1768 | `.set-card.is-alert .set-title` |  |
| 1769 | `.set-card.is-alert .set-note` |  |
| 1913 | `.set-choose` |  |
| 1918 | `.set-choose .set-row` |  |
| 1919 | `.set-choose .set-row + .set-row::before` |  |
| 1920 | `.set-check` |  |
| 1921 | `.set-check svg` |  |
| 1965 | `.set-time:active` |  |
| 2008 | `.theme-pick:active .theme-shot` |  |
| 2053 | `.theme-pick:active .attire-shot` |  |
| 2078 | `.set-range::-moz-range-track` |  |
| 2087 | `.set-range::-moz-range-thumb` |  |
| 2094 | `.set-range:focus-visible` |  |
| 2095 | `.set-range:focus-visible::-webkit-slider-thumb` |  |
| 2133 | `#screen-settings .section-title` |  |
| 2154 | `.set-glyph.is-plain` |  |
| 2210 | `.swatches` |  |
| 2211 | `.swatch` |  |
| 2218 | `.swatch:hover` | @media (hover: hover) |
| 2220 | `.swatch[aria-pressed="true"]` |  |
| 2338 | `.diet-note.is-warn` |  |
| 2372 | `.diet-ma14` |  |
| 2414 | `.section-note` |  |
| 2419 | `button.section-note` |  |
| 2420 | `button.section-note::after` |  |
| 2424 | `button.section-note:active` |  |
| 2474 | `.diet-mood` |  |
| 2664 | `.diet-suggest` |  |
| 2703 | `.diet-suggest-box` |  |
| 2762 | `.diet-steps a, .diet-note a` |  |
| 2802 | `.diet-daynav .js-today` |  |
| 2820 | `.bd-at` |  |
| 2844 | `.diet-got` |  |
| 2849 | `.diet-got-head` |  |
| 2850 | `.diet-got pre` |  |
| 2860 | `.diet-why[open] summary` |  |
| 2905 | `.ima-page:active` |  |
| 2942 | `.nv-img.arc-photo` |  |
| 2943 | `.nv-img.arc-photo img` |  |
| 2944 | `.nv-img.arc-photo.is-s` |  |
| 2960 | `.arc-log-empty` |  |
| 2978 | `.arc-log-wx` |  |
| 3080 | `:is(.arc-spine, .ima-y)[data-c="1"]` |  |
| 3212 | `.arc-post.can-more:not(.is-folded) .arc-post-more span` |  |
| 3213 | `.arc-post.can-more:not(.is-folded) .arc-post-more svg` |  |
| 3331 | `.add-fab.is-open:active` |  |
| 3344 | `.item.is-glow` |  |
| 3350 | `.item.is-finishing` |  |
| 3357 | `.item.is-sliding` |  |
| 3368 | `.item.is-dropping` |  |
| 3389 | `.item.is-glow, .item.is-finishing, .item.is-sliding, .item.is-dropping, .is-arriving` | @media (prefers-reduced-motion: reduce) |
| 3408 | `.trip.todo-today.is-tl` |  |
| 3415 | `.trip.todo-today.is-tl .todo-head` |  |
| 3426 | `.tl-sum.is-back` |  |
| 3442 | `.refit-ok` |  |
| 3464 | `.fill-row.reorder-lift` |  |
| 3570 | `.tl-node .todo-mark svg` |  |
| 3923 | `.tl-list > li.tl-row.is-short > .tl-time` |  |
| 3926 | `.tl-list > li.tl-row.is-short > .tl-time:has(.tl-about)` |  |
| 3927 | `.tl-list > li.tl-row.is-short > .item.tl-item` |  |
| 3930 | `.tl-list > li.tl-row.is-short .tl-body` |  |
| 3931 | `.tl-list > li.tl-row.is-short .tl-open` |  |
| 3932 | `.tl-list > li.tl-row.is-short .tl-facts` |  |
| 3933 | `.tl-list > li.tl-row.is-short .tl-item .item-name` |  |
| 3944 | `.tl-list > li.tl-row:has(> .tl-sub-wrap.is-open)` |  |
| 3948 | `.tl-list > li.tl-row:has(> .tl-sub-wrap.is-open) > .item.tl-item` |  |
| 3950 | `.tl-list.is-push-open > li` |  |
| 3951 | `.tl-list.is-push-shut > li` |  |
| 3953 | `.tl-list > li.tl-row > .tl-sub-wrap::before` |  |
| 4101 | `.tl-more-row:active` |  |
| 4222 | `.wk-next:active` |  |
| 4286 | `.mo-date:active` |  |
| 4290 | `.mo-date:is([data-wd="0"], .is-holiday) :is(.mo-dn, .mo-wd)` |  |
| 4349 | `.cal-day.is-drop` |  |
| 4431 | `.tl-node.is-unpop` |  |
| 4432 | `.tl-item.is-unstriking .item-name, .item.is-unstriking .item-name` |  |
| 4650 | `.notes-sec.is-sub` |  |
| 4651 | `.notes-sec.is-sub .section-title` |  |
| 4678 | `.nt-cv[data-pt="none"]` |  |
| 4688 | `:root[data-attire="modern"] .nt-cv::after` |  |
| 4744 | `.nt-row > svg:last-child` |  |
| 4746 | `.nt-ico` |  |
| 4799 | `.notes-tree` | @media print |
| 4820 | `.note-row.is-ask .note-t` |  |
| 4822 | `.notes-asks.is-new` |  |
| 4823 | `.note-open.notes-ask-new` |  |
| 4824 | `.notes-ask-new svg` |  |
| 4825 | `.notes-rest > summary` |  |
| 4826 | `.notes-rest > summary svg` |  |
| 4827 | `.notes-rest[open] > summary svg` |  |
| 4828 | `.notes-rest > summary::-webkit-details-marker` |  |
| 4829 | `.notes-rest:not([open]) > summary .section-title` |  |
| 4831 | `.note-row.is-card .note-side` |  |
| 4832 | `.note-row.is-card .note-side::after` |  |
| 4833 | `.note-row.is-card .note-side svg` |  |
| 4834 | `.note-row.is-card .note-side:active` |  |
| 4835 | `.note-row.is-no .note-t` |  |
| 4836 | `.ask-past` |  |
| 4838 | `.ask-foot` |  |
| 4839 | `.ask-foot .btn-primary` |  |
| 4840 | `.notes-asks-empty` |  |
| 4844 | `.kc-card.is-long .kc-text` |  |
| 4861 | `.kc-acts` |  |
| 4863 | `.ask-sheet-q` |  |
| 4864 | `.ask-sheet-q + .ask-ctx` |  |
| 4909 | `.note-nb-btn:active` |  |
| 4928 | `.note-pick` |  |
| 4930 | `.note-pick-books` |  |
| 4931 | `.note-pick-books .chip` |  |
| 4932 | `.note-pick-books .chip > span:last-child` |  |
| 4933 | `.note-pick-books .chip:last-child:nth-child(odd)` |  |
| 4934 | `.note-name-in` |  |
| 4967 | `.notes-off` |  |
| 4978 | `.notes-trash .note-row` |  |
| 5191 | `.note-ink.is-plain > .note-body-in` |  |
| 5259 | `.note-tools::-webkit-scrollbar` |  |
| 5313 | `.note-toc-a:hover` |  |
| 5377 | `.pop-cal-day:disabled` |  |
| 5378 | `.pop-cal-day:disabled:not(.is-today)` |  |
| 5379 | `.pop-cal-day.is-today:disabled` |  |
| 5384 | `.pop-cal-day[aria-pressed="true"]:active` |  |
| 5413 | `.note-wheel::-webkit-scrollbar` |  |
| 5426 | `.note-wheel-row:active` |  |
| 5448 | `.tw-input::-webkit-date-and-time-value` |  |
| 5466 | `.note-pop-sub` |  |
| 5469 | `button.note-when:active` |  |
| 5480 | `.note-read` |  |
| 5491 | `.diet-found-n` |  |
| 5533 | `.arc-memo-field.is-good > .textarea` |  |
| 5631 | `.tl-row.is-aim` |  |
| 5632 | `.tl-row.is-aim::before` |  |
| 5641 | `.tl-row.is-aim.is-aim-before::before` |  |
| 5750 | `.tl-trash.is-armed` |  |
| 5752 | `.tl-ghost` | @media (prefers-reduced-motion: reduce) |
| 5780 | `.tl-someday-sec.is-aim` |  |
| 5818 | `.trip-plan-btn:active` |  |
| 5819 | `.trip-plan-btn.is-on` |  |
| 5828 | `.low` |  |
| 5829 | `.low .trip-head svg` |  |
| 5830 | `.low-list` |  |
| 5831 | `.low-row` |  |
| 5835 | `.low-mark` |  |
| 5843 | `.low-mark .p-icon` |  |
| 5844 | `.low-main` |  |
| 5845 | `.low-name` |  |
| 5846 | `.low-meta` |  |
| 5851 | `.low-add` |  |
| 5863 | `.low-add svg` |  |
| 5865 | `:root:not([data-theme="light"]) .low-add` | @media (prefers-color-scheme: dark) |
| 5867 | `:root[data-theme="dark"] .low-add` |  |
| 5870 | `.tl-shop` |  |
| 6027 | `.sub-line.reorder-lift .sub-grip` |  |
| 6031 | `.sub-line.reorder-lift` |  |
| 6059 | `.arc-feed-row:active` |  |
| 6062 | `.arc-feed-row:hover .arc-feed-title` | @media (hover: hover) |
| 6849 | `#screen-todo .tl-any .tl-row.is-someday .check[aria-checked="true"]` |  |
| 6953 | `.sh-cmp-card:active` |  |
| 6971 | `.head:not(.is-month) ~ .panes #screen-list .sh-cmp` | @media (min-width: 840px) and (orientation: landscape) and (max-height: 520px) and (pointer: coarse) |
| 7031 | `.hl-hero-s.is-over` |  |
| 7043 | `.hl-stack i.is-snack` |  |
| 7043 | `.hl-stack i.is-other` |  |
| 7049 | `.hl-key .is-snack` |  |
| 7050 | `.hl-key .is-other` |  |
| 7060 | `.hl-goal:active` |  |
| 7094 | `.diet > .diet-look` | @media (min-width: 840px) › @container seat (min-width: 768px) |
| 7108 | `.arc-read` |  |
| 7109 | `.arc-read-p` |  |
| 7110 | `.arc-read-p > time` |  |
| 7111 | `.arc-read-p > span:only-child` |  |
| 7163 | `#screen-social .sc-pin.is-past` |  |
| 7176 | `#screen-social .sc-hero[data-kind="households"] .sc-hero-photo:not(.is-bare)` |  |
| 7177 | `#screen-social .sc-hero[data-kind="households"] .sc-hero-photo:not(.is-bare) .js-photo` |  |
| 7178 | `#screen-social .sc-hero[data-kind="households"] :not(.is-bare) .sc-face` |  |
| 7198 | `#screen-social .sc-dl` |  |
| 7199 | `#screen-social .sc-dl dd` |  |
| 7200 | `#screen-social .sc-dl dt` |  |
| 7228 | `#screen-social .sc-tile:active` |  |
| 7281 | `#screen-social .sc-people > .sc-start` |  |
| 7299 | `.sc-step-h` |  |
| 7300 | `.sc-step-h .sc-bar` |  |
| 7301 | `.sc-step-n` |  |
| 7302 | `.sc-ask` |  |
| 7303 | `.sc-step-form` |  |
| 7304 | `.sc-step-who` |  |
| 7305 | `.sc-step-fields` |  |
| 7306 | `.sc-photo-dot` |  |
| 7308 | `.sc-step-kids` |  |
| 7309 | `.sc-step-kid, .sc-step-face` |  |
| 7310 | `.sc-step-faces` |  |
| 7311 | `.sc-step-face` |  |
| 7312 | `.sc-step-form .js-more` |  |
| 7314 | `.sc-step-none` |  |
| 7315 | `.sc-place-box` |  |
| 7316 | `.sc-place-box img` |  |
| 7320 | `.sc-face img` |  |
| 7321 | `.sc-face[data-size="76"]` |  |
| 7332 | `#screen-social .sc-lens.is-off` |  |
| 7353 | `#screen-social .sc-rm-head` |  |
| 7354 | `#screen-social .sc-rm-opts` |  |
| 7355 | `#screen-social .sc-rm-opts:empty` |  |
| 7356 | `#screen-social .sc-rm` |  |
| 7357 | `#screen-social .sc-rm-in` |  |
| 7358 | `#screen-social .sc-rm-n` |  |
| 7360 | `#screen-social .sc-rm-n > span:not(.sc-face)` |  |
| 7361 | `#screen-social .sc-rm-n small` |  |
| 7362 | `#screen-social .sc-rm-n.is-c > span:not(.sc-face)` |  |
| 7363 | `#screen-social .sc-rm-n.is-c .sc-face` |  |
| 7364 | `#screen-social .sc-rm-n:active .sc-face` |  |
| 7365 | `#screen-social .js-sibs .sc-face` |  |
| 7366 | `#screen-social .sc-rm-b` |  |
| 7367 | `#screen-social .sc-rm-b > .sc-rm-n` |  |
| 7368 | `#screen-social .sc-rm-up` |  |
| 7369 | `#screen-social .sc-rm-up::before` |  |
| 7370 | `#screen-social .sc-rm-up[data-n="2"]::before` |  |
| 7371 | `#screen-social .sc-rm-up[data-n="2"]::after` |  |
| 7373 | `#screen-social .sc-rm-g0` |  |
| 7374 | `#screen-social .sc-rm-x` |  |
| 7375 | `#screen-social .sc-rm-x > .sc-rm-n` |  |
| 7376 | `#screen-social .sc-rm-x.is-sp::before` |  |
| 7377 | `#screen-social .sc-rm-x.has-kids::after` |  |
| 7378 | `#screen-social .sc-rm-set` |  |
| 7379 | `#screen-social .sc-rm-set > .sc-rm-n` |  |
| 7380 | `#screen-social .sc-rm-g0 .sc-rm-set > :not(.is-c)` |  |
| 7381 | `#screen-social .sc-rm-set > ::before` |  |
| 7382 | `#screen-social .sc-rm-set > :first-child::before` |  |
| 7382 | `#screen-social .sc-rm-set > :last-child::before` |  |
| 7383 | `#screen-social .sc-rm-set > :only-child::before, #screen-social .sc-rm-set.is-top > ::bef…` |  |
| 7384 | `#screen-social .sc-rm-set > ::after` |  |
| 7385 | `#screen-social .sc-rm-g0 .sc-rm-set > :not(.is-c)::after` |  |
| 7386 | `#screen-social .sc-rm-set.is-kids` |  |
| 7387 | `#screen-social .sc-rm-rest` |  |
| 7393 | `#screen-social .sc-dir[data-dir="planned"]` |  |
| 7394 | `#screen-social .sc-dir[data-dir="idea"]` |  |
| 7404 | `.sc-form .sc-next` |  |
| 7406 | `.sc-form .sc-care` |  |
| 7407 | `.sc-form .sc-care .js-on-field[hidden]` |  |
| 7414 | `.sc-form .sc-step-row.is-past :is(.sc-row-when, .sc-row-text)` |  |
| 7420 | `.sc-form .sc-prep-row.is-done :is(.sc-row-when, .sc-row-text)` |  |
| 7421 | `.sc-form .sc-prep-days` |  |
| 7422 | `.sc-form .sc-prep-days .input` |  |
| 7424 | `.sc-form .sc-next-row` |  |
| 7449 | `#screen-social .sc-greet-chips .chip:disabled` |  |
| 7465 | `#screen-social .sc-h-btn` |  |
| 7466 | `#screen-social .sc-h-btn + .sc-h-btn` |  |
| 7467 | `#screen-social .sc-vocab` |  |
| 7468 | `#screen-social .sc-vocab .sc-row` |  |
| 7469 | `#screen-social .sc-vocab .sc-bar-m` |  |
| 7471 | `#screen-social .sc-bar-fill` |  |
| 7472 | `#screen-social .sc-bar-n` |  |
| 7473 | `.sc-form .set-more > .field` |  |
| 7475 | `.sc-form :is(.sc-kin, .sc-links)` |  |
| 7476 | `.sc-form :is(.sc-kin, .sc-links) > li` |  |
| 7478 | `.sc-form .sc-k` |  |
| 7481 | `.wk-ev.is-social .wk-n` |  |
| 7482 | `.wk-ev.is-social.is-prep .wk-n, .wk-ev.is-social.is-done .wk-n` |  |
| 7483 | `.wk-ev.is-social.is-done .wk-n` |  |
