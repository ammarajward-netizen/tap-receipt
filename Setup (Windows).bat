@echo off
rem Double-click this file to set up a new shop.
pushd "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "tools\setup.ps1" -Here
echo.
pause
