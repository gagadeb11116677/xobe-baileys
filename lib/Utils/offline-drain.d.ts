import type { EventEmitter } from 'events';
import type { BinaryNode } from '../WABinary/index.js';
import type { ILogger } from './logger.js';

export type OfflineDrainOptions = {
  logger?: ILogger;
  batchSize?: number;
  idleMs?: number;
  maxRequests?: number;
};

export type OfflineDrainSocket = {
  ws: EventEmitter;
  sendNode: (node: BinaryNode) => Promise<unknown>;
  sendMessageAck: (node: BinaryNode) => Promise<void>;
};

export declare const installOfflineDrain: (
  sock: OfflineDrainSocket,
  options?: OfflineDrainOptions,
) => { stop: () => void };
