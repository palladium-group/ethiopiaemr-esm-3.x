import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PictStartVisitModal from './pict-start-visit.modal';

describe('PictStartVisitModal', () => {
  it('asks to start a visit for the patient and starts it on confirm', async () => {
    const user = userEvent.setup();
    const onStartVisit = jest.fn().mockResolvedValue(undefined);

    render(<PictStartVisitModal patientName="Selam Demo" closeModal={jest.fn()} onStartVisit={onStartVisit} />);

    expect(
      screen.getByText('Selam Demo has no active visit. Start an outpatient visit and open the PICT form?'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start visit' }));
    expect(onStartVisit).toHaveBeenCalled();
  });

  it('shows the error and lets the user try again when the visit cannot be started', async () => {
    const user = userEvent.setup();
    const onStartVisit = jest.fn().mockRejectedValue(new Error('Server error'));

    render(<PictStartVisitModal patientName="Selam Demo" closeModal={jest.fn()} onStartVisit={onStartVisit} />);
    await user.click(screen.getByRole('button', { name: 'Start visit' }));

    expect(await screen.findByText('The visit could not be started')).toBeInTheDocument();
    expect(screen.getByText('Server error')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start visit' })).toBeEnabled();
  });

  it('closes without starting a visit on cancel', async () => {
    const user = userEvent.setup();
    const closeModal = jest.fn();
    const onStartVisit = jest.fn();

    render(<PictStartVisitModal patientName="Selam Demo" closeModal={closeModal} onStartVisit={onStartVisit} />);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(closeModal).toHaveBeenCalled();
    expect(onStartVisit).not.toHaveBeenCalled();
  });
});
