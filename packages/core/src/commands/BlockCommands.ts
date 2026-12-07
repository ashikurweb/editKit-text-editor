// ============================================================
// EditKit — Block-level commands
// Paragraphs, headings, quotes, lists, alignment and line height.
// ============================================================

import { captureSelection, focusElementContents, restoreSelection } from '../internal/dom';
import type { BulletListStyle, NumberedListStyle, TextAlign } from '../types';
import type { CommandContext } from './CommandContext';

const INLINE_FORMAT_SELECTOR = 'strong, b, em, i, u, s, strike, del, code, kbd, sub, sup, span';

export class BlockCommands {
  constructor(private readonly host: CommandContext) {}

  setBlockType(tagName: string): void {
    this.host.ensureFocus();
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const savedSelection = captureSelection(this.host.contentEl);

    const blocks = this.host.getSelectedBlocks();
    if (blocks.length === 0) return;

    for (const block of blocks) {
      const li = block.closest('li');
      if (li && tagName !== 'P') continue;

      const newBlock = document.createElement(block.tagName === tagName ? 'P' : tagName);
      this.host.setHTML(newBlock, block.innerHTML);
      if (block.style.textAlign) newBlock.style.textAlign = block.style.textAlign;
      block.parentNode!.replaceChild(newBlock, block);
    }

    restoreSelection(this.host.contentEl, savedSelection);
    this.host.restoreFocus();
    this.host.commit();
  }

  toggleWrapBlock(wrapperTag: string): void {
    this.host.ensureFocus();
    const block = this.host.getActiveBlock();
    if (!block) return;

    const existingWrapper = block.closest(wrapperTag.toLowerCase());
    if (existingWrapper && this.host.contentEl.contains(existingWrapper)) {
      const parent = existingWrapper.parentNode!;
      while (existingWrapper.firstChild) {
        parent.insertBefore(existingWrapper.firstChild, existingWrapper);
      }
      parent.removeChild(existingWrapper);
    } else {
      const wrapper = document.createElement(wrapperTag);
      block.parentNode!.insertBefore(wrapper, block);
      wrapper.appendChild(block);
    }

    this.host.restoreFocus();
    this.host.commit();
  }

  insertHorizontalRule(): void {
    this.host.ensureFocus();
    const block = this.host.getActiveBlock();
    if (!block) return;

    const hr = document.createElement('hr');
    const p = document.createElement('p');
    this.host.setHTML(p, '<br>');

    block.parentNode!.insertBefore(hr, block.nextSibling);
    block.parentNode!.insertBefore(p, hr.nextSibling);

    focusElementContents(p, 'start');

    this.host.commit();
  }

  toggleList(
    listTag: 'UL' | 'OL',
    bulletStyle?: BulletListStyle,
    numStyle?: NumberedListStyle,
  ): void {
    this.host.ensureFocus();
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const savedSelection = captureSelection(this.host.contentEl);
    const anchorNode = selection.anchorNode;

    const existingList = this._findAncestor(anchorNode, listTag) as HTMLElement | null;
    if (existingList) {
      if (bulletStyle && listTag === 'UL') {
        existingList.style.listStyleType = bulletStyle === 'default' ? 'disc' : bulletStyle;
        this.host.commit();
        return;
      }
      if (numStyle && listTag === 'OL') {
        existingList.style.listStyleType = numStyle;
        this.host.commit();
        return;
      }

      const items = Array.from(existingList.querySelectorAll(':scope > li'));
      const parent = existingList.parentNode!;
      for (const item of items) {
        const p = document.createElement('p');
        this.host.setHTML(p, item.innerHTML);
        parent.insertBefore(p, existingList);
      }
      parent.removeChild(existingList);
    } else {
      const otherTag = listTag === 'UL' ? 'OL' : 'UL';
      const otherList = this._findAncestor(anchorNode, otherTag) as HTMLElement | null;
      if (otherList) {
        const newList = document.createElement(listTag);
        this.host.setHTML(newList, otherList.innerHTML);
        if (bulletStyle && listTag === 'UL') newList.style.listStyleType = bulletStyle;
        if (numStyle && listTag === 'OL') newList.style.listStyleType = numStyle;
        otherList.parentNode!.replaceChild(newList, otherList);
      } else {
        const blocks = this.host.getSelectedBlocks();
        if (blocks.length === 0) return;

        const list = document.createElement(listTag);
        if (bulletStyle && listTag === 'UL') list.style.listStyleType = bulletStyle;
        if (numStyle && listTag === 'OL') list.style.listStyleType = numStyle;
        blocks[0].parentNode!.insertBefore(list, blocks[0]);

        for (const block of blocks) {
          const li = document.createElement('li');
          this.host.setHTML(li, block.innerHTML);
          list.appendChild(li);
          block.remove();
        }
      }
    }

    restoreSelection(this.host.contentEl, savedSelection);
    this.host.restoreFocus();
    this.host.commit();
  }

