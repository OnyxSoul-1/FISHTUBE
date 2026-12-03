# Deployment checklist — GitHub Pages + Google Sites

FISHTUBE is a folder of static files. Deployment is copying that folder to a web
server and, for Google Sites, embedding it in an iframe. There is no build step,
no environment variable and no server process.

Use this document as a tick-list. Items marked **[blocker]** must pass before
students see the site.

---

## 0. Pre-flight (local)

Run from the repository root.

- [ ] `node scripts/validate-catalog.mjs` exits 0.
- [ ] `node --check app.js` exits 0.
- [ ] `python3 -m http.server 8080` → <http://localhost:8080> loads.
- [ ] All five sample entries appear; three channels appear under **Channels**.
- [ ] Search for `photosynthesis`, `maths`, `piano` returns the right entries.
- [ ] Each media-type tab renders correctly (portrait Shorts, row-style Music).
- [ ] A module page opens; the citation copies; breadcrumbs return to the catalogue.
- [ ] External tools (`#/resources`) shows 13 cards; no iframe or embedded media;
      links open in a new tab with `noopener noreferrer`.
- [ ] Theme toggle survives a reload.
- [ ] Browser DevTools → Application → Local Storage contains **only**
      `fishtube.theme`.
- [ ] Network panel shows only same-origin files: `index.html`, `styles.css`,
      `theme.js`, `app.js`, `data.json`, local SVGs, `vendor/*`, and any media.
      No external hosts at all. **[blocker]**
- [ ] With placeholder media, the module page shows the explanatory panel rather
      than a broken player. **[blocker]**
- [ ] 320 px viewport has no horizontal scroll; 1920 px looks intentional.
- [ ] Keyboard: Tab order is logical, `/` focuses search, arrows move tabs,
      `Esc` closes the dialog.

If you have real media, also confirm it plays without autoplay, seeks correctly,
and that **Export for Offline Study** saves a file that plays offline.

---

## 1. Publish to GitHub Pages

### 1.1 Repository

- [ ] The repository is public, or Pages is enabled for the organisation plan.
- [ ] `data.json`, `index.html`, `assets/` are at the repository root (or in
      `/docs`, if you choose that Pages source instead).
- [ ] `.gitignore` excludes editor/OS files and never excludes `data.json`.
- [ ] No file contains a password, token, access code or analytics ID. **[blocker]**

### 1.2 Enable Pages

1. Repository → **Settings → Pages**.
2. **Source:** *Deploy from a branch*.
3. **Branch:** `main`; **Folder:** `/ (root)`.
4. **Save** and wait for the green “Your site is live at …” message.
5. Note the URL, for example:
   `https://onyxsoul-1.github.io/FISHTUBE/`

### 1.3 Verify the live site

- [ ] `https://<user>.github.io/FISHTUBE/` returns the app over HTTPS.
- [ ] `https://<user>.github.io/FISHTUBE/data.json` returns JSON, not the 404 page.
- [ ] Deep link opens after a hard refresh:
      `https://<user>.github.io/FISHTUBE/#/module/module-001` **[blocker]**
- [ ] Channel deep link works:
      `https://<user>.github.io/FISHTUBE/#/channel/maths-circle`
- [ ] An intentionally wrong link (`#/module/does-not-exist`) shows the
      not-found view, not a blank page.
- [ ] `curl -I https://<user>.github.io/FISHTUBE/` shows HTTP 200 and HTTPS.
- [ ] Media response headers are sane:
      `curl -I https://<user>.github.io/FISHTUBE/assets/media/module-001.mp4`
      → `Content-Type: video/mp4` (or `application/octet-stream` if the host
      does not map MP4; the browser still plays it).

### 1.4 Updates

- [ ] Push to `main`; Pages redeploys automatically (usually under two minutes).
- [ ] Hard-refresh (`Ctrl/Cmd + Shift + R`) when checking a change, because
      Pages caches aggressively.
- [ ] If you need cache-busting without a build step, append a query string to
      the stylesheet/script references (`styles.css?v=2`). Do not rename
      `data.json`, since `app.js` expects that path.

---

## 2. Embed in Google Sites

Google Sites cannot host raw `.html`, `.js` or `.mp4` files, so the application
must live on a static host and be embedded. **Do not paste the HTML into a code
block** — relative paths would resolve against `sites.google.com`.

### 2.1 Insert the iframe

1. Open the target page:
   <https://sites.google.com/imas.edu.my/googlclassroom/cs>
2. **Insert → Embed → Embed code**.
3. Paste (replace the `src` with your Pages URL):

   ```html
   <iframe
     src="https://<user>.github.io/FISHTUBE/"
     title="FISHTUBE — media analysis tool for the IMAS Student Network"
     width="100%"
     height="900"
     style="border:0;border-radius:12px;background:#080c11"
     loading="lazy"
     referrerpolicy="no-referrer"
     allow="fullscreen"
     allowfullscreen
   ></iframe>
   ```

4. **Next → Insert**, then drag the embed block to full width.
5. Set the block height so the catalogue and a module page are usable without
   excessive scrolling: **minimum 720 px**, 900 px recommended.
6. **Publish** the Google Site.

Google Sites does not allow cross-origin auto-resizing. The iframe height is
fixed; the app itself scrolls internally, so taller pages are better than
cropped ones. Test at both laptop and phone sizes.

### 2.2 Verify in context

