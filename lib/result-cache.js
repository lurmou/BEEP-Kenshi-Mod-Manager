// Result cache for conflict detection.
//
// Keyed by a fingerprint of every parsed .mod file (path + size + mtime) plus the game
// path, so touching any mod invalidates the entry automatically. A short TTL bounds the
// staleness of things the fingerprint cannot see — most notably asset files added or
// removed inside a mod's subdirectories while the .mod itself is untouched.
//
// This cache lives inside the worker process; it is intentionally small (a full conflict
// result for a large mod list can be tens of MB).

const fs = require('fs');
const crypto = require('crypto');

const MAX_ENTRIES = 2;
const TTL_MS = 5 * 60 * 1000;

const store = new Map(); // fingerprint -> { data, at }

function statLine(filePath) {
  try {
    const st = fs.statSync(filePath);
    return `${filePath}|${st.size}|${Math.round(st.mtimeMs)}`;
  } catch {
    return `${filePath}|-`;
  }
}

function fingerprint(activeMods, gamePath) {
  const hash = crypto.createHash('sha1');
  hash.update(String(gamePath || ''));
  for (const mod of activeMods) {
    hash.update('\n');
    hash.update(statLine(mod.filePath));
  }
  return hash.digest('hex');
}

function get(fp) {
  const hit = store.get(fp);
  if (!hit) return null;
  if (Date.now() - hit.at > TTL_MS) {
    store.delete(fp);
    return null;
  }
  // Refresh LRU position.
  store.delete(fp);
  store.set(fp, hit);
  return hit.data;
}

function set(fp, data) {
  store.set(fp, { data, at: Date.now() });
  while (store.size > MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    store.delete(oldest);
  }
}

function clear() {
  store.clear();
}

module.exports = { fingerprint, get, set, clear };
