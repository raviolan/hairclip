import { coerceDeviceConfig, isDeviceConfig, sameDeviceConfig, snapshotDeviceConfig, type DeviceConfig } from './config';
import type { ConfigListener, DeviceConfigController } from './controller';
import { BleTransport, type HairclipDevice } from './bleTransport';
import type { ResultFrame } from './bleProtocol';

export type ConnectionState = 'simulator' | 'searching' | 'connecting' | 'connected' | 'error' | 'unsupported';
type PendingSave = { expected: DeviceConfig; transferId: number; resolve: (config: DeviceConfig) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> };
const saveConfirmationMs = 7000;

export class SessionController implements DeviceConfigController {
  private ble = new BleTransport();
  private listeners = new Set<ConfigListener>();
  private deviceListeners = new Set<ConfigListener>();
  private stateListeners = new Set<(s: ConnectionState) => void>();
  private state: ConnectionState = 'simulator';
  private ready = false;
  private pendingSave?: PendingSave;
  private nextTransferId = 1;
  private sessionGeneration = 0;

  constructor(private local: DeviceConfigController) {}
  observe(listener: ConfigListener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  observeDevice(listener: ConfigListener) { this.deviceListeners.add(listener); return () => this.deviceListeners.delete(listener); }
  observeConnection(listener: (s: ConnectionState) => void) { this.stateListeners.add(listener); listener(this.state); return () => this.stateListeners.delete(listener); }
  private setState(state: ConnectionState) { if (state === 'error') this.rejectPending('Hairclip connection error'); this.state = state; this.stateListeners.forEach((listener) => listener(state)); }
  private publishDevice(config: DeviceConfig) { this.deviceListeners.forEach((listener) => listener(config)); }
  private rejectPending(message: string) { const pending = this.pendingSave; if (!pending) return; clearTimeout(pending.timer); this.pendingSave = undefined; pending.reject(new Error(message)); }
  private handleDeviceSnapshot(received: unknown) {
    if (!isDeviceConfig(received)) return;
    const config = snapshotDeviceConfig(coerceDeviceConfig(received));
    const pending = this.pendingSave;
    if (pending) {
      if (sameDeviceConfig(config, pending.expected)) {
        console.log('Hairclip confirmed state received');
        clearTimeout(pending.timer);
        this.pendingSave = undefined;
        pending.resolve(config);
        console.log('Hairclip save confirmed');
      } else console.log('Hairclip state received while awaiting save confirmation');
      return;
    }
    this.publishDevice(config);
  }
  private handleResult(result: ResultFrame) {
    const pending = this.pendingSave;
    if (!pending || result.id !== pending.transferId) return;
    if (!result.ok) { console.log(`Hairclip save rejected: ${result.reason || 'unknown reason'}`); this.rejectPending(result.reason || 'Hairclip rejected configuration'); return; }
    console.log('Hairclip device accepted config');
  }

  async load() { const config = await this.local.load(); this.local.observe((next) => this.listeners.forEach((listener) => listener(next))); return config; }
  async update(change: Partial<DeviceConfig>) { await this.local.update(change); }

  save(config: DeviceConfig): Promise<DeviceConfig> {
    if (!this.ready) return Promise.reject(new Error('Hairclip is not connected'));
    if (this.pendingSave) return Promise.reject(new Error('A save is already in progress'));
    const expected = snapshotDeviceConfig(coerceDeviceConfig(config));
    const transferId = this.nextTransferId; this.nextTransferId = this.nextTransferId >= 255 ? 1 : this.nextTransferId + 1;
    return new Promise<DeviceConfig>((resolve, reject) => {
      const timer = setTimeout(() => { if (!this.pendingSave) return; console.log('Hairclip save confirmation timed out'); this.rejectPending('Timed out waiting for Hairclip confirmation'); }, saveConfirmationMs);
      this.pendingSave = { expected, transferId, resolve, reject, timer };
      console.log('Hairclip save started');
      this.ble.send(expected, transferId).then(() => console.log('Hairclip awaiting device confirmation')).catch((error) => { console.log('Hairclip save send failure', error); this.rejectPending('Could not send configuration to Hairclip'); });
    });
  }

  async scan() { this.setState('searching'); try { const devices = await this.ble.scan(); this.setState('simulator'); return devices; } catch (error) { this.setState(error instanceof Error && error.message.includes('Web Bluetooth is unavailable') ? 'unsupported' : 'error'); return [] as HairclipDevice[]; } }

  async connect(device: HairclipDevice): Promise<boolean> {
    const generation = ++this.sessionGeneration;
    this.setState('connecting'); this.ready = false; let initializing = true;
    try {
      const initial = await this.ble.connect(device, (received) => { if (generation !== this.sessionGeneration) return; this.handleDeviceSnapshot(received); if (!initializing) console.log('Hairclip device state updated'); }, (result) => { if (generation === this.sessionGeneration) this.handleResult(result); }, () => { if (generation === this.sessionGeneration) { this.ready = false; this.setState('error'); } });
      if (generation !== this.sessionGeneration) return false;
      if (!isDeviceConfig(initial)) throw new Error('Invalid initial state');
      initializing = false; this.ready = true;
      this.handleDeviceSnapshot(initial);
      console.log('Hairclip initial sync succeeded'); this.setState('connected'); return true;
    } catch (error) {
      initializing = false; this.ready = false; this.rejectPending('Hairclip connection failed'); await this.ble.disconnect();
      console.log('Hairclip initial sync failed', error); this.setState('error'); return false;
    }
  }

  async disconnect() { ++this.sessionGeneration; this.ready = false; this.rejectPending('Hairclip disconnected'); await this.ble.disconnect(); this.setState('simulator'); }
}
