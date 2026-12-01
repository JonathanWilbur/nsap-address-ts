import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BCDBuffer } from "../dist/bcd.mjs";

describe("BCDBuffer", () => {
    it("should create a new BCDBuffer", () => {
        const bcd = new BCDBuffer();
        assert.equal(bcd.len_in_bytes(), 0);
    });

    it("should push a digit", () => {
        const bcd = new BCDBuffer();
        bcd.push_digit_u8(0x39);
        assert.equal(bcd.len_in_bytes(), 1);
        assert.deepEqual(bcd.as_ref(), new Uint8Array([0x9F]));
    });

    it("should push a string", () => {
        const bcd = new BCDBuffer();
        bcd.push_str("97531");
        assert.equal(bcd.len_in_bytes(), 3);
        assert.deepEqual(bcd.as_ref(), new Uint8Array([0x97, 0x53, 0x1F]));
    });

    it("should push a byte", () => {
        const bcd = new BCDBuffer();
        bcd.push_byte(0x33);
        assert.equal(bcd.len_in_bytes(), 1);
        assert.deepEqual(bcd.as_ref(), new Uint8Array([0x33]));
    });

    it("should push a nybble", () => {
        const bcd = new BCDBuffer();
        bcd.push_nybble(5);
        assert.equal(bcd.len_in_bytes(), 1);
        assert.deepEqual(bcd.as_ref(), new Uint8Array([0x5F]));
    });

    it("works with a complicated example", () => {
        const bcd = new BCDBuffer();
        assert.equal(bcd.len_in_bytes(), 0);
        bcd.push_digit_u8(0x39);
        assert.equal(bcd.len_in_bytes(), 1);
        bcd.push_digit_u8(0x37);
        assert.equal(bcd.len_in_bytes(), 1);
        bcd.push_nybble(0x05);
        assert.equal(bcd.len_in_bytes(), 2);
        bcd.push_byte(0x33);
        assert.equal(bcd.len_in_bytes(), 3);
        assert.deepEqual(bcd.as_ref(), new Uint8Array([0x97, 0x50, 0x33]));
        assert.equal(bcd.len_in_bytes(), 3);

        const digits = Array.from(bcd.iter_digits());
        assert.deepEqual(digits, [9, 7, 5, 0, 3, 3]);
    });

    it("works with another complicated example", () => {
        const bcd = new BCDBuffer();
        assert.equal(bcd.len_in_bytes(), 0);
        bcd.push_digit_u8(0x39);
        assert.equal(bcd.len_in_bytes(), 1);
        bcd.push_ascii_bytes(new Uint8Array([0x37, 0x35]));
        assert.equal(bcd.len_in_bytes(), 2);
        bcd.push_str("31");
        assert.equal(bcd.len_in_bytes(), 3);
        bcd.push_nybble(0xF);
        assert.equal(bcd.len_in_bytes(), 3);
        assert.deepEqual(bcd.as_ref(), new Uint8Array([0x97, 0x53, 0x1F]));
        assert.equal(bcd.len_in_bytes(), 3);

        const digits = Array.from(bcd.iter_digits());
        assert.deepEqual(digits, [9, 7, 5, 3, 1]);
    });

    it("should preserve the 40th nybble and throw on 41st nybble", () => {
        const bcd = new BCDBuffer();
        bcd.push_str("1234567890".repeat(4));
        assert.equal(bcd.i, 40);
        assert.equal(bcd.len_in_bytes(), 20);
        assert.equal(bcd.as_ref()[19], 0x90);
        assert.throws(() => bcd.push_nybble(5), /BCD buffer is full/);
        assert.equal(bcd.as_ref()[19], 0x90);
    });

    it("should push 20 bytes and throw on 21st byte without corrupting the last byte", () => {
        const bcd = new BCDBuffer();
        for (let b = 0; b < 20; b++) {
            bcd.push_byte(0x10 + b);
        }
        assert.equal(bcd.i, 40);
        assert.equal(bcd.len_in_bytes(), 20);
        assert.equal(bcd.as_ref()[19], 0x23);
        assert.throws(() => bcd.push_byte(0xFF), /BCD buffer is full/);
        assert.equal(bcd.as_ref()[19], 0x23);
    });

    it("should throw from push_byte when only one nybble remains without corrupting the last byte", () => {
        const bcd = new BCDBuffer();
        bcd.push_str("1".repeat(39));
        assert.equal(bcd.i, 39);
        assert.equal(bcd.as_ref()[19], 0x1F);
        assert.throws(() => bcd.push_byte(0xAA), /BCD buffer is full/);
        assert.equal(bcd.as_ref()[19], 0x1F);
    });

    it("should reject invalid digits and non-terminal padding during iteration", () => {
        for (const bytes of [
            [0xA0],       // Invalid high nybble.
            [0x1E],       // Invalid low nybble.
            [0xF0],       // Padding in the high nybble.
            [0x1F, 0x23], // Padding before the last nybble.
        ]) {
            const bcd = new BCDBuffer(new Uint8Array(bytes));
            assert.throws(() => Array.from(bcd.iter_digits(false, false, false, false)), RangeError);
        }
        const padded = new BCDBuffer(new Uint8Array([0x12, 0x3F]));
        assert.deepEqual(Array.from(padded.iter_digits(false, false, false, false)), [1, 2, 3]);
        assert.throws(() => Array.from(padded.iter_digits(false, false, false, false, false)), RangeError);
    });
});
