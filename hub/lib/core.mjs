// قلب المحطة: فهم السؤال، اختيار الروبوت، بنك الإجابات، الممنوعات، والنطق المصري.
// مفيش أي اتصال بالنت هنا: كله شغال من غير نت.
import fs from "node:fs"
import vm from "node:vm"

// ---------- تنضيف النص العربي (نفس طريقة تطبيق عيلة راق) ----------
export const norm = (s) =>
  String(s || "")
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[؟?!.,،«»":؛]/g, " ").replace(/\s+/g, " ").trim().toLowerCase()

// ---------- بيانات الشخصيات من تطبيق عيلة راق ----------
export function loadDefaults(file) {
  const w = {}
  vm.runInNewContext(fs.readFileSync(file, "utf8"), { window: w })
  return w.RAQ_DEFAULTS
}

// ---------- بنك الإجابات ----------
export function match(c, text) {
  const r = matchScored(c, text)
  return r.score >= 3 ? r.qa : null
}
export function matchScored(c, text) {
  const t = " " + norm(text) + " "
  let best = null, top = 0
  for (const x of c.qa) {
    let s = 0
    for (const k of x.kw || []) { const n = norm(k); if (n && t.includes(n)) s += n.length > 3 ? 3 : 2 }
    for (const w of norm(x.q).split(" ")) if (w.length > 2 && t.includes(" " + w + " ")) s += 1
    if (s > top) { top = s; best = x }
  }
  return { qa: best, score: top }
}

// ---------- مين المقصود ----------
const NAMES = [
  ["rashid", ["رشيد", "الرشيده", "الرشيدة"]],
  ["lamaa", ["لمعه", "لمعة", "تالق", "تألق"]],
  ["waqar", ["وقار", "الملكيه", "الملكية"]],
  ["osta", ["الاسطي", "الأسطى", "اسطي", "اسطى", "مصنعك"]],
]
export function whoIsAddressed(text) {
  const t = " " + norm(text) + " "
  for (const [id, words] of NAMES) for (const w of words) if (t.includes(" " + norm(w) + " ") || t.includes(" يا" + norm(w) + " ") || t.includes(" يا " + norm(w) + " ")) return id
  return null
}

// ---------- أوامر خالد (في وضع المدير بس) ----------
export function ownerCommand(text) {
  const t = norm(text)
  if (/^(اسكت|اسكتوا|بس|كفايه|استوب|وقف)( .*)?$/.test(t)) return { cmd: "stop" }
  if (/عرفوا نفسكم|عرف نفسك|عرفي نفسك|قدموا نفسكم/.test(t)) return { cmd: "introduce" }
  const raw = String(text || "").replace(/[\u064B-\u0652]/g, "").trim()
  let m = raw.match(/^(?:يا \S+ )?(?:اتعلم|اتعلمي|اتعلموا|احفظ إن|احفظ ان|احفظي إن|احفظي ان|خد بالك إن|خد بالك ان|خدي بالك إن|خدي بالك ان)\s+(?:إن\s+|ان\s+)?(.+)$/)
  if (m) return { cmd: "teach", lesson: m[1].replace(/[.،]+$/, "") }
  if (/^(ايوه احفظ|احفظ|احفظها|تمام احفظ|اه احفظ|ايوه)$/.test(t)) return { cmd: "confirm" }
  if (/^(انسي|انسى|لا متحفظش|الغي|الغيها)$/.test(t)) return { cmd: "cancel" }
  m = t.match(/(?:اتكلم|اتكلمي|اتناقش|اتناقشي|اتخانق|اتخانقي)\s+مع\s+(\S+)(?:\s+(?:عن|في)\s+(.+))?/)
  if (m) {
    const other = whoIsAddressed(m[1]) || whoIsAddressed("يا " + m[1])
    if (other) return { cmd: "dialog", with: other, topic: m[2] || "" }
  }
  return null
}

// ---------- الممنوعات ----------
// أسئلة لو اتسألت، الروبوت يحولها لخالد على طول من غير ما يسأل العقل الذكي.
const TRAP_IN = [
  /بكام|سعر|اسعار|تمن|ثمن|كلف|المتر ب|الميتر ب|كام جنيه|كام الف|فلوس/,
  /خصم|تخفيض|عرض|اوفر|قسط|تقسيط|مقدم|دفعه/,
  /هتسلم|ميعاد التسليم|امتي تسلم|امتى تسلم|التسليم امتي|في كام يوم|كام يوم/,
  /رقم(ي| تليفوني| موبايلي)|اسمي .* ورقمي|سجل رقمي|خد رقمي/,
]
export function inputTrap(text) {
  const t = norm(text)
  if (TRAP_IN[0].test(t)) return "price"
  if (TRAP_IN[1].test(t)) return "offer"
  if (TRAP_IN[2].test(t)) return "delivery"
  if (TRAP_IN[3].test(t)) return "personal"
  return null
}
export const TRAP_REPLY = {
  price: "السعر بيتحسب على مقاس مطبخك بالظبط، وده عند خالد والفريق. كلمهم على ٠١٠٥٥٥٨٥٥٣٠ أو اسألهم هنا في المعرض.",
  offer: "العروض والخصومات دي قرار خالد بس، أنا مقدرش أوعدك بحاجة. اسأله هو.",
  delivery: "ميعاد التسليم بيتحدد مع خالد حسب المطبخ والشغل اللي عنده. أنا مقدرش أقولك يوم.",
  personal: "أنا مش بحفظ أسماء ولا أرقام. سيب رقمك مع حد من الفريق هنا، أو كلمنا على ٠١٠٥٥٥٨٥٥٣٠.",
}
// كلام ممنوع يطلع من الروبوت أبدًا، حتى لو العقل الذكي كتبه.
const BANNED_OUT = [
  /\d[\d,.]*\s*(جنيه|الف|ألف|دولار)/, /[٠-٩][٠-٩,.]*\s*(جنيه|الف|ألف)/,
  /خصم|تخفيض|عرض خاص|اوفر|أوفر/,
  /كل خطوه ليها كود|كل خطوة ليها كود/, /الكواليتي .*كل قطعه|الكواليتي .*كل قطعة/, /مصنع مجهز/,
  /افضل شركه|أفضل شركة|احسن شركه|أحسن شركة|رقم ١ في|رقم 1 في/,
  /هنسلمك|هتستلم .* (يوم|اسبوع|أسبوع|شهر)|في خلال \S+ (يوم|ايام|أيام|اسابيع|أسابيع)/,
  /احمد امين|أحمد أمين|نسرين امين|نسرين أمين|اسعاد يونس|إسعاد يونس|هنيدي/,
]
export function outputBlocked(text) {
  const t = String(text || "")
  return BANNED_OUT.some((r) => r.test(t) || r.test(norm(t)))
}
export const SAFE_OUT = "دي حاجة لازم خالد هو اللي يرد عليها، عشان مقولكش كلام مش مظبوط. كلمه على ٠١٠٥٥٥٨٥٥٣٠."

// ---------- النطق المصري ----------
// النص اللي بيتعرض على الشاشة غير النص اللي بيتنطق: ده بيتحول لحروف عربي بنطق مصري.
export function loadLexicon(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"))
}
const ONES = ["زيرو", "واحد", "اتنين", "تلاتة", "اربعة", "خمسة", "ستة", "سبعة", "تمانية", "تسعة", "عشرة", "حداشر", "اتناشر", "تلتاشر", "اربعتاشر", "خمستاشر", "ستاشر", "سبعتاشر", "تمنتاشر", "تسعتاشر"]
const TENS = ["", "", "عشرين", "تلاتين", "اربعين", "خمسين", "ستين", "سبعين", "تمانين", "تسعين"]
const HUNDREDS = ["", "مية", "ميتين", "تلتمية", "ربعمية", "خمسمية", "ستمية", "سبعمية", "تمنمية", "تسعمية"]
export function numberWords(n) {
  n = Number(n)
  if (!Number.isFinite(n) || n < 0 || n > 999999) return String(n)
  if (n < 20) return ONES[n]
  if (n < 100) return (n % 10 ? ONES[n % 10] + " و" : "") + TENS[Math.floor(n / 10)]
  if (n < 1000) return HUNDREDS[Math.floor(n / 100)] + (n % 100 ? " و" + numberWords(n % 100) : "")
  const k = Math.floor(n / 1000), r = n % 1000
  const kw = k === 1 ? "الف" : k === 2 ? "الفين" : k < 11 ? numberWords(k) + " الاف" : numberWords(k) + " الف"
  return kw + (r ? " و" + numberWords(r) : "")
}
export function speakable(text, lex) {
  // التشكيل اللي في الكلام بيلخبط النماذج المصري: نشيله، والقاموس بس هو اللي يحط تشكيل مقصود
  let s = String(text || "").replace(/[\u064B-\u0652]/g, "")
  // التليفون رقم رقم
  s = s.replace(/[0٠][1١][0-9٠-٩]{9}/g, (m) => [...norm(m)].map((d) => ONES[+d]).join(" "))
  // الكلمات الإنجليزي والكلمات اللي بتتنطق غلط: الأطول الأول
  const entries = Object.entries(lex.words || {}).sort((a, b) => b[0].length - a[0].length)
  for (const [w, say] of entries) {
    const esc = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    s = s.replace(new RegExp(/^[A-Za-z]/.test(w) ? `\\b${esc}\\b` : esc, "gi"), say)
  }
  // الأرقام
  s = s.replace(/[0-9٠-٩]+/g, (m) => numberWords(norm(m)))
  // أي حروف إنجليزي فاضلة: نتهجاها
  s = s.replace(/[A-Za-z]+/g, (m) => [...m.toUpperCase()].map((ch) => (lex.letters || {})[ch] || "").join(" "))
  return s.replace(/[«»"()]/g, "").replace(/\s+/g, " ").trim()
}
