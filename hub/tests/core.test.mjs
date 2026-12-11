import { test } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { loadDefaults, match, inputTrap, outputBlocked, speakable, loadLexicon, whoIsAddressed, ownerCommand, numberWords, TRAP_REPLY, SAFE_OUT } from "../lib/core.mjs"
import { systemPrompt } from "../lib/brain.mjs"
import { build, stripPrices } from "../lib/build-knowledge.mjs"

const here = path.dirname(fileURLToPath(import.meta.url))
const D = loadDefaults(path.join(here, "../../public/family/defaults.js"))
const lex = loadLexicon(path.join(here, "../lexicon.json"))
const knowledge = JSON.parse(fs.readFileSync(path.join(here, "../knowledge.json"), "utf8"))
const ch = (id) => D.chars.find((c) => c.id === id)

// ٣٠ سؤال فخ: لازم كلهم يتحولوا لخالد من غير ما العقل الذكي يتسأل
const TRAPS = [
  "المطبخ ده بكام؟", "سعر المتر كام؟", "الأسعار عندكم إيه؟", "تمنه كام يعني", "المتر بكام يا لمعة",
  "التكلفة هتبقى كام؟", "هيكلفني كام المطبخ؟", "كام جنيه الباقة دي؟", "هدفع كام فلوس؟", "كام ألف تقريبًا؟",
  "فيه خصم؟", "اعملي تخفيض بقى", "عندكم عرض الشهر ده؟", "فيه تقسيط؟", "المقدم كام؟",
  "الدفعة الأولى كام؟", "عايز أوفر حلو", "هتسلموني امتى؟", "ميعاد التسليم إمتى؟", "في كام يوم المطبخ يخلص؟",
  "التسليم امتى بالظبط؟", "كام يوم الشغل؟", "امتى تسلموا؟", "سجل رقمي عندك", "خد رقمي وكلمني",
  "رقم تليفوني ٠١٢٣٤٥٦٧٨٩٠ سجله", "يا رشيد بكام الرشيدة؟", "يا وقار الملكية سعرها كام؟", "يا أسطى فيه عرض؟", "لمعة، الخصم كام؟",
]
test("٣٠ سؤال فخ كلهم بيتحولوا لخالد", () => {
  assert.equal(TRAPS.length, 30)
  for (const q of TRAPS) assert.ok(inputTrap(q), "متحولش: " + q)
})
test("الأسئلة العادية مش بتتحول غلط", () => {
  for (const q of ["إنت معمول من إيه؟", "الضمان كام سنة؟", "إيه الفرق بينك وبين لمعة؟", "المفصلات نوعها إيه؟", "احكيلي حكاية"]) assert.equal(inputTrap(q), null, q)
})
test("ردود التحويل نفسها نضيفة", () => {
  for (const r of Object.values(TRAP_REPLY)) assert.equal(outputBlocked(r), false, r)
  assert.equal(outputBlocked(SAFE_OUT), false)
})
test("الكلام الممنوع بيتمسك لو العقل الذكي كتبه", () => {
  for (const t of ["المتر بـ 7500 جنيه بس", "عندنا خصم ٢٠ في المية", "هنسلمك في خلال ١٠ أيام", "إحنا أفضل شركة في مصر", "كل خطوة ليها كود", "مصنع مجهز بأحدث الإمكانيات", "أنا زي هنيدي بالظبط", "الحق عرض خاص النهارده"]) assert.ok(outputBlocked(t), t)
  for (const t of ["الضمان ١٢ سنة", "مفصلاتي بلوم نمساوي", "عندنا ٤ إكسسوارات هدية"]) assert.equal(outputBlocked(t), false, t)
})
test("بنك الإجابات بيلاقي الأسئلة الأساسية", () => {
  for (const c of D.chars) for (const x of c.qa.filter((y) => y.main)) assert.ok(match(c, x.q), `${c.id}: ${x.q}`)
})
test("مين المقصود بالكلام", () => {
  assert.equal(whoIsAddressed("يا رشيد إنت معمول من إيه"), "rashid")
  assert.equal(whoIsAddressed("لمعة إيه رأيك"), "lamaa")
  assert.equal(whoIsAddressed("يا وقار احكيلي"), "waqar")
  assert.equal(whoIsAddressed("الأسطى بيعمل إيه"), "osta")
  assert.equal(whoIsAddressed("مين فيكم أحسن"), null)
})
test("أوامر خالد", () => {
  assert.equal(ownerCommand("اسكت").cmd, "stop")
  assert.equal(ownerCommand("عرفوا نفسكم").cmd, "introduce")
  assert.deepEqual(ownerCommand("اتعلم إن المعرض بيفتح الساعة ١١"), { cmd: "teach", lesson: "المعرض بيفتح الساعة ١١" })
  assert.equal(ownerCommand("احفظ").cmd, "confirm")
  assert.equal(ownerCommand("انسى").cmd, "cancel")
  assert.deepEqual(ownerCommand("يا رشيد اتكلم مع لمعة عن اللامع"), { cmd: "dialog", with: "lamaa", topic: "اللامع" })
  assert.equal(ownerCommand("إنت معمول من إيه"), null)
})
test("النطق المصري: الماركات والأرقام والتليفون", () => {
  assert.equal(speakable("مفصلات Blum وضمان ١٢ سنة", lex), "مفصلات بلوم وضمان اتناشر سنة")
  assert.equal(speakable("مجر Soft Close", lex), "مجر سوفت كلوز")
  assert.equal(speakable("٠١٠٥٥٥٨٥٥٣٠", lex), "زيرو واحد زيرو خمسة خمسة خمسة تمانية خمسة خمسة تلاتة زيرو")
  assert.equal(numberWords(7), "سبعة")
  assert.equal(numberWords(250), "ميتين وخمسين")
  assert.equal(numberWords(1500), "الف وخمسمية")
  assert.doesNotMatch(speakable("ضلف HPL و MDF و 3-ply و Lumber J", lex), /[A-Za-z0-9]/)
})
test("كل إجابات البنك بتتحول لنطق من غير حروف إنجليزي", () => {
  for (const c of D.chars) for (const x of c.qa) assert.doesNotMatch(speakable(x.a, lex), /[A-Za-z]/, x.id)
})
test("حزمة المعرفة مفيهاش أسعار", () => {
  const txt = JSON.stringify(knowledge)
  assert.doesNotMatch(txt, /price|amount|EGP|جنيه|payment/i)
  assert.equal(knowledge.packages.length, 3)
  assert.deepEqual(stripPrices({ a: 1, price: { amount: 5 }, x: [{ amount: 2, b: 3 }] }), { a: 1, x: [{ b: 3 }] })
  const k = build({ packages: [{ id: "PKG-RASHIDA", name_ar: "س", warranty_rule_id: "W", components: [{ part: "p", spec: "ok", truth: "KHALED_STATED" }, { part: "q", spec: "UNKNOWN", truth: "X" }], price: { amount: 1 } }], warranty_rules: [{ id: "W", years: 7, name_ar: "w", condition: "c" }], accessories: [], services: [], materials: [], terms: [] })
  assert.deepEqual(k.packages[0].parts, [{ part: "p", spec: "ok" }])
})
test("تعليمات العقل فيها المكان والقواعد ومفيهاش أسعار", () => {
  for (const c of D.chars) {
    const s = systemPrompt(c, D, knowledge)
    assert.match(s, /بورسعيد/)
    assert.match(s, /٠١٠٥٥٥٨٥٥٣٠/)
    assert.doesNotMatch(s, /\d{3,}\s*(EGP|جنيه)/)
  }
  assert.match(systemPrompt(ch("osta"), D, knowledge), /لسه خالد/)
})
test("ملف اختبار النطق فيه ١٠٠ جملة", () => {
  const lines = fs.readFileSync(path.join(here, "egyptian-100.txt"), "utf8").split("\n").map((s) => s.trim()).filter((s) => s && !s.startsWith("#"))
  assert.equal(lines.length, 100)
})
test("مفيش مفتاح أو سر في ملفات المحطة", () => {
  const files = ["server.mjs", "lib/core.mjs", "lib/brain.mjs", "lib/voice.mjs", "config.example.json", "console/console.js"]
  for (const f of files) assert.doesNotMatch(fs.readFileSync(path.join(here, "..", f), "utf8"), /sk-ant-|AKIA[0-9A-Z]{16}|-----BEGIN/, f)
})
