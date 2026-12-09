import useSWR from 'swr';
import { openmrsFetch, restBaseUrl } from '@openmrs/esm-framework';

export interface CashPoint {
  uuid: string;
  name: string;
  description: string;
  retired: boolean;
}

export function useCashPoints() {
  const url = `${restBaseUrl}/cashier/cashPoint`;
  const { data, error, isLoading } = useSWR<{ data: { results: Array<CashPoint> } }>(url, openmrsFetch);

  return {
    cashPoints: data?.data?.results?.filter((cashPoint) => !cashPoint.retired) ?? [],
    isLoading,
    error,
  };
}
