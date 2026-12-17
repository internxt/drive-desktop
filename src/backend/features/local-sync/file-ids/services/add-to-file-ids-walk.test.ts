import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { call, calls, partialSpyOn } from '@/tests/vitest/utils.helper.test';
import { FILE_IDS_BATCH_SIZE } from '../constants';
import { FileIdsWalk } from '../file-ids.types';
import { addToFileIdsWalk } from './add-to-file-ids-walk';
import * as flushFileIdsWalk from './flush-file-ids-walk';

describe('add-to-file-ids-walk', () => {
  const flushFileIdsWalkMock = partialSpyOn(flushFileIdsWalk, 'flushFileIdsWalk');
  const entry = { type: 'file' as const, uuid: 'fileUuid' as FileUuid };
  let walk: FileIdsWalk;

  beforeEach(() => {
    walk = { rootUuid: 'rootUuid', rows: [] };
  });

  it('should keep the row of a valid file id until the batch is full', () => {
    // When
    addToFileIdsWalk({ walk, value: 123n, entry });
    // Then
    expect(walk.rows).toStrictEqual([{ rootUuid: 'rootUuid', fileId: '123', itemType: 'file', uuid: 'fileUuid' }]);
    calls(flushFileIdsWalkMock).toHaveLength(0);
  });

  it('should ignore a value that is not a valid file id', () => {
    // When
    addToFileIdsWalk({ walk, value: 0n, entry });
    // Then
    expect(walk.rows).toStrictEqual([]);
  });

  it('should write the batch when it is full', () => {
    // Given
    for (let i = 1; i < FILE_IDS_BATCH_SIZE; i++) addToFileIdsWalk({ walk, value: BigInt(i), entry });
    // When
    addToFileIdsWalk({ walk, value: BigInt(FILE_IDS_BATCH_SIZE), entry });
    // Then
    call(flushFileIdsWalkMock).toStrictEqual({ walk });
  });
});
