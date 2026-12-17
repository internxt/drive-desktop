import { mapLocalFileId } from './map-local-file-id';

describe('map-local-file-id', () => {
  let row: Record<string, unknown>;

  beforeEach(() => {
    row = { rootUuid: 'rootUuid', fileId: '1', itemType: 'file', uuid: 'uuid' };
  });

  it('should return the row when it is valid', () => {
    // When
    const { data } = mapLocalFileId({ row });
    // Then
    expect(data).toStrictEqual(row);
  });

  it('should return INVALID_ROW when the row is not valid', () => {
    // Given
    row.itemType = 'other';
    // When
    const { error } = mapLocalFileId({ row });
    // Then
    expect(error?.code).toBe('INVALID_ROW');
  });
});
