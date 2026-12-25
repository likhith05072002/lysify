import { useTitle } from '@/components/hooks'
import { Legal } from './Chrome'

export default function Terms() {
  useTitle('Terms')
  return (
    <Legal title="Terms of Service" updated="25 December 2026" intro="The rules for using Lysify, in plain words. By using it you agree to them."
      sections={[
        ['Who can use it', ['You must be 13 or older. If you are under 18, you need a parent’s or guardian’s permission. You are responsible for what is done from your account or browser.']],
        ['What you add', [
          'Your material stays yours. You allow us to store and process it only to make your lessons, videos, quizzes and answers.',
          'Add only what you have the right to use: your own notes, material you bought or were given to study, or material that is free to use.',
        ]],
        ['What you share', ['If you share a video, you must have the right to make its content public. We may remove a shared video that breaks these rules or that someone has a fair complaint about.']],
        ['Fair use', ['Do not use Lysify to break the law, harass people, make sexual content about minors, or cheat in an exam. Do not try to break into it, overload it, copy it with scripts, or get around its limits. We may stop access for anyone who does.']],
        ['The tutor can be wrong', ['Lysify uses AI. It can make mistakes, in lessons, videos, quizzes and corrections. Check anything important against your own material or a teacher. It does not give medical, legal or financial advice.']],
        ['Free use and limits', ['Lysify is free at the moment, with limits on tutor time, courses and videos. The limits can change. Paid plans are not on sale yet. If they open, nothing is charged unless you choose a plan.']],
        ['If something goes wrong', ['Lysify is a young product and is offered as it is. It may be slow, change or be unavailable, and we cannot promise that your work will never be lost, so keep your own copy of your material. As far as the law allows, we are not responsible for losses caused by using it. Nothing here takes away rights the law gives you.']],
        ['Leaving', ['You can stop at any time and delete everything under Account.']],
        ['Questions', ['Write to us on the contact page. If these terms change in a way that matters, we will say so here and change the date at the top.']],
      ]} />
  )
}
