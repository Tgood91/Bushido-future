// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

import { ERC721SeaDropLockable } from "../extensions/ERC721SeaDropLockable.sol";
import { LockMode } from "../lib/ERC8451Lockable.sol";

interface IDojoPassDNARenderer {
    function tokenURI(uint256 tokenId, address holder, uint256 mintedAt, uint256 nowTs)
        external
        view
        returns (string memory);
}

/**
 * @title  DojoPassDNASoulDrop
 * @notice Dojo Pass DNA sold as an OpenSea (SeaDrop v1) drop. Tokens are
 *         permanently locked from the start (soulbound): they can be minted
 *         and burned by their holder, never transferred or approved.
 *         The art is drawn on-chain by the DojoPassDNARenderer from the
 *         holder's address and the days since mint, so it levels up daily.
 */
contract DojoPassDNASoulDrop is ERC721SeaDropLockable {
    /// @notice Emitted when the owner points the art at a new renderer.
    event RendererSet(address renderer);

    /// @notice The contract that draws each token's metadata and SVG.
    IDojoPassDNARenderer public renderer;

    constructor(
        string memory name,
        string memory symbol,
        address[] memory allowedSeaDrop,
        IDojoPassDNARenderer renderer_
    ) ERC721SeaDropLockable(name, symbol, allowedSeaDrop, LockMode.PermanentlyLocked) {
        renderer = renderer_;
        emit RendererSet(address(renderer_));
    }

    /// @notice Swap the renderer. Only the owner. Tells marketplaces to refresh every token.
    function setRenderer(IDojoPassDNARenderer renderer_) external onlyOwner {
        renderer = renderer_;
        emit RendererSet(address(renderer_));
        if (_totalMinted() != 0) emit BatchMetadataUpdate(_startTokenId(), _nextTokenId() - 1);
    }

    /// @notice On-chain JSON for `tokenId`, drawn for its holder. Since tokens never move,
    ///         the ownership start time is the mint time.
    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        if (!_exists(tokenId)) revert URIQueryForNonexistentToken();
        TokenOwnership memory o = _ownershipOf(tokenId);
        return renderer.tokenURI(tokenId, o.addr, o.startTimestamp, block.timestamp);
    }
}
