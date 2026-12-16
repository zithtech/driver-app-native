import Geolocation from 'react-native-geolocation-service';
import type { DrivingStepPhase } from '../Components/DrivingTest/ManeuverVisuals';
import type { ImuSample } from './DualCameraService';

export interface RouteArcGate {
  latitude: number;
  longitude: number;
  radiusMeters: number;
  reached?: boolean;
}

export interface ReverseAlignPreStopZone {
  latitude: number;
  longitude: number;
  radiusMeters: number;
  mandatoryStopDurationSec: number;
}

export interface RouteCheckpoint {
  id: string;
  sequenceOrder: number;
  checkpointType:
    | DrivingStepPhase
    | 'START'
    | 'LEFT_TURN'
    | 'RIGHT_TURN'
    | 'TRAFFIC_SIGNAL'
    | 'REVERSE_PARK'
    | 'DESTINATION';
  stepTitleEn?: string;
  stepTitleTa?: string;
  stepTitleHi?: string;
  shortActionEn?: string;
  shortActionTa?: string;
  shortActionHi?: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  speedLimitKmh: number;
  minApproachSpeedKmh?: number;
  voicePromptEn: string;
  voicePromptTa: string;
  voicePromptHi?: string;
  mandatoryStopDurationSec: number;
  arcGates?: RouteArcGate[];
  preStopZone?: ReverseAlignPreStopZone;
  reached?: boolean;
  reachedAt?: number;
}

export interface TelemetryPoint {
  timestamp: number;
  latitude: number;
  longitude: number;
  speedKmh: number;
  heading: number;
  accuracy: number;
  accelX?: number;
  accelY?: number;
  accelZ?: number;
  gyroZ?: number;
  isMockLocation?: boolean;
  distanceFromGroundCenterM?: number;
  flaggedEvent?: string;
}

export type DrivingEventType =
  | 'HARSH_BRAKE'
  | 'RAPID_ACCEL'
  | 'SHARP_TURN'
  | 'OVERSPEED'
  | 'OUT_OF_GROUND'
  | 'MOUNT_MOVED'
  | 'MOCK_GPS_DETECTED'
  | 'GPS_ACCURACY_POOR'
  | 'CHECKPOINT_REACHED'
  | 'GPS_LOST';

export interface DrivingEvent {
  id: string;
  type: DrivingEventType;
  timestamp: number;
  speedKmh: number;
  details: string;
}

export type StepSubState =
  | 'APPROACHING'
  | 'IN_ZONE'
  | 'VERIFYING_ACTION'
  | 'HOLDING_STEADY'
  | 'STEP_COMPLETED';

export type ReverseSubPhase = 'ALIGN_BEFORE_REVERSE' | 'REVERSE_TO_BAY';

export interface StepFlowStatus {
  activeStepIndex: number;
  subState: StepSubState;
  reverseSubPhase: ReverseSubPhase;
  activeArcGateIndex: number;
  totalArcGates: number;
  dwellRemainingSec: number;
  dwellTotalSec: number;
  distanceToTargetMeters: number;
  overshootDetected: boolean;
  peakStepSpeedKmh: number;
  gpsAccuracyMeters: number;
  isGpsAccuracyPoor: boolean;
  isOutOfGround: boolean;
}

export interface GroundTelemetryConfig {
  centerLat: number;
  centerLng: number;
  geofenceMaxRadiusMeters: number;
  hardSpeedLimitKmh?: number;
}

export interface MountCalibrationBaseline {
  pitchDeg: number;
  rollDeg: number;
}

export interface RestorableStepProgress {
  activeCheckpointIndex: number;
  subState?: StepSubState;
  reverseSubPhase?: ReverseSubPhase;
  activeArcGateIndex?: number;
  totalDistanceMeters?: number;
  events?: DrivingEvent[];
}

class DrivingTelemetryService {
  private watchId: number | null = null;
  private isTracking = false;
  private currentCheckpoints: RouteCheckpoint[] = [];
  private activeCheckpointIndex = 0;
  private telemetryBuffer: TelemetryPoint[] = [];
  private recentPoints: TelemetryPoint[] = [];
  private eventLogs: DrivingEvent[] = [];

  // Ground geofence & calibration
  private groundConfig: GroundTelemetryConfig | null = null;
  private mountBaseline: MountCalibrationBaseline | null = null;
  private latestImu: ImuSample | null = null;
  private mountMovedSinceMs: number | null = null;

  // GPS Smoothing & Distance Accumulator
  private smoothedLat: number | null = null;
  private smoothedLng: number | null = null;
  private lastValidDistancePoint: { latitude: number; longitude: number; timestamp: number } | null = null;
  private totalDistanceMeters = 0;

  // Step-by-Step Sub-State Machine
  private subState: StepSubState = 'APPROACHING';
  private reverseSubPhase: ReverseSubPhase = 'ALIGN_BEFORE_REVERSE';
  private activeArcGateIndex = 0;
  private dwellStartMs: number | null = null;
  private dwellTotalSec = 0;
  private dwellRemainingSec = 0;
  private peakStepSpeedKmh = 0;
  private stepEnteredZoneAtMs: number | null = null;
  private overshootDetected = false;
  private isOutOfGround = false;
  private isGpsAccuracyPoor = false;
  private lastGpsAccuracy = 5;

  // Idle auto-reprompt tracking
  private stationaryIdleSinceMs: number | null = null;
  private lastIdleRepromptMs = 0;

