// Utilities process worker for expensive filesystem / binary parsing work.
//
// Why this exists: conflict detection parses every active .mod / .level file and walks
// every mod directory. Doing that inside the main process freezes the window, because
// Electron's main process is the one servicing the OS event loop. Running it here keeps
// the UI responsive and also isolates crashes (a malformed .mod can no longer take down
// the whole app).
//
// The worker is long-lived on purpose: the result cache in lib/result-cache.js only helps
// if the process survives between requests.

const { detectConflicts } = require('../lib/conflict-detector');
const zoneDiff = require('../lib/zone-diff');

function send(msg) {
  process.parentPort.postMessage(msg);
}

process.parentPort.on('message', (event) => {
  const request = event.data || {};
  const { id, type, payload } = request;
  if (id === undefined) return;

  const onProgress = (p) => send({ id, type: 'progress', phase: p.phase, done: p.done, total: p.total });

  try {
    let data;
    switch (type) {
      case 'detect-conflicts':
        data = detectConflicts(payload.activeMods, payload.gamePath, onProgress);
        break;
      case 'diff-sector':
        data = zoneDiff.diffSector(payload.zonePath, payload.gamePath, payload.zx, payload.zy);
        break;
      case 'diff-sector-conflict':
        data = zoneDiff.diffSectorConflict(payload.zonePathsByMod, payload.gamePath, payload.zx, payload.zy);
        break;
      case 'invalidate-conflict-cache':
        // eslint-disable-next-line global-require
        require('../lib/result-cache').clear();
        data = { cleared: true };
        break;
      default:
        throw new Error(`unknown worker request: ${type}`);
    }
    send({ id, type: 'result', data });
  } catch (err) {
    send({ id, type: 'error', message: err && err.message ? err.message : String(err) });
  }
});
