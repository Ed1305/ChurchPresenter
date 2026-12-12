import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/app.css'
import { Console } from './console/Console'
import { Display } from './display/Display'
import { Stage } from './stage/Stage'

function Router() {
  const [hash, setHash] = useState(location.hash.replace(/^#/, '') || '/')
  useEffect(() => {
    const h = () => setHash(location.hash.replace(/^#/, '') || '/')
    window.addEventListener('hashchange', h)
    return () => window.removeEventListener('hashchange', h)
  }, [])
  if (hash.startsWith('/display')) return <Display />
  if (hash.startsWith('/stage')) return <Stage />
  return <Console />
}

createRoot(document.getElementById('root')!).render(<StrictMode><Router /></StrictMode>)
