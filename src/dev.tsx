import { createRoot } from 'react-dom/client'
import { Preview } from './dev/PreviewProviders'
import './dev/preview.css'

const root = document.getElementById('root')
if (!root) throw new Error('Root element not found')
createRoot(root).render(<Preview />)
