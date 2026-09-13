import type { DeviceConfig } from './config';

export type ConfigListener = (config: DeviceConfig) => void;

export interface DeviceConfigController {
  load(): Promise<DeviceConfig>;
  update(change: Partial<DeviceConfig>): Promise<void>;
  observe(listener: ConfigListener): () => void;
}
