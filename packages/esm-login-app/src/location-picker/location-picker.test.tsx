import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  navigate,
  openmrsFetch,
  setSessionLocation,
  setUserProperties,
  showSnackbar,
  useConfig,
  useConnectivity,
  useSession,
  type LoggedInUser,
  type Session,
  type FetchResponse,
} from '@openmrs/esm-framework';
import {
  mockResolvedLoginLocationsResponse,
  validatingLocationFailureResponse,
  validatingLocationSuccessResponse,
} from '../../__mocks__/locations.mock';
import { mockConfig } from '../../__mocks__/config.mock';
import renderWithRouter from '../test-helpers/render-with-router';
import LocationPickerView, { getSafeReturnTarget } from './location-picker-view.component';

const firstLocation = mockResolvedLoginLocationsResponse.data.results[0];
const secondLocation = mockResolvedLoginLocationsResponse.data.results[1];

// With restrictByUser (mockConfig default), useLoginLocations reads the backend-resolved list from
// /userlocation/loginlocation. Validation (useValidateLocationUuid) hits FHIR with _id=. Route by URL.
const routeFetch = async (url: unknown): Promise<FetchResponse<unknown>> => {
  const requestUrl = url as string;
  if (requestUrl.includes('_id=')) {
    return (
      requestUrl.includes(invalidLocationUuid) ? validatingLocationFailureResponse : validatingLocationSuccessResponse
    ) as FetchResponse<unknown>;
  }
  return mockResolvedLoginLocationsResponse as FetchResponse<unknown>;
};

const invalidLocationUuid = '2gf1b7d4-c865-4178-82b0-5932e51503d6';
const userUuid = '90bd24b3-e700-46b0-a5ef-c85afdfededd';

const mockOpenmrsFetch = jest.mocked(openmrsFetch);
const mockUseConfig = jest.mocked(useConfig);
const mockUseSession = jest.mocked(useSession);
const mockSetSessionLocation = jest.mocked(setSessionLocation);
const mockSetUserProperties = jest.mocked(setUserProperties);
const mockUseConnectivity = jest.mocked(useConnectivity);
const mockShowSnackbar = jest.mocked(showSnackbar);
const mockNavigate = jest.mocked(navigate);

function sessionWithDefaultLocation(defaultLocation?: string) {
  return {
    user: {
      display: 'Testy McTesterface',
      uuid: userUuid,
      userProperties: defaultLocation ? { defaultLocation } : {},
    } as LoggedInUser,
  } as Session;
}

