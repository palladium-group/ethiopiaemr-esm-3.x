import { getGlobalStore } from '@openmrs/esm-framework';
import { moduleName } from '../constants';

const BOOKING_FORM_COMPONENT = 'appointmentsFormWorkspace';

/** Workspace names the community appointments app uses for this form. */
const BOOKING_WORKSPACE_NAMES = ['appointments-form-workspace', 'patient-chart-appointments-form-workspace'] as const;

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

    for (const name of BOOKING_WORKSPACE_NAMES) {
      const current = next[name];

      if (!current) {
        continue;
      }

      if (current.moduleName === moduleName && current.component === BOOKING_FORM_COMPONENT) {
        continue;
      }

      next[name] = {
        ...current,
        name,
        component: BOOKING_FORM_COMPONENT,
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
