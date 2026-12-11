@echo off
setlocal
cd /d "%~dp0"
set "BACKEND=%CD%\backend"
set "OLD_BACKEND=%USERPROFILE%\Documents\Seoulution-integration\backend"
set "PYTHONUNBUFFERED=1"
if exist "%USERPROFILE%\Documents\Seoulution-local-ocr\packages\tesserocr" set "PYTHONPATH=%USERPROFILE%\Documents\Seoulution-local-ocr\packages;%PYTHONPATH%"
if not exist "%BACKEND%\.env" if exist "%OLD_BACKEND%\.env" if not defined SEOULUTION_ENV_FILE set "SEOULUTION_ENV_FILE=%OLD_BACKEND%\.env"
set "RUNTIME=%BACKEND%\.venv\Scripts\python.exe"
if exist "%RUNTIME%" goto check
set "SCENE_PY=%USERPROFILE%\Documents\Seoulution-scene-1209\runtime\Scripts\python.exe"
if exist "%SCENE_PY%" (
  "%SCENE_PY%" -c "import fastapi, uvicorn, httpx, PIL, rapidocr, onnxruntime, tesserocr" >nul 2>&1
  if not errorlevel 1 goto scene
)
if exist "%OLD_BACKEND%\.venv\Scripts\python.exe" (
  "%OLD_BACKEND%\.venv\Scripts\python.exe" -c "import fastapi, uvicorn, httpx, PIL, rapidocr, onnxruntime, tesserocr" >nul 2>&1
  if not errorlevel 1 goto previous
)
where py >nul 2>&1
if errorlevel 1 goto pythonpath
py -3.11 -m venv "%BACKEND%\.venv" || py -3 -m venv "%BACKEND%\.venv"
if errorlevel 1 goto fail
goto install
:pythonpath
python -m venv "%BACKEND%\.venv"
if errorlevel 1 goto fail
:install
"%RUNTIME%" -m pip install -r "%BACKEND%\requirements.txt"
if errorlevel 1 goto fail
goto serve
:scene
set "RUNTIME=%SCENE_PY%"
goto serve
:previous
set "RUNTIME=%OLD_BACKEND%\.venv\Scripts\python.exe"
goto serve
:check
"%RUNTIME%" -c "import fastapi, uvicorn, httpx, PIL, rapidocr, onnxruntime, tesserocr" >nul 2>&1
if errorlevel 1 goto install
:serve
echo Seoulution v2 - keep this window open while testing on your phone.
"%RUNTIME%" "%BACKEND%\run.py" --lan --port 4198
if errorlevel 1 goto fail
exit /b 0
:fail
echo Seoulution could not start. Check the message above. Python 3.11 or later is required.
pause
exit /b 1
