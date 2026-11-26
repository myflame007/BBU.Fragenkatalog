# Bekannte Bugs und Lösungsschritte

Stand: 2026-11-26. Gefunden durch einen Code-Review (Opus-Subagent), die Punkte 1-3 und 6/8 wurden
am Code bzw. im Katalog nachgeprüft. Vorgehen: **Test-Driven** - erst der fehlschlagende Test,
dann der Fix, bis alle Tests grün sind (`bun run test`, zusätzlich `bun run lint` und `bun run build`).

Tests liegen in `src/__tests__/` (vitest + jsdom + Testing Library). Bugs 1, 2, 3, 4, 5, 6, 7, 8, 9 sind behoben (Runde 2 mit 4, 5, 7, 9 noch nicht committet; Katalog-Fixes 1 und 6 stehen noch beim Kunden-Export aus).

| # | Schwere | Titel | Status |
|---|---------|-------|--------|
| 1 | kritisch | Sackgasse: Sprungziel `10d.5` fehlt in Kinder-Flows | behoben, Tests grün |
| 2 | kritisch | „Zurück“ verwirft Antworten des verlassenen Zweigs nicht | behoben, Tests grün |
| 3 | kritisch | `ABBRUCH`-Ziel wird wie regulärer Abschluss behandelt | behoben, Tests grün |
| 6 | hoch | Regel `9b.10` ignoriert `9b.5.1` / `9b.6.1` | **zurückgenommen**, als Ausnahme B eingetragen |
| 8 | hoch | „Nicht beantwortet“ bei `11.3`/`11.3.1` gilt als Analphabetismus | behoben, Tests grün |
| 4 | hoch | `replaceGeneralCategories` löscht fremde Datensätze | behoben, Tests grün |
| 5 | hoch | Felder der Beurteilung werden beim Update nie zurückgesetzt | **zurückgenommen** (siehe unten) |
| 7 | hoch | Altersgate beim Wiederherstellen prüft die Gruppe nicht | behoben, Tests grün |
| 9 | hoch | Datenschutz: `wizard_state` bleibt im `localStorage` | behoben, Tests grün |
| 10 | hoch | `10e.11`/`10e.11.1` in keinem Flow | kein Bug, vom Kunden bestätigt (gewollt) |
| 11 | hoch | UMF/uUMF: `10c.2.1` = Nein überspringt Block Zwangsehe | kein Bug, vom Kunden bestätigt (gewollt) |

**Hinweis Katalogdaten (1):** `questionCatalog.json` wird aus dem Export des Kunden
eingepflegt (siehe Skill `katalog-update-dev-deploy`). Korrekturen direkt in der JSON gehen beim
nächsten Import verloren - die Fixes müssen auch in der Quelle des Kunden nachgezogen werden, oder
der Import muss sie erneut anwenden. Die Katalog-Konsistenztests (`catalogIntegrity.test.ts`)
fangen eine Wiederkehr beim Import sofort ab.

---

## Kritisch

### 1. Sackgasse: Sprungziel `10d.5` fehlt in den Kinder-Flows

- **Ort:** `src/data/questionCatalog.json` - Flows `UMF_Kind`, `uUMF_Kind`, `Kind_14plus`, Schritt `10d.2`,
  `"nein": "10d.5"`. Im Flow existiert nur `10d.5.1`. `flowEngine.getNextStepId` liefert dann `null`,
  `useWizard` setzt `isComplete=true`.
- **Auslöser:** Kind_14plus mit `10d.1`=Nein und `10d.2`=Nein (Normalfall). Bei UMF/uUMF zusätzlich `10c.2.1`=Ja.
- **Auswirkung:** Wizard springt zur Zusammenfassung. `10d.6.1` (Zwangsehe), `11.3.1`, `11.2.1` und alle
  `12.x` werden nie gefragt, der unvollständige Stand wird gespeichert.
