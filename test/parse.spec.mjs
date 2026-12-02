import { describe, it } from "node:test";
import assert from "node:assert";
import X213NetworkAddress from "../dist/types.mjs";
import { parse_nsap } from "../dist/parse.mjs";
import { AFI_E163_DEC_LEADING_NON_ZERO, AFI_IANA_ICP_BIN, AFI_ISO_DCC_BIN, AFI_E163_DEC_LEADING_ZERO } from "../dist/data.mjs";

describe("parsing", () => {
    // Example from RFC 1278
    it("should parse the NS syntax", () => {
        const addr = X213NetworkAddress.fromString("NS+a433bb93c1");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.deepEqual(addr.bytes, new Uint8Array([0xa4, 0x33, 0xbb, 0x93, 0xc1]));
    });

    it("should parse dotted-decimal octets in NS and binary DSP syntax", () => {
        const cases = [
            // Shortest dotstring: two decimal octets.
            ["NS+0.1", [0x00, 0x01]],
            // Decimal 84, 114, 135 and 34 encode hexadecimal 54, 72, 87 and 22.
            ["NS+84.0.114.135.34", [0x54, 0x00, 0x72, 0x87, 0x22]],
            // One- to three-digit octets, including leading zeroes and 255.
            ["NS+000.001.255", [0x00, 0x01, 0xFF]],
            // X.121 binary AFI, 14-digit padded IDI, then four DSP octets.
            ["X121+234219200300+x10.0.0.6", [0x37, 0x00, 0x23, 0x42, 0x19, 0x20, 0x03, 0x00, 0x0A, 0x00, 0x00, 0x06]],
            // DCC binary AFI, padded 3-digit IDI, then two DSP octets.
            ["DCC+840+x0.255", [0x39, 0x84, 0x0F, 0x00, 0xFF]],
        ];
        for (const [input, expected] of cases) {
            const addr = X213NetworkAddress.fromString(input);
            assert.notEqual(typeof addr, "string", `Error for ${input}: ${addr}`);
            assert.deepEqual(addr.bytes, new Uint8Array(expected), input);
        }
    });

    it("should reject malformed dotted-decimal octets", () => {
        for (const input of [
            "NS+54.",           // Empty final octet
            "NS+.54",           // Empty first octet
            "NS+54..0",         // Empty middle octet
            "NS+256.0",         // Octet exceeds 255
            "NS+0000.1",        // More than three decimal digits
            "NS+-1.0",          // Signed octet
            "NS+1.2\n",         // Trailing non-digit
            "NS+FE.00",         // Hex is not permitted in a dotstring
            "X121+234219200300+x1.256",
            "X121+234219200300+x1..2",
            "36234219200300+1.2", // IDP compatibility syntax requires hex
        ]) {
            assert.equal(X213NetworkAddress.fromString(input), "malformed", input);
        }
    });

    // Example from RFC 1278
    it("should parse the X121 syntax with no dsp", () => {
        const addr = X213NetworkAddress.fromString("X121+234219200300");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        // 0x37 is the binary no-leading-zeroes + decimal DSP AFI
        assert.deepEqual(addr.bytes, new Uint8Array([0x36, 0x00, 0x23, 0x42, 0x19, 0x20, 0x03, 0x00]));
    });

    it("should support Local decimal addresses consisting only of an AFI", () => {
        for (const [input, afi] of [
            ["48", 0x48],       // X.213 RPF: individual Local decimal AFI.
            ["C6", 0xC6],       // X.213 RPF: group Local decimal AFI.
            ["LOCAL+", 0x48],   // Library extension: named form with a null IDI.
            ["NS+48", 0x48],    // RFC 1278 concrete binary form.
            ["NS+C6", 0xC6],    // RFC 1278 concrete binary group form.
        ]) {
            const addr = X213NetworkAddress.fromString(input);
            assert.notEqual(typeof addr, "string", `Error for ${input}: ${addr}`);
            assert.deepEqual(addr.bytes, new Uint8Array([afi]));
            assert.deepEqual(Array.from(addr.idiDigits()), []);
            assert.deepEqual(Array.from(addr.dspDigits()), []);
            assert.equal(addr.toRfc1278String(), addr.toNSString());
            const parsed = X213NetworkAddress.fromString(addr.toRfc1278String(), true);
            assert.notEqual(typeof parsed, "string", `Error was ${parsed}`);
            assert.deepEqual(parsed.bytes, addr.bytes);
        }
        // The standalone RPF is not itself an RFC 1278 network-address form.
        assert.equal(X213NetworkAddress.fromString("48", true), "malformed");
        assert.equal(X213NetworkAddress.fromString("C6", true), "malformed");
    });

    it("should retain short decimal RPFs and reject incomplete Local forms", () => {
        // X.121 decimal AFI 36 with IDI 1 and no DSP.
        const addr = X213NetworkAddress.fromString("361");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.deepEqual(Array.from(addr.idiDigits()), [1]);
        assert.equal(X213NetworkAddress.fromString("361", true), "malformed");

        for (const input of [
            "", "4", "36",       // Incomplete AFI or missing X.121 IDI.
            "49", "50", "51",    // Individual non-decimal Local AFIs require a DSP.
            "C7", "C8", "C9",    // Group non-decimal Local AFIs require a DSP.
            "371", "37123",      // Binary X.121 AFI requires a DSP.
            "39840", "470001",   // Binary DCC and ICD AFIs require a DSP.
            "LOCAL++",           // An explicit empty DSP is still malformed.
        ]) {
            assert.equal(X213NetworkAddress.fromString(input), "malformed", input);
        }
    });

    it("should validate IDP-only digits and IDI lengths", () => {
        for (const input of [
            "36hello1world",     // X.121 AFI 36: letters around a digit
            "36123a45",          // X.121 AFI 36: letter within the IDI
            "36a12345",          // X.121 AFI 36: letter before the IDI digits
            "3612345\n",         // X.121 AFI 36: trailing newline
            "381234567890",      // DCC AFI 38: 10 IDI digits, requires exactly 3
            "36123456789012345", // X.121 AFI 36: 15 IDI digits, maximum is 14
            "7601234",           // IND AFI 76: 5 IDI digits, requires exactly 6
            "761234567",         // IND AFI 76: 7 IDI digits, requires exactly 6
        ]) {
            assert.equal(X213NetworkAddress.fromString(input), "malformed", input);
        }

        // X.121 AFI 36: 12-digit IDI, padded to 14 digits.
        const variable = X213NetworkAddress.fromString("36234219200300");
        assert.notEqual(typeof variable, "string");
        assert.deepEqual(variable.bytes, new Uint8Array([0x36, 0x00, 0x23, 0x42, 0x19, 0x20, 0x03, 0x00]));

        // IND AFI 76: exactly 6 IDI digits, including two significant zeroes.
        const fixed = X213NetworkAddress.fromString("76001234");
        assert.notEqual(typeof fixed, "string");
        assert.deepEqual(fixed.bytes, new Uint8Array([0x76, 0x00, 0x12, 0x34]));
        assert.deepEqual(Array.from(fixed.idiDigits()), [0, 0, 1, 2, 3, 4]);
    });

    it("should enforce IDI lengths in named and numeric IDP syntax", () => {
        for (const input of [
            "X121++d1234",      // X.121 has a variable-length, nonempty IDI.
            "TELEX++x1234",     // Telex also requires an IDI.
            "DCC++d1234",       // DCC requires exactly three digits.
            "DCC+1+d1234",      // One DCC digit is too short.
            "ICD+1+x0824",      // ICD requires exactly four digits.
            "ICP+001+d1234",    // ICP requires exactly four digits.
            "IND+12345+d1234",  // IND requires exactly six digits.
            "LOCAL+1+d1234",    // LOCAL must not have an IDI.
            "391+1234",         // Numeric DCC IDP with a short IDI.
            "471+1234",         // Numeric ICD IDP with a short IDI.
            "351+1234",         // Numeric ICP IDP with a short IDI.
            "77123+1234",       // Numeric IND IDP with a short IDI.
        ]) {
            assert.equal(X213NetworkAddress.fromString(input), "malformed", input);
        }
        for (const input of [
            "X121+123+d1",       // Variable-length X.121 IDI.
            "DCC+056+d1234",     // Exactly three DCC digits.
            "ICD+0060+x0824",    // Exactly four ICD digits.
            "ICP+0001+d1234",    // Exactly four ICP digits.
            "IND+001234+d5678",  // Exactly six IND digits.
            "LOCAL++x1234",      // Empty IDI is valid for LOCAL.
            "49+1234",           // Numeric LOCAL binary IDP has no IDI.
            "39056+1234",        // Numeric DCC IDP with exactly three digits.
        ]) {
            assert.notEqual(typeof X213NetworkAddress.fromString(input), "string", input);
        }
    });

    it("should enforce the 20-byte limit for non-URL addresses", () => {
        const cases = [
            // NS+ hex and dotted forms, including an unrecognized AFI.
            ["NS+FE" + "00".repeat(19), "NS+FE" + "00".repeat(20)],
            ["NS+254." + Array(19).fill("0").join("."), "NS+254." + Array(20).fill("0").join(".")],
            // LOCAL has a 1-byte IDP, leaving 19 bytes for its binary DSP.
            ["LOCAL++x" + "01".repeat(19), "LOCAL++x" + "01".repeat(20)],
            ["LOCAL++x" + Array(19).fill("1").join("."), "LOCAL++x" + Array(20).fill("1").join(".")],
            // Binary DCC has a 3-byte IDP, leaving 17 bytes for its DSP.
            ["DCC+840+x" + "AB".repeat(17), "DCC+840+x" + "AB".repeat(18)],
            ["39840+" + "AB".repeat(17), "39840+" + "AB".repeat(18)],
        ];
        for (const [valid, overlong] of cases) {
            const addr = X213NetworkAddress.fromString(valid);
            assert.notEqual(typeof addr, "string", `Error for ${valid}: ${addr}`);
            assert.equal(addr.bytes.length, 20, valid);
            assert.equal(X213NetworkAddress.fromString(overlong), "malformed", overlong);
        }
        assert.equal(X213NetworkAddress.fromString("LOCAL++x" + "01".repeat(100_000)), "malformed");
    });

    it("should allow URL addresses longer than 20 bytes", () => {
        const payload = "61".repeat(40); // Forty ASCII 'a' octets.
        for (const input of [
            "URL+0001+" + "a".repeat(40),
            "NS+FF0001" + payload,
            "NS+255.0.1." + Array(40).fill("97").join("."),
            "FF0001+" + payload,
        ]) {
            const addr = X213NetworkAddress.fromString(input);
            assert.notEqual(typeof addr, "string", `Error for ${input}: ${addr}`);
            assert.equal(addr.bytes.length, 43);
            assert.equal(addr.getUrl(), "a".repeat(40));
        }
    });

    it("should preserve large URL payloads in textual and numeric IDP syntax", () => {
        const url = "https://example.com/" + "π".repeat(100_000) + "+end";
        const payload = new TextEncoder().encode(url);
        const expected = new Uint8Array(3 + payload.length);
        expected.set([0xFF, 0x00, 0x01]);
        expected.set(payload, 3);

        const textual = X213NetworkAddress.fromString("URL+0001+" + url);
        assert.notEqual(typeof textual, "string", `Error was ${textual}`);
        assert.deepEqual(textual.bytes, expected);
        assert.equal(textual.getUrl(), url);

        // The numeric URL IDP allows a large binary DSP, too.
        const numeric = X213NetworkAddress.fromString("FF0001+" + "61".repeat(100_000));
        assert.notEqual(typeof numeric, "string", `Error was ${numeric}`);
        assert.equal(numeric.bytes.length, 100_003);
        assert.deepEqual(numeric.bytes.subarray(0, 3), new Uint8Array([0xFF, 0x00, 0x01]));
        assert.ok(numeric.bytes.subarray(3).every((byte) => byte === 0x61));
    });

    it("should parse a decimal dsp", () => {
        const addr = X213NetworkAddress.fromString("X121+234219200300+d123456");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        // 0x37 is the no-leading-zeroes + decimal DSP AFI
        assert.deepEqual(addr.bytes, new Uint8Array([0x36, 0x00, 0x23, 0x42, 0x19, 0x20, 0x03, 0x00, 0x12, 0x34, 0x56]));
    });

    it("should parse idp+dsp syntax", () => {
        const addr = X213NetworkAddress.fromString("36234219200300+123456");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        // 0x37 is the no-leading-zeroes + decimal DSP AFI
        assert.deepEqual(addr.bytes, new Uint8Array([0x36, 0x00, 0x23, 0x42, 0x19, 0x20, 0x03, 0x00, 0x12, 0x34, 0x56]));
    });

    it("should parse numeric LOCAL IDPs with a nonempty hexadecimal DSP", () => {
        for (const [input, expected] of [
            ["48+01", [0x48, 0x01]],          // LOCAL decimal AFI; one DSP octet.
            ["48+1234", [0x48, 0x12, 0x34]], // LOCAL decimal AFI; two DSP octets.
            ["49+AB", [0x49, 0xAB]],          // LOCAL binary AFI; one DSP octet.
            ["49+AABB", [0x49, 0xAA, 0xBB]], // LOCAL binary AFI; two DSP octets.
        ]) {
            for (const onlyStandard of [false, true]) {
                const addr = parse_nsap(input, onlyStandard);
                assert.notEqual(typeof addr, "string", `Error for ${input}: ${addr}`);
                assert.deepEqual(addr.bytes, new Uint8Array(expected), input);
            }
        }
        for (const input of [
            "48+",        // LOCAL decimal DSP is empty.
            "49+",        // LOCAL binary DSP is empty.
            "36123456+",  // X.121 DSP is empty.
            "49+ABC",     // Hex DSP must contain complete octets.
            "49+GG",      // DSP must be hexadecimal.
            "481+1234",   // LOCAL IDP cannot contain an IDI.
            "490+1234",   // LOCAL IDP cannot contain an IDI.
            "36+1234",    // X.121 IDP requires an IDI.
            "398400+1234", // Binary DCC IDI must be exactly three digits.
        ]) {
            assert.equal(X213NetworkAddress.fromString(input), "malformed", input);
        }
    });

    it("should parse a binary dsp", () => {
        const addr = X213NetworkAddress.fromString("X121+234219200300+x01020304");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        // 0x37 is the no-leading-zeroes + binary DSP AFI
        assert.deepEqual(addr.bytes, new Uint8Array([0x37, 0x00, 0x23, 0x42, 0x19, 0x20, 0x03, 0x00, 0x01, 0x02, 0x03, 0x04]));
    });

    // NOTE: This syntax is a deviation. IETF RFC 1278 technically forbids a
    // zero-length IDI for the local characters syntax, but the local AFI itself
    // requires an empty IDI.
    it("should parse a textual dsp", () => {
        const addr = X213NetworkAddress.fromString("LOCAL++lasdf");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        // 0x50 is the ISO/IEC 646 local DSP AFI, which is the only one defined that supports textual DSPs
        assert.deepEqual(addr.bytes, new Uint8Array([0x50, 0x65, 0x83, 0x68, 0x70]));
    });

    it("should preserve plus signs in local textual DSPs", () => {
        const cases = [
            "LOCAL++l+",       // The entire DSP is one plus sign.
            "LOCAL++l+a",      // Leading plus sign.
            "LOCAL++la+b",     // Plus sign between characters.
            "LOCAL++la++b+",   // Repeated and trailing plus signs.
            "LOCAL++lA-1.2",   // Other RFC 1278 punctuation.
        ];
        for (const input of cases) {
            const addr = X213NetworkAddress.fromString(input);
            assert.notEqual(typeof addr, "string", `Error for ${input}: ${addr}`);
            assert.equal(addr.toString(), input);
            const parsed = X213NetworkAddress.fromString(addr.toString());
            assert.notEqual(typeof parsed, "string", `Error was ${parsed}`);
            assert.deepEqual(parsed.bytes, addr.bytes);
        }
        const addr = X213NetworkAddress.fromString("LOCAL++la+b");
        assert.notEqual(typeof addr, "string");
        // ISO/IEC 646 local encoding for 'a', '+', 'b'.
        assert.deepEqual(addr.bytes, new Uint8Array([0x50, 0x65, 0x11, 0x66]));
    });

    it("should validate local textual DSP characters and length", () => {
        for (const input of [
            "LOCAL++l",                   // Empty text is not an <otherstring>.
            "LOCAL++la,b",                // Comma is not in RFC 1278 <other>.
            "LOCAL++l_abc",               // Underscore is a presentation-address delimiter.
            "LOCAL++la/b",                // Slash is not in RFC 1278 <other>.
            "LOCAL++l" + "A".repeat(20),  // Exceeds the 19-character local DSP limit.
            "LOCAL++l" + "+".repeat(20),  // Split fields still count towards the limit.
            "DCC+840+la+b",               // Textual DSPs are only allowed for LOCAL.
            "LOCAL++d1+2",                // '+' is still a separator in other DSP forms.
        ]) {
            assert.equal(X213NetworkAddress.fromString(input), "malformed", input);
        }
        // Maximum 19-character DSP occupies 19 octets after the LOCAL AFI.
        const input = "LOCAL++l" + "Ab9+.-".repeat(3) + "A";
        const addr = X213NetworkAddress.fromString(input);
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.equal(addr.bytes.length, 20);
        assert.equal(addr.toString(), input);
    });

    // Example from RFC 1278
    it("should parse the TELEX syntax", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+RFC-1006+03+10.0.0.6");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.deepEqual(addr.bytes, new Uint8Array([0x54, 0x00, 0x72, 0x87, 0x22, 0x03, 0x01, 0x00, 0x00, 0x00, 0x00, 0x06]));
    });

    it("should parse the RFC-1006 syntax with a port", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+RFC-1006+03+10.0.0.6+65535");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.deepEqual(addr.bytes, new Uint8Array([0x54, 0x00, 0x72, 0x87, 0x22, 0x03, 0x01, 0x00, 0x00, 0x00, 0x00, 0x06, 0x65, 0x53, 0x5F]));
    });

    it("should parse the RFC-1006 syntax with a port and tset", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+RFC-1006+03+10.0.0.6+65535+65534");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.deepEqual(addr.bytes, new Uint8Array([0x54, 0x00, 0x72, 0x87, 0x22, 0x03, 0x01, 0x00, 0x00, 0x00, 0x00, 0x06, 0x65, 0x53, 0x56, 0x55, 0x34]));
    });

    it("should fail to parse RFC-1006 with a prefix that is too short", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+RFC-1006+3+10.0.0.6");
        assert.equal(addr, "malformed");
    });

    it("should fail to parse RFC-1006 with a prefix that is too long", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+RFC-1006+033+10.0.0.6");
        assert.equal(addr, "malformed");
    });

    it("should fail to parse RFC-1006 with a non-digit prefix", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+RFC-1006+0A+10.0.0.6");
        assert.equal(addr, "malformed");
    });

    it("should fail to parse RFC-1006 with a malformed IPv4 address", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+RFC-1006+03+10.0.0");
        assert.equal(addr, "malformed");
    });

    it("should signal when an RFC-1006 hostname needs DNS resolution", () => {
        const base = "TELEX+00728722+RFC-1006+03+";
        for (const host of [
            "twg.com",             // RFC 1278's domain-name example.
            "EXAMPLE.com.",        // Case-insensitive absolute DNS name.
            "host-name",           // Single-label hostname.
            "10a.20b.30c.40d",    // Digit-prefixed labels are not IPv4 octets.
            "xn--bcher-kva.example", // Internationalized name in ASCII form.
        ]) {
            for (const suffix of ["", "+80", "+80+2"]) {
                assert.equal(X213NetworkAddress.fromString(base + host + suffix), "resolve_dns", host + suffix);
            }
        }
        // IP4+ is a numeric-only shorthand, not the RFC-1006 hostname form.
        assert.equal(X213NetworkAddress.fromString("IP4+twg.com"), "malformed");
    });

    it("should reject malformed RFC-1006 hosts and fields instead of requesting DNS", () => {
        const base = "TELEX+00728722+RFC-1006+03+";
        for (const host of [
            "10.0.0",              // Incomplete numeric IPv4-like input.
            "999.0.0.1",          // IPv4 octet exceeds 255.
            "10.0.0.0000",        // IPv4 octet exceeds three digits.
            "twg..com",           // Empty DNS label.
            ".twg.com",           // Empty leading DNS label.
            "twg.com..",          // More than one trailing dot.
            "-twg.com",           // DNS label starts with a hyphen.
            "twg-.com",           // DNS label ends with a hyphen.
            "twg_.com",           // Underscore is not an RFC 1278 domain character.
            "a".repeat(64) + ".com", // DNS label exceeds 63 characters.
        ]) {
            assert.equal(X213NetworkAddress.fromString(base + host), "malformed", host);
        }
        for (const suffix of ["+abc", "+65536", "+80+", "+80+65536", "+80+2+"]) {
            assert.equal(X213NetworkAddress.fromString(base + "twg.com" + suffix), "malformed", suffix);
        }
        // This IDP and the requested port/tset cannot fit in 20 octets.
        assert.equal(
            X213NetworkAddress.fromString("ISDN+123456789012345+RFC-1006+03+twg.com+80+1"),
            "malformed",
        );
    });

    it("should fail to parse RFC-1006 with an empty port", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+RFC-1006+03+10.0.0.6++2");
        assert.equal(addr, "malformed");
    });

    it("should fail to parse RFC-1006 with an empty tset", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+RFC-1006+03+10.0.0.6+9+");
        assert.equal(addr, "malformed");
    });

    it("should fail to parse RFC-1006 with a non-numeric port", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+RFC-1006+03+10.0.0.6+abc");
        assert.equal(addr, "malformed");
    });

    it("should fail to parse RFC-1006 with a non-numeric tset", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+RFC-1006+03+10.0.0.6+9+abc");
        assert.equal(addr, "malformed");
    });

    it("should fail to parse RFC-1006 with a port that is too large", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+RFC-1006+03+10.0.0.6+65536");
        assert.equal(addr, "malformed");
    });

    it("should fail to parse RFC-1006 with a negative port", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+RFC-1006+03+10.0.0.6+-1");
        assert.equal(addr, "malformed");
    });

    it("should fail to parse RFC-1006 with a tset that is too large", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+RFC-1006+03+10.0.0.6+9+65536");
        assert.equal(addr, "malformed");
    });

    it("should fail to parse RFC-1006 with a negative tset", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+RFC-1006+03+10.0.0.6+9+-1");
        assert.equal(addr, "malformed");
    });

    // Example from RFC 1278
    // This one deviates from RFC 1278. It seems like it had quotes
    // around the CUDF in error. I am not totally sure.
    it("should parse the X.25 DSP syntax using a CUDF", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+X.25(80)+02+00002340555+CUDF+892796");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.deepEqual(addr.bytes, new Uint8Array([0x54, 0x00, 0x72, 0x87, 0x22, 0x02, 0x23, 0x13, 0x70, 0x39, 0x15, 0x00, 0x00, 0x02, 0x34, 0x05, 0x55]));
    });

    it("should parse the X.25 DSP syntax using a PID", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+X.25(80)+02+00002340555+PID+892796");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.deepEqual(addr.bytes, new Uint8Array([0x54, 0x00, 0x72, 0x87, 0x22, 0x02, 0x13, 0x13, 0x70, 0x39, 0x15, 0x00, 0x00, 0x02, 0x34, 0x05, 0x55]));
    });

    it("should fail to parse the X.25 DSP syntax using a malformed PID (odd hex digits)", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+X.25(80)+02+00002340555+PID+89279");
        assert.equal(addr, "malformed");
    });

    it("should fail to parse the X.25 DSP syntax with too many parts", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+X.25(80)+02+00002340555+CUDF+892796+452975");
        assert.equal(addr, "malformed");
    });

    it("should fail to parse the X.25 DSP syntax with invalid syntax", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+X.25(80)+02+00002340555+NONCUDF+892796");
        assert.equal(addr, "malformed");
    });

    it("should parse the X.25 DSP syntax with DTE-only", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+X.25(80)+02+123");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.deepEqual(addr.bytes, new Uint8Array([0x54, 0x00, 0x72, 0x87, 0x22, 0x02, 0x01, 0x23]));
    });

    it("should require exactly two decimal digits in an X.25 prefix", () => {
        for (const prefix of ["", "2", "002", "0A", "2\n"]) {
            for (const suffix of ["", "+PID+01"]) {
                const input = `TELEX+00728722+X.25(80)+${prefix}+123${suffix}`;
                assert.equal(X213NetworkAddress.fromString(input), "malformed", input);
            }
        }
        for (const [prefix, encoded] of [["01", 0x01], ["02", 0x02], ["99", 0x99]]) {
            const addr = X213NetworkAddress.fromString(`TELEX+00728722+X.25(80)+${prefix}+123`);
            assert.notEqual(typeof addr, "string", `Error was ${addr}`);
            assert.deepEqual(addr.bytes, new Uint8Array([0x54, 0x00, 0x72, 0x87, 0x22, encoded, 0x01, 0x23]));
        }
    });

    it("should enforce the X.25 nybble budget before encoding a PID", () => {
        // Telex IDP (10 digits) + prefix (2) + type (1) + length (1)
        // + seven PID octets (21 digits) + DTE (5 digits) = 40 nybbles.
        const base = "TELEX+00728722+X.25(80)+02+";
        const addr = X213NetworkAddress.fromString(`${base}12345+PID+01020304050607`);
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.deepEqual(addr.bytes, new Uint8Array([
            0x54, 0x00, 0x72, 0x87, 0x22, 0x02, 0x17, 0x00, 0x10, 0x02,
            0x00, 0x30, 0x04, 0x00, 0x50, 0x06, 0x00, 0x71, 0x23, 0x45,
        ]));
        // One extra DTE digit would exceed the 20-byte limit.
        assert.equal(X213NetworkAddress.fromString(`${base}123456+PID+01020304050607`), "malformed");
    });

    it("should fail to parse an excessively long X.25 DSP syntax with DTE-only", () => {
        const addr = X213NetworkAddress.fromString("TELEX+00728722+X.25(80)+02+12352058028502058250020850820850");
        assert.equal(addr, "malformed");
    });

    it("should parse the non-standard X.519 URL syntax", () => {
        const addr = X213NetworkAddress.fromString("URL+001+https://asdf.com");
        const urlEncoded = new TextEncoder().encode("https://asdf.com");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.deepEqual(addr.bytes, new Uint8Array([0xFF, 0x00, 0x01, ...urlEncoded]));
    });

    it("should reject non-standard names only in strict RFC 1278 mode", () => {
        const inputs = [
            "ICP+0001+d1234",             // IANA ICP, decimal DSP
            "ICP+0001+x1234",             // IANA ICP, binary DSP
            "IND+123456+d7890",           // ITU-T IND, decimal DSP
            "IND+123456+x7890",           // ITU-T IND, binary DSP
            "URL+0001+https://asdf.com",  // X.519 URL form
            "IP4+127.0.0.1",              // Non-standard IPv4 shorthand
        ];
        for (const input of inputs) {
            const normal = parse_nsap(input);
            assert.notEqual(typeof normal, "string", `Error for ${input}: ${normal}`);
            assert.equal(typeof parse_nsap(input, true), "string", `Strict mode accepted ${input}`);

            // NS+ is an RFC 1278 syntax even when its bytes use a newer AFI.
            const raw = parse_nsap(normal.toNSString(), true);
            assert.notEqual(typeof raw, "string", `Error for ${normal.toNSString()}: ${raw}`);
            assert.deepEqual(raw.bytes, normal.bytes);
        }

        // Non-standard AFI names are rejected even without a DSP.
        for (const input of ["ICP+0001", "IND+123456", "URL+0001"]) {
            assert.equal(typeof parse_nsap(input, true), "string", `Strict mode accepted ${input}`);
        }
        assert.equal(typeof parse_nsap("IP6+::1", true), "string");

        // Standard named syntax and numeric IDP syntax still work in strict mode.
        for (const input of ["X121+234219200300", "340001+1234"]) {
            assert.notEqual(typeof parse_nsap(input, true), "string", `Strict mode rejected ${input}`);
        }
    });

    it("should parse the non-standard IP4 syntax", () => {
        const addr = X213NetworkAddress.fromString("IP4+192.168.1.100");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.deepEqual(addr.bytes, new Uint8Array([AFI_IANA_ICP_BIN, 0x00, 0x01, 0xC0, 0xA8, 0x01, 0x64, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]));
    });

    // Max IDI digits is 4 for ICD-family addresses. So 23452 is problematic in this case.
    it("should return a malformed error for an address with too many IDI digits", () => {
        const addr = X213NetworkAddress.fromString("ICD+23452+x0824");
        assert.equal(addr, "malformed");
    });

    it("should return a malformed error for an address with a non-digit IDI", () => {
        const addr = X213NetworkAddress.fromString("ICD+23F3+x0824");
        assert.equal(addr, "malformed");
    });

    // I think this was based off of a regression.
    it("should parse the DCC syntax correctly", () => {
        const addr = X213NetworkAddress.fromString("DCC+840+x0824");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.deepEqual(addr.bytes, new Uint8Array([AFI_ISO_DCC_BIN, 0x84, 0x0F, 0x08, 0x24]));
    });

    it("should parse the ecma-117 binary syntax correctly", () => {
        const addr = X213NetworkAddress.fromString("DCC+840+ECMA-117-Binary+dead+deadbeefcafe+ab");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.deepEqual(addr.bytes, new Uint8Array([AFI_ISO_DCC_BIN, 0x84, 0x0F, 0xDE, 0xAD, 0xDE, 0xAD, 0xBE, 0xEF, 0xCA, 0xFE, 0xAB]));
    });

    it("should parse the ecma-117 decimal syntax correctly", () => {
        const addr = X213NetworkAddress.fromString("PSTN+8881235050+ECMA-117-Decimal+65535+35492+128");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        // NOTE: The 0x00 after the AFI is IDI padding added automatically.
        // The next test will demonstrate that this byte flips to 0x11 when
        // you change the first digit of the IDI from 8 to 0.
        assert.deepEqual(addr.bytes, new Uint8Array([AFI_E163_DEC_LEADING_NON_ZERO, 0x00, 0x88, 0x81, 0x23, 0x50, 0x50, 0x65, 0x53, 0x53, 0x54, 0x92, 0x12, 0x8F ]));
    });

    it("should pad decimal dsps with leading ones if the dsp starts with zeroes", () => {
        const addr = X213NetworkAddress.fromString("PSTN+0881235050+ECMA-117-Decimal+65535+35492+128");
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.deepEqual(addr.bytes, new Uint8Array([AFI_E163_DEC_LEADING_ZERO, 0x11, 0x08, 0x81, 0x23, 0x50, 0x50, 0x65, 0x53, 0x53, 0x54, 0x92, 0x12, 0x8F ]));
    });

    it("should detect malformed ecma-117 binary syntax", () => {
        const addr = X213NetworkAddress.fromString("DCC+840+ECMA-117-Binary+be+deadbeefcafe+ab");
        assert.equal(addr, "malformed");
    });

    it("should detect malformed ecma-117 decimal syntax", () => {
        const addr = X213NetworkAddress.fromString("PSTN+8881235050+ECMA-117-Decimal+1+35492+128");
        assert.equal(addr, "malformed");
    });

    it("should return malformed instead of throwing on invalid or odd-length hex strings", () => {
        const invalidHexInputs = [
            "NS+ZZZZ",
            "NS+12345",
            "X121+234219200300+xZZZZ",
            "X121+234219200300+x123",
            "36234219200300+ZZZZ",
            "36234219200300+123",
            "36234219200300+",
            "TELEX+00728722+X.25(80)+02+123+PID+ZZZZ",
            "DCC+840+ECMA-117-Binary+ZZZZ+1234+ab",
            "DCC+840+ECMA-117-Binary+dead+123+ab",
            "DCC+840+ECMA-117-Binary+dead+1234+ZZ",
        ];
        for (const input of invalidHexInputs) {
            assert.equal(X213NetworkAddress.fromString(input), "malformed", `Expected malformed for ${input}`);
        }
    });

    it("should preserve the 40th nybble in a maximum-length 20-byte decimal NSAP", () => {
        const input = "LOCAL++d12345678901234567890123456789012345678";
        const addr = X213NetworkAddress.fromString(input);
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.equal(addr.bytes.length, 20);
        assert.equal(addr.bytes[19], 0x78);
        assert.equal(addr.toString(), input);
    });

    it("should reject overlong decimal NSAP inputs instead of truncating or throwing", () => {
        const overlongInputs = [
            "LOCAL++d" + "1".repeat(39),
            "LOCAL++d" + "1".repeat(100),
            "ISDN+123456789012345+RFC-1006+03+10.0.0.6+80+1",
            "TELEX+00728722+X.25(80)+02+" + "1".repeat(28),
            "ISDN+123456789012345+X.25(80)+02+1+CUDF+01020304050607",
            "38" + "1".repeat(50),
            "36" + "1".repeat(50) + "+0102",
        ];
        for (const input of overlongInputs) {
            assert.equal(X213NetworkAddress.fromString(input), "malformed", `Expected malformed for ${input}`);
        }
    });

    it("should accept a valid 20-byte X.25(80) address with odd-length DTE", () => {
        const dte = "123456789012345678901234567";
        const addr = X213NetworkAddress.fromString(`TELEX+00728722+X.25(80)+02+${dte}`);
        assert.notEqual(typeof addr, "string", `Error was ${addr}`);
        assert.equal(addr.bytes.length, 20);
        assert.equal(addr.bytes[19], 0x67);
    });

    it("should parse idp+hexstring for binary-DSP odd-length IDIs and reject decimal-DSP odd-length IDIs", () => {
        const dccBin = X213NetworkAddress.fromString("39840+0824");
        assert.notEqual(typeof dccBin, "string", `Error was ${dccBin}`);
        assert.deepEqual(dccBin.bytes, new Uint8Array([AFI_ISO_DCC_BIN, 0x84, 0x0F, 0x08, 0x24]));

        const isdnBin = X213NetworkAddress.fromString("45123456789012345+AABB");
        assert.notEqual(typeof isdnBin, "string", `Error was ${isdnBin}`);
        assert.deepEqual(
            isdnBin.bytes,
            new Uint8Array([0x45, 0x12, 0x34, 0x56, 0x78, 0x90, 0x12, 0x34, 0x5F, 0xAA, 0xBB]),
        );

        const groupDccBin = X213NetworkAddress.fromString("BD840+0824");
        assert.notEqual(typeof groupDccBin, "string", `Error was ${groupDccBin}`);
        assert.deepEqual(groupDccBin.bytes, new Uint8Array([0xBD, 0x84, 0x0F, 0x08, 0x24]));

        // Odd-length IDI with decimal DSP remains specification_failure
        assert.equal(X213NetworkAddress.fromString("38840+1234"), "specification_failure");
    });

    it("should reject trailing garbage, whitespace, negative zero, and underscores in IPv4, port, and tset", () => {
        const malformedInputs = [
            "IP4+10abc.0.0.6",
            "IP4+10.0.0.6_NS+aabb",
            "IP4+-0.0.0.1",
            "IP4+ 10.0.0.6",
            "IP4+10.0.0.6:8080",
            "IP4+00010.0.0.6",
            "TELEX+00728722+RFC-1006+03+10.0.0.6+80abc",
            "TELEX+00728722+RFC-1006+03+10.0.0.6+80_evil",
            "TELEX+00728722+RFC-1006+03+10.0.0.6+-0",
            "TELEX+00728722+RFC-1006+03+10.0.0.6+ 80",
            "TELEX+00728722+RFC-1006+03+10.0.0.6+80+2xyz",
            "TELEX+00728722+RFC-1006+03+10.0.0.6+80+-0",
            "TELEX+00728722+RFC-1006+03+10.0.0.6+80+2_evil",
        ];
        for (const input of malformedInputs) {
            assert.equal(X213NetworkAddress.fromString(input), "malformed", `Expected malformed for ${input}`);
        }
    });

    it("should reject trailing '+' and '++garbage' across all syntaxes and reject LOCAL++", () => {
        const smuggledInputs = [
            "NS+a433bb93c1+",
            "NS+a433bb93c1+garbage",
            "IP4+192.168.1.100+",
            "IP4+192.168.1.100++garbage",
            "IP6+1122:3344:5566:7788:99AA:BBCC:DDEE:FF00+",
            "IP6+1122:3344:5566:7788:99AA:BBCC:DDEE:FF00++garbage",
            "36234219200300+123456+",
            "36234219200300+123456++garbage",
            "X121+234219200300+",
            "X121+234219200300++garbage",
            "LOCAL++",
            "TELEX+00728722+RFC-1006+03+10.0.0.6+9+2+",
            "TELEX+00728722+RFC-1006+03+10.0.0.6+9+2++garbage",
            "TELEX+00728722+X.25(80)+02+123+",
            "TELEX+00728722+X.25(80)+02+123+PID+8927+",
            "TELEX+00728722+X.25(80)+02+123+PID+8927++garbage",
            "DCC+840+ECMA-117-Binary+dead+deadbeefcafe+ab+",
            "DCC+840+ECMA-117-Binary+dead+deadbeefcafe+ab++garbage",
            "PSTN+8881235050+ECMA-117-Decimal+65535+35492+128+",
            "PSTN+8881235050+ECMA-117-Decimal+65535+35492+128++garbage",
        ];
        for (const input of smuggledInputs) {
            assert.equal(X213NetworkAddress.fromString(input), "malformed", `Expected malformed for ${input}`);
        }
    });

    it("should preserve '+' in URLs, reject '_' after '+', and decode hex IDI digits accurately", () => {
        const withPlus = X213NetworkAddress.fromString("URL+0001+https://example.com/search?q=foo+bar+baz");
        assert.notEqual(typeof withPlus, "string", `Error was ${withPlus}`);
        assert.equal(withPlus.getUrl(), "https://example.com/search?q=foo+bar+baz");
        assert.equal(withPlus.toString(), "URL+0001+https://example.com/search?q=foo+bar+baz");

        const withPlusAndUnderscore = X213NetworkAddress.fromString("URL+0001+https://example.com/search?q=foo+bar_baz");
        assert.equal(withPlusAndUnderscore, "prohibited_character");

        const hexIdi = X213NetworkAddress.fromString("URL+00aB+https://example.com");
        assert.notEqual(typeof hexIdi, "string", `Error was ${hexIdi}`);
        assert.deepEqual(hexIdi.bytes.slice(0, 3), new Uint8Array([0xFF, 0x00, 0xAB]));
        assert.equal(hexIdi.toString(), "URL+00AB+https://example.com");

        assert.equal(X213NetworkAddress.fromString("URL+0001+"), "malformed");
    });
});
