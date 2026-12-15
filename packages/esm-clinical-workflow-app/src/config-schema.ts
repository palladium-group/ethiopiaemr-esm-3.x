import { Type, validator } from '@openmrs/esm-framework';
import notesConfigSchema, { type VisitNoteConfigObject } from './patient-notes/visit-note-config-schema';
import { Permissions } from './permission/permissions.constants';

/** Default for `mrnNumberLength`. Runtime code should use `useConfig<ClinicalWorkflowConfig>().mrnNumberLength`. */
export const DEFAULT_MRN_NUMBER_LENGTH = 6;

export const configSchema = {
  enforceTriagePrivileges: {
    _type: Type.Boolean,
    _description:
      'Enable role-based access control for triage variants. When false (default), all authenticated users can access all triage variants. When true, users must have specific privileges assigned.',
    _default: false,
  },
  triageDefinitions: {
    _type: Type.Array,
    _description:
      'Triage entry points shown as home sidebar links when enabled. Each item needs a stable `id`. Dashboard and homepage link extensions are registered at runtime from this list. After registering a new patient, the configured triage form opens directly. Default `routePath` is `${id}-triage` when `routePath` is left empty.',
    _default: [
      {
        id: 'adult',
        formUuid: 'ff723d59-0650-4b84-858d-c1045b690683',
        name: 'Adult Triage Form',
        displayName: 'Adult Triage',
        enabled: true,
        order: 0,
        privilege: Permissions.ViewAdultTriageDashboard,
      },
      {
        id: 'pediatric',
        formUuid: '070e7d10-c6b8-4540-9718-5908738039c3',
        name: 'Pediatrics Emergency Triage Form',
        displayName: 'Pediatric Triage',
        enabled: true,
        order: 1,
        privilege: Permissions.ViewPediatricTriageDashboard,
      },
      {
        id: 'emergency',
        formUuid: '4ff622f8-212e-4f0f-b6a6-1aa19d776ffb',
        name: 'Emergency Triage Form',
        displayName: 'Emergency Triage',
        enabled: true,
        order: 2,
        privilege: Permissions.ViewEmergencyTriageDashboard,
        routePath: 'emergency-triage',
      },
      {
        id: 'gynecological',
        formUuid: '1df88856-d54e-43e9-8ed2-dafde77c6081',
        name: 'GYN Triage Form',
        displayName: 'Gynecological Triage',
        enabled: true,
        order: 3,
        privilege: Permissions.ViewGynecologicalTriageDashboard,
      },
      {
        id: 'psychiatry',
        formUuid: 'fe0f8f4c-98ae-46a6-a882-66e61ef4b500',
        name: 'Psychiatry Triage',
        displayName: 'Psychiatry Triage',
        enabled: true,
        order: 4,
        privilege: Permissions.ViewPsychiatryTriageDashboard,
      },
    ],
    _elements: {
      id: {
        _type: Type.String,
        _description: 'Stable key for this triage (used in extension names and config lookups).',
      },
      formUuid: {
        _type: Type.UUID,
        _description: 'Form resource UUID opened for this triage after registration or from the triage banner.',
      },
      name: {
        _type: Type.String,
        _description: 'Form name label for the default triage form.',
      },
      displayName: {
        _type: Type.String,
        _description: 'Title shown in the sidebar and triage landing page header.',
      },
      enabled: {
        _type: Type.Boolean,
        _default: true,
      },
      order: {
        _type: Type.Number,
        _default: 0,
        _description: 'Relative order for listing triage definitions.',
      },
      privilege: {
        _type: Type.String,
        _description: 'Privilege checked when enforceTriagePrivileges is true.',
      },
      routePath: {
        _type: Type.String,
        _default: '',
        _description: 'Home sub-path for this triage. Leave empty to use `${id}-triage`.',
      },
      patientTypes: {
        _type: Type.Object,
        _default: {},
        _description: 'Deprecated; not used. Triage uses `formUuid` and `name` only.',
      },
    },
  },
  allowCbhiManualEntry: {
    _type: Type.Boolean,
    _description:
      'Allow CBHI manual entry of CBHI ID and Expiry Date instead of online search in MRU billing information.',
    _default: false,
  },
  billingVisitAttributeTypes: {
    _type: Type.Object,
    _description: 'Visit attribute type UUIDs for billing information',
    _default: {
      paymentMethod: 'e6cb0c3b-04b0-4117-9bc6-ce24adbda802',
      creditType: '5cd1eb62-e006-4146-bd22-80bc4d5bd2f7',
      creditTypeDetails: 'd824aa96-d2c7-4a52-aa8d-03f60a516083',
      paymentAttributesSummary: '3cc0102e-6c1f-41db-af72-4be6aa9eb27a',
      cbhi: {
        id: 'b4382a14-9d76-4615-87ae-c1457fa541f9',
        fullName: 'c242e7cf-a8bc-485a-878e-87bdf36575d3',
        accountNo: '6f5b3f9d-1dc6-4871-be4a-c7c59205ccac',
        membershipType: '935bb6fd-3aa0-4556-b4ec-8e227811579e',
        cbhiId: '2333b8ae-732a-4f0f-a192-ae84e1793071',
        insuredId: '7dc76b96-e889-48b4-aa26-3e2ac0add8d4',
        cbhiRegion: '6ce27d93-9595-4296-bb21-de1ff1f4c15e',
        cbhiZone: 'a62cb690-eb52-4aef-b279-70b26735a81f',
        cbhiWoreda: 'd45dc73c-9350-4323-84c3-22d3cfb53564',
        cbhiExpiryDate: '77704fac-33eb-4732-acb0-8c2b0b2a256f',
      },
      insurance: {
        insuranceId: 'd498a5e1-e7ed-4f6d-98f9-59aa4fb66686',
        insuranceName: 'e0ab3a3a-a8f2-4bc3-b442-cadfea0be3f3',
        insuranceCode: '3c14369b-a1d5-4ebb-a0c8-cb620bbfa0cf',
        insuranceZone: '50e0ce2f-8fa3-43da-9ab0-cd71d7d65c50',
        insuranceExpiryDate: '910e1dd1-a389-4019-95ea-8f0d862780c5',
        accidentDate: '8eb13ec7-4ae6-4755-88c5-3401710f61f0',
        accidentPlace: '6080c9f2-ef30-4d4d-b745-b2c397a4b69b',
        policeOfficerName: 'f16587ff-621c-4972-8923-8abf6df0f365',
        policeOfficerPhone: 'd4351d46-1590-4db2-b7c0-6517784c87d9',
        atFaultDriverPlateNo: '0a693807-43fc-45fc-9467-e1feff1a5998',
      },
      shi: {
        shiId: 'a30c0244-eba2-41ff-a273-71c168dd57f5',
        shiExpiryDate: '248574a5-a9af-481f-a08e-95b716867bb4',
        shiRegion: '544c1345-4957-4f28-a9f5-57bda9ed9ab8',
        shiZone: '8a4ceee3-85df-42c5-a774-92703f64fee1',
        shiWoreda: '863f1993-68e0-43d2-b60b-e628767a9da3',
      },
      creditCompany: 'c760c7d2-a44e-480c-bc70-623b2a0db264',
      creditCompanyRegion: '2424a529-e096-4eb8-a7bb-f461c1c38c18',
      creditCompanyZone: 'c96f2407-df2a-40d8-80f3-df52c8be6419',
      creditCompanyWoreda: 'ffcde0b9-76ed-42b9-b6c8-bbd32e8e7ac7',
    },
  },
  cardValidity: {
    _type: Type.Object,
    _description: 'Card validity settings for consultation fee exemption',
    _default: {
      lastConsultationDateAttributeTypeUuid: 'c8e030e4-b778-43f1-b9f1-9878d655f412',
      validityDays: 30,
    },
  },

  visitTypeUuid: {
    _type: Type.String,
    _description: 'Visit type UUID',
    _default: '3371a4d4-f66f-4454-a86d-92c7b3da990c', // Outpatient
  },
  defaultQueueStatusUuid: {
    _type: Type.String,
    _description: 'Default queue entry status UUID (e.g. Waiting status)',
    _default: '167407AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  },
  finishedServiceQueueStatusUuid: {
    _type: Type.String,
    _description:
      'Queue entry status UUID used when finishing service from the patient chart banner (e.g. Finished Service)',
    _default: '167409AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  },
  visitQueueNumberAttributeTypeUuid: {
    _type: Type.String,
    _description: 'Visit attribute type UUID for queue number',
    _default: '14d4f066-15f5-102d-96e4-000c29c2a5d7',
  },
  triageVisitAttributeTypeUuid: {
    _type: Type.UUID,
    _description:
      'Visit attribute type UUID that stores the triage definition id on visits created from a triage page.',
    _default: 'c1f592f3-3c6e-44c9-ac2d-ddab90f705ba',
  },
  assignedQueueVisitAttributeTypeUuid: {
    _type: Type.UUID,
    _description: 'Visit attribute type UUID that stores the queue location assigned after triage.',
    _default: 'b8d2e4f1-6c3a-4e9b-a1f7-5d0c8e2b9473',
  },
  identifierSourceUuid: {
    _type: Type.String,
    _description:
      'Optional override for the patient identifier source UUID. Leave empty to resolve dynamically from OpenMRS Auto-Generation Options.',
    _default: '',
  },
  defaultIdentifierTypeUuid: {
    _type: Type.String,
    _description: 'OpenMRS ID',
    _default: 'dfacd928-0370-4315-99d7-6ec1c9f7ae76',
  },
  blockRegistrationOnUnverifiedMrnSequence: {
    _type: Type.Boolean,
    _description:
      'When true, patient registration is blocked if the MRN identifier source sequence state cannot be verified, preventing accidental initialization from default 195000.',
    _default: true,
  },
  medicoLegalCasesAttributeTypeUuid: {
    _type: Type.String,
    _description: 'Patient attribute type UUID for Medico Legal Cases',
    _default: '',
  },
  disabilityStatusAttributeTypeUuid: {
    _type: Type.String,
    _description:
      'Person attribute type UUID for disability type. Stored as a semicolon-separated list: `none`, or tokens `vision_loss`, `hearing_loss`, `mobility_impairment`, and optionally `other:<free text>`.',
    _default: '',
  },
  healthIdLookupUrl: {
    _type: Type.String,
    _description:
      'Base URL for the Health ID lookup API. The healthId will be appended as a query parameter (e.g. openmrs/ws/rest/v1/module/mpi/patient → ?healthId=<value>).',
    _default: 'openmrs/ws/rest/v1/ethiopiaemrcustommodule/mpi/patient',
  },
  healthIdIdentifierTypeUuid: {
    _type: Type.String,
    _description:
      'Patient identifier type UUID used to store the Health ID in OpenMRS. Required to persist the health ID alongside the default OpenMRS identifier.',
    _default: 'cce42242-9e55-40a6-8739-1e6be1369bbe',
  },
  mrnNumberLength: {
    _type: Type.Number,
    _description:
      'Required digit length for the optional MRN field on triage patient registration. When provided, the value must be numeric and exactly this many digits.',
    _default: DEFAULT_MRN_NUMBER_LENGTH,
    _validators: [validator((v) => Number.isInteger(v) && v > 0, 'Must be a positive integer.')],
  },
  mrnIdentifierTypeUuid: {
    _type: Type.String,
    _description:
      'Patient identifier type UUID used to persist the optional MRN on patient registration. When empty, the MRN is validated in the form but not saved as an identifier. The identifier type metadata should set uniqueness behavior to UNIQUE (see mrn_number.csv).',
    _default: '',
  },
  bloodTypeAttributeTypeUuid: {
    _type: Type.String,
    _description:
      'Person attribute type UUID for storing blood type (e.g. "A+", "O-", "B+"). If not set, blood type from Health ID lookup will not be persisted.',
    _default: '',
  },
  phoneAttributeTypeUuid: {
    _type: Type.String,
    _description:
      'Person attribute type UUID for storing phone number. If not set, phone number from Health ID lookup will not be persisted.',
    _default: '',
  },
  emailAttributeTypeUuid: {
    _type: Type.String,
    _description:
      'Person attribute type UUID for storing email address. If not set, email from Health ID lookup will not be persisted.',
    _default: '',
  },
  allergySeverityConceptUuids: {
    _type: Type.Object,
    _description:
      'Concept UUIDs for allergy severity levels. Used to map severity strings from Health ID to OpenMRS concepts.',
    _default: {
      mild: '1498AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      moderate: '1499AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      severe: '1500AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    },
  },
  emergencyLocationTags: {
    _type: Type.Array,
    _elements: {
      _type: Type.String,
    },
    _description:
      'Location tag names for emergency locations. Can specify multiple tags to support future OPD/IPD emergency separation.',
    _default: ['Emergency'],
  },
  emergencyLocationTagUuid: {
    _type: Type.UUID,
    _description: 'Location tag UUID for emergency locations.',
    _default: 'aa045812-4237-450e-8443-6294587323e8',
  },
  queueLocationTagName: {
    _type: Type.String,
    _description: 'Location tag name used to fetch default queue locations.',
    _default: 'queue location',
  },
  medicalRecordingUnitLocationTagUuid: {
    _type: Type.UUID,
    _description:
      'Location tag UUID used to identify locations (e.g. MRU) that should see visits from all locations (no location filter).',
    _default: 'b2b1f7aa-4c4f-4f26-8a45-6c8a1f5b2b2b',
  },
  medicalRecordingUnitLocationTagName: {
    _type: Type.String,
    _description:
      'Fallback location tag name used when the configured MRU tag UUID does not match server data. Match is case-insensitive against tag display.',
    _default: 'Medical Recording Unit',
  },
  diagnosisConceptClass: {
    _type: Type.UUID,
    _default: '8d4918b0-c2cc-11de-8d13-0010c6dffd0f',
    _description: 'The concept class UUID for diagnoses',
  },
  isPrimaryDiagnosisRequired: {
    _type: Type.Boolean,
    _default: true,
    _description: 'Indicates whether a primary diagnosis is required when submitting a visit note',
  },
  showOrderBasketDiagnosisBanner: {
    _type: Type.Boolean,
    _default: true,
    _description:
      'When true, shows a warning banner in the order basket if the active visit has no primary (rank 1) diagnosis. Order save enforcement is controlled only by the ethiopiaemrcore backend global properties.',
  },
  showOrderBasketPaymentMethodBanner: {
    _type: Type.Boolean,
    _default: true,
    _description:
      'When true, shows a warning banner in the order basket if the active visit has no payment method recorded at MRU. Order save enforcement is controlled only by the ethiopiaemrcore backend global properties.',
  },
  visitNoteConfig: notesConfigSchema,
  disableEmptyTabs: {
    _type: Type.Boolean,
    _default: false,
    _description: 'Disable notes/tests/medications/encounters tabs when empty',
  },
  encounterEditableDuration: {
    _type: Type.Number,
    _default: 0,
    _description:
      'The number of minutes an encounter is editable after it is created. 0 means the encounter is editable forever.',
  },
  encounterEditableDurationOverridePrivileges: {
    _type: Type.Array,
    _elements: {
      _type: Type.String,
    },
    _default: [],
    _description:
      'The privileges that allow users to edit encounters even after the editable duration (set by `encounterEditableDuration`) has expired. Any privilege in the list is sufficient to edit the encounter.',
  },
  notesConceptUuids: {
    _type: Type.Array,
    _elements: {
      _type: Type.ConceptUuid,
    },
    _default: ['162169AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'],
  },
  showAllEncountersTab: {
    _type: Type.Boolean,
    _description: 'Shows the All Encounters Tab of Patient Visits section in Patient Chart',
    _default: true,
  },
  drugOrderTypeUUID: {
    _type: Type.UUID,
    _description: "UUID for the 'Drug' order type to fetch medications",
    _default: '131168f4-15f5-102d-96e4-000c29c2a5d7',
  },
  admissionRequestFormUuid: {
    _type: Type.UUID,
    _description: 'UUID of the admission request form used to request inpatient admission',
    _default: '5e725bad-750e-4d31-b4bc-cab4c9ea63ff',
  },
  admissionRequestFormName: {
    _type: Type.String,
    _description: 'Display name for the admission request form workspace title',
    _default: 'Admission Request Form',
  },
  patientTransferFormUuid: {
    _type: Type.UUID,
    _description: 'UUID of the patient transfer form',
    _default: '94d5788f-6aaf-4ef6-b56e-1c71749cfa3e',
  },
  transferEncounterTypeUuid: {
    _type: Type.UUID,
    _description: 'UUID of the Intra-Hospital Transfer encounter type',
    _default: '7b68d557-85ef-4fc8-b767-4fa4f5eb5c23',
  },
  transferNoteConceptUuid: {
    _type: Type.UUID,
    _description: 'UUID of the Transfer Note concept',
    _default: 'f4162fe3-f7e3-4062-9bb3-aa1a4b1044a5',
  },
  transferDestinationLocationConceptUuid: {
    _type: Type.UUID,
    _description:
      'UUID of the destination location concept on the patient transfer form (must match the ui-select-extended field concept)',
    _default: 'e7fafac8-1490-4370-b47e-1c6baeae9cf7',
  },
  recentDiagnosesCount: {
    _type: Type.Number,
    _default: 5,
    _description: 'Maximum number of recent diagnoses to display in the Recent Diagnoses widget.',
    _validators: [validator((v) => Number.isInteger(v) && v > 0, 'Must be a positive integer.')],
  },
  immunizationFormUuid: {
    _type: Type.UUID,
    _default: '4ab5c6d7-e8f9-4012-3901-4c5d6e7f8901',
  },
  immunizationFormName: {
    _type: Type.String,
    _default: 'Routine Immunization Register',
  },
  inPatientVisitTypeUuid: {
    _type: Type.UUID,
    _description: 'Visit type UUID for inpatient visits; used to enable discharge actions',
    _default: 'a73e2ac6-263b-47fc-99fc-e0f2c09fc914',
  },
  inpatientDischargeFormUuid: {
    _type: Type.UUID,
    _description: 'UUID of the Admission Discharge (IPD Discharge) form opened from the patient chart',
    _default: 'ea36f403-c2d3-42e7-93d1-af5cf59d6f22',
  },
  inpatientDischargeFormName: {
    _type: Type.String,
    _description: 'Display name for the Admission Discharge form workspace title',
    _default: 'Admission Discharge',
  },
  ipdDischargeEncounterTypeUuid: {
    _type: Type.UUID,
    _description: 'IPD Discharge encounter type UUID (doctor clinical discharge form)',
    _default: '7e618d13-ffdb-4650-9a97-10ccd16ca36d',
  },
  nurseDischargeConfirmationEncounterTypeUuid: {
    _type: Type.UUID,
    _description: 'Encounter type created when a nurse confirms discharge readiness',
    _default: '3219a73c-a168-4b5b-85e0-4de306d0aed4',
  },
  nurseDischargeConfirmationConceptUuid: {
    _type: Type.UUID,
    _description: 'Obs concept for nurse confirmed discharge readiness',
    _default: 'f41cb314-b8b2-4a84-8071-dcfdabc2a040',
  },
  nurseDischargeConfirmationYesConceptUuid: {
    _type: Type.UUID,
    _description: 'Coded Yes answer concept stored on nurse discharge confirmation obs',
    _default: '1065AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  },
  legacySummaryDisplayEnabled: {
    _type: Type.Boolean,
    _default: true,
    _description: 'When false, hides the Legacy Summary patient chart dashboard tab.',
  },
  pict: {
    formUuid: {
      _type: Type.UUID,
      _description: 'PICT HIV Testing form opened from the PICT page.',
      _default: '45daaeb4-e83e-4a10-afb7-c63e0d944aa9',
    },
    formName: {
      _type: Type.String,
      _description: 'Name of the PICT HIV Testing form (used as the workspace title).',
      _default: 'PICT HIV Testing Form',
    },
    encounterTypeUuid: {
      _type: Type.UUID,
      _description: 'Encounter type saved by the PICT HIV Testing form.',
      _default: '808198f3-3bdc-41f5-9079-d3f9f44c3348',
    },
    eligibilityConceptUuid: {
      _type: Type.UUID,
      _description:
        'Triage question "Eligibility for HIV testing". Patients answered with the eligible answer today are listed on the PICT page.',
      _default: '1d66254c-9e11-4f19-808b-15c5d0661a92',
    },
    eligibleAnswerConceptUuid: {
      _type: Type.UUID,
      _description: 'Answer to the eligibility question meaning the patient is eligible.',
      _default: '1065AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    },
    wantsTestConceptUuid: {
      _type: Type.UUID,
      _description:
        'Triage question "Want to test for HIV?", asked when the patient is not eligible. Patients answered Yes today are listed on the PICT page too.',
      _default: 'ac618c2e-3c29-44c6-b993-7cf4bac618ab',
    },
    wantsTestYesAnswerConceptUuid: {
      _type: Type.UUID,
      _description: 'Answer to the "Want to test for HIV?" question meaning the patient wants a test.',
      _default: '1065AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    },
    sameDayTestConceptUuid: {
      _type: Type.UUID,
      _description:
        '"HIV test done on the same day" observation, saved automatically with a PICT result: Yes when triage sent the patient on the day of the test, No when it was on an earlier day. Not saved for patients triage did not send.',
      _default: '53a77c6e-02bb-51ac-8f09-5265c3929ca7',
    },
    sameDayYesAnswerConceptUuid: {
      _type: Type.UUID,
      _description: 'Yes answer of the same-day question.',
      _default: '1065AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    },
    sameDayNoAnswerConceptUuid: {
      _type: Type.UUID,
      _description: 'No answer of the same-day question.',
      _default: '1066AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    },
    consentConceptUuid: {
      _type: Type.UUID,
      _description: 'PICT form question "Informed consent for HIV testing given?".',
      _default: 'a0393a91-a624-47ee-b1fa-1ad0d0a8ce7d',
    },
    consentDeclinedAnswerConceptUuid: {
      _type: Type.UUID,
      _description: 'Answer to the consent question meaning no consent (the test was not done).',
      _default: '1066AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    },
    finalResultConceptUuid: {
      _type: Type.UUID,
      _description: 'PICT form question holding the final HIV test result.',
      _default: 'e16fa844-c5bf-4a85-9e01-d9a2b1b7528d',
    },
    positiveConceptUuid: {
      _type: Type.UUID,
      _description: 'Result answer: HIV positive.',
      _default: '703AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    },
    negativeConceptUuid: {
      _type: Type.UUID,
      _description: 'Result answer: HIV negative.',
      _default: '664AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    },
    inconclusiveConceptUuid: {
      _type: Type.UUID,
      _description: 'Result answer: inconclusive.',
      _default: '1138AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    },
    retestDateConceptUuid: {
      _type: Type.UUID,
      _description:
        'PICT form question holding the retest date for an inconclusive result. The form fills it in (14 days by default); a retest appointment is booked for that date.',
      _default: '5096AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    },
    retestAppointmentServiceUuid: {
      _type: Type.UUID,
      _description: 'Appointment service used for the retest appointment ("PICT Retest").',
      _default: '765dd6c2-3852-48ef-a98f-fc402d1d7356',
    },
    retestAppointmentStartTime: {
      _type: Type.String,
      _description: 'Start time (HH:mm) of the retest appointment on the retest date.',
      _default: '08:30',
    },
    retestAppointmentDurationMinutes: {
      _type: Type.Number,
      _description: 'Length of the retest appointment in minutes.',
      _default: 30,
    },
  },
};

export interface PictConfig {
  formUuid: string;
  formName: string;
  encounterTypeUuid: string;
  eligibilityConceptUuid: string;
  eligibleAnswerConceptUuid: string;
  wantsTestConceptUuid: string;
  wantsTestYesAnswerConceptUuid: string;
  sameDayTestConceptUuid: string;
  sameDayYesAnswerConceptUuid: string;
  sameDayNoAnswerConceptUuid: string;
  consentConceptUuid: string;
  consentDeclinedAnswerConceptUuid: string;
  finalResultConceptUuid: string;
  positiveConceptUuid: string;
  negativeConceptUuid: string;
  inconclusiveConceptUuid: string;
  retestDateConceptUuid: string;
  retestAppointmentServiceUuid: string;
  retestAppointmentStartTime: string;
  retestAppointmentDurationMinutes: number;
}

export interface PatientTypeConfig {
  displayName: string;
  formUuid: string;
  formName: string;
}

export interface TriageDefinitionConfig {
  id: string;
  formUuid: string;
  name: string;
  displayName: string;
  enabled: boolean;
  order: number;
  privilege: string;
  /** When unset or empty, routes use `${id}-triage`. */
  routePath?: string;
  /** @deprecated Not used; kept for config compatibility. */
  patientTypes?: Record<string, PatientTypeConfig>;
}

export type ClinicalWorkflowConfig = {
  enforceTriagePrivileges: boolean;
  triageDefinitions: Array<TriageDefinitionConfig>;
  defaultQueueStatusUuid: string;
  finishedServiceQueueStatusUuid: string;
  visitQueueNumberAttributeTypeUuid: string;
  triageVisitAttributeTypeUuid: string;
  assignedQueueVisitAttributeTypeUuid: string;
  allowCbhiManualEntry: boolean;
  billingVisitAttributeTypes: {
    paymentMethod: string;
    creditType: string;
    creditTypeDetails: string;
    paymentAttributesSummary: string;
    cbhi: {
      id: string;
      fullName: string;
      accountNo: string;
      membershipType: string;
      cbhiId: string;
      insuredId: string;
      cbhiRegion?: string;
      cbhiZone?: string;
      cbhiWoreda?: string;
      cbhiExpiryDate?: string;
    };
    insurance?: {
      insuranceId: string;
      insuranceName: string;
      insuranceCode: string;
      insuranceZone: string;
      insuranceExpiryDate: string;
      accidentDate: string;
      accidentPlace: string;
      policeOfficerName: string;
      policeOfficerPhone: string;
      atFaultDriverPlateNo: string;
    };
    shi?: {
      shiId: string;
      shiExpiryDate: string;
      shiRegion?: string;
      shiZone?: string;
      shiWoreda?: string;
    };
    creditCompany?: string;
    creditCompanyRegion?: string;
    creditCompanyZone?: string;
    creditCompanyWoreda?: string;
  };
  cardValidity: {
    lastConsultationDateAttributeTypeUuid: string;
    validityDays: number;
  };
  visitTypeUuid: string;
  identifierSourceUuid: string;
  defaultIdentifierTypeUuid: string;
  blockRegistrationOnUnverifiedMrnSequence: boolean;
  medicoLegalCasesAttributeTypeUuid: string;
  disabilityStatusAttributeTypeUuid: string;
  healthIdLookupUrl: string;
  healthIdIdentifierTypeUuid: string;
  mrnNumberLength: number;
  mrnIdentifierTypeUuid: string;
  bloodTypeAttributeTypeUuid: string;
  phoneAttributeTypeUuid: string;
  emailAttributeTypeUuid: string;
  allergySeverityConceptUuids: {
    mild: string;
    moderate: string;
    severe: string;
  };
  emergencyLocationTags: string[];
  emergencyLocationTagUuid: string;
  queueLocationTagName: string;
  medicalRecordingUnitLocationTagUuid: string;
  medicalRecordingUnitLocationTagName: string;
  admissionRequestFormUuid: string;
  admissionRequestFormName: string;
  patientTransferFormUuid: string;
  transferEncounterTypeUuid: string;
  transferNoteConceptUuid: string;
  transferDestinationLocationConceptUuid: string;
  recentDiagnosesCount: number;
  inPatientVisitTypeUuid: string;
  inpatientDischargeFormUuid: string;
  inpatientDischargeFormName: string;
  ipdDischargeEncounterTypeUuid: string;
  nurseDischargeConfirmationEncounterTypeUuid: string;
  nurseDischargeConfirmationConceptUuid: string;
  nurseDischargeConfirmationYesConceptUuid: string;
  legacySummaryDisplayEnabled: boolean;
  pict: PictConfig;
  showOrderBasketDiagnosisBanner: boolean;
  showOrderBasketPaymentMethodBanner: boolean;
  visitNoteConfig: VisitNoteConfigObject;
};

export interface VisitNoteConfig {
  diagnosisConceptClass: string;
  isPrimaryDiagnosisRequired: boolean;
  visitNoteConfig: VisitNoteConfigObject;
}

export interface ChartConfig {
  defaultFacilityUrl: string;
  disableChangingVisitLocation: boolean;
  disableEmptyTabs: boolean;
  encounterEditableDuration: number;
  encounterEditableDurationOverridePrivileges: Array<string>;
  freeTextFieldConceptUuid: string;
  logo: {
    alt: string;
    name: string;
    src: string;
  };
  notesConceptUuids: string[];
  offlineVisitTypeUuid: string;
  restrictByVisitLocationTag: boolean;
  showAllEncountersTab: boolean;
  showRecommendedVisitTypeTab: boolean;
  showServiceQueueFields: boolean; // used by extension from esm-service-queues-app
  showUpcomingAppointments: boolean; // used by extension from esm-appointments-app
  visitTypeResourceUrl: string;
  visitAttributeTypes: Array<{
    displayInThePatientBanner: boolean;
    required: boolean;
    showWhenExpression?: string;
    uuid: string;
  }>;
  visitDiagnosisConceptUuid: string;
  requireActiveVisitForEncounterTile: boolean;
  trueConceptUuid: string;
  falseConceptUuid: string;
  tileDefinitions: Array<{
    title: string;
    columns: Array<{
      title: string;
      concept: string;
      encounterType: string;
      hasSummary?: boolean;
    }>;
  }>;
  otherConceptUuid: string;
  drugOrderTypeUUID: string;
  patientTransferFormUuid: string;
  transferEncounterTypeUuid: string;
  transferNoteConceptUuid: string;
  transferDestinationLocationConceptUuid: string;
}

export interface ImmunizationRegisterConfig {
  immunizationFormUuid: string;
  immunizationFormName: string;
}
