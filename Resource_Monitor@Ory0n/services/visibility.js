export function hasVisibleCpuFrequency(indicator) {
    return indicator._cpuFrequencyStatus && indicator._frequencyPaths.length > 0;
}

export function hasVisibleThermalCpuTemperature(indicator) {
    return indicator._thermalCpuTemperatureStatus && indicator._sensorPaths.length > 0;
}

export function getPanelGroupVisibility(indicator) {
    // Until NetworkManager reports connection state, keep enabled interfaces visible.
    const autoHide = indicator._nmClient && indicator._netAutoHideStatus;
    return {
        cpu:
            indicator._cpuStatus ||
            hasVisibleCpuFrequency(indicator) ||
            indicator._cpuLoadAverageStatus ||
            hasVisibleThermalCpuTemperature(indicator),
        ram: indicator._ram.enabled,
        pressure: indicator._pressureSources.length > 0,
        swap: indicator._swap.enabled,
        stats: indicator._diskStatsStatus && indicator._diskDevices.some(disk => disk.stats),
        space:
            indicator._diskSpaceStatus &&
            indicator._diskDevices.some(disk => disk.space && disk.mountPoint),
        eth: indicator._netEthStatus && (indicator._nmEthStatus || !autoHide),
        wlan: indicator._netWlanStatus && (indicator._nmWlanStatus || !autoHide),
        gpu: indicator._gpuDevices.length > 0,
    };
}
