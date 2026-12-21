const valueFormat = new Intl.NumberFormat(undefined, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
});

export function formatValue(value) {
    return valueFormat.format(Math.abs(value) < 0.05 ? 0 : value);
}

export function dialTicks(d3, min, max) {
    const span = max - min;
    const count = span < 5 ? 10 : Math.min(10, span / 5);
    const intermediate = d3.ticks(min, max, count).filter(value => value > min && value < max);
    return [min, ...intermediate, max];
}
