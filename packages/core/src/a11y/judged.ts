import type { A11yFinding } from '@appdyno/protocol';

/**
 * What a rule says of one observation: an outcome and how sure, in its own words. `class` and `criteria` stand in for
 * the rule's where they differ, as a target clear of the spacing test is the platform's alone.
 */
export type Judged = Pick<A11yFinding, 'outcome' | 'confidence' | 'message'> &
  Partial<
    Pick<
      A11yFinding,
      'class' | 'criteria' | 'advisory' | 'guidance' | 'measured' | 'readings' | 'exceptions'
    >
  >;
