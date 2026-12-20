@echo off
setlocal
pushd "%~dp0" || exit /b 1
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js was not found. Install Node.js 24.x and reopen the terminal.
  goto :failed
)
node -e "const [major,minor]=process.versions.node.split('.').map(Number); process.exit((major===22 && minor>=18) || major>=24 ? 0 : 1)"
if errorlevel 1 (
  echo Unsupported Node.js version. Use Node 22.18+ in the 22 series or Node 24+.
  goto :failed
)
where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo npm was not found. Repair the Node.js installation.
  goto :failed
)
for %%F in ("package.json" "package-lock.json" "frontend\package.json" "backend\package.json" "frontend\.env.example" "backend\.env.example" "frontend\src\main.jsx" "backend\src\server.js" "shared\account-api.js") do (
  if not exist "%%~F" (
    echo Missing required project file %%~F
    goto :failed
  )
)
echo Node.js:
node --version
echo npm:
call npm --version
if errorlevel 1 goto :failed
echo Requirements check passed.
popd
exit /b 0
:failed
popd
exit /b 1
