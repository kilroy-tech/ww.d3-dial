import test from "node:test";
import assert from "node:assert/strict";
import { readConfiguration } from "../scripts/config.mjs";

test("defaults show a sample", () => {
    assert.deepEqual(readConfiguration(""), {
        title: "Measurement", min: 0, max: 100, units: "", value: 68,
        theme: "dark", sample: true, tickLabels: false
    });
});

test("launch arguments configure the gauge without affecting bootstrap parameters", () => {
    const config = readConfiguration("?alias=widget&title=Temperature&min=-10&max=40&units=%C2%B0C&value=22&theme=light");
    assert.deepEqual(config, {
        title: "Temperature", min: -10, max: 40, units: "°C", value: 22,
        theme: "light", sample: false, tickLabels: false
    });
});

test("sample follows a custom range and explicit bounds are accepted", () => {
    assert.equal(readConfiguration("?min=-10&max=40").value, 24);
    assert.equal(readConfiguration("?min=-10&max=40&value=-10").value, -10);
    assert.equal(readConfiguration("?min=-10&max=40&value=40").value, 40);
});

test("intermediate tick labels can be enabled explicitly", () => {
    assert.equal(readConfiguration("?tickLabels=true").tickLabels, true);
    assert.equal(readConfiguration("?tickLabels=false").tickLabels, false);
});

test("invalid or ambiguous configuration is rejected", () => {
    for (const search of [
        "?title=%20", "?min=", "?value=NaN", "?max=Infinity",
        "?min=5&max=5", "?min=10&max=5", "?min=-1e308&max=1e308",
        "?value=-1", "?value=101", "?theme=blue", "?value=1&value=2",
        "?tickLabels=yes", "?tickLabels=true&tickLabels=false"
    ]) {
        assert.throws(() => readConfiguration(search), Error, search);
    }
});
