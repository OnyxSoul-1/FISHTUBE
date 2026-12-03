# Assets

Everything in this folder is served **from the same origin as the site**. That is
deliberate: the school network filter blocks commercial media hosts, and a static
site cannot guarantee the licence of a remote file.

## Layout

```
assets/
├── avatars/        Abstract SVG avatars for student groups (people-free by design)
├── thumbnails/     Abstract SVG thumbnails, one per catalog entry
├── media/          MP4 / WebM files (not committed — see below)
└── favicon.svg
```

## Naming convention (mandatory)

Catalog entries must use generic, non-identifying filenames. The validator
(`node scripts/validate-catalog.mjs`) rejects anything else.

| Media type | Pattern | Example |
| --- | --- | --- |
| Learning module | `module-NNN.mp4` / `.webm` | `module-001.mp4` |
| Short explainer | `short-NNN.mp4` / `.webm` | `short-002.webm` |
| Practice recording | `track-NNN.mp4` / `.webm` | `track-001.mp4` |
| Thumbnail | `thumb-NNN.svg` | `thumb-003.svg` |
| Avatar | `avatar-NNN.svg` | `avatar-002.svg` |

Never use a student's name, class code, date of birth, device name, or the
original camera filename. Rename before the file ever leaves the device.

## Metadata stripping

Media files carry GPS coordinates, device serial numbers, original author names
and creation timestamps. Strip all of it:

```bash
# Video / audio — removes all metadata containers
exiftool -all= -overwrite_original module-001.mp4

# Verify: no metadata blocks should be reported
exiftool module-001.mp4
```

If `exiftool` is unavailable, re-muxing with FFmpeg also drops metadata:

```bash
ffmpeg -i source.mov \
  -map_metadata -1 \
  -c:v libx264 -preset slow -crf 21 -pix_fmt yuv420p \
  -c:a aac -b:a 128k -movflags +faststart \
  module-001.mp4
```

`scripts/media-prep.sh` wraps this: it checks tools, strips metadata, transcodes
to a filter-safe MP4, and writes the result into `assets/media/`.

## Thumbnails & avatars

The abstract SVGs bundled here were drawn for FISHTUBE and are released under
CC0, so they can be reused and adapted freely.

* Keep them **abstract**. A frame grabbed from the video may show faces, uniform
  badges, classroom numbers or copyrighted artwork.
* SVG only. No `<script>`, no `<image href>`, no remote fonts, no embedded raster.
  The validator rejects external references so a thumbnail cannot become a
  tracking pixel.
* Use the existing palettes so the catalogue stays visually consistent.

## Publishing media

Sample binaries are not included. Prepared files under ~25 MB may be committed
so a static host serves them with the site; larger originals belong in Git LFS
or on the school host. Either way, the public path must stay relative:

1. Prepare and rename via `scripts/media-prep.sh`.
2. Upload `assets/media/*` to the host (GitHub Pages release asset, school web
   space, or the Google Sites-adjacent static folder).
3. Confirm the public URL is exactly `assets/media/module-001.mp4` relative to
   `index.html`.
4. Add the entry to `data.json` and open a pull request.

If your host cannot serve large binary files, keep the video short (under
~25 MB) and use a lower bitrate. Do not work around this with third-party
players or embeds.
