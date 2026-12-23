import { EventEmitter } from 'node:events';

/**
 * Content-free availability change broadcaster (Section 10).
 * Customers NEVER receive another customer's PII — only { shopSlug, date }.
 * Clients react by refetching available slots from the server.
 */
export interface AvailabilityChangedEvent {
  shopId: string;
  shopSlug: string;
  date: string;
}

export class AvailabilityBroadcaster {
  private readonly emitter = new EventEmitter();

  publish(event: AvailabilityChangedEvent): void {
    this.emitter.emit('availability_changed', event);
  }

  subscribe(listener: (event: AvailabilityChangedEvent) => void): () => void {
    this.emitter.on('availability_changed', listener);
    return () => this.emitter.off('availability_changed', listener);
  }
}

