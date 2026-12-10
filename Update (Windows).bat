@echo off
rem Double-click this file (from the NEWLY unpacked folder) to update an existing shop.
cd /d "%~dp0"
set "NEW=%~dp0"
set "NEW=%NEW:~0,-1%"
set "SHOP=%USERPROFILE%\receipt"
echo Which shop do you want to update?
set /p "ASK=Drag the shop's folder into this window and press Enter (just press Enter to use %SHOP%): "
if defined ASK set "SHOP=%ASK%"
set "SHOP=%SHOP:"=%"
if not exist "%SHOP%\tools\update.ps1" (
  echo.
  echo That folder is not a shop ^(it has no tools\update.ps1^). Nothing was changed.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%SHOP%\tools\update.ps1" -From "%NEW%"
echo.
pause