- **Lösung:**
  1. In den drei Flows das Ziel `10d.2.nein` auf `10d.5.1` ändern.
  2. Optional: `getNextStepId` soll ein Ziel, das nicht im Flow der Gruppe liegt, nicht still als Ende werten (Fehler/Warnung).
  3. Fix beim Kunden-Export nachziehen (siehe Hinweis oben).
- **Tests:** `catalogIntegrity.test.ts` (alle Sprungziele existieren; `10d.2`→Nein führt weiter).

### 2. „Zurück“ verwirft Antworten des verlassenen Zweigs nicht

- **Ort:** `src/hooks/useWizard.ts` - `handleBack` setzt nur `history`/`currentStepId` zurück, `answers` bleibt;
  `calculateAssessments` wertet alle gespeicherten Antworten aus.
- **Auslöser:** `5.2`=Ja, `5.3`..`5.5`=Ja, zurück zu `5.2`, auf Nein ändern (Sprung zu `7.1`).
  `5.8`/`5.9` bleiben true. Analog UMF: `11f.2`=Ja, `5.2.1`=Ja, zurück, `11f.2`=Nein → `cat_5` bleibt.
- **Auswirkung:** Kategorien (z.B. „5. LGBTI“, ggf. „Medizinische Beurteilung notwendig“) werden im Dataverse
  angelegt, obwohl der Pfad verworfen wurde. Gilt für jede Sektion.
- **Lösung:**
  1. Beim Beantworten eines Schritts alle Antworten verwerfen, die nicht mehr auf dem gegangenen Pfad liegen
     (z.B. Antworten von Schritten, die in der bisherigen `history` **nach** dem neu beantworteten Schritt kamen).
  2. Antworten *vor* dem geänderten Schritt und die Antwort des Schritts selbst bleiben erhalten.
  3. `assessments`/`qualities` leiten sich weiter nur aus `answers` ab (kein zweiter Filter nötig).
- **Tests:** `useWizard.test.ts` (verlassener Zweig wird verworfen; frühere Antworten bleiben erhalten).

### 3. `ABBRUCH`-Ziel wird wie regulärer Abschluss behandelt

- **Ort:** `src/services/flowEngine.ts` (`ABBRUCH` → `null` = „fertig“), `src/components/AssessmentComplete.tsx`
  (`isAbbruch` erkennt nur die Button-Antwort `'Abbruch'`), `src/services/assessmentEngine.ts`
  (`0.4`: `if (getAnswerValue(answers, "0.4"))` prüft nur auf Vorhandensein).
- **Auslöser:** Zustimmung verweigert (`0.1`, `0.1a`, `01.1` oder `0.4` = Nein).
- **Auswirkung:** „Die Beurteilung ist abgeschlossen“ mit Speichern-Button. Beim Speichern: letzte Beurteilung
  bekommt „durchgeführt am heute“, ein vorheriges `ava_bbu_zustimmung=true` bleibt, bestehende Kategorien werden
  ersetzt. Bei Kind_FAM mit `0.4`=Nein entsteht sogar `cat_1a`.
- **Lösung:**
  1. `calculateAssessments`: `cat_1a` bei `0.4` nur bei `=== "Ja"` setzen.
  2. Verweigerte Zustimmung (Antwort, deren Flow-Ziel `ABBRUCH` ist) wie die Abbruch-Ansicht behandeln: Titel
     „Gespräch abgebrochen“, **kein** Speichern-Button, kein Submit. Ableitung z.B. über einen Helfer in
     `flowEngine.ts` (Antworten + Gruppe → wurde ein `ABBRUCH`-Ziel erreicht?), den `AssessmentComplete`
     nutzt. Props von `AssessmentComplete` bleiben kompatibel.
- **Tests:** `assessmentEngine.test.ts` (`cat_1a`), `AssessmentComplete.test.tsx` (alle 8 Zustimmungsfragen).

---

## Hoch (Tests in dieser Runde)

