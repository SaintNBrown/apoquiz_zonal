import { io, type ManagerOptions, type SocketOptions } from 'socket.io-client';

/** Where the quiz server lives. Empty means the same address as the website (the default). */
export const API = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '');

export const connect = (opts: Partial<ManagerOptions & SocketOptions>) => (API ? io(API, opts) : io(opts));
