// Dojo Pass DNA card art: a byte-for-byte port of contracts/src/dna/DojoPassDNARenderer.sol, so the page can preview
// the pass a wallet will mint and draw roster thumbnails without an RPC call per card. A minted pass's own
// tokenURI (on-chain, data:application/json;base64) is the source of truth; dryrun.mjs checks the two match.
// Pure functions, no dependencies: the page and dryrun.mjs both import it.
//
// Genes (address bytes b0..b19): virtue = b0 % 7, lacquer = b1 % 8, petals = 5 + b2 % 5, half-turns = 3 + b3 % 4,
// phase = b4 % 64, base pair i = (b[i % 20] >> ((i >> 4) * 2)) & 3 -> A T G C.
// Level = min(99, days held); rank = level / 20; rungs lit = min(24, 4 + level / 2).

export const VIRTUES = [
  { k: '義', name: 'Gi', en: 'Rectitude', label: 'GI · RECTITUDE' },
  { k: '勇', name: 'Yū', en: 'Courage', label: 'YŪ · COURAGE' },
  { k: '仁', name: 'Jin', en: 'Benevolence', label: 'JIN · BENEVOLENCE' },
  { k: '礼', name: 'Rei', en: 'Respect', label: 'REI · RESPECT' },
  { k: '誠', name: 'Makoto', en: 'Honesty', label: 'MAKOTO · HONESTY' },
  { k: '誉', name: 'Meiyo', en: 'Honour', label: 'MEIYO · HONOUR' },
  { k: '忠', name: 'Chūgi', en: 'Loyalty', label: 'CHŪGI · LOYALTY' },
];
const LACQUERS = [
  { name: 'Shu vermilion', a: '#b5341f', b: '#e5786a' },
  { name: 'Lotus', a: '#b86a80', b: '#f6dde3' },
  { name: 'Gold leaf', a: '#8a6a2a', b: '#ecd08a' },
  { name: 'Ai indigo', a: '#2c4a7a', b: '#8fb3e6' },
  { name: 'Matcha', a: '#4e6b2f', b: '#b9d48a' },
  { name: 'Fuji wisteria', a: '#5d4a8a', b: '#c4b2ec' },
  { name: 'Sumi silver', a: '#5a5a5a', b: '#d6d6d6' },
  { name: 'Kaki persimmon', a: '#a8521c', b: '#f0a868' },
];
const RANKS = ['Kohai', 'Deshi', 'Senpai', 'Sensei', 'Shihan'];
const SINE = [0, 98, 195, 290, 383, 471, 556, 634, 707, 773, 831, 882, 924, 957, 981, 995, 1000];

function sin64(k) {
  k %= 64;
  const q = k < 16 ? k : k < 32 ? 32 - k : k < 48 ? k - 32 : 64 - k;
  return k < 32 ? SINE[q] : -SINE[q];
}

/** 20 bytes of a 0x address (checksummed or not). Throws on anything else. */
function addrBytes(address) {
  const h = String(address || '').toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{40}$/.test(h)) throw new Error(`not an address: ${address}`);
  return Array.from({ length: 20 }, (_, i) => parseInt(h.slice(i * 2, i * 2 + 2), 16));
}

/** tokenId of a holder, as a decimal string (same as DojoPassDNA.tokenIdOf). */
export function tokenIdOf(address) {
  addrBytes(address);
  return BigInt('0x' + String(address).slice(2)).toString();
}

/** Lower-cased trait name → value, from ERC-721 metadata `attributes` ([{trait_type, value}]). */
function traitMap(attributes) {
  const m = {};
  for (const a of Array.isArray(attributes) ? attributes : []) {
    if (a && a.trait_type != null) m[String(a.trait_type).toLowerCase()] = a.value;
  }
  return m;
}

/**
 * The genes of one pass. `level` (days held) comes from `opts.level`, or a `Level` attribute in on-chain metadata;
 * 0 for a pass not minted yet.
 */
