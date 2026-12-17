import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { SqliteError } from '@/infra/sqlite/services/common/sqlite-error';
import { SqliteModule } from '@/infra/sqlite/sqlite.module';
import { FileIdsWalk } from '../file-ids.types';

type Props = {
  walk: FileIdsWalk;
};

/**
 * v2.7.4 Victor Fernandez
 * The walk writes its file ids in batches because one write per placeholder takes too long on large drives.
 */
export function flushFileIdsWalk({ walk }: Props): Result<void, SqliteError> {
  if (walk.rows.length === 0) return Result.ok(undefined);

  const rows = walk.rows;
  walk.rows = [];
  return SqliteModule.LocalFileIdModule.setLocalFileIds({ rows });
}
