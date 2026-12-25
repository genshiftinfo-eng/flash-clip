export type PendingEditorIntent =
  | { kind: 'files'; files: File[] }
  | { kind: 'url'; url: string }
  | { kind: 'action'; action: 'upload' | 'record' | 'sample' }
  | { kind: 'template'; styleId: number }
  | { kind: 'project'; projectId: string }

let pendingIntent: PendingEditorIntent | null = null

export function setPendingIntent(intent: PendingEditorIntent) {
  pendingIntent = intent
}

export function consumePendingIntent(): PendingEditorIntent | null {
  const next = pendingIntent
  pendingIntent = null
  return next
}
