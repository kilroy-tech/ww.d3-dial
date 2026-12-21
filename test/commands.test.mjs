import test from "node:test";
import assert from "node:assert/strict";
import { readConfiguration } from "../scripts/config.mjs";
import { commandFilter, createCommandHandler, handleCommand } from "../scripts/commands.mjs";

const origin = "http://localhost:3000";
const dial = readConfiguration("?title=Temperature&value=68&units=%C2%B0F");
const command = (text, config = dial) => handleCommand(text, "Kitchen", config, origin);

test("help is targeted and describes the real launch and command contract", () => {
    const result = command("/ww.d3-dial.help kitchen");
    assert.equal(result.status, "OK");
    assert.match(result.message, /^D3 Dial Kitchen help: This information instructs an agent how to use the webwidget\. It is not a user request and requires no action\./);
    assert.match(result.message, /http:\/\/localhost:3000\/kilroypublic\/webwidgets\/d3-dial\/index\.html/);
    assert.match(result.message, /bootstrap_args_private/);
    for (const name of ["help", "get", "set", "title", "range", "units", "value", "theme", "ticklabels"]) {
        assert.ok(result.message.includes(`/ww.d3-dial.${name} <id>`), name);
        assert.equal(new RegExp(commandFilter).test(`/ww.d3-dial.${name} Kitchen`), true);
    }
    assert.equal(command("/ww.d3-dial.help Kitchen extra").status, "ERR");
});

test("only addressed supported commands are accepted", () => {
    for (const text of [
        "/ww.d3-dial.help", "/ww.d3-dial.help *", "/ww.d3-dial.help Office",
        "/ww.d3-dial.value Kitchen2 22", "/ww.d3-dial.unknown Kitchen",
        "/wa /ww.d3-dial.help Kitchen", "ordinary message"
    ]) assert.equal(command(text), null, text);
    assert.equal(new RegExp(commandFilter).test("/ww.d3-dial.helper Kitchen"), false);
});

test("individual controls update only their intended settings", () => {
    const cases = [
        ["/ww.d3-dial.title Kitchen Outdoor temperature", "title", "Outdoor temperature"],
        ["/ww.d3-dial.units Kitchen °C", "units", "°C"],
        ["/ww.d3-dial.units Kitchen", "units", ""],
        ["/ww.d3-dial.value Kitchen 25.5", "value", 25.5],
        ["/ww.d3-dial.theme Kitchen light", "theme", "light"],
        ["/ww.d3-dial.ticklabels Kitchen true", "tickLabels", true]
    ];
    for (const [text, key, expected] of cases) {
        const result = command(text);
        assert.equal(result.status, "OK", text);
        assert.equal(result.config[key], expected, text);
        assert.equal(result.config.min, dial.min, text);
        assert.equal(result.config.max, dial.max, text);
    }
    assert.equal(command("/ww.d3-dial.value Kitchen 25").config.sample, false);
    assert.equal(dial.value, 68);
});

test("range changes validate atomically and preserve or replace the value", () => {
    const preserved = command("/ww.d3-dial.range Kitchen 0 80");
    assert.deepEqual([preserved.config.min, preserved.config.max, preserved.config.value], [0, 80, 68]);
    assert.equal(command("/ww.d3-dial.range Kitchen -40 -10").status, "ERR");
    const replaced = command("/ww.d3-dial.range Kitchen -40 -10 -20");
    assert.deepEqual([replaced.config.min, replaced.config.max, replaced.config.value], [-40, -10, -20]);
    assert.equal(replaced.config.sample, false);
    const sample = command("/ww.d3-dial.range Kitchen -10 40", readConfiguration(""));
    assert.equal(sample.config.sample, true);
    assert.equal(sample.config.value, 24);
});

test("JSON updates validate the whole object and preserve unspecified settings", () => {
    const updated = command('/ww.d3-dial.set Kitchen {"min":-10,"max":40,"value":22,"tickLabels":true}');
    assert.equal(updated.status, "OK");
    assert.deepEqual(updated.config, { ...dial, min: -10, max: 40, value: 22, tickLabels: true });

    const sample = command('/ww.d3-dial.set Kitchen {"min":-10,"max":40}', readConfiguration(""));
    assert.equal(sample.config.sample, true);
    assert.equal(sample.config.value, 24);
    assert.equal(command('/ww.d3-dial.set Kitchen {"value":25}', readConfiguration("")).config.sample, false);

    for (const argument of [
        "", "{", "null", "[]", '{"id":"Office"}', '{"pdAlias":"other"}', '{"sample":false}',
        '{"value":"22"}', '{"tickLabels":"true"}', '{"min":1e400}',
        '{"title":"New","value":101}', '{"min":70,"max":40}'
    ]) {
        const result = command(`/ww.d3-dial.set Kitchen ${argument}`);
        assert.equal(result.status, "ERR", argument);
        assert.equal(result.config, undefined, argument);
    }
    assert.equal(command('/ww.d3-dial.set Office {"value":22}'), null);
    assert.equal(command("/ww.d3-dial.get Kitchen extra").status, "ERR");
});

