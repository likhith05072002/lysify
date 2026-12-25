import { useTitle } from '@/components/hooks'
import { Legal } from './Chrome'

export default function Privacy() {
  useTitle('Privacy')
  return (
    <Legal title="Privacy Policy" updated="25 December 2026" intro="What Lysify keeps, who helps run it, and how to remove everything. We do not sell your data and we show no ads."
      sections={[
        ['What we keep', [
          'If you try Lysify without an account, we keep the courses you make and nothing that says who you are. If you sign in with Google, we also keep your name, email address and profile picture.',
          'For everyone: the files, text and photos you add, the lessons, videos, quizzes and flashcards made from them, the text of your conversations with the tutor, your progress, and your settings.',
        ]],
        ['Your voice', [
          'When you talk to the tutor, your microphone sound is sent to our server and turned into text. The recording is not saved. The text is, so that the tutor can remember what you asked.',
          'During a class the tutor compares sounds with your voice so that other people nearby do not interrupt it. That comparison stays in memory and is gone when the class ends.',
          'If you record your own wake phrase, we save measurements of how the phrase sounds, not the recording. They are deleted with your account.',
        ]],
        ['Services that process your data for us', [
          'DeepInfra runs the AI models that read your material, answer you, understand your speech and make the tutor’s voice. OpenRouter runs a model that looks things up on the web when a lesson needs it. Both receive the parts of your material, or your question, that the task needs.',
          'Google handles sign-in, if you use it. Pictures in videos are searched for on Wikimedia Commons, using a short description of the picture. Cloudflare carries the traffic between you and our server.',
        ]],
        ['Videos you share', [
          'Your videos are private until you press “Share this video”. After that, anyone with the link can watch that one video and read what it says. Your document and course stay private. “Stop sharing” ends the link straight away. We do not list your video or offer it to search engines.',
        ]],
        ['Cookies and counting visits', [
          'We use one cookie, to keep you signed in. We count visits, and which website people came from, as daily totals. These totals do not say who you are. We use no advertising or analytics companies.',
          'The server also writes short technical logs, such as the time of a request and the address it came from, to fix faults and stop abuse.',
        ]],
        ['How long we keep it, and how to delete it', [
          'Guest courses are deleted about a month after your last visit. With an account, we keep your data until you delete it.',
          'You can delete one course from its menu, or everything under Account. That removes it from our server at once. You can also download a copy of your data there.',
        ]],
        ['Children', ['Lysify is for people aged 13 and over. If you are under 18, use it with a parent’s or guardian’s permission. If you think a younger child is using it, tell us and we will delete their data.']],
        ['Questions', ['Write to us on the contact page. If this policy changes in a way that matters, we will say so here and change the date at the top.']],
      ]} />
  )
}
