import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button, Checkbox, InlineLoading } from '@carbon/react';
import { useLocation, type Location, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  getCoreTranslation,
  navigate,
  setSessionLocation,
  useConfig,
  useConnectivity,
  useSession,
} from '@openmrs/esm-framework';
import { useDefaultLocation, useLoginLocations } from './location-picker.resource';
import UserLoginLocationPicker from './user-location-picker.component';
import type { ConfigSchema } from '../config-schema';
import type { LoginReferrer } from '../login/login.component';
import styles from './location-picker.scss';

/**
 * Returns the path to navigate to for a returnToUrl, or null if the URL is not safe.
 * Only paths under the SPA base are permitted, preventing open-redirect attacks after login.
 * navigate() removes the first copy of the origin anywhere in its target, so a target that
 * still contains the origin is rejected.
 */
export function getSafeReturnTarget(url: string): string | null {
  if (!url || url.includes('\\')) {
    return null;
  }
  try {
    const parsed = new URL(url, window.location.origin);
    if (parsed.origin !== window.location.origin) {
      return null;
    }
    const spaBase = window.getOpenmrsSpaBase().replace(/\/?$/, '/');
    const target = parsed.pathname + parsed.search + parsed.hash;
    if (!target.startsWith(spaBase) || target.includes(window.location.origin)) {
      return null;
    }
    return target;
  } catch {
    return null;
  }
}

interface LocationPickerProps {
  hideWelcomeMessage?: boolean;
  currentLocationUuid?: string;
}

const LocationPickerView: React.FC<LocationPickerProps> = ({ hideWelcomeMessage, currentLocationUuid }) => {
  const { t } = useTranslation();
  const config = useConfig<ConfigSchema>();
  const { chooseLocation } = config;
  const isLoginEnabled = useConnectivity();
  const [searchParams] = useSearchParams();
  const checkboxId = useId();
  const isUpdateFlow = useMemo(() => searchParams.get('update') === 'true', [searchParams]);
  const { defaultLocation, updateDefaultLocation, savePreference, setSavePreference } =
    useDefaultLocation(isUpdateFlow);
  const {
    locations,
    isLoading: isLoadingLocations,
    error: locationsError,
    mutate: retryLoadingLocations,
  } = useLoginLocations(chooseLocation.restrictByUser);

  const { user, sessionLocation } = useSession();
  const { currentUser } = useMemo(
    () => ({
      currentUser: user?.display,
    }),
    [user],
  );

  const [activeLocation, setActiveLocation] = useState(() => {
    if (currentLocationUuid && hideWelcomeMessage) {
      return currentLocationUuid;
    }
    return sessionLocation?.uuid ?? defaultLocation;
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const hasAutoSelected = useRef(false);

  const { state } = useLocation() as unknown as Omit<Location, 'state'> & {
    state: LoginReferrer;
  };

  const changeLocation = useCallback(
    (locationUuid?: string, saveUserPreference?: boolean) => {
      setIsSubmitting(true);

      const referrer = state?.referrer;
      const returnToUrl = searchParams.get('returnToUrl');

      const sessionDefined = setSessionLocation(locationUuid, new AbortController());

      updateDefaultLocation(locationUuid, saveUserPreference);
      sessionDefined.then(() => {
        if (referrer && referrer.startsWith('/') && !['/', '/login', '/login/location'].includes(referrer)) {
          navigate({ to: '${openmrsSpaBase}' + referrer });
          return;
        }
        const returnTarget = returnToUrl ? getSafeReturnTarget(returnToUrl) : null;
        if (returnTarget) {
          navigate({ to: returnTarget });
        } else {
          navigate({ to: config.links.loginSuccess });
        }
      });
    },
    [state?.referrer, config.links.loginSuccess, updateDefaultLocation, searchParams],
  );

  // Handle cases where the location picker is disabled, there is only one location, or there are no locations.
  useEffect(() => {
    // `locations` is undefined until a response lands. Auto-selecting on a failed or in-flight fetch
    // would send the user on to the app with no session location at all and no visible error — the
    // list has to have actually loaded before an empty one means "this user has no login locations".
    if (isLoadingLocations || locationsError || !locations) {
      return;
    }

    // changeLocation's identity churns with the session store, so without this the effect can
    // re-fire and submit the same location twice.
    if (hasAutoSelected.current) {
      return;
    }
    hasAutoSelected.current = true;

    if (locations.length === 0) {
      changeLocation();
    } else if (locations.length === 1 || !chooseLocation.enabled) {
      // Auto-selected, not chosen by the user — don't persist it as their saved default (that POSTs
      // to the user's own account, which clinical roles can't do → 403). The single/only location is
      // re-resolved every login anyway, so there's nothing to remember.
      changeLocation(locations[0].uuid, false);
    }
  }, [locations, isLoadingLocations, locationsError, changeLocation, chooseLocation.enabled]);

  // Handle cases where the login location is present in the userProperties.
  useEffect(() => {
    if (isUpdateFlow) {
      return;
    }
    if (defaultLocation && !isSubmitting) {
      setActiveLocation(defaultLocation);
      changeLocation(defaultLocation, true);
    }
  }, [changeLocation, isSubmitting, defaultLocation, isUpdateFlow]);

  const handleSubmit = useCallback(
    (evt: React.FormEvent<HTMLFormElement>) => {
      evt.preventDefault();

      if (!activeLocation) {
        return;
      }

      changeLocation(activeLocation, savePreference);
    },
    [activeLocation, changeLocation, savePreference],
  );

  return (
    <div className={styles.locationPickerContainer}>
      <form onSubmit={handleSubmit}>
        <div className={styles.locationCard}>
          <div className={styles.paddedContainer}>
            <p className={styles.welcomeTitle}>
              {t('welcome', 'Welcome')} {currentUser}
            </p>
            <p className={styles.welcomeMessage}>
              {t(
                'selectYourLocation',
                'Select your location from the list below. Use the search bar to find your location.',
              )}
            </p>
          </div>
          <UserLoginLocationPicker
            locations={locations ?? []}
            isLoading={isLoadingLocations}
            error={locationsError}
            onRetry={retryLoadingLocations}
            selectedLocationUuid={activeLocation}
            onChange={(locationUuid) => setActiveLocation(locationUuid)}
          />
          <div className={styles.footerContainer}>
            <Checkbox
              className={styles.savePreferenceCheckbox}
              checked={savePreference}
              id={checkboxId}
              labelText={t('rememberLocationForFutureLogins', 'Remember my location for future logins')}
              onChange={(_, { checked }) => setSavePreference(checked)}
            />
            <Button
              className={styles.confirmButton}
              kind="primary"
              type="submit"
              disabled={!activeLocation || !isLoginEnabled || isSubmitting}>
              {isSubmitting ? (
                <InlineLoading className={styles.loader} description={t('submitting', 'Submitting')} />
              ) : (
                <span>{getCoreTranslation('confirm')}</span>
              )}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
};

export default LocationPickerView;
