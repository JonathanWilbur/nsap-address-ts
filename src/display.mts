import {
    AFI_STR_DCC, AFI_STR_ICD, AFI_STR_ICP, AFI_STR_IND, AFI_STR_ISDN, AFI_STR_LOCAL, AFI_STR_PSTN,
    AFI_STR_TELEX, AFI_STR_URL, AFI_STR_X121, ITOT_OVER_IPV4_DEFAULT_PORT,
    ITU_X519_DSP_PREFIX_IDM_OVER_IPV4, ITU_X519_DSP_PREFIX_LDAP, RFC_1277_PREFIX,
    RFC_1277_WELL_KNOWN_NETWORK_DARPA_NSF_INTERNET, RFC_1277_WELL_KNOWN_NETWORK_IXI, is_group_afi,
    AFI_IANA_ICP_BIN, AFI_URL, IANA_ICP_IDI_IPV4, IANA_ICP_IDI_IPV6,
    DEFAULT_ITOT_TRANSPORT_SET,
    type X213NetworkAddressInfo,
} from "./data.mjs";
import { local_iso_iec_646_byte_to_char } from "./isoiec646.mjs";
import type {
    X213NetworkAddress,
    X213NetworkAddressType,
} from "./types.mjs";
import { decode_utf8, uint8ArrayCompare } from "./utils.mjs";

const naddr_network_type_to_str_map = new Map<X213NetworkAddressType, string>([
    ["x121", AFI_STR_X121],
    ["iso_dcc", AFI_STR_DCC],
    ["f69", AFI_STR_TELEX],
    ["e163", AFI_STR_PSTN],
    ["e164", AFI_STR_ISDN],
    ["iso_6523_icd", AFI_STR_ICD],
    ["iana_icp", AFI_STR_ICP],
    ["itu_t_ind", AFI_STR_IND],
    ["local", AFI_STR_LOCAL],
    ["url", AFI_STR_URL],
]);

/** Convert the network type to a string */
export function naddr_network_type_to_str(nt: X213NetworkAddressType): string | undefined {
    return naddr_network_type_to_str_map.get(nt);
}

/** Validate the IDI and decimal DSP before converting their BCD to text. */
function has_valid_bcd(octets: Uint8Array, info: X213NetworkAddressInfo): boolean {
    const idi_end = 2 + info.max_idi_len_digits; // Nybble index after AFI and IDI.
    if (octets.length < Math.ceil(idi_end / 2)) {
        return false;
    }
    const nybble_at = (index: number): number => {
        const byte = octets[Math.floor(index / 2)]!;
        return (index % 2 === 0) ? byte >> 4 : byte & 0x0F;
    };
    for (let i = 2; i < idi_end; i++) {
        if (nybble_at(i) > 9) {
            return false;
        }
    }
    if (info.dsp_syntax === "decimal") {
        for (let i = idi_end; i < octets.length * 2; i++) {
            const nybble = nybble_at(i);
            if (nybble > 9 && !(nybble === 0x0F && i === octets.length * 2 - 1)) {
                return false;
            }
        }
    } else if (info.dsp_syntax === "binary" && idi_end % 2 !== 0) {
        // A binary DSP starts on an octet boundary after odd-length IDIs.
        if (nybble_at(idi_end) !== 0x0F) {
            return false;
        }
    }
    return true;
}

/**
 * @summary Convert an NSAP address to a string
 * @description
 * 
 * This function converts an NSAP address to a string.
 * 
 * @param naddr The NSAP address to convert.
 * @param only_standard Whether to only use syntaxes defined in IETF RFC 1278.
 * @returns A string representation of the NSAP address.
 */
