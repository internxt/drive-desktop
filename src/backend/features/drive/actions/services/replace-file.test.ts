import * as issues from '@/apps/main/background-processes/issues';
import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { Sync } from '@/backend/features/sync';
import { WaitUntilReadyError } from '@/backend/features/sync/actions/services/wait-until-ready';
import { abs } from '@/context/local/localFile/infrastructure/AbsolutePath';
import * as getInFlightRequest from '@/infra/drive-server-wip/in/get-in-flight-request';
import { fileSystem } from '@/infra/file-system/file-system.module';
import { StatError } from '@/infra/file-system/services/stat';
import { NodeWin } from '@/infra/node-win/node-win.module';
import { Addon } from '@/node-win/addon-wrapper';
import { InSyncState } from '@/node-win/types/placeholder.type';
import { loggerMock } from '@/tests/vitest/mocks.helper.test';
import { call, calls, mockProps, partialSpyOn } from '@/tests/vitest/utils.helper.test';
import { replaceFile } from './replace-file';
import * as scheduleRetry from './schedule-retry';
import * as waitForLocalFile from './wait-for-local-file';

describe('replace-file', () => {
  const replaceFileMock = partialSpyOn(Sync.Actions, 'replaceFile');
  const updateSyncStatusMock = partialSpyOn(Addon, 'updateSyncStatus');
  const waitForLocalFileMock = partialSpyOn(waitForLocalFile, 'waitForLocalFile');
  const getFileInfoMock = partialSpyOn(NodeWin, 'getFileInfo');
  const getInFlightRequestMock = partialSpyOn(getInFlightRequest, 'getInFlightRequest', false);
  const statMock = partialSpyOn(fileSystem, 'stat');
  const removeUploadIssuesMock = partialSpyOn(issues, 'removeUploadIssues');
  const scheduleRetryMock = partialSpyOn(scheduleRetry, 'scheduleRetry');

  const path = abs('/file.txt');
  const uuid = 'uuid' as FileUuid;
  const props = mockProps<typeof replaceFile>({ ctx: { logger: loggerMock }, path, uuid });

  beforeEach(() => {
    waitForLocalFileMock.mockResolvedValue({ data: true });
    statMock.mockResolvedValue({ data: { mtimeMs: 1, size: 1 } });
  });

  function changeFileWhileUploading() {
    statMock.mockResolvedValueOnce({ data: { mtimeMs: 1, size: 1 } }).mockResolvedValueOnce({ data: { mtimeMs: 2, size: 1 } });
  }

  async function retryFromLastWait() {
    const { retry } = waitForLocalFileMock.mock.calls[0][0];
    waitForLocalFileMock.mockClear();
    await retry();
  }

  it('should not convert to placeholder if file creation fails', async () => {
    // Given
    replaceFileMock.mockResolvedValue(undefined);
    // When
    await replaceFile(props);
    // Then
    calls(updateSyncStatusMock).toHaveLength(0);
    calls(removeUploadIssuesMock).toHaveLength(0);
  });

  it('should convert to placeholder if file creation success', async () => {
    // Given
    replaceFileMock.mockResolvedValue({ uuid });
    // When
    await replaceFile(props);
    // Then
    call(updateSyncStatusMock).toMatchObject({ path });
    call(removeUploadIssuesMock).toStrictEqual({ path });
  });

  it('should remove the upload issues even if the sync status update fails', async () => {
    // Given
    replaceFileMock.mockResolvedValue({ uuid });
    updateSyncStatusMock.mockRejectedValueOnce(new Error());
    // When
    await replaceFile(props);
    // Then
    call(removeUploadIssuesMock).toStrictEqual({ path });
  });

  it('should ignore the event if the replace file request is duplicated', async () => {
    // Given
    getInFlightRequestMock.mockReturnValueOnce({ reused: true, promise: Promise.resolve() });
    // When
    await replaceFile(props);
    // Then
    calls(updateSyncStatusMock).toHaveLength(0);
    call(loggerMock.debug).toMatchObject({ msg: 'Replace file event duplicated, ignore this one', path });
  });

  it('should wait and replace only once when the same file is replaced twice in parallel', async () => {
    // Given
    let finishWait: (value: { data: true }) => void = () => {};
    waitForLocalFileMock.mockReturnValueOnce(new Promise((resolve) => (finishWait = resolve)));
    replaceFileMock.mockResolvedValue({ uuid });
    // When
    const first = replaceFile(props);
    const second = replaceFile(props);
    finishWait({ data: true });
    await Promise.all([first, second]);
    // Then
    calls(waitForLocalFileMock).toHaveLength(1);
    calls(replaceFileMock).toHaveLength(1);
  });

  it('should replace the file once more if it changes while it is being uploaded', async () => {
    // Given
    changeFileWhileUploading();
    let finishUpload: (value: { uuid: FileUuid }) => void = () => {};
    replaceFileMock.mockReturnValueOnce(new Promise((resolve) => (finishUpload = resolve)));
    replaceFileMock.mockResolvedValue({ uuid });
    // When
    const first = replaceFile(props);
    await vi.waitFor(() => calls(replaceFileMock).toHaveLength(1));
    await replaceFile(props);
    await replaceFile(props);
    finishUpload({ uuid });
    await first;
    // Then
    calls(waitForLocalFileMock).toHaveLength(2);
    calls(replaceFileMock).toHaveLength(2);
    calls(updateSyncStatusMock).toStrictEqual([{ path }, { path, inSync: false }, { path }]);
    expect(loggerMock.debug.mock.calls.map(([body]) => body.msg)).toContain('File changed while it was being uploaded, replace it again');
  });

  it('should not replace the file once more if it does not change while it is being uploaded', async () => {
    // Given
    let finishUpload: (value: { uuid: FileUuid }) => void = () => {};
    replaceFileMock.mockReturnValueOnce(new Promise((resolve) => (finishUpload = resolve)));
    // When
    const first = replaceFile(props);
    await vi.waitFor(() => calls(replaceFileMock).toHaveLength(1));
    await replaceFile(props);
    finishUpload({ uuid });
    await first;
    // Then
    calls(replaceFileMock).toHaveLength(1);
    expect(loggerMock.debug.mock.calls.map(([body]) => body.msg)).toContain(
      'File did not change while it was being uploaded, do not replace it again',
    );
  });

  it('should mark the file as not in sync and replace it again if it changed before it was marked in sync', async () => {
    // Given
    changeFileWhileUploading();
    replaceFileMock.mockResolvedValue({ uuid });
    // When
    await replaceFile(props);
    // Then
    calls(replaceFileMock).toMatchObject([
      { path, uuid },
      { path, uuid },
    ]);
    calls(updateSyncStatusMock).toStrictEqual([{ path }, { path, inSync: false }, { path }]);
    expect(updateSyncStatusMock.mock.invocationCallOrder[1]).toBeLessThan(replaceFileMock.mock.invocationCallOrder[1]);
  });

  it('should replace the file again even if marking it as not in sync fails', async () => {
    // Given
    changeFileWhileUploading();
    replaceFileMock.mockResolvedValue({ uuid });
    updateSyncStatusMock.mockResolvedValueOnce().mockRejectedValueOnce(new Error());
    // When
    await replaceFile(props);
    // Then
    calls(replaceFileMock).toHaveLength(2);
    call(loggerMock.error).toMatchObject({ msg: 'Error marking file as not in sync', path });
  });

  it('should not replace the file again if it no longer exists after it was marked in sync', async () => {
    // Given
    statMock.mockResolvedValueOnce({ data: { mtimeMs: 1, size: 1 } }).mockResolvedValueOnce({ error: new StatError('NON_EXISTS') });
    replaceFileMock.mockResolvedValue({ uuid });
    // When
    await replaceFile(props);
    // Then
    calls(replaceFileMock).toHaveLength(1);
    call(updateSyncStatusMock).toStrictEqual({ path });
  });

  it('should mark the file as not in sync and replace it again if it cannot be read after it was marked in sync', async () => {
    // Given
    statMock.mockResolvedValueOnce({ data: { mtimeMs: 1, size: 1 } }).mockResolvedValueOnce({ error: new StatError('UNKNOWN') });
    replaceFileMock.mockResolvedValue({ uuid });
    // When
    await replaceFile(props);
    // Then
    calls(replaceFileMock).toHaveLength(2);
    calls(updateSyncStatusMock).toStrictEqual([{ path }, { path, inSync: false }, { path }]);
  });

  it('should mark the file as not in sync and replace it again if it could not be read before the upload', async () => {
    // Given
    statMock.mockResolvedValueOnce({ error: new StatError('UNKNOWN') }).mockResolvedValueOnce({ data: { mtimeMs: 1, size: 1 } });
    replaceFileMock.mockResolvedValue({ uuid });
    // When
    await replaceFile(props);
    // Then
    calls(replaceFileMock).toHaveLength(2);
    calls(updateSyncStatusMock).toStrictEqual([{ path }, { path, inSync: false }, { path }]);
  });

  it('should use the uuid of the latest event when replacing the file once more', async () => {
    // Given
    const newUuid = 'new-uuid' as FileUuid;
    changeFileWhileUploading();
    let finishUpload: (value: { uuid: FileUuid }) => void = () => {};
    replaceFileMock.mockReturnValueOnce(new Promise((resolve) => (finishUpload = resolve)));
    replaceFileMock.mockResolvedValue({ uuid: newUuid });
    // When
    const first = replaceFile(props);
    await vi.waitFor(() => calls(replaceFileMock).toHaveLength(1));
    await replaceFile({ ...props, uuid: newUuid });
    finishUpload({ uuid });
    await first;
    // Then
    calls(replaceFileMock).toMatchObject([
      { path, uuid },
      { path, uuid: newUuid },
    ]);
  });

  it('should upload with the uuid of an event that arrives while waiting for the file', async () => {
    // Given
    const newUuid = 'new-uuid' as FileUuid;
    let finishWait: (value: { data: true }) => void = () => {};
    waitForLocalFileMock.mockReturnValueOnce(new Promise((resolve) => (finishWait = resolve)));
    replaceFileMock.mockResolvedValue({ uuid: newUuid });
    // When
    const first = replaceFile(props);
    await replaceFile({ ...props, uuid: newUuid });
    finishWait({ data: true });
    await first;
    // Then
    call(replaceFileMock).toMatchObject({ path, uuid: newUuid });
  });

  it('should retry with the uuid of an event that arrived while waiting for the file', async () => {
    // Given
    const newUuid = 'new-uuid' as FileUuid;
    let finishWait: (value: { error: WaitUntilReadyError }) => void = () => {};
    waitForLocalFileMock.mockReturnValueOnce(new Promise((resolve) => (finishWait = resolve)));
    getFileInfoMock.mockResolvedValue({ data: { inSyncState: InSyncState.NotSync } });
    replaceFileMock.mockResolvedValue({ uuid: newUuid });
    const first = replaceFile(props);
    await replaceFile({ ...props, uuid: newUuid });
    finishWait({ error: new WaitUntilReadyError('IDLE_TIMEOUT') });
    await first;
    // When
    await retryFromLastWait();
    // Then
    call(replaceFileMock).toMatchObject({ path, uuid: newUuid });
  });

  it('should not replace the file if it is not ready', async () => {
    // Given
    waitForLocalFileMock.mockResolvedValue({ error: new WaitUntilReadyError('IDLE_TIMEOUT') });
    // When
    await replaceFile(props);
    // Then
    calls(replaceFileMock).toHaveLength(0);
  });

  it('should replace the file on retry if it is still not in sync', async () => {
    // Given
    waitForLocalFileMock.mockResolvedValueOnce({ error: new WaitUntilReadyError('IDLE_TIMEOUT') });
    getFileInfoMock.mockResolvedValue({ data: { inSyncState: InSyncState.NotSync } });
    replaceFileMock.mockResolvedValue({ uuid });
    await replaceFile(props);
    // When
    await retryFromLastWait();
    // Then
    call(replaceFileMock).toMatchObject({ path, uuid });
    call(updateSyncStatusMock).toMatchObject({ path });
  });

  it('should not replace the file on retry if it is already in sync', async () => {
    // Given
    waitForLocalFileMock.mockResolvedValueOnce({ error: new WaitUntilReadyError('IDLE_TIMEOUT') });
    getFileInfoMock.mockResolvedValue({ data: { inSyncState: InSyncState.Sync } });
    await replaceFile(props);
    // When
    await retryFromLastWait();
    // Then
    calls(waitForLocalFileMock).toHaveLength(0);
    calls(replaceFileMock).toHaveLength(0);
  });

  it('should schedule a retry and return without waiting if the upload can be retried later', async () => {
    // Given
    replaceFileMock.mockImplementation(({ retryLater }) => {
      retryLater?.({ attempt: 2, delayMs: 5000 });
      return Promise.resolve(undefined);
    });
    // When
    await replaceFile(props);
    // Then
    call(scheduleRetryMock).toMatchObject({ path, operation: 'replace', delayMs: 5000 });
    calls(updateSyncStatusMock).toHaveLength(0);
  });

  it('should upload the next attempt when the scheduled retry runs if the file is still not in sync', async () => {
    // Given
    replaceFileMock.mockImplementationOnce(({ retryLater }) => {
      retryLater?.({ attempt: 2, delayMs: 5000 });
      return Promise.resolve(undefined);
    });
    replaceFileMock.mockResolvedValue({ uuid });
    getFileInfoMock.mockResolvedValue({ data: { inSyncState: InSyncState.NotSync } });
    await replaceFile(props);
    // When
    await scheduleRetryMock.mock.calls[0][0].retry();
    // Then
    calls(replaceFileMock).toMatchObject([
      { path, uuid },
      { path, uuid, attempt: 2 },
    ]);
    call(updateSyncStatusMock).toMatchObject({ path });
  });

  it('should retry with the uuid of a later replace whose retry was dropped for the pending one', async () => {
    // Given
    const newUuid = 'new-uuid' as FileUuid;
    replaceFileMock.mockImplementation(({ retryLater }) => {
      retryLater?.({ attempt: 2, delayMs: 5000 });
      return Promise.resolve(undefined);
    });
    getFileInfoMock.mockResolvedValue({ data: { inSyncState: InSyncState.NotSync } });
    await replaceFile(props);
    await replaceFile({ ...props, uuid: newUuid });
    replaceFileMock.mockResolvedValue({ uuid: newUuid });
    // When
    await scheduleRetryMock.mock.calls[0][0].retry();
    // Then
    calls(replaceFileMock).toMatchObject([
      { path, uuid },
      { path, uuid: newUuid },
      { path, uuid: newUuid, attempt: 2 },
    ]);
  });

  it('should retry with the latest uuid if the retry runs before the replaced file is marked in sync', async () => {
    // Given
    const newUuid = 'new-uuid' as FileUuid;
    replaceFileMock.mockImplementationOnce(({ retryLater }) => {
      retryLater?.({ attempt: 2, delayMs: 5000 });
      return Promise.resolve(undefined);
    });
    replaceFileMock.mockResolvedValue({ uuid: newUuid });
    getFileInfoMock.mockResolvedValue({ data: { inSyncState: InSyncState.NotSync } });
    let finishMark: () => void = () => {};
    updateSyncStatusMock.mockReturnValueOnce(new Promise<void>((resolve) => (finishMark = resolve)));
    await replaceFile(props);
    const second = replaceFile({ ...props, uuid: newUuid });
    await vi.waitFor(() => calls(updateSyncStatusMock).toHaveLength(1));
    // When
    await scheduleRetryMock.mock.calls[0][0].retry();
    finishMark();
    await second;
    // Then
    calls(replaceFileMock).toMatchObject([
      { path, uuid },
      { path, uuid: newUuid },
      { path, uuid: newUuid, attempt: 2 },
    ]);
  });
});
