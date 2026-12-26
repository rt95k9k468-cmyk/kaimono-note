/* 三つの案（A 一枚・B 升・C 三段）を、本物の頁の中身と差し替えて描く。頁の中で走る。 */
module.exports = function mock(dir, face) {
  const S = KN.store, U = KN.util, P = KN.plan, today = U.todayKey(), icon = U.icon || KN.icon || (KN.icons && KN.icons.icon);
  const M = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; }, NOW = 630, clk = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
  const span = (m) => (m < 60 ? `${m}分` : m % 60 ? `${Math.floor(m / 60)}時間${m % 60}分` : `${m / 60}時間`);
  const art = (k) => (k && (KN.iconsTodo.byKey(k) || KN.iconsGoods.byKey(k) || KN.iconsFood.byKey(k) || KN.productIcons.byKey(k))) || "";
  const sil = (t) => art(KN.iconsTodo.findKey(t.title) || KN.productIcons.findKey(t.title));
  const pic = (t, cls = "") => { const s = sil(t); if (!s) return `<b class="k-ch ${cls}">${t.title[0]}</b>`;
    const u = "url('data:image/svg+xml," + encodeURIComponent(s.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ').replace('fill="currentColor"', 'fill="#000"')) + "')";
    return `<i class="k-pic ${cls}" style="--i:${u}"></i>`; };
  const O = (cls = "") => `<i class="k-o ${cls}"></i>`;
  const all = S.get().todos, shift = (n) => U.shiftDay(today, n);
  const on = (d) => all.filter((t) => !t.done && (t.endDay ? t.due <= d && d <= t.endDay : t.due === d));
  const timed = (d) => on(d).filter((t) => t.time).sort((a, b) => a.time.localeCompare(b.time)).map((t) => ({ t, title: t.title, a: M(t.time), z: M(t.time) + (t.minutes || 30), ev: t.kind === "event" }));
  const dn = all.filter((t) => t.done && t.doneAt).map((t) => { const d = new Date(t.doneAt); return { t, title: t.title, a: d.getHours() * 60 + d.getMinutes() }; }).sort((x, y) => x.a - y.a);
  const T = timed(today), cur = T.filter((x) => x.a <= NOW && NOW < x.z).pop() || null, next = T.find((x) => x.a > NOW) || null;
  const prev = all.filter((t) => !t.done && !t.time && t.due && t.due < today && t.kind !== "event").map((t) => ({ t, title: t.title, was: t.due === shift(-1) ? "昨日" : `${+t.due.slice(5, 7)}/${+t.due.slice(8)}` }));
  const loose = on(today).filter((t) => !t.time && t.kind !== "event").map((t) => ({ t, title: t.title, subs: (t.subs || []).length }));
  const star = loose.concat(prev).find((x) => x.t.flagged) || null, rest = prev.concat(loose).filter((x) => x !== star), later = T.filter((x) => x !== cur && x !== next && x.a > NOW);
  const until = (t) => (t.deadline ? (t.deadline === shift(1) ? "明日まで" : t.deadline === today ? "今日まで" : `${+t.deadline.slice(5, 7)}/${+t.deadline.slice(8)}まで`) : "");
  const gap = cur && next ? next.a - Math.max(cur.z, NOW) : 0, chip = `<span class="k-now">${clk(NOW)}<i class="k-pen"></i></span>`, left = cur ? cur.z - NOW : 0, run = cur ? (NOW - cur.a) / (cur.z - cur.a) : 0;
  const auto = rest.length || star ? `<b class="k-auto">自動配置</b>` : "";
  const cols = [360, 720, 1080];
  const DOW = "日月火水木金土";
  let h = "";
  if (face === "today" && dir === "A") {
    const last = dn[dn.length - 1];
    h = `<div class="A">` + (dn.length ? `<div class="a-done">${dn.slice(0, -1).map((_, i) => `<i style="--n:${i}"></i>`).join("")}<p>${pic(last.t)}<s>${last.title}</s><em>${clk(last.a)}</em></p></div>` : "")
      + (cur ? `<div class="a-top" style="--run:${run}">${chip}<div class="a-big"><b class="a-num">${left}<small>分</small></b><span>${clk(cur.z)}まで</span></div><h2>${cur.title}</h2>${pic(cur.t, "a-pic")}${O("on")}</div>`
        : next ? `<div class="a-top is-next">${chip}<div class="a-big"><b class="a-num">${clk(next.a)}</b><span>あと ${span(next.a - NOW)}</span></div><h2>${next.title}</h2>${pic(next.t, "a-pic")}${O()}</div>` : "")
      + (cur && next ? (gap > 0 ? `<div class="a-gap"><em>${clk(cur.z)}</em><span>空き ${span(gap)}</span><i></i></div>` : "") + `<div class="a-next"><b class="a-t">${clk(next.a)}</b><h3>${next.title}</h3>${pic(next.t)}${O()}</div>` : "")
      + (star ? `<div class="a-star">${"★"}<h3>${star.title}</h3><em>${until(star.t)}</em>${O("on")}</div>`.replace("★", `<i class="k-star"></i>`) : "")
      + `<ul class="a-rest">${later.map((x) => `<li><em>${clk(x.a)}</em><span class="${x.ev ? "ev" : ""}">${x.title}</span>${O("s")}</li>`).join("")}${rest.map((x, i) => `<li>${pic(x.t)}<span>${x.title}</span>${x.was ? `<small>${x.was}</small>` : ""}${i === 0 ? auto : ""}${O("s")}</li>`).join("")}</ul></div>`;
  }
  if (face === "today" && dir === "B") {
    const tile = (x, c, extra = "") => `<div class="b-t ${c}">${pic(x.t)}${O(/star/.test(c) ? "on s" : "s")}${x.a != null ? `<em>${clk(x.a)}</em>` : ""}<h3>${x.title}</h3>${extra}</div>`;
    h = `<div class="B">` + (dn.length ? `<div class="b-done">${dn.map((x) => `<i>${pic(x.t)}</i>`).join("")}</div>` : "") + `<div class="b-grid">`
      + (cur ? `<div class="b-t now" style="--run:${run}">${pic(cur.t)}<div>${chip}<h2>${cur.title}</h2><p>${clk(cur.z)}まで　<b>あと ${left}分</b></p></div>${O("on")}</div>` : "")
      + (next ? (cur ? tile(next, `next${star ? "" : " wide"}`, `<p>あと ${span(next.a - NOW)}</p>`) : `<div class="b-t now is-next">${pic(next.t)}<div>${chip}<h2>${next.title}</h2><p><b>${clk(next.a)}</b>　あと ${span(next.a - NOW)}</p></div>${O()}</div>`) : "")
      + (star ? tile(star, "star", `<p>${until(star.t)}</p>`) : "")
      + later.map((x) => tile(x, x.ev ? "ev" : "")).join("") + rest.map((x) => tile(x, "", x.was ? `<p>${x.was}</p>` : x.subs ? `<p>手順 ${x.subs}</p>` : "")).join("")
      + (gap > 0 || !cur ? `<div class="b-t free"><p>空き</p><h3>${span(cur ? gap : next ? next.a - NOW : 0)}</h3>${auto}</div>` : "") + `</div></div>`;
  }
  if (face === "today" && dir === "C") {
    const H = 372, px = H / 360;
    const col = (c0) => {
      const inn = (x, z) => x.a < c0 + 360 && z > c0, past = Math.max(0, Math.min(360, NOW - c0));
      const blocks = T.filter((x) => inn(x, x.z)), lanes = blocks.map((x) => blocks.filter((y) => y !== x && y.a < x.z && x.a < y.z));
      return `<div class="c-col" style="height:${H}px"><i class="c-past" style="height:${past * px}px"></i>`
        + [120, 240].map((m) => `<u style="top:${m * px}px"></u>`).join("")
        + dn.filter((x) => inn(x, x.a + 15)).map((x) => `<div class="c-b done" style="top:${(x.a - c0) * px}px">${pic(x.t)}<s>${x.title}</s></div>`).join("")
        + blocks.map((x, i) => { const l = lanes[i], ln = l.length ? (x.a < l[0].a || (x.a === l[0].a && i === 0) ? "l0" : "l1") : "", nx = blocks.filter((y) => y !== x && y.a >= x.z).map((y) => y.a)[0], room = nx == null ? 999 : (nx - x.a) * px - 2, hh = Math.max(Math.min(29, room), (x.z - x.a) * px - 2);
          return `<div class="c-b ${x === cur ? "now" : x === next ? "next" : x.ev ? "ev" : "task"} ${ln} ${hh < 40 ? "low" : ""}" style="top:${(x.a - c0) * px}px;height:${hh}px;--run:${run}"><em>${clk(x.a)}</em><h3>${x.title}</h3>${x === cur ? `<p>あと ${left}分</p>` : ""}${O()}</div>`; }).join("")
        + (NOW >= c0 && NOW < c0 + 360 ? `<div class="c-now ${cur ? "" : "line"}" style="top:${(NOW - c0) * px}px"></div>` : "") + `</div>`;
    };
    h = `<div class="C"><div class="c-head">${["6", "12", "18"].map((x, i) => `<b>${x}${NOW >= cols[i] && NOW < cols[i] + 360 ? chip : ""}</b>`).join("")}</div><div class="c-map">${cols.map(col).join("")}</div>`
      + (star ? `<div class="a-star"><i class="k-star"></i><h3>${star.title}</h3><em>${until(star.t)}</em>${O("on")}</div>` : "")
      + `<ul class="c-tray">${rest.map((x) => `<li>${pic(x.t)}<span>${x.title}</span>${O("s")}</li>`).join("")}</ul></div>`;
  }
  if (face === "week") {
    const days = Array.from({ length: 7 }, (_, i) => shift(i - 2)), dow = (d) => U.dayDate(d).getDay();
    const fam = (d) => timed(d).concat(on(d).filter((t) => !t.time && !(t.endDay && t.due < d)).map((t) => ({ t, title: t.title, ev: t.kind === "event" })));
    const lead = (xs) => xs.find((x) => x.t.flagged) || xs.filter((x) => x.ev).sort((p, q) => (q.z - q.a || 0) - (p.z - p.a || 0))[0] || xs[0];
    if (dir === "A") h = `<div class="A aw">${days.map((d) => { const xs = fam(d), k = lead(xs), more = xs.filter((x) => x !== k), is = d === today ? "is-today" : d < today ? "is-past" : "";
      return `<div class="aw-d ${is} ${xs.length ? "" : "is-none"}" data-ink="${dow(d)}"><b>${+d.slice(8)}<small>${DOW[dow(d)]}</small></b><div>${k ? `<h3>${k.a != null ? `<em>${clk(k.a)}</em>` : ""}${k.title}</h3>` : ""}${more.length ? `<p>${more.map((x) => x.title).join("・")}</p>` : ""}</div>${k ? pic(k.t) : ""}</div>`; }).join("")}</div>`;
    if (dir === "B") h = `<div class="B bw">${days.map((d) => { const xs = fam(d); return `<div class="bw-d ${d === today ? "is-today" : d < today ? "is-past" : ""} ${xs.length ? "" : "is-none"}" data-ink="${dow(d)}"><b>${+d.slice(8)}<small>${DOW[dow(d)]}</small></b><div>${xs.map((x) => `<span class="${x.t.flagged ? "star" : x.ev ? "ev" : ""}">${pic(x.t)}<em>${x.a != null ? clk(x.a) : ""}</em><q>${x.title}</q></span>`).join("")}</div></div>`; }).join("")}</div>`;
    if (dir === "C") { const H = 432, px = H / 1080; h = `<div class="C cw"><div class="cw-h">${days.map((d) => `<b class="${d === today ? "on" : ""}" data-ink="${dow(d)}"><small>${DOW[dow(d)]}</small></b>`).join("")}</div><div class="cw-map" style="height:${H}px">${[6, 12].map((n) => `<u style="top:${n * 60 * px}px"></u>`).join("")}${days.map((d) => { const xs = timed(d), past = d < today ? 1080 : d === today ? NOW - 360 : 0;
      return `<div class="cw-c ${d === today ? "on" : ""}" data-ink="${dow(d)}"><i class="c-past" style="height:${past * px}px"></i>${xs.map((x) => { const l = xs.filter((y) => y !== x && y.a < x.z && x.a < y.z), ln = l.length ? (x.a <= l[0].a ? "l0" : "l1") : ""; return `<div class="c-b ${x === cur || (d === today && cur && x.t === cur.t) ? "now" : d === today && next && x.t === next.t ? "next" : x.ev ? "ev" : "task"} ${ln}" style="top:${(x.a - 360) * px}px;height:${Math.max(17, (x.z - x.a) * px - 1)}px"><h3>${x.title}</h3></div>`; }).join("")}${d === today ? `<div class="c-now" style="top:${(NOW - 360) * px}px"></div>` : ""}</div>`; }).join("")}</div><div class="cw-t">${days.map((d) => `<div class="${d === today ? "on" : ""}">${on(d).filter((t) => !t.time && !(t.endDay && t.due < d)).sort((a, b) => !!b.flagged - !!a.flagged).map((t) => `<span class="${t.flagged ? "star" : t.kind === "event" ? "ev" : ""}">${t.title}</span>`).join("")}</div>`).join("")}</div></div>`; }
  }
  const car = document.querySelector("#screen-todo .day-car");
  document.querySelectorAll("#screen-todo .k-mock").forEach((e) => e.remove());
  const box = document.createElement("div"); box.className = "k-mock"; box.innerHTML = h;
  car.style.display = "none"; car.after(box);
  const sc = [...document.querySelectorAll("#screen-todo, #screen-todo *")].find((e) => e.scrollTop > 0); if (sc) sc.scrollTop = 0;
};
