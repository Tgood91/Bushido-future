// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

import { Test } from "forge-std/Test.sol";
import { DojoPassDNASoulDrop, IDojoPassDNARenderer } from "seadrop/bushido/DojoPassDNASoulDrop.sol";
import { ISeaDrop } from "seadrop/interfaces/ISeaDrop.sol";
import { PublicDrop } from "seadrop/lib/SeaDropStructs.sol";
import { IERC8451 } from "seadrop/interfaces/IERC8451.sol";
import { ERC8451Lockable } from "seadrop/lib/ERC8451Lockable.sol";

/// Fork test against the live SeaDrop v1 and our live DNA renderer.
/// FORK_RPC (Monad or Base), RENDERER, PRICE (wei).
contract DojoPassDNASoulDropForkTest is Test {
    ISeaDrop constant SEADROP = ISeaDrop(0x00005EA00Ac477B1030CE78506496e8C2dE24bf5);
    address constant OWNER = 0xBA397fAae1D5Fe10C0356f2e585bef34577ab111;
    address constant BURNER = 0x4342bBb4FA142f2D5E7Fd02e7cFAc9FaF19B9BdE;
    DojoPassDNASoulDrop drop;
    IDojoPassDNARenderer art;
    uint80 price;

    function setUp() public {
        vm.createSelectFork(vm.envString("FORK_RPC"));
        art = IDojoPassDNARenderer(vm.envAddress("RENDERER"));
        price = uint80(vm.envUint("PRICE"));
        address[] memory allowed = new address[](1);
        allowed[0] = address(SEADROP);
        vm.startPrank(BURNER);
        drop = new DojoPassDNASoulDrop("Dojo Pass DNA Soulbound", "DNASOUL", allowed, art);
        drop.setMaxSupply(type(uint64).max);
        drop.updateCreatorPayoutAddress(address(SEADROP), OWNER);
        drop.updatePublicDrop(address(SEADROP), PublicDrop(price, uint48(block.timestamp), type(uint48).max, 1, 0, false));
        drop.transferOwnership(OWNER);
        vm.stopPrank();
        vm.prank(OWNER);
        drop.acceptOwnership();
    }

    function _mint(address who, uint256 value) internal {
        vm.deal(who, 100 ether);
        vm.etch(who, ""); // public test addresses can carry stray EIP-7702 code on mainnet
        vm.prank(who);
        SEADROP.mintPublic{ value: value }(address(drop), address(0x0000a26b00c1F0DF003000390027140000fAa719), address(0), 1);
    }

    function test_mintPaysOwnerAndIsSoulbound() public {
        address alice = makeAddr("alice");
        uint256 before = OWNER.balance;
        vm.expectRevert();
        this.mintAs(alice, price - 1);
        _mint(alice, price);
        assertEq(drop.ownerOf(1), alice);
        assertEq(OWNER.balance - before, price, "payout to owner");
        assertEq(drop.owner(), OWNER);

        vm.expectRevert();
        this.mintAs(alice, price); // 1 per wallet

        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(IERC8451.TokenLocked.selector, 1));
        drop.transferFrom(alice, address(0xdead), 1);
        vm.prank(alice);
        vm.expectRevert(ERC8451Lockable.LockIsPermanent.selector);
        drop.setApprovalForAll(address(0xbeef), true);
        assertFalse(drop.isApprovedForAll(alice, 0x1E0049783F008A0085193E00003D00cd54003c71), "conduit not preapproved");
        assertTrue(drop.permanentlyLocked());
    }

    function mintAs(address who, uint256 value) external { _mint(who, value); }

    function test_tokenURIIsOnChainArtThatLevelsUp() public {
        address alice = makeAddr("alice");
        _mint(alice, price);
        uint256 t0 = block.timestamp;
        assertEq(drop.tokenURI(1), art.tokenURI(1, alice, t0, t0));
        vm.warp(t0 + 10 days);
        assertEq(drop.tokenURI(1), art.tokenURI(1, alice, t0, t0 + 10 days));
        assertTrue(bytes(drop.tokenURI(1)).length > 1000);
    }

    function test_onlyOwnerSetsRenderer() public {
        vm.expectRevert();
        drop.setRenderer(IDojoPassDNARenderer(address(1)));
        vm.prank(OWNER);
        drop.setRenderer(IDojoPassDNARenderer(address(1)));
        assertEq(address(drop.renderer()), address(1));
    }
}
