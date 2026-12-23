import './app/bootstrap';
import { createRoot } from 'react-dom/client';
import App from './app/App';
import './styles/global.css';

// 说明：不使用 StrictMode——其开发期双挂载会导致游戏会话 mount/destroy 反复执行，
// 对持有 WebGL 上下文与全局循环的会话式应用不适合。
createRoot(document.getElementById('root')!).render(<App />);
