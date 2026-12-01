import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { u8_to_decimal_bytes, u16_to_decimal_bytes } from "../dist/utils.mjs";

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
