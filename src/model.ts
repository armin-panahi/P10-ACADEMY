export type Slot = { day: number; time: string; minutes: number }
export type Learning = {
  level: string
  notes: string
  projects: string
  strengths: string
  focus: string
  topics: { id: string; title: string; state: 'todo' | 'current' | 'done' }[]
}
export type Student = {
  birthday?: string
  rates?: { date: string; fee: number }[]
  guardian?: string
  guardianPhone?: string
  joined?: string
  learning?: Learning
  online?: boolean
  meeting?: string
  id: string
  name: string
  age: number | null
  grade: string
  phone: string
  subject: string
  fee: number
  slots: Slot[]
  skippedSlots?: string[] // Weekly starts removed individually, YYYY-MM-DD/HH:mm.
  start: string
  archived: boolean
}
export type Lesson = {
  id: string
  studentId: string
  date: string
  time: string
  minutes: number
  status: 'planned' | 'held' | 'absent' | 'cancelled'
  fee: number
  topic: string
  homework: string
  completed?: boolean
  online?: boolean
  meeting?: string
}
export type Payment = {
  id: string
  studentId: string
  date: string
  amount: number
  lessonId: string | null
  note: string
}
export type Data = { students: Student[]; lessons: Lesson[]; payments: Payment[] }
