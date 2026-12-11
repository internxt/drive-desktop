import { AbsolutePath } from '@internxt/drive-desktop-core/build/backend';
import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { SyncContext } from '@/apps/sync-engine/config';
import { LocalSync } from '@/backend/features';
import { Sync } from '@/backend/features/sync';
import { Addon } from '@/node-win/addon-wrapper';
import { createPendingItems } from './create-pending-items';

type Props = {
  ctx: SyncContext;
  path: AbsolutePath;
  parentUuid: FolderUuid;
  createPendingChildren?: boolean;
};

export async function createFolder({ ctx, path, parentUuid, createPendingChildren = true }: Props) {
  try {
    const folder = await Sync.Actions.createFolder({ ctx, path, parentUuid });

    if (!folder) return;

    await Addon.convertToPlaceholder({ path, placeholderId: `FOLDER:${folder.uuid}`, markInSync: true });
    await LocalSync.FileIds.recordFileIdFromPath({ ctx, path, entry: { type: 'folder', uuid: folder.uuid } });

    if (createPendingChildren) {
      await createPendingItems({
        ctx,
        parentUuid: folder.uuid,
        parentPath: path,
        isFirstExecution: false,
      });
    }

    return folder.uuid;
  } catch (error) {
    ctx.logger.error({ msg: 'Error creating folder', path, error });
  }
}
