/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { ReactNode } from 'react';
import { IconSrc, Icons } from 'folds';
import { MessageEventWithoutRoomId, StateEventWithoutRoomId } from 'neurone/lib/api/types';
import { ObjectReader } from 'neurone/lib/utils';
import { StateEvent } from '../../../../types/matrix/room';
import { rUnsigned } from '../../../../client/reader';
import { roomMemberContentDisplayname, roomMemberContentMembership } from '../../../utils/room';
import { inSameDay } from '../../../utils/time';

export type RoomChange = {
  icon: IconSrc;
  body: ReactNode;
};

export type RoomChangeNames = {
  getMemberName: (userId: string) => string;
  getPowerName: (power: number) => string;
};

type ChangeText = {
  icon: IconSrc;
  text: ReactNode;
};

const withReason = (content: object): string => {
  const reason = ObjectReader.string(content, 'reason');
  return reason ? `: ${reason}` : '';
};

const memberChange = (event: StateEventWithoutRoomId, names: RoomChangeNames): RoomChange => {
  const { content } = event;
  const prevContent = rUnsigned.prevContent(event.unsigned) ?? {};
  const membership = roomMemberContentMembership(content);
  const prevMembership = roomMemberContentMembership(prevContent);
  const prevName =
    roomMemberContentDisplayname(prevContent) || names.getMemberName(event.state_key);
  const user = <b>{roomMemberContentDisplayname(content) || prevName}</b>;
  const sender = <b>{names.getMemberName(event.sender)}</b>;
  const reason = withReason(content);
  const self = event.sender === event.state_key;

  if (membership !== prevMembership) {
    switch (membership) {
      case 'invite':
        return prevMembership === 'knock'
          ? {
              icon: Icons.ArrowGoRightPlus,
              body: (
                <>
                  {sender} accepted {user}&apos;s request to join{reason}
                </>
              ),
            }
          : {
              icon: Icons.ArrowGoRightPlus,
              body: (
                <>
                  {sender} invited {user}
                  {reason}
                </>
              ),
            };
      case 'knock':
        return {
          icon: Icons.ArrowGoRightPlus,
          body: (
            <>
              {user} asked to join{reason}
            </>
          ),
        };
      case 'join':
        return { icon: Icons.ArrowGoRight, body: <>{user} joined the room</> };
      case 'ban':
        return {
          icon: Icons.NoEntry,
          body: (
            <>
              {sender} banned {user}
              {reason}
            </>
          ),
        };
      case 'leave':
        if (prevMembership === 'invite') {
          return {
            icon: Icons.ArrowGoRightCross,
            body: self ? (
              <>
                {user} rejected the invitation{reason}
              </>
            ) : (
              <>
                {sender} withdrew {user}&apos;s invitation{reason}
              </>
            ),
          };
        }
        if (prevMembership === 'knock') {
          return {
            icon: Icons.ArrowGoRightCross,
            body: self ? (
              <>
                {user} withdrew their request to join{reason}
              </>
            ) : (
              <>
                {sender} rejected {user}&apos;s request to join{reason}
              </>
            ),
          };
        }
        if (prevMembership === 'ban') {
          return {
            icon: Icons.ArrowGoLeft,
            body: (
              <>
                {sender} unbanned {user}
                {reason}
              </>
            ),
          };
        }
        return {
          icon: Icons.ArrowGoLeft,
          body: self ? (
            <>
              {user} left the room{reason}
            </>
          ) : (
            <>
              {sender} removed {user}
              {reason}
            </>
          ),
        };
      default:
        return {
          icon: Icons.Warning,
          body: (
            <>
              {sender} sent an invalid membership change for {user}
            </>
          ),
        };
    }
  }

  const name = roomMemberContentDisplayname(content);
  if (name !== roomMemberContentDisplayname(prevContent)) {
    return {
      icon: Icons.Mention,
      body: name ? (
        <>
          <b>{prevName}</b> changed their display name to <b>{name}</b>
        </>
      ) : (
        <>{user} removed their display name</>
      ),
    };
  }

  const avatar = ObjectReader.string(content, 'avatar_url');
  if (avatar !== ObjectReader.string(prevContent, 'avatar_url')) {
    return {
      icon: Icons.User,
      body: avatar ? <>{user} changed their avatar</> : <>{user} removed their avatar</>,
    };
  }

  return { icon: Icons.User, body: <>{user} updated their membership</> };
};

