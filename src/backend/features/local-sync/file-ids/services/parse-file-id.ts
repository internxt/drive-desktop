import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { FileId } from '../file-ids.types';

type Props = {
  value: unknown;
};

const FILE_ID_PATTERN = /^[1-9]\d*$/;

function isFileId(value: string): value is FileId {
  return FILE_ID_PATTERN.test(value);
}

export function parseFileId({ value }: Props): Result<FileId, Error> {
  const candidate = typeof value === 'bigint' ? value.toString() : '';

  return isFileId(candidate) ? Result.ok(candidate) : Result.err(new Error('Invalid file id'));
}
