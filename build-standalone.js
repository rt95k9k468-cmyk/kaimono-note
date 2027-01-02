#!/usr/bin/env node
/* =========================================================
   くらしノート — single-file build

   Inlines every stylesheet, script and icon into one .html
   file that runs straight from disk (no server, no network).

     node build-standalone.js

   Writes:
     dist/kaimono-note.html            full document, save & open anywhere
     dist/kaimono-note.fragment.html   body-only, for hosts that supply <head>
     dist/web/index.html               same app, but registers the worker below
     dist/web/sw.js                    offline cache for the two-file deploy

   The dist/web pair is the whole app in two files — drop them at the root of
   any static host for an installable, offline-capable PWA.

   dist/ is in .gitignore — never commit it (docs/storage.md, trap f).
   ========================================================= */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = __dirname;
const OUT_DIR = path.join(ROOT, "dist");

const CSS = ["css/base.css", "css/components.css", "css/screens.css"];

// Load order matters: utilities, then state, then UI, then screens, then boot.
const JS = [
  "js/frame-guard.js",
  "js/errlog.js",
  "js/util.js",
  "js/keep.js",
  "js/icons.js",
  "js/icons-phosphor.js",
  "js/motion.js",
  "js/feel.js",
  "js/plan.js",
  "js/tl-layout.js",
  "js/activity.js",
  "js/unfold.js",
  "js/when-parse.js",
  "js/yomi.js",
  "js/split-items.js",
  "js/capture.js",
  "js/season.js",
  "js/holiday.js",
  "js/season-art.js",
  "js/season-book.js",
  "js/icons-v2-keys.js",
  "js/product-icons.js",
  "js/shun.js",
  "js/icons-todo.js",
  "js/icons-food.js",
  "js/icons-goods.js",
  "js/empty-art.js",
  "js/diary-crypto.js",
  "js/idb.js",
  "js/drinks.js",
  "js/store.js",
  "js/live-idb.js",
  "js/diary-idb.js",
  "js/todo-past.js",
  "js/diet-past.js",
  "js/note-format.js",
  "js/note-live.js",
  "js/note-find.js",
  "js/note-clip.js",
  "js/diary-posts.js",
  "js/day-page.js",
  "js/notes-idb.js",
  "js/entries-note.js",
  "js/note-img.js",
  "js/note-file.js",
  "js/ui.js",
  "js/pic-zoom.js",
  "js/reorder.js",
  "js/note-drag.js",
  "js/keypad.js",
  "js/snap-parts.js",
  "js/backup.js",
  "js/dropbox.js",
  "js/spare.js",
  "js/notes-sync.js",
  "js/audit.js",
  "js/insights.js",
  "js/pull-refresh.js",
  "js/cal-peek.js",
  "js/edge-back.js",
  "js/day-swipe.js",
  "js/cal-swipe.js",
  "js/cal-grid.js",
  "js/head.js",
  "js/sky.js",
  "js/moment.js",
  "js/upcoming.js",
  "js/hits.js",
  "js/quick.js",
  "js/pick-many.js",
  "js/search-all.js",
  "js/notify.js",
  "js/ics.js",
  "js/food-data.js",
  "js/diet.js",
  "js/sleep-stages.js",
  "js/health-sync.js",
  "js/relay-code.js",
  "js/health-relay.js",
  "js/bell.js",
  "js/replica.js",
  "js/desk-inbox.js",
  "js/sync.js",
  "js/due-sheet.js",
  "js/product-sheet.js",
  "js/weather.js",
  "js/day-photo.js",
  "js/archive-menus.js",
  "js/screen-archive.js",
  "js/todo-menus.js",
  "js/screen-todo.js",
  "js/diet-menus.js",
  "js/screen-diet.js",
  "js/shop-menus.js",
  "js/screen-list.js",
  "js/screen-prices.js",
  "js/social-seed.js",
  "js/social.js",
  "js/social-rules.js",
  "js/social-view.js",
  "js/social-face.js",
  "js/social-setup.js",
  "js/social-daily.js",
  "js/social-ai.js",
  "js/social-kids.js",
  "js/social-ties.js",
  "js/social-same.js",
  "js/social-plan.js",
  "js/social-log.js",
  "js/social-todo.js",
  "js/social-who.js",
  "js/social-find.js",
  "js/social-home.js",
  "js/social-ai-ui.js",
  "js/social-ops.js",
  "js/social-io.js",
  "js/social-menus.js",
  "js/tour.js",
  "js/screen-social.js",
  "js/cards.js",
  "js/note-menus.js",
  "js/screen-notes.js",
  "js/yearbook.js",
  "js/screen-settings.js",
  "js/settings-look.js",
  "js/settings-todo.js",
  "js/settings-list.js",
  "js/settings-daily.js",
  "js/note-notion.js",
  "js/note-organize.js",
  "js/note-import.js",
  "js/google-import.js",
  "js/settings-notes.js",
  "js/settings-diet.js",
  "js/settings-social.js",
  "js/settings-relay.js",
  "js/settings-sync.js",
  "js/settings-backup.js",
  "js/lock.js",
  "js/tab-lens.js", "js/face.js",
  "js/app.js",
  "js/keys.js",
  "js/desk-split.js",
];

