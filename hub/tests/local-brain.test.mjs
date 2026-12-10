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
  fs.writeFileSync(cfgFile, JSON.stringify(cfg))
  proc = spawn(process.execPath, ["server.mjs"], { cwd: hub, env: { ...process.env, PORT: String(PORT), RAQ_HUB_CONFIG: cfgFile }, stdio: "pipe" })
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/api/state`)).ok) return } catch { /* لسه */ }
    await new Promise((ok) => setTimeout(ok, 100))
  }
})
after(() => { proc?.kill(); fake.close(); fs.rmSync(cfgFile, { force: true }) })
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
