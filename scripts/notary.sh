#!/bin/bash
set -euo pipefail
umask 077
app=$(find dist -name Fjord.app -type d -print -quit)
test -n "$app"
codesign --verify --deep --strict --verbose=2 "$app"
signature=$(codesign -dvv "$app" 2>&1)
grep -q '^Authority=Developer ID Application:' <<< "$signature"
grep -q '^TeamIdentifier=C8M4M8XFV4$' <<< "$signature"
lipo "$app/Contents/MacOS/Fjord" -verify_arch "${ARCH/x64/x86_64}"
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
key="$temp/AuthKey_$APPLE_API_KEY_ID.p8"
printf '%s' "$APPLE_API_KEY_BASE64" | base64 -D > "$key"
auth=(--key "$key" --key-id "$APPLE_API_KEY_ID" --issuer "$APPLE_API_ISSUER")
ditto -c -k --keepParent "$app" "$temp/Fjord.zip"
xcrun notarytool submit "$temp/Fjord.zip" "${auth[@]}" --wait --timeout 40m --output-format json > "$temp/result.json"
cat "$temp/result.json"
if [[ $(plutil -extract status raw "$temp/result.json") != Accepted ]]; then
  xcrun notarytool log "$(plutil -extract id raw "$temp/result.json")" "${auth[@]}"
  exit 1
fi
xcrun stapler staple "$app"
xcrun stapler validate "$app"
codesign --verify --deep --strict "$app"
spctl --assess --type execute -vv "$app"
ditto -c -k --keepParent "$app" "dist/Fjord-$(node -p 'require("./package.json").version')-mac-$ARCH.zip"