const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const readB64 = (p) => fs.readFileSync(path.join(ROOT, p)).toString("base64");

/** Keep a literal "</script>" inside JS from closing the tag it lives in. */
const safeForScriptTag = (js) => js.replace(/<\/(script)/gi, "<\\/$1");

/* 数字の書体（fonts/）は data URI に差し替えて埋める——この一枚だけのビルドは「どこに置いても、そのまま開ける」約束。 */
const css = CSS.map((f) => `/* ---- ${f} ---- */\n${read(f)}`).join("\n")
  .replace(/url\("\.\.\/(fonts\/[\w-]+\.woff2)"\)/g, (_, f) => `url("data:font/woff2;base64,${readB64(f)}")`);
/* ことばカード（data/cards/。docs/cards-spec.md）は一枚の中に焼きこむ——file:// からは fetch できない。 */
const CARDS_DIR = path.join(ROOT, "data/cards");
const cards = fs.existsSync(CARDS_DIR) ? fs.readdirSync(CARDS_DIR).filter((f) => f.endsWith(".json")).sort()
  .flatMap((f) => JSON.parse(read(`data/cards/${f}`))) : [];
const js = `/* ---- data/cards ---- */\nwindow.KN_CARDS = ${safeForScriptTag(JSON.stringify(cards))};\n` +
  JS.map((f) => `/* ---- ${f} ---- */\n${safeForScriptTag(read(f))}`).join("\n");

const iconSvg = `data:image/svg+xml;base64,${readB64("icons/icon.svg")}`;
const iconPng = `data:image/png;base64,${readB64("icons/apple-touch-icon.png")}`;

// The app shell, lifted from index.html so the two cannot drift apart.
const indexHtml = read("index.html");
const bodyMatch = indexHtml.match(/<body>([\s\S]*?)<script/i);
if (!bodyMatch) throw new Error("could not locate the app shell in index.html");
const shell = bodyMatch[1].trim();

/* 名前・地の色・説明・theme-color も配る版（manifest.webmanifest・index.html）から写す——
   手で書いた写しは古いまま残っていた（かいもの・#f4f6f3・買い物だけの説明）。 */
const app = JSON.parse(read("manifest.webmanifest"));
const manifest = {
  name: app.name,
  short_name: app.short_name,
  start_url: ".",
  scope: ".",
  display: app.display,
  background_color: app.background_color,
  theme_color: app.theme_color,
  icons: [{ src: iconPng, sizes: "180x180", type: "image/png" }],
};
const metas = indexHtml.match(/<meta name="(?:description|theme-color)"[^>]*>/g) || [];
if (!metas.length) throw new Error("could not locate the description / theme-color in index.html");
const manifestUri =
  "data:application/manifest+json;base64," +
  Buffer.from(JSON.stringify(manifest), "utf8").toString("base64");

