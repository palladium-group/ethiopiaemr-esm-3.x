import {
  type Encounter,
  type FetchResponse,
  fhirBaseUrl,
  openmrsFetch,
  restBaseUrl,
  useAppContext,
  useConfig,
  useEmrConfiguration,
  useFhirPagination,
} from '@openmrs/esm-framework';
import { useMemo, useState } from 'react';
import { type WardConfigObject } from '../config-schema';
import useWardLocation from './useWardLocation';
import useSWR from 'swr';

export interface Entry {
  resourceType: string;
  id: string;
  meta: Meta;
  status: string;
  class: {
    system: string;
    code: string;
  };
  type: Array<{
    coding: Array<Coding>;
  }>;
  subject: Subject;
  participant: Array<{
    individual: Individual;
  }>;
  period: {
    start: string;
  };
  location: Array<Location>;
  partOf: {
    reference: string;
    type: string;
  };
}

export interface Meta {
  versionId: string;
  lastUpdated: string;
  tag: Tag[];
}

export interface Tag {
  system: string;
  code: string;
  display: string;
}

export interface Coding {
  system: string;
  code: string;
  display: string;
}

export interface Subject {
  reference: string;
  type: string;
  display: string;
}

export interface Individual {
  reference: string;
  type: string;
  identifier: {
    value: string;
  };
  display: string;
}

export interface Location {
  location: { reference: string; type: string; display: string };
}

function parseDisplayText(displayText: string): { name: string; openmrsId: string } | null {
  const regex = /(.*) \(OpenMRS ID: (.*)\)/;
  const match = displayText.match(regex);

  if (match && match.length === 3) {
    const name = match[1].trim();
    const openmrsId = match[2].trim();
    return { name, openmrsId };
  } else {
    return null; // Or throw an error, depending on desired error handling
  }
}

export const useIpdDischargeEncounter = () => {
  const { emrConfiguration, isLoadingEmrConfiguration, errorFetchingEmrConfiguration } = useEmrConfiguration();
  const allWards = useAppContext<{ allWards?: boolean }>('ward-view-context')?.allWards;
  const { isLoadingLocation, location, errorFetchingLocation } = useWardLocation();
  const pageSizes = [10, 20, 50, 100];
  const [currPageSize, setCurrPageSize] = useState(10);

  const urls = useMemo(() => {
    const encounterTypeUuid = emrConfiguration?.exitFromInpatientEncounterType?.uuid;
    if (!encounterTypeUuid || (!allWards && !location)) {
      return null;
    }
    const locationFilter = allWards ? '' : `&location=${location?.uuid}`;
    return `${fhirBaseUrl}/Encounter?_summary=data&type=${encounterTypeUuid}${locationFilter}`;
  }, [allWards, location, emrConfiguration]);
  const { data, isLoading, error, paginated, currentPage, goTo, totalCount, currentPageSize } =
    useFhirPagination<Entry>(urls, currPageSize);
  const encounters = useMemo(() => {
    return (data ?? []).map((entry) => {
      const parsedName = parseDisplayText(entry.subject?.display ?? '');
      const name = parsedName?.name ?? entry.subject?.display ?? '--';
      const openmrsId = parsedName?.openmrsId ?? '';
      const patientUuid = entry.subject?.reference?.split('/').at(-1);
      // In OpenMRS FHIR, an encounter's `partOf` references its visit.
      const visitUuid = entry.partOf?.reference?.split('/').at(-1);
      return {
        uuid: entry?.id,
        visitUuid,
        patient: { uuid: patientUuid, openmrsId, name },
        encounterDateTime: entry.period?.start,
        locationDisplay: entry.location?.[0]?.location?.display ?? '--',
      };
    });
  }, [data]);
  return {
    encounters,
    isLoading: isLoading || (!allWards && isLoadingLocation) || isLoadingEmrConfiguration,
    error: error || errorFetchingLocation || errorFetchingEmrConfiguration,
    paginated,
    currentPage,
    pageSizes,
    goTo,
    currPageSize,
    setCurrPageSize,
    totalCount,
    currentPageSize,
  };
};

export const useEncounterDetails = (encounterUuid: string, rep?: string) => {
  const _rep =
    'custom:(uuid,display,encounterDatetime,' +
    'obs:(uuid,display,value:(uuid,display)),' +
    'encounterProviders:(uuid,provider:(uuid,display),encounterRole:(uuid,display)),' +
    'location:(uuid,display),' +
    'visit:(uuid,display,encounters:(uuid,display,encounterType:(uuid,display),encounterDatetime),location:(uuid,display),visitType:(uuid,display),startDatetime,stopDatetime))';

  const url = `${restBaseUrl}/encounter/${encounterUuid}?v=${rep ?? _rep}`;
  const { data, error, isLoading } = useSWR<FetchResponse<Encounter>>(url, openmrsFetch);
  return {
    isLoading,
    error,
    encounter: data?.data,
  };
};
