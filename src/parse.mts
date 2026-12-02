import { type AFI, type DSPSyntax, X213NetworkAddress, type Ipv4Address } from "./types.mjs";
import {
    ECMA_117_DECIMAL_STR, X25_PREFIX_STR,
    AFI_E163_BIN_LEADING_NON_ZERO, AFI_E163_BIN_LEADING_ZERO, AFI_E163_DEC_LEADING_NON_ZERO,
    AFI_E163_DEC_LEADING_ZERO, AFI_E164_BIN_LEADING_NON_ZERO, AFI_E164_BIN_LEADING_ZERO,
    AFI_E164_DEC_LEADING_NON_ZERO, AFI_E164_DEC_LEADING_ZERO, AFI_F69_BIN_LEADING_NON_ZERO,
    AFI_F69_BIN_LEADING_ZERO, AFI_F69_DEC_LEADING_NON_ZERO, AFI_F69_DEC_LEADING_ZERO,
    AFI_ISO_6523_ICD_BIN, AFI_ISO_6523_ICD_DEC, AFI_ISO_DCC_BIN, AFI_ISO_DCC_DEC, AFI_LOCAL_BIN,
    AFI_LOCAL_DEC, AFI_LOCAL_ISO_IEC_646, AFI_LOCAL_NATIONAL, AFI_URL,
    AFI_X121_BIN_LEADING_NON_ZERO, AFI_X121_BIN_LEADING_ZERO, AFI_X121_DEC_LEADING_NON_ZERO,
    AFI_X121_DEC_LEADING_ZERO, ECMA_117_BINARY_STR, IETF_RFC_1006_PREFIX_STR,
    get_nsap_address_schema, MAX_ISO_IEC_646_LEN_LOCAL,
    AFI_IANA_ICP_BIN, AFI_IANA_ICP_DEC, AFI_ITU_T_IND_BIN, AFI_ITU_T_IND_DEC, AFI_STR_URL,
    IPV4_STR, IPV6_STR,
    AFI_STR_X121, AFI_STR_DCC, AFI_STR_TELEX, AFI_STR_PSTN, AFI_STR_ISDN, AFI_STR_ICD, AFI_STR_ICP, AFI_STR_IND, AFI_STR_LOCAL,
} from "./data.mjs";
import { encode_utf8, u8_to_decimal_bytes, u16_to_decimal_bytes } from "./utils.mjs";
import type { NSAPAddressParseError } from "./error.mjs";
import { char_to_local_iso_iec_646_byte } from "./isoiec646.mjs";
import { BCDBuffer } from "./bcd.mjs";

/**
 * Result of parsing a string, or part of it, into an NSAP address
 */
export type ParseResult = X213NetworkAddress | NSAPAddressParseError;

/** Concatenate octet buffers without expanding their bytes into a JS array. */
function concat_octets(...parts: Uint8Array[]): Uint8Array {
    const length = parts.reduce((total, part) => total + part.length, 0);
    const out = new Uint8Array(length);
    let offset = 0;
    for (const part of parts) {
        out.set(part, offset);
        offset += part.length;
    }
    return out;
}

/** Maximum NSAP length, except for X.519 URL addresses. */
const MAX_NSAP_LENGTH = 20;

/** The shortest X.213 RPF is a two-character Local decimal AFI. */
const MIN_NSAP_STRING_LENGTH = 2;
/** RFC 1278 forms require more than a standalone two-character AFI. */
const MIN_RFC1278_STRING_LENGTH = 4;

/** Validate that string is a hexadecimal string and shorter than `max_len` */
function validate_hexstring(s: string, max_len: number): boolean {
    return (
        (s.length <= max_len)
        && (/^[0-9a-fA-F]+$/.test(s))
    );
}

/** Convert a hexadecimal string to a Uint8Array, or null if malformed */
function fromHex(hex: string, maxOctets?: number): Uint8Array | null {
    if (
        hex.length === 0
        || (hex.length % 2) !== 0
        || (maxOctets !== undefined && hex.length > maxOctets * 2)
        || !/^[0-9a-fA-F]+$/.test(hex)
    ) {
        return null;
    }
    if (typeof Uint8Array.fromHex === "function") {
        return Uint8Array.fromHex(hex);
    }
    const result = new Uint8Array(hex.length / 2);
    // This code can be removed in a few years once fromHex is widely supported.
    for (let i = 0; i < result.length; i++) {
        const j = i << 1;
        const pair = hex.slice(j, j + 2);
        result[i] = Number.parseInt(pair, 16);
    }
    return result;
}

