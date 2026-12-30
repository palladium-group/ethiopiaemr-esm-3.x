import React from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  getGlobalStore,
  launchWorkspace2,
  showSnackbar,
  useConfig,
  useLayoutType,
  useSession,
  userHasAccess,
  type Visit,
} from '@openmrs/esm-framework';
import { useStartVisitIfNeeded } from '@openmrs/esm-patient-common-lib';
import PathologyOrderWorkspace from './pathology-order.workspace';

jest.mock('@openmrs/esm-framework', () => ({
  getGlobalStore: jest.fn(),
  launchWorkspace2: jest.fn(),
  showSnackbar: jest.fn(),
  useConfig: jest.fn(),
  useLayoutType: jest.fn(),
  useSession: jest.fn(),
  userHasAccess: jest.fn(),
  Workspace2: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@openmrs/esm-patient-common-lib', () => ({
  useStartVisitIfNeeded: jest.fn(),
}));

const mockedGetGlobalStore = getGlobalStore as jest.Mock;
const mockedLaunch = launchWorkspace2 as jest.Mock;
const mockedSnackbar = showSnackbar as jest.Mock;
const mockedUseStartVisitIfNeeded = useStartVisitIfNeeded as jest.Mock;

const visitA = { uuid: 'visit-a', visitType: { uuid: 'outpatient' } } as Visit;
const visitB = { uuid: 'visit-b', visitType: { uuid: 'outpatient' } } as Visit;

/** A stand-in for the patient chart's global store, which holds the chart's current visit. */
function fakeChartStore(visitContext: Visit | null) {
  let state = { patientUuid: 'patient-1', visitContext };
  const listeners = new Set<(s: typeof state) => void>();
  return {
    getState: () => state,
    subscribe: (listener: (s: typeof state) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setVisit(visit: Visit | null) {
      state = { ...state, visitContext: visit };
      listeners.forEach((l) => l(state));
    },
  };
}

function renderWorkspace(panelVisit?: Visit) {
  const props = { patientUuid: 'patient-1', visitContext: panelVisit };
  return render(
    <PathologyOrderWorkspace
      {...({ workspaceProps: props, groupProps: props, windowProps: {} } as unknown as React.ComponentProps<
        typeof PathologyOrderWorkspace
      >)}
    />,
  );
}

describe('Pathology orders workspace', () => {
  let chart: ReturnType<typeof fakeChartStore>;
  let startVisitIfNeeded: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    (useConfig as jest.Mock).mockReturnValue({
      careSettingUuid: 'care-setting',
      pathologyRequestForms: [
        { id: 'histo', label: 'Histopathology', formUuid: 'histo-form', sampleTypeConceptUuid: 'sample-type' },
      ],
    });
    (useLayoutType as jest.Mock).mockReturnValue('small-desktop');
    (useSession as jest.Mock).mockReturnValue({
      user: { privileges: [], roles: [] },
      currentProvider: { uuid: 'provider-1' },
    });
    (userHasAccess as jest.Mock).mockReturnValue(true);
    chart = fakeChartStore(null);
    mockedGetGlobalStore.mockImplementation((name: string) =>
      name === 'patient-chart-global-store' ? chart : undefined,
    );
    startVisitIfNeeded = jest.fn().mockResolvedValue(true);
    mockedUseStartVisitIfNeeded.mockReturnValue(startVisitIfNeeded);
  });

  it('saves the request into the visit open in the chart', async () => {
    chart.setVisit(visitA);
    renderWorkspace(undefined);

    await userEvent.click(screen.getByRole('button', { name: 'Histopathology' }));

    expect(mockedUseStartVisitIfNeeded).toHaveBeenCalledWith('patient-1');
    expect(mockedLaunch).toHaveBeenCalledWith(
      'special-order-form-entry-workspace',
      expect.objectContaining({ form: expect.objectContaining({ uuid: 'histo-form', visitUuid: 'visit-a' }) }),
      expect.objectContaining({ visitContext: visitA }),
      expect.objectContaining({ visitContext: visitA }),
    );
  });

  it('uses the visit picked after the service area was clicked, not the one the panel was opened with', async () => {
    // The panel was opened during visit A, which has since ended; the user starts visit B
    // when asked after clicking the service area.
    startVisitIfNeeded.mockImplementation(async () => {
      chart.setVisit(visitB);
      return true;
    });
    renderWorkspace(visitA);

    await userEvent.click(screen.getByRole('button', { name: 'Histopathology' }));

    expect(startVisitIfNeeded).toHaveBeenCalled();
    expect(mockedLaunch).toHaveBeenCalledWith(
      'special-order-form-entry-workspace',
      expect.objectContaining({ form: expect.objectContaining({ visitUuid: 'visit-b' }) }),
      expect.objectContaining({ visitContext: visitB }),
      expect.objectContaining({ visitContext: visitB }),
    );
  });

  it('waits for the chart to receive a visit that was just started', async () => {
    startVisitIfNeeded.mockImplementation(async () => {
      setTimeout(() => chart.setVisit(visitB), 50);
      return true;
    });
    renderWorkspace(undefined);

    await userEvent.click(screen.getByRole('button', { name: 'Histopathology' }));
    await act(() => new Promise((r) => setTimeout(r, 100)));

    expect(mockedLaunch).toHaveBeenCalledWith(
      'special-order-form-entry-workspace',
      expect.objectContaining({ form: expect.objectContaining({ visitUuid: 'visit-b' }) }),
      expect.anything(),
      expect.anything(),
    );
  });

  it('opens nothing when the user closes the visit prompt', async () => {
    startVisitIfNeeded.mockResolvedValue(false);
    renderWorkspace(visitA);

    await userEvent.click(screen.getByRole('button', { name: 'Histopathology' }));

    expect(mockedLaunch).not.toHaveBeenCalled();
  });

  it('shows an error instead of opening the form when there is still no visit', async () => {
    jest.useFakeTimers();
    try {
      renderWorkspace(visitA);
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

      await user.click(screen.getByRole('button', { name: 'Histopathology' }));
      await act(async () => {
        jest.advanceTimersByTime(6000);
      });

      expect(mockedLaunch).not.toHaveBeenCalled();
      expect(mockedSnackbar).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'error', subtitle: 'Start or choose a visit before ordering.' }),
      );
    } finally {
      jest.useRealTimers();
    }
  });
});
