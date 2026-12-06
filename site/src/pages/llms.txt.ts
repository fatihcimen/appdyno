import { englishDocs, text } from '../docs/llms.ts';
import { en } from '../i18n/en.ts';
import { INSTALL, NPM, REPO, SITE } from '../site.ts';

/** The site as a model reads it: what appdyno is, and where each page of the docs is. */
export const GET = async () =>
  text(
    [
      '# appdyno',
      '',
      `> ${en.meta.description}`,
      '',
      `Install: \`${INSTALL}\``,
      '',
      '## What it does',
      '',
      ...Object.values(en.agent.items).map(
        (item) => `- ${item.name}: ${item.text} Tools: ${item.tools.join(', ')}.`,
      ),
      '',
      '## Devices',
      '',
      ...Object.values(en.devices.items).map((item) => `- ${item.name}: ${item.needs}`),
      '',
      en.devices.versions,
      '',
      '## Docs',
      '',
      ...(await englishDocs()).map((page) => `- [${page.title}](${page.url}): ${page.description}`),
      '',
      '## More',
      '',
      `- [Every page as one text](${SITE}/llms-full.txt)`,
      `- [The docs in Turkish](${SITE}/tr/docs/)`,
      `- [Source](${REPO})`,
      `- [npm](${NPM})`,
      '',
    ].join('\n'),
  );
