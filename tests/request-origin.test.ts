import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedOrigin } from '../lib/request-origin';

function request(origin: string, host = '127.0.0.1:3000', extra: Record<string, string> = {}) {
  return new Request('http://localhost:3000/api/rooms', { headers: { origin, host, ...extra } });
}
test('accepts the browser-facing loopback host despite Next.js localhost normalization', () => {
  assert.equal(isAllowedOrigin(request('http://127.0.0.1:3000')), true);
  assert.equal(isAllowedOrigin(request('http://localhost:3000', 'localhost:3000')), true);
});
test('rejects different hosts, ports, protocols and opaque origins', () => {
  for (const origin of ['https://unrelated.example', 'http://localhost:3000', 'http://127.0.0.1:3001', 'https://127.0.0.1:3000', 'null']) {
    assert.equal(isAllowedOrigin(request(origin)), false, origin);
  }
});
test('does not let forwarded headers authorize an unrelated website', () => {
  assert.equal(isAllowedOrigin(request('https://unrelated.example', '127.0.0.1:3000', { 'x-forwarded-host': 'unrelated.example', 'x-forwarded-proto': 'https' })), false);
});
test('supports production hosts and rejects malformed host values', () => {
  assert.equal(isAllowedOrigin(new Request('https://internal.example/api/rooms', { headers: { host: 'musicflow.example', origin: 'https://musicflow.example' } })), true);
  assert.equal(isAllowedOrigin(request('http://unrelated.example', 'localhost@unrelated.example')), false);
  assert.equal(isAllowedOrigin(new Request('http://localhost:3000/api/config')), true);
});