### 6. Regel `9b.10` ignoriert `9b.5.1` / `9b.6.1` - **zurückgenommen**

**Entscheidung 2026-11-26:** Änderung wieder entfernt (Katalog und Tests), die Regel ist wie im Kunden-Export.
„Psychologische Einschätzung notwendig“ wird außerhalb der App gepflegt, die Änderung war nicht gemeldet und nicht
vom Kunden bestätigt (siehe Ausnahme B unten). Ursprüngliche Beschreibung:

- **Ort:** `src/data/questionCatalog.json` - Frage `9b.10`, `rule`, Teilregel `range 9b.1-9b.6` (`prefix "9b."`).
  Bei 9a wurden die `.1`-Varianten ergänzt, bei 9b fehlen sie.
- **Auswirkung:** Kinder (UMF/14+) mit `9b.6.1`=Ja („Hörst du Stimmen / bist verwirrt?“) lösen keine
  psychologische Einschätzung aus; Erwachsene schon.
- **Möglicher Fix (nicht umgesetzt):** Teilregel auf `ids` umstellen und `9b.1`..`9b.6`, `9b.5.1`, `9b.6.1`
  aufnehmen (analog zur 9a-Teilregel).

### 8. „Nicht beantwortet“ bei `11.3`/`11.3.1` gilt als Analphabetismus

- **Ort:** `src/services/assessmentEngine.ts` - `getAnswerValue` mappt „Nicht beantwortet“ auf „Nein“; bei
  `11.3`/`11.3.1` ist „Nein“ der Befund (`assessments.sonstiges`).
- **Auswirkung:** Kategorie „Sonstiges“ (Analphabetismus) wird angelegt, obwohl nicht geantwortet wurde.
- **Lösung:** Für `11.3`/`11.3.1` den Rohwert prüfen (`=== "Nein"` auf der echten Antwort, nicht auf dem
  gemappten Wert). Sonst keine Änderung am N.B.-Mapping.
- **Tests:** `assessmentEngine.test.ts` (11.3 / 11.3.1).

---

## Hoch (offen, nächste Runde)

### 4. `replaceGeneralCategories` löscht fremde Datensätze
`src/services/crmService.ts` (~Z. 607). Löscht auch Datensätze, die die App nicht verwaltet
(„Psychische Einschätzung“ aus dem CMS, manuell erfasste „Allgemeine Beurteilung“-Kategorien). Mit Löschrecht
gehen Fachdaten verloren, ohne Löschrecht scheitert jeder Submit nach bereits erfolgtem Update des Elterndatensatzes.
**Lösung:** nur löschen, wenn `ava_bbu_typ = AllgemeineBeurteilung` **und** `ava_bbu_kategorie` in den Werten
von `CATEGORY_ID_MAP` liegt (serverseitiger Filter oder clientseitig mit zusätzlichen Select-Feldern).
**Entscheidung:** Datensätze vom Typ „Psychische Einschätzung“ werden nicht mehr gelöscht (die App legt sie seit
e8fe1ff nicht mehr an; sie stammen aus dem CMS bzw. von früheren App-Versionen - ggf. fachlich nachprüfen).
**Tests:** `crmService.submit.test.ts` (Fake-Backend mit OData-Filter in `odataFake.ts`).

### 5. Felder der Beurteilung werden beim Update nie zurückgesetzt - **zurückgenommen**
**Entscheidung 2026-11-26:** Fix wieder entfernt (Code und Tests). „Psychologische Einschätzung notwendig“ wird außerhalb der
App gepflegt; ein Zurücksetzen beim Update würde dort gesetzte Werte überschreiben. Für „Medizinische Beurteilung notwendig“
und „Zustimmung“ gilt aus Vorsicht dasselbe (nicht gemeldet). Verhalten wie vorher: Die Felder werden nur gesetzt, nie geleert.
Ursprüngliche Beschreibung:

