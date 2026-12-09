import { useRef, useState } from 'react';
import { ActivityIndicator, Animated, Image, Modal, PanResponder, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Text } from '@neup/components/ui/text';
import { BaseIcon } from '@/components/elements/base-icon';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';
import theme from '@base/theme.json';

type ListingPhoto = ListingCreationDraft['media'][number];

// Render photo actions, uploaded previews, and in-progress upload placeholders.
export default function ListingMediaUploadSection({ media, uploading, pendingPhotoCount, onCapture, onChoose, onMove, onUpdateAlt, onDragStateChange }: { media: ListingPhoto[]; uploading: boolean; pendingPhotoCount: number; onCapture: () => void; onChoose: () => void; onMove: (fromIndex: number, toIndex: number) => void; onUpdateAlt: (index: number, alt: string) => void; onDragStateChange: (isDragging: boolean) => void }) {
  return <View style={styles.photoGrid}>
    <View style={styles.photoActionGroup}>
      <Pressable accessibilityRole="button" accessibilityLabel="Capture a Photo" style={({ pressed }) => [styles.photoActionCard, styles.firstPhotoActionCard, pressed && styles.choicePressed]} onPress={onCapture}><View pointerEvents="none" style={styles.photoActionIcon}><BaseIcon name="camera" size={22} color="#173d35" /></View><Text name="title3" style={styles.photoActionLabel}>Take a photo</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Upload an Image" style={({ pressed }) => [styles.photoActionCard, pressed && styles.choicePressed]} onPress={onChoose}><View pointerEvents="none" style={styles.photoActionIcon}><BaseIcon name="add" size={22} color="#173d35" /></View><Text name="title3" style={styles.photoActionLabel}>Add an image</Text></Pressable>
    </View>
    {media.length > 0 || (uploading && pendingPhotoCount > 0) ? <View style={styles.uploadedPhotoGroup}>
      {media.map((photo, index) => <DraggablePhotoCard key={photo.resource} photo={photo} index={index} photoCount={media.length} isFirst={index === 0} isLast={index === media.length - 1 && !(uploading && pendingPhotoCount > 0)} onMove={onMove} onUpdateAlt={(alt) => onUpdateAlt(index, alt)} onDragStateChange={onDragStateChange} />)}
      {uploading && Array.from({ length: pendingPhotoCount }, (_, index) => <View key={`pending-photo-${index}`} style={[styles.photoCard, index === pendingPhotoCount - 1 && styles.lastPhotoCard, styles.pendingPhotoCard]}><ActivityIndicator color="#557d54" /></View>)}
    </View> : null}
  </View>;
}

// Render an uploaded photo that lifts on hold and reorders the media list as it moves.
function DraggablePhotoCard({ photo, index, photoCount, isFirst, isLast, onMove, onUpdateAlt, onDragStateChange }: { photo: ListingPhoto; index: number; photoCount: number; isFirst: boolean; isLast: boolean; onMove: (fromIndex: number, toIndex: number) => void; onUpdateAlt: (alt: string) => void; onDragStateChange: (isDragging: boolean) => void }) {
  const cardWidth = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isCaptionSheetOpen, setIsCaptionSheetOpen] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdActive = useRef(false);
  const dragResponderActive = useRef(false);
  const currentProps = useRef({ index, photoCount, onMove });
  currentProps.current = { index, photoCount, onMove };
  const dragOriginIndex = useRef(index);
  const currentDragIndex = useRef(index);
  const dragPosition = useRef(new Animated.ValueXY()).current;
  const dragProgress = useRef(new Animated.Value(0)).current;
  const panResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => holdActive.current && Math.max(Math.abs(gesture.dx), Math.abs(gesture.dy)) > 2,
    onMoveShouldSetPanResponderCapture: (_, gesture) => holdActive.current && Math.max(Math.abs(gesture.dx), Math.abs(gesture.dy)) > 2,
    onPanResponderGrant: () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
      holdActive.current = true;
      dragResponderActive.current = true;
      onDragStateChange(true);
      setIsDragging(true);
      dragOriginIndex.current = currentProps.current.index;
      currentDragIndex.current = currentProps.current.index;
      dragPosition.setValue({ x: 0, y: 0 });
      Animated.spring(dragProgress, { toValue: 1, useNativeDriver: true, speed: 24, bounciness: 5 }).start();
    },
    onPanResponderMove: (_, gesture) => {
      const rowStride = cardWidth.current + theme.spacing.space10;
      if (!rowStride) {
        dragPosition.setValue({ x: gesture.dx, y: gesture.dy });
        return;
      }
      const targetPhotoIndex = Math.max(0, Math.min(currentProps.current.photoCount - 1, dragOriginIndex.current + Math.round(gesture.dy / rowStride)));
      if (targetPhotoIndex !== currentDragIndex.current) {
        currentProps.current.onMove(currentDragIndex.current, targetPhotoIndex);
        currentDragIndex.current = targetPhotoIndex;
      }
      const rowPositionChange = currentDragIndex.current - dragOriginIndex.current;
      dragPosition.setValue({ x: gesture.dx, y: gesture.dy - rowPositionChange * rowStride });
    },
    onPanResponderRelease: () => settleDrag(),
    onPanResponderTerminate: () => settleDrag(),
  })).current;

  const scale = dragProgress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });

  // Return the held photo to its grid position and clear its lifted appearance.
  function settleDrag() {
    dragPosition.flattenOffset();
    Animated.parallel([
      Animated.spring(dragPosition, { toValue: { x: 0, y: 0 }, useNativeDriver: true, speed: 22, bounciness: 4 }),
      Animated.spring(dragProgress, { toValue: 0, useNativeDriver: true, speed: 22, bounciness: 4 }),
    ]).start(() => { holdActive.current = false; dragResponderActive.current = false; setIsDragging(false); onDragStateChange(false); });
  }

  // Show hold feedback for a stationary press and clear it when the touch ends.
  function handleTouchStart() {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(() => {
      holdActive.current = true;
      setIsDragging(true);
      onDragStateChange(true);
      Animated.spring(dragProgress, { toValue: 1, useNativeDriver: true, speed: 24, bounciness: 5 }).start();
    }, 160);
  }

  // Restore the card after a stationary hold; the pan responder owns an active drag.
  function handleTouchEnd() {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    if (!holdActive.current || dragResponderActive.current) return;
    holdActive.current = false;
    Animated.spring(dragProgress, { toValue: 0, useNativeDriver: true, speed: 22, bounciness: 4 }).start(() => { setIsDragging(false); onDragStateChange(false); });
  }

  return <Animated.View style={[styles.photoCard, isFirst && styles.firstPhotoCard, !isLast && styles.dividedPhotoCard, isLast && styles.lastPhotoCard, styles.draggablePhotoCard, isDragging && styles.photoCardDragging, { zIndex: isDragging ? 20 : 0, transform: [...dragPosition.getTranslateTransform(), { scale }] }]} onLayout={(event) => { cardWidth.current = event.nativeEvent.layout.height; }} onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd} onTouchCancel={handleTouchEnd} {...panResponder.panHandlers}>
    <Image source={{ uri: photo.resource }} style={styles.photoImage} />
    <Pressable accessibilityRole="button" accessibilityLabel={`Add a caption for photo ${index + 1}`} style={styles.photoCaption} onPress={() => { if (!holdActive.current) setIsCaptionSheetOpen(true); }}><Text name="regular" style={styles.photoCaptionPrompt}>Click to add a caption for this image.</Text></Pressable>
    <Modal visible={isCaptionSheetOpen && !isDragging} transparent animationType="slide" onRequestClose={() => setIsCaptionSheetOpen(false)}>
      <View style={styles.captionModal}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close caption editor" style={styles.captionBackdrop} onPress={() => setIsCaptionSheetOpen(false)} />
        <View style={styles.captionSheet}>
          <View style={styles.captionSheetHandle} />
          <Text name="title3" style={styles.captionSheetTitle}>Edit image caption</Text>
          <TextInput accessibilityLabel={`Caption for photo ${index + 1}`} value={photo.alt ?? ''} onChangeText={onUpdateAlt} placeholder="Write a caption for this image" placeholderTextColor="#86958e" style={styles.captionSheetInput} multiline />
          <Pressable accessibilityRole="button" style={styles.captionDoneButton} onPress={() => setIsCaptionSheetOpen(false)}><Text name="title3" style={styles.captionDoneText}>Done</Text></Pressable>
        </View>
      </View>
    </Modal>
  </Animated.View>;
}

