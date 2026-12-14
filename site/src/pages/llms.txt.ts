import { englishDocs, text } from '../docs/llms.ts';
import { en } from '../i18n/en.ts';
import { en as home } from '../i18n/home/en.ts';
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
      ...(['debug', 'test', 'measure', 'automate'] as const).map((name) => {
        const outcome = home.outcomes[name];
        return `- ${outcome.name}: ${outcome.title} ${outcome.text}`;
      }),
      '',
      '## Devices',
      '',
      ...home.devices.kinds.map(([name, needs]) => `- ${name}: ${needs}`),
      '',
      home.devices.versions,
      home.devices.linux,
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
