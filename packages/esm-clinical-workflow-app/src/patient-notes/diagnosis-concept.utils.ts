import type { ConceptMappingWithCode } from './diagnosis-code.utils';
import type { Concept } from './types';

export interface ConceptWithMappings extends Concept {
  mappings?: Array<ConceptMappingWithCode>;
}

export function conceptHasMappingToSource(concept: ConceptWithMappings, conceptSourceUuid: string): boolean {
  if (!conceptSourceUuid) {
    return false;
  }
  return (
    concept.mappings?.some((mapping) => mapping.conceptReferenceTerm?.conceptSource?.uuid === conceptSourceUuid) ??
    false
  );
}
