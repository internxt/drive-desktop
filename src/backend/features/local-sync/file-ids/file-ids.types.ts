import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { Brand } from '@/context/shared/domain/Brand';
import { LocalFileId } from '@/infra/sqlite/schema';

export type FileId = Brand<string, 'FileId'>;

export type FileIdEntry = { type: 'file'; uuid: FileUuid } | { type: 'folder'; uuid: FolderUuid };

export type FileIdsWalk = {
  rootUuid: string;
  rows: LocalFileId[];
};
