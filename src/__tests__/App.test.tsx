import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { makeClient } from './helpers';

const mocks = vi.hoisted(() => ({
  getContext: vi.fn(),
  fetchClientById: vi.fn(),
}));

vi.mock('@microsoft/power-apps/app', () => ({ getContext: mocks.getContext }));

// Die generierten Services laden das Power-Apps-SDK, das außerhalb des Power-Apps-Hosts nicht lauffähig ist.
vi.mock('../generated', () => ({
  ContactsService: {},
  Ava_bbu_beurteilungbesondererbedurfnissesService: {},
  Ava_bbu_bedurfniskategoriesService: {},
  SystemusersService: {},
}));

vi.mock('../services/crmService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/crmService')>()),
  fetchClientById: mocks.fetchClientById,
  fetchClientByIfa: vi.fn(),
  fetchFamilyMembers: vi.fn().mockResolvedValue([]),
  submitAssessment: vi.fn(),
}));

import App from '../App';

const CONTACT_ID = 'c0000000-0000-0000-0000-000000000001';
const AGE_GATE_TITLE = 'Jugendliche*r (14-18J)';
const START_SCREEN_TEXT = /Bitte erfassen Sie die Basisdaten/;

const saveWizardState = (groupId: string, age: number, extra: { id?: string; isComplete?: boolean } = {}) =>
  localStorage.setItem(
    'wizard_state',
    JSON.stringify({
      clientData: makeClient(groupId, { id: extra.id ?? CONTACT_ID, age, firstName: 'Fritzi' }),
      currentStepId: extra.isComplete ? null : '001',
      answers: {},
      history: [],
      isComplete: extra.isComplete ?? false,
    }),
  );

const openAppWithContactId = (contactId?: string) =>
  mocks.getContext.mockResolvedValue({ app: { queryParams: contactId ? { contactId } : {} } });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetchClientById.mockResolvedValue(null);
});

describe('App: Wiederherstellen des gespeicherten Standes - Altersgate', () => {
  // Bug 7: Das Altersgate (Eltern oder direkt) gilt nur für begleitete Minderjährige. Beim
  // Wiederherstellen wurde die Gruppe nicht geprüft: 14-17-jährige UMF/uUMF bekamen den Dialog,
  // und "direkt" wechselte sie fälschlich auf den Katalog Kind_14plus (cat_1a statt cat_1b).
  it.each(['UMF_Kind', 'uUMF_Kind'])('%s, 15 Jahre: gespeicherter Stand wird ohne Altersgate fortgesetzt', async (groupId) => {
    saveWizardState(groupId, 15);
    openAppWithContactId(CONTACT_ID);

    render(<App />);

    await waitFor(() => expect(screen.queryByText(START_SCREEN_TEXT)).toBeNull());
    expect(screen.queryByText(AGE_GATE_TITLE)).toBeNull();
    expect(JSON.parse(localStorage.getItem('wizard_state')!).clientData.groupId).toBe(groupId);
  });

  it('begleitete Minderjährige (Kind_FAM_ARM_K_ARF_K_UMF_K), 15 Jahre: Altersgate wird angezeigt (bestehendes Verhalten)', async () => {
    saveWizardState('Kind_FAM_ARM_K_ARF_K_UMF_K', 15);
    openAppWithContactId(CONTACT_ID);

    render(<App />);

    expect(await screen.findByText(AGE_GATE_TITLE)).toBeTruthy();
  });

  it('Erwachsene: gespeicherter Stand wird ohne Altersgate fortgesetzt (bestehendes Verhalten)', async () => {
    saveWizardState('ARF_ARM', 30);
    openAppWithContactId(CONTACT_ID);

    render(<App />);

    await waitFor(() => expect(screen.queryByText(START_SCREEN_TEXT)).toBeNull());
    expect(screen.queryByText(AGE_GATE_TITLE)).toBeNull();
  });
});

describe('App: Datenschutz beim Wiederherstellen des gespeicherten Standes', () => {
  // Bug 9: Ohne contactId in der URL wurde der zuletzt bearbeitete Klient samt Antworten
  // wiederhergestellt (geteilte Geräte, App-Liste); mit beurteilungId aus der URL konnte der
  // Submit dessen Daten in eine fremde Beurteilung schreiben.
  it('ohne contactId in der URL wird ein gespeicherter Stand nicht wiederhergestellt, sondern verworfen', async () => {
    saveWizardState('ARF_ARM', 30);
    openAppWithContactId(undefined);

    render(<App />);

    await waitFor(() => expect(localStorage.getItem('wizard_state')).toBeNull());
    expect(screen.getByText(START_SCREEN_TEXT)).toBeTruthy();
  });

  it('mit anderer contactId in der URL wird der gespeicherte Stand verworfen (bestehendes Verhalten)', async () => {
    saveWizardState('ARF_ARM', 30, { id: 'd0000000-0000-0000-0000-000000000002' });
    openAppWithContactId(CONTACT_ID);

    render(<App />);

    await waitFor(() => expect(localStorage.getItem('wizard_state')).toBeNull());
  });

  it('mit passender contactId in der URL wird der gespeicherte Stand fortgesetzt (bestehendes Verhalten)', async () => {
    saveWizardState('ARF_ARM', 30);
    openAppWithContactId(CONTACT_ID);

    render(<App />);

    await waitFor(() => expect(screen.queryByText(START_SCREEN_TEXT)).toBeNull());
    expect(localStorage.getItem('wizard_state')).not.toBeNull();
  });
});
