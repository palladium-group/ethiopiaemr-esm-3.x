import { getGlobalStore } from '@openmrs/esm-framework';
import { moduleName } from '../constants';

/**
 * The appointments page passes patientUuid in workspace props.
 * The patient chart leaves workspace props empty and puts patientUuid in the chart group props.
 */
const BOOKING_WORKSPACES = [
  { name: 'appointments-form-workspace', component: 'appointmentsFormWorkspace' },
  { name: 'patient-chart-appointments-form-workspace', component: 'exportedAppointmentsFormWorkspace' },
] as const;

interface RegisteredWorkspace {
  name: string;
  component: string;
  moduleName: string;
  window?: string;
  [key: string]: unknown;
}

interface Workspace2StoreState {
  registeredWorkspacesByName?: Record<string, RegisteredWorkspace>;
}

/**
 * Replaces the community booking form with this module's copy.
 * The name stays the same, so existing launchers keep working.
 * Declaring the same name in routes.json throws and drops the registration.
 */
export function registerBookingWorkspaceOverride() {
  const workspace2Store = getGlobalStore<Workspace2StoreState>('workspace2');

  const enforceOverride = () => {
    const state = workspace2Store.getState();
    const registered = state.registeredWorkspacesByName ?? {};
    let changed = false;
    const next = { ...registered };

    for (const { name, component } of BOOKING_WORKSPACES) {
      const current = next[name];

      if (!current) {
        continue;
      }

      if (current.moduleName === moduleName && current.component === component) {
        continue;
      }

      next[name] = {
        ...current,
        name,
        component,
        moduleName,
      };
      changed = true;
    }

    if (changed) {
      workspace2Store.setState({ registeredWorkspacesByName: next });
    }
  };

  enforceOverride();
  workspace2Store.subscribe(enforceOverride);
}
