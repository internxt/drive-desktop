import * as issues from '@/apps/main/background-processes/issues';
import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { LocalSync } from '@/backend/features';
import { Sync } from '@/backend/features/sync';
import { WaitUntilReadyError } from '@/backend/features/sync/actions/services/wait-until-ready';
import { abs } from '@/context/local/localFile/infrastructure/AbsolutePath';
import * as getInFlightRequest from '@/infra/drive-server-wip/in/get-in-flight-request';
import { fileSystem } from '@/infra/file-system/file-system.module';
import { StatError } from '@/infra/file-system/services/stat';
import { NodeWin } from '@/infra/node-win/node-win.module';
import { GetFileInfoError } from '@/infra/node-win/services/get-file-info';
import { Addon } from '@/node-win/addon-wrapper';
import { loggerMock } from '@/tests/vitest/mocks.helper.test';
import { call, calls, mockProps, partialSpyOn } from '@/tests/vitest/utils.helper.test';
import { createFile } from './create-file';
import * as replaceFile from './replace-file';
import * as scheduleRetry from './schedule-retry';
import * as waitForLocalFile from './wait-for-local-file';

describe('create-file', () => {
  const createFileMock = partialSpyOn(Sync.Actions, 'createFile');
  const convertToPlaceholderMock = partialSpyOn(Addon, 'convertToPlaceholder');
  const getInFlightRequestMock = partialSpyOn(getInFlightRequest, 'getInFlightRequest', false);
  const waitForLocalFileMock = partialSpyOn(waitForLocalFile, 'waitForLocalFile');
  const getFileInfoMock = partialSpyOn(NodeWin, 'getFileInfo');
  const removeUploadIssuesMock = partialSpyOn(issues, 'removeUploadIssues');
  const scheduleRetryMock = partialSpyOn(scheduleRetry, 'scheduleRetry');
  const statMock = partialSpyOn(fileSystem, 'stat');
  const updateSyncStatusMock = partialSpyOn(Addon, 'updateSyncStatus');
  const replaceFileMock = partialSpyOn(replaceFile, 'replaceFile');
  const recordFileIdFromPathMock = partialSpyOn(LocalSync.FileIds, 'recordFileIdFromPath');

  const path = abs('/file.txt');
  const props = mockProps<typeof createFile>({ ctx: { logger: loggerMock }, path });

  beforeEach(() => {
    waitForLocalFileMock.mockResolvedValue({ data: true });
    statMock.mockResolvedValue({ data: { mtimeMs: 1, size: 1 } });
  });

  async function retryFromLastWait() {
    const { retry } = waitForLocalFileMock.mock.calls[0][0];
    waitForLocalFileMock.mockClear();
    await retry();
  }

  it('should not convert to placeholder if file creation fails', async () => {
    // Given
    createFileMock.mockResolvedValue(undefined);
    // When
    await createFile(props);
    // Then
    calls(convertToPlaceholderMock).toHaveLength(0);
    calls(removeUploadIssuesMock).toHaveLength(0);
  });

  it('should convert to placeholder if file creation success', async () => {
    // Given
    createFileMock.mockResolvedValue({ uuid: 'uuid' as FileUuid });
    // When
    await createFile(props);
    // Then
    call(convertToPlaceholderMock).toMatchObject({ path, placeholderId: 'FILE:uuid' });
    call(removeUploadIssuesMock).toStrictEqual({ path });
    call(recordFileIdFromPathMock).toMatchObject({ path, entry: { type: 'file', uuid: 'uuid' } });
  });

  it('should remove the upload issues even if the conversion to placeholder fails', async () => {
    // Given
    createFileMock.mockResolvedValue({ uuid: 'uuid' as FileUuid });
    convertToPlaceholderMock.mockRejectedValueOnce(new Error());
    // When
    await createFile(props);
    // Then
    call(removeUploadIssuesMock).toStrictEqual({ path });
  });

  it('should mark the file as not in sync and replace it if it changed before it was marked in sync', async () => {
    // Given
    statMock.mockResolvedValueOnce({ data: { mtimeMs: 1, size: 1 } }).mockResolvedValueOnce({ data: { mtimeMs: 2, size: 1 } });
    createFileMock.mockResolvedValue({ uuid: 'uuid' as FileUuid });
    // When
    await createFile(props);
    // Then
    call(convertToPlaceholderMock).toMatchObject({ path, placeholderId: 'FILE:uuid', markInSync: true });
    call(updateSyncStatusMock).toStrictEqual({ path, inSync: false });
    call(replaceFileMock).toMatchObject({ path, uuid: 'uuid' });
    expect(updateSyncStatusMock.mock.invocationCallOrder[0]).toBeLessThan(replaceFileMock.mock.invocationCallOrder[0]);
  });

  it('should not replace the file if it did not change before it was marked in sync', async () => {
    // Given
    createFileMock.mockResolvedValue({ uuid: 'uuid' as FileUuid });
    // When
    await createFile(props);
    // Then
    calls(updateSyncStatusMock).toHaveLength(0);
    calls(replaceFileMock).toHaveLength(0);
  });

  it('should mark the file as not in sync and replace it if it cannot be read after it was marked in sync', async () => {
    // Given
    statMock.mockResolvedValueOnce({ data: { mtimeMs: 1, size: 1 } }).mockResolvedValueOnce({ error: new StatError('UNKNOWN') });
    createFileMock.mockResolvedValue({ uuid: 'uuid' as FileUuid });
    // When
    await createFile(props);
    // Then
    call(updateSyncStatusMock).toStrictEqual({ path, inSync: false });
    call(replaceFileMock).toMatchObject({ path, uuid: 'uuid' });
  });

  it('should ignore the event if the create file request is duplicated', async () => {
    // Given
    getInFlightRequestMock.mockReturnValueOnce({ reused: true, promise: Promise.resolve() });
    // When
    await createFile(props);
    // Then
    calls(convertToPlaceholderMock).toHaveLength(0);
    call(loggerMock.debug).toMatchObject({ msg: 'Create file event duplicated, ignore this one', path });
  });

  it('should not create the file if it is not ready', async () => {
    // Given
    waitForLocalFileMock.mockResolvedValue({ error: new WaitUntilReadyError('IDLE_TIMEOUT') });
    // When
    await createFile(props);
    // Then
    calls(createFileMock).toHaveLength(0);
    calls(convertToPlaceholderMock).toHaveLength(0);
  });

  it('should create the file on retry if it is still not a placeholder', async () => {
    // Given
    waitForLocalFileMock.mockResolvedValueOnce({ error: new WaitUntilReadyError('IDLE_TIMEOUT') });
    getFileInfoMock.mockResolvedValue({ error: new GetFileInfoError('NOT_A_PLACEHOLDER') });
    createFileMock.mockResolvedValue({ uuid: 'uuid' as FileUuid });
    await createFile(props);
    // When
    await retryFromLastWait();
    // Then
    call(createFileMock).toMatchObject({ path });
    call(convertToPlaceholderMock).toMatchObject({ path, placeholderId: 'FILE:uuid' });
  });

  it('should not create the file on retry if it is already a placeholder', async () => {
    // Given
    waitForLocalFileMock.mockResolvedValueOnce({ error: new WaitUntilReadyError('IDLE_TIMEOUT') });
    getFileInfoMock.mockResolvedValue({ data: { uuid: 'uuid' as FileUuid } });
    await createFile(props);
    // When
    await retryFromLastWait();
    // Then
    calls(waitForLocalFileMock).toHaveLength(0);
    calls(createFileMock).toHaveLength(0);
  });

  it('should schedule a retry and return without waiting if the upload can be retried later', async () => {
    // Given
    createFileMock.mockImplementation(({ retryLater }) => {
      retryLater?.({ attempt: 2, delayMs: 5000 });
      return Promise.resolve(undefined);
    });
    // When
    await createFile(props);
    // Then
    call(scheduleRetryMock).toMatchObject({ path, operation: 'create', delayMs: 5000 });
    calls(convertToPlaceholderMock).toHaveLength(0);
  });

  it('should upload the next attempt when the scheduled retry runs', async () => {
    // Given
    createFileMock.mockImplementationOnce(({ retryLater }) => {
      retryLater?.({ attempt: 2, delayMs: 5000 });
      return Promise.resolve(undefined);
    });
    createFileMock.mockResolvedValue({ uuid: 'uuid' as FileUuid });
    getFileInfoMock.mockResolvedValue({ error: new GetFileInfoError('NOT_A_PLACEHOLDER') });
    await createFile(props);
    // When
    await scheduleRetryMock.mock.calls[0][0].retry();
    // Then
    calls(createFileMock).toMatchObject([{ path }, { path, attempt: 2 }]);
    call(convertToPlaceholderMock).toMatchObject({ path, placeholderId: 'FILE:uuid' });
  });
});
