import { useState } from 'react'
import { PopoverProvider } from './components/Text.tsx'
import { content } from './content/bundle.ts'
import type { Exercise, Lecture } from './content/types.ts'
import { SET_LENGTH, currentSet, currentUnit, nextExercise, pickLecture } from './learning/session.ts'
import { varyExercise } from './learning/variant.ts'
import { Glossary } from './screens/Glossary.tsx'
import { Home, type Page } from './screens/Home.tsx'
import { Leaks } from './screens/Leaks.tsx'
import { LectureScreen } from './screens/LectureScreen.tsx'
import { Library } from './screens/Library.tsx'
import { Practice } from './screens/Practice.tsx'
import { Settings } from './screens/Settings.tsx'
import { PlacementResult, Welcome } from './screens/Welcome.tsx'
import { progressNow, update, useProgress, useSaveFailed } from './storage/store.ts'

type Screen =
  | { name: 'home' | 'welcome' | 'result' | Page }
  | { name: 'practice'; exercise: Exercise; turn: number; review: boolean }
  | { name: 'placement'; index: number }
  | { name: 'preview'; exercise: Exercise }
  | { name: 'lecture'; lecture: Lecture; reread: boolean }

const placement = content.placement.map((id) => content.exercises.find((e) => e.id === id)!)

/** For authors: ?exercise=bubble-004 opens one exercise without saving the answer. */
const wanted = new URLSearchParams(location.search).get('exercise')
const preview = content.exercises.find((e) => e.id === wanted)

export function App() {
  const p = useProgress()
  const saveFailed = useSaveFailed()
  const [screen, setScreen] = useState<Screen>(preview ? { name: 'preview', exercise: preview } : { name: p.placement === 'todo' && !p.answers.length ? 'welcome' : 'home' })
  const go = (s: Screen) => { scrollTo(0, 0); setScreen(s) }
  const home = () => go({ name: 'home' })

  /** The next exercise, or the lecture once ten are done. Reads the store directly, so a change made just before counts. */
  const goOn = () => {
    const { answers, lecturesRead, focusUnit } = progressNow()
    const set = currentSet(answers, lecturesRead)
    if (set.length >= SET_LENGTH) {
      const unit = currentUnit(content.units, content.exercises, answers, focusUnit)
      return go({ name: 'lecture', lecture: pickLecture(content.lectures, content.exercises, set, lecturesRead, unit), reread: false })
    }
    const { exercise, bucket } = nextExercise(content.units, content.exercises, answers, focusUnit, Date.now())
    const seen = answers.filter((a) => a.exerciseId === exercise.id).length
    go({ name: 'practice', exercise: varyExercise(exercise, seen), turn: answers.length, review: bucket === 'review' })
  }
  const practiseUnit = (id: number) => { update(() => ({ focusUnit: id })); goOn() }
  const key = screen.name === 'practice' ? `p${screen.turn}` : screen.name === 'placement' ? `t${screen.index}` : screen.name

  return (
    <div className={p.settings.fourColour ? 'app' : 'app two-colour'}>
      <PopoverProvider key={key}>
        {saveFailed && <p className="warning" role="alert">Your progress cannot be saved on this device. Check that private browsing is off.</p>}
        {screen.name === 'welcome' && <Welcome onTest={() => go({ name: 'placement', index: 0 })} onSkip={() => { update(() => ({ placement: 'skipped' })); home() }} />}
        {screen.name === 'placement' && (
          <Practice placement exercise={placement[screen.index]} done={screen.index} length={placement.length}
            onExit={() => { update(() => ({ placement: 'skipped' })); home() }}
            onNext={() => {
              if (screen.index + 1 < placement.length) return go({ name: 'placement', index: screen.index + 1 })
              update(() => ({ placement: 'done' }))
              go({ name: 'result' })
            }} />
        )}
        {screen.name === 'result' && <PlacementResult onDone={home} />}
        {screen.name === 'home' && <Home onStart={goOn} onUnit={practiseUnit} onPage={(name) => go({ name })} />}
        {screen.name === 'practice' && <Practice exercise={screen.exercise} review={screen.review} done={currentSet(p.answers, p.lecturesRead).length} onNext={goOn} onExit={home} />}
        {screen.name === 'preview' && <Practice preview exercise={screen.exercise} done={0} onNext={home} onExit={home} />}
        {screen.name === 'lecture' && (
          <LectureScreen lecture={screen.lecture} reread={screen.reread} onDone={() => {
            if (screen.reread) return go({ name: 'library' })
            update((s) => ({ lecturesRead: [...s.lecturesRead, { id: screen.lecture.id, at: Date.now() }] }))
            home()
          }} />
        )}
        {screen.name === 'leaks' && <Leaks onBack={home} onUnit={practiseUnit} />}
        {screen.name === 'library' && <Library onBack={home} onOpen={(lecture) => go({ name: 'lecture', lecture, reread: true })} />}
        {screen.name === 'glossary' && <Glossary onBack={home} />}
        {screen.name === 'settings' && <Settings onBack={home} />}
      </PopoverProvider>
    </div>
  )
}
