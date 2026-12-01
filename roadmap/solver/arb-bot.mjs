// Arbitrage bot for the testnet DexV3 pools (testnet/dex-v3.json): keeps each tETH/tUSDC pool at the chain's live
// Chainlink price. Each pass, per chain:
//   1. read the oracle (ChainlinkFeedOracle.price(): tUSDC units per 1 tETH) and skip it if stale
//   2. read the pool's sqrtPriceX96 and compare; if the gap is above THRESHOLD_BPS, swap toward the oracle price with
//      exactInputSingle and sqrtPriceLimitX96 = the oracle's price, so the swap stops exactly there
//   3. simulate the swap (staticCall) before sending; a revert means nothing is sent
// The test tokens are freely mintable, so the bot mints itself what it needs; profit is not the point, tracking is.
//
// Signer (testnets only): PRIVATE_KEY from the environment, or KEYSTORE=<encrypted JSON keystore> + PASSWORD_FILE.
// Env: CHAINS=base-sepolia,monad-testnet (default: every chain in dex-v3.json), THRESHOLD_BPS (default 30),
//      INTERVAL (seconds, default 60), ONCE=1 (one pass), DRY_RUN=1 (read and simulate, never send),
//      MAX_IN_TOKEN (whole tETH per swap, default 50), MAX_IN_USDC (whole tUSDC per swap, default 100000).
//
//   cd solver && KEYSTORE=~/.foundry/keystores/<name> PASSWORD_FILE=<file> ONCE=1 node arb-bot.mjs
import { readFileSync } from 'node:fs';
import { ethers, CHAINS, log, sleep } from './lib.mjs';

const POOLS = JSON.parse(readFileSync(new URL('../testnet/dex-v3.json', import.meta.url))).pools;
const THRESHOLD_BPS = BigInt(process.env.THRESHOLD_BPS ?? 30);
const INTERVAL = Number(process.env.INTERVAL ?? 60);
const ONCE = process.env.ONCE === '1';
const DRY = process.env.DRY_RUN === '1';
const MAX_IN_TOKEN = ethers.parseUnits(process.env.MAX_IN_TOKEN ?? '50', 18);
const MAX_IN_USDC = ethers.parseUnits(process.env.MAX_IN_USDC ?? '100000', 6);
const Q96 = 1n << 96n;
const Q192 = 1n << 192n;

const ORACLE = ['function price() view returns (uint256 usdcPerToken, uint256 updatedAt)'];
const POOL = ['function slot0() view returns (uint160 sqrtPriceX96, int24 tick, bool unlocked)', 'function liquidity() view returns (uint128)'];
const ERC20 = [
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address,address) view returns (uint256)',
  'function approve(address,uint256) returns (bool)',
  'function mint(address,uint256)',
];
const ROUTER = [
  'function exactInputSingle((address tokenIn,address tokenOut,uint24 fee,address recipient,uint256 deadline,uint256 amountIn,uint256 amountOutMinimum,uint160 sqrtPriceLimitX96)) returns (uint256 amountOut)',
];

/** Integer square root (floor) of a non-negative bigint. */
export function isqrt(n) {
  if (n < 2n) return n;
  // Newton's method from a power-of-two start above the root: converges in a few dozen steps for 256-bit values.
  let x = 1n << BigInt((n.toString(2).length + 1) >> 1);
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}

/** The pool's sqrtPriceX96 for an oracle price `px` (tUSDC base units per 1e18 tETH wei), as DeployDexV3 computes it. */
export function targetSqrtX96(px, tokenIsToken0) {
  const priceX192 = tokenIsToken0 ? (px * Q192) / 10n ** 18n : (10n ** 18n * Q192) / px;
  return isqrt(priceX192);
}

/** The pool price back in the oracle's units (tUSDC base units per 1 tETH). */
export function poolPx(sqrtX96, tokenIsToken0) {
  const p2 = sqrtX96 * sqrtX96;
  return tokenIsToken0 ? (p2 * 10n ** 18n) / Q192 : (10n ** 18n * Q192) / p2;
}

/** Gap between pool and oracle in basis points (positive: pool above the oracle). */
export const gapBps = (pool, oracle) => ((pool - oracle) * 10_000n) / oracle;

