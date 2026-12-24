import { getGlobalStore } from '@openmrs/esm-framework';
import { moduleName } from '../constants';
import { registerBookingWorkspaceOverride } from './register-booking-workspace-override';

jest.mock('@openmrs/esm-framework', () => ({
  getGlobalStore: jest.fn(),
}));

const mockedGetGlobalStore = getGlobalStore as jest.Mock;

describe('registerBookingWorkspaceOverride', () => {
  it('keeps the appointments page form and sends the chart form through the patient wrapper', () => {
    let state = {
      registeredWorkspacesByName: {
        'appointments-form-workspace': {
          name: 'appointments-form-workspace',
          component: 'appointmentsFormWorkspace',
          moduleName: '@openmrs/esm-appointments-app',
          window: 'appointments-window',
        },
        'patient-chart-appointments-form-workspace': {
          name: 'patient-chart-appointments-form-workspace',
          component: '@openmrs/esm-appointments-app#exportedAppointmentsFormWorkspace',
          moduleName: '@openmrs/esm-patient-chart-app',
          window: 'patient-chart-appointment-form',
        },
      },
    };

    mockedGetGlobalStore.mockReturnValue({
      getState: () => state,
      setState: (next: typeof state) => {
        state = { ...state, ...next };
      },
      subscribe: jest.fn(),
    });

    registerBookingWorkspaceOverride();

    expect(state.registeredWorkspacesByName['appointments-form-workspace']).toMatchObject({
      component: 'appointmentsFormWorkspace',
      moduleName,
      window: 'appointments-window',
    });
    expect(state.registeredWorkspacesByName['patient-chart-appointments-form-workspace']).toMatchObject({
      component: 'exportedAppointmentsFormWorkspace',
      moduleName,
      window: 'patient-chart-appointment-form',
    });
  });
});
