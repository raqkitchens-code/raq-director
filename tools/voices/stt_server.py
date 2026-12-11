"""
خادم السماع لمحطة عيلة راق: بيحوّل كلام الميكروفون لنص على اللابتوب نفسه، من غير نت.

بيستخدم نموذج «ويسبر» المفتوح (نسخة faster-whisper، رخصة MIT).
المحطة بتكلمه على العنوان ده بس: http://127.0.0.1:8021
النت محتاجينه أول مرة بس عشان ينزل النموذج.

التشغيل:
    python stt_server.py            (النموذج «small»: سريع)
    python stt_server.py medium     (أدق في المصري، وأبطأ)
"""
import io
import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST, PORT = "127.0.0.1", 8021
SIZE = sys.argv[1] if len(sys.argv) > 1 else "small"

try:
    from faster_whisper import WhisperModel
except ImportError:
    sys.exit("نموذج السماع مش متسطب. شغّل أداة التسطيب الأول (اقرا README في الفولدر ده).")

print(f"بيحمّل نموذج السماع ({SIZE})... أول مرة بتاخد وقت.")
model = WhisperModel(SIZE, device="auto", compute_type="int8")
lock = threading.Lock()
# كلمات بتساعد النموذج يكتب أسامي راق صح
HINT = "رشيد، لمعة، وقار، الأسطى، راق، الرشيدة، تألق، الملكية، مصنعك راق، كونتر، إم دي إف، بلوم، سيمات، مفصلات، مجر، ضلف، رخامة، معاينة، ضمان."


def transcribe(wav_bytes):
    with lock:
        segs, _ = model.transcribe(io.BytesIO(wav_bytes), language="ar", beam_size=3, vad_filter=True, initial_prompt=HINT)
        return " ".join(s.text.strip() for s in segs).strip()


class H(BaseHTTPRequestHandler):
    def _send(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json; charset=utf-8")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            return self._send(200, {"ok": True, "model": SIZE})
        self._send(404, {})

    def do_POST(self):
        if self.path != "/stt":
            return self._send(404, {})
        n = int(self.headers.get("content-length", 0))
        if n <= 44 or n > 8_000_000:
            return self._send(400, {"text": ""})
        try:
            text = transcribe(self.rfile.read(n))
        except Exception as e:  # noqa: BLE001
            print("غلط في السماع:", e)
            return self._send(500, {"text": ""})
        self._send(200, {"text": text})

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    print(f"خادم السماع شغال على http://{HOST}:{PORT}")
    ThreadingHTTPServer((HOST, PORT), H).serve_forever()
