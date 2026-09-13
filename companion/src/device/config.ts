export type ThemeId = string;

export interface DeviceConfig {
  message: string;
  theme: ThemeId;
  brightness: number;
}

export const MAX_MESSAGE_LENGTH = 80;
export const MIN_BRIGHTNESS = 10;
export const MAX_BRIGHTNESS = 100;

export const defaultDeviceConfig: DeviceConfig = {
  message: 'Hello from Hairclip',
  theme: 'ocean',
  brightness: 80,
};

export const themeIds = ['ocean', 'sunset', 'mono'] as const;

export function isDeviceConfig(value: unknown): value is DeviceConfig {
  if (typeof value !== 'object' || value === null) return false;
  const config = value as Record<string, unknown>;
  return (
    typeof config.message === 'string' &&
    config.message.length <= MAX_MESSAGE_LENGTH &&
    typeof config.theme === 'string' &&
    config.theme.length > 0 &&
    typeof config.brightness === 'number' &&
    Number.isInteger(config.brightness) &&
    config.brightness >= MIN_BRIGHTNESS &&
    config.brightness <= MAX_BRIGHTNESS
  );
}
