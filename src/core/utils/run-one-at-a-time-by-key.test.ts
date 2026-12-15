import { Result } from '@internxt/drive-desktop-core/build/common/result';
import { runOneAtATimeByKey } from './run-one-at-a-time-by-key';

describe('run-one-at-a-time-by-key', () => {
  let runs: Array<{ key: object; input: boolean; done: PromiseWithResolvers<Result<string, Error>> }>;
  let runOneAtATime: ReturnType<typeof runOneAtATimeByKey<object, boolean, string>>;
  const key = {};

  beforeEach(() => {
    runs = [];
    runOneAtATime = runOneAtATimeByKey<object, boolean, string>({
      run: ({ key, input }) => {
        const done = Promise.withResolvers<Result<string, Error>>();
        runs.push({ key, input, done });
        return done.promise;
      },
      merge: ({ pending, next }) => pending || next,
    });
  });

  async function finishRun(index: number, result: Result<string, Error> = Result.ok(`run ${index}`)) {
    await vi.waitFor(() => expect(runs.length).toBeGreaterThan(index));
    runs[index].done.resolve(result);
  }

  it('runs a call that arrives during a run after that run finishes', async () => {
    // Given
    const first = runOneAtATime({ key, input: false });
    const second = runOneAtATime({ key, input: false });
    // When
    await finishRun(0);
    await finishRun(1);
    // Then
    expect(await first).toStrictEqual(Result.ok('run 0'));
    expect(await second).toStrictEqual(Result.ok('run 1'));
    expect(runs).toHaveLength(2);
  });

  it('merges every call that arrives during a run into one more run', async () => {
    // Given
    const results = [false, true, false, false].map((input) => runOneAtATime({ key, input }));
    // When
    await finishRun(0);
    await finishRun(1);
    // Then
    expect(await Promise.all(results)).toStrictEqual([Result.ok('run 0'), Result.ok('run 1'), Result.ok('run 1'), Result.ok('run 1')]);
    expect(runs.map(({ input }) => input)).toStrictEqual([false, true]);
  });

  it('does not make calls with another key wait', async () => {
    // Given
    const otherKey = {};
    // When
    const results = [runOneAtATime({ key, input: false }), runOneAtATime({ key: otherKey, input: false })];
    // Then
    await vi.waitFor(() => expect(runs).toHaveLength(2));
    expect(runs.map((run) => run.key)).toStrictEqual([key, otherKey]);
    await finishRun(0);
    await finishRun(1);
    expect(await Promise.all(results)).toStrictEqual([Result.ok('run 0'), Result.ok('run 1')]);
  });

  it('returns the error of the run to every call merged into it', async () => {
    // Given
    const error = new Error('Run failed');
    const first = runOneAtATime({ key, input: false });
    const merged = [runOneAtATime({ key, input: false }), runOneAtATime({ key, input: false })];
    // When
    await finishRun(0);
    await finishRun(1, Result.err(error));
    // Then
    expect(await first).toStrictEqual(Result.ok('run 0'));
    expect(await Promise.all(merged)).toStrictEqual([Result.err(error), Result.err(error)]);
  });

  it('returns an error and keeps running later calls when the run throws', async () => {
    // Given
    const first = runOneAtATime({ key, input: false });
    const second = runOneAtATime({ key, input: false });
    // When
    await vi.waitFor(() => expect(runs).toHaveLength(1));
    runs[0].done.reject('Run threw');
    await finishRun(1);
    // Then
    expect((await first).error?.message).toBe('Run threw');
    expect(await second).toStrictEqual(Result.ok('run 1'));
  });
});
