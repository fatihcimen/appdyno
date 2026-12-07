import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { captureFolder, folderDetail } from '../src/network-folder.js';
import { Folder } from '../src/network-folder-write.js';
import { grpcFrames, isProto, protoDetail, protoRows } from '../src/proto-body.js';

const ascii = (text: string) => [...Buffer.from(text, 'latin1')];
/** Field 1 the text `abc`, field 2 a message whose field 1 is 5; and field 1 the number 7. */
const SMALL = [0x0a, 0x03, ...ascii('abc'), 0x12, 0x02, 0x08, 0x05];
const SEVEN = [0x08, 0x07];
/** A message behind its five bytes: its flags, and its length, the highest byte first. */
const frame = (flags: number, data: number[]) => [
  flags,
  0,
  0,
  data.length >> 8,
  data.length & 0xff,
  ...data,
];
const TRAILERS = ascii('grpc-status:0\r\ngrpc-message:ok\r\n');
const at = '2026-11-18T10:00:00.100Z';
const told = { dir: 'in' as const, at };

describe('a body whose type is protobuf', () => {
  it('is known by its type: gRPC-Web, Connect, a message alone, and no other', () => {
    for (const type of [
      'application/grpc-web',
      'application/grpc-web+proto',
      'application/grpc-web-text',
      'application/grpc-web-text+proto',
      'application/connect+proto',
      'application/proto',
      'application/x-protobuf',
      'Application/X-Protobuf; charset=utf-8',
    ])
      expect(isProto(type), type).toBe(true);
    for (const type of [
      'application/json',
      'application/grpc-web+json',
      'application/connect+json',
      'application/grpc',
      'application/problem+json',
      'text/plain',
      undefined,
    ])
      expect(isProto(type), String(type)).toBe(false);
  });

  it('is taken apart at each five bytes, a last message the bytes end inside given with what there is', () => {
    const body = Uint8Array.from([...frame(0, SMALL), ...frame(0x80, TRAILERS)]);
    expect(
      grpcFrames(body).map((f) => ({ flags: f.flags, size: f.size, data: [...f.data] })),
    ).toEqual([
      { flags: 0, size: 9, data: SMALL },
      { flags: 0x80, size: TRAILERS.length, data: TRAILERS },
    ]);
    const long = frame(
      0,
      Array.from({ length: 300 }, () => 0x08),
    );
    expect(grpcFrames(Uint8Array.from(long))[0]?.size).toBe(300);
    const cut = grpcFrames(body.subarray(0, 9 + 5 + 5 + 4));
    expect(cut.map((f) => [f.size, f.data.length])).toEqual([
      [9, 9],
      [TRAILERS.length, 4],
    ]);
    // fewer than five bytes left over are no message
    expect(grpcFrames(body.subarray(0, 9 + 5 + 3))).toHaveLength(1);
    expect(grpcFrames(new Uint8Array())).toEqual([]);
  });

  it('gives each message of a gRPC-Web answer as a row, printed, and its trailers as the text they are', () => {
    const body = [...frame(0, SMALL), ...frame(0, SEVEN), ...frame(0x80, TRAILERS)];
    const rows = [
      { at, dir: 'in', type: 'binary', bytes: 9, text: '1:"abc" 2{1:5}' },
      { at, dir: 'in', type: 'binary', bytes: 2, text: '1:7' },
      {
        at,
        dir: 'in',
        type: 'event',
        event: 'trailers',
        bytes: TRAILERS.length,
        text: 'grpc-status:0; grpc-message:ok',
      },
    ];
    const whole = { size: body.length };
    expect(protoRows('application/grpc-web+proto', Uint8Array.from(body), whole, told)).toEqual(
      rows,
    );
    // the same in base64, each part the server flushed padded by itself
    const text = [body.slice(0, 14), body.slice(14)]
      .map((part) => Buffer.from(part).toString('base64'))
      .join('');
    expect(text).toContain('=');
    expect(
      protoRows('application/grpc-web-text', Buffer.from(text, 'latin1'), whole, told),
    ).toEqual(rows);
  });

  it("gives Connect's last message as its JSON, a compressed one opened, and one not read by its size", () => {
    const zipped = [...gzipSync(Uint8Array.from(SMALL))];
    const body = [
      ...frame(0x01, zipped),
      ...frame(0x01, [1, 2, 3]),
      ...frame(0, [0xff, 0xff]),
      ...frame(0x02, ascii('{}')),
    ];
    expect(
      protoRows('application/connect+proto', Uint8Array.from(body), { size: body.length }, told),
    ).toEqual([
      { at, dir: 'in', type: 'binary', bytes: zipped.length, text: '1:"abc" 2{1:5}' },
      { at, dir: 'in', type: 'binary', bytes: 3 },
      { at, dir: 'in', type: 'binary', bytes: 2 },
      { at, dir: 'in', type: 'event', event: 'end', bytes: 2, text: '{}' },
    ]);
  });

  it('gives a body that is one message as one row, by the size the body has, marked where it was cut', () => {
    const one = Uint8Array.from(SMALL);
    expect(protoRows('application/proto', one, { size: 9 }, told)).toEqual([
      { at, dir: 'in', type: 'binary', bytes: 9, text: '1:"abc" 2{1:5}' },
    ]);
    expect(
      protoRows('application/x-protobuf', one.subarray(0, 7), { size: 9, cut: true }, told),
    ).toEqual([{ at, dir: 'in', type: 'binary', bytes: 9, text: '1:"abc" …' }]);
    expect(protoRows('application/proto', Uint8Array.from([0xff]), { size: 1 }, told)).toEqual([
      { at, dir: 'in', type: 'binary', bytes: 1 },
    ]);
  });

  it('becomes the rows of a detail that kept its bytes, the request sent and the answer received', () => {
    const data = (b: number[]) => Buffer.from(b).toString('base64');
    expect(
      protoDetail(
        {
          requestHeaders: { 'content-type': 'application/proto' },
          responseHeaders: { 'Content-Type': 'application/grpc-web+proto' },
          requestBodySize: 2,
          responseBodySize: 14,
          requestProto: { data: data(SEVEN) },
          responseProto: { data: data(frame(0, SMALL)) },
        },
        at,
      ),
    ).toEqual({
      requestHeaders: { 'content-type': 'application/proto' },
      responseHeaders: { 'Content-Type': 'application/grpc-web+proto' },
      requestBodySize: 2,
      responseBodySize: 14,
      messages: [
        { at, dir: 'out', type: 'binary', bytes: 2, text: '1:7' },
        { at, dir: 'in', type: 'binary', bytes: 9, text: '1:"abc" 2{1:5}' },
      ],
    });
    // one that kept none is as it was
    const plain = { requestHeaders: {}, responseHeaders: {}, responseBody: 'ok' };
    expect(protoDetail(plain, at)).toEqual(plain);
  });
});

