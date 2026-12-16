import type { DrivingStepPhase } from '../Components/DrivingTest/ManeuverVisuals';
import type { RouteCheckpoint } from './DrivingTelemetryService';

export type GroundFootprintSize = 'STANDARD' | 'COMPACT';

export interface GroundCourseWaypoint {
  lat: number;
  lng: number;
  label: string;
}

export interface GroundCoursePlan {
  groundCenter: { latitude: number; longitude: number };
  headingDeg: number;
  footprintSize: GroundFootprintSize;
  footprintWidthMeters: number;
  footprintLengthMeters: number;
  geofenceRadiusMeters: number;
  geofenceMaxAllowedRadiusMeters: number;
  carStartCoordinate: { latitude: number; longitude: number };
  footprintPolygon: Array<{ latitude: number; longitude: number }>;
  reverseBayPolygon: Array<{ latitude: number; longitude: number }>;
  routePolyline: Array<{ latitude: number; longitude: number }>;
  optionalCones: GroundCourseWaypoint[];
  checkpoints: RouteCheckpoint[];
}

const EARTH_METERS_PER_LAT_DEG = 111320;

/**
 * Projects local ground coordinates (forwardM along headingDeg, rightM perpendicular right)
 * into WGS84 latitude/longitude relative to a ground center point.
 */
export function projectGroundOffset(
  centerLat: number,
  centerLng: number,
  headingDeg: number,
  forwardM: number,
  rightM: number
): { latitude: number; longitude: number } {
  const theta = (headingDeg * Math.PI) / 180;
  const northM = forwardM * Math.cos(theta) - rightM * Math.sin(theta);
  const eastM = forwardM * Math.sin(theta) + rightM * Math.cos(theta);

  const cosLat = Math.max(0.2, Math.cos((centerLat * Math.PI) / 180));
  const latitude = centerLat + northM / EARTH_METERS_PER_LAT_DEG;
  const longitude = centerLng + eastM / (EARTH_METERS_PER_LAT_DEG * cosLat);

  return {
    latitude: Number(latitude.toFixed(7)),
    longitude: Number(longitude.toFixed(7)),
  };
}

/**
 * Generates a heading-aligned 5-step Empty Ground driving circuit:
 * 1. Start & Smooth Launch (START_LAUNCH)
 * 2. Straight Drive & Controlled Brake Stop (STRAIGHT_BRAKE)
 * 3. Round / Loop Steering Control with 3 arc gates (ROUND_LOOP)
 * 4. Reverse Box Parking with Pull-Past Align + Reverse Bay (REVERSE_PARK)
 * 5. Final Safe Halt & Park (FINAL_PARK)
 */
