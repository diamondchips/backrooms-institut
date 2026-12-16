@echo off
rem Doppelklick: startet den Spielserver und oeffnet das Spiel im Browser. Fenster schliessen = Server beenden.
start "" cmd /c "timeout /t 1 >nul & start http://localhost:8090/"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Port 8090
