// ============================================================
// EditKit — Image Upload & Insert Modal
// Extends global reusable Modal component with Staging, Progress & URL insertion
// ============================================================

import type { EditKitEditor } from '@editkit/core';
import { Modal } from './Modal';
import { icons } from './icons';
import { setTrustedIcon } from './dom';
import { UploadManager } from './UploadManager';

interface StagedImage {
  id: string;
  file: File;
  dataUrl: string;
  name: string;
  alt: string;
}

export type ImageInsertCallback = (data: { src: string; alt?: string }) => void;

export class ImageModal extends Modal {
  private currentView: 'dropzone' | 'url' = 'dropzone';
  private stagedImages: StagedImage[] = [];
  private isUploading: boolean = false;
  private onInsertCallback: ImageInsertCallback | null = null;
  private pasteHandler: ((e: ClipboardEvent) => void) | null = null;
  private uploadInterval: ReturnType<typeof setInterval> | null = null;
  private uploadCompletionTimeout: ReturnType<typeof setTimeout> | null = null;
  private focusTimeout: ReturnType<typeof setTimeout> | null = null;
  private uploadController: AbortController | null = null;

  constructor(editor: EditKitEditor) {
    super(editor, {
      className: 'editkit-image-modal',
      maxWidth: '740px',
    });

    this._buildModalHeader();
    this._setupImageListeners();
  }

  private _buildModalHeader(): void {
    const headerLeft = document.createElement('div');
    headerLeft.className = 'editkit-img-modal-header-left';

    const iconBox = document.createElement('div');
    iconBox.className = 'editkit-img-modal-header-icon';
    setTrustedIcon(iconBox, icons.image);

    const textWrap = document.createElement('div');
    textWrap.className = 'editkit-img-modal-header-text';

    const title = document.createElement('h3');
    title.className = 'editkit-img-modal-title';
    title.textContent = 'Add image';

    const subtitle = document.createElement('p');
    subtitle.className = 'editkit-img-modal-subtitle';
    subtitle.textContent = 'From your device, or a URL';
    this._modalSubtitleEl = subtitle;

    textWrap.append(title, subtitle);
    headerLeft.append(iconBox, textWrap);
    this.headerEl.insertBefore(headerLeft, this.closeBtn);
  }

  private _modalSubtitleEl: HTMLElement | null = null;

  show(initialView: 'dropzone' | 'url' = 'dropzone', onInsert?: ImageInsertCallback): void {
    this.currentView = initialView;
    this.onInsertCallback = onInsert || null;
    this._renderView();
    super.show();
  }

  hide(): void {
    if (this.isUploading) return;
    super.hide();
    this.currentView = 'dropzone';
    this.stagedImages = [];
    this.onInsertCallback = null;
  }

