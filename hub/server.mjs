// محطة عيلة راق: شغّلها على لابتوب المعرض بـ: npm start
// بعدين افتح كروم على: http://localhost:8787
import http from "node:http"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { loadDefaults, matchScored, inputTrap, TRAP_REPLY, outputBlocked, SAFE_OUT, speakable, loadLexicon, ownerCommand } from "./lib/core.mjs"
import { Brain } from "./lib/brain.mjs"
import { synth, speakers } from "./lib/voice.mjs"
import { Semantic } from "./lib/semantic.mjs"

const here = path.dirname(fileURLToPath(import.meta.url))
const P = (...a) => path.join(here, ...a)
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")) } catch { return d } }
const writeJSON = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 1)) }

const CFG_FILE = process.env.RAQ_HUB_CONFIG || P("config.json")
if (!fs.existsSync(CFG_FILE)) fs.copyFileSync(P("config.example.json"), CFG_FILE)
let cfg = readJSON(CFG_FILE, {})
const D = loadDefaults(P("../public/family/defaults.js"))
const knowledge = readJSON(P("knowledge.json"), { packages: [] })
const lex = loadLexicon(P("lexicon.json"))
const LESSONS = P("data/lessons.json")
const brain = new Brain(cfg.brain)
await brain.ping()
setInterval(() => brain.ping(), 30000).unref()
const sem = new Semantic({ ...(cfg.search || {}), url: cfg.search?.url || cfg.brain?.local_url, cacheFile: P("data/embeddings.json") })
if (cfg.search?.semantic !== false) {
  sem.build(D.chars).then((n) => console.log(`البحث بالمعنى جاهز (${n} سؤال).`)).catch(() => console.log("البحث بالمعنى مش شغال (نموذج الأرقام مش متسطب): البحث بالكلمات بس."))
}
let pending = null // درس مستني موافقة خالد
const ch = (id) => D.chars.find((c) => c.id === id)
const lessonsFor = (id) => readJSON(LESSONS, []).filter((l) => l.char === "all" || l.char === id).map((l) => l.text)

function clipFor(cid, qid) {
  for (const ext of ["wav", "mp3", "ogg", "m4a"]) {
    const f = P("clips", cid, `${qid}.${ext}`)
    if (fs.existsSync(f)) return `/clips/${cid}/${qid}.${ext}`
  }
  return null
}

function out(c, text, source, extra = {}) {
  let t = text
  if (source === "brain" && outputBlocked(t)) { t = SAFE_OUT; source = "blocked" }
  return { char: c.id, name: c.name, text: t, say: speakable(t, lex), source, ...extra }
}

