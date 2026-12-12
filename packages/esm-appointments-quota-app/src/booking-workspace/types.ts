import { type OpenmrsResource } from '@openmrs/esm-framework';

export interface AppointmentLocation {
  uuid: string;
  name: string;
}

export interface AppointmentService {
  uuid: string;
  name: string;
  durationMins?: number;
}

export interface Appointment {
  appointmentKind: string;
  comments: string;
  endDateTime: number | null;
  location: AppointmentLocation;
  providers: Array<{ uuid: string; response?: string }>;
  service: AppointmentService;
  startDateTime: number | null;
  dateAppointmentScheduled: number | null;
  status: string;
  uuid: string;
}

export interface AppointmentPayload {
  patientUuid: string;
  serviceUuid: string;
  dateAppointmentScheduled: string;
  startDateTime: string;
  endDateTime: string;
  appointmentKind: string;
  providers?: Array<OpenmrsResource>;
  locationUuid: string;
  comments: string;
  status?: string;
  uuid?: string;
}

export interface Provider {
  uuid: string;
  display: string;
  response?: string;
}

export interface RecurringPattern {
  type: 'DAY' | 'WEEK';
  period: number;
  endDate: string | null;
  daysOfWeek?: Array<string>;
}

export interface RecurringAppointmentsPayload {
  appointmentRequest: AppointmentPayload;
  recurringPattern: RecurringPattern;
}

export interface AppointmentCountMap {
  allAppointmentsCount: number;
}

export interface AppointmentSummary {
  appointmentService: OpenmrsResource;
  appointmentCountMap: Record<string, AppointmentCountMap>;
}
