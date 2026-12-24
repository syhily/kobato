export interface TaskQueue {
  enqueue<T>(run: () => Promise<T>): Promise<T>
  clear(): void
}

export function createTaskQueue(): TaskQueue {
  let tail: Promise<void> = Promise.resolve()
  return {
    enqueue<T>(run: () => Promise<T>): Promise<T> {
      const task = tail.then(run, run)
      tail = task.then(
        () => undefined,
        () => undefined,
      )
      return task
    },
    clear(): void {
      tail = Promise.resolve()
    },
  }
}
