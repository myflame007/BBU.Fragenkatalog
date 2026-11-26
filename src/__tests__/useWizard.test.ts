import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useWizard } from '../hooks/useWizard';
import { makeClient } from './helpers';

// Setzt den Wizard über den gespeicherten Zustand direkt an einem Schritt auf
// (useWizard(null) liest 'wizard_state' aus dem localStorage).
const startAt = (groupId: string, stepId: string) => {
  localStorage.setItem(
    'wizard_state',
    JSON.stringify({
      clientData: makeClient(groupId),
      currentStepId: stepId,
      answers: {},
      history: [],
      isComplete: false,
    }),
  );
  return renderHook(() => useWizard(null));
};

type Hook = ReturnType<typeof startAt>;
const answer = (hook: Hook, value: string) => act(() => hook.result.current.handleAnswer(value));
const back = (hook: Hook) => act(() => hook.result.current.handleBack());

describe('useWizard: gespeicherter Zustand nach Abbruch', () => {
  // Bug 9: Der Abbruch-Dialog verspricht "Alle bisherigen Antworten werden verworfen" - der
  // Zustand mit den (sensiblen) Antworten blieb aber im localStorage.
  it('Abbrechen-Button: löscht den gespeicherten Zustand', () => {
    const hook = startAt('ARF_ARM', '5.2');
    answer(hook, 'Ja'); // 5.2, ein paar Antworten sammeln
    expect(localStorage.getItem('wizard_state')).not.toBeNull();

    answer(hook, 'Abbruch');

    expect(hook.result.current.isComplete).toBe(true);
    expect(localStorage.getItem('wizard_state')).toBeNull();
  });

  it('verweigerte Zustimmung (Flow-Ziel ABBRUCH): löscht den gespeicherten Zustand', () => {
    const hook = startAt('ARF_ARM', '0.1');

    answer(hook, 'Nein');

    expect(hook.result.current.isComplete).toBe(true);
    expect(localStorage.getItem('wizard_state')).toBeNull();
  });

  it('reguläres Ende des Flows (Zusammenfassung) behält den Zustand bis zum Speichern', () => {
    const hook = startAt('ARF_ARM', '0.1');

    answer(hook, 'Ja');

    expect(hook.result.current.isComplete).toBe(false);
    expect(localStorage.getItem('wizard_state')).not.toBeNull();
  });
});

describe('useWizard: Zurück und geänderte Antwort', () => {
  // Bug 2: handleBack lässt die Antworten des verlassenen Zweigs stehen, sie zählen weiter
  // in die Bewertung und landen im Submit. Flow ARF_ARM: 5.2 Ja -> 5.3 ..., 5.2 Nein -> 7.1.
  it('verwirft Antworten des verlassenen Zweigs, wenn eine frühere Antwort geändert wird', () => {
    const hook = startAt('ARF_ARM', '5.2');

    answer(hook, 'Ja'); // 5.2
    answer(hook, 'Ja'); // 5.3
    expect(hook.result.current.currentStepId).toBe('5.4');
    expect(hook.result.current.assessments['5.8']).toBe(true);

    back(hook); // -> 5.3
    back(hook); // -> 5.2
    expect(hook.result.current.currentStepId).toBe('5.2');

    answer(hook, 'Nein'); // anderer Zweig: weiter mit 7.1
    expect(hook.result.current.currentStepId).toBe('7.1');

    expect(hook.result.current.answers).not.toHaveProperty('5.3');
    expect(hook.result.current.assessments['5.8']).toBe(false);
    expect(hook.result.current.assessments['5.9']).toBe(false);
  });

  it('behält frühere Antworten, wenn nur die zuletzt gestellte Frage geändert wird', () => {
    const hook = startAt('ARF_ARM', '5.2');

    answer(hook, 'Ja'); // 5.2
    answer(hook, 'Ja'); // 5.3
    back(hook); // -> 5.3
    answer(hook, 'Nein'); // 5.3 neu beantworten

    expect(hook.result.current.answers['5.2']?.answer).toBe('Ja');
    expect(hook.result.current.answers['5.3']?.answer).toBe('Nein');
  });
});
