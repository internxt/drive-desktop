import { randomUUID } from 'node:crypto';
import { mkdir, stat } from 'node:fs/promises';
import { TEST_FILES } from 'tests/vitest/mocks.helper.test';
import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { join } from '@/context/local/localFile/infrastructure/AbsolutePath';
import { FolderPlaceholderId } from '@/context/virtual-drive/folders/domain/FolderPlaceholderId';
import { Addon } from '@/node-win/addon-wrapper';
import { InSyncState, PinState } from '@/node-win/types/placeholder.type';
import { VirtualDrive } from '@/node-win/virtual-drive';
import { mockProps } from '@/tests/vitest/utils.helper.test';
import { getFolderInfo, GetFolderInfoError } from './get-folder-info';

describe('get-folder-info', () => {
  const providerId = randomUUID();
  const rootUuid = randomUUID() as FolderUuid;
  const testPath = join(TEST_FILES, randomUUID());
  const rootPath = join(testPath, rootUuid);

  let props: Parameters<typeof getFolderInfo>[0];

  beforeEach(() => {
    props = mockProps<typeof getFolderInfo>({ ctx: { rootUuid, rootPath } });
  });

  beforeAll(async () => {
    await VirtualDrive.createSyncRootFolder({ rootPath });
    await Addon.registerSyncRoot({ rootPath, providerId, providerName: 'Internxt Drive' });
  });

  afterAll(async () => {
    await Addon.unregisterSyncRoot({ providerId });
  });

  it('should return root data when path is root', async () => {
    // Given
    props.path = rootPath;
    // When
    const { data, error } = await getFolderInfo(props);
    // Then
    expect(error).toBeUndefined();
    expect(data).toStrictEqual({
      pinState: PinState.Excluded,
      inSyncState: InSyncState.Sync,
      placeholderId: `FOLDER:${rootUuid}`,
      uuid: rootUuid,
      onDiskSize: 0,
      fileId: undefined,
    });
  });

  it('should return data when path is a folder placeholder', async () => {
    // Given
    const uuid = randomUUID();
    const path = join(rootPath, uuid);
    const placeholderId: FolderPlaceholderId = `FOLDER:${uuid}`;
    props.path = path;

    await Addon.createFolderPlaceholder({ path, placeholderId, creationTime: Date.now(), lastWriteTime: Date.now() });
    const { ino } = await stat(path, { bigint: true });
    // When
    const { data, error } = await getFolderInfo(props);
    // Then
    expect(data).toStrictEqual({
      pinState: PinState.Unspecified,
      inSyncState: InSyncState.Sync,
      placeholderId,
      uuid,
      onDiskSize: 0,
      fileId: ino,
    });
    expect(error).toBeUndefined();
  });

  it('should return error NOT_A_PLACEHOLDER when the path is not a placeholder', async () => {
    // Given
    props.path = join(rootPath, randomUUID());
    await mkdir(props.path);
    // When
    const { data, error } = await getFolderInfo(props);
    // Then
    expect(data).toBeUndefined();
    expect(error).toBeInstanceOf(GetFolderInfoError);
    expect(error).toMatchObject({
      code: 'NOT_A_PLACEHOLDER',
      cause: expect.stringContaining('HRESULT: 0x80070178'),
    });
  });

  it('should return error UNKNOWN when the path does not exist', async () => {
    // Given
    props.path = join(rootPath, randomUUID());
    // When
    const { data, error } = await getFolderInfo(props);
    // Then
    expect(data).toBeUndefined();
    expect(error).toStrictEqual(new GetFolderInfoError('UNKNOWN', '[GetPlaceholderInfoAsync] Failed to open file handle: 2'));
  });
});
