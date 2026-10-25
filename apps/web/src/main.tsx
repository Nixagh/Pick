import ReactDOM from 'react-dom/client';
import { App } from './App';
import { ToastViewport } from './components/ToastViewport';
import { ConfirmDialog } from './components/ConfirmDialog';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  // Không bọc StrictMode: nó cố ý gọi effect hai lần ở dev nên mọi API đều bị request đôi.
  <>
    <App />
    <ToastViewport />
    <ConfirmDialog />
  </>
);
