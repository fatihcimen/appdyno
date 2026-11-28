/** Everything the device tests reach for, which is more than the package gives a stranger: its one name is `connect`. */
export * from '@appdyno/protocol';
export * from '@appdyno/core';
export * from '@appdyno/perf';
export * from '@appdyno/driver-android';
export * from '@appdyno/driver-apple';
// two packages give each of these names: a finding here is an accessibility one, and what was measured is core's, as before
export { Finding } from '@appdyno/protocol';
export type { Measured } from '@appdyno/core';
export {
  benchmark,
  appdynoDriver,
  table,
  environment,
  type BenchDriver,
  type BenchElement,
  type BenchResult,
} from '../packages/appdyno/src/bench.js';
export { doctor } from '../packages/ops/src/doctor.js';
