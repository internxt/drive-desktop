import { SqliteError } from '@/infra/sqlite/services/common/sqlite-error';
import { SqliteModule } from '@/infra/sqlite/sqlite.module';
import { call, calls, partialSpyOn } from '@/tests/vitest/utils.helper.test';
import { FileIdsWalk } from '../file-ids.types';
import { flushFileIdsWalk } from './flush-file-ids-walk';

describe('flush-file-ids-walk', () => {
  const setLocalFileIdsMock = partialSpyOn(SqliteModule.LocalFileIdModule, 'setLocalFileIds');
  const row = { rootUuid: 'rootUuid', fileId: '123', itemType: 'file' as const, uuid: 'fileUuid' };
  let walk: FileIdsWalk;

  beforeEach(() => {
    walk = { rootUuid: 'rootUuid', rows: [row] };
    setLocalFileIdsMock.mockReturnValue({ data: undefined });
  });

  it('should write the rows of the walk and empty it', () => {
    // When
    const result = flushFileIdsWalk({ walk });
    // Then
    expect(result).toStrictEqual({ data: undefined });
    call(setLocalFileIdsMock).toStrictEqual({ rows: [row] });
    expect(walk.rows).toStrictEqual([]);
  });

  it('should not write anything when the walk has no rows', () => {
    // Given
    walk.rows = [];
    // When
    const result = flushFileIdsWalk({ walk });
    // Then
    expect(result).toStrictEqual({ data: undefined });
    calls(setLocalFileIdsMock).toHaveLength(0);
  });

  it('should return the error when the rows cannot be written', () => {
    // Given
    const error = new SqliteError('UNKNOWN');
    setLocalFileIdsMock.mockReturnValue({ error });
    // When
    const result = flushFileIdsWalk({ walk });
    // Then
    expect(result).toStrictEqual({ error });
  });
});
