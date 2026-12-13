import React from 'react';
import {
  defineConfigSchema,
  getAsyncLifecycle,
  getConfig,
  getGlobalStore,
  getSyncLifecycle,
} from '@openmrs/esm-framework';
import { createDashboardLink as createPatientChartDashboardLink } from '@openmrs/esm-patient-common-lib';
import { createDashboardLink } from './createDashboardLink';
import MRUDashboard from './mru/dashboard.component';
import { spaBasePath } from './constants';
import BillingInformationWorkspace from './mru/billing-information/billing-information.workspace';
import PatientScoreboard from './patient-scoreboard/patient-scoreboard.component';
import orderBasketActionButtonExtension from './patient-orders/order-basket-action-button/order-basket-action-button.component';
import orderBasketDiagnosisBannerExtension from './patient-orders/order-basket-diagnosis-banner.extension';
import orderBasketPaymentMethodBannerExtension from './patient-orders/order-basket-payment-method-banner.extension';
import { provideOrderBasketErrorTitle } from './patient-orders/provide-order-basket-error-title';
import clinicalFormsActionButtonExtension from './patient-forms/clinical-form-action-button.component';
import visitNotesActionButtonExtension from './patient-notes/visit-note-action-button.extension';
import diagnosesSummaryComponent from './patient-notes/diagnoses-summary.component';
import legacySummaryComponent from './legacy-summary/legacy-summary.component';
import legacySummaryDashboardLinkExtension from './legacy-summary/legacy-summary-dashboard-link.extension';
import recentDiagnosesWidgetComponent from './patient-notes/recent-diagnoses-widget.component';
import patientTransferActionButtonExtension from './patient-transfer/patient-transfer-action-button.extension';
import pastVisitsOverviewComponent from './patient-chart/visit/visits-widget/visit-detail-overview.component';
import startVisitActionButtonComponent from './patient-chart/start-visit-action-button.component';
import admitPatientActionButtonComponent from './patient-chart/admit-patient-action-button.component';
import admissionDischargeActionButtonComponent from './patient-chart/admission-discharge-action-button.component';
import confirmDischargeActionButtonComponent from './patient-chart/confirm-discharge-action-button.component';
import FinishServiceButton from './patient-chart/finish-service-button.extension';
import AddPatientToWardSiderailButton from './ward/add-patient-to-ward-siderail-button.component';
import { subscribeAdmittedPatientsSlotSync } from './ward/admitted-patients/sync-admitted-patients-slot';
import { registerAdmitWorkspaceOverride } from './ward/admit-to-inpatient/register-admit-workspace-override';
import { registerCreateQueueEntryWorkspaceOverride } from './queue-room/create-queue-entry/register-create-queue-entry-override';
import { registerQueueModalsOverride } from './queue-room/modals/register-queue-modals-override';
import { subscribeAwaitingAdmissionSlotSync } from './ward/awaiting-admission/sync-awaiting-admission-slot';
import { subscribeDischargeInSlotSync } from './ward/discharge-in/sync-discharge-in-slot';
import ImmunizationRegisterActionButton from './patient-immunization/immunization-register-action-button.component';
import { configSchema, type ClinicalWorkflowConfig } from './config-schema';
import { registerTriageDashboardExtensionsFromConfig } from './triage/register-triage-dashboard-extensions';
import EtlAdminDashboardLink from './admin/etl-admin-dashboard-link.extension';
import ShrAdminDashboardLink from './admin/shr-admin-dashboard-link.extension';
import ReportsDashboardLink from './admin/reports-dashboard-link.extension';
import AssignQueueRoomModal from './queue-room/assign-queue-room.modal';
import AppointmentCheckInQueueHandler from './queue-room/appointment-checkin-queue-handler.component';
import { subscribeAppointmentCheckInQueueSync } from './queue-room/appointment-checkin-queue-sync';
import { subscribeQueueTransitionSync } from './queue-room/queue-transition-sync';
import {
  completePatientCheckedInAppointments,
  subscribeVisitCheckoutAppointmentSync,
} from './patient-chart/appointment-checkout-sync';

const moduleName = '@palladium-ethiopia/esm-clinical-workflow-app';

const options = {
  featureName: 'clinical-workflow',
  moduleName,
};

