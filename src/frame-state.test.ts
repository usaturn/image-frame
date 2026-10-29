import { describe, expect, it } from 'vitest'
import type { SharedFileInfo } from '@xrift/world-components'
import { findSavedImage, imageMetadata, parseFrameImage } from './frame-state'

function saved(id: string, placement: string, time: number): SharedFileInfo {
  return {
    id, fileName: '展示 画像.png', contentType: 'image/png', fileSize: 400,
    publicUrl: `https://images.example/${id}.png`, locked: true, description: null,
    metadata: imageMetadata(placement, 640, 480), createdAt: new Date(time).toISOString(),
  }
}

describe('saved frame images', () => {
  it('restores only the newest complete image belonging to this placement', () => {
    // 別配置や保存未完了の画像を黙って展示しない。
    const older = saved('older', 'left', 1000)
    const selected = saved('selected', 'left', 2000)
    const foreign = saved('foreign', 'right', 3000)
    const incomplete = { ...saved('incomplete', 'left', 4000), locked: false }
    const malformed = saved('malformed', 'left', 5000)
    malformed.metadata = { ...malformed.metadata, width: '640pixels' }
    for (const files of [[older, foreign, selected, incomplete, malformed], [malformed, incomplete, selected, foreign, older]]) {
      expect(findSavedImage(files, 'left')?.fileId).toBe(selected.id)
    }
  })

  it('rejects unsafe URLs and nonnumeric dimensions in incoming shared state', () => {
    // 外部の状態を誤読して別の画像や不正な寸法を共有しない。
    const image = { fileId: 'image', url: 'https://images.example/picture.png', width: 640, height: 480 }
    expect(parseFrameImage(image)).toEqual(image)
    expect(parseFrameImage({ ...image, url: 'javascript:alert(1)' })).toBeNull()
    expect(parseFrameImage({ ...image, width: '640' })).toBeNull()
  })
})
