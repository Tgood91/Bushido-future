// Test-token faucet for the DexV3 pools (testnet/dex-v3.json): mints tETH and tUSDC to any address. Both test tokens
// have an open mint(address,uint256), so the signer only pays gas; nothing is taken from anyone.
//
//   TO=0xYourWallet node mint-test-tokens.mjs                      # every pool chain, 10 tETH + 20,000 tUSDC
//   TO=0x... CHAINS=base-sepolia TETH=1 TUSDC=5000 node mint-test-tokens.mjs
//
// Signer (testnets only): PRIVATE_KEY, or KEYSTORE + PASSWORD_FILE (same as arb-bot.mjs).
import { readFileSync } from 'node:fs';
import { ethers, CHAINS, log } from './lib.mjs';

const POOLS = JSON.parse(readFileSync(new URL('../testnet/dex-v3.json', import.meta.url))).pools;
const TO = process.env.TO;
if (!TO || !ethers.isAddress(TO)) throw new Error('Set TO=<address to receive the test tokens>.');
const TETH = ethers.parseUnits(process.env.TETH ?? '10', 18);
const TUSDC = ethers.parseUnits(process.env.TUSDC ?? '20000', 6);
const ERC20 = ['function mint(address,uint256)', 'function balanceOf(address) view returns (uint256)'];

async function signerFor(key) {
  const c = CHAINS[key];
  const provider = new ethers.JsonRpcProvider(Array.isArray(c.rpc) ? c.rpc[0] : c.rpc, c.id, { staticNetwork: true });
  provider.pollingInterval = 1500;
  if (process.env.PRIVATE_KEY) return new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  if (process.env.KEYSTORE && process.env.PASSWORD_FILE) {
    const json = readFileSync(process.env.KEYSTORE.replace(/^~/, process.env.HOME), 'utf8');
    const pw = readFileSync(process.env.PASSWORD_FILE, 'utf8').trim();
    return (await ethers.Wallet.fromEncryptedJson(json, pw)).connect(provider);
  }
  throw new Error('Set PRIVATE_KEY, or KEYSTORE + PASSWORD_FILE (testnet burner only).');
}

const keys = (process.env.CHAINS || Object.keys(POOLS).join(',')).split(',').map((s) => s.trim()).filter(Boolean);
for (const k of keys) {
  const p = POOLS[k];
  if (!p) throw new Error(`no pool for ${k} in testnet/dex-v3.json`);
  try {
    const s = await signerFor(k);
    for (const [addr, amt, sym, dp] of [[p.token, TETH, 'tETH', 18], [p.usdc, TUSDC, 'tUSDC', 6]]) {
      const t = new ethers.Contract(addr, ERC20, s);
      await (await t.mint(TO, amt)).wait();
      log(k.padEnd(16), `minted ${ethers.formatUnits(amt, dp)} ${sym}; ${TO} now holds ${ethers.formatUnits(await t.balanceOf(TO), dp)}`);
    }
  } catch (e) {
    log(k.padEnd(16), 'error:', String(e.shortMessage || e.message).slice(0, 120));
  }
}
