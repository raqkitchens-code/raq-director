@echo off
chcp 65001 >nul
cd /d %~dp0
if exist ..\tools\voices\.venv\Scripts\python.exe start "صوت عيلة راق" ..\tools\voices\.venv\Scripts\python.exe ..\tools\voices\voice_server.py
if exist ..\tools\voices\.venv\Scripts\python.exe start "سماع عيلة راق" ..\tools\voices\.venv\Scripts\python.exe ..\tools\voices\stt_server.py
if not exist node_modules call npm install
start "" http://localhost:8787
node server.mjs
