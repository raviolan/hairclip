# Hairclip

Small foundation for a LILYGO T-Display-S3 device and its companion simulator.

## Layout

- `firmware/` — PlatformIO Arduino/C++ device foundation for the LILYGO T-Display-S3.
- `companion/` — Expo React Native TypeScript simulator and configuration UI.
- `shared/` — human-readable cross-platform configuration contract.

## Run the companion on macOS

```sh
cd companion
npm install
npm run web
```

## Build firmware

```sh
cd firmware
pio run
```

The PlatformIO board is `lilygo-t-display-s3`, the official board definition for this device. No connected hardware is required for a build.

## Flash and monitor the hardware bring-up

```sh
cd firmware
pio run -t upload
pio device monitor -b 115200
```

After flashing, the display shows a selected-color, full-screen Hairclip ticker:
large black Press Start 2P text moves continuously right-to-left (or blinks in
blink mode). Logical Button 1 advances the active saved message; Button 2 cycles
the configured quick-theme rotation. With the plug facing right, physical top is
logical Button 1; the mapping reverses with the plug facing left. Startup and
button presses remain visible in the serial monitor.

Hardware pin references are the official [LILYGO T-Display-S3 pin map](https://github.com/Xinyuan-LilyGO/T-Display-S3/blob/main/examples/tft/pin_config.h) and [current LovyanGFX wrapper](https://github.com/Xinyuan-LilyGO/LilyGo-display-library/blob/main/src/LilyGo_T_Display_S3.h): ST7789V over the 8-bit I8080 bus (not SPI), GPIO15 power enable, GPIO38 PWM backlight, and active-low pull-up buttons on GPIO0/GPIO14.

## Two-button battery and sleep controls

Two debounced physical buttons pressed within 250 ms form a chord, independent
of display orientation. Release a short chord to show a two-second battery
overlay. It samples the board's documented GPIO4 divided battery ADC once,
shows voltage and an approximate 3.3–4.2 V percentage, and reports `USB/NO BAT`
when the reading is outside the board's reliable battery range. The board vendor
notes that this ADC is not reliable while USB-C is connected.

Hold the chord for 800 ms to enter ESP32-S3 deep sleep. GIF memory is released,
BLE is deinitialized, backlight brightness and GPIO15 peripheral power are set
off. This is software sleep, not electrical power removal; no idle-current
figure is claimed without measurement.

ESP32-S3 EXT1 wake supports `ANY_LOW`, not an all-buttons-low wake condition.
Both buttons are therefore enabled as wake candidates and firmware checks for a
debounced two-button chord during the same 250 ms window before it initializes
the display or BLE. A single button may wake the CPU briefly but is rejected and
returns to sleep after release. After a valid wake, the held chord must be
released before it can be recognized again, preventing an immediate re-sleep.

Hardware validation is required: test short and long single-button actions in
both orientations; short/long chords; a single-button press while asleep;
holding both buttons to wake; repeated sleep/wake with a GIF theme; and display
black/backlight-off behavior. Check serial output for the rejected-wake and
deep-sleep messages, and measure idle current separately if needed.

## BLE companion testing

BLE requires the iPhone Expo Development Build—not Expo Go, web, or the iOS simulator. Start it with `cd companion && npx expo start --dev-client --lan`. Rebuild with `npx expo run:ios --device` only after native dependency or app configuration changes. Flash Hairclip, discover its friendly name, connect, edit a message/theme/brightness, verify Button 1/Button 2 update the phone, then reconnect and reboot to verify device state and persistence.

## Web Bluetooth proof of concept

`feature/web-companion` uses the same `App.tsx`, preview, controls, configuration
flow, and simulator persistence on native and web. Expo resolves the existing
`.native.ts` BLE adapter for iOS and the browser-only `.web.ts` adapter for the
static web export. The browser adapter uses the existing Hairclip BLE UUIDs and
wire protocol; native BLE-PLX is unchanged. The browser picker is requested
only after tapping Find my Hairclip, device state is authoritative on connect,
and save waits for the existing acknowledgement plus confirmed-state flow.

For a Netlify branch deploy, use the repository `netlify.toml` settings: base
directory `companion`, build command `npm run web:build`, and publish directory
`dist`. The preview must be served over HTTPS. A successful deploy does not
prove Bluefy support.

## Publish a Hairclip firmware update

The updater writes one ESP32-S3 app image at `0x10000`. It does not write the
bootloader or partition table, and uses `eraseAll: false`. The app partition
starts at `0x10000`; NVS is a separate partition at `0x9000`, so saved messages
and settings remain in NVS during this app-only update. This is a single app
slot: keep Hairclip connected to power until the update finishes. If power is
lost during flashing, the app may be left unbootable; there is no rollback
image.

### Build and stage a release

From the repository root, set the release version in
`firmware/tools/stage_web_firmware.py` by updating `FIRMWARE_VERSION` (for
example, increment `0.3.0` to `0.3.1`). This is the version shown by `/flash`;
the app does not maintain firmware history or enforce a version comparison.

Build both deliverables and stage the app image into the completed web export:

```sh
(cd firmware && pio run)
(cd companion && npm run web:build)
python3 firmware/tools/stage_web_firmware.py
```

The staging helper reads
`firmware/.pio/build/lilygo-t-display-s3/firmware.bin`, checks the ESP app
image magic and that it fits the configured `0xF00000` app partition, then
writes these ignored release files under `companion/dist/`:

- `firmware/hairclip-latest.bin`
- `firmware/manifest.json`

Before publishing, inspect `companion/dist/firmware/manifest.json`. It must
report `name: "Hairclip"`, the version just set above, `chipFamily:
"ESP32-S3"`, one part with `path: "hairclip-latest.bin"`, and `offset:
65536` (`0x10000`). Confirm Git will ignore the generated release files:

```sh
git check-ignore -v companion/dist/firmware/manifest.json companion/dist/firmware/hairclip-latest.bin
git status --short
```

### Publish to the existing Netlify site

The Netlify Git build exports the web app but has no staged firmware binary.
Publish the already-built `companion/dist` directory manually to the existing
production site. Do not create a new site. If this checkout is not linked to
the site yet, run these once from `companion/` and follow the prompts to select
the existing site:

```sh
cd companion
npx netlify-cli login
npx netlify-cli link
npx netlify-cli status
```

Check that `status` names the intended existing site. For each firmware
release, after building and staging above, publish the existing export from
`companion/`:

```sh
npx netlify-cli deploy --prod --dir=dist --no-build
```

This publishes both the web export and the staged firmware files. A later
Git-triggered production deploy rebuilds `dist` without the ignored staged
binary and can replace this manual deploy. After any Git production deploy,
repeat the build, stage, and manual publish steps to restore the firmware
assets. Repeat them for every new firmware release as well.

### Verify the production deploy

Set `SITE_URL` to the existing site's HTTPS production URL, then check the
deployed manifest and firmware response headers. The manifest must return HTTP
200 with `Content-Type: application/json`; its single app part must still use
`hairclip-latest.bin` at `65536` (`0x10000`). The binary GET must return HTTP
200 with `Content-Type: application/octet-stream`:

```sh
SITE_URL='https://your-existing-site.netlify.app'
curl -fsS -D - "$SITE_URL/firmware/manifest.json"
curl -fsS -D - -o /dev/null "$SITE_URL/firmware/hairclip-latest.bin"
```

Then open `https://your-existing-site.netlify.app/flash` on a desktop or laptop
in current Chrome or Edge. On the secure HTTPS site, `/flash` should finish
checking and report **Firmware is ready to install.** This confirms the route
can fetch the JSON manifest and recognizes the image response type. Do not
start installation unless you intend to update a connected device. These are
post-deploy checks; they have not been run against the production site here.

Physical acceptance test: deploy this branch, open its HTTPS URL in Bluefy on
an iPhone, tap Connect and select Hairclip, compare the returned configuration
with the physical display, send a short message, then disconnect/reconnect and
confirm that the latest device state is re-read. Repeat with the second
iPhone/Hairclip pair; browser sessions have no account or cloud state.
