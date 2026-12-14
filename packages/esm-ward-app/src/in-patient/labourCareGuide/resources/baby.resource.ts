import { openmrsFetch, restBaseUrl, toOmrsIsoString } from '@openmrs/esm-framework';
import useSWR from 'swr';
import { useCallback } from 'react';
import type { TFunction } from 'i18next';
import {
  ENCOUNTER_ROLE,
  BABY_CODED_VALUES,
  BABY_FORM_CONCEPTS,
  LCG_BABY_TWIN_INDEX_CONCEPT_UUID,
  LCG_EMERGENCY_OVERRIDE_CONCEPT_UUID,
  LCG_EMERGENCY_REASON_CONCEPT_UUID,
  LCG_WRITE_ENCOUNTER_TYPE_UUID,
} from '../types';
import type { BabyEntry } from '../graphs/baby.component';
import { fetchLabourCareEncountersAsResults } from './lcg-encounter-fetch';
import {
  LCG_CAPUT_CONCEPT_UUID_ALIAS,
  LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS,
} from '../constants/labour-admission-follow-up.constants';
import { getEncounterRecordedTime } from '../labour-care-guide.utils';

export interface SaveBabyResponse {
  success: boolean;
  message: string;
  encounter?: any;
  error?: string;
}

export interface BabyFormPayload {
  time: string;
  baselineFhr: string;
  fhrDeceleration: string;
  amnioticFluid: string;
  fetalPosition: string;
  caput: string;
  moulding: string;
}

const CODED_YES = '1065AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

type BabySaveOptions = {
  emergencyReason?: string;
  twinIndex?: number;
};

const FOLLOW_UP_DEGREE_NONE = '07cfd39f-5fd9-49d3-8f28-73d968794d44';

const FOLLOW_UP_FETAL_POSITION_TO_APT: Record<string, string> = {
  '160091AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA': 'A', // Cephalic
  'af262ecd-7011-43c4-8579-094fdec465c7': 'A', // ROA
  '2061bb37-5995-4dcc-926e-d799d2c3c1ec': 'A', // LOA
  '148b9d82-afd1-4eab-bb47-19bf14bd2ed0': 'A', // OA
  '9bcbf045-1f9a-405d-88f8-664932fedf98': 'P', // LOP
  '953469a5-c5bd-4ba1-aef1-3e8b6302da05': 'P', // ROP
  '166357AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA': 'P', // OP
  'a668713f-bebf-4dad-8995-ad98fc0f6ee1': 'T', // LOT
  '161ff778-6842-48d9-ae0b-dfe1ba50e128': 'T', // ROT
};

const BABY_DISPLAY_VALUES: Record<string, string> = {
  [BABY_CODED_VALUES.FHR_DECELERATION.LATE]: 'L',
  [BABY_CODED_VALUES.FHR_DECELERATION.EARLY]: 'E',
  [BABY_CODED_VALUES.FHR_DECELERATION.VARIABLE]: 'V',
  [BABY_CODED_VALUES.FHR_DECELERATION.NO]: 'N',
  [BABY_CODED_VALUES.AMNIOTIC_FLUID.INTACT]: 'I',
  [BABY_CODED_VALUES.AMNIOTIC_FLUID.CLEAR]: 'C',
  [BABY_CODED_VALUES.AMNIOTIC_FLUID.BLOOD]: 'B',
  [BABY_CODED_VALUES.AMNIOTIC_FLUID.MECONIUM_PLACEHOLDER]: 'M',
  [BABY_CODED_VALUES.FETAL_POSITION.ANTERIOR]: 'A',
  [BABY_CODED_VALUES.FETAL_POSITION.POSTERIOR]: 'P',
  [BABY_CODED_VALUES.FETAL_POSITION.TRANSVERSE]: 'T',
  [BABY_CODED_VALUES.DEGREE.NONE]: '0',
  [FOLLOW_UP_DEGREE_NONE]: '0',
  [BABY_CODED_VALUES.DEGREE.ONE_PLUS]: '+',
  [BABY_CODED_VALUES.DEGREE.TWO_PLUS]: '++',
  [BABY_CODED_VALUES.DEGREE.THREE_PLUS]: '+++',
  ...FOLLOW_UP_FETAL_POSITION_TO_APT,
  // DVE liquor "Colour" has no baby letter; leave blank via explicit empty map if needed later.
};

