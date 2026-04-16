@echo off
:: 导入数据（适用于 Windows CMD / PowerShell）
cd /d "%~dp0"
.\node_modules\.bin\tsx scripts\ingest.ts
