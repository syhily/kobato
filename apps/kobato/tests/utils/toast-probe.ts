import { toast, type ToastT } from 'sonner'

function isVisibleToast(entry: ToastT | { id: string | number; dismiss: boolean }): entry is ToastT {
  return 'title' in entry
}

export function activeToasts(type?: 'error' | 'success' | 'warning' | 'default'): ToastT[] {
  return toast
    .getToasts()
    .filter(isVisibleToast)
    .filter((t) => type === undefined || (type === 'default' ? t.type === undefined : t.type === type))
}

export function toastSnapshots(type: 'error' | 'success' | 'warning' | 'default') {
  return activeToasts(type).map((t) => ({ title: t.title, description: t.description }))
}

export function clearTestToasts(): void {
  toast.dismiss()
}
