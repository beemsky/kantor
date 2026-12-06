// Model names and token formatting, shared by browser and bridge.

const FAMILIES = ['mythos', 'fable', 'opus', 'sonnet', 'haiku'];

export function modelFamily(model) {
  const s = String(model || '').toLowerCase();
  return FAMILIES.find((f) => s.includes(f)) || (s ? 'other' : null);
}

export function shortModel(model) {
  if (!model) return null;
  const s = String(model).toLowerCase().trim();
  if (!s || s === 'inherit' || s === '<synthetic>') return null;
  const cap = (w) => w[0].toUpperCase() + w.slice(1);

  let m = s.match(/claude-(\d+)(?:-(\d))?-(opus|sonnet|haiku)/);
  if (m) return `${cap(m[3])} ${m[1]}${m[2] ? '.' + m[2] : ''}`;
  m = s.match(/(mythos|fable|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2})(?=$|-|\[))?/);
  if (m) return `${cap(m[1])} ${m[2]}${m[3] ? '.' + m[3] : ''}`;
  const fam = FAMILIES.find((f) => s === f);
  if (fam) return cap(fam);
  return model.length > 18 ? model.slice(0, 17) + '…' : model;
}

export function emptyTokens() {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
}

export function totalTokens(t) {
  if (!t) return 0;
  return (t.input || 0) + (t.output || 0) + (t.cacheRead || 0) + (t.cacheWrite || 0);
}

export function fmtTokens(n) {
  n = Number(n) || 0;
  if (n < 1000) return String(n);
  if (n < 10_000) return (n / 1000).toFixed(1) + 'k';
  if (n < 1_000_000) return Math.round(n / 1000) + 'k';
  return (n / 1_000_000).toFixed(n < 10_000_000 ? 2 : 1) + 'M';
}

// Reads a Claude API usage object from a transcript line.
export function usageFromApi(u) {
  if (!u) return null;
  return {
    input: u.input_tokens || 0,
    output: u.output_tokens || 0,
    cacheRead: u.cache_read_input_tokens || 0,
    cacheWrite: u.cache_creation_input_tokens || 0,
  };
}
