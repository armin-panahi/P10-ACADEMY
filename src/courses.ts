export type CourseLesson = {
  id: string
  title: string
  description: string
  media: string
  duration: number
}
export type Course = {
  id: string
  version: string
  title: string
  description: string
  published: boolean
  studentIds: string[]
  lessons: CourseLesson[]
}
export type AdminCatalog = {
  courses: Course[]
  progress: { studentId: string; lessonId: string; completed: boolean; position: number }[]
  enabledIds: string[]
}
export type StudentCourse = Pick<Course, 'id' | 'title' | 'description'> & {
  lessons: (CourseLesson & { completed: boolean; position: number; updatedAt: number })[]
}

const errors: Record<string, string> = {
  unauthorized: 'نشست پایان یافته است. دوباره وارد شوید.',
  conflict: 'این دوره هم‌زمان تغییر کرده است. فهرست را تازه کنید و دوباره ویرایش کنید.',
  missing_video: 'ویدئو در دسترس نیست. آن را دوباره بارگذاری کنید.',
  not_found: 'دسترسی به این درس تغییر کرده است. فهرست دوره‌ها را تازه کنید.',
  invalid_data: 'مشخصات دوره و فهرست دانش‌آموزان را بررسی کنید.',
  too_large: 'حجم اطلاعات فهرست دوره‌ها از حد مجاز بیشتر است.',
}

let localUpload = false
async function request<T>(operation: string, fields: object = {}, studentId?: string): Promise<T> {
  const action = studentId === undefined ? 'courses' : 'studentCourses'
  const response = await fetch('/api/academy', {
    method: 'POST',
    cache: 'no-store',
    keepalive: operation === 'progress' || operation === 'discard',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, operation, studentId, ...fields }),
    signal: AbortSignal.timeout(45000),
  }).catch(() => null)
  const result = await response?.json().catch(() => null)
  if (!response?.ok || !result)
    throw new Error(errors[result?.error] ?? 'ارتباط با بخش دوره‌ها برقرار نشد. دوباره تلاش کنید.')
  return result
}

export async function loadCourses(): Promise<AdminCatalog> {
  const result = await request<AdminCatalog & { localUpload: boolean }>('list')
  localUpload = result.localUpload
  return result
}
export const saveCourse = (course: Course) => request<AdminCatalog>('save', { course })
export const deleteCourse = ({ id, version }: Course) =>
  request<AdminCatalog>('delete', { course: { id, version } })
export const discardVideo = (media: string) => request<void>('discard', { media })
export const loadStudentCourses = (studentId: string) => request<StudentCourse[]>('list', {}, studentId)
export const saveProgress = (
  lessonId: string,
  position: number,
  completed: boolean,
  studentId: string,
  media: string,
) => request<void>('progress', { lessonId, position, completed, media }, studentId)
export function videoUrl(media: string, role: 'admin' | 'student') {
  return '/api/video?' + new URLSearchParams({ role, media })
}

// The loopback preview has its own files. Deployed uploads go directly to the
// private store with a one-file token from the authenticated video endpoint.
function sendLocal(
  file: File,
  media: string,
  contentType: string,
  progress: (percent: number) => void,
  signal: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    const req = new XMLHttpRequest()
    req.open('POST', '/api/video?media=' + encodeURIComponent(media))
    req.setRequestHeader('Content-Type', contentType)
    req.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.floor((100 * e.loaded) / e.total))
    }
    req.onload = () => (req.status === 200 ? resolve() : reject())
    req.onerror = req.onabort = () => reject()
    const abort = () => req.abort()
    signal.throwIfAborted()
    signal.addEventListener('abort', abort, { once: true })
    req.onloadend = () => signal.removeEventListener('abort', abort)
    req.send(file)
  })
}

export async function uploadVideo(
  file: File,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
) {
  const ext = file.name.toLowerCase().split('.').pop()
  if (!['mp4', 'webm'].includes(ext ?? '') || !file.size || file.size > 1024 ** 3)
    throw new Error('یک فایل MP4 یا WebM با حجم حداکثر ۱ گیگابایت انتخاب کنید.')
  const contentType = 'video/' + ext
  const media = crypto.randomUUID() + '.' + ext
  try {
    if (localUpload) await sendLocal(file, media, contentType, onProgress, signal)
    else {
      const { upload } = await import('@vercel/blob/client')
      signal.throwIfAborted()
      await upload('courses/' + media, file, {
        access: 'private',
        handleUploadUrl: '/api/video',
        contentType,
        multipart: file.size > 8 * 1024 ** 2,
        abortSignal: signal,
        onUploadProgress: (event) => onProgress(Math.round(event.percentage)),
      })
    }
    return media
  } catch {
    // The server also expires abandoned uploads if this tab is closed.
    void discardVideo(media).catch(() => {})
    throw new Error('بارگذاری کامل نشد. اتصال و حجم فایل را بررسی و دوباره تلاش کنید.')
  }
}
