import React from 'react';
import Svg, { Circle, Path, Rect, Line, G, Text as SvgText } from 'react-native-svg';

export type DrivingStepPhase =
  | 'START_LAUNCH'
  | 'STRAIGHT_BRAKE'
  | 'ROUND_LOOP'
  | 'REVERSE_PARK'
  | 'FINAL_PARK';

interface ManeuverIconProps {
  phase: DrivingStepPhase;
  size?: number;
  color?: string;
  accentColor?: string;
}

/**
 * High-contrast vector icon for each of the 5 Empty Ground test steps.
 */
export const ManeuverPhaseIcon: React.FC<ManeuverIconProps> = ({
  phase,
  size = 36,
  color = '#2563EB',
  accentColor = '#10B981',
}) => {
  switch (phase) {
    case 'START_LAUNCH':
      return (
        <Svg width={size} height={size} viewBox="0 0 36 36" fill="none">
          <Circle cx="18" cy="18" r="16" fill={accentColor} fillOpacity={0.14} />
          <Path
            d="M12 24V12M12 12L8 16M12 12L16 16"
            stroke={accentColor}
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Rect x="20" y="13" width="8" height="12" rx="3" stroke={color} strokeWidth={2.2} />
          <Circle cx="24" cy="17" r="1.5" fill={accentColor} />
        </Svg>
      );

    case 'STRAIGHT_BRAKE':
      return (
        <Svg width={size} height={size} viewBox="0 0 36 36" fill="none">
          <Circle cx="18" cy="18" r="16" fill={color} fillOpacity={0.14} />
          <Line
            x1="10"
            y1="26"
            x2="10"
            y2="13"
            stroke={color}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
          <Path
            d="M7 16L10 12L13 16"
            stroke={color}
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Rect x="17" y="9" width="11" height="8" rx="2" stroke="#EF4444" strokeWidth={2.2} />
          <Line x1="17" y1="22" x2="28" y2="22" stroke="#EF4444" strokeWidth={2.6} strokeLinecap="round" />
        </Svg>
      );

    case 'ROUND_LOOP':
      return (
        <Svg width={size} height={size} viewBox="0 0 36 36" fill="none">
          <Circle cx="18" cy="18" r="16" fill={color} fillOpacity={0.14} />
          <Path
            d="M25.5 14.5C24.2 11.2 21.3 9 18 9C13.03 9 9 13.03 9 18C9 22.97 13.03 27 18 27C22.4 27 26.05 23.85 26.85 19.65"
            stroke={color}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
          <Path
            d="M22.5 15H26.5V11"
            stroke={accentColor}
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Circle cx="18" cy="18" r="3" fill={accentColor} />
        </Svg>
      );

    case 'REVERSE_PARK':
      return (
        <Svg width={size} height={size} viewBox="0 0 36 36" fill="none">
          <Circle cx="18" cy="18" r="16" fill="#F59E0B" fillOpacity={0.16} />
          <Rect
            x="9"
            y="8"
            width="10"
            height="14"
            rx="2.5"
            stroke={accentColor}
            strokeWidth={2}
            strokeDasharray="3 2"
          />
          <Path
            d="M24 27C24 22 21 19 14 19M14 19L17 16M14 19L17 22"
            stroke="#F59E0B"
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );

    case 'FINAL_PARK':
    default:
      return (
        <Svg width={size} height={size} viewBox="0 0 36 36" fill="none">
          <Circle cx="18" cy="18" r="16" fill={accentColor} fillOpacity={0.16} />
          <Rect x="10" y="9" width="16" height="18" rx="4" stroke={accentColor} strokeWidth={2.2} />
          <Path
            d="M14 18.5L17 21.5L22.5 15"
            stroke={accentColor}
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
  }
};

interface MountTiltLevelProps {
  pitchDeg: number;
  rollDeg: number;
  isStable: boolean;
  isUpright: boolean;
  size?: number;
}

/**
 * Interactive pitch/roll mount stability ring for MountCalibrationScreen.
 */
export const MountTiltLevel: React.FC<MountTiltLevelProps> = ({
  pitchDeg,
  rollDeg,
  isStable,
  isUpright,
  size = 132,
}) => {
  const ready = isStable && isUpright;
  const ringColor = ready ? '#10B981' : isUpright ? '#F59E0B' : '#EF4444';
  const clampedRollOffset = Math.max(-28, Math.min(28, rollDeg * 1.1));
  const clampedPitchOffset = Math.max(-28, Math.min(28, (pitchDeg - 75) * 0.9));

  return (
    <Svg width={size} height={size} viewBox="0 0 132 132" fill="none">
      <Circle cx="66" cy="66" r="58" stroke="#334155" strokeWidth="2.5" strokeDasharray="5 4" />
      <Circle cx="66" cy="66" r="40" stroke={ringColor} strokeWidth="2" opacity={0.45} />
      <Circle cx="66" cy="66" r="18" stroke={ringColor} strokeWidth="2.2" />
      <Line x1="16" y1="66" x2="116" y2="66" stroke="#475569" strokeWidth="1" />
      <Line x1="66" y1="16" x2="66" y2="116" stroke="#475569" strokeWidth="1" />
      <G transform={`translate(${clampedRollOffset}, ${clampedPitchOffset})`}>
        <Circle cx="66" cy="66" r="11" fill={ringColor} />
        <Circle cx="66" cy="66" r="4" fill="#FFFFFF" />
      </G>
    </Svg>
  );
};

/**
 * Typed react-native-svg top-down blueprint for optional traffic cone placement.
 */
export const ConeLayoutBlueprintDiagram: React.FC<{ width?: number | string; height?: number }> = ({
  width = '100%',
  height = 200,
}) => (
  <Svg width={width} height={height} viewBox="0 0 340 220" fill="none">
    <Rect x="4" y="4" width="332" height="212" rx="16" fill="#0F172A" stroke="#334155" strokeWidth="2" />
    <Rect
      x="18"
      y="18"
      width="304"
      height="184"
      rx="12"
      fill="#1E293B"
      stroke="#10B981"
      strokeWidth="2"
      strokeDasharray="6 4"
    />
    <Line
      x1="40"
      y1="110"
      x2="295"
      y2="110"
      stroke="#38BDF8"
      strokeWidth="2"
      strokeDasharray="5 5"
      opacity={0.7}
    />
    <Rect x="34" y="92" width="44" height="36" rx="8" fill="#2563EB" stroke="#93C5FD" strokeWidth="2" />
    <Path d="M52 104L64 110L52 116V104Z" fill="#FFFFFF" />

    <Circle cx="135" cy="74" r="9" fill="#F97316" stroke="#FFFFFF" strokeWidth="2" />
    <Circle cx="135" cy="74" r="3" fill="#FFFFFF" />
    <SvgText x="135" y="58" fill="#FDBA74" fontSize="10" fontWeight="bold" textAnchor="middle">
      A (10m)
    </SvgText>

    <Circle cx="205" cy="146" r="9" fill="#F97316" stroke="#FFFFFF" strokeWidth="2" />
    <Circle cx="205" cy="146" r="3" fill="#FFFFFF" />
    <SvgText x="205" y="169" fill="#FDBA74" fontSize="10" fontWeight="bold" textAnchor="middle">
      B (20m)
    </SvgText>

    <Path
      d="M135 110 C150 65, 220 65, 225 110 C220 155, 155 155, 145 118"
      stroke="#60A5FA"
      strokeWidth="2.5"
      strokeDasharray="4 4"
      fill="none"
    />

    <Rect
      x="248"
      y="40"
      width="54"
      height="34"
      rx="5"
      fill="rgba(16, 185, 129, 0.16)"
      stroke="#10B981"
      strokeWidth="2"
    />
    <SvgText x="275" y="61" fill="#6EE7B7" fontSize="9" fontWeight="bold" textAnchor="middle">
      5.5 x 2.8m
    </SvgText>

    <Circle cx="248" cy="40" r="8" fill="#F97316" stroke="#FFFFFF" strokeWidth="2" />
    <Circle cx="248" cy="74" r="8" fill="#F97316" stroke="#FFFFFF" strokeWidth="2" />
    <SvgText x="275" y="31" fill="#FDBA74" fontSize="10" fontWeight="bold" textAnchor="middle">
      Cones C &amp; D
    </SvgText>

    <Line x1="34" y1="186" x2="302" y2="186" stroke="#94A3B8" strokeWidth="1.5" />
    <SvgText x="168" y="181" fill="#CBD5E1" fontSize="10" fontWeight="bold" textAnchor="middle">
      35m x 25m Clear Empty Ground
    </SvgText>
  </Svg>
);
