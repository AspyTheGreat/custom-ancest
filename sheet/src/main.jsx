import React from 'react';
import ReactDOM from 'react-dom';
import { DnDCharacterStatsSheet } from 'dnd-character-sheets';
import 'dnd-character-sheets/dist/index.css';

// Simply display the sheet made by dnd-character-sheets (hal.tgz).
ReactDOM.render(
  React.createElement(DnDCharacterStatsSheet),
  document.getElementById('nat1-sheet-root'),
);
