/**
 * Render an internal SVG icon without assigning a string to innerHTML.
 *
 * The icon catalog is trusted package data. Parsing it in an inert SVG
 * document keeps UI components compatible with CSP Trusted Types enforcement
 * without creating a policy for arbitrary application-provided HTML.
 */
export function setTrustedIcon(element: Element, icon: string | undefined | null): void {
  element.replaceChildren();
  if (!icon) return;

  const Parser = element.ownerDocument.defaultView?.DOMParser;
  if (!Parser) return;
  const source = /<svg\b[^>]*\bxmlns\s*=/i.test(icon)
    ? icon
    : icon.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  const parsed = new Parser().parseFromString(source, 'image/svg+xml');
  const root = parsed.documentElement;
  if (!root || root.nodeName.toLowerCase() === 'parsererror' || root.nodeName.toLowerCase() !== 'svg') {
    return;
  }
  element.appendChild(element.ownerDocument.importNode(root, true));
}

export function appendTrustedIcon(element: Element, icon: string | undefined | null): void {
  if (!icon) return;

  const Parser = element.ownerDocument.defaultView?.DOMParser;
  if (!Parser) return;
  const source = /<svg\b[^>]*\bxmlns\s*=/i.test(icon)
    ? icon
    : icon.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  const parsed = new Parser().parseFromString(source, 'image/svg+xml');
  const root = parsed.documentElement;
  if (!root || root.nodeName.toLowerCase() === 'parsererror' || root.nodeName.toLowerCase() !== 'svg') {
    return;
  }
  element.appendChild(element.ownerDocument.importNode(root, true));
}
