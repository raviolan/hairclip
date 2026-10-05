import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { ESPLoader, Transport } from 'esptool-js';
import type { FlashOptions, IEspLoaderTerminal } from 'esptool-js';
import { firmwareSource } from '../device/firmwareSource';

type ManifestPart = { path: string; offset: number };
type FirmwareManifest = {
  name: string;
  version: string;
  builds: Array<{ chipFamily: string; parts: ManifestPart[] }>;
};
type PageState = 'checking' | 'unavailable' | 'unsupported' | 'insecure' | 'ready' | 'flashing' | 'success' | 'failure';

const INK = '#25233a';
const MUTED = '#716d80';
const PAPER = '#fffdf8';
const serial = () => navigator.serial;
const isMobileDevice = () => {
  const mobileHint = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile;
  return !!mobileHint || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
};

function parseManifest(value: unknown): FirmwareManifest | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const manifest = value as Partial<FirmwareManifest>;
  if (typeof manifest.name !== 'string' || typeof manifest.version !== 'string' || !Array.isArray(manifest.builds)) return undefined;
  const build = manifest.builds.find((item) => item?.chipFamily === firmwareSource.chipFamily);
  if (!build || !Array.isArray(build.parts) || build.parts.length !== 1) return undefined;
  const part = build.parts[0];
  if (part.offset !== firmwareSource.appOffset || typeof part.path !== 'string') return undefined;
  const manifestUrl = new URL(firmwareSource.manifestPath, window.location.origin);
  const imageUrl = new URL(part.path, manifestUrl);
  if (imageUrl.origin !== window.location.origin || imageUrl.pathname !== firmwareSource.imagePath) return undefined;
  return manifest as FirmwareManifest;
}

async function firmwareIsStaged(): Promise<boolean> {
  try {
    const response = await fetch(firmwareSource.manifestPath, { cache: 'no-store' });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return false;
    const manifest = parseManifest(await response.json());
    if (!manifest) return false;
    const image = await fetch(firmwareSource.imagePath, { method: 'HEAD', cache: 'no-store' });
    const contentType = image.headers.get('content-type') || '';
    return image.ok && !contentType.includes('text/html') && contentType.includes('application/octet-stream');
  } catch {
    return false;
  }
}

function userMessage(error: unknown): string {
  if (error instanceof DOMException && error.name === 'NotFoundError') return 'No device was selected. Connect Hairclip with a USB data cable and try again.';
  if (error instanceof Error) return error.message;
  return 'The update did not finish. Check the USB connection and try again.';
}

function toBinaryString(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let result = '';
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    result += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
  }
  return result;
}