const styles = StyleSheet.create({
  photoGrid: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start', gap: theme.spacing.space10 },
  photoActionGroup: { width: '100%', overflow: 'hidden', borderRadius: 12, borderWidth: 1, borderColor: '#dfe6e2', backgroundColor: '#f6f8f6' },
  uploadedPhotoGroup: { width: '100%', borderRadius: 12, borderWidth: 1, borderColor: '#dfe6e2', backgroundColor: '#f6f8f6' },
  photoActionCard: { width: '100%', height: 68, flexDirection: 'row', gap: theme.spacing.space12, flexGrow: 0, flexShrink: 0, backgroundColor: '#f6f8f6', alignItems: 'center', justifyContent: 'flex-start', paddingHorizontal: theme.spacing.space12, paddingVertical: theme.spacing.space8 },
  firstPhotoActionCard: { borderBottomWidth: 1, borderBottomColor: '#cbd6d0' },
  photoActionIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#eaf2e3', alignItems: 'center', justifyContent: 'center', flexGrow: 0, flexShrink: 0 },
  photoActionLabel: { color: '#173d35' },
  choicePressed: { opacity: 0.72, transform: [{ scale: 0.97 }] },
  photoCard: { width: '100%', height: 88, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space12, padding: theme.spacing.space8, flexGrow: 0, flexShrink: 0, backgroundColor: '#f6f8f6' },
  firstPhotoCard: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  dividedPhotoCard: { borderBottomWidth: 1, borderBottomColor: '#cbd6d0' },
  lastPhotoCard: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  draggablePhotoCard: { shadowColor: '#173d35', shadowOffset: { width: 0, height: 6 }, shadowRadius: 12 },
  photoCardDragging: { elevation: 12, borderWidth: 2, borderColor: '#658b4f', shadowOpacity: 0.28 },
  pendingPhotoCard: { alignItems: 'center', justifyContent: 'center' },
  photoImage: { width: 72, height: 72, borderRadius: 8, backgroundColor: '#eaf0ec' },
  photoCaption: { flex: 1, justifyContent: 'center', paddingRight: 25 },
  photoCaptionPrompt: { color: '#86958e' },
  captionModal: { flex: 1, justifyContent: 'flex-end' },
  captionBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15,35,30,0.4)' },
  captionSheet: { padding: theme.spacing.space20, paddingBottom: theme.spacing.space30, borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: '#fff', gap: theme.spacing.space12 },
  captionSheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#cbd6d0', marginBottom: theme.spacing.space4 },
  captionSheetTitle: { color: '#173d35' },
  captionSheetInput: { minHeight: 96, borderWidth: 1, borderColor: '#dfe6e2', borderRadius: 12, padding: theme.spacing.space12, color: '#173d35', textAlignVertical: 'top' },
  captionDoneButton: { height: 48, borderRadius: 12, backgroundColor: '#173d35', alignItems: 'center', justifyContent: 'center' },
  captionDoneText: { color: '#fff' },
});