`src/services/crmService.ts` (~Z. 563-585, `buildAssessmentUpdate`). `ava_bbu_medbeurteilungnotwendig`,
`ava_bbu_psycheinschatzungsbedarffestgestell`, `ava_bbu_zustimmung` werden nur gesetzt, wenn wahr. Alte Werte
bleiben bei erneutem Submit stehen. **Lösung:** beim Update explizit `null` (Datumsfelder) bzw. `false` (Zustimmung) schreiben; beim Anlegen
bleibt es bei „nur setzen, wenn wahr“. **Tests:** `crmService.submit.test.ts`.

### 7. Altersgate beim Wiederherstellen prüft die Gruppe nicht
`src/App.tsx` (~Z. 166-174). Beim Wiederherstellen aus `wizard_state` fehlt die Prüfung
`groupId === 'Kind_FAM_ARM_K_ARF_K_UMF_K'` (vorhanden in ~Z. 203). 14-17-jährige UMF/uUMF landen im
Eltern-oder-direkt-Dialog; „direkt“ wechselt auf `Kind_14plus` → `cat_1a` statt `cat_1b`.
**Lösung:** gleiche Gruppenprüfung wie in der Auto-Start-Logik (nur begleitete Minderjährige bekommen das Gate).
**Tests:** `App.test.tsx`.

### 9. Datenschutz: `wizard_state` bleibt im `localStorage`
`src/hooks/useWizard.ts`, `src/App.tsx` (~Z. 165, `!urlId || savedId === urlId`). Der Zustand wird nach Speichern
und nach „Abbrechen“ nicht gelöscht; ohne `contactId` in der URL wird der letzte Klient samt Antworten
wiederhergestellt (mit `beurteilungId` aus der URL kann der Submit in eine fremde Beurteilung schreiben).
**Lösung:** (a) nach erfolgreichem Submit löschen (bei Fehlschlag behalten), (b) bei Abbruch - Button und
verweigerte Zustimmung - löschen, (c) nur bei exakt passender Kontakt-ID aus der URL wiederherstellen, sonst
verwerfen. **Folge zu (c):** Ein Reload nach manuellem Start (ManualStartForm, ohne Kontakt-ID in der URL)
stellt den Stand nicht mehr her - bewusst in Kauf genommen. **Tests:** `useWizard.test.ts`,
`AssessmentComplete.test.tsx`, `App.test.tsx`.

### 10. `10e.11`/`10e.11.1` stehen in keinem Flow - **kein Bug**
Kunde (2026-11-26): Die Fragen sind bewusst nicht mehr in den Flows, weil sie falsche Ergebnisse lieferten; dadurch
greift die Regel `10e.13` nicht. Die Fragen wurden nicht gelöscht, weil sie evtl. später wieder benötigt werden.
Stattdessen wird das Feld „Psychologische Einschätzung notwendig“ befüllt. **Nichts ändern**: `10e.13` bleibt im Code
(`config.json`, `crmService.ts`, `reportUtils.ts`) bewusst wirkungslos stehen.

### 11. UMF/uUMF: `10c.2.1` = Nein überspringt den Block Zwangsehe - **kein Bug**
Kunde (2026-11-26): Die Fragen `10d.1` ff. werden unbegleiteten Minderjährigen nicht gestellt, weil zu sensibel.
Der Sprung `10c.2.1` → Nein → `10d.7` in `UMF_Kind`/`uUMF_Kind` ist gewollt. **Nichts ändern.**

---

## Ausnahmen: bewusste Abweichungen und bestätigtes Verhalten

Bei Änderungen an Flows/Regeln ist Vorsicht geboten: Der Kunde hat viele scheinbare Fehler bewusst so gebaut
(siehe 10 und 11). Es gilt: nur minimal korrigieren. Folgende Änderung weicht vom Kunden-Export ab und ist **nicht vom
Kunden bestätigt**. Beim nächsten Katalog-Import prüfen (der Test `catalogIntegrity.test.ts` schlägt an, wenn der Export
sie wieder überschreibt) und im Zweifel beim Kunden nachfragen:

