import test from "node:test";
import assert from "node:assert/strict";
import { matchesDialTarget, resolveDialId } from "../scripts/identity.mjs";

test("explicit IDs override the Kilroy alias, otherwise the alias is used", () => {
    assert.equal(resolveDialId("?id=Kitchen", "webwidget_1"), "Kitchen");
    assert.equal(resolveDialId("", "webwidget_2"), "webwidget_2");
});

test("missing, wildcard, malformed and repeated IDs are rejected", () => {
    for (const [search, alias] of [
        ["", ""], ["?id=", "webwidget_1"], ["?id=*", "webwidget_1"],
        ["?id=two+words", "webwidget_1"], ["?id=one&id=two", "webwidget_1"]
    ]) {
        assert.throws(() => resolveDialId(search, alias), Error, search);
    }
});

test("only the complete non-wildcard target matches, ignoring case", () => {
    assert.equal(matchesDialTarget("Kitchen", "kitchen"), true);
    for (const target of [undefined, "", "*", "kit", "Kitchen2", "Kitchen extra"]) {
        assert.equal(matchesDialTarget("Kitchen", target), false);
    }
    assert.equal(matchesDialTarget("*", "*"), false);
});
