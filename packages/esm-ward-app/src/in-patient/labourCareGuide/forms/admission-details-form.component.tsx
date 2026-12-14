import React from 'react';
import { useTranslation } from 'react-i18next';
import { useForm, Controller } from 'react-hook-form';
import {
  Modal,
  Grid,
  Column,
  Select,
  SelectItem,
  DatePicker,
  DatePickerInput,
  InlineNotification,
  MultiSelect,
  NumberInput,
  TextInput,
} from '@carbon/react';
import styles from '../partography-data-form.scss';
import { saveAdmissionDetails } from '../resources/admission-details.resource';
import { LCG_ADMISSION_RISK_FACTOR_CODE, LCG_LABOUR_ONSET_CODE } from '../constants/admission-form.constants';

export type AdmissionDetailsFormData = {
  labourOnset: string;
  activeLabourDiagnosisDate: string;
  cervicalDilatation: number | '';
  riskFactors: string[];
  riskFactorOtherText: string;
  rupturedMembranes: string;
  rupturedMembranesDate: string;
  rupturedMembranesTime: string;
};

export type AdmissionDetailsFormProps = {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: AdmissionDetailsFormData) => void;
  initialValues?: Partial<AdmissionDetailsFormData> | null;
  editMode?: boolean;
  riskFactorsOnly?: boolean;
  patient?: {
    uuid: string;
    name: string;
    gender: string;
    age?: string | number;
    birthDate?: string;
  };
};

const defaultValues: AdmissionDetailsFormData = {
  labourOnset: '',
  activeLabourDiagnosisDate: '',
  cervicalDilatation: '',
  riskFactors: [],
  riskFactorOtherText: '',
  rupturedMembranes: 'no',
  rupturedMembranesDate: '',
  rupturedMembranesTime: '',
};

const resolvePatientAge = (patient?: AdmissionDetailsFormProps['patient']): number => {
  const ageFromPatient = Number(patient?.age);
  if (Number.isFinite(ageFromPatient)) {
    return ageFromPatient;
  }

  const birthDate = patient?.birthDate;
  if (!birthDate) {
    return NaN;
  }

  const birth = new Date(birthDate);
  if (Number.isNaN(birth.getTime())) {
    return NaN;
  }

  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const hasNotHadBirthdayYet =
    now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate());
  if (hasNotHadBirthdayYet) {
    age -= 1;
  }

  return age;
};

