#!/usr/bin/env bash
# 导入数据（适用于 Git Bash / Linux / macOS）
cd "$(dirname "$0")"
./node_modules/.bin/tsx scripts/ingest.ts
