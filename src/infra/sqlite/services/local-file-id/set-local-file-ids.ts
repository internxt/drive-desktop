import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { logger } from '@/apps/shared/logger/logger';
import { db } from '../../migrations/run-migrations';
import { LocalFileId } from '../../schema';
import { SqliteError } from '../common/sqlite-error';

type Props = {
  rows: LocalFileId[];
};

export function setLocalFileIds({ rows }: Props): Result<void, SqliteError> {
  try {
    const upsertQuery = `
      INSERT INTO local_file_id (rootUuid, fileId, itemType, uuid)
      VALUES (:rootUuid, :fileId, :itemType, :uuid)
      ON CONFLICT (rootUuid, fileId) DO UPDATE SET itemType = excluded.itemType, uuid = excluded.uuid
      WHERE itemType <> excluded.itemType OR uuid <> excluded.uuid`;
    const statement = db.prepare(upsertQuery);

    db.exec('BEGIN');
    for (const row of rows) statement.run(row);
    db.exec('COMMIT');
    return Result.ok(undefined);
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    logger.error({ msg: 'Error setting local file ids', count: rows.length, error });
    return Result.err(new SqliteError('UNKNOWN', error));
  }
}
