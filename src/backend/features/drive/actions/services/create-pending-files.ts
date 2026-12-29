import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { SyncContext } from '@/apps/sync-engine/config';
import { getWorkerCount } from '@/core/utils/concurrency';
import { StatItem } from '@/infra/file-system/services/stat-readdir';
import { NodeWin } from '@/infra/node-win/node-win.module';
import { InSyncState } from '@/node-win/types/placeholder.type';
import { CREATE_PENDING_ITEMS_CONCURRENCY } from './constants';
import { createFile } from './create-file';
import { replaceFile } from './replace-file';

type Props = {
  ctx: SyncContext;
  files: StatItem[];
  parentUuid: FolderUuid;
  replaceNotSyncFiles?: boolean;
};

export async function createPendingFiles({ ctx, files, parentUuid, replaceNotSyncFiles = false }: Props) {
  let nextFileIndex = 0;
  const workerCount = getWorkerCount({ concurrency: CREATE_PENDING_ITEMS_CONCURRENCY, itemCount: files.length });

  async function processNextFile() {
    while (nextFileIndex < files.length) {
      if (ctx.abortController.signal.aborted) return;

      const { path } = files[nextFileIndex];
      nextFileIndex += 1;
      const { data: fileInfo, error } = await NodeWin.getFileInfo({ path });

      /**
       * v2.7.4 Victor Fernandez
       * A file with a change waiting to be uploaded is NotSync, and its retry may still point to the old
       * path of a moved folder. On startup checkIfModified uploads these changes instead.
       */
      if (replaceNotSyncFiles && fileInfo?.inSyncState === InSyncState.NotSync) {
        await replaceFile({ ctx, path, uuid: fileInfo.uuid });
      }

      if (error) {
        if (error.code === 'NOT_A_PLACEHOLDER') {
          await createFile({ ctx, path, parentUuid });
        } else {
          ctx.logger.error({ msg: 'Error getting file info', path, error });
        }
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, processNextFile));
}
