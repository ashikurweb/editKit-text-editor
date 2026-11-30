import type { EditKitEditor, UploadResult } from '@editkit/core';

export class UploadManager {
  constructor(private readonly editor: EditKitEditor) {}

  validate(file: File): string | null {
    const adapter = this.editor.config.upload;
    if (typeof adapter !== 'function') return null;
    if (adapter.maxSize && file.size > adapter.maxSize) {
      return `${file.name} exceeds the maximum size of ${adapter.maxSize} bytes`;
    }
    const accept = adapter.accept;
    if (accept?.length) {
      const matches = accept.some(rule => {
        const value = rule.toLowerCase();
        if (value.startsWith('.')) return file.name.toLowerCase().endsWith(value);
        if (value.endsWith('/*')) return file.type.toLowerCase().startsWith(value.slice(0, -1));
        return file.type.toLowerCase() === value;
      });
      if (!matches) return `${file.name} is not an accepted file type`;
    }
    return null;
  }

  async upload(file: File, onProgress: (percent: number) => void, signal: AbortSignal): Promise<UploadResult> {
    const adapter = this.editor.config.upload;
    if (typeof adapter !== 'function') throw new Error('No upload adapter configured');
    return Promise.resolve(adapter(file, { signal, onProgress }));
  }

  createAttachment(result: UploadResult, file?: File): HTMLElement {
    const card = document.createElement('div');
    card.className = 'editkit-file-card';
    card.setAttribute('data-editkit-block', 'file');
    card.setAttribute('data-url', result.url);
    card.setAttribute('data-name', result.name || file?.name || 'attachment');
    card.setAttribute('data-size', String(result.size ?? file?.size ?? 0));
    card.setAttribute('data-type', result.mimeType || file?.type || 'application/octet-stream');
    card.setAttribute('contenteditable', 'false');

    const icon = document.createElement('span');
    icon.className = 'editkit-file-card-icon';
    icon.textContent = '📎';

    const info = document.createElement('div');
    info.className = 'editkit-file-card-info';

    const name = document.createElement('span');
    name.className = 'editkit-file-card-name';
    name.textContent = result.name || file?.name || 'attachment';

    const size = document.createElement('span');
    size.className = 'editkit-file-card-size';
    size.textContent = this._formatSize(result.size ?? file?.size ?? 0);

    const download = document.createElement('a');
    download.className = 'editkit-file-card-download';
    download.href = result.url;
    download.setAttribute('download', result.name || file?.name || 'attachment');
    download.title = 'Download';
    download.textContent = '↓';

    info.appendChild(name);
    info.appendChild(size);
    card.appendChild(icon);
    card.appendChild(info);
    card.appendChild(download);
    return card;
  }

  private _formatSize(bytes: number): string {
    if (bytes > 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
}
