import { useEffect, useState } from 'react';
import { API } from './base';
import type { Mode, Zone } from '../../shared/types';

export async function adminApi<T>(key: string, path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(API + path, {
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
  useEffect(() => { fetch(API + '/api/zones').then((r) => r.json()).then(setZones).catch(() => setZones([])); }, []);
  return zones;
}

/** Looks up whether a session is zone based or participant based once its 6-character code is typed. */
export function useSessionMode(code: string) {
  const [mode, setMode] = useState<Mode | null>(null);
  useEffect(() => {
    setMode(null);
    if (code.length !== 6) return;
    let dead = false;
    fetch(API + '/api/session/' + code).then((r) => (r.ok ? r.json() : null)).then((d) => { if (!dead) setMode(d?.mode ?? null); }).catch(() => {});
    return () => { dead = true; };
  }, [code]);
  return mode;
}
