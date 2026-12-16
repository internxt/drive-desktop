import { loggerMock } from '@/tests/vitest/mocks.helper.test';
import { call, partialSpyOn } from '@/tests/vitest/utils.helper.test';
import { db, runMigrations } from '../../migrations/run-migrations';
import { getLocalFileIdsPage } from './get-local-file-ids-page';
import { setLocalFileIds } from './set-local-file-ids';

describe('get-local-file-ids-page', () => {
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
        { rootUuid: 'rootUuid', fileId: '3', itemType: 'file', uuid: 'uuid3' },
        { rootUuid: 'rootUuid', fileId: '1', itemType: 'file', uuid: 'uuid1' },
        { rootUuid: 'rootUuid', fileId: '2', itemType: 'file', uuid: 'uuid2' },
        { rootUuid: 'otherRootUuid', fileId: '4', itemType: 'file', uuid: 'uuid4' },
      ],
    });
  });

  it('should return the file ids of the sync root in order, after the given one and up to the limit', () => {
    // When
    const first = getLocalFileIdsPage({ rootUuid: 'rootUuid', afterFileId: '', limit: 2 });
    const second = getLocalFileIdsPage({ rootUuid: 'rootUuid', afterFileId: '2', limit: 2 });
    // Then
    expect(first.data).toStrictEqual(['1', '2']);
    expect(second.data).toStrictEqual(['3']);
  });

  it('should return UNKNOWN when error is thrown', () => {
    // When
    const { error } = getLocalFileIdsPage({ rootUuid: (() => null) as any, afterFileId: '', limit: 2 });
    // Then
    expect(error?.code).toBe('UNKNOWN');
    call(loggerMock.error).toMatchObject({ msg: 'Error getting local file ids page' });
  });

  it('should return INVALID_ROW when a row is not valid', () => {
    // Given
    partialSpyOn(db, 'prepare').mockReturnValueOnce({ all: () => [{ fileId: 1 }] } as any);
    // When
    const { error } = getLocalFileIdsPage({ rootUuid: 'rootUuid', afterFileId: '', limit: 2 });
    // Then
    expect(error?.code).toBe('INVALID_ROW');
    call(loggerMock.error).toMatchObject({ msg: 'Invalid local file ids page' });
  });
});
