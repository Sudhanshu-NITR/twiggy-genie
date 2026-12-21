import { EventEmitter } from 'node:events';

/** In-process pub/sub used to push cart and order updates to a user's open browser tabs (SSE). */
export interface UserEvent { type: 'order' | 'cart' | 'group'; userId: string; data: unknown }
const bus = new EventEmitter();
bus.setMaxListeners(0);

export const publish = (e: UserEvent): void => { bus.emit('event', e); };
export function subscribe(userId: string, fn: (e: UserEvent) => void): () => void {
  const handler = (e: UserEvent) => { if (e.userId === userId) fn(e); };
  bus.on('event', handler);
  return () => bus.off('event', handler);
}
