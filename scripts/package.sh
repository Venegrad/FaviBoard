#!/bin/sh
# Build only the files that Chrome loads. The output stays on this computer.
set -eu
cd "$(dirname "$0")/.."
mkdir -p output
stage=$(mktemp -d output/build.XXXXXXXX)
trap 'rm -f "$stage/FaviBoard.zip"; rmdir "$stage"' EXIT
/usr/bin/zip -q -X -MM "$stage/FaviBoard.zip" manifest.json _locales/*/messages.json \
  src/newtab/newtab.html src/newtab/newtab.css src/newtab/*.js \
  src/toolbar/popup.html src/toolbar/popup.css src/toolbar/*.js \
  src/shared/shared.css src/shared/*.js \
  src/assets/icons/mark.svg src/assets/icons/*.png src/assets/sites/*.svg \
  src/assets/wallpapers/landscape.svg src/assets/wallpapers/*.webp src/assets/wallpapers/thumbs/*.webp
/usr/bin/unzip -tq "$stage/FaviBoard.zip"
mv "$stage/FaviBoard.zip" output/FaviBoard.zip
printf '%s\n' "$PWD/output/FaviBoard.zip"
