import { AbsolutePath, paths } from '@internxt/drive-desktop-core/build/backend';

export type DedupeKey = `request${string}` | `createFile${string}` | `replaceFile${string}` | `hydrateFile${string}`;

const inFlightPromises = new Map<DedupeKey, Promise<unknown>>();

export function getRequestKey({
  endpoint,
  method,
  context = {},
}: {
  endpoint: keyof paths;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  context?: Record<string, unknown>;
}): DedupeKey {
  return `request${endpoint}-${method}-${JSON.stringify(context)}`;
}

export function getCreateFileKey({ path }: { path: AbsolutePath }): DedupeKey {
  return `createFile${path}`;
}

export function getReplaceFileKey({ path }: { path: AbsolutePath }): DedupeKey {
  return `replaceFile${path}`;
}

export function getHydrateFileKey({ path }: { path: AbsolutePath }): DedupeKey {
  return `hydrateFile${path}`;
}

export function getInFlightRequest<T>({ key, promiseFn }: { key: DedupeKey; promiseFn: () => Promise<T> }) {
  const inFlightRequest = inFlightPromises.get(key);

  if (inFlightRequest) {
    return {
      reused: true,
      promise: inFlightRequest as Promise<T>,
    };
  }

  const promise = promiseFn().finally(() => {
    inFlightPromises.delete(key);
  });

  inFlightPromises.set(key, promise);

  return {
    reused: false,
    promise,
  };
}
