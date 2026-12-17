import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { LocalSync } from '@/backend/features';
import { abs } from '@/context/local/localFile/infrastructure/AbsolutePath';
import { StatError } from '@/infra/file-system/services/stat';
import * as statReaddir from '@/infra/file-system/services/stat-readdir';
import { NodeWin } from '@/infra/node-win/node-win.module';
import { loggerMock } from '@/tests/vitest/mocks.helper.test';
import { call, calls, mockProps, partialSpyOn } from '@/tests/vitest/utils.helper.test';
import { loadInMemoryPaths } from './load-in-memory-paths';

describe('load-in-memory-paths', () => {
  const statReaddirMock = partialSpyOn(statReaddir, 'statReaddir');
  const getFolderInfoMock = partialSpyOn(NodeWin, 'getFolderInfo');
  const getFileInfoMock = partialSpyOn(NodeWin, 'getFileInfo');
  const addToFileIdsWalkMock = partialSpyOn(LocalSync.FileIds, 'addToFileIdsWalk');
  const flushFileIdsWalkMock = partialSpyOn(LocalSync.FileIds, 'flushFileIdsWalk');
  const rootUuid = 'rootUuid' as FolderUuid;

  const props = mockProps<typeof loadInMemoryPaths>({
    ctx: { workspaceId: 'workspaceId', rootPath: abs('/root'), rootUuid, abortController: new AbortController() },
  });

  it('should iterate through folders and retrieve all files and folders with uuid', async () => {
    // Given
    statReaddirMock
      .mockResolvedValueOnce({
        files: [{ path: abs('/file1') }, { path: abs('/file2'), stats: {} }],
        folders: [
          { path: abs('/folder1'), stats: {} },
          { path: abs('/folder2'), stats: {} },
        ],
      })
      .mockResolvedValueOnce({
        files: [{ path: abs('/file3'), stats: {} }],
        folders: [],
      });

    getFolderInfoMock.mockResolvedValueOnce({ data: { uuid: 'folderUuid' as FolderUuid, fileId: 11n } }).mockResolvedValueOnce({});
    getFileInfoMock
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ data: { uuid: 'fileUuid2' as FileUuid } })
      .mockResolvedValueOnce({ data: { uuid: 'fileUuid3' as FileUuid } });
    // When
    const { files, folders } = await loadInMemoryPaths(props);
    // Then
    expect(folders).toStrictEqual(new Map([['folderUuid', { path: '/folder1', parentUuid: rootUuid }]]));
    calls(addToFileIdsWalkMock).toMatchObject([
      { entry: { type: 'file', uuid: 'fileUuid2' } },
      { value: 11n, entry: { type: 'folder', uuid: 'folderUuid' } },
      { entry: { type: 'file', uuid: 'fileUuid3' } },
    ]);
    call(flushFileIdsWalkMock).toStrictEqual({ walk: { rootUuid, rows: [] } });

    expect(files).toMatchObject(
      new Map([
        ['fileUuid2', { path: '/file2' }],
        ['fileUuid3', { path: '/file3' }],
      ]),
    );
  });

  it('should keep nested parent uuids and skip folders without placeholder', async () => {
    // Given
    statReaddirMock
      .mockResolvedValueOnce({
        files: [],
        folders: [
          { path: abs('/folderA'), stats: {} },
          { path: abs('/folderSkipped'), stats: {} },
        ],
      })
      .mockResolvedValueOnce({
        files: [],
        folders: [{ path: abs('/folderA/folderB'), stats: {} }],
      })
      .mockResolvedValueOnce({
        files: [{ path: abs('/folderA/folderB/fileB'), stats: { mtimeMs: 1, size: 2 } }],
        folders: [],
      });

    getFolderInfoMock
      .mockResolvedValueOnce({ data: { uuid: 'folderAUuid' as FolderUuid, fileId: 21n } })
      .mockResolvedValueOnce({ data: { uuid: 'folderBUuid' as FolderUuid, fileId: 23n } })
      .mockResolvedValueOnce({});

    getFileInfoMock.mockResolvedValueOnce({
      data: { uuid: 'fileBUuid' as FileUuid, onDiskSize: 3, pinState: 4, fileId: 24n },
    });

    // When
    const { files, folders } = await loadInMemoryPaths(props);

    // Then
    expect(statReaddirMock).toHaveBeenCalledTimes(3);
    calls(addToFileIdsWalkMock).toMatchObject([
      { value: 21n, entry: { type: 'folder', uuid: 'folderAUuid' } },
      { value: 23n, entry: { type: 'folder', uuid: 'folderBUuid' } },
      { value: 24n, entry: { type: 'file', uuid: 'fileBUuid' } },
    ]);
    expect(statReaddirMock).not.toHaveBeenCalledWith(expect.objectContaining({ folder: abs('/folderSkipped') }));
    expect(folders).toStrictEqual(
      new Map([
        ['folderAUuid', { path: '/folderA', parentUuid: rootUuid }],
        ['folderBUuid', { path: '/folderA/folderB', parentUuid: 'folderAUuid' }],
      ]),
    );

    expect(files).toStrictEqual(
      new Map([
        [
          'fileBUuid',
          {
            path: '/folderA/folderB/fileB',
            parentUuid: 'folderBUuid',
            mtimeMs: 1,
            size: 2,
            onDiskSize: 3,
            pinState: 4,
          },
        ],
      ]),
    );
  });

  it('should log items that cannot be stat', async () => {
    // Given
    const error = new StatError('UNKNOWN');
    statReaddirMock.mockImplementationOnce(({ onError }) => {
      onError?.({ path: abs('/root/electron.asar'), error });
      return Promise.resolve({ files: [], folders: [] });
    });
    // When
    await loadInMemoryPaths(props);
    // Then
    call(loggerMock.error).toStrictEqual({ msg: 'Error getting item stats', path: '/root/electron.asar', error });
  });
});
