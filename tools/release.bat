@echo off
chcp 65001 >nul
cd /d "%~dp0"
node release.js %*
if errorlevel 1 (
  echo.
  echo 发布失败。
  exit /b 1
)
echo.
echo 发布成功。
exit /b 0
