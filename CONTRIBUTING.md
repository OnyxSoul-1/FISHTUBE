# Contributing to FISHTUBE

Thank you for helping build a calm, lawful media catalogue for the IMAS Student
Network. This document covers two workflows:

- [Media submissions](#media-submissions) — adding a video, short or track.
- [Code contributions](#code-contributions) — changing the application.

By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md). If you
are under 18, ask a teacher or guardian to review your submission before you
publish it.

---

## Ground rules

1. **Original or CC0 only.** No ripped, re-uploaded, screen-recorded or
   “borrowed” material. No commercial music, film clips or stock footage.
2. **Anonymous by design.** No accounts, passwords, access codes, names, student
   IDs, email addresses or analytics in the repository.
3. **Same-origin media only.** MP4/WebM files served from this site. No embeds,
   no third-party players, no remote thumbnails.
4. **No new dependencies** without a documented reason. The project intentionally
   has no framework and no build step.
5. **Keep the wording academic.** *Learning Module*, *Digital Portfolio*,
   *Export for Offline Study* — never “stream”, “free download” or platform names.

---

## Media submissions

### 1. Check the licence and consent

- The recording must be your own work, or CC0.
- Everyone identifiable must have consented (and a supervising teacher must have
  confirmed it for students).
- Remove or blur faces, names, uniforms with name tags, classroom numbers,
  timetables, screens with personal data, and anything that reveals a location.
- Music must be original or CC0. “No copyright infringement intended” is not a
  licence.

### 2. Prepare the file

```bash
# From the repository root
scripts/media-prep.sh ~/Desktop/IMG_4821.mov module 006
```

The script:

- transcodes to H.264/AAC MP4 with `+faststart`,
- strips metadata (`-map_metadata -1`, plus `exiftool -all=` when available),
- refuses to overwrite an existing file,
- writes `assets/media/module-006.mp4`.

It does **not** verify consent or licence — that is your responsibility and the
reviewer's.

If you run the steps manually:

```bash
ffmpeg -i input.mov -map_metadata -1 -map_metadata:s:v -1 -map_metadata:s:a -1 \
  -c:v libx264 -preset slow -crf 22 -pix_fmt yuv420p \
  -c:a aac -b:a 128k -movflags +faststart \
  assets/media/module-006.mp4

exiftool -all= -overwrite_original assets/media/module-006.mp4
```

Keep files under ~25 MB where possible. A 1080p, two-minute module at CRF 22 is
usually 15–30 MB; CRF 26 halves that with little classroom impact.

### 3. Add an abstract thumbnail

- Create `assets/thumbnails/thumb-006.svg`.
- Use shapes and gradients, not a frame grab. A frame can show faces, uniforms or
  copyrighted artwork.
- 16:9 viewBox (`0 0 640 360`) for modules and shorts, square (`0 0 640 640`) for
  music if you prefer.
- No `<script>`, no `<image href>`, no remote references, no `@import`.
- Match the palette of the existing thumbnails.

Copy an existing file as a starting point and change the geometry and gradient
stops.

### 4. Add the catalogue entry

Edit `data.json` and append to `catalog`:

```json
{
  "id": "module-006",
  "title_sanitized": "Module 006 — Descriptive Title",
  "creator": "Your Study Group",
  "channelId": "your-study-group",
  "type": "video",
  "tags": ["subject", "topic"],
  "duration": "04:32",
  "durationSec": 272,
  "filename": "module-006.mp4",
  "thumbnail": "assets/thumbnails/thumb-006.svg",
  "subject": "Biology",
  "description": "One or two sentences describing what the module covers and how it was made."
}
```

Rules:

- `id` and `filename` use lowercase letters, digits and hyphens only.
- `type` is exactly `video`, `short` or `music`.
- `channelId` must exist in `channels`.
- `duration` is display text (`mm:ss`); `durationSec` powers duration sorting.
- Do not put names, student IDs, emoji spam, or URLs in any field.
- Licence/source notes go in the pull request description, not in `data.json`.

### 5. Validate

```bash
node scripts/validate-catalog.mjs
python3 -m http.server 8080
```

Check the new entry on the home tab, its subject chip, its module page, and the
export button. If the player shows “Media file not published yet”, the filename
does not match the file on disk.

### 6. Publish the binary

Small binaries (about 25 MB or less) may be committed under `assets/media/` so
GitHub Pages deploys them with the site. For larger files, use Git LFS or upload
to the school's static host and confirm the same relative path resolves. Never
substitute a third-party embed. Then confirm:

```text
https://<site>/assets/media/module-006.mp4   → 200, Content-Type: video/mp4
```

If your host cannot serve binaries, do not substitute a third-party embed.
Shorten the media or ask a maintainer for storage guidance.

### 7. Open a pull request

Use the media checklist:

```markdown
## Media submission

- Entry ID:
- Study group / channel:
- Licence: [ ] student-owned  [ ] CC0 (source: …)
- Consent confirmed for identifiable people: [ ] yes  [ ] no identifiable people
- Metadata stripped: [ ] exiftool -all=  [ ] ffmpeg -map_metadata -1
- Files:
  - assets/media/module-006.mp4
  - assets/thumbnails/thumb-006.svg
- data.json updated: [ ] yes
- `node scripts/validate-catalog.mjs` passes: [ ] yes
- Staff sponsor:
```

Pull requests without licence and consent confirmation will be closed.

---

## Code contributions

### Setup

```bash
git clone https://github.com/OnyxSoul-1/FISHTUBE.git
cd FISHTUBE
python3 -m http.server 8080
```

There is no `npm install`, no build, and no test runner. Node is only needed for
the validator and the media script.

### What we welcome

- Accessibility fixes (keyboard, screen reader, contrast, focus).
- Responsiveness and performance improvements.
- Better empty, error and offline states.
- New abstract thumbnail/avatar SVGs.
- Documentation that helps teachers deploy and audit the catalogue.
- Small, well-explained UX improvements that keep the calm, non-addictive design.

### What we will decline

- Frameworks, bundlers or build steps (React, Vue, Tailwind, Vite, …).
- Analytics, ads, cookie banners, comment systems, accounts or auth gates.
- Infinite-scroll network feeds, autoplay, recommendation algorithms or
  engagement metrics.
- Remote media embeds, platform APIs, scrapers or proxies.
- New fonts or icon CDNs.
- Any secret, token, password or access code.
- Copyrighted sample media or recognisable frames as thumbnails.

### Code style

- Vanilla ES2020+, no TypeScript transpilation, no modules that require a server
  beyond static files.
- Keep `app.js` sectioned and commented. Explain *why*, not just *what*.
- Escape all catalog data with `escapeHTML`; route all asset paths through
  `safeAsset`.
- Prefer `textContent` over `innerHTML` for dynamic strings.
- Use the existing CSS custom properties; do not hard-code colours.
- Respect `prefers-reduced-motion` and keyboard operation.
- Keep public UI copy free of platform jargon.

### Before opening a code PR

```bash
node --check app.js
node scripts/validate-catalog.mjs
```

Include in the PR:

- What changed and why.
- Screenshots for visual changes (light and dark, mobile and desktop).
- A note on accessibility impact.
- Confirmation that no new network requests were added, or a justification if
  they were (with the host and licence).

### Commit messages

Short imperative subject, then context:

```
Fix focus loss after Load more

The button was removed when the last page rendered, dropping focus to body.
Move focus to the final card link and announce completion via the live region.
```

---

## Review process

1. A maintainer checks policy compliance first (licence, consent, metadata,
   naming), then correctness.
2. Media is reviewed by a staff sponsor before merge.
3. Reviewers may ask for a different thumbnail if a frame could identify someone.
4. Merge is squash-only to keep history readable.

## Takedown requests

If you believe an entry infringes copyright or exposes personal data, open an
issue titled `takedown: <entry-id>` with enough detail to locate it. Do not
attach the disputed file. Maintainers remove the catalog entry and media file
first and ask questions afterwards, then deploy the removal.

## Questions

Open a discussion or issue in the repository. Do not send passwords, personal
data or media files through issue attachments.
