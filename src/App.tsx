import { useState } from 'react'
import { PopoverProvider } from './components/Text.tsx'
import { content } from './content/bundle.ts'
import type { Exercise, Lecture } from './content/types.ts'
import { SET_LENGTH, currentSet, nextExercise, pickLecture } from './learning/session.ts'
import { Home } from './screens/Home.tsx'
import { LectureScreen } from './screens/LectureScreen.tsx'
import { Practice } from './screens/Practice.tsx'
import { Settings } from './screens/Settings.tsx'
import { update, useProgress, useSaveFailed } from './storage/store.ts'

type Screen =
  | { name: 'home' } | { name: 'settings' }
  | { name: 'practice'; exercise: Exercise; turn: number }
  | { name: 'lecture'; lecture: Lecture }

export function App() {
  const p = useProgress()
  const saveFailed = useSaveFailed()
  const [screen, setScreen] = useState<Screen>({ name: 'home' })
  const set = currentSet(p.answers, p.lecturesRead)

  const goOn = () => {
    scrollTo(0, 0)
    setScreen(set.length >= SET_LENGTH
      ? { name: 'lecture', lecture: pickLecture(content.lectures, content.exercises, set, p.lecturesRead) }
      : { name: 'practice', exercise: nextExercise(content.exercises, p.answers), turn: p.answers.length })
  }
  const home = () => { scrollTo(0, 0); setScreen({ name: 'home' }) }

  return (
    <div className={p.settings.fourColour ? 'app' : 'app two-colour'}>
      <PopoverProvider key={screen.name === 'practice' ? screen.turn : screen.name}>
        {saveFailed && <p className="warning" role="alert">Your progress cannot be saved on this device. Check that private browsing is off.</p>}
        {screen.name === 'home' && <Home onStart={goOn} onSettings={() => setScreen({ name: 'settings' })} />}
        {screen.name === 'settings' && <Settings onBack={home} />}
        {screen.name === 'practice' && <Practice exercise={screen.exercise} done={set.length} onNext={goOn} onExit={home} />}
        {screen.name === 'lecture' && (
          <LectureScreen lecture={screen.lecture} onDone={() => {
            update((s) => ({ lecturesRead: [...s.lecturesRead, { id: screen.lecture.id, at: Date.now() }] }))
            home()
          }} />
        )}
      </PopoverProvider>
    </div>
  )
}
