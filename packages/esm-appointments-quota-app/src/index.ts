import { defineConfigSchema, getSyncLifecycle } from '@openmrs/esm-framework';
import { configSchema } from './config-schema';
import { moduleName } from './constants';
import { registerBookingWorkspaceOverride } from './booking-workspace/register-booking-workspace-override';
import AppointmentsForm from './booking-workspace/appointments-form.workspace';
import ExportedAppointmentsForm from './booking-workspace/exported-appointments-form.workspace';
import QuotaWorkspaceLoader from './extensions/quota-workspace-loader.extension';

export { evaluateServiceQuota, formatDateKey, getDayOfWeekName, getQuotaLevel } from './quota/quota.helper';
export type { EvaluateServiceQuotaInput } from './quota/quota.helper';
export {
  fetchServiceBlockLoad,
  getServiceDayBookedCount,
  useAppointmentServicesFull,
  useAppointmentSummaryForDate,
  useServiceBlockLoad,
} from './api/quota.resource';

export const importTranslation = require.context('../translations', false, /.json$/, 'lazy');

defineConfigSchema(moduleName, configSchema);

export function startupApp() {
  registerBookingWorkspaceOverride();
}

const lifecycleOptions = {
  featureName: 'appointments-quota',
  moduleName,
};

export const appointmentsFormWorkspace = getSyncLifecycle(AppointmentsForm, lifecycleOptions);

export const exportedAppointmentsFormWorkspace = getSyncLifecycle(ExportedAppointmentsForm, lifecycleOptions);

export const quotaWorkspaceLoader = getSyncLifecycle(QuotaWorkspaceLoader, lifecycleOptions);
