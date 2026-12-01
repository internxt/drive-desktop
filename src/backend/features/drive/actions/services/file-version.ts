import { AbsolutePath } from '@internxt/drive-desktop-core/build/backend';
import { SyncContext } from '@/apps/sync-engine/config';
import { fileSystem } from '@/infra/file-system/file-system.module';
import { Addon } from '@/node-win/addon-wrapper';

export type FileVersion = { mtimeMs: number; size: number };

export async function getFileVersion({ path }: { path: AbsolutePath }): Promise<FileVersion | undefined> {
  const { data: stats } = await fileSystem.stat({ absolutePath: path });
  if (!stats) return;

  return { mtimeMs: stats.mtimeMs, size: stats.size };
}

export async function hasFileChangedSince({ path, version }: { path: AbsolutePath; version?: FileVersion }) {
  const current = await getFileVersion({ path });
  if (!current) return false;

  return current.mtimeMs !== version?.mtimeMs || current.size !== version.size;
}

export async function markFileNotInSync({ ctx, path }: { ctx: SyncContext; path: AbsolutePath }) {
  try {
    await Addon.updateSyncStatus({ path, inSync: false });
  } catch (error) {
    ctx.logger.error({ msg: 'Error marking file as not in sync', path, error });
  }
}
