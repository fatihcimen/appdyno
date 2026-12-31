import { noteInAnswer, reportProgress } from '@appdyno/core';
import { approveDownload } from './approval.js';
import type { ServerContext } from './context.js';
import { checkCreate } from './policy.js';
import { ToolError } from './tool.js';

const STUDIO = "Android Studio's Device Manager makes one, with an SDK of its own";
const gb = (bytes: number) => (bytes / 1e9).toFixed(1);
const listed = (parts: string[]) => new Intl.ListFormat('en').format(parts);

/**
 * `manage_simulator create` of an Android emulator: a Pixel 7 where the driver can write its AVD, of the image `image`,
 * else of the newest image this Mac has, else of Google's, downloaded once a person has accepted Google's terms on this
 * Mac, or under `--ask` said yes to them and its size. Answers the driver that made it, its id, and what to call it.
 */
export async function makeEmulator(ctx: ServerContext, image?: string) {
  const maker = ctx.providers.find((p) => p.virtual?.kind === 'emulator')?.virtual;
  if (!maker?.create)
    throw new ToolError(
      'this server has no driver that creates an emulator',
      'UNSUPPORTED',
      STUDIO,
    );
  checkCreate(ctx.policy);
  const made = await maker.catalog?.();
  // what the SDK has comes last, newest last; Google's image, to download, first
  const system = image
    ? made?.systems.find((s) => s.id === image)
    : (made?.systems.findLast((s) => !s.fetch) ?? made?.systems[0]);
  const runs = (id: string) => system?.models?.includes(id) ?? true;
  const model =
    made?.models.find((m) => m.id === 'pixel_7' && runs(m.id)) ??
    made?.models.find((m) => runs(m.id));
  if (!system || !model)
    throw new ToolError(
      'this Mac has no Android emulator or system image, and appdyno downloads none for it',
      'UNSUPPORTED',
      STUDIO,
    );
  const { fetch } = system;
  if (fetch)
    await approveDownload(ctx.policy, {
      action: 'create',
      what: `${listed(fetch.parts)} (${gb(fetch.bytes)} GB, and ${gb(fetch.disk)} GB on disk while unpacked)`,
      from: 'Google',
      terms: fetch.terms,
    });
  const label = `${model.name} of ${system.name}`;
  const started = Date.now();
  reportProgress(`creating a ${label}`);
  const id = await maker.create({
    name: '',
    model: model.id,
    system: system.id,
    ...(fetch && { fetch: true }),
  });
  if (fetch)
    noteInAnswer(
      `downloaded ${listed(fetch.parts)} (${gb(fetch.bytes)} GB) in ${Math.round((Date.now() - started) / 1000)} s, once: the next create downloads nothing`,
    );
  return { maker, id, label };
}
