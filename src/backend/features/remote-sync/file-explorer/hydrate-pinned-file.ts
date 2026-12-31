import { AbsolutePath } from '@internxt/drive-desktop-core/build/backend';
import { throttleHydrate } from '@/apps/sync-engine/callbacks/handle-hydrate';
import { SyncContext } from '@/apps/sync-engine/config';
import { getHydrateFileKey, getInFlightRequest } from '@/infra/drive-server-wip/in/get-in-flight-request';
import { NodeWin } from '@/infra/node-win/node-win.module';
import { InSyncState, PinState } from '@/node-win/types/placeholder.type';

type Props = {
  ctx: SyncContext;
  path: AbsolutePath;
  size: number;
};

export async function hydratePinnedFile({ ctx, path, size }: Props) {
  try {
    /**
     * v2.7.5 Victor Fernandez
     * The file can wait a long time in the queue. Meanwhile the user may have freed up its space, or opened
     * and edited it, and hydrating it then would undo the first or mark the second as already synced.
     */
    const shouldHydrate = () => isPinnedAndNotHydrated({ path, size });
    const { promise } = getInFlightRequest({
      key: getHydrateFileKey({ path }),
      promiseFn: () => throttleHydrate({ ctx, path, shouldHydrate }),
    });

    await promise;
  } catch (error) {
    ctx.logger.error({ msg: 'Error hydrating pinned file', path, error });
  }
}

export async function isPinnedAndNotHydrated({ path, size }: Pick<Props, 'path' | 'size'>) {
  const { data: fileInfo } = await NodeWin.getFileInfo({ path });

  if (!fileInfo) return false;

  const { pinState, inSyncState, onDiskSize } = fileInfo;

  return pinState === PinState.AlwaysLocal && inSyncState === InSyncState.Sync && onDiskSize < size;
}
