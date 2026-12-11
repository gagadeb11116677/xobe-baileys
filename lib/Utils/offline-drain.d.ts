import type { EventEmitter } from 'events';
import type { BinaryNode } from '../WABinary/index.js';
import type { ILogger } from './logger.js';

export type OfflineDrainOptions = {
  logger?: ILogger;
  batchSize?: number;
  idleMs?: number;
  emptyResponseTimeoutMs?: number;
  maxRequests?: number;
};

export type OfflineDrainSocket = {
  ws: EventEmitter;
  sendNode: (node: BinaryNode) => Promise<unknown>;
};

export declare const installOfflineDrain: (
  sock: OfflineDrainSocket,
  options?: OfflineDrainOptions,
) => {
  stop: () => void;
  getState: () => { draining: boolean; inFlight: boolean; framesInBatch: number; requests: number; stopped: boolean };
};

export declare const installStatusAck: (args: {
  ws: EventEmitter;
  sendMessageAck: (node: BinaryNode) => Promise<unknown>;
  logger?: ILogger;
}) => { stop: () => void };
