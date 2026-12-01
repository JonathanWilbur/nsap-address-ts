const utf8_encoder = new TextEncoder();
const utf8_decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** Convert a u8 to decimal ASCII digits */
export function u8_to_decimal_bytes(n: number): Uint8Array {
    if (!Number.isInteger(n) || n < 0 || n > 255) {
        throw new RangeError("Expected an unsigned 8-bit integer");
    }
    let hundreds = Math.floor(n / 100);
    n %= 100;
    let tens = Math.floor(n / 10);
    let ones = n % 10;
    return new Uint8Array([
        0x30 + hundreds,
        0x30 + tens,
        0x30 + ones,
    ]);
}

/** Convert a u16 to decimal ASCII digits */
export function u16_to_decimal_bytes(n: number): Uint8Array {
    if (!Number.isInteger(n) || n < 0 || n > 65535) {
        throw new RangeError("Expected an unsigned 16-bit integer");
    }
    let ten_thousands = Math.floor(n / 10000);
    n %= 10000;
    let thousands = Math.floor(n / 1000);
    n %= 1000;
    let hundreds = Math.floor(n / 100);
    n %= 100;
    let tens = Math.floor(n / 10);
    let ones = (n % 10);
    return new Uint8Array([
        0x30 + ten_thousands,
        0x30 + thousands,
        0x30 + hundreds,
        0x30 + tens,
        0x30 + ones,
    ]);
}

/** Encode a string as UTF-8. */
export function encode_utf8(text: string): Uint8Array {
    return utf8_encoder.encode(text);
}

/** Decode UTF-8 without replacing invalid bytes or discarding a leading BOM. */
export function decode_utf8(bytes: Uint8Array): string | undefined {
    try {
        return utf8_decoder.decode(bytes);
    } catch (error) {
        if (error instanceof TypeError) {
            return undefined;
        }
        throw error;
    }
}

/** Check an octet array against a prefix without copying either array. */
export function uint8ArrayStartsWith(bytes: Uint8Array, prefix: readonly number[]): boolean {
    if (bytes.length < prefix.length) {
        return false;
    }
    for (let i = 0; i < prefix.length; i++) {
        if (bytes[i] !== prefix[i]) {
            return false;
        }
    }
    return true;
}

/**
 * @summary Compare two Uint8Arrays
 * @description
 * 
 * It is absolutely fucking inexcusable that JavaScript does not have a
 * built-in for this. Just when I think Javascript is actually a decent
 * language, I am reminded of things like this.
 * 
 * @param a The first Uint8Array to compare.
 * @param b The second Uint8Array to compare.
 * @returns `true` if the two Uint8Arrays are equal, `false` otherwise.
 * @function
 */
export function uint8ArrayCompare(
    a: Uint8Array,
    b: Uint8Array
): boolean {
    if (a.length !== b.length) {
        return false;
    }
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) {
            return false;
        }
    }
    return true;
}
