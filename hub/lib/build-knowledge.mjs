// يبني «حزمة المعرفة» للروبوتات من ملف البيانات الأساسية لراق.
// بيشيل أي سعر أو خطة دفع، وبيشيل أي مواصفة لسه «مجهولة»، عشان الروبوت ميقولش حاجة مش متأكدين منها.
// الاستخدام: node lib/build-knowledge.mjs [مسار ملف البيانات الأساسية]
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const here = path.dirname(fileURLToPath(import.meta.url))
const src = process.argv[2] || path.resolve(here, "../../../RAQ-docs/master-data/master_data_v1.json")
const out = path.resolve(here, "../knowledge.json")

const DROP_KEYS = new Set(["price", "amount", "currency", "per", "payment", "payment_plans", "pricing_unit", "source", "truth"])

export function stripPrices(v) {
  if (Array.isArray(v)) return v.map(stripPrices)
  if (v && typeof v === "object") {
    const o = {}
    for (const [k, x] of Object.entries(v)) if (!DROP_KEYS.has(k)) o[k] = stripPrices(x)
    return o
  }
  return v
}

const known = (s) => !/UNKNOWN|مجهول/i.test(String(s))

export function build(md) {
  const pk = (id) => md.packages.find((p) => p.id === id)
  const war = (id) => md.warranty_rules.find((w) => w.id === id)
  const pkg = (id) => {
    const p = pk(id)
    if (!p) return null
    const w = war(p.warranty_rule_id)
    return {
      id: p.id,
      name: p.name_ar,
      warranty_years: w ? w.years : null,
      parts: (p.components || []).filter((c) => known(c.spec) && known(c.truth)).map((c) => ({ part: c.part, spec: c.spec })),
    }
  }
  return {
    from: { file: "RAQ-docs/master-data/master_data_v1.json", version: md.master_data_version, as_of: md.as_of },
    packages: ["PKG-RASHIDA", "PKG-TAALOK", "PKG-MALAKIA"].map(pkg).filter(Boolean),
    free_accessories: md.accessories.filter((a) => a.included_free).map((a) => a.name_ar),
    services: md.services.filter((s) => s.availability === "ACTIVE").map((s) => s.name_ar),
    warranty: md.warranty_rules.map((w) => ({ name: w.name_ar, years: w.years, condition: w.condition })),
    materials: md.materials.map((m) => m.name_ar),
    terms: md.terms.map((t) => ({ heard: t.heard, means: t.canonical })),
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const md = JSON.parse(fs.readFileSync(src, "utf8"))
  const k = build(md)
  const txt = JSON.stringify(k, null, 1)
  if (/\b\d{3,6}\s*(EGP|جنيه)/.test(txt)) throw new Error("لقيت رقم شكله سعر في حزمة المعرفة، وقفت.")
  fs.writeFileSync(out, txt + "\n")
  console.log("اتكتبت حزمة المعرفة:", out, "باقات:", k.packages.length)
}
