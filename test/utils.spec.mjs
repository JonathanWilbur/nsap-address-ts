import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
    decode_utf8, encode_utf8, u8_to_decimal_bytes, u16_to_decimal_bytes, uint8ArrayStartsWith,
} from "../dist/utils.mjs";

describe("decimal byte conversion", () => {
    it("should encode unsigned integers as fixed-width ASCII decimal digits", () => {
        for (const n of [0, 1, 9, 10, 99, 100, 255]) {
            assert.equal(String.fromCharCode(...u8_to_decimal_bytes(n)), String(n).padStart(3, "0"));
        }
        for (const n of [0, 1, 9, 10, 99, 100, 9999, 10000, 65535]) {
            assert.equal(String.fromCharCode(...u16_to_decimal_bytes(n)), String(n).padStart(5, "0"));
        }
    });

    it("should reject non-integers and values outside the unsigned ranges", () => {
        for (const invalid of [-1, 256, 1.5, NaN, Infinity, undefined, null, "1"]) {
            assert.throws(() => u8_to_decimal_bytes(invalid), RangeError);
        }
        for (const invalid of [-1, 65536, 1.5, NaN, Infinity, undefined, null, "1"]) {
            assert.throws(() => u16_to_decimal_bytes(invalid), RangeError);
        }
    });
});

describe("shared UTF-8 codecs", () => {
    it("should preserve independent strings and byte arrays across calls", () => {
        for (const text of ["", "hello", "π🙂", "\uFEFFurl"]) {
            assert.equal(decode_utf8(encode_utf8(text)), text);
        }
        const first = encode_utf8("abc");
        const second = encode_utf8("abc");
        first[0] = 0;
        assert.deepEqual(second, new Uint8Array([0x61, 0x62, 0x63]));
    });

    it("should reset the decoder after malformed input", () => {
        assert.equal(decode_utf8(new Uint8Array([0xE2, 0x82])), undefined);
        assert.equal(decode_utf8(encode_utf8("valid")), "valid");
        assert.equal(decode_utf8(new Uint8Array([0xC3])), undefined);
        assert.equal(decode_utf8(new Uint8Array([0xA9])), undefined);
        assert.equal(decode_utf8(encode_utf8("\uFEFFπ")), "\uFEFFπ");
    });
});

describe("octet prefix matching", () => {
    it("should handle short, exact, longer, and differing inputs", () => {
        const prefix = [0x54, 0x00, 0x72, 0x87, 0x22];
        assert.equal(uint8ArrayStartsWith(new Uint8Array(prefix.slice(0, 4)), prefix), false);
        assert.equal(uint8ArrayStartsWith(new Uint8Array(prefix), prefix), true);
        assert.equal(uint8ArrayStartsWith(new Uint8Array([...prefix, 0x03]), prefix), true);
        for (let i = 0; i < prefix.length; i++) {
            const bytes = new Uint8Array(prefix);
            bytes[i] ^= 0x01;
            assert.equal(uint8ArrayStartsWith(bytes, prefix), false);
        }
    });
});
