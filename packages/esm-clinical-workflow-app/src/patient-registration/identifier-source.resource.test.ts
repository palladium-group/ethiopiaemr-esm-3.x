import { openmrsFetch } from '@openmrs/esm-framework';
import {
  isSequentialSourceUninitialized,
  resolveDefaultIdentifierConfig,
  selectAutoGenerationOption,
  type AutoGenerationOption,
} from './identifier-source.resource';

jest.mock('@openmrs/esm-framework', () => ({
  openmrsFetch: jest.fn(),
  restBaseUrl: '/openmrs/ws/rest/v1',
}));

const mockedOpenmrsFetch = openmrsFetch as jest.Mock;

describe('selectAutoGenerationOption', () => {
  const options: AutoGenerationOption[] = [
    {
      uuid: 'opt-disabled',
      identifierType: { uuid: 'type-mrn' },
      source: { uuid: 'src-disabled' },
      location: null,
      automaticGenerationEnabled: false,
    },
    {
      uuid: 'opt-global',
      identifierType: { uuid: 'type-mrn' },
      source: { uuid: 'src-global' },
      location: null,
      automaticGenerationEnabled: true,
    },
    {
      uuid: 'opt-loc-1',
      identifierType: { uuid: 'type-mrn' },
      source: { uuid: 'src-loc-1' },
      location: { uuid: 'loc-1' },
      automaticGenerationEnabled: true,
    },
    {
      uuid: 'opt-other-type',
      identifierType: { uuid: 'type-other' },
      source: { uuid: 'src-other' },
      location: { uuid: 'loc-1' },
      automaticGenerationEnabled: true,
    },
  ];

  it('prefers location-specific option when available', () => {
    expect(selectAutoGenerationOption(options, 'type-mrn', 'loc-1')?.source?.uuid).toBe('src-loc-1');
  });

  it('falls back to global option when location does not match', () => {
    expect(selectAutoGenerationOption(options, 'type-mrn', 'loc-2')?.source?.uuid).toBe('src-global');
  });

  it('ignores options with automaticGenerationEnabled set to false', () => {
    expect(selectAutoGenerationOption([options[0]], 'type-mrn', 'loc-1')).toBeUndefined();
  });

  it('returns undefined when two facilities exist without matching facility or global option', () => {
    const twoFacilityOptions: AutoGenerationOption[] = [
      {
        uuid: 'opt-facility-a',
        identifierType: { uuid: 'type-mrn' },
        source: { uuid: 'src-facility-a' },
        location: { uuid: 'facility-a' },
        automaticGenerationEnabled: true,
      },
      {
        uuid: 'opt-facility-c',
        identifierType: { uuid: 'type-mrn' },
        source: { uuid: 'src-facility-c' },
        location: { uuid: 'facility-c' },
        automaticGenerationEnabled: true,
      },
    ];

    expect(selectAutoGenerationOption(twoFacilityOptions, 'type-mrn', 'facility-b')).toBeUndefined();
    expect(selectAutoGenerationOption(twoFacilityOptions, 'type-mrn', 'facility-a')?.source?.uuid).toBe(
      'src-facility-a',
    );
  });
});

describe('isSequentialSourceUninitialized', () => {
  it('returns true when firstIdentifierBase is set and nextSequenceValue is -1, 0, null, or undefined', () => {
    expect(
      isSequentialSourceUninitialized({
        uuid: 'src-1',
        firstIdentifierBase: '195000',
        nextSequenceValue: -1,
      }),
    ).toBe(true);

    expect(
      isSequentialSourceUninitialized({
        uuid: 'src-1',
        firstIdentifierBase: '195000',
        nextSequenceValue: 0,
      }),
    ).toBe(true);

    expect(
      isSequentialSourceUninitialized({
        uuid: 'src-1',
        firstIdentifierBase: '195000',
        nextSequenceValue: null,
      }),
    ).toBe(true);

    expect(
      isSequentialSourceUninitialized({
        uuid: 'src-1',
        firstIdentifierBase: '195000',
      }),
    ).toBe(true);
  });

  it('returns false when nextSequenceValue is positive (initialized)', () => {
    expect(
      isSequentialSourceUninitialized({
        uuid: 'src-1',
        firstIdentifierBase: '195000',
        nextSequenceValue: 195001,
      }),
    ).toBe(false);

    expect(
      isSequentialSourceUninitialized({
        uuid: 'src-1',
        firstIdentifierBase: '000000',
        nextSequenceValue: 1,
      }),
    ).toBe(false);
  });

  it('returns false for non-sequential sources without firstIdentifierBase', () => {
    expect(
      isSequentialSourceUninitialized({
        uuid: 'src-remote',
        name: 'Remote Source',
      }),
    ).toBe(false);
  });
});

