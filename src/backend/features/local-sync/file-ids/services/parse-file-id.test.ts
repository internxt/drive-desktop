import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { parseFileId } from './parse-file-id';

describe('parse-file-id', () => {
  it('should keep every digit of a file id above the safe integer limit', () => {
    // Given
    const value = (266n << 48n) | 5n;
    // When
    const result = parseFileId({ value });
    // Then
    expect(result).toStrictEqual(Result.ok('74872343805034501'));
  });

  it('should accept a positive integer number', () => {
    // When
    const result = parseFileId({ value: 123 });
    // Then
    expect(result).toStrictEqual(Result.ok('123'));
  });

  it.each([0n, -1n, 0, -1, 1.5, 1e21, Number.NaN, Number.POSITIVE_INFINITY, '1', undefined, Object.create(null)])(
    'should return an error when the value is %s',
    (value) => {
      // When
      const result = parseFileId({ value });
      // Then
      expect(Result.isError(result)).toBe(true);
    },
  );
});
