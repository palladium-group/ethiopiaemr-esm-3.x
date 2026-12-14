import { restBaseUrl, useOpenmrsFetchAll } from '@openmrs/esm-framework';
import { useMemo } from 'react';
import type { InpatientAdmission, InpatientRequest, WardPatientGroupDetails } from '../admitted-patients/ward.types';
import { admissionsByPatientUuid, bedsForAllWards, type AllWardsAdmissionLocation } from './all-wards.resource';

const locationRepresentation =
  'custom:(ward:(uuid,display),bedLayouts:(rowNumber,columnNumber,bedNumber,bedId,bedUuid,status,location,' +
  'bedType:(uuid,name,displayName,description),patients:(uuid,identifiers:(identifier,identifierType:(uuid)),' +
  'person:(uuid,display,gender,age,birthdate,preferredName,dead,deathDate))))';

const requestRepresentation =
  'custom:(dispositionLocation:(uuid,display),dispositionType,dispositionEncounter:full,' +
  'patient:(uuid,identifiers:(identifier,identifierType:(uuid)),voided,person:(uuid,display,gender,age,birthdate,preferredName,dead,deathDate)),visit)';

const admissionRepresentation =
  'custom:(patient:(uuid,identifiers:(uuid,display,identifier,identifierType:(uuid)),voided,' +
  'person:(uuid,display,gender,age,birthdate,preferredName,preferredAddress,dead,deathDate)),' +
  'visit:(uuid,encounters:(uuid,encounterDatetime,encounterType:(uuid))),' +
  'encounterAssigningToCurrentInpatientLocation:(uuid,encounterDatetime),' +
  'currentInpatientLocation:(uuid,display),' +
  'currentInpatientRequest:(dispositionLocation:(uuid,display),dispositionType,visit:(uuid),patient:(uuid)))';

export function useAllWardsPatientGrouping(): WardPatientGroupDetails {
  const locations = useOpenmrsFetchAll<AllWardsAdmissionLocation>(
    `${restBaseUrl}/admissionLocation?v=${encodeURIComponent(locationRepresentation)}`,
  );
  const requests = useOpenmrsFetchAll<InpatientRequest>(
    `${restBaseUrl}/emrapi/inpatient/request?dispositionType=ADMIT,TRANSFER&v=${encodeURIComponent(
      requestRepresentation,
    )}`,
  );
  const admissions = useOpenmrsFetchAll<InpatientAdmission>(
    `${restBaseUrl}/emrapi/inpatient/admission?v=${encodeURIComponent(admissionRepresentation)}`,
  );

  const isLoading = locations.isLoading || requests.isLoading || admissions.isLoading;
  const error = locations.error ?? admissions.error;
  const bedLayouts = useMemo(() => bedsForAllWards(locations.data ?? []), [locations.data]);
  const wardAdmittedPatientsWithBed = useMemo(() => admissionsByPatientUuid(admissions.data ?? []), [admissions.data]);
  const wardUnassignedPatientsList = useMemo(() => {
    const patientsInABed = new Set(
      bedLayouts.flatMap((bed) => (bed.patients ?? []).map((patient) => patient.uuid).filter(Boolean)),
    );
    return (admissions.data ?? []).filter(
      (admission) => admission?.patient?.uuid && !patientsInABed.has(admission.patient.uuid),
    );
  }, [admissions.data, bedLayouts]);

  return {
    bedLayouts,
    wardAdmittedPatientsWithBed,
    wardUnassignedPatientsList,
    inpatientRequestResponse: {
      inpatientRequests: requests.data ?? [],
      isLoading: requests.isLoading,
      error: requests.error,
      mutate: requests.mutate,
    },
    isLoading,
    error,
    mutate() {
      locations.mutate?.();
      requests.mutate?.();
      admissions.mutate?.();
    },
  };
}
