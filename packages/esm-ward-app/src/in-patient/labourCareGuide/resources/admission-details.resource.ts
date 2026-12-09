import { openmrsFetch, restBaseUrl, toOmrsIsoString } from '@openmrs/esm-framework';
import useSWR from 'swr';
import { useCallback } from 'react';
import {
  CERVIX_CONCEPT,
  ENCOUNTER_ROLE,
  LCG_ADMISSION_ACTIVE_LABOUR_DIAGNOSIS_CONCEPT,
  LCG_ADMISSION_INDUCTION_CONCEPT,
  LCG_ADMISSION_INTACT_MEMBRANES_CONCEPT,
  LCG_ADMISSION_LABOUR_ONSET_CONCEPT,
  LCG_ADMISSION_PRE_LABOUR_CSECTION_CONCEPT,
  LCG_ADMISSION_RUPTURED_MEMBRANES_CONCEPT,
  LCG_ADMISSION_RUPTURED_MEMBRANES_UNKNOWN_CONCEPT,
  LCG_ADMISSION_SPONTANEOUS_LABOUR_CONCEPT,
  LCG_RISK_FACTOR_ADOLESCENT_PREGNANCY_CONCEPT,
  LCG_RISK_FACTOR_ADVANCED_AGE_CONCEPT,
  LCG_RISK_FACTOR_CHRONIC_HYPERTENSION_CONCEPT,
  LCG_RISK_FACTOR_COLONIZATION_CONCEPT,
  LCG_RISK_FACTOR_CONCEPT,
  LCG_RISK_FACTOR_MULTIPLE_GESTATION_CONCEPT,
  LCG_RISK_FACTOR_NONE_CONCEPT,
  LCG_RISK_FACTOR_OTHER_CONCEPT,
  LCG_RISK_FACTOR_OTHER_SPECIFY_CONCEPT,
  LCG_RISK_FACTOR_PRE_ECLAMPSIA_CONCEPT,
  LCG_RISK_FACTOR_PRETERM_LABOUR_CONCEPT,
  LCG_RUPTURE_DATE_CONCEPT,
  LCG_RUPTURE_TIME_CONCEPT,
  LCG_WRITE_ENCOUNTER_TYPE_UUID,
  PARTOGRAPHY_CONCEPTS,
  UUID_NO,
  UUID_YES,
} from '../types';
import type { TFunction } from 'i18next';
import type { AdmissionDetailsFormData } from '../forms/admission-details-form.component';
import { LCG_ADMISSION_RISK_FACTOR_CODE, LCG_LABOUR_ONSET_CODE } from '../constants/admission-form.constants';
import { fetchLabourCareEncountersAsResults } from './lcg-encounter-fetch';

export interface AdmissionDetailsEncounter {
  uuid: string;
  encounterDatetime: string;
  obs: {
    uuid: string;
    concept: { uuid: string; display: string };
    value: string | number | { uuid: string; display: string };
    obsDatetime: string;
  }[];
  encounterType: { uuid: string; display: string };
  patient: { uuid: string };
}

export interface SaveAdmissionDetailsResponse {
  success: boolean;
  message: string;
  encounter?: AdmissionDetailsEncounter;
  error?: string;
}

