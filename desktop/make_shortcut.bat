@echo off
REM Create/refresh a Desktop shortcut to dist\OWCoach.exe (with the app icon).
REM Runs from anywhere — cd's to the repo root itself. (Build the exe first.)
cd /d "%~dp0.."
if not exist "dist\OWCoach.exe" (
  echo dist\OWCoach.exe not found — run desktop\build.bat first.
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws=New-Object -ComObject WScript.Shell; $lnk=$ws.CreateShortcut([IO.Path]::Combine([Environment]::GetFolderPath('Desktop'),'OWCoach.lnk')); $lnk.TargetPath=(Resolve-Path 'dist\OWCoach.exe').Path; $lnk.WorkingDirectory=(Resolve-Path 'dist').Path; if(Test-Path 'desktop\OWCoach.ico'){ $lnk.IconLocation=(Resolve-Path 'desktop\OWCoach.ico').Path }; $lnk.Save(); Write-Host ('Shortcut created: ' + [IO.Path]::Combine([Environment]::GetFolderPath('Desktop'),'OWCoach.lnk'))"
