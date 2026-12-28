import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useConfig, useLayoutType, useSession, userHasAccess, type Visit } from '@openmrs/esm-framework';
import { useLaunchWorkspaceRequiringVisit, usePatientChartStore } from '@openmrs/esm-patient-common-lib';
import PathologyOrderWorkspace from './pathology-order.workspace';

jest.mock('@openmrs/esm-framework', () => ({
  showSnackbar: jest.fn(),
  useConfig: jest.fn(),
  useLayoutType: jest.fn(),
  useSession: jest.fn(),
  userHasAccess: jest.fn(),
  Workspace2: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@openmrs/esm-patient-common-lib', () => ({
  useLaunchWorkspaceRequiringVisit: jest.fn(),
  usePatientChartStore: jest.fn(),
}));

const mockedUseConfig = useConfig as jest.Mock;
const mockedUseLayoutType = useLayoutType as jest.Mock;
const mockedUseSession = useSession as jest.Mock;
const mockedUserHasAccess = userHasAccess as jest.Mock;
const mockedUseLaunch = useLaunchWorkspaceRequiringVisit as jest.Mock;
const mockedUsePatientChartStore = usePatientChartStore as jest.Mock;

const launchForm = jest.fn();
const chosenVisit = { uuid: 'visit-chosen', visitType: { uuid: 'outpatient' } } as Visit;

function renderWorkspace(visitContext?: Visit) {
  const props = { patientUuid: 'patient-1', visitContext };
  return render(
    <PathologyOrderWorkspace
      {...({ workspaceProps: props, groupProps: props, windowProps: {} } as unknown as React.ComponentProps<
        typeof PathologyOrderWorkspace
      >)}
    />,
  );
}

describe('Pathology orders workspace', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseConfig.mockReturnValue({
      careSettingUuid: 'care-setting',
      pathologyRequestForms: [
        { id: 'histo', label: 'Histopathology', formUuid: 'histo-form', sampleTypeConceptUuid: 'sample-type' },
      ],
    });
    mockedUseLayoutType.mockReturnValue('small-desktop');
    mockedUseSession.mockReturnValue({ user: { privileges: [], roles: [] }, currentProvider: { uuid: 'provider-1' } });
    mockedUserHasAccess.mockReturnValue(true);
    mockedUseLaunch.mockReturnValue(launchForm);
  });

  it('saves the request into the visit chosen in the patient chart after "Record Orders" was clicked', async () => {
    // "Record Orders" was clicked with no visit open: it passed no visit, then the
    // user picked one, which the patient chart now holds.
    mockedUsePatientChartStore.mockReturnValue({ visitContext: chosenVisit });
    renderWorkspace(undefined);

    await userEvent.click(screen.getByRole('button', { name: 'Histopathology' }));

    expect(mockedUsePatientChartStore).toHaveBeenCalledWith('patient-1');
    expect(launchForm).toHaveBeenCalledWith(
      expect.objectContaining({ form: expect.objectContaining({ uuid: 'histo-form', visitUuid: 'visit-chosen' }) }),
      expect.objectContaining({ visitContext: chosenVisit }),
      expect.objectContaining({ visitContext: chosenVisit }),
    );
  });

  it('uses the visit it was opened with when the patient chart has none', async () => {
    mockedUsePatientChartStore.mockReturnValue({ visitContext: null });
    const passedVisit = { uuid: 'visit-passed' } as Visit;
    renderWorkspace(passedVisit);

    await userEvent.click(screen.getByRole('button', { name: 'Histopathology' }));

    expect(launchForm).toHaveBeenCalledWith(
      expect.objectContaining({ form: expect.objectContaining({ visitUuid: 'visit-passed' }) }),
      expect.anything(),
      expect.anything(),
    );
  });
});
