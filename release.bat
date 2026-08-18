@echo off
chcp 65001 >nul
cd /d "%~dp0tools"
node release.js %*
if errorlevel 1 (
  echo.
  echo 发布失败。
  pause
  exit /b 1
)
echo.
echo 发布成功。
pause
exit /b 0
