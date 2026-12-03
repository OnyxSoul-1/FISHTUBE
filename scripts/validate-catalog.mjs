#!/usr/bin/env node
/**
 * FISHTUBE catalogue validator
 * ---------------------------------------------------------------------------
 * Zero-dependency Node script. Run before every pull request:
 *
 *     node scripts/validate-catalog.mjs
 *
 * It enforces the parts of the content policy that can be checked mechanically:
 *
 *   1. data.json parses and has the required shape.
 *   2. IDs are unique and URL-safe; channel references resolve.
 *   3. Media types are one of video | short | music.
 *   4. Filenames follow the generic convention and use MP4/WebM only.
 *   5. Thumbnails and avatars exist, are SVG, and contain no scripts or remote
 *      references (so they cannot act as trackers).
 *   6. No asset field is an absolute/remote URL.
 *   7. Credential-shaped strings are rejected outright.
 *
 * Missing *media* files are reported as warnings, not errors: the sample
 * catalogue ships without binaries on purpose.
 */

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_PATH = join(ROOT, 'data.json');

const errors = [];
const warnings = [];

const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const FILENAME_RE = /^(module|short|track)-\d{3}\.(mp4|webm)$/;
const SVG_ASSET_RE = /^assets\/(thumbnails\/thumb|avatars\/avatar)-\d{3}\.svg$/;
const ALLOWED_TYPES = new Set(['video', 'short', 'music']);
const DURATION_RE = /^\d{2,3}:[0-5]\d$/;

/** Words that should never appear in catalog metadata. */
const FORBIDDEN_TEXT = [
  /pass(word)?\s*[=:]/i,
  /(api[_-]?key|secret|token)\s*[=:]/i,
  /homework\s*\d{3,}/i,
  /\b(gg|pw)\s*=\s*/i
];

function fail(message) { errors.push(message); }
function warn(message) { warnings.push(message); }
function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function text(value) { return typeof value === 'string' ? value.trim() : ''; }

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    fail(`data.json could not be parsed: ${error.message}`);
    return null;
  }
}

function checkNoForbiddenText(value, context) {
  if (typeof value !== 'string') return;
  FORBIDDEN_TEXT.forEach((pattern) => {
    if (pattern.test(value)) fail(`${context} looks like a credential or secret: ${JSON.stringify(value)}`);
  });
}