/** Decode an RFC 1278 dotted-decimal or hexadecimal octet string. */
function fromDotHex(value: string, maxOctets?: number): Uint8Array | null {
    if (!value.includes(".")) {
        return fromHex(value, maxOctets);
    }
    // Each dotted octet takes at most three digits and one separator.
    if (maxOctets !== undefined && value.length > (maxOctets * 4) - 1) {
        return null;
    }
    const parts = value.split(".");
    if (maxOctets !== undefined && parts.length > maxOctets) {
        return null;
    }
    const bytes = new Uint8Array(parts.length);
    for (let i = 0; i < parts.length; i++) {
        const part = parts[i]!;
        if (part.length < 1 || part.length > 3 || /[^0-9]/.test(part)) {
            return null;
        }
        const octet = Number(part);
        if (octet > 255) {
            return null;
        }
        bytes[i] = octet;
    }
    return bytes;
}

// This function was written by Cursor IDE's AI / LLM.
// Only the newest Javascript has built-in hex decoding without Buffer.
const hexCharToValue = (code: number): number => {
    if (code >= 0x30 && code <= 0x39) return code - 0x30; // '0'-'9'
    if (code >= 0x41 && code <= 0x46) return code - 0x41 + 10; // 'A'-'F'
    if (code >= 0x61 && code <= 0x66) return code - 0x61 + 10; // 'a'-'f'
    return -1; // Invalid hex char
};

/** Decode an AFI from a `str` */
function decode_afi_from_str(s: string): number | null {
    if (s.length !== 2) {
        return null;
    }
    const high = hexCharToValue(s.charCodeAt(0));
    const low = hexCharToValue(s.charCodeAt(1));
    if (high === -1 || low === -1) return null;
    return (high << 4) | low;
}

/*
Every valid NSAP string has a second part... except per ITU-T Rec.
X.213, section A.7, which handles a zero-length DSP.

Note: there seems to be an error in RFC 1278 in making the
second <hexstring> non-optional, since this is optional in X.213.
X.213 also says that the first byte of the <idp> may be hex,
which RFC 1278 does not permit.
*/
function decode_idp_only(s: string): X213NetworkAddress | NSAPAddressParseError {
    const idi = s.slice(2);
    if (/[^0-9]/.test(idi)) {
        return "malformed";
    }
    const afi = decode_afi_from_str(s.slice(0, 2));
    if (afi === null) {
        return "malformed";
    }
    // If the schema is not known, we cannot construct an NSAP,
    // because we don't know how long the IDI is.
    const schema = get_nsap_address_schema(afi);
    if (!schema) {
        return "unrecognized_afi";
    }
    const idi_len_digits = schema.max_idi_len_digits;
    // X.213 A.5.2.2 permits an absent DSP only for decimal AFIs.
    if (
        idi.length > idi_len_digits
        || (idi_len_digits > 0 && idi.length === 0)
        || (schema.idi_len_exact && idi.length !== idi_len_digits)
        || schema.dsp_syntax !== "decimal"
    ) {
        return "malformed";
    }
    const bcd_buf = new BCDBuffer();
    bcd_buf.push_byte(afi);
    const idi_pad = schema.leading_zeroes_in_idi ? 1 : 0;
    let idi_deficit = idi_len_digits - idi.length;
    while (idi_deficit > 0) {
        bcd_buf.push_nybble(idi_pad);
        idi_deficit -= 1;
    }
    bcd_buf.push_str(idi);
    if ((bcd_buf.i % 2) > 0) {
        bcd_buf.push_nybble(0xF);
    }
    return new X213NetworkAddress(bcd_buf.as_ref());
}

function naddr_str_key(afi: string, dsp_syntax: DSPSyntax, leading0: boolean): string {
    return `${afi}:${dsp_syntax}:${leading0}`;
}

