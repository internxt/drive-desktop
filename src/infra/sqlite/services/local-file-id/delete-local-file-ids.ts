import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { logger } from '@/apps/shared/logger/logger';
import { db } from '../../migrations/run-migrations';
import { SqliteError } from '../common/sqlite-error';

type Props = {
  rootUuid: string;
  fileIds: string[];
};

export function deleteLocalFileIds({ rootUuid, fileIds }: Props): Result<void, SqliteError> {
  try {
    const deleteQuery = `
      DELETE FROM local_file_id
      WHERE rootUuid = :rootUuid
        AND fileId = :fileId`;
    const statement = db.prepare(deleteQuery);

    db.exec('BEGIN');
    for (const fileId of fileIds) statement.run({ rootUuid, fileId });
    db.exec('COMMIT');
    return Result.ok(undefined);
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    logger.error({ msg: 'Error deleting local file ids', rootUuid, count: fileIds.length, error });
    return Result.err(new SqliteError('UNKNOWN', error));
  }
}
