/**
 * For more context check PB-6987
 *
 * We rebuild the tables instead of using `ALTER TABLE ... DROP COLUMN` because some databases
 * have `003_normalize_folder_table.sql` marked as applied but still keep the `typeorm` schema
 * (an older `typeorm` version recreated the tables afterwards). That schema has
 * `CONSTRAINT "UQ_..." UNIQUE ("id")` in `drive_folder`, which makes `DROP COLUMN id` fail with
 * "expressions prohibited in PRIMARY KEY and UNIQUE constraints". Rebuilding also normalizes
 * those databases again (NULL → '').
 */
CREATE TABLE
  drive_file_new (
    uuid VARCHAR(36) PRIMARY KEY NOT NULL,
    status VARCHAR(7) NOT NULL,
    plainName TEXT NOT NULL,
    type TEXT NOT NULL,
    createdAt VARCHAR(24) NOT NULL,
    updatedAt VARCHAR(24) NOT NULL,
    folderUuid VARCHAR(36) NOT NULL,
    workspaceId VARCHAR(36) NOT NULL,
    fileId VARCHAR(24) NOT NULL,
    size INTEGER NOT NULL,
    userUuid VARCHAR(36) NOT NULL,
    creationTime VARCHAR(24) NOT NULL,
    modificationTime VARCHAR(24) NOT NULL
  );

INSERT INTO
  drive_file_new (
    uuid,
    status,
    plainName,
    type,
    createdAt,
    updatedAt,
    folderUuid,
    workspaceId,
    fileId,
    size,
    userUuid,
    creationTime,
    modificationTime
  )
SELECT
  uuid,
  status,
  COALESCE(plainName, ''),
  COALESCE(type, ''),
  createdAt,
  updatedAt,
  COALESCE(folderUuid, ''),
  COALESCE(workspaceId, ''),
  fileId,
  size,
  COALESCE(userUuid, ''),
  COALESCE(creationTime, ''),
  COALESCE(modificationTime, '')
FROM
  drive_file;

DROP TABLE drive_file;

ALTER TABLE drive_file_new RENAME TO drive_file;

CREATE TABLE
  drive_folder_new (
    uuid VARCHAR(36) PRIMARY KEY NOT NULL,
    status VARCHAR(7) NOT NULL,
    plainName TEXT NOT NULL,
    createdAt VARCHAR(24) NOT NULL,
    updatedAt VARCHAR(24) NOT NULL,
    parentUuid VARCHAR(36) NOT NULL,
    workspaceId VARCHAR(36) NOT NULL,
    userUuid VARCHAR(36) NOT NULL,
    creationTime VARCHAR(24) NOT NULL,
    modificationTime VARCHAR(24) NOT NULL
  );

INSERT INTO
  drive_folder_new (
    uuid,
    status,
    plainName,
    createdAt,
    updatedAt,
    parentUuid,
    workspaceId,
    userUuid,
    creationTime,
    modificationTime
  )
SELECT
  uuid,
  status,
  COALESCE(plainName, ''),
  createdAt,
  updatedAt,
  COALESCE(parentUuid, ''),
  COALESCE(workspaceId, ''),
  COALESCE(userUuid, ''),
  COALESCE(creationTime, ''),
  COALESCE(modificationTime, '')
FROM
  drive_folder;

DROP TABLE drive_folder;

ALTER TABLE drive_folder_new RENAME TO drive_folder;
