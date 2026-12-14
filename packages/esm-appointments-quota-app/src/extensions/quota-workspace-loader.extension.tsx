import React from 'react';

/**
 * Renders nothing. The extension exists so this module loads on the appointments
 * dashboard and the patient chart, which lets startupApp replace the community
 * booking workspace before that form is opened.
 */
const QuotaWorkspaceLoader: React.FC = () => null;

export default QuotaWorkspaceLoader;
