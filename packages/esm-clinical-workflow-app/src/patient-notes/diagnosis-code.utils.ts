/** REST representation fragment that brings in the mapping fields `getIcd11Code` reads. */
export const conceptMappingsRepresentation =
  'mappings:(conceptMapType:(display),conceptReferenceTerm:(code,conceptSource:(uuid)))';

export interface ConceptMappingWithCode {
  conceptMapType?: { display?: string };
  conceptReferenceTerm?: {
    code?: string;
    conceptSource?: { uuid?: string };
  };
}

/**
 * The concept's code in the given source (ICD-11-WHO). A SAME-AS mapping wins over looser ones
 * (e.g. NARROWER-THAN), so a broad concept never borrows a more specific code when it has its own.
 */
export function getIcd11Code(
  mappings: ReadonlyArray<ConceptMappingWithCode> | undefined,
  conceptSourceUuid: string,
): string | undefined {
  if (!mappings?.length || !conceptSourceUuid) {
    return undefined;
  }
  const inSource = mappings.filter(
    (mapping) =>
      mapping?.conceptReferenceTerm?.conceptSource?.uuid === conceptSourceUuid &&
      mapping.conceptReferenceTerm.code?.trim(),
  );
  const sameAs = inSource.find((mapping) => mapping.conceptMapType?.display?.toUpperCase() === 'SAME-AS');
  return (sameAs ?? inSource[0])?.conceptReferenceTerm?.code?.trim();
}

/** "1A90 Chancroid", or the name alone when there is no code. For plain-text places (titles, dropdowns). */
export function formatDiagnosisWithCode(display: string, code?: string): string {
  return code ? `${code} ${display}` : display;
}
