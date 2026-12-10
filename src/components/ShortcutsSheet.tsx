import { Keyboard, X } from 'lucide-react'
import { MOD } from '../lib/keys'
import { Dialog } from '../ui/Dialog'

const alt = MOD === '⌘' ? '⌥' : 'Alt'
const shift = '⇧'

const GROUPS: [string, [string[], string][]][] = [
  [
    'General',
    [
      [[MOD, 'K'], 'Command palette'],
      [['?'], 'This list'],
      [['Space'], 'Play / pause'],
    ],
  ],
  [
    'Transcript',
    [
      [[MOD, 'Z'], 'Undo'],
      [[shift, MOD, 'Z'], 'Redo'],
      [[MOD, 'F'], 'Find and replace'],
      [['Enter'], 'Split the line at the cursor'],
      [['⌫'], 'At the start of a line: join it to the one above'],
      [['Del'], 'At the end of a line: join the next one'],
      [['Esc'], 'Cancel the edit to this line'],
      [[shift, MOD, 'X'], 'Cut the selected words from the video (the whole line with nothing selected); again to put them back'],
      [['F8'], 'Select and play the next word Whisper was unsure of (⇧F8 for the previous); type to fix it'],
    ],
  ],
  [
    'Find',
    [
      [['Enter'], 'Next match'],
      [[shift, 'Enter'], 'Previous match'],
    ],
  ],
  [
    'Timeline',
    [
      [['←', '→'], 'Move the selected line'],
      [[alt, '←/→'], 'Move its start'],
      [[shift, '←/→'], 'Move its end'],
      [[MOD, 'Scroll'], 'Zoom'],
      [[alt, 'Drag'], 'Retime without snapping to words'],
    ],
  ],
]

export function ShortcutsSheet({ onClose }: { onClose: () => void }) {
  return (
    <Dialog onClose={onClose} label="Keyboard shortcuts" className="sheet">
      <div className="sheet-h">
        <h2>
          <Keyboard /> Keyboard shortcuts
        </h2>
        <button className="ghost icon" onClick={onClose} aria-label="Close" autoFocus>
          <X />
        </button>
      </div>
      <div className="sheet-grid">
        {GROUPS.map(([title, rows]) => (
          <section key={title}>
            <h3>{title}</h3>
            <dl>
              {rows.map(([keys, what]) => (
                <div key={what} className="sheet-row">
                  <dt>{what}</dt>
                  <dd>
                    {keys.map((k) => (
                      <kbd key={k}>{k}</kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  )
}
