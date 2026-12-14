import {
  defineConfigSchema,
  getAsyncLifecycle,
  getSyncLifecycle,
  registerBreadcrumbs,
  registerFeatureFlag,
} from '@openmrs/esm-framework';
import { configSchema } from './config-schema';
import { moduleName } from './constant';
import { createDashboardLink } from './createDashboardLink.component';
import { inPatientMeta } from './in-patient/in-patient.meta';
export * from './in-patient/ebola';

export const importTranslation = require.context('../translations', false, /.json$/, 'lazy');

const options = {
  featureName: 'ward',
  moduleName,
};

export const root = getAsyncLifecycle(() => import('./root.component'), options);
// t("admissions", "Admissions")
export const wardDashboardLink = getSyncLifecycle(
  createDashboardLink({ name: 'ward', title: 'admissions', icon: '' }),
  options,
);

export const wardView = getAsyncLifecycle(() => import('./ward-view/ward-view.component'), options);

// t('admissionRequests', 'Admission Requests')
export const admissionRequestWorkspace = getAsyncLifecycle(
  () => import('./ward-workspace/admission-request-workspace/admission-requests.workspace'),
  options,
);

export const admitPatientFormWorkspace = getAsyncLifecycle(
  () => import('./ethiopia/admit-to-inpatient/ethiopia-admit-patient-form.workspace'),
  options,
);

// Title for this workspace is set dynamically
export const wardPatientWorkspace = getAsyncLifecycle(
  () => import('./ward-workspace/patient-details/ward-patient.workspace'),
  options,
);

// t("inpatientNotesWorkspaceTitle", "In-patient notes")
export const wardPatientNotesWorkspace = getAsyncLifecycle(
  () => import('./ward-workspace/ward-patient-notes/notes.workspace'),
  options,
);

export const wardPatientActionButtonExtension = getAsyncLifecycle(
  () => import('./ward-workspace/patient-details/ward-patient-action-button.extension'),
  options,
);

export const wardPatientNotesActionButtonExtension = getAsyncLifecycle(
  () => import('./ward-workspace/ward-patient-notes/notes-action-button.extension'),
  options,
);

// t('transfers', 'Transfers')
export const patientTransferAndSwapWorkspace = getAsyncLifecycle(
  () => import('./ward-workspace/patient-transfer-bed-swap/patient-transfer-swap.workspace'),
  options,
);

// t('discharge', 'Discharge')
export const patientDischargeWorkspace = getAsyncLifecycle(
  () => import('./ward-workspace/kenya-emr-patient-discharge/patient-discharge.workspace'),
  options,
);

export const patientTransferAndSwapWorkspaceSiderailIcon = getAsyncLifecycle(
  () => import('./action-menu-buttons/transfer-workspace-siderail.component'),
  options,
);

// t('transferRequest', 'Transfer request')
export const patientTransferRequestWorkspace = getAsyncLifecycle(
  () => import('./ward-workspace/patient-transfer-request-workspace/patient-transfer-request.workspace'),
  options,
);

export const patientDischargeWorkspaceSideRailIcon = getAsyncLifecycle(
  () => import('./action-menu-buttons/discharge-workspace-siderail.component'),
  options,
);

export const patientClinicalFormsWorkspace = getAsyncLifecycle(
  () => import('./ward-workspace/patient-clinical-forms-workspace/patient-clinical-forms.workspace'),
  options,
);

export const patientAdmitOrTransferRequestForm = getAsyncLifecycle(
  () => import('./ward-workspace/patient-transfer-bed-swap/patient-admit-or-transfer-request-form.component'),
  options,
);

export const patientBedSwapForm = getAsyncLifecycle(
  () => import('./ward-workspace/patient-transfer-bed-swap/patient-bed-swap-form.component'),
  options,
);
// t('cancelAdmissionRequest', 'Cancel admission request')
export const cancelAdmissionRequestWorkspace = getAsyncLifecycle(
  () => import('./ward-workspace/cancel-admission-request-workspace/cancel-admission-request.workspace'),
  options,
);

export const clinicalFormWorkspaceSideRailIcon = getAsyncLifecycle(
  () => import('./action-menu-buttons/clinical-forms-workspace-siderail.component'),
  options,
);

export const admissionRequestsWorkspaceSideRailIcon = getAsyncLifecycle(
  () => import('./ward-workspace/admission-request-workspace/admission-requests-action-button.extension'),
  options,
);

