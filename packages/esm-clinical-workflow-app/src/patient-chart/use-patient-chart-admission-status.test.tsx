import { renderHook } from '@testing-library/react';
import useSWR from 'swr';
import { useConfig, useVisit } from '@openmrs/esm-framework';
import { useEmrConfiguration } from './use-emr-configuration';
import { usePatientChartAdmissionStatus } from './use-patient-chart-admission-status';

jest.mock('swr', () => ({
  __esModule: true,
  default: jest.fn(() => ({ data: undefined, error: undefined, isLoading: false, mutate: jest.fn() })),
}));

jest.mock('@openmrs/esm-framework', () => ({
  openmrsFetch: jest.fn(),
  restBaseUrl: '/openmrs/ws/rest/v1',
  useConfig: jest.fn(),
  useVisit: jest.fn(),
}));

jest.mock('./use-emr-configuration', () => ({
  useEmrConfiguration: jest.fn(),
}));

const mockedUseSWR = useSWR as jest.Mock;
const mockedUseConfig = useConfig as jest.Mock;
const mockedUseVisit = useVisit as jest.Mock;
const mockedUseEmrConfiguration = useEmrConfiguration as jest.Mock;

const emrConfiguration = {
  admissionEncounterType: { uuid: 'admission' },
  transferWithinHospitalEncounterType: { uuid: 'transfer' },
  exitFromInpatientEncounterType: { uuid: 'exit' },
};

describe('usePatientChartAdmissionStatus', () => {
  beforeEach(() => {
    mockedUseConfig.mockReturnValue({
      ipdDischargeEncounterTypeUuid: 'ipd-discharge',
      transferEncounterTypeUuid: 'transfer-from-config',
    });
    mockedUseEmrConfiguration.mockReturnValue({
      emrConfiguration,
      isLoadingEmrConfiguration: false,
    });
    mockedUseVisit.mockReturnValue({
      activeVisit: {
        uuid: 'visit-1',
        encounters: [
          {
            uuid: 'enc-1',
            encounterType: { uuid: 'admission' },
            encounterDatetime: '2026-01-01T08:00:00.000Z',
          },
          {
            uuid: 'enc-2',
            encounterType: { uuid: 'ipd-discharge' },
            encounterDatetime: '2026-01-03T08:00:00.000Z',
          },
        ],
      },
      isLoading: false,
      isValidating: false,
      mutate: jest.fn(),
    });
    mockedUseSWR.mockReturnValue({
      data: { data: { results: [{ visit: { uuid: 'visit-1' } }] } },
      isLoading: false,
      mutate: jest.fn(),
    });
  });

  it('reports an admitted patient with a clinical discharge and a pending admission request', () => {
    const { result } = renderHook(() => usePatientChartAdmissionStatus('patient-1'));

    expect(mockedUseVisit).toHaveBeenCalledWith('patient-1');
    expect(mockedUseSWR).toHaveBeenCalledWith(
      '/openmrs/ws/rest/v1/emrapi/inpatient/request?dispositionType=ADMIT&patients=patient-1&v=custom%3A%28visit%3A%28uuid%29%29',
      expect.any(Function),
    );
    expect(result.current.isPatientAdmitted).toBe(true);
    expect(result.current.isDischarged).toBe(true);
    expect(result.current.hasPendingAdmissionRequest).toBe(true);
  });

  it('does not look up admission requests when there is no patient', () => {
    renderHook(() => usePatientChartAdmissionStatus(''));

    expect(mockedUseVisit).toHaveBeenCalledWith(null);
    expect(mockedUseSWR).toHaveBeenCalledWith(null, expect.any(Function));
  });
});
