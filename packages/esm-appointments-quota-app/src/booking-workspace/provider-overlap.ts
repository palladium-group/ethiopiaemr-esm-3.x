const INACTIVE_STATUSES = new Set(['Cancelled', 'Missed']);

export interface ProviderAppointmentSlot {
  uuid?: string;
  status?: string;
  startDateTime?: number | string | null;
  endDateTime?: number | string | null;
  providers?: Array<{ uuid?: string }>;
}

function toEpoch(value: number | string | null | undefined): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string' && value.trim() !== '') {
    const numeric = Number(value);
    if (Number.isFinite(numeric) && value.trim() === String(numeric)) {
      return numeric;
    }
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }

  return null;
}

/**
 * True when another active appointment for this provider overlaps the requested interval.
 * The search endpoint on this server ignores providerUuids, so the provider is matched here.
 */
export function hasProviderTimeOverlap(
  appointments: Array<ProviderAppointmentSlot>,
  providerUuid: string,
  requestedStartMs: number,
  requestedEndMs: number,
  ignoreAppointmentUuid?: string,
): boolean {
  return appointments.some((appointment) => {
    if (ignoreAppointmentUuid && appointment.uuid === ignoreAppointmentUuid) {
      return false;
    }

    if (appointment.status && INACTIVE_STATUSES.has(appointment.status)) {
      return false;
    }

    if (!appointment.providers?.some((provider) => provider.uuid === providerUuid)) {
      return false;
    }

    const start = toEpoch(appointment.startDateTime);
    const end = toEpoch(appointment.endDateTime);
    if (start == null || end == null) {
      return false;
    }

    return start < requestedEndMs && end > requestedStartMs;
  });
}
