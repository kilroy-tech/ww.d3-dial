import test from "node:test";
import assert from "node:assert/strict";
import { createDialPersistence, storageKey } from "../scripts/persistence.mjs";

function fakeSdk(initial = null) {
    let stored = initial;
    const writes = [];
    return {
        alias: "webwidget_1",
        writes,
        async getKV(key) {
            assert.equal(key, storageKey);
            return stored;
        },
        async setKV(key, value) {
            assert.equal(key, storageKey);
            writes.push(structuredClone(value));
            stored = structuredClone(value);
        }
    };
}

test("first launch saves URL settings and reload restores them over new URL arguments", async () => {
    const sdk = fakeSdk();
    const first = await createDialPersistence(sdk).load("?id=Kitchen&title=Temperature&value=72&units=%C2%B0F");
    assert.equal(first.id, "Kitchen");
    assert.equal(first.configuration.value, 72);
    assert.equal(first.configuration.units, "°F");
    assert.equal(sdk.writes.length, 1);

    const restored = await createDialPersistence(sdk).load("?id=Office&value=invalid");
    assert.deepEqual(restored, first);
    assert.equal(sdk.writes.length, 1);
});

test("command changes survive reload, including the unrounded measurement", async () => {
    const sdk = fakeSdk("");
    const persistence = createDialPersistence(sdk);
    const first = await persistence.load("");
    const updated = {
        ...first,
        configuration: { ...first.configuration, value: 42.375, sample: false, theme: "light", tickLabels: true }
    };
    await persistence.save(updated);
    assert.deepEqual(await createDialPersistence(sdk).load(""), updated);
});

test("writes are serialized and confirmed before the next write", async () => {
    const sdk = fakeSdk();
    const persistence = createDialPersistence(sdk);
    const first = await persistence.load("?id=Kitchen");
    const originalSet = sdk.setKV;
    let release;
    let started;
    const waiting = new Promise(resolve => { release = resolve; });
    const firstStarted = new Promise(resolve => { started = resolve; });
    sdk.setKV = async (key, value) => {
        if (value.configuration.value === 10) {
            started();
            await waiting;
        }
        await originalSet(key, value);
    };
    const update = value => ({ ...first, configuration: { ...first.configuration, value, sample: false } });
    const one = persistence.save(update(10));
    const two = persistence.save(update(20));
    await firstStarted;
    assert.equal(sdk.writes.length, 1);
    release();
    await Promise.all([one, two]);
    assert.deepEqual(sdk.writes.map(state => state.configuration.value), [68, 10, 20]);
    assert.equal((await createDialPersistence(sdk).load("")).configuration.value, 20);
});

test("storage reads wait for preceding writes and read the SDK rather than a cached state", async () => {
    const sdk = fakeSdk();
    const persistence = createDialPersistence(sdk);
    const first = await persistence.load("?id=Kitchen");
    const originalSet = sdk.setKV;
    let release;
    let started;
    const waiting = new Promise(resolve => { release = resolve; });
    const firstStarted = new Promise(resolve => { started = resolve; });
    sdk.setKV = async (key, value) => {
        started();
        await waiting;
        await originalSet(key, value);
    };
    const updated = { ...first, configuration: { ...first.configuration, value: 10, sample: false } };
    const saving = persistence.save(updated);
    await firstStarted;
    const reading = persistence.read();
    release();
    await saving;
    assert.deepEqual(await reading, updated);

    await originalSet(storageKey, first);
    assert.deepEqual(await persistence.read(), first);
});

test("invalid saved state and save failures are reported without overwriting", async () => {
    const invalid = fakeSdk({ version: 1, id: "Kitchen", configuration: {} });
    await assert.rejects(createDialPersistence(invalid).load("?id=New"), /invalid/i);
    assert.equal(invalid.writes.length, 0);

    const sdk = fakeSdk();
    sdk.setKV = async () => { throw new Error("storage unavailable"); };
    await assert.rejects(createDialPersistence(sdk).load("?id=Kitchen"), /storage unavailable/);
});
