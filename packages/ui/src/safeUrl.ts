export function isSafePublicUrl(input: string): boolean {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) return false;
  if (host.includes(':')) return false;
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host) || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false;
  return true;
}