  // Listeners
  private locationListeners: Array<(point: TelemetryPoint) => void> = [];
  private checkpointListeners: Array<(cp: RouteCheckpoint, index: number) => void> = [];
  private eventListeners: Array<(ev: DrivingEvent) => void> = [];
  private stepFlowListeners: Array<(status: StepFlowStatus) => void> = [];
  private voiceHintListeners: Array<(hint: { code: string; en: string; ta: string; hi: string; priority?: boolean }) => void> = [];

  // Development Auto-Simulation State
  private simInterval: ReturnType<typeof setInterval> | null = null;
  private isSimulating = false;
  private simSpeedMultiplier = 1;
  private simCurrentLat = 13.0827;
  private simCurrentLng = 80.2707;
  private simWaypoints: Array<{ latitude: number; longitude: number; speedKmh: number; stopSec?: number }> = [];
  private simWpIndex = 0;
  private simStepProgress = 0;
  private simStopWaitRemaining = 0;

  /**
   * Configures ground geofence and optional mount calibration baseline.
   */
  setGroundConfig(config: GroundTelemetryConfig | null, mountBaseline?: MountCalibrationBaseline | null) {
    this.groundConfig = config;
    if (mountBaseline) {
      this.mountBaseline = mountBaseline;
    }
    this.isOutOfGround = false;
  }

  private cloneCheckpoint(cp: RouteCheckpoint): RouteCheckpoint {
    return {
      ...cp,
      arcGates: cp.arcGates ? cp.arcGates.map((g) => ({ ...g })) : undefined,
      preStopZone: cp.preStopZone ? { ...cp.preStopZone } : undefined,
    };
  }

  /**
   * Initializes the active maneuver checkpoints for the driving session.
   */
  setRouteCheckpoints(checkpoints: RouteCheckpoint[]) {
    this.currentCheckpoints = checkpoints.map((cp) => ({
      ...this.cloneCheckpoint(cp),
      reached: false,
      reachedAt: undefined,
      arcGates: cp.arcGates?.map((g) => ({ ...g, reached: false })),
    }));
    this.activeCheckpointIndex = 0;
    this.telemetryBuffer = [];
    this.recentPoints = [];
    this.eventLogs = [];
    this.smoothedLat = null;
    this.smoothedLng = null;
    this.lastValidDistancePoint = null;
    this.totalDistanceMeters = 0;
    this.resetStepSubState();
    this.buildSimulationPath();
  }

  private resetStepSubState() {
    this.subState = 'APPROACHING';
    this.reverseSubPhase = 'ALIGN_BEFORE_REVERSE';
    this.activeArcGateIndex = 0;
    this.dwellStartMs = null;
    this.dwellTotalSec = 0;
    this.dwellRemainingSec = 0;
    this.peakStepSpeedKmh = 0;
    this.stepEnteredZoneAtMs = null;
    this.overshootDetected = false;
    this.stationaryIdleSinceMs = null;
    this.mountMovedSinceMs = null;
  }

  /**
   * Restores step & sub-step progress after cold-start / app reopen during an active test.
   */
  restoreCheckpointProgress(progress: number | RestorableStepProgress, savedEvents?: DrivingEvent[]) {
    if (!Array.isArray(this.currentCheckpoints) || this.currentCheckpoints.length === 0) {
      return;
    }

    const opts: RestorableStepProgress =
      typeof progress === 'number'
        ? { activeCheckpointIndex: progress, events: savedEvents }
        : progress;

    const clampedIndex = Math.max(0, Math.min(opts.activeCheckpointIndex, this.currentCheckpoints.length - 1));
    this.activeCheckpointIndex = clampedIndex;
    this.currentCheckpoints = this.currentCheckpoints.map((cp, idx) => ({
      ...cp,
      reached: idx < clampedIndex,
    }));

    if (Array.isArray(opts.events) && opts.events.length > 0) {
      this.eventLogs = [...opts.events];
    }

    this.resetStepSubState();
    if (opts.subState && opts.subState !== 'STEP_COMPLETED') {
      this.subState = opts.subState;
    }
    if (opts.reverseSubPhase) {
      this.reverseSubPhase = opts.reverseSubPhase;
    }
    if (typeof opts.activeArcGateIndex === 'number') {
      this.activeArcGateIndex = Math.max(0, opts.activeArcGateIndex);
    }
    if (typeof opts.totalDistanceMeters === 'number' && opts.totalDistanceMeters >= 0) {
      this.totalDistanceMeters = opts.totalDistanceMeters;
    }

    const currentCp = this.currentCheckpoints[clampedIndex];
    if (currentCp) {
      this.simCurrentLat = currentCp.latitude;
      this.simCurrentLng = currentCp.longitude;
    }
    this.emitStepFlowStatus();
  }

  getCurrentCheckpoint(): RouteCheckpoint | null {
    if (this.activeCheckpointIndex < this.currentCheckpoints.length) {
      return this.cloneCheckpoint(this.currentCheckpoints[this.activeCheckpointIndex]);
    }
    return null;
  }

  getAllCheckpoints(): RouteCheckpoint[] {
    return this.currentCheckpoints.map((cp) => this.cloneCheckpoint(cp));
  }

  getTotalDistanceMeters(): number {
    return Math.round(this.totalDistanceMeters);
  }

