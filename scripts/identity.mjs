function validId(id) {
    return typeof id === "string" && id.length > 0 && id !== "*" && !/\s/.test(id);
}

export function resolveDialId(search, alias) {
    const params = new URLSearchParams(search);
    const ids = params.getAll("id");
    if (ids.length > 1) throw new Error('Setting "id" must be supplied only once.');
    const id = ids.length ? ids[0].trim() : alias;
    if (!validId(id)) throw new Error("Dial ID must be nonempty and contain no spaces; wildcard IDs are not allowed.");
    return id;
}

export function matchesDialTarget(id, target) {
    return validId(id) && validId(target) && id.toLowerCase() === target.toLowerCase();
}
