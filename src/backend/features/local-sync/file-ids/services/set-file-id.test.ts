import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { FileId } from '../file-ids.types';
import { clearFileIds } from './clear-file-ids';
import { getFileId } from './get-file-id';
import { setFileId } from './set-file-id';

describe('set-file-id', () => {
  const ctx = { workspaceId: 'workspaceId' };
  const fileId = '1' as FileId;

  beforeEach(() => {
    clearFileIds({});
  });

  it('should store the entry of a file id', () => {
    // Given
    const entry = { type: 'file' as const, uuid: 'fileUuid' as FileUuid };
    // When
    setFileId({ ctx, fileId, entry });
    // Then
    expect(getFileId({ ctx, fileId })).toStrictEqual(entry);
  });

  it('should replace the entry when the file id is already stored', () => {
    // Given
    setFileId({ ctx, fileId, entry: { type: 'file', uuid: 'fileUuid' as FileUuid } });
    const entry = { type: 'folder' as const, uuid: 'folderUuid' as FolderUuid };
    // When
    setFileId({ ctx, fileId, entry });
    // Then
    expect(getFileId({ ctx, fileId })).toStrictEqual(entry);
  });

  it('should keep the entries of each workspace apart', () => {
    // Given
    const entry = { type: 'file' as const, uuid: 'fileUuid' as FileUuid };
    // When
    setFileId({ ctx, fileId, entry });
    // Then
    expect(getFileId({ ctx: { workspaceId: 'other' }, fileId })).toBeUndefined();
  });
});
