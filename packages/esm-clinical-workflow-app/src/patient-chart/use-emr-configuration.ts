import { type FetchResponse, openmrsFetch, type OpenmrsResource, restBaseUrl } from '@openmrs/esm-framework';
import { useMemo } from 'react';
import useSWRImmutable from 'swr/immutable';

interface EmrApiConfigurationResponse {
  admissionEncounterType?: OpenmrsResource;
  bedAssignmentEncounterType: OpenmrsResource;
  clinicianEncounterRole: OpenmrsResource;
  exitFromInpatientEncounterType?: OpenmrsResource;
  transferWithinHospitalEncounterType?: OpenmrsResource;
}

const customRep =
  'custom:admissionEncounterType:(uuid),transferWithinHospitalEncounterType:(uuid),' +
  'bedAssignmentEncounterType:(uuid),clinicianEncounterRole:(uuid),exitFromInpatientEncounterType:(uuid,display)';

export function useEmrConfiguration() {
  const swrData = useSWRImmutable<FetchResponse<EmrApiConfigurationResponse>>(
    `${restBaseUrl}/emrapi/configuration?v=${customRep}`,
    openmrsFetch,
  );

  return useMemo(
    () => ({
      emrConfiguration: swrData.data?.data,
      isLoadingEmrConfiguration: swrData.isLoading,
      errorFetchingEmrConfiguration: swrData.error,
    }),
    [swrData.data?.data, swrData.error, swrData.isLoading],
  );
}
