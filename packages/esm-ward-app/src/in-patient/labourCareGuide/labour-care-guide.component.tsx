import React from 'react';
import { useTranslation } from 'react-i18next';
import { Add } from '@carbon/react/icons';
import styles from './labour-care-guide.scss';
import {
  usePatient,
  getPatientName,
  navigate,
  openmrsFetch,
  restBaseUrl,
  useConfig,
  launchWorkspace2,
  useSession,
} from '@openmrs/esm-framework';
import { Button, InlineLoading, InlineNotification } from '@carbon/react';
import useSWR from 'swr';
import type { WardConfigObject } from '../../config-schema';
import useCurrentPatientAdmissionEncounter from '../../hooks/useCurrentPatientAdmissionEncounter';
import { useAdmissionLocationTags } from '../in-patient.resource';
import SupportiveCare from './graphs/supportive-care.component';
import Baby from './graphs/baby.component';
import Woman from './graphs/woman.component';
import LabourProgress from './graphs/labour-progress.component';
import Medication from './graphs/medication.component';
import SharedDecisionMaking from './graphs/shared-decision-making.component';
import LabourCareGuideHeader from './graphs/labour-care-guide-header.component';
import { LabourCareGuideForms } from './forms/labour-care-guide-forms.component';
import EmergencyEntryModal from './forms/emergency-entry-modal.component';
import LabourAdmissionFollowUpForm from './forms/labour-admission-follow-up-form.component';
import LcgCorrectionAuditBanner from './components/lcg-correction-audit-banner.component';
import LcgSessionCorrectionWizard from './forms/lcg-session-correction-wizard.component';
import SummaryOfLabourSection from './components/summary-of-labour-section.component';
import { buildSummaryOfLabourPrefill, getBabyFieldVisibility } from './summary-of-labour-prefill.utils';
import { formatSummaryCodedLabel } from './resources/summary-of-labour.resource';
import {
  BABY_CONDITION_VALUES,
  CODED_NO,
  DEFORMITY_YES,
  DELIVERY_MODE_VALUES,
  PLACENTA_COMPLETE_VALUES,
  SEX_VALUES,
  UTEROTONIC_GIVEN_VALUES,
} from './constants/summary-of-labour.constants';
import {
  buildCorrectionAuditTableRow,
  resolveLcgCorrectionAuditDisplay,
} from './resources/lcg-session-correction.resource';
import { getLcgSessionTransferredAwayMarker, markLcgSessionTransferredAway } from './storage/lcg-local-storage';
import {
  calculateGravida,
  LCG_SHARED_DECISION_ALERT_TIMER_MINUTES,
  LCG_SHARED_DECISION_PROMPT_HOUR_MINUTES,
  LCG_TIME_INCREMENT_MINUTES,
  LCG_MATERNITY_LOOKBACK_DAYS,
  MATERNITY_INPATIENT_ENCOUNTER_TYPE_UUID,
  MATERNITY_INPATIENT_FORM_UUID,
  MISCARRIAGE_ABORTIONS_CONCEPT_UUID,
  PARITY_CONCEPT_UUID,
  PARTOGRAPHY_CONCEPTS,
  URGE_TO_PUSH_UUID,
  type LcgEmergencySectionKey,
} from './types';
import {
  formatHHMM,
  getSlotIndexForTime,
  resolveStageAwareStopSlots,
  SHARED_DECISION_PLAN_ACTION_SLOT_OPTIONS,
} from './time-slot-utils';
import {
  computeLcgAlertActivationMs,
  getLcgHourlyCellBoundsForEntry,
  shouldFireLcgAlertAlarm,
} from './lcg-alert-lifecycle';
import { LabourCareGuideSummaryHeader } from './labour-care-guide-header.component';
import {
  activeFirstStageHours,
  calculateAgeFromBirthDate,
  getEncounterObsValue,
  getEncounterRecordedTime,
  getEncounterObsNumber,
  isAdmittedAtSecondStage,
  parseCervicalDilationValue,
  parseUrgeToPushValue,
  resolveBirthActionLabel,
  secondStageHours,
} from './labour-care-guide.utils';
import { useLcgData } from './hooks/use-lcg-data';
import { expandMedicationEntryToTableRows } from './resources/medication.resource';
import { LCG_ADMISSION_RISK_FACTOR_CODE, LCG_LABOUR_ONSET_CODE } from './constants/admission-form.constants';
import {
  LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS,
  LCG_MIN_CERVICAL_DILATATION_CM,
} from './constants/labour-admission-follow-up.constants';
import {
  getLatestCervicalDilatationForLcgGate,
  meetsLcgCervicalDilatationThreshold,
  useLabourAdmissionFollowUp,
  type LabourAdmissionFollowUpFormData,
} from './resources/labour-admission-follow-up.resource';
import { LcgSectionStateProvider } from './context/lcg-section-state.context';
import { GlobalCdsAlertProvider, useGlobalCdsAlert } from './global-cds-alerts/global-cds-alert-context';
import GlobalCdsAlertDisplay from './global-cds-alerts/global-cds-alert-display.component';
import { LCG_CDS_ALERT_HANDLED_QUERY_KEY, LCG_CDS_ALERT_STORAGE_KEY } from './constants/labour-care-guide.constants';
import type { CdsAlertBroadcastPayload } from './types/labour-care-guide.types';
import { useLcgAlertSound } from './hooks/use-lcg-alert-sound';

type LabourCareGuideProps = {
  patientUuid: string;
};

type LabourCareGuideContentProps = LabourCareGuideProps & {
  patient: any;
};

const getPatientGenderValue = (patient: any): string => {
  const gender = patient?.gender;
  if (typeof gender === 'string') {
    return gender;
  }

  if (gender && typeof gender === 'object') {
    return String(gender.display ?? gender.name ?? gender.value ?? '');
  }

  return '';
};

const isMalePatient = (patient: any): boolean => {
  const gender = getPatientGenderValue(patient).trim().toLowerCase();
  return gender === 'm' || gender === 'male' || gender.startsWith('male ');
};

const isFemalePatient = (patient: any): boolean => {
  const gender = getPatientGenderValue(patient).trim().toLowerCase();
  return gender === 'f' || gender === 'female' || gender.startsWith('female ');
};

const getPatientAge = (patient: any): number => {
  const ageFromPatient = Number(patient?.age);
  if (Number.isFinite(ageFromPatient)) {
    return ageFromPatient;
  }

  const birthDate = patient?.birthDate;
  if (!birthDate) {
    return NaN;
  }

  const birth = new Date(birthDate);
  if (Number.isNaN(birth.getTime())) {
    return NaN;
  }

  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const hasNotHadBirthdayYet =
    now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate());
  if (hasNotHadBirthdayYet) {
    age -= 1;
  }

  return age;
};

const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const formatEncounterDateTime = (value?: string): string => {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString();
};

type ExportTableColumn = {
  key: string;
  label: string;
  width?: string;
};

const LabourCareGuide: React.FC<LabourCareGuideProps> = ({ patientUuid }) => {
  const { t } = useTranslation();
  const { patient, isLoading } = usePatient(patientUuid);
  const { inpatientLocationTags } = useConfig<WardConfigObject>();
  const {
    admissionEncounter,
    isLoading: isLoadingAdmission,
    isPatientAdmitted,
  } = useCurrentPatientAdmissionEncounter(patientUuid);
  const { tags, isLoading: isLoadingTags } = useAdmissionLocationTags(admissionEncounter?.location?.uuid);

  const isAdmittedToAllowedWard = React.useMemo(() => {
    const allowedWardTags = [inpatientLocationTags?.labourWard, inpatientLocationTags?.maternityWard].filter(Boolean);
    return allowedWardTags.some((tagUuid) => tags.some((tag) => tag.uuid === tagUuid));
  }, [inpatientLocationTags, tags]);

  if (isLoading || isLoadingAdmission || isLoadingTags) {
    return <InlineLoading description={t('loading', 'Loading...')} />;
  }

  const patientAge = getPatientAge(patient);
  const isEligible =
    !isMalePatient(patient) &&
    isFemalePatient(patient) &&
    Number.isFinite(patientAge) &&
    patientAge > 9 &&
    isPatientAdmitted &&
    isAdmittedToAllowedWard;

  if (!isEligible) {
    return null;
  }

  return <LabourCareGuideContent patientUuid={patientUuid} patient={patient} />;
};

const LabourCareGuideContent: React.FC<LabourCareGuideContentProps> = ({ patientUuid, patient }) => {
  const [lcgSessionResetKey, setLcgSessionResetKey] = React.useState(0);

  return (
    <LcgSectionStateProvider key={`${patientUuid}-${lcgSessionResetKey}`} patientUuid={patientUuid}>
      <LabourCareGuideWorkspace
        patientUuid={patientUuid}
        patient={patient}
        lcgSessionResetKey={lcgSessionResetKey}
        setLcgSessionResetKey={setLcgSessionResetKey}
      />
    </LcgSectionStateProvider>
  );
};

type LabourCareGuideWorkspaceProps = LabourCareGuideContentProps & {
  lcgSessionResetKey: number;
  setLcgSessionResetKey: React.Dispatch<React.SetStateAction<number>>;
};

