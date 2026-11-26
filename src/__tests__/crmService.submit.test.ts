import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applyOData } from './odataFake';
import { ava_bbu_kategoriebedurfniskategorie } from '../dataverse-gen/enums/ava_bbu_kategoriebedurfniskategorie';
import { ava_bbu_typbedurfniskategorie } from '../dataverse-gen/enums/ava_bbu_typbedurfniskategorie';
import { makeClient, answers as makeAnswers } from './helpers';

const CONTACT_ID = 'c0000000-0000-0000-0000-000000000001';
const ASSESSMENT_ID = 'a0000000-0000-0000-0000-00000000000a';
const OTHER_ASSESSMENT_ID = 'b0000000-0000-0000-0000-00000000000b';
const SITE_ID = '50000000-0000-0000-0000-000000000005';

const mocks = vi.hoisted(() => ({
  assessmentGetAll: vi.fn(),
  assessmentUpdate: vi.fn(),
  assessmentCreate: vi.fn(),
  categoryGetAll: vi.fn(),
  categoryCreate: vi.fn(),
  categoryDelete: vi.fn(),
  contactGet: vi.fn(),
  userGet: vi.fn(),
}));

// Die generierten Services laden das Power-Apps-SDK, das außerhalb des Power-Apps-Hosts nicht lauffähig ist.
vi.mock('../generated', () => ({
  ContactsService: { get: mocks.contactGet },
  Ava_bbu_beurteilungbesondererbedurfnissesService: {
    getAll: mocks.assessmentGetAll,
    update: mocks.assessmentUpdate,
    create: mocks.assessmentCreate,
  },
  Ava_bbu_bedurfniskategoriesService: {
    getAll: mocks.categoryGetAll,
    create: mocks.categoryCreate,
    delete: mocks.categoryDelete,
  },
  SystemusersService: { get: mocks.userGet },
}));

import { submitAssessment, CATEGORY_ID_MAP, type AssessmentSubmitPayload } from '../services/crmService';

type CategoryRow = {
  ava_bbu_bedurfniskategorieid: string;
  ava_bbu_typ: number;
  ava_bbu_kategorie: number;
  _ava_beurteilungbesondererbedurfnisseid_value: string;
};

let categories: CategoryRow[];

const category = (
  id: string,
  typ: number,
  kategorie: number,
  assessmentId = ASSESSMENT_ID,
): CategoryRow => ({
  ava_bbu_bedurfniskategorieid: id,
  ava_bbu_typ: typ,
  ava_bbu_kategorie: kategorie,
  _ava_beurteilungbesondererbedurfnisseid_value: assessmentId,
});

const payload = (overrides: Partial<AssessmentSubmitPayload> = {}): AssessmentSubmitPayload => ({
  contactId: CONTACT_ID,
  beurteilungId: ASSESSMENT_ID,
  answers: {},
  assessments: {},
  qualities: {},
  clientData: makeClient('ARF_ARM', { id: CONTACT_ID }),
  exportData: { metadata: { timestamp: '2026-01-01T00:00:00.000Z' }, evaluations: {} },
  ...overrides,
});

const updatedFields = () => mocks.assessmentUpdate.mock.calls[0][1] as Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  categories = [];

  mocks.assessmentGetAll.mockResolvedValue({
    success: true,
    data: [{ ava_bbu_beurteilungbesondererbedurfnisseid: ASSESSMENT_ID, _ava_bbu_standort_value: SITE_ID }],
  });
  mocks.assessmentUpdate.mockResolvedValue({ success: true });
  mocks.assessmentCreate.mockResolvedValue({
    success: true,
    data: { ava_bbu_beurteilungbesondererbedurfnisseid: ASSESSMENT_ID },
  });
  mocks.contactGet.mockResolvedValue({ success: true, data: { _ava_currentsiteid_value: SITE_ID } });
  mocks.userGet.mockResolvedValue({ success: true, data: {} });

  mocks.categoryGetAll.mockImplementation(async (options) => ({
    success: true,
    data: applyOData(categories, options),
  }));
  mocks.categoryCreate.mockResolvedValue({ success: true, data: {} });
  mocks.categoryDelete.mockImplementation(async (id: string) => {
    categories = categories.filter((c) => c.ava_bbu_bedurfniskategorieid !== id);
    return { success: true };
  });
});