const naddr_str_to_afi_map = new Map<string, AFI>([
    [ (naddr_str_key(AFI_STR_X121, "decimal", false)), AFI_X121_DEC_LEADING_NON_ZERO ],
    [ (naddr_str_key(AFI_STR_X121, "decimal", true)), AFI_X121_DEC_LEADING_ZERO ],
    [ (naddr_str_key(AFI_STR_X121, "binary", false)), AFI_X121_BIN_LEADING_NON_ZERO ],
    [ (naddr_str_key(AFI_STR_X121, "binary", true)), AFI_X121_BIN_LEADING_ZERO ],
    [ (naddr_str_key(AFI_STR_DCC, "decimal", false)), AFI_ISO_DCC_DEC ],
    [ (naddr_str_key(AFI_STR_DCC, "decimal", true)), AFI_ISO_DCC_DEC ],
    [ (naddr_str_key(AFI_STR_DCC, "binary", false)), AFI_ISO_DCC_BIN ],
    [ (naddr_str_key(AFI_STR_DCC, "binary", true)), AFI_ISO_DCC_BIN ],
    [ (naddr_str_key(AFI_STR_TELEX, "decimal", false)), AFI_F69_DEC_LEADING_NON_ZERO ],
    [ (naddr_str_key(AFI_STR_TELEX, "decimal", true)), AFI_F69_DEC_LEADING_ZERO ],
    [ (naddr_str_key(AFI_STR_TELEX, "binary", false)), AFI_F69_BIN_LEADING_NON_ZERO ],
    [ (naddr_str_key(AFI_STR_TELEX, "binary", true)), AFI_F69_BIN_LEADING_ZERO ],
    [ (naddr_str_key(AFI_STR_PSTN, "decimal", false)), AFI_E163_DEC_LEADING_NON_ZERO ],
    [ (naddr_str_key(AFI_STR_PSTN, "decimal", true)), AFI_E163_DEC_LEADING_ZERO ],
    [ (naddr_str_key(AFI_STR_PSTN, "binary", false)), AFI_E163_BIN_LEADING_NON_ZERO ],
    [ (naddr_str_key(AFI_STR_PSTN, "binary", true)), AFI_E163_BIN_LEADING_ZERO ],
    [ (naddr_str_key(AFI_STR_ISDN, "decimal", false)), AFI_E164_DEC_LEADING_NON_ZERO ],
    [ (naddr_str_key(AFI_STR_ISDN, "decimal", true)), AFI_E164_DEC_LEADING_ZERO ],
    [ (naddr_str_key(AFI_STR_ISDN, "binary", false)), AFI_E164_BIN_LEADING_NON_ZERO ],
    [ (naddr_str_key(AFI_STR_ISDN, "binary", true)), AFI_E164_BIN_LEADING_ZERO ],
    [ (naddr_str_key(AFI_STR_ICD, "decimal", false)), AFI_ISO_6523_ICD_DEC ],
    [ (naddr_str_key(AFI_STR_ICD, "decimal", true)), AFI_ISO_6523_ICD_DEC ],
    [ (naddr_str_key(AFI_STR_ICD, "binary", false)), AFI_ISO_6523_ICD_BIN ],
    [ (naddr_str_key(AFI_STR_ICD, "binary", true)), AFI_ISO_6523_ICD_BIN ],
    [ (naddr_str_key(AFI_STR_ICP, "decimal", false)), AFI_IANA_ICP_DEC ],
    [ (naddr_str_key(AFI_STR_ICP, "decimal", true)), AFI_IANA_ICP_DEC ],
    [ (naddr_str_key(AFI_STR_ICP, "binary", false)), AFI_IANA_ICP_BIN ],
    [ (naddr_str_key(AFI_STR_ICP, "binary", true)), AFI_IANA_ICP_BIN ],
    [ (naddr_str_key(AFI_STR_IND, "decimal", false)), AFI_ITU_T_IND_DEC ],
    [ (naddr_str_key(AFI_STR_IND, "decimal", true)), AFI_ITU_T_IND_DEC ],
    [ (naddr_str_key(AFI_STR_IND, "binary", false)), AFI_ITU_T_IND_BIN ],
    [ (naddr_str_key(AFI_STR_IND, "binary", true)), AFI_ITU_T_IND_BIN ],
    [ (naddr_str_key(AFI_STR_LOCAL, "decimal", false)), AFI_LOCAL_DEC ],
    [ (naddr_str_key(AFI_STR_LOCAL, "decimal", true)), AFI_LOCAL_DEC ],
    [ (naddr_str_key(AFI_STR_LOCAL, "binary", false)), AFI_LOCAL_BIN ],
    [ (naddr_str_key(AFI_STR_LOCAL, "binary", true)), AFI_LOCAL_BIN ],
    [ (naddr_str_key(AFI_STR_LOCAL, "iso646", false)), AFI_LOCAL_ISO_IEC_646 ],
    [ (naddr_str_key(AFI_STR_LOCAL, "iso646", true)), AFI_LOCAL_ISO_IEC_646 ],
    [ (naddr_str_key(AFI_STR_LOCAL, "national", false)), AFI_LOCAL_NATIONAL ],
    [ (naddr_str_key(AFI_STR_LOCAL, "national", true)), AFI_LOCAL_NATIONAL ],
]);

