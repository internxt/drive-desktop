import * as issues from '@/apps/main/background-processes/issues';
import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { addUnreconciledFolder, removeUnreconciledFolder } from '@/backend/features/remote-sync/unreconciled-folders';
import { abs } from '@/context/local/localFile/infrastructure/AbsolutePath';
import * as ipcMain from '@/infra/drive-server-wip/out/ipc-main';
import { SqliteError } from '@/infra/sqlite/services/common/sqlite-error';
import { SqliteModule } from '@/infra/sqlite/sqlite.module';
import { loggerMock } from '@/tests/vitest/mocks.helper.test';
import { call, calls, partialSpyOn, TestProps } from '@/tests/vitest/utils.helper.test';
import { onUnlink } from './on-unlink';

describe('on-unlink', () => {
  const getFileByUuidMock = partialSpyOn(SqliteModule.FileModule, 'getByUuid');
  const getFolderByUuidMock = partialSpyOn(SqliteModule.FolderModule, 'getByUuid');
  const deleteFileByUuidMock = partialSpyOn(ipcMain, 'deleteFileByUuid');
  const deleteFolderByUuidMock = partialSpyOn(ipcMain, 'deleteFolderByUuid');
  const isBeingPreservedMock = partialSpyOn(SqliteModule.RecoverySyncModule, 'isBeingPreserved');
  const removeUploadIssuesMock = partialSpyOn(issues, 'removeUploadIssues');
  const getLocalFileIdMock = partialSpyOn(SqliteModule.LocalFileIdModule, 'getLocalFileId');
  const deleteLocalFileIdsMock = partialSpyOn(SqliteModule.LocalFileIdModule, 'deleteLocalFileIds');

  const ctx = { workspaceId: '', rootUuid: 'rootUuid' as FolderUuid, logger: loggerMock };
  const fileId = '123';

  function storeRow(itemType: 'file' | 'folder') {
    getLocalFileIdMock.mockImplementation((props) => ({
      data: props.fileId === fileId ? { rootUuid: 'rootUuid', fileId, itemType, uuid: 'uuid' } : undefined,
    }));
  }

  let props: TestProps<typeof onUnlink>;

  beforeEach(() => {
    getFileByUuidMock.mockReturnValue({ data: { uuid: 'uuid' as FileUuid, name: 'file.txt', parentUuid: 'parentUuid', status: 'EXISTS' } });
    isBeingPreservedMock.mockReturnValue({ data: false });
    storeRow('file');

    props = {
      ctx,
      path: abs('/parent/file.txt'),
      type: 'file',
      internalId: 123n,
    };
  });

  it('should remove the upload issues of a file that is not a placeholder', async () => {
    // Given
    getFolderInfoMock.mockResolvedValue({ error: new Error() });
    // When
    await onUnlink(props as any);
    // Then
    call(removeUploadIssuesMock).toStrictEqual({ path: props.path });
  });

  it('should skip if cannot retrieve parent uuid but forget the file id', async () => {
    // Given
    getFolderInfoMock.mockResolvedValue({ error: new Error() });
    // When
    await onUnlink(props as any);
    // Then
    calls(deleteFileByUuidMock).toHaveLength(0);
    call(deleteLocalFileIdsMock).toStrictEqual({ rootUuid: 'rootUuid', fileIds: [fileId] });
  });

  it('should unlink the file mapped to the file id and forget the file id', async () => {
    // When
    await onUnlink(props as any);
    // Then
    call(getFileByUuidMock).toStrictEqual({ uuid: 'uuid' });
    call(isBeingPreservedMock).toStrictEqual({ rootUuid: 'rootUuid', itemType: 'file', uuid: 'uuid' });
    call(deleteFileByUuidMock).toMatchObject({ path: '/parent/file.txt', uuid: 'uuid' });
    call(getLocalFileIdMock).toStrictEqual({ rootUuid: 'rootUuid', fileId });
    call(deleteLocalFileIdsMock).toStrictEqual({ rootUuid: 'rootUuid', fileIds: [fileId] });
  });

  it('should skip an unknown file id', async () => {
    // Given
    props.internalId = 456n;
    // When
    await onUnlink(props as any);
    // Then
    calls(getFileByUuidMock).toHaveLength(0);
    calls(deleteFileByUuidMock).toHaveLength(0);
    call(loggerMock.debug).toMatchObject({ msg: 'Unlink skipped, unknown file id', internalId: 456n });
  });

  it('should skip an invalid file id', async () => {
    // Given
    props.internalId = 0n;
    // When
    await onUnlink(props as any);
    // Then
    calls(deleteFileByUuidMock).toHaveLength(0);
    call(loggerMock.debug).toMatchObject({ msg: 'Unlink skipped, unknown file id' });
  });

  it('should skip when the file id belongs to an item of another type', async () => {
    // Given
    props.type = 'folder';
    // When
    await onUnlink(props as any);
    // Then
    calls(deleteFolderByUuidMock).toHaveLength(0);
    calls(deleteFileByUuidMock).toHaveLength(0);
    call(loggerMock.debug).toMatchObject({ msg: 'Unlink skipped, unknown file id' });
  });

  it('should skip a file that is already trashed, so the item that replaced it from the web stays', async () => {
    // Given
    getFileByUuidMock.mockReturnValue({
      data: { uuid: 'uuid' as FileUuid, name: 'file.txt', parentUuid: 'parentUuid', status: 'TRASHED' },
    });
    // When
    await onUnlink(props as any);
    // Then
    calls(deleteFileByUuidMock).toHaveLength(0);
  });

  it('should skip a file that is not in sqlite', async () => {
    // Given
    getFileByUuidMock.mockReturnValue({ error: new SqliteError('NOT_FOUND') });
    // When
    await onUnlink(props as any);
    // Then
    calls(deleteFileByUuidMock).toHaveLength(0);
  });

  it('should skip a file that recovery sync is preserving', async () => {
    // Given
    isBeingPreservedMock.mockReturnValue({ data: true });
    // When
    await onUnlink(props as any);
    // Then
    calls(deleteFileByUuidMock).toHaveLength(0);
    call(loggerMock.debug).toMatchObject({ msg: 'Unlink skipped, item is being preserved by recovery sync' });
  });

  it('should skip the file when it cannot check whether recovery sync is preserving it', async () => {
    // Given
    isBeingPreservedMock.mockReturnValue({ error: new SqliteError('UNKNOWN') });
    // When
    await onUnlink(props as any);
    // Then
    calls(deleteFileByUuidMock).toHaveLength(0);
  });

  describe('what happens for folder', () => {
    beforeEach(() => {
      storeRow('folder');
      getFolderByUuidMock.mockReturnValue({
        data: { uuid: 'uuid' as FolderUuid, name: 'folder', parentUuid: 'parentUuid', status: 'EXISTS' },
      });
      props.path = abs('/parent/folder');
      props.type = 'folder';
    });

    it('should unlink the folder mapped to the file id', async () => {
      // When
      await onUnlink(props as any);
      // Then
      call(getFolderByUuidMock).toStrictEqual({ uuid: 'uuid' });
      call(deleteFolderByUuidMock).toMatchObject({ path: '/parent/folder', uuid: 'uuid' });
    });

    it('should skip a folder that recovery sync is preserving', async () => {
      // Given
      isBeingPreservedMock.mockReturnValue({ data: true });
      // When
      await onUnlink(props as any);
      // Then
      call(isBeingPreservedMock).toStrictEqual({ rootUuid: 'rootUuid', itemType: 'folder', uuid: 'uuid' });
      calls(deleteFolderByUuidMock).toHaveLength(0);
    });
  });

  describe('when the item is inside a folder that we could not reconcile', () => {
    const folderUuid = 'unreconciledUuid' as FolderUuid;

    beforeEach(() => {
      addUnreconciledFolder({ uuid: folderUuid, path: abs('/parent') });
    });

    afterEach(() => {
      removeUnreconciledFolder({ uuid: folderUuid });
    });

    it('should not propagate the deletion to the server', async () => {
      // When
      await onUnlink(props as any);
      // Then
      calls(deleteFileByUuidMock).toHaveLength(0);
    });

    it('should propagate the deletion once the folder is reconciled again', async () => {
      // Given
      removeUnreconciledFolder({ uuid: folderUuid });
      // When
      await onUnlink(props as any);
      // Then
      calls(deleteFileByUuidMock).toHaveLength(1);
    });
  });
});
