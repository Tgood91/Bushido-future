// Shared metadata for the Dojo Pass DNA Drop (SeaDrop clone): one compact on-chain card for every token.
const pts = (sign) => Array.from({ length: 13 }, (_, j) => `${150 + sign * Math.round(46 * Math.sin(j * Math.PI / 4))},${150 + j * 15}`).join(' ');
const rungs = Array.from({ length: 12 }, (_, i) => {
  const y = 157 + i * 15, dx = Math.round(46 * Math.sin((i + 0.5) * Math.PI / 4));
  return `<line x1="${150 - dx}" y1="${y}" x2="${150 + dx}" y2="${y}"/>`;
}).join('');
const petals = Array.from({ length: 8 }, (_, i) => `<ellipse cx="150" cy="62" rx="8" ry="17" transform="rotate(${i * 45} 150 80)"/>`).join('');
export const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 420"><rect x="2" y="2" width="296" height="416" rx="18" fill="#15110f" stroke="#c9a24a" stroke-width="2.5"/><g fill="#e3a9b7" opacity=".9">${petals}</g><circle cx="150" cy="80" r="21" fill="#0b0908" stroke="#c9a24a" stroke-width="2"/><text x="150" y="88" text-anchor="middle" font-family="serif" font-weight="800" font-size="22" fill="#ecd08a">道</text><text x="150" y="128" text-anchor="middle" font-family="serif" font-weight="700" font-size="13" letter-spacing="3" fill="#c9a24a">DOJO PASS DNA</text><polyline points="${pts(1)}" fill="none" stroke="#e3a9b7" stroke-width="2"/><polyline points="${pts(-1)}" fill="none" stroke="#c9a24a" stroke-width="2"/><g stroke="#ecd08a" stroke-width="3" stroke-linecap="round">${rungs}</g><text x="150" y="375" text-anchor="middle" font-family="sans-serif" font-size="11" letter-spacing="3" fill="#a8977c">OPEN EDITION · DROP</text><text x="150" y="398" text-anchor="middle" font-family="serif" font-weight="700" font-size="15" fill="#efe4cf">武士道</text></svg>`;
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const image = 'data:image/svg+xml;base64,' + b64(svg);
const desc = 'Open-edition drop of the Bushido Dojo Pass DNA card, drawn on-chain. The living, soulbound DNA pass for Dojo Pass holders is a separate contract.';
const token = { name: 'Dojo Pass DNA Drop', description: desc, image, external_url: 'https://bushido-dapp.onrender.com', attributes: [{ trait_type: 'Edition', value: 'Open' }] };
// No image here: Base gas is tight, so the collection image is set in OpenSea Studio (token image is on-chain).
const collection = { name: 'Dojo Pass DNA Drop', description: desc, external_link: 'https://bushido-dapp.onrender.com' };
// tokenURI returns baseURI as-is when it does not end in "/", so one data URI serves every token.
export const baseURI = 'data:application/json;base64,' + b64(JSON.stringify(token));
export const contractURI = 'data:application/json;base64,' + b64(JSON.stringify(collection));
if (baseURI.endsWith('/')) throw new Error('baseURI must not end with /');
if (import.meta.url === `file://${process.argv[1]}`) {
  (await import('node:fs')).writeFileSync('drop-card.svg', svg);
  console.log('svg', svg.length, 'baseURI', baseURI.length, 'contractURI', contractURI.length);
}
