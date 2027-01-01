import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { openApiOf } from '../src/network-openapi.js';
import { DEFAULT_POLICY, redactNetwork } from '../src/policy.js';

const SECRET = 's3cretS3cret42';
const clean = (text: string) => redactNetwork(DEFAULT_POLICY, text);
const JSON_TYPE = { 'Content-Type': 'application/json; charset=utf-8' };

const asked = (
  entry: Partial<NetworkEntry>,
  detail: Partial<NetworkDetail> = {},
): { entry: NetworkEntry; detail: NetworkDetail } => ({
  entry: { method: 'GET', status: 200, url: 'https://api.test/', ...entry },
  detail: { requestHeaders: {}, responseHeaders: JSON_TYPE, ...detail },
});
const made = (...requests: ReturnType<typeof asked>[]) => openApiOf(requests, clean)?.document;

describe('the endpoints of some requests as an OpenAPI file', () => {
  it('are one to a method and a path, an id in it a parameter, with what was asked and what came', () => {
    const order = (id: number, more: object, query = '') =>
      asked(
        { url: `https://api.test/v1/orders/${id}${query}` },
        { responseBody: JSON.stringify({ id, ...more }) },
      );
    expect(
      made(
        order(
          1,
          { total: 3, note: null, items: [{ sku: 'a' }, { sku: 'b', gift: true }] },
          '?page=2',
        ),
        order(2, { total: 3.5, note: 'x', items: [] }, '?page=3&sort=new'),
        asked(
          { url: 'https://api.test/v1/orders/3', status: 404 },
          { responseBody: '{"error":"gone"}' },
        ),
      ),
    ).toMatchObject({
      openapi: '3.0.3',
      info: { title: 'api.test', version: '1' },
      servers: [{ url: 'https://api.test' }],
      paths: {
        '/v1/orders/{id}': {
          get: {
            operationId: 'getV1OrdersId',
            parameters: [
              { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
              { name: 'page', in: 'query', required: false, schema: { type: 'integer' } },
              { name: 'sort', in: 'query', required: false, schema: { type: 'string' } },
            ],
            responses: {
              200: {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      required: ['id', 'total', 'note', 'items'],
                      properties: {
                        id: { type: 'integer' },
                        total: { type: 'number' },
                        note: { type: 'string', nullable: true },
                        items: {
                          type: 'array',
                          items: {
                            type: 'object',
                            required: ['sku'],
                            properties: { sku: { type: 'string' }, gift: { type: 'boolean' } },
                          },
                        },
                      },
                    },
                  },
                },
              },
              404: { description: 'Not Found' },
            },
          },
        },
      },
    });
  });

  it('have the types of what was sent, a form by its names, and how a request was signed in', () => {
    const doc = made(
      asked(
        { method: 'POST', url: 'https://api.test/orders', status: 201 },
        {
          requestHeaders: { ...JSON_TYPE, authorization: `Bearer ${SECRET}` },
          requestBody: '{"sku":"a","count":2}',
        },
      ),
      asked(
        { method: 'POST', url: 'https://api.test/login', status: 204 },
        {
          requestHeaders: { 'content-type': 'application/x-www-form-urlencoded' },
          requestBody: `user=grace&password=${SECRET}`,
        },
      ),
    );
    expect(doc).toMatchObject({
      paths: {
        '/orders': {
          post: {
            security: [{ bearer: [] }],
            requestBody: {
              content: {
                'application/json': {
                  schema: { properties: { sku: { type: 'string' }, count: { type: 'integer' } } },
                },
              },
            },
          },
        },
        '/login': {
          post: {
            requestBody: {
              content: {
                'application/x-www-form-urlencoded': {
                  schema: {
                    type: 'object',
                    properties: { user: { type: 'string' }, password: { type: 'string' } },
                  },
                },
              },
            },
            responses: { 204: { description: 'No Content' } },
          },
        },
      },
      components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
    });
    expect(doc?.paths['/login']?.post).not.toHaveProperty('security');
  });

  it('hold no value: not one that is hidden elsewhere, nor one that is not', () => {
    const text = JSON.stringify(
      made(
        asked(
          {
            method: 'PUT',
            url: `https://grace:${SECRET}@api.test/reset/${SECRET}/x?token=${SECRET}&q=lovelace`,
          },
          {
            requestHeaders: {
              ...JSON_TYPE,
              Cookie: `sid=${SECRET}`,
              Authorization: `Basic ${SECRET}`,
            },
            requestBody: JSON.stringify({ password: SECRET, name: 'lovelace' }),
            responseBody: JSON.stringify({
              token: SECRET,
              by: { 'grace@example.com': 1, 'ada@example.com': 2 },
              seen: { 1793000500: 'lovelace', 1793000501: 'lovelace' },
            }),
          },
        ),
      ),
    );
    expect(text).not.toMatch(/lovelace|grace|ada@|17930005/);
    expect(text).not.toContain(SECRET);
    expect(text).toContain('/reset/{id}/x');
    expect(text).toContain('additionalProperties');
  });

  it('keep a path as its words are, and take an address and a token in it for what it names', () => {
    const urls = [
      '/users/ada@example.com/cart',
      '/users/grace%40example.com/cart',
      '/v2/getUserProfileV2',
      '/oauth2/authorization-server',
      '/share/9hX2kLm7Qa',
      '/t/eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI0MiJ9.c2lnbmF0dXJl',
    ];
    const doc = made(...urls.map((path) => asked({ url: `https://api.test${path}` })));
    expect(Object.keys(doc?.paths ?? {})).toEqual([
      '/users/{id}/cart',
      '/v2/getUserProfileV2',
      '/oauth2/authorization-server',
      '/share/{id}',
      '/t/{id}',
    ]);
  });

  it('say null beside a type, where a value of more kinds than one is null too', () => {
    const doc = made(
      asked({}, { responseBody: '{"a":1,"b":null}' }),
      asked({}, { responseBody: '{"a":"x","b":null}' }),
      asked({}, { responseBody: '{"a":null,"b":null}' }),
    );
    expect(doc?.paths['/']?.get?.responses[200]?.content?.['application/json']?.schema).toEqual({
      type: 'object',
      required: ['a', 'b'],
      properties: {
        a: { oneOf: [{ type: 'integer', nullable: true }, { type: 'string' }] },
        b: { nullable: true },
      },
    });
  });

  it('leave out what no such file can hold, and an answer a rule gave', () => {
    const doc = openApiOf(
      [
        asked({ method: 'CONNECT', url: 'https://api.test:443' }),
        asked({ url: 'wss://api.test/live', kind: 'ws' }),
        asked({ url: 'https://api.test/a', how: 'mocked' }, { responseBody: '{"made":true}' }),
        asked({ url: 'https://cdn.test/b', status: undefined, error: 'timed out' }),
      ],
      clean,
    );
    expect(doc).toMatchObject({
      endpoints: 2,
      held: 2,
      document: {
        info: { title: 'api.test, cdn.test' },
        servers: [{ url: 'https://api.test' }, { url: 'https://cdn.test' }],
        paths: {
          '/a': {
            servers: [{ url: 'https://api.test' }],
            get: { responses: { default: { description: 'No answer was seen' } } },
          },
          '/b': { servers: [{ url: 'https://cdn.test' }] },
        },
      },
    });
    expect(JSON.stringify(doc)).not.toContain('made');
    expect(openApiOf([asked({ method: 'CONNECT' })], clean)).toBeUndefined();
  });

  it('give each parameter and each operation a name of its own', () => {
    const doc = made(
      asked({ url: 'https://api.test/a/1/b/2/b' }),
      asked({ url: 'https://api.test/a/1/b/2/b/' }),
      asked({ url: 'https://api.test/' }),
    );
    expect(Object.keys(doc?.paths ?? {})).toEqual(['/a/{id}/b/{id2}/b', '/a/{id}/b/{id2}/b/', '/']);
    const ids = Object.values(doc?.paths ?? {}).map((p) => p.get?.operationId);
    expect(new Set(ids).size).toBe(3);
    expect(ids[2]).toBe('get');
  });
});
