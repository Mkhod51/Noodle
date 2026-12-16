#!/bin/bash
# Installs or updates Noodle and its course files.
#   curl -fsSL https://raw.githubusercontent.com/Mkhod51/Noodle/main/scripts/install.sh | bash
set -euo pipefail

app_url="https://github.com/Mkhod51/Noodle/releases/latest/download/Noodle-mac.zip"
files_repo="https://github.com/Mkhod51/Noodle-assets.git"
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

  echo "Downloading course files"
  if [ -d "$files/.git" ]; then
    git -C "$files" pull --ff-only || files_failed=1
  elif [ -d "$files" ] && [ -n "$(ls -A "$files")" ]; then
    echo "$files already has files in it that did not come from GitHub, so it was left alone."
  else
    mkdir -p "$(dirname "$files")"
    git clone --depth 1 "$files_repo" "$files" || files_failed=1
  fi

  if [ -n "${files_failed:-}" ]; then
    echo
    echo "The app is installed, but the course files could not be downloaded."
    echo "They are private, so this Mac has to be signed in to GitHub:"
    echo "  brew install gh && gh auth login && gh auth setup-git"
    echo "Then run this again, or press Download in Noodle."
    exit 1
  fi

  echo "Done. Noodle is in your Applications folder."
  open "$app"
}

main
