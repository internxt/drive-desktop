import { loggerMock } from '@/tests/vitest/mocks.helper.test';
import { call } from '@/tests/vitest/utils.helper.test';
import { db, runMigrations } from '../../migrations/run-migrations';
import { deleteLocalFileIds } from './delete-local-file-ids';
import { getLocalFileId } from './get-local-file-id';
import { setLocalFileIds } from './set-local-file-ids';

describe('delete-local-file-ids', () => {
  beforeAll(() => {
    runMigrations();
  });

  afterAll(() => {
    db.close();
  });

  beforeEach(() => {
    db.exec('DELETE FROM local_file_id');
    setLocalFileIds({
      rows: [
        { rootUuid: 'rootUuid', fileId: '1', itemType: 'file', uuid: 'uuid1' },
        { rootUuid: 'rootUuid', fileId: '2', itemType: 'file', uuid: 'uuid2' },
        { rootUuid: 'otherRootUuid', fileId: '1', itemType: 'file', uuid: 'uuid3' },
      ],
    });
  });

  it('should delete only the given file ids of the given sync root', () => {
    // When
    const result = deleteLocalFileIds({ rootUuid: 'rootUuid', fileIds: ['1'] });
    // Then
    expect(result.error).toBeUndefined();
    expect(getLocalFileId({ rootUuid: 'rootUuid', fileId: '1' }).data).toBeUndefined();
    expect(getLocalFileId({ rootUuid: 'rootUuid', fileId: '2' }).data).toBeDefined();
    expect(getLocalFileId({ rootUuid: 'otherRootUuid', fileId: '1' }).data).toBeDefined();
  });

  it('should return UNKNOWN when error is thrown', () => {
    // When
    const { error } = deleteLocalFileIds({ rootUuid: (() => null) as any, fileIds: ['1'] });
    // Then
    expect(error?.code).toBe('UNKNOWN');
    call(loggerMock.error).toMatchObject({ msg: 'Error deleting local file ids', count: 1 });
  });
});
