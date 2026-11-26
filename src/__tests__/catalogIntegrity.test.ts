import { describe, it, expect } from 'vitest';
import catalog from '../data/questionCatalog.json';
import { getNextStepId } from '../services/flowEngine';

const flows = (catalog as any).flows as Record<string, { id: string; ja?: string; nein?: string }[]>;
const questions = (catalog as any).questions as Record<string, unknown>;
const TERMINALS = ['END', 'ABBRUCH'];

describe('Fragenkatalog: Flow-Konsistenz', () => {
  describe.each(Object.keys(flows))('Flow %s', (groupId) => {
    const steps = flows[groupId];
    const stepIds = new Set(steps.map((s) => s.id));

    it('jeder Schritt verweist auf eine existierende Frage', () => {
      const missing = steps.map((s) => s.id).filter((id) => !(id in questions));
      expect(missing).toEqual([]);
    });

    it('alle ja/nein-Sprungziele existieren im selben Flow oder sind END/ABBRUCH', () => {
      const dead = steps.flatMap((s) =>
        (['ja', 'nein'] as const)
          .filter((k) => s[k] && !TERMINALS.includes(s[k]!) && !stepIds.has(s[k]!))
          .map((k) => `${s.id}.${k} -> ${s[k]}`),
      );
      expect(dead).toEqual([]);
    });
  });

  // Bug 1: In den Kinder-Flows springt 10d.2 bei "Nein" auf das nicht existierende 10d.5
  // und beendet den Wizard vorzeitig (10d.6.1, 11.3.1, 11.2.1 und alle 12.x entfallen).
  it.each(['UMF_Kind', 'uUMF_Kind', 'Kind_14plus'])(
    '%s: 10d.2 -> Nein führt weiter in den Flow statt ins Leere',
    (groupId) => {
      const next = getNextStepId(groupId, '10d.2', 'Nein');
      expect(next).not.toBeNull();
      expect(flows[groupId].some((s) => s.id === next)).toBe(true);
    },
  );
});
