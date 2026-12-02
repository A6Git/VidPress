#!/usr/bin/env bash
# Build Xfiler Windows installer (works on Linux without Wine). AntonInnovaticA Labs
set -e
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./package.json').version")
node scripts/build.mjs --prod
npx electron-builder --win dir --x64
node -e "const {marked}=require('marked');const fs=require('fs');fs.writeFileSync('dist/USER_MANUAL.html','<!doctype html><meta charset=utf-8><title>Xfiler user manual</title><style>body{font-family:Segoe UI,system-ui,sans-serif;max-width:780px;margin:40px auto;padding:0 20px;line-height:1.6}table{border-collapse:collapse}td,th{border:1px solid #ccd;padding:6px 10px}</style>'+marked.parse(fs.readFileSync('docs/USER_MANUAL.md','utf8')))"
if command -v makensis >/dev/null; then MK=makensis; else N=$(ls -d ~/.cache/electron-builder/nsis-3*/nsis-*/ | head -1); export NSISDIR=$N; MK=$N/linux/makensis; [ "$OS" = "Windows_NT" ] && MK=$N/Bin/makensis.exe; chmod +x "$MK" || true; fi
cd build && "$MK" -V2 -DVERSION=$VERSION installer.nsi
echo "Installer: dist/Xfiler-Setup-$VERSION.exe"
