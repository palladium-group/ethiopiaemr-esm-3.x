import React, { useCallback, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useSWRConfig } from 'swr';
import { z } from 'zod';
import {
  Button,
  ButtonSet,
  DatePicker,
  DatePickerInput,
  Form,
  InlineNotification,
  Stack,
  TextInput,
} from '@carbon/react';
import {
  restBaseUrl,
  showSnackbar,
  useAppContext,
  Workspace2,
  type Workspace2DefinitionProps,
} from '@openmrs/esm-framework';
import { useAdmissionLocation } from '../../hooks/useAdmissionLocation';
import useWardLocation from '../../hooks/useWardLocation';
import BedSelector from '../bed-swap/bed-selector.component';
import type { WardPatient, WardViewContext } from '../admitted-patients/ward.types';
import type { WardPatient as KenyaWardPatient } from '../../types';
import WardPatientWorkspaceBanner from '../../ward-workspace/patient-banner/patient-banner.component';
import { admitToInpatient, AdmitToInpatientError } from './admit-to-inpatient.resource';
import { buildAdmissionDatetime, resolveSourceVisitUuid, resolveWardPatientVisit } from './resolve-admission-context';
import styles from '../bed-swap/bed-swap-form.scss';

const EthiopiaAdmitPatientFormWorkspace: React.FC<Workspace2DefinitionProps<{ wardPatient: WardPatient }>> = ({
  workspaceProps,
  closeWorkspace,
}) => {
  const wardPatient = workspaceProps?.wardPatient;
  const { patient, visit } = wardPatient ?? {};
  const sourceVisit = resolveWardPatientVisit(wardPatient) ?? visit;
  const { t } = useTranslation();
  const requestedWardUuid = wardPatient?.inpatientRequest?.dispositionLocation?.uuid;
  const { location, isLoadingLocation, errorFetchingLocation } = useWardLocation(requestedWardUuid);
  const { admissionLocation, isLoading: isLoadingRequestedBeds } = useAdmissionLocation(
    undefined,
    requestedWardUuid ?? null,
  );
  const { wardPatientGroupDetails } = useAppContext<WardViewContext>('ward-view-context') ?? {};
  const { mutate: globalMutate } = useSWRConfig();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showErrorNotifications, setShowErrorNotifications] = useState(false);

  const beds = useMemo(
    () => (requestedWardUuid ? admissionLocation?.bedLayouts ?? [] : wardPatientGroupDetails?.bedLayouts ?? []),
    [admissionLocation?.bedLayouts, requestedWardUuid, wardPatientGroupDetails?.bedLayouts],
  );
  const isLoadingBeds =
    (requestedWardUuid ? isLoadingRequestedBeds : wardPatientGroupDetails?.isLoading) || isLoadingLocation;

  const zodSchema = useMemo(
    () =>
      z.object({
        admissionDate: z.date({ coerce: true }),
        bedId: z.number().optional(),
      }),
    [],
  );

  type FormValues = z.infer<typeof zodSchema>;

  const {
    control,
    handleSubmit,
    watch,
    formState: { errors, isDirty },
  } = useForm<FormValues>({
    defaultValues: { admissionDate: new Date() },
    resolver: zodResolver(zodSchema),
  });

  const selectedBedId = watch('bedId');
  const selectedBed = useMemo(() => beds.find((bed) => bed.bedId === selectedBedId), [beds, selectedBedId]);

  const invalidateAdmissionCaches = useCallback(async () => {
    await globalMutate(
      (key) =>
        typeof key === 'string' &&
        (key.startsWith(`${restBaseUrl}/visit`) ||
          key.includes('/emrapi/inpatient/') ||
          key.includes('/beds') ||
          key.includes('/admissionLocation')),
    );
  }, [globalMutate]);

  const onSubmit = async (values: FormValues) => {
    if (!patient?.uuid) {
      return;
    }

    if (!location?.uuid) {
      showSnackbar({
        kind: 'error',
        title: t('errorCreatingEncounter', 'Failed to admit patient'),
        subtitle: t('wardLocationRequired', 'Ward location is required'),
      });
      return;
    }

    setShowErrorNotifications(false);
    setIsSubmitting(true);

    try {
      const sourceVisitUuid = await resolveSourceVisitUuid(wardPatient, patient.uuid);

      if (!sourceVisitUuid) {
        showSnackbar({
          kind: 'error',
          title: t('errorCreatingEncounter', 'Failed to admit patient'),
          subtitle: t(
            'activeVisitRequiredForAdmission',
            'No active visit was found for this patient. The OPD visit must be open before admission.',
          ),
        });
        return;
      }

      await admitToInpatient({
        patientUuid: patient.uuid,
        wardLocationUuid: location.uuid,
        sourceVisitUuid,
        admissionDatetime: buildAdmissionDatetime(values.admissionDate, sourceVisit?.startDatetime),
        bedId: values.bedId,
      });

      await invalidateAdmissionCaches();
      wardPatientGroupDetails?.mutate?.();

      if (selectedBed) {
        showSnackbar({
          kind: 'success',
          title: t('patientAdmittedSuccessfully', 'Patient admitted successfully'),
          subtitle: t(
            'patientAdmittedSuccessfullySubtitle',
            '{{patientName}} has been successfully admitted and assigned to bed {{bedNumber}}',
            {
              patientName: patient.person?.preferredName?.display ?? patient.person?.display,
              bedNumber: selectedBed.bedNumber,
            },
          ),
        });
      } else {
        showSnackbar({
          kind: 'success',
          title: t('patientAdmittedSuccessfully', 'Patient admitted successfully'),
          subtitle: t('patientAdmittedWoBed', 'Patient admitted successfully to {{location}}', {
            location: location.display,
          }),
        });
      }

      closeWorkspace({ discardUnsavedChanges: true });
    } catch (error) {
      const subtitle =
        error instanceof AdmitToInpatientError
          ? error.message
          : error instanceof Error
          ? error.message
          : t('unknownError', 'An unknown error occurred');

      showSnackbar({
        kind: 'error',
        title: t('errorCreatingEncounter', 'Failed to admit patient'),
        subtitle,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const onError = useCallback(() => {
    setShowErrorNotifications(true);
    setIsSubmitting(false);
  }, []);

  if (!wardPatient?.patient) {
    return (
      <Workspace2 title={t('admitPatient', 'Admit patient')}>
        <InlineNotification
          kind="error"
          lowContrast
          hideCloseButton
          title={t('errorCreatingEncounter', 'Failed to admit patient')}
          subtitle={t('patientNotFound', 'Patient not found')}
        />
      </Workspace2>
    );
  }

  return (
    <Workspace2 title={t('admitPatient', 'Admit patient')} hasUnsavedChanges={isDirty}>
      <Form className={`${styles.formContainer} ${styles.workspaceContent}`} onSubmit={handleSubmit(onSubmit, onError)}>
        <Stack gap={5}>
          <WardPatientWorkspaceBanner wardPatient={wardPatient as unknown as KenyaWardPatient} />

          {errorFetchingLocation ? (
            <InlineNotification
              kind="error"
              title={t('somePartsOfTheFormDidntLoad', "Some parts of the form didn't load")}
              subtitle={t(
                'fetchingWardLocationFailed',
                'Fetching ward location failed. Try refreshing the page or contact your system administrator.',
              )}
              lowContrast
              hideCloseButton
            />
          ) : null}

          <div className={styles.fullWidthField}>
            <Controller
              control={control}
              name="admissionDate"
              render={({ field: { onChange, value }, fieldState: { error } }) => (
                <DatePicker
                  value={value}
                  datePickerType="single"
                  onChange={([date]) => onChange(date)}
                  maxDate={new Date().toISOString()}>
                  <DatePickerInput
                    id="admission-date"
                    labelText={t('admissionDate', 'Admission Date')}
                    placeholder="mm/dd/yyyy"
                    invalid={!!error?.message}
                    invalidText={error?.message}
                  />
                </DatePicker>
              )}
            />
          </div>

          <div>
            <Controller
              control={control}
              name="bedId"
              render={({ field: { onChange, value }, fieldState: { error } }) => (
                <BedSelector
                  beds={beds}
                  isLoadingBeds={isLoadingBeds}
                  currentPatient={wardPatient.patient}
                  selectedBedId={value}
                  error={error}
                  onChange={onChange}
                />
              )}
            />
          </div>

          <div className={styles.fullWidthField}>
            <TextInput
              id="bed-type"
              readOnly
              labelText={t('bedType', 'Bed type')}
              value={selectedBed?.bedType?.displayName ?? selectedBed?.bedType?.name ?? ''}
              placeholder={t('notConfigured', 'Bed type not configured')}
            />
          </div>

          {showErrorNotifications ? (
            <div className={styles.notifications}>
              {Object.values(errors).map((error) => (
                <InlineNotification key={error.message} kind="error" lowContrast subtitle={error.message} />
              ))}
            </div>
          ) : null}
        </Stack>

        <ButtonSet className={styles.buttonSet}>
          <Button size="xl" kind="secondary" onClick={() => closeWorkspace({ discardUnsavedChanges: true })}>
            {t('cancel', 'Cancel')}
          </Button>
          <Button type="submit" size="xl" disabled={isSubmitting || isLoadingBeds || !!errorFetchingLocation}>
            {!isSubmitting ? t('admit', 'Admit') : t('admitting', 'Admitting...')}
          </Button>
        </ButtonSet>
      </Form>
    </Workspace2>
  );
};

export default EthiopiaAdmitPatientFormWorkspace;
