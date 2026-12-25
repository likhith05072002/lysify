import { Audio, Easing, interpolate, Sequence, useCurrentFrame, useVideoConfig } from 'remotion'
import type { RecapScene } from '@/api'
import { Block } from './blocks'
import { Caption } from './Caption'
import { SceneContext, themeFor, themeVars } from './kit'

export const FPS = 30
const LEAD = 8        // a moment of picture before the voice starts
const TAIL = 24       // and a moment after it ends

export const sceneFrames = (scene: RecapScene) => Math.ceil(scene.seconds * FPS) + LEAD + TAIL
export const totalFrames = (scenes: RecapScene[]) => Math.max(1, scenes.reduce((sum, s) => sum + sceneFrames(s), 0))
export const sceneStarts = (scenes: RecapScene[]) => {
  let at = 0
  return scenes.map((s) => {
    const start = at
    at += sceneFrames(s)
    return start
  })
}

/** `media`: where the sound and pictures are, or null for the built-in sample, which has none. `query` is added to each. */
export interface VideoProps { scenes: RecapScene[]; media: string | null; query?: string; part?: number }

/** One scene: the block drawn over its own length, with a soft fade at each end, and its narration. */
function SceneView({ scene, media, query = '', part }: { scene: RecapScene; media: string | null; query?: string; part?: number }) {
  const frame = useCurrentFrame()
  const { durationInFrames } = useVideoConfig()
  const fade = interpolate(frame, [0, 8, durationInFrames - 8, durationInFrames], [0, 1, 1, 0], { easing: Easing.inOut(Easing.quad), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  return (
    <div style={{ position: 'absolute', inset: 0, background: 'var(--r-paper)', ...themeVars(themeFor(scene.block, scene.index)), opacity: scene.index === 0 ? Math.min(1, fade + (frame < 8 ? 1 : 0)) : fade }}>
      <SceneContext.Provider value={{ image: media && `${media}/image/${scene.index}${query}`, index: scene.index, sources: scene.sources ?? [], part }}>
        <Block block={scene.block} data={scene.data} extra={scene.extra} />
      </SceneContext.Provider>
      <Caption scene={scene} lead={LEAD} />
      {media && (
        <Sequence from={LEAD} layout="none"><Audio src={`${media}/audio/${scene.index}${query}`} /></Sequence>
      )}
    </div>
  )
}

/** The whole recap: every scene one after another. Played live in the page, never rendered to a file. */
export function RecapVideo({ scenes, media, query, part }: VideoProps) {
  let from = 0
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#faf9f6' }}>
      {scenes.map((scene) => {
        const start = from
        from += sceneFrames(scene)
        return (
          <Sequence key={scene.index} from={start} durationInFrames={sceneFrames(scene)} premountFor={FPS}>
            <SceneView scene={scene} media={media} query={query} part={part} />
          </Sequence>
        )
      })}
    </div>
  )
}
