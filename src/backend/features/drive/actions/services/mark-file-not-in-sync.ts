import { AbsolutePath } from '@internxt/drive-desktop-core/build/backend';
import { SyncContext } from '@/apps/sync-engine/config';
import { Addon } from '@/node-win/addon-wrapper';

export async function markFileNotInSync({ ctx, path }: { ctx: SyncContext; path: AbsolutePath }) {
  try {
    await Addon.updateSyncStatus({ path, inSync: false });
  } catch (error) {
    ctx.logger.error({ msg: 'Error marking file as not in sync', path, error });
  }
}
