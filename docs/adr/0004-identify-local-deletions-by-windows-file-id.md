# 4. Identify local deletions by their Windows file id

Date: 2026-12-17

## Status

Accepted

## Context

When something is deleted inside the sync folder, the watcher reports its path, after the delete. The item is no longer on disk, so the uuid we store in its placeholder cannot be read.

Until now the app looked in the database, in that folder, for an existing item with that name, and sent it to the trash.

That fails when an item is replaced from the web (BR-2430):

1. The cloud sends the old item (A) to the trash and creates a new one (B) with the same name in the same folder.
2. The app removes A from disk.
3. The watcher reports that delete as if the user had made it.
4. The lookup by name finds B and sends it to the trash.

What the user has just uploaded disappears. With a single item it is sometimes spared, because if B is already on disk when the event arrives the delete is discarded. With many items several are lost: replacing 100 folders loses many of the new ones.

[ADR 2](0002-do-not-sanitize-windows-names-for-unaddressable-items.md) already pointed out that using the name to identify items was what could be removed.

## Decision

The deleted item is identified by its Windows file number (the NTFS FileId), not by its name. It is the number the watcher already carries in every event. It does not change on rename or on a move within the same volume, and A and B have different numbers even when they have the same name.

**Where the relation is kept:**

- In a new database table (`local_file_id`). Each row says which item (type and uuid) each number belongs to, within each sync folder.
- The number is stored exactly, as text, because it is an unsigned 64-bit number and sqlite integers are signed.

**When it is filled:**

- **On every placeholder refresh,** the walk over the disk stores the number of each placeholder. It does so in batches, because writing them one by one takes too long on large drives. Only what changed is written.
- **Every time the app creates or converts a placeholder.** Before storing a number, the app checks that the placeholder at that path is the expected item, so B is never stored with A's number.

**What happens on a delete:**

- The row of the number is read and removed, because that number no longer exists on disk.
- If the number is unknown, nothing is sent to the trash; it is only logged.
- If it is known, that exact uuid is sent to the trash, as long as it still exists in the database.

**The number is used exactly,** as 64 bits. A JavaScript number is rounded above a certain size, and some items on real sync folders go beyond it. Rounded, two items could end up with the same number.

**Alternatives considered:**

- **Record what the app itself deletes and discard those events.** It covers this case, but every other delete would still be looked up by name.
- **The Cloud Files notification before a delete (`NOTIFY_DELETE`).** Windows notifies the app before a placeholder is deleted and passes it the uuid stored in it. It was rejected for three reasons:
  - it was already added once and removed before it reached any release;
  - it blocks whoever is deleting until the app answers;
  - it does not fire when something is moved out of the sync folder, which is how the app deletes folders.
- **Keep the relation in memory.** It is the same solution, without the database. It was rejected because every item of the drive has a placeholder, so there would be one entry per item, and on large drives it would take too much memory.
- **Add a column to the file and folder tables.** It was rejected to follow the criterion of drive-server-wip, where the trash and favorites tables are separate tables with the id and type of the item. This way the local data of the disk is not mixed with the data of the cloud.
- **Remove the rows of the numbers the walk no longer finds.** It was rejected: those rows do no harm, because Windows does not reuse the number of a deleted file, and knowing which ones were not seen would require keeping every number of the walk in memory.

## Consequences

- Replacing from the web no longer sends the new item to the trash. Also, renaming something and deleting it right away now reaches the trash; before, the lookup by the new name did not find it.
- **A delete with an unknown number is lost:** the item comes back on the next refresh. Losing a delete is preferred to sending the wrong item to the trash. It happens, for example, with a file whose upload failed, which is correct because there is nothing in the cloud.
- **The relation is kept between sessions.** When an interrupted recovery sync is resumed, the table already has the numbers of the previous session, even though in that case the app skips the initial walk.
- **Loose rows are left** for what is deleted while the app is closed, and for the items inside a deleted folder, because only the folder is sent to the trash. They take little space and do no harm.
- **After a replace, the path can stay empty on disk** until the next refresh, at most 10 minutes. It happens when B is created while A is still in place. It already happened before; this decision does not change it.
- **The addon returns the number as a BigInt,** both in the placeholder state and in the watcher events.
- **There is a new migration** that creates the table.
