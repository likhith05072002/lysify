import { createClient } from './client'
import { createMockApi } from './mock'
import type { Api } from './api'

export const api: Api = import.meta.env.VITE_USE_MOCKS === 'true' ? createMockApi() : createClient()
export { ApiError } from './api'
export type { Api } from './api'
export type * from './types'
