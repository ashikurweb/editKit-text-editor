// ============================================================
// EditKit — HTML sanitization (DOMPurify + EditKit policy)
//
// Secure by default: every HTML string that enters the editor (initial
// content, setContent, paste, drop, undo/redo snapshots, panel content)
// passes through a sanitizer built from this module.
// ============================================================

import DOMPurify, { type Config as PurifyConfig, type DOMPurify as PurifyInstance } from 'dompurify';

export interface SanitizeConfig {
  /** Extra tags to allow on top of the EditKit defaults. */
  allowedTags?: string[];
  /** Tags to remove (with their content for dangerous containers). */
  forbiddenTags?: string[];
  /** Extra attributes to allow. `data-*` and `aria-*` are allowed by default. */
  allowedAttributes?: string[];
  forbiddenAttributes?: string[];
  /** URL schemes allowed in links (`href`). Default: http, https, mailto, tel. */
  linkSchemes?: string[];
  /** URL schemes allowed for media (`src`). Default: http, https, blob. */
  mediaSchemes?: string[];
  /** Allow base64 raster `data:image/*` sources (used for pasted images). Default true. */
  allowDataImages?: boolean;
  /** CSS properties allowed in `style` attributes. Replaces the default list. */
  styleProperties?: string[];
  /** Extra CSS properties added to the default list. */
  extraStyleProperties?: string[];
  /** Allow CSS custom properties (`--name: value`). Default true. */
  allowCustomProperties?: boolean;
  /**
   * Hosts allowed as iframe embeds. Other iframes are removed. Allowed
   * iframes are always sandboxed. Default: YouTube, Vimeo, Loom, Figma.
   */
  embedHosts?: string[];
  /** Final pass over the sanitized fragment (e.g. app-specific rules). */
  transform?: (root: DocumentFragment) => void;
}

/**
 * - `true` / omitted: EditKit's default policy
 * - `false`: no sanitization (only for fully trusted HTML — not recommended)
 * - object: default policy with overrides
 * - function: your own sanitizer
 */
export type SanitizeOption = boolean | SanitizeConfig | ((html: string) => string);

export type Sanitizer = {
  (html: string): string;
  /** Returns TrustedHTML when Trusted Types are available, otherwise a string. */
  toTrusted(html: string): string;
};

export const DEFAULT_EMBED_HOSTS = [
  'www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com',
  'player.vimeo.com',
  'www.loom.com',
  'www.figma.com', 'embed.figma.com',
];

export const DEFAULT_STYLE_PROPERTIES = [
  'color', 'background-color', 'background', 'background-image',
  'font-family', 'font-size', 'font-style', 'font-weight', 'font-variant', 'letter-spacing', 'line-height',
  'text-align', 'text-decoration', 'text-decoration-line', 'text-decoration-color', 'text-decoration-style',
  'text-transform', 'text-indent', 'white-space', 'word-break', 'overflow-wrap', 'direction', 'unicode-bidi',
  'vertical-align', 'list-style-type', 'list-style-position',
  'width', 'min-width', 'max-width', 'height', 'min-height', 'max-height', 'aspect-ratio', 'object-fit',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border', 'border-top', 'border-right', 'border-bottom', 'border-left',
  'border-color', 'border-style', 'border-width', 'border-radius', 'border-collapse', 'border-spacing',
  'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
  'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
  'display', 'float', 'clear', 'table-layout', 'opacity', 'box-sizing',
  'gap', 'row-gap', 'column-gap', 'flex', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-self',
  'grid-template-columns', 'column-count',
];

