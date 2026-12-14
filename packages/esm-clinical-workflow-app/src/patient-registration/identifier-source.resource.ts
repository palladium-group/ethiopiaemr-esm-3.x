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
 * matching only `locationUuid` or a global (`location == null`) option.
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
    candidates.find((option) => !option.location?.uuid)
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

export async function resolveDefaultIdentifierConfig(params: {
  defaultIdentifierTypeUuidOverride?: string;
  identifierSourceUuidOverride?: string;
  locationUuid?: string;
  allowUnverifiedFallback?: boolean;
}): Promise<ResolvedIdentifierConfig> {
  const identifierTypeUuid = params.defaultIdentifierTypeUuidOverride?.trim() ?? '';
  let identifierSourceUuid = params.identifierSourceUuidOverride?.trim() ?? '';
  let isMissingAutoGenerationOption = false;

  if (!identifierSourceUuid) {
    if (identifierTypeUuid) {
      const optionsRes = await openmrsFetch<{ results?: AutoGenerationOption[] }>(
        `${restBaseUrl}/idgen/autogenerationoption?v=full`,
      );
      identifierSourceUuid =
        selectAutoGenerationOption(optionsRes?.data?.results ?? [], identifierTypeUuid, params.locationUuid)?.source
          ?.uuid ?? '';
    }
    isMissingAutoGenerationOption = !identifierSourceUuid;
  }

  let sourceDetails: IdentifierSourceDetails | null = null;
  if (identifierSourceUuid) {
    try {
      const response = await openmrsFetch<IdentifierSourceDetails>(
        `${restBaseUrl}/idgen/identifiersource/${encodeURIComponent(identifierSourceUuid)}?v=full`,
      );
      if (!response?.data) {
        throw new Error('Identifier source details response was empty');
      }
      sourceDetails = response.data;
    } catch (error) {
      if (!params.allowUnverifiedFallback) {
        throw error;
      }
    }
  }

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

  const { data, error, isLoading, isValidating, mutate } = useSWR<ResolvedIdentifierConfig>(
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
    isValidating,
    error,
    mutate,
  };
}
