import { randomUUID } from 'node:crypto';
import { stat, writeFile } from 'node:fs/promises';
import { TEST_FILES } from 'tests/vitest/mocks.helper.test';
import { join } from '@/context/local/localFile/infrastructure/AbsolutePath';
import { getFileInfo } from '@/infra/node-win/services/get-file-info';
import { Addon } from '@/node-win/addon-wrapper';
import { InSyncState } from '@/node-win/types/placeholder.type';
import { VirtualDrive } from '@/node-win/virtual-drive';

describe('update-sync-status', () => {
  const providerId = randomUUID();
  const testPath = join(TEST_FILES, randomUUID());
  const rootPath = join(testPath, randomUUID());

  beforeAll(async () => {
    await VirtualDrive.createSyncRootFolder({ rootPath });
    await Addon.registerSyncRoot({ rootPath, providerId, providerName: 'Internxt Drive' });
  });

  afterAll(async () => {
    await Addon.unregisterSyncRoot({ providerId });
  });

  async function getInSyncState({ path }: { path: ReturnType<typeof join> }) {
    const { data } = await getFileInfo({ path });
    return data?.inSyncState;
  }

  it('should mark a file as not in sync and in sync again without changing its size or modification time', async () => {
    // Given
    const uuid = randomUUID();
    const path = join(rootPath, uuid);
    await writeFile(path, 'content');
    await Addon.convertToPlaceholder({ path, placeholderId: `FILE:${uuid}`, markInSync: true });
    const before = await stat(path);
    // When
    await Addon.updateSyncStatus({ path, inSync: false });
    const notInSync = await getInSyncState({ path });
    await Addon.updateSyncStatus({ path });
    const inSync = await getInSyncState({ path });
    // Then
    const after = await stat(path);
    expect(notInSync).toBe(InSyncState.NotSync);
    expect(inSync).toBe(InSyncState.Sync);
    expect({ size: after.size, mtimeMs: after.mtimeMs }).toStrictEqual({ size: before.size, mtimeMs: before.mtimeMs });
  });
});
