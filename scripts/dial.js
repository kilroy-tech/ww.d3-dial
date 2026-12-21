import { commandFilter, createCommandHandler } from "./commands.mjs";
import { dialTicks, formatValue } from "./scale.mjs";
import { createDialPersistence } from "./persistence.mjs";

const connectionStatus = document.getElementById("connection-status");
const sendHelp = document.getElementById("send-help");
const errorStatus = document.getElementById("error-status");
const subscriptions = [];
let sdk;
let closed = false;
let resizeObserver;
let configuration;
let widgetId;
let filtersReady = false;
let connected = false;
let displayedValue;
let persistence;

function setConnectionStatus(state, label) {
    connectionStatus.dataset.state = state;
    connectionStatus.title = label;
    connectionStatus.setAttribute("aria-label", label);
    sendHelp.disabled = state !== "connected" || !filtersReady || !widgetId || closed;
}

function showError(error) {
    errorStatus.textContent = String(error && error.message ? error.message : error).slice(0, 500);
    errorStatus.hidden = false;
    console.error("D3 Dial:", error);
}

function drawGauge(config, startValue = config.min) {
    if (!window.d3) throw new Error("Unable to load the D3 library.");

    const d3 = window.d3;
    const palette = config.theme === "light"
        ? { track: "#d0d0d0", accent: "#666", needle: "#ba2020", muted: "#555", text: "#1b1b1b" }
        : { track: "#444", accent: "#aaa", needle: "#e84949", muted: "#bbb", text: "#f0f0f0" };
    const format = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 7 });
    const minAngle = -2.2;
    const maxAngle = 2.2;
    const scale = d3.scaleLinear().domain([config.min, config.max]).range([minAngle, maxAngle]);
    const arc = d3.arc().innerRadius(130).outerRadius(146).cornerRadius(8);
    const svg = d3.select("#dial");
    const gauge = svg.append("g").attr("transform", "translate(180,150)");
    const ticks = dialTicks(d3, config.min, config.max);

    function fitText(text, maxWidth, fontSize) {
        text.attr("font-size", fontSize);
        const width = text.node().getComputedTextLength();
        if (width > maxWidth) text.attr("font-size", fontSize * maxWidth / width);
    }

    gauge.append("path")
        .attr("fill", palette.track)
        .attr("d", arc({ startAngle: minAngle, endAngle: maxAngle }));

    const progress = gauge.append("path").attr("fill", palette.accent);
    const needle = gauge.append("line")
        .attr("y1", 14)
        .attr("y2", -106)
        .attr("stroke", palette.needle)
        .attr("stroke-width", 4)
        .attr("stroke-linecap", "round");

    gauge.selectAll(".tick")
        .data(ticks)
        .join("line")
        .attr("class", "tick")
        .attr("x1", d => Math.sin(scale(d)) * 112)
        .attr("y1", d => -Math.cos(scale(d)) * 112)
        .attr("x2", d => Math.sin(scale(d)) * 120)
        .attr("y2", d => -Math.cos(scale(d)) * 120)
        .attr("stroke", palette.muted)
        .attr("stroke-width", 2);

    gauge.append("circle").attr("r", 9).attr("fill", palette.needle);
    const value = gauge.append("text")
        .attr("y", 62)
        .attr("text-anchor", "middle")
        .attr("fill", palette.text)
        .attr("font-size", 54)
        .attr("font-weight", 600);

    const limits = gauge.selectAll(".limit")
        .data([config.min, config.max])
        .join("text")
        .attr("x", d => Math.sin(scale(d)) * 166)
        .attr("y", d => -Math.cos(scale(d)) * 166 + 7)
        .attr("text-anchor", "middle")
        .attr("fill", palette.muted)
        .attr("font-size", 24)
        .text(d => format.format(d));
    limits.each(function () { fitText(d3.select(this), 80, 24); });

    const units = gauge.append("text")
        .attr("y", 110)
        .attr("text-anchor", "middle")
        .attr("fill", palette.muted)
        .attr("font-size", 24)
        .text(config.units);
    fitText(units, 240, 24);

    const intermediateLabels = gauge.selectAll(".tick-label")
        .data(config.tickLabels ? ticks.slice(1, -1) : [])
        .join("text")
        .attr("class", "tick-label")
        .attr("x", d => Math.sin(scale(d)) * 92)
        .attr("y", d => -Math.cos(scale(d)) * 92)
        .attr("text-anchor", "middle")
        .attr("dominant-baseline", "middle")
        .attr("fill", palette.muted)
        .attr("font-size", 21)
        .attr("visibility", "hidden")
        .text(d => format.format(d));

    function updateTickLabels() {
        const transform = svg.node().getScreenCTM();
        const visible = transform && Math.hypot(transform.a, transform.b) * 21 >= 9;
        const occupied = [value.node(), units.node(), ...limits.nodes()]
            .filter(node => node.textContent)
            .map(node => node.getBBox());
        const used = new Set([format.format(config.min), format.format(config.max)]);
        intermediateLabels.each(function () {
            const label = d3.select(this);
            const bounds = this.getBBox();
            const overlaps = occupied.some(box =>
                bounds.x < box.x + box.width + 3 && bounds.x + bounds.width + 3 > box.x &&
                bounds.y < box.y + box.height + 3 && bounds.y + bounds.height + 3 > box.y);
            const fits = bounds.x >= -180 && bounds.x + bounds.width <= 180 &&
                bounds.y >= -150 && bounds.y + bounds.height <= 125;
            const show = visible && fits && !used.has(this.textContent) && !overlaps;
            label.attr("visibility", show ? "visible" : "hidden");
            if (show) {
                occupied.push(bounds);
                used.add(this.textContent);
            }
        });
    }

    function render(current) {
        const angle = scale(current);
        displayedValue = current;
        progress.attr("d", arc({ startAngle: minAngle, endAngle: angle }));
        needle.attr("transform", `rotate(${angle * 180 / Math.PI})`);
        value.text(formatValue(current));
        fitText(value, 240, 54);
    }

    const start = Math.max(config.min, Math.min(config.max, startValue));
    render(start);
    if (config.tickLabels) {
        resizeObserver = new ResizeObserver(updateTickLabels);
        resizeObserver.observe(svg.node());
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        render(config.value);
        updateTickLabels();
    } else {
        gauge.transition().duration(1200).ease(d3.easeCubicOut)
            .tween("value", () => {
                const interpolate = d3.interpolateNumber(start, config.value);
                return t => render(interpolate(t));
            })
            .on("end", updateTickLabels);
    }
}

