import test from "node:test";
import assert from "node:assert/strict";
import { dialTicks, formatValue } from "../scripts/scale.mjs";

const expected = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

test("digital values are consistently rounded to tenths without negative zero", () => {
    assert.equal(formatValue(12.349), expected.format(12.3));
    assert.equal(formatValue(12.36), expected.format(12.4));
    assert.equal(formatValue(-12.36), expected.format(-12.4));
    assert.equal(formatValue(72), expected.format(72));
    assert.equal(formatValue(-0.04), expected.format(0));
});

test("rounded intermediate ticks retain the exact configured endpoints", () => {
    const d3 = {
        ticks(min, max, count) {
            assert.deepEqual([min, max, count], [3, 38, 7]);
            return [5, 10, 15, 20, 25, 30, 35];
        }
    };
    assert.deepEqual(dialTicks(d3, 3, 38), [3, 5, 10, 15, 20, 25, 30, 35, 38]);
});

test("narrow scales retain fractional ticks without duplicating endpoints", () => {
    const d3 = {
        ticks(min, max, count) {
            assert.deepEqual([min, max, count], [0, 1, 10]);
            return [0, 0.2, 0.4, 0.6, 0.8, 1];
        }
    };
    assert.deepEqual(dialTicks(d3, 0, 1), [0, 0.2, 0.4, 0.6, 0.8, 1]);
});
