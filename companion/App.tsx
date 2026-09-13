import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, View, Pressable } from 'react-native';

import { ConfigControls } from './src/components/ConfigControls';
import { DevicePreview } from './src/components/DevicePreview';
import { defaultDeviceConfig, sameDeviceConfig, snapshotDeviceConfig, type DeviceConfig } from './src/device/config';
import { simulatorDeviceInfo } from './src/device/deviceInfo';
import type { HairclipDevice } from './src/device/bleTransport';
import { SessionController, type ConnectionState } from './src/device/sessionController';
import { SimulatorController } from './src/device/simulatorController';

type ConnectionFlow = 'idle' | 'scanning' | 'found' | 'choosing' | 'connecting' | 'notFound';

export default function App() {
  const controller = useMemo(() => new SessionController(new SimulatorController()), []);
  const [config, setConfig] = useState<DeviceConfig>(defaultDeviceConfig);
  const [committedConfig, setCommittedConfig] = useState<DeviceConfig>();
  const [connection, setConnection] = useState<ConnectionState>('simulator');
  const [connectionFlow, setConnectionFlow] = useState<ConnectionFlow>('idle');
  const [devices, setDevices] = useState<HairclipDevice[]>([]);
  const [connectedDevice, setConnectedDevice] = useState<HairclipDevice>();
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string>();
  const editableRef = useRef(config);
  const committedRef = useRef<DeviceConfig | undefined>(undefined);
  const editedSinceLoad = useRef(false);
  const saveMessageTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const setEditable = (next: DeviceConfig) => { editableRef.current = next; setConfig(next); };
  const setCommitted = (next: DeviceConfig) => { const copy = snapshotDeviceConfig(next); committedRef.current = copy; setCommittedConfig(copy); };

  useEffect(() => {
    let active = true;
    controller.load().then((loaded) => { if (active) setEditable(loaded); });
    const unobserve = controller.observe((next) => setEditable(next));
    const unDevice = controller.observeDevice((received) => {
      const current = editableRef.current;
      const baseline = committedRef.current;
      const hasUnsavedEdits = baseline ? !sameDeviceConfig(current, baseline) : editedSinceLoad.current;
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

  const connected = connection === 'connected';
  const dirty = !!committedConfig && !sameDeviceConfig(config, committedConfig);
  const change = (next: Partial<DeviceConfig>) => { editedSinceLoad.current = true; setSaveMessage(undefined); void controller.update(next); };
  const findHairclip = async () => {
    setDevices([]); setConnectionFlow('scanning');
    const found = await controller.scan();
    if (!found.length) { setConnectionFlow('notFound'); return; }
    setDevices(found);
    setConnectionFlow(found.length === 1 ? 'found' : 'choosing');
  };
  const connect = async (device: HairclipDevice) => {
    setConnectionFlow('connecting');
    const didConnect = await controller.connect(device);
    if (didConnect) { setConnectedDevice(device); setConnectionFlow('idle'); }
    else { setConnectedDevice(undefined); setConnectionFlow('notFound'); }
  };
  const requestDisconnect = () => Alert.alert('Disconnect Hairclip?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Disconnect', style: 'destructive', onPress: () => { setConnectedDevice(undefined); void controller.disconnect(); } },
  ]);
  const save = async () => {
    if (!connected || saving || !dirty) return;
    const sent = snapshotDeviceConfig(editableRef.current);
    setSaving(true); setSaveMessage(undefined);
    try {
      const confirmed = await controller.save(sent);
      setCommitted(confirmed);
      if (sameDeviceConfig(editableRef.current, confirmed)) editedSinceLoad.current = false;
      setSaveMessage('Saved ✓');
      clearTimeout(saveMessageTimer.current);
      saveMessageTimer.current = setTimeout(() => setSaveMessage(undefined), 1800);
    } catch {
      setSaveMessage('Could not save. Try again.');
    } finally { setSaving(false); }
  };

  const renderConnectionControls = () => {
    if (connected) return <View style={styles.connectedRow}><Text style={styles.connectedStatus}>● Hairclip connected</Text><Pressable style={styles.secondaryButton} onPress={requestDisconnect}><Text>Disconnect</Text></Pressable></View>;
    if (connectionFlow === 'scanning') return <Text style={styles.indicator}>Looking for your Hairclip…</Text>;
    if (connectionFlow === 'connecting') return <Text style={styles.indicator}>Connecting…</Text>;
    if (connectionFlow === 'notFound') return <View style={styles.connectionActions}><Text style={styles.cardTitle}>Couldn't find your Hairclip</Text><Pressable style={styles.primaryButton} onPress={() => void findHairclip()}><Text>Try again</Text></Pressable></View>;
    if (connectionFlow === 'found') {
      const device = devices[0];
      return <View style={styles.deviceCard}><Text style={styles.cardTitle}>Hairclip found</Text><Text style={styles.technicalName}>{device.name}</Text><Pressable style={styles.primaryButton} onPress={() => void connect(device)}><Text>Connect</Text></Pressable></View>;
    }
    if (connectionFlow === 'choosing') return <View style={styles.deviceCard}><Text style={styles.cardTitle}>Choose your Hairclip</Text>{devices.map((device) => <Pressable key={device.id} style={styles.choice} onPress={() => void connect(device)}><Text style={styles.cardTitle}>Hairclip</Text><Text style={styles.technicalName}>{device.name}</Text></Pressable>)}</View>;
    return <Pressable style={styles.primaryButton} onPress={() => void findHairclip()}><Text>Find my Hairclip</Text></Pressable>;
  };

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" />
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.header}><Text style={styles.title}>Hairclip companion</Text>{renderConnectionControls()}</View>
      <DevicePreview config={config} />
      <ConfigControls config={config} onChange={change} />
      <View style={styles.saveArea}><Pressable disabled={!connected || !dirty || saving} onPress={() => void save()} style={[styles.saveButton, (!connected || !dirty || saving) && styles.saveDisabled]}><Text>{saving ? 'Saving…' : 'Save to Hairclip'}</Text></Pressable>{!connected && <Text style={styles.saveHint}>Connect a Hairclip to save changes.</Text>}{connected && saveMessage && <Text style={styles.saveHint}>{saveMessage}</Text>}</View>
      <View style={styles.info}><Text style={styles.infoTitle}>Firmware information</Text><Text>{simulatorDeviceInfo.model}</Text><Text>Firmware: {simulatorDeviceInfo.firmwareVersion}</Text><Text>{simulatorDeviceInfo.source}</Text>{connected && <><Text style={styles.infoTitle}>Device details</Text><Text>{connectedDevice?.name || 'Hairclip'}</Text><Text selectable>{connectedDevice?.id}</Text></>}</View>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f3f4f6' }, content: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 20, gap: 24 }, header: { gap: 8 }, title: { alignSelf: 'center', fontSize: 25, fontWeight: '700' }, indicator: { alignSelf: 'flex-start', borderRadius: 99, paddingHorizontal: 9, paddingVertical: 4, overflow: 'hidden', backgroundColor: '#dbeafe', color: '#1d4ed8', fontWeight: '600' }, primaryButton: { alignSelf: 'flex-start', padding: 10, borderRadius: 6, backgroundColor: '#9ca3af' }, secondaryButton: { alignSelf: 'flex-start', padding: 8, borderRadius: 6, backgroundColor: '#d1d5db' }, connectionActions: { gap: 8 }, deviceCard: { alignSelf: 'stretch', gap: 8, padding: 12, borderRadius: 8, backgroundColor: '#e5e7eb' }, choice: { gap: 2, padding: 10, borderRadius: 6, backgroundColor: '#fff' }, cardTitle: { fontWeight: '700' }, technicalName: { color: '#4b5563', fontSize: 12 }, connectedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, connectedStatus: { color: '#166534', fontWeight: '600', flexShrink: 1 }, saveArea: { gap: 6 }, saveButton: { alignSelf: 'flex-start', padding: 10, borderRadius: 6, backgroundColor: '#9ca3af' }, saveDisabled: { opacity: .45 }, saveHint: { color: '#4b5563' }, info: { gap: 4, padding: 12, backgroundColor: '#e5e7eb', borderRadius: 8 }, infoTitle: { fontWeight: '700', marginTop: 4 },
});