  toggleTaskList(): void {
    this.host.ensureFocus();
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const savedSelection = captureSelection(this.host.contentEl);

    const existingList = this._findAncestor(selection.anchorNode, 'UL');
    if (existingList?.classList.contains('editkit-task-list')) {
      const items = Array.from(existingList.querySelectorAll(':scope > li'));
      const parent = existingList.parentNode!;
      for (const item of items) {
        const p = document.createElement('p');
        const checkbox = item.querySelector('input[type="checkbox"]');
        checkbox?.remove();
        this.host.setHTML(p, item.innerHTML);
        parent.insertBefore(p, existingList);
      }
      parent.removeChild(existingList);
    } else {
      const blocks = this.host.getSelectedBlocks();
      if (blocks.length === 0) return;

      const list = document.createElement('ul');
      list.classList.add('editkit-task-list');
      blocks[0].parentNode!.insertBefore(list, blocks[0]);

      for (const block of blocks) {
        const li = document.createElement('li');
        li.classList.add('editkit-task-item');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.classList.add('editkit-task-checkbox');
        checkbox.addEventListener('change', () => {
          li.classList.toggle('editkit-task-done', checkbox.checked);
          this.host.commit();
        });
        li.appendChild(checkbox);
        const span = document.createElement('span');
        this.host.setHTML(span, block.innerHTML);
        li.appendChild(span);
        list.appendChild(li);
        block.remove();
      }
    }

    restoreSelection(this.host.contentEl, savedSelection);
    this.host.restoreFocus();
    this.host.commit();
  }

  indent(): void {
    this.host.ensureFocus();
    const selection = window.getSelection();
    if (!selection) return;

    const li = this._findAncestor(selection.anchorNode, 'LI') as HTMLElement | null;
    if (!li) return;

    const prevLi = li.previousElementSibling;
    if (!prevLi) return;

    const parentList = li.parentElement!;
    const listTag = parentList.tagName;
    let subList = prevLi.querySelector(`:scope > ${listTag.toLowerCase()}`);
    if (!subList) {
      subList = document.createElement(listTag);
      prevLi.appendChild(subList);
    }
    subList.appendChild(li);

    this.host.restoreFocus();
    this.host.commit();
  }

  outdent(): void {
    this.host.ensureFocus();
    const selection = window.getSelection();
    if (!selection) return;

    const li = this._findAncestor(selection.anchorNode, 'LI') as HTMLElement | null;
    if (!li) return;

    const parentList = li.parentElement;
    if (!parentList) return;

    const grandParentLi = parentList.parentElement;
    if (!grandParentLi || grandParentLi.tagName !== 'LI') return;

    const grandParentList = grandParentLi.parentElement!;
    grandParentList.insertBefore(li, grandParentLi.nextSibling);

    if (parentList.children.length === 0) {
      parentList.remove();
    }

    this.host.restoreFocus();
    this.host.commit();
  }

  setAlignment(align: TextAlign): void {
    this.host.ensureFocus();
    const blocks = this.host.getSelectedBlocks();
    for (const block of blocks) {
      block.style.textAlign = align === 'left' ? '' : align;
    }
    this.host.commit();
  }

  setLineHeight(height: string | number): void {
    this.host.ensureFocus();
    this.host.setCurrentLineHeight(String(height));
    const blocks = this.host.getSelectedBlocks();
    for (const block of blocks) {
      block.style.lineHeight = String(height);
    }
    this.host.commit();
  }

  setParagraphSpacing(position: 'before' | 'after', spacing: string | number = 8): void {
    this.host.ensureFocus();
    const property = position === 'before' ? 'marginTop' : 'marginBottom';
    const value = typeof spacing === 'number' ? `${spacing}px` : String(spacing);
    const blocks = this.host.getSelectedBlocks();
    for (const block of blocks) {
      block.style[property] = value;
    }
    this.host.commit();
  }

  clearFormatting(): void {
    this.host.ensureFocus();
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    const inlineElements = Array.from(
      this.host.contentEl.querySelectorAll(INLINE_FORMAT_SELECTOR),
    ).filter(el => range.intersectsNode(el));

    for (const el of inlineElements) {
      const tag = el.tagName;
      if (tag === 'SPAN') {
        (el as HTMLElement).removeAttribute('style');
      }
      const parent = el.parentNode;
      if (!parent) continue;
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
    }

    const blocks = this.host.getSelectedBlocks();
    for (const block of blocks) {
      let target = block;
      if (block.tagName !== 'P') {
        const p = document.createElement('p');
        this.host.setHTML(p, block.innerHTML);
        block.parentNode!.replaceChild(p, block);
        target = p;
      }
      target.style.textAlign = '';
      target.style.fontSize = '';
      target.style.fontFamily = '';
      target.style.lineHeight = '';
    }

    this.host.commit();
  }

  /** Set the dir attribute on every selected block. */
  setTextDirection(direction: 'ltr' | 'rtl' | 'auto'): void {
    this.host.ensureFocus();
    const blocks = this.host.getSelectedBlocks();
    for (const block of blocks) {
      if (direction === 'auto') {
        block.removeAttribute('dir');
      } else {
        block.setAttribute('dir', direction);
      }
    }
    this.host.commit();
  }

  private _findAncestor(node: Node | null, tagName: string): Element | null {
    let current: Node | null = node;
    while (current && current !== this.host.contentEl) {
      if (current.nodeType === Node.ELEMENT_NODE && (current as Element).tagName === tagName) {
        return current as Element;
      }
      current = current.parentNode;
    }
    return null;
  }
}
