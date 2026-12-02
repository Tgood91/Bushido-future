// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

import { Script, console2 } from "forge-std/Script.sol";
import { DojoPassDNASoulDrop, IDojoPassDNARenderer } from "seadrop/bushido/DojoPassDNASoulDrop.sol";
import { PublicDrop } from "seadrop/lib/SeaDropStructs.sol";

/// Env: RENDERER, PRICE (wei), CONTRACT_URI, NEW_OWNER. Deploys, opens a public drop
/// (price, now -> never ends, 1 per wallet, no fee), sets payouts to NEW_OWNER and nominates it as owner.
contract DeploySoulDrop is Script {
    address constant SEADROP = 0x00005EA00Ac477B1030CE78506496e8C2dE24bf5;

    function run() external returns (DojoPassDNASoulDrop drop) {
        address owner_ = vm.envAddress("NEW_OWNER");
        address[] memory allowed = new address[](1);
        allowed[0] = SEADROP;
        vm.startBroadcast();
        drop = new DojoPassDNASoulDrop("Dojo Pass DNA Soulbound", "DNASOUL", allowed, IDojoPassDNARenderer(vm.envAddress("RENDERER")));
        drop.setContractURI(vm.envString("CONTRACT_URI"));
        drop.setMaxSupply(type(uint64).max);
        drop.updateCreatorPayoutAddress(SEADROP, owner_);
        drop.updatePublicDrop(SEADROP, PublicDrop(uint80(vm.envUint("PRICE")), uint48(block.timestamp), type(uint48).max, 1, 0, false));
        drop.transferOwnership(owner_);
        vm.stopBroadcast();
        console2.log("DojoPassDNASoulDrop", address(drop));
    }
}
