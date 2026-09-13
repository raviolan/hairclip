import { coerceDeviceConfig, isDeviceConfig, type DeviceConfig } from './config';
import type { ConfigListener, DeviceConfigController } from './controller';
import { BleTransport, type HairclipDevice } from './bleTransport';

export type ConnectionState = 'simulator' | 'searching' | 'connecting' | 'connected' | 'error';

export class SessionController implements DeviceConfigController {
  private ble = new BleTransport();
  private listeners = new Set<ConfigListener>();
  private stateListeners = new Set<(s: ConnectionState) => void>();
  private state: ConnectionState = 'simulator';
  private ready = false;
  private timer?: ReturnType<typeof setTimeout>;
  private latestConfig?: DeviceConfig;

  constructor(private local: DeviceConfigController) {}
  observe(listener: ConfigListener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  observeConnection(listener: (s: ConnectionState) => void) { this.stateListeners.add(listener); listener(this.state); return () => this.stateListeners.delete(listener); }
  private setState(s: ConnectionState) { this.state = s; this.stateListeners.forEach((listener) => listener(s)); }

  async load() {
    const config = await this.local.load();
    this.latestConfig = config;
    this.local.observe((next) => { this.latestConfig = next; this.listeners.forEach((listener) => listener(next)); });
    return config;
  }

  async update(change: Partial<DeviceConfig>) {
    await this.local.update(change);
    if (!this.ready) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const snapshot = this.latestConfig;
      if (snapshot) this.ble.send(snapshot).catch(() => { this.ready = false; this.setState('simulator'); });
    }, 250);
  }

  async scan() { this.setState('searching'); try { const devices = await this.ble.scan(); this.setState('simulator'); return devices; } catch { this.setState('error'); return [] as HairclipDevice[]; } }

  async connect(device: HairclipDevice): Promise<boolean> {
    this.setState('connecting'); this.ready = false; let initializing = true;
    try {
      const initial = await this.ble.connect(device, async (received) => {
        if (!isDeviceConfig(received)) return;
        await this.local.update(coerceDeviceConfig(received));
        if (!initializing) console.log('Hairclip device state updated');
      });
      if (!isDeviceConfig(initial)) throw new Error('Invalid initial state');
      const config = coerceDeviceConfig(initial);
      await this.local.update(config); this.latestConfig = config;
      initializing = false; this.ready = true;
      console.log('Hairclip initial sync succeeded'); this.setState('connected'); return true;
    } catch (error) {
      initializing = false; this.ready = false; await this.ble.disconnect();
      console.log('Hairclip initial sync failed', error); this.setState('error'); return false;
    }
  }

  async disconnect() { this.ready = false; clearTimeout(this.timer); await this.ble.disconnect(); this.setState('simulator'); }
}
