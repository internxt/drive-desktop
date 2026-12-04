import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { z } from 'zod';
import { DriveFile, DriveFolder } from '@/infra/sqlite/schema';

export type RecoverySyncPage<T> = {
  items: T[];
  nextCursor: string | null;
};

export type RecoverySyncFile = Omit<DriveFile, 'userUuid' | 'workspaceId'>;
export type RecoverySyncFolder = Omit<DriveFolder, 'userUuid' | 'workspaceId'>;

/**
 * v2.7.2 Alexis Mora
 * The API types declare these fields as strings, but normal sync persists them with `?? ''` because the backend can send null.
 * Rejecting null would fail the same page on every attempt and recovery sync would never complete.
 */
const nullableString = z
  .string()
  .nullable()
  .transform((value) => value ?? '');

/**
 * v2.7.3 Alexis Mora
 * We don't validate the numeric `id`, `folderId` and `parentId` because the backend is dropping them (PB-6987).
 * Requiring them would fail every page once they disappear, and zod strips them so nothing past here relies on them.
 */
const itemSchema = z.object({
  uuid: z.string().min(1),
  status: z.enum(['EXISTS', 'TRASHED', 'DELETED']),
  plainName: nullableString,
  createdAt: z.string(),
  updatedAt: z.iso.datetime(),
  creationTime: z.string(),
  modificationTime: z.string(),
});

const fileSchema = itemSchema.extend({
  type: nullableString,
  fileId: z.string(),
  size: z.union([z.string(), z.number()]).transform(Number).pipe(z.number().int().nonnegative()),
  folderUuid: nullableString,
});

const folderSchema = itemSchema.extend({
  parentUuid: z.string(),
});

function pageSchema<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), nextCursor: z.string().min(1).nullable() });
}

const filesPageSchema = pageSchema(fileSchema);
const foldersPageSchema = pageSchema(folderSchema);

export function mapRecoverySyncFilesPage({ page }: { page: unknown }): Result<RecoverySyncPage<RecoverySyncFile>, Error> {
  const parsed = filesPageSchema.safeParse(page);
  if (!parsed.success) return Result.err(new Error('Invalid recovery sync files page', { cause: parsed.error }));
  return Result.ok(parsed.data);
}

export function mapRecoverySyncFoldersPage({ page }: { page: unknown }): Result<RecoverySyncPage<RecoverySyncFolder>, Error> {
  const parsed = foldersPageSchema.safeParse(page);
  if (!parsed.success) return Result.err(new Error('Invalid recovery sync folders page', { cause: parsed.error }));
  return Result.ok(parsed.data);
}
