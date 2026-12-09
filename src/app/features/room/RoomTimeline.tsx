/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, {
  MouseEventHandler,
  RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ReactEditor } from 'slate-react';
import { Editor } from 'slate';
import { Box, Chip, Scroll, Text, config, toRem } from 'folds';
import { MessageEventWithoutRoomId, StateEventWithoutRoomId } from 'neurone/lib/api/types';
import { useVirtualPaginator } from '../../hooks/useVirtualPaginator';
import {
  DefaultPlaceholder,
  CompactPlaceholder,
  Reply,
  RedactedContent,
} from '../../components/message';
import { getLatestEditEvent, getReplyId, getThreadId } from '../../utils/room';
import { useSettings } from '../../state/hooks/settings';
import { MessageLayout } from '../../state/settings';
import {
  Reactions,
  Message,
  ThreadEvents,
  RoomChangeEvent,
  RoomChangeNames,
  getRoomChange,
  getRoomChangeRun,
  getThreadLines,
  getThreadRun,
  isStateEvent,
} from './message';
import { RoomIntro } from '../../components/room-intro';
import { usePowerLevelsContext } from '../../hooks/usePowerLevels';
import { MessageEvent, StateEvent } from '../../../types/matrix/room';
import { RenderMessageContent } from '../../components/RenderMessageContent';
import { useIgnoredUsers } from '../../hooks/useIgnoredUsers';
import { useImagePackRooms } from '../../hooks/useImagePackRooms';
import { useIsDirectRoom, useRoom } from '../../hooks/useRoom';
import { useRoomCreators } from '../../hooks/useRoomCreators';
import { useRoomPermissions } from '../../hooks/useRoomPermissions';
import { useAccessiblePowerTagColors, useGetMemberPowerTag } from '../../hooks/useMemberPowerTag';
import { useTheme } from '../../hooks/useTheme';
import { useRoomCreatorsTag } from '../../hooks/useRoomCreatorsTag';
import {
  getPowerLevelTag,
  usePowerLevelTags,
  usePowerLevelTagsState,
} from '../../hooks/usePowerLevelTags';
import { Timeline } from '../../../client/room';
import { useObservableValue, useObservableValueListener } from '../../hooks/useObservableValue';
import { useClient } from '../../hooks/useClient';
import { useRoomMembersAPI, useRoomMembersAPIWithCache } from '../../hooks/useRoomMembers';
import { useGetRoomName } from '../../hooks/storage/useGetRoomName';
import { useRoomHeroes } from '../../hooks/storage/useRoomHeros';
import { useGetRoomAvatar } from '../../hooks/storage/useGetRoomAvatar';
import {
  useAtBottomToggle,
  useAutoMarkAsRead,
  useEditorResizeStickBottom,
  useEventCollapse,
  useEventDivider,
  useFocusItem,
  useGetItemElement,
  useJumpHandlers,
  useMessageArrive,
  useMessageEditorOutOfViewFocus,
  useNewDividerVisiblity,
  useOnRangeChange,
  useReplyClickHandler,
  useRestoreScrollToBottom,
  useTimelineBatch,
  useTimelineContainerResizeStickBottom,
  useTimelinePaginate,
  useTimelinePrefetch,
  useTimelineRelations,
  useTimelineScrollRestore,
  useUnreadMarker,
  useUpArrowEdit,
  useUserClickHandler,
  useUsernameClickHandler,
} from './hooks/useTimeline';
import { useReadPositions } from './hooks/useReadPositions';
import { useEscToDismissNewDivider } from './hooks/useEscToRead';
import { RoomViewTyping } from './RoomViewTyping';
import { rContent } from '../../../client/reader';
import { ThreadSelector } from './message/thread-selector';
import {
  TimelineFloat,
  JumpToLatestButton,
  ComboDivider,
  PlaceholderList,
  UnreadControls,
} from './components';
import { OutboxView } from './OutboxView';
import { useUserReadReceipt } from '../../hooks/useReadReceipt';
import { useMessageParserOptions } from '../../hooks/useMessageParserOptions';
import { MessageContent } from '../../components/MessageContent';
import { MessageEditor } from './message/MessageEditor';
import { useSendReaction } from './hooks/useSendReaction';
import { useWindowFocus } from '../../hooks/useWindowFocus';
import { useMarkAsRead } from '../../hooks/useMarkAsRead';
import { useRoomNavigate } from '../../hooks/useRoomNavigate';

