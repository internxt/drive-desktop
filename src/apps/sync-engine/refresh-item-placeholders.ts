import { Result } from '@internxt/drive-desktop-core/build/common/result';
import pLimit from 'p-limit';
import { loadInMemoryPaths } from '@/backend/features/remote-sync/sync-items-by-checkpoint/load-in-memory-paths';
import { VIRTUAL_DRIVE_TREE_TRAVERSAL_CONCURRENCY } from '@/backend/features/virtual-drive/tree-traversal/concurrency';
import { traverse } from '@/context/virtual-drive/items/application/Traverser';
import { measurePerfomance } from '@/core/utils/measure-performance';
import { runOneAtATimeByKey } from '@/core/utils/run-one-at-a-time-by-key';
import { SqliteModule } from '@/infra/sqlite/sqlite.module';
import { SyncContext } from './config';

type Props = {
  ctx: SyncContext;
  isFirstExecution: boolean;
};

/**
 * v2.7.5 Victor Fernandez
 * Remote sync and recovery sync do not overlap, but their refreshes can: the startup refresh does not use the sync
 * status, and remote sync sets SYNCED before its refresh, so a scheduled or manual sync, or a recovery, can start while
 * a refresh is running. Every refresh loads the whole database in memory, so overlapping refreshes crashed the app with
 * out of memory on big accounts.
 * Only one refresh runs per context, and a merged refresh is a startup refresh if any of the merged requests was.
 */
const refreshOneAtATime = runOneAtATimeByKey<SyncContext, boolean, boolean>({
  run: ({ key, input }) => refresh({ ctx: key, isFirstExecution: input }),
  merge: ({ pending, next }) => pending || next,
});

export function refreshItemPlaceholders({ ctx, isFirstExecution }: Props): Promise<Result<boolean, Error>> {
  return refreshOneAtATime({ key: ctx, input: isFirstExecution });
}

async function refresh({ ctx, isFirstExecution }: Props): Promise<Result<boolean, Error>> {
  const { signal } = ctx.abortController;
  if (signal.aborted) return Result.err(signal.reason instanceof Error ? signal.reason : new Error(String(signal.reason)));

  try {
    const time = await measurePerfomance(async () => {
      const [database, fileExplorer] = await Promise.all([getDatabaseItems({ ctx }), loadInMemoryPaths({ ctx })]);

      ctx.logger.debug({
        msg: 'Refresh item placeholders',
        isFirstExecution,
        database: {
          files: database.files.length,
          folders: database.folders.length,
        },
        fileExplorer: {
          files: fileExplorer.files.size,
          folders: fileExplorer.folders.size,
        },
      });

      const currentFolder = { absolutePath: ctx.rootPath, uuid: ctx.rootUuid };

      await traverse({
        ctx,
        currentFolder,
        database,
        fileExplorer,
        isFirstExecution,
        limit: pLimit(VIRTUAL_DRIVE_TREE_TRAVERSAL_CONCURRENCY),
      });
    });

    ctx.logger.debug({ msg: 'Finish refresh placeholders in seconds', time });
    return Result.ok(true);
  } catch (cause) {
    const error = cause instanceof Error ? cause : new Error(String(cause));
    ctx.logger.error({ msg: 'Error refreshing item placeholders', error });
    return Result.err(error);
  }
}

async function getDatabaseItems({ ctx }: { ctx: SyncContext }) {
  const [{ data: files = [] }, { data: folders = [] }] = await Promise.all([
    SqliteModule.FileModule.getByWorkspaceId({ ...ctx }),
    SqliteModule.FolderModule.getByWorkspaceId({ ...ctx }),
  ]);

  return { files, folders };
}