describe('submitAssessment: bestehende Kategorien aufräumen', () => {
  // Bug 4: replaceGeneralCategories löschte alle "Allgemeine Beurteilung"- und "Psychische
  // Einschätzung"-Datensätze der Beurteilung - auch solche, die die App nie angelegt hat
  // (manuell erfasste Kategorien, Einschätzungen aus dem CMS).
  it('löscht nur Kategorien, die die App selbst verwaltet (Typ Allgemeine Beurteilung + Kategorie aus CATEGORY_ID_MAP)', async () => {
    categories = [
      category('k1-app-verwaltet', ava_bbu_typbedurfniskategorie.AllgemeineBeurteilung, CATEGORY_ID_MAP.cat_5),
      category('k2-manuell-schwangere', ava_bbu_typbedurfniskategorie.AllgemeineBeurteilung, ava_bbu_kategoriebedurfniskategorie.Schwangere),
      category('k3-psych-einschaetzung', ava_bbu_typbedurfniskategorie.PsychischeEinschtzung, CATEGORY_ID_MAP.cat_9),
      category('k4-andere-beurteilung', ava_bbu_typbedurfniskategorie.AllgemeineBeurteilung, CATEGORY_ID_MAP.cat_5, OTHER_ASSESSMENT_ID),
    ];

    const result = await submitAssessment(payload());

    expect(result.success).toBe(true);
    const deleted = mocks.categoryDelete.mock.calls.map(([id]) => id);
    expect(deleted).toEqual(['k1-app-verwaltet']);
  });

  it('räumt auch alle app-verwalteten Kategorien verschiedener Typen der Beurteilung auf (kein Duplikat bei erneutem Submit)', async () => {
    categories = [
      category('k1', ava_bbu_typbedurfniskategorie.AllgemeineBeurteilung, CATEGORY_ID_MAP.cat_1a),
      category('k2', ava_bbu_typbedurfniskategorie.AllgemeineBeurteilung, CATEGORY_ID_MAP.cat_10d),
      category('k3', ava_bbu_typbedurfniskategorie.AllgemeineBeurteilung, CATEGORY_ID_MAP.sonstiges),
    ];

    await submitAssessment(payload());

    expect(mocks.categoryDelete.mock.calls.map(([id]) => id).sort()).toEqual(['k1', 'k2', 'k3']);
  });
});

describe('submitAssessment: Felder der Beurteilung beim Update', () => {
  const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

  // Bug 5: Medizinische/psychologische Notwendigkeit und Zustimmung wurden nur gesetzt, wenn
  // wahr - alte Werte aus einer früheren Speicherung blieben bei erneutem Submit stehen.
  it('setzt Notwendigkeits-Datumsfelder und Zustimmung beim Update zurück, wenn sie nicht mehr zutreffen', async () => {
    await submitAssessment(payload({ assessments: {}, answers: {} }));

    const fields = updatedFields();
    expect(fields.ava_bbu_medbeurteilungnotwendig).toBeNull();
    expect(fields.ava_bbu_psycheinschatzungsbedarffestgestell).toBeNull();
    expect(fields.ava_bbu_zustimmung).toBe(false);
  });

  it('setzt die medizinische Notwendigkeit als Datum, wenn 5.9 oder 10a.9 zutrifft', async () => {
    await submitAssessment(payload({ assessments: { '5.9': true } }));

    const fields = updatedFields();
    expect(fields.ava_bbu_medbeurteilungnotwendig).toMatch(DATE_ONLY);
    expect(fields.ava_bbu_psycheinschatzungsbedarffestgestell).toBeNull();
  });

  it('setzt die psychologische Notwendigkeit als Datum, wenn 9b.10 zutrifft', async () => {
    await submitAssessment(payload({ assessments: { '9b.10': true } }));

    const fields = updatedFields();
    expect(fields.ava_bbu_psycheinschatzungsbedarffestgestell).toMatch(DATE_ONLY);
    expect(fields.ava_bbu_medbeurteilungnotwendig).toBeNull();
  });

  it('setzt die Zustimmung bei 0.1 = Ja', async () => {
    await submitAssessment(payload({ answers: makeAnswers({ '0.1': 'Ja' }) }));

    expect(updatedFields().ava_bbu_zustimmung).toBe(true);
  });
});
