/**
 * ISO/IEC 646 character encoding per ITU-T Rec. X.213, Section A.5.3.e
 *
 * Quoting ITU-T Rec. X.213, Section A.5.3.e:
 *
 * > when the IDI format is "Local", representing an ISO/IEC 646 character
 * > syntax DSP by converting each character to a number in the range 32-127
 * > using the ISO/IEC 646 encoding, with zero parity and the parity bit in
 * > the most significant position, reducing the value by 32, giving a number
 * > in the range 0-95, encoding this result as a pair of decimal digits, and
 * > using a semi-octet to represent the value of each decimal digit, yielding
 * > a value in the range 0000-1001 for each digit;
 *
 * This just might be the dumbest way to encode characters I've ever heard of.
 */

const SPACE = 0x20;
const QUOTATION_MARK = 0x22;
const PERCENT_SIGN = 0x25;
const QUESTION_MARK = 0x3F;
const LATIN_CAPITAL_A = 0x41;
const LATIN_CAPITAL_Z = 0x5A;
const LOW_LINE = 0x5F;
const LATIN_SMALL_A = 0x61;
const LATIN_SMALL_Z = 0x7A;
const MAX_OCTET = 0xFF;
const NIBBLE_MASK = 0x0F;
const BITS_PER_NIBBLE = 4;
const DECIMAL_BASE = 10;

/** ISO/IEC 646 invariant graphic characters and space, per X.213 A.5.2.3(c). */
function is_invariant_character(c: number): boolean {
    return (c >= SPACE && c <= QUOTATION_MARK)
        || (c >= PERCENT_SIGN && c <= QUESTION_MARK)
        || (c >= LATIN_CAPITAL_A && c <= LATIN_CAPITAL_Z)
        || c === LOW_LINE
        || (c >= LATIN_SMALL_A && c <= LATIN_SMALL_Z);
}

/**
 * Convert an ISO/IEC 646 byte encoded per ITU-T Rec. X.213 to a UTF-8 code point
 *
 * Returns a `null` if the byte does not encode a permitted character.
 * Permitted characters are ISO/IEC 646 invariant graphic characters and space.
 * Excluded national-variant positions are `#`, `$`, `@`, `[`, `\`, `]`, `^`,
 * backtick, `{`, `|`, `}`, and `~`. Control characters, including DEL, are
 * also excluded.
 */
export function local_iso_iec_646_byte_to_char(b: number): number | null {
    if (!Number.isInteger(b) || b < 0 || b > MAX_OCTET) {
        return null;
    }
    const ones = b & NIBBLE_MASK;
    const tens = (b >> BITS_PER_NIBBLE) & NIBBLE_MASK;
    if (ones >= DECIMAL_BASE || tens >= DECIMAL_BASE) {
        return null;
    }
    const offset = (tens * DECIMAL_BASE) + ones;
    const c = offset + SPACE;
    if (!is_invariant_character(c)) {
        return null;
    }
    return c;
}

/**
 * Convert a UTF-8 code point to an ISO/IEC 646 byte per ITU-T Rec. X.213
 *
 * Returns `null` if the code point `c` is not a permitted character.
 * Permitted characters are ISO/IEC 646 invariant graphic characters and space.
 * Excluded national-variant positions are `#`, `$`, `@`, `[`, `\`, `]`, `^`,
 * backtick, `{`, `|`, `}`, and `~`. Control characters, including DEL, are
 * also excluded.
 */
export function char_to_local_iso_iec_646_byte(c: number): number | null {
    if (!Number.isInteger(c) || !is_invariant_character(c)) {
        return null;
    }
    const offset = c - SPACE;
    const ones = offset % DECIMAL_BASE;
    const tens = Math.floor(offset / DECIMAL_BASE);
    return (tens << BITS_PER_NIBBLE) + ones;
}
