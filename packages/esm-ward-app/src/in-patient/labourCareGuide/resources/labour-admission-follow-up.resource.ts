import { openmrsFetch, restBaseUrl, toOmrsIsoString } from '@openmrs/esm-framework';
import useSWR from 'swr';
import { useCallback } from 'react';
import type { TFunction } from 'i18next';
import { ENCOUNTER_ROLE, LCG_FOLLOW_UP_CERVIX_POSITION_ANTERIOR, LCG_WRITE_ENCOUNTER_TYPE_UUID } from '../types';
import {
  LCG_CAPUT_CONCEPT_UUID_ALIAS,
  LCG_FOLLOW_UP_RISK_FACTOR_OPTIONS,
  LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS,
  LCG_LABOUR_ADMISSION_FOLLOW_UP_MARKER_CONCEPTS,
  LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS,
  LCG_MIN_CERVICAL_DILATATION_CM,
  LCG_RISK_FACTOR_ANSWER_CONCEPTS,
} from '../constants/labour-admission-follow-up.constants';
import { LCG_ADMISSION_RISK_FACTOR_CODE } from '../constants/admission-form.constants';
import { fetchLabourCareEncountersAsResults } from './lcg-encounter-fetch';
import { parseCervicalDilationValue } from '../labour-care-guide.utils';

export type LabourAdmissionFollowUpFormData = {
  cervicalDilatation: number | '';
  vaginalWall: string;
  cervixPosition: string;
  cervicalConsistency: string;
  lengthCm: number | '';
  fetalStation: number | '';
  fetalPosition: string;
  ruptured: string;
  rupturedDate: string;
  rupturedTime: string;
  liquor: string;
  meconiumGrade: string;
  caput: string;
  moulding: string;
  riskFactors: string[];
  riskFactorOtherText: string;
};

export type LabourAdmissionFollowUpEncounter = {
  uuid: string;
  encounterDatetime: string;
  obs: Array<{
    uuid: string;
    concept: { uuid: string; display: string };
    value: string | number | { uuid: string; display: string };
    obsDatetime: string;
    groupMembers?: LabourAdmissionFollowUpEncounter['obs'];
  }>;
  encounterType: { uuid: string; display: string };
  patient: { uuid: string };
};

export type SaveLabourAdmissionFollowUpResponse = {
  success: boolean;
  message: string;
  encounter?: LabourAdmissionFollowUpEncounter;
  error?: string;
};

async function getCurrentSession() {
  try {
    const response = await openmrsFetch(`${restBaseUrl}/session`);
    if (response.ok) {
      return await response.json();
    }
  } catch {
    // swallow
  }
  return null;
}

const readObsRawValue = (value: LabourAdmissionFollowUpEncounter['obs'][number]['value']): string => {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'object') {
    return String((value as { uuid?: string; display?: string }).uuid || (value as { display?: string }).display || '');
  }
  return String(value);
};

const flattenObs = (obsList: LabourAdmissionFollowUpEncounter['obs'] = []) => {
  const flat: LabourAdmissionFollowUpEncounter['obs'] = [];
  for (const obs of obsList) {
    flat.push(obs);
    if (Array.isArray(obs.groupMembers) && obs.groupMembers.length > 0) {
      flat.push(...flattenObs(obs.groupMembers));
    }
  }
  return flat;
};

const findObsValue = (obsList: LabourAdmissionFollowUpEncounter['obs'], conceptUuid: string): string => {
  const found = flattenObs(obsList).find((obs) => obs.concept?.uuid === conceptUuid);
  if (!found) {
    return '';
  }
  return String(readObsRawValue(found.value) ?? '');
};

const findAllObsValues = (obsList: LabourAdmissionFollowUpEncounter['obs'], conceptUuid: string): string[] =>
  flattenObs(obsList)
    .filter((obs) => obs.concept?.uuid === conceptUuid)
    .map((obs) => String(readObsRawValue(obs.value) ?? ''))
    .filter(Boolean);

const parseRiskFactorsFromObs = (obsList: LabourAdmissionFollowUpEncounter['obs']) => {
  const riskValues = findAllObsValues(obsList, LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.riskFactor);
  const riskFactors: string[] = [];
  for (const value of riskValues) {
    const matched = LCG_FOLLOW_UP_RISK_FACTOR_OPTIONS.find((option) => option.conceptUuid === value);
    if (!matched) {
      continue;
    }
    if (matched.id === LCG_ADMISSION_RISK_FACTOR_CODE.none) {
      return {
        riskFactors: [LCG_ADMISSION_RISK_FACTOR_CODE.none],
        riskFactorOtherText: '',
      };
    }
    riskFactors.push(matched.id);
  }
  return {
    riskFactors,
    riskFactorOtherText: findObsValue(obsList, LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.riskFactorOtherText),
  };
};

