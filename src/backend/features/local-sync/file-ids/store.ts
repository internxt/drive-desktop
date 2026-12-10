import { FileId, FileIdEntry } from './file-ids.types';

type Store = {
  workspaces: Map<string, Map<FileId, FileIdEntry>>;
};

export const store: Store = {
  workspaces: new Map(),
};
