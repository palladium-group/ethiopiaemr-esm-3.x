import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PatientRegistration from './patient.registration.workspace';
import { generateIdentifier, registerNewPatient } from './patient-registration.resource';
import { resolveDefaultIdentifierConfig, useDefaultIdentifierConfig } from './identifier-source.resource';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, defaultText: string, params?: Record<string, unknown>) => {
      if (!params) {
        return defaultText;
      }
      return Object.entries(params).reduce(
        (acc, [paramKey, paramValue]) => acc.replace(`{{${paramKey}}}`, String(paramValue)),
        defaultText,
      );
    },
  }),
}));

jest.mock('@openmrs/esm-framework', () => ({
  OpenmrsDatePicker: ({ labelText, onChange }: any) => (
    <input
      aria-label={labelText}
      type="text"
      onChange={(e) => onChange(e.target.value ? new Date(e.target.value) : null)}
    />
  ),
  ResponsiveWrapper: ({ children }: any) => <div>{children}</div>,
  showSnackbar: jest.fn(),
  generateOfflineUuid: () => 'OFFLINE+patient-uuid-1',
  useSession: () => ({ sessionLocation: { uuid: 'loc-1' } }),
  useConfig: () => ({
    identifierSourceUuid: '',
    defaultIdentifierTypeUuid: '',
    disabilityStatusAttributeTypeUuid: '',
    healthIdLookupUrl: '',
    healthIdIdentifierTypeUuid: '',
    mrnNumberLength: 6,
    mrnIdentifierTypeUuid: '',
    bloodTypeAttributeTypeUuid: '',
    phoneAttributeTypeUuid: '',
    emailAttributeTypeUuid: '',
    allergySeverityConceptUuids: { mild: 'm', moderate: 'mod', severe: 's' },
  }),
  useLayoutType: () => 'small-desktop',
}));

jest.mock('./useHealthIdLookup', () => ({
  useHealthIdLookup: () => ({
    patient: null,
    isLoading: false,
    isNotFound: false,
  }),
}));

jest.mock('./identifier-source.resource', () => ({
  resolveDefaultIdentifierConfig: jest.fn(),
  useDefaultIdentifierConfig: jest.fn(),
}));

jest.mock('./patient-registration.resource', () => ({
  ...jest.requireActual('./patient-registration.resource'),
  generateIdentifier: jest.fn(),
  registerNewPatient: jest.fn(),
}));

const mockedUseDefaultIdentifierConfig = useDefaultIdentifierConfig as jest.Mock;
const mockedResolveDefaultIdentifierConfig = resolveDefaultIdentifierConfig as jest.Mock;
const mockedGenerateIdentifier = generateIdentifier as jest.Mock;
const mockedRegisterNewPatient = registerNewPatient as jest.Mock;

describe('PatientRegistration pre-first-patient MRN confirmation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const uninitializedConfig = {
      identifierTypeUuid: 'dynamic-mrn-type',
      identifierSourceUuid: 'dynamic-mrn-source',
      sourceDetails: {
        uuid: 'dynamic-mrn-source',
        name: 'Tena EMR - Medical Record Number',
        firstIdentifierBase: '195000',
        nextSequenceValue: -1,
      },
      isSequenceUninitialized: true,
      isMissingAutoGenerationOption: false,
    };

    mockedUseDefaultIdentifierConfig.mockReturnValue({
      identifierConfig: uninitializedConfig,
      isLoading: false,
      error: undefined,
      mutate: jest.fn(),
    });
    mockedResolveDefaultIdentifierConfig.mockResolvedValue(uninitializedConfig);
    mockedGenerateIdentifier.mockResolvedValue({ data: { identifier: '195000' } });
    mockedRegisterNewPatient.mockResolvedValue({ data: { uuid: 'patient-uuid-1' } });
  });

  it('shows warning banner and requires confirmation before generating first MRN', async () => {
    const closeWorkspace = jest.fn();
    const closeWorkspaceWithSavedChanges = jest.fn();
    const onPatientRegistered = jest.fn();

    render(
      <PatientRegistration
        closeWorkspace={closeWorkspace}
        closeWorkspaceWithSavedChanges={closeWorkspaceWithSavedChanges}
        promptBeforeClosing={jest.fn()}
        setTitle={jest.fn()}
        onPatientRegistered={onPatientRegistered}
      />,
    );

    expect(screen.getByText('MRN sequence has not started yet')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Given Name'), { target: { value: 'Abebe' } });
    fireEvent.change(screen.getByLabelText("Father's Name"), { target: { value: 'Kebede' } });
    fireEvent.change(screen.getByLabelText("Grandfather's Name"), { target: { value: 'Tessema' } });

    fireEvent.click(screen.getByRole('combobox', { name: 'Select gender' }));
    fireEvent.click(screen.getByText('Male'));

    fireEvent.change(screen.getByLabelText('Select Date of Birth'), { target: { value: '1990-01-01' } });

    fireEvent.click(screen.getByRole('button', { name: 'Register Patient' }));

    await waitFor(() => {
      expect(screen.getByText('Confirm Initial MRN Start Number')).toBeInTheDocument();
    });

    // Identifier must NOT be generated before the user confirms.
    expect(mockedGenerateIdentifier).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Continue & Register Patient' }));

    await waitFor(() => {
      expect(mockedGenerateIdentifier).toHaveBeenCalledWith('dynamic-mrn-source');
      expect(mockedRegisterNewPatient).toHaveBeenCalled();
    });

    const payload = mockedRegisterNewPatient.mock.calls[0][0];
    expect(payload.identifiers[0]).toEqual(
      expect.objectContaining({
        identifier: '195000',
        identifierType: 'dynamic-mrn-type',
        preferred: true,
      }),
    );
    expect(closeWorkspaceWithSavedChanges).toHaveBeenCalled();
    expect(onPatientRegistered).toHaveBeenCalledWith('patient-uuid-1');
  });

  it('shows missing Auto-Generation Option warning when no active option is configured for MRN', () => {
    const missingOptionConfig = {
      identifierTypeUuid: 'dynamic-mrn-type',
      identifierSourceUuid: '',
      sourceDetails: null,
      isSequenceUninitialized: false,
      isMissingAutoGenerationOption: true,
    };
    mockedUseDefaultIdentifierConfig.mockReturnValue({
      identifierConfig: missingOptionConfig,
      isLoading: false,
      error: undefined,
      mutate: jest.fn(),
    });

    render(
      <PatientRegistration
        closeWorkspace={jest.fn()}
        closeWorkspaceWithSavedChanges={jest.fn()}
        promptBeforeClosing={jest.fn()}
        setTitle={jest.fn()}
      />,
    );

    expect(screen.getByText('MRN auto-generation option is not configured')).toBeInTheDocument();
  });
});
