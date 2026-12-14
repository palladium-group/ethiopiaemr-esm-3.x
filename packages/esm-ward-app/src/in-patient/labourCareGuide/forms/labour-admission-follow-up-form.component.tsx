import React from 'react';
import { useTranslation } from 'react-i18next';
import { useForm, Controller } from 'react-hook-form';
import {
  Modal,
  Grid,
  Column,
  Select,
  SelectItem,
  NumberInput,
  InlineNotification,
  DatePicker,
  DatePickerInput,
  MultiSelect,
  TextInput,
} from '@carbon/react';
import styles from '../partography-data-form.scss';
import { LCG_ADMISSION_RISK_FACTOR_CODE } from '../constants/admission-form.constants';
import {
  LCG_FOLLOW_UP_RISK_FACTOR_OPTIONS,
  LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS,
  LCG_MIN_CERVICAL_DILATATION_CM,
  LIQUOR_MECONIUM_CONCEPT_UUID,
} from '../constants/labour-admission-follow-up.constants';
import {
  saveLabourAdmissionFollowUp,
  type LabourAdmissionFollowUpFormData,
} from '../resources/labour-admission-follow-up.resource';
import { AdmissionDetailsTimePickerDropdown } from './form-scoped-time-pickers.component';

export type LabourAdmissionFollowUpMinimumValues = {
  cervicalDilatation?: number;
  lengthCm?: number;
  fetalStation?: number;
};

export type LabourAdmissionFollowUpFormProps = {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: LabourAdmissionFollowUpFormData) => void | Promise<void>;
  initialValues?: Partial<LabourAdmissionFollowUpFormData> | null;
  minimumValues?: LabourAdmissionFollowUpMinimumValues | null;
  patient?: {
    uuid: string;
    name?: string;
    age?: string | number;
    birthDate?: string;
  };
};

const FIELD_BOUNDS = {
  cervicalDilatation: { absoluteMin: 0, absoluteMax: 10, step: 1 },
  lengthCm: { absoluteMin: 0, absoluteMax: 5, step: 0.5 },
  fetalStation: { absoluteMin: -5, absoluteMax: 5, step: 1 },
} as const;

const toFiniteNumberOrNull = (value: number | string | '' | null | undefined): number | null => {
  if (value === '' || value === null || value === undefined) {
    return null;
  }
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : null;
};

const resolveFieldMinimum = (absoluteMin: number, previousValue: number | null | undefined): number => {
  if (previousValue === null || previousValue === undefined || !Number.isFinite(previousValue)) {
    return absoluteMin;
  }
  return Math.max(absoluteMin, previousValue);
};

const RUPTURED_YES_UUID =
  LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.ruptured.find((option) => option.labelKey === 'yes')?.value ?? '';

const defaultValues: LabourAdmissionFollowUpFormData = {
  cervicalDilatation: '',
  vaginalWall: '',
  cervixPosition: '',
  cervicalConsistency: '',
  lengthCm: '',
  fetalStation: '',
  fetalPosition: '',
  ruptured: '',
  rupturedDate: '',
  rupturedTime: '',
  liquor: '',
  meconiumGrade: '',
  caput: '',
  moulding: '',
  riskFactors: [],
  riskFactorOtherText: '',
};

const resolvePatientAge = (patient?: LabourAdmissionFollowUpFormProps['patient']): number => {
  if (!patient) {
    return Number.NaN;
  }
  const ageFromField = Number(patient.age);
  if (Number.isFinite(ageFromField)) {
    return ageFromField;
  }
  if (!patient.birthDate) {
    return Number.NaN;
  }
  const birthDate = new Date(patient.birthDate);
  if (Number.isNaN(birthDate.getTime())) {
    return Number.NaN;
  }
  const now = new Date();
  let age = now.getFullYear() - birthDate.getFullYear();
  const monthDiff = now.getMonth() - birthDate.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < birthDate.getDate())) {
    age -= 1;
  }
  return age;
};

const toNumberInputValue = (value: number | '' | null | undefined): number | string => {
  if (value === '' || value === null || value === undefined) {
    return '';
  }
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : '';
};

const parseNumberInputChange = (value: number | string | undefined | null): number | '' => {
  if (value === '' || value === null || value === undefined) {
    return '';
  }
  const numericValue = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numericValue) ? numericValue : '';
};

