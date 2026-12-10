// Whether a track is audible at clip time t, given its trim (null means unbounded).
export function inTrackTrim(tr: { trimIn: number | null; trimOut: number | null }, t: number): boolean {
  return (tr.trimIn == null || t >= tr.trimIn) && (tr.trimOut == null || t < tr.trimOut);
}
