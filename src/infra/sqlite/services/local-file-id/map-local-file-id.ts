import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { z } from 'zod';
import { LocalFileId } from '../../schema';
import { SqliteError } from '../common/sqlite-error';

const localFileIdRowSchema = z.object({
  rootUuid: z.string(),
  fileId: z.string(),
  itemType: z.enum(['file', 'folder']),
  uuid: z.string(),
});

export function mapLocalFileId({ row }: { row: unknown }): Result<LocalFileId, SqliteError> {
  const parsed = localFileIdRowSchema.safeParse(row);
  if (!parsed.success) return Result.err(new SqliteError('INVALID_ROW', parsed.error));
  return Result.ok(parsed.data);
}
