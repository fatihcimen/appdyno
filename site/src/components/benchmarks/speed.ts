import type { Table } from '../../repo.ts';

/** A time as the README writes it, `1,026 ms` or in Turkish `1.026 ms`, in milliseconds. */
export const msOf = (cell: string) => {
  const digits = /^(\d{1,3}(?:[.,]\d{3})*) ms$/.exec(cell)?.[1];
  if (!digits) throw new Error(`no time in "${cell}"`);
  return Number(digits.replace(/[.,]/g, ''));
};

/** A call's bar on each device: its time as written, in milliseconds, and as a part of the longest there is, in hundredths. */
export type Bar = { call: string; times: { said: string; ms: number; part: number }[] };

export const barsOf = ({ rows }: Table): Bar[] => {
  const longest = Math.max(...rows.flatMap(([, ...cells]) => cells.map(msOf)));
  return rows.map(([call = '', ...cells]) => ({
    call,
    times: cells.map((said) => ({ said, ms: msOf(said), part: (msOf(said) / longest) * 100 })),
  }));
};
