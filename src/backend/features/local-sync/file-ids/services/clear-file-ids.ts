import { store } from '../store';

type Props = {
  workspaceId?: string;
};

export function clearFileIds({ workspaceId }: Props) {
  if (workspaceId === undefined) {
    store.workspaces.clear();
  } else {
    store.workspaces.delete(workspaceId);
  }
}
