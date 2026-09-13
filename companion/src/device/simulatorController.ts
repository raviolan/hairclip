import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  defaultDeviceConfig,
  isDeviceConfig,
  type DeviceConfig,
} from './config';
import type { ConfigListener, DeviceConfigController } from './controller';

const storageKey = 'hairclip.simulator-config.v1';

export class SimulatorController implements DeviceConfigController {
  private config: DeviceConfig = defaultDeviceConfig;
  private listeners = new Set<ConfigListener>();

  async load(): Promise<DeviceConfig> {
    try {
      const stored = await AsyncStorage.getItem(storageKey);
      const parsed: unknown = stored ? JSON.parse(stored) : null;
      this.config = isDeviceConfig(parsed) ? parsed : defaultDeviceConfig;
    } catch {
      this.config = defaultDeviceConfig;
    }
    return this.config;
  }

  async update(change: Partial<DeviceConfig>): Promise<void> {
    const next = { ...this.config, ...change };
    if (!isDeviceConfig(next)) return;
    this.config = next;
    this.listeners.forEach((listener) => listener(this.config));
    try {
      await AsyncStorage.setItem(storageKey, JSON.stringify(this.config));
    } catch {
      // A simulator remains usable if local persistence is unavailable.
    }
  }

  observe(listener: ConfigListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
