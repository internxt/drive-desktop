import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { FileId } from '../file-ids.types';

type Props = {
  value: unknown;
};

export function parseFileId({ value }: Props): Result<FileId, Error> {
  const isValidBigint = typeof value === 'bigint' && value > 0n;
  const isValidNumber = typeof value === 'number' && Number.isInteger(value) && value > 0;

  if (!isValidBigint && !isValidNumber) {
    return Result.err(new Error(`Invalid file id: ${String(value)}`));
  }

  return Result.ok(String(value) as FileId);
}
