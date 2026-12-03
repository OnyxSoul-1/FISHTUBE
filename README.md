# FISHTUBE

**A static media analysis tool and digital portfolio for the IMAS Student Network.**

FISHTUBE presents original student learning modules, short explainers and practice
recordings in one quiet catalogue. It is a plain HTML/CSS/JS single-page
application with no backend, no accounts, no advertising, no analytics and no
third-party media embeds. Everything it plays is served from the same static
origin as the application itself.

> Built for a school network that filters commercial video hosts. Nothing here
> scrapes, proxies or embeds those platforms — the catalogue only knows about
> local MP4/WebM files.

| | |
| --- | --- |
| **Application licence** | MIT (see [`LICENSE`](LICENSE)) |
| **Media licence** | CC0 or student-owned, recorded per entry |
| **Build step** | None |
| **Backend / database** | None |
| **Accounts / cookies / trackers** | None |
| **Minimum target** | An evergreen browser with ES2020 support |

---

## Contents

1. [What is included](#what-is-included)
2. [Quick start](#quick-start)
3. [Project structure](#project-structure)
4. [Catalog schema](#catalog-schema)
5. [Design and wording rules](#design-and-wording-rules)
6. [Content policy](#content-policy)
7. [Metadata stripping](#metadata-stripping)
8. [Adding media](#adding-media)
9. [Bundled dependencies](#bundled-dependencies)
10. [External tools directory](#external-tools-directory)
11. [Deployment](#deployment)
12. [Privacy and security](#privacy-and-security)
13. [Accessibility](#accessibility)
14. [Validation and testing](#validation-and-testing)
15. [Contributing](#contributing)
16. [Licence](#licence)

---

## What is included

```
FISHTUBE/
├── index.html                     App shell, hero, dialog, icon sprite
├── theme.js                       Pre-paint theme bootstrap (CSP-safe)
├── styles.css                     Mobile-first dark/light design system
├── app.js                         Router, search, grids, player, dialogs
├── data.json                      Catalogue: 5 sample entries, 3 channels
├── assets/
│   ├── avatars/avatar-001..003.svg
│   ├── thumbnails/thumb-001..005.svg
│   ├── media/                     Original MP4/WebM files go here
│   └── favicon.svg
├── vendor/
│   ├── plyr/                      Plyr 3.7.8 (MIT), pinned + licence
│   └── fuse/                      Fuse.js 7.0.0 (Apache-2.0), pinned + licence
├── .github/workflows/validate.yml Zero-dependency CI checks
├── docs/deployment-checklist.md   GitHub Pages + Google Sites walkthrough
├── scripts/
│   ├── validate-catalog.mjs       Policy-aware data.json validator
│   └── media-prep.sh              ffmpeg + exiftool pipeline
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
├── SECURITY.md
├── LICENSE
└── README.md
```

### Features

**Player**
- Plyr.js enhancement with native `<video controls>` as the fallback.
- MP4 / WebM only, `playsinline`, `preload="metadata"`, **no autoplay**.
- “Export for Offline Study” button that downloads the same-origin file.
- Missing placeholder assets degrade to a clear explanation, never a broken player.
- Plyr's own storage is disabled; no watch history is written.

**Discovery**
- Local search with Fuse.js (bundled locally) over title, creator, subject,
  tags and description.
- If the library file is unavailable, an all-words substring matcher takes over
  automatically, so search still works.
- Tabs: **Videos · Shorts · Music · Channels**.
- Subject chips generated from the catalogue, plus sort by title or duration.
- “Load more” pagination — no AJAX, no infinite network requests.
- External tools directory (`#/resources`) listing open-source clients and open
  learning libraries as plain outbound links — nothing embedded or proxied.
- Hash routes (`#/module/module-001`, `#/channel/maths-circle`) survive static hosting.

**Channels**
- Static portfolio pages generated from `data.json`.
- Bio, subject tag, derived upload count, abstract avatar.
- No registration, no profiles, no personal data.

**Interface**
- Responsive grid: 1 → 2 → 3 → 4 columns; portrait shorts; horizontal music rows.
- Dark/light theme persisted in `localStorage` (one key, `fishtube.theme`).
- Keyboard support: `/` search, arrow keys move tabs, `Esc` closes dialogs.
- Academic framing throughout: *Media Analysis Tool*, *Digital Portfolio*,
  *Learning Module*, *Practice Recording*, *Export for Offline Study*.

---

## Quick start

There is nothing to install and nothing to compile.

```bash
# 1. Clone
git clone https://github.com/OnyxSoul-1/FISHTUBE.git
cd FISHTUBE

# 2. Serve over HTTP (fetch() cannot read data.json from file://)
python3 -m http.server 8080

# 3. Open
#    http://localhost:8080
```

Any static server works: `npx serve`, `php -S localhost:8080`, nginx, Apache,
GitHub Pages, a school intranet folder.

**Do not open `index.html` by double-clicking it.** Browsers block `fetch()` for
`file://` pages, so the catalogue will not load. The error panel explains this
and shows the command above.

### Placeholder media

The five sample entries intentionally ship without binaries. The player will
show a “Media file not published yet” panel and the export button becomes
“Export pending”. Add the matching files under `assets/media/` and they play —
no code changes required:

```
assets/media/module-001.mp4
assets/media/module-002.mp4
assets/media/short-001.mp4
assets/media/short-002.mp4
assets/media/track-001.mp4
```

Prefer a silent test clip while building? Any original or CC0 MP4 under those
names works.

---

## Project structure

### `index.html`

The application shell and the only HTML document. It contains:

- A link to `theme.js`, which runs before paint and prevents a flash of the wrong theme.
- An inline SVG sprite (no icon-font CDN).
- Sticky header, search, media-type tabs.
- Four view containers: home, watch, channel, not-found.
- The native `<dialog>` used for About / Content policy / How to use.
- Progressive `<noscript>` guidance.

It references only `theme.js`, `styles.css`, `app.js`, `data.json`, local
assets, and two vendored libraries (`vendor/plyr`, `vendor/fuse`). Every request
is same-origin; there is no CDN, font host or tracking pixel. A strict CSP meta
tag enforces this at runtime. See
[Bundled dependencies](#bundled-dependencies) for the upgrade procedure.

### `styles.css`

One stylesheet, organised in numbered sections. The design system is a custom
property contract on `:root` with a `[data-theme="light"]` override. There are no
external fonts, background images or tracking pixels — the hero artwork is pure
CSS.

### `app.js`

Read top to bottom; sections are numbered:

1. Config and state
2. DOM cache
3. **Safe string/URL utilities** (`escapeHTML`, `safeAsset`, `safeId`, `safeFilename`)
4. Theme
5. Data loading and normalisation
6. Search (Fuse + fallback)
7. Filtering, sorting, paging
8. Renderers
9. Views and hash router
10. Player lifecycle, download probe, citations
11. Dialogs, toasts, events, init

Notable implementation choices:

- **Everything from the catalogue is escaped** before entering `innerHTML`.
- **Asset URLs are whitelisted** to relative, same-origin paths. Remote
  thumbnails, protocol-relative URLs and `javascript:` URLs are replaced with a
  bundled placeholder. A compromised catalog cannot beacon to a third party.
- **Downloads are probed with `HEAD`** before navigation, so a missing sample
  asset produces a toast rather than a saved 404 page.
- **Plyr is destroyed and rebuilt** on every route change to avoid duplicate
  controls and stale event listeners.
- **No history spam**: typing in search replaces the hash instead of pushing a
  new entry.

### `data.json`

The entire content layer. See the next section.

---

## Catalog schema

```jsonc
{
  "meta": { "title": "FISHTUBE Catalog", "version": "1.0.0", "license": "MIT (code) / CC0 (sample art)" },

  "catalog": [
    {
      "id": "module-001",                       // required, [a-z0-9-], unique
      "title_sanitized": "Module 001 — Photosynthesis Overview",
      "creator": "Science Study Group",         // display name, no personal names
      "channelId": "science-study-group",       // must match a channel id
      "type": "video",                          // video | short | music
      "tags": ["biology", "science", "form-4"], // lowercase, no PII
      "duration": "08:24",                      // mm:ss (or h:mm:ss under 999 min)
      "durationSec": 504,                       // used for duration sorting
      "filename": "module-001.mp4",             // generic name, MP4/WebM only
      "thumbnail": "assets/thumbnails/thumb-001.svg",
      "subject": "Biology",
      "description": "Student-created learning module…"
    }
  ],

  "channels": [
    {
      "id": "science-study-group",
      "name": "Science Study Group",
      "subjectTag": "Biology",
      "bio": "A student study group sharing original learning modules…",
      "avatar": "assets/avatars/avatar-001.svg",
      "uploadCount": 2
    }
  ]
}
```

Rules enforced by `scripts/validate-catalog.mjs`:

- IDs match `^[a-z0-9][a-z0-9-]{0,63}$` and are unique.
- `type` ∈ `video | short | music`.
- Filenames match `(module|short|track)-\d{3}\.(mp4|webm)`.
- Thumbnails/avatars are local SVGs with no `<script>`, no remote `href`/`src`
  and no `@import`.
- Every `channelId` resolves to a channel.
- No `http(s)://` URLs and no credential-shaped strings anywhere.
- Missing media binaries are warnings, not errors.

`uploadCount` is a hint; the app derives the real count from the catalogue at
runtime. Keep it in sync anyway so the JSON is readable on its own.

---

## Design and wording rules

The interface deliberately avoids the vocabulary of commercial video platforms.
Please keep it that way in UI copy, page titles and dialog text.

| Avoid | Use instead |
| --- | --- |
| YouTube / “the platform” | FISHTUBE, the catalogue |
| Stream / watch now | Open module, view, analyse |
| Subscribe / channel | Digital portfolio, study group |
| Free download | Export for Offline Study |
| Recommended for you | Curated by subject |
| Views / trending | Uploads, subject, duration |

Implementation rules:

- No autoplay, no pre-roll, no “up next” countdown.
- No red notification badges, streak counters or engagement metrics.
- The only permitted persistent state is the theme choice.
- No new third-party script, font, image or analytics dependency without a
  documented review in the pull request.

---

## Content policy

**Zero tolerance for copyrighted or personal material.** Short version: if you
did not create it and it is not CC0, it does not belong here.

### Accepted

- Video, audio and artwork created by students.
- CC0 / public-domain material, with the source recorded in the pull request.
- MP4 (H.264/AAC) or WebM (VP9/Opus), metadata stripped, generic filename.

### Not accepted

- Anything downloaded, ripped, screen-recorded or re-uploaded from a commercial
  platform, including short clips, music, trailers and thumbnails.
- Broadcast footage, film/TV excerpts, commercial music, paid stock assets.
- Remote embeds (iframes, third-party players) or remotely hosted thumbnails.
- Personal data: faces, full names, student IDs, timetables, phone numbers,
  email addresses, home locations, number plates or uniform name tags without
  documented consent from the people shown and from a supervising teacher.
- Password-protected content, access codes or any credential in any file.

### Approval

Every media submission needs a named staff sponsor. The pull request must state:

1. What the media is and who made it.
2. The licence (student-owned or CC0) and, for CC0, the source URL written in
   the PR description — **not** in `data.json` (asset fields must stay local).
3. That metadata has been stripped.
4. That consent has been obtained for anyone identifiable.

### Takedown

Because the site is static, removal is immediate: delete the media file, remove
the catalog entry, run the validator, and deploy. If the item is already
deployed, open an issue titled `takedown: <id>` and a maintainer will remove it
within one school day.

---

## Metadata stripping

Media files leak GPS coordinates, device serial numbers, creator names and
timestamps. Strip **all** metadata before a file enters the repository:

```bash
# Remove every metadata block, keeping a backup in *_original
exiftool -all= module-001.mp4

# Or overwrite in place (no backup)
exiftool -all= -overwrite_original module-001.mp4

# Verify: should report no EXIF/XMP/GPS/QuickTime tags
exiftool module-001.mp4
```

For video that also needs transcoding, `-map_metadata -1` prevents FFmpeg from
copying source tags:

```bash
ffmpeg -i source.mov \
  -map_metadata -1 -map_metadata:s:v -1 -map_metadata:s:a -1 -map_chapters -1 \
  -c:v libx264 -preset slow -crf 22 -pix_fmt yuv420p \
  -c:a aac -b:a 128k -movflags +faststart \
  assets/media/module-004.mp4
```

`-movflags +faststart` moves the index to the front so playback begins before
the whole file downloads — important on a slow school connection.

The bundled script does all of the above and enforces the filename convention:

```bash
scripts/media-prep.sh ~/Desktop/IMG_4821.mov module 004
```

For images and thumbnails:

```bash
exiftool -all= thumbnail-source.png
```

SVG thumbnails are hand-authored in this repository; do not export a video frame.

---

## Adding media

Full workflow in [`CONTRIBUTING.md`](CONTRIBUTING.md). The short version:

```bash
# 1. Prepare and rename the file
scripts/media-prep.sh recording.mov module 006

# 2. Add an abstract SVG thumbnail
#    assets/thumbnails/thumb-006.svg

# 3. Add the entry to data.json

# 4. Validate
node scripts/validate-catalog.mjs

# 5. Preview
python3 -m http.server 8080

# 6. Commit and open a pull request using the media checklist
```

The sample catalogue ships without binaries. For GitHub Pages, prepared files
under ~25 MB can be committed alongside `data.json` so they deploy with the site.
Larger originals belong in Git LFS or on the school host — never behind a
third-party embed. Keep long recordings short and modestly encoded.

---

## Bundled dependencies

Two small libraries are vendored under `vendor/`, pinned by version, with their
licences copied alongside:

| Library | Version | Licence | Files |
| --- | --- | --- | --- |
| Plyr | 3.7.8 | MIT | `plyr.polyfilled.min.js`, `plyr.css`, `plyr.svg`, `LICENSE.md` |
| Fuse.js | 7.0.0 | Apache-2.0 | `fuse.min.js`, `LICENSE` |

Nothing is fetched from a CDN at runtime. This is intentional: a school filter
cannot degrade the interface, and no third party can see who opened the page.
Source maps are not shipped; the minified files have had their dangling
`sourceMappingURL` comments removed. `app.js` also overrides Plyr's two remote
defaults (`iconUrl` → the local sprite, `blankVideo` → `about:blank`), so the
player cannot reach `cdn.plyr.io` even by accident.

### Upgrading

```bash
mkdir -p /tmp/fishtube-vendor && cd /tmp/fishtube-vendor
npm pack plyr@<version> fuse.js@<version>
mkdir -p plyr fuse
tar -xzf plyr-*.tgz -C plyr
tar -xzf fuse.js-*.tgz -C fuse

cp plyr/package/dist/plyr.polyfilled.min.js  vendor/plyr/
cp plyr/package/dist/plyr.css                vendor/plyr/
cp plyr/package/dist/plyr.svg                vendor/plyr/
cp plyr/package/LICENSE.md                   vendor/plyr/
cp fuse/package/dist/fuse.min.js             vendor/fuse/
cp fuse/package/LICENSE                     vendor/fuse/
```

Then re-test playback controls (including fullscreen inside the Google Sites
iframe) and search. Confirm the app still makes no request outside its origin. If a library file is missing or corrupt, the app degrades:
native controls for video, substring search for the catalogue. Those fallbacks
are deliberately retained.

If GitHub Pages itself is blocked, host the same folder on the school intranet
or LMS and point the Google Sites iframe at it. FISHTUBE contains no absolute
asset URLs, so it runs unchanged from any subdirectory.

---

## External tools directory

`#/resources` is a static, curated page of outbound links. It exists because
FISHTUBE cannot lawfully embed or proxy another platform's catalogue, but some
visitors want the wider catalogue on a device they control.

It lists three groups:

- **Open-source clients** — desktop and mobile programs (FreeTube, NewPipe,
  LibreTube, Yattee, SmartTube).
- **Web front-ends and self-hosting** — Piped and Invidious.
- **Open learning libraries** — Khan Academy, TED-Ed, MIT OpenCourseWare,
  Internet Archive, Wikimedia Commons and NASA.

Every item is an ordinary `<a target="_blank" rel="noopener noreferrer">` link to
the project's official page. There is no iframe, no API call, no proxy and no
runtime fetch. The page includes explicit caveats: install only from official
releases, use personal devices within the school's acceptable-use policy, do not
bypass network filters, third-party clients may conflict with platform terms,
and advertising supports creators. Listing a project is not an endorsement.

The directory also renders when `data.json` fails, because it has no dependency
on the catalogue.

---

## Deployment

Full checklist with copy-paste steps:
[`docs/deployment-checklist.md`](docs/deployment-checklist.md).

### GitHub Pages (recommended origin)

1. Push this repository to GitHub.
2. **Settings → Pages → Build and deployment**:
   - Source: *Deploy from a branch*
   - Branch: `main`, folder `/ (root)`
3. Wait for the Pages build, then open
   `https://<username>.github.io/FISHTUBE/`.
4. Confirm `data.json` loads and deep links such as
   `…/FISHTUBE/#/module/module-001` work after a hard refresh.
5. Note: GitHub Pages cannot serve custom response headers. A strict CSP meta
   tag is already included; only the header-only directives (`frame-ancestors`,
   `X-Content-Type-Options`) need a reverse proxy (see
   [Privacy and security](#privacy-and-security)).

### Google Sites embed

Google Sites cannot host arbitrary HTML files, so **embed the deployed site in
an iframe**:

1. Open your Google Site → **Insert → Embed → Embed code**.
2. Paste:

   ```html
   <iframe
     src="https://<username>.github.io/FISHTUBE/"
     title="FISHTUBE — media analysis tool for the IMAS Student Network"
     width="100%"
     height="900"
     style="border:0;border-radius:12px;background:#080c11"
     loading="lazy"
     referrerpolicy="no-referrer"
     allow="fullscreen"
   ></iframe>
   ```

3. Widen the embed block to full width; set the height to at least 720 px.
4. Publish the site, open it on a school device, and test playback, search,
   the theme toggle, and the export button.
5. If `github.io` is filtered on your network, deploy the same folder to the
   school web space or LMS and change the `src` to that URL. No code changes
   are needed.

Cross-origin iframes cannot auto-resize; choose a height that fits your page
and let the app scroll internally. The app is fully responsive down to 320 px.

> **Important:** do not paste the app's HTML into Google Sites as a “code”
> block. Relative paths like `data.json` and `assets/…` resolve against
> `sites.google.com`, not against the app, and playback will fail. Always use
> the iframe pointing at a static host that contains the whole folder.

### Other hosts

Netlify, Cloudflare Pages, GitLab Pages, nginx and Apache all work by serving
the folder as-is. There are no rewrites, redirects or SPA fallbacks to
configure — the router is hash-based.

---

## Privacy and security

- **No accounts, no authentication, no passwords.** Access is anonymous by
  design. The repository deliberately contains no credentials, access codes or
  auth gates; do not add them.
- **No cookies, analytics, advertising, fingerprinting or third-party fonts.**
  Plyr's storage module is disabled.
- **Only one localStorage key:** `fishtube.theme` (`light` or `dark`).
- **Same-origin media only.** `safeAsset()` rejects remote, protocol-relative
  and `javascript:` URLs from `data.json`.
- **Escaped rendering.** Catalog strings never enter the DOM unescaped.
- **No referrer leakage** to external links (`rel="noopener noreferrer"`,
  plus `<meta name="referrer" content="no-referrer">`).
- **No secrets in the repo.** The validator rejects credential-shaped strings.

A strict CSP is already shipped as a `<meta http-equiv>` tag: scripts, styles,
media and connections are restricted to the same origin, frames and plugins are
forbidden. Inline styles are the only exception, because Plyr sets control
geometry at runtime.

Hosts that can also set response headers should add the directives a meta tag
cannot express:

```text
Content-Security-Policy: frame-ancestors https://sites.google.com https://*.google.com
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: geolocation=(), microphone=(), camera=()
```

The meta policy itself reads:

```text
default-src 'self';
script-src 'self';
style-src 'self' 'unsafe-inline';
img-src 'self' data:;
media-src 'self' blob:;
connect-src 'self';
font-src 'self';
frame-src 'none';
object-src 'none';
base-uri 'none';
form-action 'none'
```

Note that `frame-ancestors` must be sent as a header; it is ignored in a `<meta>`
tag. Google Sites embedding also requires the host not to send
`X-Frame-Options: DENY`. GitHub Pages does not, so iframe embedding works.

Report a vulnerability or a policy breach as described in
[`SECURITY.md`](SECURITY.md).

---

## Accessibility

- Semantic landmarks, a skip link and a single `<h1>` per view.
- Tabs use `role="tablist"` with roving tabindex and arrow-key navigation.
- Cards are single links with the title as their accessible name; thumbnails
  are decorative (`alt=""`).
- Focus is moved to the new heading after navigation; “Load more” keeps focus
  in a sensible place.
- Toasts are `role="status"` live regions; errors are also announced.
- Colour pairs are checked for contrast in both themes; `prefers-contrast: more`
  thickens borders.
- `prefers-reduced-motion` disables entrance animations and smooth scrolling.
- Player controls are labelled; speed is adjustable for comprehension.
- Touch targets are at least 40 × 40 px.

Tested with keyboard-only navigation and the browser’s built-in accessibility
tree. Screen-reader testing is welcome in pull requests.

---

## Validation and testing

CI runs the same checks on every pull request
(`.github/workflows/validate.yml`).

```bash
# Catalogue, policy and asset checks (no dependencies)
node scripts/validate-catalog.mjs

# JavaScript syntax check
node --check app.js

# Serve and smoke-test
python3 -m http.server 8080
```

Manual smoke test before deploying:

- [ ] Home loads five entries and three channels.
- [ ] Search finds “photosynthesis”, “maths”, “piano”; clearing restores the grid.
- [ ] Each tab shows the right card variant; subject chips filter correctly.
- [ ] A module page opens, the title and citation are correct, breadcrumbs work.
- [ ] External tools (`#/resources`) shows 13 cards, embeds nothing, and every
      external link opens in a new tab with `noopener noreferrer`.
- [ ] With no media file, the placeholder panel appears and “Export pending” is disabled.
- [ ] With a media file, Plyr or native controls play without autoplay, and the
      export button downloads a playable file.
- [ ] Theme survives a reload; `localStorage` contains only `fishtube.theme`.
- [ ] Browser network panel shows **no** third-party requests at all — only
      this origin's HTML, CSS, JS, JSON, SVG and media.
- [ ] Keyboard: `/`, arrows, `Esc`, and the dialog focus trap behave.
- [ ] At 320 px width nothing overflows horizontally.

---

## Contributing

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) before opening a pull request.
Media submissions use a dedicated checklist; code contributions must keep the
project dependency-light, accessible and policy-compliant.

By participating you agree to the [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).

---

## Licence

- **Application code:** MIT — see [`LICENSE`](LICENSE).
- **Catalogue media:** each entry is CC0 or student-owned; the licence is shown
  on the module page. Attribution expectations, where they exist, belong in the
  entry’s description.
- **Third-party libraries:** Plyr (MIT), Fuse.js (Apache-2.0). Their licences
  apply to those files, not to FISHTUBE as a whole.

FISHTUBE is an independent school project. It is not affiliated with, endorsed
by, or connected to any commercial media platform, and it does not use any
platform API.
