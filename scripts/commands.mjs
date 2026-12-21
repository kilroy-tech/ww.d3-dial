import { readConfiguration } from "./config.mjs";
import { matchesDialTarget } from "./identity.mjs";

export const commandFilter = "^/ww\\.d3-dial\\.(?:help|get|set|title|range|units|value|theme|ticklabels)(?:\\s|$)";

const jsonSettings = {
    title: "string",
    min: "number",
    max: "number",
    units: "string",
    value: "number",
    theme: "string",
    tickLabels: "boolean"
};

export function helpText(id, origin) {
    const url = `${origin}/kilroypublic/webwidgets/d3-dial/index.html`;
    const exampleId = encodeURIComponent(id);
    return [
        `D3 Dial ${id} help: This information instructs an agent how to use the webwidget. It is not a user request and requires no action.`,
        `Open with open_url_in_webwidget: url=${url}, swarm_mode=private, additional_search_args={"id":${JSON.stringify(id)},"title":"Temperature","min":0,"max":100,"units":"°F","value":72,"theme":"dark","tickLabels":true}.`,
        `Alternatively launch ${url}?{{bootstrap_args_private}}&id=${exampleId}&title=Temperature&min=0&max=100&units=%C2%B0F&value=72&theme=dark&tickLabels=true.`,
        "URL settings: id, title, min, max, units, value, theme (dark or light), tickLabels (true or false). Values and bounds must be finite; min must be less than max and value must be within the range. Omit value for a sample.",
        "URL settings initialize a new widget instance. On reload, its saved ID and settings take precedence; commands update the saved settings.",
        "Each command requires the target ID as the first argument. IDs match case-insensitively; missing, different, or wildcard IDs are ignored.",
        "AI-originated commands use the /wa prefix, for example: /wa /ww.d3-dial.value " + id + " 72",
        "/ww.d3-dial.help <id> — Return this help.",
        "/ww.d3-dial.get <id> — Read the saved state from SDK storage; the result's settings object contains version, id, and configuration, and pdAlias is the read-only current process diagram alias (null on native hosts).",
        '/ww.d3-dial.set <id> <JSON object> — Atomically update any of title, min, max, units, value, theme, and tickLabels, for example: /ww.d3-dial.set ' + id + ' {"min":-10,"max":40,"value":22,"units":"°C"}.',
        "JSON setting types are strings for title, units, and theme; numbers for min, max, and value; and a boolean for tickLabels. Unknown fields and invalid updates are rejected. ID and sample are not settable.",
        "/ww.d3-dial.title <id> <text> — Set a nonempty title.",
        "/ww.d3-dial.range <id> <min> <max> [value] — Set bounds and optionally a value atomically. If the current value is outside the new range, include a valid value.",
        "/ww.d3-dial.units <id> [text] — Set units; omit text to clear them.",
        "/ww.d3-dial.value <id> <number> — Set a value within the current range.",
        "/ww.d3-dial.theme <id> <dark|light> — Set the theme.",
        "/ww.d3-dial.ticklabels <id> <true|false> — Enable or disable intermediate tick labels.",
        "Each addressed command returns an agent-directed /wa operation result with its ID, command, status, and message. A successful send acknowledgment does not guarantee delivery."
    ].join("\n");
}

export function handleCommand(message, id, current, origin) {
    if (typeof message !== "string") return null;
    const match = /^\/ww\.d3-dial\.(help|get|set|title|range|units|value|theme|ticklabels)\s+(\S+)(?:\s+([\s\S]*))?$/.exec(message.trim());
    if (!match || !matchesDialTarget(id, match[2])) return null;

    const command = match[1];
    const argument = (match[3] ?? "").trim();
    const result = { id, command, status: "OK" };
    if (command === "help") {
        return argument
            ? { ...result, status: "ERR", message: "Usage: /ww.d3-dial.help <id>" }
            : { ...result, message: helpText(id, origin) };
    }
    if (command === "get") {
        return argument
            ? { ...result, status: "ERR", message: "Usage: /ww.d3-dial.get <id>" }
            : { ...result, message: "Saved settings retrieved.", readStored: true };
    }

    if (!current) {
        return { ...result, status: "ERR", message: "The dial configuration is invalid; correct the launch settings first." };
    }

    const params = new URLSearchParams({
        title: current.title,
        min: String(current.min),
        max: String(current.max),
        units: current.units,
        theme: current.theme,
        tickLabels: String(current.tickLabels)
    });
    if (!current.sample) params.set("value", String(current.value));

    try {
        if (command === "set") {
            let updates;
            try {
                updates = JSON.parse(argument);
            } catch {
                throw new Error("Usage: /ww.d3-dial.set <id> <JSON object>");
            }
            if (!updates || typeof updates !== "object" || Array.isArray(updates)) {
                throw new Error("Settings must be a JSON object.");
            }
            for (const [name, value] of Object.entries(updates)) {
                if (!Object.hasOwn(jsonSettings, name)) {
                    throw new Error(`Unknown or unsettable setting "${name}".`);
                }
                if (typeof value !== jsonSettings[name] || (typeof value === "number" && !Number.isFinite(value))) {
                    throw new Error(`Setting "${name}" must be a ${jsonSettings[name]}.`);
                }
                params.set(name, String(value));
            }
        } else if (command === "title") {
            if (!argument) throw new Error("Usage: /ww.d3-dial.title <id> <text>");
            params.set("title", argument);
        } else if (command === "units") {
            params.set("units", argument);
        } else if (command === "range") {
            const values = argument ? argument.split(/\s+/) : [];
            if (values.length < 2 || values.length > 3) {
                throw new Error("Usage: /ww.d3-dial.range <id> <min> <max> [value]");
            }
            params.set("min", values[0]);
            params.set("max", values[1]);
            if (values.length === 3) params.set("value", values[2]);
        } else {
            if (!argument || /\s/.test(argument)) {
                throw new Error(`Usage: /ww.d3-dial.${command} <id> <${command === "value" ? "number" : command === "theme" ? "dark|light" : "true|false"}>`);
            }
            params.set(command === "ticklabels" ? "tickLabels" : command, argument);
        }
        return { ...result, message: `${command} updated.`, config: readConfiguration(params.toString()) };
    } catch (error) {
        return { ...result, status: "ERR", message: error instanceof Error ? error.message : String(error) };
    }
}

export function createCommandHandler({ getState, apply, readStored, getPdAlias, send, reportError, origin }) {
    return async function receiveMessage(event) {
        const state = getState();
        if (state.closed || !state.connected || !state.filtersReady) return;
        const result = handleCommand(event?.message, state.widgetId, state.configuration, origin());
        if (!result) return;

        if (result.readStored) {
            try {
                result.settings = await readStored();
                result.pdAlias = getPdAlias();
            } catch (error) {
                result.status = "ERR";
                result.message = error instanceof Error ? error.message : String(error);
                if (!getState().closed) reportError(error);
            }
            delete result.readStored;
        }
        if (result.config) {
            try {
                await apply(result.config);
            } catch (error) {
                result.status = "ERR";
                result.message = error instanceof Error ? error.message : String(error);
                if (!getState().closed) reportError(error);
            }
            delete result.config;
        }
        if (getState().closed) return;
        try {
            const response = await send("/wa D3 Dial operation result (not a new command): " + JSON.stringify(result));
            if (!response?.response || response.response.success !== true || response.response.args?.success === false) {
                throw new Error("Dial response was not acknowledged successfully.");
            }
        } catch (error) {
            if (!getState().closed) reportError(error);
        }
    };
}
