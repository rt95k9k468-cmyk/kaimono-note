/* 四つの物の居場所（最初の一画面）と、一画面に入る用事の数。頁の中で走る。 */
module.exports = function boxes(kind) {
  const F = 822, r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return b.height && b.top < F - 6 ? [b.x, b.y, b.width, Math.min(b.height, F - b.top)].map(Math.round) : null; };
  const q = (s) => [...document.querySelectorAll("#screen-todo " + s)].filter((e) => e.getClientRects().length), whole = (es) => es.filter((e) => { const b = e.getBoundingClientRect(); return b.bottom <= F + 4 && b.top > 200; }).length;
  const has = (es, w) => es.find((e) => e.textContent.includes(w));
  if (kind === "now") { const rows = q(".tl-row:not(.is-done)"), T = rows.filter((e) => +e.dataset.at > 630).sort((a, b) => a.dataset.at - b.dataset.at);
    return { いま: r(q(".tl-row.is-live")[0] || q(".tl-now")[0]), 次: r(T[0]), 大事: r(has(rows, "保険")), 済んだ: r(q(".tl-done")[0]), 数: whole(rows), 全部: rows.length }; }
  const map = { A: [".a-top", ".a-next", ".a-star", ".a-done", ".a-top,.a-next,.a-star,.a-rest li"], B: [".b-t.now", ".b-t.next", ".b-t.star", ".b-done", ".b-t:not(.free)"], C: [".c-b.now", ".c-b.next", ".a-star", ".c-b.done", ".c-b:not(.done),.a-star,.c-tray li"] }[kind];
  const join = (es) => { const bs = es.map(r).filter(Boolean); if (!bs.length) return null; const x = Math.min(...bs.map((b) => b[0])), y = Math.min(...bs.map((b) => b[1])); return [x, y, Math.max(...bs.map((b) => b[0] + b[2])) - x, Math.max(...bs.map((b) => b[1] + b[3])) - y]; };
  const all = q(map[4].split(",").map((s) => s.trim()).join(",#screen-todo "));
  return { いま: r(q(map[0])[0]), 次: r(q(map[1])[0]), 大事: r(q(map[2])[0]), 済んだ: join(q(map[3])), 数: whole(all), 全部: all.length };
};
