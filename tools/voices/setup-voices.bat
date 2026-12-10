@echo off
chcp 65001 >nul
echo تسطيب نموذج الصوت المصري (مرة واحدة بس، ومحتاج نت)...
cd /d %~dp0
python -m venv .venv || goto :err
call .venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r requirements.txt || goto :err
echo خلص التسطيب.
pause
exit /b 0
:err
echo حصلت مشكلة في التسطيب. اتأكد إن بايثون متسطب.
pause
exit /b 1