const getPower = (powers: object, userId: string): number => {
  const users = ObjectReader.object(powers, 'users') ?? {};
  return ObjectReader.number(users, userId) ?? ObjectReader.number(powers, 'users_default') ?? 0;
};

const powerLevelsChange = (event: StateEventWithoutRoomId, names: RoomChangeNames): ChangeText => {
  const prevContent = rUnsigned.prevContent(event.unsigned);
  if (!prevContent) {
    return { icon: Icons.Shield, text: 'set the room permissions' };
  }

  const userIds = new Set([
    ...Object.keys(ObjectReader.object(event.content, 'users') ?? {}),
    ...Object.keys(ObjectReader.object(prevContent, 'users') ?? {}),
  ]);
  const changed = Array.from(userIds).filter(
    (userId) => getPower(event.content, userId) !== getPower(prevContent, userId)
  );
  if (changed.length === 0) {
    return { icon: Icons.Shield, text: 'changed the room permissions' };
  }

  return {
    icon: Icons.Shield,
    text: (
      <>
        changed the power level of{' '}
        {changed.map((userId, index) => (
          <React.Fragment key={userId}>
            {index > 0 && ', '}
            <b>{names.getMemberName(userId)}</b> from{' '}
            {names.getPowerName(getPower(prevContent, userId))} to{' '}
            {names.getPowerName(getPower(event.content, userId))}
          </React.Fragment>
        ))}
      </>
    ),
  };
};

const JOIN_RULE_TEXT: Record<string, string> = {
  public: 'made the room public',
  invite: 'made the room invite only',
  knock: 'made the room invite only, and let people ask to join',
  restricted: 'let members of the allowed spaces join',
  knock_restricted: 'let members of the allowed spaces join, and others ask to join',
};

const HISTORY_VISIBILITY_TEXT: Record<string, string> = {
  world_readable: 'made future history visible to anyone',
  shared: 'made future history visible to all members',
  invited: 'made future history visible to members, from when they were invited',
  joined: 'made future history visible to members, from when they joined',
};

const pinnedChange = (event: StateEventWithoutRoomId): ChangeText => {
  const pinned = ObjectReader.array(event.content, 'pinned') ?? [];
  const prevPinned =
    ObjectReader.array(rUnsigned.prevContent(event.unsigned) ?? {}, 'pinned') ?? [];
  const added = pinned.some((id) => !prevPinned.includes(id));
  const removed = prevPinned.some((id) => !pinned.includes(id));

  if (added && !removed) return { icon: Icons.Pin, text: 'pinned a message' };
  if (removed && !added) return { icon: Icons.Pin, text: 'unpinned a message' };
  return { icon: Icons.Pin, text: 'changed the pinned messages' };
};

const aliasChange = (event: StateEventWithoutRoomId): ChangeText => {
  const alias = ObjectReader.string(event.content, 'alias');
  const prevAlias = ObjectReader.string(rUnsigned.prevContent(event.unsigned) ?? {}, 'alias');

  if (alias === prevAlias) return { icon: Icons.Link, text: 'changed the room addresses' };
  return alias
    ? {
        icon: Icons.Link,
        text: (
          <>
            set the main address to <b>{alias}</b>
          </>
        ),
      }
    : { icon: Icons.Link, text: 'removed the main address' };
};

