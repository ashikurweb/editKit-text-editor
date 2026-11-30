import type { EditKitEditor } from '@editkit/core';
import { Modal } from './Modal';
import { createHtmlBlock } from './HtmlBlock';

export class HtmlBlockModal extends Modal {
  constructor(editor: EditKitEditor) {
    super(editor, { title: 'Insert HTML block', className: 'editkit-html-block-modal', maxWidth: '640px' });
    this._buildUI();
  }

  private _buildUI(): void {
    const label = document.createElement('label');
    label.className = 'editkit-html-label';
    label.textContent = 'HTML (scripts and unsafe markup are removed)';

    const input = document.createElement('textarea');
    input.className = 'editkit-html-input';
    input.rows = 8;
    input.setAttribute('aria-label', 'HTML source');
    input.placeholder = '<p>Custom markup</p>';

    const error = document.createElement('div');
    error.className = 'editkit-html-error';
    error.setAttribute('role', 'alert');

    const insert = document.createElement('button');
    insert.type = 'button';
    insert.className = 'editkit-html-insert';
    insert.textContent = 'Insert HTML block';
    insert.addEventListener('click', () => {
      if (!input.value.trim()) {
        error.textContent = 'Enter some HTML first.';
        return;
      }
      this.editor.insertBlockNode(createHtmlBlock(this.editor, input.value));
      this.hide();
    });

    this.bodyEl.appendChild(label);
    this.bodyEl.appendChild(input);
    this.bodyEl.appendChild(error);
    this.bodyEl.appendChild(insert);
  }

  override show(): void {
    const input = this.bodyEl.querySelector('textarea');
    if (input) input.value = '';
    const error = this.bodyEl.querySelector('.editkit-html-error');
    if (error) error.textContent = '';
    super.show();
    input?.focus();
  }
}
