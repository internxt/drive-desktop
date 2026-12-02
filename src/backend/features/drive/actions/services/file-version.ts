import { AbsolutePath } from '@internxt/drive-desktop-core/build/backend';
import { fileSystem } from '@/infra/file-system/file-system.module';
import { FileVersion } from '../actions.types';

export async function getFileVersion({ path }: { path: AbsolutePath }): Promise<FileVersion | undefined> {
  const { data: stats } = await fileSystem.stat({ absolutePath: path });
  if (stats) {
    return { mtimeMs: stats.mtimeMs, size: stats.size };
  }
}

export async function hasFileChangedSince({ path, version }: { path: AbsolutePath; version?: FileVersion }) {
  const { data: stats, error } = await fileSystem.stat({ absolutePath: path });
  if (error) return error.code !== 'NON_EXISTS';

  return stats.mtimeMs !== version?.mtimeMs || stats.size !== version.size;
}
