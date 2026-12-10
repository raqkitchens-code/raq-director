"""
أداة توليد أصوات عيلة راق (بتشتغل على جهاز المعرض، مع خادم الصوت شغال).

١) عينات للاختيار: ٥ عينات لكل شخصية، كل واحدة بصوت أو سرعة مختلفة:
    python make_voices.py samples
   بتطلع في فولدر hub/clips/_samples/<الشخصية>/  وتسمعهم وتختار من صفحة التحكم.

٢) بنك الإجابات كله بالأصوات اللي اخترتها:
    python make_voices.py bank            (الأسئلة الأساسية بس)
    python make_voices.py bank --all      (الـ ٤٠٠ إجابة)
   كل ملف بيتحفظ باسم رقم السؤال، والمحطة بتلاقيه لوحدها. الملفات اللي اتعملت قبل كده بتتساب.

الكلام بيتعدّل للنطق المصري بنفس قاموس المحطة قبل ما يتقال.
"""
import json
import subprocess
import sys
import urllib.request
from pathlib import Path

HUB = Path(__file__).resolve().parents[2] / "hub"
TTS = "http://127.0.0.1:8020"

# سرعات العينات الخمسة لكل شخصية (الشخصية الهادية أبطأ، والمتحمسة أسرع)
SPEEDS = {"rashid": [0.9, 0.95, 1.0], "lamaa": [1.05, 1.1, 1.15], "waqar": [0.85, 0.9, 0.95], "osta": [1.1, 1.15, 1.2]}
SAMPLE_LINE = {
    "rashid": "أنا رشيد، الباقة الرشيدة. الواد العاقل في العيلة، ومش بتفشخر.",
    "lamaa": "أنا لمعة، باقة تألق. بص في الضلفة كده، شايف نفسك؟",
    "waqar": "أنا وقار، الباقة الملكية. تعالى أحكيلك حكاية الكونتر.",
    "osta": "أنا الأسطى! المكنة شغالة، والشغل على المظبوط.",
}


def node_json(script):
    out = subprocess.run(["node", "--input-type=module", "-e", script], cwd=HUB, capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def load():
    return node_json(
        "import {loadDefaults,speakable,loadLexicon} from './lib/core.mjs';"
        "const D=loadDefaults('../public/family/defaults.js');const lex=loadLexicon('lexicon.json');"
        "console.log(JSON.stringify(D.chars.map(c=>({id:c.id,qa:c.qa.map(x=>({id:x.id,main:!!x.main,say:speakable(x.a,lex),skip:/\\[يملاه/.test(x.a)}))}))))"
    )


def speakable(text):
    return node_json(
        "import {speakable,loadLexicon} from './lib/core.mjs';"
        f"console.log(JSON.stringify(speakable({json.dumps(text)},loadLexicon('lexicon.json'))))"
    )


def get(path):
    with urllib.request.urlopen(TTS + path, timeout=10) as r:
        return json.loads(r.read())


def tts(text, speaker, speed, ref_audio=None, ref_text=None):
    body = {"text": text, "speaker": speaker, "speed": speed}
    if ref_audio:
        # تسجيل صوت حقيقي لشخص موافق: النموذج بيتكلم بنفس نبرته
        body.update(ref_audio=str((HUB / ref_audio).resolve()), ref_text=ref_text or "")
    req = urllib.request.Request(TTS + "/tts", data=json.dumps(body).encode(), headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.read()


def robots():
    cfg = HUB / "config.json"
    if not cfg.exists():
        cfg = HUB / "config.example.json"
    return json.loads(cfg.read_text(encoding="utf-8")).get("robots", {})


def samples():
    speakers = get("/speakers")
    if not speakers:
        sys.exit("خادم الصوت مش مطلع أسماء الأصوات الجاهزة.")
    for i, cid in enumerate(SPEEDS):
        d = HUB / "clips" / "_samples" / cid
        d.mkdir(parents=True, exist_ok=True)
        say = speakable(SAMPLE_LINE[cid])
        # كل شخصية بتاخد مجموعة أصوات مختلفة عن التانية، و٥ عينات من صوتين أو تلاتة بسرعات مختلفة
        pool = speakers[i::4] or speakers
        n = 0
        for sp in pool:
            for spd in SPEEDS[cid]:
                if n == 5:
                    break
                f = d / f"{n + 1}-{sp}-{spd}.wav"
                if not f.exists():
                    f.write_bytes(tts(say, sp, spd))
                print("عينة:", cid, f.name)
                n += 1
    print("خلصت العينات. اسمعهم واختار صوت كل شخصية من صفحة التحكم (الضبط).")


def bank(all_answers):
    rb = robots()
    for c in load():
        r = rb.get(c["id"], {})
        if not r.get("voice") and not r.get("ref_audio"):
            print(f"تنبيه: {c['id']} لسه ملوش صوت مختار، هيتعمل بالصوت الافتراضي.")
        d = HUB / "clips" / c["id"]
        d.mkdir(parents=True, exist_ok=True)
        for x in c["qa"]:
            if x["skip"] or (not all_answers and not x["main"]):
                continue
            f = d / f"{x['id']}.wav"
            if f.exists():
                continue
            f.write_bytes(tts(x["say"], r.get("voice", ""), r.get("speed", 1.0), r.get("ref_audio"), r.get("ref_text")))
            print("اتعمل:", f.relative_to(HUB))
    print("خلص بنك الأصوات.")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "samples":
        samples()
    elif cmd == "bank":
        bank("--all" in sys.argv)
    else:
        print(__doc__)
