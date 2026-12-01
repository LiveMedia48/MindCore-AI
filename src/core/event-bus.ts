export type EventHandler<T> = (event: T) => void | Promise<void>;

export class EventBus<TEvent> {
  readonly #handlers = new Set<EventHandler<TEvent>>();
  subscribe(handler: EventHandler<TEvent>): () => void {
    this.#handlers.add(handler);
    return () => this.#handlers.delete(handler);
  }
  async publish(event: TEvent): Promise<void> {
    const results = await Promise.allSettled([...this.#handlers].map((handler) => Promise.resolve().then(() => handler(event))));
    const failures = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
    if (failures.length) throw new AggregateError(failures.map((failure) => failure.reason), "One or more event handlers failed");
  }
  clear(): void { this.#handlers.clear(); }
  get size(): number { return this.#handlers.size; }
}
