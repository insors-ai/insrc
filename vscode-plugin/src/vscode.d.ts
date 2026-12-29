/**
 * Minimal compile-only declaration of the `vscode` module — only the surface the
 * foundation story (S001) touches. The real module is supplied by the VS Code
 * host at runtime; this shim keeps the package buildable + dependency-free for
 * v1's onboarding scope. Story S006 (Marketplace packaging) swaps this for the
 * full `@types/vscode`.
 */
declare module 'vscode' {
  export interface Disposable {
    dispose(): void;
  }

  /** A typed event (S006 edit-governance content-provider change signal). */
  export type Event<T> = (listener: (e: T) => unknown) => Disposable;

  /** Fires a typed {@link Event} (S006 baseline content-provider refresh). */
  export class EventEmitter<T> {
    readonly event: Event<T>;
    fire(data: T): void;
    dispose(): void;
  }

  /** A resource identifier (S006 native editor-diff: baseline virtual doc vs the file). */
  export interface Uri {
    readonly scheme: string;
    readonly path: string;
    readonly fsPath: string;
    toString(): string;
  }
  export namespace Uri {
    export function file(path: string): Uri;
    export function parse(value: string): Uri;
  }

  /** A zero-based line and character in a document. */
  export class Position {
    constructor(line: number, character: number);
    readonly line: number;
    readonly character: number;
  }

  /** A span of a document, used to select a line when a file is opened. */
  export class Range {
    constructor(start: Position, end: Position);
    readonly start: Position;
    readonly end: Position;
  }

  /** Supplies read-only content for a custom-scheme document (S006 baseline diff side). */
  export interface TextDocumentContentProvider {
    readonly onDidChange?: Event<Uri>;
    provideTextDocumentContent(uri: Uri): string | undefined | PromiseLike<string | undefined>;
  }

  export interface StatusBarItem extends Disposable {
    text: string;
    tooltip: string | undefined;
    command: string | undefined;
    show(): void;
    hide(): void;
  }

  export enum ProgressLocation {
    SourceControl = 1,
    Window = 10,
    Notification = 15,
  }

  export enum StatusBarAlignment {
    Left = 1,
    Right = 2,
  }

  export interface MessageOptions {
    modal?: boolean | undefined;
    detail?: string | undefined;
  }

  /** The editor column a webview panel opens in (S004 sc9). */
  export enum ViewColumn {
    Active = -1,
    Beside = -2,
    One = 1,
    Two = 2,
  }

  /** A quick-pick choice (S004 sc9 status-bar menu). A `label` plus caller fields. */
  export interface QuickPickItem {
    label: string;
    description?: string | undefined;
    detail?: string | undefined;
  }

  /** The webview body of a panel (S004 sc9): set `html`, and the host↔webview bridge. */
  export interface Webview {
    html: string;
    readonly cspSource: string;
    options: { enableScripts?: boolean; localResourceRoots?: readonly Uri[] };
    asWebviewUri(localResource: Uri): Uri;
    postMessage(message: unknown): PromiseLike<boolean>;
    onDidReceiveMessage(listener: (message: unknown) => unknown): Disposable;
  }

  /** A live webview panel (S004 sc9): create/reveal/dispose + its webview body. */
  export interface WebviewPanel extends Disposable {
    readonly viewColumn: ViewColumn | undefined;
    readonly webview: Webview;
    readonly active: boolean;
    readonly visible: boolean;
    /** The tab's title; assignable (a restored tab keeps the title it was saved with). */
    title: string;
    /** The tab icon (themed light/dark) — the insrc ctrl sets this to the insrc mark. */
    iconPath?: Uri | { readonly light: Uri; readonly dark: Uri } | undefined;
    reveal(viewColumn?: ViewColumn, preserveFocus?: boolean): void;
    onDidDispose(listener: () => unknown): Disposable;
    /** Fires when the panel's `active` / `visible` state changes (chat group lock). */
    onDidChangeViewState(listener: (e: { readonly webviewPanel: WebviewPanel }) => unknown): Disposable;
  }