describe("a capture's folder with a protobuf body in it", () => {
  it('keeps the bytes, an answer that came compressed opened, and reads them back as rows', async () => {
    const { dir, log } = captureFolder(mkdtempSync(join(tmpdir(), 'appdyno-proto-')));
    const folder = new Folder(dir, '7');
    const answer = gzipSync(Uint8Array.from(SMALL));
    const name = folder.keep(
      {
        headers: { 'Content-Type': 'application/proto' },
        type: 'application/proto',
        body: Buffer.from(SEVEN),
        size: 2,
      },
      {
        headers: { 'Content-Type': 'application/proto', 'Content-Encoding': 'gzip' },
        type: 'application/proto',
        body: answer,
        size: answer.length,
        encoding: 'gzip',
      },
    );
    expect(name).toBe('7-1');
    const kept = JSON.parse(readFileSync(join(dir, 'bodies', '7-1.json'), 'utf8')) as object;
    expect(kept).toMatchObject({
      requestBodySize: 2,
      requestProto: { data: Buffer.from(SEVEN).toString('base64') },
      responseProto: { data: Buffer.from(SMALL).toString('base64') },
    });
    expect(kept).not.toHaveProperty('requestBody');
    const line = { at: 2_000, method: 'POST', url: 'https://api.test/pkg.Svc/Get', status: 200 };
    writeFileSync(log, `${JSON.stringify({ ...line, ms: 12, detail: name })}\n`);
    const when = new Date(2_000).toISOString();
    expect(await folderDetail({ dir, log }, 0)).toEqual({
      requestHeaders: { 'Content-Type': 'application/proto' },
      responseHeaders: { 'Content-Type': 'application/proto', 'Content-Encoding': 'gzip' },
      requestBodySize: 2,
      responseBodySize: answer.length,
      messages: [
        { at: when, dir: 'out', type: 'binary', bytes: 2, text: '1:7' },
        { at: when, dir: 'in', type: 'binary', bytes: answer.length, text: '1:"abc" 2{1:5}' },
      ],
    });
  });

  it('marks a body it kept only the first of, and keeps a text body as it did', () => {
    const { dir } = captureFolder(mkdtempSync(join(tmpdir(), 'appdyno-proto-')));
    const folder = new Folder(dir, '7');
    const side = (type: string, body: Buffer, size: number) => ({
      headers: { 'Content-Type': type },
      type,
      body,
      size,
    });
    folder.keep(
      side('application/json', Buffer.from('{"a":1}'), 7),
      side('application/x-protobuf', Buffer.from(SMALL.slice(0, 7)), 9),
    );
    const kept = JSON.parse(readFileSync(join(dir, 'bodies', '7-1.json'), 'utf8')) as object;
    expect(kept).toMatchObject({
      requestBody: '{"a":1}',
      responseProto: { data: Buffer.from(SMALL.slice(0, 7)).toString('base64'), cut: true },
    });
  });
});
