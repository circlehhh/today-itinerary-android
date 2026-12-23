@echo off
rem 今日行程表 — 在 Windows 11 上双击启动
chcp 65001 >nul
cd /d "%~dp0."

where node >nul 2>nul
if errorlevel 1 goto nonode

if not exist "node_modules\electron\dist\electron.exe" (
  echo 第一次运行，正在安装依赖，请稍候...
  call npm install
  if errorlevel 1 goto fail
)

if not exist "node_modules\electron\dist\electron.exe" goto fail

start "" /D "%~dp0." "%~dp0node_modules\electron\dist\electron.exe" .
exit /b 0

:nonode
echo 未找到 Node.js。
echo 请先安装 Node.js 22 或更高版本：
echo https://nodejs.org/
echo.
pause
exit /b 1

:fail
echo.
echo 启动失败。可以在此文件夹打开终端，运行 npm start 查看原因。
echo.
pause
exit /b 1
