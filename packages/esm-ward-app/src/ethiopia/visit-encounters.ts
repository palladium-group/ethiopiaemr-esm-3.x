import { openmrsFetch, restBaseUrl, type FetchResponse, type Visit } from '@openmrs/esm-framework';
import useSWR from 'swr';

export function visitHasEncounterType(visit: Visit | null | undefined, encounterTypeUuid: string): boolean {
  if (!visit?.encounters?.length || !encounterTypeUuid) {
    return false;
  }

  return visit.encounters.some((encounter) => encounter.encounterType?.uuid === encounterTypeUuid);
}

const visitEncountersRep =
  'custom:(uuid,attributes:(uuid,attributeType:(uuid),value),' +
  'encounters:(uuid,encounterType:(uuid),encounterDatetime,obs:(uuid,concept:(uuid),value:(uuid))))';

export function useVisitWithEncounters(visitUuid: string | null | undefined) {
  const url = visitUuid ? `${restBaseUrl}/visit/${visitUuid}?v=${visitEncountersRep}` : null;
  const { data, error, isLoading, mutate } = useSWR<FetchResponse<Visit>>(url, openmrsFetch);

  return {
    visit: data?.data,
    error,
    isLoading,
    mutate,
  };
}
