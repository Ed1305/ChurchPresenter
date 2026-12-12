import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './bridge'
import './styles/app.css'
import { Console } from './console/Console'
import { Display } from './display/Display'
import { Stage } from './stage/Stage'
import { Remote } from './remote/Remote'
import { Chords } from './stage/Chords'
import { isBrowser } from './bridge'

function Router() {
  const [hash, setHash] = useState(location.hash.replace(/^#/, '') || '/')
  useEffect(() => {
    const h = () => setHash(location.hash.replace(/^#/, '') || '/')
    window.addEventListener('hashchange', h)
    return () => window.removeEventListener('hashchange', h)
  }, [])
  if (hash.startsWith('/display')) return <Display />
  if (hash.startsWith('/obs')) return <Display obs />
  if (hash.startsWith('/stage')) return <Stage />
  if (hash.startsWith('/chords')) return <Chords />
  if (hash.startsWith('/remote')) return <Remote />
  // the operator console only runs inside the app; a browser gets the remote
  return isBrowser ? <Remote /> : <Console />
}

createRoot(document.getElementById('root')!).render(<StrictMode><Router /></StrictMode>)