export function genesOf(address, attributes = [], opts = {}) {
  const b = addrBytes(address);
  const t = traitMap(attributes);
  const raw = Number(opts.level ?? t.level ?? 0);
  const level = Number.isFinite(raw) && raw > 0 ? Math.min(99, Math.floor(raw)) : 0;
  const pairs = Array.from({ length: 24 }, (_, i) => 'ATGC'[(b[i % 20] >> ((i >> 4) * 2)) & 3]);
  return {
    address,
    tokenId: tokenIdOf(address),
    virtue: VIRTUES[b[0] % 7],
    lacquer: LACQUERS[b[1] % 8],
    petals: 5 + (b[2] % 5),
    half: 3 + (b[3] % 4),
    phase: b[4] % 64,
    level,
    rank: RANKS[Math.min(4, Math.floor(level / 20))],
    lit: Math.min(24, 4 + Math.floor(level / 2)),
    pairs,
    sequence: pairs.join(''),
    sfx: String(address).slice(2, 10).toLowerCase(),
    traits: t,
  };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`.toLowerCase();

/** The SVG the renderer draws for `address` (minted). With `opts.preview` it is dimmed and stamped 見本 (sample). */
export function dnaSvg(address, attributes = [], opts = {}) {
  const g = genesOf(address, attributes, opts);
  const { a, b, name } = g.lacquer;
  const s = g.sfx;
  const dx = (angle) => Math.trunc((46 * sin64(g.phase + angle)) / 1000);
  let out = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 420">';
  out += `<defs><linearGradient id="bg${s}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#241d18"/><stop offset=".45" stop-color="#15110f"/><stop offset="1" stop-color="#0b0908"/></linearGradient>`;
  out += `<radialGradient id="gl${s}" cx=".5" cy=".55" r=".5"><stop offset="0" stop-color="${a}" stop-opacity=".45"/><stop offset="1" stop-color="${a}" stop-opacity="0"/></radialGradient>`;
  out += `<linearGradient id="pt${s}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b}"/><stop offset="1" stop-color="${a}"/></linearGradient><linearGradient id="gd${s}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ecd08a"/><stop offset=".5" stop-color="#c9a24a"/><stop offset="1" stop-color="#8a6a2a"/></linearGradient></defs>`;
  out += `<rect x="2" y="2" width="296" height="416" rx="18" fill="url(#bg${s})" stroke="url(#gd${s})" stroke-width="2.5"/><rect x="10" y="10" width="280" height="400" rx="13" fill="none" stroke="#c9a24a" stroke-opacity=".3"/><ellipse cx="150" cy="240" rx="130" ry="120" fill="url(#gl${s})"/>`;
  for (let i = 0; i < g.petals; i++) {
    out += `<ellipse cx="150" cy="62" rx="8" ry="17" fill="url(#pt${s})" opacity=".9" transform="rotate(${Math.floor((360 * i) / g.petals)} 150 80)"/>`;
  }
  out += `<circle cx="150" cy="80" r="21" fill="#0b0908" stroke="url(#gd${s})" stroke-width="2"/><text x="150" y="88" text-anchor="middle" font-family="serif" font-weight="800" font-size="22" fill="#ecd08a">${g.virtue.k}</text><text x="150" y="128" text-anchor="middle" font-family="serif" font-weight="700" font-size="13" letter-spacing="3" fill="#c9a24a">${g.virtue.label}</text>`;
  const pa = [], pb = [];
  for (let j = 0; j <= 24; j++) {
    const d = dx(Math.floor((j * g.half * 32) / 24));
    const y = 150 + Math.floor((j * 180) / 24);
    pa.push(`${150 + d},${y}`);
    pb.push(`${150 - d},${y}`);
  }
  out += `<polyline points="${pa.join(' ')}" fill="none" stroke="${b}" stroke-width="2" opacity=".85"/><polyline points="${pb.join(' ')}" fill="none" stroke="#c9a24a" stroke-width="2" opacity=".85"/>`;
  for (let i = 0; i < 24; i++) {
    const d = dx(Math.floor(((2 * i + 1) * g.half * 32) / 48));
    const x1 = 150 + d, x2 = 150 - d;
    const y = 150 + Math.floor(((2 * i + 1) * 180) / 48);
    const on = i < g.lit;
    const col = !on ? '#3a302a' : g.pairs[i] === 'A' || g.pairs[i] === 'T' ? b : '#ecd08a';
    out += `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${col}" stroke-width="${on ? 3 : 2}" stroke-linecap="round" opacity="${on ? '.95' : '.6'}"/>`;
    if (on) out += `<circle cx="${x1}" cy="${y}" r="2.4" fill="${b}"/><circle cx="${x2}" cy="${y}" r="2.4" fill="#ecd08a"/>`;
  }
  out += `<text x="24" y="360" font-family="sans-serif" font-size="10" letter-spacing="2" fill="#a8977c">RANK</text><text x="24" y="377" font-family="serif" font-weight="700" font-size="15" fill="#efe4cf">${g.rank}</text><text x="150" y="360" text-anchor="middle" font-family="sans-serif" font-size="10" letter-spacing="2" fill="#a8977c">LEVEL</text><text x="150" y="377" text-anchor="middle" font-family="serif" font-weight="700" font-size="15" fill="#efe4cf">${g.level}</text><text x="24" y="400" font-family="monospace" font-size="10" fill="#a8977c">${short(address)}</text><text x="200" y="400" text-anchor="end" font-family="sans-serif" font-size="9" letter-spacing="1.5" fill="#a8977c">${name.toUpperCase()}</text>`;
  if (opts.preview) {
    out += '<g transform="translate(250 372) rotate(-8)"><rect x="-22" y="-22" width="44" height="44" rx="6" fill="#3a302a" opacity=".92"/><rect x="-18" y="-18" width="36" height="36" rx="4" fill="none" stroke="#efe4cf" stroke-opacity=".6"/><text x="0" y="5" text-anchor="middle" font-family="serif" font-weight="800" font-size="13" fill="#efe4cf">見本</text></g><rect x="2" y="2" width="296" height="416" rx="18" fill="#0b0908" opacity=".35"/>';
  } else {
    out += '<g transform="translate(250 372) rotate(-8)"><rect x="-22" y="-22" width="44" height="44" rx="6" fill="#b5341f" opacity=".92"/><rect x="-18" y="-18" width="36" height="36" rx="4" fill="none" stroke="#efe4cf" stroke-opacity=".6"/><text x="0" y="8" text-anchor="middle" font-family="serif" font-weight="800" font-size="22" fill="#efe4cf">魂</text></g>';
  }
  return out + '</svg>';
}

