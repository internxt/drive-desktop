import { ExtendedDriveFile } from '@/apps/main/database/entities/DriveFile';
import { SyncContext } from '@/apps/sync-engine/config';
import { validateWindowsName } from '@/context/virtual-drive/items/validate-windows-name';
import { Addon } from '@/node-win/addon-wrapper';
import { PinState } from '@/node-win/types/placeholder.type';
import { FileExplorerFiles } from '../sync-items-by-checkpoint/load-in-memory-paths';
import { checkIfModified } from './check-if-modified';
import { checkIfMoved } from './check-if-moved';
import { hydratePinnedFile, isPinnedAndNotHydrated } from './hydrate-pinned-file';

type Props = {
  ctx: SyncContext;
  remote: ExtendedDriveFile;
  files: FileExplorerFiles;
  isFirstExecution: boolean;
};

/**
 * Synchronizes a local Windows file placeholder with its remote file metadata and state.
 *
 * @param remote - The remote file to synchronize.
 * @param files - Local files indexed by remote UUID.
 * @param isFirstExecution - Whether this is the first synchronization after startup.
 */
export async function updateFilePlaceholder({ ctx, remote, files, isFirstExecution }: Props) {
  const path = remote.absolutePath;
  const { size } = remote;

  try {
    const { isValid } = validateWindowsName({ path, name: remote.name });
    if (!isValid) return;

    const local = files.get(remote.uuid);

    if (!local) {
      await Addon.createFilePlaceholder({
        path,
        placeholderId: `FILE:${remote.uuid}`,
        size,
        creationTime: new Date(remote.creationTime).getTime(),
        lastWriteTime: new Date(remote.modificationTime).getTime(),
      });

      /**
       * v2.7.5 Victor Fernandez
       * A placeholder created inside a pinned folder inherits the pin, but Windows does not notify the watcher
       * about it, so nobody else would download it. It is not awaited because the refresh would wait for the download.
       */
      if (await isPinnedAndNotHydrated({ path, size })) {
        void hydratePinnedFile({ ctx, path, size });
      }

      return;
    }

    await checkIfMoved({ ctx, type: 'file', remote, local });
    await checkIfModified({ ctx, local, remote, isFirstExecution });

    if (isFirstExecution) {
      // This situation can happen when the user performed an hydration of a folder with files inside and the
      // files didn't complete the hydration before the app closes. The files stay in a stuck state forever.
      // One option could be to resume the hydration, however, since when you hydrate a folder there is no way
      // to cancel the hydration, maybe the user has forced the close of the app to finish it. It can also be
      // the opposite, that the user wants to continue after opening the app again. We will keep the first use
      // case since it's easier to implement, consumes less resources and in case the user wants to hydrate the
      // folder he can perform the action again.
      const { onDiskSize } = local;
      if (local.pinState === PinState.AlwaysLocal && onDiskSize < size) {
        ctx.logger.debug({ msg: 'File stuck in hydrated state', onDiskSize, size, path });
        await Addon.setPinState({ path, pinState: PinState.Unspecified });
      }
    } else if (local.pinState === PinState.AlwaysLocal && local.onDiskSize < local.size) {
      void hydratePinnedFile({ ctx, path, size: local.size });
    }
  } catch (error) {
    ctx.logger.sentryError({ msg: 'Error updating file placeholder', path, error }, { uuid: remote.uuid });
  }
}
