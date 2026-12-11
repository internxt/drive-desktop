import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { SyncContext } from '@/apps/sync-engine/config';
import { FileId, FileIdEntry } from '../file-ids.types';
import { parseFileId } from './parse-file-id';
import { setFileId } from './set-file-id';

type Props = {
  ctx: Pick<SyncContext, 'workspaceId'>;
  value: unknown;
  entry: FileIdEntry;
};

export function recordFileId({ ctx, value, entry }: Props): Result<FileId, Error> {
  return Result.map(parseFileId({ value }), (fileId) => {
    setFileId({ ctx, fileId, entry });
    return fileId;
  });
}
