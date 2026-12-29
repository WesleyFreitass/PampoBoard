import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { SharedBoardView } from './components/share/SharedBoardView.tsx'

// Public read-only route: /share/:token
const shareMatch = window.location.pathname.match(/^\/share\/([^/]+)\/?$/)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {shareMatch ? <SharedBoardView shareId={decodeURIComponent(shareMatch[1])} /> : <App />}
  </StrictMode>,
)
