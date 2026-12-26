/**
 * A rule's first word, a request's host and path, and whether the rule takes it: what a `mock` step means, and what the
 * simulator's probe and appdyno's proxy both take by it.
 */
export const MOCK_VECTORS: [word: string, host: string, path: string, taken: boolean][] = [
  ['api.example.com', 'api.example.com', '/any/path', true],
  ['api.example.com', 'www.api.example.com', '/', false],
  ['*.example.com', 'api.example.com', '/', true],
  ['*.example.com', 'example.com', '/', false],
  ['API.Example.com/v1/items', 'api.example.com', '/v1/items', true],
  ['api.example.com/v1/items', 'api.example.com', '/v1/items/7', false],
  ['api.example.com/v1/items*', 'api.example.com', '/v1/items/7', true],
  ['api.example.com/v1/*/photo', 'api.example.com', '/v1/7/photo', true],
  ['api.example.com/a.b', 'api.example.com', '/aXb', false],
  ['127.0.0.1:8080/x', '127.0.0.1:8080', '/x', true],
  ['*', 'anything.test', '/whatever', true],
  ['*/health', 'anything.test', '/health', true],
];