  /** A tab in an editor group; `input` identifies what it shows (chat group lock). */
  export interface Tab {
    readonly input: unknown;
    readonly isDirty: boolean;
  }

  export interface TabGroup {
    readonly activeTab: Tab | undefined;
    /** The group's column, whether it is the active group, and its tabs (the review pane's placement). */
    readonly viewColumn: ViewColumn;
    readonly isActive: boolean;
    readonly tabs: readonly Tab[];
  }

  /** The window's editor tab model (chat group lock: is the chat the active tab?). */
  export interface TabGroups {
    readonly activeTabGroup: TabGroup;
    /** Every editor group of the window. */
    readonly all: readonly TabGroup[];
    onDidChangeTabs(listener: (e: unknown) => unknown): Disposable;
    onDidChangeTabGroups(listener: (e: unknown) => unknown): Disposable;
    close(tabs: Tab | readonly Tab[], preserveFocus?: boolean): Thenable<boolean>;
  }
  export class TabInputText { readonly uri: Uri; }
  export class TabInputCustom { readonly uri: Uri; readonly viewType: string; }
  export interface TextDocument {
    readonly uri: Uri;
    readonly version: number;
    readonly isDirty: boolean;
    readonly isClosed: boolean;
    getText(range?: Range): string;
    positionAt(offset: number): Position;
    save(): Thenable<boolean>;
  }
  export class WorkspaceEdit { replace(uri: Uri, range: Range, newText: string): void; }
  export interface TextDocumentChangeEvent { readonly document: TextDocument; }
  export interface TextDocumentWillSaveEvent {
    readonly document: TextDocument;
    waitUntil(thenable: Thenable<readonly unknown[]>): void;
  }
  export interface CancellationToken { readonly isCancellationRequested: boolean; }
  export interface CustomTextEditorProvider {
    resolveCustomTextEditor(document: TextDocument, panel: WebviewPanel, token: CancellationToken): Thenable<void> | void;
  }

  /**
   * S001 (bugfix): restores a serialized webview panel across a window reload / extension
   * update. The extension registers one per viewType; VS Code calls deserializeWebviewPanel
   * with the restored panel so the host can re-wire it (else the panel is a dead shell).
   */
  export interface WebviewPanelSerializer {
    deserializeWebviewPanel(panel: WebviewPanel, state: unknown): Thenable<void> | void;
  }

