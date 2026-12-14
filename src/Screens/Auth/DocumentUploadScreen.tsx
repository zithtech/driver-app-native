import {
  View,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  Animated,
  StyleSheet,
  Platform,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  ToastAndroid,
} from 'react-native';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useTheme } from '@react-navigation/native';
import ImagePicker from 'react-native-image-crop-picker';
import DocumentScanner from 'react-native-document-scanner-plugin';
import { pick, types } from '@react-native-documents/picker';
import { useDispatch, useSelector } from 'react-redux';
import Ionicons from 'react-native-vector-icons/Ionicons';
import Svg, { Circle } from 'react-native-svg';
import { HapticFeedbackTypes } from 'react-native-haptic-feedback';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Styles } from '../../lib/styles';
import { Text } from '../../Components';
import Button from '../../Components/Button';
import { setUser } from '../../redux/userSlice';
import { useGetDocUploadUrlMutation, useSaveDocumentMutation } from '../../service/driverApi';
import { documentApi } from '../../api/documentApi';
import AppStatusBar from '../../Components/AppStatusBar';
import { useAlert } from '../../context/AlertContext';
import { useToast } from '../../context/ToastContext';
import { useAppTheme } from '../../context/ThemeContext';
import { useTranslation } from 'react-i18next';
import DocGuidelines from '../../Components/DocGuidelines';
import { useHaptic } from '../../hooks/useHaptic';
import ImageZoomModal from '../../Components/ImageZoomModal';
import { ImageSourcePicker, DocSubmissionResultModal } from '../../Components';
import type { ImageSourcePickerRef } from '../../Components/ImageSourcePicker';
import type { OCRErrorCode } from '../../Components/DocSubmissionResultModal';
import { checkCameraPermission, checkPhotoLibraryPermission, goToSettings } from '../../utils/permissionUtils';
import { useResponsive } from '../../lib/scale';

/* ================= IMAGE VALIDATION ================= */

const MIN_FILE_SIZE = 50 * 1024; // 50KB
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

/* ================= SCREEN ================= */

