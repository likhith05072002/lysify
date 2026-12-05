import { useTitle } from '@/components/hooks'
import { Legal } from './Chrome'
export default function Privacy() {
  useTitle('Privacy')
  return <Legal title="Privacy Policy" sections={['What we collect', 'Your uploaded material', 'Voice conversations', 'How long we keep data', 'Downloading and deleting your data', 'Age requirements', 'Contacting us']} />
}