/** Translate an AFI string, such as "X121" to an AFI value */
function naddr_str_to_afi(
    s: string,
    leading0: boolean,
    dsp_syntax: DSPSyntax,
    standard_only: boolean = false,
): AFI | undefined {
    if (s === AFI_STR_URL) {
        return standard_only ? undefined : AFI_URL;
    }
    if (
        standard_only
        && (
            (s === AFI_STR_ICP)
            || (s === AFI_STR_IND)
        )
    ) {
        return undefined;
    }
    return naddr_str_to_afi_map.get(naddr_str_key(s, dsp_syntax, leading0));
}

function parse_url(idi: string, url: string): ParseResult {
    /* The URL cannot contain underscores only because RFC 1278 uses
    underscores to separate NSAP addresses in a presentation address. */
    if (url.includes('_')) {
        return "prohibited_character";
    }
    const bcd_buf = new BCDBuffer();
    bcd_buf.push_byte(AFI_URL);
    let idi_deficit = Math.max(4 - idi.length, 0);
    while (idi_deficit > 0) {
        bcd_buf.push_nybble(0);
        idi_deficit -= 1;
    }
    for (let i = 0; i < idi.length; i++) {
        const nybble = hexCharToValue(idi.charCodeAt(i));
        if (nybble === -1) {
            return "malformed";
        }
        bcd_buf.push_nybble(nybble);
    }
    const out = concat_octets(bcd_buf.as_ref(), encode_utf8(url));
    return new X213NetworkAddress(out);
}

/** Parse the part that comes after "NS+" */
function parse_ns_dsp(ns: string): ParseResult {
    // URL AFI 0xFF may exceed the ordinary 20-byte NSAP limit.
    const is_url = ns.includes(".")
        ? ns.startsWith("255.")
        : ns.slice(0, 2).toUpperCase() === "FF";
    const bytes = fromDotHex(ns, is_url ? undefined : MAX_NSAP_LENGTH);
    if (!bytes) {
        return "malformed";
    }
    return new X213NetworkAddress(bytes);
}

function parse_decimal_dsp(bcd_buf: BCDBuffer, dsp: string): ParseResult {
    const digits = dsp.slice(1);
    if (!/^[0-9]+$/.test(digits)) {
        return "malformed";
    }
    if ((bcd_buf.i + digits.length) > (bcd_buf.bytes.length * 2)) {
        return "malformed";
    }
    bcd_buf.push_str(digits);
    if ((bcd_buf.i % 2) > 0) {
        bcd_buf.push_nybble(0x0F);
    }
    return new X213NetworkAddress(bcd_buf.as_ref());
}

function parse_hexadecimal_dsp(idp: BCDBuffer, dsp: string): ParseResult {
    const max_dsp_length = MAX_NSAP_LENGTH - idp.len_in_bytes();
    const dspBytes = fromDotHex(dsp.slice(1), max_dsp_length);
    if (!dspBytes) {
        return "malformed";
    }
    const out = concat_octets(idp.as_ref(), dspBytes);
    return new X213NetworkAddress(out);
}

function parse_textual_dsp(idp: BCDBuffer, dsp: string): ParseResult {
    const text = dsp.slice(1);
    if (text.length > MAX_ISO_IEC_646_LEN_LOCAL || !/^[0-9a-zA-Z+.-]+$/.test(text)) {
        return "malformed";
    }
    const idpBytes = idp.as_ref();
    const out = new Uint8Array(idpBytes.length + text.length);
    out.set(idpBytes);
    for (let i = 0; i < text.length; i++) {
        out[idpBytes.length + i] = char_to_local_iso_iec_646_byte(text.charCodeAt(i))!;
    }
    return new X213NetworkAddress(out);
}

