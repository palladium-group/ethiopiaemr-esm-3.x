import { detach, getExtensionNameFromId, getGlobalStore } from '@openmrs/esm-framework';

export const patientBannerTagsSlotName = 'patient-banner-tags-slot';
export const upstreamQueueStatusExtensionId = 'queue-patient-info-queue-entry-status';

interface ExtensionsInternalState {
  slots?: Record<string, { attachedIds?: string[] } | undefined>;
}

export function detachUpstreamQueueBannerStatus() {
  const attachedIds =
    getGlobalStore<ExtensionsInternalState>('extensionsInternal').getState()?.slots?.[patientBannerTagsSlotName]
      ?.attachedIds ?? [];

  for (const id of attachedIds) {
    if (getExtensionNameFromId(id) === upstreamQueueStatusExtensionId) {
      detach(patientBannerTagsSlotName, id);
    }
  }
}

/**
 * Detaches upstream `queue-patient-info-queue-entry-status` whenever it attaches
 * so only the privilege-gated shadow extension renders even if implementer config lacks `remove`.
 */
export function subscribePatientBannerTagsSlotSync() {
  detachUpstreamQueueBannerStatus();
  return getGlobalStore<ExtensionsInternalState>('extensionsInternal').subscribe(detachUpstreamQueueBannerStatus);
}
