#!/usr/bin/env bash
# One-time: create Xfiler's Android release key and print the values for GitHub secrets.
# Keep xfiler-release.jks and its passwords safe and OFFLINE — losing it means you can never update the app.
set -e
read -rsp "Keystore password: " KSP; echo
keytool -genkeypair -v -keystore xfiler-release.jks -alias xfiler -keyalg RSA -keysize 4096 -validity 10000 \
  -storepass "$KSP" -keypass "$KSP" -dname "CN=Xfiler, O=AntonInnovaticA Labs, L=Tirunelveli, ST=Tamil Nadu, C=IN"
echo; echo "Add these repository secrets (Settings → Secrets and variables → Actions):"
echo "  ANDROID_KEYSTORE_B64      = (contents of xfiler-release.jks.b64)"
echo "  ANDROID_KEYSTORE_PASSWORD = <the password you typed>"
echo "  ANDROID_KEY_ALIAS         = xfiler"
echo "  ANDROID_KEY_PASSWORD      = <the password you typed>"
base64 -w0 xfiler-release.jks > xfiler-release.jks.b64 2>/dev/null || base64 -i xfiler-release.jks -o xfiler-release.jks.b64
