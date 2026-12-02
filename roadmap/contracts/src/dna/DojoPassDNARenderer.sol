// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/utils/Base64.sol";
import "@openzeppelin/contracts/utils/Strings.sol";
import "./IDojoPassDNA.sol";

/// @title Dojo Pass DNA renderer
/// @notice Draws a Dojo Pass DNA entirely on-chain: tokenURI is a base64 JSON data URI whose image is a base64 SVG.
/// Nothing is fetched from anywhere. The genes come from the holder's address; the pass levels up once per day
/// held (from DojoPassDNA.mintedAt), lighting more rungs of its helix.
///
/// The burner page (testnet/dna-art.js) draws the same SVG byte for byte for previews; dryrun.mjs checks they match.
/// Genes (address bytes b0..b19):
///   virtue = b0 % 7, lacquer = b1 % 8, petals = 5 + b2 % 5, half-turns = 3 + b3 % 4, phase = b4 % 64,
///   base pair i = (b[i % 20] >> ((i >> 4) * 2)) & 3 -> A T G C.
/// Level = min(99, days held); rank = level / 20 (Kohai..Shihan); rungs lit = min(24, 4 + level / 2).
contract DojoPassDNARenderer is IDojoPassDNARenderer {
    using Strings for uint256;

    // round(sin(pi * k / 32) * 1000), k = 0..16, two bytes each: a quarter of a 64-step circle
    bytes private constant SINE = hex"0000006200c30122017f01d7022c027a02c30305033f0372039c03bd03d503e303e8";

    struct Genes {
        uint256 virtue;
        uint256 lacquer;
        uint256 petals;
        uint256 half;
        uint256 phase;
        uint256 level;
        uint256 lit;
        string seq;
        string sfx; // id suffix: keeps gradient ids unique when several cards share a page
    }

    /// @inheritdoc IDojoPassDNARenderer
    function tokenURI(uint256 tokenId, address holder, uint256 mintedAt, uint256 nowTs)
        external
        pure
        override
        returns (string memory)
    {
        uint256 daysHeld = nowTs > mintedAt ? (nowTs - mintedAt) / 1 days : 0;
        Genes memory g = genes(holder, daysHeld);
        string memory image = Base64.encode(bytes(_svg(holder, g)));
        bytes memory json = abi.encodePacked(
            '{"name":"Dojo Pass DNA ',
            _short(holder),
            '","description":"A living, soulbound Dojo Pass, drawn entirely on-chain from its holder\'s address. It gains a level for every day it is held.","external_url":"https://solving.onrender.com/","token_id":"',
            tokenId.toString(),
            '","image":"data:image/svg+xml;base64,',
            image,
            '","attributes":',
            _attributes(g, daysHeld),
            "}"
        );
        return string(abi.encodePacked("data:application/json;base64,", Base64.encode(json)));
    }

    /// @notice The card for `holder` at `daysHeld` (what tokenURI's image decodes to).
    function svg(address holder, uint256 daysHeld) external pure returns (string memory) {
        return _svg(holder, genes(holder, daysHeld));
    }

    function genes(address holder, uint256 daysHeld) public pure returns (Genes memory g) {
        bytes20 b = bytes20(holder);
        g.virtue = uint8(b[0]) % 7;
        g.lacquer = uint8(b[1]) % 8;
        g.petals = 5 + (uint8(b[2]) % 5);
        g.half = 3 + (uint8(b[3]) % 4);
        g.phase = uint8(b[4]) % 64;
        g.level = daysHeld > 99 ? 99 : daysHeld;
        uint256 lit = 4 + g.level / 2;
        g.lit = lit > 24 ? 24 : lit;
        bytes memory s = new bytes(24);
        for (uint256 i = 0; i < 24; i++) {
            s[i] = bytes("ATGC")[(uint8(b[i % 20]) >> ((i >> 4) * 2)) & 3];
        }
        g.seq = string(s);
        g.sfx = _hex(uint32(uint160(holder) >> 128));
    }

    // ------------------------------------------------------------------ tables

    function _virtue(uint256 i) private pure returns (string memory kanji, string memory en, string memory label) {
        if (i == 0) return (unicode"義", "Rectitude", unicode"GI · RECTITUDE");
        if (i == 1) return (unicode"勇", "Courage", unicode"YŪ · COURAGE");
        if (i == 2) return (unicode"仁", "Benevolence", unicode"JIN · BENEVOLENCE");
        if (i == 3) return (unicode"礼", "Respect", unicode"REI · RESPECT");
        if (i == 4) return (unicode"誠", "Honesty", unicode"MAKOTO · HONESTY");
        if (i == 5) return (unicode"誉", "Honour", unicode"MEIYO · HONOUR");
        return (unicode"忠", "Loyalty", unicode"CHŪGI · LOYALTY");
    }

    function _lacquer(uint256 i) private pure returns (string memory name, string memory a, string memory b) {
        if (i == 0) return ("Shu vermilion", "#b5341f", "#e5786a");
        if (i == 1) return ("Lotus", "#b86a80", "#f6dde3");
        if (i == 2) return ("Gold leaf", "#8a6a2a", "#ecd08a");
        if (i == 3) return ("Ai indigo", "#2c4a7a", "#8fb3e6");
        if (i == 4) return ("Matcha", "#4e6b2f", "#b9d48a");
        if (i == 5) return ("Fuji wisteria", "#5d4a8a", "#c4b2ec");
        if (i == 6) return ("Sumi silver", "#5a5a5a", "#d6d6d6");
        return ("Kaki persimmon", "#a8521c", "#f0a868");
    }

    function _rank(uint256 level) private pure returns (string memory) {
        uint256 r = level / 20;
        if (r == 0) return "Kohai";
        if (r == 1) return "Deshi";
        if (r == 2) return "Senpai";
        if (r == 3) return "Sensei";
        return "Shihan";
    }

    /// @dev sin of a 64-step angle, times 1000
    function _sin(uint256 k) private pure returns (int256) {
        k %= 64;
        uint256 q = k < 16 ? k : k < 32 ? 32 - k : k < 48 ? k - 32 : 64 - k;
        int256 v = int256(uint256(uint8(SINE[2 * q])) << 8 | uint256(uint8(SINE[2 * q + 1])));
        return k < 32 ? v : -v;
    }

    // ------------------------------------------------------------------ svg

    function _svg(address holder, Genes memory g) private pure returns (string memory) {
        return string(
            abi.encodePacked(
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 420">',
                _defs(g),
                _frame(g),
                _helix(g),
                _footer(holder, g),
                "</svg>"
            )
        );
    }

    function _defs(Genes memory g) private pure returns (bytes memory) {
        (, string memory a, string memory b) = _lacquer(g.lacquer);
        string memory s = g.sfx;
        return abi.encodePacked(
            abi.encodePacked(
                '<defs><linearGradient id="bg',
                s,
                '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#241d18"/><stop offset=".45" stop-color="#15110f"/><stop offset="1" stop-color="#0b0908"/></linearGradient>',
                '<radialGradient id="gl',
                s,
                '" cx=".5" cy=".55" r=".5"><stop offset="0" stop-color="',
                a,
                '" stop-opacity=".45"/><stop offset="1" stop-color="',
                a,
                '" stop-opacity="0"/></radialGradient>'
            ),
            abi.encodePacked(
                '<linearGradient id="pt',
                s,
                '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="',
                b,
                '"/><stop offset="1" stop-color="',
                a,
                '"/></linearGradient><linearGradient id="gd',
                s,
                '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ecd08a"/><stop offset=".5" stop-color="#c9a24a"/><stop offset="1" stop-color="#8a6a2a"/></linearGradient></defs>'
            )
        );
    }

    function _frame(Genes memory g) private pure returns (bytes memory out) {
        string memory s = g.sfx;
        out = abi.encodePacked(
            '<rect x="2" y="2" width="296" height="416" rx="18" fill="url(#bg',
            s,
            ')" stroke="url(#gd',
            s,
            ')" stroke-width="2.5"/><rect x="10" y="10" width="280" height="400" rx="13" fill="none" stroke="#c9a24a" stroke-opacity=".3"/><ellipse cx="150" cy="240" rx="130" ry="120" fill="url(#gl',
            s,
            ')"/>'
        );
        for (uint256 i = 0; i < g.petals; i++) {
            out = abi.encodePacked(
                out,
                '<ellipse cx="150" cy="62" rx="8" ry="17" fill="url(#pt',
                s,
                ')" opacity=".9" transform="rotate(',
                ((360 * i) / g.petals).toString(),
                ' 150 80)"/>'
            );
        }
        (string memory kanji,, string memory label) = _virtue(g.virtue);
        out = abi.encodePacked(
            out,
            '<circle cx="150" cy="80" r="21" fill="#0b0908" stroke="url(#gd',
            s,
            ')" stroke-width="2"/><text x="150" y="88" text-anchor="middle" font-family="serif" font-weight="800" font-size="22" fill="#ecd08a">',
            kanji,
            '</text><text x="150" y="128" text-anchor="middle" font-family="serif" font-weight="700" font-size="13" letter-spacing="3" fill="#c9a24a">',
            label,
            "</text>"
        );
    }

    function _dx(Genes memory g, uint256 angle) private pure returns (int256) {
        return (46 * _sin(g.phase + angle)) / 1000;
    }

    function _int(int256 v) private pure returns (string memory) {
        return v < 0 ? string.concat("-", uint256(-v).toString()) : uint256(v).toString();
    }

    function _helix(Genes memory g) private pure returns (bytes memory) {
        (,, string memory b) = _lacquer(g.lacquer);
        bytes memory pa;
        bytes memory pb;
        for (uint256 j = 0; j <= 24; j++) {
            int256 dx = _dx(g, (j * g.half * 32) / 24);
            string memory y = (150 + (j * 180) / 24).toString();
            string memory sep = j == 0 ? "" : " ";
            pa = abi.encodePacked(pa, sep, _int(150 + dx), ",", y);
            pb = abi.encodePacked(pb, sep, _int(150 - dx), ",", y);
        }
        bytes memory out = abi.encodePacked(
            '<polyline points="',
            pa,
            '" fill="none" stroke="',
            b,
            '" stroke-width="2" opacity=".85"/><polyline points="',
            pb,
            '" fill="none" stroke="#c9a24a" stroke-width="2" opacity=".85"/>'
        );
        bytes memory seq = bytes(g.seq);
        for (uint256 i = 0; i < 24; i++) {
            int256 dx = _dx(g, ((2 * i + 1) * g.half * 32) / 48);
            string memory x1 = _int(150 + dx);
            string memory x2 = _int(150 - dx);
            string memory y = (150 + ((2 * i + 1) * 180) / 48).toString();
            bool on = i < g.lit;
            string memory col = !on ? "#3a302a" : (seq[i] == "A" || seq[i] == "T") ? b : "#ecd08a";
            out = abi.encodePacked(
                out,
                '<line x1="',
                x1,
                '" y1="',
                y,
                '" x2="',
                x2,
                '" y2="',
                y,
                '" stroke="',
                col,
                on
                    ? '" stroke-width="3" stroke-linecap="round" opacity=".95"/>'
                    : '" stroke-width="2" stroke-linecap="round" opacity=".6"/>'
            );
            if (on) {
                out = abi.encodePacked(
                    out,
                    '<circle cx="',
                    x1,
                    '" cy="',
                    y,
                    '" r="2.4" fill="',
                    b,
                    '"/><circle cx="',
                    x2,
                    '" cy="',
                    y,
                    '" r="2.4" fill="#ecd08a"/>'
                );
            }
        }
        return out;
    }

    function _footer(address holder, Genes memory g) private pure returns (bytes memory) {
        (string memory name,,) = _lacquer(g.lacquer);
        return abi.encodePacked(
            abi.encodePacked(
                '<text x="24" y="360" font-family="sans-serif" font-size="10" letter-spacing="2" fill="#a8977c">RANK</text><text x="24" y="377" font-family="serif" font-weight="700" font-size="15" fill="#efe4cf">',
                _rank(g.level),
                '</text><text x="150" y="360" text-anchor="middle" font-family="sans-serif" font-size="10" letter-spacing="2" fill="#a8977c">LEVEL</text><text x="150" y="377" text-anchor="middle" font-family="serif" font-weight="700" font-size="15" fill="#efe4cf">',
                g.level.toString(),
                '</text><text x="24" y="400" font-family="monospace" font-size="10" fill="#a8977c">',
                _short(holder),
                '</text><text x="200" y="400" text-anchor="end" font-family="sans-serif" font-size="9" letter-spacing="1.5" fill="#a8977c">',
                _upper(name),
                "</text>"
            ),
            unicode'<g transform="translate(250 372) rotate(-8)"><rect x="-22" y="-22" width="44" height="44" rx="6" fill="#b5341f" opacity=".92"/><rect x="-18" y="-18" width="36" height="36" rx="4" fill="none" stroke="#efe4cf" stroke-opacity=".6"/><text x="0" y="8" text-anchor="middle" font-family="serif" font-weight="800" font-size="22" fill="#efe4cf">魂</text></g>'
        );
    }

    // ------------------------------------------------------------------ json

    function _attributes(Genes memory g, uint256 daysHeld) private pure returns (bytes memory) {
        (string memory kanji, string memory en,) = _virtue(g.virtue);
        (string memory lacquer,,) = _lacquer(g.lacquer);
        return abi.encodePacked(
            abi.encodePacked(
                '[{"trait_type":"Virtue","value":"',
                en,
                '"},{"trait_type":"Kanji","value":"',
                kanji,
                '"},{"trait_type":"Lacquer","value":"',
                lacquer,
                '"},{"trait_type":"Lotus petals","display_type":"number","value":',
                g.petals.toString(),
                '},{"trait_type":"Level","display_type":"number","value":',
                g.level.toString()
            ),
            abi.encodePacked(
                '},{"trait_type":"Rank","value":"',
                _rank(g.level),
                '"},{"trait_type":"Days held","display_type":"number","value":',
                daysHeld.toString(),
                '},{"trait_type":"Sequence","value":"',
                g.seq,
                '"},{"trait_type":"Soulbound","value":"Yes"}]'
            )
        );
    }

    // ------------------------------------------------------------------ strings

    /// @dev "0x1234…abcd", lower case
    function _short(address holder) private pure returns (string memory) {
        bytes memory h = bytes(Strings.toHexString(holder));
        bytes memory out = new bytes(6);
        for (uint256 i = 0; i < 6; i++) {
            out[i] = h[i];
        }
        bytes memory tail = new bytes(4);
        for (uint256 i = 0; i < 4; i++) {
            tail[i] = h[38 + i];
        }
        return string(abi.encodePacked(out, unicode"…", tail));
    }

    function _hex(uint32 v) private pure returns (string memory) {
        bytes memory out = new bytes(8);
        for (uint256 i = 0; i < 8; i++) {
            out[7 - i] = bytes("0123456789abcdef")[v & 15];
            v >>= 4;
        }
        return string(out);
    }

    function _upper(string memory s) private pure returns (string memory) {
        bytes memory b = bytes(s);
        for (uint256 i = 0; i < b.length; i++) {
            if (b[i] >= "a" && b[i] <= "z") b[i] = bytes1(uint8(b[i]) - 32);
        }
        return string(b);
    }
}
