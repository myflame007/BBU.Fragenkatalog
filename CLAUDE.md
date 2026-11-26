# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

React/TypeScript/Vite Power Apps Code App zur Beurteilung besonderer Bedürfnisse
bei BBU-Klient*innen. Läuft direkt im Power Platform Kontext (kein separates
Hosting, Auth über Power Apps Security Roles), Anbindung an Dataverse.
Ist KEIN eigenständig gehostetes Web-Frontend und hat KEIN eigenes Auth-System.

## Befehle

Package Manager ist **bun** (kein npm/yarn/pnpm).

- `bun install`
- `bun run dev` - Vite-Dev-Server (Port 5173, `power.config.json` erwartet `http://localhost:5173/`).
  Ohne Power-Apps-Host: URL-Parameter `?mock=1` lädt Mock-Klient (IFA `1468`) aus `mockCrmData.json`.
- `bun run build` - `tsc && vite build` (Typecheck ist Teil des Builds), Output in `dist/`
- `bun run lint` - ESLint auf `src/`, `--max-warnings 0` (inkl. React-Compiler-Rule)
- `bun run test` - vitest (jsdom, Testing Library), Tests in `src/__tests__/`; einzelne Datei:
  `bunx vitest run src/__tests__/<datei>`. Die generierten Services (`src/generated`) laden das
  Power-Apps-SDK und müssen in Tests gemockt werden (`vi.mock('../generated', ...)`).
  Playwright ist nur als devDependency eingetragen, keine Specs.
- Bekannte Bugs und Lösungsschritte: `BUGS.md` (Vorgehen dort: erst Test, dann Fix).
- `bun run generate` verweist auf `scripts/generate-datasources.ps1`, das nicht im Repo liegt.

## Architektur

Datenfluss: **Dataverse/Mock → `crmService` → `ClientData` → `useWizard` → Komponenten → `submitAssessment` → Dataverse**.

- **Einstieg (`App.tsx`)**: Ermittelt Kontakt-ID (`?contactId`/`?id`) und Beurteilungs-ID
  (`?beurteilungId`) aus `getContext().app.queryParams`, Fallback `window.location.search`
  bzw. Hash-Query. Lädt Klient via `fetchClientById`; ohne ID/Treffer erscheint `ManualStartForm`.
  Begleitete Minderjährige 14-17 (Gruppe `Kind_FAM_ARM_K_ARF_K_UMF_K`) gehen über `AgeGateModal`
  (direkt → Gruppe `Kind_14plus`, oder via Eltern). Wizard-State wird in `localStorage`
  (`wizard_state`) persistiert und nur wiederverwendet, wenn die Kontakt-ID zur URL passt.
- **Katalog-getriebener Wizard**: `src/data/questionCatalog.json` hat `questions` (nach ID, mehrsprachige
  `text`, `type` = Sprechtext | Direkte Fragen | Beobachtung | Bewertung | Info) und `flows`
  (pro Betreuungsgruppe eine geordnete Schrittliste mit `ja`/`nein`-Sprungzielen, `END`/`ABBRUCH`).
  Die Gruppen-ID kommt aus `mapClientGroup()` in `crmService.ts` (Dataverse-OptionSet `ava_clientgroup`
  + Alter) und muss zu einem Key in `flows` passen, sonst wirft `useWizard` einen Fehler.
- **`flowEngine.ts`**: reine Navigation über `flows` (`getNextStepId`, `getQuestionById`).
- **`assessmentEngine.ts`**: Fragen vom Typ `Bewertung` tragen im Katalog eine `rule`
  (`age_min` | `count` | `answer` | `or` | `and`), die gegen die Antworten ausgewertet wird →
  `assessments` (Risiko ja/nein pro Bewertungs-ID/Kategorie). `calculateQualities` leitet daraus pro Kategorie
  die Qualität (Screening/Selbstaussage/Beobachtung) ab. "Nicht beantwortet" zählt als "Nein".
  `useWizard` überspringt `Bewertung`-Schritte automatisch anhand dieser Ergebnisse
  (Ausnahme: interaktive 7.11, 7.13).