const AdmissionDetailsForm: React.FC<AdmissionDetailsFormProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialValues,
  editMode = false,
  riskFactorsOnly = false,
  patient,
}) => {
  const { t } = useTranslation();
  const [isSaving, setIsSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = React.useState(false);
  const lockNonRiskFields = editMode && riskFactorsOnly;

  const { control, handleSubmit, reset, watch, clearErrors, setError } = useForm<AdmissionDetailsFormData>({
    defaultValues,
  });

  const riskFactorsValue = watch('riskFactors');
  const hasOtherRiskFactor = (riskFactorsValue || []).includes(LCG_ADMISSION_RISK_FACTOR_CODE.other);
  const patientAge = React.useMemo(() => resolvePatientAge(patient), [patient]);
  const canSelectAdolescentPregnancy = Number.isFinite(patientAge) && patientAge >= 10 && patientAge <= 19;

  const riskFactorOptions = React.useMemo(
    () =>
      [
        {
          id: LCG_ADMISSION_RISK_FACTOR_CODE.chronicHypertension,
          text: t('chronicHypertension', 'Chronic hypertension'),
        },
        { id: LCG_ADMISSION_RISK_FACTOR_CODE.preEclampsia, text: t('preEclampsia', 'Pre-eclampsia') },
        { id: LCG_ADMISSION_RISK_FACTOR_CODE.advancedAge, text: t('advancedAge', "Woman's advanced age") },
        {
          id: LCG_ADMISSION_RISK_FACTOR_CODE.adolescentPregnancy,
          text: t('adolescentPregnancy', 'Adolescent pregnancy'),
        },
        { id: LCG_ADMISSION_RISK_FACTOR_CODE.multipleGestation, text: t('multipleGestation', 'Multiple gestation') },
        { id: LCG_ADMISSION_RISK_FACTOR_CODE.colonization, text: t('colonization', 'Colonization') },
        { id: LCG_ADMISSION_RISK_FACTOR_CODE.other, text: t('other', 'Other') },
        { id: LCG_ADMISSION_RISK_FACTOR_CODE.none, text: t('none', 'None') },
      ].filter(
        (option) => option.id !== LCG_ADMISSION_RISK_FACTOR_CODE.adolescentPregnancy || canSelectAdolescentPregnancy,
      ),
    [canSelectAdolescentPregnancy, t],
  );

  React.useEffect(() => {
    if (isOpen) {
      reset({
        ...defaultValues,
        ...initialValues,
        riskFactors: Array.isArray(initialValues?.riskFactors) ? initialValues.riskFactors : defaultValues.riskFactors,
        riskFactorOtherText: initialValues?.riskFactorOtherText ?? defaultValues.riskFactorOtherText,
        rupturedMembranes: initialValues?.rupturedMembranes || defaultValues.rupturedMembranes,
      });
      clearErrors();
      setSaveError(null);
      setSaveSuccess(false);
    }
  }, [isOpen, initialValues, reset, clearErrors]);

  const handleFormSubmit = async (data: AdmissionDetailsFormData) => {
    setSaveError(null);
    setSaveSuccess(false);
    setIsSaving(true);
    try {
      const patientUuid = patient?.uuid;
      if (!patientUuid) {
        setSaveError(t('noPatient', 'Patient information is missing'));
        return;
      }

      const selectedRiskFactors = canSelectAdolescentPregnancy
        ? data.riskFactors || []
        : (data.riskFactors || []).filter(
            (riskFactor) => riskFactor !== LCG_ADMISSION_RISK_FACTOR_CODE.adolescentPregnancy,
          );

      if (selectedRiskFactors.length === 0) {
        setError('riskFactors', {
          type: 'manual',
          message: t('riskFactorsRequired', 'Select at least one risk factor (or None)'),
        });
        setSaveError(t('riskFactorsRequired', 'Select at least one risk factor (or None)'));
        return;
      }

      if (
        selectedRiskFactors.includes(LCG_ADMISSION_RISK_FACTOR_CODE.other) &&
        !String(data.riskFactorOtherText ?? '').trim()
      ) {
        setError('riskFactorOtherText', {
          type: 'manual',
          message: t('specifyOtherRiskFactorRequired', 'Please specify the other risk factor'),
        });
        setSaveError(t('specifyOtherRiskFactorRequired', 'Please specify the other risk factor'));
        return;
      }

      const payload: AdmissionDetailsFormData = {
        ...(lockNonRiskFields
          ? {
              labourOnset: initialValues?.labourOnset || data.labourOnset,
              activeLabourDiagnosisDate: initialValues?.activeLabourDiagnosisDate || data.activeLabourDiagnosisDate,
              cervicalDilatation:
                initialValues?.cervicalDilatation !== undefined && initialValues?.cervicalDilatation !== ''
                  ? initialValues.cervicalDilatation
                  : data.cervicalDilatation,
              rupturedMembranes: initialValues?.rupturedMembranes || data.rupturedMembranes || 'no',
            }
          : data),
        rupturedMembranesDate: '',
        rupturedMembranesTime: '',
        riskFactors: selectedRiskFactors,
        riskFactorOtherText: data.riskFactorOtherText,
      };

      const result = await saveAdmissionDetails(patientUuid, payload, t, {
        riskFactorsOnly: lockNonRiskFields,
      });
      if (!result.success) {
        setSaveError(result.message);
        return;
      }
      setSaveSuccess(true);
      onSubmit(payload);
      setTimeout(() => {
        setSaveSuccess(false);
        onClose();
      }, 1200);
    } catch (error) {
      setSaveError(t('saveError', 'Failed to save data'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onRequestClose={onClose}
      modalHeading={
        editMode ? t('editAdmissionDetails', 'Edit Admission Details') : t('admissionDetails', 'Admission Details')
      }
      primaryButtonText={isSaving ? t('saving', 'Saving...') : t('save', 'Save')}
      primaryButtonDisabled={isSaving}
      secondaryButtonText={t('cancel', 'Cancel')}
      onRequestSubmit={handleSubmit(handleFormSubmit)}
      onSecondarySubmit={onClose}
      className={styles.cervixModal}
      size="md">
      {saveSuccess && (
        <InlineNotification kind="success" title={t('saveSuccess', 'Data saved successfully')} hideCloseButton />
      )}
      {saveError && (
        <InlineNotification
          kind="error"
          title={t('saveError', 'Error saving data')}
          subtitle={saveError}
          onCloseButtonClick={() => setSaveError(null)}
        />
      )}
      {editMode && riskFactorsOnly ? (
        <InlineNotification
          kind="info"
          lowContrast
          hideCloseButton
          title={t(
            'riskFactorEditOnly',
            'You can update risk factors here. Other admission details stay as originally recorded.',
          )}
        />
      ) : null}

      <Grid className={styles.formGrid} style={{ overflow: 'visible' }}>
        <Column lg={8} md={4} sm={4}>
          <div className={styles.formField}>
            <Controller
              name="labourOnset"
              control={control}
              rules={{
                validate: (value) => {
                  if (lockNonRiskFields) {
                    return true;
                  }
                  return value ? true : t('labourOnsetRequired', 'Labour onset is required');
                },
              }}
              render={({ field, fieldState }) => (
                <Select
                  id="labour-onset"
                  labelText={t('labourOnset', 'Labour Onset *')}
                  {...field}
                  disabled={lockNonRiskFields}
                  invalid={!!fieldState.error}
                  invalidText={fieldState.error?.message}>
                  <SelectItem value="" text={t('selectOption', 'Select option')} />
                  <SelectItem value={LCG_LABOUR_ONSET_CODE.spontaneous} text={t('spontaneous', 'Spontaneous')} />
                  <SelectItem value={LCG_LABOUR_ONSET_CODE.induction} text={t('induction', 'Induction')} />
                  <SelectItem
                    value={LCG_LABOUR_ONSET_CODE.preLabourCsection}
                    text={t('preLabourCsection', 'Pre-labour C-section')}
                  />
                </Select>
              )}
            />
          </div>
        </Column>

        <Column lg={8} md={4} sm={4}>
          <div className={styles.formField}>
            <Controller
              name="activeLabourDiagnosisDate"
              control={control}
              rules={{
                validate: (value) => {
                  if (lockNonRiskFields) {
                    return true;
                  }
                  return value ? true : t('dateRequired', 'Date is required');
                },
              }}
              render={({ field, fieldState }) => (
                <DatePicker
                  datePickerType="single"
                  dateFormat="Y-m-d"
                  value={field.value || undefined}
                  onChange={([date]) => {
                    if (lockNonRiskFields) {
                      return;
                    }
                    field.onChange(date?.toISOString().split('T')[0]);
                  }}>
                  <DatePickerInput
                    id="diagnosis-date"
                    placeholder="YYYY-MM-DD"
                    labelText={t('activeLabourDate', 'Diagnosis Date *')}
                    disabled={lockNonRiskFields}
                    invalid={!!fieldState.error}
                    invalidText={fieldState.error?.message}
                  />
                </DatePicker>
              )}
            />
          </div>
        </Column>

        <Column lg={8} md={4} sm={4}>
          <div className={styles.formField}>
            <Controller
              name="cervicalDilatation"
              control={control}
              rules={{
                validate: (value) => {
                  if (lockNonRiskFields) {
                    return true;
                  }
                  if (value === '' || value === null || value === undefined) {
                    return t('cervicalDilatationRequired', 'Cervical dilatation at admission is required');
                  }
                  const numericValue = Number(value);
                  if (!Number.isFinite(numericValue) || numericValue < 0 || numericValue > 10) {
                    return t('cervicalDilatationRange', 'Cervical dilatation must be between 0 and 10 cm');
                  }
                  return true;
                },
              }}
              render={({ field, fieldState }) => (
                <NumberInput
                  id="admission-cervical-dilatation"
                  label={t('cervicalDilatationAtAdmission', 'Cervical Dilatation at Admission (cm) *')}
                  helperText={t(
                    'cervicalDilatationAdmissionHelp',
                    'Record admission findings before opening the Labour Care Guide stage. 10 cm opens Second Stage directly.',
                  )}
                  min={0}
                  max={10}
                  step={1}
                  value={field.value}
                  disabled={lockNonRiskFields}
                  invalid={!!fieldState.error}
                  invalidText={fieldState.error?.message}
                  onChange={(_event, { value }) => {
                    if (lockNonRiskFields) {
                      return;
                    }
                    const nextValue = String(value ?? '');
                    field.onChange(nextValue === '' ? '' : Number(nextValue));
                  }}
                />
              )}
            />
          </div>
        </Column>

        <Column lg={8} md={4} sm={4}>
          <div className={styles.formField}>
            <Controller
              name="riskFactors"
              control={control}
              rules={{
                validate: (value) =>
                  Array.isArray(value) && value.length > 0
                    ? true
                    : t('riskFactorsRequired', 'Select at least one risk factor (or None)'),
              }}
              render={({ field, fieldState }) => (
                <MultiSelect
                  id="risk-factors"
                  label={t('selectRiskFactors', 'Select risk factors')}
                  titleText={t('riskFactors', 'Risk Factors')}
                  items={riskFactorOptions}
                  itemToString={(item) => item?.text || ''}
                  direction="bottom"
                  usePortal={true}
                  portalClassName="risk-factors-portal"
                  invalid={!!fieldState.error}
                  invalidText={fieldState.error?.message}
                  selectedItems={riskFactorOptions.filter((opt) => (field.value || []).includes(opt.id))}
                  onChange={({ selectedItems }) => {
                    const items = selectedItems ?? [];
                    const ids = items.map((item) => item.id);
                    const noneCode = LCG_ADMISSION_RISK_FACTOR_CODE.none;

                    if (ids.includes(noneCode) && !(field.value || []).includes(noneCode)) {
                      field.onChange([noneCode]);
                    } else {
                      field.onChange(ids.filter((id) => id !== noneCode));
                    }
                  }}
                />
              )}
            />
          </div>
        </Column>

        {hasOtherRiskFactor && (
          <Column lg={8} md={4} sm={4}>
            <div className={styles.formField}>
              <Controller
                name="riskFactorOtherText"
                control={control}
                render={({ field, fieldState }) => (
                  <TextInput
                    id="risk-factor-other"
                    labelText={t('specifyOtherRiskFactor', 'Specify Other')}
                    value={field.value ?? ''}
                    onChange={(event) => field.onChange(event.target.value)}
                    invalid={!!fieldState.error}
                    invalidText={fieldState.error?.message}
                  />
                )}
              />
            </div>
          </Column>
        )}

        <Column lg={8} md={4} sm={4}>
          <div className={styles.formField}>
            <Controller
              name="rupturedMembranes"
              control={control}
              render={({ field }) => (
                <Select
                  id="ruptured-membranes"
                  labelText={t('rupturedMembranes', 'Ruptured Membranes')}
                  {...field}
                  disabled={lockNonRiskFields}>
                  <SelectItem value="yes" text={t('yes', 'Yes')} />
                  <SelectItem value="no" text={t('no', 'No')} />
                  <SelectItem value="unknown" text={t('unknown', 'Unknown')} />
                  <SelectItem value="intact" text={t('intact', 'Intact')} />
                </Select>
              )}
            />
          </div>
        </Column>
      </Grid>
    </Modal>
  );
};

export default AdmissionDetailsForm;
