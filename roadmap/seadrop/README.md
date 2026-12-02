# Dojo Pass DNA Soulbound (OpenSea drop)

A soulbound Dojo Pass DNA that OpenSea can sell as a drop. It extends OpenSea's own
`ERC721SeaDropLockable` in permanent-lock mode, and draws its art with the live DojoPassDNARenderer.

These three files build inside OpenSea's SeaDrop repo, not in `roadmap/contracts`, because they need its
Solidity 0.8.38 sources and submodules:

```bash
git clone https://github.com/ProjectOpenSea/seadrop && cd seadrop && git checkout d89eb4b
git submodule update --init --depth 1 lib/forge-std lib/ERC721A lib/solmate lib/utility-contracts lib/openzeppelin-contracts lib/murky
mkdir -p src/bushido test/bushido script/bushido
cp <this folder>/DojoPassDNASoulDrop.sol src/bushido/
cp <this folder>/DojoPassDNASoulDrop.fork.t.sol test/bushido/
cp <this folder>/DeploySoulDrop.s.sol script/bushido/
# Fork tests (Monad, then Base):
FORK_RPC=https://rpc.monad.xyz RENDERER=0x24232330d0CE378a8D6d1ae74Ec1F59568aA4470 PRICE=5000000000000000000 forge test --match-path 'test/bushido/*'
FORK_RPC=https://mainnet.base.org RENDERER=0xdCEd6178b3eD51d3AFF0D3BB50B3F2B16263F2A8 PRICE=500000000000000 forge test --match-path 'test/bushido/*'
```

| | Monad | Base |
|---|---|---|
| Contract | `0x7c447cFC6B119EADa58515D39e8e8B559490E728` | not deployed yet (burner needs ETH for gas) |
| Price | 5 MON | 0.0005 ETH |
| Renderer | `0x24232330d0CE378a8D6d1ae74Ec1F59568aA4470` | `0xdCEd6178b3eD51d3AFF0D3BB50B3F2B16263F2A8` |

Public drop: open from deploy, no end, no supply cap, 1 per wallet, no fee, payouts to `0xBA39…ab111`.
Ownership is two-step: `0xBA39` calls `acceptOwnership()` (`0x79ba5097`) to take it.
Anyone can mint: OpenSea cannot check for a Dojo Pass.
