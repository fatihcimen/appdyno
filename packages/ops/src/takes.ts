import { z } from 'zod';

/** What a refusal knows of the tool a caller called: its arguments, and which of them this call's own part takes. */
export type Asked = {
  input: z.ZodObject;
  takes?: ((args: Record<string, unknown>) => string[]) | undefined;
};

/** A field's schema, through an optional and a default. */
const inner = (field: unknown): unknown =>
  field instanceof z.ZodOptional || field instanceof z.ZodDefault ? inner(field.unwrap()) : field;

/** The words before a colon in each part of a description, as `break, clear: a line; wait: s` has three; '' where none. */
const namedIn = (said: string) =>
  said.split('; ').flatMap((part) => /^([\w ,]+): /.exec(part)?.[1]?.split(', ') ?? ['']);

/**
 * What a call may be given, by name, for a caller that gave it an argument by another: `break takes at, when, hits`.
 * A tool picks what it does by an argument that is a list, its `action`, `kind` or `metric`: of one whose words say
 * which of the list an argument goes with (`break: a condition`), those of another are left out. `wrong` are the
 * refused ones, `flag` how the caller writes a name.
 */
export function takenBy(
  { input, takes }: Asked,
  args: Record<string, unknown>,
  wrong: string[],
  flag = '',
) {
  const fields = Object.entries(input.shape);
  const list = fields.find(([k, f]) => k !== 'read' && inner(f) instanceof z.ZodEnum);
  const options = list ? (inner(list[1]) as z.ZodEnum).options.map(String) : [];
  const given = list && (args[list[0]] ?? z.safeParse(list[1] as z.ZodType, undefined).data);
  const what = options.find((o) => o === given);
  const goes = (field: unknown) => {
    const named = namedIn((field as z.ZodType).description ?? '');
    const picks = named.filter((w) => options.includes(w));
    return !what || picks.length < named.length || picks.includes(what);
  };
  const own = takes?.(args);
  const all = fields
    .filter((f) => f[0] !== list?.[0] || !what)
    .filter((f) => (own ? own.includes(f[0]) || f[0] === 'device' : goes(f[1])))
    .flatMap(([k]) => (wrong.includes(k) ? [] : [`${flag}${k}`]));
  return `${what ?? 'it'} takes ${all.join(', ') || 'no argument'}`;
}

/** An argument that was not given, as a refusal says it: that it is needed, and what it is. */
export function lacking(x: z.core.$ZodIssue, input: z.ZodObject, name: string) {
  if (x.code !== 'invalid_type' || !x.message.endsWith('received undefined')) return undefined;
  const said = x.path.length === 1 && (input.shape[String(x.path[0])] as z.ZodType | undefined);
  const what = said ? said.description : undefined;
  return `${name} is needed${what ? `: ${what}` : ''}`;
}
