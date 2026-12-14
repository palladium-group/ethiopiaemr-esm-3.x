/**
 * Appointment booking workspace, copied from @openmrs/esm-appointments-app 11.1.0.
 * Ethiopia owns this copy so service capacity can be shown from the form state.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import {
  Controller,
  useController,
  useForm,
  type Control,
  type FieldErrors,
  type FieldValues,
  type Path,
} from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  Button,
  ButtonSet,
  Form,
  FormGroup,
  InlineLoading,
  MultiSelect,
  NumberInput,
  RadioButton,
  RadioButtonGroup,
  SelectItem,
  Stack,
  TextArea,
  TimePicker,
  TimePickerSelect,
  Toggle,
} from '@carbon/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ExtensionSlot,
  OpenmrsDatePicker,
  OpenmrsDateRangePicker,
  ResponsiveWrapper,
  showSnackbar,
  translateFrom,
  useConfig,
  useLayoutType,
  useLocations,
  usePatient,
  useSession,
  Workspace2,
  type Workspace2DefinitionProps,
  type FetchResponse,
} from '@openmrs/esm-framework';
import { z } from 'zod';
import type { Appointment, AppointmentPayload, RecurringPattern } from './types';
import {
  checkAppointmentConflict,
  hasPatientDoubleBooking,
  hasServiceUnavailable,
  saveAppointment,
  saveRecurringAppointments,
  searchProviderAppointments,
} from './appointments-form.resource';
import {
  facilityClockFromInstant,
  facilityClockNow,
  facilityEndOfDay,
  facilityStartOfDay,
  facilityToday,
  isBeforeFacilityToday,
  localDateFromIsoDay,
  pastAppointmentIssue,
  storedAppointmentIsAllDay,
} from './facility-time';
import { resolveBookingWindow } from './booking-window';
import { firstProviderOverlap, recurringOccurrences } from './recurring-dates';
import { isWithinServiceHours } from './service-availability';
import { useAppointmentServicesFull } from '../api/quota.resource';
import { to24HourTime } from './booking-time';
import { useAppointmentServices } from './hooks/useAppointmentService';
import { appointmentLocationTagName, appointmentsModuleName, dateFormat, weekDays } from './community-constants';
import { useProviders } from './hooks/useProviders';
import { useMutateAppointments } from './hooks/useMutateAppointments';
import Workload from './workload/workload.component';
import { useSelectedDate } from './hooks/useSelectedDate';
import BookingCapacity from './booking-capacity.component';
import BookingSelect from './booking-select.component';
import type { AppointmentsAppConfig } from './community-config';
import styles from './appointments-form.scss';

interface AppointmentsFormProps {
  appointment?: Appointment;
  recurringPattern?: RecurringPattern;
  patientUuid: string;
}

const time12HourFormatRegexPattern = '^(1[0-2]|0?[1-9]):[0-5][0-9]$';
const time12HourFormatRegex = /^(1[0-2]|0?[1-9]):[0-5][0-9]$/;

const isValidTime = (timeStr: string) => time12HourFormatRegex.test(timeStr);

export const appointmentsFormSchema = z
  .object({
    duration: z.union([z.number(), z.null()]).optional(),
    isAllDayAppointment: z.boolean(),
    location: z.string().refine((value) => value !== '', {
      message: translateFrom(appointmentsModuleName, 'locationRequired', 'Location is required'),
    }),
    provider: z.string().refine((value) => value !== '', {
      message: translateFrom(appointmentsModuleName, 'providerRequired', 'Provider is required'),
    }),
    appointmentStatus: z.string().optional(),
    appointmentNote: z.string(),
    appointmentType: z.string().refine((value) => value !== '', {
      message: translateFrom(appointmentsModuleName, 'appointmentTypeRequired', 'Appointment type is required'),
    }),
    selectedService: z.string().refine((value) => value !== '', {
      message: translateFrom(appointmentsModuleName, 'serviceRequired', 'Service is required'),
    }),
    recurringPatternType: z.enum(['DAY', 'WEEK']),
    recurringPatternPeriod: z.number(),
    recurringPatternDaysOfWeek: z.array(z.string()),
    selectedDaysOfWeekText: z.string().optional(),
    startTime: z.string().refine((value) => isValidTime(value), {
      message: translateFrom(appointmentsModuleName, 'invalidTime', 'Invalid time'),
    }),
    timeFormat: z.enum(['AM', 'PM']),
    appointmentDateTime: z.object({
      startDate: z.date(),
      startDateText: z.string(),
      recurringPatternEndDate: z.date().nullable(),
      recurringPatternEndDateText: z.string().nullable(),
    }),
    formIsRecurringAppointment: z.boolean(),
    dateAppointmentScheduled: z.date().optional(),
  })
  .refine(
    (formValues) => {
      if (formValues.formIsRecurringAppointment === true) {
        return z.date().safeParse(formValues.appointmentDateTime.recurringPatternEndDate).success;
      }
      return true;
    },
    {
      path: ['appointmentDateTime.recurringPatternEndDate'],
      message: translateFrom(
        appointmentsModuleName,
        'recurringAppointmentShouldHaveEndDate',
        'A recurring appointment should have an end date',
      ),
    },
  )
  .refine(
    (formValues) => {
      const { appointmentDateTime, dateAppointmentScheduled } = formValues;

      const startDate = appointmentDateTime?.startDate;

      if (!startDate || !dateAppointmentScheduled) {
        return true;
      }

      const normalizeDate = (date: Date) => {
        const normalizedDate = new Date(date);
        normalizedDate.setHours(0, 0, 0, 0);
        return normalizedDate;
      };

      const startDateObj = normalizeDate(startDate);
      const scheduledDateObj = normalizeDate(dateAppointmentScheduled);

      return scheduledDateObj <= startDateObj;
    },
    {
      path: ['dateAppointmentScheduled'],
      message: translateFrom(
        appointmentsModuleName,
        'dateAppointmentIssuedCannotBeAfterAppointmentDate',
        'Date appointment issued cannot be after the appointment date',
      ),
    },
  )
  .superRefine((data, ctx) => {
    // If not all-day, duration must be > 0 and <= 1440 minutes (24 hours)
    if (!data.isAllDayAppointment && (!data.duration || data.duration <= 0)) {
      ctx.addIssue({
        path: ['duration'],
        code: z.ZodIssueCode.custom,
        message: translateFrom(appointmentsModuleName, 'durationErrorMessage', 'Duration should be greater than zero'),
      });
    }
    if (!data.isAllDayAppointment && data.duration && data.duration > 1440) {
      ctx.addIssue({
        path: ['duration'],
        code: z.ZodIssueCode.custom,
        message: translateFrom(
          appointmentsModuleName,
          'durationMaxErrorMessage',
          'Duration cannot exceed 1440 minutes (24 hours)',
        ),
      });
    }
  });

export type AppointmentFormData = z.infer<typeof appointmentsFormSchema>;

function withPastAppointmentGuard<T extends z.ZodTypeAny>(schema: T, originalStartMs?: number) {
  return schema.superRefine((data, ctx) => {
    const values = data as AppointmentFormData;
    const time24 = to24HourTime(values.startTime, values.timeFormat);
    const startDate = values.appointmentDateTime?.startDate;
    if (!startDate || !time24) {
      return;
    }

    const issue = pastAppointmentIssue(startDate, time24, values.isAllDayAppointment, dayjs(), originalStartMs);
    if (issue === 'day') {
      ctx.addIssue({
        path: ['appointmentDateTime'],
        code: z.ZodIssueCode.custom,
        message: translateFrom(
          appointmentsModuleName,
          'pastDateErrorMessage',
          'Appointment date cannot be in the past',
        ),
      });
    }
    if (issue === 'time') {
      ctx.addIssue({
        path: ['startTime'],
        code: z.ZodIssueCode.custom,
        message: translateFrom(
          appointmentsModuleName,
          'pastTimeErrorMessage',
          'Appointment time cannot be in the past',
        ),
      });
    }
  });
}

/**
 * Workspace used to create or edit an appointment within the appointments app
 */
