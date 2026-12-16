import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { z } from 'zod';
import { logger } from '@/apps/shared/logger/logger';
import { db } from '../../migrations/run-migrations';
import { SqliteError } from '../common/sqlite-error';

type Props = {
  rootUuid: string;
  afterFileId: string;
  limit: number;
};

const rowsSchema = z.array(z.object({ fileId: z.string() }));

export function getLocalFileIdsPage({ rootUuid, afterFileId, limit }: Props): Result<string[], SqliteError> {
  try {
    const rows = db
      .prepare(
        `SELECT fileId FROM local_file_id
         WHERE rootUuid = :rootUuid AND fileId > :afterFileId
         ORDER BY fileId ASC
         LIMIT :limit`,
      )
      .all({ rootUuid, afterFileId, limit });

    const parsed = rowsSchema.safeParse(rows);
    if (!parsed.success) {
      logger.error({ msg: 'Invalid local file ids page', rootUuid, error: parsed.error });
      return Result.err(new SqliteError('INVALID_ROW', parsed.error));
    }

    return Result.ok(parsed.data.map(({ fileId }) => fileId));
  } catch (error) {
    logger.error({ msg: 'Error getting local file ids page', rootUuid, error });
    return Result.err(new SqliteError('UNKNOWN', error));
  }
}
