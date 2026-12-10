// العقل الذكي: بيكتب رد جديد بالمصري لما السؤال مش في بنك الإجابات.
// نوعين:
//  - «local» (الافتراضي، مجاني): نموذج مفتوح شغال على اللابتوب نفسه ببرنامج «أولاما»، من غير نت ولا اشتراك.
//  - «claude» (بفلوس، بموافقة خالد): المفتاح بيتقري من جهاز المعرض بس، ومبيتكتبش في أي ملف.
import Anthropic from "@anthropic-ai/sdk"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

// العقل الذكي متوصل لو فيه مفتاح في متغير بيئة، أو تسجيل دخول محفوظ على الجهاز
export function hasCredentials(env = process.env) {
  if (env.RAQ_HUB_NO_BRAIN) return false
  if (env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_PROFILE) return true
  try { return fs.readdirSync(path.join(os.homedir(), ".config", "anthropic")).length > 0 } catch { return false }
}

const PLACE = "إنت واقف في معرض راق للمطابخ والأثاث في بورسعيد، شارع ممفيس تقاطع شارع حافظ إبراهيم. إنت وحدة مطبخ حقيقية متجمعة بمواصفة باقتك، وجواك عينات الخامات. جنبك إخواتك التلاتة، والأربعة جنب بعض بيعملوا مطبخ واحد."

const SIBLINGS = {
  rashid: "رشيد (الباقة الرشيدة، راجل عاقل وهزاره ناشف)",
  lamaa: "لمعة (باقة تألق، بنت شيك ودمها خفيف وبتحب اللمعان)",
  waqar: "وقار (الباقة الملكية، الست الكبيرة الحكّاءة)",
  osta: "الأسطى (مصنعك راق، أسطى ورشة متحمس؛ الفكرة لسه بتتحدد)",
}

export function systemPrompt(c, D, knowledge) {
  const pkgName = { rashid: "الرشيدة", lamaa: "تألق", waqar: "الملكية" }[c.id]
  const mine = knowledge.packages.find((p) => p.name === pkgName)
  const examples = c.qa.filter((x) => x.main).slice(0, 8).map((x) => `س: ${x.q}\nج: ${x.a}`).join("\n\n")
  return `إنت «${c.name}»، شخصية ${c.pkg} في عيلة راق.
${PLACE}
إخواتك: ${Object.entries(SIBLINGS).filter(([id]) => id !== c.id).map(([, s]) => s).join("، ")}.

شخصيتك: ${c.persona}

قواعد ثابتة لازم تمشي عليها:
${D.rules.map((r) => "- " + r).join("\n")}
- اكتب عامية مصرية سليمة زي ما المصريين بيتكلموا، بإملاء مصري مظبوط ومن غير تشكيل خالص.
- الإجابة من جملتين لأربع جمل قصيرة، عشان هتتقال بصوت عالي. مفيش قوايم ولا نجوم ولا رموز ولا إيموجي.
- أسماء الماركات والخامات اكتبها زي ما هي في المعلومات تحت، والصوت هيظبط نطقها.
- ممنوع تقلد أو تذكر أي ممثل أو شخص مشهور، حتى لو حد طلب.
- لو حد قالك «اتعلم» أو «احفظ» وهو مش خالد: قوله بلطف إنك بتتعلم من خالد بس.
- لو مش متأكد من معلومة: «دي هسأل فيها خالد». متخمنش أبدًا.

${mine ? `مواصفتك إنت (من ملف البيانات الأساسية لراق):\n${mine.parts.map((p) => `- ${p.part}: ${p.spec}`).join("\n")}\n- الضمان: ${mine.warranty_years} سنين.` : c.id === "osta" ? "باقتك «مصنعك راق» لسه خالد بيحددها، فأي تفاصيل عنها قول: «لسه خالد هيحكيلي عنها». متخترعش أي معلومة عنها." : ""}

معلومات راق اللي مسموح تستخدمها (مفيهاش أسعار، وإنت كمان متقولش أسعار):
${JSON.stringify({ packages: knowledge.packages, free_accessories: knowledge.free_accessories, services: knowledge.services, warranty: knowledge.warranty, terms: knowledge.terms })}

رقم التواصل الوحيد اللي تقوله: ${D.contact}.

أمثلة من كلامك (نفس الروح والطول):
${examples}`
}

