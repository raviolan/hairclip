import { coerceDeviceConfig, isDeviceConfig, type DeviceConfig } from './config';
import type { ConfigListener, DeviceConfigController } from './controller';
import { BleTransport, type HairclipDevice } from './bleTransport';

export type ConnectionState = 'simulator' | 'searching' | 'connecting' | 'connected' | 'error';

export class SessionController implements DeviceConfigController {
  private ble = new BleTransport();
  private listeners = new Set<ConfigListener>();
  private deviceListeners = new Set<ConfigListener>();
  private stateListeners = new Set<(s: ConnectionState) => void>();
  private state: ConnectionState = 'simulator';
  private ready = false;

  constructor(private local: DeviceConfigController) {}
  observe(listener: ConfigListener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  observeDevice(listener: ConfigListener) { this.deviceListeners.add(listener); return () => this.deviceListeners.delete(listener); }
  observeConnection(listener: (s: ConnectionState) => void) { this.stateListeners.add(listener); listener(this.state); return () => this.stateListeners.delete(listener); }
  private setState(state: ConnectionState) { this.state = state; this.stateListeners.forEach((listener) => listener(state)); }
  private publishDevice(config: DeviceConfig) { this.deviceListeners.forEach((listener) => listener(config)); }

  async load() {
    const config = await this.local.load();
    this.local.observe((next) => this.listeners.forEach((listener) => listener(next)));
    return config;
  }

  // Local persistence and preview updates intentionally never write over BLE.
  async update(change: Partial<DeviceConfig>) { await this.local.update(change); }

  async save(config: DeviceConfig) {
    if (!this.ready) throw new Error('Hairclip is not connected');
    await this.ble.send(config);
  }

  async scan() { this.setState('searching'); try { const devices = await this.ble.scan(); this.setState('simulator'); return devices; } catch { this.setState('error'); return [] as HairclipDevice[]; } }

  async connect(device: HairclipDevice): Promise<boolean> {
    this.setState('connecting'); this.ready = false; let initializing = true;
    try {
      const initial = await this.ble.connect(device, (received) => {
        if (!isDeviceConfig(received)) return;
        const config = coerceDeviceConfig(received);
        this.publishDevice(config);
        if (!initializing) console.log('Hairclip device state updated');
      });
      if (!isDeviceConfig(initial)) throw new Error('Invalid initial state');
      initializing = false; this.ready = true;
      this.publishDevice(coerceDeviceConfig(initial));
      console.log('Hairclip initial sync succeeded'); this.setState('connected'); return true;
    } catch (error) {
      initializing = false; this.ready = false; await this.ble.disconnect();
      console.log('Hairclip initial sync failed', error); this.setState('error'); return false;
    }
  }

  async disconnect() { this.ready = false; await this.ble.disconnect(); this.setState('simulator'); }
}
