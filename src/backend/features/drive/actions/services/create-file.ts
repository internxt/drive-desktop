import { AbsolutePath } from '@internxt/drive-desktop-core/build/backend';
import { removeUploadIssues } from '@/apps/main/background-processes/issues';
import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { SyncContext } from '@/apps/sync-engine/config';
import { LocalSync } from '@/backend/features';
import { Sync } from '@/backend/features/sync';
import { getCreateFileKey, getInFlightRequest } from '@/infra/drive-server-wip/in/get-in-flight-request';
import { NodeWin } from '@/infra/node-win/node-win.module';
import { Addon } from '@/node-win/addon-wrapper';
import { getFileVersion, hasFileChangedSince } from './file-version';
import { markFileNotInSync } from './mark-file-not-in-sync';
import { replaceFile } from './replace-file';
import { scheduleRetry } from './schedule-retry';
import { waitForLocalFile } from './wait-for-local-file';

type Props = {
  ctx: SyncContext;
  path: AbsolutePath;
  parentUuid: FolderUuid;
  attempt?: number;
};

export async function createFile({ ctx, path, parentUuid, attempt }: Props) {
  try {
    const key = getCreateFileKey({ path });
    const { promise, reused } = getInFlightRequest({ key, promiseFn: () => waitAndCreateFile({ ctx, path, parentUuid, attempt }) });

    if (reused) {
      /**
       * v2.6.9 Daniel Jiménez
       * When a user copies (not moves, copies) a folder with many files inside, the create
       * events of the files are delayed in the watcher since the copy takes time. What can
       * happen in this case is that the create events of those files are not ignored and are
       * processed trying to create the files twice. If we detect that the create file promise
       * is already happening, we ignore the new event.
       */
      ctx.logger.debug({ msg: 'Create file event duplicated, ignore this one', path });
      return;
    }

    const result = await promise;

    if (!result?.file) return;

    const { file, version } = result;
    await markFileCreated({ ctx, path, uuid: file.uuid });

    /**
     * v2.7.4 Victor Fernandez
     * Same check as in replaceFile. It is already a placeholder, so we replace it instead of creating it again.
     */
    if (!(await hasFileChangedSince({ path, version }))) return;

    ctx.logger.debug({ msg: 'File changed while it was being created, replace it', path });
    await markFileNotInSync({ ctx, path });
    await replaceFile({ ctx, path, uuid: file.uuid });
  } catch (error) {
    ctx.logger.error({ msg: 'Error creating file', path, error });
  }
}

async function waitAndCreateFile({ ctx, path, parentUuid, attempt }: Props) {
  const { error } = await waitForLocalFile({
    ctx,
    path,
    operation: 'create',
    retry: () => retryCreateFile({ ctx, path, parentUuid }),
  });
  if (error) return;

  const version = await getFileVersion({ path });
  const file = await Sync.Actions.createFile({
    ctx,
    path,
    parentUuid,
    attempt,
    retryLater: ({ attempt, delayMs }) =>
      scheduleRetry({ ctx, path, operation: 'create', delayMs, retry: () => retryCreateFile({ ctx, path, parentUuid, attempt }) }),
  });
  return { file, version };
}

async function markFileCreated({ ctx, path, uuid }: { ctx: SyncContext; path: AbsolutePath; uuid: FileUuid }) {
  removeUploadIssues({ path });
  await Addon.convertToPlaceholder({ path, placeholderId: `FILE:${uuid}`, markInSync: true });
  await LocalSync.FileIds.recordFileIdFromPath({ ctx, path, entry: { type: 'file', uuid } });
}

async function retryCreateFile({ ctx, path, parentUuid, attempt }: Props) {
  const { error } = await NodeWin.getFileInfo({ path });
  if (error?.code !== 'NOT_A_PLACEHOLDER') return;

  await createFile({ ctx, path, parentUuid, attempt });
}