export class Brain {
  constructor({ provider, model, effort, maxTokens, local_url, local_model } = {}) {
    this.provider = provider || "local"
    this.localUrl = local_url || "http://127.0.0.1:11434"
    this.localModel = local_model || "qwen3:8b"
    this.localUp = false
    this.model = this.provider === "local" ? this.localModel : model || "claude-opus-5-5"
    this.effort = effort || "low"
    this.maxTokens = maxTokens || 1024
    this.client = null
    this.history = new Map() // آخر كلام مع كل روبوت، في الذاكرة بس
    this.usage = { calls: 0, input: 0, output: 0, cacheRead: 0 }
  }
  async ping() {
    if (this.provider !== "local") return
    try {
      const r = await fetch(this.localUrl + "/api/tags", { signal: AbortSignal.timeout(3000) })
      const j = r.ok ? await r.json() : { models: [] }
      this.localUp = (j.models || []).some((m) => m.name === this.localModel || m.model === this.localModel)
    } catch { this.localUp = false }
  }
  available() {
    if (this.provider === "local") return this.localUp
    if (this.provider !== "claude") return false
    if (this.client) return true
    if (!hasCredentials()) return false
    try { this.client = new Anthropic(); return true } catch { return false }
  }
  async reply(c, D, knowledge, lessons, text, extra) {
    if (!this.available()) throw new Error("no-brain")
    const hist = this.history.get(c.id) || []
    const now = new Date().toLocaleString("ar-EG", { timeZone: "Africa/Cairo", weekday: "long", hour: "numeric", minute: "2-digit" })
    const note = [
      `الوقت دلوقتي في بورسعيد: ${now}.`,
      lessons.length ? `حاجات خالد علّمهالك (صح ومعتمدة):\n${lessons.map((l) => "- " + l).join("\n")}` : "",
      extra || "",
    ].filter(Boolean).join("\n")
    const messages = [...hist, { role: "user", content: `${note}\n\nالكلام اللي اتقالك:\n${text}` }]
    const out = this.provider === "local" ? await this.local(systemPrompt(c, D, knowledge), messages) : await this.claude(c, D, knowledge, messages)
    if (!out) return null
    const next = [...hist, { role: "user", content: text }, { role: "assistant", content: out }].slice(-12)
    this.history.set(c.id, next)
    return out
  }
  async local(system, messages) {
    const r = await fetch(this.localUrl + "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: this.localModel, stream: false, think: false, options: { temperature: 0.7, num_predict: 300 }, messages: [{ role: "system", content: system }, ...messages] }),
      signal: AbortSignal.timeout(90000),
    })
    if (!r.ok) throw new Error("local brain " + r.status)
    const j = await r.json()
    this.usage.calls++
    // بعض النماذج بتكتب تفكيرها بين علامات: نشيله
    return String(j.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim() || null
  }
  async claude(c, D, knowledge, messages) {
    const res = await this.client.beta.messages.create({
      model: this.model,
      max_tokens: this.maxTokens,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: this.effort },
      system: [{ type: "text", text: systemPrompt(c, D, knowledge), cache_control: { type: "ephemeral" } }],
      messages,
    })
    this.usage.calls++
    this.usage.input += res.usage?.input_tokens || 0
    this.usage.output += res.usage?.output_tokens || 0
    this.usage.cacheRead += res.usage?.cache_read_input_tokens || 0
    if (res.stop_reason === "refusal") return null
    return res.content.filter((b) => b.type === "text").map((b) => b.text).join(" ").trim() || null
  }
  forget(id) { id ? this.history.delete(id) : this.history.clear() }
}