/** Image URL from metadata, only if it is safe to put in an <img src>: https, ipfs (via a gateway) or data:image. */
export function safeImage(url) {
  const u = String(url || '').trim();
  if (/^ipfs:\/\//i.test(u)) return 'https://ipfs.io/ipfs/' + u.slice(7).replace(/^ipfs\//i, '');
  if (/^https:\/\//i.test(u) || /^data:image\/(png|jpeg|gif|webp|svg\+xml)[;,]/i.test(u)) return u;
  return '';
}

/** UTF-8 text of a base64 string (atob alone would garble the kanji). */
export function b64utf8(b64) {
  const bin = atob(b64);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/**
 * Metadata JSON behind a tokenURI: data:application/json (plain or base64, as the on-chain renderer returns),
 * https:// or ipfs://. Returns null when the URI is empty or does not give JSON.
 */
export async function fetchMetadata(uri, { fetchImpl = globalThis.fetch, timeoutMs = 6000 } = {}) {
  const u = String(uri || '').trim();
  if (!u) return null;
  try {
    const m = u.match(/^data:application\/json(;base64)?,(.*)$/is);
    if (m) return JSON.parse(m[1] ? b64utf8(m[2]) : decodeURIComponent(m[2]));
    const url = /^ipfs:\/\//i.test(u) ? 'https://ipfs.io/ipfs/' + u.slice(7) : u;
    if (!/^https?:\/\//i.test(url)) return null;
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl && setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetchImpl(url, { signal: ctl?.signal });
      if (!r.ok) return null;
      const j = await r.json();
      return j && typeof j === 'object' ? j : null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return null;
  }
}