const stateChange = (event: StateEventWithoutRoomId, names: RoomChangeNames): ChangeText => {
  const { content } = event;

  switch (event.type) {
    case StateEvent.RoomCreate:
      return { icon: Icons.HashPlus, text: 'created the room' };
    case StateEvent.RoomPowerLevels:
      return powerLevelsChange(event, names);
    case StateEvent.RoomName: {
      const name = ObjectReader.string(content, 'name');
      return name
        ? {
            icon: Icons.Hash,
            text: (
              <>
                changed the room name to <b>{name}</b>
              </>
            ),
          }
        : { icon: Icons.Hash, text: 'removed the room name' };
    }
    case StateEvent.RoomTopic: {
      const topic = ObjectReader.string(content, 'topic');
      return topic
        ? { icon: Icons.Info, text: `changed the topic to: ${topic}` }
        : { icon: Icons.Info, text: 'removed the topic' };
    }
    case StateEvent.RoomAvatar:
      return ObjectReader.string(content, 'url')
        ? { icon: Icons.Photo, text: 'changed the room avatar' }
        : { icon: Icons.Photo, text: 'removed the room avatar' };
    case StateEvent.RoomJoinRules: {
      const rule = ObjectReader.string(content, 'join_rule') ?? '';
      return {
        icon: rule === 'public' ? Icons.Globe : Icons.Lock,
        text: JOIN_RULE_TEXT[rule] ?? `changed the join rule to ${rule}`,
      };
    }
    case StateEvent.RoomHistoryVisibility: {
      const visibility = ObjectReader.string(content, 'history_visibility') ?? '';
      return {
        icon: Icons.Eye,
        text:
          HISTORY_VISIBILITY_TEXT[visibility] ?? `changed the history visibility to ${visibility}`,
      };
    }
    case StateEvent.RoomGuestAccess:
      return ObjectReader.string(content, 'guest_access') === 'can_join'
        ? { icon: Icons.User, text: 'allowed guests to join' }
        : { icon: Icons.User, text: 'prevented guests from joining' };
    case StateEvent.RoomEncryption:
      return { icon: Icons.ShieldLock, text: 'enabled end-to-end encryption' };
    case StateEvent.RoomCanonicalAlias:
      return aliasChange(event);
    case StateEvent.RoomPinnedEvents:
      return pinnedChange(event);
    case StateEvent.RoomServerAcl:
      return { icon: Icons.Server, text: 'changed the server access rules' };
    case StateEvent.RoomTombstone:
      return { icon: Icons.ArrowTop, text: 'upgraded this room' };
    default:
      return { icon: Icons.Warning, text: `changed ${event.type}` };
  }
};

/** Describes a state event as a sentence about who changed what in the room. */
export const getRoomChange = (
  event: StateEventWithoutRoomId,
  names: RoomChangeNames
): RoomChange => {
  if (event.type === StateEvent.RoomMember) return memberChange(event, names);

  const change = stateChange(event, names);
  return {
    icon: change.icon,
    body: (
      <>
        <b>{names.getMemberName(event.sender)}</b> {change.text}
      </>
    ),
  };
};

export const isStateEvent = (event: MessageEventWithoutRoomId): event is StateEventWithoutRoomId =>
  typeof (event as Partial<StateEventWithoutRoomId>).state_key === 'string';

/**
 * Returns the indexes of the first and last event in the run of room changes containing
 * `events[index]`: consecutive changes by one sender on the same day.
 */
export const getRoomChangeRun = (
  events: MessageEventWithoutRoomId[],
  index: number,
  isRoomChange: (event: MessageEventWithoutRoomId) => boolean
): [number, number] => {
  const sameRun = (a: MessageEventWithoutRoomId, b: MessageEventWithoutRoomId) =>
    isRoomChange(a) &&
    isRoomChange(b) &&
    a.sender === b.sender &&
    inSameDay(a.origin_server_ts, b.origin_server_ts);

  let first = index;
  while (first > 0 && sameRun(events[first - 1], events[first])) first -= 1;
  let last = index;
  while (last < events.length - 1 && sameRun(events[last], events[last + 1])) last += 1;

  return [first, last];
};
