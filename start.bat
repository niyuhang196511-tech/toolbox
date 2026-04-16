@echo off
:: 启动服务（适用于 Windows CMD / PowerShell）
cd /d "%~dp0"
.\node_modules\.bin\tsx server\index.ts