function parse_idp_and_dsp(idp: string, dsp: string): ParseResult {
    const idi = idp.slice(2);
    if (idp.length < 2 || /[^0-9]/.test(idi)) {
        return "malformed";
    }
    const afi = decode_afi_from_str(idp.slice(0, 2));
    if (typeof afi !== "number") {
        return "malformed";
    }
    const schema = get_nsap_address_schema(afi);
    if (!schema) {
        return "unrecognized_afi";
    }
    const idi_len_digits: number = schema.max_idi_len_digits;
    if (
        idi.length > idi_len_digits
        || (idi_len_digits > 0 && idi.length === 0)
        || (schema.idi_len_exact && idi.length !== idi_len_digits)
    ) {
        return "malformed";
    }
    if ((idi_len_digits % 2) > 0 && schema.dsp_syntax === "decimal") {
        /* In the encoding specified in ITU-T Rec. X.213, Section A.7, it
        is not clear how to encode decimal DSPs when the first digit
        occupies the last nybble of the IDP's last octet. It is not clear
        if an odd number of hex characters could be used, or if this
        representation is only suitable for binary DSPs. */
        return "specification_failure";
    }
    const bcd_buf = new BCDBuffer();
    bcd_buf.push_byte(afi);
    const idi_pad = schema.leading_zeroes_in_idi ? 1 : 0;
    let idi_deficit = idi_len_digits - idi.length;
    while (idi_deficit > 0) {
        bcd_buf.push_nybble(idi_pad);
        idi_deficit -= 1;
    }
    bcd_buf.push_str(idi);
    if ((bcd_buf.i % 2) > 0) {
        bcd_buf.push_nybble(0xF);
    }
    // FIXME: Is this missing in the Rust version? I think the Rust version only encodes the DSP.
    const max_dsp_length = afi === AFI_URL ? undefined : MAX_NSAP_LENGTH - bcd_buf.len_in_bytes();
    const dspBytes = fromHex(dsp, max_dsp_length);
    if (!dspBytes) {
        return "malformed";
    }
    const out = concat_octets(bcd_buf.as_ref(), dspBytes);
    return new X213NetworkAddress(out);
}

/** Parse an IPv4 address in the standard dotted-decimal notation from a string */
function parse_ipv4(ip: string): Ipv4Address | null {
    const parts = ip.split(".");
    if (parts.length !== 4) {
        return null;
    }
    const numbers: number[] = [];
    for (const part of parts) {
        if (!/^[0-9]{1,3}$/.test(part)) {
            return null;
        }
        const num = Number.parseInt(part, 10);
        if (num > 255) {
            return null;
        }
        numbers.push(num);
    }
    return numbers as Ipv4Address;
}

/** Check for a DNS hostname without treating malformed numeric IPs as names. */
function is_dns_hostname(name: string): boolean {
    const hostname = name.endsWith(".") ? name.slice(0, -1) : name;
    if (!hostname || hostname.length > 253 || /^[0-9.]+$/.test(hostname)) {
        return false;
    }
    return hostname.split(".").every((label) => (
        label.length <= 63
        && /^[0-9a-zA-Z](?:[0-9a-zA-Z-]*[0-9a-zA-Z])?$/.test(label)
    ));
}

// "RFC-1006" "+" <prefix> "+" <ip> [ "+" <port> [ "+" <tset> ]]
function parse_rfc_1006_dsp(
    bcd_buf: BCDBuffer,
    prefix: string,
    ipstr: string,
    portstr?: string,
    tsetstr?: string,
): ParseResult {
    if (prefix.length != 2 || !/^[0-9]+$/.test(prefix)) {
        return "malformed";
    }
    const ip = parse_ipv4(ipstr);
    let port: number | undefined;
    if (typeof portstr === "string") {
        if (!/^[0-9]+$/.test(portstr)) {
            return "malformed";
        }
        port = Number.parseInt(portstr, 10);
        if (port > 65535) {
            return "malformed";
        }
    }
    let tset: number | undefined;
    if (typeof tsetstr === "string") {
        if (!/^[0-9]+$/.test(tsetstr)) {
            return "malformed";
        }
        tset = Number.parseInt(tsetstr, 10);
        if (tset > 65535) {
            return "malformed";
        }
    }
    const needed_nybbles = (
        prefix.length
        + 12
        + (typeof port === "number" ? 5 : 0)
        + (typeof tset === "number" ? 5 : 0)
    );
    if ((bcd_buf.i + needed_nybbles) > (bcd_buf.bytes.length * 2)) {
        return "malformed";
    }
    if (!ip) {
        return is_dns_hostname(ipstr) ? "resolve_dns" : "malformed";
    }
    bcd_buf.push_str(prefix);
    ip
        .map((o) => u8_to_decimal_bytes(o))
        .forEach((dec_oct) => bcd_buf.push_ascii_bytes(dec_oct));
    if (typeof port === "number") {
        const port_str = u16_to_decimal_bytes(port);
        bcd_buf.push_ascii_bytes(port_str);
    }
    if (typeof tset === "number") {
        const tset_str = u16_to_decimal_bytes(tset);
        bcd_buf.push_ascii_bytes(tset_str);
    }
    return new X213NetworkAddress(bcd_buf.as_ref());
}

