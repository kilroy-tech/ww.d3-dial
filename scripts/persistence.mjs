import { readConfiguration } from "./config.mjs";
import { resolveDialId } from "./identity.mjs";

export const storageKey = "d3_dial_state";

function isEmpty(value) {
    return value === null || value === undefined || value === "";
}

function validateState(state) {
    if (!state || typeof state !== "object" || Array.isArray(state) || state.version !== 1 ||
        typeof state.id !== "string" || !state.configuration || typeof state.configuration !== "object" ||
        Array.isArray(state.configuration)) {
        throw new Error("Saved dial configuration is invalid.");
    }

    const config = state.configuration;
    if (typeof config.title !== "string" || typeof config.min !== "number" ||
        typeof config.max !== "number" || typeof config.value !== "number" ||
        typeof config.units !== "string" || typeof config.theme !== "string" ||
        typeof config.sample !== "boolean" || typeof config.tickLabels !== "boolean") {
        throw new Error("Saved dial configuration has invalid fields.");
    }

    const id = resolveDialId(`?id=${encodeURIComponent(state.id)}`, "");
    if (id !== state.id) throw new Error("Saved dial ID is invalid.");
    const params = new URLSearchParams({
        title: config.title,
        min: String(config.min),
        max: String(config.max),
        units: config.units,
        theme: config.theme,
        tickLabels: String(config.tickLabels)
    });
    if (!config.sample) params.set("value", String(config.value));
    const configuration = readConfiguration(params.toString());
    if (config.sample && configuration.value !== config.value) {
        throw new Error("Saved dial sample value is invalid.");
    }
    return { version: 1, id, configuration };
}

export function createDialPersistence(sdk) {
    let tail = Promise.resolve();
    let confirmed;
    let uncertain = false;

    function save(state) {
        const snapshot = validateState(state);
        const operation = async () => {
            if (uncertain) throw new Error("A previous dial save could not be confirmed; reload before saving again.");
            const expected = JSON.stringify(snapshot);
            if (confirmed === expected) return;
            try {
                await sdk.setKV(storageKey, snapshot);
                for (let attempt = 0; attempt < 20; attempt++) {
                    const saved = await sdk.getKV(storageKey, null);
                    if (!isEmpty(saved) && JSON.stringify(validateState(saved)) === expected) {
                        confirmed = expected;
                        return;
                    }
                    if (attempt < 19) await new Promise(resolve => setTimeout(resolve, 100));
                }
                throw new Error("The dial configuration was not confirmed in storage.");
            } catch (error) {
                uncertain = true;
                throw error;
            }
        };
        tail = tail.then(operation, operation);
        return tail;
    }

    async function load(search) {
        const saved = await sdk.getKV(storageKey, null);
        if (!isEmpty(saved)) {
            const state = validateState(saved);
            confirmed = JSON.stringify(state);
            return state;
        }
        const state = {
            version: 1,
            id: resolveDialId(search, sdk.alias),
            configuration: readConfiguration(search)
        };
        await save(state);
        return state;
    }

    function read() {
        const operation = async () => {
            const saved = await sdk.getKV(storageKey, null);
            if (isEmpty(saved)) throw new Error("No saved dial configuration was found.");
            const state = validateState(saved);
            confirmed = JSON.stringify(state);
            return state;
        };
        tail = tail.then(operation, operation);
        return tail;
    }

    return { load, read, save };
}
