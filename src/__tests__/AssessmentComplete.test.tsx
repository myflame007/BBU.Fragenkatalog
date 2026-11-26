import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { answers, makeClient } from './helpers';

// Die generierten Services laden das Power-Apps-SDK, das außerhalb des Power-Apps-Hosts nicht lauffähig ist.
vi.mock('../generated', () => ({
  ContactsService: {},
  Ava_bbu_beurteilungbesondererbedurfnissesService: {},
  Ava_bbu_bedurfniskategoriesService: {},
  SystemusersService: {},
}));

vi.mock('../services/crmService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/crmService')>()),
  submitAssessment: vi.fn(),
  fetchFamilyMembers: vi.fn().mockResolvedValue([]),
}));

import { AssessmentComplete } from '../components/AssessmentComplete';
import { submitAssessment } from '../services/crmService';

const renderComplete = (groupId: string, given: Record<string, string>) =>
  render(
    <AssessmentComplete
      answers={answers(given)}
      assessments={{}}
      qualities={{}}
      clientData={makeClient(groupId)}
    />,
  );

describe('AssessmentComplete: Abbruch', () => {
  it('Abbrechen-Button (Antwort "Abbruch"): zeigt Abbruch-Ansicht ohne Speichern-Button (bestehendes Verhalten)', () => {
    renderComplete('ARF_ARM', { '0.1': 'Abbruch' });
    expect(screen.getByText('Gespräch abgebrochen')).toBeTruthy();
    expect(screen.queryByText(/Ergebnisse Speichern/)).toBeNull();
  });

  // Bug 3: Verweigerte Zustimmung führt im Flow auf ABBRUCH, wurde aber wie ein regulär
  // abgeschlossenes Gespräch behandelt (Speichern möglich, bestehende Kategorien werden ersetzt).
  it.each([
    ['ARF_ARM', '0.1'],
    ['FAM_Erwachsene', '0.1'],
    ['ARF_K_ARM_K_Erwachsene', '0.1'],
    ['Kind_FAM_ARM_K_ARF_K_UMF_K', '0.1a'],
    ['Kind_FAM_ARM_K_ARF_K_UMF_K', '0.4'],
    ['UMF_Kind', '01.1'],
    ['uUMF_Kind', '01.1'],
    ['Kind_14plus', '01.1'],
  ])('Gruppe %s: %s = Nein (Zustimmung verweigert) zeigt Abbruch-Ansicht ohne Speichern-Button', (groupId, questionId) => {
    renderComplete(groupId, { [questionId]: 'Nein' });
    expect(screen.getByText('Gespräch abgebrochen')).toBeTruthy();
    expect(screen.queryByText(/Ergebnisse Speichern/)).toBeNull();
  });

  it('Zustimmung erteilt (0.1 = Ja): normale Zusammenfassung mit Speichern-Button', () => {
    renderComplete('ARF_ARM', { '0.1': 'Ja' });
    expect(screen.getByText('Zusammenfassung & Speichern')).toBeTruthy();
    expect(screen.getByText(/Ergebnisse Speichern/)).toBeTruthy();
  });

  it('Nein bei einer gewöhnlichen Frage (kein Abbruch-Ziel) lässt Speichern zu', () => {
    renderComplete('ARF_ARM', { '0.1': 'Ja', '5.1': 'Nein' });
    expect(screen.getByText(/Ergebnisse Speichern/)).toBeTruthy();
  });
});

describe('AssessmentComplete: gespeicherter Zustand nach dem Speichern', () => {
  const clickSave = () => fireEvent.click(screen.getByText(/Ergebnisse Speichern/));

  // Bug 9: Nach erfolgreichem Speichern blieb der Wizard-Zustand (Antworten zu Gewalt, LGBTI,
  // Psyche) im localStorage und konnte später wiederhergestellt werden.
  it('löscht den gespeicherten Wizard-Zustand nach erfolgreichem Speichern', async () => {
    vi.mocked(submitAssessment).mockResolvedValue({ success: true, id: 'a0000000-0000-0000-0000-00000000000a' });
    localStorage.setItem('wizard_state', JSON.stringify({ clientData: makeClient('ARF_ARM'), answers: {} }));
    renderComplete('ARF_ARM', { '0.1': 'Ja' });

    clickSave();

    await waitFor(() => expect(submitAssessment).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(localStorage.getItem('wizard_state')).toBeNull());
  });

  it('behält den Zustand, wenn das Speichern fehlschlägt (erneuter Versuch möglich)', async () => {
    vi.mocked(submitAssessment).mockRejectedValue(new Error('Dataverse nicht erreichbar'));
    localStorage.setItem('wizard_state', JSON.stringify({ clientData: makeClient('ARF_ARM'), answers: {} }));
    renderComplete('ARF_ARM', { '0.1': 'Ja' });

    clickSave();

    expect(await screen.findByText(/Dataverse nicht erreichbar/)).toBeTruthy();
    expect(localStorage.getItem('wizard_state')).not.toBeNull();
  });
});
