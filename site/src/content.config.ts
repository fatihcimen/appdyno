import { defineCollection } from 'astro:content';
import { docsSchema, i18nSchema } from '@astrojs/starlight/schema';
import { repoDocs } from './docs/loader.ts';

export const collections = {
  docs: defineCollection({ loader: repoDocs(), schema: docsSchema() }),
  // Starlight asks for its words here, and a build warns of a collection that is not there: one entry that changes none
  i18n: defineCollection({ loader: () => [{ id: 'en' }], schema: i18nSchema() }),
};
