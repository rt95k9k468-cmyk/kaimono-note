/* 流す道を一本に。作業ブランチで、コミットしてから：

     node .claude/ship.js [台本の名 …]

   origin/main を取りこむ → 門（run-all.js --gate。名があればその台本も）→ 枝へ push → main へ push。
   門が赤・取りこみが競合なら止まり、落ちた試験の名（競合ならファイルの名）だけ出す。
   main が先に進んで断られたら、取りこみからもう一度（2回まで）。
   置き場が .claude/ なのは、配る artifact に入らず（ドットのフォルダ）、試験の本数にも数えないため。

   データの門：取りこんだあとの差分に保存の層のファイルが
   あれば、データの台本（DATA_TESTS）を名に足して一行出す。名指しを忘れても、配る前に止まるように。
   KN_SHIP_DRY=1 で、取りこまず・回さず・押さず、回す台本の名だけ出して終わる。 */
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const RED = "/tmp/kn-gate-red.log";   // 赤だった門の出力の全部

const ROOT = path.resolve(__dirname, "..");
const env = { ...process.env, NODE_PATH: process.env.NODE_PATH || "/opt/node22/lib/node_modules" };
const sh = (cmd, args) => spawnSync(cmd, args, { cwd: ROOT, env, encoding: "utf8" });
const git = (...a) => sh("git", a);
const stop = (msg) => { console.log(msg); process.exit(1); };

const names = process.argv.slice(2);
/* 裏の作業場（tools/rig/ship-bg.sh）は枝から離した HEAD で回し、枝の名だけ KN_SHIP_BRANCH でもらう。枝を共用すると、
   ここでの取りこみが手元の足もとで枝を進め、次のコミットが取りこんだ人の変更を黙って巻き戻す。 */
const away = process.env.KN_SHIP_BRANCH || "";
const branch = away || git("rev-parse", "--abbrev-ref", "HEAD").stdout.trim();
const at = () => git("rev-parse", "HEAD").stdout.trim();
if (!branch || branch === "main" || branch === "HEAD") stop(`止めた：作業ブランチで回す（今：${branch || "?"}）`);
if (git("status", "--porcelain", "--untracked-files=no").stdout.trim()) stop("止めた：コミットしていない変更がある");

/* 押す。網の揺れだけ 2・4・8・16秒おいてやり直す。断られた（先に進んでいる）ときは "behind" を返す。 */
function push(...ref) {
  for (let i = 0; i < 5; i++) {
    const r = git("push", "-q", ...ref);
    if (r.status === 0) return "ok";
    const err = `${r.stderr}`;
    if (/rejected|non-fast-forward|fetch first/.test(err)) return "behind";
    if (i === 4 || !/Could not resolve|timed out|Connection|unable to access|RPC failed|early EOF/i.test(err)) stop(`止めた：push ${ref.join(" ")}\n${err.trim().split("\n").slice(-3).join("\n")}`);
    spawnSync("sleep", [String(2 ** (i + 1))]);
  }
}

const DATA_FILES = /^(js\/(app|lock|bell|store|idb|live-idb|diary-idb|diary-posts|todo-past|diet-past|backup|snap-parts|settings-backup|dropbox|notes-idb|notes-sync|note-img|note-file|sync|replica|desk-inbox|health-relay)\.js|sw\.js|relay\/.+|sync\/.+)$/;
const DATA_TESTS = ["live-idb", "diary-idb", "diary-out", "lost-record", "dropbox", "notes-restore", "notes-sync", "offdevice-watch",
  "backup-notes-only", "note-files", "inbox-take", "siri-inbox", "desk-windows", "lock", "diary-lock", "sync-peers"];

/* 回す名：渡された名＋（保存の層に触れていれば）データの台本。差分が取れなければ触れたとみなす。 */
function plan() {
  const d = git("diff", "--name-only", "origin/main...HEAD");
  const hit = d.status === 0 ? d.stdout.split("\n").filter((f) => DATA_FILES.test(f)) : ["（差分が取れない）"];
  if (!hit.length) return names;
  console.log(`保存の層に触れた（${hit.slice(0, 3).join(" ")}${hit.length > 3 ? ` ほか${hit.length - 3}` : ""}）：門にデータの台本${DATA_TESTS.length}本を足す`);
  return [...new Set([...names, ...DATA_TESTS])];
}

if (process.env.KN_SHIP_DRY === "1") {
  if (git("fetch", "-q", "origin", "main").status !== 0) stop("止めた：origin main を取れない");
  const extra = plan();
  console.log(`回す：門（run-all.js --gate）${extra.length ? ` ＋ ${extra.join(" ")}` : ""}`);
  process.exit(0);
}

let left = "";  // registry の合計と残りの一行（赤にしない）
function gate(extra) {
  fs.rmSync(RED, { force: true });
  const runs = [["--gate"]];
  if (extra.length) runs.push(extra);
  const bad = [];
  let done = "";
  for (const a of runs) {
    const r = sh(process.execPath, [path.join(ROOT, "tests", "run-all.js"), ...a]);
    const out = `${r.stdout}${r.stderr}`;
    const fell = (out.match(/^落ちた：(.*)$/m) || [])[1];
    if (r.status !== 0) {
      bad.push(fell || `${a.join(" ")}（${out.trim().split("\n").pop()}）`);
      fs.appendFileSync(RED, out);   // どの項目が落ちたか（会話には載せない）
    }
    else done += (out.match(/^run-all: (\S+)/m) || [])[1] + " ";
    left = (out.match(/^JS 計.*$/m) || [])[0] || left;
  }
  if (bad.length) stop(`門が赤：${bad.join(" ")}（落ちた項目は ${RED}）\n取りこんだ人の変更で赤なら、自分の仕事より先に直す。直せなければ積まずに利用者へ伝える。`);
  return done.trim();
}

for (let round = 0; round < 3; round++) {
  if (git("fetch", "-q", "origin", "main").status !== 0) stop("止めた：origin main を取れない");
  const m = git("merge", "--no-stat", "--no-edit", "-q", "origin/main");
  if (m.status !== 0) {
    const files = git("diff", "--name-only", "--diff-filter=U").stdout.trim().split("\n").join(" ");
    stop(`取りこみが競合：${files || m.stderr.trim()}\n解いてコミットしてから、もう一度。`);
  }
  const tried = at();
  const passed = gate(plan());
  if (at() !== tried) stop("止めた：門のあいだにコミットが増えた（押すのは門を通った姿だけ）");
  /* 裏からは、枝が先に進んでいてもよい（手元が次を積んでいる）。 */
  const ref = away ? ["origin", `HEAD:refs/heads/${branch}`] : ["-u", "origin", branch];
  if (push(...ref) === "behind" && !away) stop(`止めた：origin/${branch} が先に進んでいる`);
  if (push("origin", "HEAD:main") === "ok") {
    console.log(`流した：${git("log", "--oneline", "-1").stdout.trim()}（門 ${passed}）${left ? `\n${left}` : ""}`);
    process.exit(0);
  }
}
stop("止めた：main が先に進みつづけて押せない");
