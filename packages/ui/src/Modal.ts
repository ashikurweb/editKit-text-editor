// ============================================================
// EditKit — Global Base Modal Component
// Provides common overlay, container, header, close & lifecycle
// ============================================================

import type { EditKitEditor } from '@editkit/core';
import { icons } from './icons';
import { setTrustedIcon } from './dom';

let modalTitleId = 0;

export interface ModalOptions {
  title?: string;
  className?: string;
  maxWidth?: string;
  closeOnOverlayClick?: boolean;
  closeOnEscape?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
}

export class Modal {
  readonly overlayEl: HTMLElement;
  readonly modalEl: HTMLElement;
  readonly headerEl: HTMLElement;
  readonly titleEl: HTMLElement;
  readonly closeBtn: HTMLButtonElement;
  readonly bodyEl: HTMLElement;

  protected editor: EditKitEditor;
  protected options: ModalOptions;
  private _isMounted: boolean = false;
  protected _isDestroyed: boolean = false;
  private _keydownHandler: (e: KeyboardEvent) => void;
  private _previousFocusedElement: HTMLElement | null = null;

  protected _t(key: string, fallback: string): string {
    return this.editor.t?.(key, fallback) ?? fallback;
  }

  constructor(editor: EditKitEditor, options: ModalOptions = {}) {
    this.editor = editor;
    this.options = {
      closeOnOverlayClick: true,
      closeOnEscape: true,
      ...options,
    };

    // 1. Overlay
    this.overlayEl = document.createElement('div');
    this.overlayEl.classList.add('editkit-modal-overlay');
    this.overlayEl.setAttribute('role', 'dialog');
    this.overlayEl.setAttribute('aria-modal', 'true');

    // 2. Modal Container
    this.modalEl = document.createElement('div');
    this.modalEl.classList.add('editkit-modal');
    if (this.options.className) {
      this.modalEl.classList.add(...this.options.className.split(' ').filter(Boolean));
    }
    if (this.options.maxWidth) {
      this.modalEl.style.maxWidth = this.options.maxWidth;
    }

    // 3. Header & Close Button
    this.headerEl = document.createElement('div');
    this.headerEl.classList.add('editkit-modal-header');

    this.titleEl = document.createElement('h3');
    this.titleEl.classList.add('editkit-modal-title');
    this.titleEl.textContent = this.options.title || '';
    if (this.options.title) {
      this.titleEl.id = `editkit-modal-title-${++modalTitleId}`;
      this.overlayEl.setAttribute('aria-labelledby', this.titleEl.id);
    }

    this.closeBtn = document.createElement('button');
    this.closeBtn.type = 'button';
    this.closeBtn.classList.add('editkit-modal-close');
    this.closeBtn.setAttribute('title', `${this._t('modal.close', 'Close')} (Esc)`);
    this.closeBtn.setAttribute('aria-label', this._t('modal.close', 'Close'));
    setTrustedIcon(this.closeBtn, icons.close);
    this.closeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      this.hide();
    });

    if (this.options.title) {
      this.headerEl.appendChild(this.titleEl);
    }
    this.headerEl.appendChild(this.closeBtn);

    // 4. Body
    this.bodyEl = document.createElement('div');
    this.bodyEl.classList.add('editkit-modal-body');

    this.modalEl.appendChild(this.headerEl);
    this.modalEl.appendChild(this.bodyEl);
    this.overlayEl.appendChild(this.modalEl);

    // 5. Overlay Click Listener
    this.overlayEl.addEventListener('mousedown', (e: MouseEvent) => {
      if (e.target === this.overlayEl && this.options.closeOnOverlayClick) {
        this.hide();
      }
    });

    // 6. Escape Key Listener
    this._keydownHandler = (e: KeyboardEvent) => {
      if (!this.isOpen()) return;
      if (e.key === 'Escape' && this.options.closeOnEscape) {
        this.hide();
        return;
      }
      if (e.key !== 'Tab') return;

      const focusable = this._getFocusableElements();
      if (focusable.length === 0) {
        e.preventDefault();
        this.modalEl.focus({ preventScroll: true });
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', this._keydownHandler);
  }

  isOpen(): boolean {
    return this.overlayEl.classList.contains('editkit-modal-overlay--open');
  }

  show(): void {
    if (this._isDestroyed) return;
    if (!this.isOpen() && document.activeElement instanceof HTMLElement && !this.overlayEl.contains(document.activeElement)) {
      this._previousFocusedElement = document.activeElement;
    }
    const theme = this.editor.root.getAttribute('data-editkit-theme')
      || this.editor.getTheme()
      || 'dark';
    this.overlayEl.setAttribute('data-editkit-theme', theme);
    this.overlayEl.setAttribute('data-editkit', '');
    if (!this._isMounted || !this.overlayEl.parentElement) {
      document.body.appendChild(this.overlayEl);
      this._isMounted = true;
    }
    this.overlayEl.classList.add('editkit-modal-overlay--open');
    const focusable = this._getFocusableElements();
    if (focusable.length) focusable[0].focus({ preventScroll: true });
    else {
      this.modalEl.tabIndex = -1;
      this.modalEl.focus({ preventScroll: true });
    }
    this.options.onOpen?.();
  }

  hide(): void {
    if (this.isOpen()) {
      this.overlayEl.classList.remove('editkit-modal-overlay--open');
      this.options.onClose?.();
      if (this._previousFocusedElement?.isConnected) {
        this._previousFocusedElement.focus({ preventScroll: true });
      }
      this._previousFocusedElement = null;
    }
  }

  private _getFocusableElements(): HTMLElement[] {
    const selector = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [contenteditable="true"], [tabindex]:not([tabindex="-1"])';
    return Array.from(this.modalEl.querySelectorAll<HTMLElement>(selector))
      .filter(element => !element.hidden && element.getAttribute('aria-hidden') !== 'true');
  }

  setTitle(title: string): void {
    this.titleEl.textContent = title;
    if (title && !this.titleEl.parentElement) {
      this.headerEl.insertBefore(this.titleEl, this.closeBtn);
    }
  }

  destroy(): void {
    if (this._isDestroyed) return;
    this._isDestroyed = true;
    document.removeEventListener('keydown', this._keydownHandler);
    this.overlayEl.remove();
    this._isMounted = false;
  }
}
