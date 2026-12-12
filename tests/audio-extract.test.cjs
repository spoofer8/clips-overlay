// After npm run build: node tests/audio-extract.test.cjs [path to a multi-track clip]
// Without an argument it makes a 20 s, three-track clip. Cache lives in a temp folder.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const ffmpeg = require('ffmpeg-static');
const ffprobe = require('ffprobe-static');
process.env.FFMPEG_PATH = ffmpeg;
process.env.FFPROBE_PATH = ffprobe.path;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clips-audio-'));
const fakeElectron = { app: { getPath: () => dir } };
const originalLoad = Module._load;
Module._load = function (name, ...args) {
  return name === 'electron' ? fakeElectron : originalLoad.call(this, name, ...args);
};
const { extractTracks } = require(path.resolve(__dirname, '../dist/main/main/audioService.js'));
const { generateThumbnails } = require(path.resolve(__dirname, '../dist/main/main/ffmpegService.js'));
Module._load = originalLoad;

let clip = process.argv[2];
if (!clip) {
  clip = path.join(dir, 'clip.mp4');
  const r = spawnSync(ffmpeg, ['-nostdin', '-v', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000',
    '-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=48000',
    '-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=48000',
    '-map', '0:v', '-map', '1:a', '-map', '2:a', '-map', '3:a', '-t', '20',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', clip],
  { encoding: 'utf8', timeout: 30_000 });
  assert.equal(r.status, 0, r.stderr);
}

(async () => {
  const seen = [];
  let t = Date.now();
  const cold = await extractTracks(clip, (p) => seen.push(p));
  const coldMs = Date.now() - t;
  assert.equal(cold.length, 3, 'one entry per audio track');
  for (const track of cold) {
    assert.ok(fs.existsSync(track.wavPath), 'wav written');
    assert.ok(!fs.existsSync(`${track.wavPath}.part`), 'no temp wav left');
    assert.equal(track.peaks.length, 300);
    assert.ok(Math.max(...track.peaks) > 0.1, 'waveform has signal');
  }
  assert.equal(seen[seen.length - 1], 100, 'progress ends at 100');
  assert.ok(seen.every((p, i) => i === 0 || p >= 0), 'progress is a percentage');
  assert.ok(seen.every((p) => p >= 0 && p <= 100));
  assert.equal(fs.readdirSync(path.dirname(cold[0].wavPath)).filter((f) => f.endsWith('.raw')).length, 0, 'no raw scratch left');

  t = Date.now();
  const warm = await extractTracks(clip);
  const warmMs = Date.now() - t;
  assert.deepEqual(warm.map((x) => x.wavPath), cold.map((x) => x.wavPath));
  assert.ok(warmMs < coldMs || warmMs < 400, 'cached load must not re-extract');

  // A cache entry missing its peaks (an interrupted run) is rebuilt, not trusted.
  fs.rmSync(cold[1].peaksPath);
  const repaired = await extractTracks(clip);
  assert.equal(repaired[1].peaks.length, 300);

  // Thumbnails are grabbed by seeking: all 24 exist, are real images, and a cached run is reused.
  t = Date.now();
  const thumbs = await generateThumbnails(clip, 24);
  const thumbMs = Date.now() - t;
  assert.equal(thumbs.paths.length, 24);
  for (const f of thumbs.paths) assert.ok(fs.statSync(f).size > 200, `thumbnail ${f} is a real image`);
  assert.equal(new Set(thumbs.paths).size, 24, 'each strip position has its own frame');
  assert.deepEqual((await generateThumbnails(clip, 24)).paths, thumbs.paths);

  console.log(`audio-extract: thumbnails ${thumbMs} ms`);
  console.log(`audio-extract: all checks passed (cold ${coldMs} ms, cached ${warmMs} ms)`);
  fs.rmSync(dir, { recursive: true, force: true });
})().catch((err) => {
  console.error('audio-extract: FAILED:', err.message);
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(1);
});