describe('resolveDefaultIdentifierConfig', () => {
  const mrnTypeUuid = 'dfacd928-0370-4315-99d7-6ec1c9f7ae76';

  const mockAutoGenAndSource = (sourceUuid: string, sourceResult: Promise<unknown>) => {
    mockedOpenmrsFetch.mockImplementation((url: string) => {
      if (url.includes('/idgen/autogenerationoption')) {
        return Promise.resolve({
          data: {
            results: [
              {
                uuid: 'opt-1',
                identifierType: { uuid: mrnTypeUuid },
                source: { uuid: sourceUuid },
                location: null,
                automaticGenerationEnabled: true,
              },
            ],
          },
        });
      }
      if (url.includes(`/idgen/identifiersource/${sourceUuid}`)) {
        return sourceResult;
      }
      return Promise.resolve({ data: {} });
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('resolves auto-generation source for configured MRN identifier type and checks uninitialized state', async () => {
    mockAutoGenAndSource(
      'dynamic-source-1',
      Promise.resolve({
        data: {
          uuid: 'dynamic-source-1',
          name: 'Facility MRN',
          firstIdentifierBase: '195000',
          nextSequenceValue: null,
          identifierType: { uuid: mrnTypeUuid },
        },
      }),
    );

    const resolved = await resolveDefaultIdentifierConfig({
      identifierTypeUuid: mrnTypeUuid,
      locationUuid: 'loc-a',
    });

    expect(resolved.identifierTypeUuid).toBe(mrnTypeUuid);
    expect(resolved.identifierSourceUuid).toBe('dynamic-source-1');
    expect(resolved.isSequenceUninitialized).toBe(true);
    expect(resolved.isMissingAutoGenerationOption).toBe(false);
    expect(resolved.sourceDetails?.firstIdentifierBase).toBe('195000');
  });

  it('flags isMissingAutoGenerationOption when no active AutoGenerationOption exists for MRN', async () => {
    mockedOpenmrsFetch.mockResolvedValue({ data: { results: [] } });

    const resolved = await resolveDefaultIdentifierConfig({
      identifierTypeUuid: mrnTypeUuid,
      locationUuid: 'loc-a',
    });

    expect(resolved.identifierSourceUuid).toBe('');
    expect(resolved.isSequenceUninitialized).toBe(false);
    expect(resolved.isMissingAutoGenerationOption).toBe(true);
  });

  it('marks isSequenceUninitialized false once nextSequenceValue is initialized', async () => {
    mockAutoGenAndSource(
      'initialized-src',
      Promise.resolve({
        data: {
          uuid: 'initialized-src',
          firstIdentifierBase: '200000',
          nextSequenceValue: 200001,
          identifierType: { uuid: mrnTypeUuid },
        },
      }),
    );

    const resolved = await resolveDefaultIdentifierConfig({
      identifierTypeUuid: mrnTypeUuid,
    });

    expect(resolved.identifierTypeUuid).toBe(mrnTypeUuid);
    expect(resolved.identifierSourceUuid).toBe('initialized-src');
    expect(resolved.isSequenceUninitialized).toBe(false);
    expect(resolved.sourceDetails?.firstIdentifierBase).toBe('200000');
  });

  it('does not fall back to another facility when current facility has no option and no global option exists', async () => {
    mockedOpenmrsFetch.mockResolvedValue({
      data: {
        results: [
          {
            uuid: 'opt-facility-a',
            identifierType: { uuid: mrnTypeUuid },
            source: { uuid: 'src-facility-a' },
            location: { uuid: 'facility-a' },
            automaticGenerationEnabled: true,
          },
        ],
      },
    });

    const resolved = await resolveDefaultIdentifierConfig({
      identifierTypeUuid: mrnTypeUuid,
      locationUuid: 'facility-b',
    });

    expect(resolved.identifierSourceUuid).toBe('');
    expect(resolved.isMissingAutoGenerationOption).toBe(true);
  });

  it('rejects when source details lookup fails and allowUnverifiedFallback is false', async () => {
    mockAutoGenAndSource('dynamic-source-1', Promise.reject(new Error('Network error')));

    await expect(
      resolveDefaultIdentifierConfig({
        identifierTypeUuid: mrnTypeUuid,
      }),
    ).rejects.toThrow('Network error');
  });

  it('allows unverified fallback when allowUnverifiedFallback is true', async () => {
    mockAutoGenAndSource('dynamic-source-1', Promise.reject(new Error('Network error')));

    const resolved = await resolveDefaultIdentifierConfig({
      identifierTypeUuid: mrnTypeUuid,
      allowUnverifiedFallback: true,
    });

    expect(resolved.identifierSourceUuid).toBe('dynamic-source-1');
    expect(resolved.sourceDetails).toBeNull();
    expect(resolved.isSequenceUninitialized).toBe(false);
  });
});
