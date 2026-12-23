'use client'

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { OptionId } from '@/lib/domain/constants.ts'
import type { MeDto, QuestionDto } from '@/lib/domain/dto.ts'
import { ApiError, messageOf, newKey } from '@/lib/client/api.ts'
import { DraftSync, type DraftState } from '@/lib/client/draft-sync.ts'
import { useSession } from '@/lib/client/session.tsx'
import { Doll } from '@/components/Doll.tsx'
import { Scene, TopBar } from './Scene.tsx'

const INITIAL: DraftState = {
  ready: false,
  answers: {},
  lastQuestion: 0,
  sync: 'saved',
  notice: null,
}

type Step = 'intro' | 'review' | number

export function Game({
  me,
  questions,
  version,
  onSubmitted,
}: {
  me: MeDto
  questions: QuestionDto[]
  version: string
  onSubmitted: () => Promise<void>
}) {
  const { api } = useSession()
  const draft = useMemo(() => new DraftSync(api), [api])
  const saved = useSyncExternalStore(draft.subscribe, draft.getSnapshot, () => INITIAL)
  // Chưa chọn bước nào thì theo bản nháp: đang dở câu nào quay lại đúng câu đó.
  const [chosen, setStep] = useState<Step | null>(null)
  const step: Step = chosen ?? (saved.lastQuestion > 0 ? saved.lastQuestion - 1 : 'intro')

  if (!saved.ready)
    return (
      <Scene sky={<h1 className="headline">Đang mở lại bài của bạn…</h1>} figures={<Doll person={me} />}>
        <p className="hint" role="status">
          {saved.sync === 'offline' ? 'Mạng đang chập chờn, mình thử lại ngay.' : 'Chờ một chút nhé.'}
        </p>
      </Scene>
    )

  if (step === 'intro')
    return (
      <Scene
        sky={
          <>
            <h1 className="headline">Tới lượt bạn rồi!</h1>
            <p className="tagline">
              5 câu, không có đúng sai, không tính giờ. Cứ chọn đáp án giống bạn nhất.
            </p>
          </>
        }
        figures={<Doll person={me} />}
      >
        <button
          type="button"
          className="btn btn-wide"
          onClick={() => {
            draft.change(saved.answers, 1)
            setStep(0)
          }}
        >
          Chơi thôi!
        </button>
      </Scene>
    )

  if (step === 'review')
    return (
      <Review
        questions={questions}
        version={version}
        saved={saved}
        draft={draft}
        onEdit={setStep}
        onSubmitted={onSubmitted}
      />
    )

  const question = questions[step]
  if (!question) return null
  return (
    <QuestionPage
      key={question.id}
      question={question}
      index={step}
      total={questions.length}
      saved={saved}
      onChoose={(option) => draft.change({ ...saved.answers, [question.id]: option }, step + 1)}
      onBack={() => setStep(step === 0 ? 'intro' : step - 1)}
      onNext={() => {
        const next = step + 1
        if (next < questions.length) {
          draft.change(saved.answers, next + 1)
          setStep(next)
        } else setStep('review')
      }}
    />
  )
}

function SaveStatus({ saved }: { saved: DraftState }) {
  const text = {
    saved: 'Đã lưu',
    saving: 'Đang lưu…',
    offline: 'Mất mạng, sẽ tự lưu lại',
  }[saved.sync]
  return (
    <p className="save-status" role="status">
      {saved.notice ?? text}
    </p>
  )
}

