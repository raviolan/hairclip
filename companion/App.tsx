import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, View, Pressable } from 'react-native';

import { ConfigControls } from './src/components/ConfigControls';
import { DevicePreview } from './src/components/DevicePreview';
import { defaultDeviceConfig, type DeviceConfig } from './src/device/config';
import { SimulatorController } from './src/device/simulatorController';
import { simulatorDeviceInfo } from './src/device/deviceInfo';
import { SessionController, type ConnectionState } from './src/device/sessionController';
import type { HairclipDevice } from './src/device/bleTransport';

const sameList = <T,>(left: T[], right: T[]) => left.length === right.length && left.every((value, index) => value === right[index]);
const sameConfig = (left: DeviceConfig, right: DeviceConfig) => left.activeMessageIndex === right.activeMessageIndex && left.theme === right.theme && left.brightness === right.brightness && left.orientation === right.orientation && left.displayMode === right.displayMode && left.tickerSpeed === right.tickerSpeed && left.flashSpeed === right.flashSpeed && left.fontSize === right.fontSize && left.swipeFontSize === right.swipeFontSize && left.flashFontSize === right.flashFontSize && sameList(left.messages, right.messages) && sameList(left.quickThemeRotation, right.quickThemeRotation);
const snapshot = (config: DeviceConfig): DeviceConfig => ({ ...config, messages: [...config.messages], quickThemeRotation: [...config.quickThemeRotation] });

export default function App() {
  const controller = useMemo(() => new SessionController(new SimulatorController()), []);
  const [config, setConfig] = useState<DeviceConfig>(defaultDeviceConfig);
  const [committedConfig, setCommittedConfig] = useState<DeviceConfig>();
  const [connection, setConnection] = useState<ConnectionState>('simulator');
  const [devices, setDevices] = useState<HairclipDevice[]>([]);
  const [connectedDevice, setConnectedDevice] = useState<HairclipDevice>();
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string>();
  const editableRef = useRef(config);
  const committedRef = useRef<DeviceConfig | undefined>(undefined);
  const editedSinceLoad = useRef(false);
  const saveMessageTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const setEditable = (next: DeviceConfig) => { editableRef.current = next; setConfig(next); };
  const setCommitted = (next: DeviceConfig) => { const copy = snapshot(next); committedRef.current = copy; setCommittedConfig(copy); };

  useEffect(() => {
    let active = true;
    controller.load().then((loaded) => { if (active) setEditable(loaded); });
    const unobserve = controller.observe((next) => setEditable(next));
    const unDevice = controller.observeDevice((received) => {
      const current = editableRef.current;
      const baseline = committedRef.current;
      const hasUnsavedEdits = baseline ? !sameConfig(current, baseline) : editedSinceLoad.current;
      setCommitted(received);
      if (!hasUnsavedEdits) {
        editedSinceLoad.current = false;
        setEditable(received);
        void controller.update(received);
      }
    });
    const unconnection = controller.observeConnection((state) => { setConnection(state); if (state === 'error') setConnectedDevice(undefined); });
    return () => { active = false; unobserve(); unDevice(); unconnection(); clearTimeout(saveMessageTimer.current); };
  }, [controller]);

  const dirty = !!committedConfig && !sameConfig(config, committedConfig);
  const connected = connection === 'connected';
  const change = (next: Partial<DeviceConfig>) => { editedSinceLoad.current = true; setSaveMessage(undefined); void controller.update(next); };
  const requestDisconnect = () => Alert.alert('Disconnect Hairclip?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Disconnect', style: 'destructive', onPress: () => { setConnectedDevice(undefined); void controller.disconnect(); } },
  ]);
  const connect = async (device: HairclipDevice) => { const didConnect = await controller.connect(device); if (didConnect) setConnectedDevice(device); else setConnectedDevice(undefined); };
  const save = async () => {
    if (!connected || saving || !dirty) return;
    const sent = snapshot(editableRef.current);
    setSaving(true); setSaveMessage(undefined);
    try {
      await controller.save(sent);
      setCommitted(sent);
      if (sameConfig(editableRef.current, sent)) editedSinceLoad.current = false;
      setSaveMessage('Saved ✓');
      clearTimeout(saveMessageTimer.current);
      saveMessageTimer.current = setTimeout(() => setSaveMessage(undefined), 1800);
    } catch {
      setSaveMessage('Could not save. Try again.');
    } finally { setSaving(false); }
  };
  const status = connected ? 'Connected' : connection === 'searching' ? 'Searching…' : connection === 'connecting' ? 'Connecting…' : connection === 'error' ? 'Connection failed' : 'Simulator mode';

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" />
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.title}>Hairclip companion</Text><Text style={styles.indicator}>{status}</Text>
        {connected ? <View style={styles.connectedRow}><Text numberOfLines={1}>{connectedDevice?.name || connectedDevice?.id || 'Hairclip'}</Text><Pressable style={styles.connect} onPress={requestDisconnect}><Text>Disconnect</Text></Pressable></View> : <>
          <Pressable style={styles.connect} onPress={() => void controller.scan().then(setDevices)}><Text>Connect Hairclip</Text></Pressable>
          {devices.map((device) => <Pressable key={device.id} style={styles.connect} onPress={() => void connect(device)}><Text>{device.name}</Text></Pressable>)}
        </>}
      </View>
      <DevicePreview config={config} />
      <ConfigControls config={config} onChange={change} />
      <View style={styles.saveArea}><Pressable disabled={!connected || !dirty || saving} onPress={() => void save()} style={[styles.saveButton, (!connected || !dirty || saving) && styles.saveDisabled]}><Text>{saving ? 'Saving…' : 'Save to Hairclip'}</Text></Pressable>{!connected && <Text style={styles.saveHint}>Connect a Hairclip to save changes.</Text>}{connected && saveMessage && <Text style={styles.saveHint}>{saveMessage}</Text>}</View>
      <View style={styles.info}><Text style={styles.infoTitle}>Firmware information</Text><Text>{simulatorDeviceInfo.model}</Text><Text>Firmware: {simulatorDeviceInfo.firmwareVersion}</Text><Text>{simulatorDeviceInfo.source}</Text></View>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f3f4f6' }, content: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 20, gap: 24 }, header: { gap: 8 }, title: { alignSelf: 'center', fontSize: 25, fontWeight: '700' }, indicator: { alignSelf: 'flex-start', borderRadius: 99, paddingHorizontal: 9, paddingVertical: 4, overflow: 'hidden', backgroundColor: '#dbeafe', color: '#1d4ed8', fontWeight: '600' }, connect: { alignSelf: 'flex-start', padding: 8, borderRadius: 6, backgroundColor: '#d1d5db' }, connectedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, saveArea: { gap: 6 }, saveButton: { alignSelf: 'flex-start', padding: 10, borderRadius: 6, backgroundColor: '#9ca3af' }, saveDisabled: { opacity: .45 }, saveHint: { color: '#4b5563' }, info: { gap: 4, padding: 12, backgroundColor: '#e5e7eb', borderRadius: 8 }, infoTitle: { fontWeight: '700' },
});
