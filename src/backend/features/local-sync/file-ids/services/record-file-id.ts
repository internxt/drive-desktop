import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { SyncContext } from '@/apps/sync-engine/config';
import { SqliteModule } from '@/infra/sqlite/sqlite.module';
import { FileId, FileIdEntry } from '../file-ids.types';
import { parseFileId } from './parse-file-id';

type Props = {
  ctx: Pick<SyncContext, 'rootUuid'>;
  value: unknown;
  entry: FileIdEntry;
};

export function recordFileId({ ctx, value, entry }: Props): Result<FileId, Error> {
  return Result.flatMap(parseFileId({ value }), (fileId) =>
    Result.map(
      SqliteModule.LocalFileIdModule.setLocalFileIds({
        rows: [{ rootUuid: ctx.rootUuid, fileId, itemType: entry.type, uuid: entry.uuid }],
      }),
      () => fileId,
    ),
  );
}
