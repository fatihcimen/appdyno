import { browserstack } from '../src/browserstack.js';
import { testmu } from '../src/testmu.js';

/** The two services with every host of theirs at `url`, a fake's. */
export const servicesAt = (url: string) => ({
  browserstack: browserstack({ hub: `${url}/wd/hub`, api: `${url}/app-automate` }),
  testmu: testmu({
    hub: `${url}/wd/hub`,
    api: `${url}/mobile-automation/api/v1`,
    apps: `${url}/app`,
  }),
});
