import { useEffect, useState } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'

/** Render Japanese with the browser's fonts; no remote font or MSDF atlas is required. */
export function FrameLabel({ text, width, height, color = '#ffffff', fontSize = 40 }: {
  text: string; width: number; height: number; color?: string; fontSize?: number
}) {
  const [texture, setTexture] = useState<CanvasTexture | null>(null)
  useEffect(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = Math.max(64, Math.ceil(1024 * height / width))
    const context = canvas.getContext('2d')
    if (!context) return
    context.font = `500 ${fontSize}px "Noto Sans CJK JP", "Noto Sans JP", sans-serif`
    context.fillStyle = color
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    const lines: string[] = []
    for (const paragraph of text.split('\n')) {
      let line = ''
      for (const char of paragraph) {
        if (line && context.measureText(line + char).width > canvas.width - 32) { lines.push(line); line = '' }
        line += char
      }
      lines.push(line)
    }
    const lineHeight = Math.min(fontSize * 1.45, (canvas.height - 16) / Math.max(lines.length, 1))
    for (let i = 0; i < lines.length; i++) context.fillText(lines[i], canvas.width / 2, canvas.height / 2 + (i - (lines.length - 1) / 2) * lineHeight)
    const next = new CanvasTexture(canvas)
    next.colorSpace = SRGBColorSpace
    setTexture(next)
    return () => next.dispose()
  }, [text, width, height, color, fontSize])
  if (!texture) return null
  return <mesh>
    <planeGeometry args={[width, height]} />
    <meshBasicMaterial map={texture} transparent toneMapped={false} depthWrite={false} />
  </mesh>
}
