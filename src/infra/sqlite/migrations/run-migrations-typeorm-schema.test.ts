import * as fs from 'node:fs';
import { db, MIGRATIONS_DIR, runMigrations } from './run-migrations';

vi.mock(import('node:fs'), async () => ({ ...(await vi.importActual('node:fs')) }));

describe('run-migrations-typeorm-schema', () => {
  beforeEach(() => {
    // Given a database that has 001-008 applied but still keeps the typeorm schema
    db.exec(`
      CREATE TABLE migrations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        filename TEXT NOT NULL UNIQUE,
        run_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE "drive_file" ("uuid" varchar PRIMARY KEY NOT NULL, "status" varchar NOT NULL, "plainName" varchar, "type" varchar DEFAULT (''), "createdAt" varchar NOT NULL, "updatedAt" varchar NOT NULL, "folderUuid" varchar, "workspaceId" varchar DEFAULT (''), "fileId" varchar NOT NULL, "size" integer NOT NULL, "folderId" integer NOT NULL, "userUuid" varchar NOT NULL DEFAULT (''), "modificationTime" varchar NOT NULL, creationTime VARCHAR(24) NOT NULL DEFAULT '');

      CREATE TABLE "drive_folder" ("id" integer NOT NULL, "uuid" varchar PRIMARY KEY NOT NULL, "status" varchar NOT NULL, "plainName" varchar, "createdAt" varchar NOT NULL, "updatedAt" varchar NOT NULL, "parentUuid" varchar, "workspaceId" varchar DEFAULT (''), "parentId" integer, "userUuid" varchar NOT NULL DEFAULT (''), creationTime VARCHAR(24) NOT NULL DEFAULT '', modificationTime VARCHAR(24) NOT NULL DEFAULT '', CONSTRAINT "UQ_a97ba5fc2f717e2e4c21ec82d10" UNIQUE ("id"));

      INSERT INTO drive_file (uuid, status, plainName, createdAt, updatedAt, folderUuid, fileId, size, folderId, modificationTime)
      VALUES ('file-uuid', 'EXISTS', NULL, 'createdAt', 'updatedAt', NULL, 'fileId', 10, 1, 'modificationTime');

      INSERT INTO drive_folder (id, uuid, status, plainName, createdAt, updatedAt, parentUuid, parentId)
      VALUES (1, 'folder-uuid', 'EXISTS', NULL, 'createdAt', 'updatedAt', NULL, 2);
    `);

    const insert = db.prepare('INSERT INTO migrations (filename) VALUES (?)');
    fs.readdirSync(MIGRATIONS_DIR)
      .filter((file) => file < '009')
      .forEach((file) => insert.run(file));
  });

  it('should drop the numeric ids and normalize the tables', () => {
    // When
    runMigrations();
    // Then
    expect(db.prepare('SELECT * FROM drive_file').all()).toEqual([
      {
        uuid: 'file-uuid',
        status: 'EXISTS',
        plainName: '',
        type: '',
        createdAt: 'createdAt',
        updatedAt: 'updatedAt',
        folderUuid: '',
        workspaceId: '',
        fileId: 'fileId',
        size: 10,
        userUuid: '',
        creationTime: '',
        modificationTime: 'modificationTime',
      },
    ]);

    expect(db.prepare('SELECT * FROM drive_folder').all()).toEqual([
      {
        uuid: 'folder-uuid',
        status: 'EXISTS',
        plainName: '',
        createdAt: 'createdAt',
        updatedAt: 'updatedAt',
        parentUuid: '',
        workspaceId: '',
        userUuid: '',
        creationTime: '',
        modificationTime: '',
      },
    ]);
  });
});
