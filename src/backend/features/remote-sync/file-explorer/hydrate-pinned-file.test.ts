import Bottleneck from 'bottleneck';
import { abs } from '@/context/local/localFile/infrastructure/AbsolutePath';
import { NodeWin } from '@/infra/node-win/node-win.module';
import { GetFileInfoError } from '@/infra/node-win/services/get-file-info';
import { Addon } from '@/node-win/addon-wrapper';
import { InSyncState, PinState } from '@/node-win/types/placeholder.type';
import { loggerMock } from '@/tests/vitest/mocks.helper.test';
import { call, calls, mockProps, partialSpyOn } from '@/tests/vitest/utils.helper.test';
import { hydratePinnedFile, isPinnedAndNotHydrated } from './hydrate-pinned-file';

describe('hydrate-pinned-file', () => {
  const hydrateFileMock = partialSpyOn(Addon, 'hydrateFile');
  partialSpyOn(Addon, 'updateSyncStatus');
  const getFileInfoMock = partialSpyOn(NodeWin, 'getFileInfo');

  const path = abs('/pinned/file.txt');
  const pinned = { pinState: PinState.AlwaysLocal, inSyncState: InSyncState.Sync, onDiskSize: 0 };

  let downloadBottleneck: Bottleneck;
  let props: Parameters<typeof hydratePinnedFile>[0];

  beforeEach(() => {
    downloadBottleneck = new Bottleneck({ maxConcurrent: 1 });
    getFileInfoMock.mockResolvedValue({ data: pinned });
    props = mockProps<typeof hydratePinnedFile>({ ctx: { downloadBottleneck }, path, size: 1024 });
  });

  describe('hydratePinnedFile', () => {
    it('should hydrate the file', async () => {
      // When
      await hydratePinnedFile(props);
      // Then
      call(hydrateFileMock).toStrictEqual({ path });
    });

    it('should not queue the same file twice while it is pending', async () => {
      // When
      await Promise.all([hydratePinnedFile(props), hydratePinnedFile(props)]);
      // Then
      calls(hydrateFileMock).toHaveLength(1);
    });

    it('should queue the file again once the previous attempt has finished', async () => {
      // When
      await hydratePinnedFile(props);
      await hydratePinnedFile(props);
      // Then
      calls(hydrateFileMock).toHaveLength(2);
    });

    it('should skip the file if it was unpinned while waiting in the queue', async () => {
      // Given
      const { promise: blocker, resolve: unblock } = Promise.withResolvers<void>();
      const blocking = downloadBottleneck.schedule(() => blocker);
      const hydration = hydratePinnedFile(props);
      getFileInfoMock.mockResolvedValue({ data: { ...pinned, pinState: PinState.OnlineOnly } });
      // When
      unblock();
      await Promise.all([blocking, hydration]);
      // Then
      calls(hydrateFileMock).toHaveLength(0);
    });

    it('should end silently and allow retrying if the queue is stopped on logout', async () => {
      // Given
      const { promise: blocker, resolve: unblock } = Promise.withResolvers<void>();
      const { promise: started, resolve: start } = Promise.withResolvers<void>();
      const blocking = downloadBottleneck.schedule(() => {
        start();
        return blocker;
      });
      await started;
      const hydration = hydratePinnedFile(props);
      // When
      const stopped = downloadBottleneck.stop({ dropWaitingJobs: true });
      unblock();
      await Promise.all([blocking, hydration, stopped]);
      // Then
      calls(hydrateFileMock).toHaveLength(0);
      calls(loggerMock.error).toHaveLength(0);

      // When
      await hydratePinnedFile({ ...props, ctx: { ...props.ctx, downloadBottleneck: new Bottleneck({ maxConcurrent: 1 }) } });
      // Then
      calls(hydrateFileMock).toHaveLength(1);
    });

    it('should log the error instead of rejecting', async () => {
      // Given
      getFileInfoMock.mockRejectedValue(new Error('Something failed'));
      // When
      await hydratePinnedFile(props);
      // Then
      call(loggerMock.error).toMatchObject({ msg: 'Error hydrating pinned file', path });
    });
  });

  describe('isPinnedAndNotHydrated', () => {
    it.each([
      { name: 'pinned and empty', info: pinned, expected: true },
      { name: 'pinned and partially hydrated', info: { ...pinned, onDiskSize: 512 }, expected: true },
      { name: 'pinned and fully hydrated', info: { ...pinned, onDiskSize: 1024 }, expected: false },
      { name: 'not pinned', info: { ...pinned, pinState: PinState.Unspecified }, expected: false },
      { name: 'pinned with local changes to upload', info: { ...pinned, inSyncState: InSyncState.NotSync }, expected: false },
    ])('should return $expected if the file is $name', async ({ info, expected }) => {
      // Given
      getFileInfoMock.mockResolvedValue({ data: info });
      // When
      const result = await isPinnedAndNotHydrated({ path, size: 1024 });
      // Then
      expect(result).toBe(expected);
    });

    it('should return false if the file info cannot be read', async () => {
      // Given
      getFileInfoMock.mockResolvedValue({ error: new GetFileInfoError('UNKNOWN') });
      // When
      const result = await isPinnedAndNotHydrated({ path, size: 1024 });
      // Then
      expect(result).toBe(false);
    });
  });
});
