// Dojo Pass DNA card art. Pure functions, no dependencies: the page and dryrun.mjs both import it.
// Every pass is drawn from its holder's address (tokenId = uint160(holder)), so the same wallet always gets the
// same helix, crest and colours, and anyone can preview their pass before minting. When the trait service
// (the base URI) answers, its attributes are listed and `level` / `virtue` / `rank` steer the drawing.

export const VIRTUES = [
  { k: '義', name: 'Gi', en: 'Rectitude' },
  { k: '勇', name: 'Yū', en: 'Courage' },
  { k: '仁', name: 'Jin', en: 'Benevolence' },
  { k: '礼', name: 'Rei', en: 'Respect' },
  { k: '誠', name: 'Makoto', en: 'Honesty' },
  { k: '誉', name: 'Meiyo', en: 'Honour' },
  { k: '忠', name: 'Chūgi', en: 'Loyalty' },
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
const BASES = ['A', 'T', 'G', 'C'];

/** 20 bytes of a 0x address (checksummed or not). Throws on anything else. */
function addrBytes(address) {
  const h = String(address || '').toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{40}$/.test(h)) throw new Error(`not an address: ${address}`);
  return Array.from({ length: 20 }, (_, i) => parseInt(h.slice(i * 2, i * 2 + 2), 16));
}

/** Small deterministic PRNG (xorshift32) seeded by FNV-1a over the address bytes. */
function rng(bytes) {
  let s = 0x811c9dc5;
  for (const b of bytes) s = Math.imul(s ^ b, 0x01000193) >>> 0;
  s ||= 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 0x100000000;
  };
}

/** tokenId of a holder, as a decimal string (same as DojoPassDNA.tokenIdOf). */
export function tokenIdOf(address) {
  return BigInt('0x' + addrBytes(address).map((b) => b.toString(16).padStart(2, '0')).join('')).toString();
}

/** Lower-cased trait name → value, from ERC-721 metadata `attributes` ([{trait_type, value}]). */
function traitMap(attributes) {
  const m = {};
  for (const a of Array.isArray(attributes) ? attributes : []) {
    if (a && a.trait_type != null) m[String(a.trait_type).toLowerCase()] = a.value;
  }
  return m;
}

