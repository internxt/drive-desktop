import { SimpleDriveFile } from '@/apps/main/database/entities/DriveFile';
import { SimpleDriveFolder } from '@/apps/main/database/entities/DriveFolder';
import { indexByParentUuid } from '@/core/utils/index-by-parent-uuid';

type Props = {
  files: SimpleDriveFile[];
  folders: SimpleDriveFolder[];
};

export type DriveItemsByParentUuid = {
  filesByParentUuid: Map<string | undefined, SimpleDriveFile[]>;
  foldersByParentUuid: Map<string | undefined, SimpleDriveFolder[]>;
};

export function indexDriveItemsByParentUuid({ files, folders }: Props): DriveItemsByParentUuid {
  return {
    filesByParentUuid: indexByParentUuid(files),
    foldersByParentUuid: indexByParentUuid(folders),
  };
}
