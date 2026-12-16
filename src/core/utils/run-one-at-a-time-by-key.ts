import { Result } from '@internxt/drive-desktop-core/build/common/result';

type Props<Key extends object, Input, Output> = {
  run: (props: { key: Key; input: Input }) => Promise<Result<Output, Error>>;
};

export function runOneAtATimeByKey<Key extends object, Input, Output>({ run }: Props<Key, Input, Output>) {
  const lastRuns = new WeakMap<Key, Promise<Result<Output, Error>>>();

  async function runSafely({ key, input }: { key: Key; input: Input }) {
    try {
      return await run({ key, input });
    } catch (cause) {
      return Result.err(cause instanceof Error ? cause : new Error(String(cause)));
    }
  }

  return ({ key, input }: { key: Key; input: Input }) => {
    const previous = lastRuns.get(key) ?? Promise.resolve();
    const current = previous.then(() => runSafely({ key, input }));
    lastRuns.set(key, current);
    return current;
  };
}
