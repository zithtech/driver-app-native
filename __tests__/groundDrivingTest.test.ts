jest.mock('@react-native-async-storage/async-storage', () => ({
  setItem: jest.fn(async () => {}),
  getItem: jest.fn(async () => null),
  removeItem: jest.fn(async () => {}),
  clear: jest.fn(async () => {}),
}));

jest.mock('react-native-geolocation-service', () => ({
  watchPosition: jest.fn(() => 1),
  clearWatch: jest.fn(),
  getCurrentPosition: jest.fn(),
}));

jest.mock('react-native', () => ({
  Platform: { OS: 'android', select: (obj: any) => obj.android },
  NativeModules: { DualCameraModule: {} },
  NativeEventEmitter: jest.fn().mockImplementation(() => ({
    addListener: jest.fn(() => ({ remove: jest.fn() })),
    listenerCount: jest.fn(() => 0),
  })),
  requireNativeComponent: jest.fn(() => 'DualCameraPreview'),
}));

import {
  generateEmptyGroundCourse,
  projectGroundOffset,
} from '../src/services/GroundCourseGenerator';
import DrivingTelemetryService from '../src/services/DrivingTelemetryService';
import { getRestoredRoutes } from '../src/utils/onboardingNavigation';
import {
  DrivingTestIntro_Nav,
  MountCalibration_Nav,
  NearbyGroundSelection_Nav,
} from '../src/Navigations/navigations';

describe('GroundCourseGenerator', () => {
  it('generates 5-step empty ground circuit inside footprint across rotations', () => {
    const headings = [0, 90, 180, 270];
    headings.forEach((headingDeg) => {
      const course = generateEmptyGroundCourse({
        centerLat: 13.0827,
        centerLng: 80.2707,
        headingDeg,
        footprintSize: 'STANDARD',
      });

      expect(course.checkpoints).toHaveLength(5);
      expect(course.checkpoints.map((c) => c.checkpointType)).toEqual([
        'START_LAUNCH',
        'STRAIGHT_BRAKE',
        'ROUND_LOOP',
        'REVERSE_PARK',
        'FINAL_PARK',
      ]);
      expect(course.checkpoints[2].arcGates).toHaveLength(3);
      expect(course.checkpoints[3].preStopZone).toBeDefined();
      expect(course.optionalCones).toHaveLength(4);
      expect(course.footprintPolygon).toHaveLength(4);
      expect(course.reverseBayPolygon).toHaveLength(4);

      // Every checkpoint must remain inside the ground geofence
      course.checkpoints.forEach((cp) => {
        const dist = DrivingTelemetryService.calculateDistanceMeters(
          course.groundCenter.latitude,
          course.groundCenter.longitude,
          cp.latitude,
          cp.longitude
        );
        expect(dist).toBeLessThan(course.geofenceMaxAllowedRadiusMeters);
        expect(cp.voicePromptEn).toBeTruthy();
        expect(cp.voicePromptTa).toBeTruthy();
        expect(cp.voicePromptHi).toBeTruthy();
      });
    });
  });

  it('scales compact course smaller than standard course', () => {
    const std = generateEmptyGroundCourse({
      centerLat: 11.0168,
      centerLng: 76.9558,
      footprintSize: 'STANDARD',
    });
    const compact = generateEmptyGroundCourse({
      centerLat: 11.0168,
      centerLng: 76.9558,
      footprintSize: 'COMPACT',
    });

    expect(compact.footprintLengthMeters).toBeLessThan(std.footprintLengthMeters);
    expect(compact.footprintWidthMeters).toBeLessThan(std.footprintWidthMeters);
    expect(compact.geofenceRadiusMeters).toBeLessThan(std.geofenceRadiusMeters);
  });

  it('projects directional meter offsets accurately', () => {
    const north = projectGroundOffset(13.0, 80.0, 0, 20, 0);
    expect(north.latitude).toBeGreaterThan(13.0);
    expect(Math.abs(north.longitude - 80.0)).toBeLessThan(1e-6);

    const east = projectGroundOffset(13.0, 80.0, 90, 20, 0);
    expect(east.longitude).toBeGreaterThan(80.0);
    expect(Math.abs(east.latitude - 13.0)).toBeLessThan(1e-6);
  });
});

