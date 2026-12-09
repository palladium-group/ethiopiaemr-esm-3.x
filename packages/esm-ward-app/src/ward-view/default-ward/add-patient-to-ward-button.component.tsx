import React, { useState } from 'react';
import { Button } from '@carbon/react';
import { Add } from '@carbon/react/icons';
import { launchWorkspace } from '@openmrs/esm-framework';
import { useTranslation } from 'react-i18next';
import { type CreateAdmissionEncounterWorkspaceProps } from '../../ward-workspace/create-admission-encounter/create-admission-encounter.workspace';

/**
 * Opens patient search, then the admission encounter workspace.
 * This is the ward-header form of the old hidden siderail button.
 */
const AddPatientToWardButton: React.FC = () => {
  const { t } = useTranslation();
  const [searchTerm, setSearchTerm] = useState('');

  const launchSearchWorkspace = () => {
    const workspaceProps = {
      initialQuery: searchTerm,
      nonNavigationSelectPatientAction: async (patientUuid: string) => {
        launchWorkspace<CreateAdmissionEncounterWorkspaceProps>('create-admission-encounter-workspace', {
          patientUuid,
          handleReturnToSearchList: launchSearchWorkspace,
        });
      },
      handleSearchTermUpdated: (value: string) => {
        setSearchTerm(value);
      },
    };

    launchWorkspace('patient-search-workspace', {
      ...workspaceProps,
      workspaceTitle: t('addPatientToWard', 'Add patient to ward'),
    });
  };

  return (
    <Button kind="tertiary" size="sm" renderIcon={Add} onClick={launchSearchWorkspace}>
      {t('addPatientToWard', 'Add Patient to Ward')}
    </Button>
  );
};

export default AddPatientToWardButton;