const LabourAdmissionFollowUpForm: React.FC<LabourAdmissionFollowUpFormProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialValues,
  minimumValues,
  patient,
}) => {
  const { t } = useTranslation();
  const [isSaving, setIsSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = React.useState(false);
  const [activeMinimums, setActiveMinimums] = React.useState<{
    cervicalDilatation: number;
    lengthCm: number;
    fetalStation: number;
  }>({
    cervicalDilatation: FIELD_BOUNDS.cervicalDilatation.absoluteMin,
    lengthCm: FIELD_BOUNDS.lengthCm.absoluteMin,
    fetalStation: FIELD_BOUNDS.fetalStation.absoluteMin,
  });
  const wasOpenRef = React.useRef(false);
  const initialValuesRef = React.useRef(initialValues);
  const minimumValuesRef = React.useRef(minimumValues);
  initialValuesRef.current = initialValues;
  minimumValuesRef.current = minimumValues;

  const { control, handleSubmit, reset, watch, setValue, clearErrors, setError } =
    useForm<LabourAdmissionFollowUpFormData>({
      defaultValues,
    });

  const liquorValue = watch('liquor');
  const rupturedValue = watch('ruptured');
  const riskFactorsValue = watch('riskFactors');
  const showMeconiumGrade = liquorValue === LIQUOR_MECONIUM_CONCEPT_UUID;
  const showRuptureDateTime = rupturedValue === RUPTURED_YES_UUID;
  const hasOtherRiskFactor = (riskFactorsValue || []).includes(LCG_ADMISSION_RISK_FACTOR_CODE.other);
  const patientAge = React.useMemo(() => resolvePatientAge(patient), [patient]);
  const canSelectAdolescentPregnancy = Number.isFinite(patientAge) && patientAge >= 10 && patientAge <= 19;

  const riskFactorOptions = React.useMemo(
    () =>
      LCG_FOLLOW_UP_RISK_FACTOR_OPTIONS.filter(
        (option) => option.id !== LCG_ADMISSION_RISK_FACTOR_CODE.adolescentPregnancy || canSelectAdolescentPregnancy,
      ).map((option) => ({
        id: option.id,
        text: t(option.labelKey, option.labelDefault),
      })),
    [canSelectAdolescentPregnancy, t],
  );

  React.useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const nextMinimums = {
        cervicalDilatation: resolveFieldMinimum(
          FIELD_BOUNDS.cervicalDilatation.absoluteMin,
          toFiniteNumberOrNull(minimumValuesRef.current?.cervicalDilatation),
        ),
        lengthCm: resolveFieldMinimum(
          FIELD_BOUNDS.lengthCm.absoluteMin,
          toFiniteNumberOrNull(minimumValuesRef.current?.lengthCm),
        ),
        fetalStation: resolveFieldMinimum(
          FIELD_BOUNDS.fetalStation.absoluteMin,
          toFiniteNumberOrNull(minimumValuesRef.current?.fetalStation),
        ),
      };
      setActiveMinimums(nextMinimums);
      const nextInitialValues = initialValuesRef.current ?? {};
      reset({
        ...defaultValues,
        ...nextInitialValues,
        riskFactors: Array.isArray(nextInitialValues.riskFactors)
          ? nextInitialValues.riskFactors
          : defaultValues.riskFactors,
        riskFactorOtherText: nextInitialValues.riskFactorOtherText ?? defaultValues.riskFactorOtherText,
      });
      clearErrors();
      setSaveError(null);
      setSaveSuccess(false);
      setIsSaving(false);
    }
    wasOpenRef.current = isOpen;
  }, [clearErrors, isOpen, reset]);

  React.useEffect(() => {
    if (!showMeconiumGrade) {
      setValue('meconiumGrade', '');
    }
  }, [setValue, showMeconiumGrade]);

  React.useEffect(() => {
    if (!showRuptureDateTime) {
      setValue('rupturedDate', '');
      setValue('rupturedTime', '');
    }
  }, [setValue, showRuptureDateTime]);

  const validateNotBelowPrevious = (
    value: number | '' | null | undefined,
    minimum: number,
    fieldLabel: string,
  ): true | string => {
    if (value === '' || value === null || value === undefined) {
      return true;
    }
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) {
      return true;
    }
    if (numericValue < minimum) {
      return t('followUpValueCannotDecrease', '{{field}} cannot be below the previous value of {{minimum}}', {
        field: fieldLabel,
        minimum,
      });
    }
    return true;
  };

  const handleFormSubmit = async (data: LabourAdmissionFollowUpFormData) => {
    setSaveError(null);
    setSaveSuccess(false);
    setIsSaving(true);
    try {
      const patientUuid = patient?.uuid;
      if (!patientUuid) {
        setSaveError(t('noPatient', 'Patient information is missing'));
        return;
      }

      if (data.cervicalDilatation === '' || data.cervicalDilatation === null) {
        setSaveError(
          t('cervicalDilatationRequiredForLcg', 'Cervical dilatation is required before opening the Labour Care Guide'),
        );
        return;
      }

      const cervicalDilatation = Number(data.cervicalDilatation);
      if (!Number.isFinite(cervicalDilatation) || cervicalDilatation < 0 || cervicalDilatation > 10) {
        setSaveError(t('cervicalDilatationRange', 'Cervical dilatation must be between 0 and 10 cm'));
        return;
      }
      if (cervicalDilatation < activeMinimums.cervicalDilatation) {
        setSaveError(
          t('followUpValueCannotDecrease', '{{field}} cannot be below the previous value of {{minimum}}', {
            field: t('cervicalDilatationCm', 'Cervical Dilatation (cm) *'),
            minimum: activeMinimums.cervicalDilatation,
          }),
        );
        return;
      }

      const lengthCm = toFiniteNumberOrNull(data.lengthCm);
      if (lengthCm !== null && lengthCm < activeMinimums.lengthCm) {
        setSaveError(
          t('followUpValueCannotDecrease', '{{field}} cannot be below the previous value of {{minimum}}', {
            field: t('cervixLengthCm', 'Length (cm)'),
            minimum: activeMinimums.lengthCm,
          }),
        );
        return;
      }

      const fetalStation = toFiniteNumberOrNull(data.fetalStation);
      if (fetalStation !== null && fetalStation < activeMinimums.fetalStation) {
        setSaveError(
          t('followUpValueCannotDecrease', '{{field}} cannot be below the previous value of {{minimum}}', {
            field: t('fetalStation', 'Fetal Station'),
            minimum: activeMinimums.fetalStation,
          }),
        );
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

      const payload: LabourAdmissionFollowUpFormData = {
        ...data,
        meconiumGrade: data.liquor === LIQUOR_MECONIUM_CONCEPT_UUID ? data.meconiumGrade : '',
        riskFactors: selectedRiskFactors,
        riskFactorOtherText: data.riskFactorOtherText || '',
      };

      const result = await saveLabourAdmissionFollowUp(patientUuid, payload, t);
      if (!result.success) {
        setSaveError(result.message);
        return;
      }

      setSaveSuccess(true);
      await Promise.resolve(onSubmit(payload));
      onClose();
    } catch {
      setSaveError(t('saveError', 'Failed to save data'));
    } finally {
      setIsSaving(false);
    }
  };

  const renderCodedSelect = (
    name: keyof LabourAdmissionFollowUpFormData,
    id: string,
    label: string,
    options: ReadonlyArray<{ value: string; labelKey: string; labelDefault: string }>,
    required = false,
  ) => (
    <Column lg={8} md={4} sm={4}>
      <div className={styles.formField}>
        <Controller
          name={name}
          control={control}
          rules={required ? { required: t('fieldRequired', '{{field}} is required', { field: label }) } : undefined}
          render={({ field, fieldState }) => (
            <Select
              id={id}
              labelText={label}
              value={String(field.value ?? '')}
              onChange={(event) => field.onChange(event.target.value)}
              onBlur={field.onBlur}
              ref={field.ref}
              invalid={!!fieldState.error}
              invalidText={fieldState.error?.message}>
              <SelectItem value="" text={t('selectOption', 'Select option')} />
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value} text={t(option.labelKey, option.labelDefault)} />
              ))}
            </Select>
          )}
        />
      </div>
    </Column>
  );

  return (
    <Modal
      open={isOpen}
      onRequestClose={onClose}
      modalHeading={t('labourAdmissionFollowUp', 'Labour Admission Follow-up')}
      primaryButtonText={isSaving ? t('saving', 'Saving...') : t('save', 'Save')}
      primaryButtonDisabled={isSaving}
      secondaryButtonText={t('cancel', 'Cancel')}
      onRequestSubmit={handleSubmit(handleFormSubmit)}
      onSecondarySubmit={onClose}
      className={styles.cervixModal}
      size="lg">
      {saveSuccess ? (
        <InlineNotification kind="success" title={t('saveSuccess', 'Data saved successfully')} hideCloseButton />
      ) : null}
      {saveError ? (
        <InlineNotification
          kind="error"
          title={t('saveError', 'Error saving data')}
          subtitle={saveError}
          onCloseButtonClick={() => setSaveError(null)}
        />
      ) : null}
      <InlineNotification
        kind="info"
        lowContrast
        hideCloseButton
        title={t(
          'labourAdmissionFollowUpGateHelp',
          'Complete Digital Vaginal Examination findings. Labour Care Guide opens when cervical dilatation is {{min}} cm or above.',
          { min: LCG_MIN_CERVICAL_DILATATION_CM },
        )}
      />

      <Grid className={styles.formGrid} style={{ overflow: 'visible' }}>
        <Column lg={8} md={4} sm={4}>
          <div className={styles.formField}>
            <Controller
              name="cervicalDilatation"
              control={control}
              rules={{
                validate: (value) => {
                  if (value === '' || value === null || value === undefined) {
                    return t('cervicalDilatationRequiredForLcg', 'Cervical dilatation is required');
                  }
                  const numericValue = Number(value);
                  if (!Number.isFinite(numericValue) || numericValue < 0 || numericValue > 10) {
                    return t('cervicalDilatationRange', 'Cervical dilatation must be between 0 and 10 cm');
                  }
                  return validateNotBelowPrevious(
                    numericValue,
                    activeMinimums.cervicalDilatation,
                    t('cervicalDilatationCm', 'Cervical Dilatation (cm) *'),
                  );
                },
              }}
              render={({ field, fieldState }) => (
                <NumberInput
                  id="follow-up-cervical-dilatation"
                  label={t('cervicalDilatationCm', 'Cervical Dilatation (cm) *')}
                  helperText={t(
                    'cervicalDilatationFollowUpMinHelp',
                    'Must be {{min}}–10 cm (cannot decrease). {{lcgMin}}+ cm opens the Labour Care Guide.',
                    {
                      min: activeMinimums.cervicalDilatation,
                      lcgMin: LCG_MIN_CERVICAL_DILATATION_CM,
                    },
                  )}
                  min={activeMinimums.cervicalDilatation}
                  max={FIELD_BOUNDS.cervicalDilatation.absoluteMax}
                  step={FIELD_BOUNDS.cervicalDilatation.step}
                  allowEmpty
                  value={toNumberInputValue(field.value)}
                  invalid={!!fieldState.error}
                  invalidText={fieldState.error?.message}
                  onChange={(_event, { value }) => {
                    field.onChange(parseNumberInputChange(value));
                  }}
                />
              )}
            />
          </div>
        </Column>

        {renderCodedSelect(
          'vaginalWall',
          'follow-up-vaginal-wall',
          t('vaginalWall', 'Vaginal Wall'),
          LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.vaginalWall,
        )}
        {renderCodedSelect(
          'cervixPosition',
          'follow-up-cervix-position',
          t('cervixPosition', 'Cervix Position'),
          LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.cervixPosition,
        )}
        {renderCodedSelect(
          'cervicalConsistency',
          'follow-up-cervical-consistency',
          t('cervicalConsistency', 'Cervical Consistency'),
          LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.cervicalConsistency,
        )}

        <Column lg={8} md={4} sm={4}>
          <div className={styles.formField}>
            <Controller
              name="lengthCm"
              control={control}
              rules={{
                validate: (value) =>
                  validateNotBelowPrevious(value, activeMinimums.lengthCm, t('cervixLengthCm', 'Length (cm)')),
              }}
              render={({ field, fieldState }) => (
                <NumberInput
                  id="follow-up-length-cm"
                  label={t('cervixLengthCm', 'Length (cm)')}
                  helperText={
                    activeMinimums.lengthCm > FIELD_BOUNDS.lengthCm.absoluteMin
                      ? t('followUpNumericMinHelp', 'Cannot be below previous value ({{minimum}})', {
                          minimum: activeMinimums.lengthCm,
                        })
                      : undefined
                  }
                  min={activeMinimums.lengthCm}
                  max={FIELD_BOUNDS.lengthCm.absoluteMax}
                  step={FIELD_BOUNDS.lengthCm.step}
                  allowEmpty
                  value={toNumberInputValue(field.value)}
                  invalid={!!fieldState.error}
                  invalidText={fieldState.error?.message}
                  onChange={(_event, { value }) => {
                    field.onChange(parseNumberInputChange(value));
                  }}
                />
              )}
            />
          </div>
        </Column>

        <Column lg={8} md={4} sm={4}>
          <div className={styles.formField}>
            <Controller
              name="fetalStation"
              control={control}
              rules={{
                validate: (value) =>
                  validateNotBelowPrevious(value, activeMinimums.fetalStation, t('fetalStation', 'Fetal Station')),
              }}
              render={({ field, fieldState }) => (
                <NumberInput
                  id="follow-up-fetal-station"
                  label={t('fetalStation', 'Fetal Station')}
                  helperText={
                    activeMinimums.fetalStation > FIELD_BOUNDS.fetalStation.absoluteMin
                      ? t('followUpNumericMinHelp', 'Cannot be below previous value ({{minimum}})', {
                          minimum: activeMinimums.fetalStation,
                        })
                      : undefined
                  }
                  min={activeMinimums.fetalStation}
                  max={FIELD_BOUNDS.fetalStation.absoluteMax}
                  step={FIELD_BOUNDS.fetalStation.step}
                  allowEmpty
                  value={toNumberInputValue(field.value)}
                  invalid={!!fieldState.error}
                  invalidText={fieldState.error?.message}
                  onChange={(_event, { value }) => {
                    field.onChange(parseNumberInputChange(value));
                  }}
                />
              )}
            />
          </div>
        </Column>

        {renderCodedSelect(
          'fetalPosition',
          'follow-up-fetal-position',
          t('fetalPosition', 'Fetal Position'),
          LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.fetalPosition,
        )}
        {renderCodedSelect(
          'ruptured',
          'follow-up-ruptured',
          t('rupturedMembranes', 'Ruptured'),
          LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.ruptured,
        )}
        {showRuptureDateTime ? (
          <>
            <Column lg={8} md={4} sm={4}>
              <div className={styles.formField}>
                <Controller
                  name="rupturedDate"
                  control={control}
                  render={({ field }) => (
                    <DatePicker
                      datePickerType="single"
                      dateFormat="Y-m-d"
                      value={field.value || undefined}
                      onChange={([date]) => field.onChange(date ? date.toISOString().split('T')[0] : '')}>
                      <DatePickerInput
                        id="follow-up-rupture-date"
                        labelText={t('dateOfRupture', 'Date of Rupture')}
                        placeholder="YYYY-MM-DD"
                      />
                    </DatePicker>
                  )}
                />
              </div>
            </Column>
            <Column lg={8} md={4} sm={4}>
              <div className={styles.formField}>
                <Controller
                  name="rupturedTime"
                  control={control}
                  render={({ field, fieldState }) => (
                    <AdmissionDetailsTimePickerDropdown
                      id="follow-up-rupture-time"
                      labelText={t('timeOfRupture', 'Time of Rupture')}
                      value={field.value}
                      onChange={field.onChange}
                      invalid={!!fieldState.error}
                      invalidText={fieldState.error?.message}
                    />
                  )}
                />
              </div>
            </Column>
          </>
        ) : null}
        {renderCodedSelect(
          'liquor',
          'follow-up-liquor',
          t('liquor', 'Liquor'),
          LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.liquor,
        )}
        {showMeconiumGrade
          ? renderCodedSelect(
              'meconiumGrade',
              'follow-up-meconium-grade',
              t('meconiumGrade', 'Meconium Grade'),
              LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.meconiumGrade,
            )
          : null}
        {renderCodedSelect(
          'caput',
          'follow-up-caput',
          t('caput', 'Caput'),
          LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.caput,
        )}
        {renderCodedSelect(
          'moulding',
          'follow-up-moulding',
          t('mouldingGrade', 'Moulding (Grade)'),
          LCG_LABOUR_ADMISSION_FOLLOW_UP_OPTIONS.moulding,
        )}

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
                  id="follow-up-risk-factors"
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

        {hasOtherRiskFactor ? (
          <Column lg={8} md={4} sm={4}>
            <div className={styles.formField}>
              <Controller
                name="riskFactorOtherText"
                control={control}
                render={({ field, fieldState }) => (
                  <TextInput
                    id="follow-up-risk-factor-other"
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
        ) : null}
      </Grid>
    </Modal>
  );
};

export default LabourAdmissionFollowUpForm;
