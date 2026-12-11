import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { FileId } from '../file-ids.types';
import { clearFileIds } from './clear-file-ids';
import { getFileId } from './get-file-id';
import { setFileId } from './set-file-id';

describe('get-file-id', () => {
  const ctx = { workspaceId: 'workspaceId' };

  beforeEach(() => {
    clearFileIds({});
    setFileId({ ctx, fileId: '1' as FileId, entry: { type: 'file', uuid: 'fileUuid' as FileUuid } });
  });

  it('should return the entry of a known file id', () => {
    // When
    const entry = getFileId({ ctx, fileId: '1' as FileId });
    // Then
    expect(entry).toStrictEqual({ type: 'file', uuid: 'fileUuid' });
  });

  it('should return undefined for an unknown file id', () => {
    // When
    const entry = getFileId({ ctx, fileId: '2' as FileId });
    // Then
    expect(entry).toBeUndefined();
  });

  it('should return undefined for an unknown workspace', () => {
    // When
    const entry = getFileId({ ctx: { workspaceId: 'other' }, fileId: '1' as FileId });
    // Then
    expect(entry).toBeUndefined();
  });
});
