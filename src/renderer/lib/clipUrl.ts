// Convert an absolute file path into a clip:// URL that the main process serves.
// Works for macOS (/Users/...) and Windows (C:\Users\... → /C:/Users/...).
export function clipUrl(absPath: string | null | undefined): string {
  if (!absPath) return '';
  let p = absPath.replace(/\\/g, '/');
  if (!p.startsWith('/')) p = `/${p}`;
  const encoded = p
    .split('/')
    .map((seg, i) => (i === 0 ? '' : encodeURIComponent(seg)))
    .join('/');
  return `clip://app${encoded}`;
}
