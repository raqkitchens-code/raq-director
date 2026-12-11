// صفحة التحكم في محطة عيلة راق: بتسمع، بتوزع الصوت على سماعة كل روبوت، وبتنوّر نوره وهو بيتكلم.
"use strict"
;(() => {
  const $ = (s) => document.querySelector(s)
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])
  const api = async (path, body) => {
    const r = await fetch(path, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, pin: S.pin }) })
    return r
  }
  const S = { chars: [], sel: "rashid", pin: sessionStorage.getItem("raq-pin") || "", owner: false, robots: {}, voices: [], outs: [], speaking: 0, stopFlag: 0 }
  const LS = (k, v) => (v === undefined ? JSON.parse(localStorage.getItem("raq-hub-" + k) || "null") : localStorage.setItem("raq-hub-" + k, JSON.stringify(v)))

  // ---------- الصوت لكل روبوت ----------
  const R = {} // id -> { ctx, analyser, src, level, queue }
  async function robotAudio(id) {
    if (R[id]?.ctx) return R[id]
    const ctx = new AudioContext()
    const sink = LS("sink-" + id)
    if (sink && ctx.setSinkId) { try { await ctx.setSinkId(sink) } catch { /* السماعة اتشالت: يفضل على السماعة العادية */ } }
    const analyser = ctx.createAnalyser(); analyser.fftSize = 512
    analyser.connect(ctx.destination)
    R[id] = { ctx, analyser, src: null, level: 0 }
    return R[id]
  }
  async function setSink(id, deviceId) {
    LS("sink-" + id, deviceId)
    const r = await robotAudio(id)
    if (r.ctx.setSinkId) await r.ctx.setSinkId(deviceId || "")
  }
  function playBuffer(id, arrayBuf) {
    return new Promise(async (done) => {
      const r = await robotAudio(id)
      if (r.ctx.state === "suspended") await r.ctx.resume()
      let buf
      try { buf = await r.ctx.decodeAudioData(arrayBuf) } catch { return done(false) }
      const src = r.ctx.createBufferSource(); src.buffer = buf; src.connect(r.analyser)
      r.src = src; S.speaking++; pauseMic()
      src.onended = () => { r.src = null; S.speaking--; resumeMic(); done(true) }
      src.start()
    })
  }
  function deviceSpeak(id, say) {
    // آخر حل: صوت الجهاز. مش بيتوزع على سماعة الروبوت، والنور بيتحرك تقريبًا.
    return new Promise((done) => {
      if (!window.speechSynthesis) return done(false)
      const u = new SpeechSynthesisUtterance(say); u.lang = "ar-EG"
      const v = S.robots[id] || {}; u.rate = v.speed || 1
      const r = R[id] || (R[id] = { level: 0 })
      r.fake = true; S.speaking++; pauseMic()
      u.onend = u.onerror = () => { r.fake = false; S.speaking--; resumeMic(); done(true) }
      speechSynthesis.speak(u)
    })
  }
  async function speak(res) {
    const id = res.char
    const my = S.stopFlag
    if (res.clip) {
      const a = await fetch(res.clip).then((x) => (x.ok ? x.arrayBuffer() : null)).catch(() => null)
      if (a && my === S.stopFlag) return playBuffer(id, a)
    }
    const t = await api("/api/tts", { char: id, say: res.say }).catch(() => null)
    if (my !== S.stopFlag) return
    if (t && t.status === 200) return playBuffer(id, await t.arrayBuffer())
    tileNote(id, "صوت الجهاز (مفيش نموذج صوت شغال)")
    return deviceSpeak(id, res.say)
  }
  function stopAll() {
    S.stopFlag++
    Object.values(R).forEach((r) => { try { r.src?.stop() } catch { /* خلص خلاص */ } })
    speechSynthesis?.cancel()
    sceneStop = true
  }

  // ---------- الأنوار ----------
  let port = null, writer = null
  async function connectSerial() {
    if (!navigator.serial) return alert("المتصفح ده مبيدعمش لوحة الأنوار. استخدم كروم على الكمبيوتر.")
    port = await navigator.serial.requestPort()
    await port.open({ baudRate: 115200 })
    writer = port.writable.getWriter()
    $("#serialState").textContent = "متوصلة ✓"
  }
  const enc = new TextEncoder()
  let lastSent = {}
  function lights() {
    S.chars.forEach((c, i) => {
      const r = R[c.id]
      let lvl = 0
      if (r?.analyser && r.src) {
        const a = new Uint8Array(r.analyser.fftSize); r.analyser.getByteTimeDomainData(a)
        let sum = 0; for (const v of a) sum += (v - 128) * (v - 128)
        lvl = Math.min(1, Math.sqrt(sum / a.length) / 40)
      } else if (r?.fake) lvl = 0.4 + 0.4 * Math.abs(Math.sin(performance.now() / 120))
      if (r) r.level = r.level * 0.6 + lvl * 0.4
      const L = r ? r.level : 0
      const lamp = document.getElementById("lamp-" + c.id)
      if (lamp) { lamp.style.background = L > 0.03 ? `rgba(255,195,77,${0.35 + L * 0.65})` : "#e5e0d8"; lamp.style.boxShadow = L > 0.03 ? `0 0 ${10 + L * 40}px ${L * 18}px rgba(255,195,77,.6)` : "none" }
      const v = Math.round(L * 255)
      if (writer && Math.abs((lastSent[i] ?? -1) - v) > 6) { lastSent[i] = v; writer.write(enc.encode(`L ${i} ${v}\n`)).catch(() => {}) }
    })
    requestAnimationFrame(lights)
  }

  // ---------- الميكروفون ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition
  let rec = null, listening = false, wantListen = false
  // ---------- السماع على اللابتوب نفسه (من غير نت) ----------
  const L = { ctx: null, stream: null, node: null, buf: [], on: false, talking: false, silence: 0, len: 0 }
  function wav16(chunks, rate) {
    const n = chunks.reduce((a, c) => a + c.length, 0)
    const dv = new DataView(new ArrayBuffer(44 + n * 2))
    const w = (o, t) => [...t].forEach((ch, i) => dv.setUint8(o + i, ch.charCodeAt(0)))
    w(0, "RIFF"); dv.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true)
    dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, "data"); dv.setUint32(40, n * 2, true)
    let o = 44
    for (const c of chunks) for (let i = 0; i < c.length; i++, o += 2) dv.setInt16(o, Math.max(-1, Math.min(1, c[i])) * 0x7fff, true)
    return new Blob([dv], { type: "audio/wav" })
  }
  async function localStart() {
    if (L.on) return
    L.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    L.ctx = new AudioContext({ sampleRate: 16000 })
    const src = L.ctx.createMediaStreamSource(L.stream)
    L.node = L.ctx.createScriptProcessor(4096, 1, 1)
    src.connect(L.node); L.node.connect(L.ctx.destination)
    L.on = true; listening = true; $("#mic").classList.add("on"); $("#heard").textContent = "سامعك…"
    const step = 4096 / L.ctx.sampleRate
    L.node.onaudioprocess = (e) => {
      if (S.speaking) { L.talking = false; L.buf = []; return } // مش بيسمع نفسه
      const d = new Float32Array(e.inputBuffer.getChannelData(0))
      let sum = 0; for (const v of d) sum += v * v
      const loud = Math.sqrt(sum / d.length) > 0.015
      if (loud) { L.talking = true; L.silence = 0 }
      if (L.talking) { L.buf.push(d); L.len += step; if (!loud) L.silence += step }
      if (L.talking && (L.silence > 0.8 || L.len > 12)) {
        const chunks = L.buf; L.buf = []; L.talking = false; L.silence = 0; L.len = 0
        if (!$("#always").checked) localStop()
        sendSpeech(wav16(chunks, L.ctx?.sampleRate || 16000))
      }
    }
  }
  function localStop() {
    L.on = false; listening = false; $("#mic").classList.remove("on")
    try { L.node?.disconnect(); L.stream?.getTracks().forEach((t) => t.stop()); L.ctx?.close() } catch { /* مقفول */ }
    L.ctx = null
  }
  async function sendSpeech(blob) {
    $("#heard").textContent = "بفهم الكلام…"
    const r = await fetch("/api/stt", { method: "POST", headers: { "content-type": "audio/wav" }, body: blob }).then((x) => x.json()).catch(() => ({ text: "" }))
    $("#heard").textContent = r.text || "مسمعتش كويس، قول تاني."
    if (r.text && r.text.trim().length > 1) handle(r.text.trim())
  }
  const useLocal = () => S.state?.stt === "local"

  function startMic() {
    if (useLocal()) return localStart().catch(() => alert("الميكروفون مش متاح."))
    if (!SR) return alert("الميكروفون بالكلام محتاج كروم.")
    if (listening) return
    rec = new SR(); rec.lang = "ar-EG"; rec.interimResults = true; rec.continuous = $("#always").checked
    rec.onresult = (e) => {
      let fin = "", tmp = ""
      for (let i = e.resultIndex; i < e.results.length; i++) (e.results[i].isFinal ? (fin += e.results[i][0].transcript) : (tmp += e.results[i][0].transcript))
      $("#heard").textContent = tmp || fin
      if (fin.trim()) handle(fin.trim())
    }
    rec.onend = () => { listening = false; $("#mic").classList.remove("on"); if (wantListen && $("#always").checked && !S.speaking) setTimeout(startMic, 300) }
    rec.onerror = () => {}
    rec.start(); listening = true; $("#mic").classList.add("on")
  }
  function stopMic() { wantListen = false; if (L.on) return localStop(); try { rec?.stop() } catch { /* مقفول */ } }
  function pauseMic() { if (L.on) return; if (listening) { try { rec.abort() } catch { /* مقفول */ } } }
  function resumeMic() { if (L.on) return; if (!S.speaking && wantListen && $("#always").checked) setTimeout(startMic, 400) }

  // ---------- فهم الكلام ----------
  const nameOf = (id) => S.chars.find((c) => c.id === id)?.name || id
  async function handle(text) {
    const r = await api("/api/ask", { char: whoLocal(text) || S.sel, text }).then((x) => x.json())
    if (r.command === "stop") return stopAll()
    if (r.command === "introduce") return introduce()
    if (r.command === "dialog") return runDialog(r.char, r.with, r.topic)
    if (r.command === "teach") showPending(r.pending)
    if (r.command === "saved" || r.command === "cancelled") showPending(null)
    select(r.char)
    log(text, r)
    await speak(r)
  }
  const NAMES = { rashid: ["رشيد"], lamaa: ["لمعه", "لمعة"], waqar: ["وقار"], osta: ["الاسطى", "الأسطى", "اسطى", "الاسطي"] }
  function whoLocal(t) { for (const [id, ws] of Object.entries(NAMES)) if (ws.some((w) => t.includes(w))) return id; return null }
  async function introduce() {
    const my = S.stopFlag
    for (const c of S.chars) {
      if (my !== S.stopFlag) break
      const r = await api("/api/say", { char: c.id, text: c.hooks?.[0] || `أنا ${c.name}` }).then((x) => x.json())
      select(c.id); log("عرّفوا نفسكم", r); await speak(r)
    }
  }
  async function runDialog(a, b, topic) {
    if (!S.owner) return alert("الحوار الارتجالي محتاج وضع المدير.")
    $("#status").textContent = "بيحضّروا الحوار…"
    const lines = await api("/api/dialog", { a, b, topic, turns: 4 }).then((x) => x.json()).catch(() => [])
    $("#status").textContent = statusText()
    if (!Array.isArray(lines) || !lines.length) return alert("الحوار الارتجالي محتاج العقل الذكي يكون متوصل.")
    const my = S.stopFlag
    for (const l of lines) { if (my !== S.stopFlag) break; select(l.char); log("حوار", l); await speak(l) }
  }

  // ---------- المشهد ----------
  let sceneStop = false
  const SCRIPT_NAMES = { "رشيد": "rashid", "لمعة": "lamaa", "لمعه": "lamaa", "وقار": "waqar", "الأسطى": "osta", "الاسطى": "osta", "خالد": "khaled" }
  function waitKey() { return new Promise((ok) => { const f = (e) => { if (e.type === "click" || e.code === "Space") { e.preventDefault(); removeEventListener("keydown", f); $("#cue").removeEventListener("click", f); ok() } }; addEventListener("keydown", f); $("#cue").addEventListener("click", f) }) }
  async function playScene() {
    sceneStop = false
    const lines = $("#script").value.split("\n").map((l) => l.trim()).filter(Boolean)
    for (const l of lines) {
      if (sceneStop) break
      const m = l.match(/^([^:：]+)[:：]\s*(.+)$/); if (!m) continue
      const id = SCRIPT_NAMES[m[1].trim()]
      if (!id) continue
      if (id === "khaled") { $("#cue").hidden = false; $("#cue").textContent = "إنت: " + m[2] + "  (دوس مسافة بعد ما تقولها)"; await waitKey(); $("#cue").hidden = true; continue }
      const r = await api("/api/say", { char: id, text: m[2] }).then((x) => x.json())
      select(id); await speak(r)
      await new Promise((ok) => setTimeout(ok, 350))
    }
    $("#cue").hidden = true
  }

  // ---------- اختبار النطق ----------
  let pron = { sentences: [], marks: {} }
  async function loadPron() {
    const d = await api("/api/pron-test").then((x) => x.json())
    pron.sentences = d.sentences
    renderPron()
  }
  function renderPron() {
    const id = $("#pronChar").value
    const marks = pron.marks[id] || (pron.marks[id] = {})
    $("#pronList").innerHTML = pron.sentences.map((s, i) => `<li class="${marks[i] === true ? "ok" : marks[i] === false ? "bad" : ""}"><button data-play="${i}">▶</button><span>${esc(s)}</span><button data-ok="${i}">مصري سليم</button><button data-bad="${i}">غلط</button></li>`).join("")
    const ok = Object.values(marks).filter((v) => v === true).length
    $("#pronScore").textContent = `${ok} من ${pron.sentences.length}`
  }

  // ---------- الشاشة ----------
  function statusText() {
    const b = S.state?.brain ? "العقل الذكي متوصل" : "العقل الذكي مش متوصل (بنك الإجابات بس)"
    const v = { local: "صوت مصري على الجهاز", "local-off": "خادم الصوت المصري مقفول: صوت الجهاز بس", azure: "أصوات مصرية من النت", "azure-off": "مفتاح الأصوات ناقص: صوت الجهاز بس", none: "صوت الجهاز بس" }[S.state?.voice] || S.state?.voice
    const h = S.state?.stt === "local" ? "السماع على الجهاز" : "السماع من المتصفح"
    const m = S.state?.semantic ? " · البحث بالمعنى" : ""
    return `${b} · ${v} · ${h}${m}${S.owner ? " · وضع المدير" : ""}`
  }
  function tileNote(id, t) { const e = document.getElementById("note-" + id); if (e) e.textContent = t }
  function select(id) { S.sel = id; document.querySelectorAll(".robot").forEach((e) => e.classList.toggle("sel", e.dataset.id === id)) }
  function log(q, r) {
    const src = { bank: r.how === "meaning" ? "من البنك بالمعنى" : "من البنك", brain: "العقل الذكي", trap: "تحويل لخالد", blocked: "اتمنع", fallback: "مش عارف", command: "أمر", script: "مشهد" }[r.source] || r.source
    const li = document.createElement("li")
    li.innerHTML = `<small>${esc(q)}</small><br><b>${esc(nameOf(r.char))}:</b>${esc(r.text)} <small>(${esc(src)})</small>`
    $("#log").prepend(li)
  }
  function showPending(p) { const e = $("#pending"); e.hidden = !p; if (p) e.textContent = `مستني موافقتك: «${p.text}». قول «احفظ» أو «انسى».` }
  function renderRobots() {
    const outOpts = (id) => `<option value="">السماعة العادية</option>` + S.outs.map((o) => `<option value="${esc(o.deviceId)}" ${LS("sink-" + id) === o.deviceId ? "selected" : ""}>${esc(o.label || "سماعة")}</option>`).join("")
    const vOpts = (id) => `<option value="">الصوت الافتراضي</option>` + S.voices.map((v) => `<option ${S.robots[id]?.voice === v ? "selected" : ""}>${esc(v)}</option>`).join("")
    $("#robots").innerHTML = S.chars.map((c) => `<div class="robot ${c.id === S.sel ? "sel" : ""}" data-id="${esc(c.id)}">
      <div class="lamp" id="lamp-${esc(c.id)}"></div><h2>${esc(c.name)}</h2><div class="pkg">${esc(c.pkg)}</div>
      <select data-sink="${esc(c.id)}" title="سماعة الروبوت">${outOpts(c.id)}</select>
      ${S.voices.length ? `<select data-voice="${esc(c.id)}" title="صوته">${vOpts(c.id)}</select>` : ""}
      <div class="rowb"><button data-test="${esc(c.id)}">جرّب صوته</button><button data-forget="${esc(c.id)}">ابدأ من جديد</button></div>
      <div class="tiny" id="note-${esc(c.id)}"></div></div>`).join("")
    ;["dlgA", "dlgB", "pronChar"].forEach((sid, k) => { $("#" + sid).innerHTML = S.chars.map((c, i) => `<option value="${esc(c.id)}" ${(sid === "dlgB" ? i === 1 : i === 0) ? "selected" : ""}>${esc(c.name)}</option>`).join("") })
  }
  function renderLessons() {
    const L = S.state?.lessons || []
    $("#lessons").innerHTML = L.length ? L.map((l, i) => `<li>${esc(nameOf(l.char))}: ${esc(l.text)} ${S.owner ? `<button data-rmlesson="${i}">امسح</button>` : ""}</li>`).join("") : "<li>لسه محدش اتعلم حاجة.</li>"
    const u = S.state?.usage || {}
    $("#brainInfo").innerHTML = `العقل: ${S.state?.brain ? esc(S.state.model) : "مش متوصل"} · ردود جديدة النهارده: ${u.calls || 0}<br>المعلومات من: ${esc(S.state?.knowledgeFrom?.file || "")} نسخة ${esc(S.state?.knowledgeFrom?.version || "")}`
  }
  async function refresh() {
    S.state = await api("/api/state").then((x) => x.json())
    S.chars = S.state.chars; S.robots = S.state.robots || {}
    S.voices = await api("/api/voices").then((x) => x.json()).catch(() => [])
    if (navigator.mediaDevices?.enumerateDevices) S.outs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audiooutput" && d.deviceId !== "default")
    renderRobots(); renderLessons()
    $("#status").textContent = statusText()
  }

  // ---------- الأحداث ----------
  document.addEventListener("click", async (e) => {
    const t = e.target.closest("button,.robot,[data-tab]")
    if (!t) return
    if (t.dataset.tab) { document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b === t)); document.querySelectorAll(".tab").forEach((s) => s.classList.toggle("on", s.id === "tab-" + t.dataset.tab)); if (t.dataset.tab === "pron" && !pron.sentences.length) loadPron(); return }
    if (t.dataset.test) { const c = S.chars.find((x) => x.id === t.dataset.test); const r = await api("/api/say", { char: c.id, text: c.hooks?.[0] || `أنا ${c.name}` }).then((x) => x.json()); return speak(r) }
    if (t.dataset.forget) { await api("/api/forget", { char: t.dataset.forget }); return tileNote(t.dataset.forget, "نسي الكلام اللي فات") }
    if (t.dataset.rmlesson) { await api("/api/lessons/remove", { index: +t.dataset.rmlesson }); return refresh() }
    if (t.dataset.play) { const r = await api("/api/say", { char: $("#pronChar").value, text: pron.sentences[+t.dataset.play] }).then((x) => x.json()); return speak(r) }
    if (t.dataset.ok || t.dataset.bad) { const i = +(t.dataset.ok ?? t.dataset.bad); pron.marks[$("#pronChar").value][i] = !!t.dataset.ok; return renderPron() }
    if (t.classList.contains("robot") && !e.target.closest("select")) return select(t.dataset.id)
  })
  document.addEventListener("change", async (e) => {
    const t = e.target
    if (t.dataset.sink) return setSink(t.dataset.sink, t.value)
    if (t.dataset.voice) { if (!S.owner) { alert("تغيير الصوت محتاج وضع المدير."); return refresh() } await api("/api/robot", { char: t.dataset.voice, set: { voice: t.value } }); return refresh() }
    if (t.id === "pronChar") renderPron()
  })
  $("#mic").addEventListener("click", () => { if (listening) stopMic(); else { wantListen = true; startMic() } })
  addEventListener("keydown", (e) => { if (e.code === "Space" && document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "TEXTAREA" && $("#cue").hidden) { e.preventDefault(); if (!listening) { wantListen = true; startMic() } } })
  $("#typeForm").addEventListener("submit", (e) => { e.preventDefault(); const v = $("#typeIn").value.trim(); if (v) { $("#typeIn").value = ""; handle(v) } })
  $("#stopAll").addEventListener("click", stopAll)
  $("#playScene").addEventListener("click", playScene)
  $("#stopScene").addEventListener("click", stopAll)
  $("#playDialog").addEventListener("click", () => runDialog($("#dlgA").value, $("#dlgB").value, $("#dlgTopic").value))
  $("#serialBtn").addEventListener("click", () => connectSerial().catch((e) => ($("#serialState").textContent = "موصلتش: " + e.message)))
  $("#permBtn").addEventListener("click", async () => { try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach((x) => x.stop()) } catch { /* رفض */ } refresh() })
  $("#ownerBtn").addEventListener("click", async () => {
    S.pin = $("#pin").value.trim()
    const ok = (await api("/api/owner", {}).then((x) => x.json())).ok
    S.owner = ok; $("#ownerState").textContent = ok ? "إنت في وضع المدير ✓" : (S.state?.pinSet ? "كلمة السر غلط" : "لسه مفيش كلمة سر: اكتبها في ملف الإعدادات")
    if (ok) sessionStorage.setItem("raq-pin", S.pin); else S.pin = ""
    $("#status").textContent = statusText(); renderLessons()
  })
  $("#pronSave").addEventListener("click", async () => {
    const r = await api("/api/pron-test", { result: { marks: pron.marks, total: pron.sentences.length } })
    alert(r.ok ? "اتحفظت النتيجة." : "الحفظ محتاج وضع المدير.")
  })

  refresh().then(async () => {
    if (S.pin) { S.owner = (await api("/api/owner", {}).then((x) => x.json())).ok; $("#status").textContent = statusText() }
    requestAnimationFrame(lights)
  })
})()
