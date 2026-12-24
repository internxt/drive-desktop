import { randomUUID } from 'node:crypto';
import trash from 'trash';
import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { abs } from '@/context/local/localFile/infrastructure/AbsolutePath';
import * as originalFs from '@/infra/file-system/original-fs';
import { NodeWin } from '@/infra/node-win/node-win.module';
import { Addon } from '@/node-win/addon-wrapper';
import { loggerFn, loggerMock } from '@/tests/vitest/mocks.helper.test';
import { call, calls, deepMocked, partialSpyOn, TestProps } from '@/tests/vitest/utils.helper.test';
import { deleteItemPlaceholder } from './delete-item-placeholder';

vi.mock(import('node:crypto'));
vi.mock(import('trash'));

describe('delete-item-placeholder', () => {
  const mkdirMock = partialSpyOn(originalFs, 'mkdir');
  const renameMock = partialSpyOn(originalFs, 'rename');
  const rmMock = partialSpyOn(originalFs, 'rm');
  const trashMock = deepMocked(trash);
  const randomUUIDMock = deepMocked(randomUUID);
  const getFirstNonPlaceholderMock = partialSpyOn(Addon, 'getFirstNonPlaceholder');
  const getFileInfoMock = partialSpyOn(NodeWin, 'getFileInfo');
  const getFolderInfoMock = partialSpyOn(NodeWin, 'getFolderInfo');

  const uuid = 'uuid' as FileUuid;
  const folderUuid = 'uuid' as FolderUuid;
  const localPath = abs('C://Users/user/InternxtDrive/item');
  const trashDir = String.raw`C:\.internxt-trash`;
  const trashPath = String.raw`C:\.internxt-trash\randomUUID`;

  let props: TestProps<typeof deleteItemPlaceholder>;

  beforeEach(() => {
    randomUUIDMock.mockReturnValue('randomUUID' as any);
    getFileInfoMock.mockResolvedValue({ data: { uuid } });
    getFolderInfoMock.mockResolvedValue({ data: { uuid: folderUuid } });
    props = {
      ctx: { logger: loggerMock },
      remote: { absolutePath: localPath, uuid },
      locals: new Map([[uuid, { path: localPath }]]),
      type: 'file',
    };
  });

  it('should skip if local item does not exist', async () => {
    // Given
    props.locals = new Map();
    // When
    await deleteItemPlaceholder(props as any);
    // Then
    calls(loggerFn).toHaveLength(0);
  });

  it('should log and delete item if local and remote paths do not match', async () => {
    // Given
    props.remote!.absolutePath = abs('/remote');
    // When
    await deleteItemPlaceholder(props as any);
    // Then
    calls(loggerFn).toMatchObject([{ msg: 'Path does not match when deleting placeholder' }, { msg: 'Delete placeholder' }]);
    call(rmMock).toStrictEqual(localPath);
  });

  it('should delete item directly if paths match', async () => {
    // When
    await deleteItemPlaceholder(props as any);
    // Then
    call(loggerFn).toMatchObject({ msg: 'Delete placeholder' });
    call(rmMock).toStrictEqual(localPath);
  });

  it('should not delete file if the path belongs to another item', async () => {
    // Given
    getFileInfoMock.mockResolvedValue({ data: { uuid: 'other' as FileUuid } });
    // When
    await deleteItemPlaceholder(props as any);
    // Then
    call(loggerFn).toMatchObject({ msg: 'Path belongs to another item when deleting placeholder', uuid: 'other' });
    calls(rmMock).toHaveLength(0);
  });

  it('should not delete folder if the path belongs to another item', async () => {
    // Given
    props.type = 'folder';
    getFolderInfoMock.mockResolvedValue({ data: { uuid: 'other' as FolderUuid } });
    // When
    await deleteItemPlaceholder(props as any);
    // Then
    call(loggerFn).toMatchObject({ msg: 'Path belongs to another item when deleting placeholder', uuid: 'other' });
    calls(renameMock).toHaveLength(0);
  });

  it('should delete file if the placeholder cannot be read', async () => {
    // Given
    getFileInfoMock.mockResolvedValue({ error: new Error('NOT_A_PLACEHOLDER') });
    // When
    await deleteItemPlaceholder(props as any);
    // Then
    call(rmMock).toStrictEqual(localPath);
  });

  it('should ignore folder if folder contains a non placeholder item', async () => {
    props.type = 'folder';
    getFirstNonPlaceholderMock.mockResolvedValue('non_placeholder');
    // When
    await deleteItemPlaceholder(props as any);
    // Then
    calls(loggerFn).toMatchObject([
      { msg: 'Delete placeholder' },
      { msg: 'Folder cannot be deleted because it contains a non placeholder item' },
    ]);
    calls(trashMock).toHaveLength(0);
  });

  it('should delete folder if all folder items are placeholders', async () => {
    props.type = 'folder';
    getFirstNonPlaceholderMock.mockResolvedValue(undefined);
    // When
    await deleteItemPlaceholder(props as any);
    // Then
    calls(loggerFn).toMatchObject([{ msg: 'Delete placeholder' }, { msg: 'Folder can be deleted, all items are placeholders' }]);
    call(mkdirMock).toStrictEqual([trashDir, { recursive: true }]);
    call(renameMock).toStrictEqual([localPath, trashPath]);
    call(trashMock).toStrictEqual(trashPath);
  });
});
