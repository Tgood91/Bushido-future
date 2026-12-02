# Bushido roadmap: working rules

Standing instructions for anyone (human or Claude) working in `roadmap/`.

## Product rules
- **Test tokens trade at real market prices.** Every test asset (tAVAX, tETH, tWETH, ...) is priced from live market
  data, never a hard-coded number: on testnets, the chain's own Chainlink `<ASSET>/USD` feed via
  `ChainlinkFeedOracle`; on mainnet forks, the Uniswap v3 TWAP cross-checked with Chainlink via
  `UniV3ChainlinkOracle`. Feeds live in `testnet/chains.json` under `chainlink` and `market`.
- **Deploy and test on testnets with the burner wallet.** The page in `testnet/` runs in the burner's wallet
  in-app browser; the wallet only signs and sends, reads go through the public RPC. Never ask for, paste or commit a
  private key. Unattended bots (the solver) read `PRIVATE_KEY` from the environment on the owner's machine.
- **Execution fee is 25 bps.** Fees go to `BushidoFeeVault` and split 70% inventory / 10% reserve / 20% ops.
- **Cross-chain inventory moves over Hyperlane warp routes**; balances across chains are reconciled offchain.
- **Faucet:** `faucet/` sends 0.05 ETH on Ethereum Sepolia and Base Sepolia per tap, origin-locked, rate-limited per
  address and IP (24 h) with a daily cap. Its key lives only in Render's environment (`FAUCET_PRIVATE_KEY`).
- **Every network the user gives or we add** gets an Add-to-wallet button on the burner page via `chains.json`.
- **Solving pair today:** Base Sepolia (home, tUSDC collateral) ↔ Arbitrum Sepolia (synthetic). Avalanche Fuji
  is set up for the vault, x402 and the live-priced tAVAX market.

## Adding a chain
`testnet/chains.json` is the single source of truth. Before adding or changing an entry, verify live:
the RPC returns the chain ID, the Hyperlane Mailbox reports `localDomain() == domain` (and has code), and each
Chainlink feed has the right `description()` and a recent `updatedAt`.

## Lessons learned (don't repeat these)
- Public testnet RPCs cap `eth_getLogs` at 200 blocks: scan in chunks of at most 200.
- After changing `package.json`, regenerate the lockfile and confirm a clean `npm ci` before pushing.
- `forge build --sizes` must skip scripts and tests (`--skip test --skip script`): deploy scripts embed bytecode and
  exceed EIP-170 without being deployed.
- Don't filter a check's output in a way that hides its exit code or error line.
- Streamlit: never set `server.enableCORS = false` on a deployed app.
- `BushidoFeeVault.absorbSurplus` stays owner/solver/rebalancer-only, so nobody can absorb a fill repayment before
  `settleFillFromBalance` uses it.
- When a check fails, make one fix attempt; if it still fails, stop and report.
- On Ethereum Sepolia, `forge script` underestimates contract-creation gas (about 6.7× too low for the oracle), so
  deploys run out of gas whatever `--gas-estimate-multiplier` is. Use `--skip-simulation` so the node sets each limit.
- Public test keys (anvil/hardhat account 0 etc.) carry strangers' EIP-7702 delegations on public testnets
  (code `0xef0100…`). On forks, `_safeMint`/receiver callbacks then run their delegate and can revert with no data:
  `dryrun.mjs` clears it with `anvil_setCode`. Real burners can carry 7702 delegates too: DojoPassDNA is soulbound
  and uses plain `_mint` (no receiver callback) so they can always mint; keep it that way.
- Public RPCs can be load-balanced, so the node answering the next call may not have seen the tx just confirmed
  (OP Sepolia "Seed + graduate" reverted live this way; forks have one node and can't reproduce it). The page's
  `send()` waits for the read RPC to reach the receipt's block and retries reverting gas estimates. Every revert is
  decoded against all contract ABIs, never shown as "unknown custom error".
- Fork runs must cover every page step (1–5, M1–M3 and D1–D4), not just a subset.
- Keep `npm audit` at 0. Pin exact versions (ethers is 6.17.0 in `solver/`, `testnet/` and the page's CDN script;
  keep all three in step). `contracts/.npmrc` sets `legacy-peer-deps=true`: Hyperlane's peer deps (ethers v5 tooling,
  elliptic) are never used to compile its Solidity and only add vulnerable packages.
