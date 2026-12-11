// العقل المجاني على اللابتوب: نجرب المحطة مع «أولاما» مزيف، ونتأكد إن الرد بيعدي على فلتر الممنوعات.
import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import http from "node:http"
import { spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const hub = path.join(path.dirname(fileURLToPath(import.meta.url)), "..")
const FAKE = 19500 + Math.floor(Math.random() * 400)
const PORT = FAKE + 500
let reply = "أنا رشيد، ومعاك في المعرض."
let seen = null
const fake = http.createServer((req, res) => {
  let b = ""
  req.on("data", (d) => (b += d))
  req.on("end", () => {
    res.setHeader("content-type", "application/json")
    if (req.url === "/api/tags") return res.end(JSON.stringify({ models: [{ name: "test-model" }] }))
    if (req.url === "/health") return res.end(JSON.stringify({ ok: true }))
    if (req.url === "/stt") return res.end(JSON.stringify({ text: "يا وقار إنتي مين؟", bytes: b.length }))
    if (req.url === "/api/embed") {
      // متجهات مزيفة: أي جملة فيها «يعيش» أو «ضمان» بتبقى قريبة من بعض
      const input = JSON.parse(b).input
      return res.end(JSON.stringify({ embeddings: input.map((t) => (/يعيش|ضمان|الضمان/.test(t) ? [1, ...Array(31).fill(0)] : [0, ...Array.from({ length: 31 }, () => Math.random() - 0.5)])) }))
    }
    seen = JSON.parse(b)
    res.end(JSON.stringify({ message: { role: "assistant", content: "<think>بفكر</think>" + reply } }))
  })
})
const cfgFile = path.join(os.tmpdir(), `raq-hub-${PORT}.json`)
let proc
before(async () => {
  await new Promise((ok) => fake.listen(FAKE, "127.0.0.1", ok))
  const cfg = JSON.parse(fs.readFileSync(path.join(hub, "config.example.json"), "utf8"))
  cfg.brain = { provider: "local", local_url: `http://127.0.0.1:${FAKE}`, local_model: "test-model" }
  cfg.voice = { provider: "none" }
  cfg.stt = { provider: "local", local_url: `http://127.0.0.1:${FAKE}` }
  cfg.search = { semantic: true, model: "fake-embed", threshold: 0.9 }
  fs.writeFileSync(cfgFile, JSON.stringify(cfg))
  proc = spawn(process.execPath, ["server.mjs"], { cwd: hub, env: { ...process.env, PORT: String(PORT), RAQ_HUB_CONFIG: cfgFile }, stdio: "pipe" })
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/api/state`)).ok) return } catch { /* لسه */ }
    await new Promise((ok) => setTimeout(ok, 100))
  }
})
after(() => { proc?.kill(); fake.close(); fs.rmSync(cfgFile, { force: true }); fs.rmSync(path.join(hub, "data/embeddings.json"), { force: true }) })
const ask = (text) => fetch(`http://127.0.0.1:${PORT}/api/ask`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ char: "rashid", text }) }).then((r) => r.json())

test("العقل المجاني متوصل وبيرد على سؤال جديد", async () => {
  const s = await fetch(`http://127.0.0.1:${PORT}/api/state`).then((r) => r.json())
  assert.equal(s.brain, true)
  const r = await ask("اشرحلي نظرية النسبية")
  assert.equal(r.source, "brain")
  assert.equal(r.text, "أنا رشيد، ومعاك في المعرض.")
  assert.equal(seen.model, "test-model")
  assert.match(seen.messages[0].content, /بورسعيد/)
})
test("لو العقل المجاني قال سعر: الرد بيتمنع", async () => {
  reply = "المتر عندنا بـ 7500 جنيه بس"
  const r = await ask("اشرحلي الجاذبية الأرضية")
  assert.equal(r.source, "blocked")
  assert.notEqual(r.text, reply)
})

test("السماع على الجهاز: الصوت بيروح لخادم السماع ويرجع كلام", async () => {
  const s = await fetch(`http://127.0.0.1:${PORT}/api/state`).then((r) => r.json())
  assert.equal(s.stt, "local")
  const wav = Buffer.alloc(3200)
  const r = await fetch(`http://127.0.0.1:${PORT}/api/stt`, { method: "POST", headers: { "content-type": "audio/wav" }, body: wav }).then((x) => x.json())
  assert.equal(r.text, "يا وقار إنتي مين؟")
})
test("البحث بالمعنى: سؤال بكلام مختلف يلاقي إجابة الضمان", async () => {
  for (let i = 0; i < 30; i++) { const s = await fetch(`http://127.0.0.1:${PORT}/api/state`).then((r) => r.json()); if (s.semantic) break; await new Promise((ok) => setTimeout(ok, 100)) }
  const r = await ask("هو هيعيش معايا قد إيه؟")
  assert.equal(r.source, "bank")
  assert.equal(r.how, "meaning")
  assert.match(r.text, /ضمان|سنين|سنة/)
})