describe('LocationPickerView', () => {
  beforeEach(() => {
    mockUseConnectivity.mockReturnValue(true);
    mockUseConfig.mockReturnValue(mockConfig);
    mockUseSession.mockReturnValue(sessionWithDefaultLocation());

    mockOpenmrsFetch.mockImplementation(routeFetch);

    mockSetSessionLocation.mockResolvedValue(undefined);
  });

  it('renders the welcome message and location selection form', () => {
    renderWithRouter(LocationPickerView, {
      currentLocationUuid: 'some-location-uuid',
      hideWelcomeMessage: false,
    });

    expect(screen.getByText(/welcome testy mctesterface/i)).toBeInTheDocument();
    expect(
      screen.getByText(/select your location from the list below. use the search bar to find your location/i),
    ).toBeInTheDocument();
  });

  it('only renders the locations returned for this user', async () => {
    renderWithRouter(LocationPickerView, {});

    await screen.findByRole('radio', { name: firstLocation.display });
    expect(screen.getByRole('radio', { name: secondLocation.display })).toBeInTheDocument();
  });

  it('disables the confirm button when no location is selected', () => {
    renderWithRouter(LocationPickerView, {});

    const confirmButton = screen.getByRole('button', { name: /confirm/i });
    expect(confirmButton).toBeDisabled();
  });

  it('enables the confirm button when a location is selected', async () => {
    const user = userEvent.setup();
    renderWithRouter(LocationPickerView, {});

    const confirmButton = screen.getByRole('button', { name: /confirm/i });
    expect(confirmButton).toBeDisabled();

    const location = await screen.findByRole('radio', { name: firstLocation.display });
    await user.click(location);

    expect(confirmButton).toBeEnabled();
  });

  describe('Saving location preference', () => {
    it('allows user to save their preferred location for future logins', async () => {
      const user = userEvent.setup();

      renderWithRouter(LocationPickerView, {});

      const location = await screen.findByRole('radio', { name: firstLocation.display });
      const checkbox = screen.getByLabelText(/remember my location for future logins/i);
      const submitButton = screen.getByRole('button', { name: /confirm/i });

      await user.click(location);
      expect(submitButton).toBeEnabled();

      await user.click(checkbox);
      expect(checkbox).toBeChecked();

      await user.click(submitButton);

      await waitFor(() => {
        expect(mockSetSessionLocation).toHaveBeenCalledWith(firstLocation.uuid, expect.anything());
      });

      expect(mockSetUserProperties).toHaveBeenCalledWith(userUuid, {
        defaultLocation: firstLocation.uuid,
      });

      await waitFor(() => {
        expect(mockShowSnackbar).toHaveBeenCalledWith(
          expect.objectContaining({
            kind: 'success',
            title: 'Location saved',
            subtitle: 'Your preferred location has been saved for future logins',
          }),
        );
      });
    });

    it('does not save preference when user submits without checking the checkbox', async () => {
      const user = userEvent.setup();

      renderWithRouter(LocationPickerView, {});

      const location = await screen.findByRole('radio', { name: firstLocation.display });
      const checkbox = screen.getByLabelText(/remember my location for future logins/i);
      const submitButton = screen.getByRole('button', { name: /confirm/i });

      await user.click(location);
      expect(checkbox).not.toBeChecked();

      await user.click(submitButton);

      await waitFor(() => {
        expect(mockSetSessionLocation).toHaveBeenCalledWith(firstLocation.uuid, expect.anything());
      });

      expect(mockSetUserProperties).not.toHaveBeenCalled();
      expect(mockShowSnackbar).not.toHaveBeenCalled();
    });

    it('automatically redirects when user has a valid saved location preference', async () => {
      mockUseSession.mockReturnValue(sessionWithDefaultLocation(firstLocation.uuid));

      renderWithRouter(LocationPickerView, {});

      await waitFor(() => {
        expect(mockSetSessionLocation).toHaveBeenCalledWith(firstLocation.uuid, expect.anything());
      });

      expect(mockSetUserProperties).not.toHaveBeenCalled();
    });

    it('shows location picker when saved location preference is invalid', async () => {
      mockUseSession.mockReturnValue(sessionWithDefaultLocation(invalidLocationUuid));

      renderWithRouter(LocationPickerView, {});

      const checkbox = screen.getByLabelText(/remember my location for future logins/i);
      expect(checkbox).toBeChecked();

      expect(screen.getByRole('button', { name: /confirm/i })).toBeInTheDocument();
      expect(mockSetSessionLocation).not.toHaveBeenCalled();
    });
  });

  describe('Updating location preference', () => {
    it('shows location picker when update=true is in URL params', () => {
      mockUseSession.mockReturnValue(sessionWithDefaultLocation(firstLocation.uuid));

      renderWithRouter(LocationPickerView, {}, { routes: ['?update=true'] });

      const checkbox = screen.getByLabelText(/remember my location for future logins/i);
      expect(checkbox).toBeChecked();

      expect(screen.getByRole('button', { name: /confirm/i })).toBeInTheDocument();
      expect(mockSetSessionLocation).not.toHaveBeenCalled();
    });

    it('allows user to update their preferred location', async () => {
      const user = userEvent.setup();

      mockUseSession.mockReturnValue(sessionWithDefaultLocation(firstLocation.uuid));

      renderWithRouter(LocationPickerView, {}, { routes: ['?update=true'] });

      const checkbox = screen.getByLabelText(/remember my location for future logins/i);
      expect(checkbox).toBeChecked();

      const location = await screen.findByRole('radio', { name: secondLocation.display });
      const submitButton = screen.getByRole('button', { name: /confirm/i });

      await user.click(location);
      await user.click(submitButton);

      await waitFor(() => {
        expect(mockSetSessionLocation).toHaveBeenCalledWith(secondLocation.uuid, expect.anything());
      });

      expect(mockSetUserProperties).toHaveBeenCalledWith(userUuid, {
        defaultLocation: secondLocation.uuid,
      });

      await waitFor(() => {
        expect(mockShowSnackbar).toHaveBeenCalledWith(
          expect.objectContaining({
            kind: 'success',
            title: 'Location updated',
            subtitle: 'Your preferred login location has been updated',
          }),
        );
      });
    });

    it('does not update preference when user selects the same location', async () => {
      const user = userEvent.setup();

      mockUseSession.mockReturnValue(sessionWithDefaultLocation(firstLocation.uuid));

      renderWithRouter(LocationPickerView, {}, { routes: ['?update=true'] });

      const checkbox = screen.getByLabelText(/remember my location for future logins/i);
      expect(checkbox).toBeChecked();

      const location = await screen.findByRole('radio', { name: firstLocation.display });
      const submitButton = screen.getByRole('button', { name: /confirm/i });

      await user.click(location);
      await user.click(submitButton);

      await waitFor(() => {
        expect(mockSetSessionLocation).toHaveBeenCalledWith(firstLocation.uuid, expect.anything());
      });

      expect(mockSetUserProperties).not.toHaveBeenCalled();
    });
  });

  it('auto-selects a lone location without saving it as the default preference', async () => {
    // A single resolved location auto-submits. The user never chose to remember it, and clinical
    // roles can't write their own account (POST /user/{uuid} → 403), so no preference is persisted.
    mockOpenmrsFetch.mockImplementation(async (url: unknown) => {
      const requestUrl = url as string;
      if (requestUrl.includes('_id=')) {
        return validatingLocationSuccessResponse as FetchResponse<unknown>;
      }
      return {
        data: { results: [{ uuid: firstLocation.uuid, display: firstLocation.display }] },
      } as FetchResponse<unknown>;
    });

    renderWithRouter(LocationPickerView, {});

    await waitFor(() => {
      expect(mockSetSessionLocation).toHaveBeenCalledWith(firstLocation.uuid, expect.anything());
    });
    expect(mockSetUserProperties).not.toHaveBeenCalled();
  });

  describe('when the login-location list fails to load', () => {
    // Regression: an empty `locations` used to be indistinguishable from a failed fetch, so the
    // auto-select effect submitted no location at all and navigated to the home page. The user
    // ended up logged in with no session location and never saw the error.
    const failingFetch = (status: number) => async (url: unknown) => {
      const requestUrl = url as string;
      if (requestUrl.includes('_id=')) {
        return validatingLocationSuccessResponse as FetchResponse<unknown>;
      }
      return Promise.reject({ response: { status } });
    };

    it.each([403, 500])('keeps the user on the picker and shows the error (HTTP %i)', async (status) => {
      mockOpenmrsFetch.mockImplementation(failingFetch(status));

      renderWithRouter(LocationPickerView, {});

      expect(await screen.findByText(/unable to load login locations/i)).toBeInTheDocument();
      expect(mockSetSessionLocation).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('reloads the list when the user clicks try again', async () => {
      const user = userEvent.setup();
      mockOpenmrsFetch.mockImplementation(failingFetch(403));

      renderWithRouter(LocationPickerView, {});

      await screen.findByText(/unable to load login locations/i);

      mockOpenmrsFetch.mockImplementation(routeFetch);
      await user.click(screen.getByRole('button', { name: /try again/i }));

      expect(await screen.findByRole('radio', { name: firstLocation.display })).toBeInTheDocument();
      expect(screen.queryByText(/unable to load login locations/i)).not.toBeInTheDocument();
    });
  });

  it('moves on without a session location when the user genuinely has none', async () => {
    // A *successful* empty response still means "this user has no login locations" — proceed, as
    // upstream does. Only a failed fetch must not take this path.
    mockOpenmrsFetch.mockImplementation(async (url: unknown) => {
      const requestUrl = url as string;
      if (requestUrl.includes('_id=')) {
        return validatingLocationSuccessResponse as FetchResponse<unknown>;
      }
      return { data: { results: [] } } as FetchResponse<unknown>;
    });

    renderWithRouter(LocationPickerView, {});

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith({ to: mockConfig.links.loginSuccess });
    });
    expect(mockSetSessionLocation).toHaveBeenCalledWith(undefined, expect.anything());
  });
});