// "X.25(80)" "+" <prefix> "+" <dte> [ "+" <cudf-or-pid> "+" <hexstring> ]
function parse_x25_dsp(
    bcd_buf: BCDBuffer,
    prefix: string,
    dte: string,
    cudf_or_pid?: string, // FIXME: Mis-named in Rust crate.
    cudf_or_pid_hex?: string, // FIXME: Mis-named in Rust crate.
): ParseResult {
    if (prefix.length !== 2 || !/^[0-9]+$/.test(prefix) || !/^[0-9]+$/.test(dte)) {
        return "malformed";
    }
    let type_digit: number;
    switch (cudf_or_pid) {
        case("PID"): {
            type_digit = 0x31;
            break;
        }
        case("CUDF"): {
            type_digit = 0x32;
            break;
        }
        default: {
            if (typeof cudf_or_pid === "string") {
                return "malformed"; // Any other string is invalid.
            }
            type_digit = 0x30; // DTE-only
        }
    };
    let cudf_or_pid_bytes: Uint8Array | undefined;
    if (typeof cudf_or_pid_hex === "string") {
        const hexstr = cudf_or_pid_hex;
        if ((hexstr.length % 2) > 0 || hexstr.length > 14) {
            // If my calculations are correct, only a
            // 7-byte long CUDF/PID fits in an NSAP addr.
            return "malformed";
        }
        const decoded = fromHex(hexstr);
        if (!decoded) {
            return "malformed";
        }
        cudf_or_pid_bytes = decoded;
    }
    const needed_nybbles = (
        prefix.length
        + 1
        + (cudf_or_pid_bytes ? (1 + (cudf_or_pid_bytes.length * 3)) : 0)
        + dte.length
    );
    if ((bcd_buf.i + needed_nybbles) > (bcd_buf.bytes.length * 2)) {
        return "malformed";
    }
    bcd_buf.push_str(prefix);
    bcd_buf.push_digit_u8(type_digit);
    if (cudf_or_pid_bytes) {
        // This is the CUDF/PID length field
        bcd_buf.push_digit_u8(cudf_or_pid_bytes.length + 0x30);
        // Then the CUDF/PID itself
        for (const b of cudf_or_pid_bytes.values()) {
            const b_dec = u8_to_decimal_bytes(b);
            bcd_buf.push_ascii_bytes(b_dec);
        }
    }
    bcd_buf.push_str(dte);
    return new X213NetworkAddress(bcd_buf.as_ref());
}

// "ECMA-117-Binary" "+" <hexstring> "+" <hexstring> "+" <hexstring>
function parse_ecma117_binary_dsp(
    bcd_buf: BCDBuffer,
    d1: string,
    d2: string,
    d3: string,
): ParseResult {
    // See: https://ecma-international.org/wp-content/uploads/ECMA-117_1st_edition_june_1986.pdf
    // Page 7.
    // FIXME: Some of these length checks are missing in Rust crate.
    if (d1.length !== 4 || d2.length > 12 || d3.length !== 2) {
        return "malformed";
    }
    const h1 = fromHex(d1);
    const h2 = fromHex(d2);
    const h3 = fromHex(d3);
    if (!h1 || !h2 || !h3) {
        return "malformed";
    }
    const out = concat_octets(bcd_buf.as_ref(), h1, h2, h3);
    return new X213NetworkAddress(out);
}