function parseTimeMetadata(raw: unknown): { time: string; twinIndex: number; amnioticFluidGrade?: string } {
  if (typeof raw !== 'string') {
    return { time: '', twinIndex: 1 };
  }

  const timeMatch = raw.match(/Time:\s*([0-9]{2}:[0-9]{2})/i);
  const twinMatch = raw.match(/\|\s*Twin:\s*(\d+)/i);
  const amnioticMatch = raw.match(/\|\s*AF:\s*(M\+{0,3})/i);

  if (timeMatch) {
    const twinIndex = Number.parseInt(twinMatch?.[1] ?? '1', 10);
    const amnioticFluidGrade = amnioticMatch?.[1]?.toUpperCase();
    return {
      time: timeMatch[1],
      twinIndex: Number.isFinite(twinIndex) && twinIndex > 0 ? twinIndex : 1,
      amnioticFluidGrade,
    };
  }

  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(raw)) {
    return { time: raw, twinIndex: 1 };
  }

  return { time: '', twinIndex: 1 };
}

function buildBabyTimeObsValue(time: string, twinIndex?: number, amnioticFluid?: string): string {
  const normalizedTime = time.startsWith('Time:') ? time.replace(/^Time:\s*/i, '').trim() : time.trim();
  const parts = [`Time: ${normalizedTime}`];
  if (twinIndex && twinIndex > 1) {
    parts.push(`Twin: ${twinIndex}`);
  }
  const amnioticGrade = String(amnioticFluid ?? '')
    .trim()
    .toUpperCase();
  if (/^M\+{1,3}$/.test(amnioticGrade)) {
    parts.push(`AF: ${amnioticGrade}`);
  }
  return parts.join(' | ');
}

function parseTwinIndexValue(raw: unknown): number {
  if (raw === null || raw === undefined) {
    return 1;
  }

  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 1;
  }

  if (typeof raw === 'string') {
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  }

  if (typeof raw === 'object' && raw && 'uuid' in (raw as Record<string, unknown>)) {
    const maybeUuid = String((raw as { uuid?: string }).uuid ?? '').trim();
    const parsed = Number.parseInt(maybeUuid, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  }

  return 1;
}

function codedDisplay(raw: unknown): string {
  if (raw === null || raw === undefined) {
    return '';
  }

  const code =
    typeof raw === 'object' && raw && 'uuid' in (raw as Record<string, unknown>)
      ? String((raw as { uuid?: string }).uuid ?? '')
      : String(raw);

  if (BABY_DISPLAY_VALUES[code]) {
    return BABY_DISPLAY_VALUES[code];
  }

  // Already-normalized baby graph letters / degree marks.
  if (['L', 'E', 'V', 'N', 'I', 'C', 'B', 'M', 'A', 'P', 'T', '0', '+', '++', '+++'].includes(code)) {
    return code;
  }

  return code;
}

function findObsByConceptUuids(observations: any[], conceptUuids: ReadonlyArray<string>) {
  const conceptSet = new Set(conceptUuids);
  return observations.find((obs) => conceptSet.has(obs.concept?.uuid));
}

function mapMeconiumGradeToAmniotic(raw: unknown): string {
  const code =
    typeof raw === 'object' && raw && 'uuid' in (raw as Record<string, unknown>)
      ? String((raw as { uuid?: string }).uuid ?? '')
      : String(raw ?? '');
  const grade = LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.meconiumGrade.find((option) => option.value === code);
  if (!grade) {
    return '';
  }
  if (grade.labelKey === 'grade1') {
    return 'M+';
  }
  if (grade.labelKey === 'grade2') {
    return 'M++';
  }
  if (grade.labelKey === 'grade3') {
    return 'M+++';
  }
  return 'M';
}

