import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/source-serif-4'
import './styles/index.css'
import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { router } from './app/routes'
import { queryClient } from './app/session'
import { installPreviewShims } from './app/preview'
import { applyTheme } from './app/theme'

applyTheme()

if (import.meta.env.VITE_PREVIEW === 'true') installPreviewShims()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
