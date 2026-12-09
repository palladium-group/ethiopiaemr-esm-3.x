import React, { useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import WardView from './ward-view/ward-view.component';
import HomePageComponent from './home/home-page.component';
import { GlobalCdsAlertProvider } from './in-patient/labourCareGuide/global-cds-alerts/global-cds-alert-context';
import GlobalCdsAlertDisplay from './in-patient/labourCareGuide/global-cds-alerts/global-cds-alert-display.component';

/**
 * The shell changes the address with single-spa, which does not notify this nested router.
 * Keep the ward routes aligned with the real URL.
 */
const SyncWardRoute: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const syncFromWindow = () => {
      const base = `${window.getOpenmrsSpaBase()}home/ward`;
      const pathname = window.location.pathname;
      if (!pathname.startsWith(base)) {
        return;
      }

      const rest = `${pathname.slice(base.length) || '/'}${window.location.search}`;
      const current = `${location.pathname}${location.search}`;
      if (rest !== current) {
        navigate(rest, { replace: true });
      }
    };

    window.addEventListener('single-spa:routing-event', syncFromWindow);
    return () => window.removeEventListener('single-spa:routing-event', syncFromWindow);
  }, [location.pathname, location.search, navigate]);

  return null;
};

const Root: React.FC = () => {
  // t('wards', 'Wards')
  const wardViewBasename = globalThis.getOpenmrsSpaBase() + 'home/ward';

  return (
    <main>
      <GlobalCdsAlertProvider>
        <BrowserRouter basename={wardViewBasename}>
          <SyncWardRoute />
          <GlobalCdsAlertDisplay />
          <Routes>
            <Route path="/" element={<HomePageComponent />} />
            <Route path="/:locationUuid" element={<WardView />} />
          </Routes>
        </BrowserRouter>
      </GlobalCdsAlertProvider>
    </main>
  );
};

export default Root;
