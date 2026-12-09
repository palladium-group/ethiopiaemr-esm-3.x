/** Nurse confirmation and billing attributes still live on the clinical workflow app. */
export const clinicalWorkflowModuleName = '@palladium-ethiopia/esm-clinical-workflow-app';

export interface ClinicalWardConfigSlice {
  nurseDischargeConfirmationEncounterTypeUuid: string;
  billingVisitAttributeTypes: {
    paymentMethod: string;
  };
}
