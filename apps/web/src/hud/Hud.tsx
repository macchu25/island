import type { CollectResponse } from '@chemimon/shared';
import { SessionList } from '../breeding/SessionList';
import { TripList } from '../expeditions/TripList';
import { ExtractorButton } from '../extractor/ExtractorButton';
import { QuestPanel } from '../quests/QuestPanel';
import type { Panel } from '../state/ui';
import { JobList } from '../workshop/JobList';
import { TopBar } from './TopBar';

const COLUMN = 'w-[min(20rem,calc(100vw-1rem))]';

/**
 * Everything over the island: the top bar, the extractor and the quest panel on the right, the running lists bottom
 * left (each list hides while its own room is open). The layer spans the screen but takes no pointer events; only the
 * plates do, so the island stays draggable between them. Each container carries `data-hud`: the island's start view
 * keeps its buildings out of those rectangles. No z-index: rooms and modal layers (later siblings) cover the HUD.
 */
export function Hud({ room, onCollected }: { room: Panel; onCollected(r: CollectResponse): void }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col">
      <TopBar />
      <div className="relative min-h-0 flex-1">
        <div className={`absolute right-2 top-2 flex flex-col gap-2 sm:right-3 ${COLUMN}`}>
          <div data-hud className="pointer-events-auto"><ExtractorButton /></div>
          <div data-hud className="pointer-events-auto"><QuestPanel /></div>
        </div>
        <div data-hud className={`hud-runs absolute left-2 flex flex-col gap-2 sm:left-3 ${COLUMN}`}>
          {room !== 'breeding' && <SessionList onCollected={onCollected} />}
          {room !== 'expedition' && <TripList label="Chuyến khai thác đang chạy" />}
          {room !== 'workshop' && <JobList label="Việc đang làm ở xưởng" />}
        </div>
      </div>
    </div>
  );
}
