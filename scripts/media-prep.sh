#!/usr/bin/env bash
# ============================================================================
# FISHTUBE — media preparation
# ----------------------------------------------------------------------------
# Transcodes an original recording to a filter-safe MP4, strips every metadata
# block, and writes it into assets/media/ under a generic filename.
#
# Usage:
#   scripts/media-prep.sh <input-file> <module|short|track> <NNN>
#
# Example:
#   scripts/media-prep.sh ~/Desktop/IMG_4821.mov module 004
#
# Requirements: ffmpeg, ffprobe (and optionally exiftool for verification).
#
# This script does NOT decide whether you may publish a file. Confirm that:
#   • you created the footage/audio, or it is CC0;
#   • no faces, names, uniforms or student IDs are identifiable without consent;
#   • any music is original or CC0.
# ============================================================================

set -euo pipefail

RED=$'\033[31m'; GREEN=$'\033[32m'; YELLOW=$'\033[33m'; DIM=$'\033[2m'; RESET=$'\033[0m'

die() { printf '%s\n' "${RED}✖ $*${RESET}" >&2; exit 1; }
note() { printf '%s\n' "${DIM}  $*${RESET}"; }

usage() {
  cat <<'EOF'
Usage: scripts/media-prep.sh <input-file> <module|short|track> <NNN>

  <input-file>  Original recording (any format FFmpeg can read)
  <type>        module | short | track
  <NNN>         Three-digit sequence number, e.g. 004

Output: assets/media/<type>-<NNN>.mp4
EOF
}

if [[ $# -ne 3 ]]; then usage; exit 2; fi

INPUT="$1"
TYPE="$2"
SEQ="$3"

[[ -f "$INPUT" ]] || die "Input file not found: $INPUT"
[[ "$TYPE" =~ ^(module|short|track)$ ]] || die "Type must be module, short or track."
[[ "$SEQ" =~ ^[0-9]{3}$ ]] || die "Sequence must be exactly three digits (e.g. 004)."

command -v ffmpeg  >/dev/null 2>&1 || die "ffmpeg is required. Install it with: brew install ffmpeg (or apt install ffmpeg)"
command -v ffprobe >/dev/null 2>&1 || die "ffprobe is required (ships with ffmpeg)."

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT_DIR="$ROOT/assets/media"
OUT="$OUT_DIR/${TYPE}-${SEQ}.mp4"

[[ -e "$OUT" ]] && die "Refusing to overwrite existing file: assets/media/${TYPE}-${SEQ}.mp4"

mkdir -p "$OUT_DIR"

note "Source:  $INPUT"
note "Output:  assets/media/${TYPE}-${SEQ}.mp4"

# Probe first: a readable duration is a cheap sanity check that the file is media.
DURATION="$(ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "$INPUT" 2>/dev/null || true)"
[[ -n "$DURATION" ]] || die "FFmpeg cannot read this file. Is it a valid recording?"
note "Length:  $(printf '%.1f' "$DURATION")s"

# H.264 + AAC in MP4 with faststart: plays natively in Safari, Chrome, Edge,
# Firefox, and Android/iOS webviews without a player plugin or CDN.
# -map_metadata -1 removes global metadata; map_metadata:s:v/a removes stream tags.
ffmpeg -hide_banner -loglevel warning -stats \
  -i "$INPUT" \
  -map_metadata -1 \
  -map_metadata:s:v -1 \
  -map_metadata:s:a -1 \
  -map_chapters -1 \
  -c:v libx264 -preset slow -crf 22 -pix_fmt yuv420p -profile:v high -level 4.1 \
  -vf "scale='min(1920,iw)':-2" \
  -c:a aac -b:a 128k -ac 2 \
  -movflags +faststart \
  -metadata title="" -metadata artist="" -metadata comment="" -metadata creation_time="" \
  "$OUT" || die "Transcode failed. See FFmpeg output above."

# Belt and braces: exiftool removes any container tags FFmpeg left behind.
if command -v exiftool >/dev/null 2>&1; then
  exiftool -all= -overwrite_original -quiet "$OUT"
  note "Metadata: stripped with exiftool"
else
  note "Metadata: exiftool not installed; FFmpeg re-mux used instead."
  note "Install exiftool and re-run 'exiftool -all= -overwrite_original $OUT' for full coverage."
fi

SIZE_MB=$(( $(wc -c < "$OUT") / 1024 / 1024 ))
note "Size:    ${SIZE_MB} MB"

printf '\n%s\n' "${GREEN}✔ Created assets/media/${TYPE}-${SEQ}.mp4${RESET}"
cat <<EOF

Next steps
  1. Watch the export once — confirm no faces, names or room numbers are visible.
  2. Add a matching abstract thumbnail: assets/thumbnails/thumb-NNN.svg
  3. Add the entry to data.json (see CONTRIBUTING.md for the schema).
  4. Run: node scripts/validate-catalog.mjs
  5. Reference the filename exactly as "${TYPE}-${SEQ}.mp4" — no paths, no spaces.

If the file is over ~25 MB, consider a shorter cut or a higher CRF (e.g. -crf 26).
EOF