async function signerFor(key) {
  const c = CHAINS[key];
  const rpc = Array.isArray(c.rpc) ? c.rpc[0] : c.rpc;
  const provider = new ethers.JsonRpcProvider(rpc, c.id, { staticNetwork: true });
  provider.pollingInterval = 1500;
  if (process.env.PRIVATE_KEY) return new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  if (process.env.KEYSTORE && process.env.PASSWORD_FILE) {
    const json = readFileSync(process.env.KEYSTORE.replace(/^~/, process.env.HOME), 'utf8');
    const pw = readFileSync(process.env.PASSWORD_FILE, 'utf8').trim();
    return (await ethers.Wallet.fromEncryptedJson(json, pw)).connect(provider);
  }
  if (DRY) {
    const w = ethers.Wallet.createRandom().connect(provider); // reads only: an unfunded wallet cannot simulate a swap
    w.throwaway = true;
    return w;
  }
  throw new Error('Set PRIVATE_KEY, or KEYSTORE + PASSWORD_FILE (testnet burner only), or DRY_RUN=1.');
}

/** One pass on one chain. Returns a short status string. */
async function pass(key, signer) {
  const p = POOLS[key];
  const me = await signer.getAddress();
  const [px, updatedAt] = await new ethers.Contract(p.oracle, ORACLE, signer).price();
  const maxAge = BigInt(CHAINS[key].market?.maxStaleness ?? 3600);
  const age = BigInt(Math.floor(Date.now() / 1000)) - updatedAt;
  if (age > maxAge) return `oracle stale (${age}s > ${maxAge}s): no trade`;

  const pool = new ethers.Contract(p.pool, POOL, signer);
  const [sqrtNow] = await pool.slot0();
  const tokenIs0 = BigInt(p.token) < BigInt(p.usdc);
  const now = poolPx(sqrtNow, tokenIs0);
  const gap = gapBps(now, px);
  const fmt = (v) => ethers.formatUnits(v, 6);
  const head = `oracle $${fmt(px)} | pool $${fmt(now)} | gap ${gap} bps`;
  if ((gap < 0n ? -gap : gap) <= THRESHOLD_BPS) return `${head}: in band`;

  // Pool below the oracle: tETH is cheap there, so buy tETH with tUSDC (and the reverse when above).
  const buyToken = now < px;
  const tokenIn = buyToken ? p.usdc : p.token;
  const tokenOut = buyToken ? p.token : p.usdc;
  const amountIn = buyToken ? MAX_IN_USDC : MAX_IN_TOKEN;
  const limit = targetSqrtX96(px, tokenIs0);
  const params = {
    tokenIn, tokenOut, fee: p.fee, recipient: me, deadline: BigInt(Math.floor(Date.now() / 1000) + 600),
    amountIn, amountOutMinimum: 0n, sqrtPriceLimitX96: limit,
  };
  const router = new ethers.Contract(p.router, ROUTER, signer);
  const erc = new ethers.Contract(tokenIn, ERC20, signer);
  if (!DRY) {
    const bal = await erc.balanceOf(me);
    if (bal < amountIn) await (await erc.mint(me, amountIn - bal)).wait();
    if ((await erc.allowance(me, p.router)) < amountIn) await (await erc.approve(p.router, ethers.MaxUint256)).wait();
  }
  const side = buyToken ? 'buy tETH with tUSDC' : 'sell tETH for tUSDC';
  if (signer.throwaway) return `${head}: would ${side} (not simulated: dry run without a key has no tokens to swap)`;
  let out;
  try {
    out = await router.exactInputSingle.staticCall(params);
  } catch (e) {
    return `${head}: simulation reverted (${String(e.shortMessage || e.message).slice(0, 80)}): nothing sent`;
  }
  if (DRY) return `${head}: would ${side} (simulated out ${buyToken ? ethers.formatUnits(out, 18) + ' tETH' : fmt(out) + ' tUSDC'})`;
  const tx = await router.exactInputSingle(params);
  await tx.wait();
  const [sqrtAfter] = await pool.slot0();
  const after = poolPx(sqrtAfter, tokenIs0);
  return `${head}: ${side}, tx ${tx.hash} -> pool $${fmt(after)} (gap ${gapBps(after, px)} bps)`;
}

async function main() {
  const keys = (process.env.CHAINS || Object.keys(POOLS).join(',')).split(',').map((s) => s.trim()).filter(Boolean);
  for (const k of keys) if (!POOLS[k]) throw new Error(`no pool for ${k} in testnet/dex-v3.json`);
  const signers = Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await signerFor(k)])));
  log(`arb-bot ${DRY ? '(dry run) ' : ''}on ${keys.join(', ')} as ${await signers[keys[0]].getAddress()}, threshold ${THRESHOLD_BPS} bps`);
  for (;;) {
    for (const k of keys) {
      try {
        log(k.padEnd(14), await pass(k, signers[k]));
      } catch (e) {
        log(k.padEnd(14), 'error:', String(e.shortMessage || e.message).slice(0, 120));
      }
    }
    if (ONCE) return;
    await sleep(INTERVAL * 1000);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
