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
   * v2.7.4 Victor Fernandez
   * If the path is still taken by another placeholder, ours is not created and the one on disk is the other one.
   * Its file id must not be recorded under our uuid.
   */
  if (placeholder.data.uuid !== entry.uuid) {
    return Result.err(new Error(`Path belongs to another item: ${placeholder.data.uuid}`));
  }

  const stats = await fileSystem.stat({ absolutePath: path });
  if (stats.error) return Result.err(stats.error);

  return recordFileId({ ctx, value: stats.data.ino, entry });
}
