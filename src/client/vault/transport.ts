import { z } from 'zod';
import {
  VaultCommandSchema, VaultQuerySchema, VaultResults, changedPreview,
  type VaultCommand, type VaultQuery,
} from '@/domain/vault/contracts';
import { createLease } from './lease';

export type Result<K extends keyof typeof VaultResults> = z.output<(typeof VaultResults)[K]>;
type Route = 'open' | 'close' | 'read' | 'write' | 'export' | 'restore';
const grant = VaultResults.open.extend({ lease: z.string().regex(/^[\w-]{43}$/) });

function post(route: Route, token: string, value: unknown, signal?: AbortSignal, key?: string) {
  const binary = value instanceof Blob;
  return fetch('/api/vault/' + route, {
    method: 'POST', credentials: 'same-origin', mode: 'same-origin', cache: 'no-store',
    redirect: 'error', referrerPolicy: 'no-referrer', keepalive: route === 'close', signal,
    headers: {
      'Content-Type': binary ? 'application/octet-stream' : 'application/json',
      ...(token && { 'X-Vault-Lease': token }),
      ...(key && { 'Idempotency-Key': key }),
    },
    body: binary ? value : JSON.stringify(value),
  });
}

export class PreviewChanged extends Error {
  constructor(readonly replacement: z.output<typeof changedPreview>) { super(); }
}

export class RequestFailed extends Error {
  constructor(readonly status: number) { super(); }
}

export function createTransport(hide: () => void) {
  const lease = createLease({
    hide,
    touch: () => read({ op: 'touch' }),
    close(token) {
      void post('close', token, {}).then(async response => {
        if (response.ok) VaultResults.close.safeParse(await response.json());
      }).catch(() => {});
    },
  });

  // A retry of an uncertain write within this session reuses its original intent.
  let retry: { body: string | Blob; key: string } | undefined;
  lease.signal.addEventListener('abort', () => { retry = undefined; });

  async function request<T>(route: Route, value: unknown, parse: (raw: unknown) => T): Promise<T | undefined> {
    const id = lease.generation;
    if (!lease.current(id) || (route !== 'open' && !lease.token)) return;
    let key: string | undefined;
    if (route === 'write' || route === 'restore') {
      const body = value instanceof Blob ? value : JSON.stringify(value);
      key = retry?.body === body ? retry.key : crypto.randomUUID();
      retry = { body, key };
    }
    try {
      const response = await post(route, lease.token, value, lease.signal, key);
      if (!lease.current(id)) return;
      if (response.status === 401 || response.status === 403) {
        lease.lock();
        return;
      }
      if (!response.ok) {
        if (response.status === 409) {
          const change = changedPreview.safeParse(await response.json());
          if (!lease.current(id)) return;
          if (change.success) throw new PreviewChanged(change.data);
        }
        throw new RequestFailed(response.status);
      }
      const raw: unknown = route === 'export' ? await response.blob() : await response.json();
      if (!lease.current(id)) return;
      const result = parse(raw);
      if (key) retry = undefined;
      return result;
    } catch (error) {
      if (!lease.current(id)) return;
      if (error instanceof PreviewChanged || error instanceof RequestFailed) throw error;
      throw new RequestFailed(0);
    }
  }

  function read<Q extends VaultQuery>(query: Q): Promise<Result<Q['op']> | undefined> {
    return request('read', VaultQuerySchema.parse(query), raw =>
      VaultResults[query.op].parse(raw) as Result<Q['op']>);
  }

  return {
    lease, read,
    async open() {
      const result = await request('open', {}, raw => grant.parse(raw));
      return !!result && lease.accept(result);
    },
    write<C extends VaultCommand>(command: C): Promise<Result<C['op']> | undefined> {
      return request('write', VaultCommandSchema.parse(command), raw =>
        VaultResults[command.op].parse(raw) as Result<C['op']>);
    },
    exportArchive: () => request('export', {}, raw => z.instanceof(Blob)
      .refine(file => file.type === 'application/octet-stream' && file.size > 0).parse(raw)),
    restore: (file: Blob) => request('restore', file, raw => VaultResults.restore.parse(raw)),
  };
}

export type Transport = ReturnType<typeof createTransport>;