  getStepFlowStatus(): StepFlowStatus {
    const cp = this.getCurrentCheckpoint();
    const currentLat = this.smoothedLat ?? cp?.latitude ?? 0;
    const currentLng = this.smoothedLng ?? cp?.longitude ?? 0;

    let targetLat = cp?.latitude ?? currentLat;
    let targetLng = cp?.longitude ?? currentLng;

    if (cp?.checkpointType === 'ROUND_LOOP' && cp.arcGates && this.activeArcGateIndex < cp.arcGates.length) {
      targetLat = cp.arcGates[this.activeArcGateIndex].latitude;
      targetLng = cp.arcGates[this.activeArcGateIndex].longitude;
    } else if (
      cp?.checkpointType === 'REVERSE_PARK' &&
      this.reverseSubPhase === 'ALIGN_BEFORE_REVERSE' &&
      cp.preStopZone
    ) {
      targetLat = cp.preStopZone.latitude;
      targetLng = cp.preStopZone.longitude;
    }

    const dist = cp
      ? Math.round(this.calculateDistanceMeters(currentLat, currentLng, targetLat, targetLng))
      : 0;

    return {
      activeStepIndex: this.activeCheckpointIndex,
      subState: this.subState,
      reverseSubPhase: this.reverseSubPhase,
      activeArcGateIndex: this.activeArcGateIndex,
      totalArcGates: cp?.arcGates?.length ?? 0,
      dwellRemainingSec: Math.max(0, Math.ceil(this.dwellRemainingSec)),
      dwellTotalSec: this.dwellTotalSec,
      distanceToTargetMeters: dist,
      overshootDetected: this.overshootDetected,
      peakStepSpeedKmh: Math.round(this.peakStepSpeedKmh),
      gpsAccuracyMeters: Math.round(this.lastGpsAccuracy),
      isGpsAccuracyPoor: this.isGpsAccuracyPoor,
      isOutOfGround: this.isOutOfGround,
    };
  }

  onLocationUpdate(listener: (point: TelemetryPoint) => void) {
    this.locationListeners.push(listener);
    return () => {
      this.locationListeners = this.locationListeners.filter((l) => l !== listener);
    };
  }

  onCheckpointReached(listener: (cp: RouteCheckpoint, index: number) => void) {
    this.checkpointListeners.push(listener);
    return () => {
      this.checkpointListeners = this.checkpointListeners.filter((l) => l !== listener);
    };
  }

  onEventTriggered(listener: (ev: DrivingEvent) => void) {
    this.eventListeners.push(listener);
    return () => {
      this.eventListeners = this.eventListeners.filter((l) => l !== listener);
    };
  }

  onStepFlowUpdate(listener: (status: StepFlowStatus) => void) {
    this.stepFlowListeners.push(listener);
    return () => {
      this.stepFlowListeners = this.stepFlowListeners.filter((l) => l !== listener);
    };
  }

  onVoiceHint(
    listener: (hint: { code: string; en: string; ta: string; hi: string; priority?: boolean }) => void
  ) {
    this.voiceHintListeners.push(listener);
    return () => {
      this.voiceHintListeners = this.voiceHintListeners.filter((l) => l !== listener);
    };
  }

  private emitVoiceHint(hint: { code: string; en: string; ta: string; hi: string; priority?: boolean }) {
    this.voiceHintListeners.forEach((l) => l(hint));
  }

  private emitStepFlowStatus() {
    const status = this.getStepFlowStatus();
    this.stepFlowListeners.forEach((l) => l(status));
  }

  /**
   * Feeds calibrated IMU samples from Android SensorManager / iOS CoreMotion.
   */
  ingestImuSample(sample: ImuSample) {
    this.latestImu = sample;

    if (this.mountBaseline) {
      const pitchDiff = Math.abs(sample.pitchDeg - this.mountBaseline.pitchDeg);
      const rollDiff = Math.abs(sample.rollDeg - this.mountBaseline.rollDeg);
      if (pitchDiff > 26 || rollDiff > 26) {
        if (this.mountMovedSinceMs === null) {
          this.mountMovedSinceMs = sample.timestamp;
        } else if (sample.timestamp - this.mountMovedSinceMs > 1500) {
          const lastMountEv = this.eventLogs.filter((e) => e.type === 'MOUNT_MOVED').pop();
          if (!lastMountEv || sample.timestamp - lastMountEv.timestamp > 12000) {
            this.emitEvent({
              id: `${sample.timestamp}_mount`,
              type: 'MOUNT_MOVED',
              timestamp: sample.timestamp,
              speedKmh: this.recentPoints[this.recentPoints.length - 1]?.speedKmh || 0,
              details: `Phone mount angle shifted (pitch Δ${Math.round(pitchDiff)}°, roll Δ${Math.round(rollDiff)}°)`,
            });
          }
        }
      } else {
        this.mountMovedSinceMs = null;
      }
    }

    // Sharp Turn detection via gyroscope yaw rate while moving
    const latestSpeed = this.recentPoints[this.recentPoints.length - 1]?.speedKmh || 0;
    if (latestSpeed > 6 && Math.abs(sample.gyroZ) > 0.78) {
      const lastSharp = this.eventLogs.filter((e) => e.type === 'SHARP_TURN').pop();
      if (!lastSharp || sample.timestamp - lastSharp.timestamp > 8000) {
        this.emitEvent({
          id: `${sample.timestamp}_turn`,
          type: 'SHARP_TURN',
          timestamp: sample.timestamp,
          speedKmh: latestSpeed,
          details: `Aggressive steering yaw rate: ${Math.abs(sample.gyroZ).toFixed(2)} rad/s at ${Math.round(latestSpeed)} km/h`,
        });
      }
    }
  }

