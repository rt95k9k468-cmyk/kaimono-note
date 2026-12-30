# 試作：どの端末も同じ道（比べる→送る→取る→三方で合わせる）。リポジトリの外の写しだけを書き換える。
import sys
p=sys.argv[1]+'/js/sync.js'
s=open(p,encoding='utf8').read()
def rep(a,b,cnt=1):
    global s
    assert s.count(a)>=1,(a[:70],s.count(a))
    s=s.replace(a,b) if cnt==0 else s.replace(a,b,cnt)
rep('const WAIT = 4000; ','const WAIT = window.__w || 800; ')
rep('    if (takes().size || view.has("take")) cur.set("take", new Map([["_", [...takes()]]]));   // 取りこむ印（写しの端末は見えたときだけ書く）\n','')
rep('const TAKE = new Set(["items", "todos"]);','const TAKE = { has: (x) => SEND.has(bs(x)) };\n  function bs(x) { return x.replace(/:\\d{4}$/, ""); }')
rep('const takes = () => new Set((meta.take || []).filter((x) => TAKE.has(x)));','const takes = () => new Set(SEND);')
# 日記・メモは行ごとの三方（設計にある決まり）
rep('if (shelf === "todos" && !same(m, x)','if (String(shelf).startsWith("archive.days") && k === "memo" && !same(m, x) && !same(r, x) && !same(m, r)) v = text3(x || "", m, r, true);\n      if (shelf === "todos" && !same(m, x)')
# どの棚にも書けるように
a=s.index('  function putRec(s, shelf, key, v) {'); b=s.index('  const busy = () =>',a)
s=s[:a]+'''  function putRec(s, shelf, key, v) {
    const path = bs(shelf), dot = path.indexOf("."), f = dot < 0 ? path : path.slice(dot + 1);
    const box = dot < 0 ? s : (s[path.slice(0, dot)] = s[path.slice(0, dot)] || {});
    if (key === "_") { if (v === null) delete box[f]; else box[f] = v; return; }
    if (key.startsWith("k:") && MAPS.has(path)) { const m = box[f] = box[f] || {}; if (v === null) delete m[key.slice(2)]; else m[key.slice(2)] = v; return; }
    const kOf = (y) => (y && typeof y === "object" ? (y.id != null ? "id:" + y.id : typeof y.date === "string" ? "date:" + y.date : "v:" + JSON.stringify(y)) : "v:" + JSON.stringify(y));
    const l = box[f] = Array.isArray(box[f]) ? box[f] : [], i = l.findIndex((y) => kOf(y) === key);
    if (v === null) { if (i >= 0) l.splice(i, 1); } else if (i >= 0) l[i] = v; else if (path === "items" || path === "todos") l.unshift(v); else l.push(v);
  }
'''+s[b:]
rep('const cur = shelvesOf(s), prods = new Set((s.products || []).map((p) => p.id)), res = [], held = [];','const cur = shelvesOf(s), prods = new Set((s.products || []).map((p) => p.id)), res = [], held = [];\n    recs.forEach((r) => { if (r.k.startsWith("products\\n") && r.d) prods.add(r.d.id); });')
# 取りこむ：全部の棚を、訊かず・控えを毎回は取らずに（試作）
a=s.index('  async function take() {'); b=s.index('  /** 取りこむ棚を決める',a)
s=s[:a]+'''  const byName = new Map();
  async function take() {
    if (!meta.firstDone || !settled() || [...out.values()].some((e) => e.tried)) return true;
    if (busy()) { soon(1500); return true; }
    await ensureKey();
    const byH = new Map();
    const add = (x) => { const h = x.shelf + "." + x.item; if (!((byH.get(h) || {}).ver >= x.ver)) byH.set(h, x); };
    (meta.held || []).forEach(add);
    let since = meta.takeSeq || 0;
    for (;;) {
      let r;
      try { r = await call("GET", `/pull?since=${since}&limit=1000`); } catch (_) { return true; }
      if (r.status !== 200 || !Array.isArray(r.body.items)) return true;
      r.body.items.forEach(add);
      since = Number.isInteger(r.body.next) ? r.body.next : since;
      if (!r.body.more) break;
    }
    if (!byH.size) { await putMeta({ takeSeq: since }); return true; }
    const recs = [];
    for (const x of byH.values()) {
      const h = x.shelf + "." + x.item;
      let k = byName.get(h), d = null;
      if (!x.del) { let o; try { o = await unseal(x.body, x.shelf, x.item); } catch (_) { return true; } if (!o || !SEND.has(bs(o.s))) continue; k = o.s + "\\n" + o.i; d = o.d; }
      else if (!k) { for (const b of base.values()) { const [s0, k0] = splitK(b.k); byName.set((await nameOf(s0, k0)).join("."), b.k); } k = byName.get(h); }
      if (!k) continue;
      byName.set(h, k);
      const b = base.get(k);
      if (!(b && b.ver >= x.ver)) recs.push({ k, x, d, room: d === null ? null : canon(d) });
    }
    const p = plan(store.get(), recs, false);
    if (p.n) { store.update((s) => p.res.forEach((c) => { if (c.json !== c.was) putRec(s, c.shelf, c.key, c.v); })); if (store.saveNow() === false) return true; }
    const ups = [];
    p.res.forEach((c) => {
      base.set(c.k, { k: c.k, ver: c.x.ver, json: c.room });
      const e = out.get(c.k);
      if (e) { Object.assign(e, { base: c.x.ver, op: newOp() }); ups.push(e); }
      viewSet(c.k, e ? e.json : c.room); shown.delete(c.shelf);
    });
    await run(["base", "out", "meta"], "readwrite", (t) => {
      p.res.forEach((c) => t.objectStore("base").put(base.get(c.k))); ups.forEach((e) => t.objectStore("out").put(e));
      t.objectStore("meta").put({ k: "takeSeq", v: since }); t.objectStore("meta").put({ k: "held", v: p.held });
    });
    Object.assign(meta, { takeSeq: since, held: p.held });
    return true;
  }
  /** 二台めから：空にして、部屋の中身で始める（試作。本番は控えと確かめを先に）。 */
  async function seed() {
    store.update((s) => SEND.forEach((p) => { const i = p.indexOf("."), box = i < 0 ? s : s[p.slice(0, i)], f = i < 0 ? p : p.slice(i + 1); if (Array.isArray(box[f])) box[f] = []; else if (MAPS.has(p)) box[f] = {}; }));
    await putMeta({ firstDone: Date.now(), takeSeq: 0 });
    replaced = store.replaced();
    await take();
  }
'''+s[b:]
rep('start, status, trouble, onChange,','seed, compareNow: compare, start, status, trouble, onChange,')
open(p,'w',encoding='utf8').write(s)
print("patched")
