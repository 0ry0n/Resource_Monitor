UUID := Resource_Monitor@Ory0n
BUILD_DIR := build
STAGING_DIR := $(BUILD_DIR)/package
PACKAGE_PATH := $(BUILD_DIR)/$(UUID).zip
POT_FILE := po/$(UUID).pot
LANGS := $(shell sed 's/\#.*//' po/LINGUAS)
JS_FILES := $(wildcard $(UUID)/*.js $(UUID)/*/*.js)
SHEXLI ?= shexli

.PHONY: package install clean test validate pot po-update format

# Stage only installed files. The ZIP root must contain extension.js and metadata.json.
package:
	rm -rf "$(STAGING_DIR)"
	mkdir -p "$(STAGING_DIR)"
	cp LICENSE "$(STAGING_DIR)/"
	cd $(UUID) && cp -r --parents *.js */*.js *.css metadata.json schemas/*.gschema.xml \
		icons/hicolor icons/COPYING-CC0.txt icons/README.md "../$(STAGING_DIR)/"
	@set -e; for lang in $(LANGS); do \
		mkdir -p "$(STAGING_DIR)/locale/$$lang/LC_MESSAGES"; \
		msgfmt --check --output-file="$(STAGING_DIR)/locale/$$lang/LC_MESSAGES/$(UUID).mo" "po/$$lang.po"; \
	done
	rm -f "$(PACKAGE_PATH)"
	cd "$(STAGING_DIR)" && zip -qr "../$(UUID).zip" .

install: package
	gnome-extensions install --force "$(PACKAGE_PATH)"

clean:
	rm -rf "$(BUILD_DIR)"
	rm -f "$(UUID)/schemas/gschemas.compiled"

# Keep source filenames in the catalogs without rewriting references when lines move.
pot:
	xgettext --from-code=UTF-8 --language=JavaScript --keyword=_ --add-comments=Translators: \
		--add-location=file --package-name=Resource_Monitor \
		--msgid-bugs-address=https://github.com/0ry0n/Resource_Monitor/issues \
		--output=$(POT_FILE) $(JS_FILES)

po-update: pot
	@set -e; for lang in $(LANGS); do \
		msgmerge --update --backup=none "po/$$lang.po" "$(POT_FILE)"; \
	done

format:
	npx --yes prettier@3.7.4 --write .

# Use the checkout's schema even if a different release is installed.
test:
	mkdir -p "$(BUILD_DIR)/test-schemas"
	glib-compile-schemas --strict --targetdir="$(BUILD_DIR)/test-schemas" $(UUID)/schemas
	GSETTINGS_SCHEMA_DIR="$(BUILD_DIR)/test-schemas" gjs -m tests/runtime.js
	@set -e; for lang in $(LANGS); do msgfmt --check -o /dev/null "po/$$lang.po"; done

# Check the packaged files and keep the full report available for diagnostics.
validate: package
	$(SHEXLI) "$(abspath $(PACKAGE_PATH))" --format json > "$(BUILD_DIR)/shexli.json"
	@python3 -c 'import json, sys; report = json.load(sys.stdin); \
		print("Package validation:", report["summary"]["status"]); \
		print(*report["findings"], sep="\n"); \
		sys.exit(report["summary"]["status"] != "clean" or bool(report["findings"]))' < "$(BUILD_DIR)/shexli.json"
