import { loggerMock } from '@/tests/vitest/mocks.helper.test';
import { call } from '@/tests/vitest/utils.helper.test';
import { db, runMigrations } from '../../migrations/run-migrations';
import { getLocalFileId } from './get-local-file-id';
import { setLocalFileIds } from './set-local-file-ids';

describe('set-local-file-ids', () => {
  beforeAll(() => {
    runMigrations();
  });

  afterAll(() => {
    db.close();
  });

  beforeEach(() => {
    db.exec('DELETE FROM local_file_id');
  });

  it('should insert new rows and update the item of an existing file id', () => {
    // Given
    setLocalFileIds({ rows: [{ rootUuid: 'rootUuid', fileId: '1', itemType: 'file', uuid: 'oldUuid' }] });
    // When
    const result = setLocalFileIds({
      rows: [
        { rootUuid: 'rootUuid', fileId: '1', itemType: 'folder', uuid: 'newUuid' },
        { rootUuid: 'rootUuid', fileId: '2', itemType: 'file', uuid: 'uuid2' },
      ],
    });
    // Then
    expect(result.error).toBeUndefined();
    expect(getLocalFileId({ rootUuid: 'rootUuid', fileId: '1' }).data).toMatchObject({ itemType: 'folder', uuid: 'newUuid' });
    expect(getLocalFileId({ rootUuid: 'rootUuid', fileId: '2' }).data).toMatchObject({ itemType: 'file', uuid: 'uuid2' });
  });

  it('should write nothing when one row fails', () => {
    // When
    const { error } = setLocalFileIds({
      rows: [
        { rootUuid: 'rootUuid', fileId: '1', itemType: 'file', uuid: 'uuid1' },
        { rootUuid: 'rootUuid', fileId: '2', itemType: 'other' as any, uuid: 'uuid2' },
      ],
    });
    // Then
    expect(error?.code).toBe('UNKNOWN');
    expect(getLocalFileId({ rootUuid: 'rootUuid', fileId: '1' }).data).toBeUndefined();
    call(loggerMock.error).toMatchObject({ msg: 'Error setting local file ids', count: 2 });
  });
});
