import { createContext, useContext, useEffect, useState } from 'react'
import { SRGBColorSpace, Texture, TextureLoader } from 'three'
import type { FrameImage as ImageInfo } from './frame-state'

// Production uses the shared HTTPS URL unchanged; the preview resolves its local assets here.
export const ImageSourceContext = createContext<(url: string) => string>(url => url)

export function FrameImage({ image, onError }: { image: ImageInfo; onError: (message: string) => void }) {
  const resolve = useContext(ImageSourceContext)
  const [texture, setTexture] = useState<Texture | null>(null)
  const src = resolve(image.url)
  useEffect(() => {
    let cancelled = false
    const loaded = new TextureLoader().load(src, result => {
      if (cancelled) { result.dispose(); return }
      result.colorSpace = SRGBColorSpace
      setTexture(result)
    }, undefined, () => {
      if (!cancelled) onError('画像を表示できません。画像を差し替えるか、再入室してください。')
    })
    return () => { cancelled = true; loaded.dispose() }
  }, [src, onError])
  const factor = Math.min(1.84 / image.width, 1.18 / image.height)
  if (!texture) return null
  return <mesh position={[0, 1.6, 0.071]}>
    <planeGeometry args={[image.width * factor, image.height * factor]} />
    <meshBasicMaterial map={texture} transparent toneMapped={false} />
  </mesh>
}
