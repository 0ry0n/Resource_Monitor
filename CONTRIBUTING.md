# Contributing to Resource Monitor

You can help by [reporting a problem](SUPPORT.md#reporting-a-problem), [suggesting a feature](https://github.com/0ry0n/Resource_Monitor/issues/new?template=feature_request.md), improving the documentation, translating the interface or contributing code. Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## Development setup

Run commands from the repository root on Linux. Choose the tools you need for your change.

| Task | Tools |
| --- | --- |
| Build a ZIP | GNU Make, GNU coreutils, zip and GNU gettext |
| Run tests | GJS, GLib command-line tools and GNU gettext |
| Validate the package | Build tools and Python 3.12 or later with virtual environment support |
| Install locally | Build tools and `gnome-extensions` in a GNOME Shell session |
| Format code | Node.js and npm |

For package validation, install the tools listed in [requirements-dev.txt](requirements-dev.txt) in a virtual environment. The GitHub workflows use the same dependencies.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements-dev.txt
make test validate
```

In a new terminal, activate the environment again or run `make validate SHEXLI=.venv/bin/shexli` to select the validator explicitly. If local results differ from the workflow, use `command -v shexli` to check which executable is on your path.

## Commands

| Command | Result |
| --- | --- |
| `make` or `make package` | Build `build/Resource_Monitor@Ory0n.zip` |
| `make install` | Build and install the ZIP with `gnome-extensions install --force` for the current user |
| `make test` | Run GJS tests and check the settings schema and translations |
| `make validate` | Build and check the ZIP, saving the report to `build/shexli.json` |
| `make format` | Format JavaScript, CSS and JSON with Prettier via npx |
| `make pot` | Regenerate the translation template |
| `make po-update` | Update the template and all translation catalogs |
| `make clean` | Remove build output and locally compiled schemas |

Validation fails if Shexli reports any findings. The ZIP contains the runtime and preferences code, stylesheets, metadata, schema XML, compiled translations, icons and licenses. Keep development tools, tests, translation sources and compiled schemas outside the package.

## Working on the extension

Follow the [GJS style guide](https://gjs.guide/guides/gjs/style-guide.html). Use braces for control flow and avoid nested ternaries. VS Code formats on save with the recommended Prettier extension.

- Keep Shell widgets in `panel/` and GTK widgets in `prefs/`. Shared modules must work in both processes.
- Create runtime objects, connect signals and schedule callbacks in `enable()`. Cancel pending work, disconnect signals and release resources in `disable()`.
- Use GNOME platform APIs and read system data asynchronously so the panel stays responsive.

### Testing in GNOME Shell

1. Run `make install`. This replaces the current user's installed copy.
2. Log out and back in, then enable Resource Monitor in the Extensions app.
3. Check the affected readings and change the relevant preferences. Reopen preferences to confirm the values were saved.
4. Disable and re-enable the extension. Check for duplicate indicators, missing readings and [GNOME Shell errors](SUPPORT.md#logs).

## Text and translations

Use concise US English for documentation and source strings. Follow the [GNOME writing style](https://developer.gnome.org/hig/guidelines/writing-style.html). Use consistent terms such as “preferences”, “Wi-Fi”, “disk activity” and “temperature”. Write “GTK 4” and “libadwaita” in documentation.

Keep **Resource Monitor** unchanged in every language. Use a placeholder for the name inside a translated message. Mark other interface text for gettext.

- After changing source strings, run `make po-update` and update the affected translations in `po/`.
- Preserve placeholders such as `%s` and `%d%%`. Check fuzzy translations before clearing their flags.
- To add a language, run `make pot`, create `po/<locale>.po` from the template and add the locale to [po/LINGUAS](po/LINGUAS).
- Run `make test` to check the catalogs. Only compiled translations go into the ZIP.

## Pull requests

Open a focused pull request against `develop`. Use the [pull request template](PULL_REQUEST_TEMPLATE.md) to describe the problem, the resulting behavior and how you tested it. Include the GNOME Shell versions checked, known limitations and screenshots for visible changes. Update the documentation, translations and changelog where applicable.

## Release notes

Follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Describe the effect on users under [Unreleased](CHANGELOG.md#unreleased). Use only the sections that apply from `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed` and `Security`.

When preparing a release, move those entries into a dated section using the format `## [version] - YYYY-MM-DD`, where `version` is the integer release tag. Keep the newest release first and update the comparison links at the end of the file.

The [Release workflow](.github/workflows/release.yml) builds and validates the ZIP. A manual run on a branch makes the ZIP available as an artifact. Pushing an integer tag publishes the validated ZIP with the matching dated changelog entry. If `version-name` is set in [metadata.json](Resource_Monitor@Ory0n/metadata.json), it must match the tag.
