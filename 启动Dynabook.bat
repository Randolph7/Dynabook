@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo 需要先安装 Node.js：https://nodejs.org & pause & exit /b 1)
if not exist node_modules (
  echo 首次运行，正在安装依赖...
  call npm install --no-fund --no-audit || (pause & exit /b 1)
)
echo 正在启动 Dynabook（关闭此窗口即退出）...
node server.mjs --open
pause
