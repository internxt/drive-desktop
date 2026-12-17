import { randomUUID } from 'node:crypto';
import { stat, writeFile } from 'node:fs/promises';
import { TEST_FILES } from 'tests/vitest/mocks.helper.test';
import { join } from '@/context/local/localFile/infrastructure/AbsolutePath';
import { FilePlaceholderId } from '@/context/virtual-drive/files/domain/PlaceholderId';
import { Addon } from '@/node-win/addon-wrapper';
import { InSyncState, PinState } from '@/node-win/types/placeholder.type';
import { VirtualDrive } from '@/node-win/virtual-drive';
import { mockProps } from '@/tests/vitest/utils.helper.test';
import { getFileInfo, GetFileInfoError } from './get-file-info';

describe('get-file-info', () => {
  const providerId = randomUUID();
  const testPath = join(TEST_FILES, randomUUID());
  const rootPath = join(testPath, randomUUID());

  let props: Parameters<typeof getFileInfo>[0];

  beforeEach(() => {
    props = mockProps<typeof getFileInfo>({});
  });

  beforeAll(async () => {
    await VirtualDrive.createSyncRootFolder({ rootPath });
    await Addon.registerSyncRoot({ rootPath, providerId, providerName: 'Internxt Drive' });
  });

  afterAll(async () => {
    await Addon.unregisterSyncRoot({ providerId });
  });

  it('should return data when path is a file placeholder', async () => {
    // Given
    const uuid = randomUUID();
    const path = join(rootPath, uuid);
    const placeholderId: FilePlaceholderId = `FILE:${uuid}`;
    props.path = path;

    await Addon.createFilePlaceholder({ path, placeholderId, size: 10, creationTime: Date.now(), lastWriteTime: Date.now() });
    const { ino } = await stat(path, { bigint: true });
    // When
    const { data, error } = await getFileInfo(props);
    // Then
    expect(error).toBeUndefined();
    expect(data).toStrictEqual({
      pinState: PinState.Unspecified,
      inSyncState: InSyncState.Sync,
      onDiskSize: 0,
      fileId: ino,
      placeholderId,
      uuid,
    });
  });

  it('should return data even when placeholder path is invalid', async () => {
    // Given
    const uuid = randomUUID();
    const path = join(rootPath, 'invalid ');
    const placeholderId: FilePlaceholderId = `FILE:${uuid}`;
    props.path = path;

    await Addon.createFilePlaceholder({ path, placeholderId, size: 10, creationTime: Date.now(), lastWriteTime: Date.now() });
    // When
    const { data, error } = await getFileInfo(props);
    // Then
    expect(error).toBeUndefined();
    expect(data).toStrictEqual({
      pinState: PinState.Unspecified,
      inSyncState: InSyncState.Sync,
      onDiskSize: 0,
      fileId: expect.any(BigInt),
      placeholderId,
      uuid,
    });
  });

  it('should return error NOT_A_PLACEHOLDER when path is not a placeholder', async () => {
    // Given
    props.path = join(rootPath, randomUUID());
    await writeFile(props.path, 'content');
    // When
    const { data, error } = await getFileInfo(props);
    // Then
    expect(data).toBeUndefined();
    expect(error).toBeInstanceOf(GetFileInfoError);
    expect(error).toMatchObject({
      code: 'NOT_A_PLACEHOLDER',
      cause: expect.stringContaining('HRESULT: 0x80070178'),
    });
  });

  it('should return error UNKNOWN when item does not exist', async () => {
    // Given
    props.path = join(rootPath, randomUUID());
    // When
    const { data, error } = await getFileInfo(props);
    // Then
    expect(data).toBeUndefined();
    expect(error).toStrictEqual(new GetFileInfoError('UNKNOWN', '[GetPlaceholderInfoAsync] Failed to open file handle: 2'));
  });

  it('should return error UNKNOWN when parent does not exist', async () => {
    // Given
    props.path = join(rootPath, 'parent', randomUUID());
    // When
    const { data, error } = await getFileInfo(props);
    // Then
    expect(data).toBeUndefined();
    expect(error).toStrictEqual(new GetFileInfoError('UNKNOWN', '[GetPlaceholderInfoAsync] Failed to open file handle: 3'));
  });
});
