import dayjs from 'dayjs';
import isToday from 'dayjs/plugin/isToday';
import { openmrsFetch, restBaseUrl } from '@openmrs/esm-framework';
import { type AppointmentPayload, type RecurringAppointmentsPayload } from './types';
dayjs.extend(isToday);

export function saveAppointment(appointment: AppointmentPayload, abortController: AbortController) {
  return openmrsFetch(`${restBaseUrl}/appointment`, {
    method: 'POST',
    signal: abortController.signal,
    headers: {
      'Content-Type': 'application/json',
    },
    body: appointment,
  });
}

export function saveRecurringAppointments(
  recurringAppointments: RecurringAppointmentsPayload,
  abortController: AbortController,
) {
  return openmrsFetch(`${restBaseUrl}/recurring-appointments`, {
    method: 'POST',
    signal: abortController.signal,
    headers: {
      'Content-Type': 'application/json',
    },
    body: recurringAppointments,
  });
}

export const checkAppointmentConflict = async (appointmentPayload: AppointmentPayload) => {
  return await openmrsFetch(`${restBaseUrl}/appointments/conflicts`, {
    method: 'POST',
    body: {
      patientUuid: appointmentPayload.patientUuid,
      serviceUuid: appointmentPayload.serviceUuid,
      startDateTime: appointmentPayload.startDateTime,
      endDateTime: appointmentPayload.endDateTime,
      providers: appointmentPayload.providers ?? [],
      locationUuid: appointmentPayload.locationUuid,
      appointmentKind: appointmentPayload.appointmentKind,
      ...(appointmentPayload.uuid && { uuid: appointmentPayload.uuid }),
    },
    headers: { 'Content-Type': 'application/json' },
  });
};

export function hasPatientDoubleBooking(status: number, data: unknown): boolean {
  return status === 200 && !!data && typeof data === 'object' && 'PATIENT_DOUBLE_BOOKING' in data;
}

export function hasServiceUnavailable(status: number, data: unknown): boolean {
  return status === 200 && !!data && typeof data === 'object' && 'SERVICE_UNAVAILABLE' in data;
}

export async function searchProviderAppointments(providerUuid: string, dayStart: string, dayEnd: string) {
  const response = await openmrsFetch(`${restBaseUrl}/appointments/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: {
      startDate: dayStart,
      endDate: dayEnd,
      providerUuids: [providerUuid],
    },
  });

  return Array.isArray(response?.data) ? response.data : [];
}
