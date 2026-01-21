.PHONY: dev build install clean

dev:
	cargo tauri dev

build:
	cargo tauri build

install: build
	cp -r "src-tauri/target/release/bundle/macos/Tap Track.app" /Applications/

clean:
	cargo clean --manifest-path src-tauri/Cargo.toml
