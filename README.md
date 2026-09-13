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

After flashing, the display powers on in landscape at 320 × 170. The diagnostic
screen shows the required labels, both button states/counts, and brightness.
Button 1 decreases brightness and increments its count; Button 2 increases it
and increments its count. Each press produces a serial diagnostic, while startup
serial output confirms display initialization and configured dimensions.

Hardware pin references are the official [LILYGO T-Display-S3 pin map](https://github.com/Xinyuan-LilyGO/T-Display-S3/blob/main/examples/tft/pin_config.h) and [current LovyanGFX wrapper](https://github.com/Xinyuan-LilyGO/LilyGo-display-library/blob/main/src/LilyGo_T_Display_S3.h): ST7789V over the 8-bit I8080 bus (not SPI), GPIO15 power enable, GPIO38 PWM backlight, and active-low pull-up buttons on GPIO0/GPIO14.

## Deferred intentionally

The project does not yet implement display drawing, physical button behavior, BLE, Wi-Fi, provisioning, cloud/accounts, OTA, asset transfer, or networking. The existing boundaries leave room for those additions without tying configuration to a transport.
