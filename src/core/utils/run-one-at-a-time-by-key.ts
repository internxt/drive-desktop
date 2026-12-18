import { Result } from '@internxt/drive-desktop-core/build/common/result';

type Props<Key extends object, Input, Output> = {
  run: (props: { key: Key; input: Input }) => Promise<Result<Output, Error>>;
};

export function runOneAtATimeByKey<Key extends object, Input, Output>({ run }: Props<Key, Input, Output>) {
  const lastRuns = new WeakMap<Key, Promise<Result<Output, Error>>>();

  return ({ key, input }: { key: Key; input: Input }) => {
    const previous = lastRuns.get(key) ?? Promise.resolve();
    const current = previous.then(() =>
      Result.tryAsync(
        () => run({ key, input }),
        (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
      ),
    );
    lastRuns.set(key, current);
    return current;
  };
}
