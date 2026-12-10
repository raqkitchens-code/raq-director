"""
خادم الصوت المصري المحلي لمحطة عيلة راق.

بيشغّل نموذج الصوت المصري المفتوح (VoiceTut-TTS، رخصة Apache-2.0) على نفس جهاز المعرض،
والمحطة بتكلمه على العنوان ده بس: http://127.0.0.1:8020
مفيش أي حاجة بتطلع للنت وقت التشغيل. النت محتاجينه أول مرة بس عشان ينزل النموذج.

التشغيل:
    python voice_server.py
"""
import io
import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MODEL = "mohammedaly22/VoiceTut-TTS"
HOST, PORT = "127.0.0.1", 8020

try:
    from voicetut_tts import VoiceTutTTS
except ImportError:
    sys.exit("نموذج الصوت مش متسطب. شغّل أداة التسطيب الأول: setup-voices (اقرا README في الفولدر ده).")

print("بيحمّل نموذج الصوت المصري... أول مرة بتاخد وقت.")
tts = VoiceTutTTS.from_pretrained(MODEL)
lock = threading.Lock()


def list_speakers():
    for name in ("list_speakers", "speakers"):
        attr = getattr(tts, name, None)
        if callable(attr):
            return list(attr())
        if isinstance(attr, (list, tuple, dict)):
            return list(attr)
    return []


SPEAKERS = list_speakers()
print("الأصوات الجاهزة:", ", ".join(SPEAKERS) or "مش ظاهرة")


def synth(text, speaker, speed, ref_audio=None, ref_text=None):
    import tempfile, os
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
        out = f.name
    kw = {"output": out, "speed": float(speed or 1.0)}
    if ref_audio:
        kw.update(ref_audio=ref_audio, ref_text=ref_text or "")
    elif speaker:
        kw["speaker"] = speaker
    with lock:
        tts.synthesize(text, **kw)
    with open(out, "rb") as f:
        data = f.read()
    os.unlink(out)
    return data


class H(BaseHTTPRequestHandler):
    def _send(self, code, body=b"", ctype="application/json"):
        self.send_response(code)
        self.send_header("content-type", ctype)
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/speakers":
            return self._send(200, json.dumps(SPEAKERS).encode())
        self._send(404)

    def do_POST(self):
        if self.path != "/tts":
            return self._send(404)
        n = int(self.headers.get("content-length", 0))
        if n > 20000:
            return self._send(413)
        b = json.loads(self.rfile.read(n) or b"{}")
        text = str(b.get("text", ""))[:1200].strip()
        if not text:
            return self._send(400)
        try:
            wav = synth(text, b.get("speaker", ""), b.get("speed", 1.0), b.get("ref_audio"), b.get("ref_text"))
        except Exception as e:  # noqa: BLE001
            print("غلط في توليد الصوت:", e)
            return self._send(500)
        self._send(200, wav, "audio/wav")

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    print(f"خادم الصوت شغال على http://{HOST}:{PORT}")
    ThreadingHTTPServer((HOST, PORT), H).serve_forever()
