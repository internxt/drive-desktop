import { randomUUID } from 'node:crypto';
import { join, parse } from 'node:path';
import { ExtendedDriveFile } from '@/apps/main/database/entities/DriveFile';
import { ExtendedDriveFolder } from '@/apps/main/database/entities/DriveFolder';
import { SyncContext } from '@/apps/sync-engine/config';
import { mkdir, rename, rm } from '@/infra/file-system/original-fs';
import { NodeWin } from '@/infra/node-win/node-win.module';
import { Addon } from '@/node-win/addon-wrapper';
import { FileExplorerFiles, FileExplorerFolders, FileExplorerItem } from '../sync-items-by-checkpoint/load-in-memory-paths';

type FileProps = { type: 'file'; remote: ExtendedDriveFile; locals: FileExplorerFiles };
type FolderProps = { type: 'folder'; remote: ExtendedDriveFolder; locals: FileExplorerFolders };
type Props = { ctx: SyncContext } & (FileProps | FolderProps);

export async function deleteItemPlaceholder({ ctx, type, remote, locals }: Props) {
  try {
    const local = (locals as Map<string, FileExplorerItem>).get(remote.uuid);

    if (!local) return;

    if (local.path !== remote.absolutePath) {
      /**
       * v2.6.4 Daniel Jiménez
       * If we reach this point, it means we had an inconsistency between remote and local,
       * so instead of deleting the placeholder, we are going to send the item to the trash
       * so the user can decide whether to delete it or recover it.
       */
      ctx.logger.error({
        msg: 'Path does not match when deleting placeholder',
        remotePath: remote.absolutePath,
        localPath: local.path,
        type,
      });
    }

    /**
     * v2.7.4 Victor Fernandez
     * The local path comes from the snapshot taken when the refresh started. If another item has taken
     * that path since then, the placeholder on disk is that one and it must not be deleted.
     */
    const placeholder =
      type === 'file' ? await NodeWin.getFileInfo({ path: local.path }) : await NodeWin.getFolderInfo({ ctx, path: local.path });

    if (placeholder.data && placeholder.data.uuid !== remote.uuid) {
      ctx.logger.warn({
        msg: 'Path belongs to another item when deleting placeholder',
        path: local.path,
        type,
        uuid: placeholder.data.uuid,
      });
      return;
    }

    ctx.logger.debug({ msg: 'Delete placeholder', path: local.path, type });

    if (type === 'file') {
      await rm(local.path);
      return;
    }

    const nonPlaceholderItem = await Addon.getFirstNonPlaceholder({ parentPath: local.path });

    if (nonPlaceholderItem) {
      ctx.logger.debug({ msg: 'Folder cannot be deleted because it contains a non placeholder item', nonPlaceholderItem });
      return;
    } else {
      ctx.logger.debug({ msg: 'Folder can be deleted, all items are placeholders' });
    }

    /**
     * v2.6.9 Daniel Jiménez
     * We have tried with different approaches and all of them have pros and cons. The main con
     * of `rm` and `trash` is that they generate a `delete` event for every item inside the
     * folder we are trying to delete. This is not a problem with 5 items, but with folders that
     * have more than 5k items events can be delayed in the watcher which can lead to unexpected
     * delete operations and they also freeze the app. So, the solution is to move the folder to a
     * tmp folder and then delete there. We will receive just one `delete` event of the root.
     * */
    const volumeRoot = parse(local.path).root;
    const trashDir = join(volumeRoot, '.internxt-trash');
    await mkdir(trashDir, { recursive: true });
    const trashPath = join(trashDir, randomUUID());
    // Move operations are not allowed across different volumes.
    await rename(local.path, trashPath);

    const { default: trash } = await import('trash');
    await trash(trashPath);
  } catch (error) {
    ctx.logger.sentryError({ msg: 'Error deleting placeholder', path: remote.absolutePath, type, error }, { uuid: remote.uuid });
  }
}
