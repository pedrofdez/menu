#!/usr/bin/env bash
# The Home Screen icons, all cut from web/icons/source.png (512 px, the largest
# size anything asks for). Needs macOS sips; run it after changing the source.
#
#   scripts/icons.sh
#
# Android crops a maskable icon to a circle, so that one puts the art at 80 %
# on the app's own background (--bg in web/styles.css).

set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
icons="$here/web/icons"
bg="F6F5F1"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

sips -Z 180 "$icons/source.png" --out "$icons/apple-touch-icon.png" > /dev/null
sips -Z 192 "$icons/source.png" --out "$icons/icon-192.png" > /dev/null
cp "$icons/source.png" "$icons/icon-512.png"
sips -Z 410 "$icons/source.png" --out "$tmp/inner.png" > /dev/null
sips -p 512 512 --padColor "$bg" "$tmp/inner.png" --out "$icons/icon-maskable-512.png" > /dev/null

for file in "$icons"/*.png; do
  printf '%-34s %s\n' "${file#"$here/"}" "$(sips -g pixelWidth -g pixelHeight "$file" | tail -2 | tr -d ' \n')"
done
