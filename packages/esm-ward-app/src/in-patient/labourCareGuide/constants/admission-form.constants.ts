import { LCG_ADMISSION_LABOUR_ONSET_CONCEPT } from '../types/concept-uuids.constants';

export const LCG_LABOUR_ONSET_CODE = {
  spontaneous: 'spontaneous',
  induction: 'induction',
  preLabourCsection: 'preLabourCsection',
} as const;

export type LcgLabourOnsetCode = (typeof LCG_LABOUR_ONSET_CODE)[keyof typeof LCG_LABOUR_ONSET_CODE];

export const LCG_ADMISSION_RISK_FACTOR_CODE = {
  chronicHypertension: 'chronicHypertension',
  preEclampsia: 'preEclampsia',
  advancedAge: 'advancedAge',
  adolescentPregnancy: 'adolescentPregnancy',
  pretermLabour: 'pretermLabour',
  multipleGestation: 'multipleGestation',
  colonization: 'colonization',
  other: 'other',
  none: 'none',
} as const;

export type LcgAdmissionRiskFactorCode =
  (typeof LCG_ADMISSION_RISK_FACTOR_CODE)[keyof typeof LCG_ADMISSION_RISK_FACTOR_CODE];

export const LCG_ADMISSION_DETAILS_EDIT_WINDOW_MINUTES = Number.POSITIVE_INFINITY;
export const LCG_ADMISSION_LABOUR_ONSET_CONCEPT_UUID = LCG_ADMISSION_LABOUR_ONSET_CONCEPT;