  export namespace window {
    export function registerCustomEditorProvider(viewType: string, provider: CustomTextEditorProvider, options?: { supportsMultipleEditorsPerDocument?: boolean; webviewOptions?: { retainContextWhenHidden?: boolean } }): Disposable;
    /** Current text editor, absent when only a webview is active. */
    export const activeTextEditor: { readonly document: { readonly uri: Uri } } | undefined;
    /** The editor tab model across all groups (chat group lock). */
    export const tabGroups: TabGroups;
    export function createStatusBarItem(alignment?: StatusBarAlignment, priority?: number): StatusBarItem;
    export function showInformationMessage(message: string, options: MessageOptions, ...items: string[]): PromiseLike<string | undefined>;
    export function withProgress<R>(options: { location: ProgressLocation; title?: string; cancellable?: boolean }, task: (progress: { report(value: { message?: string; increment?: number }): void }) => PromiseLike<R>): PromiseLike<R>;
    /** Surface a non-blocking error toast (sc8 Notifier — a rejected config write). */
    export function showErrorMessage(message: string, ...items: string[]): PromiseLike<string | undefined>;
    /** Show a document in an editor (the approval prompt's full call). */
    export function showTextDocument(document: unknown, options?: { readonly preview?: boolean | undefined; readonly preserveFocus?: boolean | undefined }): PromiseLike<unknown>;
    /** Surface a non-blocking warning toast (S006 edit-governance notes, e.g. non-git revert). */
    export function showWarningMessage(message: string, ...items: string[]): PromiseLike<string | undefined>;
    /** Create a webview panel in `showOptions` column (S004 sc9 WebviewPanelHost). */
    export function createWebviewPanel(
      viewType: string,
      title: string,
      showOptions: ViewColumn | { readonly viewColumn: ViewColumn; readonly preserveFocus?: boolean | undefined },
      options?: { enableScripts?: boolean | undefined; localResourceRoots?: readonly Uri[] | undefined },
    ): WebviewPanel;
    /** Ask for a line of text; resolves the entered text, or undefined when dismissed (Epic ce99b72065d03b1b s6). */
    export function showInputBox(options?: { prompt?: string | undefined; value?: string | undefined }): PromiseLike<string | undefined>;
    /** A multi-select quick-pick; resolves the chosen items or undefined on dismiss (Epic ce99b72065d03b1b s6: choosing approved effort levels). */
    export function showQuickPick<T extends QuickPickItem>(
      items: readonly T[] | PromiseLike<readonly T[]>,
      options: { placeHolder?: string | undefined; canPickMany: true },
    ): PromiseLike<readonly T[] | undefined>;
    /** Present a quick-pick menu; resolves the chosen item or undefined on dismiss (S004 sc9). */
    export function showQuickPick<T extends QuickPickItem>(
      items: readonly T[] | PromiseLike<readonly T[]>,
      options?: { placeHolder?: string | undefined },
    ): PromiseLike<T | undefined>;
    /** The native open-file dialog; resolves the chosen files, or undefined when dismissed (chat attachments). */
    export function showSaveDialog(options?: { defaultUri?: Uri | undefined; title?: string | undefined; saveLabel?: string | undefined; filters?: Record<string, string[]> | undefined }): PromiseLike<Uri | undefined>;
    export function showOpenDialog(options?: { canSelectMany?: boolean | undefined; openLabel?: string | undefined }): PromiseLike<readonly Uri[] | undefined>;
    /** S001 (bugfix): register a serializer so a restored webview panel of `viewType` is handed back to the extension. */
    export function registerWebviewPanelSerializer(viewType: string, serializer: WebviewPanelSerializer): Disposable;
  }

  export namespace commands {
    export function registerCommand(command: string, callback: (...args: unknown[]) => unknown): Disposable;
    /** Execute a built-in or contributed command (e.g. 'workbench.action.reloadWindow'). */
    export function executeCommand<T = unknown>(command: string, ...rest: unknown[]): Thenable<T | undefined>;
  }

  export namespace extensions {
    /** The installed+enabled extension with `extensionId`, or undefined (host-detection, S003). */
    export function getExtension(extensionId: string): { readonly id: string } | undefined;
  }

  export namespace env {
    export const clipboard: { writeText(value: string): PromiseLike<void> };
    /** The running editor's product name (e.g. 'Visual Studio Code', 'Cursor'). */
    export const appName: string;
    /** The running editor's uri scheme (e.g. 'vscode', 'cursor'). */
    export const uriScheme: string;
    /** Open a uri in the user's default application (an http(s) link opens in the browser). */
    export function openExternal(target: Uri): Thenable<boolean>;
  }

  export interface WorkspaceFolder {
    readonly uri: Uri;
  }

  /**
   * A read/update handle over a slice of the settings tree (S001-settings-UI /
   * sc8). `get`/`update`/`has` take a section id relative to the handle's own
   * section (or a full dotted id when the handle was created section-less).
   */
  export interface WorkspaceConfiguration {
    get<T>(section: string): T | undefined;
    has(section: string): boolean;
    update(section: string, value: unknown, configurationTarget?: ConfigurationTarget | boolean): PromiseLike<void>;
    /** The value a setting holds at each level; `globalValue` is the user's own settings.json. */
    inspect<T>(section: string): { globalValue?: T | undefined } | undefined;
  }

  /** Emitted when settings change; scopes a listener to the keys it cares about. */
  export interface ConfigurationChangeEvent {
    affectsConfiguration(section: string): boolean;
  }

