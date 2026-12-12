// Checks that a track's trim limits where it is heard in an export, and that the export keeps the
// selected length. Run after `npm run build`, from the project folder:
//   node tests/export-trim.test.cjs
// It needs ffmpeg and ffprobe: the bundled ones from ffmpeg-static and ffprobe-static.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ffmpegBin = require('ffmpeg-static');
const ffprobeBin = require('ffprobe-static').path;
process.env.FFMPEG_PATH = ffmpegBin;
process.env.FFPROBE_PATH = ffprobeBin;
const { exportRange } = require(path.join(__dirname, '..', 'dist', 'main', 'main', 'exportService.js'));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'export-trim-'));
const clip = path.join(dir, 'clip.mkv');
const run = (bin, args) => spawnSync(bin, args, { encoding: 'utf-8', timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'] });

// 10 s clip: video, then a 440 Hz track and an 880 Hz track.
let r = run(ffmpegBin, ['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=10',
  '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=48000',
  '-t', '10', '-map', '0:v', '-map', '1:a', '-map', '2:a', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', clip]);
assert.equal(r.status, 0, r.stderr);

const duration = (f) => parseFloat(run(ffprobeBin, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).stdout);
// Mean loudness of a segment in dB (about -91 when silent).
const meanDb = (f, from, len) => {
  const out = run(ffmpegBin, ['-nostdin', '-ss', String(from), '-t', String(len), '-i', f, '-af', 'volumedetect', '-f', 'null', '-']);
  const m = /mean_volume: (-?[\d.]+) dB/.exec(out.stderr);
  return m ? parseFloat(m[1]) : -91;
};

const base = { clipPath: clip, inSeconds: 0, outSeconds: 5, videoCodec: 'copy', crf: 23 };
const audible = -50; // anything above this counts as sound

async function exportOne(name, trackGains) {
  const out = path.join(dir, `${name}.wav`);
  const [result] = await exportRange({
    ...base,
    outputPath: out,
    trackGains,
    audioOnly: { tracks: [{ index: 0, label: 'track 0' }], codec: 'wav' }
  });
  return result;
}

(async () => {
  // Track 0 trimmed to 1-3 s of the 0-5 s export: silent 0-1 and 3-5, sound in between.
  const trimmed = await exportOne('trimmed', [
    { index: 0, gain: 1, muted: false, trimIn: 1, trimOut: 3 },
    { index: 1, gain: 1, muted: false }
  ]);
  assert.ok(Math.abs(duration(trimmed) - 5) < 0.1, `export is ${duration(trimmed)} s, expected 5`);
  assert.ok(meanDb(trimmed, 0, 1) < -60, 'track sounds before its trim');
  assert.ok(meanDb(trimmed, 1.1, 1.8) > audible, 'track is silent inside its trim');
  assert.ok(meanDb(trimmed, 3.2, 1.8) < -60, 'track sounds after its trim');

  // No trim: the track is audible over the whole export.
  const whole = await exportOne('whole', [{ index: 0, gain: 1, muted: false }]);
  assert.ok(Math.abs(duration(whole) - 5) < 0.1, `export is ${duration(whole)} s, expected 5`);
  for (const from of [0, 2, 3.5]) assert.ok(meanDb(whole, from, 1) > audible, `silent at ${from} s`);

  const source = path.join(dir, 'browser.mp4');
  const fixture = run(ffmpegBin, ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=10',
    '-f', 'lavfi', '-i', 'sine=frequency=440', '-f', 'lavfi', '-i', 'sine=frequency=880',
    '-map', '0:v:0', '-map', '1:a:0', '-map', '2:a:0', '-t', '6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', source]);
  assert.equal(fixture.status, 0, fixture.stderr);
  const probe = (file) => JSON.parse(run(ffprobeBin, ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', file]).stdout);
  const video = (file) => probe(file).streams.find((s) => s.codec_type === 'video');
  const videoHash = (file) => {
    const result = run(ffmpegBin, ['-nostdin', '-v', 'error', '-i', file, '-map', '0:v:0', '-c:v', 'copy', '-f', 'hash', '-']);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  const total = Number(probe(source).format.duration);
  const trackGains = [{ index: 0, gain: 0.8, muted: false, trimIn: 1, trimOut: 3 }, { index: 1, gain: 1, muted: true }];
  const copied = path.join(dir, 'copied.mp4');
  await exportRange({ ...base, clipPath: source, outputPath: copied, outSeconds: total, trackGains });
  assert.equal(videoHash(copied), videoHash(source), 'full clip should preserve compressed video exactly');
  for (const key of ['width', 'height', 'avg_frame_rate', 'start_time', 'duration', 'nb_frames']) {
    assert.equal(video(copied)[key], video(source)[key], key);
  }
  assert.equal(video(copied).codec_name, 'h264');
  assert.equal(video(copied).pix_fmt, 'yuv420p');
  assert.ok(meanDb(copied, 0.2, 0.5) < -60);
  assert.ok(meanDb(copied, 1.2, 1) > audible);
  assert.ok(meanDb(copied, 3.2, 1) < -60);
  const cut = path.join(dir, 'cut.mp4');
  await exportRange({ ...base, clipPath: source, outputPath: cut, inSeconds: 0.7, outSeconds: 4.2, trackGains });
  assert.equal(video(cut).nb_frames, '35');
  assert.equal(Number(video(cut).start_time), 0);
  assert.equal(Number(video(cut).duration), 3.5);
  assert.ok(meanDb(cut, 0.6, 1) > audible);
  assert.ok(meanDb(cut, 2.5, 0.5) < -60);
  console.log('export-trim: all checks passed');
})().catch((err) => {
  console.error('export-trim: FAILED:', err.message);
  process.exitCode = 1;
}).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
