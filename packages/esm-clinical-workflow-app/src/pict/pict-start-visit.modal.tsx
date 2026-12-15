import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, InlineLoading, InlineNotification, ModalBody, ModalFooter, ModalHeader } from '@carbon/react';

interface PictStartVisitModalProps {
  patientName: string;
  closeModal: () => void;
  /** Starts the visit and opens the PICT form; rejects when the visit could not be started. */
  onStartVisit: () => Promise<void>;
}

/** Asked when the PICT form is opened for a patient with no active visit (e.g. a retest patient who skipped triage). */
const PictStartVisitModal: React.FC<PictStartVisitModalProps> = ({ patientName, closeModal, onStartVisit }) => {
  const { t } = useTranslation();
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string>();

  const handleStartVisit = async () => {
    setIsStarting(true);
    setError(undefined);
    try {
      await onStartVisit();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setIsStarting(false);
    }
  };

  return (
    <>
      <ModalHeader closeModal={closeModal} title={t('pictStartVisitTitle', 'Start a visit?')} />
      <ModalBody>
        <p>
          {t(
            'pictStartVisitMessage',
            '{{name}} has no active visit. Start an outpatient visit and open the PICT form?',
            { name: patientName },
          )}
        </p>
        {error && (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title={t('pictStartVisitFailed', 'The visit could not be started')}
            subtitle={error}
          />
        )}
      </ModalBody>
      <ModalFooter>
        <Button kind="secondary" onClick={closeModal} disabled={isStarting}>
          {t('cancel', 'Cancel')}
        </Button>
        <Button kind="primary" onClick={handleStartVisit} disabled={isStarting}>
          {isStarting ? (
            <InlineLoading description={t('pictStartingVisit', 'Starting visit...')} />
          ) : (
            t('pictStartVisit', 'Start visit')
          )}
        </Button>
      </ModalFooter>
    </>
  );
};

export default PictStartVisitModal;