function renderConfiguration(config, previous) {
    if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = undefined;
    }
    if (window.d3) {
        window.d3.select("#dial").selectAll("*").interrupt().remove();
    }
    document.documentElement.dataset.theme = config.theme;
    document.getElementById("title").textContent = config.title;
    const units = config.units ? ` ${config.units}` : "";
    document.getElementById("dial").setAttribute("aria-label",
        `${config.sample ? "Sample: " : ""}${config.title}, ${formatValue(config.value)}${units}, range ${config.min} to ${config.max}`);
    drawGauge(config, previous ? displayedValue : undefined);
}

const receiveMessage = createCommandHandler({
    getState: () => ({ closed, connected, filtersReady, widgetId, configuration }),
    apply: async config => {
        renderConfiguration(config, configuration);
        configuration = config;
        try {
            await persistence.save({ version: 1, id: widgetId, configuration: config });
        } catch (error) {
            throw new Error(`Display updated, but saving failed: ${error instanceof Error ? error.message : String(error)}`);
        }
    },
    readStored: () => persistence.read(),
    getPdAlias: () => sdk.hostType === "kilroy" ? sdk.alias : null,
    send: message => sdk.sendMessage(message, { type: "text/plain" }),
    reportError: showError,
    origin: () => window.location.origin
});

sendHelp.addEventListener("click", () => {
    void receiveMessage({ message: `/ww.d3-dial.help ${widgetId}` }).catch(error => {
        if (!closed) showError(error);
    });
});

function closeWidget() {
    if (closed) return;
    closed = true;
    filtersReady = false;
    setConnectionStatus("disconnected", "Widget closed");
    subscriptions.forEach(unsubscribe => unsubscribe());
    if (resizeObserver) resizeObserver.disconnect();
    if (sdk) sdk.disconnect();
}

window.addEventListener("pagehide", event => {
    if (!event.persisted) closeWidget();
});

try {
    const { initWebWidget } = await import("/apps/kilroy.utils/lib/kilroy/js/webwidget_sdk.js");
    sdk = initWebWidget({});
    subscriptions.push(sdk.onConnectionState(event => {
        connected = event.connected;
        setConnectionStatus(event.connected ? "connected" : "disconnected",
            event.connected ? "Transport connected" : "Transport disconnected");
        if (event.error) showError(event.error);
    }));
    subscriptions.push(sdk.onLifecycle(({ event }) => {
        if (event === "WIDGET_CLOSING") closeWidget();
    }));
    subscriptions.push(sdk.onMessage(event => {
        void receiveMessage(event).catch(error => {
            if (!closed) showError(error);
        });
    }));
    await sdk.ready;
    if (!closed) {
        persistence = createDialPersistence(sdk);
        const state = await persistence.load(window.location.search);
        if (!closed) {
            widgetId = state.id;
            renderConfiguration(state.configuration);
            configuration = state.configuration;
        }
    }
    if (!closed) {
        document.getElementById("widget-id").textContent = `ID: ${widgetId}`;
        await sdk.setMessageFilters([commandFilter]);
        if (!closed) {
            connected = sdk.connected;
            filtersReady = true;
            setConnectionStatus(connected ? "connected" : "disconnected",
                connected ? "Transport connected" : "Transport disconnected");
        }
    }
} catch (error) {
    if (!closed) {
        setConnectionStatus("error", "Widget initialization failed");
        if (!configuration) document.getElementById("dial").setAttribute("aria-label", "Gauge unavailable");
        if (document.getElementById("widget-id").textContent === "ID: initializing...") {
            document.getElementById("widget-id").textContent = "ID unavailable";
        }
        showError(error);
    }
}
