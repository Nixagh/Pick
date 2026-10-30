import { EventEmitter } from 'events';
import type { DataScope } from '@banpick/shared';

export const dataEvents = new EventEmitter();

export const emitDataChanged = (scopes: DataScope[]): void => {
  if (scopes.length === 0) return;
  dataEvents.emit('changed', scopes);
};
