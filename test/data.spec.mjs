import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as data from "../dist/data.mjs";

describe("NSAP address data", () => {
    it("should distinguish recognized individual AFIs from group and unknown values", () => {
        for (const [name, afi] of Object.entries(data)) {
            if (name.startsWith("AFI_") && typeof afi === "number") {
                assert.equal(data.is_individual_afi(afi), true, name);
                assert.equal(data.is_group_afi(afi), false, name);
            } else if (name.startsWith("GROUP_AFI_")) {
                assert.equal(data.is_individual_afi(afi), false, name);
                assert.equal(data.is_group_afi(afi), true, name);
                assert.equal(data.is_individual_afi(data.group_afi_to_individual_afi(afi)), true, name);
            }
        }
        // 0xFF is the recognized X.519 URL AFI, not an invalid byte.
        assert.equal(data.is_individual_afi(data.AFI_URL), true);
        for (const afi of [0x00, 0x11, 0x33, 0x3A, -1, 256, 999, 1.5, NaN, Infinity]) {
            assert.equal(data.is_individual_afi(afi), false, String(afi));
            assert.equal(data.is_group_afi(afi), false, String(afi));
        }
        // X.213 also maps reserved group values even without a known schema.
        assert.equal(data.is_group_afi(0xA1), true);
        assert.equal(data.group_afi_to_individual_afi(0xA1), 0x11);
    });
});
