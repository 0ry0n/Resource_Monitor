// Group interfaces by name prefix. Each pair holds received bytes followed by sent bytes.
export function parseNetworkTotals(contents) {
    const eth = [0, 0];
    const wlan = [0, 0];
    for (const line of new TextDecoder().decode(contents).split('\n')) {
        const [name, data] = line.trim().split(':');
        if (!data) {
            continue;
        }
        let totals;
        if (/^(eth[0-9]+|en[a-z0-9]*)$/.test(name)) {
            totals = eth;
        } else if (/^(wlan[0-9]+|wl[a-z0-9]*)$/.test(name)) {
            totals = wlan;
        } else {
            continue;
        }
        // In /proc/net/dev, each direction starts with a byte counter followed by seven fields.
        const fields = data.trim().split(/\s+/);
        const rx = Number(fields[0]);
        const tx = Number(fields[8]);
        if (!Number.isFinite(rx) || !Number.isFinite(tx)) {
            continue;
        }
        totals[0] += rx;
        totals[1] += tx;
    }
    return {eth, wlan};
}