export function generateEmptyGroundCourse(params: {
  centerLat: number;
  centerLng: number;
  headingDeg?: number;
  footprintSize?: GroundFootprintSize;
}): GroundCoursePlan {
  const {
    centerLat,
    centerLng,
    headingDeg = 0,
    footprintSize = 'STANDARD',
  } = params;

  const scale = footprintSize === 'COMPACT' ? 0.78 : 1.0;
  const footprintLengthMeters = Math.round(35 * scale);
  const footprintWidthMeters = Math.round(25 * scale);
  const geofenceRadiusMeters = Math.round(28 * scale);
  const geofenceMaxAllowedRadiusMeters = geofenceRadiusMeters + 15;

  const pt = (f: number, r: number) =>
    projectGroundOffset(centerLat, centerLng, headingDeg, f * scale, r * scale);

  const carStartCoordinate = pt(-13, -7);

  // Footprint corners (clockwise)
  const halfL = 17.5;
  const halfW = 12.5;
  const footprintPolygon = [
    pt(halfL, -halfW),
    pt(halfL, halfW),
    pt(-halfL, halfW),
    pt(-halfL, -halfW),
  ];

  // Reverse parking bay box (5.5m long x 2.8m wide, fixed vehicle dimensions for realism)
  const bayCenterF = -12.5 * scale;
  const bayCenterR = -0.5 * scale;
  const reverseBayPolygon = [
    projectGroundOffset(centerLat, centerLng, headingDeg, bayCenterF + 2.75, bayCenterR - 1.4),
    projectGroundOffset(centerLat, centerLng, headingDeg, bayCenterF + 2.75, bayCenterR + 1.4),
    projectGroundOffset(centerLat, centerLng, headingDeg, bayCenterF - 2.75, bayCenterR + 1.4),
    projectGroundOffset(centerLat, centerLng, headingDeg, bayCenterF - 2.75, bayCenterR - 1.4),
  ];

  // Key step coordinates
  const cp1StartGate = pt(-5, -7);
  const cp2BrakeBox = pt(11, -7);

  // Round Loop centered around (+2, +3) with 7.5m radius
  const loopEastGate = pt(9.5, 3);
  const loopFarGate = pt(2, 10.5);
  const loopWestGate = pt(-5.5, 3);
  const cp3RoundExit = pt(2, -4);

  // Reverse Park: pull past to (-8.5, +7.5), then reverse into (-12.5, -0.5)
  const cp4AlignStop = pt(-8.5, 7.5);
  const cp4ReverseBay = {
    latitude: Number(((reverseBayPolygon[0].latitude + reverseBayPolygon[2].latitude) / 2).toFixed(7)),
    longitude: Number(((reverseBayPolygon[0].longitude + reverseBayPolygon[2].longitude) / 2).toFixed(7)),
  };

  // Final Finish Park Bay
  const cp5FinalPark = pt(-2.5, -1);

  // Smooth map polyline tracing all 5 steps including circular round loop
  const loopCurvePoints: Array<{ latitude: number; longitude: number }> = [];
  for (let deg = -90; deg <= 270; deg += 30) {
    const rad = (deg * Math.PI) / 180;
    loopCurvePoints.push(pt(2 + 7.5 * Math.sin(rad), 3 + 7.5 * Math.cos(rad)));
  }

  const routePolyline = [
    carStartCoordinate,
    cp1StartGate,
    cp2BrakeBox,
    ...loopCurvePoints,
    cp3RoundExit,
    cp4AlignStop,
    cp4ReverseBay,
    cp5FinalPark,
  ];

  // Optional cone markers (physical visual guides if driver places 2-4 cones/soft markers)
  const optionalCones: GroundCourseWaypoint[] = [
    {
      lat: pt(11, -3.8).latitude,
      lng: pt(11, -3.8).longitude,
      label: 'Cone A (Brake / Turn Entry)',
    },
    {
      lat: pt(2, 3).latitude,
      lng: pt(2, 3).longitude,
      label: 'Cone B (Round Loop Center)',
    },
    {
      lat: reverseBayPolygon[0].latitude,
      lng: reverseBayPolygon[0].longitude,
      label: 'Cone C (Reverse Bay Left)',
    },
    {
      lat: reverseBayPolygon[1].latitude,
      lng: reverseBayPolygon[1].longitude,
      label: 'Cone D (Reverse Bay Right)',
    },
  ];

  const checkpoints: RouteCheckpoint[] = [
    {
      id: 'ground_step_1_start',
      sequenceOrder: 1,
      checkpointType: 'START_LAUNCH',
      stepTitleEn: 'Step 1: Start & Launch',
      stepTitleTa: 'படி 1: தொடக்கம் & இயக்கம்',
      stepTitleHi: 'चरण 1: स्टार्ट और स्मूद लॉन्च',
      shortActionEn: 'Move smoothly forward into Start Gate',
      shortActionTa: 'தொடக்க பகுதிக்கு மெதுவாக முன்னேறவும்',
      shortActionHi: 'स्टार्ट गेट की ओर धीरे आगे बढ़ें',
      latitude: cp1StartGate.latitude,
      longitude: cp1StartGate.longitude,
      radiusMeters: Math.max(5.5, 7 * scale),
      speedLimitKmh: 18,
      minApproachSpeedKmh: 5,
      mandatoryStopDurationSec: 0,
      voicePromptEn:
        'Step 1: Release handbrake, check surroundings, and move smoothly forward through the green Start Gate.',
      voicePromptTa:
        'படி 1: ஹேண்ட்பிரேக்கை இறக்கி, சுற்றுப்புறத்தை சரிபார்த்து, பச்சை தொடக்கப் பகுதிக்குள் மெதுவாக முன்னேறவும்.',
      voicePromptHi:
        'चरण 1: हैंडब्रेक हटाएँ, चारों ओर देखें और हरे स्टार्ट गेट से होकर धीरे-धीरे आगे बढ़ें।',
    },
    {
      id: 'ground_step_2_brake',
      sequenceOrder: 2,
      checkpointType: 'STRAIGHT_BRAKE',
      stepTitleEn: 'Step 2: Straight & Brake Test',
      stepTitleTa: 'படி 2: நேர் ஓட்டம் & பிரேக் சோதனை',
      stepTitleHi: 'चरण 2: सीधी ड्राइव और ब्रेक टेस्ट',
      shortActionEn: 'Reach 15 km/h then brake smoothly to stop',
      shortActionTa: '15 கி.மீ வேகத்திற்குப் பின் மென்மையாக நிறுத்தவும்',
      shortActionHi: '15 किमी/घंटा तक चलें फिर स्मूद ब्रेक लगाकर रुकें',
      latitude: cp2BrakeBox.latitude,
      longitude: cp2BrakeBox.longitude,
      radiusMeters: Math.max(5.5, 6.5 * scale),
      speedLimitKmh: 25,
      minApproachSpeedKmh: 10,
      mandatoryStopDurationSec: 3,
      voicePromptEn:
        'Step 2: Drive straight ahead up to 15 to 20 kilometers per hour, then apply smooth brake and stop completely inside the Brake Box.',
      voicePromptTa:
        'படி 2: நேராக 15 முதல் 20 கி.மீ வேகத்தில் சென்று, பிரேக் பெட்டிக்குள் மென்மையாக முழுமையாக நிறுத்தவும்.',
      voicePromptHi:
        'चरण 2: सीधे 15 से 20 किमी प्रति घंटा की गति से चलें, फिर ब्रेक बॉक्स के अंदर आराम से पूरा रुकें।',
    },
    {
      id: 'ground_step_3_round',
      sequenceOrder: 3,
      checkpointType: 'ROUND_LOOP',
      stepTitleEn: 'Step 3: Round Loop Control',
      stepTitleTa: 'படி 3: வட்டப் பாதை திருப்பம்',
      stepTitleHi: 'चरण 3: राउंड लूप टर्न कंट्रोल',
      shortActionEn: 'Follow the circular loop at 10–15 km/h',
      shortActionTa: 'வட்டப் பாதையில் 10–15 கி.மீ வேகத்தில் செல்லவும்',
      shortActionHi: '10–15 किमी/घंटा पर गोलाकार लूप में चलें',
      latitude: cp3RoundExit.latitude,
      longitude: cp3RoundExit.longitude,
      radiusMeters: Math.max(5.5, 7 * scale),
      speedLimitKmh: 18,
      minApproachSpeedKmh: 5,
      mandatoryStopDurationSec: 0,
      arcGates: [
        { latitude: loopEastGate.latitude, longitude: loopEastGate.longitude, radiusMeters: 6.5 * scale },
        { latitude: loopFarGate.latitude, longitude: loopFarGate.longitude, radiusMeters: 6.5 * scale },
        { latitude: loopWestGate.latitude, longitude: loopWestGate.longitude, radiusMeters: 6.5 * scale },
      ],
      voicePromptEn:
        'Step 3: Steer smoothly around the circular round path at 10 to 15 kilometers per hour. Follow the full curve.',
      voicePromptTa:
        'படி 3: வட்டப் பாதையில் 10 முதல் 15 கி.மீ வேகத்தில் சீராக ஸ்டியரிங் திருப்பி முழு வட்டத்தையும் சுற்றி வரவும்.',
      voicePromptHi:
        'चरण 3: 10 से 15 किमी प्रति घंटा की गति से पूरे गोलाकार राउंड पाथ पर संतुलित मोड़ के साथ चलें।',
    },
    {
      id: 'ground_step_4_reverse',
      sequenceOrder: 4,
      checkpointType: 'REVERSE_PARK',
      stepTitleEn: 'Step 4: Reverse Parking',
      stepTitleTa: 'படி 4: ரிவர்ஸ் பார்க்கிங்',
      stepTitleHi: 'चरण 4: रिवर्स पार्किंग',
      shortActionEn: 'Pull past bay, stop, then reverse into box',
      shortActionTa: 'பேயை கடந்து நின்று, ரிவர்ஸில் உள்ளே வரவும்',
      shortActionHi: 'बे के आगे रुकें, फिर रिवर्स करके बॉक्स में पार्क करें',
      latitude: cp4ReverseBay.latitude,
      longitude: cp4ReverseBay.longitude,
      radiusMeters: Math.max(5, 6 * scale),
      speedLimitKmh: 12,
      minApproachSpeedKmh: 2,
      mandatoryStopDurationSec: 5,
      preStopZone: {
        latitude: cp4AlignStop.latitude,
        longitude: cp4AlignStop.longitude,
        radiusMeters: Math.max(5.5, 6.5 * scale),
        mandatoryStopDurationSec: 2,
      },
      voicePromptEn:
        'Step 4: Pull gently past the parking bay and stop first. Then check mirrors and reverse smoothly into the parking box.',
      voicePromptTa:
        'படி 4: பார்க்கிங் பேயை கடந்து முதலில் நிறுத்தவும். பின்னர் கண்ணாடிகளைப் பார்த்து மெதுவாக ரிவர்ஸ் செய்து பேக்குள் நிறுத்தவும்.',
      voicePromptHi:
        'चरण 4: पहले पार्किंग बे के आगे जाकर रुकें। फिर शीशे देखकर धीरे-धीरे रिवर्स करते हुए पार्किंग बॉक्स में पार्क करें।',
    },
    {
      id: 'ground_step_5_final',
      sequenceOrder: 5,
      checkpointType: 'FINAL_PARK',
      stepTitleEn: 'Step 5: Final Safe Park',
      stepTitleTa: 'படி 5: இறுதி பாதுகாப்பான நிறுத்தம்',
      stepTitleHi: 'चरण 5: फाइनल सुरक्षित स्टॉप',
      shortActionEn: 'Drive gently to Finish Bay and stop for 3s',
      shortActionTa: 'இறுதி நிறுத்தத்தில் 3 வினாடி முழுமையாக நிறுத்தவும்',
      shortActionHi: 'फिनिश बे में रुकें और हैंडब्रेक लगाएं',
      latitude: cp5FinalPark.latitude,
      longitude: cp5FinalPark.longitude,
      radiusMeters: Math.max(5.5, 6.5 * scale),
      speedLimitKmh: 15,
      minApproachSpeedKmh: 2,
      mandatoryStopDurationSec: 3,
      voicePromptEn:
        'Final Step: Pull forward gently to the green Finish Bay, stop completely, shift to Neutral or Park, and engage the handbrake.',
      voicePromptTa:
        'இறுதி படி: பச்சை இறுதி நிறுத்தப் பகுதிக்கு மெதுவாகச் சென்று முழுமையாக நிறுத்தி, ஹேண்ட்பிரேக்கை போடவும்.',
      voicePromptHi:
        'अंतिम चरण: हरे फिनिश बे तक धीरे आएं, गाड़ी पूरी तरह रोकें, न्यूट्रल या पार्क में डालें और हैंडब्रेक लगाएं।',
    },
  ];

  return {
    groundCenter: { latitude: centerLat, longitude: centerLng },
    headingDeg,
    footprintSize,
    footprintWidthMeters,
    footprintLengthMeters,
    geofenceRadiusMeters,
    geofenceMaxAllowedRadiusMeters,
    carStartCoordinate,
    footprintPolygon,
    reverseBayPolygon,
    routePolyline,
    optionalCones,
    checkpoints,
  };
}

export function getStepPhaseList(): DrivingStepPhase[] {
  return [
    'START_LAUNCH',
    'STRAIGHT_BRAKE',
    'ROUND_LOOP',
    'REVERSE_PARK',
    'FINAL_PARK',
  ];
}
