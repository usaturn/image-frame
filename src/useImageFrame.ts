import { useEffect, useRef, useState } from 'react'
import { useFileInput, useInstanceState, useItem, useSharedFile } from '@xrift/world-components'
import { findSavedImage, imageMetadata, IMAGE_TYPES, inspectImage, MAX_FILE_SIZE, parseFrameImage, readSharedImage, type FrameImage } from './frame-state'

type Operation = { placementId: string; selected: boolean }
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)

export function useImageFrame() {
  const { id, placedBy } = useItem()
  const canEdit = placedBy?.isLocalUser === true
  const { requestFileInput } = useFileInput()
  const { uploadSharedFile, getSharedFiles, setSharedFileLock } = useSharedFile()
  const [shared, setShared] = useInstanceState<unknown>(`image-frame:${id}`, null)
  const [restored, setRestored] = useState<{ placementId: string; image: FrameImage | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [message, setMessage] = useState('保存済みの画像を確認しています…')
  const pending = useRef<Operation | null>(null)
  const messageOwner = useRef<'restoration' | 'operation'>('restoration')
  const alive = useRef(true)
  const live = useRef({ id, canEdit })
  live.current = { id, canEdit }

  useEffect(() => {
    alive.current = true
    pending.current = null
    messageOwner.current = 'restoration'
    setBusy(false); setProgress(null)
    return () => { alive.current = false; pending.current = null }
  }, [id])

  useEffect(() => {
    let cancelled = false
    setRestored(null)
    if (messageOwner.current === 'restoration') setMessage('保存済みの画像を確認しています…')
    getSharedFiles().then(files => {
      if (cancelled) return
      if (!Array.isArray(files)) throw new Error('保存済み画像の一覧を読み取れません。')
      setRestored({ placementId: id, image: findSavedImage(files, id) })
      // Restoration is display-only; it must never write back over a newer selection.
      if (messageOwner.current === 'restoration') setMessage('')
    }).catch(error => {
      if (!cancelled && messageOwner.current === 'restoration') setMessage(`保存済み画像を確認できませんでした: ${errorText(error)}`)
    })
    return () => { cancelled = true }
  }, [id, getSharedFiles])

  const active = (operation: Operation) => alive.current && pending.current === operation && live.current.id === operation.placementId
  const allowed = (operation: Operation) => active(operation) && live.current.canEdit
  const finish = (operation: Operation) => {
    if (!active(operation)) return
    pending.current = null
    setBusy(false); setProgress(null)
  }

  function selectImage() {
    if (!live.current.canEdit || pending.current) return
    const operation: Operation = { placementId: id, selected: false }
    pending.current = operation
    messageOwner.current = 'operation'
    setBusy(true); setMessage('画像を選んでください。')
    try {
      requestFileInput({
        id: `image-frame-file:${id}`, accept: IMAGE_TYPES.join(','), multiple: false, maxSize: MAX_FILE_SIZE,
        onCancel: () => { if (!operation.selected && active(operation)) { setMessage(''); finish(operation) } },
        onError: error => { if (!operation.selected && active(operation)) { setMessage(error.message); finish(operation) } },
        onSelect: async files => {
          if (operation.selected || !active(operation)) return
          operation.selected = true
          let uploaded = false
          try {
            if (!allowed(operation) || !files[0]) return
            setMessage('画像を確認しています…')
            const inspected = await inspectImage(files[0])
            if (!allowed(operation)) return
            setMessage('画像をアップロードしています…'); setProgress(0)
            const result = await uploadSharedFile(inspected.file, percent => {
              if (active(operation) && Number.isFinite(percent)) setProgress(Math.min(100, Math.max(0, percent)))
            }, { metadata: imageMetadata(id, inspected.width, inspected.height) })
            uploaded = true
            if (!allowed(operation)) return
            const image = parseFrameImage({ fileId: result.id, url: result.publicUrl, width: inspected.width, height: inspected.height })
            if (!image) throw new Error('保存先から有効な画像情報を取得できませんでした。')
            setMessage('画像の削除保護を設定しています…')
            const locked = await setSharedFileLock(result.id, true)
            if (!allowed(operation)) return
            if (locked.id !== result.id || locked.locked !== true) throw new Error('画像の削除保護を確認できませんでした。')
            setShared({ ...image, placementId: id })
            setMessage('画像を更新しました。')
          } catch (error) {
            if (active(operation)) setMessage(`${uploaded ? '画像の保存後に処理が失敗しました。現在の画像を保持します。' : '画像を変更できませんでした。'} ${errorText(error)}`)
          } finally { finish(operation) }
        },
      })
    } catch (error) {
      if (active(operation)) setMessage(`画像を選択できませんでした: ${errorText(error)}`)
      finish(operation)
    }
  }

  const image = readSharedImage(shared, id) ?? (restored?.placementId === id ? restored.image : null)
  return { image, canEdit, busy, progress, message, selectImage }
}
