// Deploys "Dojo Pass DNA Drop" as an OpenSea SeaDrop clone and configures it, then hands it to OWNER.
// node deploy-drop.mjs <rpc> <fork|live> <priceWei> [gasPriceWei]
// live: signs with the Foundry keystore 'bushido-burner'; its password is read from the file in BURNER_PW_FILE (never a key in env).
// fork: anvil --fork-url <rpc> --auto-impersonate. Rehearse on a fork first. OWNER must then call acceptOwnership() (two-step).
import { readFileSync } from 'node:fs';
import { ethers } from 'ethers';
import { baseURI, contractURI } from './drop-meta.mjs';

const [rpc, mode, priceWei, gasPriceWei] = process.argv.slice(2);
const BURNER = '0x4342bBb4FA142f2D5E7Fd02e7cFAc9FaF19B9BdE';
const OWNER = '0xBA397fAae1D5Fe10C0356f2e585bef34577ab111';
const FACTORY = '0x008EbCCaE39d001200c3003c3225ce0A00690066';
const SEADROP = '0x00005EA00Ac477B1030CE78506496e8C2dE24bf5';
const provider = new ethers.JsonRpcProvider(rpc, undefined, { staticNetwork: true });
const signer = mode === 'live'
  ? (await ethers.Wallet.fromEncryptedJson(readFileSync(`${process.env.HOME}/.foundry/keystores/bushido-burner`, 'utf8'),
      readFileSync(process.env.BURNER_PW_FILE, 'utf8').trim())).connect(provider)
  : new ethers.JsonRpcSigner(provider, BURNER);
if ((await signer.getAddress()) !== BURNER) throw new Error('wrong signer');
const ov = gasPriceWei ? { gasPrice: BigInt(gasPriceWei), type: 0 } : {};

const factory = new ethers.Contract(FACTORY, ['function createClone(string,string,bytes32) returns (address)'], signer);
const token = (a) => new ethers.Contract(a, [
  'function setBaseURI(string)', 'function setContractURI(string)', 'function setMaxSupply(uint256)',
  'function updatePublicDrop(address,(uint80,uint48,uint48,uint16,uint16,bool))', 'function updateCreatorPayoutAddress(address,address)',
  'function transferOwnership(address)', 'function owner() view returns (address)', 'function maxSupply() view returns (uint256)',
  'function name() view returns (string)', 'function totalSupply() view returns (uint256)', 'function tokenURI(uint256) view returns (string)',
  'function contractURI() view returns (string)', 'function baseURI() view returns (string)'], signer);
const seadrop = new ethers.Contract(SEADROP, [
  'function getPublicDrop(address) view returns ((uint80,uint48,uint48,uint16,uint16,bool))',
  'function getCreatorPayoutAddress(address) view returns (address)',
  'function mintPublic(address,address,address,uint256) payable'], provider);

let gasUsed = 0n, paid = 0n;
async function tx(label, p) {
  const t = await p; const r = await t.wait();
  gasUsed += r.gasUsed; paid += r.gasUsed * (r.gasPrice ?? r.effectiveGasPrice ?? 0n);
  console.log(`  ${label}: ${r.status === 1 ? 'ok' : 'FAILED'} gas ${r.gasUsed} tx ${r.hash}`);
  if (r.status !== 1) throw new Error(label + ' failed');
  return r;
}
const salt = ethers.id('bushido:dojo-pass-dna-drop:v1');
const clone = await factory.createClone.staticCall('Dojo Pass DNA Drop', 'DNADROP', salt);
console.log('clone will be', clone);
await tx('createClone', factory.createClone('Dojo Pass DNA Drop', 'DNADROP', salt, ov));
const t = token(clone);
await tx('setBaseURI', t.setBaseURI(baseURI, ov));
await tx('setContractURI', t.setContractURI(contractURI, ov));
await tx('setMaxSupply', t.setMaxSupply((1n << 64n) - 1n, ov));
await tx('updateCreatorPayoutAddress', t.updateCreatorPayoutAddress(SEADROP, OWNER, ov));
const now = (await provider.getBlock('latest')).timestamp;
await tx('updatePublicDrop', t.updatePublicDrop(SEADROP, [BigInt(priceWei), now, 2n ** 48n - 1n, 1, 0, false], ov));
await tx('transferOwnership', t.transferOwnership(OWNER, ov));
const owner = await t.owner();
console.log(JSON.stringify({ clone, name: await t.name(), owner, ownerNeedsToAccept: owner.toLowerCase() !== OWNER.toLowerCase(),
  maxSupply: (await t.maxSupply()).toString(), publicDrop: (await seadrop.getPublicDrop(clone)).map(String),
  payout: await seadrop.getCreatorPayoutAddress(clone), gasUsed: gasUsed.toString(), paidEth: ethers.formatEther(paid),
  burnerLeft: ethers.formatEther(await provider.getBalance(BURNER)) }, null, 1));
