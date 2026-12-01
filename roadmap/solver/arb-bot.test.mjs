import test from 'node:test';
import assert from 'node:assert/strict';
import { isqrt, targetSqrtX96, poolPx, gapBps } from './arb-bot.mjs';

test('isqrt is the exact floor square root', () => {
  for (const n of [0n, 1n, 2n, 3n, 4n, 99n, 100n, 10n ** 40n + 7n, (1n << 192n) * 1677n]) {
    const r = isqrt(n);
    assert.ok(r * r <= n && (r + 1n) * (r + 1n) > n, String(n));
  }
});

test('oracle price -> sqrtPriceX96 -> price round-trips within a unit, for either token order', () => {
  const px = 1_677_493_451n; // $1677.493451 per tETH, tUSDC base units
  for (const tokenIs0 of [true, false]) {
    const back = poolPx(targetSqrtX96(px, tokenIs0), tokenIs0);
    const diff = back > px ? back - px : px - back;
    assert.ok(diff <= 1n, `token0=${tokenIs0}: ${back} vs ${px}`);
  }
});

test('gap is positive when the pool is above the oracle', () => {
  assert.equal(gapBps(1_010n, 1_000n), 100n);
  assert.equal(gapBps(990n, 1_000n), -100n);
});
