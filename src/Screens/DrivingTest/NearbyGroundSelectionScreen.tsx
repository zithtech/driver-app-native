import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Modal,
  Linking,
  Platform,
  ActivityIndicator,
  AppState,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapView, { Marker, Polygon, Polyline, Circle, PROVIDER_GOOGLE } from 'react-native-maps';
import Geolocation from 'react-native-geolocation-service';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../context/ThemeContext';
import { Text } from '../../Components';
import { GOOGLE_MAPS_API_KEY } from '../../constant/config';
import { useLazyGetNearbyDrivingGroundsQuery } from '../../service/driverApi';
import DrivingTelemetryService from '../../services/DrivingTelemetryService';
import {
  generateEmptyGroundCourse,
  GroundFootprintSize,
} from '../../services/GroundCourseGenerator';
import { ManeuverPhaseIcon, DrivingStepPhase, ConeLayoutBlueprintDiagram } from '../../Components/DrivingTest/ManeuverVisuals';
import { MountCalibration_Nav } from '../../Navigations/navigations';

interface CandidateGround {
  id: string;
  source: 'VERIFIED' | 'PLACES' | 'CUSTOM_PINNED';
  name: string;
  latitude: number;
  longitude: number;
  recommendedHeadingDeg?: number;
  subtitle: string;
}

