import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { FILE_IDS_BATCH_SIZE } from '../constants';
import { FileIdEntry, FileIdsWalk } from '../file-ids.types';
import { flushFileIdsWalk } from './flush-file-ids-walk';
import { parseFileId } from './parse-file-id';

type Props = {
  walk: FileIdsWalk;
  value: unknown;
  entry: FileIdEntry;
};

export function addToFileIdsWalk({ walk, value, entry }: Props) {
  const fileId = parseFileId({ value });
  if (Result.isError(fileId)) return;

  walk.rows.push({ rootUuid: walk.rootUuid, fileId: fileId.data, itemType: entry.type, uuid: entry.uuid });
  if (walk.rows.length >= FILE_IDS_BATCH_SIZE) flushFileIdsWalk({ walk });
}
