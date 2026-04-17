#!/usr/bin/env bash
# 启动服务（适用于 Git Bash / Linux / macOS）
cd "$(dirname "$0")"
./node_modules/.bin/tsx server/index.ts
