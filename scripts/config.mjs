const settings = ["title", "min", "max", "units", "value", "theme", "tickLabels"];

export function readConfiguration(search) {
    const params = new URLSearchParams(search);
    for (const name of settings) {
        if (params.getAll(name).length > 1) {
            throw new Error(`Setting "${name}" must be supplied only once.`);
        }
    }

    const title = params.has("title") ? params.get("title").trim() : "Measurement";
    if (!title) throw new Error("Title must not be empty.");

    function number(name, fallback) {
        if (!params.has(name)) return fallback;
        const text = params.get(name).trim();
        const value = Number(text);
        if (!text || !Number.isFinite(value)) {
            throw new Error(`Setting "${name}" must be a finite number.`);
        }
        return value;
    }

    const min = number("min", 0);
    const max = number("max", 100);
    if (min >= max || !Number.isFinite(max - min)) {
        throw new Error("The minimum must be less than the maximum, with a finite range.");
    }
    const sample = !params.has("value");
    const value = number("value", min + (max - min) * 0.68);
    if (value < min || value > max) {
        throw new Error("The value must be within the configured range.");
    }
    const theme = params.has("theme") ? params.get("theme") : "dark";
    if (theme !== "dark" && theme !== "light") {
        throw new Error('Theme must be "dark" or "light".');
    }
    const tickLabels = params.get("tickLabels") ?? "false";
    if (tickLabels !== "true" && tickLabels !== "false") {
        throw new Error('Setting "tickLabels" must be "true" or "false".');
    }
    return { title, min, max, units: params.get("units") ?? "", value, theme, sample, tickLabels: tickLabels === "true" };
}
