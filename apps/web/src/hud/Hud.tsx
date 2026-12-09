import type { CollectResponse } from '@chemimon/shared';
import { useState } from 'react';
import { useQuests } from '../api/queries';
import { SessionList } from '../breeding/SessionList';
import { TripList } from '../expeditions/TripList';
import { ExtractorButton } from '../extractor/ExtractorButton';
import { QuestPanel } from '../quests/QuestPanel';
import type { Panel } from '../state/ui';
import { HomeButton } from '../mining/HomeButton';
import { JobList } from '../workshop/JobList';
import { CommandFan } from './CommandFan';
import { PlayerPlate } from './PlayerPlate';

const noop = () => {};

/**
 * Everything over the island (hud.css .hud-area): the player plate top left, the extractor and the quest panel in the
 * right column, the running lists bottom left (each list hides while its own room is open), and the command button
 * bottom right with its fan. While the fan is open the right column is dimmed and inert, so the fan never fights it.
 * The layer spans the screen but takes no pointer events; only the plates do, so the island stays draggable between
 * them. Each container carries `data-hud`: the island's start view keeps its buildings out of those rectangles. No
 * z-index: rooms and modal layers (later siblings) cover the HUD.
 */
export function Hud({ room, onCollected, onSettings = noop }: { room: Panel; onCollected(r: CollectResponse): void; onSettings?(): void }) {
  // The quest slot keeps its first size while the quests load (hud.css), so the start view sees it on a cold load.
  const questsPending = useQuests().isPending;
  const [fanOpen, setFanOpen] = useState(false);
  return (
    <div className="map-ui pointer-events-none absolute inset-0">
      <div className="hud-area">
        <div className="hud-slot-player"><PlayerPlate /></div>
        <div className="hud-right">
          <div data-hud inert={fanOpen} data-dim={fanOpen || undefined} className="hud-slot-ext pointer-events-auto"><ExtractorButton /></div>
          <div data-hud inert={fanOpen} data-dim={fanOpen || undefined} data-pending={questsPending || undefined}
            className="hud-slot-quests pointer-events-auto"><QuestPanel /></div>
        </div>
        <div data-hud className="hud-slot-runs flex flex-col gap-2">
          {room !== 'breeding' && <SessionList onCollected={onCollected} />}
          {room !== 'expedition' && <TripList label="Chuyến khai thác đang chạy" />}
          {room !== 'workshop' && <JobList label="Việc đang làm ở xưởng" />}
        </div>
        {/* Only on the mining island. */}
        <HomeButton />
      </div>
      <CommandFan onSettings={onSettings} onOpenChange={setFanOpen} />
    </div>
  );
}
