/** Fields this form reads from `@openmrs/esm-appointments-app` config. */
export interface AppointmentsAppConfig {
  allowAllDayAppointments: boolean;
  appointmentStatuses: Array<string>;
  appointmentTypes: Array<string>;
}
