import React from 'react';
import { render } from '@testing-library/react';
import { type Visit } from '@openmrs/esm-framework';
import { usePatientChartStore } from '@openmrs/esm-patient-common-lib';
import Pathology from './pathology.component';
import PathologyOrders from './pathology-orders.component';

jest.mock('@openmrs/esm-patient-common-lib', () => ({
  usePatientChartStore: jest.fn(),
}));

jest.mock('./pathology-orders.component', () => jest.fn(() => null));
jest.mock('./pathology-results.component', () => jest.fn(() => null));

const mockedUsePatientChartStore = usePatientChartStore as jest.Mock;
const mockedPathologyOrders = PathologyOrders as unknown as jest.Mock;

const patient = { id: 'patient-1' } as fhir.Patient;
const activeVisit = { uuid: 'visit-1' } as Visit;

describe('Pathology dashboard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('gives the orders panel the visit open in the patient chart, so the request form saves into it', () => {
    mockedUsePatientChartStore.mockReturnValue({ visitContext: activeVisit });

    render(<Pathology patient={patient} patientUuid="patient-1" />);

    expect(mockedUsePatientChartStore).toHaveBeenCalledWith('patient-1');
    expect(mockedPathologyOrders).toHaveBeenCalledWith(
      expect.objectContaining({ patientUuid: 'patient-1', visitContext: activeVisit }),
      expect.anything(),
    );
  });

  it('passes no visit when the patient chart has none open', () => {
    mockedUsePatientChartStore.mockReturnValue({ visitContext: null });

    render(<Pathology patient={patient} patientUuid="patient-1" />);

    expect(mockedPathologyOrders).toHaveBeenCalledWith(
      expect.objectContaining({ visitContext: undefined }),
      expect.anything(),
    );
  });
});
