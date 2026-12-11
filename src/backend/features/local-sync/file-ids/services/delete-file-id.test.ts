import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { FileId } from '../file-ids.types';
import { clearFileIds } from './clear-file-ids';
import { deleteFileId } from './delete-file-id';
import { getFileId } from './get-file-id';
import { setFileId } from './set-file-id';

describe('delete-file-id', () => {
  const ctx = { workspaceId: 'workspaceId' };

  beforeEach(() => {
    clearFileIds({});
    setFileId({ ctx, fileId: '1' as FileId, entry: { type: 'file', uuid: 'fileUuid1' as FileUuid } });
    setFileId({ ctx, fileId: '2' as FileId, entry: { type: 'file', uuid: 'fileUuid2' as FileUuid } });
  });

  it('should remove only the given file id', () => {
    // When
    deleteFileId({ ctx, fileId: '1' as FileId });
    // Then
    expect(getFileId({ ctx, fileId: '1' as FileId })).toBeUndefined();
    expect(getFileId({ ctx, fileId: '2' as FileId })).toStrictEqual({ type: 'file', uuid: 'fileUuid2' });
  });

  it('should do nothing for an unknown workspace', () => {
    // When
    deleteFileId({ ctx: { workspaceId: 'other' }, fileId: '1' as FileId });
    // Then
    expect(getFileId({ ctx, fileId: '1' as FileId })).toStrictEqual({ type: 'file', uuid: 'fileUuid1' });
  });
});