export function startupApp() {
  defineConfigSchema(moduleName, configSchema);

  provideOrderBasketErrorTitle();

  getConfig(moduleName)
    .then((cfg) => {
      registerTriageDashboardExtensionsFromConfig(options, cfg as ClinicalWorkflowConfig);
    })
    .catch((err) => {
      console.error('[clinical-workflow] getConfig failed; triage extensions were not registered.', err);
    });

  // Remove the core visit-note workspace window since we're providing a custom one
  const workspace2Store = getGlobalStore<any>('workspace2');
  const removeCoreButton = () => {
    const state = workspace2Store.getState();
    if (state.registeredWindowsByName['visit-note']) {
      const newWindows = { ...state.registeredWindowsByName };
      delete newWindows['visit-note'];
      workspace2Store.setState({
        registeredWindowsByName: newWindows,
      });
    }
  };

  removeCoreButton();
  workspace2Store.subscribe(removeCoreButton);

  subscribeAdmittedPatientsSlotSync();
  registerAdmitWorkspaceOverride();
  registerCreateQueueEntryWorkspaceOverride();
  registerQueueModalsOverride();
  subscribeAwaitingAdmissionSlotSync();
  subscribeDischargeInSlotSync();
  subscribeAppointmentCheckInQueueSync();
  subscribeVisitCheckoutAppointmentSync();
  subscribeQueueTransitionSync();
}

export const root = getAsyncLifecycle(() => import('./root.component'), options);

export const patientRegistrationWorkspace = getAsyncLifecycle(
  () => import('./patient-registration/patient.registration.workspace'),
  options,
);

export const mruDashboard = getSyncLifecycle(MRUDashboard, options);
export const mruLeftPanelLink = getSyncLifecycle(
  createDashboardLink({
    path: 'mru',
    title: 'MRU',
    basePath: spaBasePath,
  }),
  options,
);

export const billingInformationWorkspace = getSyncLifecycle(BillingInformationWorkspace, options);

export const patientScoreboardLink = getSyncLifecycle(
  createDashboardLink({
    path: 'patient-scoreboard',
    title: 'Patient Scoreboard',
    basePath: spaBasePath,
  }),
  options,
);

export const patientScoreboard = getSyncLifecycle(PatientScoreboard, options);

export const pictDashboardLink = getSyncLifecycle(
  createDashboardLink({
    path: 'pict',
    title: 'PICT Corner',
    basePath: spaBasePath,
  }),
  options,
);

export const pictStartVisitModal = getAsyncLifecycle(() => import('./pict/pict-start-visit.modal'), options);

export const pictSummaryCard = getAsyncLifecycle(() => import('./pict/pict-summary-card.component'), options);

export const pictDashboard = getAsyncLifecycle(() => import('./pict/pict-dashboard.component'), options);

export const orderBasketActionButton = getSyncLifecycle(orderBasketActionButtonExtension, options);

export const orderBasketDiagnosisBanner = getSyncLifecycle(orderBasketDiagnosisBannerExtension, options);

export const orderBasketPaymentMethodBanner = getSyncLifecycle(orderBasketPaymentMethodBannerExtension, options);

export const clinicalFormsActionButton = getSyncLifecycle(clinicalFormsActionButtonExtension, options);

export const visitNoteActionButton = getSyncLifecycle(visitNotesActionButtonExtension, options);

export const patientTransferActionButton = getSyncLifecycle(patientTransferActionButtonExtension, options);

export const immunizationRegisterActionButton = getSyncLifecycle(ImmunizationRegisterActionButton, options);

export const confirmTransferDialog = getAsyncLifecycle(
  () => import('./patient-transfer/confirm-transfer-dialog.modal'),
  options,
);

export const visitNotesFormWorkspace = getAsyncLifecycle(
  () => import('./patient-notes/visit-notes-form-shadow.workspace'),
  options,
);

export const diagnosesDashboardLink =
  // t('Diagnoses', 'Diagnoses')
  getSyncLifecycle(
    createPatientChartDashboardLink({
      path: 'diagnoses',
      title: 'Diagnoses',
      icon: 'omrs-icon-list-checked',
    }),
    options,
  );

export const diagnosesDashboard = getSyncLifecycle(diagnosesSummaryComponent, options);

export const legacySummaryDashboardLink = getSyncLifecycle(legacySummaryDashboardLinkExtension, options);

export const legacySummaryDashboard = getSyncLifecycle(legacySummaryComponent, options);

export const pastVisitsDetailOverviewShadow = getSyncLifecycle(pastVisitsOverviewComponent, {
  featureName: 'visits-detail-overview',
  moduleName,
});

export const queueTableTransferColumn = getAsyncLifecycle(
  () => import('./patient-transfer/queue-table-transfer-column.component'),
  options,
);

export const queueTableRoomColumn = getAsyncLifecycle(
  () => import('./queue-room/queue-table-room-column.component'),
  options,
);

export const queueTableActionsColumn = getAsyncLifecycle(
  () => import('./queue-room/queue-table-actions-column.component'),
  options,
);

export const assignQueueRoomModal = getSyncLifecycle(AssignQueueRoomModal, options);

