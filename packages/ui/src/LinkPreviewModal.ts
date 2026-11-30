import type { EditKitEditor } from '@editkit/core';
import { Modal } from './Modal';
import { isSafePublicUrl } from './safeUrl';

export class LinkPreviewModal extends Modal {
  constructor(editor: EditKitEditor) {
    super(editor, { title: 'Insert link preview', className: 'editkit-link-preview-modal', maxWidth: '520px' });
    this._buildUI();
  }

  private _buildUI(): void {
    const input = document.createElement('input');
    input.type = 'url';
    input.className = 'editkit-link-preview-input';
    input.setAttribute('aria-label', 'Link URL');
    input.placeholder = 'https://example.com/article';

    const error = document.createElement('div');
    error.className = 'editkit-link-preview-error';
    error.setAttribute('role', 'alert');

    const insert = document.createElement('button');
    insert.type = 'button';
    insert.className = 'editkit-link-preview-insert';
    insert.textContent = 'Insert preview';
    insert.addEventListener('click', async () => {
      error.textContent = '';
      const adapter = this.editor.config.linkPreview;
      if (typeof adapter !== 'function') {
        error.textContent = 'No link-preview adapter is configured.';
        return;
      }
      if (!isSafePublicUrl(input.value)) {
        error.textContent = 'Enter a safe public http(s) URL.';
        return;
      }
      insert.disabled = true;
      try {
        const metadata = await adapter(input.value);
        const card = document.createElement('div');
        card.className = 'editkit-link-preview-card';
        card.setAttribute('data-editkit-block', 'linkPreview');
        card.setAttribute('data-url', input.value);

        if (metadata.image && isSafePublicUrl(metadata.image)) {
          const image = document.createElement('img');
          image.src = metadata.image;
          image.alt = '';
          card.appendChild(image);
        }
        const body = document.createElement('div');
        body.className = 'editkit-link-preview-body';
        const title = document.createElement('a');
        title.href = input.value;
        title.target = '_blank';
        title.rel = 'noopener noreferrer';
        title.textContent = metadata.title;
        const description = document.createElement('p');
        description.textContent = metadata.description || '';
        const site = document.createElement('span');
        site.className = 'editkit-link-preview-site';
        site.textContent = metadata.siteName || new URL(input.value).hostname;
        body.appendChild(site);
        body.appendChild(title);
        body.appendChild(description);
        card.appendChild(body);
        this.editor.insertBlockNode(card);
        this.hide();
      } catch (cause) {
        error.textContent = cause instanceof Error ? cause.message : 'Could not load link preview';
      } finally {
        insert.disabled = false;
      }
    });

    this.bodyEl.appendChild(input);
    this.bodyEl.appendChild(error);
    this.bodyEl.appendChild(insert);
  }

  override show(): void {
    const input = this.bodyEl.querySelector('input');
    if (input) input.value = '';
    super.show();
    input?.focus();
  }
}
