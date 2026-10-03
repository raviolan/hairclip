import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  defaultDeviceConfig,
  canonicalizeDeviceConfig,
  coerceDeviceConfig,
  isDeviceConfig,
  type DeviceConfig,
} from './config';
import type { ConfigListener, DeviceConfigController } from './controller';

const storageKey = 'hairclip.simulator-config.v1';

export class SimulatorController implements DeviceConfigController {
  private config: DeviceConfig = defaultDeviceConfig;
  private listeners = new Set<ConfigListener>();
  private persistence = Promise.resolve();

  async load(): Promise<DeviceConfig> {
    try {
      const stored = await AsyncStorage.getItem(storageKey);
      const parsed: unknown = stored ? JSON.parse(stored) : null;
      this.config = coerceDeviceConfig(parsed);
    } catch {
      this.config = defaultDeviceConfig;
    }
    return this.config;
  }

  async update(change: Partial<DeviceConfig>): Promise<void> {
    const next = canonicalizeDeviceConfig({ ...this.config, ...change });
    if (!isDeviceConfig(next)) return;
    this.config = coerceDeviceConfig(next);
    this.listeners.forEach((listener) => listener(this.config));
    const snapshot = JSON.stringify(this.config);
    this.persistence = this.persistence.then(() => AsyncStorage.setItem(storageKey, snapshot)).catch(() => {
      // A simulator remains usable if local persistence is unavailable.
    });
    await this.persistence;
  }

  observe(listener: ConfigListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