- **Kategorien/Gruppen/Sprachen**: `src/data/config.json` (Kategorie-IDs `cat_*` ↔ `riskAssessmentId`,
  medizinische/psychologische Notwendigkeits-IDs).
- **`crmService.ts`** (größte Datei): Kontakt → `ClientData`-Mapping (`normalizeContactToClientData`),
  Familienmitglieder, und `submitAssessment` (Update der letzten/übergebenen Beurteilung oder Create,
  danach `replaceGeneralCategories` für die Bedürfniskategorien). Standort (`ava_currentsiteid`) wird
  beim Speichern ermittelt; fehlt er, schlägt der Submit fehl. Lookup-Felder müssen im `$select` als
  `_<feld>_value` stehen (siehe `KLIENT-LADEN-TROUBLESHOOTING.md`).
- **Report/Export**: `AssessmentComplete.tsx` + `utils/reportUtils.ts` (Zusammenfassung, Submit),
  `exportService.ts` (JSON-Export). `AdminControlCenter` ist ein Konfigurations-/Debug-Bereich.
- **Sprache**: `ClientData.language` (aus Muttersprache) steuert den Fragetext (`text[language] || text.de`);
  `WizardHeader` kann überschreiben. `i18n.ts` enthält nur wenige UI-Strings.

### Generierter Code (nicht manuell editieren)

Zwei getrennte Codegen-Ausgaben, beide von Lint (`.fallowrc.json`, `eslint.config.js`) ausgenommen:

- `src/generated/` - von `pac code add-data-source` erzeugt: `ContactsService`,
  `Ava_bbu_*Service` etc. (CRUD gegen Dataverse über das Power-Apps-SDK) und Models.
- `src/dataverse-gen/` - von `dataverse-ify` (Konfiguration `.dataverse-gen.json`): Entity-Metadata
  (`*Metadata`) und OptionSet-Enums (`ava_bbu_*`), die überall statt Magic Numbers verwendet werden.

`.power/` (Schemas, u.a. `dataSourcesInfo.ts`) ist gitignored; `vite.config.ts` legt bei Fehlen einen
Dummy an, damit der Build in frischen Umgebungen läuft.

## Deployment

- `power.config.json` ist die **aktive** Zielumgebung (Dev: `BBUD365CEDev1` / `0a2b9fd0-...`,
  Live: `d626b5f0-...`). `power.config.dev.json` / `power.config.live.json` sind die vorbereiteten
  Varianten und werden darüber kopiert; `pac env select` muss zur `environmentId` passen.
- Ablauf: `bun run build` → `pac code push --environment <id>`.
- Details: `README.md`, `DEV-DEPLOYMENT-ANLEITUNG.md` (deckt Dev **und** Live ab, inkl.
  Troubleshooting zu `pac auth` - u.a. dass `--deviceCode` vom BBU-Tenant per
  Conditional-Access-Policy blockiert wird), `DATAVERSE-INTEGRATION.md` (Integrationsplan),
  `KLIENT-LADEN-TROUBLESHOOTING.md`. Die TODO-Liste in der README ist teilweise veraltet.

## Arbeitsweise / Git

- Branch: `master`, kein etabliertes Feature-Branch-Muster bisher - vor dem
  Anlegen neuer Branches beim Nutzer nachfragen.
- Nie ungefragt `pac code push` oder Deployment-Schritte gegen Live
  (`d626b5f0-...`) ausführen - nur nach expliziter Freigabe.
- Nie ungefragt `git push`; keine `Co-Authored-By`-Zeilen in Commits (siehe `AGENTS.md`,
  dort stehen auch die übrigen geteilten Regeln wie Umlaute und Surgical Changes).
- `src/generated/` und `src/dataverse-gen/` nicht manuell bearbeiten (Codegen-Output).
