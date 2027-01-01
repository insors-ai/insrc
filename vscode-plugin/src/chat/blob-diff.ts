/**
 * Story E20261211a21e8a34:S001 t10 — opening a file's two versions from git in the editor's diff view
 * (vscode-free: the editor and git are injected). Used for a diff whose patch is too large to show in
 * the chat; the versions are read by their git ids, so nothing is expanded in the chat.
 */

/** The URI scheme the host serves a git version under. */
export const BLOB_SCHEME = 'insrc-blob';

/** The address of one version: `insrc-blob:/<id>/<path>`, or the empty side of a new or deleted file. */
export const blobUri = (id: string | undefined, path: string): string => (id === undefined ? `${BLOB_SCHEME}:/empty` : `${BLOB_SCHEME}:/${id}/${encodeURIComponent(path)}`);

/** The git id in the path of a blob address, or undefined for the empty side. */
export const blobIdOf = (uriPath: string): string | undefined => {
  if (uriPath === '/empty') return undefined;
  const id = uriPath.slice(1).split('/')[0] ?? '';
  return /^[0-9a-f]{40,64}$/.test(id) ? id : undefined;
};

export interface BlobDiffDeps {
  /** Whether git still has the version. */
  readonly hasBlob: (id: string) => Promise<boolean>;
  /** Show two addresses side by side under a title. */
  readonly showDiff: (left: string, right: string, title: string) => Promise<void>;
}

export interface BlobDiffTarget { readonly path: string; readonly oldBlob?: string | undefined; readonly newBlob?: string | undefined }

/** Open the diff; false, and nothing opened, when git no longer has one of the versions. */
export async function openBlobDiff(target: BlobDiffTarget, deps: BlobDiffDeps): Promise<boolean> {
  for (const id of [target.oldBlob, target.newBlob]) if (id !== undefined && !(await deps.hasBlob(id))) return false;
  await deps.showDiff(blobUri(target.oldBlob, target.path), blobUri(target.newBlob, target.path), `insrc: ${target.path} (before \u2194 after)`);
  return true;
}

/** What the editor is told when git no longer has a version after the diff was opened. */
export const BLOB_GONE = 'git no longer has this version of the file, so it cannot be shown.';

/** The text of the version at a blob address ('' for the empty side of a new or deleted file); throws when git no longer has it. */
export async function blobText(uriPath: string, read: (id: string) => Promise<string | undefined>): Promise<string> {
  const id = blobIdOf(uriPath);
  if (uriPath === '/empty') return '';
  if (id === undefined) throw new Error(BLOB_GONE);
  const text = await read(id);
  if (text === undefined) throw new Error(BLOB_GONE);
  return text;
}
