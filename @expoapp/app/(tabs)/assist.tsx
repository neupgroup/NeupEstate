import { ActivityIndicator, Alert, Animated, PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useEffect, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { Text } from '@neup/components/ui/text';
import { AppButton as Button } from '@/components/elements/app-button';
import { useUserInfo } from '@neup/auth/auth';
import { getFirstName } from '@neup/auth/user-info';
import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import theme from '@base/theme.json';
import { logica } from '@neup/logica';
import type { AssistChat } from '@neup/logica/assist';
import { useAuthSession } from '@neup/auth/AuthSessionProvider';
const headingDescriptionGap = theme.spacing.headingDescriptionGap;

const soundParticles = [
  { direction: -1, offset: 140, top: 16, size: 7, duration: 1250, opacity: 0.46 },
  { direction: 1, offset: 144, top: 43, size: 5, duration: 1480, opacity: 0.38 },
  { direction: -1, offset: 151, top: 73, size: 6, duration: 1120, opacity: 0.42 },
  { direction: 1, offset: 138, top: 101, size: 8, duration: 1370, opacity: 0.36 },
  { direction: -1, offset: 146, top: 130, size: 5, duration: 1580, opacity: 0.44 },
];

/* Formats a conversation timestamp using the Nia history labels. */
function formatConversationTime(timestamp?: string): string | null {
  if (!timestamp) return null;
  const date = new Date(timestamp);
  const now = new Date();
  const elapsedMilliseconds = now.getTime() - date.getTime();
  if (!Number.isFinite(elapsedMilliseconds) || elapsedMilliseconds < 0) return null;

  const minutes = Math.floor(elapsedMilliseconds / 60000);
  if (elapsedMilliseconds < 60 * 60 * 1000) return `${Math.max(1, minutes)} minutes ago`;
  if (elapsedMilliseconds < 24 * 60 * 60 * 1000) {
    return `${Math.floor(elapsedMilliseconds / (60 * 60 * 1000))} hours ago`;
  }

  const calendarDay = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.floor((calendarDay(now) - calendarDay(date)) / (24 * 60 * 60 * 1000));
  if (days === 1) return 'yesterday';
  if (elapsedMilliseconds < 7 * 24 * 60 * 60 * 1000) return `${days} days ago`;
  if (elapsedMilliseconds < 6 * 7 * 24 * 60 * 60 * 1000) {
    const weeks = Math.floor(elapsedMilliseconds / (7 * 24 * 60 * 60 * 1000));
    return `${weeks} ${weeks === 1 ? 'week' : 'weeks'} ago`;
  }

  const months = (now.getFullYear() - date.getFullYear()) * 12 + now.getMonth() - date.getMonth();
  if (months < 12 && now.getFullYear() === date.getFullYear()) return `${months} months ago`;
  return `${date.getFullYear()} ${date.toLocaleString('en-US', { month: 'long' })}`;
}

export default function Assist() {
  const router = useRouter();
  const creatingConversation = useRef(false);
  const user = useUserInfo();
  const { token, authenticated, loading: authLoading } = useAuthSession();
  const name = getFirstName(user) || 'there';
  const arrowOffset = useRef(new Animated.Value(0)).current;
  const circleOffset = useRef(new Animated.Value(0)).current;
  const interactionY = useRef(new Animated.Value(0)).current;
  const interactionX = useRef(new Animated.Value(0)).current;
  const interactionTilt = useRef(new Animated.Value(0)).current;
  const circleWidth = useRef(256);
  const interactionAnimation = useRef<Animated.CompositeAnimation | null>(null);
  const micRotation = useRef(new Animated.Value(0)).current;
  const soundLevel = useRef(new Animated.Value(0)).current;
  const recordingColor = useRef(new Animated.Value(0)).current;
  const particlePhases = useRef(soundParticles.map(() => new Animated.Value(0))).current;
  const particleProgress = useRef(soundParticles.map(() => new Animated.Value(0))).current;
  const particleFade = useRef(new Animated.Value(1)).current;
  const idleParticleFade = useRef(new Animated.Value(1)).current;
  const particleModeRef = useRef<'idle' | 'recording' | 'returning'>('idle');
  const [particleMode, setParticleMode] = useState<'idle' | 'recording' | 'returning'>('idle');
  const volumeBucketRef = useRef(0);
  const [volumeBucket, setVolumeBucket] = useState(0);
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const recorderState = useAudioRecorderState(recorder, 100);
  const recordingStartCue = useAudioPlayer(require('../../assets/audio/recording-start.wav'));
  const recordingStopCue = useAudioPlayer(require('../../assets/audio/recording-stop.wav'));
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [conversations, setConversations] = useState<AssistChat[]>([]);
  useEffect(() => {
    let mounted = true;
    const loadConversations = async () => {
      try {
        if (authLoading || !authenticated || !token) return;
        const response = await logica.assist({ authAccountToken: token }).chats.get({ limit: 50, offset: 0 });
        if (mounted && response.ok) setConversations(response.body.chats ?? []);
      } catch (error) {
      }
    };
    void loadConversations();
    const poll = setInterval(() => void loadConversations(), 10000);
    return () => {
      mounted = false;
      clearInterval(poll);
    };
  }, [authLoading, authenticated, token]);
  const openMessage = async (mode?: 'closedInOneApp', applicationId?: string, title?: string) => {
    if (creatingConversation.current) return;
    creatingConversation.current = true;
    try {
      if (!authenticated || !token) throw new Error('Sign in to use Nia.');
      const assist = logica.assist({ authAccountToken: token });
      const response = mode
        ? await assist.chat(mode).details({ apps: applicationId ? [applicationId] : [], title }).new()
        : await assist.chats.create();
      if (!response.ok || !response.body.id) {
        throw new Error(response.body?.error || `Unable to start a conversation (HTTP ${response.status}).`);
      }
      router.push({ pathname: '/assist/new', params: { chatId: response.body.id } });
    } catch (error) {
      Alert.alert('Nia is unavailable', 'We could not start a new conversation. Please try again.');
    } finally {
      creatingConversation.current = false;
    }
  };
  const playRecordingCue = async (player: typeof recordingStartCue) => {
    try {
      await player.seekTo(0);
      player.play();
    } catch (error) {
    }
  };
  const playTouchMotion = () => {
    interactionAnimation.current?.stop();
    interactionY.setValue(0);
    interactionX.setValue(0);
    interactionTilt.setValue(0);
    const side = 1;
    const cycles = 2 + Math.floor(Math.random() * 3);
    const beats: Animated.CompositeAnimation[] = [];
    for (let index = 0; index < cycles; index++) {
      beats.push(Animated.parallel([
        Animated.timing(interactionY, { toValue: 5 + Math.random() * 4, duration: 100 + Math.random() * 45, useNativeDriver: true }),
        Animated.timing(interactionX, { toValue: side * (2 + Math.random() * 3), duration: 100 + Math.random() * 45, useNativeDriver: true }),
        Animated.timing(interactionTilt, { toValue: side * (1 + Math.random() * 1.5), duration: 100 + Math.random() * 45, useNativeDriver: true }),
      ]));
      beats.push(Animated.parallel([
        Animated.timing(interactionY, { toValue: -2 - Math.random() * 3, duration: 105 + Math.random() * 45, useNativeDriver: true }),
        Animated.timing(interactionX, { toValue: -side * Math.random() * 2, duration: 105 + Math.random() * 45, useNativeDriver: true }),
        Animated.timing(interactionTilt, { toValue: -side * Math.random(), duration: 105 + Math.random() * 45, useNativeDriver: true }),
      ]));
    }
    beats.push(Animated.parallel([
      Animated.timing(interactionY, { toValue: 0, duration: 180, useNativeDriver: true }),
      Animated.timing(interactionX, { toValue: 0, duration: 180, useNativeDriver: true }),
      Animated.timing(interactionTilt, { toValue: 0, duration: 180, useNativeDriver: true }),
    ]));
    interactionAnimation.current = Animated.sequence(beats);
    interactionAnimation.current.start(({ finished }) => {
      if (finished) {
        interactionY.setValue(0);
        interactionX.setValue(0);
        interactionTilt.setValue(0);
        interactionAnimation.current = null;
      }
    });
  };
  const swipeHandlers = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => gesture.dy < -8,
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dy < -45 || gesture.vy < -0.5) openMessage();
    },
  })).current;

  useEffect(() => {
    const wobble = Animated.loop(Animated.sequence([
      Animated.timing(arrowOffset, { toValue: -7, duration: 420, useNativeDriver: true }),
      Animated.timing(arrowOffset, { toValue: 0, duration: 420, useNativeDriver: true }),
    ]));
    wobble.start();
    return () => wobble.stop();
  }, [arrowOffset]);

  useEffect(() => {
    const circleWobble = Animated.loop(Animated.sequence([
      Animated.timing(circleOffset, { toValue: -4, duration: 700, useNativeDriver: true }),
      Animated.timing(circleOffset, { toValue: 0, duration: 700, useNativeDriver: true }),
    ]));
    const micWobble = Animated.loop(Animated.sequence([
      Animated.timing(micRotation, { toValue: 1, duration: 650, useNativeDriver: true }),
      Animated.timing(micRotation, { toValue: -1, duration: 650, useNativeDriver: true }),
    ]));
    circleWobble.start();
    micWobble.start();
    return () => { circleWobble.stop(); micWobble.stop(); };
  }, [circleOffset, micRotation]);

  useEffect(() => {
    const meter = recorderState.isRecording && typeof recorderState.metering === 'number'
      ? Math.max(0, Math.min(1, (recorderState.metering + 55) / 45))
      : 0;
    const response = Animated.timing(soundLevel, { toValue: meter, duration: 130, useNativeDriver: true });
    response.start();
    return () => response.stop();
  }, [recorderState.isRecording, recorderState.metering, soundLevel]);

  useEffect(() => {
    const meter = recorderState.isRecording && typeof recorderState.metering === 'number'
      ? Math.max(0, Math.min(1, (recorderState.metering + 55) / 45))
      : 0;
    const current = volumeBucketRef.current;
    let next = current;
    if (meter > (current + 1) / 3 + 0.08) next = Math.min(2, current + 1);
    else if (meter < current / 3 - 0.08) next = Math.max(0, current - 1);
    if (next !== current) {
      volumeBucketRef.current = next;
      setVolumeBucket(next);
    }
  }, [recorderState.isRecording, recorderState.metering]);

  useEffect(() => {
    const idleLoops = particlePhases.map((phase, index) => Animated.loop(Animated.sequence([
      Animated.timing(phase, { toValue: 1, duration: soundParticles[index].duration / 2, useNativeDriver: true }),
      Animated.timing(phase, { toValue: 0, duration: soundParticles[index].duration / 2, useNativeDriver: true }),
    ])));
    idleLoops.forEach((loop) => loop.start());
    return () => idleLoops.forEach((loop) => loop.stop());
  }, [particlePhases]);

  useEffect(() => {
    if (recorderState.isRecording) {
      particleModeRef.current = 'recording';
      setParticleMode('recording');
      particleFade.stopAnimation();
      particleFade.setValue(1);
      idleParticleFade.stopAnimation();
      idleParticleFade.setValue(0);
      return;
    }

    if (particleModeRef.current !== 'recording') return;
    particleModeRef.current = 'returning';
    setParticleMode('returning');
    const returnToCenter = Animated.parallel([
      ...particleProgress.map((progress) => Animated.timing(progress, { toValue: 0, duration: 520, useNativeDriver: true })),
      Animated.timing(particleFade, { toValue: 0, duration: 520, useNativeDriver: true }),
    ]);
    returnToCenter.start(({ finished }) => {
      if (!finished) return;
      particleModeRef.current = 'idle';
      setParticleMode('idle');
      Animated.timing(idleParticleFade, { toValue: 1, duration: 420, useNativeDriver: true }).start();
    });
    return () => returnToCenter.stop();
  }, [idleParticleFade, particleFade, particleProgress, recorderState.isRecording]);

  useEffect(() => {
    if (!recorderState.isRecording || particleMode !== 'recording') return;
    const duration = [900, 620, 390][volumeBucket];
    const travelLoops = particleProgress.map((progress, index) => Animated.loop(Animated.sequence([
      Animated.delay(index * 90),
      Animated.timing(progress, { toValue: 1, duration, useNativeDriver: true }),
      Animated.timing(progress, { toValue: 0, duration: 1, useNativeDriver: true }),
    ])));
    travelLoops.forEach((loop) => loop.start());
    return () => travelLoops.forEach((loop) => loop.stop());
  }, [particleMode, particleProgress, recorderState.isRecording, volumeBucket]);

  useEffect(() => {
    const transition = Animated.timing(recordingColor, {
      toValue: recorderState.isRecording ? 1 : 0,
      duration: 1000,
      useNativeDriver: false,
    });
    transition.start();
    return () => transition.stop();
  }, [recorderState.isRecording, recordingColor]);

  const toggleRecording = async () => {
    if (recordingBusy) return;
    setRecordingBusy(true);
    try {
      if (recorderState.isRecording) {
        await recorder.stop();
        await setAudioModeAsync({ allowsRecording: false });
        void playRecordingCue(recordingStopCue);
        return;
      }
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Microphone access needed', 'Allow microphone access to record a voice message for Nia.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      void playRecordingCue(recordingStartCue);
    } catch (error) {
      Alert.alert('Unable to record', 'Please try recording again.');
    } finally {
      setRecordingBusy(false);
    }
  };

  const micTilt = micRotation.interpolate({ inputRange: [-1, 1], outputRange: ['-4deg', '4deg'] });
  const outerScale = soundLevel.interpolate({ inputRange: [0, 1], outputRange: [1, 1.045] });
  const innerScale = soundLevel.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] });
  const micScale = soundLevel.interpolate({ inputRange: [0, 1], outputRange: [1, 1.32] });
  const outerColor = recordingColor.interpolate({ inputRange: [0, 1], outputRange: ['#e5e8e6', '#e1ebe3'] });
  const innerColor = recordingColor.interpolate({ inputRange: [0, 1], outputRange: ['#ffffff', '#f0f6f1'] });
  const micColor = recordingColor.interpolate({ inputRange: [0, 1], outputRange: ['#42604b', '#719064'] });
  const audioShake = Animated.multiply(soundLevel, micRotation);
  const circleShake = Animated.multiply(audioShake, 2.5);
  const micShake = Animated.multiply(audioShake, 5);

  return (
    <View style={s.page}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <Text name="title">How can I assist you, {name}?</Text>
        <Text name="regular" style={s.intro}>I am your Nia, your personal assistant, ready to help you on the go!</Text>
        <View style={s.talkArea}>
          <View pointerEvents="none" style={s.particleLayer}>
            {soundParticles.map((particle, index) => {
              const phase = particlePhases[index];
              const progress = particleProgress[index];
              const idleX = phase.interpolate({ inputRange: [0, 1], outputRange: [particle.direction * (particle.offset - 8), particle.direction * (particle.offset + 8)] });
              const travelX = progress.interpolate({ inputRange: [0, 1], outputRange: [0, particle.direction * 190] });
              const audioOpacity = soundLevel.interpolate({ inputRange: [0, 1], outputRange: [0.24, 0.5] });
              const idleOpacity = idleParticleFade.interpolate({ inputRange: [0, 1], outputRange: [0, particle.opacity] });
              const opacity = particleMode === 'recording' ? audioOpacity : particleMode === 'returning' ? particleFade.interpolate({ inputRange: [0, 1], outputRange: [0, particle.opacity] }) : idleOpacity;
              const translateX = particleMode === 'idle' ? idleX : travelX;
              return <Animated.View key={`sound-particle-${index}`} style={[s.particle, { width: particle.size, height: particle.size, top: particle.top, opacity, transform: [{ translateX }] }]} />;
            })}
          </View>
          <Pressable style={s.circlePressable} onPressIn={playTouchMotion} onHoverIn={playTouchMotion} onPress={() => void toggleRecording()} accessibilityRole="button" accessibilityLabel={recorderState.isRecording ? 'Stop voice recording' : 'Start voice recording'} disabled={recordingBusy}>
            <Animated.View style={[s.outerMotion, { transform: [{ translateY: Animated.add(circleOffset, interactionY) }, { translateX: Animated.add(circleShake, interactionX) }, { rotate: interactionTilt.interpolate({ inputRange: [-4, 4], outputRange: ['-4deg', '4deg'] }) }, { scale: outerScale }] }]}>
              <Animated.View style={[s.outerCircle, { backgroundColor: outerColor }]}>
                <Animated.View style={[s.innerMotion, { transform: [{ translateY: Animated.multiply(circleOffset, -0.55) }, { scale: innerScale }] }]}>
                  <Animated.View style={[s.innerCircle, { backgroundColor: innerColor }]}>
                    <Animated.View style={[s.micMotion, { transform: [{ rotate: micTilt }, { translateX: micShake }, { scale: micScale }] }]}>
                      <View style={s.micIcon}>
                        {recordingBusy ? <ActivityIndicator color="#42604b" /> : <><Animated.View style={[s.micStem, { backgroundColor: micColor }]} /><Animated.View style={[s.micBase, { borderColor: micColor }]} /></>}
                      </View>
                    </Animated.View>
                  </Animated.View>
                </Animated.View>
              </Animated.View>
            </Animated.View>
          </Pressable>
          {recorderState.isRecording && <Text name="caption" style={s.recordingStatus}>Recording · tap the mic to stop</Text>}
        </View>
        <View style={s.messageHint} {...swipeHandlers.panHandlers}>
          <Button variant="plain" style={s.messageHintButton} onPress={() => void openMessage()} accessibilityLabel="Write a message to Nia">
            <Text name="regular" style={s.hintText}>Write a message to Nia</Text>
          </Button>
        </View>
        <View style={s.messageHint}>
          <Button variant="outlined" style={s.messageHintButton} onPress={() => void openMessage('closedInOneApp', '61d0b9e7-7e01-435f-8812-19434fe6e552', 'Talk to Nia about my Preferences')}>
            <Text name="regular" style={s.hintText}>Talk to Nia about my Preferences</Text>
          </Button>
        </View>
        <View style={s.conversationSection}>
          <View style={s.conversationHeader}>
            <View>
              <Text name="title3">Your conversations</Text>
              <Text name="caption" style={s.conversationCount}>{conversations.length} saved</Text>
            </View>
          </View>
          {conversations.length === 0
            ? <Text name="regular" style={s.emptyConversations}>Your conversations will appear here.</Text>
            : conversations.map((conversation) => (
              <Button key={conversation.id} variant="plain" style={s.conversationCard} onPress={() => router.push({ pathname: '/assist/message', params: { chatId: conversation.id } })}>
                <View style={s.conversationDot} />
                <View style={s.conversationCopy}>
                  <Text name="regular" numberOfLines={1} style={s.conversationTitle}>{conversation.title || 'Conversation'}</Text>
                  {formatConversationTime(conversation.lastUpdated) && <Text name="caption" style={s.conversationDate}>{formatConversationTime(conversation.lastUpdated)}</Text>}
                </View>
                <Text name="caption" style={s.conversationArrow}>›</Text>
              </Button>
            ))}
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#ffffff' },
  header: { paddingHorizontal: theme.spacing.space20, paddingTop: theme.spacing.space20, paddingBottom: theme.spacing.space16, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space14 },
  content: { flexGrow: 1, paddingHorizontal: theme.spacing.space20, paddingTop: theme.spacing.space76, paddingBottom: theme.spacing.space24, overflow: 'visible' },
  intro: { color: '#70817c', marginTop: headingDescriptionGap },
  talkArea: { alignItems: 'center', marginTop: theme.spacing.space20, paddingVertical: theme.spacing.space28, overflow: 'visible' },
  particleLayer: { position: 'absolute', width: 360, height: 160, left: '50%', marginLeft: theme.spacing.spaceNeg180, top: 104, overflow: 'visible', zIndex: 0 },
  particle: { position: 'absolute', left: 177, borderRadius: 99, backgroundColor: '#71877d' },
  circlePressable: { alignSelf: 'center', overflow: 'visible' },
  outerMotion: { alignItems: 'center', justifyContent: 'center' },
  outerCircle: { width: 256, height: 256, padding: theme.spacing.space16, borderRadius: 128, alignItems: 'center', justifyContent: 'center', shadowColor: '#173d35', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.16, shadowRadius: 18, elevation: 10 },
  innerMotion: { alignItems: 'center', justifyContent: 'center' },
  innerCircle: { width: 158, height: 158, borderRadius: 79, alignItems: 'center', justifyContent: 'center', shadowColor: '#173d35', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.2, shadowRadius: 10, elevation: 6 },
  micMotion: { alignItems: 'center', justifyContent: 'center' },
  micIcon: { width: 42, height: 52, alignItems: 'center', justifyContent: 'flex-start' },
  micStem: { width: 18, height: 30, borderRadius: 10, backgroundColor: '#42604b' },
  micBase: { width: 32, height: 15, marginTop: theme.spacing.spaceNeg2, borderBottomWidth: 3, borderLeftWidth: 3, borderRightWidth: 3, borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  recordingStatus: { color: '#42604b', marginTop: theme.spacing.space16 },
  messageHint: { paddingHorizontal: theme.spacing.space20, paddingTop: theme.spacing.space10, paddingBottom: theme.spacing.space18 },
  messageHintButton: { minHeight: 56, alignItems: 'stretch', justifyContent: 'center', paddingHorizontal: theme.spacing.space18, borderRadius: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: '#d7e1dc' },
  hintText: { width: '100%', color: '#9aa6a2', textAlign: 'left', alignSelf: 'stretch', textAlignVertical: 'center' },
  conversationSection: { marginTop: theme.spacing.space12, gap: theme.spacing.space10 },
  conversationHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: theme.spacing.space2 },
  conversationCount: { color: '#8a9892', marginTop: theme.spacing.space2 },
  emptyConversations: { color: '#8a9892', paddingVertical: theme.spacing.space12 },
  conversationCard: { minHeight: 62, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: theme.spacing.space12, paddingHorizontal: theme.spacing.space14, paddingVertical: theme.spacing.space10, borderRadius: 14, backgroundColor: '#f5f8f5', borderWidth: 1, borderColor: '#e3ebe6' },
  conversationDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#71877d' },
  conversationCopy: { flex: 1, alignItems: 'flex-start', gap: theme.spacing.space2 },
  conversationTitle: { color: '#173d35' },
  conversationDate: { color: '#8a9892' },
  conversationArrow: { color: '#70817c', fontSize: 22 },
});