export function fmt_naddr(
    naddr: X213NetworkAddress,
    only_standard: boolean = false,
): string {
    if (!only_standard && (naddr.bytes[0] === AFI_URL) && naddr.bytes.length > 3) {
        const url = decode_utf8(naddr.bytes.subarray(3));
        if (
            url
            && !url.includes('_')
            && typeof naddr.bytes[1] === "number"
            && typeof naddr.bytes[2] === "number"
        ) {
            const idihex1 = naddr.bytes[1].toString(16).toUpperCase().padStart(2, '0');
            const idihex2 = naddr.bytes[2].toString(16).toUpperCase().padStart(2, '0');
            return `URL+${idihex1}${idihex2}+${url}`;
        }
    }
    const octets = naddr.bytes;
    if (!only_standard && octets[0] == AFI_IANA_ICP_BIN && octets.length == 20) {
        const icp = octets.subarray(1, 3);
        if ((icp[0] === IANA_ICP_IDI_IPV6[0]) && (icp[1] === IANA_ICP_IDI_IPV6[1])) {
            // IP6+ has no way to represent the selector in the final octet.
            if (octets[19] !== 0) {
                return naddr.toNSString();
            }
            const h = Array.from(octets)
                .slice(3, 19)
                .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
                ;
            // Only split in two for line length reasons.
            const s1 = `${h[0]}${h[1]}:${h[2]}${h[3]}:${h[4]}${h[5]}:${h[6]}${h[7]}`;
            const s2 = `${h[8]}${h[9]}:${h[10]}${h[11]}:${h[12]}${h[13]}:${h[14]}${h[15]}`;
            return `IP6+${s1}:${s2}`;
        }
        if ((icp[0] === IANA_ICP_IDI_IPV4[0]) && (icp[1] === IANA_ICP_IDI_IPV4[1])) {
            // RFC 4548 leaves the 13 octets after IPv4 application-specific.
            if (octets.subarray(7).some((byte) => byte !== 0)) {
                return naddr.toNSString();
            }
            return `IP4+${octets[3]}.${octets[4]}.${octets[5]}.${octets[6]}`;
        }
    }
    const is_rfc1278_ip: boolean = uint8ArrayCompare(
            octets.slice(0, RFC_1277_PREFIX.length),
            new Uint8Array(RFC_1277_PREFIX)
        )
        && [
            RFC_1277_WELL_KNOWN_NETWORK_DARPA_NSF_INTERNET,
            RFC_1277_WELL_KNOWN_NETWORK_IXI,
            ITU_X519_DSP_PREFIX_IDM_OVER_IPV4,
            ITU_X519_DSP_PREFIX_LDAP,
        ].includes(octets[5]!);
    if (is_rfc1278_ip) {
        const socket = naddr.getRfc1277Socket();
        if (!socket) {
            return naddr.toNSString();
        }
        const [network, ip, port, tset] = socket;
        const net_prefix = network.toString(16).padStart(2, "0");
        let out = `TELEX+00728722+RFC-1006+${net_prefix}+${ip.join(".")}`;
        if (port !== ITOT_OVER_IPV4_DEFAULT_PORT || tset !== DEFAULT_ITOT_TRANSPORT_SET) {
            out += `+${port}`;
            if (tset !== DEFAULT_ITOT_TRANSPORT_SET) {
                out += `+${tset}`;
            }
        }
        return out;
    }
    const info: X213NetworkAddressInfo | undefined = naddr.getNetworkTypeInfo();
    const idi_digits = naddr.idiDigits();
    if (!info || !idi_digits) {
        return naddr.toNSString();
    }
    const is_non_standard: boolean = (
        (info.network_type === "url")
        || (info.network_type === "iana_icp")
        || (info.network_type === "itu_t_ind")
    );
    
    /* We don't display group AFIs using the <afi>+<idi>+<dsp> syntax because it
    is ambiguous what the underlying AFI is for <afi>. I think the sensible
    conclusion is that <afi> always refers to the individual AFI, so we use the
    NS+<hex> syntax whenever the group AFI is used to clear any ambiguity. */
    let cant_display: boolean =
        (info.network_type === "url")
        || (is_non_standard && only_standard)
        || is_group_afi(naddr.afi());
    if (cant_display || !has_valid_bcd(octets, info)) {
        return naddr.toNSString();
    }
    let out = naddr_network_type_to_str(info.network_type) + "+";
    for (const digit of idi_digits) {
        out += digit.toString();
    }
    const idi_len = info.max_idi_len_digits;
    const idi_len_in_bytes = (idi_len >> 1) + (idi_len % 2);
    if (info.dsp_syntax === "decimal") {
        const dsp_digits = naddr.dspDigits();
        if (!dsp_digits) {
            return naddr.toNSString();
        }
        let has_dsp = false;
        for (const digit of dsp_digits) {
            if (!has_dsp) {
                out += "+d";
                has_dsp = true;
            }
            out += String.fromCharCode(digit + 0x30);
        }
        if (!has_dsp && idi_len === 0) {
            return naddr.toNSString();
        }
    } else if (info.dsp_syntax === "binary") {
        const dsp = naddr.getOctets().subarray(1 + idi_len_in_bytes);
        if (dsp.length === 0) {
            return naddr.toNSString();
        }
        out += "+x";
        for (const byte of dsp) {
            out += byte.toString(16).toUpperCase().padStart(2, "0");
        }
    } else if (info.dsp_syntax === "national") {
        return naddr.toNSString();
    } else if (info.dsp_syntax === "iso646") {
        const dsp = naddr.getOctets().subarray(1 + idi_len_in_bytes);
        if (dsp.length === 0) {
            return naddr.toNSString();
        }
        let decoded = "";
        for (const byte of dsp) {
            const cp = local_iso_iec_646_byte_to_char(byte);
            if (
                cp === null
                || !(
                    (cp >= 0x30 && cp <= 0x39) // 0-9
                    || (cp >= 0x41 && cp <= 0x5A) // A-Z
                    || (cp >= 0x61 && cp <= 0x7A) // a-z
                    || cp === 0x2B // '+'
                    || cp === 0x2D // '-'
                    || cp === 0x2E // '.'
                )
            ) {
                return naddr.toNSString();
            }
            decoded += String.fromCharCode(cp);
        }
        out += "+l" + decoded;
    }
    return out;
}
