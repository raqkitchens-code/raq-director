// تجربة المحطة وهي شغالة فعلًا: من غير عقل ذكي ومن غير صوت، لازم ترد من البنك وتحوّل الفخاخ.
import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const here = path.dirname(fileURLToPath(import.meta.url))
const hub = path.join(here, "..")
const PORT = 18787 + Math.floor(Math.random() * 1000)
const base = `http://127.0.0.1:${PORT}`
let proc
const hadCfg = fs.existsSync(path.join(hub, "config.json"))

before(async () => {
  proc = spawn(process.execPath, ["server.mjs"], { cwd: hub, env: { ...process.env, PORT: String(PORT), RAQ_HUB_NO_BRAIN: "1" }, stdio: "pipe" })
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(base + "/api/state")).ok) return } catch { /* لسه بيقوم */ }
    await new Promise((ok) => setTimeout(ok, 100))
  }
  throw new Error("المحطة مقامتش")
})
after(() => { proc?.kill(); if (!hadCfg) fs.rmSync(path.join(hub, "config.json"), { force: true }) })

const post = (p, b) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json())

test("الحالة فيها الأربعة", async () => {
  const s = await fetch(base + "/api/state").then((r) => r.json())
  assert.deepEqual(s.chars.map((c) => c.id), ["rashid", "lamaa", "waqar", "osta"])
  assert.equal(s.brain, false)
})
test("سؤال من البنك بيترد ومعاه نطق", async () => {
  const r = await post("/api/ask", { char: "waqar", text: "إنتي مين؟" })
  assert.equal(r.source, "bank")
  assert.equal(r.char, "waqar")
  assert.ok(r.say.length > 5)
})
test("سؤال السعر بيتحول لخالد", async () => {
  const r = await post("/api/ask", { char: "lamaa", text: "المطبخ ده بكام؟" })
  assert.equal(r.source, "trap")
  assert.match(r.text, /خالد/)
})
test("سؤال مش معروف من غير عقل ذكي: «هسأل خالد»", async () => {
  const r = await post("/api/ask", { char: "rashid", text: "اشرحلي نظرية النسبية" })
  assert.equal(r.source, "fallback")
})
test("التعليم محتاج كلمة سر المدير", async () => {
  const r = await post("/api/ask", { char: "rashid", text: "اتعلم إن المعرض بيفتح الساعة ١١" })
  assert.notEqual(r.command, "teach")
  const d = await fetch(base + "/api/dialog", { method: "POST", body: "{}" })
  assert.equal(d.status, 403)
})
test("من غير نموذج صوت: المحطة بتقول «مفيش صوت»", async () => {
  const r = await fetch(base + "/api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ char: "rashid", say: "أهلا" }) })
  assert.equal(r.status, 204)
})
test("صفحة التحكم بتفتح، والملفات برا الفولدر مقفولة", async () => {
  assert.equal((await fetch(base + "/")).status, 200)
  assert.equal((await fetch(base + "/console/console.js")).status, 200)
  assert.equal((await fetch(base + "/console/../server.mjs")).status, 404)
  assert.equal((await fetch(base + "/clips/..%2F..%2Fserver.mjs")).status, 404)
})
