export type Slot = { day: number; time: string; minutes: number }
export type Student = {
  id: string
  name: string
  age: number | null
  grade: string
  phone: string
  subject: string
  fee: number
  slots: Slot[]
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