// "ECMA-117-Decimal" "+" <digitstring> "+" <digitstring> "+" <digitstring>
function parse_ecma117_decimal_dsp(
    bcd_buf: BCDBuffer,
    d1: string,
    d2: string,
    d3: string,
): ParseResult {
    if (
        d1.length != 5
        || d2.length > 15
        || d3.length != 3
        || !/^[0-9]+$/.test(d1)
        || !/^[0-9]*$/.test(d2)
        || !/^[0-9]+$/.test(d3)
    ) {
        return "malformed";
    }
    if ((bcd_buf.i + d1.length + d2.length + d3.length) > (bcd_buf.bytes.length * 2)) {
        return "malformed";
    }
    bcd_buf.push_str(d1);
    bcd_buf.push_str(d2);
    bcd_buf.push_str(d3);
    return new X213NetworkAddress(bcd_buf.as_ref());
}

/**
 * @summary Parse a string into an NSAP address
 * @description
 *
 * This function parses a string into an NSAP address according to the syntax
 * defined in [IETF RFC 1278](https://datatracker.ietf.org/doc/html/rfc1278),
 * but also supporting some modern non-standard syntaxes unless
 * `only_standard` is `true`.
 *
 * @param s The NSAP string to parse.
 * @param only_standard Whether to only parse syntaxes defined in
 *  [IETF RFC 1278](https://datatracker.ietf.org/doc/html/rfc1278).
 * @returns The parsed NSAP address, or an error as a `string` if the string is
 *  not a valid NSAP address.
 * @function
 */
