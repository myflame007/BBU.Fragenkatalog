import { describe, it, expect } from 'vitest';
import { calculateAssessments } from '../services/assessmentEngine';
import { answers, makeClient } from './helpers';

describe('assessmentEngine', () => {
  // Bug 3: cat_1a darf nur bei ausdrücklicher Zustimmung (0.4 = Ja) entstehen,
  // nicht bei jeder vorhandenen Antwort (auch nicht bei "Nein").
  describe('cat_1a bei begleiteten Kindern (Gruppe Kind_FAM_ARM_K_ARF_K_UMF_K)', () => {
    const client = makeClient('Kind_FAM_ARM_K_ARF_K_UMF_K', { age: 10 });

    it('0.4 = Ja setzt cat_1a', () => {
      expect(calculateAssessments(answers({ '0.4': 'Ja' }), client).cat_1a).toBe(true);
    });

    it('0.4 = Nein setzt cat_1a nicht', () => {
      expect(calculateAssessments(answers({ '0.4': 'Nein' }), client).cat_1a).toBeFalsy();
    });

    it('0.4 = Nicht beantwortet setzt cat_1a nicht', () => {
      expect(calculateAssessments(answers({ '0.4': 'Nicht beantwortet' }), client).cat_1a).toBeFalsy();
    });
  });

  // Bug 8: "Nicht beantwortet" wird als "Nein" gewertet. Bei 11.3/11.3.1 ist "Nein" aber der
  // Befund (kann nicht lesen/schreiben) - eine nicht beantwortete Frage darf keinen Befund erzeugen.
  describe('11.3 / 11.3.1 Lesen und Schreiben (Sonstiges)', () => {
    const client = makeClient('ARF_ARM');

    it.each(['11.3', '11.3.1'])('%s = Nein: Befund (sonstiges)', (id) => {
      const result = calculateAssessments(answers({ [id]: 'Nein' }), client);
      expect(result[id]).toBe(true);
      expect(result.sonstiges).toBe(true);
    });

    it.each(['11.3', '11.3.1'])('%s = Ja: kein Befund', (id) => {
      const result = calculateAssessments(answers({ [id]: 'Ja' }), client);
      expect(result[id]).toBeFalsy();
      expect(result.sonstiges).toBeFalsy();
    });

    it.each(['11.3', '11.3.1'])('%s = Nicht beantwortet: kein Befund', (id) => {
      const result = calculateAssessments(answers({ [id]: 'Nicht beantwortet' }), client);
      expect(result[id]).toBeFalsy();
      expect(result.sonstiges).toBeFalsy();
    });
  });
});
