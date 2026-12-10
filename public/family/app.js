// عيلة راق: الموديلات اللي بتتكلم. تطبيق مستقل، كل البيانات والأصوات على الجهاز نفسه.
// الكلام بالصوت بيستخدم خدمة التعرف على الكلام بتاعة المتصفح (جوجل في كروم)، بطلب خالد 2026-12-09.
;(function () {
  "use strict"
  const D = window.RAQ_DEFAULTS
  const $app = document.getElementById("app")
  const $modal = document.getElementById("modal")
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])
  const clone = (o) => JSON.parse(JSON.stringify(o))

  // ---------- التخزين على الجهاز ----------
  let db = null
  function openDB() {
    return new Promise((res) => {
      try {
        const r = indexedDB.open("raq-family", 1)
        r.onupgradeneeded = () => { r.result.createObjectStore("kv"); r.result.createObjectStore("audio") }
        r.onsuccess = () => { db = r.result; res() }
        r.onerror = () => res()
      } catch (e) { res() }
    })
  }
  function idb(store, mode, fn) {
    return new Promise((res) => {
      if (!db) return res(undefined)
      try {
        const tx = db.transaction(store, mode)
        const q = fn(tx.objectStore(store))
        tx.oncomplete = () => res(q && q.result)
        tx.onerror = () => res(undefined)
      } catch (e) { res(undefined) }
    })
  }
  const getKV = (k) => idb("kv", "readonly", (s) => s.get(k))
  const setKV = (k, v) => idb("kv", "readwrite", (s) => s.put(v, k))
  const getAudio = (k) => idb("audio", "readonly", (s) => s.get(k))
  const setAudio = (k, v) => idb("audio", "readwrite", (s) => s.put(v, k))
  const delAudio = (k) => idb("audio", "readwrite", (s) => s.delete(k))
  const audioKeys = () => idb("audio", "readonly", (s) => s.getAllKeys())

  let S = null
  let audioSet = new Set()
  let saveT = null
  function save() { clearTimeout(saveT); saveT = setTimeout(() => { setKV("state", S); try { localStorage.setItem("raq-family", JSON.stringify(S)) } catch (e) {} }, 300) }
  async function load() {
    await openDB()
    let st = await getKV("state")
    if (!st) { try { st = JSON.parse(localStorage.getItem("raq-family") || "null") } catch (e) {} }
    S = st && st.chars ? st : { chars: clone(D.chars), kiosk: null, idleVoice: false, dataVersion: D.version }
    if ((S.dataVersion || 0) < D.version) {
      // كلام جديد من راق: الأسئلة الأصلية تتحدث، واللي إنت ضفته بإيدك بيفضل، والشكل والصوت ما بيتغيروش
      S.chars.forEach((c) => {
        const d = D.chars.find((x) => x.id === c.id); if (!d) return
        const mine = c.qa.filter((x) => !/^[a-z]+-\d+$/.test(x.id))
        c.qa = clone(d.qa).concat(mine)
      })
      S.dataVersion = D.version; setKV("state", S)
    }
    audioSet = new Set((await audioKeys()) || [])
  }
  const ch = (id) => S.chars.find((c) => c.id === id)

  // ---------- الوش ----------
  const EYES = { round: "مدورة", wink: "بتغمز", calm: "هادية", focus: "مركزة", happy: "فرحانة", sleepy: "نعسانة", star: "نجوم" }
  const ACCENTS = { none: "من غير", glasses: "نضارة", fringe: "غُرّة لامعة", collar: "ياقة طبقات", pencil: "قلم نجارين", mustache: "شنب", bow: "فيونكة", crown: "تاج", helmet: "خوذة" }
  const MOUTHS = { line: "خط", smile: "ابتسامة", open: "مفتوح", grin: "ضحكة كبيرة" }
  function face(f) {
    const ec = f.eyeColor || "#F4F1EC", ac = f.accentColor || "#C89B6A"
    const L = 140, R = 260, Y = 135
    const ball = (x) => `<g class="blink"><circle cx="${x}" cy="${Y}" r="24" fill="${ec}"/><circle class="pupil" cx="${x + 4}" cy="${Y + 3}" r="10" fill="#111"/><circle cx="${x + 8}" cy="${Y - 3}" r="3" fill="#fff"/></g>`
    const arc = (x, up) => `<path d="M${x - 26} ${Y} q26 ${up ? -24 : 20} 52 0" stroke="${ec}" stroke-width="9" fill="none" stroke-linecap="round"/>`
    const star = (x, y, r) => `<path d="M${x} ${y - r} L${x + r * .3} ${y - r * .3} L${x + r} ${y} L${x + r * .3} ${y + r * .3} L${x} ${y + r} L${x - r * .3} ${y + r * .3} L${x - r} ${y} L${x - r * .3} ${y - r * .3}Z" fill="${ec}"/>`
    let eyes = ""
    if (f.eyes === "round") eyes = ball(L) + ball(R)
    if (f.eyes === "wink") eyes = ball(L) + arc(R, true) + star(320, 80, 14)
    if (f.eyes === "calm") eyes = `<g class="blink">${arc(L, false)}${arc(R, false)}</g>`
    if (f.eyes === "focus") eyes = ball(L) + ball(R) + `<path d="M108 96 l58 12 M292 96 l-58 12" stroke="${ec}" stroke-width="8" stroke-linecap="round"/>`
    if (f.eyes === "happy") eyes = arc(L, true) + arc(R, true)
    if (f.eyes === "sleepy") eyes = `<g class="blink"><circle cx="${L}" cy="${Y}" r="22" fill="${ec}"/><circle cx="${R}" cy="${Y}" r="22" fill="${ec}"/><rect x="${L - 26}" y="${Y - 26}" width="52" height="24" fill="${f.bg}"/><rect x="${R - 26}" y="${Y - 26}" width="52" height="24" fill="${f.bg}"/><path d="M${L - 24} ${Y - 2} h48 M${R - 24} ${Y - 2} h48" stroke="${ec}" stroke-width="5"/></g>`
    if (f.eyes === "star") eyes = star(L, Y, 26) + star(R, Y, 26)
    const lashes = f.lashes ? `<path d="M${L - 22} ${Y - 26} l-8 -10 M${L} ${Y - 30} v-12 M${L + 22} ${Y - 26} l8 -10 M${R - 22} ${Y - 26} l-8 -10 M${R} ${Y - 30} v-12 M${R + 22} ${Y - 26} l8 -10" stroke="${ec}" stroke-width="5" stroke-linecap="round"/>` : ""
    const cheeks = f.cheeks ? `<circle cx="100" cy="190" r="18" fill="#e07a7a" opacity=".45"/><circle cx="300" cy="190" r="18" fill="#e07a7a" opacity=".45"/>` : ""
    const M = {
      line: `<rect class="mouth" x="168" y="205" width="64" height="12" rx="6" fill="${ec}"/>`,
      smile: `<path class="mouth" d="M160 200 q40 34 80 0" stroke="${ec}" stroke-width="10" fill="none" stroke-linecap="round"/>`,
      open: `<ellipse class="mouth" cx="200" cy="212" rx="28" ry="16" fill="${ec}"/>`,
      grin: `<path class="mouth" d="M150 198 q50 50 100 0 z" fill="${ec}"/>`,
    }
    const A = {
      none: "",
      glasses: `<g fill="none" stroke="${ac}" stroke-width="8"><circle cx="${L}" cy="${Y}" r="40"/><circle cx="${R}" cy="${Y}" r="40"/><path d="M180 130 h40 M100 128 h-70 M300 128 h70"/></g>`,
      fringe: `<defs><linearGradient id="gl" x1="0" x2="1"><stop offset="0" stop-color="#8a8a8a"/><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#8a8a8a"/></linearGradient></defs><path d="M30 20 H370 V66 Q310 92 250 64 Q190 96 130 66 Q80 88 30 70Z" fill="url(#gl)" opacity=".95"/><circle cx="200" cy="178" r="11" fill="#fff"/>`,
      collar: `<g>${[0, 1, 2].map((i) => `<rect x="${70 - i * 16}" y="${256 + i * 10}" width="${260 + i * 32}" height="10" rx="2" fill="${i % 2 ? "#8f6640" : ac}"/>`).join("")}<text x="200" y="250" text-anchor="middle" fill="${ac}" font-size="22" font-weight="700">١٢</text></g>`,
      pencil: `<g transform="rotate(-38 330 60)"><rect x="290" y="52" width="100" height="16" rx="3" fill="${ac}"/><path d="M390 52 l22 8 -22 8z" fill="#d9b48a"/><rect x="282" y="52" width="10" height="16" fill="#c45"/></g>`,
      mustache: `<path d="M200 186 q-30 -14 -62 8 q30 0 62 -2 q32 2 62 2 q-32 -22 -62 -8z" fill="${ac}"/>`,
      bow: `<g transform="translate(330 48)"><path d="M0 0 l-30 -18 v36z M0 0 l30 -18 v36z" fill="${ac}"/><circle r="8" fill="${ac}"/></g>`,
      crown: `<path d="M120 60 l20 -40 30 30 30 -40 30 40 30 -30 20 40z" fill="${ac}"/>`,
      helmet: `<path d="M60 70 Q200 -30 340 70 Z" fill="${ac}"/><rect x="50" y="64" width="300" height="10" rx="5" fill="${ac}"/>`,
    }
    return `<svg viewBox="0 0 400 300" aria-hidden="true"><rect width="400" height="300" fill="${f.bg || "#111"}"/>${cheeks}${eyes}${lashes}${M[f.mouth] || M.line}${A[f.accent] || ""}</svg>`
  }

  // ---------- الصوت ----------
  let voices = []
  function loadVoices() { try { voices = speechSynthesis.getVoices() || [] } catch (e) { voices = [] } }
  try { loadVoices(); speechSynthesis.onvoiceschanged = () => { loadVoices(); const h = location.hash.slice(1); const t = document.querySelector('.tabs button[aria-pressed="true"]'); if (h.startsWith("edit-") && t && t.dataset.t === "voice") edit(ch(h.slice(5)), "voice") } } catch (e) {}
  const arVoices = () => voices.filter((v) => /^ar/i.test(v.lang))
  // الأصوات العربي مترتبة: المصري الأول، وبعده الأصوات الطبيعية (اللي بتشتغل بالنت أو المحسّنة)
  function rankedAr() {
    const sc = (v) => (/^ar[-_]EG/i.test(v.lang) ? 4 : 0) + (/natural|online|network|enhanced|premium|neural/i.test(v.name + " " + v.voiceURI) ? 3 : 0) + (v.localService ? 0 : 1)
    return arVoices().slice().sort((a, b) => sc(b) - sc(a))
  }
  // ٥ أصوات لكل شخصية: صوت من أصوات الجهاز + نبرة وسرعة قريبين من الطبيعي (النبرة البعيدة بتبان إلكترونية)
  const PRESETS = {
    rashid: [["هادي وناشف", 0, 0.92, 0.93], ["عادي جدًا", 1, 0.97, 0.98], ["صوت تقيل", 2, 0.86, 0.9], ["شاب عملي", 3, 1.0, 1.0], ["واطي وبطيء", 4, 0.9, 0.85]],
    lamaa: [["شقية وسريعة", 0, 1.18, 1.08], ["دلوعة", 1, 1.25, 1.02], ["واثقة", 2, 1.1, 1.0], ["بنت بلد", 3, 1.15, 1.1], ["رقيقة", 4, 1.2, 0.95]],
    waqar: [["ست كبيرة حكّاءة", 0, 0.95, 0.85], ["فخمة وهادية", 1, 0.92, 0.82], ["دافية", 2, 1.0, 0.88], ["رزينة", 3, 0.9, 0.86], ["الجدة", 4, 0.97, 0.8]],
    osta: [["عالي ومتحمس", 0, 1.08, 1.15], ["أسطى ورشة", 1, 1.02, 1.12], ["مستعجل", 2, 1.1, 1.22], ["صوت بلدي", 3, 1.0, 1.08], ["دوشة", 4, 1.12, 1.18]],
  }
  function presetVoice(slot) { const r = rankedAr(); return r.length ? r[slot % r.length] : null }
  function pickVoice(c) {
    const v = voices.find((x) => x.voiceURI === c.voice.uri)
    return v || rankedAr()[0] || null
  }
  let player = null, talkCb = null
  function stop() { try { speechSynthesis.cancel() } catch (e) {} if (player) { player.pause(); player = null } setTalk(false) }
  function setTalk(on) { const el = document.querySelector(".face"); if (el) el.classList.toggle("talk", on) }
  async function speak(c, text, key) {
    stop()
    if (key && audioSet.has(key)) {
      const blob = await getAudio(key)
      if (blob) {
        const a = new Audio(URL.createObjectURL(blob)); player = a
        a.onplaying = () => setTalk(true); a.onended = () => { setTalk(false); URL.revokeObjectURL(a.src) }
        try { await a.play(); return } catch (e) { player = null }
      }
    }
    const v = pickVoice(c)
    try {
      const u = new SpeechSynthesisUtterance(text.replace(/[«»]/g, ""))
      if (v) { u.voice = v; u.lang = v.lang } else u.lang = "ar-EG"
      u.pitch = c.voice.pitch; u.rate = c.voice.rate
      u.onstart = () => setTalk(true); u.onend = u.onerror = () => setTalk(false)
      speechSynthesis.speak(u)
      if (!v) { setTalk(true); setTimeout(() => setTalk(false), Math.min(9000, text.length * 55)) }
    } catch (e) { setTalk(true); setTimeout(() => setTalk(false), Math.min(9000, text.length * 55)) }
  }

  // ---------- الفهم: سؤال العميل ← أقرب إجابة ----------
  const norm = (s) => String(s || "").replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[؟?!.,،«»"]/g, " ").replace(/\s+/g, " ").trim().toLowerCase()
  function match(c, text) {
    const t = " " + norm(text) + " "
    let best = null, top = 0
    c.qa.forEach((x) => {
      let s = 0
      ;(x.kw || []).forEach((k) => { const n = norm(k); if (n && t.includes(n)) s += n.length > 3 ? 3 : 2 })
      norm(x.q).split(" ").forEach((w) => { if (w.length > 2 && t.includes(" " + w + " ")) s += 1 })
      if (s > top) { top = s; best = x }
    })
    return top >= 2 ? best : null
  }
  function fallback(c) {
    const pick = c.qa.slice().sort(() => Math.random() - 0.5).slice(0, 2).map((x) => "«" + x.q.replace(/[؟?]/g, "") + "»")
    return `السؤال ده مش عندي إجابته دلوقتي، ودي هسأل فيها خالد. بس ممكن تسألني ${pick.join(" أو ")}.`
  }

  // ---------- الشاشات ----------
  let idleT = null, hookI = 0, cur = null
  function route() {
    stop(); clearTimeout(idleT)
    const h = location.hash.slice(1)
    if (S.kiosk && !h.startsWith("edit-") && h !== "home") return talk(ch(S.kiosk), true)
    if (h.startsWith("talk-") && ch(h.slice(5))) return talk(ch(h.slice(5)), false)
    if (h.startsWith("edit-") && ch(h.slice(5))) return edit(ch(h.slice(5)), "look")
    home()
  }

  function home() {
    $app.innerHTML = `<header class="bar"><h1>عيلة راق</h1><p>اختار حد تكلمه، أو ادخل عدّل عليه.</p></header>
    <main class="homegrid">${S.chars.map((c) => `<article class="hc"><a class="hface" href="#talk-${esc(c.id)}">${face(c.face)}</a>
      <h2>${esc(c.name)}</h2><p>${esc(c.pkg)}</p>
      <div class="hrow"><a class="btn pri" href="#talk-${esc(c.id)}">كلّمه</a><a class="btn" href="#edit-${esc(c.id)}">عدّل</a></div></article>`).join("")}</main>
    <footer class="foot">المواصفات من ملف البيانات الأساسية لراق، ومفيش أسعار. كل التعديلات والأصوات محفوظة على الجهاز ده بس.</footer>`
  }

  function talk(c, kiosk) {
    cur = c; hookI = 0
    const sr = window.SpeechRecognition || window.webkitSpeechRecognition
    $app.innerHTML = `<div class="talkv ${kiosk ? "kiosk" : ""}">
      <header class="tbar">${kiosk ? "" : `<a class="btn sm" href="#home">رجوع</a>`}<b id="nm">${esc(c.name)} · ${esc(c.pkg)}</b>${kiosk ? "" : `<a class="btn sm" href="#edit-${esc(c.id)}">عدّل</a>`}</header>
      <div class="stage"><button class="face" id="face" aria-label="المس الوش">${face(c.face)}</button>
      <div class="side"><div class="bubble" id="bub" aria-live="polite">${esc(c.hooks[0] || "")}</div>
        <p class="heard" id="heard"></p>
        <div class="ask">${sr ? `<button class="mic" id="mic" aria-label="اتكلم"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3" fill="none" stroke="currentColor" stroke-width="2"/></svg><span>اتكلم</span></button>` : ""}
        <form id="f" class="tf"><input id="tq" placeholder="أو اكتب سؤالك هنا" autocomplete="off"><button class="btn pri">اسأل</button></form></div>
        <div class="chips" id="chips">${c.qa.map((x, i) => `<button data-i="${i}" ${x.main || c.qa.length <= 14 ? "" : 'class="more" hidden'}>${esc(x.q)}</button>`).join("")}</div>
        ${c.qa.length > 14 ? `<div class="hrow"><button class="btn sm" id="allq">كل الأسئلة (${c.qa.length})</button></div>` : ""}</div></div></div>`
    const answer = (x) => { const t = /\[يملاه/.test(x.a) || !x.a.trim() ? "دي لسه خالد هيحكيلي عنها. هسأل فيها خالد وأرد عليك." : x.a; document.getElementById("bub").textContent = t; speak(c, t, t === x.a ? x.id : null); idle() }
    const ask = (text) => {
      document.getElementById("heard").textContent = text ? "سمعتك بتقول: " + text : ""
      const x = match(c, text)
      if (x) return answer(x)
      const t = fallback(c); document.getElementById("bub").textContent = t; speak(c, t); idle()
    }
    const allq = document.getElementById("allq")
    if (allq) allq.onclick = () => { const open = allq.dataset.open === "1"; document.querySelectorAll("#chips .more").forEach((b) => { b.hidden = open }); allq.dataset.open = open ? "0" : "1"; allq.textContent = open ? `كل الأسئلة (${c.qa.length})` : "الأسئلة الأساسية بس" }
    document.getElementById("chips").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) answer(c.qa[+b.dataset.i]) })
    document.getElementById("f").addEventListener("submit", (e) => { e.preventDefault(); const v = document.getElementById("tq").value.trim(); if (v) { ask(v); document.getElementById("tq").value = "" } })
    document.getElementById("face").addEventListener("click", () => { const x = c.qa.find((q) => /المس/.test(q.q)) || c.qa[0]; answer(x) })
    if (sr) {
      const mic = document.getElementById("mic")
      let rec = null
      mic.addEventListener("click", () => {
        if (rec) { rec.stop(); return }
        stop()
        rec = new sr(); rec.lang = "ar-EG"; rec.interimResults = false; rec.maxAlternatives = 1
        mic.classList.add("on"); mic.querySelector("span").textContent = "سامعك…"
        rec.onresult = (e) => ask(e.results[0][0].transcript)
        rec.onerror = (e) => { document.getElementById("heard").textContent = e.error === "not-allowed" ? "محتاج إذن الميكروفون من إعدادات المتصفح." : e.error === "network" ? "الكلام بالصوت محتاج نت. اكتب سؤالك أو دوس على سؤال." : "ما سمعتش كويس، جرب تاني." }
        rec.onend = () => { rec = null; mic.classList.remove("on"); mic.querySelector("span").textContent = "اتكلم" }
        try { rec.start() } catch (e) { rec = null }
      })
    }
    // ضغطة طويلة ٣ ثواني على الاسم: قايمة الخروج من وضع المعرض
    if (kiosk) {
      let lt = null; const nm = document.getElementById("nm")
      nm.addEventListener("pointerdown", () => { lt = setTimeout(kioskMenu, 3000) })
      ;["pointerup", "pointerleave", "pointercancel"].forEach((ev) => nm.addEventListener(ev, () => clearTimeout(lt)))
    }
    idle()
  }
  function idle() {
    clearTimeout(idleT)
    idleT = setTimeout(() => {
      if (!cur || !cur.hooks.length || !document.getElementById("bub")) return
      hookI = (hookI + 1) % cur.hooks.length
      document.getElementById("bub").textContent = cur.hooks[hookI]
      if (S.idleVoice) speak(cur, cur.hooks[hookI])
      idle()
    }, 30000)
  }
  function kioskMenu() {
    modal(`<h3>وضع المعرض</h3><p>التابلت مقفول على ${esc(ch(S.kiosk).name)}.</p>
      <div class="hrow"><button class="btn pri" data-a="exit">اقفل وضع المعرض</button><button class="btn" data-a="edit">عدّل</button><button class="btn" data-a="x">رجوع</button></div>`, (a) => {
      if (a === "exit") { S.kiosk = null; save(); location.hash = "home"; route() }
      if (a === "edit") { location.hash = "edit-" + S.kiosk }
    })
  }
  function modal(html, cb) {
    $modal.innerHTML = `<div class="mbox">${html}</div>`; $modal.hidden = false
    $modal.onclick = (e) => { const b = e.target.closest("[data-a]"); if (b || e.target === $modal) { $modal.hidden = true; if (b) cb(b.dataset.a) } }
  }

  // ---------- التعديل ----------
  const TABS = { look: "الشكل", voice: "الصوت", qa: "الكلام", hooks: "جمل البداية", set: "الضبط" }
  function edit(c, tab) {
    $app.innerHTML = `<header class="tbar"><a class="btn sm" href="#home">رجوع</a><b>تعديل ${esc(c.name)}</b><a class="btn sm pri" href="#talk-${esc(c.id)}">جرّبه</a></header>
      <div class="ed"><div class="prev"><div class="face" id="pv">${face(c.face)}</div><p class="small">${esc(c.persona)}</p></div>
      <div class="pane"><nav class="tabs">${Object.entries(TABS).map(([k, v]) => `<button data-t="${k}" aria-pressed="${k === tab}">${v}</button>`).join("")}</nav><div id="tab"></div></div></div>`
    document.querySelector(".tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) edit(c, b.dataset.t) })
    const T = document.getElementById("tab")
    const pv = () => { document.getElementById("pv").innerHTML = face(c.face); save() }
    const sel = (obj, key, opts) => `<select data-k="${key}">${Object.entries(opts).map(([k, v]) => `<option value="${k}" ${obj[key] === k ? "selected" : ""}>${v}</option>`).join("")}</select>`
    if (tab === "look") {
      const f = c.face
      T.innerHTML = `<label>الاسم<input data-c="name" value="${esc(c.name)}"></label>
        <label>الباقة<input data-c="pkg" value="${esc(c.pkg)}"></label>
        <label>العينين${sel(f, "eyes", EYES)}</label>
        <label>العلامة${sel(f, "accent", ACCENTS)}</label>
        <label>البق${sel(f, "mouth", MOUTHS)}</label>
        <div class="cols"><label>لون الوش<input type="color" data-k="bg" value="${esc(f.bg)}"></label>
        <label>لون العينين<input type="color" data-k="eyeColor" value="${esc(f.eyeColor)}"></label>
        <label>لون العلامة<input type="color" data-k="accentColor" value="${esc(f.accentColor)}"></label></div>
        <label class="ck"><input type="checkbox" data-b="cheeks" ${f.cheeks ? "checked" : ""}> خدود</label>
        <label class="ck"><input type="checkbox" data-b="lashes" ${f.lashes ? "checked" : ""}> رموش</label>
        <label>وصف الشخصية<textarea data-c="persona" rows="3">${esc(c.persona)}</textarea></label>`
      T.addEventListener("input", (e) => {
        const el = e.target
        if (el.dataset.k) f[el.dataset.k] = el.value
        if (el.dataset.b) f[el.dataset.b] = el.checked
        if (el.dataset.c) c[el.dataset.c] = el.value
        pv()
      })
    }
    if (tab === "voice") {
      loadVoices()
      const list = voices.slice().sort((a, b) => (/^ar/i.test(b.lang) ? 1 : 0) - (/^ar/i.test(a.lang) ? 1 : 0))
      const ps = PRESETS[c.id] || PRESETS.rashid, nAr = rankedAr().length
      T.innerHTML = `<h3>اختار صوت من ٥</h3>
        <div class="presets">${ps.map((p, i) => { const v = presetVoice(p[1]); return `<div class="pre ${c.voice.preset === i ? "on" : ""}"><b>${i + 1}. ${esc(p[0])}</b><span class="small" dir="ltr">${esc(v ? v.name : "")}</span><div class="hrow"><button class="btn sm" data-p="${i}" data-a="hear">اسمع</button><button class="btn sm pri" data-p="${i}" data-a="pick">اختاره</button></div></div>` }).join("")}</div>
        <p class="small">${nAr ? `على الجهاز ده ${nAr} صوت عربي، والخمسة معمولين منهم بنبرة وسرعة مختلفة.` : "مفيش صوت عربي على الجهاز ده. نزّله من الإعدادات: تحويل النص لكلام، وبعدين محرك جوجل، وبعدين العربية."} أكتر صوت طبيعي غالبًا بيبقى من الأصوات اللي بتشتغل بالنت. ولو عايز صوت بشري ١٠٠٪: ولّد المقاطع بصوت بشري وارفعها من «الكلام».</p>
        <details><summary>ضبط بإيدك</summary>
        <p class="small">الأصوات دي اللي على الجهاز نفسه. لو مفيش صوت عربي، نزّله من: الإعدادات ← تحويل النص لكلام ← العربية. ولو عندك مقطع متسجل لإجابة، بيشتغل هو بدل الصوت ده.</p>
        <label>الصوت<select id="vs"><option value="">تلقائي (أول صوت عربي)</option>${list.map((v) => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === c.voice.uri ? "selected" : ""}>${esc(v.name)} · ${esc(v.lang)}</option>`).join("")}</select></label>
        <label>النبرة: <b id="pvv">${c.voice.pitch}</b><input type="range" id="vp" min="0.5" max="2" step="0.05" value="${c.voice.pitch}"></label>
        <label>السرعة: <b id="rvv">${c.voice.rate}</b><input type="range" id="vr" min="0.6" max="1.6" step="0.05" value="${c.voice.rate}"></label>
        <div class="hrow"><button class="btn pri" id="vt">اسمعه</button></div>
        <p class="small">${voices.length ? (arVoices().length ? "" : "مفيش صوت عربي على الجهاز ده.") : "الجهاز ده مش مديني أصوات. جرب على التابلت."}</p>
        </details>
        <p class="small"><b>للي هيسجّل بصوته:</b> ${esc(c.direction)}</p>`
      T.querySelector(".presets").addEventListener("click", (e) => {
        const b = e.target.closest("button[data-p]"); if (!b) return
        const p = ps[+b.dataset.p], v = presetVoice(p[1])
        const trial = { ...c, voice: { uri: v ? v.voiceURI : "", pitch: p[2], rate: p[3] } }
        if (b.dataset.a === "hear") speak(trial, c.qa[0] ? c.qa[0].a : c.name)
        if (b.dataset.a === "pick") { c.voice = { ...trial.voice, preset: +b.dataset.p }; save(); edit(c, "voice") }
      })
      document.getElementById("vs").onchange = (e) => { c.voice.uri = e.target.value; save() }
      document.getElementById("vp").oninput = (e) => { c.voice.pitch = +e.target.value; document.getElementById("pvv").textContent = e.target.value; save() }
      document.getElementById("vr").oninput = (e) => { c.voice.rate = +e.target.value; document.getElementById("rvv").textContent = e.target.value; save() }
      document.getElementById("vt").onclick = () => speak(c, c.qa[0] ? c.qa[0].a : c.name)
    }
    if (tab === "qa") renderQA(c, T)
    if (tab === "hooks") {
      T.innerHTML = `<p class="small">الجمل اللي بتظهر لوحدها كل ٣٠ ثانية علشان تشد اللي معدي. سطر لكل جملة.</p>
        <textarea id="hk" rows="7">${esc(c.hooks.join("\n"))}</textarea>
        <label class="ck"><input type="checkbox" id="iv" ${S.idleVoice ? "checked" : ""}> يقولها بصوت كمان (للأربعة)</label>`
      document.getElementById("hk").oninput = (e) => { c.hooks = e.target.value.split("\n").map((s) => s.trim()).filter(Boolean); save() }
      document.getElementById("iv").onchange = (e) => { S.idleVoice = e.target.checked; save() }
    }
    if (tab === "set") {
      T.innerHTML = `<h3>وضع المعرض</h3><p class="small">التابلت يفتح على ${esc(c.name)} على طول، من غير زرار رجوع. للخروج: اضغط ٣ ثواني على الاسم اللي فوق.</p>
        <div class="hrow"><button class="btn pri" id="ko">شغّل وضع المعرض على ${esc(c.name)}</button></div>
        <h3>نسخة احتياطية</h3><p class="small">تنزّل ملف فيه كل التعديلات والأصوات، وتقدر ترجعه على أي تابلت تاني.</p>
        <div class="hrow"><button class="btn" id="ex">نزّل نسخة</button><label class="btn">رجّع نسخة<input type="file" id="im" accept=".json,application/json" hidden></label></div>
        <h3>رجوع للأصل</h3><p class="small">${esc(c.name)} يرجع زي ما كان أول مرة (الشكل والصوت والكلام). المقاطع المتسجلة بتفضل.</p>
        <div class="hrow"><button class="btn" id="rs">رجّع ${esc(c.name)} للأصل</button></div>
        ${c.fill && c.fill.length ? `<h3>محتاج من خالد</h3><ul>${c.fill.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
        <p class="small" id="msg"></p>`
      document.getElementById("ko").onclick = () => { S.kiosk = c.id; save(); location.hash = "talk-" + c.id }
      document.getElementById("ex").onclick = exportAll
      document.getElementById("im").onchange = (e) => e.target.files[0] && importAll(e.target.files[0])
      document.getElementById("rs").onclick = () => modal(`<h3>متأكد؟</h3><p>تعديلات ${esc(c.name)} هتروح.</p><div class="hrow"><button class="btn pri" data-a="y">أيوه رجّعه</button><button class="btn" data-a="n">لأ</button></div>`, (a) => {
        if (a !== "y") return
        const d = clone(D.chars.find((x) => x.id === c.id)); const i = S.chars.findIndex((x) => x.id === c.id); S.chars[i] = d; save(); edit(d, "set")
      })
    }
  }

  function renderQA(c, T) {
    T.innerHTML = `<p class="small">كل سؤال ليه إجابة، وكلمات بيفهم منها العميل بيسأل عن إيه، ومقطع صوت لو عايز. المقطع: سجّله هنا أو ارفعه من الموبايل.</p>
      <div class="bulk"><b>ارفع أصوات كتير مرة واحدة</b><p class="small">اختار الملفات كلها مع بعض. كل ملف بيروح للإجابة اللي رقمها في اسمه: ملف اسمه ٣ أو فيه ٠٣ بيروح للسؤال التالت. أو سمّيه باسم الملف المكتوب تحت كل سؤال.</p>
      <label class="btn pri">اختار الملفات<input type="file" id="bulk" accept="audio/*" multiple hidden></label><p class="small" id="bmsg"></p></div>
      <input id="qf" placeholder="دوّر في الأسئلة (${c.qa.length})" autocomplete="off">
      <div id="ql">${c.qa.map((x, i) => `<div class="qa" data-i="${i}" data-s="${esc(norm(x.q + " " + x.a))}">
        <label>السؤال<input data-f="q" value="${esc(x.q)}"></label>
        <label>الإجابة<textarea data-f="a" rows="3">${esc(x.a)}</textarea></label>
        <label>كلمات بيفهم منها (بينهم فاصلة)<input data-f="kw" value="${esc((x.kw || []).join("، "))}"></label>
        <p class="small fname">${i + 1}. اسم الملف:</p><p class="small fname" dir="ltr">${esc(x.id)}</p>
        <div class="hrow aud"><span class="small">${audioSet.has(x.id) ? "فيه مقطع صوت" : "مفيش مقطع، بيستخدم الصوت الآلي"}</span>
          <button class="btn sm" data-a="play">اسمع</button><button class="btn sm" data-a="rec">سجّل</button>
          <label class="btn sm">ارفع مقطع<input type="file" accept="audio/*" data-a="up" hidden></label>
          ${audioSet.has(x.id) ? `<button class="btn sm" data-a="delaud">امسح المقطع</button>` : ""}</div>
        <div class="hrow"><button class="btn sm" data-a="up1" ${i === 0 ? "disabled" : ""}>لفوق</button><button class="btn sm" data-a="dn1" ${i === c.qa.length - 1 ? "disabled" : ""}>لتحت</button><button class="btn sm warn" data-a="del">امسح السؤال</button></div></div>`).join("")}</div>
      <div class="hrow"><button class="btn pri" id="add">ضيف سؤال</button></div>`
    const ql = document.getElementById("ql")
    document.getElementById("qf").oninput = (e) => { const t = norm(e.target.value); ql.querySelectorAll(".qa").forEach((b) => { b.hidden = !!t && !b.dataset.s.includes(t) }) }
    document.getElementById("bulk").onchange = async (e) => {
      const files = Array.from(e.target.files || []), done = [], miss = []
      for (const f of files) {
        const base = norm(f.name.replace(/\.[^.]+$/, ""))
        let x = c.qa.find((q) => norm(q.id) === base)
        if (!x) { const m = base.match(/(\d+)(?!.*\d)/); if (m) x = c.qa[+m[1] - 1] }
        if (x) { await setAudio(x.id, f); audioSet.add(x.id); done.push(c.qa.indexOf(x) + 1) } else miss.push(f.name)
      }
      renderQA(c, T)
      const bm = document.getElementById("bmsg")
      if (bm) bm.textContent = `اتركب ${done.length} مقطع` + (done.length ? ` على الأسئلة: ${done.sort((a, b) => a - b).join("، ")}.` : ".") + (miss.length ? ` وفيه ${miss.length} ملف ما عرفتش أوديهم فين (مفيش رقم في الاسم).` : "")
    }
    ql.addEventListener("input", (e) => {
      const box = e.target.closest(".qa"); if (!box || !e.target.dataset.f) return
      const x = c.qa[+box.dataset.i], f = e.target.dataset.f
      x[f] = f === "kw" ? e.target.value.split(/[,،]/).map((s) => s.trim()).filter(Boolean) : e.target.value
      save()
    })
    ql.addEventListener("change", async (e) => {
      if (e.target.dataset.a !== "up" || !e.target.files[0]) return
      const x = c.qa[+e.target.closest(".qa").dataset.i]
      await setAudio(x.id, e.target.files[0]); audioSet.add(x.id); renderQA(c, T)
    })
    ql.addEventListener("click", async (e) => {
      const b = e.target.closest("button[data-a]"); if (!b) return
      const i = +b.closest(".qa").dataset.i, x = c.qa[i], a = b.dataset.a
      if (a === "play") speak(c, x.a, x.id)
      if (a === "rec") recordFor(c, x, () => renderQA(c, T))
      if (a === "delaud") { await delAudio(x.id); audioSet.delete(x.id); renderQA(c, T) }
      if (a === "up1" && i > 0) { c.qa.splice(i - 1, 0, c.qa.splice(i, 1)[0]); save(); renderQA(c, T) }
      if (a === "dn1" && i < c.qa.length - 1) { c.qa.splice(i + 1, 0, c.qa.splice(i, 1)[0]); save(); renderQA(c, T) }
      if (a === "del") modal(`<h3>تمسح السؤال ده؟</h3><p>«${esc(x.q)}»</p><div class="hrow"><button class="btn pri" data-a="y">امسح</button><button class="btn" data-a="n">لأ</button></div>`, async (r) => {
        if (r !== "y") return
        c.qa.splice(i, 1); await delAudio(x.id); audioSet.delete(x.id); save(); renderQA(c, T)
      })
    })
    document.getElementById("add").onclick = () => { c.qa.push({ id: c.id + "-" + Date.now().toString(36), q: "سؤال جديد", a: "", kw: [] }); save(); renderQA(c, T); const l = ql.lastElementChild; if (l) l.scrollIntoView() }
  }

  async function recordFor(c, x, done) {
    if (!navigator.mediaDevices || !window.MediaRecorder) return modal(`<h3>التسجيل مش متاح هنا</h3><p>ارفع مقطع من الموبايل بدل كده.</p><div class="hrow"><button class="btn" data-a="x">تمام</button></div>`, () => {})
    let stream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch (e) {
      return modal(`<h3>محتاج إذن الميكروفون</h3><p>اسمح للتطبيق بالميكروفون من إعدادات المتصفح وجرب تاني.</p><div class="hrow"><button class="btn" data-a="x">تمام</button></div>`, () => {})
    }
    const chunks = [], mr = new MediaRecorder(stream)
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop())
      if (!chunks.length) return
      await setAudio(x.id, new Blob(chunks, { type: mr.mimeType || "audio/webm" })); audioSet.add(x.id); done()
    }
    modal(`<h3 class="recdot">بيسجّل…</h3><p>اقرا الإجابة دي بصوت ${esc(c.name)}:</p><p class="bubble sm">${esc(x.a)}</p><div class="hrow"><button class="btn pri" data-a="stop">خلصت</button><button class="btn" data-a="cancel">إلغاء</button></div>`, (a) => {
      if (a === "cancel") chunks.length = 0
      try { mr.stop() } catch (e) {}
    })
    mr.start()
  }

  const toDataURL = (b) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b) })
  async function exportAll() {
    const audio = {}
    for (const k of audioSet) { const b = await getAudio(k); if (b) audio[k] = await toDataURL(b) }
    const blob = new Blob([JSON.stringify({ app: "raq-family", v: 1, state: S, audio })], { type: "application/json" })
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "عيلة-راق-نسخة.json"; document.body.appendChild(a); a.click(); a.remove()
    const m = document.getElementById("msg"); if (m) m.textContent = "النسخة اتنزلت في التنزيلات."
  }
  function fromDataURL(u) {
    const [h, data] = String(u).split(",")
    const mime = (h.match(/data:([^;]+)/) || [])[1] || "audio/webm"
    const bin = atob(data || ""), arr = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
    return new Blob([arr], { type: mime })
  }
  async function importAll(file) {
    const m = document.getElementById("msg")
    try {
      const d = JSON.parse(await file.text())
      if (d.app !== "raq-family" || !d.state || !d.state.chars) throw new Error()
      S = d.state
      for (const [k, u] of Object.entries(d.audio || {})) { const b = fromDataURL(u); await setAudio(k, b); audioSet.add(k) }
      save(); if (m) m.textContent = "النسخة رجعت."
      setTimeout(() => { location.hash = "home"; route() }, 600)
    } catch (e) { if (m) m.textContent = "الملف ده مش نسخة من عيلة راق." }
  }

  load().then(() => { route(); addEventListener("hashchange", route) })
  if ("serviceWorker" in navigator) { try { navigator.serviceWorker.register("/family/sw.js", { scope: "/family/" }).catch(() => {}) } catch (e) {} }
})()
