import { describe, it } from "node:test";
import { char_to_local_iso_iec_646_byte, local_iso_iec_646_byte_to_char } from "../dist/isoiec646.mjs";
import assert from "node:assert/strict";

// The 12 positions that ISO/IEC 646 permits national variants to replace.
const nationalVariants = new Set([
    "#", "$", "@", "[", "\\", "]", "^", "`", "{", "|", "}", "~",
].map((character) => character.charCodeAt(0)));

describe("isoiec646", () => {
    it("should convert a character to a local iso iec 646 byte", () => {
        assert.equal(char_to_local_iso_iec_646_byte("a".charCodeAt(0)), 0x65);
    });

    it("should convert a local iso iec 646 byte to a character", () => {
        assert.equal(local_iso_iec_646_byte_to_char(0x65), "a".charCodeAt(0));
    });

    it("should round-trip invariant characters and reject national variants", () => {
        let invariantCount = 0;
        for (let c = 0x20; c <= 0x7E; c++) {
            const encoded = char_to_local_iso_iec_646_byte(c);
            if (nationalVariants.has(c)) {
                assert.equal(encoded, null, `variant code point ${c}`);
                continue;
            }
            invariantCount++;
            const offset = c - 0x20;
            assert.equal(encoded, (Math.floor(offset / 10) << 4) | (offset % 10));
            const decoded = local_iso_iec_646_byte_to_char(encoded);
            assert.equal(decoded, c);
        }
        assert.equal(invariantCount, 83); // 82 invariant graphic characters plus space.
    });

    it("should validate every possible encoded byte", () => {
        for (let b = 0; b <= 0xFF; b++) {
            const tens = b >> 4;
            const ones = b & 0x0F;
            const value = (tens * 10) + ones;
            const c = value + 32;
            const expected = (tens <= 9 && ones <= 9 && value < 95 && !nationalVariants.has(c)) ? c : null;
            assert.equal(local_iso_iec_646_byte_to_char(b), expected, `byte ${b}`);
        }
    });

    it("should return null for invalid numeric inputs", () => {
        for (const c of [NaN, Infinity, -Infinity, 32.5, 31, 127, 256, undefined, null, "65"]) {
            assert.equal(char_to_local_iso_iec_646_byte(c), null, `code point ${c}`);
        }
        for (const b of [NaN, Infinity, -Infinity, 32.5, -1, 256, 0x165, undefined, null, "65"]) {
            assert.equal(local_iso_iec_646_byte_to_char(b), null, `byte ${b}`);
        }
    });
});
