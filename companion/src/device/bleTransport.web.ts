import { isDeviceConfig, type DeviceConfig } from './config';
import { controlUuid, frames, hairclipServiceUuid, parseResultFrame, parseStateFrame, Reassembly, request, stateUuid, type ResultFrame } from './bleProtocol';

export interface HairclipDevice { id: string; name: string; }
export type BleListener = (config: DeviceConfig) => void;
export type BleResultListener = (result: ResultFrame) => void;
export type BleDisconnectListener = () => void;
const responseMs = 1200, attempts = 3, settleMs = 250;
const unavailable = 'Web Bluetooth is unavailable in this browser. Open this HTTPS site in a browser that supports it.';
const decode = (value: DataView) => new TextDecoder().decode(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));
export const isWebBluetoothAvailable = () => typeof navigator !== 'undefined' && !!navigator.bluetooth;

// Browser-only implementation: no native BLE dependency reaches the web bundle.
export class BleTransport {
  private device?: BluetoothDevice; private control?: BluetoothRemoteGATTCharacteristic; private state?: BluetoothRemoteGATTCharacteristic;
  private generation = 0; private disconnectListener?: BleDisconnectListener; private notification?: EventListener;
  async scan(): Promise<HairclipDevice[]> {
    if (!isWebBluetoothAvailable()) throw new Error(unavailable);
    try { this.device = await navigator.bluetooth.requestDevice({ filters: [{ services: [hairclipServiceUuid] }] }); return [{ id: this.device.id, name: this.device.name || 'Hairclip' }]; }
    catch (error) { if (error instanceof DOMException && error.name === 'NotFoundError') throw new Error('Bluetooth device selection was cancelled.'); throw error; }
  }
  async connect(target: HairclipDevice, onState: BleListener, onResult?: BleResultListener, onDisconnect?: BleDisconnectListener): Promise<DeviceConfig> {
    if (!isWebBluetoothAvailable()) throw new Error(unavailable);
    if (!this.device || this.device.id !== target.id) throw new Error('Select Hairclip again before connecting.');
    const generation = ++this.generation; this.disconnectListener = onDisconnect;
    this.device.addEventListener('gattserverdisconnected', () => { if (generation === this.generation) this.disconnectListener?.(); }, { once: true });
    try { const server = await this.device.gatt!.connect(); if (generation !== this.generation) throw new Error('Connection superseded.'); const service = await server.getPrimaryService(hairclipServiceUuid); this.control = await service.getCharacteristic(controlUuid); this.state = await service.getCharacteristic(stateUuid); await this.state.startNotifications(); return await this.awaitInitialState(generation, onState, onResult); }
    catch (error) { if (generation === this.generation) await this.disconnect(); throw error; }
  }
  private async awaitInitialState(generation: number, onState: BleListener, onResult?: BleResultListener): Promise<DeviceConfig> {
    const reassembly = new Reassembly(); let resolveState: ((config: DeviceConfig) => void) | undefined;
    const received = new Promise<DeviceConfig>((resolve) => { resolveState = resolve; });
    const notification = (event: Event) => { if (generation !== this.generation) return; const value = (event.target as BluetoothRemoteGATTCharacteristic).value; if (!value) return; const frame = decode(value); const result = parseResultFrame(frame); if (result) { onResult?.(result); return; } if (!parseStateFrame(frame)) { console.warn('Ignoring malformed Hairclip notification.'); return; } const config = reassembly.accept(frame); if (config && isDeviceConfig(config)) { onState(config); resolveState?.(config); } };
    this.notification = notification; this.state!.addEventListener('characteristicvaluechanged', notification); await new Promise<void>((resolve) => setTimeout(resolve, settleMs));
    for (let attempt = 1; attempt <= attempts; attempt++) { await this.write(request, generation); try { return await Promise.race([received, new Promise<DeviceConfig>((_, reject) => setTimeout(() => reject(new Error('Timed out waiting for Hairclip state.')), responseMs))]); } catch (error) { if (attempt === attempts) throw error; } }
    throw new Error('Hairclip state request failed.');
  }
  private async write(value: string, generation = this.generation) { if (generation !== this.generation || !this.control || !this.device?.gatt?.connected) throw new Error('Hairclip disconnected.'); await this.control.writeValueWithResponse(new TextEncoder().encode(value)); }
  async send(config: DeviceConfig, id = 1) { const generation = this.generation; for (const packet of frames('C', config, id)) await this.write(packet, generation); }
  async disconnect() { ++this.generation; if (this.state && this.notification) this.state.removeEventListener('characteristicvaluechanged', this.notification); this.notification = undefined; this.control = undefined; this.state = undefined; this.disconnectListener = undefined; if (this.device?.gatt?.connected) this.device.gatt.disconnect(); }
}
