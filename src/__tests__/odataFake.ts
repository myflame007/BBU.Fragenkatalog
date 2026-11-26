// Minimaler Fake für OData-`getAll`-Aufrufe der generierten Dataverse-Services: wertet
// `filter` (nur `<feld> eq|ne <wert>` verknüpft mit and/or und Klammern) aus und liefert nur die
// per `select` angeforderten Felder zurück. Damit bleiben Tests unabhängig davon, ob ein Fix
// serverseitig (Filter) oder clientseitig (zusätzliche Select-Felder) einschränkt.
type Row = Record<string, unknown>;

const COMPARISON = /([A-Za-z_]\w*)\s+(eq|ne)\s+('[^']*'|[0-9a-fA-F][0-9a-fA-F-]*)/g;

export function applyOData<T extends Row>(rows: T[], options?: { filter?: string; select?: string[] }): Partial<T>[] {
  let result = rows;

  if (options?.filter) {
    const leftover = options.filter.replace(COMPARISON, '').replace(/\band\b|\bor\b|[()\s]/g, '');
    if (leftover) {
      throw new Error(`Test-Fake unterstützt nur eq/ne mit and/or und Klammern, nicht: ${options.filter}`);
    }

    const expression = options.filter
      .replace(
        COMPARISON,
        (_m, field: string, op: string, value: string) =>
          `(String(row[${JSON.stringify(field)}]) ${op === 'eq' ? '===' : '!=='} ${JSON.stringify(value.replace(/^'|'$/g, ''))})`,
      )
      .replace(/\band\b/g, '&&')
      .replace(/\bor\b/g, '||');
    const matches = new Function('row', `return ${expression};`) as (row: Row) => boolean;
    result = rows.filter(matches);
  }

  const select = options?.select;
  return result.map((row) =>
    select ? (Object.fromEntries(select.filter((f) => f in row).map((f) => [f, row[f]])) as Partial<T>) : { ...row },
  );
}
