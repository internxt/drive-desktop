import { AbsolutePath } from '@internxt/drive-desktop-core/build/backend';
import { removeUploadIssues } from '@/apps/main/background-processes/issues';
import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { SyncContext } from '@/apps/sync-engine/config';
import { Sync } from '@/backend/features/sync';
import { getInFlightRequest, getReplaceFileKey } from '@/infra/drive-server-wip/in/get-in-flight-request';
import { NodeWin } from '@/infra/node-win/node-win.module';
import { Addon } from '@/node-win/addon-wrapper';
import { InSyncState } from '@/node-win/types/placeholder.type';
import { FileVersion } from '../actions.types';
import { getFileVersion, hasFileChangedSince } from './file-version';
import { markFileNotInSync } from './mark-file-not-in-sync';
import { scheduleRetry } from './schedule-retry';
import { waitForLocalFile } from './wait-for-local-file';

type Props = {
  ctx: SyncContext;
  path: AbsolutePath;
  uuid: FileUuid;
  attempt?: number;
};

const uploadingPaths = new Set<AbsolutePath>();
// We keep the uuid of the latest event because the remote file could have been recreated meanwhile
const changedWhileWaiting = new Map<AbsolutePath, FileUuid>();
const changedWhileUploading = new Map<AbsolutePath, FileUuid>();
const latestUuids = new Map<AbsolutePath, FileUuid>();

function takeLatestUuid({ path, uuid }: { path: AbsolutePath; uuid: FileUuid }) {
  const latestUuid = changedWhileWaiting.get(path) ?? uuid;
  changedWhileWaiting.delete(path);
  return latestUuid;
}

export async function replaceFile({ ctx, path, uuid, attempt }: Props) {
  latestUuids.set(path, uuid);
  const { isOwner, replacedUuid, uploadedVersion } = await replaceFileOnce({ ctx, path, uuid, attempt });
  if (!isOwner) return;

  const latestUuid = changedWhileUploading.get(path);
  changedWhileUploading.delete(path);
  if (!latestUuid && !replacedUuid) return;

  /**
   * v2.7.4 Victor Fernandez
   * The mark does not check which version was uploaded. If the file changed, unmark it so a retry
   * does not skip it, and replace it again. Windows rejects any USN in CfSetInSyncState.
   */
  if (!(await hasFileChangedSince({ path, version: uploadedVersion }))) {
    if (latestUuid) ctx.logger.debug({ msg: 'File did not change while it was being uploaded, do not replace it again', path });
    return;
  }

  ctx.logger.debug({ msg: 'File changed while it was being uploaded, replace it again', path });
  if (replacedUuid) await markFileNotInSync({ ctx, path });
  await replaceFile({ ctx, path, uuid: latestUuid ?? replacedUuid ?? uuid });
}

type ReplaceFileOnceResult = { isOwner: boolean; replacedUuid?: FileUuid; uploadedVersion?: FileVersion };

async function replaceFileOnce({ ctx, path, uuid, attempt }: Props): Promise<ReplaceFileOnceResult> {
  let uploadedVersion: FileVersion | undefined;

  try {
    const key = getReplaceFileKey({ path });
    const { promise, reused } = getInFlightRequest({ key, promiseFn: () => waitAndReplaceFile({ ctx, path, uuid, attempt }) });

    if (reused) {
      /**
       * v2.7.0 Victor Fernandez
       * While a big file is being overwritten the watcher can emit several events for it. Now that we
       * wait until the copy finishes, each of those events would wait in parallel and upload the same
       * file once the copy ends, so we ignore the events that arrive while one is already in flight.
       * The exception is an event that arrives while the file is being uploaded: the upload may have
       * read the previous content, so we replace the file once more when it finishes. While waiting we
       * only keep the uuid, so the upload that is about to start targets the latest remote file.
       */
      if (uploadingPaths.has(path)) changedWhileUploading.set(path, uuid);
      else changedWhileWaiting.set(path, uuid);
      ctx.logger.debug({ msg: 'Replace file event duplicated, ignore this one', path });
      return { isOwner: false };
    }

    const result = await promise;
    uploadedVersion = result?.version;

    if (result?.file) {
      await markFileReplaced({ path });
      latestUuids.delete(path);
      return { isOwner: true, replacedUuid: result.file.uuid, uploadedVersion };
    }
  } catch (error) {
    ctx.logger.error({ msg: 'Error replacing file', path, error });
  }

  return { isOwner: true, uploadedVersion };
}

async function waitAndReplaceFile({ ctx, path, uuid, attempt }: Props) {
  const { error } = await waitForLocalFile({
    ctx,
    path,
    operation: 'replace',
    retry: () => retryReplaceFile({ ctx, path, uuid: takeLatestUuid({ path, uuid }) }),
  });
  if (error) return;

  const uploadUuid = takeLatestUuid({ path, uuid });
  const version = await getFileVersion({ path });
  uploadingPaths.add(path);
  try {
    const file = await Sync.Actions.replaceFile({
      ctx,
      path,
      uuid: uploadUuid,
      attempt,
      retryLater: ({ attempt, delayMs }) =>
        scheduleRetry({
          ctx,
          path,
          operation: 'replace',
          delayMs,
          retry: () => retryReplaceFile({ ctx, path, uuid: takeLatestUuid({ path, uuid: uploadUuid }), attempt }),
        }),
    });
    return { file, version };
  } finally {
    uploadingPaths.delete(path);
  }
}

async function markFileReplaced({ path }: { path: AbsolutePath }) {
  removeUploadIssues({ path });
  await Addon.updateSyncStatus({ path });
}

async function retryReplaceFile({ ctx, path, uuid, attempt }: Props) {
  const { data: fileInfo } = await NodeWin.getFileInfo({ path });
  if (fileInfo?.inSyncState !== InSyncState.NotSync) return;

  await replaceFile({ ctx, path, uuid: latestUuids.get(path) ?? uuid, attempt });
}
