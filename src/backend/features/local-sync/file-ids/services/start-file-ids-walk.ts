import { SyncContext } from '@/apps/sync-engine/config';
import { FileIdsWalk } from '../file-ids.types';

type Props = {
  ctx: Pick<SyncContext, 'rootUuid'>;
};

export function startFileIdsWalk({ ctx }: Props): FileIdsWalk {
  return { rootUuid: ctx.rootUuid, rows: [] };
}