- Open the burner page only from `https://solving.onrender.com` (our origin, and the only one the faucet accepts).
  Don't suggest or commit raw.githack.com / rawcdn / raw.githubusercontent links to it: a third party would serve the
  page the wallet signs on, and a branch link changes under you. Use `?chain=local` on anvil for local testing.
- Dojo Pass DNA art is on-chain: `DojoPassDNARenderer` builds every tokenURI (base64 JSON + SVG) from the holder's
  address and days held. `testnet/dna-art.js` is a byte-for-byte port for previews and the roster: change both
  together, and keep the dryrun check that 60 random wallets render identically. Integer maths only (a 64-step sine
  table, truncating division); JS must use `Math.trunc`/`Math.floor` exactly where Solidity divides. Decode base64
  JSON as UTF-8 (`b64utf8`), never bare `atob`, or the kanji break. The roster scans mint logs from `st.dnaBlock`
  in 200-block chunks.
- **Mainnet DNA** (on-chain art, owned by `0xBA39…ab111`, verified with MIT licence):
  Monad DojoPassDNA `0x419139d11c95990712A81396FF3A451582eAaD8b` (renderer `0x24232330d0CE378a8D6d1ae74Ec1F59568aA4470`,
  gate: Monad Dojo Pass `0x2647…ca53`, 5 MON); Base DojoPassDNA `0xeD5ABAaB3D7a78585fd51c35e0A08e7c2a46405A` (renderer
  `0xdCEd6178b3eD51d3AFF0D3BB50B3F2B16263F2A8`, gate: Base Dojo Pass `0x9969…b25e`, 0.0005 ETH). The burner's Base nonce
  matched Base Sepolia's, so the same two addresses are the Sepolia renderer and registry: check the chain before using one.
- Mainnet deploys: rehearse the exact command on an anvil fork first (`--auto-impersonate`, then mint as the owner).
  The burner deploys and `NEW_OWNER` takes ownership in the same run. Verify through standard JSON with
  `licenseType=3` (MIT): `forge verify-contract` leaves the licence blank and it can't be changed afterwards.
  On Base, cap the gas price (`--with-gas-price`) so a nearly empty burner can still cover gas limit × price.
- **Dojo Pass DNA Drop** (OpenSea SeaDrop clone, `testnet/deploy-drop.mjs`): `0xee0015C2457Ec60830bA929F479AA7F65e11Be20` on
  both Monad and Base (same address: factory `0x008EbCCaE39d001200c3003c3225ce0A00690066` + burner + salt). Open edition,
  transferable, anyone can mint through SeaDrop `0x00005EA0…4bf5`: 5 MON / 0.0005 ETH, 1 per wallet, payouts to `0xBA39`.
  One shared on-chain card (`testnet/drop-meta.mjs`). It is not the soulbound, pass-gated DojoPassDNA. Owned by
  `0xBA39` on both chains (two-step: it accepted with `acceptOwnership()`, checked 2026-12-02).
- Soulbound OpenSea drop (`seadrop/`): DojoPassDNASoulDrop, OpenSea's ERC721SeaDropLockable permanently locked, art
  from the DNA renderer. Monad `0x7c447cFC6B119EADa58515D39e8e8B559490E728` (5 MON, 1 per wallet, verified MIT);
  Base not deployed yet. Builds inside a SeaDrop checkout (see `seadrop/README.md`), not in `contracts/`.
  Fork tests on Base need `vm.etch(who, "")`: public test addresses carry stray EIP-7702 code there.
- Live: Base Sepolia DojoPassDNA `0xf59299A07C026299b3F078d92E475C5016e1f681`, renderer
  `0xeD5ABAaB3D7a78585fd51c35e0A08e7c2a46405A`, test registry `0xdCEd6178b3eD51d3AFF0D3BB50B3F2B16263F2A8` (all
  verified on Basescan; the burner owns them, testnet only).
