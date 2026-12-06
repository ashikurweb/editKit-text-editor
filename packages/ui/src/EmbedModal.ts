import type { EditKitEditor } from '@editkit/core';
import { Modal } from './Modal';

const ALLOWED_HOSTS = new Set([
  'www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com', 'youtu.be',
  'vimeo.com', 'www.vimeo.com', 'player.vimeo.com',
  'www.loom.com', 'loom.com',
  'www.figma.com', 'figma.com', 'embed.figma.com',
]);

export function convertToEmbedUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname.toLowerCase())) return null;
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be') {
    const id = segments[0];
    return id ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}` : null;
  }
  if (host === 'youtube.com' || host === 'www.youtube.com' || host === 'www.youtube-nocookie.com') {
    const id = url.searchParams.get('v') || (segments[0] === 'embed' ? segments[1] : null);
    return id ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}` : null;
  }
  if (host === 'vimeo.com' || host === 'www.vimeo.com' || host === 'player.vimeo.com') {
    const id = segments.find(segment => /^\d+$/.test(segment));
    return id ? `https://player.vimeo.com/video/${id}` : null;
  }
  if (host === 'loom.com' || host === 'www.loom.com') {
    const id = segments[segments.length - 1];
    return id ? `https://www.loom.com/embed/${encodeURIComponent(id)}` : null;
  }
  if (host === 'figma.com' || host === 'www.figma.com' || host === 'embed.figma.com') {
    return `https://www.figma.com/embed?embed_host=share&url=${encodeURIComponent(url.href)}`;
  }
  return null;
}

export class EmbedModal extends Modal {
  constructor(editor: EditKitEditor) {
    super(editor, { title: 'Embed media', className: 'editkit-embed-modal', maxWidth: '520px' });
    this._buildUI();
  }

  private _buildUI(): void {
    const label = document.createElement('label');
    label.className = 'editkit-embed-label';
    label.textContent = 'YouTube, Vimeo, Loom or Figma URL';

    const input = document.createElement('input');
    input.type = 'url';
    input.className = 'editkit-embed-input';
    input.placeholder = 'https://www.youtube.com/watch?v=...';
    input.setAttribute('aria-label', 'Embed URL');

    const error = document.createElement('div');
    error.className = 'editkit-embed-error';
    error.setAttribute('role', 'alert');

    const insert = document.createElement('button');
    insert.type = 'button';
    insert.className = 'editkit-embed-insert';
    insert.textContent = 'Insert embed';
    insert.addEventListener('click', () => {
      const embedUrl = convertToEmbedUrl(input.value);
      if (!embedUrl) {
        error.textContent = 'Only YouTube, Vimeo, Loom and Figma HTTPS URLs are supported.';
        return;
      }
      const wrapper = document.createElement('div');
      wrapper.className = 'editkit-embed';
      wrapper.setAttribute('data-editkit-block', 'embed');
      const iframe = document.createElement('iframe');
      iframe.src = embedUrl;
      iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-presentation');
      iframe.setAttribute('allowfullscreen', '');
      iframe.setAttribute('loading', 'lazy');
      iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      iframe.title = 'Embedded media';
      wrapper.appendChild(iframe);
      this.hide();
      this.editor.insertBlockNode(wrapper);
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        insert.click();
      }
    });

    this.bodyEl.appendChild(label);
    this.bodyEl.appendChild(input);
    this.bodyEl.appendChild(error);
    this.bodyEl.appendChild(insert);
  }

  override show(): void {
    const input = this.bodyEl.querySelector('input');
    if (input) input.value = '';
    const error = this.bodyEl.querySelector('.editkit-embed-error');
    if (error) error.textContent = '';
    super.show();
    input?.focus();
  }
}
