import './ui/styles.css';
import { Game } from './core/Game';

async function boot() {
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  try {
    const game = new Game(canvas);
    (window as any).__game = game; // exposed for automated testing / debugging
    await game.init();
  } catch (err) {
    console.error(err);
    const msg = err instanceof Error ? err.message : String(err);
    const fatal = document.getElementById('fatal');
    const m = document.getElementById('fatal-msg');
    if (m) m.textContent = msg;
    fatal?.classList.add('show');
    document.getElementById('loading')?.classList.remove('show');
  }
}
boot();
