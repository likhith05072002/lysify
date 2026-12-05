import { useTitle } from '@/components/hooks'
import { ButtonLink, Logo } from '@/components/ui'
export default function NotFound() {
  useTitle('Page not found')
  return (
    <main id="main" className="mx-auto max-w-md p-8">
      <Logo />
      <h1 className="mt-10 text-3xl font-semibold">That page isn’t here.</h1>
      <ButtonLink variant="primary" to="/" className="mt-6">Go home</ButtonLink>
    </main>
  )
}