describe('getSafeReturnTarget', () => {
  it('rejects an absolute external URL', () => {
    expect(getSafeReturnTarget('https://evil.com/openmrs/spa/home')).toBeNull();
  });

  it('accepts an absolute same-origin SPA URL', () => {
    expect(getSafeReturnTarget(`${window.location.origin}/openmrs/spa/home`)).toBe('/openmrs/spa/home');
  });

  it('rejects a protocol-relative external URL', () => {
    expect(getSafeReturnTarget('//evil.com/openmrs/spa/home')).toBeNull();
  });

  it('rejects a same-origin URL outside the SPA base', () => {
    expect(getSafeReturnTarget('/openmrs/admin/index.htm')).toBeNull();
  });

  it('rejects a javascript: URL', () => {
    expect(getSafeReturnTarget('javascript:alert(1)')).toBeNull();
  });

  it('rejects an empty string', () => {
    expect(getSafeReturnTarget('')).toBeNull();
  });

  it('accepts a valid same-origin SPA path', () => {
    expect(getSafeReturnTarget('/openmrs/spa/home')).toBe('/openmrs/spa/home');
  });

  it('accepts a valid same-origin SPA sub-path', () => {
    expect(getSafeReturnTarget('/openmrs/spa/patient/123/chart')).toBe('/openmrs/spa/patient/123/chart');
  });

  it('keeps the query string and the hash', () => {
    expect(getSafeReturnTarget('/openmrs/spa/home?tab=visits#summary')).toBe('/openmrs/spa/home?tab=visits#summary');
  });

  it('rejects a same-origin URL whose path starts with a double slash', () => {
    expect(getSafeReturnTarget(`${window.location.origin}//evil.example/x`)).toBeNull();
  });

  it('rejects a same-origin URL whose path starts with a slash and a backslash', () => {
    expect(getSafeReturnTarget(`${window.location.origin}/\\evil.example/x`)).toBeNull();
  });

  it('rejects a path that contains the origin', () => {
    expect(getSafeReturnTarget(`/${window.location.origin}/evil.example/x`)).toBeNull();
    expect(getSafeReturnTarget(`/openmrs/spa/${window.location.origin}/x`)).toBeNull();
  });

  it('rejects a query string or hash that contains the origin', () => {
    expect(getSafeReturnTarget(`/openmrs/spa/home?next=${window.location.origin}/x`)).toBeNull();
    expect(getSafeReturnTarget(`/openmrs/spa/home#${window.location.origin}/x`)).toBeNull();
  });
});