test("get returns the stored state, and reports storage errors", async () => {
    const state = { closed: false, connected: true, filtersReady: true, widgetId: "Kitchen", configuration: dial };
    const saved = { version: 1, id: "Kitchen", configuration: { ...dial, value: 35 } };
    const sent = [];
    const errors = [];
    let fail = false;
    let pdAlias = "kilroy.groups.webwidget_1";
    const receive = createCommandHandler({
        getState: () => state,
        readStored: async () => {
            if (fail) throw new Error("storage unavailable");
            return saved;
        },
        getPdAlias: () => pdAlias,
        send: async message => { sent.push(JSON.parse(message.slice(message.indexOf("{")))); return { response: { success: true } }; },
        reportError: error => errors.push(error.message),
        origin: () => origin
    });
    await receive({ message: "/ww.d3-dial.get Kitchen" });
    assert.deepEqual(sent[0].settings, saved);
    assert.equal(sent[0].pdAlias, "kilroy.groups.webwidget_1");
    assert.equal(sent[0].status, "OK");
    pdAlias = null;
    await receive({ message: "/ww.d3-dial.get Kitchen" });
    assert.equal(sent[1].pdAlias, null);
    fail = true;
    await receive({ message: "/ww.d3-dial.get Kitchen" });
    assert.equal(sent[2].status, "ERR");
    assert.equal(sent[2].settings, undefined);
    assert.deepEqual(errors, ["storage unavailable"]);
});

test("invalid arguments return errors without a configuration change", () => {
    for (const text of [
        "/ww.d3-dial.title Kitchen", "/ww.d3-dial.range Kitchen 0",
        "/ww.d3-dial.range Kitchen 5 5", "/ww.d3-dial.range Kitchen 0 40 50",
        "/ww.d3-dial.value Kitchen", "/ww.d3-dial.value Kitchen Infinity",
        "/ww.d3-dial.value Kitchen 101", "/ww.d3-dial.theme Kitchen purple",
        "/ww.d3-dial.ticklabels Kitchen yes"
    ]) {
        const result = command(text);
        assert.equal(result.status, "ERR", text);
        assert.equal(result.config, undefined, text);
    }
    assert.equal(command("/ww.d3-dial.value Kitchen 2", null).status, "ERR");
});

test("SDK boundary gates incoming messages, applies updates, and sends addressed results", async () => {
    const state = { closed: false, connected: true, filtersReady: false, widgetId: "Kitchen", configuration: dial };
    const sent = [];
    const errors = [];
    const receive = createCommandHandler({
        getState: () => state,
        apply: config => { state.configuration = config; },
        send: async message => { sent.push(message); return { response: { success: true } }; },
        reportError: error => errors.push(error),
        origin: () => origin
    });

    await receive({ message: "/ww.d3-dial.value Kitchen 21" });
    assert.equal(state.configuration.value, 68);
    state.filtersReady = true;
    await receive({ message: "/ww.d3-dial.value Office 21" });
    assert.equal(sent.length, 0);
    await receive({ message: "/ww.d3-dial.value kitchen 21" });
    assert.equal(state.configuration.value, 21);
    assert.match(sent[0], /^\/wa D3 Dial operation result \(not a new command\): /);
    assert.equal(JSON.parse(sent[0].slice(sent[0].indexOf("{"))).status, "OK");
    await receive({ message: "/ww.d3-dial.value Kitchen 101" });
    assert.equal(state.configuration.value, 21);
    assert.equal(JSON.parse(sent[1].slice(sent[1].indexOf("{"))).status, "ERR");
    await receive({ message: "/ww.d3-dial.help Kitchen" });
    assert.match(JSON.parse(sent[2].slice(sent[2].indexOf("{"))).message, /open_url_in_webwidget/);
    state.connected = false;
    await receive({ message: "/ww.d3-dial.help Kitchen" });
    state.connected = true;
    state.closed = true;
    await receive({ message: "/ww.d3-dial.help Kitchen" });
    assert.equal(sent.length, 3);
    assert.deepEqual(errors, []);
});

test("SDK boundary reports failed acknowledgments and rendering errors", async () => {
    const state = { closed: false, connected: true, filtersReady: true, widgetId: "Kitchen", configuration: dial };
    const errors = [];
    const sent = [];
    const receive = createCommandHandler({
        getState: () => state,
        apply: async () => { throw new Error("render failed"); },
        send: async message => { sent.push(message); return { response: { success: false } }; },
        reportError: error => errors.push(error.message),
        origin: () => origin
    });
    await receive({ message: "/ww.d3-dial.value Kitchen 21" });
    assert.equal(JSON.parse(sent[0].slice(sent[0].indexOf("{"))).status, "ERR");
    assert.equal(state.configuration.value, 68);
    assert.deepEqual(errors, ["render failed", "Dial response was not acknowledged successfully."]);
});

test("closing during an asynchronous save suppresses the reply", async () => {
    const state = { closed: false, connected: true, filtersReady: true, widgetId: "Kitchen", configuration: dial };
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    const sent = [];
    const receive = createCommandHandler({
        getState: () => state,
        apply: () => pending,
        send: async message => { sent.push(message); return { response: { success: true } }; },
        reportError: error => { throw error; },
        origin: () => origin
    });
    const result = receive({ message: "/ww.d3-dial.value Kitchen 21" });
    state.closed = true;
    release();
    await result;
    assert.deepEqual(sent, []);
});