const NearbyGroundSelectionScreen = ({ navigation, route }: any) => {
  const { theme, isDark } = useAppTheme();
  const fonts = theme.fonts as any;
  const { t } = useTranslation();

  const mapRef = useRef<MapView>(null);
  const [fetchNearbyGrounds] = useLazyGetNearbyDrivingGroundsQuery();

  const initialLat = typeof route?.params?.initialLat === 'number' ? route.params.initialLat : 13.0827;
  const initialLng = typeof route?.params?.initialLng === 'number' ? route.params.initialLng : 80.2707;
  const initialAcc = typeof route?.params?.gpsAccuracy === 'number' ? route.params.gpsAccuracy : 10;

  const [driverPos, setDriverPos] = useState({
    latitude: initialLat,
    longitude: initialLng,
    heading: 0,
    accuracy: initialAcc,
  });

  const [selectedGround, setSelectedGround] = useState<CandidateGround>({
    id: 'custom_current_ground',
    source: 'CUSTOM_PINNED',
    name: 'Current Open Ground',
    latitude: initialLat,
    longitude: initialLng,
    recommendedHeadingDeg: 0,
    subtitle: 'Pinned at your current open space',
  });

  const [nearbyCandidates, setNearbyCandidates] = useState<CandidateGround[]>([]);
  const [isSearchingGrounds, setIsSearchingGrounds] = useState(false);
  const [headingDeg, setHeadingDeg] = useState(0);
  const [footprintSize, setFootprintSize] = useState<GroundFootprintSize>('STANDARD');
  const [conesUsed, setConesUsed] = useState(false);
  const [showConeModal, setShowConeModal] = useState(false);

  // Watch live GPS while selecting/walking to the ground
  useEffect(() => {
    const watchId = Geolocation.watchPosition(
      (pos) => {
        setDriverPos({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          heading: typeof pos.coords.heading === 'number' && pos.coords.heading >= 0 ? pos.coords.heading : 0,
          accuracy: pos.coords.accuracy ?? 10,
        });
      },
      () => {},
      {
        enableHighAccuracy: true,
        distanceFilter: 2,
        interval: 2000,
        fastestInterval: 1000,
      }
    );

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        Geolocation.getCurrentPosition(
          (pos) => {
            setDriverPos({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              heading: typeof pos.coords.heading === 'number' && pos.coords.heading >= 0 ? pos.coords.heading : 0,
              accuracy: pos.coords.accuracy ?? 10,
            });
          },
          () => {},
          { enableHighAccuracy: true, timeout: 6000, maximumAge: 2000 }
        );
      }
    });

    return () => {
      Geolocation.clearWatch(watchId);
      appSub.remove();
    };
  }, []);

  // Discover curated backend grounds + Google Places open grounds nearby
  useEffect(() => {
    let active = true;
    const discoverGrounds = async () => {
      setIsSearchingGrounds(true);
      const list: CandidateGround[] = [
        {
          id: 'custom_current_ground',
          source: 'CUSTOM_PINNED',
          name: 'My Current Ground',
          latitude: initialLat,
          longitude: initialLng,
          subtitle: 'Use current open spot',
        },
      ];

      try {
        const res = await fetchNearbyGrounds({
          lat: initialLat,
          lng: initialLng,
          radiusKm: 15,
        }).unwrap();
        if (active && Array.isArray(res?.grounds)) {
          res.grounds.forEach((g: any, i: number) => {
            if (typeof g.latitude === 'number' && typeof g.longitude === 'number') {
              list.push({
                id: g.id || `verified_${i}`,
                source: 'VERIFIED',
                name: g.name || 'Verified Test Ground',
                latitude: g.latitude,
                longitude: g.longitude,
                recommendedHeadingDeg: g.recommendedHeadingDeg ?? 0,
                subtitle: 'Verified Open Ground',
              });
            }
          });
        }
      } catch {
        // Endpoint optional on older backends — continue cleanly with Places + custom pin
      }

      if (GOOGLE_MAPS_API_KEY) {
        try {
          const url =
            `https://maps.googleapis.com/maps/api/place/nearbysearch/json` +
            `?location=${initialLat},${initialLng}&radius=8000` +
            `&keyword=${encodeURIComponent('playground OR open ground OR stadium OR parking')}` +
            `&key=${GOOGLE_MAPS_API_KEY}`;
          const resp = await fetch(url);
          const json = await resp.json();
          if (active && json?.status === 'OK' && Array.isArray(json.results)) {
            json.results.slice(0, 5).forEach((place: any, i: number) => {
              const loc = place?.geometry?.location;
              if (loc && typeof loc.lat === 'number' && typeof loc.lng === 'number') {
                list.push({
                  id: place.place_id || `place_${i}`,
                  source: 'PLACES',
                  name: place.name || 'Nearby Open Ground',
                  latitude: loc.lat,
                  longitude: loc.lng,
                  subtitle: place.vicinity || 'Suggested open area',
                });
              }
            });
          }
        } catch {
          // Offline / Places unavailable — custom pin always works
        }
      }

      if (active) {
        setNearbyCandidates(list);
        setIsSearchingGrounds(false);
      }
    };

    discoverGrounds();
    return () => {
      active = false;
    };
  }, [initialLat, initialLng, fetchNearbyGrounds]);

  const coursePlan = useMemo(
    () =>
      generateEmptyGroundCourse({
        centerLat: selectedGround.latitude,
        centerLng: selectedGround.longitude,
        headingDeg,
        footprintSize,
      }),
    [selectedGround.latitude, selectedGround.longitude, headingDeg, footprintSize]
  );

  const distanceToGroundMeters = Math.round(
    DrivingTelemetryService.calculateDistanceMeters(
      driverPos.latitude,
      driverPos.longitude,
      selectedGround.latitude,
      selectedGround.longitude
    )
  );

  const isOnSite = distanceToGroundMeters <= 50;
  const isAccuracyAcceptable = driverPos.accuracy <= 20;

  const handlePinCurrentLocation = () => {
    const pinned: CandidateGround = {
      id: 'custom_current_ground',
      source: 'CUSTOM_PINNED',
      name: 'Current Open Ground',
      latitude: driverPos.latitude,
      longitude: driverPos.longitude,
      subtitle: 'Pinned at your current open space',
    };
    setSelectedGround(pinned);
    mapRef.current?.animateToRegion(
      {
        latitude: driverPos.latitude,
        longitude: driverPos.longitude,
        latitudeDelta: 0.0012,
        longitudeDelta: 0.0012,
      },
      450
    );
  };

  const handleSelectCandidate = (candidate: CandidateGround) => {
    if (candidate.id === 'custom_current_ground') {
      handlePinCurrentLocation();
      return;
    }
    setSelectedGround(candidate);
    if (typeof candidate.recommendedHeadingDeg === 'number') {
      setHeadingDeg(candidate.recommendedHeadingDeg);
    }
    mapRef.current?.animateToRegion(
      {
        latitude: candidate.latitude,
        longitude: candidate.longitude,
        latitudeDelta: 0.0015,
        longitudeDelta: 0.0015,
      },
      500
    );
  };

  const handleMapTap = (e: any) => {
    const coord = e?.nativeEvent?.coordinate;
    if (!coord) return;
    setSelectedGround({
      id: 'custom_pinned_map',
      source: 'CUSTOM_PINNED',
      name: 'Pinned Empty Ground',
      latitude: coord.latitude,
      longitude: coord.longitude,
      subtitle: 'Custom satellite pin',
    });
  };

  const handleOpenGoogleMaps = () => {
    const { latitude, longitude } = selectedGround;
    const url = Platform.select({
      ios: `maps://app?daddr=${latitude},${longitude}&dirflg=d`,
      android: `google.navigation:q=${latitude},${longitude}`,
    });
    if (url) {
      Linking.openURL(url).catch(() => {
        Linking.openURL(
          `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=driving`
        );
      });
    }
  };

  const handleToggleCones = () => {
    const next = !conesUsed;
    setConesUsed(next);
    if (next) {
      setShowConeModal(true);
    }
  };

  const handleConfirmGround = () => {
    if (!isOnSite) {
      handleOpenGoogleMaps();
      return;
    }

    navigation.navigate(MountCalibration_Nav, {
      supportsConcurrentCamera: route?.params?.supportsConcurrentCamera ?? false,
      deviceModel: route?.params?.deviceModel || Platform.OS,
      voiceLang: route?.params?.voiceLang || 'en',
      groundInfo: {
        source: selectedGround.source,
        groundId: selectedGround.source === 'VERIFIED' ? selectedGround.id : undefined,
        name: selectedGround.name,
        centerLat: selectedGround.latitude,
        centerLng: selectedGround.longitude,
        radiusMeters: coursePlan.geofenceRadiusMeters,
        headingDeg,
        footprintWidthM: coursePlan.footprintWidthMeters,
        footprintLengthM: coursePlan.footprintLengthMeters,
        conesUsed,
      },
      coursePlan,
    });
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={[fonts.bold, styles.headerTitle, { color: theme.colors.text }]}>
            {t('select_empty_ground', 'Select Nearby Empty Ground')}
          </Text>
          <Text style={[styles.headerSub, { color: isDark ? '#94A3B8' : '#64748B' }]}>
            Tap satellite map to adjust • GPS ±{Math.round(driverPos.accuracy)}m
          </Text>
        </View>
        <TouchableOpacity style={styles.backBtn} onPress={handlePinCurrentLocation}>
          <Ionicons name="locate" size={22} color="#2563EB" />
        </TouchableOpacity>
      </View>

      {/* SATELLITE MAP WITH FOOTPRINT & DYNAMIC MANEUVER OVERLAY */}
      <View style={styles.mapWrapper}>
        <MapView
          ref={mapRef}
          provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
          style={StyleSheet.absoluteFillObject}
          mapType="hybrid"
          initialRegion={{
            latitude: selectedGround.latitude,
            longitude: selectedGround.longitude,
            latitudeDelta: 0.0012,
            longitudeDelta: 0.0012,
          }}
          showsUserLocation
          showsCompass
          onPress={handleMapTap}
        >
          {/* Geofence boundary circle */}
          <Circle
            center={coursePlan.groundCenter}
            radius={coursePlan.geofenceMaxAllowedRadiusMeters}
            strokeColor="rgba(245, 158, 11, 0.85)"
            fillColor="rgba(245, 158, 11, 0.08)"
            strokeWidth={2}
          />

          {/* Clear Empty Ground Footprint */}
          <Polygon
            coordinates={coursePlan.footprintPolygon}
            strokeColor="#10B981"
            fillColor="rgba(16, 185, 129, 0.18)"
            strokeWidth={2.5}
          />

          {/* Reverse Bay Polygon */}
          <Polygon
            coordinates={coursePlan.reverseBayPolygon}
            strokeColor="#38BDF8"
            fillColor="rgba(56, 189, 248, 0.35)"
            strokeWidth={2}
          />

          {/* 5-Step Course Preview Path */}
          <Polyline
            coordinates={coursePlan.routePolyline}
            strokeColor="#60A5FA"
            strokeWidth={3}
          />

          {/* Selected Ground Center Marker */}
          <Marker
            coordinate={coursePlan.groundCenter}
            title={selectedGround.name}
            pinColor="#10B981"
          />

          {/* Optional Cones Markers */}
          {conesUsed &&
            coursePlan.optionalCones.map((cone, idx) => (
              <Marker
                key={`cone_${idx}`}
                coordinate={{ latitude: cone.lat, longitude: cone.lng }}
                title={cone.label}
                pinColor="#F97316"
              />
            ))}
        </MapView>

        {/* FLOATING NEARBY GROUNDS PILLS */}
        <View style={styles.candidatesStrip}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 12 }}>
            {nearbyCandidates.map((c) => {
              const isSelected = selectedGround.id === c.id;
              const dist = Math.round(
                DrivingTelemetryService.calculateDistanceMeters(
                  driverPos.latitude,
                  driverPos.longitude,
                  c.latitude,
                  c.longitude
                )
              );
              return (
                <TouchableOpacity
                  key={c.id}
                  style={[
                    styles.candidateChip,
                    isSelected && styles.candidateChipActive,
                  ]}
                  onPress={() => handleSelectCandidate(c)}
                >
                  <Ionicons
                    name={c.source === 'VERIFIED' ? 'shield-checkmark' : c.source === 'PLACES' ? 'leaf' : 'pin'}
                    size={13}
                    color={isSelected ? '#FFFFFF' : '#10B981'}
                    style={{ marginRight: 5 }}
                  />
                  <Text
                    style={[
                      styles.candidateText,
                      isSelected && { color: '#FFFFFF' },
                    ]}
                    numberOfLines={1}
                  >
                    {c.name} ({dist < 1000 ? `${dist}m` : `${(dist / 1000).toFixed(1)}km`})
                  </Text>
                </TouchableOpacity>
              );
            })}
            {isSearchingGrounds && (
              <View style={styles.candidateChip}>
                <ActivityIndicator size="small" color="#2563EB" />
              </View>
            )}
          </ScrollView>
        </View>
      </View>

      {/* BOTTOM CONTROLS PANEL */}
      <View style={[styles.controlPanel, { backgroundColor: theme.colors.card }]}>
        {/* Proximity & Footprint Controls */}
        <View style={styles.statusRow}>
          <View
            style={[
              styles.proximityBadge,
              { backgroundColor: isOnSite ? '#ECFDF5' : '#FFFBEB' },
            ]}
          >
            <Ionicons
              name={isOnSite ? 'checkmark-circle' : 'navigate'}
              size={15}
              color={isOnSite ? '#059669' : '#D97706'}
              style={{ marginRight: 5 }}
            />
            <Text style={{ fontSize: 11.5, fontWeight: '700', color: isOnSite ? '#059669' : '#B45309' }}>
              {isOnSite
                ? `On-Site Ready (${distanceToGroundMeters}m)`
                : `${distanceToGroundMeters}m away — Move inside 50m`}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.sizeToggleBtn}
            onPress={() =>
              setFootprintSize((prev) => (prev === 'STANDARD' ? 'COMPACT' : 'STANDARD'))
            }
          >
            <Text style={styles.sizeToggleText}>
              {footprintSize === 'STANDARD' ? '35×25m' : '25×20m'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Rotation Alignment Bar */}
        <View style={styles.rotateRow}>
          <Text style={[styles.rotateLabel, { color: isDark ? '#CBD5E1' : '#475569' }]}>
            Course Angle ({headingDeg}°)
          </Text>
          <View style={styles.rotateBtns}>
            <TouchableOpacity
              style={styles.rotateBtn}
              onPress={() => setHeadingDeg((h) => (h - 15 + 360) % 360)}
            >
              <Ionicons name="refresh-outline" size={14} color="#2563EB" style={{ transform: [{ scaleX: -1 }] }} />
              <Text style={styles.rotateBtnText}>-15°</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.rotateBtn}
              onPress={() => setHeadingDeg(Math.round(driverPos.heading || 0))}
            >
              <Text style={styles.rotateBtnText}>Car Dir</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.rotateBtn}
              onPress={() => setHeadingDeg((h) => (h + 15) % 360)}
            >
              <Text style={styles.rotateBtnText}>+15°</Text>
              <Ionicons name="refresh-outline" size={14} color="#2563EB" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Optional Cones Helper Toggle */}
        <View
          style={[
            styles.coneToggleRow,
            { backgroundColor: isDark ? '#1E293B' : '#F8FAFC', borderColor: conesUsed ? '#F97316' : isDark ? '#334155' : '#E2E8F0' },
          ]}
        >
          <TouchableOpacity style={styles.coneToggleLeft} onPress={handleToggleCones} activeOpacity={0.8}>
            <Ionicons
              name={conesUsed ? 'checkbox' : 'square-outline'}
              size={22}
              color={conesUsed ? '#F97316' : '#94A3B8'}
            />
            <View style={{ marginLeft: 8, flex: 1 }}>
              <Text style={[fonts.bold, { fontSize: 12.5, color: theme.colors.text }]}>
                I placed optional traffic cones / soft markers
              </Text>
              <Text style={{ fontSize: 11, color: isDark ? '#94A3B8' : '#64748B' }}>
                {conesUsed
                  ? 'Cones A–D shown on map (Tap Guide for spacing)'
                  : 'Optional — leave unchecked for virtual map markers'}
              </Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity style={styles.coneGuideBtn} onPress={() => setShowConeModal(true)}>
            <Text style={styles.coneGuideBtnText}>Guide</Text>
          </TouchableOpacity>
        </View>

        {/* Primary CTA */}
        <TouchableOpacity
          style={[
            styles.confirmBtn,
            !isOnSite && { backgroundColor: '#2563EB' },
            isOnSite && !isAccuracyAcceptable && { backgroundColor: '#94A3B8' },
          ]}
          disabled={isOnSite && !isAccuracyAcceptable}
          onPress={handleConfirmGround}
          activeOpacity={0.85}
        >
          <Ionicons
            name={isOnSite ? 'phone-portrait-outline' : 'navigate'}
            size={20}
            color="#FFFFFF"
            style={{ marginRight: 8 }}
          />
          <Text style={[fonts.bold, styles.confirmBtnText]}>
            {!isOnSite
              ? 'Navigate to Ground (Google Maps)'
              : !isAccuracyAcceptable
              ? `Waiting for Strong GPS (±${Math.round(driverPos.accuracy)}m)`
              : 'Confirm Ground & Align Phone Holder'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* OPTIONAL CONES PLACEMENT BLUEPRINT MODAL */}
      <Modal visible={showConeModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.colors.card }]}>
            <View style={styles.modalHeader}>
              <Text style={[fonts.bold, { fontSize: 16, color: theme.colors.text }]}>
                Optional Cone Placement Blueprint
              </Text>
              <TouchableOpacity onPress={() => setShowConeModal(false)}>
                <Ionicons name="close" size={22} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
            <View style={styles.svgContainer}>
              <ConeLayoutBlueprintDiagram width="100%" height={200} />
            </View>
            <Text style={[styles.modalBody, { color: isDark ? '#CBD5E1' : '#475569' }]}>
              • <Text style={{ fontWeight: '700' }}>Optional only</Text>: You can run the full test without cones using virtual ground markers.{'\n'}
              • If using cones/plastic bottles: place <Text style={{ fontWeight: '700' }}>Cone A</Text> at ~10m ahead, <Text style={{ fontWeight: '700' }}>Cone B</Text> at ~20m turn curve, and <Text style={{ fontWeight: '700' }}>Cones C &amp; D</Text> 2.8m apart at the Reverse Bay mouth.{'\n'}
              • Never use rocks, bricks, or heavy metal blocks.
            </Text>
            <TouchableOpacity style={styles.modalDoneBtn} onPress={() => setShowConeModal(false)}>
              <Text style={[fonts.bold, { color: '#FFFFFF', fontSize: 14 }]}>Got It</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

