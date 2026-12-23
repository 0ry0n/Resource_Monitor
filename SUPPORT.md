# Support and troubleshooting

Check [GNOME Shell compatibility](README.md#compatibility) and install any available extension updates. Open **Resource Monitor** in the Extensions app to access preferences even when the indicator is hidden.

## The indicator is missing

1. Check that Resource Monitor is enabled in the Extensions app.
2. Enable **Show in Panel** for a reading such as CPU usage. Check **General → Panel Position** to see where the indicator should appear.
3. For multiple panels, enable Dash to Panel and select **General → Display Mode → All Panels**. If the panel behaves unexpectedly, try **Primary Panel Only**.
4. If the indicator is still missing, check the [GNOME Shell logs](SUPPORT.md#logs) for errors.

## A reading is missing

| Reading | What to check in preferences |
| --- | --- |
| Disk activity or space | Under **Disk**, enable **Show in Panel** for the reading and select **Activity** or **Space** for the device. Try **Show All Devices** if it is missing. Space requires a mount point and shows `--` when it becomes unavailable. |
| CPU or GPU temperature | Under **Temperature**, enable the reading and select a sensor in **CPU Sensors** or **GPU Sensors**. |
| GPU usage or memory | Check **GPU → Devices** and **GPU → Diagnostics**. NVIDIA requires `nvidia-smi`. AMD and Intel readings depend on the files the driver exposes in sysfs. |
| Pressure | Enable **Show in Panel** and at least one source under **Pressure**. The kernel must provide the selected files under `/proc/pressure/`. The indicator shows `--` if no selected source is readable. |
| Network traffic | Under **Network**, check the Ethernet and Wi-Fi switches. **Auto-Hide Inactive** hides interfaces without an active NetworkManager connection. |

## Values look different from another monitor

Check the refresh interval and the units used by both monitors. **General → Data Unit Base** switches between decimal (SI) and binary (IEC) units. Check whether **RAM**, **Swap** and **Disk** show how much is used or how much is left. For disk activity, check whether you are looking at one device or a combined value.

## Pressure readings

Pressure shows how often at least one task is waiting for memory (**M**), CPU (**C**) or disk I/O (**D**). In **Pressure → Sources**, edit each prefix or clear it to hide the label. Choose **Since Last Refresh** or **10-Second Average** to set the measurement period.

The panel shows the source that exceeds the most color thresholds. The higher percentage breaks a tie. If only the icon appears, turn off **Hide Value Below Threshold** to keep the value visible. When icons are hidden, the value is always shown.

## Memory alerts

Under **RAM** or **Swap**, turn on **Show in Panel** and **Enable Alert** to set the threshold. An alert is triggered when the percentage of available RAM or free swap falls below that threshold. Color thresholds control the appearance of the reading separately.

## Click actions

- **Right-click** — If preferences do not open, check **General → Open Preferences on Right-Click**.
- **Left-click** — Check **General → Left-Click Action**. Choose an installed monitor or **Custom Command** to specify what to run.
- **Automatic selection** — The **Automatic** option shows the detected app. Resource Monitor looks for GNOME System Monitor, Resources and GNOME Usage in that order. If a selected monitor is unavailable, the extension falls back to automatic selection. If none is installed, it opens preferences.

## Logs

To inspect the extension in Looking Glass, press `Alt+F2`, enter `lg` and open **Extensions**.

To find the installed version and read GNOME Shell logs for the current boot, run these commands in a terminal.

```sh
gnome-extensions info Resource_Monitor@Ory0n
gnome-shell --version
journalctl -b _COMM=gnome-shell
```

Reproduce the problem and copy only the lines around the time it occurred. Remove personal information from logs and screenshots before sharing them.

## Reporting a problem

Search [existing issues](https://github.com/0ry0n/Resource_Monitor/issues) first. If you find the same problem, add any new details there. Otherwise, open a [bug report](https://github.com/0ry0n/Resource_Monitor/issues/new?template=bug_report.md).

- Include the Resource Monitor and GNOME Shell versions, distribution and version, and session type (Wayland or X11).
- Tell us whether you installed from GNOME Extensions, a GitHub release or a local build.
- List the steps to reproduce the problem, what you expected and what happened. Mention relevant preferences and any other extensions that affect the result.
- Attach relevant [log entries](SUPPORT.md#logs) or screenshots. For hardware-specific issues, include the device model and driver.

[Report security vulnerabilities privately](SECURITY.md).
