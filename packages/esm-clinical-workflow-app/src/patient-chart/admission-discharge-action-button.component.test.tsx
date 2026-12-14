import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useConfig, useSession, userHasAccess } from '@openmrs/esm-framework';
import { useLaunchWorkspaceRequiringVisit, usePatientChartStore } from '@openmrs/esm-patient-common-lib';
import AdmissionDischargeOverflowMenuItem from './admission-discharge-action-button.component';
import { usePatientChartAdmissionStatus } from './use-patient-chart-admission-status';

jest.mock('@openmrs/esm-framework', () => ({
  showSnackbar: jest.fn(),
  useConfig: jest.fn(),
  useSession: jest.fn(),
  userHasAccess: jest.fn(),
}));

jest.mock('@openmrs/esm-patient-common-lib', () => ({
  useLaunchWorkspaceRequiringVisit: jest.fn(),
  usePatientChartStore: jest.fn(),
}));

jest.mock('./use-patient-chart-admission-status', () => ({
  usePatientChartAdmissionStatus: jest.fn(),
}));

const mockedUseConfig = useConfig as jest.Mock;
const mockedUseSession = useSession as jest.Mock;
const mockedUserHasAccess = userHasAccess as jest.Mock;
const mockedUsePatientChartStore = usePatientChartStore as jest.Mock;
const mockedLaunch = useLaunchWorkspaceRequiringVisit as jest.Mock;
const mockedUseAdmissionStatus = usePatientChartAdmissionStatus as jest.Mock;

const patient = { id: 'patient-1' } as fhir.Patient;
const launchAdmissionDischargeForm = jest.fn();

function mockStatus(overrides: Record<string, unknown> = {}) {
  mockedUseAdmissionStatus.mockReturnValue({
    activeVisit: { uuid: 'visit-1', visitType: { uuid: 'inpatient-visit' } },
    isValidatingVisit: false,
    isLoadingVisit: false,
    isLoadingEmrConfiguration: false,
    isLoadingAdmissionRequest: false,
    isPatientAdmitted: true,
    hasPendingAdmissionRequest: false,
    isDischarged: false,
    refresh: jest.fn(),
    ...overrides,
  });
}

describe('AdmissionDischargeOverflowMenuItem', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseConfig.mockReturnValue({
      inPatientVisitTypeUuid: 'inpatient-visit',
      inpatientDischargeFormUuid: 'discharge-form',
      inpatientDischargeFormName: 'Admission Discharge',
    });
    mockedUseSession.mockReturnValue({ user: { uuid: 'user-1' } });
    mockedUserHasAccess.mockReturnValue(true);
    mockedUsePatientChartStore.mockReturnValue({ visitContext: { uuid: 'visit-1' }, patient });
    mockedLaunch.mockReturnValue(launchAdmissionDischargeForm);
    mockStatus();
  });

  it('opens the discharge form for an inpatient who has not been discharged', async () => {
    const user = userEvent.setup();
    render(<AdmissionDischargeOverflowMenuItem patient={patient} closeMenu={jest.fn()} />);

    await user.click(screen.getByRole('menuitem', { name: 'Discharge Patient' }));

    expect(launchAdmissionDischargeForm).toHaveBeenCalledWith(
      expect.objectContaining({ form: { uuid: 'discharge-form' } }),
      {},
      expect.objectContaining({ patientUuid: 'patient-1' }),
    );
  });

  it('disables discharge after the patient has already been discharged', async () => {
    const user = userEvent.setup();
    mockStatus({ isDischarged: true });
    render(<AdmissionDischargeOverflowMenuItem patient={patient} closeMenu={jest.fn()} />);

    const menuItem = screen.getByRole('menuitem', { name: 'Discharge Patient' });
    expect(menuItem).toBeDisabled();
    expect(screen.getByTitle('This patient has already been discharged')).toBeInTheDocument();

    await user.click(menuItem);
    expect(launchAdmissionDischargeForm).not.toHaveBeenCalled();
  });

  it('still requires an inpatient visit', () => {
    mockStatus({
      activeVisit: { uuid: 'visit-1', visitType: { uuid: 'outpatient-visit', display: 'Outpatient' } },
      isPatientAdmitted: false,
    });
    render(<AdmissionDischargeOverflowMenuItem patient={patient} closeMenu={jest.fn()} />);

    expect(screen.getByRole('menuitem', { name: 'Discharge Patient' })).toBeDisabled();
    expect(screen.getByTitle('An active inpatient visit is required before discharging a patient')).toBeInTheDocument();
  });
});