function Check() {
  return (
    <svg className="check" viewBox="0 0 32 32" aria-hidden>
      <path
        d="M7 17.5l6 6L25.5 9"
        fill="none"
        stroke="currentColor"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function QuestionPage({
  question,
  index,
  total,
  saved,
  onChoose,
  onBack,
  onNext,
}: {
  question: QuestionDto
  index: number
  total: number
  saved: DraftState
  onChoose: (option: OptionId) => void
  onBack: () => void
  onNext: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const picked = saved.answers[question.id]
  useEffect(() => {
    window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [])
  return (
    <main className="quiz fabric on-snow">
      <div className="quiz-head fabric">
        <TopBar>
          <span className="visually-hidden">Trò chơi ghép cặp trao quà</span>
        </TopBar>
        <div className="progress">
          <span className="progress-text">
            Câu {index + 1}/{total}
          </span>
          <span className="progress-bar" aria-hidden>
            {Array.from({ length: total }, (_, i) => (
              <span key={i} data-on={i <= index} />
            ))}
          </span>
        </div>
      </div>
      <div className="quiz-body">
        <h1 className="question" ref={heading} tabIndex={-1}>
          {question.prompt}
        </h1>
        <div className="options" role="radiogroup" aria-label={question.prompt}>
          {question.options.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={picked === option.id}
              className="option fabric stitched"
              onClick={() => onChoose(option.id)}
            >
              <span className="option-key" aria-hidden>
                {picked === option.id ? <Check /> : option.id}
              </span>
              <span>{option.text}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="quiz-foot fabric">
        <SaveStatus saved={saved} />
        <div className="quiz-actions">
          <button type="button" className="btn btn-wool" onClick={onBack}>
            Quay lại
          </button>
          <button type="button" className="btn btn-red" disabled={!picked} onClick={onNext}>
            {index + 1 < total ? 'Câu tiếp' : 'Xem lại 5 câu'}
          </button>
        </div>
      </div>
    </main>
  )
}

function Review({
  questions,
  version,
  saved,
  draft,
  onEdit,
  onSubmitted,
}: {
  questions: QuestionDto[]
  version: string
  saved: DraftState
  draft: DraftSync
  onEdit: (index: number) => void
  onSubmitted: () => Promise<void>
}) {
  const { api } = useSession()
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  // Giữ nguyên mã này khi thử lại, để timeout rồi gửi lại vẫn chỉ tính một bài.
  const [requestKey] = useState(newKey)

  const submit = async () => {
    const missing = questions.findIndex((q) => !saved.answers[q.id])
    if (missing >= 0) {
      onEdit(missing)
      return
    }
    setSending(true)
    setProblem(null)
    try {
      await draft.flush()
      await api.command('/me/submit', { answers: saved.answers, questionVersion: version }, requestKey)
      await onSubmitted()
    } catch (error) {
      setProblem(messageOf(error))
      setSending(false)
      if (error instanceof ApiError && error.status === 409) await onSubmitted()
    }
  }

  return (
    <main className="quiz fabric on-snow">
      <div className="quiz-head fabric">
        <TopBar />
        <h1 className="headline quiz-title">Chốt đơn Giáng Sinh</h1>
      </div>
      <div className="quiz-body">
        <ol className="order fabric">
          {questions.map((q, i) => {
            const option = q.options.find((o) => o.id === saved.answers[q.id])
            return (
              <li key={q.id}>
                <p className="order-q">
                  {i + 1}. {q.prompt}
                </p>
                <p className="order-a">{option ? option.text : 'Chưa chọn'}</p>
                <button
                  type="button"
                  className="link-btn"
                  disabled={sending}
                  onClick={() => onEdit(i)}
                  aria-label={`Sửa câu ${i + 1}`}
                >
                  Sửa
                </button>
              </li>
            )
          })}
        </ol>
      </div>
      <div className="quiz-foot fabric">
        {problem && (
          <p className="error-note" role="alert">
            {problem}
          </p>
        )}
        <SaveStatus saved={saved} />
        <button
          type="button"
          className="btn btn-red btn-wide"
          disabled={sending}
          onClick={() => void submit()}
        >
          {sending && <span className="spinner" aria-hidden />}
          {sending ? 'Đang gửi…' : 'Gửi 5 đáp án'}
        </button>
        <p className="hint">Gửi rồi là khóa, không sửa được nữa.</p>
      </div>
    </main>
  )
}
