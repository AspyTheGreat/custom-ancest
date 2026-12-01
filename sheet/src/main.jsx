import React, { useState } from 'react';
import ReactDOM from 'react-dom';
import {
  DnDCharacter,
  DnDCharacterStatsSheet,
  DnDCharacterProfileSheet,
  DnDCharacterSpellSheet,
} from 'dnd-character-sheets';
import 'dnd-character-sheets/dist/index.css';
import './styles.css';

// hal.tgz ships NO character data; DnDCharacter is empty. Share one instance.
const PAGES = [
  { id: 'stats', label: 'Stats', Sheet: DnDCharacterStatsSheet },
  { id: 'profile', label: 'Profile', Sheet: DnDCharacterProfileSheet },
  { id: 'spells', label: 'Spells', Sheet: DnDCharacterSpellSheet },
];

function App() {
  const [character, setCharacter] = useState(() => new DnDCharacter());
  const [page, setPage] = useState(PAGES[0].id);
  const onCharacterChanged = (c) => setCharacter(Object.assign(new DnDCharacter(), c));
  const active = PAGES.find((p) => p.id === page) || PAGES[0];
  const Sheet = active.Sheet;

  return React.createElement(
    React.Fragment,
    null,
    React.createElement(
      'nav',
      { className: 'nat1-tabs', role: 'tablist', 'aria-label': 'Sheet pages' },
      PAGES.map((p) =>
        React.createElement(
          'button',
          {
            key: p.id,
            type: 'button',
            role: 'tab',
            className: 'nat1-tab',
            'aria-selected': page === p.id,
            'data-page': p.id,
            onClick: () => setPage(p.id),
          },
          p.label,
        ),
      ),
    ),
    React.createElement(Sheet, { character, onCharacterChanged }),
  );
}

ReactDOM.render(React.createElement(App), document.getElementById('nat1-sheet-root'));
