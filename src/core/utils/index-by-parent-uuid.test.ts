import { indexByParentUuid } from './index-by-parent-uuid';

describe('index-by-parent-uuid', () => {
  it('groups items by parent uuid while preserving order', () => {
    // Given
    const items = [
      { name: 'a', parentUuid: 'root' },
      { name: 'b', parentUuid: 'child' },
      { name: 'c', parentUuid: 'root' },
      { name: 'orphan' },
    ];
    // When
    const result = indexByParentUuid(items);
    // Then
    expect(result.get('root')).toStrictEqual([items[0], items[2]]);
    expect(result.get('child')).toStrictEqual([items[1]]);
    expect(result.get(undefined)).toStrictEqual([items[3]]);
  });

  it('returns an empty index when there are no items', () => {
    // When
    const result = indexByParentUuid([]);
    // Then
    expect(result.size).toBe(0);
  });
});
