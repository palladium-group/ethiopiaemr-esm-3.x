import useSWR from 'swr';
import { openmrsFetch, restBaseUrl, useConfig, useSession } from '@openmrs/esm-framework';
import type { ClinicalWorkflowConfig } from '../config-schema';

export interface AutoGenerationOption {
  uuid: string;
  identifierType?: { uuid: string } | null;
  source?: { uuid: string; display?: string } | null;
  location?: { uuid: string } | null;
  automaticGenerationEnabled?: boolean;
}

export interface IdentifierSourceDetails {
  uuid: string;
  name?: string;
  display?: string;
  firstIdentifierBase?: string | null;
  nextSequenceValue?: number | null;
  identifierType?: { uuid: string } | null;
}

export interface ResolvedIdentifierConfig {
  identifierTypeUuid: string;
  identifierSourceUuid: string;
  sourceDetails: IdentifierSourceDetails | null;
  isSequenceUninitialized: boolean;
  isMissingAutoGenerationOption: boolean;
}

/**
 * Selects the active auto-generation option for an identifier type,
 * preferring `locationUuid` over global (`location == null`) over first match.
 */
export function selectAutoGenerationOption(
  options: AutoGenerationOption[],
  identifierTypeUuid: string,
  locationUuid?: string,
): AutoGenerationOption | undefined {
  const candidates = options.filter(
    (option) =>
      option.automaticGenerationEnabled !== false &&
      Boolean(option.source?.uuid) &&
      option.identifierType?.uuid === identifierTypeUuid,
  );

  return (
    (locationUuid ? candidates.find((option) => option.location?.uuid === locationUuid) : undefined) ??
    candidates.find((option) => !option.location?.uuid) ??
    candidates[0]
  );
}

/**
 * Matches OpenMRS idgen's SequentialIdentifierGenerator.isInitialized():
 * uninitialized sources default to nextSequenceValue = -1 (or null/<= 0)
 * until the first identifier is generated, which advances nextSequenceValue >= 1.
 */
export function isSequentialSourceUninitialized(source?: IdentifierSourceDetails | null): boolean {
  return (
    Boolean(String(source?.firstIdentifierBase ?? '').trim()) &&
    (source?.nextSequenceValue == null || source.nextSequenceValue <= 0)
  );
}

export async function fetchActiveIdentifierSourceUuid(
  identifierTypeUuid: string,
  locationUuid?: string,
): Promise<{ sourceUuid: string; missingOption: boolean }> {
  if (!identifierTypeUuid) {
    return { sourceUuid: '', missingOption: true };
  }

  const optionsRes = await openmrsFetch<{ results?: AutoGenerationOption[] }>(
    `${restBaseUrl}/idgen/autogenerationoption?v=full`,
  );
  const selectedOption = selectAutoGenerationOption(optionsRes?.data?.results ?? [], identifierTypeUuid, locationUuid);
  const sourceUuid = selectedOption?.source?.uuid ?? '';
  return { sourceUuid, missingOption: !sourceUuid };
}

export async function fetchIdentifierSourceDetails(sourceUuid: string): Promise<IdentifierSourceDetails | null> {
  if (!sourceUuid?.trim()) {
    return null;
  }

  try {
    const response = await openmrsFetch<IdentifierSourceDetails>(
      `${restBaseUrl}/idgen/identifiersource/${encodeURIComponent(sourceUuid.trim())}?v=full`,
    );
    return response?.data ?? null;
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('[Identifier Config] Failed to fetch identifier source details:', error);
    return null;
  }
}

export async function resolveDefaultIdentifierConfig(params: {
  defaultIdentifierTypeUuidOverride?: string;
  identifierSourceUuidOverride?: string;
  locationUuid?: string;
}): Promise<ResolvedIdentifierConfig> {
  const identifierTypeUuid = params.defaultIdentifierTypeUuidOverride?.trim() ?? '';
  const trimmedSourceOverride = params.identifierSourceUuidOverride?.trim() ?? '';

  let identifierSourceUuid = trimmedSourceOverride;
  let isMissingAutoGenerationOption = false;

  if (!identifierSourceUuid) {
    const resolved = await fetchActiveIdentifierSourceUuid(identifierTypeUuid, params.locationUuid);
    identifierSourceUuid = resolved.sourceUuid;
    isMissingAutoGenerationOption = resolved.missingOption;
  }

  const sourceDetails = identifierSourceUuid ? await fetchIdentifierSourceDetails(identifierSourceUuid) : null;

  return {
    identifierTypeUuid: identifierTypeUuid || sourceDetails?.identifierType?.uuid || '',
    identifierSourceUuid,
    sourceDetails,
    isSequenceUninitialized: isSequentialSourceUninitialized(sourceDetails),
    isMissingAutoGenerationOption,
  };
}

export function useDefaultIdentifierConfig() {
  const { identifierSourceUuid, defaultIdentifierTypeUuid } = useConfig<ClinicalWorkflowConfig>();
  const locationUuid = useSession()?.sessionLocation?.uuid;

  const { data, error, isLoading, mutate } = useSWR<ResolvedIdentifierConfig>(
    [
      'clinical-workflow-default-identifier-config',
      defaultIdentifierTypeUuid ?? '',
      identifierSourceUuid ?? '',
      locationUuid ?? '',
    ],
    () =>
      resolveDefaultIdentifierConfig({
        defaultIdentifierTypeUuidOverride: defaultIdentifierTypeUuid,
        identifierSourceUuidOverride: identifierSourceUuid,
        locationUuid,
      }),
  );

  return {
    identifierConfig: data,
    isLoading,
    error,
    mutate,
  };
}
