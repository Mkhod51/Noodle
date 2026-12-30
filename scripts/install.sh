#!/bin/bash
# Installs or updates Noodle. Your modules and progress are kept apart from the app and are never touched.
#   curl -fsSL https://raw.githubusercontent.com/Mkhod51/Noodle/main/scripts/install.sh | bash
set -euo pipefail

app_url="https://github.com/Mkhod51/Noodle/releases/latest/download/Noodle-mac.zip"
bundle_id="com.mkhod51.noodle"
app="${NOODLE_APP:-/Applications/Noodle.app}"
files="${NOODLE_FILES:-$HOME/Library/Application Support/Noodle/assets}"

main() {
  [ "$(uname -s)" = Darwin ] || { echo "Noodle is a Mac app."; exit 1; }
  [ "$(uname -m)" = arm64 ] || { echo "This download needs an Apple silicon Mac."; exit 1; }

  if [ -e "$app" ] && [ "$(defaults read "$app/Contents/Info" CFBundleIdentifier 2>/dev/null)" != "$bundle_id" ]; then
    echo "$app is a different app, so nothing was changed."
    exit 1
  fi

  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT

  echo "Downloading Noodle"
  curl -fL --progress-bar "$app_url" -o "$work/noodle.zip"
  ditto -x -k "$work/noodle.zip" "$work/new"
  codesign --verify --deep "$work/new/Noodle.app"

  # The old copy is put back if the new one cannot be moved into place.
  if [ -e "$app" ]; then mv "$app" "$work/old.app"; fi
  if ! mv "$work/new/Noodle.app" "$app"; then
    if [ -e "$work/old.app" ]; then mv "$work/old.app" "$app"; fi
    echo "Noodle could not be copied to $app"
    exit 1
  fi

  # Only for someone who keeps their modules in a git repo.
  if [ -d "$files/.git" ]; then
    git -C "$files" pull --ff-only || echo "Your modules could not be updated, so they are as they were."
  fi

  echo "Done. Noodle is in your Applications folder."
  open "$app"
}

main
