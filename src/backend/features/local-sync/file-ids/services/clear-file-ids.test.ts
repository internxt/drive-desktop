import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { FileId } from '../file-ids.types';
import { clearFileIds } from './clear-file-ids';
import { getFileId } from './get-file-id';
import { setFileId } from './set-file-id';

describe('clear-file-ids', () => {
  const ctx1 = { workspaceId: 'workspaceId1' };
  const ctx2 = { workspaceId: 'workspaceId2' };
  const fileId = '1' as FileId;

  beforeEach(() => {
    clearFileIds({});
    setFileId({ ctx: ctx1, fileId, entry: { type: 'file', uuid: 'fileUuid1' as FileUuid } });
    setFileId({ ctx: ctx2, fileId, entry: { type: 'file', uuid: 'fileUuid2' as FileUuid } });
  });

  it('should clear only the given workspace', () => {
    // When
    clearFileIds({ workspaceId: ctx1.workspaceId });
    // Then
    expect(getFileId({ ctx: ctx1, fileId })).toBeUndefined();
    expect(getFileId({ ctx: ctx2, fileId })).toStrictEqual({ type: 'file', uuid: 'fileUuid2' });
  });

  it('should clear every workspace when none is given', () => {
    // When
    clearFileIds({});
    // Then
    expect(getFileId({ ctx: ctx1, fileId })).toBeUndefined();
    expect(getFileId({ ctx: ctx2, fileId })).toBeUndefined();
  });
});
