import { z } from 'zod';

export const FlowOut = z.object({
  done: z.string(),
  /** `export` with `to`: the file it wrote. */
  file: z.string().optional(),
  steps: z.number().int().optional(),
  /** `test`: the run's verdict, its record and page, the files that failed, and those a device that would not open kept from running. */
  verdict: z.enum(['PASS', 'FAIL']).optional(),
  record: z.string().optional(),
  page: z.string().optional(),
  failed: z.array(z.string()).optional(),
  notRun: z.array(z.string()).optional(),
  flagged: z.array(z.string()).optional(),
  /** `import`: each flow it wrote, or without `to` would write; the Maestro commands by what became of them; 1 where a file of the folder could not be read. */
  flows: z.array(z.string()).optional(),
  commands: z
    .object({ same: z.number().int(), differs: z.number().int(), none: z.number().int() })
    .optional(),
  exitCode: z.number().int().optional(),
  timings: z
    .array(
      z.object({
        n: z.number().int(),
        line: z.number().int(),
        file: z.string().optional(),
        step: z.string(),
        ms: z.number(),
        settledMs: z.number().optional(),
        actMs: z.number().optional(),
        settled: z.boolean().optional(),
        changed: z.boolean().optional(),
        warnings: z.array(z.string()).optional(),
        note: z.string().optional(),
      }),
    )
    .optional(),
  /** `run` with `iterations`: what each step read, the median of the iterations. */
  journey: z
    .object({
      id: z.string(),
      raw: z.string(),
      scenario: z.string(),
      iterations: z.number().int(),
      /** None where no iteration settled at every step. */
      totalMs: z.number().optional(),
      /** The whole of each iteration that has one, for a test against another run. */
      samples: z.array(z.number()),
      steps: z.array(
        z.object({
          step: z.string(),
          /** None where it never settled: what ended it was the tool's deadline. */
          ms: z.number().optional(),
          /** In how many iterations it never settled. */
          unsettled: z.number().int().optional(),
          framesP95Ms: z.number().optional(),
          framesWorstMs: z.number().optional(),
          memoryKb: z.number().optional(),
        }),
      ),
      note: z.string().optional(),
      noise: z.array(z.string()),
      /** What the gate says of the run kept, against its baseline and budgets, and why. */
      outcome: z.enum(['pass', 'regression', 'inconclusive']),
      reasons: z.array(z.string()),
      /** How many goes were measured and judged pooled, where it was measured again. */
      goes: z.number().int().optional(),
      /** What measuring again did, or why it was not measured again. */
      remeasured: z.string().optional(),
    })
    .optional(),
});
