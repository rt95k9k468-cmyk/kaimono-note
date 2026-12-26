/* 升で「時刻を変える」「長さを変える」手つきの見本（docs/todo-timeline.md「次の姿：絵の升」）。頁の中で走る。
   案1 物差し … 押さえて動かすと、升が時刻の位置へ並ぶ。指の高さがそのまま時刻（1分＝1px）。離すと升へ戻る。
   案2 重ねる … 升は動かない。用事の升に重ねると、そのあと（終わりの時刻）に入る。空きの升なら、その頭。
   長さは、どちらも升の右下の角を押さえて引く。案1 は物差しの上で、案2 は升が伸びる。
   model＝{ now, items: [{ title, i, a, z, ev, star, note }], done: [i] }（a・z は分、無ければ時刻なし。i は絵の url）。
   偽の用事だけ。保存の道具は一つも呼ばない。 */
window.KNHand = function (box, model, way) {
  const HOLD = 380, SLOP = 8, K = 1, GUT = 72, CORNER = 44, LEN = 30, EDGE = 56;
  const clk = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`, five = (m) => Math.round(m / 5) * 5;
  const span = (m) => [m >= 60 && `${Math.floor(m / 60)}時間`, m % 60 && `${m % 60}分`].filter(Boolean).join("<wbr>");
  const el = (h) => { const t = document.createElement("template"); t.innerHTML = h.trim(); return t.content.firstChild; };
  const pic = (x) => `<i class="k-pic" style="--i:${x.i}"></i>`, O = (c) => `<i class="k-o ${c}"></i>`;
  const timed = () => model.items.filter((x) => x.a != null).sort((p, q) => p.a - q.a || p.z - q.z);
  const no = (x) => model.items.indexOf(x), all = (s) => [...box.querySelectorAll(s)];
  const rel = (e) => { const r = e.getBoundingClientRect(), b = box.getBoundingClientRect(); return { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height }; };
  const EASE = { duration: 260, easing: "cubic-bezier(.16, 1, .3, 1)" };
  const live = () => timed().filter((x) => x.a <= model.now && model.now < x.z).pop();
  let d = null;

  /** 升の板。from … 前の居場所（番号 → 四角）。そこから滑って収まる。 */
  function draw(from) {
    const N = model.now, T = timed(), cur = live(), next = T.find((x) => x.a > N), star = model.items.find((x) => x.star && x !== cur && x !== next);
    const later = T.filter((x) => x.a > N && x !== next && x !== star), rest = model.items.filter((x) => x.a == null && x !== star);
    const head = cur ? cur.z : N, gap = next ? next.a - head : 0, left = cur ? cur.z - N : 0;
    const tile = (x, c, p = "") => `<div class="b-t ${c}" data-i="${no(x)}">${pic(x)}${O(c === "star" ? "on s" : "s")}${x.a != null ? `<em>${clk(x.a)}</em>` : ""}<h3>${x.title}</h3>${p || (x.note ? `<p>${x.note}</p>` : "")}</div>`;
    const wide = (x, c, p) => `<div class="b-t now ${c}" data-i="${no(x)}" style="--run:${c ? 0 : (N - x.a) / (x.z - x.a)}">${pic(x)}<div><span class="k-now">${clk(N)}<i class="k-pen"></i></span><h2>${x.title}</h2><p>${p}</p></div>${O(c ? "" : "on")}</div>`;
    box.innerHTML = `<div class="b-done">${model.done.map((i) => `<i>${pic({ i })}</i>`).join("")}</div><div class="b-grid">`
      + (cur ? wide(cur, "", `${clk(cur.z)}まで　<b>あと ${span(left)}</b>`) : next ? wide(next, "is-next", `<b>${clk(next.a)}</b>　あと ${span(next.a - N)}`) : "")
      + (cur && next ? tile(next, `next${star ? "" : " wide"}`, `<p>あと ${span(next.a - N)}</p>`) : "") + (star ? tile(star, "star") : "")
      + later.map((x) => tile(x, x.ev ? "ev" : "")).join("") + rest.map((x) => tile(x, "")).join("")
      + (gap > 0 ? `<div class="b-t free" data-head="${head}"><p>空き</p><h3>${span(gap)}</h3><b class="k-auto">自動配置</b></div>` : "") + `</div>`;
    if (from) all(".b-t[data-i]").forEach((t) => {
      const o = from.get(t.dataset.i), r = rel(t);
      t.animate(o ? [{ translate: `${o.x - r.x}px ${o.y - r.y}px` }, { translate: "0 0" }] : [{ opacity: 0 }, { opacity: 1 }], EASE);
    });
  }

  /* ---- 案1：一日の物差し。升が、その時刻の高さへ並び直る ---- */
  function rule() {
    const { x, r, size, len } = d, h = Math.max(28, len * K), cur = live();
    d.grab = size ? 0 : (d.y0 - r.y) / r.h * h;                                          // 塊の頭から指まで
    d.t0 = x.a == null ? model.now - EDGE : (size ? x.z : x.a) - (d.y0 - d.grab) / K;    // 板の上の端の時刻。もとの時刻が指の下に来る
    const b = (y, c, a, z) => `<div class="h-b ${c} ${z - a <= 40 ? "low" : ""}" data-i="${no(y)}" style="top:${a * K}px;height:${Math.max(28, (z - a) * K - 2)}px">${pic(y)}<h3>${y.title}</h3></div>`;
    const tone = (y) => (y === cur ? "now" : y.star ? "star" : y.ev ? "ev" : "");
    d.rule = el(`<div class="h-rule"><div class="h-day">${Array.from({ length: 25 }, (_, i) => `<u style="top:${i * 60 * K}px">${i}</u>`).join("")}`
      + `<s style="top:${model.now * K}px"><b>${clk(model.now)}</b></s>${x.a != null && !size ? `<i class="h-was" style="top:${x.a * K}px;height:${h - 2}px"></i>` : ""}`
      + timed().filter((y) => y !== x).map((y) => b(y, tone(y), y.a, y.z)).join("") + b(x, `${tone(x)} is-up ${size ? "is-size" : ""}`, x.a || 0, (x.a || 0) + len) + `</div></div>`);
    box.append(d.rule);
    d.up = d.rule.querySelector(".is-up"); d.up.append(d.flag = el(`<b class="h-flag"></b>`));
    all(".h-b").forEach((e) => {
      const o = rel(box.querySelector(`.b-t[data-i="${e.dataset.i}"]`)), k = { left: `${o.x}px`, width: `${o.w}px`, height: `${o.h}px` };
      e.animate([e === d.up ? k : { ...k, top: `${o.y + d.t0 * K}px` }, { left: `${GUT}px`, width: `${box.clientWidth - GUT}px` }], EASE);
    });
    const tick = () => {                                                                  // 端で送る
      if (!d || !d.rule) return;
      const v = d.fy < EDGE && d.fy < d.y0 ? d.fy - EDGE : d.fy > box.clientHeight - EDGE && d.fy > d.y0 ? d.fy - box.clientHeight + EDGE : 0;
      if (v) { d.t0 = Math.max(0, Math.min(1440 - box.clientHeight / K, d.t0 + v / 8)); aim(); }
      d.raf = requestAnimationFrame(tick);
    };
    tick();
  }
  function ruleAim() {
    const { x, len, size } = d;
    d.rule.firstChild.style.transform = `translateY(${-d.t0 * K}px)`;
    if (size) {
      const m = Math.max(5, five(d.t0 + d.fy / K) - x.a);
      d.to = { a: x.a, z: x.a + m }; d.up.style.height = `${Math.max(28, m * K - 2)}px`; d.flag.innerHTML = `${span(m)}<small>${clk(x.a + m)}まで</small>`;
      return;
    }
    /* ほかの用事の終わり・始まりに吸いつく（前後 6分）。無ければ 5分きざみ。 */
    const raw = d.t0 + (d.fy - d.grab) / K, stops = timed().filter((y) => y !== x).flatMap((y) => [y.z, y.a - len]).filter((m) => Math.abs(m - raw) <= 6);
    const a = Math.max(0, Math.min(1435, stops.length ? stops.sort((p, q) => Math.abs(p - raw) - Math.abs(q - raw))[0] : five(raw)));
    d.to = { a, z: a + len }; d.up.style.top = `${a * K}px`; d.flag.textContent = clk(a);
  }

  /* ---- 案2：升は動かない。重ねた升が答える ---- */
  function lay() {
    d.t.classList.add(d.size ? "is-size" : "is-away");
    if (d.size) d.t.append(d.flag = el(`<b class="h-flag"></b>`));
    else box.append(d.card = el(`<div class="h-card"><span>${pic(d.x)}</span><div><b></b><h3>${d.x.title}</h3></div></div>`));
  }
  function layAim() {
    const { x, len, r } = d;
    if (d.size) {
      const dy = d.fy - d.y0, m = Math.max(5, five(len + dy / 1.2));
      d.to = { a: x.a, z: x.a + m };
      Object.assign(d.t.style, { height: `${Math.max(60, r.h + dy)}px`, paddingBottom: `${Math.max(12, 12 + dy)}px`, marginBottom: `${-dy}px` });
      d.flag.innerHTML = span(m);
      return;
    }
    const b = box.getBoundingClientRect(), under = document.elementsFromPoint(d.fx + b.left, d.fy + b.top).map((e) => e.closest(".b-t")).find((e) => e && box.contains(e));
    const y = under && under !== d.t ? model.items[under.dataset.i] : null, a = under && under.dataset.head ? +under.dataset.head : y && y.a != null ? Math.max(y.z, model.now) : null;
    all(".is-on").forEach((e) => e.classList.remove("is-on"));
    if (a != null) under.classList.add("is-on");
    d.to = a == null ? null : { a, z: a + len };
    d.card.querySelector("b").textContent = a == null ? "" : clk(a);
    const w = d.card.offsetWidth;
    Object.assign(d.card.style, { left: `${Math.max(4, Math.min(box.clientWidth - w - 4, d.fx - w / 2))}px`, top: `${d.fy - 34 - d.card.offsetHeight}px` });
  }

  const aim = () => {
    if (way !== 1) return layAim();
    ruleAim();
    const f = rel(d.flag), low = f.y + f.h;   // 札の裏に、時刻の切れ端を残さない
    d.rule.querySelectorAll("u").forEach((u) => { const y = rel(u).y; u.classList.toggle("is-cut", y + 24 > f.y && y + 4 < low); });
  };
  box.addEventListener("pointerdown", (e) => {
    const t = e.target.closest(".b-t[data-i]");
    if (!t || d || e.button || e.target.closest(".k-o")) return;
    const x = model.items[t.dataset.i], r = rel(t), b = box.getBoundingClientRect(), fx = e.clientX - b.left, fy = e.clientY - b.top;
    const me = d = { t, x, r, fx, fy, x0: fx, y0: fy, size: x.a != null && r.x + r.w - fx <= CORNER && r.y + r.h - fy <= CORNER, len: x.a != null ? x.z - x.a : LEN };
    me.wait = setTimeout(() => { me.held = true; t.classList.add("is-held"); if (me.size) t.classList.add("is-corner"); }, HOLD);
  });
  document.addEventListener("pointermove", (e) => {
    if (!d) return;
    const b = box.getBoundingClientRect(), far = () => Math.hypot(d.fx - d.x0, d.fy - d.y0) > SLOP;
    d.fx = e.clientX - b.left; d.fy = e.clientY - b.top;
    if (!d.held) { if (far()) end(false); return; }
    if (!d.on && far()) { d.on = true; if (way === 1) rule(); else lay(); }
    if (d.on) aim();
  });
  document.addEventListener("touchmove", (e) => { if (d && d.held) e.preventDefault(); }, { passive: false });
  document.addEventListener("pointerup", () => end(true));
  document.addEventListener("pointercancel", () => end(false));

  function end(ok) {
    const me = d; d = null;
    if (!me) return;
    clearTimeout(me.wait); cancelAnimationFrame(me.raf);
    if (!me.held) return;
    const from = new Map(all(me.rule ? ".h-b" : ".b-t[data-i]").map((e) => [e.dataset.i, rel(e)])), { x } = me;
    if (me.card) from.set(String(no(x)), rel(me.card));
    const was = { a: x.a, z: x.z }, put = (v) => Object.assign(x, v);
    if (ok && me.on && me.to && (me.to.a !== was.a || me.to.z !== was.z)) {
      put(me.to);
      if (window.KNHandSay) window.KNHandSay(`「${x.title}」を ${me.size ? span(x.z - x.a).replace("<wbr>", "") : clk(x.a) + " "}に変更しました`, () => { const f = new Map(all(".b-t[data-i]").map((e) => [e.dataset.i, rel(e)])); put(was); draw(f); });
    }
    draw(me.on ? from : null);
  }
  draw();
  return { draw, way: (n) => { way = n; }, model };
};
