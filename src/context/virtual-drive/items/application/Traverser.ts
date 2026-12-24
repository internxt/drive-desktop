import { LimitFunction } from 'p-limit';
import { SimpleDriveFile } from '@/apps/main/database/entities/DriveFile';
import { ExtendedDriveFolder, SimpleDriveFolder } from '@/apps/main/database/entities/DriveFolder';
import { SyncContext } from '@/apps/sync-engine/config';
import { deleteItemPlaceholder } from '@/backend/features/remote-sync/file-explorer/delete-item-placeholder';
import { updateFilePlaceholder } from '@/backend/features/remote-sync/file-explorer/update-file-placeholder';
import { updateFolderPlaceholder } from '@/backend/features/remote-sync/file-explorer/update-folder-placeholder';
import { FileExplorerFiles, FileExplorerFolders } from '@/backend/features/remote-sync/sync-items-by-checkpoint/load-in-memory-paths';
import {
  DriveItemsByParentUuid,
  indexDriveItemsByParentUuid,
} from '@/backend/features/virtual-drive/tree-traversal/index-drive-items-by-parent-uuid';
import { traverseDepthFirst } from '@/backend/features/virtual-drive/tree-traversal/traverse-depth-first';
import { join } from '@/context/local/localFile/infrastructure/AbsolutePath';
import { getWorkerCount } from '@/core/utils/concurrency';

type Database = { files: SimpleDriveFile[]; folders: SimpleDriveFolder[] };
type FileExplorer = { files: FileExplorerFiles; folders: FileExplorerFolders };

type Props = {
  ctx: SyncContext;
  database: Database;
  fileExplorer: FileExplorer;
  currentFolder: Pick<ExtendedDriveFolder, 'absolutePath' | 'uuid'>;
  isFirstExecution: boolean;
  limit: LimitFunction;
};
type StackItem =
  | { folder: Pick<ExtendedDriveFolder, 'absolutePath' | 'uuid'>; requiresPlaceholderUpdate: false }
  | { folder: ExtendedDriveFolder; requiresPlaceholderUpdate: true };

export async function traverse({ ctx, database, fileExplorer, currentFolder, isFirstExecution, limit }: Props) {
  const { filesByParentUuid, foldersByParentUuid } = indexDriveItemsByParentUuid(database);
  const root: StackItem = { folder: currentFolder, requiresPlaceholderUpdate: false };

  await traverseDepthFirst<StackItem>({
    root,
    abortSignal: ctx.abortController.signal,
    processNode: (item) => processFolderPlaceHolder({ ctx, item, fileExplorer }),
    processChildren: (item) =>
      processFolderChildren({ ctx, item, filesByParentUuid, foldersByParentUuid, fileExplorer, isFirstExecution, limit }),
  });
}

async function processFolderPlaceHolder({ ctx, item, fileExplorer }: { ctx: SyncContext; item: StackItem; fileExplorer: FileExplorer }) {
  if (!item.requiresPlaceholderUpdate) return true;

  if (isDeletedOrTrashed(item.folder.status)) {
    await deleteItemPlaceholder({ ctx, type: 'folder', remote: item.folder, locals: fileExplorer.folders });
    return false;
  }

  const success = await updateFolderPlaceholder({ ctx, remote: item.folder, folders: fileExplorer.folders });
  return success && !ctx.abortController.signal.aborted;
}

async function processFilesInFolder({
  ctx,
  folder,
  files,
  fileExplorer,
  isFirstExecution,
  limit,
}: {
  ctx: SyncContext;
  folder: Pick<ExtendedDriveFolder, 'absolutePath' | 'uuid'>;
  files: SimpleDriveFile[];
  fileExplorer: FileExplorer;
  isFirstExecution: boolean;
  limit: LimitFunction;
}) {
  let nextFileIndex = 0;
  const workerCount = getWorkerCount({ concurrency: limit.concurrency, itemCount: files.length });

  async function processNextFile() {
    while (nextFileIndex < files.length) {
      if (ctx.abortController.signal.aborted) return;
      const file = files[nextFileIndex];
      nextFileIndex += 1;
      await processFile({ ctx, folder, file, fileExplorer, isFirstExecution });
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => limit(processNextFile)));
}

async function processFolderChildren({
  ctx,
  item,
  filesByParentUuid,
  foldersByParentUuid,
  fileExplorer,
  isFirstExecution,
  limit,
}: {
  ctx: SyncContext;
  item: StackItem;
  filesByParentUuid: DriveItemsByParentUuid['filesByParentUuid'];
  foldersByParentUuid: DriveItemsByParentUuid['foldersByParentUuid'];
  fileExplorer: FileExplorer;
  isFirstExecution: boolean;
  limit: LimitFunction;
}): Promise<StackItem[]> {
  const { folder } = item;
  const filesInThisFolder = filesByParentUuid.get(folder.uuid);
  const foldersInThisFolder = foldersByParentUuid.get(folder.uuid);

  /**
   * v2.7.4 Victor Fernandez
   * When an item is replaced from the web, the old one is trashed and another one takes its path.
   * The old placeholder must be removed first. Otherwise, a new item is not created until the next sync,
   * and a moved item is deleted instead of the old one.
   */
  if (filesInThisFolder && filesInThisFolder.length > 0) {
    const [deletedFiles, files] = splitDeleted(filesInThisFolder);
    await processFilesInFolder({ ctx, folder, files: deletedFiles, fileExplorer, isFirstExecution, limit });
    await processFilesInFolder({ ctx, folder, files, fileExplorer, isFirstExecution, limit });
  }
  if (!foldersInThisFolder || foldersInThisFolder.length === 0) return [];

  const [deletedFolders, folders] = splitDeleted(foldersInThisFolder);

  return [...deletedFolders, ...folders].map((child) => {
    const absolutePath = join(folder.absolutePath, child.name);
    return { folder: { ...child, absolutePath }, requiresPlaceholderUpdate: true };
  });
}

async function processFile({
  ctx,
  folder,
  file,
  fileExplorer,
  isFirstExecution,
}: {
  ctx: SyncContext;
  folder: Pick<ExtendedDriveFolder, 'absolutePath' | 'uuid'>;
  file: SimpleDriveFile;
  fileExplorer: FileExplorer;
  isFirstExecution: boolean;
}) {
  const absolutePath = join(folder.absolutePath, file.name);
  const remote = { ...file, absolutePath };

  if (isDeletedOrTrashed(file.status)) {
    await deleteItemPlaceholder({ ctx, type: 'file', remote, locals: fileExplorer.files });
  } else {
    await updateFilePlaceholder({ ctx, remote, files: fileExplorer.files, isFirstExecution });
  }
}

function splitDeleted<T extends { status: SimpleDriveFile['status'] | SimpleDriveFolder['status'] }>(items: T[]) {
  const deleted = items.filter((item) => isDeletedOrTrashed(item.status));
  const rest = items.filter((item) => !isDeletedOrTrashed(item.status));
  return [deleted, rest] as const;
}

function isDeletedOrTrashed(status: SimpleDriveFile['status'] | SimpleDriveFolder['status']) {
  return status === 'DELETED' || status === 'TRASHED';
}
