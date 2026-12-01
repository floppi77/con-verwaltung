import type { Env } from './env';
import { ApiError } from './http';
import { loadCon, orgaOf, type ConRow } from './con';
import { board } from './board';
import { changePin, identify, logoutPerson, me, orgaPeople, orgaSetPin, updateMe } from './people';
import { addPlayer, createTable, drawGroups, editTable, join, joinWaitlist, leave, leaveWaitlist, removeSeat, setStatus, updateComment } from './tables';
import { createOrgaKey, deleteOrgaKey, listOrgaKeys, orgaLogin, saveRooms, saveSettings } from './orga';

type H = (req: Request, env: Env, con: ConRow, url: URL) => Promise<Response>;
type HId = (req: Request, env: Env, con: ConRow, id: string) => Promise<Response>;

const plain: Record<string, H> = {
  'GET board': board,
  'POST identify': identify,
  'POST me': me,
  'POST me/update': updateMe,
  'POST me/pin': changePin,
  'POST me/logout': logoutPerson,
  'POST tables': createTable,
  'POST orga/login': orgaLogin,
  'GET orga/keys': listOrgaKeys,
  'POST orga/keys': createOrgaKey,
  'POST orga/keys/delete': deleteOrgaKey,
  'POST orga/rooms': saveRooms,
  'POST orga/settings': saveSettings,
  'GET orga/people': orgaPeople,
};
const tableActions: Record<string, HId> = {
  edit: editTable, status: setStatus, join, leave, wait: joinWaitlist, unwait: leaveWaitlist,
  comment: updateComment, add: addPlayer, remove: removeSeat, groups: drawGroups,
};

/** Alles unter /api/c/<kürzel>/… */
export async function handleConApi(req: Request, env: Env, url: URL, slug: string, rest: string): Promise<Response> {
  const con = await loadCon(env, slug);
  const isOrgaPath = rest.startsWith('orga/');
  if (con.status === 'draft' && rest !== 'orga/login' && rest !== 'board' && !(await orgaOf(req, env, con)).orga) throw new ApiError(404, 'Diese Con gibt es nicht.');
  if (con.status === 'archived' && req.method === 'POST' && !isOrgaPath && !rest.startsWith('me')) throw new ApiError(403, 'Diese Con ist archiviert – nur noch zum Ansehen.');
  const h = plain[req.method + ' ' + rest];
  if (h) return h(req, env, con, url);
  let m = rest.match(/^tables\/([0-9a-f-]{36})\/([a-z]+)$/);
  if (m && req.method === 'POST' && tableActions[m[2]]) return tableActions[m[2]](req, env, con, m[1]);
  m = rest.match(/^orga\/people\/([0-9a-f-]{36})\/pin$/);
  if (m && req.method === 'POST') return orgaSetPin(req, env, con, m[1]);
  throw new ApiError(404, 'Unbekannte Adresse.');
}