export function useBabyData(patientUuid: string, enabled = true) {
  const encounterRepresentation =
    'custom:(uuid,encounterDatetime,encounterType:(uuid),obs:(uuid,concept:(uuid),value,obsDatetime))';
  const { data, error, isLoading, mutate } = useSWR(
    patientUuid && enabled ? (['labour-care-encounters', 'baby', patientUuid, encounterRepresentation] as const) : null,
    ([, , uuid, representation]: readonly [string, string, string, string]) =>
      fetchLabourCareEncountersAsResults(uuid, representation),
    { revalidateOnFocus: false, revalidateIfStale: false },
  );

  const babyEntries: BabyEntry[] = Array.isArray(data?.results)
    ? (data.results
        .map((encounter) => {
          const observations = Array.isArray(encounter.obs) ? encounter.obs : [];
          const baselineFhrObs = observations.find((obs) => obs.concept?.uuid === BABY_FORM_CONCEPTS.baselineFhr);
          const fhrDecelerationObs = observations.find(
            (obs) => obs.concept?.uuid === BABY_FORM_CONCEPTS.fhrDeceleration,
          );
          const amnioticFluidObs = observations.find((obs) => obs.concept?.uuid === BABY_FORM_CONCEPTS.amnioticFluid);
          const fetalPositionObs = observations.find((obs) => obs.concept?.uuid === BABY_FORM_CONCEPTS.fetalPosition);
          const caputObs = findObsByConceptUuids(observations, [
            BABY_FORM_CONCEPTS.caput,
            LCG_CAPUT_CONCEPT_UUID_ALIAS,
          ]);
          const mouldingObs = observations.find((obs) => obs.concept?.uuid === BABY_FORM_CONCEPTS.moulding);
          const meconiumGradeObs = observations.find(
            (obs) => obs.concept?.uuid === '32482ada-321b-49ba-aeaa-fbbbf38d1a35',
          );
          const timeObs = observations.find((obs) => obs.concept?.uuid === BABY_FORM_CONCEPTS.time);
          const twinIndexObs = observations.find((obs) => obs.concept?.uuid === LCG_BABY_TWIN_INDEX_CONCEPT_UUID);
          const parsedTimeMetadata = parseTimeMetadata(timeObs?.value);
          const observedTwinIndex = twinIndexObs ? parseTwinIndexValue(twinIndexObs.value) : undefined;
          const codedAmnioticFluid = codedDisplay(amnioticFluidObs?.value);
          const meconiumAmniotic = mapMeconiumGradeToAmniotic(meconiumGradeObs?.value);
          const amnioticFluid = parsedTimeMetadata.amnioticFluidGrade || meconiumAmniotic || codedAmnioticFluid;

          if (
            !baselineFhrObs &&
            !fhrDecelerationObs &&
            !amnioticFluidObs &&
            !fetalPositionObs &&
            !caputObs &&
            !mouldingObs
          ) {
            return null;
          }

          return {
            id: `baby-${encounter.uuid}`,
            encounterDatetime: encounter.encounterDatetime,
            time: parsedTimeMetadata.time || getEncounterRecordedTime(encounter),
            twinIndex: observedTwinIndex ?? parsedTimeMetadata.twinIndex,
            baselineFhr:
              baselineFhrObs?.value !== undefined && baselineFhrObs?.value !== null ? String(baselineFhrObs.value) : '',
            fhrDeceleration: codedDisplay(fhrDecelerationObs?.value),
            amnioticFluid,
            fetalPosition: codedDisplay(fetalPositionObs?.value),
            caput: codedDisplay(caputObs?.value),
            moulding: codedDisplay(mouldingObs?.value),
            isEmergency: ['true', CODED_YES.toLowerCase()].includes(
              String(
                observations.find((obs) => obs.concept?.uuid === LCG_EMERGENCY_OVERRIDE_CONCEPT_UUID)?.value || '',
              ).toLowerCase(),
            ),
            emergencyReason: String(
              observations.find((obs) => obs.concept?.uuid === LCG_EMERGENCY_REASON_CONCEPT_UUID)?.value || '',
            ),
          } satisfies BabyEntry;
        })
        .filter(Boolean)
        .sort(
          (a, b) => new Date(a!.encounterDatetime).getTime() - new Date(b!.encounterDatetime).getTime(),
        ) as BabyEntry[])
    : [];

  const memoizedMutate = useCallback(mutate, [mutate]);

  return {
    babyEntries,
    error,
    isLoading,
    mutate: memoizedMutate,
  };
}