  /**
   * Where an `update` writes. VS Code has NO "machine" target — a setting is made
   * machine-scoped by its `scope:"machine"` manifest declaration (which excludes
   * it from Settings Sync and workspace override); such a setting is written at
   * the Global (user) target. Mirror of the real `vscode.ConfigurationTarget`.
   */
  export enum ConfigurationTarget {
    Global = 1,
    Workspace = 2,
    WorkspaceFolder = 3,
  }

  export namespace workspace {
    export const fs: { writeFile(uri: Uri, content: Uint8Array): PromiseLike<void> };
    export const textDocuments: readonly TextDocument[];
    export function applyEdit(edit: WorkspaceEdit): Thenable<boolean>;
    export function onDidChangeTextDocument(listener: (event: TextDocumentChangeEvent) => unknown): Disposable;
    export function onWillSaveTextDocument(listener: (event: TextDocumentWillSaveEvent) => unknown): Disposable;
    export function onDidSaveTextDocument(listener: (document: TextDocument) => unknown): Disposable;
    export function onDidCloseTextDocument(listener: (document: TextDocument) => unknown): Disposable;
    export function openTextDocument(uri: Uri): Thenable<TextDocument>;
    /** The open workspace folders, or undefined when no folder is open (S004). */
    export const workspaceFolders: readonly WorkspaceFolder[] | undefined;
    /** The workspace folder containing a resource, including nested roots. */
    export function getWorkspaceFolder(uri: Uri): WorkspaceFolder | undefined;
    /** A configuration handle; with a `section` its ids are relative to that section (sc8). */
    export function getConfiguration(section?: string): WorkspaceConfiguration;
    /** Subscribe to settings-change events (sc8 live-sync listener). */
    export function onDidChangeConfiguration(listener: (e: ConfigurationChangeEvent) => unknown): Disposable;
    /** Register a read-only content provider for a custom URI scheme (S006 baseline diff side). */
    export function registerTextDocumentContentProvider(scheme: string, provider: TextDocumentContentProvider): Disposable;
    /** Open an unsaved document from content (the approval prompt's full call). */
    export function openTextDocument(options: { readonly content?: string | undefined; readonly language?: string | undefined }): PromiseLike<unknown>;
    /** Watch files matching a pattern for changes on disk (the review pane's open document). */
    export function createFileSystemWatcher(pattern: RelativePattern): FileSystemWatcher;
  }

  /** A path pattern relative to a workspace folder. */
  export class RelativePattern {
    constructor(base: WorkspaceFolder, pattern: string);
  }

  /** Reports files being created, changed and deleted; disposed to stop. */
  export interface FileSystemWatcher extends Disposable {
    readonly onDidCreate: Event<Uri>;
    readonly onDidChange: Event<Uri>;
    readonly onDidDelete: Event<Uri>;
  }

  /** A per-scope persisted key/value store (VS Code's `Memento`). */
  export interface Memento {
    get<T>(key: string): T | undefined;
    get<T>(key: string, defaultValue: T): T;
    update(key: string, value: unknown): PromiseLike<void>;
  }

  /** The manifest + identity of an installed extension (VS Code's `Extension<T>`). */
  export interface Extension {
    /** The parsed `package.json` of the extension (carries `version`). */
    readonly packageJSON: { readonly version?: string; readonly [key: string]: unknown };
  }

  export interface ExtensionContext {
    readonly extensionMode: number;
    readonly extensionUri: Uri;
    readonly globalStorageUri: Uri;
    readonly subscriptions: { dispose(): unknown }[];
    /** Absolute path of the directory the extension is installed in. */
    readonly extensionPath: string;
    /** Per-workspace persisted state (S004 one-time register-prompt flag). */
    readonly workspaceState: Memento;
    /** Machine-global persisted state (S003 daemon-auto-update last-seen version). */
    readonly globalState: Memento;
    /** This extension's own descriptor (carries `packageJSON.version`). */
    readonly extension: Extension;
  }
  export const version: string;
}
