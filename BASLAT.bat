@echo off
chcp 65001 >nul
title AI Finance Agent - Baslatici (100%% Ucretsiz Mod)
set "ROOT=%~dp0"
set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"

echo ============================================================
echo   AI Finance Agent baslatiliyor (100%% Ucretsiz Egitim Modu)
echo   Backend : http://127.0.0.1:8000
echo   Frontend: http://localhost:3000
echo ============================================================

start "AI Finance Backend (FastAPI)" cmd /k "cd /d "%ROOT%services\ai-backend" && ".venv\Scripts\uvicorn.exe" app.main:app --host 127.0.0.1 --port 8000 --reload"
timeout /t 3 /nobreak >nul
start "AI Finance Frontend (Next.js)" cmd /k "set PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH% && cd /d "%ROOT%apps\web" && npm.cmd run dev"

echo Tarayici 5 saniye icinde acilacak: http://localhost:3000
timeout /t 5 /nobreak >nul
start http://localhost:3000
