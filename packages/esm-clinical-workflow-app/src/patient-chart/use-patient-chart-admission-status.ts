import { openmrsFetch, restBaseUrl, useConfig, useVisit, type FetchResponse } from '@openmrs/esm-framework';
import { useCallback, useMemo } from 'react';
import useSWR from 'swr';
import type { ClinicalWorkflowConfig } from '../config-schema';
import { isPatientCurrentlyAdmitted, isPatientDischarged } from './patient-chart-admission-status';
import { useEmrConfiguration } from './use-emr-configuration';

interface InpatientRequestSearchResponse {
  results?: Array<unknown>;
}

function pendingAdmissionRequestUrl(patientUuid: string): string | null {
  if (!patientUuid) {
    return null;
  }
  const searchParams = new URLSearchParams();
  searchParams.set('dispositionType', 'ADMIT');
  searchParams.set('patients', patientUuid);
  searchParams.set('v', 'custom:(visit:(uuid))');
  return `${restBaseUrl}/emrapi/inpatient/request?${searchParams.toString()}`;
}

function usePendingAdmissionRequests(patientUuid: string) {
  const { data, isLoading, mutate } = useSWR<FetchResponse<InpatientRequestSearchResponse>>(
    pendingAdmissionRequestUrl(patientUuid),
    openmrsFetch,
  );

  return {
    hasPendingAdmissionRequest: (data?.data?.results?.length ?? 0) > 0,
    isLoading: Boolean(patientUuid) && isLoading,
    mutate,
  };
}

/**
 * Admission and discharge state for the active visit, using the same encounter types as the ward.
 * A pending ADMIT disposition also blocks another admission request.
 */
export function usePatientChartAdmissionStatus(patientUuid: string) {
  const { ipdDischargeEncounterTypeUuid, transferEncounterTypeUuid } = useConfig<ClinicalWorkflowConfig>();
  const {
    activeVisit,
    isLoading: isLoadingVisit,
    isValidating: isValidatingVisit,
    mutate: mutateVisit,
  } = useVisit(patientUuid || null);
  const { emrConfiguration, isLoadingEmrConfiguration } = useEmrConfiguration();
  const {
    hasPendingAdmissionRequest,
    isLoading: isLoadingAdmissionRequest,
    mutate: mutateRequests,
  } = usePendingAdmissionRequests(patientUuid);

  const encounterTypes = useMemo(
    () => ({
      admissionEncounterTypeUuid: emrConfiguration?.admissionEncounterType?.uuid,
      transferWithinHospitalEncounterTypeUuid:
        emrConfiguration?.transferWithinHospitalEncounterType?.uuid || transferEncounterTypeUuid,
      exitFromInpatientEncounterTypeUuid: emrConfiguration?.exitFromInpatientEncounterType?.uuid,
      ipdDischargeEncounterTypeUuid,
    }),
    [emrConfiguration, ipdDischargeEncounterTypeUuid, transferEncounterTypeUuid],
  );

  const encounters = activeVisit?.encounters;
  const isPatientAdmitted = useMemo(
    () => isPatientCurrentlyAdmitted(encounters, encounterTypes),
    [encounters, encounterTypes],
  );
  const isDischarged = useMemo(() => isPatientDischarged(encounters, encounterTypes), [encounters, encounterTypes]);

  const refresh = useCallback(() => {
    return Promise.all([mutateVisit(), mutateRequests()]);
  }, [mutateRequests, mutateVisit]);

  return {
    activeVisit,
    isLoadingVisit,
    isValidatingVisit,
    isLoadingEmrConfiguration,
    isLoadingAdmissionRequest,
    isPatientAdmitted,
    hasPendingAdmissionRequest,
    isDischarged,
    refresh,
  };
}
