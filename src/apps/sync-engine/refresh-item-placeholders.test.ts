import { Result } from '@internxt/drive-desktop-core/build/common/result';
import * as paths from '@/backend/features/remote-sync/sync-items-by-checkpoint/load-in-memory-paths';
import * as traverser from '@/context/virtual-drive/items/application/Traverser';
import { SqliteModule } from '@/infra/sqlite/sqlite.module';
import { mockProps, partialSpyOn } from '@/tests/vitest/utils.helper.test';
import { refreshItemPlaceholders } from './refresh-item-placeholders';

describe('refresh-item-placeholders', () => {
  const filesMock = partialSpyOn(SqliteModule.FileModule, 'getByWorkspaceId');
  const foldersMock = partialSpyOn(SqliteModule.FolderModule, 'getByWorkspaceId');
  const pathsMock = partialSpyOn(paths, 'loadInMemoryPaths');
  const traverseMock = partialSpyOn(traverser, 'traverse');
  let props: Parameters<typeof refreshItemPlaceholders>[0];

  beforeEach(() => {
    props = mockProps<typeof refreshItemPlaceholders>({
      ctx: { abortController: new AbortController() },
      isFirstExecution: false,
    });
    filesMock.mockReturnValue({ data: [] });
    foldersMock.mockReturnValue({ data: [] });
    pathsMock.mockResolvedValue({ files: new Map(), folders: new Map() });
    traverseMock.mockResolvedValue(undefined);
  });

  it('returns success after refreshing placeholders', async () => {
    // When
    const result = await refreshItemPlaceholders(props);
    // Then
    expect(result).toEqual(Result.ok(true));
    expect(traverseMock).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])('logs and returns traversal errors without rejecting when isFirstExecution is %s', async (isFirstExecution) => {
    // Given
    const error = new Error('Traversal failed');
    traverseMock.mockRejectedValueOnce(error);
    // When
    const result = await refreshItemPlaceholders({ ...props, isFirstExecution });
    // Then
    expect(result.error).toBe(error);
    expect(props.ctx.logger.error).toHaveBeenCalledWith({ msg: 'Error refreshing item placeholders', error });
  });

  it('runs a merged refresh as a startup refresh when one of the merged requests is', async () => {
    // Given
    const pass = Promise.withResolvers<undefined>();
    traverseMock.mockReturnValueOnce(pass.promise);
    const results = [
      refreshItemPlaceholders(props),
      refreshItemPlaceholders({ ...props, isFirstExecution: false }),
      refreshItemPlaceholders({ ...props, isFirstExecution: true }),
    ];
    // When
    await vi.waitFor(() => expect(traverseMock).toHaveBeenCalledTimes(1));
    pass.resolve(undefined);
    await Promise.all(results);
    // Then
    expect(traverseMock).toHaveBeenCalledTimes(2);
    expect(traverseMock).toHaveBeenNthCalledWith(1, expect.objectContaining({ isFirstExecution: false }));
    expect(traverseMock).toHaveBeenNthCalledWith(2, expect.objectContaining({ isFirstExecution: true }));
  });

  it('returns the abort reason without refreshing when the context is aborted', async () => {
    // Given
    props.ctx.abortController.abort();
    // When
    const result = await refreshItemPlaceholders(props);
    // Then
    expect(result.error?.name).toBe('AbortError');
    expect(traverseMock).not.toHaveBeenCalled();
  });

  it('turns an abort reason that is not an Error into an error', async () => {
    // Given
    props.ctx.abortController.abort('Logged out');
    // When
    const result = await refreshItemPlaceholders(props);
    // Then
    expect(result.error?.message).toBe('Logged out');
    expect(traverseMock).not.toHaveBeenCalled();
  });

  it('normalizes non-Error exceptions into the error result', async () => {
    // Given
    pathsMock.mockRejectedValueOnce('Explorer read failed');
    // When
    const result = await refreshItemPlaceholders(props);
    // Then
    expect(result.error).toBeInstanceOf(Error);
    expect(result.error?.message).toBe('Explorer read failed');
    expect(traverseMock).not.toHaveBeenCalled();
  });
});
