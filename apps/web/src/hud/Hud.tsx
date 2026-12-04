import type { CollectResponse } from '@chemimon/shared';
import { useQuests } from '../api/queries';
import { SessionList } from '../breeding/SessionList';
import { TripList } from '../expeditions/TripList';
import { ExtractorButton } from '../extractor/ExtractorButton';
import { QuestPanel } from '../quests/QuestPanel';
import type { Panel } from '../state/ui';
import { HomeButton } from '../mining/HomeButton';
import { JobList } from '../workshop/JobList';
import { TopBar } from './TopBar';

/**
 * Everything over the island: the top bar, then (hud.css .hud-area) the extractor, the quest panel and the running
 * lists (each list hides while its own room is open). The layer spans the screen but takes no pointer events; only the
 * plates do, so the island stays draggable between them. Each container carries `data-hud`: the island's start view
 * keeps its buildings out of those rectangles. No z-index: rooms and modal layers (later siblings) cover the HUD.
 */
export function Hud({ room, onCollected }: { room: Panel; onCollected(r: CollectResponse): void }) {
  // The quest slot keeps its first size while the quests load (hud.css), so the start view sees it on a cold load.
  const questsPending = useQuests().isPending;
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col">
      <TopBar />
      <div className="relative min-h-0 flex-1">
        <div className="hud-area">
          <div data-hud className="hud-slot-ext pointer-events-auto"><ExtractorButton /></div>
          <div data-hud data-pending={questsPending || undefined} className="hud-slot-quests pointer-events-auto"><QuestPanel /></div>
          <div data-hud className="hud-slot-runs flex flex-col gap-2">
            {room !== 'breeding' && <SessionList onCollected={onCollected} />}
            {room !== 'expedition' && <TripList label="Chuyến khai thác đang chạy" />}
            {room !== 'workshop' && <JobList label="Việc đang làm ở xưởng" />}
          </div>
        </div>
        {/* Only on the mining island. */}
        <HomeButton />
      </div>
    </div>
  );
}
