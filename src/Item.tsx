import { useCallback, useEffect, useState } from 'react'
import { Interactable, useItem } from '@xrift/world-components'
import { FrameImage } from './FrameImage'
import { FrameLabel } from './FrameLabel'
import { useImageFrame } from './useImageFrame'

export type ItemProps = { position?: [number, number, number]; scale?: number }

export function Item({ position = [0, 0, 0], scale = 1 }: ItemProps = {}) {
  const { id } = useItem()
  return <group position={position} scale={scale}><ImageFrame key={id} /></group>
}

function ImageFrame() {
  const { id } = useItem()
  const frame = useImageFrame()
  const [loadError, setLoadError] = useState('')
  const onImageError = useCallback((message: string) => setLoadError(message), [])
  useEffect(() => setLoadError(''), [frame.image?.fileId])
  const enabled = frame.canEdit && !frame.busy
  const label = frame.busy ? '処理中…' : frame.canEdit ? (frame.image ? '画像を差し替える' : '画像を選ぶ') : '設置者が画像を変更できます'
  return <>
    <mesh position={[0, 1.6, 0]} castShadow>
      <boxGeometry args={[2.12, 1.50, 0.12]} />
      <meshStandardMaterial color="#17232b" roughness={0.65} metalness={0.25} />
    </mesh>
    <mesh position={[0, 1.6, 0.061]}>
      <planeGeometry args={[2.0, 1.38]} /><meshBasicMaterial color="#c4ad80" toneMapped={false} />
    </mesh>
    <mesh position={[0, 1.6, 0.064]}>
      <planeGeometry args={[1.95, 1.33]} /><meshBasicMaterial color="#f3f1ec" toneMapped={false} />
    </mesh>
    {frame.image && <FrameImage key={frame.image.fileId} image={frame.image} onError={onImageError} />}
    {!frame.image && <group position={[0, 1.6, 0.075]}>
      <FrameLabel width={1.8} height={0.5} fontSize={52} color="#455b60" text={'あなたの一枚を、ここに。\n下のボタンから画像を選んでください'} />
    </group>}
    <group position={[0, 0.54, 0.03]}>
      <Interactable id={`image-frame-select:${id}`} enabled={enabled} onInteract={frame.selectImage} interactionText={label}>
        <mesh onClick={event => { event.stopPropagation(); if (enabled) frame.selectImage() }}>
          <boxGeometry args={[2.12, 0.29, 0.10]} />
          <meshStandardMaterial color={enabled ? '#315e5c' : '#465054'} roughness={0.8} />
        </mesh>
      </Interactable>
      <group position={[0, 0, 0.06]}>
        <FrameLabel width={2.0} height={0.24} fontSize={50} text={label} />
      </group>
    </group>
    <group position={[0, 0.16, 0.08]}>
      <FrameLabel width={2.1} height={0.34} fontSize={32} color="#cee0de" text={(loadError || frame.message || 'PNG / JPEG / WebP · 10 MiB · 4096 px まで') + (frame.progress === null ? '' : `\n${Math.round(frame.progress)} %`)} />
    </group>
    <group position={[0, -0.12, 0.08]}>
      <FrameLabel width={2.1} height={0.23} fontSize={26} color="#99aeb0" text={'画像は公開 URL として保存されます。\nVR 中の画像選択は VR セッションを終了します。'} />
    </group>
  </>
}
