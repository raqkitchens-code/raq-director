// الصوت: بيحوّل الرد لملف صوت عشان يطلع من سماعة الروبوت بتاعه بالظبط.
// ١) نموذج الصوت المصري المفتوح شغال على نفس الجهاز (أداة tools/voices/voice_server.py).
// ٢) أو خدمة أصوات مصرية من النت لو خالد وافق وحط مفتاحها على الجهاز.
// لو مفيش ولا واحد: المحطة بترجع «مفيش صوت» والشاشة بتستخدم صوت الجهاز (بس مش بيتوزع على السماعات).

import path from "node:path"
import { fileURLToPath } from "node:url"
const hubDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const refPath = (f) => (f ? path.resolve(hubDir, f) : undefined)

const xml = (s) => String(s).replace(/[<>&'"]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[ch])

export async function synth(cfg, robot, say) {
  const v = cfg.voice || {}
  if (v.provider === "local" && v.local_url) {
    const r = await fetch(v.local_url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // لو فيه تسجيل صوت حقيقي للشخصية (حد موافق سجّله): النموذج بيتكلم بنفس نبرته
      body: JSON.stringify({ text: say, speaker: robot.voice || "", speed: robot.speed || 1, ref_audio: refPath(robot.ref_audio), ref_text: robot.ref_text || undefined }),
      signal: AbortSignal.timeout(60000),
    })
    if (!r.ok) throw new Error("local voice " + r.status)
    return { type: r.headers.get("content-type") || "audio/wav", body: Buffer.from(await r.arrayBuffer()) }
  }
  if (v.provider === "azure" && v.azure?.region) {
    const key = process.env[v.azure.key_env || "AZURE_SPEECH_KEY"]
    if (!key) throw new Error("azure key missing")
    const ssml = `<speak version="1.0" xml:lang="ar-EG"><voice name="${xml(robot.azure_voice || "ar-EG-SalmaNeural")}"><prosody pitch="${xml(robot.pitch || "0%")}" rate="${xml(robot.rate || "0%")}">${xml(say)}</prosody></voice></speak>`
    const r = await fetch(`https://${v.azure.region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: "POST",
      headers: { "Ocp-Apim-Subscription-Key": key, "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "riff-24khz-16bit-mono-pcm", "User-Agent": "raq-family-hub" },
      body: ssml,
      signal: AbortSignal.timeout(30000),
    })
    if (!r.ok) throw new Error("azure voice " + r.status)
    return { type: "audio/wav", body: Buffer.from(await r.arrayBuffer()) }
  }
  return null
}

export async function speakers(cfg) {
  const v = cfg.voice || {}
  if (v.provider !== "local" || !v.local_url) return []
  try {
    const r = await fetch(v.local_url.replace(/\/tts$/, "/speakers"), { signal: AbortSignal.timeout(5000) })
    return r.ok ? await r.json() : []
  } catch { return [] }
}
