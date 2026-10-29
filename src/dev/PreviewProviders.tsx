import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls, ContactShadows } from '@react-three/drei'
import {
  FileInputProvider, InstanceStateContext, ItemProvider, SharedFileProvider, XRiftContext,
  type FileInputRequest, type SharedFileContextValue, type SharedFileInfo, type XRiftContextValue,
} from '@xrift/world-components'
import { ImageSourceContext } from '../FrameImage'
import { Item } from '../Item'
import { readSharedImage } from '../frame-state'

const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
type Failure = 'none' | 'upload' | 'lock'

function PreviewCamera() {
  const { camera, size } = useThree()
  useEffect(() => {
    const distance = Math.max(6.8, 7 * size.height / Math.max(size.width, 1))
    camera.position.set(0, 1.2 + distance * 0.13, distance)
    camera.lookAt(0, 1.2, 0)
    camera.updateProjectionMatrix()
  }, [camera, size.width, size.height])
  return null
}

function PreviewFrame({ id, viewer, children }: { id: string; viewer: boolean; children: ReactNode }) {
  return <ItemProvider id={id} placedBy={{ id: 'preview-owner', displayName: 'プレビュー設置者', avatarUrl: null, isLocalUser: !viewer }}>{children}</ItemProvider>
}

export function Preview() {
  const [states, setStates] = useState<Map<string, unknown>>(() => new Map())
  const [request, setRequest] = useState<FileInputRequest | null>(null)
  const [viewer, setViewer] = useState(false)
  const [failure, setFailure] = useState<Failure>('none')
  const [epoch, setEpoch] = useState(0)
  const [log, setLog] = useState('画像を選ぶと、ここで保存処理を確認できます。')
  const files = useRef(new Map<string, SharedFileInfo>())
  const urls = useRef(new Map<string, string>())
  const failureRef = useRef(failure); failureRef.current = failure
  const picker = useRef<FileInputRequest | null>(null)
  const xr = useMemo<XRiftContextValue>(() => {
    const objects: XRiftContextValue['interactableObjects'] = new Set()
    return { baseUrl: '/', interactableObjects: objects, registerInteractable: object => { objects.add(object) }, unregisterInteractable: object => { objects.delete(object) } }
  }, [])
  const sendState = useCallback((key: string, value: unknown) => setStates(previous => new Map(previous).set(key, value)), [])
  const resolveImage = useCallback((url: string) => urls.current.get(url) ?? url, [])
  const requestFileInput = useCallback((value: FileInputRequest) => {
    if (picker.current) { value.onCancel?.(); return }
    picker.current = value; setRequest(value)
  }, [])
  const closePicker = useCallback(() => { picker.current = null; setRequest(null) }, [])
  const shared = useMemo<SharedFileContextValue>(() => ({
    async getSharedFiles() { return [...files.current.values()] },
    async uploadSharedFile(file, onProgress, options) {
      setLog('ローカルでアップロード処理を再現しています。')
      for (const value of [15, 55, 100]) { await delay(180); onProgress?.(value) }
      if (failureRef.current === 'upload') { setLog('アップロード失敗を再現しました。'); throw new Error('プレビューで設定したアップロードエラー') }
      const id = crypto.randomUUID()
      const publicUrl = `https://image-frame-preview.invalid/${id}`
      urls.current.set(publicUrl, URL.createObjectURL(file))
      const result: SharedFileInfo = { id, publicUrl, fileName: file.name, contentType: file.type, fileSize: file.size, locked: false,
        description: options?.description ?? null, metadata: options?.metadata ?? null, createdAt: new Date().toISOString() }
      files.current.set(id, result)
      return result
    },
    async setSharedFileLock(id, locked) {
      await delay(180)
      if (failureRef.current === 'lock') { setLog('保存後のロック失敗を再現しました。'); throw new Error('プレビューで設定したロックエラー') }
      const file = files.current.get(id)
      if (!file) throw new Error('保存済みの画像が見つかりません。')
      const next = { ...file, locked }; files.current.set(id, next)
      setLog(`「${file.fileName}」をローカルで保存・保護しました。XRift へは送信していません。`)
      return next
    },
    async updateSharedFile() { throw new Error('このプレビューではファイル情報を編集しません。') },
    async deleteSharedFile() { throw new Error('額縁はファイルを自動削除しません。') },
  }), [])
  useEffect(() => () => { for (const url of urls.current.values()) URL.revokeObjectURL(url) }, [])

  function activate(id: string) {
    for (const object of xr.interactableObjects) {
      if (object.userData.id === `image-frame-select:${id}` && object.userData.enabled) { object.userData.onInteract(); break }
    }
  }
  function restore() { setStates(new Map()); setEpoch(value => value + 1); setLog('同期状態をリセットしました。保存済み画像から復元しています。') }
  const left = readSharedImage(states.get('image-frame:left'), 'left')
  const right = readSharedImage(states.get('image-frame:right'), 'right')

  return <main className="preview">
    <header><div><span className="eyebrow">XRIFT / IMAGE FRAME</span><h1>一枚から、空間をつくる。</h1></div><span className="preview-badge">ローカルプレビュー</span></header>
    <div className="workspace">
      <section className="stage" aria-label="額縁の3Dプレビュー">
        <Canvas shadows camera={{ position: [0, 2.1, 6.8], fov: 43 }} gl={{ preserveDrawingBuffer: true }}>
          <color attach="background" args={['#17262b']} />
          <PreviewCamera />
          <ambientLight intensity={1.5} />
          <directionalLight position={[2, 5, 4]} intensity={3} castShadow />
          <XRiftContext.Provider value={xr}>
            <FileInputProvider value={{ requestFileInput, isActive: request !== null }}>
              <SharedFileProvider value={shared}>
                <InstanceStateContext.Provider value={{ states, sendState }}>
                  <ImageSourceContext.Provider value={resolveImage}>
                    <PreviewFrame id="left" viewer={viewer} key={`left-${epoch}`}><Item position={[-1.3, 0, 0]} /></PreviewFrame>
                    <PreviewFrame id="right" viewer={viewer} key={`right-${epoch}`}><Item position={[1.3, 0, 0]} /></PreviewFrame>
                  </ImageSourceContext.Provider>
                </InstanceStateContext.Provider>
              </SharedFileProvider>
            </FileInputProvider>
          </XRiftContext.Provider>
          <ContactShadows position={[0, -0.25, 0]} opacity={0.35} scale={15} blur={2.8} far={5} />
          <OrbitControls target={[0, 1.2, 0]} minDistance={3} maxDistance={12} maxPolarAngle={Math.PI / 2} />
        </Canvas>
        <div className="stage-caption">ドラッグで回転 · スクロールでズーム</div>
      </section>
      <aside>
        <span className="eyebrow">YOUR IMAGE, YOUR SPACE</span><h2>画像を飾る</h2>
        <p>写真やイラストを選んで、額縁に表示します。縦長の画像も、全体が収まります。</p>
        <div className="frame-actions">
          <button disabled={viewer || !!request} onClick={() => activate('left')}>左の額縁に画像を選ぶ <span>↗</span></button>
          <button disabled={viewer || !!request} onClick={() => activate('right')}>右の額縁に画像を選ぶ <span>↗</span></button>
        </div>
        <p className="hint">PNG / JPEG / WebP<br />10 MiB 以下・縦横それぞれ 4096 px 以下</p>
        <div className="local-notice">XRift へ送信しません。<br />このページを閉じると、プレビューの画像は消えます。</div>
        <details><summary>開発用の確認</summary>
          <label className="toggle"><input type="checkbox" checked={viewer} onChange={event => setViewer(event.target.checked)} />閲覧者として表示</label>
          <label>失敗の再現<select value={failure} onChange={event => setFailure(event.target.value as Failure)}>
            <option value="none">正常</option><option value="upload">アップロード失敗</option><option value="lock">保存後のロック失敗</option>
          </select></label>
          <button className="secondary" onClick={restore}>保存した画像から復元</button>
          <output data-testid="shared-state">左: {left ? `${left.width} × ${left.height}` : '同期データなし'} / 右: {right ? `${right.width} × ${right.height}` : '同期データなし'}</output>
        </details>
        <p className="event-log" role="status">{log}</p>
      </aside>
    </div>
    <footer><span>IMAGE FRAME / 01</span><span>ローカル画像から始める、小さな展示。</span></footer>
    {request && <FileDialog request={request} onClose={closePicker} />}
  </main>
}

function FileDialog({ request, onClose }: { request: FileInputRequest; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const cancel = useCallback(() => { request.onCancel?.(); onClose() }, [request, onClose])
  useEffect(() => {
    input.current?.focus()
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cancel])
  function select(files: FileList | null) { if (files?.length) { request.onSelect([files[0]]); onClose() } }
  return <div className="dialog-shade">
    <section role="dialog" aria-modal="true" aria-labelledby="picker-title" className="file-dialog"
      onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); select(event.dataTransfer.files) }}>
      <span className="eyebrow">ADD AN IMAGE</span><h2 id="picker-title">飾る画像を選んでください</h2>
      <p>この枠に画像をドラッグ＆ドロップできます。</p>
      <input ref={input} aria-label="画像ファイル" type="file" accept={request.accept} onChange={event => select(event.target.files)} />
      <p className="hint">プレビュー用です。XRift へは送信しません。</p>
      <button className="secondary" onClick={cancel}>キャンセル</button>
    </section>
  </div>
}
