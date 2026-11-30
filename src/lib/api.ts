import { useEffect, useState } from 'react';
import type { Zone } from '../../shared/types';

export async function adminApi<T>(key: string, path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: { 'content-type': 'application/json', 'x-admin-key': key },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'Request failed.');
  return data as T;
}

export function useZones() {
  const [zones, setZones] = useState<Zone[]>([]);
  useEffect(() => { fetch('/api/zones').then((r) => r.json()).then(setZones).catch(() => setZones([])); }, []);
  return zones;
}