describe('returnToUrl open-redirect protection', () => {
  beforeEach(() => {
    mockUseConnectivity.mockReturnValue(true);
    mockUseConfig.mockReturnValue(mockConfig);
    mockUseSession.mockReturnValue(sessionWithDefaultLocation());
    mockOpenmrsFetch.mockImplementation(routeFetch);
    mockSetSessionLocation.mockResolvedValue(undefined);
    mockNavigate.mockClear();
  });

  async function confirmLocationWithReturnToUrl(returnToUrl: string) {
    const user = userEvent.setup();

    renderWithRouter(LocationPickerView, {}, { routes: [`?returnToUrl=${encodeURIComponent(returnToUrl)}`] });

    const location = await screen.findByRole('radio', { name: firstLocation.display });
    await user.click(location);
    await user.click(screen.getByRole('button', { name: /confirm/i }));

    await waitFor(() => {
      expect(mockSetSessionLocation).toHaveBeenCalledWith(firstLocation.uuid, expect.anything());
    });
  }

  it.each([
    ['an external URL', 'https://evil.com/steal-creds'],
    ['a path that contains the origin', `/${window.location.origin}/evil.example/x`],
    ['a path outside the SPA base', '/openmrs/admin/index.htm'],
    ['a query string that contains the origin', `/openmrs/spa/home?next=${window.location.origin}/x`],
  ])('rejects %s and navigates to loginSuccess', async (_, returnToUrl) => {
    await confirmLocationWithReturnToUrl(returnToUrl);

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith({ to: mockConfig.links.loginSuccess });
    });
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('accepts a valid same-origin SPA returnToUrl', async () => {
    await confirmLocationWithReturnToUrl('/openmrs/spa/home');

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith({ to: '/openmrs/spa/home' });
    });
  });

  it('passes an absolute same-origin URL to navigate() as a path with its query string and hash', async () => {
    await confirmLocationWithReturnToUrl(`${window.location.origin}/openmrs/spa/home?tab=visits#summary`);

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith({ to: '/openmrs/spa/home?tab=visits#summary' });
    });
  });
});