export async function saveBabyData(
  patientUuid: string,
  formData: BabyFormPayload,
  t: TFunction,
  locationUuid?: string,
  providerUuid?: string,
  options?: BabySaveOptions,
): Promise<SaveBabyResponse> {
  try {
    if (!formData.time?.trim()) {
      return {
        success: false,
        message: t('Time is required'),
        error: 'INVALID_FIELDS',
      };
    }

    const hasAnyObservation = Boolean(
      formData.baselineFhr?.trim() ||
        formData.fhrDeceleration ||
        formData.amnioticFluid ||
        formData.fetalPosition ||
        formData.caput ||
        formData.moulding,
    );

    if (!hasAnyObservation) {
      return {
        success: false,
        message: t('At least one baby observation is required'),
        error: 'INVALID_FIELDS',
      };
    }

    const session = await getCurrentSession();
    const finalProviderUuid = providerUuid || session?.currentProvider?.uuid;
    const finalLocationUuid = locationUuid || session?.sessionLocation?.uuid;

    if (!finalProviderUuid) {
      return { success: false, message: t('Provider information is required'), error: 'NO_PROVIDER' };
    }
    if (!finalLocationUuid) {
      return { success: false, message: t('Location information is required'), error: 'NO_LOCATION' };
    }

    const encounterPayload = {
      patient: patientUuid,
      encounterType: LCG_WRITE_ENCOUNTER_TYPE_UUID,
      location: finalLocationUuid,
      encounterDatetime: toOmrsIsoString(new Date(Date.now() - 3 * 60 * 1000)),
      obs: buildBabyObservations(formData, options),
      encounterProviders: [
        {
          provider: finalProviderUuid,
          encounterRole: ENCOUNTER_ROLE,
        },
      ],
    };

    const response = await openmrsFetch(`${restBaseUrl}/encounter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(encounterPayload),
    });

    if (!response.ok) {
      const errorText = await response.text();
      let errorMessage = t(`Failed to save baby data: ${response.status} ${response.statusText}`);
      try {
        const errorData = JSON.parse(errorText);
        if (errorData.error?.message) {
          errorMessage = t(`Failed to save baby data: ${errorData.error.message}`);
        }
      } catch {
        // Keep default error message.
      }
      return { success: false, message: errorMessage, error: 'SAVE_FAILED' };
    }

    return {
      success: true,
      message: t('Baby data saved successfully'),
      encounter: await response.json(),
    };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : t('failedToSaveBabyData', 'Failed to save baby data'),
      error: 'EXCEPTION',
    };
  }
}

function buildBabyObservations(formData: BabyFormPayload, options?: BabySaveOptions) {
  const obsDatetime = toOmrsIsoString(new Date());
  const twinIndex = Number.isFinite(options?.twinIndex) && (options?.twinIndex as number) > 0 ? options!.twinIndex! : 1;

  const fhrDecelerationMap = {
    L: BABY_CODED_VALUES.FHR_DECELERATION.LATE,
    E: BABY_CODED_VALUES.FHR_DECELERATION.EARLY,
    V: BABY_CODED_VALUES.FHR_DECELERATION.VARIABLE,
    N: BABY_CODED_VALUES.FHR_DECELERATION.NO,
    [BABY_CODED_VALUES.FHR_DECELERATION.NO]: BABY_CODED_VALUES.FHR_DECELERATION.NO,
  } as const;

  const amnioticFluidMap = {
    I: BABY_CODED_VALUES.AMNIOTIC_FLUID.INTACT,
    C: BABY_CODED_VALUES.AMNIOTIC_FLUID.CLEAR,
    B: BABY_CODED_VALUES.AMNIOTIC_FLUID.BLOOD,
    M: BABY_CODED_VALUES.AMNIOTIC_FLUID.MECONIUM_PLACEHOLDER,
    'M+': BABY_CODED_VALUES.AMNIOTIC_FLUID.MECONIUM_PLACEHOLDER,
    'M++': BABY_CODED_VALUES.AMNIOTIC_FLUID.MECONIUM_PLACEHOLDER,
    'M+++': BABY_CODED_VALUES.AMNIOTIC_FLUID.MECONIUM_PLACEHOLDER,
  } as const;

  const fetalPositionMap = {
    A: BABY_CODED_VALUES.FETAL_POSITION.ANTERIOR,
    P: BABY_CODED_VALUES.FETAL_POSITION.POSTERIOR,
    T: BABY_CODED_VALUES.FETAL_POSITION.TRANSVERSE,
  } as const;

  const degreeMap = {
    '0': BABY_CODED_VALUES.DEGREE.NONE,
    '+': BABY_CODED_VALUES.DEGREE.ONE_PLUS,
    '++': BABY_CODED_VALUES.DEGREE.TWO_PLUS,
    '+++': BABY_CODED_VALUES.DEGREE.THREE_PLUS,
  } as const;

  const observations = [
    {
      concept: BABY_FORM_CONCEPTS.time,
      value: buildBabyTimeObsValue(formData.time, twinIndex, formData.amnioticFluid),
      obsDatetime,
    },
    formData.baselineFhr?.trim()
      ? {
          concept: BABY_FORM_CONCEPTS.baselineFhr,
          value: parseFloat(formData.baselineFhr),
          obsDatetime,
        }
      : null,
    formData.fhrDeceleration
      ? {
          concept: BABY_FORM_CONCEPTS.fhrDeceleration,
          value:
            fhrDecelerationMap[formData.fhrDeceleration as keyof typeof fhrDecelerationMap] ?? formData.fhrDeceleration,
          obsDatetime,
        }
      : null,
    formData.amnioticFluid
      ? {
          concept: BABY_FORM_CONCEPTS.amnioticFluid,
          value: amnioticFluidMap[formData.amnioticFluid as keyof typeof amnioticFluidMap] ?? formData.amnioticFluid,
          obsDatetime,
        }
      : null,
    formData.fetalPosition
      ? {
          concept: BABY_FORM_CONCEPTS.fetalPosition,
          value: fetalPositionMap[formData.fetalPosition as keyof typeof fetalPositionMap] ?? formData.fetalPosition,
          obsDatetime,
        }
      : null,
    formData.caput
      ? {
          concept: BABY_FORM_CONCEPTS.caput,
          value: degreeMap[formData.caput as keyof typeof degreeMap] ?? formData.caput,
          obsDatetime,
        }
      : null,
    formData.moulding
      ? {
          concept: BABY_FORM_CONCEPTS.moulding,
          value: degreeMap[formData.moulding as keyof typeof degreeMap] ?? formData.moulding,
          obsDatetime,
        }
      : null,
  ].filter(Boolean);

  if (LCG_BABY_TWIN_INDEX_CONCEPT_UUID) {
    observations.push({
      concept: LCG_BABY_TWIN_INDEX_CONCEPT_UUID,
      value: twinIndex,
      obsDatetime,
    } as any);
  }

  if (options?.emergencyReason && options.emergencyReason.trim()) {
    observations.push(
      {
        concept: LCG_EMERGENCY_OVERRIDE_CONCEPT_UUID,
        value: CODED_YES,
        obsDatetime,
      } as any,
      {
        concept: LCG_EMERGENCY_REASON_CONCEPT_UUID,
        value: options.emergencyReason.trim(),
        obsDatetime,
      } as any,
    );
  }

  return observations;
}

async function getCurrentSession() {
  try {
    const response = await openmrsFetch(`${restBaseUrl}/session`);
    if (response.ok) {
      return await response.json();
    }
  } catch {
    // Swallow error.
  }
  return null;
}
