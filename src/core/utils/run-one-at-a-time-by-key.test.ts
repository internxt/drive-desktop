import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { runOneAtATimeByKey } from './run-one-at-a-time-by-key';

describe('run-one-at-a-time-by-key', () => {
  let runs: Array<{ key: object; input: string; done: PromiseWithResolvers<Result<string, Error>> }>;
  let runOneAtATime: ReturnType<typeof runOneAtATimeByKey<object, string, string>>;
  const key = {};

  beforeEach(() => {
    runs = [];
    runOneAtATime = runOneAtATimeByKey<object, string, string>({
      run: ({ key, input }) => {
        const done = Promise.withResolvers<Result<string, Error>>();
        runs.push({ key, input, done });
        return done.promise;
      },
    });
  });

  async function finishRun(index: number) {
    await vi.waitFor(() => expect(runs.length).toBeGreaterThan(index));
    runs[index].done.resolve(Result.ok(`done ${runs[index].input}`));
  }

  it('runs a call that arrives during a run after that run finishes', async () => {
    // Given
    const first = runOneAtATime({ key, input: 'first' });
    const second = runOneAtATime({ key, input: 'second' });
    await vi.waitFor(() => expect(runs).toHaveLength(1));
    // When
    await finishRun(0);
    await finishRun(1);
    // Then
    expect(await first).toStrictEqual(Result.ok('done first'));
    expect(await second).toStrictEqual(Result.ok('done second'));
  });

  it('runs every waiting call on its own and in order', async () => {
    // Given
    const results = ['a', 'b', 'c'].map((input) => runOneAtATime({ key, input }));
    // When
    await finishRun(0);
    await finishRun(1);
    await finishRun(2);
    // Then
    expect(await Promise.all(results)).toStrictEqual([Result.ok('done a'), Result.ok('done b'), Result.ok('done c')]);
    expect(runs.map(({ input }) => input)).toStrictEqual(['a', 'b', 'c']);
  });

  it('does not make calls with another key wait', async () => {
    // Given
    const otherKey = {};
    // When
    const results = [runOneAtATime({ key, input: 'a' }), runOneAtATime({ key: otherKey, input: 'b' })];
    // Then
    await vi.waitFor(() => expect(runs).toHaveLength(2));
    expect(runs.map((run) => run.key)).toStrictEqual([key, otherKey]);
    await finishRun(0);
    await finishRun(1);
    expect(await Promise.all(results)).toStrictEqual([Result.ok('done a'), Result.ok('done b')]);
  });

  it('returns an error and keeps running later calls when the run throws', async () => {
    // Given
    const first = runOneAtATime({ key, input: 'first' });
    const second = runOneAtATime({ key, input: 'second' });
    // When
    await vi.waitFor(() => expect(runs).toHaveLength(1));
    runs[0].done.reject('Run threw');
    await finishRun(1);
    // Then
    expect((await first).error?.message).toBe('Run threw');
    expect(await second).toStrictEqual(Result.ok('done second'));
  });
});
