import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { TEST_FILES } from 'tests/vitest/mocks.helper.test';
import { AbsolutePath, dirname, join } from '@/context/local/localFile/infrastructure/AbsolutePath';
import { getFileInfo } from '@/infra/node-win/services/get-file-info';
import { Addon } from '@/node-win/addon-wrapper';
import { VirtualDrive } from '@/node-win/virtual-drive';

describe('dehydrate-file', () => {
  let connectionKey: bigint;

  const providerId = randomUUID();
  const rootPath = join(TEST_FILES, randomUUID());
  const content = 'content'.repeat(10_000);

  beforeAll(async () => {
    await VirtualDrive.createSyncRootFolder({ rootPath });
    await Addon.registerSyncRoot({ rootPath, providerId, providerName: 'Internxt Drive' });
    connectionKey = Addon.connectSyncRoot({ rootPath });
  });

  afterAll(async () => {
    await Addon.disconnectSyncRoot({ connectionKey });
    await Addon.unregisterSyncRoot({ providerId });
  });

  async function getOnDiskSize({ path }: { path: AbsolutePath }) {
    const { data } = await getFileInfo({ path });
    return data?.onDiskSize;
  }

  it.each([
    { name: 'a short path', path: join(rootPath, 'file.txt') },
    { name: 'a path longer than 260 characters', path: join(rootPath, 'a'.repeat(200), 'b'.repeat(200), 'file.txt') },
  ])('should free the disk space of a file with $name', async ({ path }) => {
    // Given
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
    await Addon.convertToPlaceholder({ path, placeholderId: `FILE:${randomUUID()}`, markInSync: true });
    const before = await getOnDiskSize({ path });
    // When
    await Addon.dehydrateFile({ path });
    // Then
    const after = await getOnDiskSize({ path });
    expect(before).toBe(content.length);
    expect(after).toBe(0);
  });
});