export default NearbyGroundSelectionScreen;

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  backBtn: { padding: 6 },
  headerTitle: { fontSize: 16 },
  headerSub: { fontSize: 11, marginTop: 1 },
  mapWrapper: { flex: 1, position: 'relative' },
  candidatesStrip: {
    position: 'absolute',
    top: 10,
    left: 0,
    right: 0,
  },
  candidateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 20,
    maxWidth: 220,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  candidateChipActive: {
    backgroundColor: '#10B981',
  },
  candidateText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  controlPanel: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  proximityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  sizeToggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(37, 99, 235, 0.12)',
  },
  sizeToggleText: {
    color: '#2563EB',
    fontSize: 11.5,
    fontWeight: '800',
  },
  rotateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  rotateLabel: { fontSize: 12, fontWeight: '600' },
  rotateBtns: { flexDirection: 'row', gap: 6 },
  rotateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(37, 99, 235, 0.1)',
  },
  rotateBtnText: { color: '#2563EB', fontSize: 11.5, fontWeight: '700' },
  coneToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  coneToggleLeft: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  coneGuideBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FFF7ED',
    marginLeft: 8,
  },
  coneGuideBtnText: {
    color: '#EA580C',
    fontSize: 11.5,
    fontWeight: '800',
  },
  confirmBtn: {
    flexDirection: 'row',
    height: 48,
    borderRadius: 12,
    backgroundColor: '#10B981',
    justifyContent: 'center',
    alignItems: 'center',
  },
  confirmBtnText: { color: '#FFFFFF', fontSize: 14.5 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  svgContainer: {
    alignItems: 'center',
    marginBottom: 12,
  },
  modalBody: {
    fontSize: 12.5,
    lineHeight: 19,
    marginBottom: 14,
  },
  modalDoneBtn: {
    height: 46,
    borderRadius: 12,
    backgroundColor: '#10B981',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
