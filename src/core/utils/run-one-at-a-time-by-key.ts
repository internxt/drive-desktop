import { Result } from '@internxt/drive-desktop-core/build/common/result';

type Pending<Input, Output> = {
  input: Input;
  resolvers: Array<(result: Result<Output, Error>) => void>;
};

type Queue<Input, Output> = { pending?: Pending<Input, Output> };

type Props<Key extends object, Input, Output> = {
  run: (props: { key: Key; input: Input }) => Promise<Result<Output, Error>>;
  merge: (props: { pending: Input; next: Input }) => Input;
};

/**
 * v2.7.5 Victor Fernandez
 * Calls that arrive while a run is in progress are merged into a single run that starts after it, not answered with the
 * running one, because they may need state that run did not see.
 */
export function runOneAtATimeByKey<Key extends object, Input, Output>({ run, merge }: Props<Key, Input, Output>) {
  const queues = new WeakMap<Key, Queue<Input, Output>>();

  async function drain({ key, queue }: { key: Key; queue: Queue<Input, Output> }) {
    while (queue.pending) {
      const { input, resolvers } = queue.pending;
      queue.pending = undefined;

      const result = await runSafely({ key, input });
      for (const resolve of resolvers) resolve(result);
    }

    queues.delete(key);
  }

  async function runSafely({ key, input }: { key: Key; input: Input }) {
    try {
      return await run({ key, input });
    } catch (cause) {
      return Result.err(cause instanceof Error ? cause : new Error(String(cause)));
    }
  }

  return ({ key, input }: { key: Key; input: Input }) =>
    new Promise<Result<Output, Error>>((resolve) => {
      const queue = queues.get(key);

      if (queue) {
        queue.pending = queue.pending
          ? { input: merge({ pending: queue.pending.input, next: input }), resolvers: [...queue.pending.resolvers, resolve] }
          : { input, resolvers: [resolve] };
        return;
      }

      const newQueue: Queue<Input, Output> = { pending: { input, resolvers: [resolve] } };
      queues.set(key, newQueue);
      void drain({ key, queue: newQueue });
    });
}
