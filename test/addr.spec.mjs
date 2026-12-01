import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { X213NetworkAddress } from "../dist/types.mjs";
import {
    ITOT_OVER_IPV4_DEFAULT_PORT,
    DEFAULT_ITOT_TRANSPORT_SET,
    AFI_IANA_ICP_BIN,
    AFI_ISO_DCC_DEC,
    AFI_URL,
    get_nsap_address_schema,
    afi_to_network_type,
} from "../dist/data.mjs";

describe("X213NetworkAddress", () => {

    it("constructor throws with a zero-length nsap", () => {
        assert.throws(() => {
            new X213NetworkAddress(new Uint8Array([]));
        });
    });

    it("return the correct network type from getNetworkType()", () => {
        const addr = new X213NetworkAddress(new Uint8Array([0x36, 0x00, 0x23, 0x42, 0x19, 0x20, 0x03, 0x00]));
        assert.equal(addr.afi(), 0x36);
        assert.equal(addr.getNetworkType(), "x121");
    });

    it("should return the correct RFC-1277 socket info from getRfc1277Socket()", () => {
        const bytes = new Uint8Array([0x54, 0, 0x72, 0x87, 0x22, 3, 1, 0, 0, 0, 0, 6, 0, 0, 0x90, 0, 2]);
        const naddr = new X213NetworkAddress(bytes);
        const info = naddr.getRfc1277Socket();
        assert.ok(info);
        const [ network, ip, port, tset ] = info;
        assert.equal(network, 3);
        assert.deepEqual(ip, [10, 0, 0, 6]);
        assert.equal(port, 9);
        assert.equal(tset, 2);
    });

    it("should not return dsp_digits if the dsp syntax is not decimal", () => {
        const bytes = new Uint8Array([
            AFI_IANA_ICP_BIN,
            0,
            2,
            192,
            168,
            1,
            100,
            0,
            0,
            0,
            0,
            0,
            0,
            0,
            0,
            0,
            0,
            0,
            0,
            0,
        ]);
        const naddr = new X213NetworkAddress(bytes);
        const dsp_digits = naddr.dspDigits();
        assert.ok(!dsp_digits);
    });

    it("should not return dsp_digits if the afi is unrecognized", () => {
        const bytes = new Uint8Array([ 0xFE, 1, 2, 3 ]);
        const naddr = new X213NetworkAddress(bytes);
        const dsp_digits = naddr.dspDigits();
        assert.ok(!dsp_digits);
    });

    it("should return the correct ipv4 address", () => {
        const naddr = X213NetworkAddress.fromIpv4Address([255, 0, 10, 88]);
        const ip = naddr.getIpAddress();
        assert.deepEqual(ip, [255, 0, 10, 88]);
    });

    it("should return the correct ipv6 address", () => {
        const bytes = new Uint8Array([0x54, 0, 0x72, 0x87, 0x22, 3, 1, 0, 0, 0, 0, 6, 0, 0, 0x90, 0, 2]);
        const input = [
            0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88,
            0x99, 0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0xFF, 0x00,
        ];
        const naddr = X213NetworkAddress.fromIpv6Address(input);
        const output = naddr.getIpAddress();
        assert.deepEqual(output, input);
        assert.equal(naddr.toString(), "IP6+1122:3344:5566:7788:99AA:BBCC:DDEE:FF00");
    });

    it("should reject malformed IP addresses without throwing", () => {
        for (const ip of [
            null,
            undefined,
            [],                     // Neither IPv4 nor IPv6.
            [1, 2, 3],              // Too short for IPv4.
            [1, 2, 3, 4, 5, 6],    // Between IPv4 and IPv6 lengths.
            new Array(17).fill(0),  // Too long for IPv6.
            new Array(4),           // Missing octets in a sparse array.
            [-1, 0, 0, 1],         // Negative octet.
            [256, 0, 0, 1],        // Octet exceeds 255.
            [1.5, 0, 0, 1],        // Fractional octet.
            [NaN, 0, 0, 1],
            [Infinity, 0, 0, 1],
            ["127", 0, 0, 1],      // Numeric strings are not octets.
        ]) {
            assert.equal(X213NetworkAddress.fromIpAddress(ip), "malformed");
        }
        for (const create of [X213NetworkAddress.fromIpv4Address, X213NetworkAddress.fromIpv6Address]) {
            assert.equal(create(null), "malformed");
            assert.equal(create(undefined), "malformed");
        }
        assert.equal(X213NetworkAddress.fromIpv4Address(new Array(16).fill(0)), "malformed");
        assert.equal(X213NetworkAddress.fromIpv6Address([127, 0, 0, 1]), "malformed");
        assert.equal(X213NetworkAddress.fromIpv4Address([256, 0, 0, 1]), "malformed");
        assert.equal(X213NetworkAddress.fromIpv6Address([...new Array(15).fill(0), -1]), "malformed");
        assert.equal(X213NetworkAddress.fromIpv6Address(new Array(16)), "malformed");
    });

    it("should preserve valid IPv4 and IPv6 octets at their boundaries", () => {
        for (const ip of [
            [0, 255, 0, 255],
            new Uint8Array([127, 0, 0, 1]),
            [0, 255, 0, 255, 0, 255, 0, 255, 0, 255, 0, 255, 0, 255, 0, 255],
        ]) {
            const addr = X213NetworkAddress.fromIpAddress(ip);
            assert.notEqual(typeof addr, "string");
            assert.deepEqual(addr.getIpAddress(), Array.from(ip));
        }
    });

    it("should return undefined from getIpAddress if the ip type is not recognized", () => {
        const bytes = new Uint8Array([
            AFI_IANA_ICP_BIN,
            0,
            2,
            192,
            168,
            1,
            100,
            0,
            0,
            0,
            0,
            0,
            0,
            0,
            0,
            0,
            0,
            0,
            0,
            0,
        ]);
        const naddr = new X213NetworkAddress(bytes);
        const result = naddr.getIpAddress();
        assert.equal(result, undefined);
    });

    it("should return undefined from getIpAddress if the nsap length is not 20", () => {
        const bytes = new Uint8Array([
            AFI_IANA_ICP_BIN,
            0,
            2,
            192,
            168,
            1,
            100,
        ]);
        const naddr = new X213NetworkAddress(bytes);
        const result = naddr.getIpAddress();
        assert.equal(result, undefined);
    });

    it("should return the correct url", () => {
        const url = "https://wildboarsoftware.com/x500directory";

        const naddr1 = X213NetworkAddress.fromItotUrl(url);
        const output1 = naddr1.getUrl();
        assert.deepEqual(output1, url);

        const naddr2 = X213NetworkAddress.fromNonOsiUrl(url);
        const output2 = naddr2.getUrl();
        assert.deepEqual(output2, url);
    });

    it("should reject invalid UTF-8 in URL address bytes", () => {
        for (const payload of [
            [0x61, 0xC3, 0x28],       // Invalid continuation byte.
            [0x61, 0xE2, 0x82],       // Truncated UTF-8 sequence.
            [0xED, 0xA0, 0x80],       // UTF-8 encoding of a surrogate.
            [0xF0, 0x80, 0x80, 0x80], // Overlong UTF-8 sequence.
        ]) {
            const addr = new X213NetworkAddress(new Uint8Array([0xFF, 0x00, 0x01, ...payload]));
            assert.equal(addr.getUrl(), undefined);
        }
    });

    it("should preserve valid Unicode and a leading BOM in URL address bytes", () => {
        for (const url of ["https://example.com/π/🙂", "\uFEFFhttps://example.com", "\uFFFD"]) {
            // Construct raw bytes to test decoding independently of URL validation.
            const addr = new X213NetworkAddress(new Uint8Array([0xFF, 0x00, 0x01, ...new TextEncoder().encode(url)]));
            assert.equal(addr.getUrl(), url);
        }
    });

    it("should return short nonempty URL payloads but not empty or truncated ones", () => {
        for (const bytes of [[0xFF], [0xFF, 0x00], [0xFF, 0x00, 0x01]]) {
            assert.equal(new X213NetworkAddress(new Uint8Array(bytes)).getUrl(), undefined);
        }
        const addr = new X213NetworkAddress(new Uint8Array([0xFF, 0x00, 0x01, 0x65]));
        assert.equal(addr.getUrl(), "e");
    });

    it("should validate URLs when constructing URL addresses", () => {
        for (const [create, idi] of [
            [X213NetworkAddress.fromItotUrl, 0],
            [X213NetworkAddress.fromNonOsiUrl, 1],
        ]) {
            for (const url of [
                "", "a", "ab", "/relative", "https://", "not a URL",
                "https://bad host", "https://example.com/\n",
                // "https://example.com/\uD800", null, undefined, 42,
            ]) {
                assert.equal(create(url), "malformed", String(url));
            }
            for (const url of [
                "x:",                       // A valid two-character absolute URL.
                "tcp://127.0.0.1",
                "itot://127.0.0.1:102",
                "https://example.com/π/🙂",
            ]) {
                const addr = create(url);
                assert.notEqual(typeof addr, "string", `Error for ${url}: ${addr}`);
                assert.equal(addr.bytes[0], 0xFF);
                assert.equal(addr.bytes[2], idi);
                assert.equal(addr.getUrl(), url);
            }
        }
    });

    it("should return network socket info with port but no transport set", () => {
        const naddr = X213NetworkAddress.fromSocketAddress(3, [0xFF, 11, 0, 128], 65535);
        const info = naddr.getRfc1277Socket();
        assert.ok(info);
        const [ network, ip, port, tset ] = info;
        assert.equal(network, 3);
        assert.deepEqual(ip, [0xFF, 11, 0, 128]);
        assert.equal(port, 65535);
        assert.equal(tset, DEFAULT_ITOT_TRANSPORT_SET);
    });

    it("should return network socket info with no port nor transport set", () => {
        const naddr = X213NetworkAddress.fromSocketAddress(3, [0xFF, 11, 0, 128]);
        const info = naddr.getRfc1277Socket();
        assert.ok(info);
        const [ network, ip, port, tset ] = info;
        assert.equal(network, 3);
        assert.deepEqual(ip, [0xFF, 11, 0, 128]);
        assert.equal(port, ITOT_OVER_IPV4_DEFAULT_PORT);
        assert.equal(tset, DEFAULT_ITOT_TRANSPORT_SET);
    });

    it("should default an omitted port to 102 when a transport set is supplied", () => {
        const ip = [10, 0, 0, 6];
        for (const tset of [0, 1, 2, 65535]) {
            const addr = X213NetworkAddress.fromSocketAddress(0x03, ip, undefined, tset);
            assert.deepEqual(addr.getRfc1277Socket(), [0x03, ip, 102, tset]);
        }
    });

    it("should accept socket field boundaries without changing their values", () => {
        const ip = [0, 255, 0, 255];
        for (const [network, port, tset] of [[0x00, 0, 0], [0x99, 65535, 65535]]) {
            const addr = X213NetworkAddress.fromSocketAddress(network, ip, port, tset);
            assert.deepEqual(addr.getRfc1277Socket(), [network, ip, port, tset]);
        }
    });

    it("should reject invalid socket address fields", () => {
        const ip = [10, 0, 0, 6];
        for (const network of [-1, 256, 0x0A, 0xA0, NaN, Infinity, 1.5, "03"]) {
            assert.throws(() => X213NetworkAddress.fromSocketAddress(network, ip), RangeError);
        }
        for (const invalidIp of [
            null,
            [10, 0, 0],
            [10, 0, 0, 6, 1],
            new Array(4),
            [10, 0, 0, -1],
            [10, 0, 0, 256],
            [10, 0, 0, 1.5],
            [10, 0, 0, NaN],
            [10, 0, 0, Infinity],
            [10, 0, 0, "6"],
        ]) {
            assert.throws(() => X213NetworkAddress.fromSocketAddress(0x03, invalidIp), RangeError);
        }
        for (const invalid of [-1, 65536, 1.5, NaN, Infinity, null, "102"]) {
            assert.throws(() => X213NetworkAddress.fromSocketAddress(0x03, ip, invalid), RangeError);
            assert.throws(() => X213NetworkAddress.fromSocketAddress(0x03, ip, 102, invalid), RangeError);
        }
    });

    it("should not return network socket info if the nsap has a short dsp", () => {
        const naddr = X213NetworkAddress.fromSocketAddress(3, [0xFF, 11, 0, 128]);
        const naddr2 = new X213NetworkAddress(naddr.bytes.subarray(0, naddr.bytes.length - 1));
        const info = naddr2.getRfc1277Socket();
        assert.ok(!info);
    });

    it("should not return network socket info if it does not start with the ietf rfc 1277 prefix", () => {
        const naddr = X213NetworkAddress.fromSocketAddress(3, [0xFF, 11, 0, 128]);
        const naddr2 = new X213NetworkAddress(naddr.bytes.subarray(1));
        const info = naddr2.getRfc1277Socket();
        assert.ok(!info);
    });

    // TODO: Port this to the Rust crate. This is an extremely important test case.
    it("idiDigits() should return the correct digits when an odd-length idi is used with a decimal dsp", () => {
        // The ISO-DCC AFI was chosen because it uses exactly 3 digits in the IDI.
        // When a decimal DSP is used, its first digit should be the least
        // significant nybble in the same byte whose most significant nybble is
        // the last digit of the IDI. We therefore want to ensure that idiDigits()
        // does not mistakenly include the DSP digit from this shared byte.
        const addr = X213NetworkAddress.fromString("DCC+840+d1234");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.deepEqual(addr.bytes, new Uint8Array([AFI_ISO_DCC_DEC, 0x84, 0x01, 0x23, 0x4F]));
        const idi_digits = Array.from(addr.idiDigits());
        const dsp_digits = Array.from(addr.dspDigits());
        assert.deepEqual(idi_digits, [8, 4, 0]);
        assert.deepEqual(dsp_digits, [1, 2, 3, 4]);
    });

    it("idiDigits() should reject truncated IDIs without dropping digits", () => {
        for (const bytes of [
            [0x38],                 // Decimal DCC: all three IDI digits are missing.
            [0x38, 0x84],           // Decimal DCC: the third IDI digit is missing.
            [0x39, 0x84],           // Binary DCC: the third IDI digit is missing.
            [0x46, 0x12],           // Decimal ICD: two of four IDI digits are missing.
            [0x36, 0x00, 0x23],     // Decimal X.121: the 14-digit IDI is incomplete.
        ]) {
            const addr = new X213NetworkAddress(new Uint8Array(bytes));
            assert.equal(addr.idiDigits(), undefined);
            assert.equal(addr.toString(), addr.toNSString());
        }

        for (const bytes of [
            [0x38, 0x84, 0x0F], // Decimal DCC IDI 840, with no DSP.
            [0x38, 0x84, 0x01], // Decimal DCC IDI 840; DSP starts with 1.
            [0x39, 0x84, 0x0F], // Binary DCC IDI 840, with padding.
        ]) {
            const addr = new X213NetworkAddress(new Uint8Array(bytes));
            assert.deepEqual(Array.from(addr.idiDigits()), [8, 4, 0]);
        }

        // LOCAL has a zero-length IDI and needs no bytes after its AFI.
        const local = new X213NetworkAddress(new Uint8Array([0x48]));
        assert.deepEqual(Array.from(local.idiDigits()), []);
    });

    it("dspDigits() should preserve leading zeroes in decimal DSPs", () => {
        const cases = [
            ["X121+234219200300+d000123", [0, 0, 0, 1, 2, 3]],
            ["DCC+840+d0012", [0, 0, 1, 2]],
            ["LOCAL++d0000", [0, 0, 0, 0]],
            ["TELEX+00728722+X.25(80)+02+123", [0, 2, 0, 1, 2, 3]],
        ];
        for (const [input, expected] of cases) {
            const addr = X213NetworkAddress.fromString(input);
            assert.notEqual(typeof addr, "string", `Error was ${addr}`);
            assert.deepEqual(Array.from(addr.dspDigits()), expected, `Mismatch for ${input}`);
        }
    });

    it("should keep IDI and DSP iterator snapshots when address bytes change", () => {
        const addr = X213NetworkAddress.fromString("X121+123+d456");
        assert.notEqual(typeof addr, "string");
        const idi = addr.idiDigits();
        const dsp = addr.dspDigits();
        assert.ok(idi);
        assert.ok(dsp);

        // Both iterators were obtained before the mutable address bytes changed.
        addr.bytes[7] = 0x99;
        addr.bytes[8] = 0x99;
        assert.deepEqual(Array.from(idi), [1, 2, 3]);
        assert.deepEqual(Array.from(dsp), [4, 5, 6]);
    });

    it("should reject invalid BCD when iterating IDI or DSP digits", () => {
        // DCC IDI contains 0xA as its second digit.
        const invalidIdi = new X213NetworkAddress(new Uint8Array([0x38, 0x8A, 0x01, 0x23]));
        assert.throws(() => Array.from(invalidIdi.idiDigits()), RangeError);

        // ICD IDI has four digits, so its final nybble cannot be padding.
        const paddedIdi = new X213NetworkAddress(new Uint8Array([0x46, 0x12, 0x3F]));
        assert.throws(() => Array.from(paddedIdi.idiDigits()), RangeError);

        // Local decimal DSP has a padding nybble before its final byte.
        const invalidDsp = new X213NetworkAddress(new Uint8Array([0x48, 0x1F, 0x20]));
        assert.throws(() => Array.from(invalidDsp.dspDigits()), RangeError);
    });

    it("getRfc1277Socket() should reject X.25(80) and non-BCD network prefixes, and allow custom BCD prefixes", () => {
        const janet = X213NetworkAddress.fromString("TELEX+00728722+X.25(80)+02+00002340555+CUDF+892796");
        assert.notEqual(typeof janet, "string");
        assert.equal(janet.getRfc1277Socket(), undefined);

        const intlX25 = new X213NetworkAddress(new Uint8Array([0x54, 0, 0x72, 0x87, 0x22, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x06]));
        assert.equal(intlX25.getRfc1277Socket(), undefined);

        for (const badPrefix of [0x0A, 0xA0, 0xFF]) {
            const invalid = new X213NetworkAddress(new Uint8Array([0x54, 0, 0x72, 0x87, 0x22, badPrefix, 0x01, 0x00, 0x00, 0x00, 0x00, 0x06]));
            assert.equal(invalid.getRfc1277Socket(), undefined);
        }

        for (const prefix of [0x03, 0x06, 0x10, 0x11, 0x99]) {
            const valid = X213NetworkAddress.fromSocketAddress(prefix, [10, 0, 0, 6], 102);
            assert.deepEqual(valid.getRfc1277Socket(), [prefix, [10, 0, 0, 6], 102, 1]);
        }
    });

    it("getRfc1277Socket() should reject early 0xF, non-BCD nybbles, out-of-range values, and invalid lengths", () => {
        const invalidCases = [
            // Early 0xF in port (previously produced port = NaN)
            new Uint8Array([0x54, 0, 0x72, 0x87, 0x22, 3, 1, 0, 0, 0, 0, 6, 0x1F, 0, 0]),
            // Early 0xF in tset (previously produced tset = NaN)
            new Uint8Array([0x54, 0, 0x72, 0x87, 0x22, 3, 1, 0, 0, 0, 0, 6, 0, 0, 0x9F, 0, 2]),
            // 9-byte DSP without 0xF padding nybble
            new Uint8Array([0x54, 0, 0x72, 0x87, 0x22, 3, 1, 0, 0, 0, 0, 6, 0, 0, 0x90]),
            // Non-BCD nybble 0xA in IP
            new Uint8Array([0x54, 0, 0x72, 0x87, 0x22, 3, 0x1A, 0, 0, 0, 0, 6]),
            // IP octet > 255 (256.0.0.6)
            new Uint8Array([0x54, 0, 0x72, 0x87, 0x22, 3, 0x25, 0x60, 0, 0, 0, 6]),
            // Port > 65535 (65536)
            new Uint8Array([0x54, 0, 0x72, 0x87, 0x22, 3, 1, 0, 0, 0, 0, 6, 0x65, 0x53, 0x6F]),
            // tset > 65535 (65536)
            new Uint8Array([0x54, 0, 0x72, 0x87, 0x22, 3, 1, 0, 0, 0, 0, 6, 0, 0, 0x96, 0x55, 0x36]),
            // Invalid DSP lengths: 7, 8, 10, 12 bytes
            new Uint8Array([0x54, 0, 0x72, 0x87, 0x22, 3, 1, 0, 0, 0, 0, 6, 0]),
            new Uint8Array([0x54, 0, 0x72, 0x87, 0x22, 3, 1, 0, 0, 0, 0, 6, 0, 0]),
            new Uint8Array([0x54, 0, 0x72, 0x87, 0x22, 3, 1, 0, 0, 0, 0, 6, 0, 0, 0x90, 0]),
            new Uint8Array([0x54, 0, 0x72, 0x87, 0x22, 3, 1, 0, 0, 0, 0, 6, 0, 0, 0x90, 0, 2, 0]),
        ];
        for (const bytes of invalidCases) {
            const addr = new X213NetworkAddress(bytes);
            assert.equal(addr.getRfc1277Socket(), undefined);
        }
    });

    it("get_nsap_address_schema() should recognize AFI_URL (0xFF) and reject non-BCD / out-of-range AFIs", () => {
        const urlSchema = get_nsap_address_schema(AFI_URL);
        assert.ok(urlSchema);
        assert.equal(urlSchema.network_type, "url");
        assert.equal(afi_to_network_type(AFI_URL), "url");

        const urlAddr = X213NetworkAddress.fromNonOsiUrl("https://example.com");
        assert.notEqual(typeof urlAddr, "string");
        assert.equal(urlAddr.getNetworkType(), "url");

        // Group AFIs still normalize to individual AFIs
        assert.equal(afi_to_network_type(0xBA), "x121");
        assert.equal(afi_to_network_type(0xE2), "itu_t_ind");

        // Non-BCD and out-of-range AFIs must not collide with valid AFIs
        const invalidAfis = [
            0x2E, 0x2F,
            0x3A, 0x3B, 0x3C, 0x3D, 0x3E, 0x3F,
            0x4A, 0x4B, 0x4C, 0x4D, 0x4E, 0x4F,
            0x136, -1, Number.NaN,
        ];
        for (const afi of invalidAfis) {
            assert.equal(get_nsap_address_schema(afi), undefined, `Expected undefined for AFI ${afi}`);
        }
    });

    it("idiDigits() should preserve leading zeroes for fixed-length IDIs", () => {
        const cases = [
            ["DCC+056+d1234", [0, 5, 6]],
            ["DCC+000+d1234", [0, 0, 0]],
            ["ICD+0060+d1234", [0, 0, 6, 0]],
            ["ICP+0001+d1234", [0, 0, 0, 1]],
            ["IND+001234+d5678", [0, 0, 1, 2, 3, 4]],
            ["URL+0001+https://example.com", [0, 0, 0, 1]],
        ];
        for (const [input, expected] of cases) {
            const addr = X213NetworkAddress.fromString(input);
            assert.notEqual(typeof addr, "string", `Error was ${addr}`);
            assert.deepEqual(Array.from(addr.idiDigits()), expected, `Mismatch for ${input}`);
        }
    });
});
