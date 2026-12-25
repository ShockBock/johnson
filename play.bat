@echo off
rem Start Project Johnson on Windows
title Project Johnson
cd /d "%~dp0"
py -3 --version >nul 2>nul
if not errorlevel 1 (
    py -3 serve.py %*
    goto done
)
python --version >nul 2>nul
if not errorlevel 1 (
    python serve.py %*
    goto done
)
echo Project Johnson needs Python 3. Get it from https://www.python.org/downloads/ and start this again.
pause
exit /b 1
:done
if errorlevel 1 pause