  startTracking() {
    if (this.isTracking) return;
    this.isTracking = true;

    this.watchId = Geolocation.watchPosition(
      (position) => {
        const coords = position.coords;
        const speedKmh = Math.max(0, (coords.speed || 0) * 3.6);
        const point: TelemetryPoint = {
          timestamp: position.timestamp || Date.now(),
          latitude: coords.latitude,
          longitude: coords.longitude,
          speedKmh: Math.round(speedKmh * 10) / 10,
          heading: Math.round(coords.heading || 0),
          accuracy: Math.round(coords.accuracy || 5),
          isMockLocation: Boolean((position as any).mocked),
          accelX: this.latestImu ? Number(this.latestImu.accelX.toFixed(2)) : undefined,
          accelY: this.latestImu ? Number(this.latestImu.accelY.toFixed(2)) : undefined,
          accelZ: this.latestImu ? Number(this.latestImu.accelZ.toFixed(2)) : undefined,
          gyroZ: this.latestImu ? Number(this.latestImu.gyroZ.toFixed(3)) : undefined,
        };

        this.processPoint(point);
      },
      (error) => {
        console.warn('[DrivingTelemetryService] GPS Tracking error:', error);
        this.emitEvent({
          id: `${Date.now()}_gps_loss`,
          type: 'GPS_LOST',
          timestamp: Date.now(),
          speedKmh: 0,
          details: error.message || 'GPS signal unavailable',
        });
      },
      {
        enableHighAccuracy: true,
        distanceFilter: 1,
        interval: 1000,
        fastestInterval: 500,
        showsBackgroundLocationIndicator: true,
      }
    );
  }

  /**
   * Processes an incoming GPS + IMU point (used by both live GPS and simulator/unit tests).
   */
  processPoint(rawPoint: TelemetryPoint) {
    this.lastGpsAccuracy = rawPoint.accuracy;

    // 1. Mock Location Check
    if (rawPoint.isMockLocation) {
      const lastMock = this.eventLogs.filter((e) => e.type === 'MOCK_GPS_DETECTED').pop();
      if (!lastMock || rawPoint.timestamp - lastMock.timestamp > 15000) {
        this.emitEvent({
          id: `${rawPoint.timestamp}_mock`,
          type: 'MOCK_GPS_DETECTED',
          timestamp: rawPoint.timestamp,
          speedKmh: rawPoint.speedKmh,
          details: 'Mock GPS provider flagged during test session',
        });
      }
    }

    // 2. GPS Accuracy Filter (> 20m accuracy rejected from distance & checkpoint evaluation)
    if (rawPoint.accuracy > 20) {
      this.isGpsAccuracyPoor = true;
      const lastPoor = this.eventLogs.filter((e) => e.type === 'GPS_ACCURACY_POOR').pop();
      if (!lastPoor || rawPoint.timestamp - lastPoor.timestamp > 10000) {
        this.emitEvent({
          id: `${rawPoint.timestamp}_gps_poor`,
          type: 'GPS_ACCURACY_POOR',
          timestamp: rawPoint.timestamp,
          speedKmh: rawPoint.speedKmh,
          details: `Weak GPS accuracy (${rawPoint.accuracy}m > 20m)`,
        });
      }
      this.emitStepFlowStatus();
      return;
    }
    this.isGpsAccuracyPoor = false;

    // 3. Reject impossible instantaneous teleport spikes (> 65 km/h delta in <= 2s from slow speed)
    if (this.lastValidDistancePoint) {
      const dtSec = Math.max(0.2, (rawPoint.timestamp - this.lastValidDistancePoint.timestamp) / 1000);
      const jumpM = this.calculateDistanceMeters(
        this.lastValidDistancePoint.latitude,
        this.lastValidDistancePoint.longitude,
        rawPoint.latitude,
        rawPoint.longitude
      );
      const impliedKmh = (jumpM / dtSec) * 3.6;
      if (dtSec <= 2.5 && impliedKmh > 65 && rawPoint.speedKmh < 30) {
        return;
      }
    }

    // 4. Exponential GPS smoothing (alpha = 0.55 for responsiveness without drift jitter)
    const alpha = 0.55;
    if (this.smoothedLat === null || this.smoothedLng === null) {
      this.smoothedLat = rawPoint.latitude;
      this.smoothedLng = rawPoint.longitude;
    } else {
      this.smoothedLat = this.smoothedLat + alpha * (rawPoint.latitude - this.smoothedLat);
      this.smoothedLng = this.smoothedLng + alpha * (rawPoint.longitude - this.smoothedLng);
    }

    const point: TelemetryPoint = {
      ...rawPoint,
      latitude: this.smoothedLat,
      longitude: this.smoothedLng,
    };

    // 5. Accumulate Real Driven Distance
    if (this.lastValidDistancePoint) {
      const segM = this.calculateDistanceMeters(
        this.lastValidDistancePoint.latitude,
        this.lastValidDistancePoint.longitude,
        point.latitude,
        point.longitude
      );
      if (segM >= 0.8 && segM <= 40) {
        this.totalDistanceMeters += segM;
        this.lastValidDistancePoint = {
          latitude: point.latitude,
          longitude: point.longitude,
          timestamp: point.timestamp,
        };
      }
    } else {
      this.lastValidDistancePoint = {
        latitude: point.latitude,
        longitude: point.longitude,
        timestamp: point.timestamp,
      };
    }

    // 6. Geofence Boundary Check
    if (this.groundConfig) {
      const distFromCenter = this.calculateDistanceMeters(
        point.latitude,
        point.longitude,
        this.groundConfig.centerLat,
        this.groundConfig.centerLng
      );
      point.distanceFromGroundCenterM = Math.round(distFromCenter);
      if (distFromCenter > this.groundConfig.geofenceMaxRadiusMeters) {
        this.isOutOfGround = true;
        const lastOob = this.eventLogs.filter((e) => e.type === 'OUT_OF_GROUND').pop();
        if (!lastOob || point.timestamp - lastOob.timestamp > 10000) {
          this.emitEvent({
            id: `${point.timestamp}_oob`,
            type: 'OUT_OF_GROUND',
            timestamp: point.timestamp,
            speedKmh: point.speedKmh,
            details: `Exited test ground boundary (${Math.round(distFromCenter)}m from center)`,
          });
        }
      } else {
        this.isOutOfGround = false;
      }
    }

    // 7. Sliding window for Harsh Braking / Rapid Acceleration
    this.recentPoints.push(point);
    if (this.recentPoints.length > 5) {
      this.recentPoints.shift();
    }

    let detectedEvent: string | undefined;

    if (this.recentPoints.length >= 2) {
      const olderPoint = this.recentPoints[0];
      const timeDeltaSec = (point.timestamp - olderPoint.timestamp) / 1000;
      if (timeDeltaSec >= 0.4 && timeDeltaSec <= 2.2) {
        const speedDrop = olderPoint.speedKmh - point.speedKmh;
        if (speedDrop >= 12 && olderPoint.speedKmh > 12) {
          detectedEvent = 'HARSH_BRAKE';
          const lastBrake = this.eventLogs.filter((e) => e.type === 'HARSH_BRAKE').pop();
          if (!lastBrake || point.timestamp - lastBrake.timestamp > 5000) {
            this.emitEvent({
              id: `${point.timestamp}_brake`,
              type: 'HARSH_BRAKE',
              timestamp: point.timestamp,
              speedKmh: point.speedKmh,
              details: `Sudden braking: -${Math.round(speedDrop)} km/h in ${timeDeltaSec.toFixed(1)}s`,
            });
          }
        } else if (-speedDrop >= 15) {
          detectedEvent = 'RAPID_ACCEL';
          const lastAccel = this.eventLogs.filter((e) => e.type === 'RAPID_ACCEL').pop();
          if (!lastAccel || point.timestamp - lastAccel.timestamp > 5000) {
            this.emitEvent({
              id: `${point.timestamp}_accel`,
              type: 'RAPID_ACCEL',
              timestamp: point.timestamp,
              speedKmh: point.speedKmh,
              details: `Rapid acceleration: +${Math.round(-speedDrop)} km/h in ${timeDeltaSec.toFixed(1)}s`,
            });
          }
        }
      }
    }

    // 8. Ground Speed Limit Check (cap <= 25 km/h or per-step limit)
    const targetCp = this.getCurrentCheckpoint();
    const hardCap = this.groundConfig?.hardSpeedLimitKmh ?? 25;
    const speedLimit = Math.min(hardCap, targetCp?.speedLimitKmh || hardCap);
    if (point.speedKmh > speedLimit + 3) {
      detectedEvent = detectedEvent || 'OVERSPEED';
      const lastOverspeed = this.eventLogs.filter((e) => e.type === 'OVERSPEED').pop();
      if (!lastOverspeed || point.timestamp - lastOverspeed.timestamp > 10000) {
        this.emitEvent({
          id: `${point.timestamp}_speed`,
          type: 'OVERSPEED',
          timestamp: point.timestamp,
          speedKmh: point.speedKmh,
          details: `Speed ${point.speedKmh} km/h exceeded ground limit of ${speedLimit} km/h`,
        });
      }
    }

    if (point.speedKmh > this.peakStepSpeedKmh) {
      this.peakStepSpeedKmh = point.speedKmh;
    }

    point.flaggedEvent = detectedEvent;
    this.telemetryBuffer.push(point);

    // 9. Notify location listeners
    this.locationListeners.forEach((l) => l(point));

    // 10. Advance Step-by-Step Maneuver State Machine & Idle Reprompt
    this.evaluateStepStateMachine(point);
    this.checkIdleAutoReprompt(point);
    this.emitStepFlowStatus();
  }

