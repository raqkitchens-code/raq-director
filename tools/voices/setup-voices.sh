#!/usr/bin/env bash
# تسطيب نموذج الصوت المصري (مرة واحدة بس، ومحتاج نت)
set -euo pipefail
cd "$(dirname "$0")"
python3 -m venv .venv
. .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
echo "خلص التسطيب."