export default function FlashRoute({ onBack }: { onBack: () => void }) {
  const [pageState, setPageState] = useState<PageState>('checking');
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('Checking for the current Hairclip firmware…');
  const [failure, setFailure] = useState('');
  const [version, setVersion] = useState('');

  useEffect(() => {
    let active = true;
    if (!window.isSecureContext) {
      setPageState('insecure');
      return;
    }
    if (isMobileDevice() || !('serial' in navigator)) {
      setPageState('unsupported');
      return;
    }
    void firmwareIsStaged().then((available) => {
      if (!active) return;
      setPageState(available ? 'ready' : 'unavailable');
      if (available) setStatus('Firmware is ready to install.');
    });
    return () => { active = false; };
  }, []);

  const install = async () => {
    if ((pageState !== 'ready' && pageState !== 'failure') || !('serial' in navigator) || isMobileDevice()) return;
    setFailure('');
    setProgress(0);
    setPageState('flashing');
    setStatus('Choose Hairclip in the browser’s USB serial prompt…');
    let transport: Transport | undefined;
    let port: SerialPort | undefined;
    try {
      // Request access immediately inside the click gesture so the browser picker can open.
      const portRequest = serial().requestPort();
      const manifestResponse = await fetch(firmwareSource.manifestPath, { cache: 'no-store' });
      if (!manifestResponse.ok) throw new Error('The firmware manifest is missing. Try again later.');
      const manifest = parseManifest(await manifestResponse.json());
      if (!manifest) throw new Error('The published firmware manifest is invalid. Please contact support.');
      const part = manifest.builds.find((item) => item.chipFamily === firmwareSource.chipFamily)!.parts[0];
      const imageUrl = new URL(part.path, new URL(firmwareSource.manifestPath, window.location.origin));
      setStatus('Downloading the current firmware…');
      const imageResponse = await fetch(imageUrl, { cache: 'no-store' });
      if (!imageResponse.ok || (imageResponse.headers.get('content-type') || '').includes('text/html')) {
        throw new Error('The firmware image is not available on this site yet. Please try again later.');
      }
      const firmware = new Uint8Array(await imageResponse.arrayBuffer());
      if (!firmware.length || firmware.length > firmwareSource.appPartitionBytes || firmware[0] !== 0xe9) {
        throw new Error('The published firmware image is invalid or does not fit Hairclip’s app partition.');
      }

      port = await portRequest;
      transport = new Transport(port);
      setStatus('Connecting to Hairclip and checking its chip…');
      const terminal: IEspLoaderTerminal = { clean: () => undefined, write: () => undefined, writeLine: () => undefined };
      const loader = new ESPLoader({ transport, baudrate: 460800, romBaudrate: 115200, terminal });
      await loader.main();
      if (loader.chip.CHIP_NAME !== firmwareSource.chipFamily) {
        throw new Error(`This updater is for an ESP32-S3. The connected chip is ${loader.chip.CHIP_NAME}.`);
      }
      setStatus('Hairclip found. Installing the app while preserving saved settings…');
      const options: FlashOptions = {
        fileArray: [{ data: toBinaryString(firmware), address: firmwareSource.appOffset }],
        flashMode: 'keep',
        flashFreq: 'keep',
        flashSize: 'keep',
        eraseAll: false,
        compress: true,
        reportProgress: (_fileIndex, written, total) => setProgress(total > 0 ? Math.min(100, Math.round(written / total * 100)) : 0),
      };
      await loader.writeFlash(options);
      setProgress(100);
      setStatus('Update installed. Restarting Hairclip…');
      await loader.after('hard_reset');
      setVersion(manifest.version);
      setPageState('success');
    } catch (error) {
      const message = userMessage(error);
      setFailure(message);
      setStatus('Hairclip was not updated.');
      setPageState('failure');
    } finally {
      try { await transport?.disconnect(); } catch { /* Port may already be closed by reset or unplug. */ }
      if (!transport && port?.readable) {
        try { await port.close(); } catch { /* Browser may have already released it. */ }
      }
    }
  };

  const canInstall = pageState === 'ready';
  return <SafeAreaView style={styles.safe}>
    <View style={styles.page}>
      <Pressable accessibilityRole="link" onPress={onBack} style={styles.back}><Text style={styles.backText}>← Back to Hairclip companion</Text></Pressable>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>HAIRCLIP MAINTENANCE</Text>
        <Text accessibilityRole="header" style={styles.title}>Update Hairclip</Text>
        <Text style={styles.copy}>Connect Hairclip to your laptop with a USB-C data cable, then keep it plugged in until the update completes.</Text>
        <View style={styles.steps}><Text style={styles.step}>1. Use a desktop or laptop with current Chrome or Microsoft Edge.</Text><Text style={styles.step}>2. Connect Hairclip directly by USB-C and close other serial tools.</Text><Text style={styles.step}>3. Choose the Hairclip USB device when your browser asks.</Text></View>

        {pageState === 'checking' && <View style={styles.notice}><ActivityIndicator color={INK} /><Text style={styles.noticeText}>Checking for a staged firmware image…</Text></View>}
        {pageState === 'insecure' && <View style={styles.notice}><Text style={styles.noticeTitle}>Secure connection required</Text><Text style={styles.noticeText}>USB flashing works only on a secure HTTPS site (or localhost during development). Open the deployed Hairclip site over HTTPS.</Text></View>}
        {pageState === 'unsupported' && <View style={styles.notice}><Text style={styles.noticeTitle}>This device or browser cannot flash Hairclip</Text><Text style={styles.noticeText}>This updater is for a laptop or desktop using current Chrome or Microsoft Edge with Web Serial support. Phones and tablets are not supported.</Text></View>}
        {pageState === 'unavailable' && <View style={styles.notice}><Text style={styles.noticeTitle}>Firmware update is not available yet</Text><Text style={styles.noticeText}>The current firmware image has not been staged on this site. Check again after the next release is published.</Text></View>}
        {(pageState === 'ready' || pageState === 'flashing' || pageState === 'failure' || pageState === 'success') && <View style={[styles.status, pageState === 'success' && styles.success, pageState === 'failure' && styles.failure]}>
          {pageState === 'flashing' && <><Text style={styles.statusTitle}>{status}</Text><View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: progress }} style={styles.progressTrack}><View style={[styles.progressFill, { width: `${progress}%` }]} /></View><Text style={styles.progressLabel}>{progress}%</Text></>}
          {pageState === 'ready' && <Text style={styles.statusText}>{status}</Text>}
          {pageState === 'success' && <><Text style={styles.statusTitle}>Hairclip is up to date ✓</Text><Text style={styles.statusText}>Firmware {version} installed. Your saved messages and settings were preserved.</Text></>}
          {pageState === 'failure' && <><Text style={styles.statusTitle}>Update could not finish</Text><Text style={styles.statusText}>{failure}</Text><Text style={styles.statusText}>Keep Hairclip connected, close other serial tools, then retry. If needed, unplug it for a few seconds and reconnect.</Text></>}
        </View>}

        {(pageState === 'ready' || pageState === 'failure') && <Pressable accessibilityRole="button" disabled={!canInstall && pageState !== 'failure'} onPress={() => void install()} style={[styles.primary, pageState === 'failure' && styles.retry]}><Text style={styles.primaryText}>{pageState === 'failure' ? 'Try again' : 'Install latest update'}</Text></Pressable>}
        {pageState === 'success' && <Pressable accessibilityRole="button" onPress={onBack} style={[styles.primary, styles.done]}><Text style={styles.primaryText}>Return to companion</Text></Pressable>}
        <Text style={styles.compatibility}>Laptop only · USB-C data cable · ESP32-S3 Hairclip · Secure HTTPS · Chrome or Edge with Web Serial</Text>
      </View>
      <Text style={styles.footer}>Keep this page open while Hairclip restarts.</Text>
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, minHeight: '100vh' as unknown as number, backgroundColor: '#f4edf5' },
  page: { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 28, paddingBottom: 40, gap: 16 },
  back: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center', paddingHorizontal: 4 }, backText: { color: '#514b60', fontFamily: 'ComicReliefBold', fontSize: 14, textDecorationLine: 'underline' },
  card: { gap: 18, padding: 24, borderRadius: 12, borderWidth: 1, borderColor: '#d7c8dd', backgroundColor: PAPER, shadowColor: '#554469', shadowOpacity: .12, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 3 },
  eyebrow: { color: '#806686', fontFamily: 'PressStart2P', fontSize: 9, lineHeight: 16, letterSpacing: .8 }, title: { color: INK, fontFamily: 'PressStart2P', fontSize: 21, lineHeight: 32 },
  copy: { color: INK, fontFamily: 'ComicRelief', fontSize: 16, lineHeight: 24 }, steps: { gap: 8, paddingVertical: 4 }, step: { color: MUTED, fontFamily: 'ComicRelief', fontSize: 14, lineHeight: 21 },
  notice: { gap: 8, padding: 16, borderRadius: 8, borderWidth: 1, borderColor: '#d7c8dd', backgroundColor: '#f1edf8' }, noticeTitle: { color: INK, fontFamily: 'ComicReliefBold', fontSize: 16 }, noticeText: { color: MUTED, fontFamily: 'ComicRelief', fontSize: 14, lineHeight: 21 },
  status: { gap: 10, padding: 16, borderRadius: 8, borderWidth: 1, borderColor: '#d7c8dd', backgroundColor: '#f1edf8' }, statusTitle: { color: INK, fontFamily: 'ComicReliefBold', fontSize: 16 }, statusText: { color: MUTED, fontFamily: 'ComicRelief', fontSize: 14, lineHeight: 21 }, success: { backgroundColor: '#e7f5eb', borderColor: '#9ac9ae' }, failure: { backgroundColor: '#fff0eb', borderColor: '#e5b6a8' },
  primary: { minHeight: 54, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 7, borderWidth: 1, borderColor: '#b7a700', backgroundColor: '#dece11' }, retry: { borderColor: '#c78e7e', backgroundColor: '#f2d4cb' }, done: { borderColor: '#77a489', backgroundColor: '#cce9d5' }, primaryText: { color: INK, fontFamily: 'ComicReliefBold', fontSize: 17 },
  progressTrack: { height: 12, overflow: 'hidden', borderRadius: 6, backgroundColor: '#d7c8dd' }, progressFill: { height: '100%', borderRadius: 6, backgroundColor: '#6c57ad' }, progressLabel: { color: MUTED, fontFamily: 'ComicReliefBold', fontSize: 13, textAlign: 'right' },
  compatibility: { color: MUTED, fontFamily: 'ComicRelief', fontSize: 12, lineHeight: 18, textAlign: 'center' }, footer: { color: MUTED, fontFamily: 'ComicRelief', fontSize: 13, textAlign: 'center' },
});
