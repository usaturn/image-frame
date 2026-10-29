import type { SharedFileInfo } from '@xrift/world-components'

export const MAX_FILE_SIZE = 10 * 1024 * 1024
export const MAX_IMAGE_EDGE = 4096
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const

export type FrameImage = { fileId: string; url: string; width: number; height: number }

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function dimension(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_IMAGE_EDGE
}

export function parseFrameImage(value: unknown): FrameImage | null {
  if (!record(value) || typeof value.fileId !== 'string' || !value.fileId.trim() ||
      typeof value.url !== 'string' || !dimension(value.width) || !dimension(value.height)) return null
  try {
    const url = new URL(value.url)
    if (url.protocol !== 'https:' || url.username || url.password) return null
  } catch { return null }
  return { fileId: value.fileId, url: value.url, width: value.width, height: value.height }
}

export function imageMetadata(placementId: string, width: number, height: number): Record<string, string> {
  return { app: 'xrift-image-frame', version: '1', placementId, width: String(width), height: String(height) }
}

export function findSavedImage(files: SharedFileInfo[], placementId: string): FrameImage | null {
  const candidates: { image: FrameImage; time: number }[] = []
  for (const file of files) {
    if (!record(file) || file.locked !== true || !record(file.metadata)) continue
    const meta = file.metadata
    if (meta.app !== 'xrift-image-frame' || meta.version !== '1' || meta.placementId !== placementId ||
        !IMAGE_TYPES.some(type => type === file.contentType) ||
        typeof meta.width !== 'string' || !/^[1-9][0-9]*$/.test(meta.width) ||
        typeof meta.height !== 'string' || !/^[1-9][0-9]*$/.test(meta.height)) continue
    const image = parseFrameImage({ fileId: file.id, url: file.publicUrl, width: Number(meta.width), height: Number(meta.height) })
    const time = typeof file.createdAt === 'string' ? Date.parse(file.createdAt) : NaN
    if (image && Number.isFinite(time)) candidates.push({ image, time })
  }
  candidates.sort((a, b) => b.time - a.time || (a.image.fileId < b.image.fileId ? 1 : a.image.fileId > b.image.fileId ? -1 : 0))
  return candidates[0]?.image ?? null
}

export function readSharedImage(value: unknown, placementId: string): FrameImage | null {
  return record(value) && value.placementId === placementId ? parseFrameImage(value) : null
}

/** Inspect the actual bytes and decode before making any upload request. */
export async function inspectImage(file: File): Promise<{ file: File; width: number; height: number }> {
  if (file.size === 0 || file.size > MAX_FILE_SIZE) throw new Error('画像は空でない 10 MiB 以下のファイルを選んでください。')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte)
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
  const webp = bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
  const type = png ? 'image/png' : jpeg ? 'image/jpeg' : webp ? 'image/webp' : null
  if (!type || (file.type && file.type !== type)) throw new Error('PNG・JPEG・WebP の画像ファイルを選んでください。')
  const normalized = file.type === type ? file : new File([file], file.name, { type })
  let bitmap: ImageBitmap
  try { bitmap = await createImageBitmap(normalized) }
  catch { throw new Error('画像を読み取れません。別の画像を選んでください。') }
  try {
    if (!dimension(bitmap.width) || !dimension(bitmap.height)) throw new Error('画像の幅と高さはそれぞれ 4096 px 以下にしてください。')
    return { file: normalized, width: bitmap.width, height: bitmap.height }
  } finally { bitmap.close() }
}
