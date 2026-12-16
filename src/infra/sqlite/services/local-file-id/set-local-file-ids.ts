import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { logger } from '@/apps/shared/logger/logger';
import { db } from '../../migrations/run-migrations';
import { LocalFileId } from '../../schema';
import { SqliteError } from '../common/sqlite-error';

type Props = {
  rows: LocalFileId[];
};

/**
 * v2.7.5 Victor Fernandez
 * The placeholder walk stores every file id on each pass, and most of them have not changed.
 * The update only writes when the item behind the file id changed, so an unchanged walk writes nothing.
 * All rows go in one transaction, because one commit per row makes a large walk take minutes.
 */
export function setLocalFileIds({ rows }: Props): Result<void, SqliteError> {
  try {
    const statement = db.prepare(
      `INSERT INTO local_file_id (rootUuid, fileId, itemType, uuid) VALUES (:rootUuid, :fileId, :itemType, :uuid)
       ON CONFLICT (rootUuid, fileId) DO UPDATE SET itemType = excluded.itemType, uuid = excluded.uuid
       WHERE itemType <> excluded.itemType OR uuid <> excluded.uuid`,
    );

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
