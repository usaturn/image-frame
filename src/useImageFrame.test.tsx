import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  FileInputProvider, InstanceStateContext, ItemProvider, SharedFileProvider,
  type FileInputRequest, type SharedFileContextValue, type SharedFileInfo,
} from '@xrift/world-components'
import { imageMetadata } from './frame-state'
import { useImageFrame } from './useImageFrame'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(r => { resolve = r })
  return { promise, resolve }
}

function saved(id: string, placement = 'left'): SharedFileInfo {
  return {
    id, fileName: '写真 空.png', contentType: 'image/png', fileSize: 8,
    publicUrl: `https://images.example/${id}.png`, locked: true, description: null,
    metadata: imageMetadata(placement, 320, 240), createdAt: new Date().toISOString(),
  }
}

function png() {
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
  const file = new File([bytes], '写真 空.png', { type: 'image/png' })
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer })
  return file
}

let root: Root
let container: HTMLDivElement
let current: ReturnType<typeof useImageFrame>
let request: FileInputRequest
let placement: string
let editable: boolean
let states: Map<string, unknown>
let services: SharedFileContextValue
const sendState = vi.fn()
const openPicker = vi.fn((value: FileInputRequest) => { request = value })

function Probe() { current = useImageFrame(); return null }
function Providers({ children }: { children: ReactNode }) {
  return <ItemProvider id={placement} placedBy={{ id: 'owner', displayName: null, avatarUrl: null, isLocalUser: editable }}>
    <FileInputProvider value={{ requestFileInput: openPicker, isActive: false }}>
      <SharedFileProvider value={services}>
        <InstanceStateContext.Provider value={{ states, sendState }}>{children}</InstanceStateContext.Provider>
      </SharedFileProvider>
    </FileInputProvider>
  </ItemProvider>
}
async function render() { await act(async () => root.render(<Providers><Probe /></Providers>)) }
async function choose() {
  await act(async () => current.selectImage())
  await act(async () => { await request.onSelect([png()]) })
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 320, height: 240, close: vi.fn() })))
  sendState.mockReset(); openPicker.mockClear()
  placement = 'left'; editable = true; states = new Map()
  const result = saved('new')
  services = {
    getSharedFiles: vi.fn(async () => []),
    uploadSharedFile: vi.fn(async () => ({ ...result, locked: false })),
    setSharedFileLock: vi.fn(async () => result),
    updateSharedFile: vi.fn(), deleteSharedFile: vi.fn(),
  }
  container = document.createElement('div'); document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals() })

describe('frame upload and recovery', () => {
  it('keeps a newly shared image when an older restoration finishes later', async () => {
    // 遅い復元で新しい選択が黙って古い画像に戻るのを防ぐ。
    const pending = deferred<SharedFileInfo[]>()
    services.getSharedFiles = vi.fn(() => pending.promise)
    await render(); await choose()
    const accepted = current.image
    expect(accepted?.fileId).toBe('new')
    await act(async () => pending.resolve([saved('old')]))
    expect(current.image).toEqual(accepted)
    expect(sendState).toHaveBeenCalledTimes(1)
  })

  it('retains the previous image without publishing or deleting after a lock failure', async () => {
    // アップロード後の部分失敗を成功扱いし、元の展示を失うことを防ぐ。
    services.getSharedFiles = vi.fn(async () => [saved('old')])
    services.setSharedFileLock = vi.fn(async () => { throw new Error('lock unavailable') })
    await render()
    const previous = current.image
    expect(previous).not.toBeNull()
    await choose()
    expect(current.image).toEqual(previous)
    expect(sendState).not.toHaveBeenCalled()
    expect(services.deleteSharedFile).not.toHaveBeenCalled()
    expect(current.busy).toBe(false)
    expect(current.message).toContain('lock unavailable')
  })

  it('preserves the partial-save failure result when a delayed listing finishes', async () => {
    // 外部保存が済んだ部分失敗の結果を遅い復元で黙って失わない。
    const listing = deferred<SharedFileInfo[]>()
    services.getSharedFiles = vi.fn(() => listing.promise)
    services.setSharedFileLock = vi.fn(async () => { throw new Error('lock unavailable') })
    await render(); await choose()
    const result = current.message
    expect(result).toContain('lock unavailable')
    await act(async () => listing.resolve([saved('old')]))
    expect(current.message).toBe(result)
  })

  it('submits at most once while the picker and upload are pending', async () => {
    // 連打や重複コールバックで共有ファイルが二重作成されるのを防ぐ。
    const pending = deferred<SharedFileInfo>()
    services.uploadSharedFile = vi.fn(() => pending.promise)
    await render()
    await act(async () => { current.selectImage(); current.selectImage() })
    expect(openPicker).toHaveBeenCalledTimes(1)
    let completed: unknown
    await act(async () => { completed = request.onSelect([png()]); request.onSelect([png()]) })
    expect(services.uploadSharedFile).toHaveBeenCalledTimes(1)
    await act(async () => { pending.resolve(saved('new')); await completed })
    expect(sendState).toHaveBeenCalledTimes(1)
  })

  it('does not complete an upload on a different placement or expose the former placement image', async () => {
    // 配置切替後に古い非同期処理が別の額縁を書き換えるのを防ぐ。
    services.getSharedFiles = vi.fn(async () => [saved('old')])
    const pending = deferred<SharedFileInfo>()
    services.uploadSharedFile = vi.fn(() => pending.promise)
    await render()
    await act(async () => current.selectImage())
    let completed: unknown
    await act(async () => { completed = request.onSelect([png()]) })
    placement = 'right'; await render()
    await act(async () => { pending.resolve(saved('new')); await completed })
    expect(sendState).not.toHaveBeenCalled()
    expect(services.setSharedFileLock).not.toHaveBeenCalled()
    expect(current.image).toBeNull()
  })

  it('does not publish or lock an unfinished upload after unmount', async () => {
    // 撤去された額縁の遅い処理が保存・同期状態を後から変更するのを防ぐ。
    const pending = deferred<SharedFileInfo>()
    services.uploadSharedFile = vi.fn(() => pending.promise)
    await render()
    await act(async () => current.selectImage())
    let completed: unknown
    await act(async () => { completed = request.onSelect([png()]) })
    await act(async () => root.render(null))
    await act(async () => { pending.resolve(saved('new')); await completed })
    expect(sendState).not.toHaveBeenCalled()
    expect(services.setSharedFileLock).not.toHaveBeenCalled()
  })

  it('rechecks edit permission when a selected file arrives', async () => {
    // 権限が変わった後のピッカー結果で意図しない保存を始めない。
    await render()
    await act(async () => current.selectImage())
    editable = false; await render()
    await act(async () => { await request.onSelect([png()]) })
    expect(services.uploadSharedFile).not.toHaveBeenCalled()
    expect(current.busy).toBe(false)
  })
})