export const createAdmissionEncounterWorkspaceSideRailIcon = getAsyncLifecycle(
  () => import('./ward-workspace/create-admission-encounter/create-admission-encounter-action-button.extension'),
  options,
);

export const createAdmissionEncounterWorkspace = getAsyncLifecycle(
  () => import('./ward-workspace/create-admission-encounter/create-admission-encounter.workspace'),
  options,
);

export const defaultWardView = getAsyncLifecycle(
  () => import('./ward-view/default-ward/default-ward-view.component'),
  options,
);

export const maternalWardView = getAsyncLifecycle(
  () => import('./ward-view/materal-ward/maternal-ward-view.component'),
  options,
);

export const wardPatientsAwaitingAdmissionTable = getAsyncLifecycle(
  () => import('./ethiopia/awaiting-admission/ethiopia-awaiting-admission-patients-table.component'),
  options,
);

export const wardPatientsAdmittedTable = getAsyncLifecycle(
  () => import('./ethiopia/admitted-patients/ethiopia-admitted-patients-table.component'),
  options,
);

export const wardPatientsUnassignedTable = getAsyncLifecycle(
  () => import('./ward-patients/unassigned-patients'),
  options,
);

export const wardPatientsDischargeInTable = getAsyncLifecycle(
  () => import('./ethiopia/discharge-in/ethiopia-discharge-in-patients-table.component'),
  options,
);

export const ethiopiaBedSwapWorkspace = getAsyncLifecycle(
  () => import('./ethiopia/bed-swap/bed-swap.workspace'),
  options,
);

export const generateBedFeeBillDialog = getAsyncLifecycle(
  () => import('./ethiopia/bed-fee/generate-bed-fee-bill.modal'),
  options,
);

export const wardPatientsDischargedTable = getAsyncLifecycle(
  () => import('./ward-patients/discharge-patients'),
  options,
);

export const wardPatientWorkspaceBanner = getAsyncLifecycle(
  () => import('./ward-workspace/patient-banner/patient-banner.component'),
  options,
);
export const patientDischargeDocumentPreview = getAsyncLifecycle(
  () => import('./discharge-printouts/discharge-printout.preview-modal'),
  options,
);

export const wardSwitchModal = getAsyncLifecycle(() => import('./ward-view/ward-switch.modal'), options);

export const inPatientChartLink = getSyncLifecycle(
  createDashboardLink({ ...inPatientMeta, icon: 'omrs-icon-activity' }),
  options,
);

export const inPatientChartDashboard = getAsyncLifecycle(
  () => import('./in-patient/inpatient-tabs.component'),
  options,
);

export const orderSheet = getAsyncLifecycle(() => import('./order-sheet/order-sheet.component'), options);
export const inPatientAdmissionRequest = getAsyncLifecycle(
  () => import('./in-patient/admission-request.component'),
  options,
);
export const inPatientDetailView = getAsyncLifecycle(
  () => import('./in-patient/inpatient-detail-view.component'),
  options,
);
export const nursingCardexPlanWorkspace = getAsyncLifecycle(
  () => import('./in-patient/treatmentChart/nursing-cardex-plan.workspace'),
  options,
);
export const inPatientTreatmentChart = getAsyncLifecycle(
  () => import('./in-patient/treatmentChart/treatment-chart-dashboard.component'),
  options,
);
export const inPatientBloodTransfusion = getAsyncLifecycle(
  () => import('./in-patient/bloodTransfusion/blood-transfusion-dashboard.component'),
  options,
);
export const labourCareGuide = getAsyncLifecycle(
  () => import('./in-patient/labourCareGuide/labour-care-guide.component'),
  options,
);
// t('maternityInpatientForm', 'Maternity Inpatient Form')
export const maternityInpatientFormWorkspace = getAsyncLifecycle(
  () => import('./in-patient/labourCareGuide/maternity-inpatient-form.workspace'),
  options,
);
export const globalCdsAlertBanner = getAsyncLifecycle(
  () => import('./in-patient/labourCareGuide/global-cds-alerts/global-cds-alert-banner.component'),
  options,
);
export const inPatientPartographView = getAsyncLifecycle(() => import('./in-patient/partograph.component'), options);

export function startupApp() {
  registerBreadcrumbs([]);
  defineConfigSchema(moduleName, configSchema);

  registerFeatureFlag(
    'bedmanagement-module',
    'Bed management module',
    'Enables features related to bed management / assignment. Requires the backend bed management module to be installed.',
  );
}

export const createWardBillWorkspace = getAsyncLifecycle(() => import('./billing/create-bill.workspace'), options);
