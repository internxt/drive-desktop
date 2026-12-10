import { SyncContext } from '@/apps/sync-engine/config';
import { FileId } from '../file-ids.types';
import { store } from '../store';

type Props = {
  ctx: Pick<SyncContext, 'workspaceId'>;
  fileId: FileId;
};

export function getFileId({ ctx, fileId }: Props) {
  return store.workspaces.get(ctx.workspaceId)?.get(fileId);
}
