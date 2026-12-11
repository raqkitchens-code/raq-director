// بحث بالمعنى في بنك الإجابات: «المطبخ ده هيعيش كام سنة؟» يلاقي سؤال الضمان حتى لو الكلمات مختلفة.
// بيستخدم نموذج تحويل الجمل لأرقام شغال على اللابتوب في «أولاما» (مجاني ومن غير نت).
// لو مش شغال، المحطة بترجع للبحث بالكلمات بس.
import fs from "node:fs"
import crypto from "node:crypto"
import { norm } from "./core.mjs"

const cos = (a, b) => {
  let d = 0, x = 0, y = 0
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i] }
  return d / (Math.sqrt(x * y) || 1)
}

export class Semantic {
  constructor({ url, model, threshold, cacheFile } = {}) {
    this.url = url || "http://127.0.0.1:11434"
    this.model = model || "bge-m3"
    this.threshold = threshold ?? 0.8
    this.cacheFile = cacheFile
    this.vecs = new Map() // qa id -> vector
    this.ready = false
  }
  async embed(texts) {
    const r = await fetch(this.url + "/api/embed", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: this.model, input: texts }),
      signal: AbortSignal.timeout(120000),
    })
    if (!r.ok) throw new Error("embed " + r.status)
    return (await r.json()).embeddings
  }
  // بيحسب أرقام كل الأسئلة مرة واحدة، ويحفظها عشان المرة الجاية تبقى فورية
  async build(chars) {
    const key = (x) => crypto.createHash("sha1").update(this.model + "|" + norm(x.q)).digest("hex")
    let cache = {}
    try { cache = JSON.parse(fs.readFileSync(this.cacheFile, "utf8")) } catch { /* أول مرة */ }
    const todo = []
    for (const c of chars) for (const x of c.qa) { const k = key(x); if (cache[k]) this.vecs.set(x.id, cache[k]); else todo.push([x, k]) }
    for (let i = 0; i < todo.length; i += 32) {
      const part = todo.slice(i, i + 32)
      const out = await this.embed(part.map(([x]) => x.q))
      part.forEach(([x, k], j) => { cache[k] = out[j]; this.vecs.set(x.id, out[j]) })
    }
    if (this.cacheFile && todo.length) { fs.mkdirSync(this.cacheFile.replace(/[/\\][^/\\]+$/, ""), { recursive: true }); fs.writeFileSync(this.cacheFile, JSON.stringify(cache)) }
    this.ready = this.vecs.size > 0
    return this.vecs.size
  }
  async best(c, text) {
    if (!this.ready) return null
    const [v] = await this.embed([text])
    let top = null, sim = -1
    for (const x of c.qa) { const w = this.vecs.get(x.id); if (!w) continue; const s = cos(v, w); if (s > sim) { sim = s; top = x } }
    return top ? { qa: top, sim } : null
  }
}