export const printEncounterModal = getAsyncLifecycle(
  () => import('./patient-chart/visit/visits-widget/past-visits-components/encounters-table/print-encounter.modal'),
  options,
);

export const triageQueueAssignmentModal = getAsyncLifecycle(
  () => import('./triage/triage-queue-assignment.modal'),
  options,
);

export const callQueueEntryModal = getAsyncLifecycle(() => import('./queue-room/call-queue-entry.modal'), options);

export const serviceQueuesDashboardShell = getAsyncLifecycle(
  () => import('./queue-room/service-queues-dashboard-shell.component'),
  options,
);

export const clinicalMetricsCardCheckedInPatients = getAsyncLifecycle(
  () => import('./queue-room/metrics/checked-in-patients-metric.extension'),
  options,
);

export const serviceQueueTableDashboard = getAsyncLifecycle(
  () => import('./queue-room/service-queue-table-dashboard.component'),
  options,
);

export const patientTransferDetailsModal = getAsyncLifecycle(
  () => import('./patient-transfer/transfer-details.modal'),
  options,
);

export const transferNotesOverview = getAsyncLifecycle(
  () => import('./patient-transfer/transfer-notes-overview.extension'),
  options,
);

export const startVisitActionButton = getSyncLifecycle(startVisitActionButtonComponent, {
  featureName: 'patient-action-start-visit',
  moduleName,
});

export const admitPatientActionButton = getSyncLifecycle(admitPatientActionButtonComponent, {
  featureName: 'patient-action-admit-patient',
  moduleName,
});

export const confirmDischargeActionButton = getSyncLifecycle(confirmDischargeActionButtonComponent, {
  featureName: 'patient-action-confirm-discharge',
  moduleName,
});

export const admissionDischargeActionButton = getSyncLifecycle(admissionDischargeActionButtonComponent, {
  featureName: 'patient-action-admission-discharge',
  moduleName,
});

export const confirmDischargeDialog = getAsyncLifecycle(
  () => import('./ward/discharge-confirmation/confirm-discharge-dialog.modal'),
  options,
);

export const generateBedFeeBillDialog = getAsyncLifecycle(
  () => import('./ward/bed-fee/generate-bed-fee-bill.modal'),
  options,
);

export const finishServiceButton = getSyncLifecycle(FinishServiceButton, {
  featureName: 'finish-service-button',
  moduleName,
});

export const addPatientToWardSiderailButton = getSyncLifecycle(AddPatientToWardSiderailButton, options);

export const ethiopiaAdmittedPatientsTable = getAsyncLifecycle(
  () => import('./ward/admitted-patients/ethiopia-admitted-patients-table.component'),
  options,
);

export const ethiopiaAwaitingAdmissionPatientsTable = getAsyncLifecycle(
  () => import('./ward/awaiting-admission/ethiopia-awaiting-admission-patients-table.component'),
  options,
);

export const ethiopiaDischargeInPatientsTable = getAsyncLifecycle(
  () => import('./ward/discharge-in/ethiopia-discharge-in-patients-table.component'),
  options,
);

export const ethiopiaBedSwapWorkspace = getAsyncLifecycle(() => import('./ward/bed-swap/bed-swap.workspace'), options);

export const ethiopiaAdmitPatientFormWorkspace = getAsyncLifecycle(
  () => import('./ward/admit-to-inpatient/ethiopia-admit-patient-form.workspace'),
  options,
);

export const createQueueEntryWorkspace = getAsyncLifecycle(
  () => import('./queue-room/create-queue-entry/create-queue-entry.workspace'),
  options,
);

export const ethiopiaMoveQueueEntryModal = getAsyncLifecycle(
  () => import('./queue-room/modals/move-queue-entry.modal'),
  options,
);

export const ethiopiaTransitionPatientToLatestQueueModal = getAsyncLifecycle(
  () => import('./queue-room/modals/transition-patient-to-latest-queue.modal'),
  options,
);

export const etlAdminDashboardLink = getSyncLifecycle(EtlAdminDashboardLink, options);

export const shrAdminDashboardLink = getSyncLifecycle(ShrAdminDashboardLink, options);

export const reportsDashboardLink = getSyncLifecycle(ReportsDashboardLink, options);
export const recentDiagnosesWidget = getSyncLifecycle(recentDiagnosesWidgetComponent, options);
export const appointmentCheckInQueueHandler = getSyncLifecycle(AppointmentCheckInQueueHandler, options);
export const patientOrdersTable = getAsyncLifecycle(
  () => import('./patient-orders/orders-table/patient-orders-table.component'),
  options,
);
export { completePatientCheckedInAppointments, subscribeVisitCheckoutAppointmentSync, subscribeQueueTransitionSync };