/** The genes of one pass: everything the card shows, from the address plus optional trait-service attributes. */
export function genesOf(address, attributes = []) {
  const bytes = addrBytes(address);
  const r = rng(bytes);
  const t = traitMap(attributes);
  const byName = VIRTUES.find((v) => [v.name, v.en, v.k].some((x) => String(x).toLowerCase() === String(t.virtue ?? '').toLowerCase()));
  const virtue = byName || VIRTUES[bytes[0] % VIRTUES.length];
  const lacquer = LACQUERS[bytes[1] % LACQUERS.length];
  const levelRaw = Number(t.level);
  const level = Number.isFinite(levelRaw) && levelRaw >= 0 ? Math.min(99, Math.floor(levelRaw)) : 0;
  const rank = t.rank != null ? String(t.rank) : RANKS[Math.min(RANKS.length - 1, Math.floor(level / 20))];
  const pairs = Array.from({ length: 24 }, (_, i) => {
    const b = bytes[i % 20] >> ((i >> 4) * 2);
    return BASES[b & 3];
  });
  return {
    address,
    tokenId: tokenIdOf(address),
    virtue, lacquer, rank, level,
    petals: 5 + (bytes[2] % 5), // 5-9 lotus petals
    twist: 1.5 + r() * 1.5, // helix turns over the card
    phase: r() * Math.PI * 2,
    pairs,
    sequence: pairs.join(''),
    // rungs lit: a fresh pass shows 4 of 24; each level lights more, all 24 by level 40
    lit: Math.min(24, 4 + Math.floor(level / 2)),
    traits: t,
  };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/**
 * SVG string for a pass card (300×420 viewBox). `opts.preview` draws it unminted (dimmed, "preview" seal).
 * All text drawn from metadata is escaped; no external references, so it is safe to inline.
 */
export function dnaSvg(address, attributes = [], opts = {}) {
  const g = genesOf(address, attributes);
  const { a, b } = g.lacquer;
  const uid = `d${g.tokenId.slice(-8)}${opts.preview ? 'p' : ''}`;
  const cx = 150, top = 150, bottom = 330, amp = 46;
  const rungs = [];
  const strandA = [], strandB = [];
  for (let i = 0; i <= 60; i++) {
    const y = top + ((bottom - top) * i) / 60;
    const th = g.phase + (i / 60) * g.twist * Math.PI * 2;
    strandA.push(`${(cx + amp * Math.sin(th)).toFixed(1)},${y.toFixed(1)}`);
    strandB.push(`${(cx - amp * Math.sin(th)).toFixed(1)},${y.toFixed(1)}`);
  }
  g.pairs.forEach((base, i) => {
    const y = top + ((bottom - top) * (i + 0.5)) / 24;
    const th = g.phase + ((i + 0.5) / 24) * g.twist * Math.PI * 2;
    const x1 = cx + amp * Math.sin(th), x2 = cx - amp * Math.sin(th);
    const on = i < g.lit;
    const col = base === 'A' || base === 'T' ? b : 'var(--dna-gold,#ecd08a)';
    rungs.push(`<line x1="${x1.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${on ? col : '#3a302a'}" stroke-width="${on ? 3 : 2}" stroke-linecap="round" opacity="${on ? 0.95 : 0.6}"/>`);
    if (on) rungs.push(`<circle cx="${x1.toFixed(1)}" cy="${y.toFixed(1)}" r="2.4" fill="${b}"/><circle cx="${x2.toFixed(1)}" cy="${y.toFixed(1)}" r="2.4" fill="#ecd08a"/>`);
  });
  const petals = Array.from({ length: g.petals }, (_, i) => {
    const ang = (360 / g.petals) * i;
    return `<ellipse cx="150" cy="62" rx="8" ry="17" fill="url(#${uid}p)" opacity=".9" transform="rotate(${ang} 150 80)"/>`;
  }).join('');
  const seal = opts.preview ? '見本' : '魂';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 420" role="img" aria-label="Dojo Pass DNA ${esc(short(address))}, ${esc(g.virtue.en)}">
<defs>
  <linearGradient id="${uid}bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#241d18"/><stop offset=".45" stop-color="#15110f"/><stop offset="1" stop-color="#0b0908"/></linearGradient>
  <radialGradient id="${uid}glow" cx=".5" cy=".55" r=".5"><stop offset="0" stop-color="${a}" stop-opacity=".45"/><stop offset="1" stop-color="${a}" stop-opacity="0"/></radialGradient>
  <linearGradient id="${uid}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b}"/><stop offset="1" stop-color="${a}"/></linearGradient>
  <linearGradient id="${uid}gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ecd08a"/><stop offset=".5" stop-color="#c9a24a"/><stop offset="1" stop-color="#8a6a2a"/></linearGradient>
</defs>
<rect x="2" y="2" width="296" height="416" rx="18" fill="url(#${uid}bg)" stroke="url(#${uid}gold)" stroke-width="2.5"/>
<rect x="10" y="10" width="280" height="400" rx="13" fill="none" stroke="#c9a24a" stroke-opacity=".3"/>
<ellipse cx="150" cy="240" rx="130" ry="120" fill="url(#${uid}glow)"/>
<g>${petals}<circle cx="150" cy="80" r="21" fill="#0b0908" stroke="url(#${uid}gold)" stroke-width="2"/>
<text x="150" y="88" text-anchor="middle" font-family="'Shippori Mincho',serif" font-weight="800" font-size="22" fill="#ecd08a">${esc(g.virtue.k)}</text></g>
<text x="150" y="128" text-anchor="middle" font-family="'Shippori Mincho',serif" font-weight="700" font-size="13" letter-spacing="3" fill="#c9a24a">${esc(g.virtue.name.toUpperCase())} · ${esc(g.virtue.en.toUpperCase())}</text>
<polyline points="${strandA.join(' ')}" fill="none" stroke="${b}" stroke-width="2" opacity=".85"/>
<polyline points="${strandB.join(' ')}" fill="none" stroke="#c9a24a" stroke-width="2" opacity=".85"/>
${rungs.join('')}
<text x="24" y="360" font-family="'Noto Sans JP',sans-serif" font-size="10" letter-spacing="2" fill="#a8977c">RANK</text>
<text x="24" y="377" font-family="'Shippori Mincho',serif" font-weight="700" font-size="15" fill="#efe4cf">${esc(g.rank)}</text>
<text x="150" y="360" text-anchor="middle" font-family="'Noto Sans JP',sans-serif" font-size="10" letter-spacing="2" fill="#a8977c">LEVEL</text>
<text x="150" y="377" text-anchor="middle" font-family="'Shippori Mincho',serif" font-weight="700" font-size="15" fill="#efe4cf">${g.level}</text>
<text x="24" y="400" font-family="ui-monospace,Menlo,monospace" font-size="10" fill="#a8977c">${esc(short(address))}</text>
<text x="200" y="400" text-anchor="end" font-family="'Noto Sans JP',sans-serif" font-size="9" letter-spacing="1.5" fill="#a8977c">${esc(g.lacquer.name.toUpperCase())}</text>
<g transform="translate(250 372) rotate(-8)"><rect x="-22" y="-22" width="44" height="44" rx="6" fill="${opts.preview ? '#3a302a' : '#b5341f'}" opacity=".92"/><rect x="-18" y="-18" width="36" height="36" rx="4" fill="none" stroke="#efe4cf" stroke-opacity=".6"/>
<text x="0" y="${opts.preview ? 5 : 8}" text-anchor="middle" font-family="'Shippori Mincho',serif" font-weight="800" font-size="${opts.preview ? 13 : 22}" fill="#efe4cf">${seal}</text></g>
${opts.preview ? '<rect x="2" y="2" width="296" height="416" rx="18" fill="#0b0908" opacity=".35"/>' : ''}
</svg>`;
}

/** Image URL from metadata, only if it is safe to put in an <img src>: https, ipfs (via a gateway) or data:image. */
export function safeImage(url) {
  const u = String(url || '').trim();
  if (/^ipfs:\/\//i.test(u)) return 'https://ipfs.io/ipfs/' + u.slice(7).replace(/^ipfs\//i, '');
  if (/^https:\/\//i.test(u) || /^data:image\/(png|jpeg|gif|webp|svg\+xml)[;,]/i.test(u)) return u;
  return '';
}

/**
 * Metadata JSON behind a tokenURI: data:application/json (plain or base64), https:// or ipfs://.
 * Returns null when the URI is empty or the service does not answer with JSON (the card then uses address genes).
 */
export async function fetchMetadata(uri, { fetchImpl = globalThis.fetch, timeoutMs = 6000 } = {}) {
  const u = String(uri || '').trim();
  if (!u) return null;
  try {
    const m = u.match(/^data:application\/json(;base64)?,(.*)$/is);
    if (m) return JSON.parse(m[1] ? atob(m[2]) : decodeURIComponent(m[2]));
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
