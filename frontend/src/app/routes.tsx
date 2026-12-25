import type { ComponentType } from 'react'
import { createBrowserRouter, createMemoryRouter, type RouteObject } from 'react-router'
import { Loading } from '@/components/ui'
import { AppShell, Authed, RequireAuth, RootLayout, RouteError } from './layouts'

const page = (path: string, load: () => Promise<{ default: ComponentType }>): RouteObject => ({
  path,
  lazy: async () => ({ Component: (await load()).default }),
})

// The single-file preview may run in a sandboxed frame with no usable address, so it routes in memory.
const createRouter = import.meta.env.VITE_PREVIEW === 'true' ? createMemoryRouter : createBrowserRouter

export const router = createRouter([
  {
    Component: RootLayout,
    errorElement: <RouteError />,
    HydrateFallback: () => <Loading />,
    children: [
      page('/', () => import('@/features/marketing/Landing')),
      page('/privacy', () => import('@/features/marketing/Privacy')),
      page('/terms', () => import('@/features/marketing/Terms')),
      page('/contact', () => import('@/features/marketing/Contact')),
      page('/watch/:name', () => import('@/features/marketing/Watch')),
      page('/signin', () => import('@/features/auth/SignIn')),
      {
        Component: RequireAuth,
        children: [
          page('/onboarding', () => import('@/features/onboarding/Onboarding')),
          {
            Component: Authed,
            children: [
              {
                Component: AppShell,
                children: [
                  page('/app', () => import('@/features/dashboard/Dashboard')),
                  page('/app/library', () => import('@/features/library/Library')),
                  page('/app/recap/:documentId', () => import('@/features/recap/Recap')),
                  page('/app/documents/:documentId', () => import('@/features/upload/DocumentPlan')),
                  page('/app/tutor', () => import('@/features/tutor/TutorHome')),
                  page('/app/activity', () => import('@/features/progress/Activity')),
                  page('/app/progress', () => import('@/features/progress/Progress')),
                  page('/app/quiz', () => import('@/features/quiz/Quiz')),
                  page('/app/flashcards', () => import('@/features/flashcards/Flashcards')),
                  page('/app/summaries', () => import('@/features/tutor/Summaries')),
                  page('/app/profile', () => import('@/features/settings/Settings')),
                  page('/app/upgrade', () => import('@/features/billing/Upgrade')),
                ],
              },
              page('/app/class/:documentId/:lessonId', () => import('@/features/classroom/Classroom')),
              page('/app/learn/:documentId/:lessonId', () => import('@/features/workspace/Workspace')),
              page('/app/voice/:documentId', () => import('@/features/voice/VoicePage')),
              page('/app/listen/:lessonId', () => import('@/features/player/FullPlayer')),
            ],
          },
        ],
      },
      page('*', () => import('@/features/marketing/NotFound')),
    ],
  },
])