export function parse_nsap(s: string, only_standard: boolean = false): ParseResult {
    if (
        s.length < MIN_NSAP_STRING_LENGTH
        || (only_standard && s.length < MIN_RFC1278_STRING_LENGTH)
    ) {
        return "malformed";
    }
    const parts = s.split('+');
    const [
        first_part,
        second_part,
        third_part,
        ...rest_parts
    ] = parts;
    if (!first_part || (first_part.length < 2)) {
        return "malformed";
    }
    /* We allow for an empty string here, instead of checking !second_part,
    because IETF RFC 1278 has an error in which the IDI is required to be at
    least one digit for the LOCAL syntax, but the local AFI itself requires
    an empty IDI. */
    if (typeof second_part !== "string") {
        return decode_idp_only(first_part);
    }
    if (first_part == "NS") {
        if (parts.length !== 2) {
            return "malformed";
        }
        return parse_ns_dsp(second_part);
    }
    if ((first_part == AFI_STR_URL) && !only_standard) {
        if (!validate_hexstring(second_part, 4)) {
            return "malformed";
        }
        if (typeof third_part !== "string") {
            return "malformed";
        }
        // Preserve any '+' characters appearing inside the URL itself
        const url = s.slice(first_part.length + second_part.length + 2);
        if (url.length === 0) {
            return "malformed";
        }
        return parse_url(second_part, url);
    }
    if (first_part == IPV6_STR && !only_standard) {
        if (parts.length !== 2) {
            return "malformed";
        }
        /* I have decided not to support decoding this non-standard IPv6
        address syntax. It is so complicated that it would require
        importing a module. ipaddr.js seem to be the go-to module for this,
        and its not huge, but it is not ESM and including this one module
        would make this package not zero-dependency. */
        return "unrecognized_syntax";
    }
    if (first_part == IPV4_STR && !only_standard) {
        if (parts.length !== 2) {
            return "malformed";
        }
        const ip = parse_ipv4(second_part);
        if (!ip) {
            return "malformed";
        }
        const out = new Uint8Array(20);
        out[0] = AFI_IANA_ICP_BIN;
        out[2] = 1;
        out.set(ip, 3);
        return new X213NetworkAddress(out);
    }
    let syntax: DSPSyntax;
    switch (third_part?.[0]) {
        case ('d'): syntax = "decimal"; break;
        case ('x'): syntax = "binary"; break;
        case ('l'): syntax = "iso646"; break;
        default: {
            if (third_part?.startsWith(ECMA_117_BINARY_STR)) {
                syntax = "binary";
            } else {
                // All other encodings are assumed to be decimal.
                // This is true for all of:
                // * RFC-1006+
                // * X.25(80)+
                // * ECMA-117-Decimal+
                syntax = "decimal";
            }
        }
    };
    const maybe_afi = naddr_str_to_afi(first_part, second_part.startsWith("0"), syntax, only_standard);
    if (!maybe_afi) {
        // Otherwise, assume it is <idp> "+" <hexstring>
        if (parts.length !== 2) {
            return "malformed";
        }
        return parse_idp_and_dsp(first_part, second_part);
    }
    const afi = maybe_afi;
    // This MUST be <afi> "+" <idi> [ "+" <dsp> ] syntax.
    const schema = get_nsap_address_schema(afi);
    if (!schema) {
        return "unrecognized_afi";
    }
    const idi_len_digits = schema.max_idi_len_digits;
    if (
        second_part.length > idi_len_digits
        || (idi_len_digits > 0 && second_part.length === 0)
        || (schema.idi_len_exact && second_part.length !== idi_len_digits)
        || /[^0-9]/.test(second_part)
    ) {
        return "malformed";
    }
    const bcd_buf = new BCDBuffer();
    bcd_buf.push_byte(afi);
    const idi_pad = schema.leading_zeroes_in_idi ? 1 : 0;
    let idi_deficit = Math.max(idi_len_digits - second_part.length, 0);
    while (idi_deficit > 0) {
        bcd_buf.push_nybble(idi_pad);
        idi_deficit -= 1;
    }
    bcd_buf.push_str(second_part);
    if ((syntax != "decimal") && ((idi_len_digits % 2) > 0)) {
        bcd_buf.push_nybble(0x0F);
    }
    if (typeof third_part === "undefined") {
        return new X213NetworkAddress(bcd_buf.as_ref());
    }
    if (syntax === "iso646") {
        // '+' is part of RFC 1278's <otherstring>, not a field separator here.
        return parse_textual_dsp(bcd_buf, [third_part, ...rest_parts].join("+"));
    }
    if (third_part.length < 2) {
        // Cannot be empty and must have a discriminator (e.g. 'd')
        return "malformed";
    }
    if (third_part == IETF_RFC_1006_PREFIX_STR) {
        // "RFC-1006" "+" <prefix> "+" <ip> [ "+" <port> [ "+" <tset> ]]
        const prefix = rest_parts.shift();
        const ip = rest_parts.shift();
        if (!prefix || !ip) {
            return "malformed";
        }
        const port = rest_parts.shift();
        const tset = rest_parts.shift();
        if (rest_parts.length > 0) {
            return "malformed";
        }
        return parse_rfc_1006_dsp(bcd_buf, prefix, ip, port, tset);
    }
    if (third_part == X25_PREFIX_STR) {
        // "X.25(80)" "+" <prefix> "+" <dte> [ "+" <cudf-or-pid> "+" <hexstring> ]
        const prefix = rest_parts.shift();
        const dte = rest_parts.shift();
        const cudf_of_pid = rest_parts.shift();
        const cudf_of_pid_hex = rest_parts.shift();
        if (
            !prefix
            || !dte
            || (rest_parts.length > 0)
            || (typeof cudf_of_pid === "string" && !cudf_of_pid_hex)
        ) {
            return "malformed";
        }
        return parse_x25_dsp(bcd_buf, prefix, dte, cudf_of_pid, cudf_of_pid_hex);
    }
    if (third_part == ECMA_117_BINARY_STR) {
        // "ECMA-117-Binary" "+" <hexstring> "+" <hexstring> "+" <hexstring>
        const d1 = rest_parts.shift();
        const d2 = rest_parts.shift();
        const d3 = rest_parts.shift();
        if (!d1 || !d2 || !d3 || (rest_parts.length > 0)) {
            return "malformed";
        }
        return parse_ecma117_binary_dsp(bcd_buf, d1, d2, d3);
    }
    if (third_part == ECMA_117_DECIMAL_STR) {
        // "ECMA-117-Decimal" "+" <digitstring> "+" <digitstring> "+" <digitstring>
        const d1 = rest_parts.shift();
        const d2 = rest_parts.shift();
        const d3 = rest_parts.shift();
        if (!d1 || !d2 || !d3 || (rest_parts.length > 0)) {
            return "malformed";
        }
        return parse_ecma117_decimal_dsp(bcd_buf, d1, d2, d3);
    }
    if (rest_parts.length > 0) {
        return "malformed";
    }
    switch (third_part[0]) {
        case ('d'): return parse_decimal_dsp(bcd_buf, third_part);
        case ('x'): return parse_hexadecimal_dsp(bcd_buf, third_part);
        default: return "unrecognized_syntax";
    }
}
