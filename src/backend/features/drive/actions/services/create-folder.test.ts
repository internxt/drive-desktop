import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { LocalSync } from '@/backend/features';
import { Sync } from '@/backend/features/sync';
import { abs } from '@/context/local/localFile/infrastructure/AbsolutePath';
import { Addon } from '@/node-win/addon-wrapper';
import { call, calls, mockProps, partialSpyOn } from '@/tests/vitest/utils.helper.test';
import { createFolder } from './create-folder';
import * as createPendingItems from './create-pending-items';

describe('create-folder', () => {
  const createFolderMock = partialSpyOn(Sync.Actions, 'createFolder');
  const convertToPlaceholderMock = partialSpyOn(Addon, 'convertToPlaceholder');
  const createPendingItemsMock = partialSpyOn(createPendingItems, 'createPendingItems');
  const recordFileIdFromPathMock = partialSpyOn(LocalSync.FileIds, 'recordFileIdFromPath');

  const path = abs('/folder');
  const props = mockProps<typeof createFolder>({ path });

  it('should not convert to placeholder if folder creation fails', async () => {
    // Given
    createFolderMock.mockResolvedValue(undefined);
    // When
    await createFolder(props);
    // Then
    calls(convertToPlaceholderMock).toHaveLength(0);
  });

  it('should convert to placeholder if folder creation success', async () => {
    // Given
    createFolderMock.mockResolvedValue({ uuid: 'uuid' as FolderUuid });
    // When
    await createFolder(props);
    // Then
    call(convertToPlaceholderMock).toMatchObject({ path, placeholderId: 'FOLDER:uuid' });
    call(recordFileIdFromPathMock).toMatchObject({ path, entry: { type: 'folder', uuid: 'uuid' } });
  });

  it('should create pending children after folder creation by default', async () => {
    // Given
    createFolderMock.mockResolvedValue({ uuid: 'uuid' as FolderUuid });
    // When
    await createFolder(props);
    // Then
    call(createPendingItemsMock).toMatchObject({ parentPath: path, parentUuid: 'uuid' });
  });

  it('should not create pending children when createPendingChildren is false', async () => {
    // Given
    createFolderMock.mockResolvedValue({ uuid: 'uuid' as FolderUuid });

    // When
    await createFolder({ ...props, createPendingChildren: false });

    // Then
    calls(createPendingItemsMock).toHaveLength(0);
  });
});
