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

## BLE companion testing

BLE requires the iPhone Expo Development Build—not Expo Go, web, or the iOS simulator. Start it with `cd companion && npx expo start --dev-client --lan`. Rebuild with `npx expo run:ios --device` only after native dependency or app configuration changes. Flash Hairclip, discover its friendly name, connect, edit a message/theme/brightness, verify Button 1/Button 2 update the phone, then reconnect and reboot to verify device state and persistence.
