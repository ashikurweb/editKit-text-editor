// ============================================================
// @editkit/core — Public API
// ============================================================

export { EditKitEditor, createEditor } from './Editor';
export { EventEmitter } from './events';
export { DEFAULT_TRANSLATIONS, registerLocale, resolveTranslations } from './i18n';
export type { LocaleCode, TranslationDictionary } from './i18n';
export type { CollaborationPresence, CollaborationProvider, CollaborationConfig } from './collaboration';
export { CommentThreadStore, createCommentThread, findMentions, remapCommentAnchor, remapCommentThreads } from './comments';
export type { CommentAnchor, CommentTextEdit, InlineComment, CommentThread, MentionSuggestion } from './comments';
export { TrackChangeSet } from './trackChanges';
export type { TrackChangeKind, TrackChangeStatus, TrackChangeRange, TrackChange } from './trackChanges';
export { VersionHistory } from './versionHistory';
export type { DocumentVersion } from './versionHistory';
export { AutosaveController, PersistenceConflictError } from './persistence';
export type { PersistenceAdapter, AutosaveOptions, PersistenceConflictContext } from './persistence';
export { OfflineSyncQueue } from './offlineSync';
export type { PendingSyncUpdate, OfflineSyncQueueOptions, OfflineSyncStorage } from './offlineSync';
export {
  sanitizeHTML,
  createSanitizer,
  sanitizeStyle,
  DEFAULT_EMBED_HOSTS,
  DEFAULT_STYLE_PROPERTIES,
} from './sanitize';
export type { SanitizeConfig, SanitizeOption, Sanitizer } from './sanitize';
export { Extension, ExtensionManager } from './Extension';
export {
  buildGrid,
  gridCellAt,
  gridPositionOf,
  rectangularCells,
} from './internal/TableGrid';
export type { GridPosition, TableGrid } from './internal/TableGrid';
export type {
  ExtensionOptions,
  ExtensionCommandMap,
  KeyboardShortcutMap,
  CustomToolbarItem,
  SlashCommand,
} from './Extension';
export type {
  EditKitConfig,
  EditKitEvents,
  TransactionEventPayload,
  HistoryChangeEventPayload,
  ContentErrorEventPayload,
  EditorStats,
  UploadAdapter,
  UploadContext,
  UploadResult,
  LinkPreviewAdapter,
  LinkPreviewResult,
  EditorJSON,
  NodeJSON,
  MarkJSON,
  SavedSelection,
  HistoryEntry,
  TextAlign,
  HeadingLevel,
  TableOptions,
  TableCellInfo,
  TableBorderSize,
  TableBorderOptions,
  TableHorizontalAlign,
  TableVerticalAlign,
  BulletListStyle,
  NumberedListStyle,
  PanelType,
  PasteMode,
  DividerOptions,
} from './types';
