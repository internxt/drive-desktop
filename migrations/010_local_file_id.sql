-- Windows file id (NTFS FileId) of each placeholder of a sync root, so a local delete can be resolved to its item once the placeholder is gone.
-- The file id is stored as text because it is an unsigned 64-bit number and sqlite integers are signed.
CREATE TABLE local_file_id (
  rootUuid VARCHAR(36) NOT NULL,
  fileId TEXT NOT NULL,
  itemType VARCHAR(6) NOT NULL CHECK (itemType IN ('file', 'folder')),
  uuid VARCHAR(36) NOT NULL,
  PRIMARY KEY (rootUuid, fileId)
) WITHOUT ROWID;
