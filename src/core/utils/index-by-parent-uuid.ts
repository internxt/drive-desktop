export function indexByParentUuid<T extends { parentUuid?: string }>(items: T[]) {
  const itemsByParentUuid = new Map<string | undefined, T[]>();

  for (const item of items) {
    const itemsInParent = itemsByParentUuid.get(item.parentUuid);
    if (itemsInParent) {
      itemsInParent.push(item);
    } else {
      itemsByParentUuid.set(item.parentUuid, [item]);
    }
  }

  return itemsByParentUuid;
}
