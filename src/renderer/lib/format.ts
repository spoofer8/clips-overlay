export function timecode(seconds: number, fps = 60): string {
  if (!isFinite(seconds) || seconds < 0) seconds = 0;
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const f = Math.floor((seconds % 1) * fps);
  return `${pad(m)}:${pad(s)}:${pad(f)}`;
}

export function shortDuration(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${pad(s)}`;
}

export function fileSize(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function totalSize(bytes: number): string {
  return fileSize(bytes);
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function inferGameFromName(name: string): string | undefined {
  const lower = name.toLowerCase();
  if (lower.includes('fortnite')) return 'Fortnite';
  if (lower.includes('apex')) return 'Apex Legends';
  if (lower.includes('valorant')) return 'Valorant';
  if (lower.includes('cs2') || lower.includes('counter')) return 'CS2';
  if (lower.includes('overwatch')) return 'Overwatch';
  if (lower.includes('league')) return 'League of Legends';
  return undefined;
}

export function isToday(iso: string): boolean {
  const d = new Date(iso);
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
}
