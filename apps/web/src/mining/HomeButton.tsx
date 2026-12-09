import { useUi } from '../state/ui';
import { Button } from '../ui';
import './mining.css';

/** "Về đảo": on the mining island only, sails back to the home island. A HUD container, so the start view keeps clear of it. */
export function HomeButton() {
  const scene = useUi((s) => s.scene);
  const sail = useUi((s) => s.sail);
  if (scene !== 'mining') return null;
  return (
    <div data-hud className="mining-home pointer-events-auto">
      <Button variant="primary" onClick={() => sail('home')}>Về đảo</Button>
    </div>
  );
}
