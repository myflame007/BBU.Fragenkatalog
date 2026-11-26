import type { ClientData } from '../services/crmService';

export const makeClient = (groupId: string, overrides: Partial<ClientData> = {}): ClientData => ({
  id: '00000000-0000-0000-0000-000000000001',
  ifaNumber: 'TEST-1',
  firstName: 'Test',
  lastName: 'Klient',
  sex: 'w',
  birthDate: '1990-01-01',
  age: 30,
  nationality: 'Testland',
  familyStatus: '',
  motherTongue: 'Deutsch',
  groupId,
  language: 'de',
  ...overrides,
});

export const ans = (questionId: string, answer: string) => ({
  questionId,
  text: questionId,
  answer,
  timestamp: '2026-01-01T00:00:00.000Z',
});

export const answers = (entries: Record<string, string>) =>
  Object.fromEntries(Object.entries(entries).map(([id, a]) => [id, ans(id, a)]));
