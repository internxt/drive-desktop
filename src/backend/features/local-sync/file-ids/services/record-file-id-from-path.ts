import { AbsolutePath } from '@internxt/drive-desktop-core/build/backend';
import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { SyncContext } from '@/apps/sync-engine/config';
import { fileSystem } from '@/infra/file-system/file-system.module';
import { NodeWin } from '@/infra/node-win/node-win.module';
import { FileId, FileIdEntry } from '../file-ids.types';
import { recordFileId } from './record-file-id';

type Props = {
  ctx: SyncContext;
  path: AbsolutePath;
  entry: FileIdEntry;
};

export async function recordFileIdFromPath({ ctx, path, entry }: Props): Promise<Result<FileId, Error>> {
  const result = await readAndRecord({ ctx, path, entry });

  if (Result.isError(result)) {
    ctx.logger.warn({ msg: 'Could not record file id', path, uuid: entry.uuid, error: result.error });
  }

  return result;
}

async function readAndRecord({ ctx, path, entry }: Props): Promise<Result<FileId, Error>> {
  const placeholder = entry.type === 'file' ? await NodeWin.getFileInfo({ path }) : await NodeWin.getFolderInfo({ ctx, path });
  if (placeholder.error) return Result.err(placeholder.error);

  /**
   * v2.7.5 Victor Fernandez
   * Creating a placeholder on a path that is still taken by another one does nothing and does not
   * fail, so the item on disk may not be the one we tried to create. Recording its file id under
   * our uuid would make the later deletion of the other item trash ours.
   */
  if (placeholder.data.uuid !== entry.uuid) {
    return Result.err(new Error(`Path belongs to another item: ${placeholder.data.uuid}`));
  }

  const stats = await fileSystem.stat({ absolutePath: path });
  if (stats.error) return Result.err(stats.error);

  return recordFileId({ ctx, value: stats.data.ino, entry });
}
