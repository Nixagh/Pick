import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { ToastViewport } from './components/ToastViewport';
import { ConfirmDialog } from './components/ConfirmDialog';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    <ToastViewport />
    <ConfirmDialog />
  </React.StrictMode>
);
