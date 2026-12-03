# Security policy

## Scope

FISHTUBE is a static site: HTML, CSS, a JSON catalogue and a handful of local
media files. There is no server, no database, no authentication and no user
account system. The attack surface is therefore mostly:

- the browser rendering catalog data,
- same-origin media files,
- the two vendored libraries (Plyr, Fuse.js),
- the static host's configuration.

## Supported versions

Only the current `main` branch is supported. Deployments are expected to track
it; there are no versioned releases to patch.

## Reporting a vulnerability or content breach

Use GitHub's private reporting channel:

**Repository → Security → Report a vulnerability**

Please include:

- the affected URL or file,
- reproduction steps,
- impact (for example: XSS through a catalog field, a remote request leaking
  a visitor's IP, an exposed credential, or copyrighted/personal media),
- any suggested fix.

Do **not** open a public issue for an unpatched vulnerability or for media that
exposes a student's personal data. Do not attach the disputed file.

We aim to acknowledge reports within two school days and to remove exposed
personal data or infringing media immediately, ahead of a full fix.

## What counts as a vulnerability here

- Script execution via catalog fields, filenames, or hash routes.
- A path that causes the app to request a third-party host (tracking, data
  leakage, filter circumvention).
- Any credential, token, password or access code present in the repository or
  shipped to the browser.
- Personal data exposed in media, metadata, filenames or thumbnails.
- A supply-chain issue in a pinned dependency.

## Design controls already in place

| Risk | Control |
| --- | --- |
| Stored XSS via catalog | All catalog strings escaped (`escapeHTML`); dynamic text via `textContent` |
| Malicious asset URL | `safeAsset()` allows only relative, same-origin paths; rejects `http(s)://`, `//`, `javascript:`, `..` |
| Credential leakage | No auth system; validator rejects credential-shaped strings |
| Tracking | No analytics, cookies, fonts, pixels or remote images; Plyr storage disabled; `referrer` set to `no-referrer` |
| Outbound link privacy | External tools are plain anchors with `target="_blank"` and `rel="noopener noreferrer"`; no third-party content loads until a visitor clicks |
| Path traversal in routes | IDs restricted to `^[a-z0-9][a-z0-9-]{0,63}$`; malformed percent-encoding handled |
| Third-party script scope | Two pinned libraries only, loaded with `defer`; site remains usable without them |
| Clickjacking | No sensitive actions; `frame-ancestors` guidance in README |
| Personal data in media | Policy, consent requirement, `exiftool -all=` pipeline, reviewer checklist |

## Handling an exposed secret

If a credential is ever committed:

1. Treat it as compromised and rotate it immediately — removing the commit is
   not enough.
2. Remove the value from the working tree.
3. Purge it from Git history (`git filter-repo` or BFG) and force-push with the
   repository owner's approval.
4. Search the deployed site and CDN caches for the value.
5. Record the incident privately; do not paste the secret into the issue.

FISHTUBE should never need a secret to run. If a feature request requires one,
the correct answer is to redesign the feature, not to add a credential.

## Dependency pinning

Both libraries are vendored by version and licence:

- `vendor/plyr` — Plyr 3.7.8 (MIT)
- `vendor/fuse` — Fuse.js 7.0.0 (Apache-2.0)

There is no CDN and no runtime package resolution. `app.js` overrides Plyr's
remote `iconUrl` and `blankVideo` defaults with a local sprite and
`about:blank`. Plyr's optional YouTube/Vimeo provider code is present in the
upstream bundle but unreachable here: the player is only ever constructed around
a same-origin `<video>` element with MP4/WebM `<source>` children, and the CSP
recommendation forbids all third-party connections. Upgrade deliberately: read
the release notes, replace the files and licences together, and re-test playback
and search. Review the diff of minified files by checking the npm tarball's
integrity rather than reading minified code.

## Out of scope

- Denial of service against a static host.
- Physical access to a student device.
- Content disputes that are not security issues — use the takedown process in
  `CONTRIBUTING.md`.
- Vulnerabilities in browsers or in the school's network filter.
