import type { Patient, Visit } from '@openmrs/esm-framework';
import type React from 'react';

export interface BedType {
  uuid: string;
  name: string;
  displayName: string;
  description: string;
  resourceVersion: string;
}

export type BedStatus = 'AVAILABLE' | 'OCCUPIED';

export interface Bed {
  id: number;
  uuid: string;
  bedNumber: string;
  bedType: BedType;
  row: number;
  column: number;
  status: BedStatus;
  /** Ward name, set when a bed is shown outside a single ward. */
  location?: string;
  /** Ward location uuid, set when beds from more than one ward are listed together. */
  wardUuid?: string;
}

export interface BedLayout {
  rowNumber: number;
  columnNumber: number;
  bedNumber: string;
  bedId: number;
  bedUuid: string;
  status: BedStatus;
  bedType: BedType;
  location: string;
  /** Ward location uuid, set when beds from more than one ward are listed together. */
  wardUuid?: string;
  patients: Patient[];
  bedTagMaps: Array<{
    uuid: string;
    bedTag: {
      id: number;
      name: string;
      uuid: string;
      resourceVersion: string;
    };
  }>;
}

export interface InpatientAdmission {
  patient: Patient;
  visit: Visit;
  encounterAssigningToCurrentInpatientLocation?: {
    uuid?: string;
    encounterDatetime?: string;
  };
  currentInpatientLocation?: { uuid?: string; display?: string };
  currentInpatientRequest?: InpatientRequest | null;
}

export interface InpatientRequest {
  patient: Patient;
  dispositionType: 'ADMIT' | 'TRANSFER' | 'DISCHARGE';
  dispositionEncounter?: {
    uuid?: string;
    encounterDatetime?: string;
    encounterProviders?: Array<{
      provider?: { display?: string; person?: { display?: string } };
    }>;
    location?: { display?: string };
  };
  dispositionLocation?: { display?: string; uuid?: string };
  visit: Visit;
}

export interface InpatientRequestResponse {
  inpatientRequests?: InpatientRequest[];
  isLoading?: boolean;
  error?: Error;
  mutate?: () => void;
}

export type WardPatient = {
  patient: Patient;
  visit: Visit | null;
  bed: Bed | null;
  inpatientAdmission: InpatientAdmission | null;
  inpatientRequest: InpatientRequest | null;
};

export interface WardPatientGroupDetails {
  bedLayouts?: BedLayout[];
  wardAdmittedPatientsWithBed?: Map<string, InpatientAdmission>;
  wardUnassignedPatientsList?: InpatientAdmission[];
  inpatientRequestResponse?: InpatientRequestResponse;
  isLoading?: boolean;
  /** Set when the bed list or the admission list failed to load. */
  error?: Error;
  mutate?: () => void;
}

export interface WardViewContext {
  wardPatientGroupDetails: WardPatientGroupDetails;
  WardPatientHeader: React.ComponentType<{ wardPatient: WardPatient }>;
  /** True on the landing page that combines every ward. */
  allWards?: boolean;
}

export interface WardAppConfigSlice {
  ipdDischargeEncounterTypeUuid: string;
  inpatientDischargeFormUuid: string;
  dailyBedFeeBillableService: string;
}

export interface WardPatientGroupDetailsWithAdmissionLocation extends WardPatientGroupDetails {
  admissionLocationResponse?: {
    isLoading?: boolean;
    admissionLocation?: {
      ward?: { uuid?: string; display?: string };
    };
  };
}
