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

The web updater writes only the ESP32-S3 app image at `0x10000`; it does not
erase the chip or replace the bootloader or partition table. The firmware image
and manifest are staged into the ignored `companion/dist/firmware/` directory,
so a normal Git-triggered Netlify build does not contain an update until a
maintainer stages and deploys it.

For a manual release, from the repository root:

```sh
cd firmware && pio run
cd ../companion && npm run web:build
cd .. && python3 firmware/tools/stage_web_firmware.py
```

Deploy that completed `companion/dist` directory to the existing Netlify site.
The helper expects `firmware/.pio/build/lilygo-t-display-s3/firmware.bin`,
checks that it is an ESP app image that fits the configured app partition, and
writes `/firmware/hairclip-latest.bin` plus `/firmware/manifest.json`. Update
the helper's single manifest version value when publishing a new release; no
firmware history or version check is maintained by the app.

Physical acceptance test: deploy this branch, open its HTTPS URL in Bluefy on
an iPhone, tap Connect and select Hairclip, compare the returned configuration
with the physical display, send a short message, then disconnect/reconnect and
confirm that the latest device state is re-read. Repeat with the second
iPhone/Hairclip pair; browser sessions have no account or cloud state.
