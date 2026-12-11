import { FileUuid } from '@/apps/main/database/entities/DriveFile';
import { FolderUuid } from '@/apps/main/database/entities/DriveFolder';
import { Brand } from '@/context/shared/domain/Brand';

export type FileId = Brand<string, 'FileId'>;

export type FileIdEntry = { type: 'file'; uuid: FileUuid } | { type: 'folder'; uuid: FolderUuid };
