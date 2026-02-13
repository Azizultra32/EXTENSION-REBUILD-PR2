import ReactDOM from 'react-dom/client';
import App from './App';
import './style.css';

const el = document.getElementById('root');
if (!el) throw new Error('Missing #root');

ReactDOM.createRoot(el).render(<App />);