  private checkIdleAutoReprompt(point: TelemetryPoint) {
    const cp = this.getCurrentCheckpoint();
    if (!cp || cp.reached || this.subState !== 'APPROACHING') {
      this.stationaryIdleSinceMs = null;
      return;
    }

    if (point.speedKmh <= 1.2) {
      if (this.stationaryIdleSinceMs === null) {
        this.stationaryIdleSinceMs = point.timestamp;
      } else if (
        point.timestamp - this.stationaryIdleSinceMs >= 20000 &&
        point.timestamp - this.lastIdleRepromptMs >= 25000
      ) {
        this.lastIdleRepromptMs = point.timestamp;
        this.stationaryIdleSinceMs = point.timestamp;
        this.emitVoiceHint({
          code: 'IDLE_REPROMPT',
          en: cp.voicePromptEn,
          ta: cp.voicePromptTa,
          hi: cp.voicePromptHi || cp.voicePromptEn,
        });
      }
    } else {
      this.stationaryIdleSinceMs = null;
    }
  }

  private evaluateStepStateMachine(point: TelemetryPoint) {
    const cp = this.getCurrentCheckpoint();
    if (!cp || cp.reached) return;

    // Special Handling 1: ROUND_LOOP sequential arc gates (prevents cutting straight across)
    if (cp.checkpointType === 'ROUND_LOOP' && cp.arcGates && cp.arcGates.length > 0) {
      if (this.activeArcGateIndex < cp.arcGates.length) {
        this.subState = this.activeArcGateIndex === 0 ? 'APPROACHING' : 'VERIFYING_ACTION';
        const gate = cp.arcGates[this.activeArcGateIndex];
        const distToGate = this.calculateDistanceMeters(
          point.latitude,
          point.longitude,
          gate.latitude,
          gate.longitude
        );
        if (distToGate <= gate.radiusMeters) {
          const gateIdx = this.activeArcGateIndex;
          this.currentCheckpoints = this.currentCheckpoints.map((item, idx) =>
            idx === this.activeCheckpointIndex && item.arcGates
              ? {
                  ...item,
                  arcGates: item.arcGates.map((g, gIdx) =>
                    gIdx === gateIdx ? { ...g, reached: true } : g
                  ),
                }
              : item
          );
          this.activeArcGateIndex += 1;
          if (this.activeArcGateIndex === 1) {
            this.emitVoiceHint({
              code: 'ROUND_KEEP_GOING',
              en: 'Good turn! Continue smoothly around the loop.',
              ta: 'நன்று! வட்டப் பாதையில் தொடர்ந்து மெதுவாகச் செல்லுங்கள்.',
              hi: 'अच्छा मोड़! गोलाकार लूप के चारों ओर धीरे चलना जारी रखें।',
            });
          } else if (this.activeArcGateIndex === cp.arcGates.length) {
            this.emitVoiceHint({
              code: 'ROUND_EXIT_NOW',
              en: 'Complete the loop and exit toward the Round finish marker.',
              ta: 'வட்டத்தை முடித்து வெளியேறும் பகுதிக்கு செல்லுங்கள்.',
              hi: 'लूप पूरा करें और निकास बिंदु की ओर आएं।',
            });
          }
        }
        return;
      }
    }

    // Special Handling 2: REVERSE_PARK 2-phase (4A Pull Past & Stop -> 4B Reverse into Bay)
    if (cp.checkpointType === 'REVERSE_PARK' && cp.preStopZone && this.reverseSubPhase === 'ALIGN_BEFORE_REVERSE') {
      const pre = cp.preStopZone;
      const distPre = this.calculateDistanceMeters(
        point.latitude,
        point.longitude,
        pre.latitude,
        pre.longitude
      );
      if (distPre <= pre.radiusMeters) {
        this.overshootDetected = false;
        this.subState = 'HOLDING_STEADY';
        const done = this.advanceDwellTimer(point, pre.mandatoryStopDurationSec);
        if (done) {
          this.reverseSubPhase = 'REVERSE_TO_BAY';
          this.subState = 'APPROACHING';
          this.dwellStartMs = null;
          this.dwellRemainingSec = 0;
          this.dwellTotalSec = 0;
          this.emitVoiceHint({
            code: 'SHIFT_TO_REVERSE',
            priority: true,
            en: 'Stop verified! Check mirrors and rear view, shift to Reverse, and back smoothly into the parking bay.',
            ta: 'நிறுத்தம் சரி! கண்ணாடிகளைப் பார்த்து ரிவர்ஸ் கியர் போட்டு மெதுவாக பார்க்கிங் பெட்டிக்குள் பின்னோக்கி செல்லுங்கள்.',
            hi: 'रुकना सफल! शीशे देखकर रिवर्स गियर लगाएं और धीरे-धीरे पार्किंग बे में पीछे जाएं।',
          });
        }
      } else {
        if (this.subState === 'HOLDING_STEADY') {
          this.dwellStartMs = null;
          this.dwellRemainingSec = 0;
        }
        this.subState = 'APPROACHING';
      }
      return;
    }

    // Standard Target Evaluation (including ROUND_LOOP exit, REVERSE_PARK bay, and dwell checkpoints)
    const distMeters = this.calculateDistanceMeters(
      point.latitude,
      point.longitude,
      cp.latitude,
      cp.longitude
    );
    const radius = cp.radiusMeters || 6.5;

    if (distMeters <= radius) {
      this.overshootDetected = false;
      if (this.stepEnteredZoneAtMs === null) {
        this.stepEnteredZoneAtMs = point.timestamp;
      }

      if (cp.mandatoryStopDurationSec > 0) {
        this.subState = 'HOLDING_STEADY';
        const dwellCompleted = this.advanceDwellTimer(point, cp.mandatoryStopDurationSec);
        if (dwellCompleted) {
          this.completeCurrentCheckpoint(cp, point);
        }
      } else {
        this.subState = 'IN_ZONE';
        this.completeCurrentCheckpoint(cp, point);
      }
    } else {
      // Check if driver entered and rolled/overshot out of zone before completing stop
      if (this.stepEnteredZoneAtMs !== null && distMeters > radius + 7) {
        this.overshootDetected = true;
        this.stepEnteredZoneAtMs = null;
        this.dwellStartMs = null;
        this.dwellRemainingSec = 0;
        this.subState = 'APPROACHING';
        this.emitVoiceHint({
          code: 'OVERSHOOT_RECOVERY',
          priority: true,
          en: 'You moved past the marked box. Slowly align and return inside the highlighted zone.',
          ta: 'குறிக்கப்பட்ட பகுதியை கடந்து விட்டீர்கள். மெதுவாக அந்தப் பகுதிக்குள் மீண்டும் வரவும்.',
          hi: 'आप चिह्नित बॉक्स से आगे निकल गए हैं। धीरे से वापस चिह्नित ज़ोन में आएं।',
        });
      } else if (this.subState === 'HOLDING_STEADY') {
        this.dwellStartMs = null;
        this.dwellRemainingSec = 0;
        this.subState = 'APPROACHING';
      }
    }
  }

