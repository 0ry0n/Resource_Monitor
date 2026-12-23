// The kernel's "some" line measures time when at least one task was waiting.
// Both the cumulative stall counter and the monotonic clock use microseconds.
export function parsePressure(contents) {
    const line = new TextDecoder()
        .decode(contents)
        .split('\n')
        .find(row => row.startsWith('some '));
    const match = line?.match(/\bavg10=(\d+(?:\.\d+)?)\s.*\btotal=(\d+)\s*$/);
    if (!match) {
        throw new Error('Invalid PSI sample');
    }
    return {avg10: Number(match[1]), total: Number(match[2])};
}

export function updatePressureState(state, sample, timeUsec) {
    const previous = state.sample;
    state.avg10 = sample.avg10;
    if (previous && sample.total >= previous.total) {
        const elapsed = timeUsec - previous.timeUsec;
        // A settings change may request an extra read just after a timer tick.
        if (elapsed < 500_000) {
            return;
        }
        state.interval = Math.min(100, (100 * (sample.total - previous.total)) / elapsed);
    } else {
        // Use the kernel average until we have two samples from the same counter.
        state.interval = null;
    }
    state.sample = {total: sample.total, timeUsec};
}

// Compare the number of thresholds crossed before comparing raw percentages.
// For equal levels and values, retain the first source in display priority order.
export function pickWorstPressure(sources, measurement) {
    let worst = null;
    for (const {label, colors, state} of sources) {
        const value = state[measurement] ?? state.avg10;
        if (!Number.isFinite(value)) {
            continue;
        }
        const level = colors.filter(rule => value > rule.threshold).length;
        if (!worst || level > worst.level || (level === worst.level && value > worst.value)) {
            worst = {label, value, level, colors};
        }
    }
    return worst;
}
