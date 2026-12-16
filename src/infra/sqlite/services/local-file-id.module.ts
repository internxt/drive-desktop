import { deleteLocalFileIds } from './local-file-id/delete-local-file-ids';
import { getLocalFileId } from './local-file-id/get-local-file-id';
import { getLocalFileIdsPage } from './local-file-id/get-local-file-ids-page';
import { setLocalFileIds } from './local-file-id/set-local-file-ids';

export const LocalFileIdModule = {
  getLocalFileId,
  setLocalFileIds,
  deleteLocalFileIds,
  getLocalFileIdsPage,
};