  private advanceDwellTimer(point: TelemetryPoint, requiredSec: number): boolean {
    this.dwellTotalSec = requiredSec;

    const isStationarySpeed = point.speedKmh <= 1.8;
    const isImuSteady = this.latestImu ? Math.abs(this.latestImu.gyroZ) < 0.35 : true;

    if (isStationarySpeed && isImuSteady) {
      if (this.dwellStartMs === null) {
        this.dwellStartMs = point.timestamp;
        this.dwellRemainingSec = requiredSec;
        this.emitVoiceHint({
          code: 'HOLD_STEADY',
          en: `Hold completely still for ${requiredSec} seconds.`,
          ta: `${requiredSec} வினாடிகள் நகராமல் நிலையாக நிறுத்தவும்.`,
          hi: `${requiredSec} सेकंड के लिए गाड़ी बिल्कुल स्थिर रखें।`,
        });
      } else {
        const elapsedSec = (point.timestamp - this.dwellStartMs) / 1000;
        this.dwellRemainingSec = Math.max(0, requiredSec - elapsedSec);
        if (elapsedSec >= requiredSec) {
          return true;
        }
      }
    } else if (point.speedKmh > 2.8 && this.dwellStartMs !== null) {
      // Vehicle rolled before completing dwell
      this.dwellStartMs = null;
      this.dwellRemainingSec = requiredSec;
      this.emitVoiceHint({
        code: 'DWELL_ROLLED',
        priority: true,
        en: 'Vehicle rolled. Come to a full stop and hold steady.',
        ta: 'வாகனம் நகர்ந்தது. முழுமையாக நிறுத்தி அசையாமல் வைத்திருக்கவும்.',
        hi: 'गाड़ी हिल गई। पूरा ब्रेक लगाकर स्थिर खड़े रहें।',
      });
    } else if (this.dwellStartMs === null) {
      this.dwellRemainingSec = requiredSec;
    }

    return false;
  }

