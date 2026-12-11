#!/usr/bin/env bash
# تشغيل محطة عيلة راق (وخادم الصوت لو متسطب)
cd "$(dirname "$0")"
if [ -x ../tools/voices/.venv/bin/python ]; then ../tools/voices/.venv/bin/python ../tools/voices/voice_server.py & fi
if [ -x ../tools/voices/.venv/bin/python ]; then ../tools/voices/.venv/bin/python ../tools/voices/stt_server.py & fi
[ -d node_modules ] || npm install
( sleep 2; (command -v open >/dev/null && open http://localhost:8787) || (command -v xdg-open >/dev/null && xdg-open http://localhost:8787) ) &
node server.mjs
