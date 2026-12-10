/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { useState } from 'react';
import { Avatar, Icon, Icons, Modal, Overlay, OverlayBackdrop, OverlayCenter, Text } from 'folds';
import FocusTrap from 'focus-trap-react';
import * as css from './styles.css';
import { EventReaders } from '../../../components/event-readers';
import { UserAvatar } from '../../../components/user-avatar';
import { stopPropagation } from '../../../utils/keyboard';
import { useClient } from '../../../hooks/useClient';
import { useMediaAuthentication } from '../../../hooks/useMediaAuthentication';
import { mxcToHttp } from '../../../../client/mxcToHttp';
import { RoomMembersAPI } from '../../../hooks/useRoomMembers';
import { useRoom } from '../../../hooks/useRoom';
import { useTimelineBatch, useTimelineView } from '../hooks/useTimeline';
import { useTimelineReceipts } from '../hooks/useTimelineReceipts';

const MAX_AVATARS = 3;

type TimelineEventReadersProps = {
  ts: number;
  threadId?: string;
  requestClose: () => void;
};

/** Users who have read up to the event sent at `ts` in the open timeline. */
export function TimelineEventReaders({ ts, threadId, requestClose }: TimelineEventReadersProps) {
  const roomId = useRoom();
  const { events } = useTimelineBatch(useTimelineView());
  const receipts = useTimelineReceipts(roomId, events, threadId);

  return <EventReaders receipts={receipts.filter((r) => r.ts >= ts)} requestClose={requestClose} />;
}

type MessageReadersProps = {
  readerIds: string[];
  ts: number;
  threadId?: string;
  membersAPI: RoomMembersAPI;
};

/** Avatars of users who have read up to a message, straddling its bottom edge. */
export function MessageReaders({ readerIds, ts, threadId, membersAPI }: MessageReadersProps) {
  const ct = useClient();
  const useAuthentication = useMediaAuthentication();
  const [open, setOpen] = useState(false);

  const shownIds = readerIds.slice(0, MAX_AVATARS);
  const hiddenCount = readerIds.length - shownIds.length;
  const names = readerIds.map((userId) => membersAPI.getName(userId));

  return (
    <>
      <Overlay open={open} backdrop={<OverlayBackdrop />}>
        <OverlayCenter>
          <FocusTrap
            focusTrapOptions={{
              initialFocus: false,
              onDeactivate: () => setOpen(false),
              clickOutsideDeactivates: true,
              escapeDeactivates: stopPropagation,
            }}
          >
            <Modal variant="Surface" size="300">
              <TimelineEventReaders
                ts={ts}
                threadId={threadId}
                requestClose={() => setOpen(false)}
              />
            </Modal>
          </FocusTrap>
        </OverlayCenter>
      </Overlay>
      <button
        type="button"
        className={css.MessageReaders}
        title={`Read by ${names.join(', ')}`}
        aria-label={`Read by ${names.join(', ')}`}
        onClick={() => setOpen(true)}
      >
        {shownIds.map((userId) => {
          const avatarMxc = membersAPI.getAvatar(userId);
          return (
            <Avatar key={userId} className={css.MessageReaderAvatar} size="200" radii="Pill">
              <UserAvatar
                userId={userId}
                src={
                  avatarMxc
                    ? mxcToHttp(ct.session.baseUrl, avatarMxc, useAuthentication).thumbnail({
                        width: 32,
                        height: 32,
                        method: 'crop',
                      })
                    : undefined
                }
                alt={membersAPI.getName(userId)}
                renderFallback={() => <Icon size="50" src={Icons.User} filled />}
              />
            </Avatar>
          );
        })}
        {hiddenCount > 0 && (
          <Text as="span" size="L400" className={css.MessageReadersCount}>
            +{hiddenCount}
          </Text>
        )}
      </button>
    </>
  );
}