const LabourCareGuideWorkspace: React.FC<LabourCareGuideWorkspaceProps> = ({
  patientUuid,
  patient,
  setLcgSessionResetKey,
}) => {
  const { t } = useTranslation();
  const config = useConfig();
  const session = useSession();
  const { admissionEncounter } = useCurrentPatientAdmissionEncounter(patientUuid);
  const [isCorrectionWizardOpen, setIsCorrectionWizardOpen] = React.useState(false);
  const [isEditingAdmissionDetails, setIsEditingAdmissionDetails] = React.useState(false);
  const { broadcastAlert: broadcastAlertToGlobalContext } = useGlobalCdsAlert();
  const [isEmergencyModalOpen, setIsEmergencyModalOpen] = React.useState(false);
  const [emergencyReason, setEmergencyReason] = React.useState<string | null>(null);
  const [emergencySection, setEmergencySection] = React.useState<LcgEmergencySectionKey | null>(null);
  const [activeBabyTwinIndex, setActiveBabyTwinIndex] = React.useState(1);
  const [twinSectionCount, setTwinSectionCount] = React.useState(1);
  const [activeCdsToast, setActiveCdsToast] = React.useState<CdsAlertBroadcastPayload | null>(null);
  const [activeAlertKey, setActiveAlertKey] = React.useState<string | null>(null);
  const { isAlertSoundEnabled, setIsAlertSoundEnabled, startAlertBeep, stopAlertBeep } = useLcgAlertSound();
  const lastBroadcastKeyRef = React.useRef<string | null>(null);
  const lastHandledRouteKeyRef = React.useRef<string | null>(null);
  const printableCanvasRef = React.useRef<HTMLDivElement | null>(null);
  // Track first detection time of current alert for threshold calculation
  const alertFirstDetectionTimeRef = React.useRef<number | null>(null);
  const cdsAlertTimersRef = React.useRef<{ activation?: number; expiry?: number }>({});
  const clearCdsAlertTimers = React.useCallback(() => {
    if (cdsAlertTimersRef.current.activation !== undefined) {
      window.clearTimeout(cdsAlertTimersRef.current.activation);
      cdsAlertTimersRef.current.activation = undefined;
    }
    if (cdsAlertTimersRef.current.expiry !== undefined) {
      window.clearTimeout(cdsAlertTimersRef.current.expiry);
      cdsAlertTimersRef.current.expiry = undefined;
    }
  }, []);

  const sessionTransferredAwayMarker = React.useMemo(
    () => getLcgSessionTransferredAwayMarker(patientUuid),
    [patientUuid],
  );
  const isSessionTransferredAway = Boolean(sessionTransferredAwayMarker);
  const sessionResetAfterMs = React.useMemo(() => {
    if (!sessionTransferredAwayMarker?.transferredAt) {
      return null;
    }

    const transferredAtMs = new Date(sessionTransferredAwayMarker.transferredAt).getTime();
    return Number.isFinite(transferredAtMs) ? transferredAtMs : null;
  }, [sessionTransferredAwayMarker?.transferredAt]);

  const {
    isTimeFormOpen,
    setIsTimeFormOpen,
    isSupportiveCareFormOpen,
    setIsSupportiveCareFormOpen,
    isBabyFormOpen,
    setIsBabyFormOpen,
    isWomanFormOpen,
    setIsWomanFormOpen,
    isContractionsFormOpen,
    setIsContractionsFormOpen,
    isLabourProgressFormOpen,
    setIsLabourProgressFormOpen,
    isMedicationFormOpen,
    setIsMedicationFormOpen,
    isSharedDecisionMakingFormOpen,
    setIsSharedDecisionMakingFormOpen,
    sharedDecisionAutoPromptSummary,
    setSharedDecisionAutoPromptSummary,
    sharedDecisionAutoPromptItems,
    setSharedDecisionAutoPromptItems,
    isAdmissionDetailsFormOpen,
    setIsAdmissionDetailsFormOpen,
    isSummaryOfLabourFormOpen,
    setIsSummaryOfLabourFormOpen,
    summaryEntry,
    summaryFilled,
    mutateSummaryOfLabour,
    labourProgressRefreshToken,
    setLocalSupportiveCareEntries,
    setLocalMedicationEntries,
    setLocalBabyEntries,
    localLabourProgressEntries,
    localWomanEntries,
    setLocalWomanEntries,
    setLocalSharedDecisionMakingEntries,
    admissionDetails,
    setAdmissionDetails,
    admissionDetailsFilled,
    admissionData,
    canEditAdmissionDetails,
    mutateAdmissionDetails,
    mutateLabourTimeSetData,
    mutateBabyData,
    mutateMedicationData,
    mutateSupportiveCareData,
    mutateSharedDecisionMakingData,
    mutateWomanPartographyData,
    mergedMedicationEntries,
    mergedSupportiveCareEntries,
    mergedBabyEntries,
    mergedSharedDecisionMakingEntries,
    mergedLabourProgressEntries,
    womanFormExistingTimeEntries,
    handleWomanFormSubmit,
    handleLabourProgressFormSubmit,
    admissionRiskFactorCodes,
    birthEvents,
    nowMinutes,
    baseTime,
    workflowStopState,
    isWorkflowStopped,
    isSessionTerminated,
    sessionTerminationState,
    correctionAuditRecord,
    mutateCorrectionAudit,
    sharedDecisionAutoPromptDebugWindow,
    cdsPendingAlert,
    activeSharedDecisionAlerts,
    acknowledgeSharedDecisionAlertSession,
    cervicalEncounters,
  } = useLcgData(patientUuid, { sessionResetAfterMs });

  const correctionAuditDisplay = React.useMemo(
    () =>
      resolveLcgCorrectionAuditDisplay(
        correctionAuditRecord,
        sessionTerminationState,
        getPatientName(patient) || patientUuid,
        t,
        { allowTerminationFallback: !isSessionTransferredAway },
      ),
    [correctionAuditRecord, isSessionTransferredAway, patient, patientUuid, sessionTerminationState, t],
  );

  const showReopenSessionControl =
    !isSessionTransferredAway && (isSessionTerminated || workflowStopState?.label === 'TERMINATED');

  React.useEffect(() => {
    mutateCorrectionAudit();
  }, [mutateCorrectionAudit, patientUuid]);

  React.useEffect(() => {
    if (!showReopenSessionControl) {
      return;
    }

    stopAlertBeep();
    clearCdsAlertTimers();
    setActiveCdsToast(null);
    setActiveAlertKey(null);
  }, [clearCdsAlertTimers, showReopenSessionControl, stopAlertBeep]);

  const navigateToPatientInPatientChart = React.useCallback((targetPatientUuid: string) => {
    const spaBase = window.getOpenmrsSpaBase?.() ?? (globalThis.spaBase ? `${globalThis.spaBase}/` : '/openmrs/spa/');
    const normalizedBase = spaBase.endsWith('/') ? spaBase : `${spaBase}/`;
    const targetPath = `${normalizedBase}patient/${targetPatientUuid}/chart/in-patient`;
    navigate({ to: targetPath });
    window.location.assign(`${window.location.origin}${targetPath}`);
  }, []);

  const handleCorrectionTransferComplete = React.useCallback(
    (targetPatientUuid: string) => {
      markLcgSessionTransferredAway(patientUuid, targetPatientUuid);
      setLcgSessionResetKey((current) => current + 1);
      mutateSharedDecisionMakingData();
      mutateLabourTimeSetData();
      mutateSupportiveCareData();
      mutateBabyData();
      mutateMedicationData();
      mutateAdmissionDetails();
      mutateCorrectionAudit();
      mutateWomanPartographyData();
      setIsCorrectionWizardOpen(false);
      navigateToPatientInPatientChart(targetPatientUuid);
    },
    [
      mutateAdmissionDetails,
      mutateBabyData,
      mutateCorrectionAudit,
      mutateLabourTimeSetData,
      mutateMedicationData,
      mutateSharedDecisionMakingData,
      mutateSupportiveCareData,
      mutateWomanPartographyData,
      navigateToPatientInPatientChart,
      patientUuid,
      setLcgSessionResetKey,
    ],
  );

  const handleSharedDecisionAlertSessionAcknowledged = React.useCallback(
    (entry: Parameters<typeof acknowledgeSharedDecisionAlertSession>[0]) => {
      acknowledgeSharedDecisionAlertSession(entry);
      clearCdsAlertTimers();
      lastBroadcastKeyRef.current = null;
      alertFirstDetectionTimeRef.current = null;
      setActiveAlertKey(null);
      setActiveCdsToast(null);
      stopAlertBeep();
      try {
        window.localStorage.removeItem(LCG_CDS_ALERT_STORAGE_KEY);
      } catch {
        // Storage can be unavailable in restricted browser contexts.
      }
    },
    [acknowledgeSharedDecisionAlertSession, clearCdsAlertTimers, stopAlertBeep],
  );

  const currentPatientName = React.useMemo(() => {
    if (!patient) {
      return patientUuid;
    }
    const name = getPatientName(patient);
    return name?.trim() ? name : patientUuid;
  }, [patient, patientUuid]);

  const providerName = React.useMemo(() => {
    const raw = (session as any)?.currentProvider?.display ?? '';
    const parts = String(raw).split(' - ');
    return parts.length > 1 ? parts.slice(1).join(' - ') : raw;
  }, [session]);

  const isMultipleGestation = React.useMemo(
    () => admissionRiskFactorCodes.includes(LCG_ADMISSION_RISK_FACTOR_CODE.multipleGestation),
    [admissionRiskFactorCodes],
  );

  React.useEffect(() => {
    if (!isMultipleGestation) {
      setTwinSectionCount(1);
      setActiveBabyTwinIndex(1);
    }
  }, [isMultipleGestation]);

  const observedTwinCount = React.useMemo(() => {
    if (!isMultipleGestation) {
      return 1;
    }

    const maxTwinIndex = mergedBabyEntries.reduce((maxIndex, entry) => {
      const index = Number(entry.twinIndex ?? 1);
      return Number.isFinite(index) && index > maxIndex ? index : maxIndex;
    }, 1);

    return Math.max(1, maxTwinIndex);
  }, [isMultipleGestation, mergedBabyEntries]);

  React.useEffect(() => {
    if (!isMultipleGestation) {
      return;
    }

    if (observedTwinCount > twinSectionCount) {
      setTwinSectionCount(observedTwinCount);
    }
  }, [isMultipleGestation, observedTwinCount, twinSectionCount]);

  const deliveredTwinsSet = React.useMemo(() => {
    const delivered = new Set<number>();
    if (!isMultipleGestation) {
      return delivered;
    }
    let deliveryCount = 0;
    const sortedSdmEntries = [...mergedSharedDecisionMakingEntries].sort(
      (a, b) => new Date(a.encounterDatetime).getTime() - new Date(b.encounterDatetime).getTime(),
    );

    for (const entry of sortedSdmEntries) {
      if (resolveBirthActionLabel(entry.action) === 'BIRTH') {
        deliveryCount++;
        delivered.add(deliveryCount);
      }
    }

    return delivered;
  }, [isMultipleGestation, mergedSharedDecisionMakingEntries]);

  const hasTwinOneBirthRecorded = React.useMemo(
    () => isMultipleGestation && deliveredTwinsSet.has(1),
    [deliveredTwinsSet, isMultipleGestation],
  );

  const totalTwinSections = isMultipleGestation
    ? Math.min(2, Math.max(hasTwinOneBirthRecorded ? 2 : 1, twinSectionCount, observedTwinCount))
    : 1;

  React.useEffect(() => {
    if (!isMultipleGestation || activeBabyTwinIndex === -1) {
      return;
    }

    if (deliveredTwinsSet.has(activeBabyTwinIndex) && activeBabyTwinIndex < totalTwinSections) {
      setActiveBabyTwinIndex(activeBabyTwinIndex + 1);
    }
  }, [isMultipleGestation, deliveredTwinsSet, activeBabyTwinIndex, totalTwinSections]);

  const effectiveWorkflowStopState = isSessionTransferredAway && !baseTime ? null : workflowStopState;
  const effectiveIsWorkflowStopped = Boolean(effectiveWorkflowStopState);

  const showSummaryOfLabourSection =
    effectiveIsWorkflowStopped &&
    !isSessionTerminated &&
    !isSessionTransferredAway &&
    (effectiveWorkflowStopState?.label === 'BIRTH' || effectiveWorkflowStopState?.label === 'DEAD');

  const summaryOfLabourPrefill = React.useMemo(
    () =>
      buildSummaryOfLabourPrefill({
        baseTime,
        workflowStopLabel:
          effectiveWorkflowStopState?.label === 'BIRTH' ||
          effectiveWorkflowStopState?.label === 'DEAD' ||
          effectiveWorkflowStopState?.label === 'TERMINATED'
            ? effectiveWorkflowStopState.label
            : null,
        workflowStopTime: effectiveWorkflowStopState?.time,
        workflowStopEncounterDatetime: effectiveWorkflowStopState?.encounterDatetime,
        sharedDecisionEntries: mergedSharedDecisionMakingEntries,
        admissionRiskFactorCodes,
        providerDisplayName: providerName,
        medicationEntries: mergedMedicationEntries,
        savedDeliverySummary: summaryEntry,
      }),
    [
      admissionRiskFactorCodes,
      baseTime,
      effectiveWorkflowStopState?.encounterDatetime,
      effectiveWorkflowStopState?.label,
      effectiveWorkflowStopState?.time,
      mergedMedicationEntries,
      mergedSharedDecisionMakingEntries,
      providerName,
      summaryEntry,
    ],
  );

  const summaryDisplayData = React.useMemo(
    () => (summaryFilled && summaryEntry ? summaryEntry : summaryOfLabourPrefill),
    [summaryFilled, summaryEntry, summaryOfLabourPrefill],
  );

  const showChartCorrectionAuditBanner = !isSessionTransferredAway && Boolean(correctionAuditDisplay);

  const babyEntriesByTwin = React.useMemo(() => {
    const grouped = new Map<number, typeof mergedBabyEntries>();
    for (const entry of mergedBabyEntries) {
      const twinIndex = entry.twinIndex ?? 1;
      if (!grouped.has(twinIndex)) {
        grouped.set(twinIndex, []);
      }
      grouped.get(twinIndex)!.push(entry);
    }
    return grouped;
  }, [mergedBabyEntries]);

  const ruptureDisplay = React.useMemo(() => {
    if (admissionDetails.rupturedMembranes === 'yes') {
      const date = admissionDetails.rupturedMembranesDate || '';
      const time = admissionDetails.rupturedMembranesTime || '';
      if (date || time) {
        return `[Date: ${date || '-'} Time: ${time || '-'}]`;
      }
      return 'Yes';
    }

    if (admissionDetails.rupturedMembranes === 'no') {
      return 'No';
    }

    if (admissionDetails.rupturedMembranes === 'intact') {
      return 'Intact';
    }

    if (admissionDetails.rupturedMembranes === 'unknown') {
      return 'Unknown';
    }

    return '';
  }, [
    admissionDetails.rupturedMembranes,
    admissionDetails.rupturedMembranesDate,
    admissionDetails.rupturedMembranesTime,
  ]);

  const labourOnsetDisplay = React.useMemo(() => {
    switch (admissionDetails.labourOnset) {
      case LCG_LABOUR_ONSET_CODE.spontaneous:
        return t('spontaneous', 'Spontaneous');
      case LCG_LABOUR_ONSET_CODE.induction:
        return t('induction', 'Induction');
      case LCG_LABOUR_ONSET_CODE.preLabourCsection:
        return t('preLabourCsection', 'Pre-labour C-section');
      default:
        return admissionDetails.labourOnset;
    }
  }, [admissionDetails.labourOnset, t]);

  const patientAge =
    String((patient as any)?.age ?? '').trim() || calculateAgeFromBirthDate((patient as any)?.birthDate);

  const exportSectionRows = React.useMemo(() => {
    const admissionRows = [
      {
        labourOnset: labourOnsetDisplay || admissionDetails.labourOnset || '',
        diagnosisDate: admissionDetails.activeLabourDiagnosisDate || '',
        riskFactors: admissionDetails.riskFactors || '',
        rupturedMembranes: admissionDetails.rupturedMembranes || '',
        rupturedMembranesDate: admissionDetails.rupturedMembranesDate || '',
        rupturedMembranesTime: admissionDetails.rupturedMembranesTime || '',
      },
    ];

    const supportiveCareRows = mergedSupportiveCareEntries.map((entry) => ({
      time: entry.time ?? '',
      companion: entry.companion ?? '',
      painRelief: entry.painRelief ?? '',
      oralFluid: entry.oralFluid ?? '',
      posture: entry.posture ?? '',
      recordedAt: formatEncounterDateTime(entry.encounterDatetime),
    }));

    const babyRows = mergedBabyEntries.map((entry) => ({
      time: entry.time ?? '',
      twin: String(entry.twinIndex ?? 1),
      baselineFhr: entry.baselineFhr ?? '',
      fhrDeceleration: entry.fhrDeceleration ?? '',
      amnioticFluid: entry.amnioticFluid ?? '',
      fetalPosition: entry.fetalPosition ?? '',
      caput: entry.caput ?? '',
      moulding: entry.moulding ?? '',
      recordedAt: formatEncounterDateTime(entry.encounterDatetime),
    }));

    const womanRows = localWomanEntries.map((entry) => ({
      time: entry.time ?? '',
      pulse: entry.pulse ?? '',
      systolicBp: entry.systolicBp ?? '',
      diastolicBp: entry.diastolicBp ?? '',
      temperature: entry.temperature ?? '',
      protein: entry.protein ?? '',
      acetone: entry.acetone ?? '',
      recordedAt: formatEncounterDateTime(entry.recordedAt),
    }));

    const labourProgressRows = mergedLabourProgressEntries.map((entry) => ({
      time: entry.time ?? '',
      contractionsPer10Mins: entry.contractionsPer10Mins ?? '',
      durationOfContractions: entry.durationOfContractions ?? '',
      cervicalDilation: entry.cervicalDilation ?? '',
      descentOfHead: entry.descentOfHead ?? '',
      urgeToPush: entry.urgeToPush === 'yes' ? t('yes', 'Yes') : entry.urgeToPush === 'no' ? t('no', 'No') : '',
      recordedAt: formatEncounterDateTime(entry.encounterDatetime),
    }));

    const medicationRows = mergedMedicationEntries.flatMap((entry) =>
      expandMedicationEntryToTableRows(entry, {
        formatDate: (encounterDatetime) => formatEncounterDateTime(encounterDatetime),
        formatTimeSaved: (encounterDatetime) => formatEncounterDateTime(encounterDatetime),
        formatEmergencyReason: (reason) => t('emergencyReasonLabel', 'Emergency: {{reason}}', { reason: reason ?? '' }),
      }).map((row) => ({
        time: row.lcgTime,
        oxytocin: entry.oxytocin ?? '',
        oxytocinUnitsPerLitre: row.oxytocinUL,
        oxytocinDropsPerMinute: row.oxytocinDrops,
        medicine: entry.medicine ?? '',
        drugName: row.drug,
        dosage: row.dosage,
        route: row.route,
        ivFluids: entry.ivFluids ?? '',
        ivFluidType: row.ivFluidType,
        recordedAt: formatEncounterDateTime(entry.encounterDatetime),
      })),
    );

    const sharedDecisionRows = [
      ...(correctionAuditDisplay ? [buildCorrectionAuditTableRow(correctionAuditDisplay, t)] : []),
      ...mergedSharedDecisionMakingEntries.map((entry) => ({
        time: entry.time ?? '',
        assessment: entry.assessment ?? '',
        action: entry.action ?? '',
        plan: entry.plan ?? '',
        recordedAt: formatEncounterDateTime(entry.encounterDatetime),
      })),
    ];

    const deliveryModeOptions = [
      { value: DELIVERY_MODE_VALUES.spontaneousVaginal, label: 'Spontaneous vaginal delivery(SVD)' },
      { value: DELIVERY_MODE_VALUES.caesareanSection, label: 'Cesarean section(CS)' },
      { value: DELIVERY_MODE_VALUES.breech, label: 'Breech delivery' },
      { value: DELIVERY_MODE_VALUES.assistedVaginal, label: 'Assisted vaginal delivery(AVD)' },
    ];
    const babyConditionOptions = [
      { value: BABY_CONDITION_VALUES.liveBirth, label: 'Live birth' },
      { value: BABY_CONDITION_VALUES.freshStillBirth, label: 'Fresh still birth' },
      { value: BABY_CONDITION_VALUES.maceratedStillBirth, label: 'Macerated still birth' },
    ];
    const sexOptions = [
      { value: SEX_VALUES.male, label: 'Male' },
      { value: SEX_VALUES.female, label: 'Female' },
    ];

    const isTwinSummary = summaryDisplayData.babies.length > 1;
    const placentaCompleteOptions = [
      { value: PLACENTA_COMPLETE_VALUES.yes, label: 'Yes' },
      { value: PLACENTA_COMPLETE_VALUES.no, label: 'No' },
      { value: PLACENTA_COMPLETE_VALUES.babyBornBeforeArrival, label: 'Baby born before arrival' },
    ];

    const summaryOfLabourRows = showSummaryOfLabourSection
      ? [
          ...summaryDisplayData.babies.flatMap((baby, index) => {
            const fieldVisibility = getBabyFieldVisibility(baby.condition);
            const deformityOptions = [
              { value: DEFORMITY_YES, label: 'Yes' },
              { value: CODED_NO, label: 'No' },
            ];
            const deliveryMode = isTwinSummary ? baby.deliveryMode : summaryDisplayData.deliveryMode;
            const durationOfLabourHours = isTwinSummary
              ? baby.durationOfLabourHours
              : summaryDisplayData.durationOfLabourHours;
            const deliveryDateTime = isTwinSummary ? baby.deliveryDateTime : summaryDisplayData.deliveryDateTime;
            const deliveryConductedBy = isTwinSummary
              ? baby.deliveryConductedBy
              : summaryDisplayData.deliveryConductedBy;

            return [
              {
                section: index === 0 ? t('summaryOfLabour', 'Summary of Labour') : '',
                field: isTwinSummary
                  ? t('deliveryDetailsForBaby', 'Delivery details — Baby {{index}}', { index: index + 1 })
                  : index === 0
                  ? t('modeOfDelivery', 'Mode of delivery')
                  : t('babyWithIndex', 'Baby {{index}}', { index: index + 1 }),
                value: isTwinSummary
                  ? formatSummaryCodedLabel(deliveryMode, deliveryModeOptions)
                  : index === 0
                  ? formatSummaryCodedLabel(deliveryMode, deliveryModeOptions)
                  : formatSummaryCodedLabel(baby.condition, babyConditionOptions),
                recordedAt:
                  index === 0 && summaryFilled && summaryEntry
                    ? formatEncounterDateTime(summaryEntry.encounterDatetime)
                    : '',
              },
              ...(isTwinSummary || index === 0
                ? [
                    {
                      section: '',
                      field: t('durationOfLabourHours', 'Duration of labour (hrs)'),
                      value: String(durationOfLabourHours ?? ''),
                      recordedAt: '',
                    },
                    {
                      section: '',
                      field: t('dateAndTimeOfDelivery', 'Date and time of delivery'),
                      value: deliveryDateTime ? formatEncounterDateTime(deliveryDateTime) : '',
                      recordedAt: '',
                    },
                    ...(isTwinSummary
                      ? [
                          {
                            section: '',
                            field: t('deliveryConductedBy', 'Delivery conducted by'),
                            value: String(deliveryConductedBy ?? ''),
                            recordedAt: '',
                          },
                          {
                            section: '',
                            field: t('placentaComplete', 'Placenta complete'),
                            value: formatSummaryCodedLabel(baby.placentaComplete, placentaCompleteOptions),
                            recordedAt: '',
                          },
                          {
                            section: '',
                            field: t('placentaExpelledDateTime', 'Date and time placenta expelled'),
                            value: baby.placentaExpelledDateTime
                              ? formatEncounterDateTime(baby.placentaExpelledDateTime)
                              : '',
                            recordedAt: '',
                          },
                          {
                            section: '',
                            field: t('placentaWeightG', 'Placenta weight (g)'),
                            value: String(baby.placentaWeightG ?? ''),
                            recordedAt: '',
                          },
                        ]
                      : []),
                    ...(!isTwinSummary && index === 0
                      ? [
                          {
                            section: '',
                            field: t('deliveryConductedBy', 'Delivery conducted by'),
                            value: String(deliveryConductedBy ?? ''),
                            recordedAt: '',
                          },
                          {
                            section: '',
                            field: t('placentaComplete', 'Placenta complete'),
                            value: formatSummaryCodedLabel(
                              summaryDisplayData.placentaComplete,
                              placentaCompleteOptions,
                            ),
                            recordedAt: '',
                          },
                          {
                            section: '',
                            field: t('placentaExpelledDateTime', 'Date and time placenta expelled'),
                            value: summaryDisplayData.placentaExpelledDateTime
                              ? formatEncounterDateTime(summaryDisplayData.placentaExpelledDateTime)
                              : '',
                            recordedAt: '',
                          },
                          {
                            section: '',
                            field: t('placentaWeightG', 'Placenta weight (g)'),
                            value: String(summaryDisplayData.placentaWeightG ?? ''),
                            recordedAt: '',
                          },
                          {
                            section: '',
                            field: t('uterotonicGiven', 'Uterotonic given'),
                            value: formatSummaryCodedLabel(summaryDisplayData.uterotonicGiven, [
                              { value: UTEROTONIC_GIVEN_VALUES.none, label: 'None' },
                              { value: UTEROTONIC_GIVEN_VALUES.oxytocin, label: 'Oxytocin' },
                              { value: UTEROTONIC_GIVEN_VALUES.carbetocin, label: 'Carbetocin' },
                              { value: UTEROTONIC_GIVEN_VALUES.other, label: 'Other' },
                            ]),
                            recordedAt: '',
                          },
                          {
                            section: '',
                            field: t('bloodLossMl', 'Blood loss (ml)'),
                            value: String(summaryDisplayData.bloodLossMl ?? ''),
                            recordedAt: '',
                          },
                        ]
                      : []),
                  ]
                : []),
              ...(!isTwinSummary && index > 0
                ? []
                : isTwinSummary
                ? [
                    {
                      section: '',
                      field: t('conditionOfBaby', 'Condition of baby'),
                      value: formatSummaryCodedLabel(baby.condition, babyConditionOptions),
                      recordedAt: '',
                    },
                  ]
                : index === 0
                ? [
                    {
                      section: '',
                      field: t('conditionOfBaby', 'Condition of baby'),
                      value: formatSummaryCodedLabel(baby.condition, babyConditionOptions),
                      recordedAt: '',
                    },
                  ]
                : []),
              ...(fieldVisibility.sex
                ? [
                    {
                      section: '',
                      field: t('sex', 'Sex'),
                      value: formatSummaryCodedLabel(baby.sex, sexOptions),
                      recordedAt: '',
                    },
                  ]
                : []),
              ...(fieldVisibility.birthWeightKg
                ? [
                    {
                      section: '',
                      field: t('birthWeightKg', 'Birth weight (kg)'),
                      value: String(baby.birthWeightKg ?? ''),
                      recordedAt: '',
                    },
                  ]
                : []),
              ...(fieldVisibility.birthLengthCm
                ? [
                    {
                      section: '',
                      field: t('birthLengthCm', 'Birth length (cm)'),
                      value: String(baby.birthLengthCm ?? ''),
                      recordedAt: '',
                    },
                  ]
                : []),
              ...(fieldVisibility.headCircumferenceCm
                ? [
                    {
                      section: '',
                      field: t('headCircumferenceCm', 'Head circumference (cm)'),
                      value: String(baby.headCircumferenceCm ?? ''),
                      recordedAt: '',
                    },
                  ]
                : []),
              ...(fieldVisibility.apgarScores
                ? [
                    {
                      section: '',
                      field: t('apgarScore', 'Apgar score'),
                      value: `1: ${baby.apgar1Min}, 5: ${baby.apgar5Min}, 10: ${baby.apgar10Min}`,
                      recordedAt: '',
                    },
                  ]
                : []),
              ...(fieldVisibility.birthWithDeformity
                ? [
                    {
                      section: '',
                      field: t('birthWithDeformity', 'Birth with deformity'),
                      value: formatSummaryCodedLabel(baby.birthWithDeformity, deformityOptions),
                      recordedAt: '',
                    },
                  ]
                : []),
            ];
          }),
          ...(isTwinSummary
            ? [
                {
                  section: '',
                  field: t('uterotonicGiven', 'Uterotonic given'),
                  value: formatSummaryCodedLabel(summaryDisplayData.uterotonicGiven, [
                    { value: UTEROTONIC_GIVEN_VALUES.none, label: 'None' },
                    { value: UTEROTONIC_GIVEN_VALUES.oxytocin, label: 'Oxytocin' },
                    { value: UTEROTONIC_GIVEN_VALUES.carbetocin, label: 'Carbetocin' },
                    { value: UTEROTONIC_GIVEN_VALUES.other, label: 'Other' },
                  ]),
                  recordedAt: '',
                },
                {
                  section: '',
                  field: t('bloodLossMl', 'Blood loss (ml)'),
                  value: String(summaryDisplayData.bloodLossMl ?? ''),
                  recordedAt: '',
                },
              ]
            : []),
        ]
      : [];

    return {
      admissionRows,
      supportiveCareRows,
      babyRows,
      womanRows,
      labourProgressRows,
      medicationRows,
      sharedDecisionRows,
      summaryOfLabourRows,
    };
  }, [
    admissionDetails,
    labourOnsetDisplay,
    mergedSupportiveCareEntries,
    mergedBabyEntries,
    localWomanEntries,
    mergedLabourProgressEntries,
    mergedMedicationEntries,
    mergedSharedDecisionMakingEntries,
    correctionAuditDisplay,
    showSummaryOfLabourSection,
    summaryDisplayData,
    summaryEntry,
    summaryFilled,
    t,
  ]);

  const buildPdfTableSection = React.useCallback(
    (title: string, columns: ExportTableColumn[], rows: Array<Record<string, string | number>>) => {
      const headerHtml = columns.map((column) => `<th>${escapeHtml(column.label)}</th>`).join('');
      const colGroupHtml = columns
        .map((column) => `<col${column.width ? ` style="width:${escapeHtml(column.width)}"` : ''} />`)
        .join('');
      const rowsHtml =
        rows.length > 0
          ? rows
              .map(
                (row) =>
                  `<tr>${columns.map((column) => `<td>${escapeHtml(row[column.key] ?? '')}</td>`).join('')}</tr>`,
              )
              .join('')
          : `<tr><td colspan="${columns.length}">${escapeHtml(t('noData', 'No data recorded'))}</td></tr>`;
      return `<section class="table-section"><h3>${escapeHtml(
        title,
      )}</h3><table><colgroup>${colGroupHtml}</colgroup><thead><tr>${headerHtml}</tr></thead><tbody>${rowsHtml}</tbody></table></section>`;
    },
    [t],
  );

  const downloadPdf = React.useCallback(() => {
    const source = printableCanvasRef.current;
    if (!source) {
      return;
    }

    const patientAgeValue = String((patient as any)?.age ?? '').trim() || String(patientAge ?? '');
    const tablesHtml = [
      buildPdfTableSection(
        t('admissionDetails', 'Admission Details'),
        [
          { key: 'labourOnset', label: t('labourOnset', 'Labour Onset'), width: '16%' },
          { key: 'diagnosisDate', label: t('diagnosisDate', 'Diagnosis Date'), width: '14%' },
          { key: 'riskFactors', label: t('riskFactors', 'Risk Factors'), width: '34%' },
          { key: 'rupturedMembranes', label: t('rupturedMembranes', 'Ruptured Membranes'), width: '12%' },
          { key: 'rupturedMembranesDate', label: t('dateOfRupture', 'Date of Rupture'), width: '12%' },
          { key: 'rupturedMembranesTime', label: t('timeOfRupture', 'Time of Rupture'), width: '12%' },
        ],
        exportSectionRows.admissionRows,
      ),
      buildPdfTableSection(
        t('supportiveCare', 'Supportive Care'),
        [
          { key: 'time', label: t('time', 'Time'), width: '10%' },
          { key: 'companion', label: t('labourCompanion', 'Companion'), width: '15%' },
          { key: 'painRelief', label: t('painRelief', 'Pain Relief'), width: '15%' },
          { key: 'oralFluid', label: t('oralFluids', 'Oral Fluids'), width: '15%' },
          { key: 'posture', label: t('posture', 'Posture'), width: '15%' },
          { key: 'recordedAt', label: t('recordedAt', 'Recorded At'), width: '30%' },
        ],
        exportSectionRows.supportiveCareRows,
      ),
      buildPdfTableSection(
        t('baby', 'Baby'),
        [
          { key: 'time', label: t('time', 'Time'), width: '8%' },
          { key: 'twin', label: t('twin', 'Twin'), width: '6%' },
          { key: 'baselineFhr', label: t('baselineFhr', 'Baseline FHR'), width: '11%' },
          { key: 'fhrDeceleration', label: t('fhrDeceleration', 'FHR Deceleration'), width: '12%' },
          { key: 'amnioticFluid', label: t('amnioticFluid', 'Amniotic Fluid'), width: '12%' },
          { key: 'fetalPosition', label: t('fetalPosition', 'Fetal Position'), width: '11%' },
          { key: 'caput', label: t('caput', 'Caput'), width: '8%' },
          { key: 'moulding', label: t('moulding', 'Moulding'), width: '8%' },
          { key: 'recordedAt', label: t('recordedAt', 'Recorded At'), width: '24%' },
        ],
        exportSectionRows.babyRows,
      ),
      buildPdfTableSection(
        t('woman', 'Woman'),
        [
          { key: 'time', label: t('time', 'Time'), width: '8%' },
          { key: 'pulse', label: t('pulse', 'Pulse'), width: '10%' },
          { key: 'systolicBp', label: t('systolicBp', 'Systolic BP'), width: '10%' },
          { key: 'diastolicBp', label: t('diastolicBp', 'Diastolic BP'), width: '10%' },
          { key: 'temperature', label: t('temperature', 'Temperature'), width: '10%' },
          { key: 'protein', label: t('protein', 'Protein'), width: '10%' },
          { key: 'acetone', label: t('acetone', 'Acetone'), width: '10%' },
          { key: 'recordedAt', label: t('recordedAt', 'Recorded At'), width: '32%' },
        ],
        exportSectionRows.womanRows,
      ),
      buildPdfTableSection(
        t('labourProgress', 'Labour Progress'),
        [
          { key: 'time', label: t('time', 'Time'), width: '8%' },
          { key: 'contractionsPer10Mins', label: t('contractionsPer10Mins', 'Contractions/10 Min'), width: '14%' },
          {
            key: 'durationOfContractions',
            label: t('durationOfContractions', 'Duration of Contractions'),
            width: '14%',
          },
          { key: 'cervicalDilation', label: t('cervicalDilation', 'Cervical Dilation'), width: '12%' },
          { key: 'descentOfHead', label: t('descentOfHead', 'Descent of Head'), width: '12%' },
          { key: 'urgeToPush', label: t('urgeToPush', 'Urge to Push'), width: '10%' },
          { key: 'recordedAt', label: t('recordedAt', 'Recorded At'), width: '30%' },
        ],
        exportSectionRows.labourProgressRows,
      ),
      buildPdfTableSection(
        t('medication', 'Medication'),
        [
          { key: 'time', label: t('time', 'Time'), width: '7%' },
          { key: 'oxytocin', label: t('oxytocin', 'Oxytocin'), width: '7%' },
          { key: 'oxytocinUnitsPerLitre', label: t('oxytocinUnitsPerLitre', 'Oxytocin U/L'), width: '8%' },
          { key: 'oxytocinDropsPerMinute', label: t('oxytocinDropsPerMinute', 'Drops/Min'), width: '8%' },
          { key: 'medicine', label: t('medicine', 'Medicine'), width: '8%' },
          { key: 'drugName', label: t('drugName', 'Drug Name'), width: '12%' },
          { key: 'dosage', label: t('dosage', 'Dosage'), width: '8%' },
          { key: 'route', label: t('route', 'Route'), width: '8%' },
          { key: 'ivFluids', label: t('ivFluids', 'IV Fluids'), width: '8%' },
          { key: 'ivFluidType', label: t('ivFluidType', 'IV Fluid Type'), width: '10%' },
          { key: 'recordedAt', label: t('recordedAt', 'Recorded At'), width: '16%' },
        ],
        exportSectionRows.medicationRows,
      ),
      buildPdfTableSection(
        t('sharedDecisionMaking', 'Shared Decision Making'),
        [
          { key: 'time', label: t('time', 'Time'), width: '8%' },
          { key: 'assessment', label: t('assessment', 'Assessment'), width: '28%' },
          { key: 'action', label: t('action', 'Action'), width: '16%' },
          { key: 'plan', label: t('plan', 'Plan'), width: '28%' },
          { key: 'recordedAt', label: t('recordedAt', 'Recorded At'), width: '20%' },
        ],
        exportSectionRows.sharedDecisionRows,
      ),
      ...(exportSectionRows.summaryOfLabourRows.length
        ? [
            buildPdfTableSection(
              t('summaryOfLabour', 'Summary of Labour'),
              [
                { key: 'section', label: t('section', 'Section'), width: '18%' },
                { key: 'field', label: t('field', 'Field'), width: '32%' },
                { key: 'value', label: t('value', 'Value'), width: '32%' },
                { key: 'recordedAt', label: t('recordedAt', 'Recorded At'), width: '18%' },
              ],
              exportSectionRows.summaryOfLabourRows,
            ),
          ]
        : []),
    ].join('');

    const firstPageUiHtml = source.outerHTML.replaceAll('>BABY<', '><');

    const inheritedStyles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
      .map((styleNode) => styleNode.outerHTML)
      .join('\n');

    const html = `
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>${escapeHtml(t('labourCareGuideExport', 'Labour Care Guide Export'))}</title>
          ${inheritedStyles}
          <style>
            @page { size: A2 landscape; margin: 8mm; }
            body { font-family: Arial, sans-serif; color: #161616; }
            .page-break { page-break-before: always; }
            .meta { margin-bottom: 12px; font-size: 12px; }
            .meta strong { display: inline-block; min-width: 130px; }
            .table-section { margin-bottom: 14px; }
            .table-section h3 { margin: 0 0 6px; font-size: 14px; }
            table { width: 100%; border-collapse: collapse; font-size: 11px; }
            th, td { border: 1px solid #d0d0d0; padding: 4px; text-align: left; vertical-align: top; }
            th { background: #f4f4f4; }
            .signature { margin-top: 18px; font-size: 12px; }
            .signature-line { margin-top: 18px; border-top: 1px solid #161616; width: 280px; padding-top: 4px; }
            button, .cds--btn, [data-export-hide="true"] { display: none !important; }
            .ui-page { page-break-after: always; overflow: hidden; }
            .ui-scale-wrap {
              transform: scale(0.82);
              transform-origin: top left;
              width: 122%;
            }
            .container { overflow: visible !important; background: #ffffff !important; padding: 0 !important; }
            .canvas { border: 0 !important; }
            .table-section table { table-layout: fixed; }
            .table-section td, .table-section th {
              white-space: normal;
              word-break: break-word;
            }
          </style>
        </head>
        <body>
          <div class="ui-page">
            <div class="meta">
              <div><strong>${escapeHtml(t('patientName', 'Patient Name'))}:</strong> ${escapeHtml(
      currentPatientName,
    )}</div>
              <div><strong>${escapeHtml(t('age', 'Age'))}:</strong> ${escapeHtml(patientAgeValue)}</div>
              <div><strong>${escapeHtml(t('generatedOn', 'Generated On'))}:</strong> ${escapeHtml(
      new Date().toLocaleString(),
    )}</div>
            </div>
            <div class="ui-scale-wrap">
              ${firstPageUiHtml}
            </div>
            <div class="signature">
              <div class="signature-line">${escapeHtml(
                `${t('providerSignature', 'Provider Signature/Name')}: ${providerName || '____________________'}`,
              )}</div>
            </div>
          </div>
          <div>
            <h2>${escapeHtml(t('labourCareGuideTables', 'Labour Care Guide Tables'))}</h2>
            ${tablesHtml}
            <div class="signature">
              <div class="signature-line">${escapeHtml(
                `${t('providerSignature', 'Provider Signature/Name')}: ${providerName || '____________________'}`,
              )}</div>
            </div>
          </div>
        </body>
      </html>
    `;

    const frame = document.createElement('iframe');
    frame.style.position = 'fixed';
    frame.style.right = '0';
    frame.style.bottom = '0';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    frame.setAttribute('aria-hidden', 'true');
    document.body.appendChild(frame);

    const frameDocument = frame.contentDocument;
    if (!frameDocument) {
      document.body.removeChild(frame);
      return;
    }

    frameDocument.open();
    frameDocument.write(html);
    frameDocument.close();

    window.setTimeout(() => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      window.setTimeout(() => {
        if (frame.parentNode) {
          frame.parentNode.removeChild(frame);
        }
      }, 2000);
    }, 0);
  }, [buildPdfTableSection, currentPatientName, exportSectionRows, patient, patientAge, providerName, t]);

  const {
    data: maternityEncounter,
    isLoading: isLoadingMaternityEncounter,
    mutate,
  } = useSWR<any>(
    `${restBaseUrl}/encounter?patient=${patientUuid}&encounterType=${MATERNITY_INPATIENT_ENCOUNTER_TYPE_UUID}&v=full`,
    openmrsFetch,
    {
      refreshInterval: 30000,
      revalidateOnFocus: true,
    },
  );

  const {
    followUpData,
    followUpEncounters,
    isLoading: isLoadingLabourAdmissionFollowUp,
    mutate: mutateLabourAdmissionFollowUp,
  } = useLabourAdmissionFollowUp(patientUuid);
  const [isLabourAdmissionFollowUpFormOpen, setIsLabourAdmissionFollowUpFormOpen] = React.useState(false);

  const rupturedYesUuid =
    LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.ruptured.find((option) => option.labelKey === 'yes')?.value ?? '';
  const rupturedNoUuid =
    LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.ruptured.find((option) => option.labelKey === 'no')?.value ?? '';

  const formatRiskFactorsDisplay = React.useCallback(
    (riskFactorCodes: string[], otherText = '') =>
      (riskFactorCodes || [])
        .map((risk) => {
          switch (risk) {
            case LCG_ADMISSION_RISK_FACTOR_CODE.chronicHypertension:
              return t('chronicHypertension', 'Chronic hypertension');
            case LCG_ADMISSION_RISK_FACTOR_CODE.preEclampsia:
              return t('preEclampsia', 'Pre-eclampsia');
            case LCG_ADMISSION_RISK_FACTOR_CODE.advancedAge:
              return t('advancedAge', "Woman's advanced age");
            case LCG_ADMISSION_RISK_FACTOR_CODE.adolescentPregnancy:
              return t('adolescentPregnancy', 'Adolescent pregnancy');
            case LCG_ADMISSION_RISK_FACTOR_CODE.pretermLabour:
              return t('pretermLabour', 'Preterm labour');
            case LCG_ADMISSION_RISK_FACTOR_CODE.multipleGestation:
              return t('multipleGestation', 'Multiple gestation');
            case LCG_ADMISSION_RISK_FACTOR_CODE.colonization:
              return t('colonization', 'Colonization');
            case LCG_ADMISSION_RISK_FACTOR_CODE.other: {
              const trimmedOther = otherText.trim();
              return trimmedOther ? `${t('other', 'Other')}: ${trimmedOther}` : t('other', 'Other');
            }
            case LCG_ADMISSION_RISK_FACTOR_CODE.none:
              return t('none', 'None');
            default:
              return risk;
          }
        })
        .filter(Boolean)
        .join(', '),
    [t],
  );

  const followUpFormInitialValues = React.useMemo((): Partial<LabourAdmissionFollowUpFormData> | null => {
    const mappedAdmissionRuptured =
      admissionDetails.rupturedMembranes === 'yes'
        ? rupturedYesUuid
        : admissionDetails.rupturedMembranes === 'no' || admissionDetails.rupturedMembranes === 'intact'
        ? rupturedNoUuid
        : '';

    const followUpRiskFactors = followUpData?.riskFactors ?? [];
    const admissionRiskFactors = admissionData?.riskFactors ?? admissionRiskFactorCodes ?? [];

    return {
      ...(followUpData ?? {}),
      ruptured: followUpData?.ruptured || mappedAdmissionRuptured,
      rupturedDate:
        followUpData?.rupturedDate ||
        (admissionDetails.rupturedMembranes === 'yes' ? admissionDetails.rupturedMembranesDate || '' : ''),
      rupturedTime:
        followUpData?.rupturedTime ||
        (admissionDetails.rupturedMembranes === 'yes' ? admissionDetails.rupturedMembranesTime || '' : ''),
      riskFactors: followUpRiskFactors.length > 0 ? followUpRiskFactors : admissionRiskFactors,
      riskFactorOtherText:
        followUpRiskFactors.length > 0
          ? followUpData?.riskFactorOtherText || ''
          : admissionData?.riskFactorOtherText || '',
    };
  }, [
    admissionData?.riskFactorOtherText,
    admissionData?.riskFactors,
    admissionDetails.rupturedMembranes,
    admissionDetails.rupturedMembranesDate,
    admissionDetails.rupturedMembranesTime,
    admissionRiskFactorCodes,
    followUpData,
    rupturedNoUuid,
    rupturedYesUuid,
  ]);

  // Prefer rupture date/time and risk factors from the follow-up form for the LCG header.
  React.useEffect(() => {
    if (!followUpData) {
      return;
    }

    const rupturedYes = followUpData.ruptured === rupturedYesUuid;
    const rupturedNo = followUpData.ruptured === rupturedNoUuid;
    const followUpRiskFactors = followUpData.riskFactors ?? [];
    const riskFactorsDisplay =
      followUpRiskFactors.length > 0
        ? formatRiskFactorsDisplay(followUpRiskFactors, followUpData.riskFactorOtherText || '')
        : '';

    setAdmissionDetails((prev) => ({
      ...prev,
      ...(followUpData.ruptured
        ? {
            rupturedMembranes: rupturedYes ? 'yes' : rupturedNo ? 'no' : prev.rupturedMembranes,
            rupturedMembranesDate: rupturedYes ? followUpData.rupturedDate || prev.rupturedMembranesDate || '' : '',
            rupturedMembranesTime: rupturedYes ? followUpData.rupturedTime || prev.rupturedMembranesTime || '' : '',
          }
        : {}),
      ...(riskFactorsDisplay
        ? {
            riskFactors: riskFactorsDisplay,
            riskFactorOtherText: followUpData.riskFactorOtherText || '',
          }
        : {}),
    }));
  }, [followUpData, formatRiskFactorsDisplay, rupturedNoUuid, rupturedYesUuid, setAdmissionDetails]);

  // Use the maternity form UUID from config
  const maternityFormUuid = config?.maternityInpatientFormUuid || MATERNITY_INPATIENT_FORM_UUID;

  const openMaternityForm = () => {
    const latestEncounterUuid = latestMaternityEncounter?.uuid ?? '';

    launchWorkspace2('maternity-inpatient-form-workspace', {
      formUuid: maternityFormUuid,
      encounterUuid: latestEncounterUuid,
      patientUuid,
      mutateForm: () => mutate(),
    });
  };

  const maternityEncounters = Array.isArray(maternityEncounter?.data?.results) ? maternityEncounter.data.results : [];
  const lookbackCutoff = Date.now() - LCG_MATERNITY_LOOKBACK_DAYS * 24 * 60 * 60 * 1000;
  const recentMaternityEncounters = maternityEncounters.filter((encounter: any) => {
    const encounterTime = new Date(encounter?.encounterDatetime).getTime();
    return Number.isFinite(encounterTime) && encounterTime >= lookbackCutoff;
  });

  const latestMaternityEncounter = recentMaternityEncounters.reduce((latest: any | null, current: any) => {
    if (!latest) {
      return current;
    }

    const latestTime = new Date(latest.encounterDatetime).getTime();
    const currentTime = new Date(current.encounterDatetime).getTime();
    return currentTime > latestTime ? current : latest;
  }, null);

  const maternityEncounterTimeMs = latestMaternityEncounter
    ? new Date(latestMaternityEncounter.encounterDatetime).getTime()
    : null;
  const transferredAtMs = sessionTransferredAwayMarker?.transferredAt
    ? new Date(sessionTransferredAwayMarker.transferredAt).getTime()
    : null;
  const hasFreshMaternityAfterTransfer =
    !isSessionTransferredAway ||
    (Number.isFinite(maternityEncounterTimeMs) &&
      Number.isFinite(transferredAtMs) &&
      (maternityEncounterTimeMs as number) > (transferredAtMs as number));

  const latestMaternityEncounterObs = Array.isArray(latestMaternityEncounter?.obs) ? latestMaternityEncounter.obs : [];
  const hasMaternityBaselineData =
    latestMaternityEncounterObs.some((o: any) => o?.concept?.uuid === PARITY_CONCEPT_UUID) ||
    latestMaternityEncounterObs.some((o: any) => o?.concept?.uuid === MISCARRIAGE_ABORTIONS_CONCEPT_UUID);

  const maternityReadyForLcg =
    Boolean(latestMaternityEncounter && hasMaternityBaselineData) && hasFreshMaternityAfterTransfer;

  const latestCervicalDilatationForGate = React.useMemo(
    () => getLatestCervicalDilatationForLcgGate(latestMaternityEncounter, followUpEncounters),
    [followUpEncounters, latestMaternityEncounter],
  );
  const cervicalDilatationReadyForLcg = meetsLcgCervicalDilatationThreshold(latestCervicalDilatationForGate?.value);
  const readyForLcgChart = maternityReadyForLcg && cervicalDilatationReadyForLcg;

  const parityValue = getEncounterObsNumber(latestMaternityEncounter, PARITY_CONCEPT_UUID);
  const miscarriageValue = getEncounterObsNumber(latestMaternityEncounter, MISCARRIAGE_ABORTIONS_CONCEPT_UUID);
  const gravidaValue = calculateGravida(parityValue, miscarriageValue);
  const parityDisplay = `[${parityValue}, ${miscarriageValue}]`;

  const admittedAtSecondStage = React.useMemo(() => {
    if (isAdmittedAtSecondStage(latestCervicalDilatationForGate?.value)) {
      return true;
    }
    const admissionCervicalDilatation =
      admissionDetails.cervicalDilatation !== '' && admissionDetails.cervicalDilatation !== undefined
        ? admissionDetails.cervicalDilatation
        : admissionData?.cervicalDilatation;
    return isAdmittedAtSecondStage(admissionCervicalDilatation);
  }, [admissionData?.cervicalDilatation, admissionDetails.cervicalDilatation, latestCervicalDilatationForGate?.value]);

  const firstStageTransition = (() => {
    if (!baseTime) {
      return null;
    }

    const transitionCandidates: Array<{ time: string; encounterDatetime: string; slotIndex: number }> = [];

    // Mothers admitted already at full dilatation (10 cm) in Labour Ward Admission Notes
    // skip First Stage and open Second Stage directly from the LCG start time.
    if (admittedAtSecondStage) {
      transitionCandidates.push({
        time: baseTime,
        encounterDatetime: '',
        slotIndex: -1,
      });
    }

    for (const encounter of cervicalEncounters) {
      const cervicalDilation = parseCervicalDilationValue(
        getEncounterObsValue(encounter, PARTOGRAPHY_CONCEPTS['cervical-dilation']),
      );
      if (cervicalDilation !== 10) {
        continue;
      }

      const time = getEncounterRecordedTime(encounter);
      const slotIndex = getSlotIndexForTime(baseTime, time, activeFirstStageHours.length);
      if (slotIndex === null) {
        continue;
      }

      transitionCandidates.push({
        time,
        encounterDatetime: encounter?.encounterDatetime ?? '',
        slotIndex,
      });
    }

    for (const entry of localLabourProgressEntries) {
      if (entry.cervicalDilation !== 10 || !entry.time) {
        continue;
      }

      const slotIndex = getSlotIndexForTime(baseTime, entry.time, activeFirstStageHours.length);
      if (slotIndex === null) {
        continue;
      }

      transitionCandidates.push({
        time: entry.time,
        encounterDatetime: entry.encounterDatetime ?? '',
        slotIndex,
      });
    }

    transitionCandidates.sort((left, right) => {
      if (left.slotIndex !== right.slotIndex) {
        return left.slotIndex - right.slotIndex;
      }

      return new Date(left.encounterDatetime).getTime() - new Date(right.encounterDatetime).getTime();
    });

    // Second stage starts only when cervical dilatation of 10 cm is documented.
    // Urge to push, gravida/parity, and labour duration are not transition criteria.
    if (transitionCandidates.length > 0) {
      return transitionCandidates[0];
    }

    return null;
  })();

  const stageAwareWorkflowStopState = React.useMemo(() => {
    if (!effectiveWorkflowStopState || !baseTime) {
      return null;
    }

    const totalSlots = activeFirstStageHours.length + secondStageHours.length;
    const stopSlots = resolveStageAwareStopSlots(
      baseTime,
      effectiveWorkflowStopState.time,
      activeFirstStageHours.length,
      secondStageHours.length,
      firstStageTransition?.time,
      SHARED_DECISION_PLAN_ACTION_SLOT_OPTIONS,
    );

    const actionSlotIndex = stopSlots?.actionSlotIndex ?? effectiveWorkflowStopState.slotIndex;
    const markerSlotIndex = stopSlots?.markerSlotIndex ?? Math.min(actionSlotIndex + 1, totalSlots - 1);

    return {
      ...effectiveWorkflowStopState,
      slotIndex: actionSlotIndex,
      markerSlotIndex,
    };
  }, [baseTime, effectiveWorkflowStopState, firstStageTransition?.time]);

  const stageAwareBirthEvents = React.useMemo(
    () =>
      birthEvents.map((event) => {
        if (!baseTime) {
          return event;
        }

        const stopSlots = resolveStageAwareStopSlots(
          baseTime,
          event.time,
          activeFirstStageHours.length,
          secondStageHours.length,
          firstStageTransition?.time,
          SHARED_DECISION_PLAN_ACTION_SLOT_OPTIONS,
        );

        return stopSlots === null
          ? event
          : {
              ...event,
              slotIndex: stopSlots.actionSlotIndex,
              markerSlotIndex: stopSlots.markerSlotIndex,
            };
      }),
    [baseTime, birthEvents, firstStageTransition?.time],
  );

  const displayDate = admissionDetails.activeLabourDiagnosisDate
    ? `[Date: ${admissionDetails.activeLabourDiagnosisDate}]`
    : '[Date: ]';

  const visibleFirstStageTimeSlotIndices = React.useMemo(() => {
    if (!baseTime) {
      return [];
    }

    const visibleSlots = new Set<number>();
    const addFirstStageTime = (time?: string) => {
      if (!time || (firstStageTransition?.time && time >= firstStageTransition.time)) {
        return;
      }

      const slotIndex = getSlotIndexForTime(baseTime, time, activeFirstStageHours.length);
      if (slotIndex !== null) {
        visibleSlots.add(slotIndex);
      }
    };

    mergedSupportiveCareEntries.forEach((entry) => addFirstStageTime(entry.time));
    mergedBabyEntries.forEach((entry) => addFirstStageTime(entry.time));
    mergedLabourProgressEntries.forEach((entry) => addFirstStageTime(entry.time));
    mergedMedicationEntries.forEach((entry) => addFirstStageTime(entry.time));
    mergedSharedDecisionMakingEntries.forEach((entry) => addFirstStageTime(entry.time));
    womanFormExistingTimeEntries.forEach((entry) => addFirstStageTime(entry.time));

    return Array.from(visibleSlots).sort((left, right) => left - right);
  }, [
    baseTime,
    firstStageTransition?.time,
    mergedBabyEntries,
    mergedLabourProgressEntries,
    mergedMedicationEntries,
    mergedSharedDecisionMakingEntries,
    mergedSupportiveCareEntries,
    womanFormExistingTimeEntries,
  ]);

  React.useEffect(() => {
    if (!admittedAtSecondStage || !baseTime || !admissionDetailsFilled) {
      return;
    }

    const secondStageBand = document.querySelector('[data-testid="lcg-second-stage-band"]');
    if (secondStageBand instanceof HTMLElement) {
      secondStageBand.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [admissionDetailsFilled, admittedAtSecondStage, baseTime]);

  const timerSet = Boolean(baseTime);
  const showChartControls = admissionDetailsFilled && timerSet;

  const openEmergencySectionForm = React.useCallback(
    (section: LcgEmergencySectionKey) => {
      switch (section) {
        case 'supportive-care':
          setIsSupportiveCareFormOpen(true);
          break;
        case 'baby':
          setIsBabyFormOpen(true);
          break;
        case 'woman':
          setIsWomanFormOpen(true);
          break;
        case 'labour-progress':
          setIsLabourProgressFormOpen(true);
          break;
        case 'medication':
          setIsMedicationFormOpen(true);
          break;
        case 'shared-decision-making':
          setSharedDecisionAutoPromptSummary(null);
          setIsSharedDecisionMakingFormOpen(true);
          break;
        default:
          break;
      }
    },
    [
      setIsSupportiveCareFormOpen,
      setIsBabyFormOpen,
      setIsWomanFormOpen,
      setIsLabourProgressFormOpen,
      setIsMedicationFormOpen,
      setSharedDecisionAutoPromptSummary,
      setIsSharedDecisionMakingFormOpen,
    ],
  );

  React.useEffect(() => {
    if (!effectiveIsWorkflowStopped) {
      return;
    }

    stopAlertBeep();
    setActiveCdsToast(null);
    setIsSharedDecisionMakingFormOpen(false);
    setSharedDecisionAutoPromptSummary(null);
    setSharedDecisionAutoPromptItems([]);
    setActiveAlertKey(null);
    lastBroadcastKeyRef.current = null;
    alertFirstDetectionTimeRef.current = null;
  }, [
    effectiveIsWorkflowStopped,
    stopAlertBeep,
    setIsSharedDecisionMakingFormOpen,
    setSharedDecisionAutoPromptSummary,
    setSharedDecisionAutoPromptItems,
  ]);

  React.useEffect(() => {
    clearCdsAlertTimers();

    if (!cdsPendingAlert || isWorkflowStopped) {
      const hasSamePatientActiveAlert =
        activeCdsToast?.sourcePatientUuid === patientUuid ||
        activeAlertKey !== null ||
        Boolean(lastBroadcastKeyRef.current?.startsWith(`${patientUuid}-`));

      if (hasSamePatientActiveAlert || isWorkflowStopped) {
        setActiveCdsToast(null);
        stopAlertBeep();
        lastBroadcastKeyRef.current = null;
      }

      if (isWorkflowStopped || sharedDecisionAutoPromptSummary !== null) {
        setIsSharedDecisionMakingFormOpen(false);
        setSharedDecisionAutoPromptSummary(null);
        setSharedDecisionAutoPromptItems([]);
      }

      alertFirstDetectionTimeRef.current = null;
      setActiveAlertKey(null);
      return;
    }

    const nowMs = Date.now();
    const alertKey = `${patientUuid}-${cdsPendingAlert.triggerTimeMs}-${cdsPendingAlert.summary}`;
    const { activatesAtMs, expiresAtMs } = cdsPendingAlert;

    if (alertFirstDetectionTimeRef.current === null || activeAlertKey !== alertKey) {
      alertFirstDetectionTimeRef.current = nowMs;
      setActiveAlertKey(alertKey);
    }

    const dismissExpiredAlert = () => {
      clearCdsAlertTimers();
      setActiveCdsToast(null);
      setActiveAlertKey(null);
      alertFirstDetectionTimeRef.current = null;
      lastBroadcastKeyRef.current = null;
      stopAlertBeep();
      setIsSharedDecisionMakingFormOpen(false);
      setSharedDecisionAutoPromptSummary(null);
      setSharedDecisionAutoPromptItems([]);
    };

    if (nowMs >= expiresAtMs) {
      if (lastBroadcastKeyRef.current === alertKey || activeCdsToast) {
        dismissExpiredAlert();
      }
      return;
    }

    const broadcastAlert = () => {
      if (!shouldFireLcgAlertAlarm(Date.now(), activatesAtMs, expiresAtMs, false)) {
        return;
      }

      if (lastBroadcastKeyRef.current === alertKey) {
        return;
      }

      if (activatesAtMs === null) {
        return;
      }

      const payload: CdsAlertBroadcastPayload = {
        type: 'lcg-cds-critical',
        sourcePatientUuid: patientUuid,
        sourcePatientName: currentPatientName,
        triggerTimeMs: cdsPendingAlert.triggerTimeMs,
        expiresAtMs,
        activatesAtMs,
        summary: cdsPendingAlert.summary,
        items: cdsPendingAlert.items,
      };

      try {
        window.localStorage.setItem(LCG_CDS_ALERT_STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // Storage can be unavailable in restricted browser contexts.
      }

      lastBroadcastKeyRef.current = alertKey;
      setActiveCdsToast(payload);
      setSharedDecisionAutoPromptSummary(payload.summary);
      setSharedDecisionAutoPromptItems(payload.items);
      setIsSharedDecisionMakingFormOpen(true);
      broadcastAlertToGlobalContext({
        ...payload,
        detectedAtMs: Date.now(),
      });
      startAlertBeep();
    };

    if (shouldFireLcgAlertAlarm(nowMs, activatesAtMs, expiresAtMs, false)) {
      broadcastAlert();
    } else if (activatesAtMs !== null && nowMs < activatesAtMs) {
      cdsAlertTimersRef.current.activation = window.setTimeout(broadcastAlert, activatesAtMs - nowMs);
    }

    cdsAlertTimersRef.current.expiry = window.setTimeout(dismissExpiredAlert, expiresAtMs - nowMs);

    return clearCdsAlertTimers;
  }, [
    activeAlertKey,
    activeCdsToast,
    broadcastAlertToGlobalContext,
    cdsPendingAlert,
    clearCdsAlertTimers,
    currentPatientName,
    isWorkflowStopped,
    patientUuid,
    sharedDecisionAutoPromptSummary,
    startAlertBeep,
    stopAlertBeep,
    setIsSharedDecisionMakingFormOpen,
    setSharedDecisionAutoPromptSummary,
    setSharedDecisionAutoPromptItems,
  ]);

  React.useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== LCG_CDS_ALERT_STORAGE_KEY || !event.newValue) {
        return;
      }

      try {
        const payload = JSON.parse(event.newValue) as CdsAlertBroadcastPayload;
        if (!payload || payload.type !== 'lcg-cds-critical') {
          return;
        }

        const nowMs = Date.now();
        if (payload.activatesAtMs == null || nowMs < payload.activatesAtMs || nowMs >= payload.expiresAtMs) {
          return;
        }

        if (payload.sourcePatientUuid !== patientUuid) {
          setActiveCdsToast(payload);
          broadcastAlertToGlobalContext({
            ...payload,
            detectedAtMs: nowMs,
          });
          startAlertBeep();
          return;
        }

        setActiveCdsToast(payload);
        setSharedDecisionAutoPromptSummary(payload.summary);
        setSharedDecisionAutoPromptItems(payload.items);
        setIsSharedDecisionMakingFormOpen(true);
        startAlertBeep();
      } catch {
        // Ignore malformed or unavailable cross-tab alert payloads.
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [
    patientUuid,
    startAlertBeep,
    broadcastAlertToGlobalContext,
    setIsSharedDecisionMakingFormOpen,
    setSharedDecisionAutoPromptSummary,
    setSharedDecisionAutoPromptItems,
  ]);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sourcePatient = params.get('lcgCdsPatient');
    const triggerTime = params.get('lcgCdsTrigger');
    const summary = params.get('lcgCdsSummary');

    if (!sourcePatient || !triggerTime || !summary) {
      return;
    }

    const routeKey = `${sourcePatient}-${triggerTime}-${summary}`;
    if (lastHandledRouteKeyRef.current === routeKey) {
      return;
    }

    if (sourcePatient !== patientUuid) {
      return;
    }

    const triggerTimeMs = Number(triggerTime) || Date.now();
    const triggerDate = new Date(triggerTimeMs);
    const hourlyBounds = baseTime
      ? getLcgHourlyCellBoundsForEntry(baseTime, {
          encounterDatetime: triggerDate.toISOString(),
          time: formatHHMM(triggerDate),
        })
      : null;
    const expiresAtMs = hourlyBounds?.periodEndMs ?? triggerTimeMs + LCG_SHARED_DECISION_PROMPT_HOUR_MINUTES * 60_000;
    const activatesAtMs = computeLcgAlertActivationMs(
      triggerTimeMs,
      expiresAtMs,
      LCG_SHARED_DECISION_ALERT_TIMER_MINUTES,
    );
    const nowMs = Date.now();

    if (activatesAtMs === null || !shouldFireLcgAlertAlarm(nowMs, activatesAtMs, expiresAtMs, false)) {
      params.set(LCG_CDS_ALERT_HANDLED_QUERY_KEY, '1');
      window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);
      lastHandledRouteKeyRef.current = routeKey;
      return;
    }

    setSharedDecisionAutoPromptSummary(summary);
    setSharedDecisionAutoPromptItems([]);
    setIsSharedDecisionMakingFormOpen(true);
    setActiveCdsToast({
      type: 'lcg-cds-critical',
      sourcePatientUuid: sourcePatient,
      sourcePatientName: params.get('lcgCdsPatientName') || sourcePatient,
      triggerTimeMs: triggerTimeMs,
      expiresAtMs: expiresAtMs,
      activatesAtMs: activatesAtMs,
      summary,
      items: [],
    });

    params.set(LCG_CDS_ALERT_HANDLED_QUERY_KEY, '1');
    window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);
    lastHandledRouteKeyRef.current = routeKey;
  }, [
    baseTime,
    patientUuid,
    setIsSharedDecisionMakingFormOpen,
    setSharedDecisionAutoPromptItems,
    setSharedDecisionAutoPromptSummary,
  ]);

  React.useEffect(() => {
    if (!activeCdsToast) {
      return;
    }

    const nowMs = Date.now();
    if (nowMs >= activeCdsToast.expiresAtMs) {
      setActiveCdsToast(null);
      setIsSharedDecisionMakingFormOpen(false);
      setSharedDecisionAutoPromptSummary(null);
      setSharedDecisionAutoPromptItems([]);
      stopAlertBeep();
      return;
    }

    const msUntilExpiry = activeCdsToast.expiresAtMs - nowMs;
    const timeoutId = window.setTimeout(() => {
      setActiveCdsToast(null);
      setIsSharedDecisionMakingFormOpen(false);
      setSharedDecisionAutoPromptSummary(null);
      setSharedDecisionAutoPromptItems([]);
      stopAlertBeep();
    }, msUntilExpiry);

    return () => window.clearTimeout(timeoutId);
  }, [
    activeCdsToast,
    stopAlertBeep,
    setIsSharedDecisionMakingFormOpen,
    setSharedDecisionAutoPromptSummary,
    setSharedDecisionAutoPromptItems,
  ]);

  const dismissCdsToast = React.useCallback(() => {
    setActiveCdsToast(null);
    stopAlertBeep();
  }, [stopAlertBeep]);

  if (isLoadingMaternityEncounter || isLoadingLabourAdmissionFollowUp) {
    return <InlineLoading description={t('loading', 'Loading...')} />;
  }

  if (!maternityReadyForLcg) {
    return (
      <div className={styles.container} data-patient-uuid={patientUuid}>
        <div className={styles.canvas}>
          <h2 className={styles.title}>{t('whoLabourCareGuide', 'LABOUR CARE GUIDE')}</h2>
          <div className={styles.formNotFilledNotice}>
            <p>
              {t(
                'completeMaternityInpatientBeforeLabourGuide',
                'Complete the Maternity Inpatient form (recent encounter) before opening the Labour Care Guide.',
              )}
            </p>
            <Button kind="primary" size="sm" onClick={openMaternityForm}>
              {t('openMaternityInpatientForm', 'Open Maternity Inpatient Form')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!readyForLcgChart) {
    const recordedDilatation = latestCervicalDilatationForGate?.value;
    return (
      <div className={styles.container} data-patient-uuid={patientUuid}>
        <div className={styles.canvas}>
          <h2 className={styles.title}>{t('whoLabourCareGuide', 'LABOUR CARE GUIDE')}</h2>
          <div className={styles.formNotFilledNotice}>
            <p>
              {t(
                'completeLabourAdmissionFollowUpBeforeLabourGuide',
                'Complete the Labour Admission follow-up form and ensure cervical dilatation is {{min}} cm or above before opening the Labour Care Guide.',
                { min: LCG_MIN_CERVICAL_DILATATION_CM },
              )}
            </p>
            {recordedDilatation !== undefined && recordedDilatation !== null ? (
              <p>
                {t('recordedCervicalDilatation', 'Recorded cervical dilatation: {{value}} cm', {
                  value: recordedDilatation,
                })}
              </p>
            ) : (
              <p>
                {t(
                  'noCervicalDilatationRecordedYet',
                  'No cervical dilatation recorded yet on Maternity Inpatient or Labour Admission follow-up.',
                )}
              </p>
            )}
            <Button kind="primary" size="sm" onClick={() => setIsLabourAdmissionFollowUpFormOpen(true)}>
              {t('openLabourAdmissionFollowUpForm', 'Open Labour Admission Follow-up Form')}
            </Button>
          </div>
        </div>

        <LabourAdmissionFollowUpForm
          isOpen={isLabourAdmissionFollowUpFormOpen}
          onClose={() => setIsLabourAdmissionFollowUpFormOpen(false)}
          initialValues={followUpFormInitialValues}
          minimumValues={{
            cervicalDilatation: latestCervicalDilatationForGate?.value,
            lengthCm:
              followUpData?.lengthCm !== '' && followUpData?.lengthCm !== undefined
                ? Number(followUpData.lengthCm)
                : undefined,
            fetalStation:
              followUpData?.fetalStation !== '' && followUpData?.fetalStation !== undefined
                ? Number(followUpData.fetalStation)
                : undefined,
          }}
          patient={{
            uuid: patientUuid,
            name: currentPatientName,
            age: (patient as any)?.age,
            birthDate: (patient as any)?.birthDate,
          }}
          onSubmit={async (data) => {
            await mutateLabourAdmissionFollowUp();
            await Promise.all([mutateBabyData?.(), mutateLabourTimeSetData?.()]);
            const riskFactorsDisplay = formatRiskFactorsDisplay(data.riskFactors || [], data.riskFactorOtherText || '');
            setAdmissionDetails((prev) => ({
              ...prev,
              ...(data.ruptured === rupturedYesUuid || data.ruptured === rupturedNoUuid
                ? {
                    rupturedMembranes: data.ruptured === rupturedYesUuid ? 'yes' : 'no',
                    rupturedMembranesDate: data.ruptured === rupturedYesUuid ? data.rupturedDate || '' : '',
                    rupturedMembranesTime: data.ruptured === rupturedYesUuid ? data.rupturedTime || '' : '',
                  }
                : {}),
              ...(riskFactorsDisplay
                ? {
                    riskFactors: riskFactorsDisplay,
                    riskFactorOtherText: data.riskFactorOtherText || '',
                  }
                : {}),
            }));
          }}
        />
      </div>
    );
  }

  return (
    <div className={styles.container} data-patient-uuid={patientUuid}>
      <div className={styles.canvas} ref={printableCanvasRef}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginBottom: '0.5rem' }}>
          {showReopenSessionControl ? (
            <Button size="sm" kind="primary" onClick={() => setIsCorrectionWizardOpen(true)}>
              {t('reopenLcgSession', 'Reopen / Correct session')}
            </Button>
          ) : (
            <Button
              size="sm"
              kind={isAlertSoundEnabled ? 'secondary' : 'tertiary'}
              onClick={() => setIsAlertSoundEnabled((current) => !current)}>
              {isAlertSoundEnabled ? t('alertSoundOn', 'Alert Sound: ON') : t('alertSoundOff', 'Alert Sound: OFF')}
            </Button>
          )}
        </div>

        <h2 className={styles.title}>{t('whoLabourCareGuide', 'LABOUR CARE GUIDE')}</h2>

        {showChartCorrectionAuditBanner ? (
          <LcgCorrectionAuditBanner auditRecord={correctionAuditDisplay} variant="chart" />
        ) : null}

        <LabourCareGuideSummaryHeader
          patient={patient}
          patientAge={patientAge}
          parityDisplay={parityDisplay}
          labourOnsetDisplay={labourOnsetDisplay}
          displayDate={displayDate}
          ruptureDisplay={ruptureDisplay}
          riskFactors={admissionDetails.riskFactors}
          gravidaValue={gravidaValue}
          admissionDetailsFilled={admissionDetailsFilled}
          canEditAdmissionDetails={canEditAdmissionDetails || admissionDetailsFilled}
          onAddAdmissionDetails={() => {
            setIsEditingAdmissionDetails(false);
            setIsAdmissionDetailsFormOpen(true);
          }}
          onEditAdmissionDetails={() => {
            setIsEditingAdmissionDetails(true);
            setIsAdmissionDetailsFormOpen(true);
          }}
        />

        <LabourCareGuideHeader
          activeFirstStageHours={activeFirstStageHours}
          secondStageHours={secondStageHours}
          onAddClick={
            admissionDetailsFilled && !timerSet && !effectiveIsWorkflowStopped
              ? () => setIsTimeFormOpen(true)
              : undefined
          }
          baseTime={baseTime ?? undefined}
          firstStageCutoffSlotIndex={firstStageTransition?.slotIndex}
          visibleFirstStageTimeSlotIndices={visibleFirstStageTimeSlotIndices}
          secondStageStartTime={firstStageTransition?.time}
          stopSlotIndex={stageAwareWorkflowStopState?.slotIndex}
          stopMarkerSlotIndex={stageAwareWorkflowStopState?.markerSlotIndex}
          stopTime={stageAwareWorkflowStopState?.time}
        />

        <SupportiveCare
          activeFirstStageHours={activeFirstStageHours}
          secondStageHours={secondStageHours}
          showViewToggle={showChartControls}
          onAddClick={
            admissionDetailsFilled && timerSet && !effectiveIsWorkflowStopped
              ? () => setIsSupportiveCareFormOpen(true)
              : undefined
          }
          baseTime={baseTime ?? undefined}
          entries={mergedSupportiveCareEntries}
          firstStageCutoffSlotIndex={firstStageTransition?.slotIndex}
          secondStageStartTime={firstStageTransition?.time}
          stopSlotIndex={stageAwareWorkflowStopState?.slotIndex}
          stopMarkerSlotIndex={stageAwareWorkflowStopState?.markerSlotIndex}
          stopLabel={stageAwareWorkflowStopState?.label}
        />

        {!isMultipleGestation ? (
          <Baby
            activeFirstStageHours={activeFirstStageHours}
            secondStageHours={secondStageHours}
            showViewToggle={showChartControls}
            onAddClick={
              admissionDetailsFilled && timerSet && !effectiveIsWorkflowStopped
                ? () => {
                    setActiveBabyTwinIndex(1);
                    setIsBabyFormOpen(true);
                  }
                : undefined
            }
            baseTime={baseTime ?? undefined}
            entries={mergedBabyEntries}
            firstStageCutoffSlotIndex={firstStageTransition?.slotIndex}
            secondStageStartTime={firstStageTransition?.time}
            stopSlotIndex={stageAwareWorkflowStopState?.slotIndex}
            stopMarkerSlotIndex={stageAwareWorkflowStopState?.markerSlotIndex}
          />
        ) : (
          <>
            {Array.from({ length: totalTwinSections }, (_, idx) => idx + 1).map((twinIndex) => {
              const twinEntries = babyEntriesByTwin.get(twinIndex) ?? [];
              const twinBirthEvent = stageAwareBirthEvents[twinIndex - 1];
              const isTwinDelivered = deliveredTwinsSet.has(twinIndex);
              const isTwinBorn = stageAwareBirthEvents.length >= twinIndex;

              return (
                <Baby
                  key={`twin-section-${twinIndex}`}
                  activeFirstStageHours={activeFirstStageHours}
                  secondStageHours={secondStageHours}
                  showViewToggle={showChartControls}
                  onAddClick={
                    admissionDetailsFilled && timerSet && !effectiveIsWorkflowStopped && !isTwinDelivered
                      ? () => {
                          setActiveBabyTwinIndex(twinIndex);
                          setIsBabyFormOpen(true);
                        }
                      : undefined
                  }
                  baseTime={baseTime ?? undefined}
                  entries={twinEntries}
                  firstStageCutoffSlotIndex={firstStageTransition?.slotIndex}
                  secondStageStartTime={firstStageTransition?.time}
                  stopSlotIndex={stageAwareWorkflowStopState?.slotIndex}
                  stopMarkerSlotIndex={stageAwareWorkflowStopState?.markerSlotIndex}
                  fetalStopSlotIndex={isTwinDelivered ? twinBirthEvent?.slotIndex ?? -1 : twinBirthEvent?.slotIndex}
                  sectionLabel={`Twin ${twinIndex}`}
                  showLowerRows={twinIndex === 1}
                  showBirthLabel={isTwinDelivered || isTwinBorn}
                />
              );
            })}

            {totalTwinSections < 2 ? (
              <div style={{ display: 'flex', justifyContent: 'flex-start', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  className={styles.addButton}
                  onClick={() => setTwinSectionCount(2)}
                  disabled={effectiveIsWorkflowStopped}>
                  <span>{t('addTwin', 'Add Twin 2')}</span>
                  <span className={styles.addDivider} />
                  <Add size={16} />
                </button>
              </div>
            ) : null}
          </>
        )}

        <Woman
          patientUuid={patientUuid}
          activeFirstStageHours={activeFirstStageHours}
          secondStageHours={secondStageHours}
          showViewToggle={showChartControls}
          onAddClick={
            admissionDetailsFilled && timerSet && !effectiveIsWorkflowStopped
              ? () => setIsWomanFormOpen(true)
              : undefined
          }
          baseTime={baseTime ?? undefined}
          localEntries={localWomanEntries}
          firstStageCutoffSlotIndex={firstStageTransition?.slotIndex}
          secondStageStartTime={firstStageTransition?.time}
          stopSlotIndex={stageAwareWorkflowStopState?.slotIndex}
        />

        <LabourProgress
          patientUuid={patientUuid}
          activeFirstStageHours={activeFirstStageHours}
          secondStageHours={secondStageHours}
          showViewToggle={showChartControls}
          parityValue={parityValue}
          baseTime={baseTime ?? undefined}
          refreshToken={labourProgressRefreshToken}
          entries={localLabourProgressEntries}
          onContractionsAddClick={
            admissionDetailsFilled && timerSet && !effectiveIsWorkflowStopped
              ? () => setIsContractionsFormOpen(true)
              : undefined
          }
          onLabourProgressAddClick={
            admissionDetailsFilled && timerSet && !effectiveIsWorkflowStopped
              ? () => setIsLabourProgressFormOpen(true)
              : undefined
          }
          firstStageCutoffSlotIndex={firstStageTransition?.slotIndex}
          secondStageStartTime={firstStageTransition?.time}
          stopSlotIndex={stageAwareWorkflowStopState?.slotIndex}
        />

        <Medication
          activeFirstStageHours={activeFirstStageHours}
          secondStageHours={secondStageHours}
          showViewToggle={showChartControls}
          onAddClick={
            admissionDetailsFilled && timerSet && !effectiveIsWorkflowStopped
              ? () => setIsMedicationFormOpen(true)
              : undefined
          }
          baseTime={baseTime ?? undefined}
          entries={mergedMedicationEntries}
          firstStageCutoffSlotIndex={firstStageTransition?.slotIndex}
          secondStageStartTime={firstStageTransition?.time}
          stopSlotIndex={stageAwareWorkflowStopState?.slotIndex}
        />

        <SharedDecisionMaking
          activeFirstStageHours={activeFirstStageHours}
          secondStageHours={secondStageHours}
          showViewToggle={showChartControls}
          correctionAuditDisplay={correctionAuditDisplay}
          onAddClick={
            admissionDetailsFilled && timerSet && !effectiveIsWorkflowStopped
              ? () => {
                  setSharedDecisionAutoPromptSummary(null);
                  setIsSharedDecisionMakingFormOpen(true);
                }
              : undefined
          }
          firstStageCutoffSlotIndex={firstStageTransition?.slotIndex}
          baseTime={baseTime ?? undefined}
          entries={mergedSharedDecisionMakingEntries}
          secondStageStartTime={firstStageTransition?.time}
          stopSlotIndex={stageAwareWorkflowStopState?.slotIndex}
        />

        {showSummaryOfLabourSection ? (
          <SummaryOfLabourSection
            displayData={summaryDisplayData}
            summaryFilled={summaryFilled}
            onAddClick={() => setIsSummaryOfLabourFormOpen(true)}
          />
        ) : null}

        {showChartControls ? (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.75rem' }}>
            <button type="button" className={styles.addButton} data-export-hide="true" onClick={downloadPdf}>
              {t('downloadPdf', 'Download PDF')}
            </button>
            {!effectiveIsWorkflowStopped ? (
              <button
                type="button"
                className={styles.addButton}
                style={{ backgroundColor: '#da1e28', borderColor: '#da1e28', color: '#ffffff' }}
                onClick={() => setIsEmergencyModalOpen(true)}>
                {t('emergency', 'Emergency')}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <LabourCareGuideForms
        patient={patient}
        patientUuid={patientUuid}
        isTimeFormOpen={isTimeFormOpen}
        setIsTimeFormOpen={setIsTimeFormOpen}
        isSupportiveCareFormOpen={isSupportiveCareFormOpen}
        setIsSupportiveCareFormOpen={setIsSupportiveCareFormOpen}
        isBabyFormOpen={isBabyFormOpen}
        setIsBabyFormOpen={setIsBabyFormOpen}
        isWomanFormOpen={isWomanFormOpen}
        setIsWomanFormOpen={setIsWomanFormOpen}
        isContractionsFormOpen={isContractionsFormOpen}
        setIsContractionsFormOpen={setIsContractionsFormOpen}
        isLabourProgressFormOpen={isLabourProgressFormOpen}
        setIsLabourProgressFormOpen={setIsLabourProgressFormOpen}
        isMedicationFormOpen={isMedicationFormOpen}
        setIsMedicationFormOpen={setIsMedicationFormOpen}
        isSharedDecisionMakingFormOpen={isSharedDecisionMakingFormOpen}
        setIsSharedDecisionMakingFormOpen={setIsSharedDecisionMakingFormOpen}
        isAdmissionDetailsFormOpen={isAdmissionDetailsFormOpen}
        setIsAdmissionDetailsFormOpen={setIsAdmissionDetailsFormOpen}
        isSummaryOfLabourFormOpen={isSummaryOfLabourFormOpen}
        setIsSummaryOfLabourFormOpen={setIsSummaryOfLabourFormOpen}
        summaryOfLabourPrefill={summaryOfLabourPrefill}
        baseTime={baseTime}
        firstStageTransition={firstStageTransition}
        mergedSupportiveCareEntries={mergedSupportiveCareEntries}
        mergedBabyEntries={mergedBabyEntries}
        mergedMedicationEntries={mergedMedicationEntries}
        mergedLabourProgressEntries={mergedLabourProgressEntries}
        mergedSharedDecisionMakingEntries={mergedSharedDecisionMakingEntries}
        womanFormExistingTimeEntries={womanFormExistingTimeEntries}
        setLocalSupportiveCareEntries={setLocalSupportiveCareEntries}
        setLocalBabyEntries={setLocalBabyEntries}
        setLocalWomanEntries={setLocalWomanEntries}
        setLocalMedicationEntries={setLocalMedicationEntries}
        setLocalSharedDecisionMakingEntries={setLocalSharedDecisionMakingEntries}
        setAdmissionDetails={setAdmissionDetails}
        admissionInitialValues={admissionData}
        isEditingAdmissionDetails={isEditingAdmissionDetails}
        setIsEditingAdmissionDetails={setIsEditingAdmissionDetails}
        sharedDecisionAutoPromptSummary={sharedDecisionAutoPromptSummary}
        setSharedDecisionAutoPromptSummary={setSharedDecisionAutoPromptSummary}
        sharedDecisionAutoPromptItems={sharedDecisionAutoPromptItems}
        setSharedDecisionAutoPromptItems={setSharedDecisionAutoPromptItems}
        activeSharedDecisionAlerts={activeSharedDecisionAlerts}
        sharedDecisionAutoPromptDebugWindow={sharedDecisionAutoPromptDebugWindow}
        onSharedDecisionFormInteraction={stopAlertBeep}
        onSharedDecisionAlertSessionAcknowledged={handleSharedDecisionAlertSessionAcknowledged}
        handleWomanFormSubmit={handleWomanFormSubmit}
        handleLabourProgressFormSubmit={handleLabourProgressFormSubmit}
        mutateLabourTimeSetData={mutateLabourTimeSetData}
        mutateSupportiveCareData={mutateSupportiveCareData}
        mutateBabyData={mutateBabyData}
        mutateMedicationData={mutateMedicationData}
        mutateSharedDecisionMakingData={mutateSharedDecisionMakingData}
        mutateAdmissionDetails={mutateAdmissionDetails}
        mutateSummaryOfLabour={mutateSummaryOfLabour}
        emergencyReason={emergencyReason}
        emergencySection={emergencySection}
        clearEmergencyContext={() => {
          setEmergencyReason(null);
          setEmergencySection(null);
        }}
        activeBabyTwinIndex={activeBabyTwinIndex}
        activeBabyShowLowerFields={
          activeBabyTwinIndex === 1 || (isMultipleGestation && hasTwinOneBirthRecorded && activeBabyTwinIndex === 2)
        }
        activeBabyLockUpperFields={isMultipleGestation && deliveredTwinsSet.has(activeBabyTwinIndex)}
        isMultipleGestation={isMultipleGestation}
        hasTwinOneBirthRecorded={hasTwinOneBirthRecorded}
        correctionAuditDisplay={correctionAuditDisplay}
        sessionResetAfterMs={sessionResetAfterMs}
      />

      <EmergencyEntryModal
        isOpen={isEmergencyModalOpen}
        onClose={() => setIsEmergencyModalOpen(false)}
        onContinue={({ section, reason }) => {
          setIsEmergencyModalOpen(false);
          setEmergencySection(section);
          setEmergencyReason(reason);
          openEmergencySectionForm(section);
        }}
      />

      {sessionTerminationState ? (
        <LcgSessionCorrectionWizard
          isOpen={isCorrectionWizardOpen}
          onClose={() => setIsCorrectionWizardOpen(false)}
          sourcePatientUuid={patientUuid}
          sourcePatient={patient}
          termination={sessionTerminationState}
          admissionLocationUuid={admissionEncounter?.location?.uuid}
          onTransferComplete={handleCorrectionTransferComplete}
        />
      ) : null}
    </div>
  );
};

const LabourCareGuideWithProvider: React.FC<LabourCareGuideProps> = (props) => (
  <GlobalCdsAlertProvider>
    <GlobalCdsAlertDisplay />
    <LabourCareGuide {...props} />
  </GlobalCdsAlertProvider>
);

export default LabourCareGuideWithProvider;