const head = `
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>くらしノート</title>
${metas.join("\n")}
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="くらしノート">
__CSP__
<link rel="manifest" href="${manifestUri}">
<link rel="icon" href="${iconSvg}" type="image/svg+xml">
<link rel="apple-touch-icon" href="${iconPng}">
<style>
${css}
</style>`.trim();

const FLAG = "window.KN_STANDALONE = true;";
const APP = `\n${js}\n`;
const bodyContent = `
${shell}

<script>${FLAG}</script>
<script>${APP}</script>`.trim();

/* index.html と同じ CSP（docs/dev.md「画面の中の守り」）。ここではスクリプトが直書きなので、
   'self' の代わりにこの二本だけを sha256 で許す。manifest は data: で埋めてある。
   門の tests/security-gate.js が組んで開き、違反が出ないかを見る。 */
const sha = (code) => `'sha256-${crypto.createHash("sha256").update(code, "utf8").digest("base64")}'`;
const cspFor = (scripts) => '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; '
  + `script-src ${scripts.map(sha).join(" ")}; object-src 'none'; base-uri 'self'; img-src 'self' data: blob:; `
  + "style-src 'self' 'unsafe-inline'; connect-src 'self' https: wss://*.workers.dev; form-action 'none'; worker-src 'self'; "
  + "manifest-src 'self' data:; font-src data:\">";

const fullDoc = `<!DOCTYPE html>
<html lang="ja">
<head>
${head.replace("__CSP__", cspFor([FLAG, APP]))}
</head>
<body>
${bodyContent}
</body>
</html>
`;

// Fragment build: no <head>, so carry the title and styles inline instead.
const fragment = `<title>くらしノート</title>
<style>
${css}
</style>

${bodyContent}
`;

/* ---- two-file deploy: index.html + sw.js ---- */

// Same document, minus the standalone flag, so app.js registers ./sw.js.
const webIndex = fullDoc
  .replace(`<script>${FLAG}</script>\n`, "")
  .replace(cspFor([FLAG, APP]), cspFor([APP]));

const webSw = `/* くらしノート — offline cache for the two-file deploy. */
const CACHE = "kaimono-note-inline-v1";

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(["./", "./index.html"]))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  if (new URL(req.url).origin !== self.location.origin) return;

  // Everything the app needs is inside index.html, so serve that for any
  // navigation and fall back to the cached copy when the network is gone.
  /* 控えの入口を差し替えるのは、入口（./・./index.html）を開いて取れた返事だけ。404・5xx や、
     同じ場所に置いたほかの頁を控えると、電波の無いときにアプリのかわりに出る（sw.js と同じ約束）。 */
  if (req.mode === "navigate") {
    const shell = ["./", "./index.html"].some((p) => new URL(p, self.location.href).pathname === new URL(req.url).pathname);
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (shell && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put("./index.html", copy));
          }
          return res;
        })
        .catch(() => caches.match("./index.html").then((r) => r || caches.match("./")))
    );
    return;
  }

  e.respondWith(caches.match(req).then((c) => c || fetch(req)));
});
`;

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(path.join(OUT_DIR, "web"), { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "kaimono-note.html"), fullDoc);
fs.writeFileSync(path.join(OUT_DIR, "kaimono-note.fragment.html"), fragment);
fs.writeFileSync(path.join(OUT_DIR, "web", "index.html"), webIndex);
fs.writeFileSync(path.join(OUT_DIR, "web", "sw.js"), webSw);

const kb = (s) => (Buffer.byteLength(s, "utf8") / 1024).toFixed(0) + " KB";
console.log("dist/kaimono-note.html          ", kb(fullDoc));
console.log("dist/kaimono-note.fragment.html ", kb(fragment));
console.log("dist/web/index.html             ", kb(webIndex));
console.log("dist/web/sw.js                  ", kb(webSw));
