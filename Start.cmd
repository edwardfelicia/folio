@echo off
cd /d "%~dp0"
set "runtime=python"
if exist ".venv\Scripts\python.exe" set "runtime=.venv\Scripts\python.exe"
"%runtime%" server.py --open
if errorlevel 1 pause
