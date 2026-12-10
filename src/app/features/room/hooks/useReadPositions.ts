/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { useMemo } from 'react';
import { MessageEventWithoutRoomId } from 'neurone/lib/api/types';
import { useClient } from '../../../hooks/useClient';
import { useTimelineReceipts } from './useTimelineReceipts';

type Relations = {
  reactions: Map<string, MessageEventWithoutRoomId[]>;
  edits: Map<string, MessageEventWithoutRoomId[]>;
};

/**
 * Where other users have read up to in `events`: event id to reader ids, most recent first.
 * Users have read up to at least their own newest message.
 * Each reader lands on the newest event at or before their receipt that `canHoldReaders`
 * accepts. Readers whose receipt is outside `events` are left out.
 */
export const useReadPositions = (
  roomId: string,
  events: MessageEventWithoutRoomId[],
  atLiveEnd: boolean,
  { reactions, edits }: Relations,
  canHoldReaders: (item: number) => boolean,
  threadId?: string
): Map<string, string[]> => {
  const ct = useClient();
  const receipts = useTimelineReceipts(roomId, events, threadId);

  const eventToItem = useMemo(
    () => new Map(events.map((event, item) => [event.event_id, item])),
    [events]
  );

  // Receipts can point at reactions and edits, which are not in `events`.
  const relationToTs = useMemo(() => {
    const map = new Map<string, number>();
    [reactions, edits].forEach((targetToRelations) =>
      targetToRelations.forEach((relations) =>
        relations.forEach((r) => map.set(r.event_id, r.origin_server_ts))
      )
    );
    return map;
  }, [reactions, edits]);

  const findItem = (eventId: string, readTs: number): number | undefined => {
    const item = eventToItem.get(eventId);
    if (item !== undefined) return item;

    if (events.length === 0) return undefined;
    const ts = relationToTs.get(eventId) ?? readTs;
    if (ts < events[0].origin_server_ts) return undefined;
    if (ts > events[events.length - 1].origin_server_ts && !atLiveEnd) return undefined;

    let i = events.length - 1;
    while (i > 0 && events[i].origin_server_ts > ts) i -= 1;
    return i;
  };

  const positions = new Map<string, string[]>();
  [...receipts]
    .sort((a, b) => b.ts - a.ts)
    .forEach((receipt) => {
      if (receipt.userId === ct.session.userId) return;

      let item = findItem(receipt.eventId, receipt.ts);
      if (item === undefined) return;
      while (item >= 0 && !canHoldReaders(item)) item -= 1;
      if (item < 0) return;

      const eventId = events[item].event_id;
      positions.set(eventId, [...(positions.get(eventId) ?? []), receipt.userId]);
    });

  return positions;
};
