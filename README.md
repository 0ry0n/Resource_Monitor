[ego]: https://extensions.gnome.org/extension/1634/resource-monitor/
[sponsor]: https://github.com/sponsors/0ry0n
[paypal]: https://www.paypal.com/paypalme/0ry0n

# Resource Monitor [<img src="https://extensions.gnome.org/static/images/gnome-logo-extensions.png" alt="Install from GNOME Extensions" width="199" align="right">][ego]

[![License: GPL-3.0-or-later](https://img.shields.io/badge/License-GPL--3.0--or--later-blue.svg)](LICENSE)
[![Sponsor on GitHub](https://img.shields.io/badge/Sponsor-GitHub-EA4AAA?logo=githubsponsors&logoColor=white)][sponsor]
[![Donate with PayPal](https://img.shields.io/badge/Donate-PayPal-00457C?logo=paypal&logoColor=white)][paypal]

**Resource Monitor** is a GNOME Shell extension that shows live CPU, memory and GPU usage, disk activity, network traffic and system pressure in the top bar. Choose which readings to display, arrange them in any order and set how often they refresh.

![Resource Monitor in the GNOME Shell top bar](images/main.png)

## What you can monitor

| Resource | Available readings |
| --- | --- |
| CPU | Usage, frequency, system load average and temperature |
| RAM and swap | Used or available memory, with optional low-memory alerts |
| Disks | Read and write speeds, used or free space by mount point |
| Network | Upload and download speeds for Ethernet and Wi-Fi |
| GPU | Usage, video memory and temperature |
| Pressure | Percentage of time tasks wait for memory, CPU or disk I/O |

Temperature and GPU readings depend on the sensors and drivers available on your system. Pressure readings require [Linux PSI](https://docs.kernel.org/accounting/psi.html).

## Compatibility

Resource Monitor supports [GNOME Shell 45–51](Resource_Monitor@Ory0n/metadata.json). For older desktops, see the versions for [GNOME Shell 40–44](https://github.com/0ry0n/Resource_Monitor/tree/gnome-40-44) and [GNOME Shell 3.28–3.38](https://github.com/0ry0n/Resource_Monitor/tree/gnome-3.28-3.38).

## Installation

[Install Resource Monitor from GNOME Extensions][ego].

For a manual installation, download `Resource_Monitor@Ory0n.zip` from [GitHub Releases](https://github.com/0ry0n/Resource_Monitor/releases) and run this command in the download directory.

```sh
gnome-extensions install --force Resource_Monitor@Ory0n.zip
```

Log out and back in, then enable **Resource Monitor** in the Extensions app.

## Customize the indicator

By default, the panel shows CPU and RAM usage as whole percentages and updates every two seconds. Right-click the indicator or open **Resource Monitor** in the Extensions app to access preferences.

- **Readings** — Choose the metrics to show for each resource. Select drives under **Disk**, graphics cards under **GPU** and sensors under **Temperature**. Under **Pressure**, select the resources to track and customize their prefixes.
- **Layout** — In **General**, set the panel position, resource order and refresh interval. The indicator appears on the primary panel by default. With Dash to Panel, select **Display Mode → All Panels** to show it on every panel.
- **Appearance** — Choose units and decimal places for each reading. Show or hide icons and set color thresholds. Thresholds use the displayed units, so adjust them if you switch from percentages to absolute values or from used to free space.
- **Alerts** — Choose when to receive a notification as available RAM or free swap space runs low.
- **Click actions** — Left-click to open a system monitor. Use **General → Left-Click Action** to choose an app or run a custom command.

## Support development

If Resource Monitor helps you in your daily work, you can support the [maintainer](AUTHORS) with a [sponsorship on GitHub][sponsor] or a [donation through PayPal][paypal].

Thank you to everyone who sponsors the project, translates the interface, reports bugs or contributes code.

## Help and contributions

- [Troubleshooting](SUPPORT.md) covers panel settings, missing readings, alerts and diagnostic logs.
- [Report a bug](https://github.com/0ry0n/Resource_Monitor/issues/new?template=bug_report.md) or [suggest a feature](https://github.com/0ry0n/Resource_Monitor/issues/new?template=feature_request.md).
- Read the [changelog](CHANGELOG.md) for the release history.
- Follow the [security policy](SECURITY.md) to report vulnerabilities privately and the [code of conduct](CODE_OF_CONDUCT.md) when participating in the project.

### Development

Run `make test` to check the runtime, settings schema and translations. Use `make package` to build the ZIP or `make validate` to build and check it with Shexli. The [contributing guide](CONTRIBUTING.md) covers setup, testing in GNOME Shell, translations and pull requests.

## License

Resource Monitor is licensed under the [GNU General Public License, version 3 or later](LICENSE). See [AUTHORS](AUTHORS) for contact details.

The [bundled icons](Resource_Monitor@Ory0n/icons/README.md) are by GNOME contributors and use the [CC0 1.0 Universal dedication](Resource_Monitor@Ory0n/icons/COPYING-CC0.txt).