const DocumentUploadScreen: React.FC<any> = ({ navigation, route }) => {
  const { doc } = route?.params || {}; // We now pass the full doc object
  const { side = ['front'], labelKey = 'document', backendType = 'document', key: docKey = 'Document' } = doc || {};

  const { colors, fonts } = useTheme() as any;
  const { theme, isDark } = useAppTheme();
  const { showAlert } = useAlert();
  const dispatch = useDispatch();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { triggerHaptic } = useHaptic();
  const { rs, rvs, rms, cs, selectByDevice, isSmallDevice, isMediumDevice, isLargeDevice, isTablet } = useResponsive();
  const user = useSelector((state: any) => state.userSlice.user);

  const [images, setImages] = useState<Record<string, string>>({});
  const [uploadingSide, setUploadingSide] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [currentlyUploading, setCurrentlyUploading] = useState<Record<string, boolean>>({});
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});
  const [successfulUploads, setSuccessfulUploads] = useState<Record<string, string>>({});
  const [uploadErrors, setUploadErrors] = useState<Record<string, boolean>>({});
  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const [submissionStatus, setSubmissionStatus] = useState<'success' | 'failed' | null>(null);
  const [ocrErrorCode, setOcrErrorCode] = useState<OCRErrorCode | null>(null);
  const [ocrErrorMessage, setOcrErrorMessage] = useState<string | null>(null);
  const [uploadStage, setUploadStage] = useState<'uploading' | 'verifying' | 'saving' | null>(null);

  const imagePickerRef = useRef<ImageSourcePickerRef>(null);

  const [getUploadUrl] = useGetDocUploadUrlMutation();
  const [saveDocument] = useSaveDocumentMutation();

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Pulse animation
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.1,
          duration: 1500,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: true,
        }),
      ])
    ).start();

    // Rotation animation for the scan ring
    Animated.loop(
      Animated.timing(rotateAnim, {
        toValue: 1,
        duration: 3000,
        useNativeDriver: true,
      })
    ).start();
  }, [pulseAnim, rotateAnim]);

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  /* ---------------- PICK IMAGE ---------------- */
  const pickImage = async (sideName: string, fromCamera = false) => {
    if (!ImagePicker) {
      showAlert({
        title: t('error'),
        message: 'Image Picker module is not available.',
        singleButton: true,
        icon: 'alert-circle-outline',
      });
      return;
    }

    // --- PERMISSION CHECK ---
    const hasPermission = fromCamera
      ? await checkCameraPermission()
      : await checkPhotoLibraryPermission();

    if (!hasPermission) {
      showAlert({
        title: t(fromCamera ? 'camera_permission' : 'gallery_permission') || 'Permission Required',
        message: t(fromCamera ? 'camera_permission_msg' : 'gallery_permission_msg') || 'Please enable access to continue.',
        confirmText: t('go_to_settings') || 'Settings',
        onConfirm: () => goToSettings(),
        cancelText: t('cancel') || 'Cancel',
      });
      return;
    }

    try {
      setUploadingSide(sideName);

      const isSelfie = docKey === 'Profile_Selfie';
      let rawPath = '';

      if (fromCamera && !isSelfie) {
        // Document Scan Flow
        const { scannedImages } = await DocumentScanner.scanDocument({
          maxNumDocuments: 1,
          croppedImageQuality: 100,
        });

        if (scannedImages && scannedImages.length > 0) {
          rawPath = scannedImages[0];
        } else {
          // User cancelled scanner
          setUploadingSide(null);
          return;
        }
      } else if (fromCamera && isSelfie) {
        // Smart Selfie Flow
        setUploadingSide(null);
        navigation.navigate('SmartSelfieScreen', {
          onCapture: (photoPath: string) => {
            const finalPath = photoPath.startsWith('http') || photoPath.startsWith('file://') || photoPath.startsWith('content://')
              ? photoPath
              : 'file://' + photoPath;

            setImages(prev => ({
              ...prev,
              [sideName]: finalPath,
            }));
            setUploadErrors(prev => ({ ...prev, [sideName]: false }));
            setSuccessfulUploads(prev => ({ ...prev, [sideName]: '' }));
            triggerHaptic(HapticFeedbackTypes.impactLight);
          }
        });
        return;
      } else {
        // Fallback / Gallery Flow
        const pickerConfig: any = {
          cropping: true,
          compressImageQuality: 0.8,
          useFrontCamera: false,
          cropperCircleOverlay: false,
          freeStyleCropEnabled: true,
          avoidEmptySpaceAroundImage: true,
          includeExif: true,
          forceJpg: true,
          mediaType: 'photo',
        };

        const res = (fromCamera
          ? await ImagePicker.openCamera(pickerConfig)
          : await ImagePicker.openPicker(pickerConfig)) as any;

        rawPath = res.path;
      }

      const path = rawPath.startsWith('http') || rawPath.startsWith('file://') || rawPath.startsWith('content://')
        ? rawPath
        : 'file://' + rawPath;

      setImages(prev => ({
        ...prev,
        [sideName]: path,
      }));
      setUploadErrors(prev => ({ ...prev, [sideName]: false }));
      setSuccessfulUploads(prev => ({ ...prev, [sideName]: '' }));
      triggerHaptic(HapticFeedbackTypes.impactLight);
    } catch (error: any) {
      console.log('Picker Error:', error);
      // If error is related to permissions (rare with our check above but possible)
      if (error?.message?.includes('permission')) {
        showAlert({
          title: t('permission_denied'),
          message: t('permission_denied_msg'),
          singleButton: true,
          icon: 'alert-circle',
        });
      }
    } finally {
      setUploadingSide(null);
    }
  };

  /* ---------------- SOURCE SELECT ---------------- */
  const chooseSource = (sideName: string) => {
    if (docKey === 'Profile_Selfie') {
      pickImage(sideName, true);
    } else {
      // Open the new premium bottom sheet instead of standard alert
      imagePickerRef.current?.present(sideName);
    }
  };

  const currentStatus = useMemo(() => {
    const docsArray = Array.isArray(user?.documents_data) ? user.documents_data : [];
    return docsArray.find((d: any) => d.document_type === backendType);
  }, [user?.documents_data, backendType]);

  const rejectionReason = currentStatus?.rejection_reason || currentStatus?.remarks;

  /* ---------------- DOCUMENT NUMBER (DYNAMIC DL, PAN & AADHAAR) ---------------- */
  const isDL = docKey === 'Driving_License';
  const isPan = docKey === 'Pan_Card';
  const isAadhaar = docKey === 'Aadhar_Card';
  const hasDocumentNumberInput = isDL || isPan || isAadhaar;

  const formatAadhaar = (text: string) => {
    const digits = text.replace(/[^0-9]/g, '').slice(0, 12);
    if (digits.length > 8) {
      return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`;
    }
    if (digits.length > 4) {
      return `${digits.slice(0, 4)} ${digits.slice(4)}`;
    }
    return digits;
  };

  const existingDocNumber = useMemo(() => {
    if (currentStatus?.document_number) {
      return isAadhaar ? formatAadhaar(currentStatus.document_number) : currentStatus.document_number;
    }
    if (currentStatus?.documentNumber) {
      return isAadhaar ? formatAadhaar(currentStatus.documentNumber) : currentStatus.documentNumber;
    }
    if (isDL && (currentStatus?.license_number || currentStatus?.licenseNumber)) {
      return currentStatus.license_number || currentStatus.licenseNumber;
    }
    if (isPan && (currentStatus?.pan_number || currentStatus?.panNumber)) {
      return currentStatus.pan_number || currentStatus.panNumber;
    }
    if (isAadhaar && (currentStatus?.aadhaar_number || currentStatus?.aadhaarNumber || currentStatus?.aadhar_number || currentStatus?.aadharNumber)) {
      const num = currentStatus.aadhaar_number || currentStatus.aadhaarNumber || currentStatus.aadhar_number || currentStatus.aadharNumber;
      return formatAadhaar(num);
    }
    if (Array.isArray(user?.documents_data)) {
      const match = user.documents_data.find((d: any) => d.document_type === backendType);
      if (match?.document_number) return isAadhaar ? formatAadhaar(match.document_number) : match.document_number;
      if (match?.documentNumber) return isAadhaar ? formatAadhaar(match.documentNumber) : match.documentNumber;
      if (isDL && (match?.license_number || match?.licenseNumber)) return match.license_number || match.licenseNumber;
      if (isPan && (match?.pan_number || match?.panNumber)) return match.pan_number || match.panNumber;
      if (isAadhaar && (match?.aadhaar_number || match?.aadhaarNumber || match?.aadhar_number || match?.aadharNumber)) {
        return formatAadhaar(match.aadhaar_number || match.aadhaarNumber || match.aadhar_number || match.aadharNumber);
      }
    }
    return '';
  }, [currentStatus, user?.documents_data, backendType, isDL, isPan, isAadhaar]);

  const [documentNumber, setDocumentNumber] = useState(existingDocNumber);
  const [docNumberTouched, setDocNumberTouched] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);

  useEffect(() => {
    if (existingDocNumber && !documentNumber) {
      setDocumentNumber(existingDocNumber);
    }
  }, [existingDocNumber]);

  const validateDLNumber = (val: string): string | undefined => {
    if (!val || !val.trim()) {
      return t('dl_number_required', 'Driving Licence number is required');
    }
    const clean = val.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (clean.length < 10) {
      return t('dl_number_too_short', 'Driving Licence number must be at least 10 characters');
    }
    if (clean.length > 18) {
      return t('dl_number_too_long', 'Driving Licence number cannot exceed 18 characters');
    }
    if (!/^[A-Z]{2}/.test(clean)) {
      return t('dl_invalid_state_code', 'Must start with a valid 2-letter state code (e.g. TN, DL, MH)');
    }
    if (!/^[A-Z]{2}[0-9]{2}/.test(clean)) {
      return t('dl_invalid_format', 'Invalid format. Example: DL-1420110012345 or TN0120150001234');
    }
    return undefined;
  };

  const validatePanNumber = (val: string): string | undefined => {
    if (!val || !val.trim()) {
      return t('pan_number_required', 'PAN Card number is required');
    }
    const clean = val.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (clean.length < 10) {
      return t('pan_number_too_short', 'PAN Card number must be exactly 10 characters');
    }
    if (clean.length > 10) {
      return t('pan_number_too_long', 'PAN Card number cannot exceed 10 characters');
    }
    if (!/^[A-Z]{5}/.test(clean)) {
      return t('pan_first_five_letters', 'First 5 characters must be letters (e.g. ABCDE)');
    }
    if (!/^[A-Z]{5}[0-9]{4}/.test(clean)) {
      return t('pan_next_four_digits', 'Characters 6 to 9 must be 4 digits (e.g. 1234)');
    }
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(clean)) {
      return t('pan_invalid_format', 'Invalid PAN format. Example: ABCDE1234F');
    }
    return undefined;
  };

  const validateAadhaarNumber = (val: string): string | undefined => {
    if (!val || !val.trim()) {
      return t('aadhaar_number_required', 'Aadhaar Card number is required');
    }
    const clean = val.replace(/[^0-9]/g, '');
    if (clean.length < 12) {
      return t('aadhaar_number_too_short', 'Aadhaar number must be 12 digits');
    }
    if (clean.length > 12) {
      return t('aadhaar_number_too_long', 'Aadhaar number cannot exceed 12 digits');
    }
    if (clean.startsWith('0') || clean.startsWith('1')) {
      return t('aadhaar_invalid_first_digit', 'Aadhaar number cannot start with 0 or 1');
    }
    if (/^(\d)\1{11}$/.test(clean)) {
      return t('aadhaar_invalid_sequence', 'Please enter a valid 12-digit Aadhaar number');
    }
    return undefined;
  };

  const docConfig = useMemo(() => {
    if (isDL) {
      return {
        label: t('driving_license_number', 'Driving Licence Number'),
        placeholder: t('dl_number_placeholder', 'e.g. DL-1420110012345'),
        hint: t('dl_number_hint', 'Enter the 15-16 digit number exactly as printed on your card.'),
        icon: 'card' as const,
        inputIcon: 'id-card-outline' as const,
        maxLength: 20,
        keyboardType: 'default' as const,
        autoCapitalize: 'characters' as const,
        validate: validateDLNumber,
        filter: (text: string) => text.toUpperCase().replace(/[^A-Z0-9 -]/g, ''),
      };
    }
    if (isPan) {
      return {
        label: t('pan_card_number', 'PAN Card Number'),
        placeholder: t('pan_number_placeholder', 'e.g. ABCDE1234F'),
        hint: t('pan_number_hint', 'Enter the 10-character alphanumeric PAN exactly as on your card.'),
        icon: 'card' as const,
        inputIcon: 'id-card-outline' as const,
        maxLength: 10,
        keyboardType: 'default' as const,
        autoCapitalize: 'characters' as const,
        validate: validatePanNumber,
        filter: (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10),
      };
    }
    if (isAadhaar) {
      return {
        label: t('aadhaar_card_number', 'Aadhaar Card Number'),
        placeholder: t('aadhaar_number_placeholder', 'e.g. 2345 6789 0123'),
        hint: t('aadhaar_number_hint', 'Enter the 12-digit number exactly as on your Aadhaar card.'),
        icon: 'card' as const,
        inputIcon: 'finger-print-outline' as const,
        maxLength: 14,
        keyboardType: 'numeric' as const,
        autoCapitalize: 'none' as const,
        validate: validateAadhaarNumber,
        filter: formatAadhaar,
      };
    }
    return null;
  }, [isDL, isPan, isAadhaar, t]);

  const docNumberError = docConfig && docNumberTouched ? docConfig.validate(documentNumber) : undefined;
  const isDocNumberValid = docConfig && 
    (isAadhaar 
      ? documentNumber.replace(/[^0-9]/g, '').length === 12 
      : documentNumber.trim().length >= 10) && 
    !docConfig.validate(documentNumber);

  /* ---------------- IMAGE PRE-VALIDATION ---------------- */
  const validateImageLocally = async (filePath: string): Promise<{ valid: boolean; error?: string }> => {
    try {
      // Check file size via fetch (works for file:// URIs)
      const response = await fetch(filePath);
      const blob = await response.blob();
      const fileSize = blob.size;

      if (fileSize < MIN_FILE_SIZE) {
        return {
          valid: false,
          error: t('image_too_small', 'Image quality is too low. Please capture a clearer photo.'),
        };
      }

      if (fileSize > MAX_FILE_SIZE) {
        return {
          valid: false,
          error: t('image_too_large', 'Image file is too large. Please use a lower resolution.'),
        };
      }

      return { valid: true };
    } catch (err) {
      // If pre-validation fails, allow the upload anyway — backend OCR will catch issues
      console.warn('[PreValidation] Could not validate image locally:', err);
      return { valid: true };
    }
  };

  /* ---------------- CONTINUE ---------------- */
  const handleContinue = async () => {
    // Validate Document Number before proceeding if required (DL or PAN)
    if (docConfig) {
      const error = docConfig.validate(documentNumber);
      if (error) {
        setDocNumberTouched(true);
        showAlert({
          title: t('validation_error', 'Validation Error'),
          message: error,
          singleButton: true,
          icon: 'information-circle-outline',
        });
        triggerHaptic(HapticFeedbackTypes.notificationError);
        return;
      }
    }

    if (Object.keys(images).length !== side.length) {
      showAlert({
        title: t('upload_incomplete'),
        message: t('upload_incomplete_msg'),
        singleButton: true,
        icon: 'information-circle-outline',
      });
      return;
    }

    if (!user?.driverId) {
      showAlert({
        title: t('error'),
        message: 'Driver ID missing',
        singleButton: true,
        icon: 'alert-circle-outline',
      });
      return;
    }

    // Reset OCR error state
    setOcrErrorCode(null);
    setOcrErrorMessage(null);

    try {
      setIsSubmitting(true);

      // --- Stage 0: Client-side pre-validation ---
      for (const s of side) {
        if (images[s]) {
          const { valid, error } = await validateImageLocally(images[s]);
          if (!valid) {
            setIsSubmitting(false);
            showAlert({
              title: t('image_quality_issue', 'Image Quality Issue'),
              message: error || t('image_quality_generic', 'Please re-capture the document.'),
              singleButton: true,
              icon: 'image-outline',
            });
            return;
          }
        }
      }

      // --- Stage 1: Upload to S3 ---
      setUploadStage('uploading');
      const documentUrl: Record<string, string> = {};

      const uploadPromises = side.map(async (s: string) => {
        // Skip if already successfully uploaded
        if (successfulUploads[s]) {
          documentUrl[s] = successfulUploads[s];
          return;
        }

        setCurrentlyUploading(prev => ({ ...prev, [s]: true }));
        setUploadErrors(prev => ({ ...prev, [s]: false }));

        try {
          const filePath = images[s];
          const mime = 'image/jpeg';

          const { data: uploadData } = await getUploadUrl({
            driverId: user.driverId,
            documentType: backendType,
            contentType: mime,
          }).unwrap();

          let uploadUrl = uploadData.uploadUrl;
          const fileUrl = uploadData.fileUrl || uploadUrl.split('?')[0];

          if (Platform.OS === 'android' && uploadUrl.includes('localhost')) {
            uploadUrl = uploadUrl.replace('localhost', '10.0.2.2');
          }

          await documentApi.uploadToS3(
            uploadUrl,
            filePath,
            mime,
            (progress) => {
              setUploadProgress(prev => ({ ...prev, [s]: progress }));
            }
          );

          documentUrl[s] = fileUrl;
          setSuccessfulUploads(prev => ({ ...prev, [s]: fileUrl }));
        } catch (err) {
          setUploadErrors(prev => ({ ...prev, [s]: true }));
          throw err;
        } finally {
          setCurrentlyUploading(prev => ({ ...prev, [s]: false }));
        }
      });

      await Promise.all(uploadPromises);

      // --- Stage 2: Save & AI Verification ---
      setUploadStage('verifying');

      const cleanedDocNum = isAadhaar
        ? documentNumber.replace(/\s+/g, '').trim()
        : documentNumber.trim().toUpperCase();

      const savePayload: any = {
        driverId: user.driverId,
        documentType: backendType,
        documentUrl,
      };

      if (cleanedDocNum) {
        savePayload.documentNumber = cleanedDocNum;
        savePayload.document_number = cleanedDocNum;
        if (isDL) {
          savePayload.licenseNumber = cleanedDocNum;
          savePayload.license_number = cleanedDocNum;
        } else if (isPan) {
          savePayload.panNumber = cleanedDocNum;
          savePayload.pan_number = cleanedDocNum;
        } else if (isAadhaar) {
          savePayload.aadhaarNumber = cleanedDocNum;
          savePayload.aadhaar_number = cleanedDocNum;
          savePayload.aadharNumber = cleanedDocNum;
          savePayload.aadhar_number = cleanedDocNum;
        }
      }

      const saveResult = await saveDocument(savePayload).unwrap();

      // --- Stage 3: Saving ---
      setUploadStage('saving');

      // Update local state
      const updatedDocs = { ...(user.documents || {}) };
      const localPreview = images.front || images.photo || Object.values(images)[0];
      const s3Url = documentUrl.front || Object.values(documentUrl)[0];

      updatedDocs[docKey] = {
        status: 'pending',
        preview: localPreview,
        ...(cleanedDocNum ? { document_number: cleanedDocNum } : {}),
      };

      const profileUpdate: any = { documents: updatedDocs };
      const returnedStatus = saveResult?.data?.onboarding_status || saveResult?.onboarding_status;
      if (returnedStatus) {
        profileUpdate.onboarding_status = returnedStatus;
      } else if (!user?.onboarding_status || user?.onboarding_status === 'ADDRESS_COMPLETED') {
        profileUpdate.onboarding_status = 'DOCS_UPLOADING';
      }

      if (cleanedDocNum && Array.isArray(user?.documents_data)) {
        profileUpdate.documents_data = user.documents_data.map((d: any) =>
          d.document_type === backendType
            ? {
                ...d,
                document_number: cleanedDocNum,
                documentNumber: cleanedDocNum,
                ...(isDL ? { license_number: cleanedDocNum, licenseNumber: cleanedDocNum } : {}),
                ...(isPan ? { pan_number: cleanedDocNum, panNumber: cleanedDocNum } : {}),
                ...(isAadhaar
                  ? {
                      aadhaar_number: cleanedDocNum,
                      aadhaarNumber: cleanedDocNum,
                      aadhar_number: cleanedDocNum,
                      aadharNumber: cleanedDocNum,
                    }
                  : {}),
              }
            : d
        );
      }

      if (docKey === 'Profile_Selfie' || backendType === 'profile_selfie') {
        profileUpdate.profile_picture = localPreview;
        profileUpdate.profile_pic_url = s3Url;
      }

      dispatch(setUser(profileUpdate));
      setIsSubmitting(false);
      setUploadStage(null);

      const getDocumentDisplayName = (): string => {
        const type = (backendType || docKey || '').toLowerCase();
        if (type.includes('driving') || type.includes('license') || type.includes('licence')) {
          return String(t('driving_license', 'Driving License'));
        }
        if (type.includes('selfie') || type.includes('profile')) {
          return String(t('profile_photo', 'Profile Photo'));
        }
        if (type.includes('aadhar') || type.includes('aadhaar')) {
          return String(t('aadhar_card', 'Aadhaar Card'));
        }
        if (type.includes('pan')) {
          return String(t('pan_card', 'PAN Card'));
        }
        if (type.includes('police')) {
          return String(t('police_verification', 'Police Verification'));
        }
        return String(labelKey ? t(labelKey, labelKey) : t('document', 'Document'));
      };

      const docDisplayName = getDocumentDisplayName();
      const successMessage = `${docDisplayName} uploaded`;

      if (Platform.OS === 'android') {
        ToastAndroid.show(successMessage, ToastAndroid.SHORT);
      } else {
        showToast({
          type: 'success',
          message: successMessage,
          duration: 2500,
        });
      }

      setTimeout(() => {
        navigation.goBack();
      }, 1000);
    } catch (error: any) {
      setIsSubmitting(false);
      setUploadStage(null);
      const readableError = error?.message || error?.data?.message || (typeof error === 'string' ? error : 'Upload failed');
      console.error('Upload Error:', readableError, error);

      // --- Handle OCR validation errors from backend ---
      // RTK Query .unwrap() error shapes:
      // 1. { status: 400, data: { errorCode, message, ... } }  — FetchBaseQueryError
      // 2. { data: { errorCode, message } }                     — direct
      // 3. { errorCode, message }                                — re-thrown from service
      const errorBody =
        error?.data?.errorCode ? error.data :
          error?.error?.data?.errorCode ? error.error.data :
            error?.errorCode ? error :
              null;

      if (errorBody?.errorCode && ['BLURRY', 'WRONG_DOCUMENT', 'EXPIRED', 'INSUFFICIENT_TEXT'].includes(errorBody.errorCode)) {
        setOcrErrorCode(errorBody.errorCode as OCRErrorCode);
        setOcrErrorMessage(errorBody.message || null);
        // Clear uploads AND images so the user MUST re-capture
        setSuccessfulUploads({});
        setImages({});
        setUploadProgress({});
        setUploadErrors({});
        setSubmissionStatus('failed');
        triggerHaptic(HapticFeedbackTypes.notificationError);
      } else {
        const rawMsg = error?.data?.message || error?.message;
        const fallbackMsg = typeof rawMsg === 'string' && rawMsg.trim().length > 0
          ? rawMsg
          : t('submission_failed_msg', "We couldn't verify your documents. Please check the details and try again.");
        setOcrErrorMessage(fallbackMsg);
        setSubmissionStatus('failed');
        showToast({
          type: 'error',
          message: fallbackMsg,
          duration: 4000,
        });
      }
    }
  };

  /* ---------------- HELPERS ---------------- */
  const getSideLabel = (s: string) => {
    if (s === 'front') return t('front_side');
    if (s === 'back') return t('back_side');
    return t('photo');
  };

  const getTip = () => {
    if (docKey === 'Driving_License') return t('tip_driving');
    if (docKey === 'Aadhar_Card') return t('tip_aadhar');
    if (docKey === 'Pan_Card') return t('tip_pan');
    return t('tip_default');
  };

  /* ================= UI ================= */
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={Platform.OS === 'ios' ? ['top', 'bottom'] : ['top']}>
      <AppStatusBar />
      <KeyboardAvoidingView
        enabled={Platform.OS === 'ios'}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}
      >
        <View style={{ flex: 1, width: '100%', maxWidth: isTablet ? 480 : undefined, alignSelf: 'center' }}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.scrollContent, { padding: selectByDevice({ small: 14, medium: rms(18), large: rms(22) }), paddingBottom: selectByDevice({ small: 24, medium: 36, large: 44 }) }]}
          keyboardShouldPersistTaps="handled"
        >
          {/* HEADER SECTION */}
          <View style={styles.headerSection}>
            <View style={styles.headerTextContainer}>
              <Text style={[styles.headerTitle, { fontSize: selectByDevice({ small: rms(20), medium: rms(24), large: rms(26) }), color: colors.text }]} maxFontSizeMultiplier={1.25} numberOfLines={1}>
                {t(labelKey)}
              </Text>
              {docKey === 'Aadhar_Card' ? (
                <Text maxFontSizeMultiplier={1.25} style={[styles.headerSubtitle, { fontSize: selectByDevice({ small: rms(11.5), medium: rms(13), large: rms(14) }), color: isDark ? '#9CA3AF' : '#4B5563', lineHeight: selectByDevice({ small: 18, medium: 22, large: 24 }) }]}>
                  Upload clear images of your Aadhaar card.
                </Text>
              ) : docKey === 'Pan_Card' ? (
                <Text maxFontSizeMultiplier={1.25} style={[styles.headerSubtitle, { fontSize: selectByDevice({ small: rms(11.5), medium: rms(13), large: rms(14) }), color: isDark ? '#9CA3AF' : '#4B5563', lineHeight: selectByDevice({ small: 18, medium: 22, large: 24 }) }]}>
                  Upload clear images of your PAN card.
                </Text>
              ) : docKey === 'Driving_License' ? (
                <Text maxFontSizeMultiplier={1.25} style={[styles.headerSubtitle, { fontSize: selectByDevice({ small: rms(11.5), medium: rms(13), large: rms(14) }), color: isDark ? '#9CA3AF' : '#4B5563', lineHeight: selectByDevice({ small: 18, medium: 22, large: 24 }) }]}>
                  Upload clear images of your Driving License.
                </Text>
              ) : (
                <Text maxFontSizeMultiplier={1.25} style={[styles.headerSubtitle, { fontSize: selectByDevice({ small: rms(11.5), medium: rms(13), large: rms(14) }), color: isDark ? '#9CA3AF' : '#4B5563' }]}>
                  {getTip()}
                </Text>
              )}
            </View>
          </View>

          {/* REJECTION REASON */}
          {rejectionReason && (
            <View style={[styles.rejectionBox, { backgroundColor: isDark ? 'rgba(239, 68, 68, 0.1)' : '#FEF2F2', borderColor: isDark ? 'rgba(239, 68, 68, 0.2)' : '#FCA5A5' }]}>
              <Ionicons name="alert-circle" size={20} color="#DC2626" />
              <Text maxFontSizeMultiplier={1.25} style={[styles.rejectionText, { color: isDark ? '#FCA5A5' : '#B91C1C' }]}>
                <Text style={[fonts.bold, { color: isDark ? '#FCA5A5' : '#DC2626' }]}>{t('rejection_reason')}: </Text>
                {rejectionReason}
              </Text>
            </View>
          )}

          {/* DOCUMENT NUMBER INPUT (TOP SECTION FOR DL / PAN / AADHAAR) */}
          {hasDocumentNumberInput && docConfig && (
            <View
              style={[
                styles.docNumberCard,
                {
                  padding: selectByDevice({ small: 10, medium: 14, large: 16 }),
                  backgroundColor: isDark ? theme.colors.card : '#F8FAFC',
                  borderColor: docNumberError
                    ? '#EF4444'
                    : isInputFocused
                      ? colors.primary
                      : isDark ? 'rgba(255,255,255,0.1)' : '#E2E8F0',
                },
              ]}
            >
              <View style={styles.docNumberHeader}>
                <View style={styles.docNumberLabelRow}>
                  <Ionicons name={docConfig.icon} size={selectByDevice({ small: 14, medium: 16, large: 18 })} color={colors.primary} />
                  <Text maxFontSizeMultiplier={1.25} style={[styles.docNumberLabel, { fontSize: selectByDevice({ small: rms(12), medium: rms(13), large: rms(14) }), color: colors.text }]}>
                    {docConfig.label}
                  </Text>
                  <Text style={styles.requiredStar}>*</Text>
                </View>
                {isDocNumberValid && (
                  <View style={styles.validBadge}>
                    <Ionicons name="checkmark-circle" size={14} color="#16A34A" />
                    <Text style={styles.validBadgeText}>{t('valid', 'Valid')}</Text>
                  </View>
                )}
              </View>

              <View
                style={[
                  styles.inputWrapper,
                  {
                    height: selectByDevice({ small: cs(44, 0.9, 1.1), medium: cs(48, 0.9, 1.1), large: cs(52, 0.9, 1.1) }),
                    backgroundColor: isDark ? 'rgba(0,0,0,0.2)' : '#FFFFFF',
                    borderColor: docNumberError
                      ? '#EF4444'
                      : isInputFocused
                        ? colors.primary
                        : isDark ? 'rgba(255,255,255,0.15)' : '#CBD5E1',
                  },
                ]}
              >
                <Ionicons
                  name={docConfig.inputIcon}
                  size={selectByDevice({ small: 18, medium: 20, large: 22 })}
                  color={docNumberError ? '#EF4444' : isInputFocused ? colors.primary : '#9CA3AF'}
                  style={styles.inputLeadingIcon}
                />
                <TextInput
                  value={documentNumber}
                  onChangeText={(text) => {
                    const cleaned = docConfig.filter(text);
                    setDocumentNumber(cleaned);
                    if (docNumberTouched) setDocNumberTouched(true);
                  }}
                  onFocus={() => setIsInputFocused(true)}
                  onBlur={() => {
                    setIsInputFocused(false);
                    setDocNumberTouched(true);
                  }}
                  placeholder={docConfig.placeholder}
                  placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
                  autoCapitalize={docConfig.autoCapitalize || 'characters'}
                  autoCorrect={false}
                  keyboardType={docConfig.keyboardType || 'default'}
                  maxLength={docConfig.maxLength}
                  style={[
                    styles.textInput,
                    { fontSize: selectByDevice({ small: rms(13), medium: rms(14), large: rms(15) }), color: colors.text },
                  ]}
                />
                {documentNumber.length > 0 && (
                  <TouchableOpacity
                    onPress={() => {
                      setDocumentNumber('');
                      setDocNumberTouched(false);
                    }}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    style={styles.clearBtn}
                  >
                    <Ionicons name="close-circle" size={18} color={isDark ? '#6B7280' : '#9CA3AF'} />
                  </TouchableOpacity>
                )}
              </View>

              {docNumberError ? (
                <View style={styles.errorRow}>
                  <Ionicons name="alert-circle-outline" size={13} color="#EF4444" />
                  <Text style={styles.errorText}>{docNumberError}</Text>
                </View>
              ) : (
                <Text style={[styles.docNumberHint, { color: isDark ? '#9CA3AF' : '#6B7280' }]}>
                  {docConfig.hint}
                </Text>
              )}
            </View>
          )}

        {/* UPLOAD BOXES */}
        <View
          style={[
            styles.row,
            docKey === 'Profile_Selfie' && styles.selfieRow,
            (docKey === 'Driving_License' || docKey === 'Aadhar_Card' || docKey === 'Pan_Card' || docKey === 'Police_Verification') && { flexDirection: 'column', gap: selectByDevice({ small: 12, medium: 16, large: 20 }) }
          ]}
        >
          {side.map((s: string) => {
            const hasImage = !!images[s];
            const isUploading = uploadingSide === s;
            const isSelfie = docKey === 'Profile_Selfie';
            const isVerticalLayout = docKey === 'Driving_License' || docKey === 'Aadhar_Card' || docKey === 'Pan_Card' || docKey === 'Police_Verification';

            return (
              <View
                key={s}
                style={[
                  !isVerticalLayout && styles.col,
                  isSelfie && styles.selfieCol,
                  isVerticalLayout && { width: '100%' }
                ]}
              >
                {!isSelfie && !isVerticalLayout && <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.sideLabel, { color: isDark ? '#D1D5DB' : '#6B7280' }]}>{getSideLabel(s)}</Text>}

                {isSelfie ? (
                  <View style={[styles.selfieDetailedContainer, { paddingVertical: selectByDevice({ small: 4, medium: 8, large: 12 }) }]}>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => chooseSource(s)}
                      disabled={isSubmitting}
                      style={[
                        styles.selfieCircleWrapper,
                        {
                          width: selectByDevice({ small: cs(116), medium: cs(134), large: cs(150) }),
                          height: selectByDevice({ small: cs(116), medium: cs(134), large: cs(150) }),
                          borderRadius: selectByDevice({ small: cs(58), medium: cs(67), large: cs(75) }),
                          borderColor: colors.primary,
                          marginBottom: selectByDevice({ small: 8, medium: 12, large: 14 }),
                        }
                      ]}
                    >
                      <View
                        style={[
                          styles.selfiePlaceholderCircle,
                          {
                            width: selectByDevice({ small: cs(100), medium: cs(116), large: cs(130) }),
                            height: selectByDevice({ small: cs(100), medium: cs(116), large: cs(130) }),
                            borderRadius: selectByDevice({ small: cs(50), medium: cs(58), large: cs(65) }),
                            backgroundColor: isDark ? '#374151' : '#F3F4F6'
                          },
                          hasImage && styles.selfieHasImage,
                        ]}
                      >
                        {hasImage ? (
                          <Image source={{ uri: images[s] }} style={styles.selfieCapturedImage} />
                        ) : (
                          <Ionicons
                            name="person"
                            size={selectByDevice({ small: 50, medium: 58, large: 66 })}
                            color={isDark ? '#4B5563' : '#D1D5DB'}
                          />
                        )}

                        {isSubmitting && currentlyUploading[s] && (
                          <View style={[styles.uploadOverlay, { borderRadius: 100 }]}>
                            <View style={styles.progressCircleContainer}>
                              <Svg width="60" height="60" viewBox="0 0 100 100">
                                <Circle cx="50" cy="50" r="45" stroke="#FFFFFF33" strokeWidth="8" fill="transparent" />
                                <Circle cx="50" cy="50" r="45" stroke="#10B981" strokeWidth="8" fill="transparent" strokeDasharray={`${2 * Math.PI * 45}`} strokeDashoffset={`${2 * Math.PI * 45 * (1 - (uploadProgress[s] || 0))}`} strokeLinecap="round" transform="rotate(-90 50 50)" />
                              </Svg>
                              <View style={styles.percentageTextContainer}>
                                <Text style={styles.percentageText}>{Math.round((uploadProgress[s] || 0) * 100)}%</Text>
                              </View>
                            </View>
                          </View>
                        )}
                        {uploadErrors[s] && !currentlyUploading[s] && (
                          <View style={[styles.uploadOverlay, { borderRadius: 100, backgroundColor: 'rgba(220, 38, 38, 0.7)' }]}>
                            <Ionicons name="alert-circle-outline" size={30} color="#fff" />
                            <TouchableOpacity style={styles.errorRetryBtn} onPress={() => handleContinue()}>
                              <Text style={styles.errorRetryText} numberOfLines={1} adjustsFontSizeToFit>{t('retry') || 'Retry'}</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                        {successfulUploads[s] && !currentlyUploading[s] && (
                          <View style={[styles.successBadge, { top: 10, right: 10 }]}>
                            <Ionicons name="checkmark-circle" size={24} color="#10B981" />
                          </View>
                        )}
                      </View>
                    </TouchableOpacity>

                    <Text style={[styles.selfieTitle, { fontSize: selectByDevice({ small: rms(15), medium: rms(16.5), large: rms(18) }), color: colors.text }]}>
                      {hasImage ? t('selfie_captured', 'Selfie Captured') : t('take_a_selfie', 'Take a Selfie')}
                    </Text>
                    <Text style={[styles.selfieSubtitle, { fontSize: selectByDevice({ small: rms(11), medium: rms(12), large: rms(13) }), lineHeight: selectByDevice({ small: rms(15), medium: rms(17), large: rms(19) }), color: isDark ? '#9CA3AF' : '#6B7280', marginBottom: selectByDevice({ small: 10, medium: 14, large: 18 }) }]}>
                      {hasImage ? t('selfie_ready_hint', 'Check your photo or retake if blurry') : t('selfie_instructions', 'Position your face in the frame\nand take a clear selfie.')}
                    </Text>

                    <TouchableOpacity
                      style={[styles.selfieCaptureButtonWrapper, { marginBottom: selectByDevice({ small: 8, medium: 12, large: 14 }) }]}
                      onPress={() => chooseSource(s)}
                      disabled={isSubmitting}
                      activeOpacity={0.8}
                    >
                      <View
                        style={[
                          styles.selfieCaptureRing,
                          {
                            width: selectByDevice({ small: cs(52), medium: cs(60), large: cs(66) }),
                            height: selectByDevice({ small: cs(52), medium: cs(60), large: cs(66) }),
                            borderRadius: selectByDevice({ small: cs(26), medium: cs(30), large: cs(33) }),
                            borderWidth: selectByDevice({ small: 4, medium: 5, large: 6 }),
                            borderColor: isDark ? 'rgba(59, 130, 246, 0.2)' : '#EFF6FF'
                          }
                        ]}
                      >
                        <View
                          style={[
                            styles.selfieCaptureButton,
                            {
                              width: selectByDevice({ small: cs(40), medium: cs(46), large: cs(50) }),
                              height: selectByDevice({ small: cs(40), medium: cs(46), large: cs(50) }),
                              borderRadius: selectByDevice({ small: cs(20), medium: cs(23), large: cs(25) }),
                              backgroundColor: colors.primary
                            }
                          ]}
                        >
                          <Ionicons name="camera" size={selectByDevice({ small: 18, medium: 21, large: 24 })} color="#FFF" />
                        </View>
                      </View>
                    </TouchableOpacity>

                    <Text style={[styles.selfieCaptureTitle, { fontSize: selectByDevice({ small: rms(13), medium: rms(14), large: rms(15) }), color: colors.text }]}>
                      {hasImage ? t('retake_selfie', 'Retake Selfie') : t('capture_selfie', 'Capture Selfie')}
                    </Text>
                    <Text style={[styles.selfieCaptureSubtitle, { fontSize: selectByDevice({ small: rms(10), medium: rms(11), large: rms(12) }), marginBottom: selectByDevice({ small: 12, medium: 16, large: 20 }), color: isDark ? '#9CA3AF' : '#6B7280' }]}>
                      {t('tap_to_open_camera', 'Tap to open camera')}
                    </Text>

                    <View
                      style={[
                        styles.selfieTipsContainer,
                        {
                          backgroundColor: isDark ? theme.colors.card : '#F8FAFC',
                          padding: selectByDevice({ small: 10, medium: 13, large: 16 }),
                          borderRadius: selectByDevice({ small: 12, medium: 14, large: 16 }),
                        }
                      ]}
                    >
                      <View style={[styles.selfieTipsHeader, { marginBottom: selectByDevice({ small: 6, medium: 8, large: 10 }) }]}>
                        <Ionicons name="bulb-outline" size={selectByDevice({ small: 18, medium: 20, large: 22 })} color={colors.primary} />
                        <Text style={[styles.selfieTipsTitle, { fontSize: selectByDevice({ small: rms(12), medium: rms(13), large: rms(14) }), color: colors.text }]}>
                          {t('selfie_tips_title', 'Tips for a perfect selfie')}
                        </Text>
                      </View>

                      <View style={styles.selfieTipsGrid}>
                        <View style={styles.selfieTipsCol}>
                          <View style={[styles.selfieTipsListItem, { marginBottom: selectByDevice({ small: 4, medium: 6, large: 8 }) }]}>
                            <Ionicons name="checkmark-circle-outline" size={selectByDevice({ small: 12, medium: 13, large: 14 })} color="#2563EB" />
                            <Text style={[styles.selfieTipsListText, { fontSize: selectByDevice({ small: rms(9.5), medium: rms(10.5), large: rms(11.5) }), lineHeight: selectByDevice({ small: rms(13), medium: rms(15), large: rms(16) }), color: isDark ? '#CBD5E1' : '#334155' }]}>
                              {t('selfie_tip_1', 'Look straight into the camera')}
                            </Text>
                          </View>
                          <View style={[styles.selfieTipsListItem, { marginBottom: selectByDevice({ small: 4, medium: 6, large: 8 }) }]}>
                            <Ionicons name="checkmark-circle-outline" size={selectByDevice({ small: 12, medium: 13, large: 14 })} color="#2563EB" />
                            <Text style={[styles.selfieTipsListText, { fontSize: selectByDevice({ small: rms(9.5), medium: rms(10.5), large: rms(11.5) }), lineHeight: selectByDevice({ small: rms(13), medium: rms(15), large: rms(16) }), color: isDark ? '#CBD5E1' : '#334155' }]}>
                              {t('selfie_tip_2', 'Ensure good lighting')}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.selfieTipsCol}>
                          <View style={[styles.selfieTipsListItem, { marginBottom: selectByDevice({ small: 4, medium: 6, large: 8 }) }]}>
                            <Ionicons name="checkmark-circle-outline" size={selectByDevice({ small: 12, medium: 13, large: 14 })} color="#2563EB" />
                            <Text style={[styles.selfieTipsListText, { fontSize: selectByDevice({ small: rms(9.5), medium: rms(10.5), large: rms(11.5) }), lineHeight: selectByDevice({ small: rms(13), medium: rms(15), large: rms(16) }), color: isDark ? '#CBD5E1' : '#334155' }]}>
                              {t('selfie_tip_3', 'Remove sunglasses, mask or hat')}
                            </Text>
                          </View>
                          <View style={[styles.selfieTipsListItem, { marginBottom: selectByDevice({ small: 4, medium: 6, large: 8 }) }]}>
                            <Ionicons name="checkmark-circle-outline" size={selectByDevice({ small: 12, medium: 13, large: 14 })} color="#2563EB" />
                            <Text style={[styles.selfieTipsListText, { fontSize: selectByDevice({ small: rms(9.5), medium: rms(10.5), large: rms(11.5) }), lineHeight: selectByDevice({ small: rms(13), medium: rms(15), large: rms(16) }), color: isDark ? '#CBD5E1' : '#334155' }]}>
                              {t('selfie_tip_4', 'Keep your face within the frame')}
                            </Text>
                          </View>
                        </View>
                      </View>
                    </View>
                  </View>
                ) : isVerticalLayout ? (
                  <View style={[styles.detailedCard, { padding: selectByDevice({ small: 10, medium: 14, large: 16 }), borderRadius: 12, backgroundColor: isDark ? theme.colors.card : '#FFFFFF', borderColor: isDark ? '#374151' : '#F3F4F6', alignItems: 'center' }]}>
                    <View style={[styles.detailedCardContent, { justifyContent: 'center' }]}>
                      <Text maxFontSizeMultiplier={1.25} style={[styles.detailedCardTitle, { fontSize: selectByDevice({ small: rms(13), medium: rms(14.5), large: rms(15.5) }), color: colors.text }]}>
                        {s === 'front' ? t('upload_front_side', 'Upload Front Side') : t('upload_back_side', 'Upload Back Side')}
                      </Text>
                      <Text
                        numberOfLines={2}
                        adjustsFontSizeToFit
                        minimumFontScale={0.8}
                        maxFontSizeMultiplier={1.2}
                        style={[
                          styles.detailedCardSubtitle,
                          {
                            fontSize: selectByDevice({ small: rms(10), medium: rms(11), large: rms(12) }),
                            lineHeight: selectByDevice({ small: 14, medium: 16, large: 18 }),
                            color: isDark ? '#9CA3AF' : '#6B7280',
                            marginBottom: selectByDevice({ small: 6, medium: 8, large: 10 }),
                          },
                        ]}
                      >
                        {s === 'front' ? t('capture_front_side', 'Capture a clear photo of\nthe front side.') : t('capture_back_side', 'Capture a clear photo of\nthe back side.')}
                      </Text>

                      <View style={[styles.actionButtonGroup, { justifyContent: 'center', alignItems: 'center' }]}>
                        <TouchableOpacity
                          style={[
                            styles.primaryButton,
                            {
                              paddingVertical: selectByDevice({ small: 6, medium: 8, large: 10 }),
                              paddingHorizontal: selectByDevice({ small: 4, medium: 6, large: 8 }),
                              backgroundColor: colors.primary,
                              justifyContent: 'center',
                              alignItems: 'center',
                            },
                          ]}
                          onPress={() => pickImage(s, true)}
                          disabled={isSubmitting}
                          activeOpacity={0.8}
                        >
                          <Ionicons name="camera" size={selectByDevice({ small: 14, medium: 15, large: 16 })} color="#FFF" style={{ marginRight: 4 }} />
                          <Text
                            style={[
                              styles.primaryButtonText,
                              {
                                fontSize: selectByDevice({ small: rms(10.5), medium: rms(11.5), large: rms(12.5) }),
                                textAlign: 'center',
                              },
                            ]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                          >
                            {t('camera', 'Camera')}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[
                            styles.secondaryButton,
                            {
                              paddingVertical: selectByDevice({ small: 6, medium: 8, large: 10 }),
                              paddingHorizontal: selectByDevice({ small: 4, medium: 6, large: 8 }),
                              backgroundColor: colors.primary,
                              borderColor: colors.primary,
                              justifyContent: 'center',
                              alignItems: 'center',
                            },
                          ]}
                          onPress={() => pickImage(s, false)}
                          disabled={isSubmitting}
                          activeOpacity={0.8}
                        >
                          <Ionicons name="image-outline" size={selectByDevice({ small: 14, medium: 15, large: 16 })} color="#FFF" style={{ marginRight: 4 }} />
                          <Text
                            style={[
                              styles.secondaryButtonText,
                              {
                                fontSize: selectByDevice({ small: rms(10.5), medium: rms(11.5), large: rms(12.5) }),
                                color: '#FFF',
                                textAlign: 'center',
                              },
                            ]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                          >
                            {t('gallery', 'Gallery')}
                          </Text>
                        </TouchableOpacity>
                      </View>

                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                        maxFontSizeMultiplier={1.2}
                        style={[
                          styles.fileInfoText,
                          {
                            fontSize: selectByDevice({ small: rms(8.5), medium: rms(9.5), large: rms(10.5) }),
                            color: isDark ? '#9CA3AF' : '#6B7280',
                          },
                        ]}
                      >
                        {t('file_info_text', 'JPG, PNG or PDF • Max size 5MB')}
                      </Text>
                    </View>

                    <View style={[styles.detailedCardImageContainer, { width: selectByDevice({ small: cs(110), medium: cs(125), large: cs(140) }), height: selectByDevice({ small: cs(75), medium: cs(86), large: cs(96) }) }]}>
                      <View style={[styles.scannerBracket, styles.bracketTopLeft, { borderColor: colors.primary }]} />
                      <View style={[styles.scannerBracket, styles.bracketTopRight, { borderColor: colors.primary }]} />
                      <View style={[styles.scannerBracket, styles.bracketBottomLeft, { borderColor: colors.primary }]} />
                      <View style={[styles.scannerBracket, styles.bracketBottomRight, { borderColor: colors.primary }]} />

                      <View style={[styles.mockImageWrapper, { width: selectByDevice({ small: cs(95), medium: cs(106), large: cs(118) }), height: selectByDevice({ small: cs(60), medium: cs(68), large: cs(76) }) }]}>
                        {hasImage ? (
                          <>
                            <Image source={{ uri: images[s] }} style={styles.uploadedDetailedImage} />

                            {isSubmitting && currentlyUploading[s] && (
                              <View style={[styles.uploadOverlay, { borderRadius: 12 }]}>
                                <View style={styles.progressCircleContainer}>
                                  <Svg width="60" height="60" viewBox="0 0 100 100">
                                    <Circle cx="50" cy="50" r="45" stroke="#FFFFFF33" strokeWidth="8" fill="transparent" />
                                    <Circle
                                      cx="50" cy="50" r="45" stroke="#10B981" strokeWidth="8" fill="transparent"
                                      strokeDasharray={`${2 * Math.PI * 45}`}
                                      strokeDashoffset={`${2 * Math.PI * 45 * (1 - (uploadProgress[s] || 0))}`}
                                      strokeLinecap="round" transform="rotate(-90 50 50)"
                                    />
                                  </Svg>
                                  <View style={styles.percentageTextContainer}>
                                    <Text style={styles.percentageText}>{Math.round((uploadProgress[s] || 0) * 100)}%</Text>
                                  </View>
                                </View>
                              </View>
                            )}

                            {uploadErrors[s] && !currentlyUploading[s] && (
                              <View style={[styles.uploadOverlay, { borderRadius: 12, backgroundColor: 'rgba(220, 38, 38, 0.7)' }]}>
                                <Ionicons name="alert-circle-outline" size={30} color="#fff" />
                                <TouchableOpacity style={styles.errorRetryBtn} onPress={() => handleContinue()}>
                                  <Text style={styles.errorRetryText} numberOfLines={1} adjustsFontSizeToFit>{t('retry') || 'Retry'}</Text>
                                </TouchableOpacity>
                              </View>
                            )}

                            {successfulUploads[s] && !currentlyUploading[s] && (
                              <View style={[styles.successBadge, { top: 4, right: 4 }]}>
                                <Ionicons name="checkmark-circle" size={24} color="#10B981" />
                              </View>
                            )}
                          </>
                        ) : (
                          <Image
                            source={
                              docKey === 'Aadhar_Card'
                                ? (s === 'front' ? require('../../assets/images/aadhar.png') : require('../../assets/images/aadhar_back.png'))
                                : docKey === 'Pan_Card'
                                  ? require('../../assets/images/pan.png')
                                  : docKey === 'Driving_License'
                                    ? require('../../assets/images/dl.png')
                                    : require('../../assets/images/documents.png')
                            }
                            style={styles.mockImage}
                          />
                        )}
                      </View>
                    </View>
                  </View>
                ) : (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => chooseSource(s)}
                    disabled={isSubmitting}
                    style={[
                      styles.uploadBox,
                      isSelfie && styles.selfieBox,
                      {
                        backgroundColor: isDark ? '#374151' : '#F9FAFB',
                        borderColor: hasImage
                          ? '#2E7D32'
                          : (isDark ? '#4B5563' : '#E5E7EB'),
                      },
                    ]}
                  >
                    {hasImage ? (
                      <>
                        <Image
                          source={{ uri: images[s] }}
                          style={[styles.image, isSelfie ? styles.selfieImage : { resizeMode: 'contain' }]}
                        />

                        {isSubmitting && currentlyUploading[s] && (
                          <View style={[styles.uploadOverlay, isSelfie && { borderRadius: 75 }]}>
                            <View style={styles.progressCircleContainer}>
                              <Svg width="60" height="60" viewBox="0 0 100 100">
                                {/* Background Circle */}
                                <Circle
                                  cx="50"
                                  cy="50"
                                  r="45"
                                  stroke="#FFFFFF33"
                                  strokeWidth="8"
                                  fill="transparent"
                                />
                                {/* Progress Circle */}
                                <Circle
                                  cx="50"
                                  cy="50"
                                  r="45"
                                  stroke="#10B981"
                                  strokeWidth="8"
                                  fill="transparent"
                                  strokeDasharray={`${2 * Math.PI * 45}`}
                                  strokeDashoffset={`${2 * Math.PI * 45 * (1 - (uploadProgress[s] || 0))}`}
                                  strokeLinecap="round"
                                  transform="rotate(-90 50 50)"
                                />
                              </Svg>
                              <View style={styles.percentageTextContainer}>
                                <Text style={styles.percentageText}>
                                  {Math.round((uploadProgress[s] || 0) * 100)}%
                                </Text>
                              </View>
                            </View>
                          </View>
                        )}

                        {/* ERROR & RETRY */}
                        {uploadErrors[s] && !currentlyUploading[s] && (
                          <View style={[styles.uploadOverlay, isSelfie && { borderRadius: 75 }, { backgroundColor: 'rgba(220, 38, 38, 0.7)' }]}>
                            <Ionicons name="alert-circle-outline" size={30} color="#fff" />
                            <TouchableOpacity
                              style={styles.errorRetryBtn}
                              onPress={() => handleContinue()}
                            >
                              <Text style={styles.errorRetryText} numberOfLines={1} adjustsFontSizeToFit>{t('retry') || 'Retry'}</Text>
                            </TouchableOpacity>
                          </View>
                        )}

                        {/* SUCCESS BADGE */}
                        {successfulUploads[s] && !currentlyUploading[s] && (
                          <View style={[styles.successBadge, isSelfie && { top: 5, right: 5 }]}>
                            <Ionicons name="checkmark-circle" size={24} color="#10B981" />
                          </View>
                        )}

                        {/* ACTION BUTTONS (View & Retake) - Non-Selfie stays inside */}
                        {!isSubmitting && !isSelfie && (
                          <View style={styles.actionButtonsRow}>

                            <TouchableOpacity
                              style={[styles.actionButton, styles.retakeButton]}
                              onPress={() => chooseSource(s)}
                              activeOpacity={0.8}
                            >
                              <Ionicons name="camera-reverse-outline" size={16} color="#fff" />
                              <Text style={styles.actionButtonText} numberOfLines={1} adjustsFontSizeToFit>{t('retake') || 'Retake'}</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </>
                    ) : (
                      <View style={styles.placeholder}>
                        {isUploading ? (
                          <ActivityIndicator color={colors.primary} />
                        ) : (
                          <>

                            <View>
                              <Ionicons
                                name={isSelfie ? "person-outline" : "camera-outline"}
                                size={isSelfie ? 40 : 26}
                                color={isSelfie ? colors.primary : colors.border}
                                style={isSelfie && { opacity: 0.8 }}
                              />
                            </View>
                            <Text style={[styles.placeholderText, { color: isDark ? '#6B7280' : '#9CA3AF' }]} numberOfLines={1} adjustsFontSizeToFit>
                              {isSelfie ? t('profile_selfie') : t('tap_to_upload')}
                            </Text>
                            {isSelfie && (
                              <Text style={[styles.placeholderText, { fontSize: 12, marginTop: 4, color: colors.primary }]} numberOfLines={1} adjustsFontSizeToFit>
                                {t('tap_to_upload')}
                              </Text>
                            )}
                          </>
                        )}
                      </View>
                    )}
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
        </View>

        {/* TIPS SECTION */}
        {docKey !== 'Profile_Selfie' && docKey !== 'Driving_License' && docKey !== 'Pan_Card' && docKey !== 'Aadhar_Card' && (
          <View style={[styles.tipsCardContainer, { backgroundColor: isDark ? theme.colors.card : '#F0F5FF' }]}>
            <View style={styles.tipsIconContainer}>
              <Ionicons name="shield-checkmark" size={28} color={colors.primary} />
            </View>

            <View style={styles.tipsContentContainer}>
              <Text style={[styles.tipsTitle, { color: colors.text }]}>
                Tips for a successful upload
              </Text>

              <View style={styles.tipsListItem}>
                <Ionicons name="checkmark-circle-outline" size={14} color="#2563EB" />
                <Text style={[styles.tipsListText, { color: isDark ? '#CBD5E1' : '#334155', flex: 1, flexWrap: 'wrap' }]}>
                  Capture all corners of the document
                </Text>
              </View>

              <View style={styles.tipsListItem}>
                <Ionicons name="checkmark-circle-outline" size={14} color="#2563EB" />
                <Text style={[styles.tipsListText, { color: isDark ? '#CBD5E1' : '#334155', flex: 1, flexWrap: 'wrap' }]}>
                  The text and photo must be clearly visible
                </Text>
              </View>

              <View style={styles.tipsListItem}>
                <Ionicons name="checkmark-circle-outline" size={14} color="#2563EB" />
                <Text style={[styles.tipsListText, { color: isDark ? '#CBD5E1' : '#334155', flex: 1, flexWrap: 'wrap' }]}>
                  Avoid blur, glare or dark images
                </Text>
              </View>
            </View>

            <View style={styles.tipsRightImageWrapper}>
              <Image
                source={require('../../assets/images/clearImg.png')}
                style={styles.tipsRightImage}
                resizeMode="contain"
              />
            </View>
          </View>
        )}

        {/* FOOTER SECTION */}
        <View style={[styles.footerContainer, { marginTop: selectByDevice({ small: 14, medium: 22, large: 28 }) }]}>
          {Object.keys(images).length === side.length && (
            <View style={{ width: '100%' }}>
              {docKey === 'Profile_Selfie' && (
                <TouchableOpacity
                  style={{ alignSelf: 'center', paddingVertical: selectByDevice({ small: 4, medium: 6, large: 8 }), marginBottom: selectByDevice({ small: 4, medium: 6, large: 8 }) }}
                  onPress={() => chooseSource(side[0] || 'photo')}
                  disabled={isSubmitting}
                  activeOpacity={0.7}
                >
                  <Text style={{ color: colors.primary, fontSize: selectByDevice({ small: rms(12), medium: rms(13), large: rms(14) }), fontWeight: '600' }}>
                    {t('retake_selfie', 'Retake Selfie')}
                  </Text>
                </TouchableOpacity>
              )}
              <Button
                disabled={isSubmitting}
                onPress={handleContinue}
                style={{
                  height: selectByDevice({ small: cs(46, 0.9, 1.1), medium: cs(50, 0.9, 1.1), large: cs(54, 0.9, 1.1) }),
                  borderRadius: selectByDevice({ small: 12, medium: 14, large: 16 }),
                  backgroundColor: colors.primary,
                  borderColor: colors.primary
                }}
              >
                {isSubmitting ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <ActivityIndicator color="#fff" size="small" />
                    <Text style={{ color: '#fff', fontSize: 14, fontWeight: '600' }}>
                      {uploadStage === 'uploading' ? t('uploading_doc', 'Uploading...') :
                        uploadStage === 'verifying' ? t('verifying_doc', 'Verifying document...') :
                          uploadStage === 'saving' ? t('saving_doc', 'Saving...') : t('processing', 'Processing...')}
                    </Text>
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={{ color: '#fff', fontSize: selectByDevice({ small: rms(14), medium: rms(15), large: rms(16) }), fontWeight: '700' }}>
                      {t('save_continue', 'Save & Continue')}
                    </Text>
                    <Ionicons name="arrow-forward" size={selectByDevice({ small: 16, medium: 18, large: 20 })} color="#FFF" />
                  </View>
                )}
              </Button>
            </View>
          )}

          {/* SECURITY */}
          <View style={[styles.secureRow, { marginTop: selectByDevice({ small: 10, medium: 14, large: 18 }), marginBottom: selectByDevice({ small: 10, medium: 14, large: 18 }) }]}>
            <Ionicons
              name="shield-checkmark-outline"
              size={selectByDevice({ small: 14, medium: 16, large: 18 })}
              color={colors.text}
            />
            <Text style={[styles.secureText, { color: colors.text, fontSize: selectByDevice({ small: rms(10.5), medium: rms(11), large: rms(12) }) }]} numberOfLines={1} adjustsFontSizeToFit>
              {t('docs_secure_note')}
            </Text>
          </View>
        </View>
      </ScrollView>
      </View>
    </KeyboardAvoidingView>

      <ImageZoomModal
        visible={!!zoomImage}
        imageUris={zoomImage ? [zoomImage] : []}
        onClose={() => setZoomImage(null)}
      />

      <ImageSourcePicker
        ref={imagePickerRef}
        onCameraSelect={(side) => pickImage(side, true)}
        onGallerySelect={(side) => pickImage(side, false)}
      />

      <DocSubmissionResultModal
        visible={submissionStatus !== null}
        status={submissionStatus || 'failed'}
        ocrErrorCode={ocrErrorCode}
        message={ocrErrorMessage || undefined}
        onClose={() => {
          setSubmissionStatus(null);
          setOcrErrorCode(null);
          setOcrErrorMessage(null);
        }}
        onRetake={() => {
          setSubmissionStatus(null);
          setOcrErrorCode(null);
          setOcrErrorMessage(null);
          // Open camera directly for the first side
          const firstSide = side[0];
          if (firstSide) {
            chooseSource(firstSide);
          }
        }}
      />
    </SafeAreaView>
  );
};

export default DocumentUploadScreen;

const styles = StyleSheet.create({
  container: {
    padding: 20,
  },
  scrollContent: {
    padding: 20,
    flexGrow: 1,
    justifyContent: 'space-between',
  },
  footerContainer: {
    width: '100%',
    alignItems: 'center',
  },
  docNumberCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 20,
  },
  docNumberHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  docNumberLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  docNumberLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  requiredStar: {
    color: '#EF4444',
    fontSize: 14,
    fontWeight: '700',
  },
  validBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    gap: 4,
  },
  validBadgeText: {
    color: '#16A34A',
    fontSize: 11,
    fontWeight: '700',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    height: 46,
    paddingHorizontal: 12,
  },
  inputLeadingIcon: {
    marginRight: 8,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.8,
    paddingVertical: 0,
  },
  clearBtn: {
    padding: 4,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 11,
    fontWeight: '500',
  },
  docNumberHint: {
    fontSize: 11,
    marginTop: 6,
    lineHeight: 15,
  },
  headerSection: {
    marginBottom: 20,
  },
  headerTextContainer: {
    width: '100%',
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 8,
  },
  headerSubtitle: {
    fontSize: 13,
    color: '#6B7280',
    lineHeight: 18,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 24,
  },
  col: {
    flex: 1,
  },
  selfieRow: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  selfieCol: {
    width: '100%',
    alignItems: 'center',
  },
  sideLabel: {
    fontSize: 13,
    marginBottom: 8,
    fontWeight: '600',
    color: '#6B7280',
    textAlign: 'center',
  },
  uploadBox: {
    height: 180,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
  },
  selfieBox: {
    width: 200,
    height: 200,
    borderRadius: 100,
    overflow: 'visible',
    alignSelf: 'center',
    backgroundColor: '#F9FAFB',
  },
  selfieImage: {
    width: 200,
    height: 200,
    borderRadius: 100,
    resizeMode: 'cover',
  },
  selfieActionRowOutside: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 24,
    marginTop: 20,
    marginBottom: 10,
  },
  selfieCircleBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    alignItems: 'center',
    padding: 20,
  },
  placeholderText: {
    marginTop: 10,
    fontSize: 14,
    fontWeight: '500',
    color: '#9CA3AF',
    textAlign: 'center',
  },
  actionButtonsRow: {
    position: 'absolute',
    bottom: 12,
    flexDirection: 'row',
    gap: 8,
    alignSelf: 'center',
  },
  selfieActionRow: {
    bottom: -15,
    gap: 12,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: 'rgba(17, 24, 39, 0.8)',
  },
  selfieActionButton: {
    width: 44,
    height: 44,
    paddingHorizontal: 0,
    justifyContent: 'center',
    borderRadius: 22,
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  viewButton: {
    backgroundColor: 'rgba(37, 99, 235, 0.9)',
  },
  retakeButton: {
    backgroundColor: 'rgba(17, 24, 39, 0.8)',
  },
  actionButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 6,
  },
  secureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
    marginBottom: 24,
  },
  secureText: {
    marginLeft: 8,
    fontSize: 12,
    fontWeight: '500',
    color: '#6B7280',
  },
  rejectionBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    padding: 16,
    borderRadius: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  rejectionText: {
    marginLeft: 12,
    fontSize: 14,
    lineHeight: 20,
    color: '#B91C1C',
    flex: 1,
  },
  uploadOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  progressCircleContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 60,
    height: 60,
  },
  percentageTextContainer: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
  percentageText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '800',
  },
  errorRetryBtn: {
    marginTop: 10,
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 12,
  },
  errorRetryText: {
    color: '#DC2626',
    fontSize: 13,
    fontWeight: '800',
  },
  successBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: '#fff',
    borderRadius: 15,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
  },
  detailedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    padding: 10,
  },
  detailedCardContent: {
    flex: 1,
    paddingRight: 8,
    justifyContent: 'center',
  },
  detailedCardTitle: {
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 2,
  },
  detailedCardSubtitle: {
    fontSize: 11,
    lineHeight: 16,
    marginBottom: 8,
  },
  actionButtonGroup: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  primaryButtonText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  secondaryButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  secondaryButtonText: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  fileInfoText: {
    fontSize: 10,
    color: '#9CA3AF',
  },
  detailedCardImageContainer: {
    width: 120,
    height: 86,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mockImageWrapper: {
    width: 100,
    height: 66,
    borderRadius: 6,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  mockImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'contain',
  },
  uploadedDetailedImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  scannerBracket: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderWidth: 2,
    borderColor: '#2563EB',
    zIndex: 10,
    borderRadius: 2,
  },
  bracketTopLeft: {
    top: 0,
    left: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
  },
  bracketTopRight: {
    top: 0,
    right: 0,
    borderLeftWidth: 0,
    borderBottomWidth: 0,
  },
  bracketBottomLeft: {
    bottom: 0,
    left: 0,
    borderRightWidth: 0,
    borderTopWidth: 0,
  },
  bracketBottomRight: {
    bottom: 0,
    right: 0,
    borderLeftWidth: 0,
    borderTopWidth: 0,
  },
  tipsCardContainer: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 10,
    marginTop: 12,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tipsIconContainer: {
    marginRight: 8,
  },
  tipsContentContainer: {
    flex: 1,
    paddingRight: 6,
  },
  tipsTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4,
  },
  tipsListItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 2,
  },
  tipsListText: {
    fontSize: 11,
    marginLeft: 4,
  },
  tipsRightImageWrapper: {
    width: 60,
    height: 60,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tipsRightImage: {
    width: '100%',
    height: '100%',
  },
  selfieDetailedContainer: {
    width: '100%',
    alignItems: 'center',
  },
  selfieCircleWrapper: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
  },
  selfiePlaceholderCircle: {
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  selfieHasImage: {
    backgroundColor: 'transparent',
  },
  selfieCapturedImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  selfieTitle: {
    fontWeight: '700',
    textAlign: 'center',
  },
  selfieSubtitle: {
    textAlign: 'center',
  },
  selfieCaptureButtonWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  selfieCaptureRing: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  selfieCaptureButton: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  selfieCaptureTitle: {
    fontWeight: '700',
    textAlign: 'center',
  },
  selfieCaptureSubtitle: {
    textAlign: 'center',
  },
  selfieTipsContainer: {
    width: '100%',
  },
  selfieTipsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  selfieTipsTitle: {
    fontWeight: '700',
    marginLeft: 6,
  },
  selfieTipsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  selfieTipsCol: {
    flex: 1,
  },
  selfieTipsListItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  selfieTipsListText: {
    marginLeft: 5,
    flexShrink: 1,
  },
});
