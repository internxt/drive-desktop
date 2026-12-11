import { SyncContext } from '@/apps/sync-engine/config';
import { FileId } from '../file-ids.types';
import { store } from '../store';

type Props = {
  ctx: Pick<SyncContext, 'workspaceId'>;
  fileId: FileId;
};

export function deleteFileId({ ctx, fileId }: Props) {
  store.workspaces.get(ctx.workspaceId)?.delete(fileId);
}
