import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { logger } from '@/apps/shared/logger/logger';
import { db } from '../../migrations/run-migrations';
import { LocalFileId } from '../../schema';
import { SqliteError } from '../common/sqlite-error';
import { mapLocalFileId } from './map-local-file-id';

type Props = Pick<LocalFileId, 'rootUuid' | 'fileId'>;

export function getLocalFileId({ rootUuid, fileId }: Props): Result<LocalFileId | undefined, SqliteError> {
  try {
    const row = db.prepare('SELECT * FROM local_file_id WHERE rootUuid = :rootUuid AND fileId = :fileId').get({ rootUuid, fileId });
    if (row === undefined) return Result.ok(undefined);

    const mapped = mapLocalFileId({ row });
    if (Result.isError(mapped)) {
      logger.error({ msg: 'Invalid local file id', rootUuid, fileId, error: mapped.error });
    }
    return mapped;
  } catch (error) {
    logger.error({ msg: 'Error getting local file id', rootUuid, fileId, error });
    return Result.err(new SqliteError('UNKNOWN', error));
  }
}
