import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { abs } from '@/context/local/localFile/infrastructure/AbsolutePath';
import { fileSystem } from '@/infra/file-system/file-system.module';
import { StatError } from '@/infra/file-system/services/stat';
import { NodeWin } from '@/infra/node-win/node-win.module';
import { GetFileInfoError } from '@/infra/node-win/services/get-file-info';
import { loggerMock } from '@/tests/vitest/mocks.helper.test';
import { call, calls, mockProps, partialSpyOn } from '@/tests/vitest/utils.helper.test';
import { FileId } from '../file-ids.types';
import * as recordFileId from './record-file-id';
import { recordFileIdFromPath } from './record-file-id-from-path';

describe('record-file-id-from-path', () => {
  const getFileInfoMock = partialSpyOn(NodeWin, 'getFileInfo');
  const getFolderInfoMock = partialSpyOn(NodeWin, 'getFolderInfo');
  const statMock = partialSpyOn(fileSystem, 'stat');
  const recordFileIdMock = partialSpyOn(recordFileId, 'recordFileId');

  const path = abs('/root/file');
  const fileEntry = { type: 'file' as const, uuid: 'fileUuid' as FileUuid };
  let props: Parameters<typeof recordFileIdFromPath>[0];

  beforeEach(() => {
    props = mockProps<typeof recordFileIdFromPath>({ ctx: { logger: loggerMock }, path, entry: fileEntry });
    getFileInfoMock.mockResolvedValue({ data: { uuid: 'fileUuid' as FileUuid } });
    statMock.mockResolvedValue({ data: { ino: 123 } });
    recordFileIdMock.mockReturnValue(Result.ok('123' as FileId));
  });

  it('should record the file id of the placeholder on disk', async () => {
    // When
    await recordFileIdFromPath(props);
    // Then
    call(statMock).toStrictEqual({ absolutePath: path });
    call(recordFileIdMock).toStrictEqual({ ctx: props.ctx, value: 123, entry: fileEntry });
  });

  it('should read a folder placeholder as a folder', async () => {
    // Given
    props.entry = { type: 'folder', uuid: 'folderUuid' as FolderUuid };
    getFolderInfoMock.mockResolvedValue({ data: { uuid: 'folderUuid' as FolderUuid } });
    // When
    await recordFileIdFromPath(props);
    // Then
    calls(getFileInfoMock).toHaveLength(0);
    call(recordFileIdMock).toMatchObject({ value: 123, entry: { type: 'folder', uuid: 'folderUuid' } });
  });

  it('should not record anything when the path belongs to another item', async () => {
    // Given
    getFileInfoMock.mockResolvedValue({ data: { uuid: 'otherUuid' as FileUuid } });
    // When
    const result = await recordFileIdFromPath(props);
    // Then
    expect(Result.isError(result)).toBe(true);
    calls(statMock).toHaveLength(0);
    calls(recordFileIdMock).toHaveLength(0);
    call(loggerMock.warn).toMatchObject({ msg: 'Could not record file id', path, uuid: 'fileUuid' });
  });

  it('should return the error when the path is not a placeholder', async () => {
    // Given
    const error = new GetFileInfoError('NOT_A_PLACEHOLDER');
    getFileInfoMock.mockResolvedValue({ error });
    // When
    const result = await recordFileIdFromPath(props);
    // Then
    expect(result).toStrictEqual(Result.err(error));
    calls(recordFileIdMock).toHaveLength(0);
  });

  it('should return the error when the path cannot be stat', async () => {
    // Given
    const error = new StatError('NON_EXISTS');
    statMock.mockResolvedValue({ error });
    // When
    const result = await recordFileIdFromPath(props);
    // Then
    expect(result).toStrictEqual(Result.err(error));
    calls(recordFileIdMock).toHaveLength(0);
  });

  it('should return the error when the file id is not valid', async () => {
    // Given
    const error = new Error('Invalid file id: 0');
    recordFileIdMock.mockReturnValue(Result.err(error));
    // When
    const result = await recordFileIdFromPath(props);
    // Then
    expect(result).toStrictEqual(Result.err(error));
    call(loggerMock.warn).toMatchObject({ error });
  });
});
