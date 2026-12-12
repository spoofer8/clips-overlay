// After npm run build: node tests/upload-fixture.test.cjs [directory containing baseline main JS]
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const ffmpeg = require('ffmpeg-static');
process.env.FFMPEG_PATH = ffmpeg;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clips-upload-'));
const fakeElectron = { app: { getPath: () => dir }, safeStorage: { decryptString: () => 'fixture-only' } };
const main = path.resolve(__dirname, '../dist/main/main');
const originalLoad = Module._load;
Module._load = function (name, ...args) {
  return name === 'electron' ? fakeElectron : originalLoad.call(this, name, ...args);
};
const { ClipDb } = require(path.join(main, 'clipDb.js'));
const after = require(path.join(main, 'fireshareService.js')).uploadClip;
const before = process.argv[2] && require(path.resolve(process.argv[2], 'fireshareService.js')).uploadClip;
Module._load = originalLoad;

const run = (args) => {
  const result = spawnSync(ffmpeg, ['-nostdin', ...args], { encoding: 'utf8', timeout: 25_000 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stderr;
};
const meanDb = (file, from, duration, filter = '') => {
  const result = spawnSync(ffmpeg, ['-nostdin', '-ss', String(from), '-i', file, '-t', String(duration),
    '-vn', '-af', `${filter}volumedetect`, '-f', 'null', '-'], { encoding: 'utf8', timeout: 10_000 });
  const mean = result.stderr.match(/mean_volume: ([-\d.]+) dB/);
  return mean ? Number(mean[1]) : null;
};

// Loopback uses HTTP only inside this test; the production client still requires HTTPS.
const originalRequest = https.request;
https.request = (url, ...args) => http.request(url.replace('https:', 'http:'), ...args);
const originalFetch = global.fetch;
global.fetch = (url, ...args) => originalFetch(url.replace('https:', 'http:'), ...args);
let posted, uploadBytes, indexReady;
const served = path.join(dir, 'served.mp4');
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'POST') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    uploadBytes = body.length;
    const start = body.indexOf('Content-Type: video/mp4\r\n\r\n') + 'Content-Type: video/mp4\r\n\r\n'.length;
    fs.writeFileSync(served, body.subarray(start, body.lastIndexOf('\r\n--')));
    posted = performance.now();
    // Hold indexing constant to separate simulated server work from the polling delay.
    indexReady = posted + 400;
    res.writeHead(201).end();
  } else if (url.pathname === '/media') {
    fs.createReadStream(served).pipe(res);
  } else {
    const exists = indexReady !== undefined && performance.now() >= indexReady;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ exists, url: exists ? `/w/${url.searchParams.get('video_id')}` : undefined }));
  }
});

(async () => {
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  const origin = `https://127.0.0.1:${server.address().port}`;
  fs.writeFileSync(path.join(dir, 'fireshare.json'), JSON.stringify({ url: origin, token: 'fixture-only' }));
  for (const [resolution, seconds, audio] of [['1280x720', 6, 1], ['1920x1080', 10, 2]]) {
    const clipPath = path.join(dir, `source-${audio}.mkv`);
    run(['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=${resolution}:rate=30`,
      '-f', 'lavfi', '-i', 'sine=frequency=440', ...(audio === 2 ? ['-f', 'lavfi', '-i', 'sine=frequency=880'] : []),
      '-map', '0:v', '-map', '1:a', ...(audio === 2 ? ['-map', '2:a'] : []), '-t', String(seconds),
      '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', clipPath]);
    const mix = [{ index: 0, gain: 1, muted: false }, ...(audio === 2 ? [{ index: 1, gain: 1, muted: false, trimIn: 2, trimOut: 5 }] : [])];
    const opts = { clipPath, outputPath: '', inSeconds: 0, outSeconds: seconds, videoCodec: 'h264', crf: 18, trackGains: mix };
    async function upload(label, implementation, options = opts) {
      let uploadStart, exportEnd, processingStart;
      posted = indexReady = undefined;
      const begin = performance.now();
      const result = await implementation(options, (event) => {
        const now = performance.now();
        if (event.stage === 'exporting' && event.percent === 100) exportEnd = now;
        if (event.stage === 'uploading') uploadStart ??= now;
        if (event.stage === 'processing') processingStart = now;
      });
      assert.equal(result.ok, true, result.error);
      assert.ok(posted && processingStart && exportEnd && uploadStart);
      console.log(JSON.stringify({ label, resolution, seconds, uploadBytes, exportMs: Math.round(exportEnd - begin),
        transferMs: Math.round(processingStart - uploadStart), serverFixtureMs: 400,
        indexWaitMs: Math.round(performance.now() - processingStart) }));
      const servedBytes = await fetch(`${origin}/media`);
      const downloaded = path.join(dir, 'downloaded.mp4');
      fs.writeFileSync(downloaded, Buffer.from(await servedBytes.arrayBuffer()));
      return { downloaded, url: result.url };
    }
    if (before) await upload('before', before);
    const { downloaded, url } = await upload('after', after);
    assert.ok(meanDb(downloaded, 0.5, 0.7) > -40, 'expected audible audio');
    if (audio === 2) {
      const isolate880 = 'bandpass=f=880:w=35,';
      assert.ok(meanDb(downloaded, 0.5, 0.7, isolate880) < -48);
      assert.ok(meanDb(downloaded, 2.5, 1, isolate880) > -35);
      assert.ok(meanDb(downloaded, 5.5, 1, isolate880) < -48);
    }
    assert.match(url, /\/w\/[a-f0-9]{32}$/);
    const db = new ClipDb();
    const meta = (clipId) => ({ clipId, tags: [], favorite: false, lastPosition: 3, trackLevels: [] });
    db.save(meta('other-clip'));
    db.saveFireshareLink('source-clip', url);
    db.save(meta('source-clip')); // a later renderer metadata autosave must not erase the link
    db.close();
    const reopened = new ClipDb();
    assert.equal(reopened.get('source-clip').fireshareUrl, url);
    assert.equal(reopened.get('source-clip').lastPosition, 3);
    assert.equal(reopened.get('other-clip').fireshareUrl, undefined);
    if (audio === 1) {
      const muted = await upload('intentionally muted', after, { ...opts, trackGains: [{ ...mix[0], muted: true }] });
      assert.equal(meanDb(muted.downloaded, 0.5, 1), null);
    }
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  server.closeAllConnections();
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
