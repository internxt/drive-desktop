import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { SyncContext } from '@/apps/sync-engine/config';
import { isTemporaryFile } from '@/apps/utils/isTemporalFile';
import { LocalSync } from '@/backend/features';
import { getWorkerCount } from '@/core/utils/concurrency';
import { StatItem } from '@/infra/file-system/services/stat-readdir';
import { NodeWin } from '@/infra/node-win/node-win.module';
import type { FileExplorerFiles } from './load-in-memory-paths';

export async function loadFileExplorerFiles({
  ctx,
  concurrency,
  files,
  items,
  parentUuid,
}: {
  ctx: SyncContext;
  concurrency: number;
  files: FileExplorerFiles;
  items: StatItem[];
  parentUuid: FolderUuid;
}): Promise<void> {
  let nextItemIndex = 0;
  const workerCount = getWorkerCount({ concurrency, itemCount: items.length });

  async function processNextItem() {
    while (nextItemIndex < items.length) {
      const { path, stats } = items[nextItemIndex];
      nextItemIndex += 1;

      const { data: placeholder } = await NodeWin.getFileInfo({ path });
      if (placeholder) {
        if (isTemporaryFile({ path }) && files.has(placeholder.uuid)) continue;

        files.set(placeholder.uuid, {
          path,
          parentUuid,
          mtimeMs: stats.mtimeMs,
          size: stats.size,
          onDiskSize: placeholder.onDiskSize,
          pinState: placeholder.pinState,
        });

        LocalSync.FileIds.recordFileId({ ctx, value: placeholder.fileId, entry: { type: 'file', uuid: placeholder.uuid } });
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, processNextItem));
}
