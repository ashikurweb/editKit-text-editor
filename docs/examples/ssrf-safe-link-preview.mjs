import { lookup } from 'node:dns/promises';

const PRIVATE_IPV4_RANGES = [
  /^0\./, /^10\./, /^127\./, /^169\.254\./, /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./, /^100\.64\./, /^192\.0\.0\./, /^198\.18\./,
  /^198\.51\.100\./, /^203\.0\.113\./, /^224\./, /^225\./, /^226\./, /^227\./,
  /^228\./, /^229\./, /^230\./, /^231\./, /^232\./, /^233\./, /^234\./, /^235\./,
  /^236\./, /^237\./, /^238\./, /^239\./, /^240\./, /^255\./,
];

export function parseIPv4(value) {
  const trimmed = value.trim();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(trimmed)) {
    const parts = trimmed.split('.').map(Number);
    if (parts.some(part => part > 255)) return null;
    return parts.join('.');
  }
  if (/^0x[0-9a-f]+$/i.test(trimmed)) {
    const numeric = Number.parseInt(trimmed, 16);
    if (!Number.isSafeInteger(numeric) || numeric > 0xffffffff) return null;
    return fromUint32(numeric);
  }
  if (/^\d+$/.test(trimmed)) {
    const numeric = Number(trimmed);
    if (!Number.isSafeInteger(numeric) || numeric > 0xffffffff) return null;
    return fromUint32(numeric);
  }
  return null;
}

function fromUint32(value) {
  return `${value >>> 24}.${(value >>> 16) & 255}.${(value >>> 8) & 255}.${value & 255}`;
}

export function isPublicIp(address) {
  const value = address.trim().replace(/^\[|\]$/g, '');
  const ipv4 = parseIPv4(value);
  if (ipv4) return !PRIVATE_IPV4_RANGES.some(range => range.test(ipv4));
  if (value.includes(':')) {
    const lower = value.toLowerCase();
    if (lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) return false;
    if (lower.startsWith('::ffff:')) return isPublicIp(lower.slice(7));
    return true;
  }
  return false;
}

export function isSafePublicUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) return false;
  if (parseIPv4(host) || host.includes(':')) return isPublicIp(host);
  return true;
}

function metaContent(html, patterns) {
  for (const pattern of patterns) {
    const match = pattern.exec(html);
    if (match?.[1]) return match[1].trim();
  }
  return undefined;
}

export async function fetchMetadata(input, options = {}) {
  if (!isSafePublicUrl(input)) throw new Error('URL is not a safe public http(s) URL');
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const lookupImpl = options.lookupImpl || lookup;
  const maxBytes = options.maxBytes ?? 1024 * 1024;
  const timeoutMs = options.timeoutMs ?? 5000;
  let current = new URL(input);

  for (let redirect = 0; redirect < 5; redirect++) {
    if (!isSafePublicUrl(current.href)) throw new Error('Redirect target is blocked');
    const addresses = (await lookupImpl(current.hostname, { all: true })).map(record => record.address);
    if (!addresses.length || addresses.some(address => !isPublicIp(address))) throw new Error('Host resolves to a private address');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetchImpl(current.href, { redirect: 'manual', signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw new Error('Redirect without location');
      current = new URL(location, current);
      continue;
    }
    if (!/^text\/html\b/i.test(response.headers.get('content-type') || '')) throw new Error('Only HTML content types are supported');

    const reader = response.body?.getReader();
    const chunks = [];
    let total = 0;
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) throw new Error('Response exceeds size limit');
        chunks.push(Buffer.from(value));
      }
    }
    const html = Buffer.concat(chunks).toString('utf8');
    const title = metaContent(html, [/<title[^>]*>([\s\S]*?)<\/title>/i, /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i]);
    if (!title) throw new Error('No title found');
    const image = metaContent(html, [/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i]);
    return {
      title,
      description: metaContent(html, [/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i, /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i]),
      image: image && isSafePublicUrl(image) ? image : undefined,
      siteName: metaContent(html, [/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i]),
    };
  }
  throw new Error('Too many redirects');
}
