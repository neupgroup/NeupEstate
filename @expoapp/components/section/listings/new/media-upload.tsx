import { useRef, useState } from 'react';
import { ActivityIndicator, Animated, Image, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { BaseIcon } from '@/components/elements/base-icon';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';
import theme from '@base/theme.json';

type ListingPhoto = ListingCreationDraft['media'][number];

// Render photo actions, uploaded previews, and in-progress upload placeholders.
export default function ListingMediaUploadSection({ media, uploading, pendingPhotoCount, onCapture, onChoose, onRemove, onMove }: { media: ListingPhoto[]; uploading: boolean; pendingPhotoCount: number; onCapture: () => void; onChoose: () => void; onRemove: (index: number) => void; onMove: (fromIndex: number, toIndex: number) => void }) {
  return <View style={styles.photoGrid}>
    <Pressable accessibilityRole="button" accessibilityLabel="Capture a Photo" style={({ pressed }) => [styles.photoActionCard, pressed && styles.choicePressed]} onPress={onCapture}><View pointerEvents="none" style={styles.photoActionIcon}><BaseIcon name="camera" size={22} color="#173d35" /></View></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Upload an Image" style={({ pressed }) => [styles.photoActionCard, pressed && styles.choicePressed]} onPress={onChoose}><View pointerEvents="none" style={styles.photoActionIcon}><BaseIcon name="add" size={22} color="#173d35" /></View></Pressable>
    {media.map((photo, index) => <DraggablePhotoCard key={photo.resource} photo={photo} index={index} photoCount={media.length} onMove={onMove} onRemove={() => onRemove(index)} />)}
    {uploading && Array.from({ length: pendingPhotoCount }, (_, index) => <View key={`pending-photo-${index}`} style={[styles.photoCard, styles.pendingPhotoCard]}><ActivityIndicator color="#557d54" /></View>)}
  </View>;
}

// Render an uploaded photo that lifts on hold and reorders the media list as it moves.
function DraggablePhotoCard({ photo, index, photoCount, onRemove, onMove }: { photo: ListingPhoto; index: number; photoCount: number; onRemove: () => void; onMove: (fromIndex: number, toIndex: number) => void }) {
  const cardWidth = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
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
    onMoveShouldSetPanResponder: (_, gesture) => Math.max(Math.abs(gesture.dx), Math.abs(gesture.dy)) > 8,
    onPanResponderGrant: () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
      holdActive.current = true;
      dragResponderActive.current = true;
      setIsDragging(true);
      dragOriginIndex.current = currentProps.current.index;
      currentDragIndex.current = currentProps.current.index;
      dragPosition.setValue({ x: 0, y: 0 });
      Animated.spring(dragProgress, { toValue: 1, useNativeDriver: true, speed: 24, bounciness: 5 }).start();
    },
    onPanResponderMove: (_, gesture) => {
      dragPosition.setValue({ x: gesture.dx, y: gesture.dy });
      const cellStride = cardWidth.current + theme.spacing.space10;
      if (!cellStride) return;
      const gridShift = Math.round(gesture.dx / cellStride) + Math.round(gesture.dy / cellStride) * 3;
      const targetGridIndex = dragOriginIndex.current + 2 + gridShift;
      const targetPhotoIndex = Math.max(0, Math.min(currentProps.current.photoCount - 1, targetGridIndex - 2));
      if (targetPhotoIndex === currentDragIndex.current) return;
      currentProps.current.onMove(currentDragIndex.current, targetPhotoIndex);
      currentDragIndex.current = targetPhotoIndex;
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
    ]).start(() => { holdActive.current = false; dragResponderActive.current = false; setIsDragging(false); });
  }

  // Show hold feedback for a stationary press and clear it when the touch ends.
  function handleTouchStart() {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(() => {
      holdActive.current = true;
      setIsDragging(true);
      Animated.spring(dragProgress, { toValue: 1, useNativeDriver: true, speed: 24, bounciness: 5 }).start();
    }, 160);
  }

  // Restore the card after a stationary hold; the pan responder owns an active drag.
  function handleTouchEnd() {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    if (!holdActive.current || dragResponderActive.current) return;
    holdActive.current = false;
    Animated.spring(dragProgress, { toValue: 0, useNativeDriver: true, speed: 22, bounciness: 4 }).start(() => setIsDragging(false));
  }

  return <Animated.View style={[styles.photoCard, styles.draggablePhotoCard, isDragging && styles.photoCardDragging, { zIndex: isDragging ? 20 : 0, transform: [...dragPosition.getTranslateTransform(), { scale }] }]} onLayout={(event) => { cardWidth.current = event.nativeEvent.layout.width; }} onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd} onTouchCancel={handleTouchEnd} {...panResponder.panHandlers}>
    <Image source={{ uri: photo.resource }} style={styles.photoImage} />
    <View style={styles.photoCardActions}><Pressable accessibilityRole="button" accessibilityLabel={`Remove photo ${index + 1}`} style={styles.photoRemoveButton} onPress={onRemove}><SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={14} tintColor="#173d35" /></Pressable></View>
  </Animated.View>;
}

const styles = StyleSheet.create({
  photoGrid: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start', gap: theme.spacing.space10 },
  photoActionCard: { width: '31%', aspectRatio: 1, flexGrow: 0, flexShrink: 0, borderRadius: 12, borderWidth: 1, borderColor: '#dfe6e2', backgroundColor: '#f6f8f6', alignItems: 'center', justifyContent: 'center', padding: theme.spacing.space8 },
  photoActionIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#eaf2e3', alignItems: 'center', justifyContent: 'center', flexGrow: 0, flexShrink: 0 },
  choicePressed: { opacity: 0.72, transform: [{ scale: 0.97 }] },
  photoCard: { width: '31%', aspectRatio: 1, flexGrow: 0, flexShrink: 0, borderRadius: 12, backgroundColor: '#eaf0ec', borderWidth: 1, borderColor: '#dfe6e2' },
  draggablePhotoCard: { shadowColor: '#173d35', shadowOffset: { width: 0, height: 6 }, shadowRadius: 12 },
  photoCardDragging: { elevation: 12, borderWidth: 2, borderColor: '#658b4f', shadowOpacity: 0.28 },
  pendingPhotoCard: { alignItems: 'center', justifyContent: 'center' },
  photoImage: { width: '100%', height: '100%', borderRadius: 11 },
  photoCardActions: { position: 'absolute', top: theme.spacing.space6, right: theme.spacing.space6, alignItems: 'center' },
  photoRemoveButton: { width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' },
});
