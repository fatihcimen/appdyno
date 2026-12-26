import type { DapFrame } from './frames.js';

/** No function a person wrote has more instructions before the call it is in. */
const MOST = 2_000;

type Instruction = { line?: number; location?: { path?: string } };

/**
 * Where in a source a call is whose frame the adapter gave no line. A call that never returns, as `fatalError`, is its
 * function's last: the address after it has no line, and Xcode's lldb-dap looks that one up, not the call's. An
 * instruction has a line where the code of one begins, so the last such before the address is the call's, and the
 * frame's own `line` says how many instructions of its function that may be.
 */
export async function lineBefore(
  { instructionPointerReference, line = 1 }: DapFrame,
  index: number,
  ask: (command: string, args: object) => Promise<unknown>,
): Promise<{ file: string; line: number } | undefined> {
  // of the call a thread is in, the instruction itself; of the others, those before the one it comes back to
  const count = Math.min(line - (index === 0 ? 0 : 1), MOST);
  if (!instructionPointerReference || count < 1) return undefined;
  // a stack with a line less is a stack: an adapter that cannot tell is no failure of its read
  const { instructions = [] } = (await ask('disassemble', {
    memoryReference: instructionPointerReference,
    instructionOffset: (index === 0 ? 1 : 0) - count,
    instructionCount: count,
  }).catch(() => ({}))) as { instructions?: Instruction[] };
  const at = instructions.findLast((i) => i.line && i.location?.path);
  return at?.line && at.location?.path ? { file: at.location.path, line: at.line } : undefined;
}
