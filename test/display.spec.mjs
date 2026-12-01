import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { X213NetworkAddress } from "../dist/types.mjs";
import { AFI_IANA_ICP_BIN, AFI_LOCAL_NATIONAL } from "../dist/data.mjs";

describe("X213NetworkAddress.toString()", () => {
    it("should return the correct string", () => {
        const bytes = new Uint8Array([
            0x36,
            0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, // IDI = 102030405
            0x12, 0x34, 0x56, 0x78, 0x90,
        ]);
        const naddr = new X213NetworkAddress(bytes);
        const result = naddr.toString();
        assert.equal(result, "X121+102030405+d1234567890");
    });

    it("should omit the DSP suffix for decimal addresses without a DSP", () => {
        for (const input of [
            "X121+234219200300",    // 14-digit IDI field; DSP starts on an octet boundary
            "DCC+840",              // 3-digit IDI; final nybble is padding
            "ISDN+123456789012345", // 15-digit IDI; final nybble is padding
        ]) {
            const addr = X213NetworkAddress.fromString(input);
            assert.notEqual(typeof addr, "string", `Error was ${addr}`);
            for (const output of [addr.toString(), addr.toRfc1278String()]) {
                assert.equal(output, input);
                const parsed = X213NetworkAddress.fromString(output);
                assert.notEqual(typeof parsed, "string", `Error was ${parsed}`);
                assert.deepEqual(parsed.bytes, addr.bytes);
            }
        }

        // A single zero is a DSP digit, not an absent DSP.
        const zero = X213NetworkAddress.fromString("DCC+840+d0");
        assert.notEqual(typeof zero, "string");
        assert.equal(zero.toString(), "DCC+840+d0");
    });

    it("should use NS syntax for empty binary DSPs and national-character DSPs", () => {
        for (const [bytes, expected] of [
            // Binary DCC AFI with a 3-digit IDI and no DSP.
            [[0x39, 0x84, 0x0F], "NS+39840F"],
            // National-character AFI must not be rewritten as the local binary AFI.
            [[AFI_LOCAL_NATIONAL, 0x12, 0x34], "NS+511234"],
        ]) {
            const addr = new X213NetworkAddress(new Uint8Array(bytes));
            for (const output of [addr.toString(), addr.toRfc1278String()]) {
                assert.equal(output, expected);
                const parsed = X213NetworkAddress.fromString(output);
                assert.notEqual(typeof parsed, "string", `Error was ${parsed}`);
                assert.deepEqual(parsed.bytes, addr.bytes);
            }
        }
    });

    it("should print in NS+ format if the AFI is a group AFI", () => {
        const bytes = new Uint8Array([
            0xBA, // This is the group AFI equivalent of 0x36
            0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, // IDI = 102030405
            0x12, 0x34, 0x56, 0x78, 0x90,
        ]);
        const naddr = new X213NetworkAddress(bytes);
        const result = naddr.toString();
        assert.equal(result, "NS+BA000001020304051234567890");
    });

    // This is technically not standard behavior.
    it("should return the correct string for a URL", () => {
        const bytes = Buffer.concat([
            new Uint8Array([0xFF, 0x00, 0x01]),
            Buffer.from("https://wildboarsoftware.com/x500directory"),
        ]);
        const naddr = new X213NetworkAddress(bytes);
        const result = naddr.toString();
        assert.equal(result, "URL+0001+https://wildboarsoftware.com/x500directory");
    });

    it("should use NS syntax for empty, truncated, or invalid UTF-8 URL addresses", () => {
        const cases = [
            [0xFF],                         // Missing both IDI octets.
            [0xFF, 0x00],                   // Missing one IDI octet.
            [0xFF, 0x00, 0x01],             // Empty URL.
            [0xFF, 0x00, 0x01, 0xC3, 0x28], // Invalid continuation byte.
            [0xFF, 0x00, 0x01, 0x61, 0xE2, 0x82], // Truncated UTF-8 sequence.
            [0xFF, 0x00, 0x01, 0xED, 0xA0, 0x80], // UTF-8 encoding of a surrogate.
        ];
        for (const bytes of cases) {
            const addr = new X213NetworkAddress(new Uint8Array(bytes));
            for (const text of [addr.toString(), addr.toRfc1278String()]) {
                assert.equal(text, addr.toNSString());
                const parsed = X213NetworkAddress.fromString(text);
                assert.notEqual(typeof parsed, "string", `Error was ${parsed}`);
                assert.deepEqual(parsed.bytes, addr.bytes);
            }
        }
    });

    it("should preserve valid Unicode and leading BOM bytes when displaying URLs", () => {
        for (const url of ["https://example.com/π/🙂+test", "\uFEFFhttps://example.com", "\uFFFD"]) {
            // Construct raw bytes to test display independently of URL validation.
            const addr = new X213NetworkAddress(new Uint8Array([0xFF, 0x00, 0x01, ...new TextEncoder().encode(url)]));
            assert.equal(addr.toString(), `URL+0001+${url}`);
            const parsed = X213NetworkAddress.fromString(addr.toString());
            assert.notEqual(typeof parsed, "string", `Error was ${parsed}`);
            assert.deepEqual(parsed.bytes, addr.bytes);
        }
    });

    it("should return the correct string for a ITOT", () => {
        const bytes = new Uint8Array([0x54, 0, 0x72, 0x87, 0x22, 3, 1, 0, 0, 0, 0, 6, 0, 0, 0x90, 0, 2]);
        const naddr = new X213NetworkAddress(bytes);
        const result = naddr.toString();
        assert.equal(result, "TELEX+00728722+RFC-1006+03+10.0.0.6+9+2");
    });
    
    it("should return the correct string for a IP4", () => {
        const bytes = new Uint8Array([0x36, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x12, 0x34, 0x56, 0x78, 0x90]);
        const naddr = new X213NetworkAddress(bytes);
        const result = naddr.toString();
        assert.equal(result, "X121+102030405+d1234567890");
    });

    it("should display IPv4 addresses correctly", () => {
        const bytes = new Uint8Array([
            AFI_IANA_ICP_BIN,
            0,
            1,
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
        const result = naddr.toString();
        assert.equal(result, "IP4+192.168.1.100");
    });

    it("should preserve all RFC 4548 IPv4 trailing octets", () => {
        const ip = [192, 168, 1, 100];
        const normal = X213NetworkAddress.fromIpv4Address(ip);
        assert.notEqual(typeof normal, "string");
        assert.equal(normal.toString(), "IP4+192.168.1.100");

        // Each of the 13 application-specific trailing octets may carry data.
        for (let i = 7; i < 20; i++) {
            const bytes = normal.bytes.slice();
            bytes[i] = 1;
            const addr = new X213NetworkAddress(bytes);
            assert.deepEqual(addr.getIpAddress(), ip);
            for (const text of [addr.toString(), addr.toRfc1278String()]) {
                assert.equal(text, addr.toNSString(), `trailing octet ${i}`);
                const parsed = X213NetworkAddress.fromString(text);
                assert.notEqual(typeof parsed, "string", `Error was ${parsed}`);
                assert.deepEqual(parsed.bytes, bytes);
            }
        }
    });

    it("should preserve the RFC 4548 IPv6 selector", () => {
        const ip = [
            0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88,
            0x99, 0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0xFF, 0x01,
        ];
        const normal = X213NetworkAddress.fromIpv6Address(ip);
        assert.notEqual(typeof normal, "string");
        // The final IPv6 octet is nonzero, but the selector is zero.
        assert.equal(normal.toString(), "IP6+1122:3344:5566:7788:99AA:BBCC:DDEE:FF01");

        const bytes = normal.bytes.slice();
        bytes[19] = 1; // The selector is separate from the 16-byte IPv6 address.
        const addr = new X213NetworkAddress(bytes);
        assert.deepEqual(addr.getIpAddress(), ip);
        for (const text of [addr.toString(), addr.toRfc1278String()]) {
            assert.equal(text, addr.toNSString());
            const parsed = X213NetworkAddress.fromString(text);
            assert.notEqual(typeof parsed, "string", `Error was ${parsed}`);
            assert.deepEqual(parsed.bytes, bytes);
        }
    });

    it("should preserve leading zeroes when displaying decimal DSPs", () => {
        const cases = [
            ["X121+234219200300+d000123", "X121+234219200300+d000123"],
            ["DCC+840+d0012", "DCC+840+d0012"],
            ["LOCAL++d0000", "LOCAL++d0000"],
            ["TELEX+00728722+X.25(80)+02+123", "TELEX+00728722+d020123"],
        ];
        for (const [input, expected] of cases) {
            const addr = X213NetworkAddress.fromString(input);
            assert.notEqual(typeof addr, "string", `Error was ${addr}`);
            assert.equal(addr.toString(), expected, `Mismatch for ${input}`);
        }
    });

    it("should use NS syntax for invalid BCD in IDIs and decimal DSPs", () => {
        const cases = [
            [0x38, 0x8A, 0x01, 0x23], // Non-decimal digit in DCC IDI.
            [0x38, 0x8F, 0x01, 0x23], // Early padding in DCC IDI.
            [0x38, 0x84, 0x0F, 0x12], // Early padding in shared IDI/DSP octet.
            [0x48, 0xA0],             // Non-decimal digit in local decimal DSP.
            [0x48, 0x1F, 0x20],       // Early padding in decimal DSP.
            [0x48, 0xF1],             // Padding in the high nybble.
            [0x39, 0x84, 0x00, 0x12], // Invalid padding after a binary DCC IDI.
        ];
        for (const bytes of cases) {
            const addr = new X213NetworkAddress(new Uint8Array(bytes));
            for (const text of [addr.toString(), addr.toRfc1278String()]) {
                assert.equal(text, addr.toNSString());
                const parsed = X213NetworkAddress.fromString(text);
                assert.notEqual(typeof parsed, "string", `Error was ${parsed}`);
                assert.deepEqual(parsed.bytes, addr.bytes);
            }
        }
    });

    it("should use NS syntax for malformed RFC 1277 socket encodings", () => {
        const prefix = [0x54, 0x00, 0x72, 0x87, 0x22, 0x03];
        const ip = [0x01, 0x00, 0x00, 0x00, 0x00, 0x06]; // 10.0.0.6
        const cases = [
            [0x0F, 0, 0, 0, 0, 6],              // Invalid BCD in IPv4.
            [0x25, 0x60, 0, 0, 0, 6],           // IPv4 octet 256.
            [...ip, 0x99, 0x99, 0x9F],          // Port 99999.
            [...ip, 0x00, 0x00, 0x99, 0x99, 0x99], // Port 9, transport set 99999.
            [...ip, 0x00, 0x00, 0x90],          // Missing port padding.
            [...ip, 0x1F, 0x00, 0x0F],          // Early port padding.
            [...ip, 0x00, 0x00, 0x9F, 0x00, 0x02], // Early transport-set padding.
            ip.slice(0, 5),                      // Truncated IPv4.
            [...ip, 0],                          // Partial port.
            [...ip, 0, 0],                       // Partial port.
            [...ip, 0, 0, 0x90, 0],              // Partial transport set.
            [...ip, 0, 0, 0x90, 0, 2, 0],        // Extra trailing byte.
        ];
        for (const dsp of cases) {
            const addr = new X213NetworkAddress(new Uint8Array([...prefix, ...dsp]));
            for (const text of [addr.toString(), addr.toRfc1278String()]) {
                assert.equal(text, addr.toNSString(), `DSP: ${dsp}`);
                const parsed = X213NetworkAddress.fromString(text);
                assert.notEqual(typeof parsed, "string", `Error was ${parsed}`);
                assert.deepEqual(parsed.bytes, addr.bytes);
            }
        }
    });

    it("should include port 102 when displaying RFC-1006 with non-default tset", () => {
        const udp = X213NetworkAddress.fromSocketAddress(0x03, [10, 0, 0, 6], 102, 2);
        assert.equal(udp.toString(), "TELEX+00728722+RFC-1006+03+10.0.0.6+102+2");
        const roundtrip = X213NetworkAddress.fromString(udp.toString());
        assert.notEqual(typeof roundtrip, "string");
        assert.deepEqual(roundtrip.getRfc1277Socket(), [0x03, [10, 0, 0, 6], 102, 2]);

        const zeroTset = X213NetworkAddress.fromSocketAddress(0x03, [10, 0, 0, 6], 102, 0);
        assert.equal(zeroTset.toString(), "TELEX+00728722+RFC-1006+03+10.0.0.6+102+0");
    });

    it("should preserve RFC-1006 network prefix for IXI (06), IDM (10), and LDAP (11)", () => {
        const ixi = X213NetworkAddress.fromSocketAddress(0x06, [10, 0, 0, 6], 102);
        assert.equal(ixi.toString(), "TELEX+00728722+RFC-1006+06+10.0.0.6");

        const idm = X213NetworkAddress.fromSocketAddress(0x10, [10, 0, 0, 6], 102);
        assert.equal(idm.toString(), "TELEX+00728722+RFC-1006+10+10.0.0.6");

        const ldap = X213NetworkAddress.fromSocketAddress(0x11, [10, 0, 0, 6], 389);
        assert.equal(ldap.toString(), "TELEX+00728722+RFC-1006+11+10.0.0.6+389");
    });

    it("should display binary DSPs correctly for odd-length IDIs (DCC and ISDN)", () => {
        const cases = [
            "DCC+840+x0824",
            "ISDN+123456789012345+xAABB",
            "ISDN+012345678901234+xAABB",
        ];
        for (const input of cases) {
            const addr = X213NetworkAddress.fromString(input);
            assert.notEqual(typeof addr, "string", `Error was ${addr}`);
            assert.equal(addr.toString(), input, `Mismatch for ${input}`);
        }
    });

    it("should display ISO/IEC 646 local DSPs with 'l' prefix and fall back to NS+ on invalid or non-RFC1278 characters", () => {
        const valid = X213NetworkAddress.fromString("LOCAL++lasdf-1.2");
        assert.notEqual(typeof valid, "string", `Error was ${valid}`);
        assert.equal(valid.toString(), "LOCAL++lasdf-1.2");

        // Invalid ISO/IEC 646 byte (0x99 -> null)
        const invalidByte = new X213NetworkAddress(new Uint8Array([0x50, 0x99]));
        assert.equal(invalidByte.toString(), "NS+5099");

        // Valid ISO/IEC 646 space (0x00 -> ' ') and underscore (0x63 -> '_'), not in RFC 1278 <other>
        const spaceByte = new X213NetworkAddress(new Uint8Array([0x50, 0x00]));
        assert.equal(spaceByte.toString(), "NS+5000");
        const underscoreByte = new X213NetworkAddress(new Uint8Array([0x50, 0x63]));
        assert.equal(underscoreByte.toString(), "NS+5063");

        // Empty ISO/IEC 646 DSP
        const emptyDsp = new X213NetworkAddress(new Uint8Array([0x50]));
        assert.equal(emptyDsp.toString(), "NS+50");
    });

    it("should preserve national-variant ISO/IEC 646 positions as raw octets", () => {
        // '@' is a national-variant position; X.213 encodes its offset 32 as 0x32.
        const addr = X213NetworkAddress.fromString("NS+5032");
        assert.notEqual(typeof addr, "string");
        assert.equal(addr.toString(), "NS+5032");
        assert.equal(addr.toRfc1278String(), "NS+5032");
        assert.deepEqual(addr.bytes, new Uint8Array([0x50, 0x32]));
    });

    it("should display non-standard AFIs in toString() and fall back to NS+ in toRfc1278String()", () => {
        const ind = X213NetworkAddress.fromString("IND+123456+d7890");
        assert.notEqual(typeof ind, "string");
        assert.equal(ind.toString(), "IND+123456+d7890");
        assert.equal(ind.toRfc1278String(), "NS+761234567890");

        const icp = X213NetworkAddress.fromString("ICP+1234+d5678");
        assert.notEqual(typeof icp, "string");
        assert.equal(icp.toString(), "ICP+1234+d5678");
        assert.equal(icp.toRfc1278String(), "NS+3412345678");

        const url = X213NetworkAddress.fromNonOsiUrl("https://example.com");
        assert.notEqual(typeof url, "string");
        assert.equal(url.toString(), "URL+0001+https://example.com");
        assert.equal(url.toRfc1278String(), url.toNSString());

        // URL containing '_' cannot use URL+ syntax and must fall back to NS+ in both modes
        const urlWithUnderscore = X213NetworkAddress.fromNonOsiUrl("https://example.com/a_b");
        assert.notEqual(typeof urlWithUnderscore, "string");
        assert.equal(urlWithUnderscore.toString(), urlWithUnderscore.toNSString());
        assert.equal(urlWithUnderscore.toRfc1278String(), urlWithUnderscore.toNSString());
    });

    it("should preserve leading zeroes when displaying fixed-length IDIs", () => {
        const cases = [
            "DCC+056+d1234",
            "DCC+000+d1234",
            "ICD+0060+d1234",
            "ICP+0001+d1234",
            "IND+001234+d5678",
        ];
        for (const input of cases) {
            const addr = X213NetworkAddress.fromString(input);
            assert.notEqual(typeof addr, "string", `Error was ${addr}`);
            assert.equal(addr.toString(), input, `Mismatch for ${input}`);
        }
    });
});