// Values that can load resources, run code (legacy engines) or escape the box.
const UNSAFE_CSS_VALUE = /url\s*\(|image-set\s*\(|expression\s*\(|javascript:|vbscript:|-moz-binding|behavior\s*:|@import|\\|<|>/i;
const RASTER_DATA_URI = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=\s]+$/i;
const URL_ATTRIBUTES = ['href', 'src', 'xlink:href', 'poster', 'cite', 'background', 'action', 'formaction'];

const ALWAYS_FORBIDDEN_TAGS = [
  'script', 'style', 'template', 'noscript', 'noembed', 'noframes', 'xmp', 'plaintext',
  'object', 'embed', 'applet', 'frame', 'frameset', 'base', 'link', 'meta', 'title',
  'form', 'button', 'select', 'option', 'optgroup', 'textarea', 'datalist', 'output',
  'portal', 'dialog', 'math', 'foreignobject', 'use', 'animate', 'animatemotion', 'animatetransform', 'set',
];

const ALWAYS_FORBIDDEN_ATTRIBUTES = [
  'srcdoc', 'srcset', 'imagesrcset', 'formaction', 'action', 'ping', 'name', 'form', 'is',
  'autofocus', 'http-equiv', 'xmlns:xlink', 'attributename', 'popover', 'popovertarget',
];

/** Split a style attribute into declarations, respecting quotes and parentheses. */
function parseDeclarations(style: string): Array<[string, string]> {
  const declarations: Array<[string, string]> = [];
  let current = '';
  let depth = 0;
  let quote: string | null = null;
  for (const char of style) {
    if (quote) {
      if (char === quote) quote = null;
      current += char;
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === '(') depth++;
    else if (char === ')') depth = Math.max(0, depth - 1);
    if (char === ';' && depth === 0) {
      declarations.push(splitDeclaration(current));
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim()) declarations.push(splitDeclaration(current));
  return declarations.filter(([prop]) => prop);
}

function splitDeclaration(text: string): [string, string] {
  const colon = text.indexOf(':');
  if (colon === -1) return ['', ''];
  return [text.slice(0, colon).trim().toLowerCase(), text.slice(colon + 1).trim()];
}

/** Filter a style attribute through the CSS allowlist. Returns '' when nothing safe remains. */
export function sanitizeStyle(style: string, config: Pick<SanitizeConfig, 'styleProperties' | 'extraStyleProperties' | 'allowCustomProperties'> = {}): string {
  const allowed = new Set([...(config.styleProperties ?? DEFAULT_STYLE_PROPERTIES), ...(config.extraStyleProperties ?? [])]);
  const allowCustom = config.allowCustomProperties ?? true;
  const safe: string[] = [];
  for (const [prop, rawValue] of parseDeclarations(style)) {
    const value = rawValue.replace(/\s*!important\s*$/i, '');
    if (!value || UNSAFE_CSS_VALUE.test(value) || /[\u0000-\u0008\u000b\u000e-\u001f]/.test(value)) continue;
    const isCustom = /^--[a-z0-9_-]+$/i.test(prop);
    if (isCustom ? !allowCustom : !allowed.has(prop)) continue;
    if ((prop === 'background' || prop === 'background-image') && !/^(?:(?:linear|radial|conic)-gradient\(|#|rgb|hsl|[a-z]+$)/i.test(value)) continue;
    safe.push(`${prop}: ${value}`);
  }
  return safe.join('; ');
}

function schemeOf(value: string): string | null {
  const compact = value.trim().replace(/[\u0000- \u007f-\u009f]/g, '');
  const match = compact.match(/^([a-z][a-z0-9+.-]*):/i);
  return match ? match[1].toLowerCase() : null;
}

function resolveWindow(win?: Window | null): (Window & typeof globalThis) | null {
  if (win) return win as Window & typeof globalThis;
  if (typeof window !== 'undefined' && typeof window.document !== 'undefined') return window as Window & typeof globalThis;
  return null;
}

/**
 * Build a sanitizer for a policy. Pass `win` on the server (e.g. a jsdom
 * window); in the browser the global window is used.
 */
export function createSanitizer(config: SanitizeConfig = {}, win?: Window | null): Sanitizer {
  const targetWindow = resolveWindow(win);
  if (!targetWindow) {
    throw new Error('[EditKit] HTML sanitization needs a DOM. On the server, pass a window (for example from jsdom) to createSanitizer()/sanitizeHTML().');
  }
  const purify: PurifyInstance = DOMPurify(targetWindow as any);
  if (!purify.isSupported) {
    throw new Error('[EditKit] DOMPurify is not supported in this environment.');
  }

  const linkSchemes = new Set((config.linkSchemes ?? ['http', 'https', 'mailto', 'tel']).map((s) => s.toLowerCase()));
  const mediaSchemes = new Set((config.mediaSchemes ?? ['http', 'https', 'blob']).map((s) => s.toLowerCase()));
  const allowDataImages = config.allowDataImages ?? true;
  const embedHosts = new Set((config.embedHosts ?? DEFAULT_EMBED_HOSTS).map((h) => h.toLowerCase()));
  const forbiddenTags = [...ALWAYS_FORBIDDEN_TAGS, ...(config.forbiddenTags ?? [])];
  const allowedTags = (config.allowedTags ?? []).filter((t) => !ALWAYS_FORBIDDEN_TAGS.includes(t.toLowerCase()));

  const purifyConfig: PurifyConfig = {
    USE_PROFILES: { html: true, svg: true, svgFilters: false, mathMl: false },
    ADD_TAGS: ['iframe', ...allowedTags],
    ADD_ATTR: ['contenteditable', 'target', 'allowfullscreen', 'loading', 'referrerpolicy', 'frameborder', 'allow', 'download', ...(config.allowedAttributes ?? [])],
    FORBID_TAGS: forbiddenTags,
    FORBID_ATTR: [...ALWAYS_FORBIDDEN_ATTRIBUTES, ...(config.forbiddenAttributes ?? [])],
    ALLOW_DATA_ATTR: true,
    ALLOW_ARIA_ATTR: true,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    SANITIZE_DOM: true,
    KEEP_CONTENT: true,
    WHOLE_DOCUMENT: false,
  };

  purify.addHook('uponSanitizeElement', (node, data) => {
    const tag = data.tagName;
    if (tag === 'input') {
      const type = (node as Element).getAttribute?.('type')?.toLowerCase();
      // Task-list checkboxes are the only form control EditKit stores.
      if (type !== 'checkbox') node.parentNode?.removeChild(node);
    }
  });

  purify.addHook('uponSanitizeAttribute', (node, data) => {
    const name = data.attrName;
    const value = data.attrValue ?? '';
    if (name.startsWith('on')) {
      data.keepAttr = false;
      return;
    }
    if (name === 'style') {
      const clean = sanitizeStyle(value, config);
      if (clean) data.attrValue = clean;
      else data.keepAttr = false;
      return;
    }
    if (name === 'contenteditable' && !['true', 'false', ''].includes(value.toLowerCase())) {
      data.keepAttr = false;
      return;
    }
    if (name === 'target' && !['_blank', '_self'].includes(value.toLowerCase())) {
      data.keepAttr = false;
      return;
    }
    if (!URL_ATTRIBUTES.includes(name)) return;

    const scheme = schemeOf(value);
    const tag = (node as Element).nodeName.toLowerCase();
    if (scheme === null) {
      // Relative URLs and fragments are fine; protocol-relative URLs inherit the page scheme.
      return;
    }
    if (scheme === 'data') {
      const isImageSource = name === 'src' && (tag === 'img' || tag === 'source');
      if (!(allowDataImages && isImageSource && RASTER_DATA_URI.test(value.trim()))) data.keepAttr = false;
      else data.forceKeepAttr = true;
      return;
    }
    const allowedSchemes = name === 'href' || name === 'xlink:href' || name === 'cite' ? linkSchemes : mediaSchemes;
    if (!allowedSchemes.has(scheme)) data.keepAttr = false;
  });

  purify.addHook('afterSanitizeAttributes', (node) => {
    const el = node as Element;
    if (!el.tagName) return;
    const tag = el.tagName.toLowerCase();
    if (tag === 'a' && el.getAttribute('target')?.toLowerCase() === '_blank') {
      const rel = new Set((el.getAttribute('rel') || '').split(/\s+/).filter(Boolean));
      rel.add('noopener');
      rel.add('noreferrer');
      el.setAttribute('rel', Array.from(rel).join(' '));
    }
    if (tag === 'input') {
      for (const attr of Array.from(el.attributes)) {
        if (!['type', 'checked', 'class', 'disabled', 'aria-label', 'contenteditable'].includes(attr.name) && !attr.name.startsWith('data-')) {
          el.removeAttribute(attr.name);
        }
      }
    }
    if (tag === 'iframe') {
      const src = el.getAttribute('src') || '';
      let host = '';
      try {
        const url = new URL(src);
        host = url.protocol === 'https:' ? url.hostname.toLowerCase() : '';
      } catch {
        host = '';
      }
      if (!host || !embedHosts.has(host)) {
        el.parentNode?.removeChild(el);
        return;
      }
      // Embeds run isolated: no top navigation, no forms, no access to the editor page.
      el.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-presentation');
      el.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      el.setAttribute('loading', 'lazy');
      el.removeAttribute('srcdoc');
    }
  });

  const run = (html: string, trusted: boolean): any => {
    const input = typeof html === 'string' ? html : String(html ?? '');
    if (config.transform) {
      const fragment = purify.sanitize(input, { ...purifyConfig, RETURN_DOM_FRAGMENT: true }) as DocumentFragment;
      config.transform(fragment);
      const container = targetWindow.document.createElement('div');
      container.appendChild(fragment);
      const output = container.innerHTML;
      // Re-run so transform() cannot reintroduce unsafe markup.
      return purify.sanitize(output, { ...purifyConfig, RETURN_TRUSTED_TYPE: trusted });
    }
    return purify.sanitize(input, { ...purifyConfig, RETURN_TRUSTED_TYPE: trusted });
  };

  const sanitizer = ((html: string) => String(run(html, false))) as Sanitizer;
  const trustedTypesAvailable = typeof (targetWindow as any).trustedTypes?.createPolicy === 'function';
  sanitizer.toTrusted = (html: string) => (trustedTypesAvailable ? run(html, true) : run(html, false));
  return sanitizer;
}

/** Sanitize once with the default (or given) policy. */
export function sanitizeHTML(html: string, config: SanitizeConfig = {}, win?: Window | null): string {
  return createSanitizer(config, win)(html);
}

/** Resolve the editor's `sanitize` option into a sanitizer function. */
export function resolveSanitizer(option: SanitizeOption | undefined): Sanitizer | null {
  if (option === false) return null;
  if (typeof option === 'function') {
    const custom = ((html: string) => option(html)) as Sanitizer;
    custom.toTrusted = custom;
    return custom;
  }
  return createSanitizer(option === true || option === undefined ? {} : option);
}
