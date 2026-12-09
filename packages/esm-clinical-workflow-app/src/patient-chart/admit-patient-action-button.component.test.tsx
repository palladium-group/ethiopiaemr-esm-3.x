import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { showSnackbar, useConfig, userHasAccess, useSession } from '@openmrs/esm-framework';
import { useLaunchWorkspaceRequiringVisit, usePatientChartStore } from '@openmrs/esm-patient-common-lib';
import { useActiveVisitWithEncounters } from '../patient-notes/visit-main-diagnosis.resource';
import AdmitPatientOverflowMenuItem from './admit-patient-action-button.component';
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

jest.mock('../patient-notes/visit-main-diagnosis.resource', () => ({
  collectVisitPrimaryConceptUuids: (visit: { diagnoses?: string[] } | null) => visit?.diagnoses ?? [],
  useActiveVisitWithEncounters: jest.fn(),
}));

jest.mock('./use-patient-chart-admission-status', () => ({
  usePatientChartAdmissionStatus: jest.fn(),
}));

const mockedUseConfig = useConfig as jest.Mock;
const mockedUseSession = useSession as jest.Mock;
const mockedUserHasAccess = userHasAccess as jest.Mock;
const mockedUsePatientChartStore = usePatientChartStore as jest.Mock;
const mockedLaunch = useLaunchWorkspaceRequiringVisit as jest.Mock;
const mockedUseActiveVisitWithEncounters = useActiveVisitWithEncounters as jest.Mock;
const mockedUseAdmissionStatus = usePatientChartAdmissionStatus as jest.Mock;

const patient = { id: 'patient-1' } as fhir.Patient;
const launchAdmissionRequestForm = jest.fn();

function mockStatus(overrides: Record<string, unknown> = {}) {
  mockedUseAdmissionStatus.mockReturnValue({
    activeVisit: { uuid: 'visit-1' },
    isValidatingVisit: false,
    isLoadingVisit: false,
    isLoadingEmrConfiguration: false,
    isLoadingAdmissionRequest: false,
    isPatientAdmitted: false,
    hasPendingAdmissionRequest: false,
    isDischarged: false,
    refresh: jest.fn(),
    ...overrides,
  });
}

describe('AdmitPatientOverflowMenuItem', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseConfig.mockReturnValue({
      admissionRequestFormUuid: 'form-1',
      admissionRequestFormName: 'Admission Request Form',
    });
    mockedUseSession.mockReturnValue({ user: { uuid: 'user-1' } });
    mockedUserHasAccess.mockReturnValue(true);
    mockedUsePatientChartStore.mockReturnValue({ visitContext: { uuid: 'visit-1' }, patient });
    mockedLaunch.mockReturnValue(launchAdmissionRequestForm);
    mockedUseActiveVisitWithEncounters.mockReturnValue({
      visitWithEncounters: { diagnoses: ['diagnosis-1'] },
      isLoading: false,
    });
    mockStatus();
  });

  it('opens the admission request form when the patient is not admitted', async () => {
    const user = userEvent.setup();
    render(<AdmitPatientOverflowMenuItem patient={patient} closeMenu={jest.fn()} />);

    await user.click(screen.getByRole('menuitem', { name: 'Admit Patient' }));

    expect(launchAdmissionRequestForm).toHaveBeenCalledWith(
      expect.objectContaining({ form: { uuid: 'form-1' } }),
      {},
      expect.objectContaining({ patientUuid: 'patient-1' }),
    );
  });

  it('disables admit when the patient is already admitted', async () => {
    const user = userEvent.setup();
    mockStatus({ isPatientAdmitted: true });
    render(<AdmitPatientOverflowMenuItem patient={patient} closeMenu={jest.fn()} />);

    const menuItem = screen.getByRole('menuitem', { name: 'Admit Patient' });
    expect(menuItem).toBeDisabled();
    expect(screen.getByTitle('This patient is already admitted')).toBeInTheDocument();

    await user.click(menuItem);
    expect(launchAdmissionRequestForm).not.toHaveBeenCalled();
  });

  it('disables admit when an admission request is already pending', () => {
    mockStatus({ hasPendingAdmissionRequest: true });
    render(<AdmitPatientOverflowMenuItem patient={patient} closeMenu={jest.fn()} />);

    expect(screen.getByRole('menuitem', { name: 'Admit Patient' })).toBeDisabled();
    expect(screen.getByTitle('An admission request is already pending for this patient')).toBeInTheDocument();
  });

  it('keeps the primary diagnosis requirement when the patient is not admitted', () => {
    mockedUseActiveVisitWithEncounters.mockReturnValue({
      visitWithEncounters: { diagnoses: [] },
      isLoading: false,
    });
    render(<AdmitPatientOverflowMenuItem patient={patient} closeMenu={jest.fn()} />);

    expect(screen.getByRole('menuitem', { name: 'Admit Patient' })).toBeDisabled();
    expect(
      screen.getByTitle('A primary diagnosis must be set on the current visit before admitting a patient'),
    ).toBeInTheDocument();
  });

  it('hides the action when the user cannot view the ward', () => {
    mockedUserHasAccess.mockReturnValue(false);
    const { container } = render(<AdmitPatientOverflowMenuItem patient={patient} />);

    expect(container).toBeEmptyDOMElement();
    expect(showSnackbar).not.toHaveBeenCalled();
  });
});