export const meetsLcgCervicalDilatationThreshold = (cervicalDilatation: number | string | '' | null | undefined) => {
  const numericValue = Number(cervicalDilatation);
  return Number.isFinite(numericValue) && numericValue >= LCG_MIN_CERVICAL_DILATATION_CM;
};

export async function saveLabourAdmissionFollowUp(
  patientUuid: string,
  formData: LabourAdmissionFollowUpFormData,
  t: TFunction,
): Promise<SaveLabourAdmissionFollowUpResponse> {
  try {
    const session = await getCurrentSession();
    const providerUuid = session?.currentProvider?.uuid;
    const locationUuid = session?.sessionLocation?.uuid;

    if (!providerUuid) {
      return { success: false, message: t('noProvider', 'Provider information is required'), error: 'NO_PROVIDER' };
    }
    if (!locationUuid) {
      return { success: false, message: t('noLocation', 'Location information is required'), error: 'NO_LOCATION' };
    }

    const obsDatetime = toOmrsIsoString(new Date());
    const observations: Array<{ concept: string; value: string | number; obsDatetime: string }> = [];
    const recordedAt = new Date();
    const timeSlot = `${String(recordedAt.getHours()).padStart(2, '0')}:${String(recordedAt.getMinutes()).padStart(
      2,
      '0',
    )}`;
    observations.push({
      concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.time,
      value: `Time: ${timeSlot}`,
      obsDatetime,
    });

    if (formData.cervicalDilatation !== '' && formData.cervicalDilatation !== null) {
      observations.push({
        concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.cervicalDilatation,
        value: Number(formData.cervicalDilatation),
        obsDatetime,
      });
    }
    if (formData.vaginalWall) {
      observations.push({
        concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.vaginalWall,
        value: formData.vaginalWall,
        obsDatetime,
      });
    }
    if (formData.cervixPosition) {
      observations.push({
        concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.cervixPosition,
        value: formData.cervixPosition,
        obsDatetime,
      });
    }
    if (formData.cervicalConsistency) {
      observations.push({
        concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.cervicalConsistency,
        value: formData.cervicalConsistency,
        obsDatetime,
      });
    }
    if (formData.lengthCm !== '' && formData.lengthCm !== null) {
      observations.push({
        concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.lengthCm,
        value: Number(formData.lengthCm),
        obsDatetime,
      });
    }
    if (formData.fetalStation !== '' && formData.fetalStation !== null) {
      observations.push({
        concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.fetalStation,
        value: Number(formData.fetalStation),
        obsDatetime,
      });
    }
    if (formData.fetalPosition) {
      observations.push({
        concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.fetalPosition,
        value: formData.fetalPosition,
        obsDatetime,
      });
    }
    if (formData.ruptured) {
      observations.push({
        concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.ruptured,
        value: formData.ruptured,
        obsDatetime,
      });
    }
    const rupturedYesUuid = LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.ruptured.find(
      (option) => option.labelKey === 'yes',
    )?.value;
    if (formData.ruptured && formData.ruptured === rupturedYesUuid) {
      if (formData.rupturedDate) {
        observations.push({
          concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.rupturedDate,
          value: formData.rupturedDate,
          obsDatetime,
        });
      }
      if (formData.rupturedTime) {
        observations.push({
          concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.rupturedTime,
          value: formData.rupturedTime,
          obsDatetime,
        });
      }
    }
    if (formData.liquor) {
      observations.push({
        concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.liquor,
        value: formData.liquor,
        obsDatetime,
      });
    }
    if (formData.meconiumGrade) {
      observations.push({
        concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.meconiumGrade,
        value: formData.meconiumGrade,
        obsDatetime,
      });
    }
    if (formData.caput) {
      observations.push({
        concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.caput,
        value: formData.caput,
        obsDatetime,
      });
    }
    if (formData.moulding) {
      observations.push({
        concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.moulding,
        value: formData.moulding,
        obsDatetime,
      });
    }

    if (formData.riskFactors && formData.riskFactors.length > 0) {
      if (formData.riskFactors.includes(LCG_ADMISSION_RISK_FACTOR_CODE.none)) {
        observations.push({
          concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.riskFactor,
          value: LCG_RISK_FACTOR_ANSWER_CONCEPTS.none,
          obsDatetime,
        });
      } else {
        for (const riskFactor of formData.riskFactors) {
          const matched = LCG_FOLLOW_UP_RISK_FACTOR_OPTIONS.find((option) => option.id === riskFactor);
          if (!matched || matched.id === LCG_ADMISSION_RISK_FACTOR_CODE.none) {
            continue;
          }
          observations.push({
            concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.riskFactor,
            value: matched.conceptUuid,
            obsDatetime,
          });
          if (riskFactor === LCG_ADMISSION_RISK_FACTOR_CODE.other && formData.riskFactorOtherText?.trim()) {
            observations.push({
              concept: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.riskFactorOtherText,
              value: formData.riskFactorOtherText.trim(),
              obsDatetime,
            });
          }
        }
      }
    }

    if (observations.length === 0) {
      return {
        success: false,
        message: t('noObservations', 'No observations to save'),
        error: 'NO_OBSERVATIONS',
      };
    }

    const now = new Date();
    now.setMinutes(now.getMinutes() - 1);

    const encounterPayload = {
      patient: patientUuid,
      encounterType: LCG_WRITE_ENCOUNTER_TYPE_UUID,
      location: locationUuid,
      encounterDatetime: toOmrsIsoString(now),
      obs: observations,
      encounterProviders: [
        {
          provider: providerUuid,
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
      let errorMessage = t(
        'saveLabourAdmissionFollowUpFailed',
        'Failed to save Labour Admission follow-up: {{status}} {{statusText}}',
        { status: response.status, statusText: response.statusText },
      );
      try {
        const errorData = JSON.parse(errorText);
        if (errorData.error?.message) {
          errorMessage = t(
            'saveLabourAdmissionFollowUpError',
            'Failed to save Labour Admission follow-up: {{message}}',
            {
              message: errorData.error.message,
            },
          );
        }
      } catch {
        // ignore JSON parse errors
      }
      return { success: false, message: errorMessage, error: 'SAVE_FAILED' };
    }

    const encounter = await response.json();
    return {
      success: true,
      message: t('labourAdmissionFollowUpSaved', 'Labour Admission follow-up saved successfully'),
      encounter,
    };
  } catch (error) {
    return {
      success: false,
      message: t('saveLabourAdmissionFollowUpException', 'Failed to save Labour Admission follow-up: {{message}}', {
        message: error instanceof Error ? error.message : 'Unknown error',
      }),
      error: 'EXCEPTION',
    };
  }
}

const parseFollowUpFormData = (encounter: LabourAdmissionFollowUpEncounter): LabourAdmissionFollowUpFormData => {
  const obs = encounter.obs ?? [];
  const cervicalRaw = findObsValue(obs, LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.cervicalDilatation);
  const lengthRaw = findObsValue(obs, LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.lengthCm);
  const stationRaw = findObsValue(obs, LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.fetalStation);

  const cervicalDilatation = parseCervicalDilationValue(String(cervicalRaw));
  const lengthCm = Number(lengthRaw);
  const fetalStation = Number(stationRaw);

  const normalizeCoded = (raw: string, options: ReadonlyArray<{ value: string }>, aliases: string[] = []) => {
    const value = String(raw ?? '');
    if (!value) {
      return '';
    }
    if (options.some((option) => option.value === value) || aliases.includes(value)) {
      if (aliases.includes(value)) {
        return options.find((option) => option.value === LCG_FOLLOW_UP_CERVIX_POSITION_ANTERIOR)?.value || value;
      }
      return value;
    }
    return value;
  };

  return {
    cervicalDilatation: cervicalDilatation ?? '',
    vaginalWall: normalizeCoded(
      findObsValue(obs, LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.vaginalWall),
      LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.vaginalWall,
    ),
    cervixPosition: normalizeCoded(
      findObsValue(obs, LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.cervixPosition),
      LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.cervixPosition,
      [...LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.cervixPositionAnteriorAliases],
    ),
    cervicalConsistency: normalizeCoded(
      findObsValue(obs, LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.cervicalConsistency),
      LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.cervicalConsistency,
    ),
    lengthCm: Number.isFinite(lengthCm) ? lengthCm : '',
    fetalStation: Number.isFinite(fetalStation) ? fetalStation : '',
    fetalPosition: normalizeCoded(
      findObsValue(obs, LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.fetalPosition),
      LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.fetalPosition,
    ),
    ruptured: normalizeCoded(
      findObsValue(obs, LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.ruptured),
      LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.ruptured,
    ),
    rupturedDate: findObsValue(obs, LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.rupturedDate),
    rupturedTime: findObsValue(obs, LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.rupturedTime),
    liquor: normalizeCoded(
      findObsValue(obs, LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.liquor),
      LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.liquor,
    ),
    meconiumGrade: normalizeCoded(
      findObsValue(obs, LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.meconiumGrade),
      LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.meconiumGrade,
    ),
    caput: normalizeCoded(
      findObsValue(obs, LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.caput) ||
        findObsValue(obs, LCG_CAPUT_CONCEPT_UUID_ALIAS),
      LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.caput,
    ),
    moulding: normalizeCoded(
      findObsValue(obs, LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.moulding),
      LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.moulding,
    ),
    ...parseRiskFactorsFromObs(obs),
  };
};

export function useLabourAdmissionFollowUp(patientUuid: string) {
  const encounterRepresentation =
    'custom:(uuid,encounterDatetime,encounterType:(uuid,display),' +
    'obs:(uuid,concept:(uuid,display),value,obsDatetime,groupMembers:(uuid,concept:(uuid,display),value,obsDatetime)),' +
    'patient:(uuid))';

  const { data, error, isLoading, mutate } = useSWR<{ results: LabourAdmissionFollowUpEncounter[] }>(
    patientUuid
      ? (['labour-care-encounters', 'labour-admission-follow-up', patientUuid, encounterRepresentation] as const)
      : null,
    ([, , uuid, representation]: readonly [string, string, string, string]) =>
      fetchLabourCareEncountersAsResults(uuid, representation),
    { revalidateOnFocus: true, revalidateIfStale: true },
  );

  const allEncounters: LabourAdmissionFollowUpEncounter[] = data?.results ?? [];
  const followUpMarkerConcepts = new Set<string>(LCG_LABOUR_ADMISSION_FOLLOW_UP_MARKER_CONCEPTS);

  const followUpEncounters = allEncounters
    .filter((encounter) => flattenObs(encounter.obs ?? []).some((obs) => followUpMarkerConcepts.has(obs.concept?.uuid)))
    .sort((left, right) => new Date(right.encounterDatetime).getTime() - new Date(left.encounterDatetime).getTime());

  const latestEncounter = followUpEncounters[0] ?? null;
  const followUpData = latestEncounter ? parseFollowUpFormData(latestEncounter) : null;

  const memoizedMutate = useCallback(mutate, [mutate]);

  return {
    followUpData,
    followUpEncounters,
    latestFollowUpEncounter: latestEncounter,
    isLoading,
    error,
    mutate: memoizedMutate,
  };
}

export type CervicalDilatationSource = {
  value: number;
  encounterDatetime: string;
  source: 'maternity' | 'labour-admission-follow-up';
};

export const collectCervicalDilatationSources = (
  maternityEncounter: any | null | undefined,
  followUpEncounters: LabourAdmissionFollowUpEncounter[],
): CervicalDilatationSource[] => {
  const sources: CervicalDilatationSource[] = [];

  if (maternityEncounter) {
    const maternityObs = Array.isArray(maternityEncounter.obs) ? maternityEncounter.obs : [];
    const cervixObs = maternityObs.find(
      (obs: any) => obs?.concept?.uuid === LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.cervicalDilatation,
    );
    const parsed = parseCervicalDilationValue(String(cervixObs ? readObsRawValue(cervixObs.value) : ''));
    if (parsed !== null) {
      sources.push({
        value: parsed,
        encounterDatetime: maternityEncounter.encounterDatetime ?? '',
        source: 'maternity',
      });
    }
  }

  for (const encounter of followUpEncounters) {
    const parsed = parseCervicalDilationValue(
      String(findObsValue(encounter.obs ?? [], LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.cervicalDilatation)),
    );
    if (parsed !== null) {
      sources.push({
        value: parsed,
        encounterDatetime: encounter.encounterDatetime ?? '',
        source: 'labour-admission-follow-up',
      });
    }
  }

  return sources.sort(
    (left, right) => new Date(right.encounterDatetime).getTime() - new Date(left.encounterDatetime).getTime(),
  );
};

export const getLatestCervicalDilatationForLcgGate = (
  maternityEncounter: any | null | undefined,
  followUpEncounters: LabourAdmissionFollowUpEncounter[],
) => {
  const sources = collectCervicalDilatationSources(maternityEncounter, followUpEncounters);
  return sources[0] ?? null;
};