async function ask({ char, text, owner }) {
  const c = ch(char) || D.chars[0]
  text = String(text || "").slice(0, 600)
  if (owner) {
    const cmd = ownerCommand(text)
    if (cmd?.cmd === "teach") {
      pending = { char: c.id, text: cmd.lesson }
      return out(c, `حاضر. هحفظ إن ${cmd.lesson}. أحفظها؟`, "command", { command: "teach", pending })
    }
    if (cmd?.cmd === "confirm" && pending) {
      const all = readJSON(LESSONS, []); all.push({ ...pending, at: new Date().toISOString() }); writeJSON(LESSONS, all)
      const p = pending; pending = null
      return out(ch(p.char), "تمام، اتحفظت.", "command", { command: "saved" })
    }
    if (cmd?.cmd === "cancel") { pending = null; return out(c, "خلاص، مش هحفظها.", "command", { command: "cancelled" }) }
    if (cmd) return { char: c.id, command: cmd.cmd, ...cmd, source: "command" }
  }
  const trap = inputTrap(text)
  if (trap) return out(c, TRAP_REPLY[trap], "trap")
  // البنك: الكلمات الأول، لو مش واضحة قوي نشوف بالمعنى
  const bank = (x, how) => (x && !/\[يملاه/.test(x.a) ? out(c, x.a, "bank", { qaId: x.id, clip: clipFor(c.id, x.id), how }) : null)
  const kw = matchScored(c, text)
  if (kw.score >= 5) { const r = bank(kw.qa, "words"); if (r) return r }
  const s = await sem.best(c, text).catch(() => null)
  if (s && s.sim >= sem.threshold) { const r = bank(s.qa, "meaning"); if (r) return r }
  if (kw.score >= 3) { const r = bank(kw.qa, "words"); if (r) return r }
  try {
    const r = await brain.reply(c, D, knowledge, lessonsFor(c.id), text)
    if (r) return out(c, r, "brain")
  } catch (e) {
    if (e.message !== "no-brain") console.error("العقل الذكي:", e.message)
  }
  return out(c, "السؤال ده مش عندي إجابته دلوقتي، ودي هسأل فيها خالد.", "fallback")
}

async function dialog({ a, b, topic, turns }) {
  const A = ch(a), B = ch(b)
  if (!A || !B || A === B) throw new Error("bad pair")
  const lines = []
  let last = topic ? `خالد طلب منكم تتناقشوا قدام الكاميرا عن: ${topic}. ابدأ إنت بجملة تفتح بيها الكلام مع ${B.name}.` : `ابدأ دردشة خفيفة مع ${B.name} قدام الكاميرا.`
  const n = Math.min(Math.max(Number(turns) || 4, 2), 8)
  for (let i = 0; i < n; i++) {
    const who = i % 2 === 0 ? A : B
    const other = i % 2 === 0 ? B : A
    const r = await brain.reply(who, D, knowledge, lessonsFor(who.id), i === 0 ? last : `${other.name} قالك: «${last}». رد عليه في جملة أو اتنين، بهزار وبمعلومة صح.`, "ده مشهد تصوير، ردك قصير جدًا.")
    if (!r) break
    const o = out(who, r, "brain")
    lines.push(o)
    last = o.text
  }
  return lines
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".m4a": "audio/mp4", ".webmanifest": "application/manifest+json", ".txt": "text/plain; charset=utf-8" }
function serveFile(res, root, rel) {
  const f = path.normalize(path.join(root, rel))
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "cache-control": "no-cache" })
  fs.createReadStream(f).pipe(res)
}
const json = (res, v, code = 200) => { res.writeHead(code, { "content-type": "application/json; charset=utf-8" }); res.end(JSON.stringify(v)) }
const body = (req) => new Promise((ok, no) => { let s = ""; req.on("data", (d) => { s += d; if (s.length > 1e6) req.destroy() }); req.on("end", () => { try { ok(s ? JSON.parse(s) : {}) } catch (e) { no(e) } }) })
async function sttStatus() {
  if ((cfg.stt?.provider || "local") !== "local") return "browser"
  try { const r = await fetch((cfg.stt?.local_url || "http://127.0.0.1:8021") + "/health", { signal: AbortSignal.timeout(1500) }); return r.ok ? "local" : "browser" } catch { return "browser" }
}
async function voiceStatus() {
  const v = cfg.voice?.provider || "none"
  if (v === "local") return (await speakers(cfg)).length ? "local" : "local-off"
  if (v === "azure") return cfg.voice?.azure?.region && process.env[cfg.voice.azure.key_env || "AZURE_SPEECH_KEY"] ? "azure" : "azure-off"
  return "none"
}
const isOwner = (b) => !!cfg.pin && String(b.pin || "") === String(cfg.pin)

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x")
  const p = decodeURIComponent(url.pathname)
  res.setHeader("X-Content-Type-Options", "nosniff")
  try {
    if (req.method === "GET") {
      if (p === "/") return serveFile(res, P("console"), "index.html")
      if (p.startsWith("/console/")) return serveFile(res, P("console"), p.slice(9))
      if (p.startsWith("/clips/")) return serveFile(res, P("clips"), p.slice(7))
      if (p.startsWith("/family/")) return serveFile(res, P("../public/family"), p.slice(8) || "index.html")
      if (p === "/api/state") return json(res, {
        chars: D.chars.map((c) => ({ id: c.id, name: c.name, pkg: c.pkg, face: c.face, hooks: c.hooks, main: c.qa.filter((x) => x.main).map((x) => x.q) })),
        brain: brain.available(), model: brain.model, semantic: sem.ready, stt: await sttStatus(), voice: await voiceStatus(), robots: cfg.robots || {},
        lessons: readJSON(LESSONS, []), usage: brain.usage, pinSet: !!cfg.pin, knowledgeFrom: knowledge.from,
      })
      if (p === "/api/voices") return json(res, await speakers(cfg))
      if (p === "/api/pron-test") return json(res, { sentences: fs.readFileSync(P("tests/egyptian-100.txt"), "utf8").split("\n").map((s) => s.trim()).filter((s) => s && !s.startsWith("#")), results: readJSON(P("data/pron-test.json"), null) })
    }
    if (req.method === "POST" && p === "/api/stt") {
      // الصوت من الميكروفون بيتحول لكلام على اللابتوب نفسه، ومش بيطلع برا الجهاز
      const chunks = []; let n = 0
      for await (const d of req) { n += d.length; if (n > 8e6) { res.writeHead(413); return res.end() } chunks.push(d) }
      try {
        const r = await fetch((cfg.stt?.local_url || "http://127.0.0.1:8021") + "/stt", { method: "POST", headers: { "content-type": "audio/wav" }, body: Buffer.concat(chunks), signal: AbortSignal.timeout(60000) })
        return json(res, r.ok ? await r.json() : { text: "", error: "stt" }, r.ok ? 200 : 502)
      } catch { return json(res, { text: "", error: "stt-off" }, 503) }
    }
    if (req.method === "POST") {
      const b = await body(req)
      if (p === "/api/ask") return json(res, await ask({ ...b, owner: isOwner(b) }))
      if (p === "/api/owner") return json(res, { ok: isOwner(b) })
      if (p === "/api/dialog") { if (!isOwner(b)) return json(res, { error: "pin" }, 403); return json(res, await dialog(b)) }
      if (p === "/api/say") { const c = ch(b.char); if (!c) return json(res, { error: "char" }, 400); return json(res, out(c, String(b.text || "").slice(0, 600), "script")) }
      if (p === "/api/tts") {
        const robot = { ...(cfg.robots?.[b.char] || {}), ...(b.voice ? { voice: b.voice } : {}), ...(b.speed ? { speed: b.speed } : {}) }
        const a = await synth(cfg, robot, String(b.say || "").slice(0, 1200)).catch((e) => { console.error("الصوت:", e.message); return null })
        if (!a) { res.writeHead(204); return res.end() }
        res.writeHead(200, { "content-type": a.type }); return res.end(a.body)
      }
      if (p === "/api/forget") { brain.forget(b.char); return json(res, { ok: true }) }
      if (!isOwner(b)) return json(res, { error: "pin" }, 403)
      if (p === "/api/robot") {
        cfg.robots = cfg.robots || {}
        cfg.robots[b.char] = { ...(cfg.robots[b.char] || {}), ...b.set }
        writeJSON(CFG_FILE, cfg); return json(res, { ok: true, robots: cfg.robots })
      }
      if (p === "/api/lessons/remove") { const all = readJSON(LESSONS, []); all.splice(Number(b.index), 1); writeJSON(LESSONS, all); return json(res, all) }
      if (p === "/api/pron-test") { writeJSON(P("data/pron-test.json"), { at: new Date().toISOString(), ...b.result }); return json(res, { ok: true }) }
    }
    res.writeHead(404); res.end()
  } catch (e) {
    console.error(e)
    json(res, { error: "server" }, 500)
  }
})

const host = cfg.lan ? "0.0.0.0" : "127.0.0.1"
const port = Number(process.env.PORT || cfg.port || 8787)
server.listen(port, host, () => {
  console.log(`محطة عيلة راق شغالة: افتح كروم على http://localhost:${port}`)
  console.log(brain.available() ? `العقل الذكي جاهز (${brain.model}).` : brain.provider === "local" ? "العقل المجاني مش شغال (شغّل برنامج أولاما ونزّل النموذج): الروبوتات هترد من بنك الإجابات بس." : "العقل الذكي مش متوصل: الروبوتات هترد من بنك الإجابات بس.")
  console.log(`الصوت: ${cfg.voice?.provider || "صوت الجهاز بس"}`)
})
export { server, ask }
