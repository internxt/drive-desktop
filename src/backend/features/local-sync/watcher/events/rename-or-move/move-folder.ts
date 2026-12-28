import { AbsolutePath } from '@internxt/drive-desktop-core/build/backend';
import { removeUploadIssues } from '@/apps/main/background-processes/issues';
import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { SyncContext } from '@/apps/sync-engine/config';
import { Drive } from '@/backend/features/drive';
import { SqliteModule } from '@/infra/sqlite/sqlite.module';
import { moveItem } from './move-item';

type TProps = {
  ctx: SyncContext;
  path: AbsolutePath;
  uuid: FolderUuid;
};

export async function moveFolder({ ctx, path, uuid }: TProps) {
  try {
    const { data: item, error } = await SqliteModule.FolderModule.getByUuid({ uuid });

    if (error) throw error;

    const action = await moveItem({ ctx, path, uuid, item, type: 'folder' });
    if (!action) return;

    /**
     * v2.7.4 Victor Fernandez
     * The watcher only emits an event for the moved folder, not for the files inside. A file that was
     * waiting to be uploaded keeps its retry on the old path, so it would not be uploaded until the app
     * restarts. It is not awaited, so a big folder does not hold the watcher queue.
     * The issues left on the old paths are removed now, so a file that fails again is not listed twice.
     */
    removeUploadIssues({ path });
    void Drive.Actions.createPendingItems({ ctx, parentPath: path, parentUuid: uuid, isFirstExecution: false });
  } catch (error) {
    ctx.logger.sentryError({ msg: 'Error moving folder', path, error }, { uuid });
  }
}