describe('DrivingTelemetryService (Empty Ground Step Flow)', () => {
  const course = generateEmptyGroundCourse({
    centerLat: 13.0827,
    centerLng: 80.2707,
    headingDeg: 0,
    footprintSize: 'STANDARD',
  });

  beforeEach(() => {
    DrivingTelemetryService.setGroundConfig(
      {
        centerLat: course.groundCenter.latitude,
        centerLng: course.groundCenter.longitude,
        geofenceMaxRadiusMeters: course.geofenceMaxAllowedRadiusMeters,
        hardSpeedLimitKmh: 25,
      },
      { pitchDeg: 78, rollDeg: 0 }
    );
    DrivingTelemetryService.setRouteCheckpoints(course.checkpoints);
  });

  it('rejects poor GPS points (> 20m accuracy) and flags mock GPS', () => {
    const cp1 = course.checkpoints[0];
    DrivingTelemetryService.processPoint({
      timestamp: 1000,
      latitude: cp1.latitude,
      longitude: cp1.longitude,
      speedKmh: 10,
      heading: 0,
      accuracy: 35,
      isMockLocation: true,
    });

    expect(DrivingTelemetryService.getCurrentCheckpoint()?.id).toBe('ground_step_1_start');
    const types = DrivingTelemetryService.getEventLogs().map((e) => e.type);
    expect(types).toContain('GPS_ACCURACY_POOR');
    expect(types).toContain('MOCK_GPS_DETECTED');
  });

  it('enforces full 5-step sequence including Round arc gates, dwell holds, and Reverse sub-phases', () => {
    const completedIds: string[] = [];
    const unsub = DrivingTelemetryService.onCheckpointReached((cp) => {
      completedIds.push(cp.id);
    });

    let t = 10000;
    const feed = (lat: number, lng: number, speedKmh: number, dtMs = 1000) => {
      t += dtMs;
      // Feed twice to ensure exponential smoother converges cleanly within 5m target radius
      for (let i = 0; i < 4; i++) {
        DrivingTelemetryService.processPoint({
          timestamp: t + i * 250,
          latitude: lat,
          longitude: lng,
          speedKmh,
          heading: 0,
          accuracy: 3,
        });
      }
      t += 1000;
    };

    const [cp1, cp2, cp3, cp4, cp5] = course.checkpoints;

    // Step 1: Start Gate
    feed(cp1.latitude, cp1.longitude, 12);
    expect(completedIds).toEqual(['ground_step_1_start']);

    // Step 2: Straight & Brake (3s dwell)
    feed(cp2.latitude, cp2.longitude, 16);
    expect(completedIds).toEqual(['ground_step_1_start']); // Must hold 0 km/h for 3s!
    feed(cp2.latitude, cp2.longitude, 0);
    t += 3200;
    feed(cp2.latitude, cp2.longitude, 0);
    expect(completedIds).toContain('ground_step_2_brake');

    // Step 3: Try skipping straight to Round exit without arc gates -> should NOT complete!
    feed(cp3.latitude, cp3.longitude, 12);
    expect(completedIds).not.toContain('ground_step_3_round');

    // Now drive through all 3 Round arc gates in order, then exit
    cp3.arcGates!.forEach((g) => feed(g.latitude, g.longitude, 12));
    feed(cp3.latitude, cp3.longitude, 12);
    expect(completedIds).toContain('ground_step_3_round');

    // Step 4A: Pull past align zone + 2s stop
    feed(cp4.preStopZone!.latitude, cp4.preStopZone!.longitude, 0);
    t += 2200;
    feed(cp4.preStopZone!.latitude, cp4.preStopZone!.longitude, 0);
    expect(DrivingTelemetryService.getStepFlowStatus().reverseSubPhase).toBe('REVERSE_TO_BAY');

    // Step 4B: Reverse into bay -> verify rolling resets hold, then complete 5s hold
    feed(cp4.latitude, cp4.longitude, 0);
    feed(cp4.latitude, cp4.longitude, 4); // rolled before 5s!
    expect(completedIds).not.toContain('ground_step_4_reverse');
    feed(cp4.latitude, cp4.longitude, 0);
    t += 5200;
    feed(cp4.latitude, cp4.longitude, 0);
    expect(completedIds).toContain('ground_step_4_reverse');

    // Step 5: Final Safe Park (3s hold)
    feed(cp5.latitude, cp5.longitude, 0);
    t += 3200;
    feed(cp5.latitude, cp5.longitude, 0);

    expect(completedIds).toEqual([
      'ground_step_1_start',
      'ground_step_2_brake',
      'ground_step_3_round',
      'ground_step_4_reverse',
      'ground_step_5_final',
    ]);
    expect(DrivingTelemetryService.getTotalDistanceMeters()).toBeGreaterThan(20);
    unsub();
  });

  it('flags OUT_OF_GROUND and IMU MOUNT_MOVED / SHARP_TURN events', () => {
    const farPoint = projectGroundOffset(
      course.groundCenter.latitude,
      course.groundCenter.longitude,
      0,
      90,
      0
    );
    DrivingTelemetryService.processPoint({
      timestamp: 50000,
      latitude: farPoint.latitude,
      longitude: farPoint.longitude,
      speedKmh: 15,
      heading: 0,
      accuracy: 4,
    });

    DrivingTelemetryService.ingestImuSample({
      accelX: 0.2,
      accelY: 9.2,
      accelZ: 1.1,
      gyroX: 0,
      gyroY: 0,
      gyroZ: 1.05,
      pitchDeg: 40,
      rollDeg: 2,
      timestamp: 51000,
    });
    DrivingTelemetryService.ingestImuSample({
      accelX: 0.2,
      accelY: 9.2,
      accelZ: 1.1,
      gyroX: 0,
      gyroY: 0,
      gyroZ: 0.1,
      pitchDeg: 40,
      rollDeg: 2,
      timestamp: 53000,
    });

    const eventTypes = DrivingTelemetryService.getEventLogs().map((e) => e.type);
    expect(eventTypes).toContain('OUT_OF_GROUND');
    expect(eventTypes).toContain('SHARP_TURN');
    expect(eventTypes).toContain('MOUNT_MOVED');
  });

  it('never throws on frozen checkpoint inputs or frozen state snapshots (immutable safe)', () => {
    const deepFreeze = <T,>(obj: T): T => {
      if (obj && typeof obj === 'object') {
        Object.freeze(obj);
        Object.values(obj as Record<string, unknown>).forEach((v) => deepFreeze(v));
      }
      return obj;
    };

    const frozenCheckpoints = deepFreeze(
      course.checkpoints.map((c) => ({
        ...c,
        arcGates: c.arcGates ? c.arcGates.map((g) => ({ ...g })) : undefined,
        preStopZone: c.preStopZone ? { ...c.preStopZone } : undefined,
      }))
    );

    DrivingTelemetryService.setRouteCheckpoints(frozenCheckpoints);

    // Simulate React Navigation / Redux freezing the returned objects as well
    const unsub = DrivingTelemetryService.onCheckpointReached((cp) => {
      deepFreeze(cp);
      deepFreeze(DrivingTelemetryService.getAllCheckpoints());
    });

    // Walk through Step 1 (Start), Step 2 (Skip), Step 3 (Arc gates via processPoint + skip), Step 4, Step 5
    const cp1 = course.checkpoints[0];
    for (let i = 0; i < 4; i++) {
      DrivingTelemetryService.processPoint({
        timestamp: 10000 + i * 300,
        latitude: cp1.latitude,
        longitude: cp1.longitude,
        speedKmh: 10,
        heading: 0,
        accuracy: 3,
      });
    }
    DrivingTelemetryService.skipToNextCheckpoint(); // Step 2

    const cp3 = course.checkpoints[2];
    for (let i = 0; i < 4; i++) {
      DrivingTelemetryService.processPoint({
        timestamp: 20000 + i * 300,
        latitude: cp3.arcGates![0].latitude,
        longitude: cp3.arcGates![0].longitude,
        speedKmh: 12,
        heading: 0,
        accuracy: 3,
      });
    }
    DrivingTelemetryService.skipToNextCheckpoint(); // Step 3
    DrivingTelemetryService.skipToNextCheckpoint(); // Step 4
    DrivingTelemetryService.skipToNextCheckpoint(); // Step 5

    expect(DrivingTelemetryService.getAllCheckpoints().every((c) => c.reached)).toBe(true);
    unsub();
  });
});

describe('Empty Ground Navigation Restoration', () => {
  const kycUser = {
    accessToken: 'tok',
    driverId: 'drv-ground-1',
    onboarding_status: 'DRIVING_TEST_INTRO',
  };

  it('restores NearbyGroundSelectionScreen with stage root stack', () => {
    const routes = getRestoredRoutes(kycUser, {
      name: NearbyGroundSelection_Nav,
      stageKey: 'DRIVING_TEST_INTRO',
      driverId: 'drv-ground-1',
      savedAt: Date.now(),
    });
    expect(routes.map((r) => r.name)).toEqual([
      DrivingTestIntro_Nav,
      NearbyGroundSelection_Nav,
    ]);
  });

  it('falls back to NearbyGroundSelectionScreen if MountCalibration has no groundInfo param', () => {
    const routes = getRestoredRoutes(kycUser, {
      name: MountCalibration_Nav,
      stageKey: 'DRIVING_TEST_INTRO',
      driverId: 'drv-ground-1',
      savedAt: Date.now(),
    });
    expect(routes.map((r) => r.name)).toEqual([NearbyGroundSelection_Nav]);
  });
});
