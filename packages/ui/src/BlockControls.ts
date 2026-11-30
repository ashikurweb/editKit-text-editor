import type { EditKitEditor } from '@editkit/core';

const BLOCK_SELECTOR = [
  '.editkit-chart-block', '.editkit-image-figure', '.editkit-file-card', '.editkit-panel',
  '.editkit-columns-container', '.editkit-faq-block', '.editkit-button-block',
  '.editkit-section-heading', '.editkit-pull-quote', '.editkit-hero-banner',
  '.editkit-hero-pattern', '.editkit-feature-row', '.editkit-cta-band',
  '.editkit-cta-band-card', '.editkit-signature-card', '.editkit-math-block',
  '.editkit-decorative-divider', '.editkit-toc', '.editkit-collapsible',
  '.editkit-embed', '.editkit-html-block', '.editkit-link-preview-card',
  '.editkit-signature-wrap',
].join(',');

const controls = new WeakSet<HTMLElement>();

function button(label: string, title: string, action: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'editkit-bc-btn';
  btn.textContent = label;
  btn.title = title;
  btn.setAttribute('aria-label', title);
  btn.addEventListener('mousedown', event => {
    event.preventDefault();
    event.stopPropagation();
    action();
  });
  return btn;
}

export function hydrateBlockControls(editor: EditKitEditor): void {
  if (!editor.isEditable) return;
  let dragged: HTMLElement | null = null;

  for (const element of Array.from(editor.contentEl.querySelectorAll(BLOCK_SELECTOR))) {
    const block = element as HTMLElement;
    if (controls.has(block)) continue;
    controls.add(block);

    const toolbar = document.createElement('div');
    toolbar.className = 'editkit-block-controls';
    toolbar.setAttribute('data-editkit-transient', '');
    toolbar.setAttribute('contenteditable', 'false');

    toolbar.appendChild(button('⠿', 'Drag block', () => {}));
    const handle = toolbar.firstElementChild as HTMLElement;
    handle.draggable = true;
    handle.addEventListener('dragstart', () => { dragged = block; });
    handle.addEventListener('dragend', () => { dragged = null; });

    toolbar.appendChild(button('◎', 'Select block', () => {
      block.classList.toggle('editkit-block-selected');
    }));
    toolbar.appendChild(button('⧉', 'Duplicate block', () => {
      editor.transact(() => {
        const clone = block.cloneNode(true) as HTMLElement;
        controls.delete(clone);
        block.parentNode?.insertBefore(clone, block.nextSibling);
      });
    }));
    toolbar.appendChild(button('↑', 'Move block up', () => {
      editor.transact(() => {
        const previous = block.previousElementSibling;
        if (previous) block.parentNode?.insertBefore(block, previous);
      });
    }));
    toolbar.appendChild(button('↓', 'Move block down', () => {
      editor.transact(() => {
        const next = block.nextElementSibling;
        if (next) block.parentNode?.insertBefore(next, block);
      });
    }));
    toolbar.appendChild(button('✕', 'Delete block', () => {
      editor.transact(() => block.remove());
    }));

    block.appendChild(toolbar);
  }

  const onDragOver = (event: DragEvent) => {
    if (!dragged) return;
    const target = (event.target as HTMLElement | null)?.closest(BLOCK_SELECTOR) as HTMLElement | null;
    if (target && target !== dragged) event.preventDefault();
  };
  const onDrop = (event: DragEvent) => {
    if (!dragged) return;
    const target = (event.target as HTMLElement | null)?.closest(BLOCK_SELECTOR) as HTMLElement | null;
    if (!target || target === dragged) return;
    event.preventDefault();
    editor.transact(() => {
      target.parentNode?.insertBefore(dragged!, target);
    });
    dragged = null;
  };
  editor.contentEl.addEventListener('dragover', onDragOver);
  editor.contentEl.addEventListener('drop', onDrop);
  editor.on('destroy', () => {
    editor.contentEl.removeEventListener('dragover', onDragOver);
    editor.contentEl.removeEventListener('drop', onDrop);
  });
}
