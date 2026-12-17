import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { SyncContext } from '@/apps/sync-engine/config';
import { LocalSync } from '@/backend/features';
import { FileIdsWalk } from '@/backend/features/local-sync/file-ids';
import { VIRTUAL_DRIVE_TREE_TRAVERSAL_CONCURRENCY } from '@/backend/features/virtual-drive/tree-traversal/concurrency';
import { traverseDepthFirst } from '@/backend/features/virtual-drive/tree-traversal/traverse-depth-first';
import { AbsolutePath } from '@/context/local/localFile/infrastructure/AbsolutePath';
import { statReaddir } from '@/infra/file-system/services/stat-readdir';
import { NodeWin } from '@/infra/node-win/node-win.module';
import { PinState } from '@/node-win/types/placeholder.type';
import { loadFileExplorerFiles } from './load-file-explorer-files';

// Store just the required properties to reduce RAM usage
export type FileExplorerItem = { path: AbsolutePath; parentUuid: FolderUuid };
export type FileExplorerFile = FileExplorerItem & {
  pinState: PinState;
  onDiskSize: number;
  size: number;
  mtimeMs: number;
};
export type FileExplorerFiles = Map<FileUuid, FileExplorerFile>;
export type FileExplorerFolders = Map<FolderUuid, FileExplorerItem>;
type StackItem =
  | { path: AbsolutePath; uuid: FolderUuid; requiresPlaceholderLoad: false }
  | { path: AbsolutePath; parentUuid: FolderUuid; ino: number; uuid?: FolderUuid; requiresPlaceholderLoad: true };

export async function loadInMemoryPaths({ ctx }: { ctx: SyncContext }) {
  const files: FileExplorerFiles = new Map();
  const folders: FileExplorerFolders = new Map();
  const root: StackItem = { path: ctx.rootPath, uuid: ctx.rootUuid, requiresPlaceholderLoad: false };
  const walk = LocalSync.FileIds.startFileIdsWalk({ ctx });

  await traverseDepthFirst<StackItem>({
    root,
    abortSignal: ctx.abortController?.signal,
    processNode: (item) => loadFolder({ ctx, folders, item, walk }),
    processChildren: (item) => processChildren({ ctx, item, files, walk }),
  });
  LocalSync.FileIds.flushFileIdsWalk({ walk });

  return { files, folders };
}

async function loadFolder({
  ctx,
  folders,
  item,
  walk,
}: {
  ctx: SyncContext;
  folders: FileExplorerFolders;
  item: StackItem;
  walk: FileIdsWalk;
}): Promise<boolean> {
  if (!item.requiresPlaceholderLoad) return true;

  const { data: placeholder } = await NodeWin.getFolderInfo({ ctx, path: item.path });
  if (!placeholder) return false;

  item.uuid = placeholder.uuid;
  folders.set(placeholder.uuid, { path: item.path, parentUuid: item.parentUuid });
  LocalSync.FileIds.addToFileIdsWalk({ walk, value: item.ino, entry: { type: 'folder', uuid: placeholder.uuid } });
  return true;
}

async function processChildren({
  ctx,
  item,
  files,
  walk,
}: {
  ctx: SyncContext;
  item: StackItem;
  files: FileExplorerFiles;
  walk: FileIdsWalk;
}): Promise<Array<StackItem>> {
  const parentUuid = item.uuid;
  if (!parentUuid) return [];

  const items = await statReaddir({
    folder: item.path,
    concurrency: VIRTUAL_DRIVE_TREE_TRAVERSAL_CONCURRENCY,
    onError: ({ path, error }) => {
      ctx.logger.error({ msg: 'Error getting item stats', path, error });
    },
  });

  await loadFileExplorerFiles({
    concurrency: VIRTUAL_DRIVE_TREE_TRAVERSAL_CONCURRENCY,
    files,
    items: items.files,
    parentUuid,
    walk,
  });
  return items.folders.map<StackItem>(({ path, stats }) => ({ path, parentUuid, ino: stats.ino, requiresPlaceholderLoad: true }));
}
