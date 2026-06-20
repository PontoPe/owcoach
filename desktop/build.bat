@echo off
REM Build OWCoach.exe. Runs from anywhere — it cd's to the repo root itself.
setlocal
cd /d "%~dp0.."
if not exist "ow_pick_helper.html" ( echo Could not find the project root next to the desktop folder. & goto :err )
echo Building in: %CD%
python -m pip install -r desktop\requirements.txt || goto :err

REM 1) generate the app icon (needs Pillow, installed above)
python desktop\make_icon.py
set ICONARG=
if exist "desktop\OWCoach.ico" set ICONARG=--icon "desktop\OWCoach.ico"

REM 2) build the single-file windowed exe
python -m PyInstaller --noconfirm --onefile --windowed --name OWCoach %ICONARG% ^
  --add-data "ow_pick_helper.html;." ^
  --add-data "performance.html;." ^
  --add-data "ow_stats.js;." ^
  --add-data "ow_data.json;." ^
  desktop\app.py || goto :err

REM 3) create / refresh a Desktop shortcut to the built exe (with the icon)
call desktop\make_shortcut.bat

echo.
echo ============================================
echo  Done.  App:       dist\OWCoach.exe
echo  Shortcut:         Desktop\OWCoach.lnk
echo  History saved in: %%LOCALAPPDATA%%\OWCoach
echo ============================================
goto :eof

:err
echo.
echo Build failed. Ensure Python is installed and on PATH.
exit /b 1
