import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { FileId } from '../file-ids.types';
import { clearFileIds } from './clear-file-ids';
import { getFileId } from './get-file-id';
import { recordFileId } from './record-file-id';

describe('record-file-id', () => {
  const ctx = { workspaceId: 'workspaceId' };
  const entry = { type: 'file' as const, uuid: 'fileUuid' as FileUuid };

  beforeEach(() => {
    clearFileIds({});
  });

  it('should store the entry under the parsed file id', () => {
    // When
    const result = recordFileId({ ctx, value: 123n, entry });
    // Then
    expect(result).toStrictEqual(Result.ok('123'));
    expect(getFileId({ ctx, fileId: '123' as FileId })).toStrictEqual(entry);
  });

  it('should not store anything when the value is not a valid file id', () => {
    // When
    const result = recordFileId({ ctx, value: 0n, entry });
    // Then
    expect(Result.isError(result)).toBe(true);
    expect(getFileId({ ctx, fileId: '0' as FileId })).toBeUndefined();
  });
});