const CONCEPT_UUIDS = {
  LABOUR_ONSET: LCG_ADMISSION_LABOUR_ONSET_CONCEPT,
  SPONTANEOUS_LABOUR: LCG_ADMISSION_SPONTANEOUS_LABOUR_CONCEPT,
  INDUCTION: LCG_ADMISSION_INDUCTION_CONCEPT,
  PRE_LABOUR_CSECTION: LCG_ADMISSION_PRE_LABOUR_CSECTION_CONCEPT,
  ACTIVE_LABOUR_DIAGNOSIS: LCG_ADMISSION_ACTIVE_LABOUR_DIAGNOSIS_CONCEPT,
  CERVICAL_DILATATION: PARTOGRAPHY_CONCEPTS['cervical-dilation'] ?? CERVIX_CONCEPT,
  RUPTURED_MEMBRANES: LCG_ADMISSION_RUPTURED_MEMBRANES_CONCEPT,
  RUPTURED_MEMBRANES_YES: UUID_YES,
  RUPTURED_MEMBRANES_NO: UUID_NO,
  RUPTURED_MEMBRANES_UNKNOWN: LCG_ADMISSION_RUPTURED_MEMBRANES_UNKNOWN_CONCEPT,
  INTACT_MEMBRANES: LCG_ADMISSION_INTACT_MEMBRANES_CONCEPT,
  DATE_PICKER: LCG_RUPTURE_DATE_CONCEPT,
  TIME_PICKER: LCG_RUPTURE_TIME_CONCEPT,
  RISK_FACTOR: LCG_RISK_FACTOR_CONCEPT,
  CHRONIC_HYPERTENSION: LCG_RISK_FACTOR_CHRONIC_HYPERTENSION_CONCEPT,
  PRE_ECLAMPSIA: LCG_RISK_FACTOR_PRE_ECLAMPSIA_CONCEPT,
  WOMANS_ADVANCED_AGE: LCG_RISK_FACTOR_ADVANCED_AGE_CONCEPT,
  ADOLESCENT_PREGNANCY: LCG_RISK_FACTOR_ADOLESCENT_PREGNANCY_CONCEPT,
  PRETERM_LABOUR: LCG_RISK_FACTOR_PRETERM_LABOUR_CONCEPT,
  MULTIPLE_GESTATION: LCG_RISK_FACTOR_MULTIPLE_GESTATION_CONCEPT,
  COLONIZATION: LCG_RISK_FACTOR_COLONIZATION_CONCEPT,
  NONE: LCG_RISK_FACTOR_NONE_CONCEPT,
  OTHER: LCG_RISK_FACTOR_OTHER_CONCEPT,
  OTHER_SPECIFY: LCG_RISK_FACTOR_OTHER_SPECIFY_CONCEPT,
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

export type SaveAdmissionDetailsOptions = {
  riskFactorsOnly?: boolean;
};

export async function saveAdmissionDetails(
  patientUuid: string,
  formData: AdmissionDetailsFormData,
  t: TFunction,
  options?: SaveAdmissionDetailsOptions,
): Promise<SaveAdmissionDetailsResponse> {
  try {
    const session = await getCurrentSession();
    const providerUuid = session?.currentProvider?.uuid;
    const locationUuid = session?.sessionLocation?.uuid;
    const riskFactorsOnly = Boolean(options?.riskFactorsOnly);

    if (!providerUuid) {
      return { success: false, message: t('noProvider', 'Provider information is required'), error: 'NO_PROVIDER' };
    }
    if (!locationUuid) {
      return { success: false, message: t('noLocation', 'Location information is required'), error: 'NO_LOCATION' };
    }

    const obsDatetime = toOmrsIsoString(new Date());
    const observations: any[] = [];

    if (!riskFactorsOnly && formData.labourOnset) {
      let labourOnsetValue = '';
      if (formData.labourOnset === LCG_LABOUR_ONSET_CODE.spontaneous) {
        labourOnsetValue = CONCEPT_UUIDS.SPONTANEOUS_LABOUR;
      } else if (formData.labourOnset === LCG_LABOUR_ONSET_CODE.induction) {
        labourOnsetValue = CONCEPT_UUIDS.INDUCTION;
      } else if (formData.labourOnset === LCG_LABOUR_ONSET_CODE.preLabourCsection) {
        labourOnsetValue = CONCEPT_UUIDS.PRE_LABOUR_CSECTION;
      }

      if (labourOnsetValue) {
        observations.push({
          concept: CONCEPT_UUIDS.LABOUR_ONSET,
          value: labourOnsetValue,
          obsDatetime,
        });
      }
    }

    if (!riskFactorsOnly && formData.activeLabourDiagnosisDate) {
      observations.push({
        concept: CONCEPT_UUIDS.ACTIVE_LABOUR_DIAGNOSIS,
        value: formData.activeLabourDiagnosisDate,
        obsDatetime,
      });
    }

    if (
      !riskFactorsOnly &&
      formData.cervicalDilatation !== '' &&
      formData.cervicalDilatation !== null &&
      formData.cervicalDilatation !== undefined
    ) {
      observations.push({
        concept: CONCEPT_UUIDS.CERVICAL_DILATATION,
        value: Number(formData.cervicalDilatation),
        obsDatetime,
      });
    }

    if (!riskFactorsOnly && formData.rupturedMembranes) {
      let rupturedMembranesValue = '';
      if (formData.rupturedMembranes === 'yes') {
        rupturedMembranesValue = CONCEPT_UUIDS.RUPTURED_MEMBRANES_YES;
      } else if (formData.rupturedMembranes === 'no') {
        rupturedMembranesValue = CONCEPT_UUIDS.RUPTURED_MEMBRANES_NO;
      } else if (formData.rupturedMembranes === 'unknown') {
        rupturedMembranesValue = CONCEPT_UUIDS.RUPTURED_MEMBRANES_UNKNOWN;
      } else if (formData.rupturedMembranes === 'intact') {
        rupturedMembranesValue = CONCEPT_UUIDS.INTACT_MEMBRANES;
      }

      if (rupturedMembranesValue) {
        observations.push({
          concept: CONCEPT_UUIDS.RUPTURED_MEMBRANES,
          value: rupturedMembranesValue,
          obsDatetime,
        });
      }
    }

    if (formData.riskFactors && formData.riskFactors.length > 0) {
      if (formData.riskFactors.includes(LCG_ADMISSION_RISK_FACTOR_CODE.none)) {
        observations.push({
          concept: CONCEPT_UUIDS.RISK_FACTOR,
          value: CONCEPT_UUIDS.NONE,
          obsDatetime,
        });
      } else {
        for (const riskFactor of formData.riskFactors) {
          let riskFactorValue = '';
          switch (riskFactor) {
            case LCG_ADMISSION_RISK_FACTOR_CODE.chronicHypertension:
              riskFactorValue = CONCEPT_UUIDS.CHRONIC_HYPERTENSION;
              break;
            case LCG_ADMISSION_RISK_FACTOR_CODE.preEclampsia:
              riskFactorValue = CONCEPT_UUIDS.PRE_ECLAMPSIA;
              break;
            case LCG_ADMISSION_RISK_FACTOR_CODE.advancedAge:
              riskFactorValue = CONCEPT_UUIDS.WOMANS_ADVANCED_AGE;
              break;
            case LCG_ADMISSION_RISK_FACTOR_CODE.adolescentPregnancy:
              riskFactorValue = CONCEPT_UUIDS.ADOLESCENT_PREGNANCY;
              break;
            case LCG_ADMISSION_RISK_FACTOR_CODE.pretermLabour:
              riskFactorValue = CONCEPT_UUIDS.PRETERM_LABOUR;
              break;
            case LCG_ADMISSION_RISK_FACTOR_CODE.multipleGestation:
              riskFactorValue = CONCEPT_UUIDS.MULTIPLE_GESTATION;
              break;
            case LCG_ADMISSION_RISK_FACTOR_CODE.colonization:
              riskFactorValue = CONCEPT_UUIDS.COLONIZATION;
              break;
            case LCG_ADMISSION_RISK_FACTOR_CODE.other:
              riskFactorValue = CONCEPT_UUIDS.OTHER;
              break;
            default:
              continue;
          }

          if (riskFactorValue) {
            observations.push({
              concept: CONCEPT_UUIDS.RISK_FACTOR,
              value: riskFactorValue,
              obsDatetime,
            });

            if (riskFactor === LCG_ADMISSION_RISK_FACTOR_CODE.other && formData.riskFactorOtherText?.trim()) {
              observations.push({
                concept: CONCEPT_UUIDS.OTHER_SPECIFY,
                value: formData.riskFactorOtherText.trim(),
                obsDatetime,
              });
            }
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
    now.setMinutes(now.getMinutes() - 3);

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
      let errorMessage = t('saveAdmissionFailed', 'Failed to save admission details: {{status}} {{statusText}}', {
        status: response.status,
        statusText: response.statusText,
      });
      try {
        const errorData = JSON.parse(errorText);
        if (errorData.error?.message) {
          errorMessage = t('saveAdmissionError', 'Failed to save admission details: {{message}}', {
            message: errorData.error.message,
          });
        }
      } catch {
        // ignore JSON parse errors
      }
      return { success: false, message: errorMessage, error: 'SAVE_FAILED' };
    }

    const encounter = await response.json();
    return { success: true, message: t('admissionDetailsSaved', 'Admission details saved successfully'), encounter };
  } catch (error) {
    return {
      success: false,
      message: t('saveAdmissionException', 'Failed to save admission details: {{message}}', {
        message: error instanceof Error ? error.message : 'Unknown error',
      }),
      error: 'EXCEPTION',
    };
  }
}

export function useAdmissionDetails(patientUuid: string) {
  const encounterRepresentation =
    'custom:(uuid,encounterDatetime,encounterType:(uuid,display),' +
    'obs:(uuid,concept:(uuid,display),value,obsDatetime),' +
    'patient:(uuid))';
  const { data, error, isLoading, mutate } = useSWR<{ results: AdmissionDetailsEncounter[] }>(
    patientUuid
      ? (['labour-care-encounters', 'admission-details', patientUuid, encounterRepresentation] as const)
      : null,
    ([, , uuid, representation]: readonly [string, string, string, string]) =>
      fetchLabourCareEncountersAsResults(uuid, representation),
    { revalidateOnFocus: false, revalidateIfStale: false },
  );

  const allEncounters: AdmissionDetailsEncounter[] = data?.results ?? [];

  const admissionEncounters = allEncounters
    .filter((encounter) =>
      encounter.obs?.some(
        (obs) =>
          obs.concept?.uuid === CONCEPT_UUIDS.LABOUR_ONSET ||
          obs.concept?.uuid === CONCEPT_UUIDS.RUPTURED_MEMBRANES ||
          obs.concept?.uuid === CONCEPT_UUIDS.RISK_FACTOR ||
          obs.concept?.uuid === CONCEPT_UUIDS.CERVICAL_DILATATION,
      ),
    )
    .sort((left, right) => new Date(left.encounterDatetime).getTime() - new Date(right.encounterDatetime).getTime());

  const latestEncounter = admissionEncounters.length > 0 ? admissionEncounters[admissionEncounters.length - 1] : null;

  const readObsUuid = (value: AdmissionDetailsEncounter['obs'][number]['value']): string => {
    if (value === null || value === undefined) {
      return '';
    }
    if (typeof value === 'string') {
      return value;
    }
    return String((value as { uuid?: string }).uuid || '');
  };

  const parseRiskFactorsFromObs = (obs: AdmissionDetailsEncounter['obs']) => {
    const riskFactorObs = obs.filter((o) => o.concept?.uuid === CONCEPT_UUIDS.RISK_FACTOR);
    const riskFactors: string[] = [];
    let riskFactorOtherText = '';

    const otherSpecifyObs = obs.find((o) => o.concept?.uuid === CONCEPT_UUIDS.OTHER_SPECIFY);
    if (otherSpecifyObs && typeof otherSpecifyObs.value === 'string') {
      riskFactorOtherText = otherSpecifyObs.value;
    }

    for (const riskObs of riskFactorObs) {
      if (!riskObs.value) {
        continue;
      }
      const valueStr = readObsUuid(riskObs.value);

      if (valueStr === CONCEPT_UUIDS.NONE) {
        riskFactors.push(LCG_ADMISSION_RISK_FACTOR_CODE.none);
        break;
      }
      if (valueStr === CONCEPT_UUIDS.CHRONIC_HYPERTENSION) {
        riskFactors.push(LCG_ADMISSION_RISK_FACTOR_CODE.chronicHypertension);
      } else if (valueStr === CONCEPT_UUIDS.PRE_ECLAMPSIA) {
        riskFactors.push(LCG_ADMISSION_RISK_FACTOR_CODE.preEclampsia);
      } else if (valueStr === CONCEPT_UUIDS.WOMANS_ADVANCED_AGE) {
        riskFactors.push(LCG_ADMISSION_RISK_FACTOR_CODE.advancedAge);
      } else if (valueStr === CONCEPT_UUIDS.ADOLESCENT_PREGNANCY) {
        riskFactors.push(LCG_ADMISSION_RISK_FACTOR_CODE.adolescentPregnancy);
      } else if (valueStr === CONCEPT_UUIDS.PRETERM_LABOUR) {
        riskFactors.push(LCG_ADMISSION_RISK_FACTOR_CODE.pretermLabour);
      } else if (valueStr === CONCEPT_UUIDS.MULTIPLE_GESTATION) {
        riskFactors.push(LCG_ADMISSION_RISK_FACTOR_CODE.multipleGestation);
      } else if (valueStr === CONCEPT_UUIDS.COLONIZATION) {
        riskFactors.push(LCG_ADMISSION_RISK_FACTOR_CODE.colonization);
      } else if (valueStr === CONCEPT_UUIDS.OTHER) {
        riskFactors.push(LCG_ADMISSION_RISK_FACTOR_CODE.other);
      }
    }

    return { riskFactors, riskFactorOtherText };
  };

  let admissionData: AdmissionDetailsFormData | null = null;

  if (admissionEncounters.length > 0) {
    const merged: AdmissionDetailsFormData = {
      labourOnset: '',
      activeLabourDiagnosisDate: '',
      cervicalDilatation: '',
      rupturedMembranes: '',
      rupturedMembranesDate: '',
      rupturedMembranesTime: '',
      riskFactors: [],
      riskFactorOtherText: '',
    };

    for (const encounter of admissionEncounters) {
      const obs = encounter.obs ?? [];

      const labourOnsetObs = obs.find((o) => o.concept?.uuid === CONCEPT_UUIDS.LABOUR_ONSET);
      if (labourOnsetObs?.value) {
        const valueStr = readObsUuid(labourOnsetObs.value);
        if (valueStr === CONCEPT_UUIDS.SPONTANEOUS_LABOUR) {
          merged.labourOnset = LCG_LABOUR_ONSET_CODE.spontaneous;
        } else if (valueStr === CONCEPT_UUIDS.INDUCTION) {
          merged.labourOnset = LCG_LABOUR_ONSET_CODE.induction;
        } else if (valueStr === CONCEPT_UUIDS.PRE_LABOUR_CSECTION) {
          merged.labourOnset = LCG_LABOUR_ONSET_CODE.preLabourCsection;
        }
      }

      const activeLabourDiagnosisObs = obs.find((o) => o.concept?.uuid === CONCEPT_UUIDS.ACTIVE_LABOUR_DIAGNOSIS);
      if (activeLabourDiagnosisObs && typeof activeLabourDiagnosisObs.value === 'string') {
        merged.activeLabourDiagnosisDate = activeLabourDiagnosisObs.value;
      }

      const cervicalDilatationObs = obs.find((o) => o.concept?.uuid === CONCEPT_UUIDS.CERVICAL_DILATATION);
      if (cervicalDilatationObs?.value !== undefined && cervicalDilatationObs?.value !== null) {
        const rawValue =
          typeof cervicalDilatationObs.value === 'object'
            ? (cervicalDilatationObs.value as { display?: string }).display
            : cervicalDilatationObs.value;
        const numericValue = Number(rawValue);
        if (Number.isFinite(numericValue)) {
          merged.cervicalDilatation = numericValue;
        }
      }

      const rupturedMembranesObs = obs.find((o) => o.concept?.uuid === CONCEPT_UUIDS.RUPTURED_MEMBRANES);
      if (rupturedMembranesObs?.value) {
        const valueStr = readObsUuid(rupturedMembranesObs.value);
        if (valueStr === CONCEPT_UUIDS.RUPTURED_MEMBRANES_YES) {
          merged.rupturedMembranes = 'yes';
        } else if (valueStr === CONCEPT_UUIDS.RUPTURED_MEMBRANES_NO) {
          merged.rupturedMembranes = 'no';
        } else if (valueStr === CONCEPT_UUIDS.RUPTURED_MEMBRANES_UNKNOWN) {
          merged.rupturedMembranes = 'unknown';
        } else if (valueStr === CONCEPT_UUIDS.INTACT_MEMBRANES) {
          merged.rupturedMembranes = 'intact';
        }
      }

      const ruptureDateObs = obs.find((o) => o.concept?.uuid === CONCEPT_UUIDS.DATE_PICKER);
      if (ruptureDateObs && typeof ruptureDateObs.value === 'string') {
        merged.rupturedMembranesDate = ruptureDateObs.value;
      }
      const ruptureTimeObs = obs.find((o) => o.concept?.uuid === CONCEPT_UUIDS.TIME_PICKER);
      if (ruptureTimeObs && typeof ruptureTimeObs.value === 'string') {
        merged.rupturedMembranesTime = ruptureTimeObs.value;
      }

      if (obs.some((o) => o.concept?.uuid === CONCEPT_UUIDS.RISK_FACTOR)) {
        const parsedRisk = parseRiskFactorsFromObs(obs);
        merged.riskFactors = parsedRisk.riskFactors;
        merged.riskFactorOtherText = parsedRisk.riskFactorOtherText;
      }
    }

    admissionData = merged;
  }

  const memoizedMutate = useCallback(mutate, [mutate]);

  return {
    admissionData,
    admissionEncounterUuid: latestEncounter?.uuid ?? null,
    admissionEncounterDatetime: latestEncounter?.encounterDatetime ?? null,
    isLoading,
    error,
    mutate: memoizedMutate,
  };
}