  private _setupImageListeners(): void {
    // Support direct clipboard paste when modal is open
    this.pasteHandler = (e: ClipboardEvent) => {
      if (!this.isOpen() || this.isUploading) return;

      if (this.currentView === 'url' && document.activeElement?.tagName === 'INPUT') {
        return;
      }

      if (e.clipboardData?.items) {
        for (const item of Array.from(e.clipboardData.items)) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              this._stageFiles([file]);
              return;
            }
          }
        }
      }

      const text = (e.clipboardData?.getData('text/plain') || '').trim();
      if (text) {
        const isImageUrl = /^https?:\/\/.+\.(png|jpg|jpeg|gif|webp|svg|avif)(\?.*)?$/i.test(text)
          || /^data:image\/[a-zA-Z+]+;base64,/.test(text)
          || (/^https?:\/\/(images\.unsplash\.com|cdn\.|i\.imgur\.com|media\.)/i.test(text));

        if (isImageUrl) {
          e.preventDefault();
          this._handleInsertImage(text, 'Inserted image');
          this.hide();
        }
      }
    };
    document.addEventListener('paste', this.pasteHandler);
  }

  private _handleInsertImage(src: string, alt: string = 'Inserted image'): void {
    if (this.onInsertCallback) {
      this.onInsertCallback({ src, alt });
    } else {
      this.editor.commands.insertImage({ src, alt });
    }
  }

  private _renderView(): void {
    this.bodyEl.innerHTML = '';
    if (this._modalSubtitleEl) {
      this._modalSubtitleEl.textContent =
        this.currentView === 'url'
          ? 'Paste a link to an image on the web'
          : 'From your device, or a URL';
    }

    if (this.currentView === 'dropzone') {
      this._renderDropzoneView();
    } else {
      this._renderUrlView();
    }
  }

  // ── 1. Dropzone View ──
  private _renderDropzoneView(): void {
    const dropzone = document.createElement('div');
    dropzone.classList.add('editkit-img-dropzone');

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.multiple = true;
    fileInput.classList.add('editkit-img-file-input');
    fileInput.style.display = 'none';

    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files.length > 0) {
        this._stageFiles(Array.from(fileInput.files));
      }
    });

    const iconBadge = document.createElement('div');
    iconBadge.classList.add('editkit-img-icon-badge');
    setTrustedIcon(iconBadge, icons.upload);

    const textCol = document.createElement('div');
    textCol.classList.add('editkit-img-dropzone-copy');

    const title = document.createElement('h3');
    title.classList.add('editkit-img-dropzone-title');
    title.appendChild(document.createTextNode('Drop images here, or '));
    const browseSpan = document.createElement('span');
    browseSpan.className = 'editkit-img-browse-link';
    browseSpan.textContent = 'browse';
    title.appendChild(browseSpan);

    const subtitle = document.createElement('p');
    subtitle.classList.add('editkit-img-dropzone-subtitle');
    subtitle.textContent = 'PNG · JPG · GIF · WEBP — select as many as you like';

    textCol.append(title, subtitle);

    const urlBtn = document.createElement('button');
    urlBtn.type = 'button';
    urlBtn.classList.add('editkit-img-url-btn');
    setTrustedIcon(urlBtn, icons.link);
    const urlLabelSpan = document.createElement('span');
    urlLabelSpan.textContent = 'Insert via URL';
    urlBtn.appendChild(urlLabelSpan);
    urlBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!this.isUploading) {
        this.currentView = 'url';
        this._renderView();
      }
    });

    dropzone.appendChild(iconBadge);
    dropzone.appendChild(textCol);
    dropzone.appendChild(urlBtn);
    dropzone.appendChild(fileInput);

    dropzone.addEventListener('click', () => {
      if (!this.isUploading) fileInput.click();
    });

    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (!this.isUploading) dropzone.classList.add('editkit-img-dropzone--dragover');
    });

    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('editkit-img-dropzone--dragover');
    });

    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('editkit-img-dropzone--dragover');
      if (!this.isUploading && e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        this._stageFiles(Array.from(e.dataTransfer.files));
      }
    });

    this.bodyEl.appendChild(dropzone);

    // ── Staged Images List ──
    if (this.stagedImages.length > 0) {
      const stagingWrap = document.createElement('div');
      stagingWrap.classList.add('editkit-img-staging-wrap');

      const stagingHeader = document.createElement('div');
      stagingHeader.classList.add('editkit-img-staging-header');
      stagingHeader.innerHTML = `
        <span class="editkit-img-count-text">SELECTED — ${this.stagedImages.length} IMAGE${this.stagedImages.length > 1 ? 'S' : ''}</span>
      `;

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.classList.add('editkit-img-clear-all-btn');
      clearBtn.textContent = 'Clear all';
      clearBtn.addEventListener('click', () => {
        if (!this.isUploading) {
          this.stagedImages = [];
          this._renderView();
        }
      });
      stagingHeader.appendChild(clearBtn);
      stagingWrap.appendChild(stagingHeader);

      const list = document.createElement('div');
      list.classList.add('editkit-img-staged-list');

      for (const item of this.stagedImages) {
        const card = document.createElement('div');
        card.classList.add('editkit-img-staged-card');

        // Thumbnail
        const thumb = document.createElement('img');
        thumb.classList.add('editkit-img-staged-thumb');
        thumb.src = item.dataUrl;

        // Meta (File Name & Alt Text input)
        const meta = document.createElement('div');
        meta.classList.add('editkit-img-staged-meta');

        const name = document.createElement('div');
        name.classList.add('editkit-img-staged-name');
        name.textContent = item.name;

        const altInput = document.createElement('input');
        altInput.type = 'text';
        altInput.classList.add('editkit-img-staged-alt');
        altInput.placeholder = 'Alt text (describes this image)';
        altInput.value = item.alt;
        altInput.addEventListener('input', () => {
          item.alt = altInput.value;
        });

        meta.appendChild(name);
        meta.appendChild(altInput);

        // Delete button
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.classList.add('editkit-img-staged-del');
        delBtn.setAttribute('title', 'Remove image');
        setTrustedIcon(delBtn, icons.trash);
        delBtn.addEventListener('click', () => {
          if (!this.isUploading) {
            this.stagedImages = this.stagedImages.filter(x => x.id !== item.id);
            this._renderView();
          }
        });

        card.appendChild(thumb);
        card.appendChild(meta);
        card.appendChild(delBtn);
        list.appendChild(card);
      }

      stagingWrap.appendChild(list);
      this.bodyEl.appendChild(stagingWrap);
    }

    // Footer bar (Cancel + Insert)
    const footer = document.createElement('div');
    footer.classList.add('editkit-img-modal-footer');

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.classList.add('editkit-img-footer-cancel');
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => {
      if (this.isUploading && this.uploadController) {
        this.uploadController.abort();
      }
      this.hide();
    });

    const insertBtn = document.createElement('button');
    insertBtn.type = 'button';
    insertBtn.classList.add('editkit-img-footer-insert');
    insertBtn.disabled = this.stagedImages.length === 0 || this.isUploading;
    insertBtn.innerHTML = `
      <span class="editkit-img-upload-bar"></span>
      <span class="editkit-img-upload-inner">
        <span class="editkit-img-upload-text">${this.stagedImages.length > 1 ? `Insert (${this.stagedImages.length})` : 'Insert'}</span>
      </span>
    `;
    insertBtn.addEventListener('click', () => {
      if (this.stagedImages.length > 0 && !this.isUploading) {
        this._startUploadAnimation(insertBtn);
      }
    });

    footer.append(cancelBtn, insertBtn);
    this.bodyEl.appendChild(footer);
  }

  private async _startRealUpload(btn: HTMLElement, bar: HTMLElement | null, text: HTMLElement | null): Promise<void> {
    this.isUploading = true;
    btn.classList.add('editkit-img-upload-btn--loading');
    const manager = new UploadManager(this.editor);
    const controller = new AbortController();
    this.uploadController = controller;

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'editkit-img-upload-cancel';
    cancel.textContent = 'Cancel';
    btn.parentNode?.appendChild(cancel);
    const onCancel = () => controller.abort();
    cancel.addEventListener('click', onCancel);

    try {
      for (const item of this.stagedImages) {
        if (controller.signal.aborted) break;
        const result = await manager.upload(item.file, percent => {
          if (bar) bar.style.width = `${percent}%`;
          if (text) text.textContent = `Uploading ${Math.round(percent)}%`;
        }, controller.signal);
        this._handleInsertImage(result.url, item.alt || result.name || item.name);
      }
      this.isUploading = false;
      this.stagedImages = [];
      this.hide();
    } catch (error) {
      if (!controller.signal.aborted) {
        const message = document.createElement('div');
        message.className = 'editkit-img-upload-error';
        message.setAttribute('role', 'alert');
        message.textContent = error instanceof Error ? error.message : 'Upload failed';
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'editkit-img-upload-retry';
        retry.textContent = 'Retry';
        retry.addEventListener('click', () => {
          message.remove();
          void this._startRealUpload(btn, bar, text);
        });
        message.appendChild(retry);
        btn.parentNode?.appendChild(message);
      }
      this.isUploading = false;
    } finally {
      cancel.removeEventListener('click', onCancel);
      cancel.remove();
      this.uploadController = null;
    }
  }

  private _startUploadAnimation(btn: HTMLElement): void {
    if (this.isUploading || this.stagedImages.length === 0) return;
    if (typeof this.editor.config.upload === 'function') {
      const bar = btn.querySelector('.editkit-img-upload-bar') as HTMLElement | null;
      const text = btn.querySelector('.editkit-img-upload-text') as HTMLElement | null;
      void this._startRealUpload(btn, bar, text);
      return;
    }
    this.isUploading = true;
    btn.classList.add('editkit-img-upload-btn--loading');

    const bar = btn.querySelector('.editkit-img-upload-bar') as HTMLElement;
    const text = btn.querySelector('.editkit-img-upload-text') as HTMLElement;

    let progress = 0;
    this.uploadInterval = setInterval(() => {
      progress += Math.floor(Math.random() * 8) + 4;
      if (progress > 100) progress = 100;

      if (bar) bar.style.width = `${progress}%`;
      if (text) text.textContent = `Uploading ${progress}%`;

      if (progress >= 100) {
        if (this.uploadInterval) clearInterval(this.uploadInterval);
        this.uploadInterval = null;
        this.uploadCompletionTimeout = setTimeout(() => {
          this.uploadCompletionTimeout = null;
          if (this._isDestroyed) return;
          for (const item of this.stagedImages) {
            this._handleInsertImage(item.dataUrl, item.alt || item.name);
          }
          this.isUploading = false;
          this.stagedImages = [];
          this.hide();
        }, 250);
      }
    }, 40);
  }

  private _stageFiles(files: File[]): void {
    const manager = new UploadManager(this.editor);
    const rejected: string[] = [];
    const valid = files.filter(file => {
      if (!file.type.startsWith('image/')) return false;
      const error = manager.validate(file);
      if (error) {
        rejected.push(error);
        return false;
      }
      return true;
    });
    if (rejected.length) {
      const message = document.createElement('div');
      message.className = 'editkit-img-upload-error';
      message.setAttribute('role', 'alert');
      message.textContent = rejected.join(' ');
      this.bodyEl.appendChild(message);
    }
    if (valid.length === 0) return;

    let loaded = 0;
    valid.forEach(file => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const dataUrl = e.target?.result as string;
        if (dataUrl) {
          this.stagedImages.push({
            id: Math.random().toString(36).substring(2, 9),
            file,
            dataUrl,
            name: file.name,
            alt: '',
          });
        }
        loaded++;
        if (loaded === valid.length) {
          this._renderView();
        }
      };
      reader.readAsDataURL(file);
    });
  }

  // ── 2. URL View ──
  private _renderUrlView(): void {
    const form = document.createElement('div');
    form.classList.add('editkit-img-url-form');

    // Preview box
    const previewBox = document.createElement('div');
    previewBox.classList.add('editkit-img-url-preview');

    const previewEmpty = document.createElement('div');
    previewEmpty.classList.add('editkit-img-url-preview-empty');

    const previewIcon = document.createElement('div');
    previewIcon.classList.add('editkit-img-url-preview-icon');
    setTrustedIcon(previewIcon, icons.link);

    const previewHint = document.createElement('p');
    previewHint.classList.add('editkit-img-url-preview-hint');
    previewHint.textContent = 'Paste an image URL to preview it here';

    previewEmpty.append(previewIcon, previewHint);
    previewBox.appendChild(previewEmpty);
    form.appendChild(previewBox);

    // 1. Image URL field
    const urlGroup = document.createElement('div');
    urlGroup.classList.add('editkit-img-form-group');

    const urlLabel = document.createElement('label');
    urlLabel.classList.add('editkit-img-form-label', 'editkit-img-form-label--caps');
    urlLabel.textContent = 'IMAGE URL';

    const urlInput = document.createElement('input');
    urlInput.type = 'url';
    urlInput.classList.add('editkit-img-input', 'editkit-img-input--url');
    urlInput.placeholder = 'https://example.com/image.jpg';

    urlGroup.appendChild(urlLabel);
    urlGroup.appendChild(urlInput);

    // 2. Alt Text field
    const altGroup = document.createElement('div');
    altGroup.classList.add('editkit-img-form-group');

    const altLabel = document.createElement('label');
    altLabel.classList.add('editkit-img-form-label', 'editkit-img-form-label--caps');
    altLabel.textContent = 'ALT TEXT';

    const altInput = document.createElement('input');
    altInput.type = 'text';
    altInput.classList.add('editkit-img-input', 'editkit-img-input--alt');
    altInput.placeholder = 'Descriptive alternative text';

    altGroup.appendChild(altLabel);
    altGroup.appendChild(altInput);

    form.appendChild(urlGroup);
    form.appendChild(altGroup);
    this.bodyEl.appendChild(form);

    // Footer bar (status + Cancel + Insert)
    const footer = document.createElement('div');
    footer.classList.add('editkit-img-modal-footer', 'editkit-img-modal-footer--split');

    const statusLeft = document.createElement('span');
    statusLeft.className = 'editkit-img-url-status';
    statusLeft.textContent = 'No image URL yet';

    const footerActions = document.createElement('div');
    footerActions.className = 'editkit-img-footer-actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.classList.add('editkit-img-footer-cancel');
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => {
      this.currentView = 'dropzone';
      this._renderView();
    });

    const submitBtn = document.createElement('button');
    submitBtn.type = 'button';
    submitBtn.classList.add('editkit-img-footer-insert');
    submitBtn.textContent = 'Insert';
    submitBtn.disabled = true;

    const isSafeUrl = (raw: string): boolean => {
      const compact = raw.replace(/[\u0000-\u0020\u007f-\u009f]/g, '');
      const scheme = compact.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase();
      return !scheme || ['http', 'https', 'blob'].includes(scheme);
    };

    urlInput.addEventListener('input', () => {
      const val = urlInput.value.trim();
      const valid = Boolean(val && isSafeUrl(val));
      submitBtn.disabled = !valid;
      statusLeft.textContent = valid ? 'Ready to insert' : 'No image URL yet';
      previewBox.innerHTML = '';
      if (valid) {
        const img = document.createElement('img');
        img.src = val;
        img.alt = altInput.value.trim() || 'Image preview';
        img.className = 'editkit-img-url-preview-img';
        img.onerror = () => {
          previewBox.innerHTML = '';
          previewBox.appendChild(previewEmpty);
        };
        previewBox.appendChild(img);
      } else {
        previewBox.appendChild(previewEmpty);
      }
    });

    const handleInsert = () => {
      const src = urlInput.value.trim();
      const alt = altInput.value.trim() || 'Inserted image';
      if (src && isSafeUrl(src)) {
        urlInput.setCustomValidity('');
        this._handleInsertImage(src, alt);
        this.hide();
      } else {
        if (src) {
          urlInput.setCustomValidity('Use a safe http(s), blob, or relative image URL.');
          urlInput.reportValidity();
        }
        urlInput.focus();
      }
    };

    submitBtn.addEventListener('click', handleInsert);

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleInsert();
      }
    };
    urlInput.addEventListener('keydown', handleKey);
    altInput.addEventListener('keydown', handleKey);

    footerActions.append(cancelBtn, submitBtn);
    footer.append(statusLeft, footerActions);
    this.bodyEl.appendChild(footer);

    if (this.focusTimeout) clearTimeout(this.focusTimeout);
    this.focusTimeout = setTimeout(() => {
      this.focusTimeout = null;
      if (this._isDestroyed) return;
      urlInput.focus();
    }, 50);
  }

  override destroy(): void {
    if (this._isDestroyed) return;
    this.uploadController?.abort();
    if (this.pasteHandler) {
      document.removeEventListener('paste', this.pasteHandler);
      this.pasteHandler = null;
    }
    if (this.uploadInterval) clearInterval(this.uploadInterval);
    if (this.uploadCompletionTimeout) clearTimeout(this.uploadCompletionTimeout);
    if (this.focusTimeout) clearTimeout(this.focusTimeout);
    this.uploadInterval = null;
    this.uploadCompletionTimeout = null;
    this.focusTimeout = null;
    this.isUploading = false;
    this.stagedImages = [];
    this.onInsertCallback = null;
    super.destroy();
  }
}
