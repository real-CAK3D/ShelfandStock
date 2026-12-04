#!/bin/bash
# Ship a version: build the APK and put it on GitHub Releases, where cak3dcreations.vercel.app's APK button looks.
# usage: ./release.sh "what's new"
set -e
cd "$(dirname "$0")"
bash build.sh > /dev/null
VER=$(sed -n "s/.*versionName '\(.*\)'.*/\1/p" app/build.gradle)
cp "../dist/ShelfAndStock-$VER.apk" ../dist/ShelfAndStock.apk
gh release create "v$VER" -R real-CAK3D/ShelfandStock --target main --latest -t "Shelf & Stock $VER" -n "${1:-Shelf & Stock $VER}" "../dist/ShelfAndStock-$VER.apk" ../dist/ShelfAndStock.apk
