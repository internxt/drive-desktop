import * as issues from '@/apps/main/background-processes/issues';
import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { Drive } from '@/backend/features/drive';
import { abs } from '@/context/local/localFile/infrastructure/AbsolutePath';
import { SqliteModule } from '@/infra/sqlite/sqlite.module';
import { call, calls, mockProps, partialSpyOn } from '@/tests/vitest/utils.helper.test';
import { moveFolder } from './move-folder';
import * as moveItemModule from './move-item';

describe('move-folder', () => {
  const getByUuidMock = partialSpyOn(SqliteModule.FolderModule, 'getByUuid');
  const moveItemMock = partialSpyOn(moveItemModule, 'moveItem');
  const createPendingItemsMock = partialSpyOn(Drive.Actions, 'createPendingItems');
  const removeUploadIssuesMock = partialSpyOn(issues, 'removeUploadIssues');

  let props: Parameters<typeof moveFolder>[0];

  beforeEach(() => {
    props = mockProps<typeof moveFolder>({ path: abs('/new/folder'), uuid: 'uuid' as FolderUuid });
  });

  it('should move if folder exists', async () => {
    // Given
    getByUuidMock.mockResolvedValue({ data: {} });
    // When
    await moveFolder(props);
    // Then
    call(moveItemMock).toMatchObject({ type: 'folder' });
  });

  it('should create the pending items inside the folder after moving it', async () => {
    // Given
    getByUuidMock.mockResolvedValue({ data: {} });
    moveItemMock.mockResolvedValue('move');
    // When
    await moveFolder(props);
    // Then
    call(createPendingItemsMock).toMatchObject({ parentPath: '/new/folder', parentUuid: 'uuid', isFirstExecution: false });
  });

  it('should remove the upload issues left on the old paths after moving the folder', async () => {
    // Given
    getByUuidMock.mockResolvedValue({ data: {} });
    moveItemMock.mockResolvedValue('rename');
    // When
    await moveFolder(props);
    // Then
    call(removeUploadIssuesMock).toStrictEqual({ path: '/new/folder' });
  });

  it('should not create the pending items if the folder was neither moved nor renamed', async () => {
    // Given
    getByUuidMock.mockResolvedValue({ data: {} });
    moveItemMock.mockResolvedValue(undefined);
    // When
    await moveFolder(props);
    // Then
    calls(createPendingItemsMock).toHaveLength(0);
    calls(removeUploadIssuesMock).toHaveLength(0);
  });

  it('should throw error if folder does not exist', async () => {
    // Given
    getByUuidMock.mockResolvedValue({ error: new Error() });
    // When
    await moveFolder(props);
    // Then
    calls(moveItemMock).toHaveLength(0);
    calls(createPendingItemsMock).toHaveLength(0);
    calls(removeUploadIssuesMock).toHaveLength(0);
  });
});