function checkSvg(path, context) {
  if (!existsSync(path)) {
    fail(`${context} is missing on disk: ${relative(ROOT, path)}`);
    return;
  }
  const source = readFileSync(path, 'utf8');
  if (!source.trimStart().startsWith('<svg')) fail(`${context} is not an SVG file`);
  if (/<script[\s>]/i.test(source)) fail(`${context} contains a <script> element`);
  if (/<foreignObject[\s>]/i.test(source)) fail(`${context} contains <foreignObject>`);
  if (/\b(href|src)\s*=\s*["'](https?:)?\/\//i.test(source)) {
    fail(`${context} references a remote resource (tracking risk)`);
  }
  if (/\burl\(\s*["']?(https?:)?\/\//i.test(source)) {
    fail(`${context} references a remote resource via CSS url()`);
  }
  if (/@import/i.test(source)) fail(`${context} uses @import`);
}

function main() {
  if (!existsSync(DATA_PATH)) {
    console.error('✖ data.json not found at the repository root.');
    process.exit(1);
  }

  const payload = readJson(DATA_PATH);
  if (!payload) return;

  const catalog = Array.isArray(payload.catalog) ? payload.catalog : [];
  const channels = Array.isArray(payload.channels) ? payload.channels : [];

  if (!catalog.length) fail('catalog[] must contain at least one entry.');
  if (!channels.length) fail('channels[] must contain at least one entry.');

  const mediaIds = new Set();
  const channelIds = new Set();
  const filenames = new Set();
  const assets = [];

  // --- channels ----------------------------------------------------------
  channels.forEach((channel, index) => {
    const where = `channels[${index}]`;
    if (!isPlainObject(channel)) { fail(`${where} is not an object.`); return; }

    const id = text(channel.id);
    if (!ID_RE.test(id)) fail(`${where}.id must match ${ID_RE}`);
    if (channelIds.has(id)) fail(`${where}.id is duplicated: ${id}`);
    channelIds.add(id);

    ['name', 'subjectTag', 'bio'].forEach((field) => {
      if (!text(channel[field])) fail(`${where}.${field} is required.`);
      checkNoForbiddenText(channel[field], `${where}.${field}`);
    });

    if (!SVG_ASSET_RE.test(text(channel.avatar))) {
      fail(`${where}.avatar must be assets/avatars/avatar-NNN.svg (got ${JSON.stringify(channel.avatar)})`);
    } else {
      assets.push([join(ROOT, channel.avatar), `${where}.avatar`]);
    }

    if (!Number.isInteger(channel.uploadCount) || channel.uploadCount < 0) {
      warn(`${where}.uploadCount should be a non-negative integer; the app derives it from the catalogue.`);
    }
  });

  // --- catalog entries ---------------------------------------------------
  catalog.forEach((item, index) => {
    const where = `catalog[${index}]`;
    if (!isPlainObject(item)) { fail(`${where} is not an object.`); return; }

    const id = text(item.id);
    if (!ID_RE.test(id)) fail(`${where}.id must match ${ID_RE}`);
    if (mediaIds.has(id)) fail(`${where}.id is duplicated: ${id}`);
    mediaIds.add(id);

    if (!text(item.title_sanitized)) fail(`${where}.title_sanitized is required.`);
    if (!text(item.creator)) fail(`${where}.creator is required.`);
    if (!text(item.subject)) warn(`${where}.subject is empty; the app falls back to "General studies".`);

    if (!ALLOWED_TYPES.has(item.type)) {
      fail(`${where}.type must be video | short | music (got ${JSON.stringify(item.type)})`);
    }

    if (!channelIds.has(text(item.channelId))) {
      fail(`${where}.channelId does not match any channel: ${JSON.stringify(item.channelId)}`);
    }

    if (!Array.isArray(item.tags) || item.tags.some((tag) => typeof tag !== 'string')) {
      fail(`${where}.tags must be an array of strings.`);
    }

    if (!DURATION_RE.test(text(item.duration))) {
      fail(`${where}.duration must look like 08:24 (got ${JSON.stringify(item.duration)})`);
    }

    if (!Number.isFinite(Number(item.durationSec)) || Number(item.durationSec) <= 0) {
      warn(`${where}.durationSec should be a positive number of seconds (used for sorting).`);
    }

    const filename = text(item.filename);
    if (!FILENAME_RE.test(filename)) {
      fail(`${where}.filename must match module-NNN.mp4|webm, short-NNN…, or track-NNN… (got ${JSON.stringify(item.filename)})`);
    } else if (filenames.has(filename)) {
      fail(`${where}.filename is duplicated: ${filename}`);
    } else {
      filenames.add(filename);
      const mediaPath = join(ROOT, 'assets', 'media', filename);
      if (!existsSync(mediaPath)) {
        warn(`${filename} is not present in assets/media (expected for sample entries).`);
      }
    }

    if (!SVG_ASSET_RE.test(text(item.thumbnail))) {
      fail(`${where}.thumbnail must be assets/thumbnails/thumb-NNN.svg (got ${JSON.stringify(item.thumbnail)})`);
    } else {
      assets.push([join(ROOT, item.thumbnail), `${where}.thumbnail`]);
    }

    ['title_sanitized', 'creator', 'subject', 'description'].forEach((field) => {
      checkNoForbiddenText(item[field], `${where}.${field}`);
    });
    if (Array.isArray(item.tags)) item.tags.forEach((tag, tagIndex) => checkNoForbiddenText(tag, `${where}.tags[${tagIndex}]`));
  });

  // --- asset files -------------------------------------------------------
  assets.forEach(([path, context]) => checkSvg(path, context));

  // --- no remote URLs anywhere in the catalog ----------------------------
  const serialized = JSON.stringify(catalog) + JSON.stringify(channels);
  if (/https?:\/\//.test(serialized)) {
    fail('data.json contains an absolute http(s) URL. Asset fields must stay same-origin.');
  }

  // --- media folder contents --------------------------------------------
  const mediaDir = join(ROOT, 'assets', 'media');
  if (existsSync(mediaDir)) {
    readdirSync(mediaDir).filter((name) => !name.startsWith('.')).forEach((name) => {
      const full = join(mediaDir, name);
      if (!statSync(full).isFile()) return;
      if (!/^[a-z0-9][a-z0-9._-]*\.(mp4|webm)$/.test(name)) {
        fail(`assets/media/${name} violates the generic naming convention.`);
      }
    });
  }

  // --- report ------------------------------------------------------------
  const mediaCount = catalog.filter((item) => isPlainObject(item)).length;
  console.log('FISHTUBE catalog check');
  console.log(`  entries:  ${mediaCount}`);
  console.log(`  channels: ${channelIds.size}`);
  console.log(`  assets:   ${assets.length} referenced SVG file(s)`);

  warnings.forEach((message) => console.log(`  ! ${message}`));

  if (errors.length) {
    errors.forEach((message) => console.error(`  ✖ ${message}`));
    console.error(`\n${errors.length} error(s). Fix them before committing.`);
    process.exit(1);
  }

  console.log('\n✔ Catalogue is valid and policy-compliant.');
}

main();