type RoomTimelineProps = {
  eventId?: string;
  roomInputRef: RefObject<HTMLElement>;
  editor: Editor;
  timeline: Timeline;
};

const PAGINATION_LIMIT = 80;

export function RoomTimeline({ eventId, roomInputRef, editor, timeline }: RoomTimelineProps) {
  const ct = useClient();
  const roomId = useRoom();
  const encryptedRooms = useObservableValue(ct.encryptedRooms);

  const {
    hideActivity,
    messageLayout,
    messageSpacing,
    legacyUsernameColor,
    mediaAutoLoad,
    urlPreview,
    encUrlPreview,
    showHiddenEvents,
    showRoomChanges,
    showThreadReplies,
    developerTools,
    hour24Clock,
    dateFormatString,
    bubbleOwnRight,
  } = useSettings();

  const direct = useIsDirectRoom();
  const showUrlPreview = encryptedRooms.has(roomId) ? encUrlPreview : urlPreview;

  const ignoredUsersList = useIgnoredUsers();
  const ignoredUsersSet = useMemo(() => new Set(ignoredUsersList), [ignoredUsersList]);

  const powerLevels = usePowerLevelsContext();
  const creators = useRoomCreators(roomId);

  const getRoomHeroes = useRoomHeroes();
  const getRoomName = useGetRoomName(getRoomHeroes);
  const getRoomAvatar = useGetRoomAvatar(getRoomHeroes);

  const membersAPI = useRoomMembersAPIWithCache(roomId, useRoomMembersAPI());
  const creatorsTag = useRoomCreatorsTag();
  const powerLevelTagsState = usePowerLevelTagsState(roomId);
  const powerLevelTags = usePowerLevelTags(powerLevels, powerLevelTagsState.value);
  const getMemberPowerTag = useGetMemberPowerTag(creators, powerLevels);

  const theme = useTheme();
  const accessiblePowerTagColors = useAccessiblePowerTagColors(
    theme.kind,
    creatorsTag,
    powerLevelTags
  );

  const permissions = useRoomPermissions(creators, powerLevels);

  const canRedact = permissions.action('redact', ct.session.userId);
  const canDeleteOwn = permissions.event(MessageEvent.RoomRedaction, ct.session.userId);
  const canSendReaction = permissions.event(MessageEvent.Reaction, ct.session.userId);
  const canPinEvent = permissions.stateEvent(StateEvent.RoomPinnedEvents, ct.session.userId);
  const [editId, setEditId] = useState<string>();

  const imagePackRooms = useImagePackRooms(roomId);

  const scrollRef = useRef<HTMLDivElement>(null);
  const timelineContainerRef = useRef<HTMLDivElement>(null);

  const { linkifyOpts, htmlReactParserOptions, htmlReactParserInlineOptions } =
    useMessageParserOptions(roomId, getRoomName, membersAPI.getName);

  const activeThread = useObservableValue(timeline.activeThread);
  const threads = useObservableValue(timeline.threads);
  const { redacted, reactions, edits } = useTimelineRelations(timeline);

  const localEventSenders = useObservableValue(timeline.outbox.senders);
  const { messageBatch, events, range, rangeAtStart, rangeAtEnd, atLiveEnd } =
    useTimelineBatch(timeline);

  const getScrollElement = useCallback(() => scrollRef.current, []);

  const readReceipt = useUserReadReceipt();

  const [eventLoading, setEventLoading] = useState(false);
  useTimelinePrefetch(timeline, PAGINATION_LIMIT, !eventLoading);
  const handlePaginate = useTimelinePaginate(timeline, PAGINATION_LIMIT, !eventLoading);

  const { getItems, scrollToItem, scrollToElement, observeBackAnchor, observeFrontAnchor } =
    useVirtualPaginator({
      count: messageBatch.size,
      limit: PAGINATION_LIMIT,
      range,
      onRangeChange: useOnRangeChange(timeline),
      getScrollElement,
      getItemElement: useGetItemElement(scrollRef),
      onEnd: handlePaginate,
    });

  const { focusItem, setFocusItem } = useFocusItem(timeline, scrollToItem);
  const focused = useWindowFocus();
  useTimelineScrollRestore(timeline, scrollRef);
  useRestoreScrollToBottom(scrollRef, messageBatch);

  const { atBottomLazy, atBottomObservable, atBottomAnchorRef } = useAtBottomToggle(
    getScrollElement,
    atLiveEnd
  );

  const { markerTs, markerTsRef, moveMarkerPast } = useUnreadMarker(
    atBottomLazy,
    focused,
    readReceipt?.ts
  );

  const markAsRead = useMarkAsRead(roomId);

  const { observeNewDivider, newDividerVisible } = useNewDividerVisiblity(getScrollElement);
  const lastDividerVisibleTs = useRef<number>();
  if (newDividerVisible) {
    lastDividerVisibleTs.current = markerTs;
  }

  useEscToDismissNewDivider(
    newDividerVisible,
    useCallback(() => {
      const latestEvent = events[events.length - 1];
      if (latestEvent) moveMarkerPast(latestEvent.origin_server_ts);
      markAsRead();
    }, [events, moveMarkerPast, markAsRead])
  );

  const autoMarkAsRead = useAutoMarkAsRead(
    atBottomObservable,
    markerTsRef,
    lastDividerVisibleTs,
    markAsRead
  );

  useMessageArrive(
    timeline,
    useCallback(() => {
      setTimeout(autoMarkAsRead, 100);
    }, [autoMarkAsRead])
  );

  useObservableValueListener(atBottomObservable, autoMarkAsRead);

  useTimelineContainerResizeStickBottom(
    timeline,
    getScrollElement,
    useCallback(() => timelineContainerRef.current, []),
    atBottomObservable,
    !focusItem && atLiveEnd
  );
  useEditorResizeStickBottom(
    getScrollElement,
    useCallback(() => roomInputRef.current, [roomInputRef]),
    atBottomObservable
  );
  useMessageEditorOutOfViewFocus(scrollRef, scrollToElement, editId);
  useUpArrowEdit(editor, setEditId);

  const { handleOpenEvent, handleJumpToUnread } = useJumpHandlers(
    timeline,
    readReceipt,
    scrollToItem,
    setFocusItem,
    setEventLoading
  );

  const { navigateRoom } = useRoomNavigate();
  useEffect(() => {
    if (eventId) {
      handleOpenEvent(eventId);
      navigateRoom(roomId, undefined, { replace: true });
    }
  }, [roomId, eventId, navigateRoom, handleOpenEvent]);

  const handleUserClick = useUserClickHandler();
  const handleUsernameClick = useUsernameClickHandler(editor);
  const [replyDraft, handleReplyClick] = useReplyClickHandler(editor);

  const { reactionSender, handleAddReaction } = useSendReaction(reactions, redacted);

  const handleEdit = useCallback(
    (editEvtId?: string) => {
      if (editEvtId) {
        setEditId(editEvtId);
        return;
      }
      setEditId(undefined);
      ReactEditor.focus(editor);
    },
    [editor]
  );

  const handleOpenThread = (threadId: string) => {
    timeline.openThread(threadId);
  };

  const handleThreadClick: MouseEventHandler<HTMLButtonElement> = useCallback(
    (evt) => {
      const targetId = evt.currentTarget.getAttribute('data-event-id');
      if (!targetId) return;

      timeline.openThread(targetId);
    },
    [timeline]
  );

  const [expandedRuns, setExpandedRuns] = useState<Set<string>>(new Set());
  const roomChangeNames: RoomChangeNames = {
    getMemberName: membersAPI.getName,
    getPowerName: (power) => getPowerLevelTag(powerLevelTags, power).name,
  };
  const isEventShown = (event: MessageEventWithoutRoomId) =>
    !(event.sender && ignoredUsersSet.has(event.sender)) &&
    !(redacted.has(event.event_id) && !showHiddenEvents);

  const readPositions = useReadPositions(
    roomId,
    events,
    !!messageBatch.next.end,
    { reactions, edits },
    (item) => {
      const event = events[item];
      return isEventShown(event) && !isStateEvent(event) && !getThreadId(event);
    }
  );

  const isRoomChange = (event: MessageEventWithoutRoomId) =>
    isStateEvent(event) && !redacted.has(event.event_id);

  const toggleRun = (runId: string) => {
    setExpandedRuns((ids) => {
      const newIds = new Set(ids);
      if (!newIds.delete(runId)) newIds.add(runId);
      return newIds;
    });
  };

  const renderRunToggle = (runId: string, hiddenCount: number) => (
    <Chip
      onClick={() => toggleRun(runId)}
      style={{ flexShrink: 0 }}
      radii="Pill"
      variant="Secondary"
      fill="None"
    >
      <Text as="span" size="L400">
        {expandedRuns.has(runId) ? 'Hide' : `Show ${hiddenCount} more`}
      </Text>
    </Chip>
  );

  const renderRoomChange = (event: StateEventWithoutRoomId, item: number) => {
    if (!showRoomChanges || !isRoomChange(event)) return null;

    const [first, last] = getRoomChangeRun(events, item, isRoomChange);
    const runId = events[first].event_id;
    const expanded = expandedRuns.has(runId);
    if (item !== first && !expanded) return null;

    const change = getRoomChange(event, roomChangeNames);
    const runBody =
      !expanded && event.type === StateEvent.RoomCreate ? (
        <>
          <b>{membersAPI.getName(event.sender)}</b> created and configured the room
        </>
      ) : (
        change.body
      );

    return (
      <RoomChangeEvent
        key={event.event_id}
        data-message-item={item}
        data-message-id={event.event_id}
        icon={change.icon}
        body={
          item === first && last > first ? (
            <>
              {runBody} {renderRunToggle(runId, last - first)}
            </>
          ) : (
            change.body
          )
        }
        ts={event.origin_server_ts}
        messageLayout={messageLayout}
        messageSpacing={messageSpacing}
        hour24Clock={hour24Clock}
        dateFormatString={dateFormatString}
        highlight={focusItem?.eventId === event.event_id && focusItem.highlight}
      />
    );
  };

  const getSenderNames = (threadEvents: MessageEventWithoutRoomId[]) =>
    Array.from(new Set(threadEvents.map((ev) => membersAPI.getName(ev.sender))));
  const isHighlighted = (threadEvents: MessageEventWithoutRoomId[]) =>
    !!focusItem?.highlight && threadEvents.some((ev) => ev.event_id === focusItem.eventId);

  const renderThreadReply = (event: MessageEventWithoutRoomId, item: number) => {
    if (!showThreadReplies) return null;

    const [first, last] = getThreadRun(events, item, markerTs);
    const lines = getThreadLines(events, first, last, isEventShown);
    const lineIndex = lines.findIndex((line) => line.item === item);
    if (lineIndex === -1) return null;

    const runId = events[first].event_id;
    const collapsible = lines.length > 1;
    if (collapsible && !expandedRuns.has(runId)) {
      if (lineIndex > 0) return null;
      const runEvents = lines.flatMap((line) => line.events);
      const threadCount = new Set(lines.map((line) => line.threadId)).size;
      return (
        <ThreadEvents
          key={event.event_id}
          users={getSenderNames(runEvents)}
          ts={runEvents[runEvents.length - 1].origin_server_ts}
          messageLayout={messageLayout}
          hour24Clock={hour24Clock}
          dateFormatString={dateFormatString}
          messageSpacing={messageSpacing}
          highlight={isHighlighted(runEvents)}
        >
          replied in {threadCount} threads. {renderRunToggle(runId, lines.length - 1)}
        </ThreadEvents>
      );
    }

    const line = lines[lineIndex];
    const count = line.events.length;
    return (
      <ThreadEvents
        key={event.event_id}
        users={getSenderNames(line.events)}
        ts={event.origin_server_ts}
        messageLayout={messageLayout}
        hour24Clock={hour24Clock}
        dateFormatString={dateFormatString}
        messageSpacing={messageSpacing}
        highlight={isHighlighted(line.events)}
      >
        replied in thread.{' '}
        <Chip
          onClick={() => handleOpenThread(line.threadId)}
          style={{ flexShrink: 0 }}
          radii="Pill"
          variant="Secondary"
          fill="None"
        >
          <Text as="span" size="L400">
            {count} {count === 1 ? 'Reply' : 'Replies'}
          </Text>
        </Chip>
        {collapsible && lineIndex === 0 && <> {renderRunToggle(runId, lines.length - 1)}</>}
      </ThreadEvents>
    );
  };

  const renderMatrixEvent = (event: MessageEventWithoutRoomId, item: number, collapse: boolean) => {
    if (isStateEvent(event)) return renderRoomChange(event, item);
    if (getThreadId(event)) return renderThreadReply(event, item);

    const reactionEvents = reactions.get(event.event_id)?.filter((r) => !redacted.has(r.event_id));
    const reactionSenderTarget =
      reactionSender?.localEvent.original.content['m.relates_to'].event_id === event.event_id;

    const editEvents = edits.get(event.event_id);
    const editedEvent = getLatestEditEvent(event, editEvents, redacted);
    const highlighted = focusItem?.eventId === event.event_id && focusItem.highlight;

    const reactionJSX = (reactionSenderTarget ||
      (reactionEvents && reactionEvents?.length > 0)) && (
      <Reactions
        style={{ marginTop: config.space.S200 }}
        roomId={roomId}
        reactions={reactionEvents ?? []}
        reactionSender={reactionSenderTarget ? reactionSender : undefined}
        eventId={event.event_id}
        canSendReaction={canSendReaction}
        canRedactReaction={canRedact || canDeleteOwn}
      />
    );

    const replyEventId = getReplyId(event.content);

    const replyJSX =
      !getThreadId(event) && replyEventId ? (
        <Reply
          roomId={roomId}
          eventId={replyEventId}
          onClick={handleOpenEvent}
          onUserClick={handleUserClick}
          getMemberPowerTag={getMemberPowerTag}
          accessibleTagColors={accessiblePowerTagColors}
          legacyUsernameColor={legacyUsernameColor || direct}
          getMemberName={membersAPI.getName}
          timeline={timeline}
          htmlReactParserOptions={htmlReactParserInlineOptions}
          linkifyOpts={linkifyOpts}
        />
      ) : null;

    const threadTimeline = threads.get(event.event_id);

    return (
      <Message
        key={event.event_id}
        data-message-item={item}
        data-message-id={event.event_id}
        data-sender-id={event.sender}
        event={event}
        membersAPI={membersAPI}
        messageSpacing={messageSpacing}
        messageLayout={messageLayout}
        collapse={collapse}
        highlight={highlighted}
        selected={replyDraft?.eventId === event.event_id}
        edit={editId === event.event_id}
        canDelete={canRedact || (canDeleteOwn && event.sender === ct.session.userId)}
        canSendReaction={canSendReaction}
        canPinEvent={canPinEvent}
        canThread
        imagePackRooms={imagePackRooms}
        reactionEvents={reactionEvents && reactionEvents.length > 0 ? reactionEvents : undefined}
        onUserClick={handleUserClick}
        onUsernameClick={handleUsernameClick}
        onReplyClick={handleReplyClick}
        onThreadClick={handleThreadClick}
        onReactionToggle={handleAddReaction}
        onEditId={handleEdit}
        redacted={redacted.has(event.event_id)}
        hideReadReceipts={hideActivity}
        readerIds={hideActivity ? undefined : readPositions.get(event.event_id)}
        showDeveloperTools={developerTools}
        memberPowerTag={getMemberPowerTag(event.sender)}
        accessibleTagColors={accessiblePowerTagColors}
        legacyUsernameColor={legacyUsernameColor || direct}
        hour24Clock={hour24Clock}
        dateFormatString={dateFormatString}
        bubbleOwnRight={bubbleOwnRight}
      >
        {replyJSX}
        {redacted.has(event.event_id) ? (
          <RedactedContent />
        ) : (
          <MessageContent
            event={event}
            editedEvent={editedEvent}
            roomId={roomId}
            decryptionManager={ct.decryption}
          >
            {(contentEvent) =>
              editId === event.event_id ? (
                <MessageEditor
                  style={{ maxWidth: '100%', width: '100vw' }}
                  roomId={roomId}
                  eventId={event.event_id}
                  contentEvent={contentEvent}
                  imagePackRooms={imagePackRooms}
                  onCancel={handleEdit}
                />
              ) : (
                <RenderMessageContent
                  displayName={membersAPI.getName(event.sender)}
                  eventType={contentEvent.type}
                  ts={event.origin_server_ts}
                  edited={!!editedEvent}
                  content={rContent.newContent(contentEvent.content) ?? contentEvent.content}
                  mediaAutoLoad={mediaAutoLoad}
                  urlPreview={showUrlPreview}
                  htmlReactParserOptions={htmlReactParserOptions}
                  linkifyOpts={linkifyOpts}
                  outlineAttachment={messageLayout === MessageLayout.Bubble}
                />
              )
            }
          </MessageContent>
        )}
        {reactionJSX}
        {threadTimeline && (
          <ThreadSelector
            active={threadTimeline.threadId === activeThread?.rootId}
            thread={threadTimeline}
            hour24Clock={hour24Clock}
            dateFormatString={dateFormatString}
            outlined={messageLayout === MessageLayout.Bubble}
            getMemberName={membersAPI.getName}
            getMemberAvatar={membersAPI.getAvatar}
            onClick={handleOpenThread}
          />
        )}
      </Message>
    );
  };

  const { getDayDivider, getNewDivider, updateDivider, clearDayDivider, clearNewDivider } =
    useEventDivider(markerTs);
  const { getCollapsed, updateCollapse } = useEventCollapse();

  const eventRenderer = (item: number) => {
    const event = events[item];

    if (!event) return null;

    if (!isEventShown(event)) return null;

    const newDivider = getNewDivider(event) && event.sender !== ct.session.userId;
    const dayDivider = getDayDivider(event);

    const collapsed = getCollapsed(event, newDivider, dayDivider);

    const eventJSX = renderMatrixEvent(event, item, collapsed);
    updateCollapse(event, !!eventJSX);
    updateDivider(event);

    if (!eventJSX) return null;

    const dividerJSX =
      dayDivider || newDivider ? (
        <ComboDivider
          messageSpacing={messageSpacing}
          ts={dayDivider ? event.origin_server_ts : undefined}
          unread={newDivider}
          ref={newDivider ? observeNewDivider : undefined}
        />
      ) : null;

    if (newDivider && dividerJSX) clearNewDivider();
    if (dayDivider && dividerJSX) clearDayDivider();

    return (
      <React.Fragment key={event.event_id}>
        {dividerJSX}
        {eventJSX}
      </React.Fragment>
    );
  };

  return (
    <Box grow="Yes" style={{ position: 'relative' }}>
      {events.length > 0 && !eventLoading && (
        <UnreadControls
          visible={!newDividerVisible}
          onJumpToUnread={handleJumpToUnread}
          onMarkAsRead={markAsRead}
        />
      )}
      <Scroll ref={scrollRef} visibility="Hover">
        <Box
          ref={timelineContainerRef}
          direction="Column"
          justifyContent="End"
          style={{ minHeight: '100%', padding: `${config.space.S600} 0` }}
        >
          {!!messageBatch.prev.end && rangeAtStart && (
            <div
              style={{
                padding: `${config.space.S700} ${config.space.S400} ${config.space.S600} ${
                  messageLayout === MessageLayout.Compact ? config.space.S400 : toRem(64)
                }`,
              }}
            >
              <RoomIntro name={getRoomName(roomId) ?? 'Unknown'} avatar={getRoomAvatar(roomId)} />
            </div>
          )}
          {(!messageBatch.prev.end || !rangeAtStart) && (
            <PlaceholderList
              ref={observeBackAnchor}
              count={5}
              Placeholder={
                messageLayout === MessageLayout.Compact ? CompactPlaceholder : DefaultPlaceholder
              }
            />
          )}
          {!eventLoading && getItems().map(eventRenderer)}
          {(!messageBatch.next.end || !rangeAtEnd) && (
            <PlaceholderList
              ref={observeFrontAnchor}
              count={5}
              Placeholder={
                messageLayout === MessageLayout.Compact ? CompactPlaceholder : DefaultPlaceholder
              }
            />
          )}

          {rangeAtEnd && messageBatch.next.end && (
            <>
              <OutboxView
                senders={localEventSenders}
                messageBatch={messageBatch}
                membersAPI={membersAPI}
                messageLayout={messageLayout}
                messageSpacing={messageSpacing}
                onUserClick={handleUserClick}
                onUsernameClick={handleUsernameClick}
                getMemberPowerTag={getMemberPowerTag}
                accessibleTagColors={accessiblePowerTagColors}
                legacyUsernameColor={legacyUsernameColor || direct}
                bubbleOwnRight={bubbleOwnRight}
                mediaAutoLoad={mediaAutoLoad}
                urlPreview={showUrlPreview}
                htmlReactParserOptions={htmlReactParserOptions}
                linkifyOpts={linkifyOpts}
              />
              <RoomViewTyping />
            </>
          )}
          <span ref={atBottomAnchorRef} />
        </Box>
      </Scroll>
      {!atBottomLazy && (
        <TimelineFloat position="Bottom">
          <JumpToLatestButton getScrollElement={getScrollElement} />
        </TimelineFloat>
      )}
    </Box>
  );
}
