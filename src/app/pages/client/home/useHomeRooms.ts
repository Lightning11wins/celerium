/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { useAtomValue } from 'jotai';
import { mDirectAtom } from '../../../state/mDirectList';
import { roomToParentsAtom } from '../../../state/room/roomToParents';
import { allRoomsAtom } from '../../../state/room-list/roomList';
import { useNonSpaceRooms, useOrphanRooms } from '../../../state/hooks/roomList';
import { useClient } from '../../../hooks/useClient';
import { useSetting } from '../../../state/hooks/settings';

export const useHomeRooms = () => {
  const ct = useClient();
  const mDirects = useAtomValue(mDirectAtom);
  const roomToParents = useAtomValue(roomToParentsAtom);
  const [showAllRooms] = useSetting('homeShowAllRooms');
  const orphanRooms = useOrphanRooms(ct, allRoomsAtom, mDirects, roomToParents);
  const nonSpaceRooms = useNonSpaceRooms(ct, allRoomsAtom);
  return showAllRooms ? nonSpaceRooms : orphanRooms;
};
