import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';
import * as TaskManager from 'expo-task-manager';
import { estateDatabase } from '@neup/core/database/estate';
import { initializeMovementHistory, saveMovementHistory } from '@/data/movement-history';
import { syncMovementHistory } from '@/services/movement-history/sync';

const MOVEMENT_TASK = 'neup-estate-movement-history';
const DEVICE_ID_KEY = 'movement.deviceId';
const ACCOUNT_ID_KEY = 'movement.accountId';

type MovementTaskPayload = { locations?: Location.LocationObject[] };

// Make a RFC 4122 style UUID for local movement and device identifiers.
function createUuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
}

// Keep one stable device identifier for all locally collected movement samples.
async function getDeviceId() {
  let deviceId = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  if (!deviceId) {
    deviceId = createUuid();
    await SecureStore.setItemAsync(DEVICE_ID_KEY, deviceId);
  }
  return deviceId;
}

// Resolve the active owner profile and signed-in account while a background task runs.
async function getMovementIdentities() {
  const accountId = await SecureStore.getItemAsync(ACCOUNT_ID_KEY);
  const selectedOwnerId = await SecureStore.getItemAsync('account.workingProfileId');
  const selfAccount = estateDatabase.getFirstSync<{ accountId: string }>(
    'SELECT accountId FROM accounts WHERE isSelf = 1 ORDER BY loadedOn DESC LIMIT 1',
  );
  return { accountId: accountId || selfAccount?.accountId || null, ownerId: selectedOwnerId || accountId || selfAccount?.accountId || null };
}

// Persist each background GPS sample with available position and device diagnostics.
async function storeLocations(locations: Location.LocationObject[]) {
  initializeMovementHistory();
  const [{ accountId, ownerId }, deviceId, gpsEnabled] = await Promise.all([
    getMovementIdentities(),
    getDeviceId(),
    Location.hasServicesEnabledAsync().catch(() => false),
  ]);
  if (!accountId || !ownerId) return;

  for (const location of locations) {
    const { coords, timestamp, mocked } = location;
    const coordinates = `${coords.latitude.toFixed(6)},${coords.longitude.toFixed(6)}`;
    const positionalInfo = {
      accuracy: coords.accuracy,
      altitude: coords.altitude,
      altituteAccuracy: coords.altitudeAccuracy,
      heading: coords.heading,
    };
    const activity = coords.speed === null ? [] : [{ type: 'unknown', speed: coords.speed }];
    const deviceInfo = {
      battery_level: null,
      connection_method: null,
      connection_strength: null,
      wifi: null,
      gps_status: gpsEnabled,
      is_mocked: mocked ?? false,
    };
    saveMovementHistory({
      id: createUuid(),
      account_id: accountId,
      owner_id: ownerId,
      device_id: deviceId,
      coordinates,
      positional_info: JSON.stringify(positionalInfo),
      activity: JSON.stringify(activity),
      device_info: JSON.stringify(deviceInfo),
      recorded_at: new Date(timestamp).toISOString(),
    });
  }
  await syncMovementHistory(accountId);
}

// Register the OS task at module load so it can handle updates after app relaunch.
if (!TaskManager.isTaskDefined(MOVEMENT_TASK)) {
  TaskManager.defineTask<MovementTaskPayload>(MOVEMENT_TASK, async ({ data, error }) => {
    if (error) {
      console.warn('[movement] Background location task failed.', error.message);
      return;
    }
    try {
      await storeLocations(data?.locations ?? []);
    } catch (taskError) {
      console.warn('[movement] Unable to save a background location sample.', taskError);
    }
  });
}

// Start background location collection after the user grants both location permissions.
export async function startMovementTracking(accountId: string) {
  if (!await SecureStore.getItemAsync('auth_account')) {
    throw new Error('Sign in to your account before starting movement tracking.');
  }
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (foreground.status !== 'granted') throw new Error('Location permission is required to start movement tracking.');
  const background = await Location.requestBackgroundPermissionsAsync();
  if (background.status !== 'granted') throw new Error('Allow background location access to track movement while the app is closed.');

  initializeMovementHistory();
  await SecureStore.setItemAsync(ACCOUNT_ID_KEY, accountId);
  await getDeviceId();
  const alreadyStarted = await Location.hasStartedLocationUpdatesAsync(MOVEMENT_TASK);
  if (alreadyStarted) {
    await Location.stopLocationUpdatesAsync(MOVEMENT_TASK);
  }
  await Location.startLocationUpdatesAsync(MOVEMENT_TASK, {
    accuracy: Location.Accuracy.Balanced,
    distanceInterval: 5,
    timeInterval: 30_000,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Movement tracking is on',
      notificationBody: 'Your location is being saved on this device.',
      killServiceOnDestroy: false,
    },
  });
  void syncMovementHistory(accountId);
}

// Stop OS location updates and remove the active account reference from tracking state.
export async function stopMovementTracking() {
  if (await Location.hasStartedLocationUpdatesAsync(MOVEMENT_TASK)) {
    await Location.stopLocationUpdatesAsync(MOVEMENT_TASK);
  }
  await SecureStore.deleteItemAsync(ACCOUNT_ID_KEY);
}

// Report whether the operating system currently has the movement task registered.
export function isMovementTrackingActive() {
  return Location.hasStartedLocationUpdatesAsync(MOVEMENT_TASK);
}
