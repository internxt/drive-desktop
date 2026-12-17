import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { SqliteError } from '@/infra/sqlite/services/common/sqlite-error';
import { SqliteModule } from '@/infra/sqlite/sqlite.module';
import { call, calls, partialSpyOn } from '@/tests/vitest/utils.helper.test';
import { recordFileId } from './record-file-id';

describe('record-file-id', () => {
  const setLocalFileIdsMock = partialSpyOn(SqliteModule.LocalFileIdModule, 'setLocalFileIds');
  const ctx = { rootUuid: 'rootUuid' as FolderUuid };
  const entry = { type: 'file' as const, uuid: 'fileUuid' as FileUuid };

  beforeEach(() => {
    setLocalFileIdsMock.mockReturnValue({ data: undefined });
  });

  it('should store the entry under the parsed file id in its sync root', () => {
    // When
    const result = recordFileId({ ctx, value: 123n, entry });
    // Then
    expect(result).toStrictEqual({ data: '123' });
    call(setLocalFileIdsMock).toStrictEqual({ rows: [{ rootUuid: 'rootUuid', fileId: '123', itemType: 'file', uuid: 'fileUuid' }] });
  });

  it('should not store anything when the value is not a valid file id', () => {
    // When
    const result = recordFileId({ ctx, value: 0n, entry });
    // Then
    expect(result.error).toBeInstanceOf(Error);
    calls(setLocalFileIdsMock).toHaveLength(0);
  });

  it('should return the error when the entry cannot be stored', () => {
    // Given
    const error = new SqliteError('UNKNOWN');
    setLocalFileIdsMock.mockReturnValue({ error });
    // When
    const result = recordFileId({ ctx, value: 123n, entry });
    // Then
    expect(result).toStrictEqual({ error });
  });
});