  private completeCurrentCheckpoint(cp: RouteCheckpoint, point: TelemetryPoint) {
    const completedIndex = this.activeCheckpointIndex;
    const completedCp: RouteCheckpoint = {
      ...this.cloneCheckpoint(cp),
      reached: true,
      reachedAt: point.timestamp,
    };

    this.currentCheckpoints = this.currentCheckpoints.map((item, idx) =>
      idx === completedIndex ? completedCp : item
    );
    this.subState = 'STEP_COMPLETED';

    this.emitEvent({
      id: `${point.timestamp}_cp_${completedCp.sequenceOrder}`,
      type: 'CHECKPOINT_REACHED',
      timestamp: point.timestamp,
      speedKmh: point.speedKmh,
      details: `Completed Step ${completedCp.sequenceOrder}: ${completedCp.checkpointType}`,
    });

    this.checkpointListeners.forEach((l) => l(this.cloneCheckpoint(completedCp), completedIndex));

    this.activeCheckpointIndex++;
    this.resetStepSubState();
  }

  private emitEvent(ev: DrivingEvent) {
    this.eventLogs.push(ev);
    this.eventListeners.forEach((l) => l(ev));
  }

  /**
   * Haversine formula to compute distance in meters between two lat/lng coordinates.
   */
  calculateDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371e3;
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
    const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
  }

  flushTelemetryBatch(): TelemetryPoint[] {
    const batch = [...this.telemetryBuffer];
    this.telemetryBuffer = [];
    return batch;
  }

  getEventLogs(): DrivingEvent[] {
    return [...this.eventLogs];
  }

  stopTracking() {
    this.stopSimulation();
    if (this.watchId !== null) {
      Geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    this.isTracking = false;
  }

  /* ================= AUTO SIMULATION (DEV / QA TESTING) ================= */

  private buildSimulationPath() {
    const waypoints: Array<{ latitude: number; longitude: number; speedKmh: number; stopSec?: number }> = [];
    this.currentCheckpoints.forEach((cp) => {
      if (cp.arcGates && cp.arcGates.length > 0) {
        cp.arcGates.forEach((g) => {
          waypoints.push({
            latitude: g.latitude,
            longitude: g.longitude,
            speedKmh: Math.min(14, cp.speedLimitKmh),
          });
        });
      }
      if (cp.preStopZone) {
        waypoints.push({
          latitude: cp.preStopZone.latitude,
          longitude: cp.preStopZone.longitude,
          speedKmh: 10,
          stopSec: cp.preStopZone.mandatoryStopDurationSec + 0.5,
        });
      }
      waypoints.push({
        latitude: cp.latitude,
        longitude: cp.longitude,
        speedKmh: cp.checkpointType === 'REVERSE_PARK' ? 7 : Math.min(18, Math.round(cp.speedLimitKmh * 0.75)),
        stopSec: cp.mandatoryStopDurationSec > 0 ? cp.mandatoryStopDurationSec + 0.5 : 0,
      });
    });

    this.simWaypoints = waypoints;
    this.simWpIndex = 0;
    this.simStepProgress = 0;
    this.simStopWaitRemaining = 0;
    if (waypoints.length > 0) {
      this.simCurrentLat = waypoints[0].latitude;
      this.simCurrentLng = waypoints[0].longitude;
    }
  }

  startSimulation(speedMultiplier = 1) {
    if (this.isSimulating) {
      this.simSpeedMultiplier = speedMultiplier;
      return;
    }

    if (this.simWaypoints.length === 0) {
      this.buildSimulationPath();
    }
    if (this.simWaypoints.length === 0) return;

    this.isSimulating = true;
    this.simSpeedMultiplier = speedMultiplier;

    const TICK_MS = 350;

    this.simInterval = setInterval(() => {
      if (!this.isSimulating || this.simWaypoints.length === 0) return;

      if (this.simStopWaitRemaining > 0) {
        this.simStopWaitRemaining -= (TICK_MS / 1000) * this.simSpeedMultiplier;
        this.processPoint({
          timestamp: Date.now(),
          latitude: this.simCurrentLat,
          longitude: this.simCurrentLng,
          speedKmh: 0,
          heading: 0,
          accuracy: 3,
        });
        return;
      }

      if (this.simWpIndex >= this.simWaypoints.length - 1 && this.simStepProgress >= 1) {
        this.stopSimulation();
        return;
      }

      const fromWp = this.simWaypoints[this.simWpIndex];
      const nextIdx = Math.min(this.simWpIndex + 1, this.simWaypoints.length - 1);
      const toWp = this.simWaypoints[nextIdx];

      this.simStepProgress += 0.14 * this.simSpeedMultiplier;

      if (this.simStepProgress >= 1) {
        this.simStepProgress = 0;
        this.simCurrentLat = toWp.latitude;
        this.simCurrentLng = toWp.longitude;
        this.simWpIndex = nextIdx;

        if (toWp.stopSec && toWp.stopSec > 0) {
          this.simStopWaitRemaining = toWp.stopSec;
        }

        const heading = this.calculateHeading(
          fromWp.latitude,
          fromWp.longitude,
          toWp.latitude,
          toWp.longitude
        );

        this.processPoint({
          timestamp: Date.now(),
          latitude: toWp.latitude,
          longitude: toWp.longitude,
          speedKmh: toWp.stopSec && toWp.stopSec > 0 ? 0 : toWp.speedKmh,
          heading,
          accuracy: 3,
        });
      } else {
        this.simCurrentLat =
          fromWp.latitude + (toWp.latitude - fromWp.latitude) * this.simStepProgress;
        this.simCurrentLng =
          fromWp.longitude + (toWp.longitude - fromWp.longitude) * this.simStepProgress;

        const heading = this.calculateHeading(
          fromWp.latitude,
          fromWp.longitude,
          toWp.latitude,
          toWp.longitude
        );

        this.processPoint({
          timestamp: Date.now(),
          latitude: this.simCurrentLat,
          longitude: this.simCurrentLng,
          speedKmh: toWp.speedKmh,
          heading,
          accuracy: 3,
        });
      }
    }, TICK_MS);
  }

  setSimulationSpeed(speedMultiplier: number) {
    this.simSpeedMultiplier = Math.max(1, Math.min(10, speedMultiplier));
  }

  getSimulationSpeed(): number {
    return this.simSpeedMultiplier;
  }

  isSimActive(): boolean {
    return this.isSimulating;
  }

  pauseSimulation() {
    this.isSimulating = false;
    if (this.simInterval !== null) {
      clearInterval(this.simInterval);
      this.simInterval = null;
    }
  }

  stopSimulation() {
    this.isSimulating = false;
    if (this.simInterval !== null) {
      clearInterval(this.simInterval);
      this.simInterval = null;
    }
    this.simStepProgress = 0;
    this.simStopWaitRemaining = 0;
  }

  /**
   * Instantly completes the current active step (QA helper).
   */
  skipToNextCheckpoint() {
    const targetCp = this.getCurrentCheckpoint();
    if (!targetCp) return;

    this.simCurrentLat = targetCp.latitude;
    this.simCurrentLng = targetCp.longitude;

    let updatedTarget: RouteCheckpoint = targetCp;
    if (targetCp.arcGates) {
      updatedTarget = {
        ...targetCp,
        arcGates: targetCp.arcGates.map((g) => ({ ...g, reached: true })),
      };
      this.currentCheckpoints = this.currentCheckpoints.map((item, idx) =>
        idx === this.activeCheckpointIndex ? updatedTarget : item
      );
      this.activeArcGateIndex = updatedTarget.arcGates!.length;
    }
    if (targetCp.checkpointType === 'REVERSE_PARK') {
      this.reverseSubPhase = 'REVERSE_TO_BAY';
    }

    this.smoothedLat = targetCp.latitude;
    this.smoothedLng = targetCp.longitude;
    this.completeCurrentCheckpoint(updatedTarget, {
      timestamp: Date.now(),
      latitude: targetCp.latitude,
      longitude: targetCp.longitude,
      speedKmh: 0,
      heading: 0,
      accuracy: 3,
    });
    this.emitStepFlowStatus();
  }

  triggerSimulatedViolation(type: 'HARSH_BRAKE' | 'OVERSPEED' | 'RAPID_ACCEL') {
    const now = Date.now();
    if (type === 'OVERSPEED') {
      this.processPoint({
        timestamp: now,
        latitude: this.simCurrentLat,
        longitude: this.simCurrentLng,
        speedKmh: 36,
        heading: 0,
        accuracy: 3,
      });
    } else if (type === 'HARSH_BRAKE') {
      this.processPoint({
        timestamp: now - 800,
        latitude: this.simCurrentLat,
        longitude: this.simCurrentLng,
        speedKmh: 28,
        heading: 0,
        accuracy: 3,
      });
      this.processPoint({
        timestamp: now,
        latitude: this.simCurrentLat,
        longitude: this.simCurrentLng,
        speedKmh: 4,
        heading: 0,
        accuracy: 3,
      });
    } else if (type === 'RAPID_ACCEL') {
      this.processPoint({
        timestamp: now - 800,
        latitude: this.simCurrentLat,
        longitude: this.simCurrentLng,
        speedKmh: 2,
        heading: 0,
        accuracy: 3,
      });
      this.processPoint({
        timestamp: now,
        latitude: this.simCurrentLat,
        longitude: this.simCurrentLng,
        speedKmh: 22,
        heading: 0,
        accuracy: 3,
      });
    }
  }

  private calculateHeading(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;
    const y = Math.sin(deltaLambda) * Math.cos(phi2);
    const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);
    const theta = Math.atan2(y, x);
    return Math.round(((theta * 180) / Math.PI + 360) % 360);
  }
}

export default new DrivingTelemetryService();
