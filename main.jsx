import React from 'react';
import {createRoot} from 'react-dom/client';
import TryOn from './TryOn.jsx';
const root = document.querySelector('#root');
createRoot(root).render(<>
  <strong>iKawn Mirror</strong>
  <h1>Try two looks in one live session</h1>
  <TryOn ready={root.dataset.ready === 'true'}/>
</>);
