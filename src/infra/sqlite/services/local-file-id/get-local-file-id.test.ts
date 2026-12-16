import { loggerMock } from '@/tests/vitest/mocks.helper.test';
import { call, partialSpyOn } from '@/tests/vitest/utils.helper.test';
import { db, runMigrations } from '../../migrations/run-migrations';
import { getLocalFileId } from './get-local-file-id';
import { setLocalFileIds } from './set-local-file-ids';

describe('get-local-file-id', () => {
  beforeAll(() => {
    runMigrations();
  });

  afterAll(() => {
    db.close();
  });

  beforeEach(() => {
    db.exec('DELETE FROM local_file_id');
  });

  it('should return the row of the file id in its sync root', () => {
    // Given
    const row = { rootUuid: 'rootUuid', fileId: '1', itemType: 'file' as const, uuid: 'uuid' };
    setLocalFileIds({ rows: [row] });
    // When
    const { data } = getLocalFileId({ rootUuid: 'rootUuid', fileId: '1' });
    // Then
    expect(data).toStrictEqual(row);
  });

  it('should return undefined when the file id is not stored', () => {
    // When
    const { data, error } = getLocalFileId({ rootUuid: 'rootUuid', fileId: '1' });
    // Then
    expect(data).toBeUndefined();
    expect(error).toBeUndefined();
  });

  it('should return UNKNOWN when error is thrown', () => {
    // When
    const { error } = getLocalFileId({ rootUuid: (() => null) as any, fileId: '1' });
    // Then
    expect(error?.code).toBe('UNKNOWN');
    call(loggerMock.error).toMatchObject({ msg: 'Error getting local file id' });
  });

  it('should return INVALID_ROW when the row is not valid', () => {
    // Given
    partialSpyOn(db, 'prepare').mockReturnValueOnce({ get: () => ({ fileId: 1 }) } as any);
    // When
    const { error } = getLocalFileId({ rootUuid: 'rootUuid', fileId: '1' });
    // Then
    expect(error?.code).toBe('INVALID_ROW');
    call(loggerMock.error).toMatchObject({ msg: 'Invalid local file id' });
  });
});
