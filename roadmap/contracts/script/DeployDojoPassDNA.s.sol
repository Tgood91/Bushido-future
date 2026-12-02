// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {DojoPassDNA} from "../src/dna/DojoPassDNA.sol";
import {IDojoPass, IDojoPassDNARenderer} from "../src/dna/IDojoPassDNA.sol";
import {DojoPassDNARenderer} from "../src/dna/DojoPassDNARenderer.sol";
import {TestDojoPass} from "../src/testnet/TestDojoPass.sol";
import {vm} from "../test/mocks/Vm.sol";

/// @notice Deploys DojoPassDNA (paused, like Zerion DNA; OPEN=1 unpauses in the same run).
/// DOJO_PASS is the live registry (Base 0x6B6A971a0aaab34E70659E0723AD0dCe129f7D9c,
/// Monad 0x2647faf3aaA708D0B9a110744790E1f637FCca53). On testnets (84532, 10143, 31337) it may be
/// unset: a TestDojoPass stand-in is deployed and DEPLOYER gets a pass. Art is on-chain (DojoPassDNARenderer,
/// deployed here unless RENDERER is given). Optional CONTRACT_URI, MINT_PRICE (wei) and NEW_OWNER: on mainnet the
/// burner deploys and hands ownership to NEW_OWNER in the same run, so it never keeps control.
/// The burner page (testnet/, step D1) does the same from the wallet. Never a raw key in env.
contract DeployDojoPassDNA {
    function run() external returns (DojoPassDNA dna, address registry, address renderer) {
        address deployer = vm.envAddress("DEPLOYER");
        registry = vm.envOr("DOJO_PASS", address(0));
        renderer = vm.envOr("RENDERER", address(0));
        string memory contractURI = vm.envOr("CONTRACT_URI", string(""));
        bool open = vm.envOr("OPEN", uint256(0)) == 1;
        uint256 price = vm.envOr("MINT_PRICE", type(uint256).max); // max = keep the 0.0001 default
        address newOwner = vm.envOr("NEW_OWNER", address(0));
        bool testnet = block.chainid == 84532 || block.chainid == 10143 || block.chainid == 31337;
        require(registry != address(0) || testnet, "DOJO_PASS required off testnet");
        require(newOwner != address(0) || testnet, "NEW_OWNER required off testnet");

        vm.startBroadcast(deployer);
        if (registry == address(0)) registry = address(new TestDojoPass(deployer, 0, deployer));
        if (renderer == address(0)) renderer = address(new DojoPassDNARenderer());
        dna = new DojoPassDNA(IDojoPass(registry), IDojoPassDNARenderer(renderer));
        if (bytes(contractURI).length != 0) dna.setContractURI(contractURI);
        if (price != type(uint256).max) dna.setMintPrice(price);
        if (open) dna.unpause();
        if (newOwner != address(0) && newOwner != deployer) dna.transferOwnership(newOwner);
        vm.stopBroadcast();
    }
}
