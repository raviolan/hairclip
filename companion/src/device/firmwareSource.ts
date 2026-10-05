export const firmwareSource = {
  manifestPath: '/firmware/manifest.json',
  imagePath: '/firmware/hairclip-latest.bin',
  appOffset: 0x10000,
  appPartitionBytes: 0xf00000,
  chipFamily: 'ESP32-S3',
} as const;
