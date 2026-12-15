/** A release version (1.2.3) as numbers; null for anything else, prereleases included. */
function release(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v ?? ""));
  return m ? m.slice(1).map(Number) : null;
}

/** Is `a` a newer release than `b`? Ignore prereleases when deciding whether to restart the server. */
export function isNewer(a, b) {
  const x = release(a), y = release(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}
