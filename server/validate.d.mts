export function validData(data: unknown): data is import('../src/model.ts').Data
export function validSlotKey(key: unknown): boolean
export function sameRevision(submitted: string, current: string): boolean
export function hasNewLessonCollision(
  before: import('../src/model.ts').Lesson[],
  after: import('../src/model.ts').Lesson[],
): boolean
