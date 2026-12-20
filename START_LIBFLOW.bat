@echo off
setlocal
pushd "%~dp0" || exit /b 1
call "%~dp0CHECK_REQUIREMENTS.bat"
if errorlevel 1 goto :failed
if not exist "node_modules\.bin\concurrently.cmd" (
  echo Dependencies are missing. Run npm ci from this project folder.
  goto :failed
)
if not exist "backend\.env.local" if not exist "backend\.env" (
  echo Backend environment file is missing. See START_HERE.md and INSTALL_WINDOWS.md.
  goto :failed
)
if not exist "frontend\.env.local" if not exist "frontend\.env" (
  echo Frontend environment file is absent. The default development proxy will be used.
)
echo Starting LibFlow 360. Open http://localhost:5173 when Vite is ready.
echo Press Ctrl+C to stop the development servers.
call npm run dev
set "LIBFLOW_EXIT=%ERRORLEVEL%"
if not "%LIBFLOW_EXIT%"=="0" (
  echo LibFlow 360 stopped with an error. See TROUBLESHOOTING.md.
  pause
)
popd
exit /b %LIBFLOW_EXIT%
:failed
echo Complete the setup in START_HERE.md, then run this file again.
pause
popd
exit /b 1