| Ausnahme | Abweichung vom Kunden-Export | Stand |
|----------|------------------------------|-------|
| A (Bug 1) | `UMF_Kind`, `uUMF_Kind`, `Kind_14plus`: `10d.2` → Nein führt auf `10d.5.1` statt auf das nicht existierende `10d.5` (Sackgasse, Wizard endete vorzeitig) | nicht bestätigt, **bleibt gefixt** |

Bewusst **nicht** geändert, obwohl auffällig (Entscheidung 2026-11-26):

| Ausnahme | Verhalten wie im Kunden-Export | Grund |
|----------|--------------------------------|-------|
| B (Bug 6) | Regel `9b.10` zählt `9b.5.1`/`9b.6.1` (Kinderfragen) nicht mit | nicht gemeldet, nicht bestätigt; „Psychologische Einschätzung notwendig“ wird außerhalb gepflegt |
| C (Bug 5) | Beurteilungsfelder (Medizinisch, Psychologisch, Zustimmung) werden beim Update nie zurückgesetzt | nicht gemeldet; Feld „Psychologische Einschätzung“ wird außerhalb gepflegt, Überschreiben wäre riskant |
| D (Bug 10) | `10e.11`/`10e.11.1` nicht im Flow, `10e.13` wirkungslos | Kunde: bewusst, lieferte falsche Ergebnisse |
| E (Bug 11) | `10c.2.1` Nein → `10d.7` bei UMF/uUMF | Kunde: `10d.1` ff. zu sensibel |
| F | Begleitete Kinder (`Kind_FAM_ARM_K_ARF_K_UMF_K`): `0.3a` außerhalb des Flows, Zustimmung wird dort nicht gesetzt | nicht als Bug gemeldet |

## Unbestätigt (zu prüfen)

- ~~**Neu durch Fix 5:** Jedes Update setzt `ava_bbu_zustimmung` auf `false`, wenn keine der Fragen `0.1`/`01.1`/`0.3a` mit Ja beantwortet ist. Bei Kind_FAM (`0.3a` steht in keinem Flow) überschreibt das eine anderweitig gesetzte Zustimmung. **Bewusst so belassen** (zusammen mit dem `0.3a`-Punkt; nicht als Bug gemeldet). Bei Bedarf Update für diese Gruppe ausnehmen.~~ (Fix 5 ist zurückgenommen, damit entfällt dieser Punkt.)
- **Zu Fix 9:** Verworfene Daten des vorigen Klienten bleiben bis zum nächsten Start im Speicher von `useWizard` (nur über den Admin-Bereich sichtbar).
- **Zu Fix 4:** Alte „Psychische Einschätzung“-Datensätze früherer App-Versionen bleiben jetzt stehen - fachlich bestätigen.
- `1b.14` zählt „Nein“ auch bei `1b.11`/`1b.12` (dort bedeutet Nein „kein Risiko“) → Risiko würde fast immer gesetzt.
- `0.3a` (Zustimmung der Eltern) steht in keinem Flow → `ava_bbu_zustimmung` wird bei Kind_FAM nie gesetzt. **Bewusst so belassen** (nicht gemeldet). 
- Ohne `beurteilungId` aktualisiert `submitAssessment` immer die letzte Beurteilung des Kontakts (egal wie alt/Status).
- `submitAssessment` prüft nicht, ob `beurteilungId` zur `contactId` gehört.
- Löschen dann Anlegen ohne Transaktion: scheitert ein `create`, fehlen Kategorien bis zum nächsten Speichern.
- Gruppe UMF wird unabhängig vom Alter immer `UMF_Kind`, auch ab 18.
- Schneller Doppelklick auf Ja/Nein kann die nächste Frage mitbeantworten (keine Sperre am Antwort-Button).
