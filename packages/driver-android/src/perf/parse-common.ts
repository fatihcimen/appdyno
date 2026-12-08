export const num = (re: RegExp, text: string) => {
  const v = re.exec(text)?.[1];
  return v === undefined ? undefined : Number(v);
};

/**
 * The cell at `at`, as `"(?:[^"]|"")*"|[^,\n]*` followed by `,`, `\n` or the end takes it: quoted where its quote
 * closes right before one of those, else all up to the next. `end` is where that one is. In one pass: the pattern is not,
 * on a quote that opens and never closes.
 */
function cellAt(csv: string, at: number) {
  if (csv[at] === '"') {
    let i = at + 1;
    while (i < csv.length && (csv[i] !== '"' || csv[i + 1] === '"')) i += csv[i] === '"' ? 2 : 1;
    const next = csv[i + 1];
    if (i < csv.length && (next === undefined || next === ',' || next === '\n'))
      return { raw: csv.slice(at, i + 1), end: i + 1 };
  }
  let end = at;
  while (end < csv.length && csv[end] !== ',' && csv[end] !== '\n') end++;
  return { raw: csv.slice(at, end), end };
}

/** The trace processor's CSV: strings quoted (doubled quotes inside, line breaks allowed), numbers bare. */
export function parseCsv(csv: string): { columns: string[]; rows: string[][] } {
  const table: string[][] = [];
  let row: string[] = [];
  for (let at = 0; ;) {
    const { raw, end } = cellAt(csv, at);
    const after = csv[end] ?? '';
    row.push(raw.startsWith('"') ? raw.slice(1, -1).replace(/""/g, '"') : raw);
    if (after !== ',') {
      if (row.some(Boolean)) table.push(row);
      row = [];
    }
    if (after === '') break;
    at = end + 1;
  }
  const [columns = [], ...rows] = table;
  return { columns, rows };
}

/** A cell as a number; the trace processor's NULL is none. */
export const cellNum = (cell: string | undefined) => {
  const v = cell === undefined || cell === '' || cell === '[NULL]' ? NaN : Number(cell);
  return Number.isFinite(v) ? v : undefined;
};

export const nsToMs = (ns: number) => Math.round(ns / 1e5) / 10;