- [ ] The embedded app loads on the published Google Site (not just in the editor).
- [ ] The iframe is full width and tall enough to show the catalogue header.
- [ ] Search, tabs, subject chips, and **Load more** work inside the iframe.
- [ ] A module opens; playback controls are reachable without being cut off.
- [ ] Fullscreen works (the `allow="fullscreen"` attribute is present).
- [ ] Theme toggle works, and the embedded page does not inherit a clashing
      Google Sites background (the app supplies its own).
- [ ] On a phone, the iframe does not cause double scrollbars or zoom issues.
- [ ] The browser console has no errors, and no requests go to blocked hosts. **[blocker]**

### 2.3 If the iframe does not load

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Blank iframe | `src` is wrong or the Pages build failed | Open the `src` URL directly; check the Actions/Pages log |
| “Refused to connect” | Host sends `X-Frame-Options: DENY` | GitHub Pages does not; a proxy might. Remove the header or use another host |
| Catalogue never loads | `data.json` 404 or MIME type wrong | Open `/data.json` directly; ensure the file is deployed at the app root |
| Player black, controls missing | Browser cannot play the codec | Re-encode with `scripts/media-prep.sh` (H.264/AAC) |
| Page looks unstyled | `styles.css` 404 or blocked | Check the Network panel; confirm relative paths |
| Everything blocked for students | `github.io` is filtered despite the test | Deploy to the school intranet/LMS and update the iframe `src` |

---

## 3. Network-filter verification (school devices)

Test on a **school-managed device on the school network**, not only at home.

- [ ] The app origin (`github.io` or the school host) is reachable.
- [ ] No request is made to `youtube.com`, `ytimg.com`, `googlevideo.com`, a CDN,
      or any other third-party host. The app has no such code paths. **[blocker]**
- [ ] Plyr and Fuse.js load from `/vendor`; playback controls and fuzzy search
      work on a filtered device. **[blocker]**
- [ ] If a vendor file were missing, playback would fall back to native controls
      and search to substring matching — confirm this by temporarily renaming a
      vendor file, then restore it.
- [ ] If GitHub Pages is blocked, deploy the folder to the school web space and
      update the Google Sites iframe `src`. No code changes required.

> The app is designed so that a blocked library is a graceful downgrade, never a
> blank page. If you observe a blank page on a filtered device, capture the
> console error before changing anything.

---

## 4. Content and privacy sign-off

- [ ] Every entry has a licence statement (student-owned or CC0).
- [ ] Every identifiable person has documented consent. **[blocker]**
- [ ] Every media file passed `exiftool -all=` and has no GPS/device data. **[blocker]**
- [ ] Filenames follow `module-NNN`, `short-NNN`, `track-NNN`.
- [ ] Thumbnails are abstract SVGs, not frame grabs.
- [ ] The validator passes with no errors.
- [ ] `data.json` contains no URLs, names of minors, or credentials.
- [ ] A named staff sponsor has reviewed the catalogue.
- [ ] A takedown contact and process are documented (see `CONTRIBUTING.md`).

---

## 5. Post-deploy monitoring and rollback

Because the site is static, “monitoring” means periodic review, not server logs.

- [ ] Re-run `node scripts/validate-catalog.mjs` before each content change.
- [ ] Review the Network panel after any dependency upgrade.
- [ ] Check the site monthly for broken media links.
- [ ] Keep the previous working commit SHA in the deployment notes.

**Rollback:** revert the offending commit and push to `main`; Pages redeploys.
For an urgent takedown, delete the media file and the catalog entry in one
commit, deploy, then investigate.

---

## 6. Release record

Fill this in when you deploy:

```text
Deployed by:        ____________________
Date (UTC):         ____________________
Commit SHA:         ____________________
App URL:            ____________________
Google Site URL:    ____________________
Media count:        ____________________
Validator result:   [ ] pass
Filter test device: ____________________
Notes:              ____________________
```

---

## Appendix A — Minimal HTTP headers for non-Pages hosts

`index.html` ships a strict CSP as a meta tag. If you serve behind your own
nginx/Apache/Cloudflare, add the directives a meta tag cannot express, plus the
usual hardening headers:

```text
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; font-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors https://sites.google.com https://*.google.com
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
Permissions-Policy: geolocation=(), microphone=(), camera=()
```

Do **not** send `X-Frame-Options: DENY` if the site must be embedded in Google
Sites. Because both libraries are vendored, the CSP needs no CDN allowance.

## Appendix B — Google Sites context

- Google Sites' embed block is a sandboxed iframe. Scripts inside it run, but
  they cannot read the parent page or resize it.
- The Google Site's own theme does not cascade into the iframe. FISHTUBE sets
  its own background and colour scheme.
- A visitor must be able to reach the iframe's `src` directly. If the school
  requires Google sign-in for Sites but the iframe points at a public host,
  students will still load the app anonymously — which is the intended model.
- Never place student personal data in the Google Site page itself; the
  catalogue is the single source of truth and is audit-able as JSON.

## Appendix C — Quick commands

```bash
# Local preview
python3 -m http.server 8080

# Validate
node scripts/validate-catalog.mjs
node --check app.js

# Media preparation
scripts/media-prep.sh input.mov module 004

# Verify metadata is gone
exiftool assets/media/module-004.mp4

# Deploy (GitHub Pages tracks the branch)
git add data.json assets/ index.html styles.css app.js
git commit -m "Add module-004 to the catalogue"
git push origin main
```