const AppointmentsForm: React.FC<Workspace2DefinitionProps<AppointmentsFormProps>> = ({
  workspaceProps: { appointment, recurringPattern, patientUuid },
  closeWorkspace,
}) => {
  const { patient } = usePatient(patientUuid);
  const { mutateAppointments } = useMutateAppointments();
  const editedClock = appointment?.startDateTime ? facilityClockFromInstant(appointment.startDateTime) : null;
  const nowClock = facilityClockNow();
  const defaultTimeFormat = editedClock?.meridiem ?? nowClock.meridiem;
  const { t } = useTranslation();
  const isTablet = useLayoutType() === 'tablet';
  const locations = useLocations(appointmentLocationTagName);
  const providers = useProviders();
  const session = useSession();

  const selectedDate = useSelectedDate();
  const { serviceTypes, isLoading } = useAppointmentServices();
  const { appointmentServices: servicesWithAvailability } = useAppointmentServicesFull();
  const { appointmentStatuses, appointmentTypes, allowAllDayAppointments } = useConfig<AppointmentsAppConfig>({
    externalModuleName: appointmentsModuleName,
  });

  const [isRecurringAppointment, setIsRecurringAppointment] = useState(false);
  const defaultRecurringPatternType = recurringPattern?.type || 'DAY';
  const defaultRecurringPatternPeriod = recurringPattern?.period || 1;
  const defaultRecurringPatternDaysOfWeek = recurringPattern?.daysOfWeek || [];
  const [isSuccessful, setIsSuccessful] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // TODO can we clean this all up to be more consistent between using Date and dayjs?
  const requestedStartDate = editedClock
    ? editedClock.date
    : selectedDate
    ? localDateFromIsoDay(selectedDate)
    : nowClock.date;
  // Opening the form from a past day on the calendar still starts on today.
  const defaultStartDate =
    !appointment?.startDateTime && isBeforeFacilityToday(requestedStartDate) ? nowClock.date : requestedStartDate;
  const defaultEndDate = recurringPattern?.endDate ? facilityClockFromInstant(recurringPattern.endDate).date : null;
  const defaultEndDateText = defaultEndDate ? dayjs(defaultEndDate).format(dateFormat) : '';
  const defaultStartDateText = dayjs(defaultStartDate).format(dateFormat);

  const defaultAppointmentStartTime = editedClock?.time12 ?? nowClock.time12;

  const defaultDuration =
    appointment?.startDateTime && appointment?.endDateTime
      ? dayjs(appointment.endDateTime).diff(dayjs(appointment.startDateTime), 'minutes')
      : undefined;

  const defaultDateAppointmentScheduled = appointment?.dateAppointmentScheduled
    ? facilityClockFromInstant(appointment.dateAppointmentScheduled).date
    : nowClock.date;
  const originalStartMs = appointment?.startDateTime ? new Date(appointment.startDateTime).getTime() : undefined;
  const formSchema = useMemo(
    () => withPastAppointmentGuard(appointmentsFormSchema, originalStartMs),
    [originalStartMs],
  );
  const earliestBookableDate =
    originalStartMs != null && dayjs(originalStartMs).isBefore(dayjs(), 'minute') ? undefined : facilityToday();

  const {
    control,
    getValues,
    setValue,
    watch,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<AppointmentFormData>({
    mode: 'all',
    resolver: zodResolver(formSchema),
    defaultValues: {
      location: appointment?.location?.uuid ?? session?.sessionLocation?.uuid ?? '',
      provider:
        appointment?.providers?.find((provider) => provider.response === 'ACCEPTED')?.uuid ??
        session?.currentProvider?.uuid ??
        '', // assumes only a single previously-scheduled provider with state "ACCEPTED", if multiple, just takes the first
      appointmentNote: appointment?.comments || '',
      appointmentStatus: appointment?.status || '',
      appointmentType: appointment?.appointmentKind || (appointmentTypes?.length === 1 ? appointmentTypes[0] : ''),
      selectedService: appointment?.service?.name || (serviceTypes?.length === 1 ? serviceTypes[0].name : ''),
      recurringPatternType: defaultRecurringPatternType,
      recurringPatternPeriod: defaultRecurringPatternPeriod,
      recurringPatternDaysOfWeek: defaultRecurringPatternDaysOfWeek,
      startTime: defaultAppointmentStartTime,
      duration: defaultDuration,
      timeFormat: defaultTimeFormat,
      appointmentDateTime: {
        startDate: defaultStartDate,
        startDateText: defaultStartDateText,
        recurringPatternEndDate: defaultEndDate,
        recurringPatternEndDateText: defaultEndDateText,
      },
      formIsRecurringAppointment: isRecurringAppointment,
      dateAppointmentScheduled: defaultDateAppointmentScheduled,
      // The community form turns this on whenever all-day appointments are allowed.
      // Ethiopia keeps the toggle available and leaves it off until the user opts in.
      isAllDayAppointment: false,
    },
  });

  useEffect(() => setValue('formIsRecurringAppointment', isRecurringAppointment), [isRecurringAppointment, setValue]);

  // Retrieve ref callback for appointmentDateTime (startDate & recurringPatternEndDate)
  const {
    field: { ref: startDateRef },
  } = useController({ name: 'appointmentDateTime.startDate', control });
  const {
    field: { ref: endDateRef },
  } = useController({ name: 'appointmentDateTime.recurringPatternEndDate', control });

  // Manually call ref callback from 'react-hook-form' with the element(s) we want to be focused
  useEffect(() => {
    const startDateElement = document.getElementById('startDatePickerInput');
    const endDateElement = document.getElementById('endDatePickerInput');
    startDateRef(startDateElement);
    endDateRef(endDateElement);
  }, [startDateRef, endDateRef]);

  useEffect(() => {
    if (isSuccessful) {
      reset();
      closeWorkspace({ discardUnsavedChanges: true, closeWindow: true });
    }
  }, [isSuccessful, reset, closeWorkspace]);

  const handleWorkloadDateChange = (date: Date) => {
    const appointmentDate = getValues('appointmentDateTime');
    setValue('appointmentDateTime', { ...appointmentDate, startDate: date }, { shouldValidate: true });
  };

  const handleSelectChange = (e) => {
    setValue(
      'selectedDaysOfWeekText',
      (() => {
        if (e?.selectedItems?.length < 1) {
          return t('daysOfWeek', 'Days of the week');
        } else {
          return e.selectedItems
            .map((weekDay) => {
              return weekDay.label;
            })
            .join(', ');
        }
      })(),
    );
    setValue(
      'recurringPatternDaysOfWeek',
      e.selectedItems.map((s) => {
        return s.id;
      }),
    );
  };

  const defaultSelectedDaysOfWeekText: string = (() => {
    if (getValues('recurringPatternDaysOfWeek')?.length < 1) {
      return t('daysOfWeek', 'Days of the week');
    } else {
      return weekDays
        .filter((weekDay) => getValues('recurringPatternDaysOfWeek').includes(weekDay.id))
        .map((weekDay) => {
          return weekDay.label;
        })
        .join(', ');
    }
  })();

  const isEditing = Boolean(appointment);
  const appliedAllDayDefault = useRef(false);

  useEffect(() => {
    if (appliedAllDayDefault.current || !appointment?.startDateTime || appointment.endDateTime == null) {
      return;
    }
    const service = servicesWithAvailability.find(
      (item) => item.uuid === appointment.service?.uuid || item.name === appointment.service?.name,
    );
    if (!service) {
      return;
    }
    appliedAllDayDefault.current = true;
    if (
      storedAppointmentIsAllDay(
        new Date(appointment.startDateTime).getTime(),
        new Date(appointment.endDateTime).getTime(),
        service,
      )
    ) {
      setValue('isAllDayAppointment', true);
    }
  }, [appointment, servicesWithAvailability, setValue]);

  const bookingWindowFor = (data: AppointmentFormData) => {
    const fullService = servicesWithAvailability.find((service) => service.name === data.selectedService);
    return resolveBookingWindow({
      date: data.appointmentDateTime.startDate,
      time24: to24HourTime(data.startTime, data.timeFormat) ?? '00:00',
      durationMinutes: data.duration ?? 0,
      allDay: data.isAllDayAppointment,
      service: fullService,
    });
  };

  const occurrencesFor = (data: AppointmentFormData, bookingWindow: ReturnType<typeof bookingWindowFor>) => {
    if (!data.formIsRecurringAppointment || !data.appointmentDateTime.recurringPatternEndDate) {
      return { ok: true as const, occurrences: [bookingWindow] };
    }
    return recurringOccurrences({
      start: bookingWindow.start,
      end: bookingWindow.end,
      patternEnd: facilityEndOfDay(data.appointmentDateTime.recurringPatternEndDate),
      type: data.recurringPatternType,
      period: data.recurringPatternPeriod,
      daysOfWeek: data.recurringPatternDaysOfWeek,
    });
  };

  const facilityDateLabel = (instant: number) => dayjs(facilityClockFromInstant(instant).date).format('D MMM YYYY');

  // Same for creating and editing
  const handleSaveAppointment = async (data: AppointmentFormData) => {
    setIsSubmitting(true);
    const appointmentPayload = constructAppointmentPayload(data);
    const bookedService = servicesWithAvailability.find((service) => service.uuid === appointmentPayload.serviceUuid);
    const series = occurrencesFor(data, bookingWindowFor(data));
    if (!series.ok) {
      setIsSubmitting(false);
      showSnackbar({
        isLowContrast: true,
        kind: 'error',
        title: t(
          'seriesTooLong',
          'This series is longer than the appointments that can be checked. Choose an earlier end date.',
        ),
      });
      return;
    }
    const occurrences = series.occurrences;
    const outsideOccurrence = bookedService
      ? occurrences.find((occurrence) => !isWithinServiceHours(bookedService, occurrence.start, occurrence.end))
      : undefined;

    let patientAlreadyBooked = false;
    let serverSaysUnavailable = false;
    let providerClashInstant: number | null = null;

    try {
      const response: FetchResponse = await checkAppointmentConflict(appointmentPayload);
      patientAlreadyBooked = hasPatientDoubleBooking(response.status, response.data);
      serverSaysUnavailable = !bookedService && hasServiceUnavailable(response.status, response.data);
      const providerUuid = data.provider;
      const first = occurrences[0];
      const last = occurrences[occurrences.length - 1];
      const providerAppointments =
        providerUuid && first && last
          ? await searchProviderAppointments(
              providerUuid,
              facilityStartOfDay(facilityClockFromInstant(first.start.valueOf()).date).format(
                'YYYY-MM-DDTHH:mm:ss.SSSZZ',
              ),
              facilityEndOfDay(facilityClockFromInstant(last.end.valueOf()).date).format('YYYY-MM-DDTHH:mm:ss.SSSZZ'),
            )
          : [];
      const providerClash =
        providerUuid && first
          ? firstProviderOverlap(providerAppointments, providerUuid, occurrences, appointment?.uuid)
          : null;
      providerClashInstant = providerClash ? providerClash.start.valueOf() : null;
    } catch (error) {
      setIsSubmitting(false);
      showSnackbar({
        isLowContrast: false,
        kind: 'error',
        title: t('appointmentFormError', 'Error scheduling appointment'),
        subtitle: error instanceof Error ? error.message : String(error),
      });
      return;
    }

    const blockTitle = patientAlreadyBooked
      ? t('patientDoubleBooking', 'Patient already booked for an appointment at this time')
      : providerClashInstant != null
      ? t('providerDoubleBookingOnDate', 'This provider already has an appointment on {{date}}', {
          date: facilityDateLabel(providerClashInstant),
        })
      : outsideOccurrence || serverSaysUnavailable
      ? outsideOccurrence
        ? t('serviceUnavailableOnDate', 'Appointment time on {{date}} is outside of service hours', {
            date: facilityDateLabel(outsideOccurrence.start.valueOf()),
          })
        : t('serviceUnavailable', 'Appointment time is outside of service hours')
      : null;

    if (blockTitle) {
      setIsSubmitting(false);
      showSnackbar({
        isLowContrast: true,
        kind: 'error',
        title: blockTitle,
      });
      return;
    }

    // Construct recurring pattern payload
    const recurringAppointmentPayload = {
      appointmentRequest: appointmentPayload,
      recurringPattern: constructRecurringPattern(data),
    };

    const abortController = new AbortController();

    (isRecurringAppointment
      ? saveRecurringAppointments(recurringAppointmentPayload, abortController)
      : saveAppointment(appointmentPayload, abortController)
    ).then(
      ({ status }) => {
        if (status === 200) {
          setIsSubmitting(false);
          setIsSuccessful(true);
          mutateAppointments();
          showSnackbar({
            isLowContrast: true,
            kind: 'success',
            subtitle: t('appointmentNowVisible', 'It is now visible on the Appointments page'),
            title: isEditing
              ? t('appointmentEdited', 'Appointment edited')
              : t('appointmentScheduled', 'Appointment scheduled'),
          });
        }
        if (status === 204) {
          setIsSubmitting(false);
          showSnackbar({
            title: isEditing
              ? t('appointmentEditError', 'Error editing appointment')
              : t('appointmentFormError', 'Error scheduling appointment'),
            kind: 'error',
            isLowContrast: false,
            subtitle: t('noContent', 'No Content'),
          });
        }
      },
      (error) => {
        setIsSubmitting(false);
        showSnackbar({
          title: isEditing
            ? t('appointmentEditError', 'Error editing appointment')
            : t('appointmentFormError', 'Error scheduling appointment'),
          kind: 'error',
          isLowContrast: false,
          subtitle: error?.message,
        });
      },
    );
  };

  const constructAppointmentPayload = (data: AppointmentFormData): AppointmentPayload => {
    const {
      selectedService,
      appointmentType: selectedAppointmentType,
      location,
      provider,
      appointmentNote,
      appointmentStatus,
      dateAppointmentScheduled,
    } = data;

    const serviceUuid = serviceTypes?.find((service) => service.name === selectedService)?.uuid;
    const bookingWindow = bookingWindowFor(data);

    return {
      appointmentKind: selectedAppointmentType,
      status: appointmentStatus,
      serviceUuid: serviceUuid,
      startDateTime: bookingWindow.start.format(),
      endDateTime: bookingWindow.end.format(),
      locationUuid: location,
      providers: [{ uuid: provider }],
      patientUuid: patientUuid,
      comments: appointmentNote,
      uuid: isEditing ? appointment.uuid : undefined,
      dateAppointmentScheduled: dateAppointmentScheduled
        ? facilityStartOfDay(dateAppointmentScheduled).format()
        : facilityStartOfDay(facilityClockNow().date).format(),
    };
  };

  const constructRecurringPattern = (data: AppointmentFormData): RecurringPattern => {
    const {
      appointmentDateTime: { recurringPatternEndDate },
      recurringPatternType,
      recurringPatternPeriod,
      recurringPatternDaysOfWeek,
    } = data;

    return {
      type: recurringPatternType,
      period: recurringPatternPeriod,
      endDate: recurringPatternEndDate ? facilityEndOfDay(recurringPatternEndDate).format() : null,
      daysOfWeek: recurringPatternDaysOfWeek,
    };
  };

  const title = isEditing
    ? t('editAppointment', 'Edit appointment')
    : t('createNewAppointment', 'Create new appointment');

  if (isLoading) {
    return (
      <Workspace2 title={title}>
        <InlineLoading className={styles.loader} description={`${t('loading', 'Loading')} ...`} role="progressbar" />
      </Workspace2>
    );
  }

  return (
    <Workspace2 title={title} hasUnsavedChanges={isDirty}>
      <Form onSubmit={handleSubmit(handleSaveAppointment)}>
        {patient && (
          <ExtensionSlot
            name="patient-header-slot"
            state={{
              patient,
              patientUuid: patientUuid,
              hideActionsOverflow: true,
            }}
          />
        )}
        <Stack className={styles.formWrapper} gap={6}>
          <FormGroup className={styles.formGroup} legendText={t('location', 'Location')}>
            <ResponsiveWrapper>
              <Controller
                name="location"
                control={control}
                render={({ field: { onChange, value, onBlur, ref } }) => (
                  <BookingSelect
                    id="location"
                    invalid={!!errors?.location}
                    invalidText={errors?.location?.message}
                    labelText={t('selectALocation', 'Select a location')}
                    onChange={onChange}
                    onBlur={onBlur}
                    ref={ref}
                    value={value}
                    placeholder={t('chooseLocation', 'Choose a location')}
                    options={(locations ?? []).map((location) => ({
                      value: location.uuid,
                      label: location.display,
                    }))}
                  />
                )}
              />
            </ResponsiveWrapper>
          </FormGroup>
          <FormGroup className={styles.formGroup} legendText={t('service', 'Service')}>
            <ResponsiveWrapper>
              <Controller
                name="selectedService"
                control={control}
                render={({ field: { onBlur, onChange, value, ref } }) => (
                  <BookingSelect
                    id="service"
                    invalid={!!errors?.selectedService}
                    invalidText={errors?.selectedService?.message}
                    labelText={t('selectService', 'Select a service')}
                    onBlur={onBlur}
                    onChange={(serviceName) => {
                      if (!isEditing) {
                        setValue(
                          'duration',
                          serviceTypes?.find((service) => service.name === serviceName)?.durationMins,
                        );
                      } else {
                        const previousServiceDuration = serviceTypes?.find(
                          (service) => service.name === getValues('selectedService'),
                        )?.durationMins;
                        const selectedServiceDuration = serviceTypes?.find(
                          (service) => service.name === serviceName,
                        )?.durationMins;
                        if (selectedServiceDuration && previousServiceDuration === getValues('duration')) {
                          setValue('duration', selectedServiceDuration);
                        }
                      }
                      onChange(serviceName);
                    }}
                    ref={ref}
                    value={value}
                    placeholder={t('chooseService', 'Select service')}
                    options={(serviceTypes ?? []).map((service) => ({
                      value: service.name,
                      label: service.name,
                    }))}
                  />
                )}
              />
            </ResponsiveWrapper>
          </FormGroup>
          <FormGroup className={styles.formGroup} legendText={t('appointmentType_title', 'Appointment Type')}>
            <ResponsiveWrapper>
              <Controller
                name="appointmentType"
                control={control}
                render={({ field: { onBlur, onChange, value, ref } }) => (
                  <BookingSelect
                    disabled={!appointmentTypes?.length}
                    id="appointmentType"
                    invalid={!!errors?.appointmentType}
                    invalidText={errors?.appointmentType?.message}
                    labelText={t('selectAppointmentType', 'Select the type of appointment')}
                    onBlur={onBlur}
                    onChange={onChange}
                    ref={ref}
                    value={value}
                    placeholder={t('chooseAppointmentType', 'Choose appointment type')}
                    options={(appointmentTypes ?? []).map((appointmentType) => ({
                      value: appointmentType,
                      label: t(appointmentType),
                    }))}
                  />
                )}
              />
            </ResponsiveWrapper>
          </FormGroup>

          <FormGroup className={styles.formGroup} legendText={t('recurringAppointment', 'Recurring Appointment')}>
            <div>
              <Toggle
                id="recurringToggle"
                labelB={t('yes', 'Yes')}
                labelA={t('no', 'No')}
                labelText={t('isRecurringAppointment', 'Is this a recurring appointment?')}
                onClick={() => setIsRecurringAppointment(!isRecurringAppointment)}
              />
            </div>
          </FormGroup>

          <FormGroup className={styles.formGroup} legendText={t('dateTime', 'Appointment time')}>
            <div className={styles.dateTimeFields}>
              {isRecurringAppointment && (
                <div className={styles.inputContainer}>
                  {allowAllDayAppointments && (
                    <Controller
                      name="isAllDayAppointment"
                      control={control}
                      render={({ field: { value, onChange } }) => (
                        <Toggle
                          id="allDayToggle"
                          labelA={t('no', 'No')}
                          labelB={t('yes', 'Yes')}
                          labelText={t('allDay', 'All day')}
                          toggled={value}
                          onToggle={onChange}
                        />
                      )}
                    />
                  )}
                  <ResponsiveWrapper>
                    <Controller
                      name="appointmentDateTime"
                      control={control}
                      render={({ field: { onChange, value }, fieldState }) => (
                        <OpenmrsDateRangePicker
                          value={
                            value.startDate && value.recurringPatternEndDate
                              ? [value.startDate, value.recurringPatternEndDate]
                              : null
                          }
                          onChange={(dateRange) => {
                            const [startDate, endDate] = dateRange;
                            onChange({
                              ...value,
                              startDate,
                              startDateText: startDate ? dayjs(startDate).format(dateFormat) : '',
                              recurringPatternEndDate: endDate,
                              recurringPatternEndDateText: endDate ? dayjs(endDate).format(dateFormat) : '',
                            });
                          }}
                          startName="start"
                          endName="end"
                          id="appointmentRecurringDateRangePicker"
                          data-testid="appointmentRecurringDateRangePicker"
                          labelText={t('dateRange', 'Set date range')}
                          invalid={!!fieldState?.error?.message}
                          invalidText={fieldState?.error?.message}
                          isRequired
                        />
                      )}
                    />
                  </ResponsiveWrapper>

                  {!watch('isAllDayAppointment') && <TimeAndDuration t={t} control={control} errors={errors} />}

                  <ResponsiveWrapper>
                    <Controller
                      name="recurringPatternPeriod"
                      control={control}
                      render={({ field: { onBlur, onChange, value } }) => (
                        <NumberInput
                          hideSteppers
                          id="repeatNumber"
                          min={1}
                          max={356}
                          label={t('repeatEvery', 'Repeat every')}
                          invalidText={t('invalidNumber', 'Number is not valid')}
                          value={value}
                          onBlur={onBlur}
                          onChange={(e, state) => {
                            const value = state?.value ?? (e.target as HTMLInputElement).value;
                            onChange(value === '' ? null : Number(value));
                          }}
                        />
                      )}
                    />
                  </ResponsiveWrapper>

                  <ResponsiveWrapper>
                    <Controller
                      name="recurringPatternType"
                      control={control}
                      render={({ field: { onChange, value } }) => (
                        <RadioButtonGroup
                          legendText={t('period', 'Period')}
                          name="radio-button-group"
                          onChange={(type) => onChange(type)}
                          valueSelected={value}>
                          <RadioButton labelText={t('day', 'Day')} value="DAY" id="radioDay" />
                          <RadioButton labelText={t('week', 'Week')} value="WEEK" id="radioWeek" />
                        </RadioButtonGroup>
                      )}
                    />
                  </ResponsiveWrapper>

                  {watch('recurringPatternType') === 'WEEK' && (
                    <div>
                      <Controller
                        name="selectedDaysOfWeekText"
                        control={control}
                        defaultValue={defaultSelectedDaysOfWeekText}
                        render={({ field: { onChange } }) => (
                          <MultiSelect
                            className={styles.weekSelect}
                            id="daysOfWeek"
                            initialSelectedItems={weekDays.filter((i) =>
                              getValues('recurringPatternDaysOfWeek').includes(i.id),
                            )}
                            items={weekDays}
                            itemToString={(item) => (item ? t(item.labelCode, item.label) : '')}
                            label={getValues('selectedDaysOfWeekText')}
                            onChange={(e) => {
                              onChange(e);
                              handleSelectChange(e);
                            }}
                            selectionFeedback="top-after-reopen"
                            sortItems={(items) => {
                              return [...items].sort((a, b) => a.order - b.order);
                            }}
                          />
                        )}
                      />
                    </div>
                  )}
                </div>
              )}

              {!isRecurringAppointment && (
                <div className={styles.inputContainer}>
                  {allowAllDayAppointments && (
                    <Controller
                      name="isAllDayAppointment"
                      control={control}
                      render={({ field: { value, onChange } }) => (
                        <Toggle
                          id="allDayToggle"
                          labelA={t('no', 'No')}
                          labelB={t('yes', 'Yes')}
                          labelText={t('allDay', 'All day')}
                          toggled={value}
                          onToggle={onChange}
                        />
                      )}
                    />
                  )}
                  <ResponsiveWrapper>
                    <Controller
                      name="appointmentDateTime"
                      control={control}
                      render={({ field, fieldState }) => (
                        <OpenmrsDatePicker
                          data-testid="datePickerInput"
                          id="datePickerInput"
                          invalid={!!fieldState?.error?.message}
                          invalidText={fieldState?.error?.message}
                          labelText={t('date', 'Date')}
                          minDate={earliestBookableDate}
                          onBlur={field.onBlur}
                          onChange={(date) => {
                            field.onChange({
                              ...field.value,
                              startDate: date,
                            });
                          }}
                          style={{ width: '100%' }}
                          value={field.value.startDate}
                        />
                      )}
                    />
                  </ResponsiveWrapper>

                  {!watch('isAllDayAppointment') && <TimeAndDuration t={t} control={control} errors={errors} />}
                </div>
              )}
            </div>
          </FormGroup>

          <BookingCapacity
            serviceName={watch('selectedService')}
            services={serviceTypes}
            startDate={watch('appointmentDateTime')?.startDate}
            startTime={watch('startTime')}
            timeFormat={watch('timeFormat')}
            duration={watch('duration')}
            isAllDay={watch('isAllDayAppointment')}
            isRecurring={isRecurringAppointment}
          />

          {getValues('selectedService') && (
            <FormGroup className={styles.formGroup} legendText="">
              <ResponsiveWrapper>
                <Workload
                  appointmentDate={watch('appointmentDateTime').startDate}
                  onWorkloadDateChange={handleWorkloadDateChange}
                  selectedService={watch('selectedService')}
                />
              </ResponsiveWrapper>
            </FormGroup>
          )}

          {isEditing ? (
            <FormGroup className={styles.formGroup} legendText={t('appointmentStatus', 'Appointment Status')}>
              <ResponsiveWrapper>
                <Controller
                  name="appointmentStatus"
                  control={control}
                  render={({ field: { onBlur, onChange, value, ref } }) => (
                    <BookingSelect
                      id="appointmentStatus"
                      invalid={!!errors?.appointmentStatus}
                      invalidText={errors?.appointmentStatus?.message}
                      labelText={t('selectAppointmentStatus', 'Select status')}
                      onBlur={onBlur}
                      onChange={onChange}
                      ref={ref}
                      value={value}
                      placeholder={t('selectAppointmentStatus', 'Select status')}
                      options={(appointmentStatuses ?? []).map((appointmentStatus) => ({
                        value: appointmentStatus,
                        label: t(appointmentStatus),
                      }))}
                    />
                  )}
                />
              </ResponsiveWrapper>
            </FormGroup>
          ) : null}

          <FormGroup className={styles.formGroup} legendText={t('provider', 'Provider')}>
            <ResponsiveWrapper>
              <Controller
                name="provider"
                control={control}
                render={({ field: { onChange, value, onBlur, ref } }) => (
                  <BookingSelect
                    id="provider"
                    labelText={t('selectProvider', 'Select a provider')}
                    onChange={onChange}
                    onBlur={onBlur}
                    ref={ref}
                    value={value}
                    placeholder={t('chooseProvider', 'Choose a provider')}
                    options={(providers?.providers ?? []).map((provider) => ({
                      value: provider.uuid,
                      label: provider.display,
                    }))}
                  />
                )}
              />
            </ResponsiveWrapper>
          </FormGroup>

          <FormGroup
            className={styles.formGroup}
            legendText={t('dateAppointmentScheduled', 'Date appointment scheduled')}>
            <ResponsiveWrapper>
              <Controller
                name="dateAppointmentScheduled"
                control={control}
                render={({ field, fieldState }) => (
                  <div style={{ width: '100%' }}>
                    <OpenmrsDatePicker
                      data-testid="dateAppointmentScheduledPickerInput"
                      id="dateAppointmentScheduledPickerInput"
                      invalid={!!fieldState?.error?.message}
                      invalidText={fieldState?.error?.message}
                      labelText={t('dateAppointmentIssued', 'Date appointment issued')}
                      maxDate={new Date()}
                      onBlur={field.onBlur}
                      onChange={field.onChange}
                      style={{ width: '100%' }}
                      value={field.value}
                    />
                  </div>
                )}
              />
            </ResponsiveWrapper>
          </FormGroup>

          <FormGroup className={styles.formGroup} legendText={t('note', 'Note')}>
            <ResponsiveWrapper>
              <Controller
                name="appointmentNote"
                control={control}
                render={({ field: { onChange, onBlur, value, ref } }) => (
                  <TextArea
                    enableCounter
                    id="appointmentNote"
                    value={value}
                    labelText={t('appointmentNoteLabel', 'Write an additional note')}
                    placeholder={t('appointmentNotePlaceholder', 'Write any additional points here')}
                    maxCount={255}
                    onChange={onChange}
                    onBlur={onBlur}
                    ref={ref}
                  />
                )}
              />
            </ResponsiveWrapper>
          </FormGroup>
        </Stack>
        <ButtonSet className={isTablet ? styles.tablet : styles.desktop}>
          <Button
            className={styles.button}
            onClick={() => closeWorkspace({ discardUnsavedChanges: true })}
            kind="secondary">
            {t('discard', 'Discard')}
          </Button>
          <Button className={styles.button} disabled={isSubmitting} type="submit">
            {t('saveAndClose', 'Save and close')}
          </Button>
        </ButtonSet>
      </Form>
    </Workspace2>
  );
};

/**
 * TimeAndDuration component for appointment form
 * Uses AppointmentFormData from module scope for strict typing.
 */
interface TimeAndDurationProps {
  t: ReturnType<typeof useTranslation>['t'];
  control: Control<AppointmentFormData>;
  errors: FieldErrors<AppointmentFormData>;
}

function TimeAndDuration({ t, control, errors }: TimeAndDurationProps) {
  return (
    <>
      <ResponsiveWrapper>
        <Controller
          name="startTime"
          control={control}
          render={({ field: { onChange, value } }) => (
            <TimePicker
              id="time-picker"
              pattern={time12HourFormatRegexPattern}
              invalid={!!errors?.startTime}
              invalidText={errors?.startTime?.message ? String(errors.startTime.message) : undefined}
              labelText={t('time', 'Time')}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
                onChange(event.target.value);
              }}
              style={{ marginLeft: '0.125rem', flex: 'none' }}
              value={value}>
              <Controller
                name="timeFormat"
                control={control}
                render={({ field: { value, onChange } }) => (
                  <TimePickerSelect
                    id="time-picker-select-1"
                    onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
                      onChange(event.target.value as 'AM' | 'PM')
                    }
                    value={value}
                    aria-label={t('time', 'Time')}>
                    <SelectItem value="AM" text="AM" />
                    <SelectItem value="PM" text="PM" />
                  </TimePickerSelect>
                )}
              />
            </TimePicker>
          )}
        />
      </ResponsiveWrapper>
      <ResponsiveWrapper>
        <Controller
          name="duration"
          control={control}
          render={({ field: { onChange, onBlur, value, ref } }) => (
            <NumberInput
              allowEmpty
              disableWheel
              hideSteppers
              id="duration"
              invalid={!!errors?.duration}
              invalidText={errors?.duration?.message ? String(errors.duration.message) : undefined}
              label={t('durationInMinutes', 'Duration (minutes)')}
              onBlur={onBlur}
              onChange={(event, state) => {
                const value = state?.value ?? (event.target as HTMLInputElement).value;
                onChange(value === '' ? null : Number(value));
              }}
              ref={ref}
              value={value ?? ''}
            />
          )}
        />
      </ResponsiveWrapper>
    </>
  );
}

export default AppointmentsForm;
