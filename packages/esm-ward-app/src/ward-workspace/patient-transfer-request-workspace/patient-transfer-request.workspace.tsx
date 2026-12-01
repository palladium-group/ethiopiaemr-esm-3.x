import React from 'react';
import { type Workspace2DefinitionProps } from '@openmrs/esm-framework';
import { type WardPatientWorkspaceProps } from '../../types';
import PatientAdmitOrTransferForm from '../patient-transfer-bed-swap/patient-admit-or-transfer-request-form.component';

interface PatientTransferRequestWorkspaceProps extends WardPatientWorkspaceProps {}

/**
 * This workspace is launched when the "Transfer elsewhere" / "Admit elsewhere"
 * button on a pending request patient card is clicked on
 */
const PatientTransferRequestWorkspace: React.FC<Workspace2DefinitionProps<PatientTransferRequestWorkspaceProps>> = (
  props,
) => {
  return <PatientAdmitOrTransferForm {...props} />;
};

export default PatientTransferRequestWorkspace;
