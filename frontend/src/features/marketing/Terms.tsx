import { useTitle } from '@/components/hooks'
import { Legal } from './Chrome'
export default function Terms() {
  useTitle('Terms')
  return <Legal title="Terms of Service" sections={['Your account', 'Material you upload', 'Acceptable use', 'Tutor accuracy', 'Plans and billing', 'Ending your account', 'Governing law']} />
}
