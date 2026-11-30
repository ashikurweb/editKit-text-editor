import assert from 'node:assert/strict';
import test from 'node:test';
import { isPublicIp, isSafePublicUrl, parseIPv4, fetchMetadata } from '../docs/examples/ssrf-safe-link-preview.mjs';

test('private, loopback, link-local and metadata IPs are blocked', () => {
  for (const address of ['127.0.0.1', '10.0.0.1', '192.168.1.1', '172.16.0.1', '169.254.169.254', '0.0.0.0', '::1', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1']) {
    assert.equal(isPublicIp(address), false, `${address} must be blocked`);
  }
});

test('decimal and hex IP encodings are normalized before checking', () => {
  assert.equal(parseIPv4('0x7f000001'), '127.0.0.1');
  assert.equal(isPublicIp('2130706433'), false);
  assert.equal(isPublicIp('0x7f000001'), false);
  assert.equal(isPublicIp('8.8.8.8'), true);
});

test('URL validation blocks non-http schemes and private hosts', () => {
  assert.equal(isSafePublicUrl('https://example.com/page'), true);
  assert.equal(isSafePublicUrl('http://localhost:8080'), false);
  assert.equal(isSafePublicUrl('file:///etc/passwd'), false);
  assert.equal(isSafePublicUrl('http://[::1]/'), false);
  assert.equal(isSafePublicUrl('http://2130706433/'), false);
  assert.equal(isSafePublicUrl('https://user:pass@example.com'), false);
});

test('fetchMetadata validates DNS and redirects before reading a response', async () => {
  const lookupImpl = async () => [{ address: '169.254.169.254', family: 4 }];
  await assert.rejects(
    fetchMetadata('https://example.com', { lookupImpl }),
    /private address/,
  );

  const publicLookup = async () => [{ address: '8.8.8.8', family: 4 }];
  const fetchImpl = async url => {
    if (url.includes('first')) {
      return {
        status: 302,
        headers: { get: name => name === 'location' ? 'http://169.254.169.254/latest/meta-data' : null },
      };
    }
    throw new Error('should not fetch a private redirect');
  };
  await assert.rejects(
    fetchMetadata('https://example.com/first', { fetchImpl, lookupImpl: publicLookup }),
    /blocked/,
  );
});

test('fetchMetadata extracts safe public metadata', async () => {
  const lookupImpl = async () => [{ address: '8.8.8.8', family: 4 }];
  const html = '<html><head><title>Example</title><meta name="description" content="Desc"><meta property="og:site_name" content="Site"><meta property="og:image" content="https://example.com/a.png"></head></html>';
  const encoder = new TextEncoder();
  const fetchImpl = async () => ({
    status: 200,
    headers: { get: name => name === 'content-type' ? 'text/html; charset=utf-8' : null },
    body: {
      getReader() {
        let sent = false;
        return {
          async read() {
            if (sent) return { done: true, value: undefined };
            sent = true;
            return { done: false, value: encoder.encode(html) };
          },
        };
      },
    },
  });
  const result = await fetchMetadata('https://example.com/page', { fetchImpl, lookupImpl });
  assert.deepEqual(result, { title: 'Example', description: 'Desc', image: 'https://example.com/a.png', siteName: 'Site' });
});
