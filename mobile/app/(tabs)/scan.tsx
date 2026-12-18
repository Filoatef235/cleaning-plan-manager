import { useRef, useState } from 'react';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Badge } from '../../src/components/Badge';
import { Button } from '../../src/components/Button';
import { EmptyState } from '../../src/components/States';
import { Surface } from '../../src/components/Surface';
import { Screen } from '../../src/components/Screen';
import { persistPhoto } from '../../src/lib/photo-files';
import type { ChecklistItem } from '../../src/lib/models';
import { radii, spacing, typeScale, type ThemeColors } from '../../src/theme/tokens';
import { useThemeStyles } from '../../src/providers/ThemeProvider';
import { useOfflineSync } from '../../src/hooks/useOfflineSync';
import { useAuth } from '../../src/providers/AuthProvider';

const checklistLabels = ['Surfaces cleaned', 'Floor cleaned', 'Supplies checked'];
type DraftScan = { scan_id: string; qr_token: string; scanned_at: string; roomLabel: string };

export default function ScanScreen() {
  const styles = useThemeStyles(makeStyles);
  const [permission, requestPermission] = useCameraPermissions();
  const [draft, setDraft] = useState<DraftScan | null>(null);
  const [checklist, setChecklist] = useState<ChecklistItem[]>(checklistLabels.map((item) => ({ item, clean: false })));
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const guard = useRef(false);
  const { session } = useAuth();
  const { queue, refreshItems } = useOfflineSync();

  function onBarcodeScanned(event: { data: string }) {
    if (guard.current || !event.data.trim()) return;
    guard.current = true;
    setDraft({ scan_id: Crypto.randomUUID(), qr_token: event.data.trim(), scanned_at: new Date().toISOString(), roomLabel: event.data.length > 32 ? 'QR code captured' : event.data });
    setMessage(null);
  }

  async function attachPhoto() {
    const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permissionResult.granted) { setMessage('Photo access is needed to attach a photo.'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsEditing: true });
    if (!result.canceled && result.assets[0]) setPhotoUri(result.assets[0].uri);
  }

  async function saveScan() {
    if (!draft || saving) return;
    if (!session?.user_id) { setMessage('Please sign in again before saving a scan.'); return; }
    setSaving(true);
    try {
      const storedPhoto = photoUri ? await persistPhoto(photoUri) : null;
      await queue.enqueue({ ...draft, user_id: session.user_id, checklist: checklist.filter((item) => item.clean), photo_uri: storedPhoto });
      await refreshItems();
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setMessage('Scan saved. It will sync when you’re online.');
      setDraft(null);
      setChecklist(checklistLabels.map((item) => ({ item, clean: false })));
      setPhotoUri(null);
      guard.current = false;
    } catch (issue) {
      setMessage(issue instanceof Error ? issue.message : 'Could not save this scan.');
    } finally { setSaving(false); }
  }

  function scanAnother() { setDraft(null); setMessage(null); guard.current = false; }

  if (!permission) return <Screen title="Scan a room" eyebrow="Room check-in"><EmptyState title="Checking camera access" detail="The camera is required to read a room QR code." /></Screen>;
  if (!permission.granted) return <Screen title="Scan a room" eyebrow="Room check-in"><Surface style={styles.permission}><Text style={styles.permissionTitle}>Camera permission needed</Text><Text style={styles.body}>Allow camera access so you can scan a room’s QR code.</Text><Button title="Allow camera" onPress={() => void requestPermission()} /><Button title="Open settings" variant="secondary" onPress={() => void Linking.openSettings()} /></Surface></Screen>;

  return <Screen title="Scan a room" eyebrow="Room check-in">
    {!draft ? <View style={styles.cameraFrame}><CameraView style={styles.camera} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={onBarcodeScanned} /><View pointerEvents="none" style={styles.overlay}><View style={styles.scanWindow} /><Text style={styles.scanHint}>Line up the room QR code</Text></View></View> : <Surface style={styles.captured}><Badge label="QR captured" tone="pending" /><Text style={styles.capturedTitle}>{draft.roomLabel}</Text><Text style={styles.body}>Scanned at {new Date(draft.scanned_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text></Surface>}
    {draft ? <>
      <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Cleaning checklist</Text><Text style={styles.optional}>Optional</Text></View>
      <Surface style={styles.checklist}>{checklist.map((item) => <Pressable key={item.item} accessibilityRole="checkbox" accessibilityState={{ checked: item.clean }} onPress={() => setChecklist((current) => current.map((entry) => entry.item === item.item ? { ...entry, clean: !entry.clean } : entry))} style={styles.checkRow}><View style={[styles.checkbox, item.clean && styles.checkboxChecked]}>{item.clean ? <Text style={styles.checkmark}>✓</Text> : null}</View><Text style={styles.checkText}>{item.item}</Text></Pressable>)}</Surface>
      <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Add a photo</Text><Text style={styles.optional}>Optional</Text></View>
      <Pressable accessibilityRole="button" onPress={() => void attachPhoto()} style={styles.photoButton}>{photoUri ? <><Image source={{ uri: photoUri }} style={styles.photoPreview} /><Text style={styles.photoLabel}>Change photo</Text></> : <><Text style={styles.photoPlus}>＋</Text><Text style={styles.photoLabel}>Choose from gallery</Text></>}</Pressable>
      <Button title="Save scan" loading={saving} onPress={() => void saveScan()} />
      <Button title="Cancel scan" variant="quiet" disabled={saving} onPress={scanAnother} />
    </> : <Text style={styles.body}>A scan records the room check-in. The scan is saved offline if your connection drops.</Text>}
    {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
  </Screen>;
}

function makeStyles(colors: ThemeColors) { return StyleSheet.create({ cameraFrame: { height: 360, overflow: 'hidden', borderRadius: radii.lg, backgroundColor: colors.ink }, camera: { flex: 1 }, overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: spacing.lg }, scanWindow: { width: 238, height: 238, borderWidth: 3, borderColor: colors.white, borderRadius: 26, backgroundColor: 'transparent' }, scanHint: { color: colors.white, fontSize: typeScale.sm, fontWeight: '700', textShadowColor: '#00000080', textShadowRadius: 8 }, captured: { padding: spacing.xl, alignItems: 'center', gap: spacing.sm }, capturedTitle: { color: colors.ink, fontWeight: '800', fontSize: typeScale.xl }, body: { color: colors.muted, textAlign: 'center', lineHeight: 22 }, permission: { padding: spacing.xl, alignItems: 'center', gap: spacing.md }, permissionTitle: { color: colors.ink, fontSize: typeScale.lg, fontWeight: '700' }, sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, sectionTitle: { color: colors.ink, fontSize: typeScale.md, fontWeight: '700' }, optional: { color: colors.muted, fontSize: typeScale.xs }, checklist: { paddingHorizontal: spacing.lg }, checkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, borderBottomWidth: 1, borderBottomColor: colors.border }, checkbox: { width: 23, height: 23, borderRadius: 7, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }, checkboxChecked: { borderColor: colors.tealStrong, backgroundColor: colors.tealStrong }, checkmark: { color: colors.white, fontSize: 14, fontWeight: '800' }, checkText: { color: colors.ink, fontSize: typeScale.sm }, photoButton: { minHeight: 82, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed', backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, overflow: 'hidden' }, photoPlus: { color: colors.teal, fontSize: 26 }, photoLabel: { color: colors.teal, fontWeight: '700', fontSize: typeScale.sm }, photoPreview: { width: '100%', height: 150 }, message: { color: colors.teal, textAlign: 'center', fontWeight: '600' } }); }
