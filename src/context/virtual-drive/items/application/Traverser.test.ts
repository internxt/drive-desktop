import pLimit from 'p-limit';
import { calls, mockProps, partialSpyOn } from 'tests/vitest/utils.helper.test';
import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import * as deleteItemPlaceholder from '@/backend/features/remote-sync/file-explorer/delete-item-placeholder';
import * as updateFilePlaceholder from '@/backend/features/remote-sync/file-explorer/update-file-placeholder';
import * as updateFolderPlaceholder from '@/backend/features/remote-sync/file-explorer/update-folder-placeholder';
import { abs } from '@/context/local/localFile/infrastructure/AbsolutePath';
import { traverse } from './Traverser';

describe('traverse', () => {
  const deleteItemPlaceholderMock = partialSpyOn(deleteItemPlaceholder, 'deleteItemPlaceholder');
  const updateFilePlaceholderMock = partialSpyOn(updateFilePlaceholder, 'updateFilePlaceholder');
  const updateFolderPlaceholderMock = partialSpyOn(updateFolderPlaceholder, 'updateFolderPlaceholder');

  let props: Parameters<typeof traverse>[0];

  beforeEach(() => {
    props = mockProps<typeof traverse>({
      ctx: { abortController: new AbortController() },
      limit: pLimit(20),
      currentFolder: { absolutePath: abs('/drive'), uuid: 'root' as FolderUuid },
      fileExplorer: {},
      database: {
        files: [
          { parentUuid: 'root' as FolderUuid, name: 'deleted', status: 'DELETED' },
          { parentUuid: 'root' as FolderUuid, name: 'child1', status: 'EXISTS' },
          { parentUuid: 'parent1' as FolderUuid, name: 'trashed', status: 'TRASHED' },
          { parentUuid: 'parent1' as FolderUuid, name: 'child2', status: 'EXISTS' },
          { parentUuid: 'parent2' as FolderUuid, name: 'child3', status: 'EXISTS' },
        ],
        folders: [
          { parentUuid: 'root' as FolderUuid, name: 'deleted', status: 'DELETED' },
          { parentUuid: 'root' as FolderUuid, uuid: 'parent1' as FolderUuid, name: 'parent1', status: 'EXISTS' },
          { parentUuid: 'root' as FolderUuid, name: 'child1', status: 'EXISTS' },
          { parentUuid: 'parent1' as FolderUuid, uuid: 'parent2' as FolderUuid, name: 'parent2', status: 'EXISTS' },
          { parentUuid: 'parent1' as FolderUuid, name: 'trashed', status: 'TRASHED' },
          { parentUuid: 'parent1' as FolderUuid, name: 'child2', status: 'EXISTS' },
          { parentUuid: 'parent2' as FolderUuid, name: 'child3', status: 'EXISTS' },
        ],
      },
    });
  });

  it('should not include any child if first parent fails', async () => {
    // Given
    updateFolderPlaceholderMock.mockResolvedValue(false);
    // When
    await traverse(props);
    // Then
    calls(deleteItemPlaceholderMock).toMatchObject([
      { remote: { absolutePath: '/drive/deleted' }, type: 'file' },
      { remote: { absolutePath: '/drive/deleted' }, type: 'folder' },
    ]);

    calls(updateFolderPlaceholderMock).toMatchObject([
      { remote: { absolutePath: '/drive/parent1' } },
      { remote: { absolutePath: '/drive/child1' } },
    ]);

    calls(updateFilePlaceholderMock).toMatchObject([{ remote: { absolutePath: '/drive/child1' } }]);
  });

  it('should include some children if first parent succeed', async () => {
    // Given
    updateFolderPlaceholderMock.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    // When
    await traverse(props);
    // Then
    calls(deleteItemPlaceholderMock).toMatchObject([
      { remote: { absolutePath: '/drive/deleted' }, type: 'file' },
      { remote: { absolutePath: '/drive/deleted' }, type: 'folder' },
      { remote: { absolutePath: '/drive/parent1/trashed' }, type: 'file' },
      { remote: { absolutePath: '/drive/parent1/trashed' }, type: 'folder' },
    ]);

    calls(updateFolderPlaceholderMock).toMatchObject([
      { remote: { absolutePath: '/drive/parent1' } },
      { remote: { absolutePath: '/drive/parent1/parent2' } },
      { remote: { absolutePath: '/drive/parent1/child2' } },
      { remote: { absolutePath: '/drive/child1' } },
    ]);

    calls(updateFilePlaceholderMock).toMatchObject([
      { remote: { absolutePath: '/drive/child1' } },
      { remote: { absolutePath: '/drive/parent1/child2' } },
    ]);
  });

  it('should include all children if all parents succeed', async () => {
    // Given
    updateFolderPlaceholderMock.mockResolvedValue(true);
    // When
    await traverse(props);
    // Then
    calls(deleteItemPlaceholderMock).toMatchObject([
      { remote: { absolutePath: '/drive/deleted' }, type: 'file' },
      { remote: { absolutePath: '/drive/deleted' }, type: 'folder' },
      { remote: { absolutePath: '/drive/parent1/trashed' }, type: 'file' },
      { remote: { absolutePath: '/drive/parent1/trashed' }, type: 'folder' },
    ]);

    calls(updateFolderPlaceholderMock).toMatchObject([
      { remote: { absolutePath: '/drive/parent1' } },
      { remote: { absolutePath: '/drive/parent1/parent2' } },
      { remote: { absolutePath: '/drive/parent1/parent2/child3' } },
      { remote: { absolutePath: '/drive/parent1/child2' } },
      { remote: { absolutePath: '/drive/child1' } },
    ]);

    calls(updateFilePlaceholderMock).toMatchObject([
      { remote: { absolutePath: '/drive/child1' } },
      { remote: { absolutePath: '/drive/parent1/child2' } },
      { remote: { absolutePath: '/drive/parent1/parent2/child3' } },
    ]);
  });

  it('should delete the replaced item before creating the new one with the same name', async () => {
    // Given
    props = mockProps<typeof traverse>({
      ...props,
      database: {
        files: [
          { parentUuid: 'root' as FolderUuid, name: 'report', status: 'EXISTS' },
          { parentUuid: 'root' as FolderUuid, name: 'report', status: 'TRASHED' },
        ],
        folders: [
          { parentUuid: 'root' as FolderUuid, name: 'album', status: 'EXISTS' },
          { parentUuid: 'root' as FolderUuid, name: 'album', status: 'TRASHED' },
        ],
      },
    });
    updateFolderPlaceholderMock.mockResolvedValue(true);
    let releaseDelete = () => {};
    deleteItemPlaceholderMock.mockImplementationOnce(() => new Promise<void>((resolve) => (releaseDelete = resolve)));
    // When
    const promise = traverse(props);
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Then
    expect(updateFilePlaceholderMock).not.toHaveBeenCalled();
    releaseDelete();
    await promise;

    const [deleteFileOrder, deleteFolderOrder] = deleteItemPlaceholderMock.mock.invocationCallOrder;
    expect(deleteFileOrder).toBeLessThan(updateFilePlaceholderMock.mock.invocationCallOrder[0]);
    expect(deleteFolderOrder).toBeLessThan(updateFolderPlaceholderMock.mock.invocationCallOrder[0]);
  });
});
