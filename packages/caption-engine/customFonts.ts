// Cross-thread custom FontFace manager for local .ttf / .woff2 / .otf uploads.
// Stores font binaries locally in Flash Clip's OPFS/IDB storage so both Live Preview
// (document.fonts) and WebCodecs 4K/Alpha Worker Exports (self.fonts) render identical typography.

const loadedFamilies = new Set<string>()

export function sanitizeFontFamily(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '')
  const suffix = Math.random().toString(36).slice(2, 7)
  return `FlashCustom_${(base || 'Font').slice(0, 20)}_${suffix}`
}

export async function registerFontBuffer(
  familyName: string,
  buffer: ArrayBuffer,
  fontSet: FontFaceSet,
): Promise<string> {
  if (loadedFamilies.has(familyName)) return familyName
  const face = new FontFace(familyName, buffer, { weight: '100 900' })
  const loaded = await face.load()
  fontSet.add(loaded)
  loadedFamilies.add(familyName)
  return familyName
}

export async function loadStoredCustomFont(
  fontId: string,
  familyName: string,
  readBlob: (id: string) => Promise<Blob>,
  fontSet: FontFaceSet,
): Promise<boolean> {
  if (!fontId || !familyName) return false
  if (loadedFamilies.has(familyName)) return true
  try {
    const blob = await readBlob(fontId)
    const buffer = await blob.arrayBuffer()
    await registerFontBuffer(familyName, buffer, fontSet)
    return true
  } catch {
    return false
  }
}
