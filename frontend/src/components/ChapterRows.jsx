import { Pip } from './Ui'

/**
 * One module's chapters as a list of rows: number, title, and the markers for what is
 * done. Used by the module page; the roadmap itself shows modules only.
 */
export default function ChapterRows({ module: m, onOpen, justOpened = new Set() }) {
  return (m.chapters || []).map((ch) => (
    <button
      key={ch.id}
      className={`chapter-row w-100 text-start border-0 bg-transparent`
        + `${ch.locked ? ' locked' : ''}${justOpened.has(ch.id) ? ' just-open' : ''}`}
      onClick={() => onOpen(ch)}
      disabled={ch.locked}
    >
      <span className="mono chapter-no">
        {String(ch.position).padStart(2, '0')}
      </span>
      <span>
        {ch.title}
        {ch.needsMark && (
          <span className="small d-block" style={{ fontWeight: 600 }}>
            Videos watched. Open it and press Mark as completed.
          </span>
        )}
      </span>
      {ch.markRule ? (
        /* watched and marked completed decide it; the test, teach back and task are
           shown where the chapter has them, as optional extras */
        <span className="marks">
          <Pip id={`${ch.id}:w`} state={ch.watched ? 'on' : ''} title="Watched" />
          <Pip id={`${ch.id}:c`} state={ch.complete ? 'on' : ch.needsMark ? 'part' : ''}
            title="Marked as completed" />
          {ch.hasTest && (
            <Pip id={`${ch.id}:q`} state={ch.quizScore != null ? 'on' : ''} title="Test (optional)" />
          )}
          {ch.hasTeachback && (
            <Pip id={`${ch.id}:t`} state={ch.conceptCheckScore != null ? 'on' : ''}
              title="Teach back (optional)" />
          )}
          {ch.hasAssignment && (
            <Pip
              id={`${ch.id}:a`}
              state={ch.taskStatus === 'APPROVED' ? 'on' : ch.taskStatus === 'SUBMITTED' ? 'part' : ''}
              title="Task (optional)"
            />
          )}
        </span>
      ) : (
        <span className="marks">
          <Pip id={`${ch.id}:w`} state={ch.watched ? 'on' : ''} title="Watched" />
          <Pip id={`${ch.id}:q`} state={ch.quizScore != null ? 'on' : ''} title="Test" />
          <Pip id={`${ch.id}:t`} state={ch.conceptCheckScore != null ? 'on' : ''} title="Teach back" />
          <Pip
            id={`${ch.id}:a`}
            state={ch.taskStatus === 'APPROVED' ? 'on' : ch.taskStatus === 'SUBMITTED' ? 'part' : ''}
            title="Task"
          />
        </span>
      )}
    </button>
  ))
}
