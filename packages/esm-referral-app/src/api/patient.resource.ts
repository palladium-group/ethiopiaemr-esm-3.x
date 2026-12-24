import useSWR from 'swr';
import { openmrsFetch, restBaseUrl, type FetchResponse } from '@openmrs/esm-framework';

export interface PatientMatch {
  uuid: string;
  display: string;
  identifiers: Array<{ identifier: string; identifierType?: { uuid?: string; display: string } }>;
  person: {
    gender: string | null;
    birthdate: string | null;
    preferredName: { givenName: string | null; middleName: string | null; familyName: string | null } | null;
    preferredAddress: {
      stateProvince: string | null;
      countyDistrict: string | null;
      cityVillage: string | null;
    } | null;
    attributes: Array<{ display: string; attributeType: { display: string } }>;
  };
}

const PATIENT_REP =
  'custom:(uuid,display,identifiers:(identifier,identifierType:(uuid,display)),person:(gender,birthdate,' +
  'preferredName:(givenName,middleName,familyName),preferredAddress:(stateProvince,countyDistrict,cityVillage),' +
  'attributes:(display,attributeType:(display))))';

const MRN_IDENTIFIER_TYPE = 'dfacd928-0370-4315-99d7-6ec1c9f7ae76';
const HEALTH_ID_IDENTIFIER_TYPE = 'cce42242-9e55-40a6-8739-1e6be1369bbe';

function identifierValue(p: PatientMatch, typeUuid: string, name: RegExp): string {
  const match = p.identifiers?.find(
    (id) => id.identifierType?.uuid === typeUuid || name.test(id.identifierType?.display ?? ''),
  );
  return match?.identifier ?? '';
}

function isHealthId(id: PatientMatch['identifiers'][number]): boolean {
  return id.identifierType?.uuid === HEALTH_ID_IDENTIFIER_TYPE || /health\s*id/i.test(id.identifierType?.display ?? '');
}

export function usePatientSearch(query: string) {
  const q = query.trim();
  const { data, isLoading, error } = useSWR<FetchResponse<{ results: Array<PatientMatch> }>, Error>(
    q.length >= 2 ? `${restBaseUrl}/patient?q=${encodeURIComponent(q)}&limit=8&v=${PATIENT_REP}` : null,
    openmrsFetch,
  );
  return { matches: data?.data?.results ?? [], isLoading, error };
}

export function usePatient(uuid?: string | null) {
  const { data, isLoading } = useSWR<FetchResponse<PatientMatch>, Error>(
    uuid ? `${restBaseUrl}/patient/${uuid}?v=${PATIENT_REP}` : null,
    openmrsFetch,
  );
  return { patient: data?.data ?? null, isLoading };
}

/** Maps an OpenMRS patient onto the referral's demographic snapshot. */
export function demographicsFrom(p: PatientMatch) {
  const name = p.person.preferredName;
  const phone = p.person.attributes?.find((a) => /phone/i.test(a.attributeType?.display ?? ''));
  return {
    patientUuid: p.uuid,
    patientGivenName: name?.givenName ?? '',
    patientFatherName: name?.middleName ?? '',
    patientGrandfatherName: name?.familyName ?? '',
    patientGender: p.person.gender ?? '',
    patientBirthdate: p.person.birthdate ? p.person.birthdate.slice(0, 10) : '',
    patientMrn:
      identifierValue(p, MRN_IDENTIFIER_TYPE, /^mrn$/i) ||
      p.identifiers?.find((id) => !isHealthId(id))?.identifier ||
      '',
    patientHealthId: identifierValue(p, HEALTH_ID_IDENTIFIER_TYPE, /health\s*id/i),
    patientPhone: phone ? phone.display.split('=').pop()?.trim() ?? '' : '',
    patientRegion: p.person.preferredAddress?.stateProvince ?? '',
    patientZone: p.person.preferredAddress?.countyDistrict ?? '',
    patientWoreda: p.person.preferredAddress?.cityVillage ?? '',
  };
}
