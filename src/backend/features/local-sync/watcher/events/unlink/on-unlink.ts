import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { basename } from 'node:path';
import { removeUploadIssues } from '@/apps/main/background-processes/issues';
import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { SyncContext } from '@/apps/sync-engine/config';
import { LocalSync } from '@/backend/features';
import { FileIdEntry } from '@/backend/features/local-sync/file-ids';
import { isInsideUnreconciledFolder } from '@/backend/features/remote-sync/unreconciled-folders';
import { AbsolutePath, dirname } from '@/context/local/localFile/infrastructure/AbsolutePath';
import { deleteFileByUuid, deleteFolderByUuid } from '@/infra/drive-server-wip/out/ipc-main';
import { NodeWin } from '@/infra/node-win/node-win.module';
import { SqliteModule } from '@/infra/sqlite/sqlite.module';

type Props = {
  ctx: SyncContext;
  path: AbsolutePath;
  type: 'file' | 'folder';
  internalId: number;
};

export async function onUnlink({ ctx, path, type, internalId }: Props) {
  // Files that failed to upload are not in sqlite, so the function returns before reaching the delete
  removeUploadIssues({ path });

  const entry = takeFileIdEntry({ ctx, internalId });

  /**
   * v2.6.13 Victor Fernandez
   * Inside a folder that we could not reconcile we never materialized the whole subtree, so
   * a local deletion there does not tell us that the user deleted the remote items: it can
   * also be us failing to keep the placeholders in sync. Propagating it would trash in the
   * server items that never existed locally, so we wait until the folder syncs again.
   */
  if (isInsideUnreconciledFolder({ path })) {
    ctx.logger.warn({ msg: 'Skip unlink inside unreconciled folder', path, type });
    return;
  }

  // Get parent placeholderId from the file explorer.
  const parentPath = dirname(path);
  const { data: parentInfo } = await NodeWin.getFolderInfo({ ctx, path: parentPath });
  if (!parentInfo) return;

  /**
   * v2.7.4 Victor Fernandez
   * Since the item is deleted we cannot read its placeholderId from the file explorer. We used to
   * look it up by name in sqlite, but when an item is replaced from the web the new one has the
   * same name and we trashed it. So we resolve the item by its file id, and skip it if we do not know it.
   */
  if (!entry || entry.type !== type) {
    ctx.logger.debug({ msg: 'Unlink skipped, unknown file id', path, type, internalId, entry });
    return;
  }

  const { data: item } = await getItem({ entry });
  if (item?.status !== 'EXISTS') return;

  if (item.parentUuid !== parentInfo.uuid || item.name !== basename(path)) {
    ctx.logger.warn({ msg: 'Unlink skipped, file id points to another item', path, type, uuid: entry.uuid });
    return;
  }

  if (isBeingPreserved({ ctx, itemType: entry.type, uuid: entry.uuid })) return;

  ctx.logger.debug({ msg: 'Item unlinked', path, type });

  if (entry.type === 'folder') {
    await deleteFolderByUuid({ ctx, path, uuid: entry.uuid });
  } else {
    await deleteFileByUuid({ ctx, path, uuid: entry.uuid });
  }
}

function takeFileIdEntry({ ctx, internalId }: { ctx: SyncContext; internalId: number }): FileIdEntry | undefined {
  const fileId = LocalSync.FileIds.parseFileId({ value: internalId });
  if (Result.isError(fileId)) return;

  const { data: row } = SqliteModule.LocalFileIdModule.getLocalFileId({ rootUuid: ctx.rootUuid, fileId: fileId.data });
  SqliteModule.LocalFileIdModule.deleteLocalFileIds({ rootUuid: ctx.rootUuid, fileIds: [fileId.data] });

  if (!row) return;
  if (row.itemType === 'file') return { type: 'file', uuid: row.uuid as FileUuid };
  return { type: 'folder', uuid: row.uuid as FolderUuid };
}

function getItem({ entry }: { entry: FileIdEntry }) {
  if (entry.type === 'folder') return SqliteModule.FolderModule.getByUuid({ uuid: entry.uuid });
  return SqliteModule.FileModule.getByUuid({ uuid: entry.uuid });
}

/**
 * v2.7.2 Alexis Mora
 * Recovery sync moves items out of the sync root before marking them as removed, and the watcher reports that move as a delete,
 * also when the event is queued or arrives late. Those items are skipped so preserving them never sends them to the remote trash.
 * Once the move is done the item is no longer EXISTS, so the status check above already ignores it.
 * If the check fails the delete is skipped too: a skipped delete is undone by the next placeholder refresh, a wrong remote trash is not.
 */
function isBeingPreserved({ ctx, itemType, uuid }: { ctx: SyncContext; itemType: 'file' | 'folder'; uuid: string }) {
  const { data, error } = SqliteModule.RecoverySyncModule.isBeingPreserved({ rootUuid: ctx.rootUuid, itemType, uuid });
  if (!error && !data) return false;

  ctx.logger.debug({ msg: 'Unlink skipped, item is being preserved by recovery sync', itemType, uuid, error });
  return true;
}
