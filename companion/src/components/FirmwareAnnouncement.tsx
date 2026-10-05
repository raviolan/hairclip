import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { canUseFirmwareUpdater } from '../firmware/flashCapability';
import { firmwareAnnouncement } from './firmware-announcement';

const DISMISSED_ID_KEY = 'hairclip:firmware-announcement-dismissed-id';
const INK = '#25233a';
const MUTED = '#716d80';

export function FirmwareAnnouncement({ ready, onUpdate }: { ready: boolean; onUpdate: () => void }) {
  const [storageChecked, setStorageChecked] = useState(false);
  const [storedDismissedId, setStoredDismissedId] = useState<string | null>(null);
  const [dismissedThisVisit, setDismissedThisVisit] = useState(false);
  const supported = canUseFirmwareUpdater();

  useEffect(() => {
    if (!ready || !firmwareAnnouncement.active) return;
    try {
      setStoredDismissedId(window.localStorage.getItem(DISMISSED_ID_KEY));
    } catch {
      setStoredDismissedId(null);
    }
    setStorageChecked(true);
  }, [ready]);

  const dismiss = () => {
    setDismissedThisVisit(true);
    try {
      window.localStorage.setItem(DISMISSED_ID_KEY, firmwareAnnouncement.id);
    } catch {
      // Keep the dismissal for this visit when browser storage is unavailable.
    }
  };

  const canShow = ready && firmwareAnnouncement.active && storageChecked &&
    !dismissedThisVisit && storedDismissedId !== firmwareAnnouncement.id;
  const primaryLabel = supported
    ? firmwareAnnouncement.primaryAction
    : 'Uppdatering kräver en dator';

  const handlePrimary = () => {
    dismiss();
    if (supported) onUpdate();
  };

  if (!canShow) return null;

  return <Modal
    visible
    transparent
    animationType="fade"
    onRequestClose={dismiss}
    statusBarTranslucent
  >
    <View style={styles.backdrop}>
      <ScrollView contentContainerStyle={styles.modalPosition}>
        <View
          role="dialog"
          aria-modal={true}
          accessibilityLabel={firmwareAnnouncement.heading}
          accessibilityViewIsModal
          style={styles.card}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Stäng uppdateringsmeddelandet"
            onPress={dismiss}
            hitSlop={10}
            style={styles.closeButton}
          >
            <Text style={styles.closeText}>×</Text>
          </Pressable>
          <Text accessibilityRole="header" style={styles.heading}>{firmwareAnnouncement.heading}</Text>
          <Text style={styles.body}>{firmwareAnnouncement.body}</Text>
          <Text style={styles.notesHeading}>Det här är nytt</Text>
          <View style={styles.notes}>
            {firmwareAnnouncement.releaseNotes.map((note, index) => <View key={index} style={styles.noteRow}>
              <Text style={styles.bullet}>•</Text>
              <Text style={styles.note}>{note}</Text>
            </View>)}
          </View>
          {!supported && <Text style={styles.computerNote}>För att installera uppdateringen behöver du en dator med Chrome eller Edge.</Text>}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={handlePrimary} style={styles.primaryButton}>
              <Text style={styles.primaryText}>{primaryLabel}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={dismiss} style={styles.secondaryButton}>
              <Text style={styles.secondaryText}>{firmwareAnnouncement.secondaryAction}</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', backgroundColor: 'rgba(37, 35, 58, 0.58)', padding: 18 },
  modalPosition: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 12 },
  card: { width: '100%', maxWidth: 520, position: 'relative', gap: 14, padding: 24, borderRadius: 14, borderWidth: 1, borderColor: '#d7c8dd', backgroundColor: '#fffdf8', shadowColor: '#171627', shadowOpacity: 0.24, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 14 },
  closeButton: { position: 'absolute', top: 9, right: 10, width: 38, height: 38, zIndex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: '#f1edf8' },
  closeText: { color: INK, fontSize: 28, lineHeight: 32 },
  heading: { paddingRight: 24, color: INK, fontFamily: 'ComicReliefBold', fontSize: 24, lineHeight: 31 },
  body: { color: MUTED, fontFamily: 'ComicRelief', fontSize: 16, lineHeight: 23 },
  notesHeading: { color: INK, fontFamily: 'ComicReliefBold', fontSize: 16 },
  notes: { gap: 7 },
  noteRow: { flexDirection: 'row', gap: 9 },
  bullet: { color: '#806686', fontSize: 18, lineHeight: 22 },
  note: { flex: 1, color: MUTED, fontFamily: 'ComicRelief', fontSize: 15, lineHeight: 22 },
  computerNote: { color: INK, fontFamily: 'ComicReliefBold', fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 2 },
  primaryButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 6, borderWidth: 1, borderColor: '#b7a700', backgroundColor: '#dece11' },
  primaryText: { color: INK, fontFamily: 'ComicReliefBold', fontSize: 15, textAlign: 'center' },
  secondaryButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 6, borderWidth: 1, borderColor: '#cbb8d0', backgroundColor: '#fffaf2' },
  secondaryText: { color: INK, fontFamily: 'ComicReliefBold', fontSize: 15 },
});
