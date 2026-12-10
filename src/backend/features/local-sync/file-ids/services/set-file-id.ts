import { SyncContext } from '@/apps/sync-engine/config';
import { FileId, FileIdEntry } from '../file-ids.types';
import { store } from '../store';

type Props = {
  ctx: Pick<SyncContext, 'workspaceId'>;
  fileId: FileId;
  entry: FileIdEntry;
};

export function setFileId({ ctx, fileId, entry }: Props) {
  const fileIds = store.workspaces.get(ctx.workspaceId) ?? new Map<FileId, FileIdEntry>();
  fileIds.set(fileId, entry);
  store.workspaces.set(ctx.workspaceId, fileIds);
}
